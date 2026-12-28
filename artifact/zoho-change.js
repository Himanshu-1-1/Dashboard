/* Changes to Zoho from the dashboard: the page side (Hemang, Dec 9, 2026). Public passcode-locked site only.

   Two places, one backend (backend/zoho.js through backend/worker.js):
   - in the contact brief, a "Change in Zoho" fold for that person: Priority, LI Connect, Assigned, Relationship Type,
     their open tasks (mark Completed, new due date), their past meetings not marked Completed, and a new deal;
   - on rows that already say what to fix in Zoho (Today's queue clean-up items, meetings to mark Completed, a
     Referral Partner deal not created, Founder Network Today's Create deal and Set their role, and the Quality
     Assurance checks a single field settles): a button that makes that one fix.

   Rules the page keeps (the backend enforces them again): one field on one record at a time, or one new deal; every
   change is shown as old value and new value and confirmed by the person before anything is written; no deletes and
   no bulk edits; only a named login the backend allows gets the controls. The backend rereads the record from Zoho
   before writing, so a value that moved since this page was built is reported, never overwritten.

   The page's data is as old as its last build, so a change made here is laid over it (`known`): the controls show
   the new value, the row that carried the fix says it is done, and every row for that person gets a short "Now …"
   mark until the next build carries it. Self-contained: undo is dropping this file and its stylesheet. */
(() => {
  'use strict';
  if (window.CC_ZCHANGE || !window.dash) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');
  if (!base()) return;

  const dash = window.dash;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const TZ = 'America/Chicago';
  const REFRESH_MS = 3 * 60 * 1000;
  const RETRY_MS = 60 * 1000;
  /* generated_at is written when the fetch ends; a change made while it ran may or may not be in the build. */
  const BUILD_MARGIN_MS = 15 * 60 * 1000;
  const RP_TYPE = 'Reseller/ Referral Partner';
  const PP_TYPE = 'Platform Provider Agreement';

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const str = (v) => (v == null ? '' : String(v));
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* COQL can answer an empty picklist as "-None-"; the record API answers null. Both mean empty. */
  const clean = (v) => (v == null || v === '' || v === '-None-' ? null : str(v));
  const ctDay = (v) => { const d = v instanceof Date ? v : new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: TZ }); };
  const dayLong = (d) => (/^\d{4}-\d{2}-\d{2}/.test(str(d)) ? new Date(str(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '');
  /* the same wording B2B Today prints for a meeting's time, so a row's cell can be matched to its meeting */
  const whenF = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT';
  const stampF = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'; };
  const link = (mod, id, text, cls) => { const a = el('a', cls || 'cc-zc-link', text); a.href = ZOHO + mod + '/' + id; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));

  /* ---------- the page's data ---------- */
  const EMPTY = [];
  const rowsOf = (id) => { try { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : EMPTY; } catch (err) { return EMPTY; } };
  const memo = new Map();
  const cached = (key, ids, build) => {
    const src = ids.map(rowsOf);
    const hit = memo.get(key);
    if (hit && hit.src.every((s, i) => s === src[i])) return hit.v;
    const v = build(...src);
    memo.set(key, { src, v });
    return v;
  };
  const groupBy = (rows, key) => { const m = new Map(); rows.forEach((r) => { const k = str(key(r)); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return m; };
  const roster = () => cached('roster', ['qa_contact_rows'], (rows) => new Map(rows.map((r) => [str(r.id), r])));
  const tasksBy = () => cached('tasks', ['open_tasks'], (rows) => groupBy(rows.filter((t) => t && t.id && t.Who_Id_id), (t) => t.Who_Id_id));
  const meetsBy = () => cached('meets', ['meetings', 'b2b_meetings', 'fn_events'], (a, b, c) => {
    const seen = new Map();
    [...a, ...b, ...c].forEach((m) => {
      if (!m || !m.id || !m.Who_Id_id || !m.Start_DateTime) return;
      const id = str(m.id); const old = seen.get(id);
      if (!old) seen.set(id, { id, zid: str(m.Who_Id_id), iso: str(m.Start_DateTime), title: one(m.Event_Title), status: clean(m.Meeting_Status) });
      else if (!old.title && m.Event_Title) old.title = one(m.Event_Title);
    });
    return groupBy([...seen.values()], (m) => m.zid);
  });
  const markDays = () => cached('markdays', ['mtg_people'], (rows) => new Map(rows.filter((p) => (p.to_mark || []).length).map((p) => [str(p.id), new Set(p.to_mark.map((x) => str(x.day)))])));
  /* the days on which only Zoho holds a past meeting with someone (mtg_people.unmarked) */
  const zohoOnlyDays = () => cached('zohoonly', ['mtg_people'], (rows) => new Map(rows.filter((p) => (p.unmarked || []).length).map((p) => [str(p.id), new Set(p.unmarked.map((x) => str(x.day)))])));
  /* Today's queue as it stands on the page (b2b-today.js), so a row's button finds the row it is on */
  const queuePool = () => {
    if (typeof window.CC_B2B_QUEUE === 'function') { try { const q = window.CC_B2B_QUEUE(); return [...q.open, ...q.done, ...q.rest]; } catch (err) { /* the lists behind it, below */ } }
    return cached('queue', ['b2b_queue', 'b2b_actions', 'b2b_li_queue'], (q, a, li) => [...(q.length ? q : a), ...li]);
  };
  const dealsBy = () => cached('deals', ['deals_tagged'], (rows) => ({ contact: groupBy(rows, (d) => d.contact_id), account: groupBy(rows, (d) => d.account_id) }));

  /* ---------- who is here, and the backend ---------- */
  const ident = async () => {
    const u = window.CC_USER;
    if (u && u.name && u.auth) return { user: u.name, auth: u.auth };
    return null;
  };
  class Fail extends Error { constructor(code, message, extra) { super(message); this.code = code; Object.assign(this, extra || {}); } }
  const call = async (method, path, body) => {
    const id = await ident();
    if (!id) throw new Fail('who', 'Sign in to the dashboard with your own password to change Zoho.');
    let res;
    try {
      res = await fetch(base() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (err) { throw new Fail('net', 'No answer came back, so it is not known whether Zoho changed. Try again: the same request is never applied twice.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) {
      throw new Fail((j && j.code) || 'error', (j && j.error) || `The change could not be made (HTTP ${res.status}).`, { has: Boolean(j && Object.prototype.hasOwnProperty.call(j, 'current')), current: j ? j.current : undefined, record: j && j.record ? str(j.record) : null });
    }
    return j;
  };

  /* ---------- what the backend knows: the log, and the values laid over the build ---------- */
  const state = { loaded: false, loading: null, failedAt: 0, fails: 0, at: 0, can: false, options: null, log: [], sig: '' };
  const known = new Map();
  const buildAt = () => { const t = Date.parse(window.__DASH_DATA__ && window.__DASH_DATA__.generated_at); return Number.isFinite(t) ? t : 0; };
  const floorAt = () => buildAt() - BUILD_MARGIN_MS;
  const rebuildKnown = () => {
    for (const [k, e] of known) if (e.src === 'log') known.delete(k);
    const floor = floorAt();
    state.log.forEach((c) => {
      if (c.kind === 'deal_create' || c.kind === 'contact_create' || c.kind === 'contact_link' || !(Date.parse(c.at) >= floor)) return;
      const k = c.record + '|' + c.field; const old = known.get(k);
      if (!old || old.src === 'log' || Date.parse(old.at) <= Date.parse(c.at)) known.set(k, { v: c.new, by: c.by, at: c.at, id: c.id, src: 'log' });
    });
  };
  /* a value Zoho itself reported (a refused change says what the record holds now) */
  const learn = (record, field, v) => { known.set(record + '|' + field, { v, by: null, at: new Date().toISOString(), id: null, src: 'zoho' }); };
  const cur = (record, field, fallback) => { const e = known.get(record + '|' + field); return e ? e.v : fallback; };
  const absorb = (c) => {
    if (!c || c.id == null) return;
    if (!state.log.some((x) => x.id === c.id)) state.log.push(c);
    if (c.undo_of != null) { const o = state.log.find((x) => x.id === c.undo_of); if (o) o.undone_by = c.id; }
    state.log.sort((a, b) => a.id - b.id);
    rebuildKnown();
    refreshUI();
  };
  const load = (force) => {
    if (state.loading) return state.loading;
    const now = Date.now();
    if (!force && state.loaded && now - state.at < REFRESH_MS) return Promise.resolve();
    /* a backend that does not answer is asked again after a minute, then less and less often */
    if (!force && now - state.failedAt < Math.min(RETRY_MS * 2 ** Math.max(0, state.fails - 1), 15 * 60 * 1000)) return Promise.resolve();
    state.loading = ident().then((id) => {
      /* nobody has unlocked the page yet: look again shortly (unlocking redraws nothing this file would notice) */
      if (!id) { state.fails = 0; state.failedAt = Date.now() - RETRY_MS + 1200; setTimeout(queue, 1500); return null; }
      /* a login with only part of the data never changes Zoho from here, and the backend refuses it the list */
      if (window.CC_SCOPE && window.CC_SCOPE.full === false) { state.loaded = true; state.at = Date.now(); state.fails = 0; state.failedAt = 0; state.can = false; state.options = null; state.log = []; rebuildKnown(); return null; }
      return call('GET', '/changes').then((j) => {
        state.loaded = true; state.at = Date.now(); state.fails = 0; state.failedAt = 0;
        state.can = Boolean(j.can_change) && id.user !== 'Team';
        state.options = j.options || null;
        state.log = Array.isArray(j.changes) ? j.changes.slice().sort((a, b) => a.id - b.id) : [];
        rebuildKnown();
      });
    }).catch(() => { state.failedAt = Date.now(); state.fails += 1; }).then(() => {
      state.loading = null;
      const sig = [state.loaded, state.can, state.log.length, state.log.length ? state.log[state.log.length - 1].id : 0, state.log.filter((c) => c.undone_by != null).length].join('|');
      if (sig !== state.sig) { state.sig = sig; refreshUI(); }
    });
    return state.loading;
  };
  const opt = (name, fallback) => (state.options && Array.isArray(state.options[name]) && state.options[name].length ? state.options[name] : fallback);

  /* ---------- one person, as Zoho holds them now ---------- */
  const splitRoles = (v) => (Array.isArray(v) ? v.map(str) : str(v).split(/\s*,\s*/)).map((s) => s.trim()).filter(Boolean).sort();
  const person = (zid) => {
    const z = roster().get(zid);
    if (!z) return null;
    return {
      zid, name: z.name, account: z.account || null, account_id: z.account_id || null, dnc: Boolean(z.dnc),
      priority: clean(cur(zid, 'Priority', z.priority)), li: clean(cur(zid, 'LI_Connect', z.li)), assigned: clean(cur(zid, 'Assigned', z.assigned)),
      roles: splitRoles(cur(zid, 'Relationship_Type', splitRoles(z.rel))),
      /* Founder Network by Relationship Type or the Founder_Network tag; in B2B when the B2B tag is on the record */
      fn: (z.camps || []).includes('fn') || /(^|[^\w])Founder_Network([^\w]|$)/.test(typeof z.tags === 'string' ? z.tags : JSON.stringify(z.tags || '')),
      b2b: Boolean(cur(zid, 'Tag', (z.camps || []).includes('rp'))),
    };
  };
  const whoText = (p) => p.name + (p.account ? ' · ' + p.account : '');
  const taskView = (t) => {
    const id = str(t.id);
    const status = clean(cur(id, 'Status', t.Status));
    const due = cur(id, 'Due_Date', t.Due_Date ? str(t.Due_Date).slice(0, 10) : null);
    return { id, subject: one(t.Subject) || 'Task with no subject', status, due, closed: status === 'Completed' };
  };
  const tasksOf = (zid) => (tasksBy().get(zid) || []).map(taskView);
  const meetView = (m) => { const status = clean(cur(m.id, 'Meeting_Status', m.status)); return { ...m, status, done: status === 'Completed', past: Date.parse(m.iso) <= Date.now() }; };
  /* past Zoho meetings linked to them that the build does not show as Completed, newest first */
  const meetsOf = (zid) => (meetsBy().get(zid) || []).filter((m) => m.status !== 'Completed').map(meetView).filter((m) => m.past).sort((a, b) => Date.parse(b.iso) - Date.parse(a.iso));

  const fmtPriority = (v) => (v == null || v === '' ? 'Not set' : 'Priority ' + v);
  const fmtP = (v) => (v == null || v === '' ? 'Not set' : str(v));
  const fmtPlain = (v) => (v == null || v === '' ? 'Not set' : str(v));
  const fmtOwner = (v) => (v == null || v === '' ? 'Not assigned' : str(v));
  const fmtRoles = (v) => (Array.isArray(v) && v.length ? v.join(', ') : 'None');
  const FIELD_NAME = { Priority: 'Priority', LI_Connect: 'LI Connect', Assigned: 'Assigned', Relationship_Type: 'Relationship Type', Status: 'Task status', Due_Date: 'Task due date', Meeting_Status: 'Meeting Status', Stage: 'Deal stage', Amount: 'Amount', Next_Step: 'Next step', Tag: 'B2B tag', Partner_Tier: 'Partner Tier', Capabilities: 'Capabilities' };
  const fmtMoney = (v) => (v == null || !(Number(v) > 0) ? 'not set' : '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const FIELD_FMT = { Amount: fmtMoney, Next_Step: (v) => (v ? str(v) : 'not set'), Priority: fmtP, LI_Connect: fmtPlain, Assigned: fmtOwner, Relationship_Type: fmtRoles, Status: fmtPlain, Due_Date: (v) => (v ? dayLong(v) : 'No due date'), Meeting_Status: (v) => (v == null || v === '' ? 'Not set' : str(v)), Stage: fmtPlain, Tag: (v) => (v ? 'In B2B' : 'Not in B2B'), Partner_Tier: (v) => (v == null || v === '' ? 'No tier' : str(v)),
    /* what Claude added to an Account's capabilities (backend/caps.js): the areas, and whether the text fields hold anything */
    Capabilities: (v) => (!v || typeof v !== 'object' ? 'Nothing' : [`Areas: ${(v.Capability_Areas || []).join(', ') || 'none'}`, v.Skills_Tools ? 'skills listed' : 'no skills', v.Capability_Notes ? 'notes' : 'no notes', `confidence: ${v.Capability_Confidence || 'not set'}`].join(' · ')) };
  const describe = (c) => {
    if (c.kind === 'deal_create') return 'Deal created: ' + str(c.new && c.new.name);
    if (c.kind === 'contact_create') return 'Contact added: ' + [str(c.new && c.new.first), str(c.new && c.new.last)].join(' ').trim();
    if (c.kind === 'contact_link') return (c.undo_of != null ? 'Undo: ' : '') + 'Linked a LinkedIn person to ' + str(c.about || 'a contact') + ' (' + Object.keys((c.undo_of != null ? c.old : c.new) || {}).join(', ') + ')';
    const f = FIELD_FMT[c.field] || fmtPlain;
    return `${c.undo_of != null ? 'Undone: ' : ''}${FIELD_NAME[c.field] || c.field} ${f(c.old)} → ${f(c.new)}`;
  };
  const undoable = (key) => {
    const e = known.get(key);
    if (!e || e.id == null) return null;
    const c = state.log.find((x) => x.id === e.id);
    return c && c.undo_of == null && c.undone_by == null && c.kind !== 'deal_create' && c.kind !== 'contact_create' ? c : null;
  };

  /* ---------- the confirmation: nothing is written before the person presses the button in it ---------- */
  const cd = { dlg: el('dialog', 'cc-zc-confirm'), spec: null, resolve: null, busy: false, msg: '', stop: false, final: '', link: null };
  const cdPanel = el('div', 'cc-zc-cpanel');
  cd.dlg.append(cdPanel);
  cd.dlg.setAttribute('aria-labelledby', 'cc-zc-ctitle');
  const closeConfirm = (result) => { const r = cd.resolve; cd.resolve = null; cd.spec = null; if (cd.dlg.open) cd.dlg.close(); if (r) r(result); };
  cd.dlg.addEventListener('cancel', (e) => { if (cd.busy) e.preventDefault(); });
  cd.dlg.addEventListener('close', () => { if (cd.resolve) closeConfirm(cd.final ? { unchanged: true } : null); });
  const drawConfirm = () => {
    const s = cd.spec;
    if (!s) return;
    const h = el('h2', null, s.title); h.id = 'cc-zc-ctitle';
    const parts = [h, el('p', 'cc-zc-crec', s.record)];
    const dl = el('dl', 'cc-zc-clines');
    s.lines().forEach((ln) => {
      dl.append(el('dt', null, ln.k));
      const dd = el('dd');
      if (ln.from !== undefined) dd.append(el('span', 'cc-zc-from', ln.from), el('span', 'cc-zc-arrow', ' → '));
      dd.append(el('b', null, ln.to));
      dl.append(dd);
    });
    parts.push(dl);
    /* a change that needs a reason (moving a signed partner out of Priority 99): the box stays across redraws */
    if (s.reason && !cd.final) {
      if (!cd.reasonEl || cd.reasonFor !== s) {
        cd.reasonFor = s;
        cd.reasonEl = el('textarea', 'cc-zc-reason');
        cd.reasonEl.rows = 3; cd.reasonEl.maxLength = 300;
        cd.reasonEl.id = 'cc-zc-reason';
        cd.reasonEl.addEventListener('input', () => { s.reasonVal = cd.reasonEl.value.trim(); const g = cdPanel.querySelector('.cc-zc-go'); if (g) g.disabled = cd.busy || s.reasonVal.length < 10; });
      }
      const lab = el('label', 'cc-zc-rlabel', s.reason);
      lab.htmlFor = 'cc-zc-reason';
      parts.push(lab, cd.reasonEl);
    }
    if (cd.final) parts.push(el('p', 'cc-zc-cnote', cd.final));
    else if (s.note) parts.push(el('p', 'cc-zc-cnote', s.note));
    if (cd.msg) { const m = el('p', 'cc-zc-cerr', cd.msg); m.setAttribute('role', 'alert'); if (cd.link) m.append(' ', cd.link); parts.push(m); }
    if (cd.busy) { const w = el('p', 'cc-zc-cbusy', s.busy || 'Changing Zoho…'); w.setAttribute('role', 'status'); parts.push(w); }
    const acts = el('div', 'cc-zc-cacts');
    const done = cd.final || cd.stop;
    const go = btn('cc-zc-go', cd.msg ? 'Try again' : s.go || 'Change in Zoho', async () => {
      if (cd.busy || !cd.spec) return;
      const spec = cd.spec;
      cd.busy = true; cd.msg = ''; cd.link = null; drawConfirm();
      try {
        const r = await spec.run();
        cd.busy = false;
        if (cd.spec !== spec) return;
        if (r && r.unchanged) { cd.final = spec.sameText ? spec.sameText(r) : 'Zoho already holds that value. Nothing was changed.'; drawConfirm(); return; }
        closeConfirm(r);
      } catch (err) {
        cd.busy = false;
        if (cd.spec !== spec) return;
        cd.msg = err && err.message ? err.message : 'The change could not be made.';
        cd.stop = ['who', 'limit', 'gone', 'bad', 'twin', 'auth'].includes(err && err.code);
        cd.link = err && err.code === 'twin' && err.record ? link('Potentials', err.record, 'Open it in Zoho') : null;
        drawConfirm();
      }
    });
    go.disabled = cd.busy || (!!s.reason && !cd.final && str(s.reasonVal).length < 10);
    const cancel = btn('cc-chip cc-zc-cancel', done ? 'Close' : 'Cancel', () => { if (!cd.busy) closeConfirm(cd.final ? { unchanged: true } : null); });
    cancel.disabled = cd.busy;
    if (!done) acts.append(go);
    acts.append(cancel);
    parts.push(acts);
    cdPanel.replaceChildren(...parts);
    (done ? cancel : go).focus();
  };
  const confirmChange = (spec) => new Promise((resolve) => {
    if (cd.resolve) closeConfirm(null);
    Object.assign(cd, { spec, resolve, busy: false, msg: '', stop: false, final: '', link: null });
    if (!cd.dlg.isConnected) document.body.append(cd.dlg);
    drawConfirm();
    if (!cd.dlg.open) cd.dlg.showModal();
    drawConfirm();
  });

  /* a short line after a change, with its undo */
  const toast = el('div', 'cc-zc-toast');
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  let toastTimer = 0;
  const showToast = (text, change, extra) => {
    toast.replaceChildren(el('span', null, text));
    if (extra) toast.append(extra);
    if (change && change.kind !== 'deal_create' && change.kind !== 'contact_create' && change.undo_of == null) toast.append(btn('cc-zc-tundo', 'Undo', () => { toast.hidden = true; undo(change); }));
    toast.append(btn('cc-zc-tclose', 'Dismiss', () => { toast.hidden = true; }));
    /* a modal dialog covers the page, so the line goes inside the one that is open */
    const host = pd.open ? pd : document.querySelector('dialog[open]:not(.cc-zc-confirm)') || document.body;
    if (toast.parentElement !== host) host.append(toast);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 12000);
  };

  /* ---------- making a change ---------- */
  /* f: { kind, id, value, expect, label, fmt, who, to? } — one field on one record */
  const runField = async (f) => {
    f.key = newKey();
    const toText = () => (f.to ? f.to(f) : f.fmt(f.value));
    /* Moving a signed partner out of Priority 99 needs a reason (Hemang, Dec 21, 2026): every such move is counted and
       the reason is kept in the dashboard's log beside the change, never in Zoho. */
    const outOf99 = f.kind === 'contact_priority' && str(f.expect) === '99' && str(f.value) !== '99';
    const r = await confirmChange({
      title: 'Change this in Zoho?', record: f.who,
      reason: outOf99 ? 'Why are they leaving Priority 99? (at least 10 characters; kept in the dashboard’s log)' : null,
      lines: () => [{ k: f.label, from: f.fmt(f.expect), to: toText() }],
      note: f.note || 'This changes the record in Zoho now, under your name in the dashboard’s log. It can be undone from here.',
      sameText: () => `Zoho already says ${toText()}. Nothing was changed.`,
      run: async () => {
        try {
          const body = { kind: f.kind, id: f.id, value: f.value, expect: f.expect, key: f.key };
          if (outOf99) body.reason = str(cd.spec && cd.spec.reasonVal);
          const j = await call('POST', '/changes', body);
          if (j.unchanged) { learn(f.id, f.field, j.current); refreshUI(); return { unchanged: true }; }
          absorb(j.change);
          return j;
        } catch (err) {
          if (err.code !== 'net') f.key = newKey();
          if (err.code === 'moved' && err.has) {
            learn(f.id, f.field, err.current);
            f.expect = err.current;
            refreshUI();
            if (same(f.norm ? f.norm(f.expect) : f.expect, f.norm ? f.norm(f.wants ? f.wants(f) : f.value) : f.value)) return { unchanged: true };
          }
          throw err;
        }
      },
    });
    if (r && r.change) showToast(`Changed in Zoho: ${f.who.split(' · ')[0]}, ${f.label} ${f.fmt(r.change.old)} → ${f.fmt(r.change.new)}.`, r.change);
    return r;
  };
  /* a change on a deal or a company is named by that record, not by a person */
  const recordName = (c) => { const r = c.module === 'Deals' ? rowsOf('deals_tagged').find((d) => str(d.id) === str(c.record)) : c.module === 'Accounts' ? rowsOf('qa_account_rows').find((a) => str(a.id) === str(c.record)) : null; return r ? one(r.deal || r.name || r.account) : ''; };
  const undo = async (c) => {
    const fmt = FIELD_FMT[c.field] || fmtPlain;
    const p = person(c.about || c.record);
    const r = await confirmChange({
      title: 'Undo this change in Zoho?', record: p ? whoText(p) : recordName(c) || 'The record this change was made on',
      lines: () => [{ k: FIELD_NAME[c.field] || c.field, from: fmt(c.new), to: fmt(c.old) }],
      note: `Made from the dashboard by ${c.by}, ${stampF(c.at)}. Undoing writes the earlier value back to Zoho.`,
      go: 'Undo in Zoho', busy: 'Putting the earlier value back…',
      run: async () => {
        try { const j = await call('POST', '/changes/undo', { id: c.id }); absorb(j.change); return j; } catch (err) {
          if (err.code === 'moved' && err.has) { learn(c.record, c.field, err.current); refreshUI(); }
          throw err;
        }
      },
    });
    if (r && r.change) showToast(`Undone in Zoho: ${FIELD_NAME[c.field] || c.field} is ${fmt(r.change.new)} again.`, null);
    return r;
  };
  const setPriority = (p, to) => runField({ kind: 'contact_priority', id: p.zid, field: 'Priority', value: str(to), expect: p.priority, label: 'Priority', fmt: fmtP, who: whoText(p) });
  const setLi = (p, to) => runField({ kind: 'contact_li', id: p.zid, field: 'LI_Connect', value: to, expect: p.li, label: 'LI Connect', fmt: fmtPlain, who: whoText(p) });
  const setAssigned = (p, to) => runField({ kind: 'contact_assigned', id: p.zid, field: 'Assigned', value: to, expect: p.assigned, label: 'Assigned', fmt: fmtOwner, who: whoText(p) });
  const rolesAfter = (picked, held) => { const list = opt('roles', []); return [...list.filter((r) => picked.includes(r)), ...held.filter((r) => !list.includes(r))]; };
  const setRoles = (p, picked) => runField({
    kind: 'contact_roles', id: p.zid, field: 'Relationship_Type', value: picked, expect: p.roles, label: 'Relationship Type', fmt: fmtRoles, who: whoText(p),
    to: (f) => fmtRoles(rolesAfter(f.value, splitRoles(f.expect))), wants: (f) => rolesAfter(f.value, splitRoles(f.expect)), norm: (v) => splitRoles(v),
  });
  /* Add to B2B: the B2B tag next to Founder Network, nothing else on the record touched (backend kind contact_b2b) */
  const addB2b = (p) => runField({ kind: 'contact_b2b', id: p.zid, field: 'Tag', value: true, expect: false, label: 'B2B campaign', fmt: FIELD_FMT.Tag, who: whoText(p),
    note: `This adds the B2B tag (${str(state.options && state.options.b2b_tag) || 'May 2026 - 100 B2B'}) next to Founder Network in Zoho now. Founder Network, every other tag, the CRM owner and Priority stay as they are. It can be undone from here, which takes off the B2B tag alone.` });
  const closeTask = (t, p) => runField({ kind: 'task_done', id: t.id, field: 'Status', value: 'Completed', expect: t.status, label: `Task “${t.subject}”`, fmt: fmtPlain, who: whoText(p) });
  const redateTask = (t, p, day) => runField({ kind: 'task_due', id: t.id, field: 'Due_Date', value: day, expect: t.due, label: `Due date of “${t.subject}”`, fmt: FIELD_FMT.Due_Date, who: whoText(p) });
  const meetName = (m) => `Meeting ${whenF(m.iso)}${m.title ? ', “' + m.title + '”' : ''}`;
  const markMeeting = (m, p) => runField({ kind: 'meeting_done', id: m.id, field: 'Meeting_Status', value: 'Completed', expect: m.status, label: meetName(m), fmt: FIELD_FMT.Meeting_Status, who: whoText(p), note: 'Mark it Completed only if the meeting took place. This changes the meeting in Zoho now and can be undone from here.' });

  /* Set everyone on Mack's Priority list to their suggestion: one confirmation listing every person and change, then
     one change at a time, each logged with its own Undo. A record Zoho changed since the build is skipped and named. */
  const bulkPriority = async (items) => {
    const rows = items.map((x) => ({ x, p: person(x.zid) })).filter((o) => o.p && o.p.priority !== o.x.want);
    if (!rows.length) return;
    const counts = {};
    rows.forEach((o) => { counts[o.x.want] = (counts[o.x.want] || 0) + 1; });
    const spec = {
      title: `Set ${rows.length} ${rows.length === 1 ? 'Priority' : 'Priorities'} in Zoho?`,
      record: Object.keys(counts).sort().map((k) => `${counts[k]} to Priority ${k}`).join(' · '),
      lines: () => rows.map((o) => ({ k: o.p.name + (o.p.account ? ' · ' + o.p.account : ''), from: fmtP(o.p.priority), to: o.x.want })),
      note: 'Each person is changed in Zoho one after another, under your name, and each change is logged with its own Undo. Anyone whose Priority changed in Zoho since this page was built is skipped and named.',
      go: `Change ${rows.length} in Zoho`, busy: `Changing 0 of ${rows.length}…`,
      sameText: (r) => r.summary,
      run: async () => {
        let ok = 0; let i = 0; const moved = []; const failed = [];
        for (const o of rows) {
          i += 1; spec.busy = `Changing ${i} of ${rows.length}…`; drawConfirm();
          try {
            const j = await call('POST', '/changes', { kind: 'contact_priority', id: o.p.zid, value: o.x.want, expect: o.p.priority, key: newKey() });
            if (j.unchanged) learn(o.p.zid, 'Priority', j.current); else { absorb(j.change); ok += 1; }
          } catch (err) {
            if (err.code === 'moved' && err.has) { learn(o.p.zid, 'Priority', err.current); moved.push(o.p.name); continue; }
            failed.push(o.p.name);
            if (['who', 'limit', 'auth'].includes(err.code)) { failed.push(...rows.slice(i).map((q) => q.p.name)); break; }
          }
        }
        refreshUI();
        const names = (l) => l.slice(0, 8).join(', ') + (l.length > 8 ? ` and ${l.length - 8} more` : '');
        const bits = [`${ok} changed in Zoho.`];
        if (moved.length) bits.push(`${moved.length} skipped because Zoho changed since this page was built: ${names(moved)}.`);
        if (failed.length) bits.push(`${failed.length} not changed: ${names(failed)}. Try them from their rows.`);
        return { unchanged: true, summary: bits.join(' ') };
      },
    };
    await confirmChange(spec);
  };
  const bulkBox = (slot) => {
    let list = [];
    try { list = JSON.parse(slot.dataset.zbulkList || '[]').filter((x) => x && /^\d+$/.test(str(x.zid)) && /^(1|3|5)$/.test(str(x.want))); } catch (err) { list = []; }
    const b = btn('cc-chip cc-zc-bulk', '', (e) => { e.stopPropagation(); bulkPriority(list); });
    slot.append(b);
    slot.dataset.zcLive = '1';
    slot.ccZc = { sync: () => { const n = list.filter((x) => { const p = person(x.zid); return p && p.priority !== x.want; }).length; b.textContent = `Set all ${n} to the suggested Priority`; slot.hidden = !n; } };
    slot.ccZc.sync();
  };

  /* ---------- the panel: one person's changes (the brief and the row dialog share it) ---------- */
  const pstate = new Map();
  const ps = (zid) => { if (!pstate.has(zid)) pstate.set(zid, { deal: null, roles: null, due: new Map(), more: false, focus: null, focusAt: 0, open: false }); return pstate.get(zid); };
  const dealBlank = (lead) => ({ open: Boolean(lead), name: (lead && lead.name) || '', types: new Set((lead && lead.types) || []), branding: '', next: (lead && lead.next) || '', description: (lead && lead.description) || '', touched: false, err: '' });
  const dealsMade = (zid) => state.log.filter((c) => c.kind === 'deal_create' && c.about === zid && Date.parse(c.at) >= floorAt());
  const todayText = () => dayLong(ctDay(new Date()));

  const doneChip = (text, key) => {
    const box = el('span', 'cc-zc-done');
    const e = known.get(key);
    box.append(el('span', 'cc-zc-donetext', text + (e && e.by ? `, by ${e.by}` : '')));
    if (e && e.at) box.title = `${e.by ? 'Changed from the dashboard by ' + e.by : 'Zoho reported this'} at ${stampF(e.at)}. The rest of this page catches up at its next rebuild.`;
    const c = state.can ? undoable(key) : null;
    if (c) box.append(btn('cc-zc-undo', 'Undo', () => undo(c)));
    return box;
  };
  const fixBtn = (text, run) => { const b = btn('cc-zc-fix', text, (e) => { e.stopPropagation(); run(); }); return b; };

  const taskRow = (t, p, st, sync, note) => {
    const li = el('li', 'cc-zc-item');
    const head = el('div', 'cc-zc-itemhead');
    head.append(link('Tasks', t.id, t.subject));
    const today = ctDay(new Date());
    head.append(el('small', t.due && t.due < today && !t.closed ? 'cc-zc-late' : null, t.due ? `Due ${dayLong(t.due)}` : 'No due date'));
    if (note) head.append(el('small', null, note));
    li.append(head);
    const acts = el('div', 'cc-zc-acts');
    if (t.closed) { acts.append(doneChip('Marked Completed in Zoho', t.id + '|Status')); li.append(acts); return li; }
    acts.append(fixBtn('Mark Completed', () => closeTask(t, p)));
    const date = el('input', 'cc-zc-date'); date.type = 'date'; date.value = st.due.get(t.id) || t.due || '';
    date.setAttribute('aria-label', `New due date for ${t.subject}`);
    date.dataset.f = 'due:' + t.id;
    const set = fixBtn('Set due date', () => { if (date.value && date.value !== t.due) redateTask(t, p, date.value).then(() => { st.due.delete(t.id); sync(); }); });
    const arm = () => { set.disabled = !date.value || date.value === (t.due || ''); };
    date.addEventListener('input', () => { st.due.set(t.id, date.value); arm(); });
    arm();
    acts.append(date, set);
    if (known.has(t.id + '|Due_Date')) acts.append(doneChip('Due date set in Zoho', t.id + '|Due_Date'));
    li.append(acts);
    return li;
  };
  const meetRow = (m, p, confirmed) => {
    const li = el('li', 'cc-zc-item');
    const head = el('div', 'cc-zc-itemhead');
    head.append(link('Events', m.id, whenF(m.iso)));
    if (m.title) head.append(el('small', null, m.title));
    head.append(el('small', null, m.done ? 'Completed' : `Meeting Status: ${m.status || 'not set'}`));
    if (confirmed && !m.done) head.append(el('small', null, 'A team calendar or a recording shows this meeting'));
    li.append(head);
    const acts = el('div', 'cc-zc-acts');
    acts.append(m.done ? doneChip('Marked Completed in Zoho', m.id + '|Meeting_Status') : fixBtn('Mark Completed', () => markMeeting(m, p)));
    li.append(acts);
    return li;
  };
  const section = (title, body, cls) => { const s = el('section', 'cc-zc-sec' + (cls ? ' ' + cls : '')); s.append(el('h4', null, title)); (Array.isArray(body) ? body : [body]).forEach((b) => s.append(b)); return s; };
  const listOf = (items) => { const ul = el('ul', 'cc-zc-list'); items.forEach((i) => ul.append(i)); return ul; };

  const panel = (zid, opts) => {
    const root = el('div', 'cc-zc-panel');
    root.dataset.zcLive = '1';
    const lead = (opts && opts.lead) || null;
    const st = ps(zid);
    /* The brief redraws when its history lands, which drops the focus of a field being typed in: remember it briefly. */
    const note = (e) => { st.focus = e.target && e.target.dataset ? e.target.dataset.f || null : null; st.focusAt = Date.now(); };
    root.addEventListener('focusin', note);
    root.addEventListener('input', note);

    const selectRow = (labelText, name, value, options, clearText, text, onPick) => {
      const row = el('div', 'cc-zc-field');
      const id = `cc-zc-${name}-${zid}-${lead ? 'd' : 'b'}`;
      const lab = el('label', null, labelText); lab.htmlFor = id;
      const sel = el('select', 'cc-zc-sel'); sel.id = id; sel.dataset.f = name;
      const curV = value == null ? '' : str(value);
      const list = [];
      if (clearText != null) list.push(['', clearText, false]);
      options.forEach((v) => list.push([str(v), text(v), false]));
      if (!list.some(([v]) => v === curV)) list.unshift([curV, curV === '' ? 'Not set' : `${curV} (in Zoho now)`, true]);
      list.forEach(([v, t, off]) => { const o = el('option', null, t); o.value = v; o.disabled = off; sel.append(o); });
      sel.value = curV;
      sel.addEventListener('change', () => { const to = sel.value; if (to === curV) return; onPick(to === '' ? null : to).then(sync); });
      row.append(lab, sel);
      const key = zid + '|' + { priority: 'Priority', li: 'LI_Connect', assigned: 'Assigned' }[name];
      if (known.has(key)) row.append(doneChip(known.get(key).src === 'log' ? 'Changed in Zoho' : 'As Zoho holds it now', key));
      return row;
    };
    const rolesRow = (p) => {
      const row = el('div', 'cc-zc-field cc-zc-roles');
      const list = opt('roles', []);
      const held = p.roles.filter((r) => list.includes(r));
      const other = p.roles.filter((r) => !list.includes(r));
      const picked = st.roles || new Set(held);
      const fs = el('fieldset'); fs.append(el('legend', null, 'Relationship Type'));
      const save = fixBtn('Save Relationship Type', () => setRoles(p, [...picked]).then(() => { st.roles = null; sync(); }));
      const arm = () => { save.disabled = same([...picked].sort(), held.slice().sort()); };
      list.forEach((r, i) => {
        const lab = el('label', 'cc-zc-check');
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = picked.has(r); cb.dataset.f = 'role:' + i;
        cb.addEventListener('change', () => { if (cb.checked) picked.add(r); else picked.delete(r); st.roles = picked; arm(); });
        lab.append(cb, document.createTextNode(' ' + r));
        fs.append(lab);
      });
      arm();
      row.append(fs);
      if (other.length) row.append(el('p', 'cc-zc-dim', `Also holds ${other.join(', ')}, which stays as it is; change it in Zoho.`));
      const acts = el('div', 'cc-zc-acts'); acts.append(save);
      if (known.has(zid + '|Relationship_Type')) acts.append(doneChip('Changed in Zoho', zid + '|Relationship_Type'));
      row.append(acts);
      return row;
    };
    const dealBox = (p) => {
      if (!st.deal) st.deal = dealBlank(null);
      const d = st.deal;
      const box = el('details', 'cc-zc-deal');
      box.open = d.open;
      box.addEventListener('toggle', () => { d.open = box.open; });
      box.append(el('summary', null, 'Create a deal'));
      const made = dealsMade(zid);
      if (made.length) {
        const ul = el('ul', 'cc-zc-list');
        made.forEach((c) => { const li = el('li', 'cc-zc-item'); const s = el('span', 'cc-zc-done'); s.append(el('span', 'cc-zc-donetext', `Created in Zoho by ${c.by}, ${stampF(c.at)}: `), link('Potentials', c.record, str(c.new && c.new.name))); li.append(s); ul.append(li); });
        box.append(ul);
      }
      const all = dealsBy();
      const have = [...(all.contact.get(zid) || []), ...((p.account_id && all.account.get(p.account_id)) || [])].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
      if (have.length) {
        const pz = el('p', 'cc-zc-dim'); pz.append(document.createTextNode('Already in Zoho for them or their company: '));
        have.slice(0, 6).forEach((x, i) => { if (i) pz.append(document.createTextNode(', ')); pz.append(link('Potentials', x.id, `${x.deal} (${[x.deal_type, x.stage].filter(Boolean).join(', ')})`)); });
        if (have.length > 6) pz.append(document.createTextNode(`, and ${have.length - 6} more`));
        box.append(pz);
      }
      if (!p.account_id) { box.append(el('p', 'cc-zc-warn', 'A deal needs their company’s Account, and Zoho has none on this contact. Set the Account on the contact in Zoho first.')); return box; }
      const form = el('form', 'cc-zc-form'); form.noValidate = true;
      const field = (labelText, node, name) => { const w = el('div', 'cc-zc-field'); const id = `cc-zc-deal-${name}-${zid}-${lead ? 'd' : 'b'}`; const lab = el('label', null, labelText); lab.htmlFor = id; node.id = id; node.dataset.f = 'deal:' + name; w.append(lab, node); return w; };
      const name = el('input', 'cc-zc-in'); name.type = 'text'; name.maxLength = 120; name.value = d.name;
      name.addEventListener('input', () => { d.name = name.value; d.touched = true; });
      form.append(field('Deal name', name, 'name'));
      const fs = el('fieldset'); fs.append(el('legend', null, 'Deal Type (one to three)'));
      opt('deal_types', []).forEach((t, i) => {
        const lab = el('label', 'cc-zc-check'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = d.types.has(t); cb.dataset.f = 'deal:type' + i;
        cb.addEventListener('change', () => { if (cb.checked) d.types.add(t); else d.types.delete(t); d.touched = true; });
        lab.append(cb, document.createTextNode(' ' + t)); fs.append(lab);
      });
      const tw = el('div', 'cc-zc-field cc-zc-roles'); tw.append(fs); form.append(tw);
      const brand = el('select', 'cc-zc-sel');
      [['', 'Choose the Branding'], ...opt('branding', []).map((b) => [b, b])].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; brand.append(o); });
      brand.value = d.branding;
      brand.addEventListener('change', () => { d.branding = brand.value; d.touched = true; });
      form.append(field('Branding', brand, 'branding'));
      const next = el('input', 'cc-zc-in'); next.type = 'text'; next.maxLength = Number(state.options && state.options.next_max) || 100; next.value = d.next;
      next.addEventListener('input', () => { d.next = next.value; d.touched = true; });
      form.append(field('Next step', next, 'next'));
      const desc = el('textarea', 'cc-zc-in'); desc.rows = 3; desc.maxLength = 2000; desc.value = d.description;
      desc.addEventListener('input', () => { d.description = desc.value; d.touched = true; });
      form.append(field('Description', desc, 'description'));
      const fixed = el('p', 'cc-zc-dim'); fixed.append(document.createTextNode('Company: '), link('Accounts', p.account_id, p.account || 'their Account'), document.createTextNode(`. Contact: ${p.name}. Stage: ${str(state.options && state.options.deal_stage) || 'Identify'}. Amount and Referred By are set in Zoho afterwards.`));
      form.append(fixed);
      const err = el('p', 'cc-zc-cerr', d.err); err.hidden = !d.err; err.setAttribute('role', 'alert');
      const go = el('button', 'cc-zc-fix', 'Create deal in Zoho'); go.type = 'submit';
      const acts = el('div', 'cc-zc-acts'); acts.append(go);
      form.append(err, acts);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nm = one(d.name); const types = opt('deal_types', []).filter((t) => d.types.has(t));
        d.err = nm.length < 3 ? 'Give the deal a name.' : !types.length ? 'Pick the Deal Type.' : types.length > 3 ? 'Pick at most three Deal Types.' : !d.branding ? 'Choose the Branding.' : '';
        err.textContent = d.err; err.hidden = !d.err;
        if (d.err) return;
        const value = { name: nm, types, branding: d.branding, account_id: p.account_id, contact_id: zid, next_step: one(d.next), description: d.description.trim() };
        let key = newKey();
        const r = await confirmChange({
          title: 'Create this deal in Zoho?', record: whoText(p),
          lines: () => [{ k: 'Deal name', to: nm }, { k: 'Deal Type', to: types.join(', ') }, { k: 'Branding', to: d.branding }, { k: 'Company', to: p.account || 'their Account' }, { k: 'Contact', to: p.name }, { k: 'Stage', to: str(state.options && state.options.deal_stage) || 'Identify' }, ...(value.next_step ? [{ k: 'Next step', to: value.next_step }] : [])],
          note: 'This creates the deal in Zoho now, under your name in the dashboard’s log. A deal created here cannot be removed from the dashboard: close or delete it in Zoho if it was a mistake.',
          go: 'Create deal in Zoho', busy: 'Creating the deal in Zoho…',
          run: async () => {
            try { const j = await call('POST', '/changes', { kind: 'deal_create', value, key }); absorb(j.change); return j; } catch (er) { if (er.code !== 'net') key = newKey(); throw er; }
          },
        });
        if (r && r.change) { st.deal = { ...dealBlank(null), open: true }; showToast(`Deal created in Zoho: ${nm}.`, null, link('Potentials', r.change.record, 'Open the deal', 'cc-zc-tlink')); sync(); }
      });
      box.append(form);
      return box;
    };

    const sync = () => {
      const ae = document.activeElement;
      const keep = st.focus && (root.contains(ae) || ((ae === document.body || (ae && ae.tagName === 'DIALOG')) && Date.now() - st.focusAt < 15000)) ? st.focus : null;
      const p = person(zid);
      if (!p) { root.replaceChildren(el('p', 'cc-zc-dim', 'That contact isn’t in today’s data.')); return; }
      if (!state.can) { root.replaceChildren(el('p', 'cc-zc-dim', 'Your login can look at the dashboard but not change Zoho.')); return; }
      const parts = [];
      const tasks = tasksOf(zid);
      const meets = meetsOf(zid);
      const days = markDays().get(zid) || new Set();
      const full = !lead || lead.t === 'any' || st.more;
      /* what this row, or the queue, says to fix */
      const sug = [];
      const prioRow = (to, why) => {
        const li = el('li', 'cc-zc-item'); const head = el('div', 'cc-zc-itemhead');
        head.append(el('span', null, `Move to Priority ${to}`)); if (why) head.append(el('small', null, why));
        const acts = el('div', 'cc-zc-acts');
        acts.append(p.priority === str(to) ? doneChip(`Priority ${to} in Zoho`, zid + '|Priority') : fixBtn(`Set Priority ${to}`, () => setPriority(p, to)));
        li.append(head, acts); return li;
      };
      const liRow = (to) => {
        const li = el('li', 'cc-zc-item'); const head = el('div', 'cc-zc-itemhead'); head.append(el('span', null, `Set LI Connect to ${to}`));
        const acts = el('div', 'cc-zc-acts');
        acts.append(p.li === to ? doneChip(`LI Connect is ${to} in Zoho`, zid + '|LI_Connect') : fixBtn(`Set LI Connect to ${to}`, () => setLi(p, to)));
        li.append(head, acts); return li;
      };
      const shown = { tasks: new Set(), meets: new Set() };
      if (lead && lead.t === 'task') { const t = tasks.find((x) => x.id === lead.id); if (t) { sug.push(taskRow(t, p, st, sync)); shown.tasks.add(t.id); } }
      else if (lead && lead.t === 'priority') sug.push(prioRow(lead.to, lead.why));
      else if (lead && lead.t === 'li') sug.push(liRow(lead.to));
      else if (lead && lead.t === 'meeting') { const m = meets.find((x) => x.id === lead.id); if (m) { sug.push(meetRow(m, p, days.has(ctDay(m.iso)))); shown.meets.add(m.id); } }
      else if (lead && lead.t === 'meetings') {
        const only = lead.only === 'zoho' ? zohoOnlyDays().get(zid) || new Set() : null;
        meets.filter((m) => (only ? only.has(ctDay(m.iso)) : !lead.days || days.has(ctDay(m.iso)))).forEach((m) => { sug.push(meetRow(m, p, days.has(ctDay(m.iso)))); shown.meets.add(m.id); });
      }
      /* what else the queue and the calendars say to fix for them */
      const also = [];
      queuePool().filter((a) => str(a.id) === zid && a.type === 'Update Zoho').forEach((a) => { const m = /^Move to Priority (\d+)$/.exec(one(a.action)); if (m && !(lead && lead.t === 'priority' && str(lead.to) === m[1])) also.push(prioRow(m[1], one(a.why_now))); });
      meets.filter((m) => days.has(ctDay(m.iso)) && !shown.meets.has(m.id)).forEach((m) => { also.push(meetRow(m, p, true)); shown.meets.add(m.id); });
      const named = Boolean(lead && lead.t !== 'any');
      if (sug.length) parts.push(section('This fix', listOf(sug), 'cc-zc-sug'));
      if (also.length) parts.push(section(named ? 'Also suggested for them' : 'Suggested', listOf(also), named ? null : 'cc-zc-sug'));
      const pick = lead && lead.t === 'pick' ? lead.field : null;
      if (full || pick) {
        const rows = [];
        if (full || pick === 'priority') rows.push(selectRow('Priority', 'priority', p.priority, opt('priority', []), null, (v) => 'Priority ' + v, (to) => setPriority(p, to)));
        if (full || pick === 'li') rows.push(selectRow('LI Connect', 'li', p.li, opt('li', []), 'Not set', (v) => v, (to) => setLi(p, to)));
        if (full || pick === 'assigned') rows.push(selectRow('Assigned', 'assigned', p.assigned, opt('assigned', []), 'Not assigned', (v) => v, (to) => setAssigned(p, to)));
        if (full || pick === 'roles') rows.push(rolesRow(p));
        if (full && p.fn) {
          const row = el('div', 'cc-zc-field');
          row.append(el('span', 'cc-zc-flabel', 'B2B campaign'));
          const acts = el('div', 'cc-zc-acts');
          if (!p.b2b) { acts.append(el('span', 'cc-zc-dim', 'Founder Network only. ')); acts.append(fixBtn('Add to B2B', () => addB2b(p).then(sync))); }
          else if (known.has(zid + '|Tag') && known.get(zid + '|Tag').src === 'log') acts.append(doneChip('Added to B2B in Zoho', zid + '|Tag'));
          else acts.append(el('span', 'cc-zc-dim', 'Already in B2B'));
          row.append(acts); rows.push(row);
        }
        parts.push(section(full ? 'On their record' : 'Set it here', rows));
      }
      if (full) {
        const flagged = new Set(queuePool().filter((a) => str(a.id) === zid && a.type === 'Close in Zoho' && a.task_id).map((a) => str(a.task_id)));
        const tl = tasks.filter((t) => !shown.tasks.has(t.id));
        if (tl.length) parts.push(section(`Open tasks (${tl.length})`, listOf(tl.slice(0, 12).map((t) => taskRow(t, p, st, sync, flagged.has(t.id) ? 'On Today’s queue as Close in Zoho' : null)))));
        const ml = meets.filter((m) => !shown.meets.has(m.id));
        if (ml.length) parts.push(section(`Past meetings not marked Completed (${ml.length})`, [listOf(ml.slice(0, 10).map((m) => meetRow(m, p, days.has(ctDay(m.iso))))), ...(ml.length > 10 ? [el('p', 'cc-zc-dim', `The ${ml.length - 10} older ones are in Zoho.`)] : [])]));
      }
      if (full && window.CC_DEAL_EDIT) {
        const all = dealsBy(); const E = window.CC_DEAL_EDIT;
        const open = [...(all.contact.get(zid) || []), ...((p.account_id && all.account.get(p.account_id)) || [])]
          .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i && x.stage !== 'Closed' && !E.isLost(x.stage)).map((x) => E.now(x.id)).filter(Boolean);
        if (open.length) {
          parts.push(section(`Open deals on them or their company (${open.length})`, listOf(open.slice(0, 8).map((d) => {
            const li = el('li', 'cc-zc-item'); const head = el('div', 'cc-zc-itemhead');
            head.append(link('Potentials', d.id, d.deal), el('small', null, [d.stage, d.type === RP_TYPE ? null : d.amount == null ? 'no Amount' : fmtMoney(d.amount), d.next_step ? 'Next: ' + d.next_step : 'no Next step'].filter(Boolean).join(' · ')));
            const acts = el('div', 'cc-zc-acts'); acts.append(fixBtn(d.type === RP_TYPE ? 'Set next step' : 'Set amount and next step', () => E.open(d.id, d.type === RP_TYPE || d.amount != null ? 'next' : 'amount')));
            li.append(head, acts); return li;
          }))));
        }
      }
      if (full || (lead && lead.t === 'deal')) parts.push(dealBox(p));
      if (full) {
        const mine = state.log.filter((c) => c.about === zid || c.record === zid).slice(-8).reverse();
        if (mine.length) {
          parts.push(section('Changed from the dashboard, last 14 days', listOf(mine.map((c) => {
            const li = el('li', 'cc-zc-item cc-zc-hist');
            const head = el('div', 'cc-zc-itemhead');
            head.append(el('span', null, describe(c)), el('small', null, `${c.by}, ${stampF(c.at)}${c.undone_by != null ? ' · undone since' : ''}`));
            if (c.kind === 'deal_create' && c.record) head.append(link('Potentials', c.record, 'Open the deal'));
            li.append(head);
            const u = undoable(c.record + '|' + c.field);
            if (u && u.id === c.id) { const acts = el('div', 'cc-zc-acts'); acts.append(btn('cc-zc-undo', 'Undo', () => undo(c))); li.append(acts); }
            return li;
          }))));
        }
      } else {
        parts.push(btn('cc-zc-more', `More changes for ${p.name.split(/\s+/)[0]}`, () => { st.more = true; sync(); }));
      }
      parts.push(el('p', 'cc-zc-foot', 'Each change is made in Zoho when you confirm it, one record at a time, and is logged with your name. The rest of the dashboard catches up at its next rebuild.'));
      root.replaceChildren(...parts);
      if (keep) { const n = root.querySelector(`[data-f="${keep.replace(/"/g, '')}"]`); if (n && !n.disabled) n.focus({ preventScroll: true }); }
    };
    root.ccZc = { sync };
    sync();
    return { root, sync };
  };

  /* ---------- the row dialog ---------- */
  const pd = el('dialog', 'cc-zc-dlg');
  const pdPanel = el('div', 'cc-zc-dpanel');
  pd.append(pdPanel);
  pd.setAttribute('aria-labelledby', 'cc-zc-dtitle');
  pd.addEventListener('click', (e) => { if (e.target === pd) pd.close(); });
  const openPerson = (zid, lead) => {
    const p = person(zid);
    if (!p) return;
    const st = ps(zid);
    st.more = false;
    if (lead && lead.t === 'deal' && !(st.deal && st.deal.touched)) st.deal = dealBlank(lead);
    const head = el('header', 'cc-zc-dhead');
    const title = el('div');
    const h = el('h2', null, `Change ${p.name} in Zoho`); h.id = 'cc-zc-dtitle';
    title.append(h);
    if (p.account) title.append(el('p', 'cc-zc-dim', p.account));
    const acts = el('div', 'cc-zc-acts');
    acts.append(link('Contacts', zid, 'Open in Zoho ↗', 'cc-chip'), btn('cc-chip', 'Close', () => pd.close()));
    head.append(title, acts);
    pdPanel.replaceChildren(head, panel(zid, { lead: lead || { t: 'any' } }).root);
    if (!pd.isConnected) document.body.append(pd);
    if (!pd.open) pd.showModal();
    const first = pdPanel.querySelector('.cc-zc-panel select, .cc-zc-panel .cc-zc-fix:not(:disabled), .cc-zc-panel input');
    if (first) first.focus();
  };

  /* ---------- rows that say what to fix ---------- */
  const rowParts = (zid, lead) => {
    if (!state.can) return [];
    const p = person(zid);
    if (!p) return [];
    if (lead.t === 'task') {
      const t = tasksOf(zid).find((x) => x.id === lead.id);
      if (!t) return [];
      if (t.closed) return [doneChip('Task closed in Zoho', t.id + '|Status')];
      const out = lead.redate ? [fixBtn('Close or re-date in Zoho', () => openPerson(zid, lead))] : [fixBtn('Close task in Zoho', () => closeTask(t, p))];
      if (known.has(t.id + '|Due_Date')) out.push(doneChip(`Due ${dayLong(t.due)} in Zoho`, t.id + '|Due_Date'));
      return out;
    }
    if (lead.t === 'priority') return p.priority === str(lead.to) ? [doneChip(`Priority ${lead.to} in Zoho`, zid + '|Priority')] : [fixBtn(`Set Priority ${lead.to} in Zoho`, () => setPriority(p, lead.to))];
    /* Mack's review (Founder Network Today, Quality Assurance): the suggested Priority, and Other for 1, 3, 5 or 9 */
    if (lead.t === 'prio2') {
      const to = str(lead.to);
      const key = zid + '|Priority';
      if (p.priority === to) return [doneChip(`Priority ${to} in Zoho`, key)];
      const out = [];
      if (known.has(key) && known.get(key).src === 'log') out.push(doneChip(`${fmtPriority(p.priority)} in Zoho`, key));
      const go = fixBtn(`Set Priority ${to}`, () => setPriority(p, to));
      if (lead.why) go.title = lead.why;
      const other = el('select', 'cc-zc-sel cc-zc-other');
      other.setAttribute('aria-label', `Pick another Priority for ${p.name}`);
      other.append(new Option('Other…', ''), ...['1', '3', '5', '9', ...(p.priority === '99' ? ['33'] : [])].filter((v) => v !== to && v !== p.priority).map((v) => new Option(`Priority ${v}${v === '9' ? (p.b2b ? ' (inactive)' : ' (out of the network)') : v === '33' ? ' (signed, partnership ended)' : ''}`, v)));
      other.addEventListener('click', (e) => e.stopPropagation());
      other.addEventListener('change', () => { const v = other.value; other.value = ''; if (v) setPriority(p, v); });
      out.push(go, other);
      return out;
    }
    if (lead.t === 'li') return p.li === lead.to ? [doneChip(`LI Connect is ${lead.to} in Zoho`, zid + '|LI_Connect')] : [fixBtn(`Set LI Connect to ${lead.to} in Zoho`, () => setLi(p, lead.to))];
    if (lead.t === 'meeting') {
      const m = meetsOf(zid).find((x) => x.id === lead.id);
      if (!m) return [];
      return m.done ? [doneChip('Marked Completed in Zoho', m.id + '|Meeting_Status')] : [fixBtn('Mark Completed in Zoho', () => markMeeting(m, p))];
    }
    if (lead.t === 'meetings') {
      const days = (lead.only === 'zoho' ? zohoOnlyDays() : markDays()).get(zid) || new Set();
      const ms = meetsOf(zid).filter((m) => !(lead.days || lead.only) || days.has(ctDay(m.iso)));
      const open = ms.filter((m) => !m.done);
      if (!ms.length) return [];
      if (!open.length) return [doneChip('Marked Completed in Zoho', ms[0].id + '|Meeting_Status')];
      return open.length === 1 && ms.length === 1 ? [fixBtn('Mark Completed in Zoho', () => markMeeting(open[0], p))] : [fixBtn(`Mark Completed in Zoho (${open.length})`, () => openPerson(zid, lead))];
    }
    if (lead.t === 'pick') {
      const F = { priority: ['Priority', 'Set Priority in Zoho', () => fmtPriority(p.priority)], assigned: ['Assigned', 'Set Assigned in Zoho', () => 'Assigned: ' + fmtOwner(p.assigned)], roles: ['Relationship_Type', 'Set role in Zoho', () => 'Relationship Type set'], li: ['LI_Connect', 'Set LI Connect in Zoho', () => 'LI Connect: ' + fmtPlain(p.li)] }[lead.field];
      if (!F) return [];
      const key = zid + '|' + F[0];
      return known.has(key) && known.get(key).src === 'log' ? [doneChip(`${F[2]()} in Zoho`, key)] : [fixBtn(F[1], () => openPerson(zid, lead))];
    }
    if (lead.t === 'deal') {
      const made = dealsMade(zid).filter((c) => (lead.only ? one(c.new && c.new.name) === one(lead.name) : !lead.types || !lead.types.length || (c.new && Array.isArray(c.new.types) && c.new.types.some((t) => lead.types.includes(t)))));
      if (made.length) { const c = made[made.length - 1]; const s = el('span', 'cc-zc-done'); s.append(el('span', 'cc-zc-donetext', `Deal created in Zoho by ${c.by}: `), link('Potentials', c.record, 'open it')); return [s]; }
      return [fixBtn('Create deal in Zoho', () => openPerson(zid, lead))];
    }
    if (lead.t === 'b2b') {
      if (!p.fn) return [];
      const key = zid + '|Tag';
      if (p.b2b) return known.has(key) && known.get(key).src === 'log' ? [doneChip('Added to B2B in Zoho', key)] : [];
      return [fixBtn('Add to B2B', () => addB2b(p))];
    }
    if (lead.t === 'any') return meetsOf(zid).some((m) => !m.done) || tasksOf(zid).some((t) => !t.closed) ? [fixBtn('Fix in Zoho', () => openPerson(zid, lead))] : [];
    return [];
  };
  const rowBox = (place, zid, lead, onSync) => {
    const box = el('span', 'cc-zc-row');
    box.dataset.zcLive = '1';
    box.addEventListener('click', (e) => e.stopPropagation());
    const sync = () => { const parts = rowParts(zid, lead); box.replaceChildren(...parts); box.hidden = !parts.length; if (onSync) onSync(parts.length > 0); };
    box.ccZc = { sync };
    place(box);
    sync();
    return box;
  };
  const cidOf = (row) => {
    const a = row.querySelector('a[href*="/tab/Contacts/"]');
    const m = a && /\/tab\/Contacts\/(\d+)/.exec(a.getAttribute('href') || '');
    if (m) return m[1];
    const c = row.querySelector('[data-cid]');
    return c && /^\d+$/.test(c.dataset.cid || '') ? c.dataset.cid : null;
  };
  const QA_LEAD = {
    'c-dnc': { t: 'priority', to: '11' }, 'c-noprio': { t: 'pick', field: 'priority' }, 'c-noowner': { t: 'pick', field: 'assigned' },
    'c-li-conn': { t: 'li', to: 'Connected' }, 'c-li-pend': { t: 'li', to: 'Requested' }, 'c-fn-norole': { t: 'pick', field: 'roles' }, 'c-fn-prio': { t: 'pick', field: 'priority' },
    /* past meetings only Zoho holds (moved here from B2B Today on Dec 17, 2026): the row offers Completed for those meetings alone */
    'c-mtg-zohoonly': { t: 'meetings', only: 'zoho' },
  };
  const headsOf = (tbl) => [...tbl.querySelectorAll(':scope > thead th')].map((th) => one(th.textContent));
  const colOf = (heads, re) => heads.findIndex((h) => re.test(h));
  const tagTable = (tbl) => {
    let tag = '0';
    if (tbl.classList.contains('cc-b2-qtbl')) tag = 'queue';
    else if (tbl.closest('#qa-checklist')) { const open = document.querySelector('.cc-qa-check[aria-expanded="true"]'); const k = open && open.dataset.k; if (k && QA_LEAD[k]) tag = 'qa:' + k; }
    else {
      const heads = headsOf(tbl);
      if (colOf(heads, /^Referral Partner Deal/) >= 0 && colOf(heads, /^Contact Name/) >= 0) tag = 'pm';
      /* The two-way card's lists (B2B Today, Priority 3 panel): someone at Priority 3 with a reply on record is in a
         two-way conversation, so the row offers Priority 1 (Dec 9, 2026 Sales Engine call: a list and one button,
         with a person checking each one; nothing moves on its own). */
      else if (colOf(heads, /^Reply on record/) >= 0 && colOf(heads, /^Priority/) >= 0) tag = 'tw';
      /* Connected at Priority 3 with no reply to our last message in 45+ days (p3quiet.js): the row offers Priority 9. */
      else if (colOf(heads, /^Days with no reply/) >= 0 && colOf(heads, /^Next step/) >= 0) tag = 'quiet';
      /* Signed referral agreements and Priority 99 (p99check.js): a partner who signed the referral agreement in Zoho
         Sign is offered Priority 99; someone at Priority 99 with no signed agreement gets a Priority picker. */
      else if (colOf(heads, /^Signed$/) >= 0 && colOf(heads, /^Priority now$/) >= 0 && colOf(heads, /^Next step$/) >= 0) tag = 'p99';
      /* LinkedIn requests pending 45+ days, or no longer pending (p3check.js): Shruti moves them to Priority 9 from
         the row (Dec 21, 2026 Sales Engine call); someone who accepted is marked Connected instead. The row says why. */
      else if (colOf(heads, /^Request since$/) >= 0 && colOf(heads, /^Days$/) >= 0 && colOf(heads, /^Status$/) >= 0) tag = 'pend';
      else if (colOf(heads, /^What Zoho Sign holds$/) >= 0 && colOf(heads, /^Next step$/) >= 0) tag = 'p99no';
    }
    tbl.dataset.zct = tag;
  };
  const queueLead = (tr, zid) => {
    const tds = tr.children;
    if (tds.length < 8) return null;
    const cleanup = tds[2].classList.contains('cc-b2-closecell');
    if (!cleanup && !tr.querySelector('.cc-b2-reflag')) return null;
    const type = one(tds[2].textContent);
    const first = tds[6].firstChild;
    const action = one(first && first.nodeType === 3 ? first.nodeValue : '');
    const pool = queuePool().filter((a) => str(a.id) === zid && one(a.action) === action);
    const item = pool.find((a) => a.type === type) || pool[0];
    if (!item) return null;
    if (item.task_id) return { lead: { t: 'task', id: str(item.task_id), redate: /^Re-date/.test(action) }, cell: tds[6] };
    if (item.type !== 'Update Zoho') return null;
    const m = /^Move to Priority (\d+)$/.exec(action);
    if (m) return { lead: { t: 'priority', to: m[1], why: one(item.why_now) }, cell: tds[6] };
    if (/^Check the fit/.test(action)) return { lead: { t: 'pick', field: 'priority' }, cell: tds[6] };
    return null;
  };
  const mountRow = (tr, tag, heads) => {
    tr.dataset.zc = '1';
    const zid = cidOf(tr);
    if (!zid) return;
    let lead = null; let cell = null;
    if (tag === 'queue') { const q = queueLead(tr, zid); if (q) { lead = q.lead; cell = q.cell; } }
    else if (tag === 'pm') {
      const miss = tr.querySelector('.cc-pm-missing');
      if (miss && !miss.querySelector('small')) {
        const p = person(zid);
        if (p) { lead = { t: 'deal', types: [RP_TYPE], name: `${p.name}${p.account ? ' (' + p.account + ')' : ''}: ${RP_TYPE}`.slice(0, 120), next: 'Send the referral partner agreement', description: `From B2B Deals Created on the dashboard, ${todayText()}. Met, with no Referral Partner deal in Zoho.` }; cell = miss.closest('td'); }
      }
    } else if (tag === 'tw') {
      /* The button sits in the reply cell, so the Priority cell still reads as a number when the table is sorted. */
      const pc = tr.children[colOf(heads, /^Priority/)];
      const rc = tr.children[colOf(heads, /^Reply on record/)];
      const proof = one((rc || {}).textContent);
      if (pc && rc && one(pc.textContent) === 'P3' && proof && !/^None found/.test(proof)) { lead = { t: 'priority', to: '1', why: 'Reply on record: ' + proof.slice(0, 200) }; cell = rc; }
    } else if (tag === 'quiet') {
      const days = one((tr.children[colOf(heads, /^Days with no reply/)] || {}).textContent);
      lead = { t: 'priority', to: '9', why: `No reply to our last message in ${days} days` }; cell = tr.children[colOf(heads, /^Next step/)];
    } else if (tag === 'p99') {
      const on = one((tr.children[colOf(heads, /^Signed$/)] || {}).textContent);
      lead = { t: 'priority', to: '99', why: `Signed the referral agreement in Zoho Sign${on && on !== '—' && on !== 'Signed' ? ' on ' + on : ''}` };
      cell = tr.children[colOf(heads, /^Next step$/)];
    } else if (tag === 'pend') {
      lead = tr.dataset.zli ? { t: 'li', to: tr.dataset.zli } : { t: 'priority', to: '9', why: one(tr.dataset.zwhy) }; cell = tr.lastElementChild;
    } else if (tag === 'p99no') { lead = { t: 'pick', field: 'priority' }; cell = tr.children[colOf(heads, /^Next step$/)]; } else if (tag.startsWith('qa:')) {
      lead = QA_LEAD[tag.slice(3)]; cell = tr.lastElementChild;
      /* Mack's review on Quality Assurance: the Detail cell reads "Priority 5 → 1: …", so the row offers that Priority */
      if (tag === 'qa:c-fn-prio') { const m = /Priority \S+ → (1|3|5):\s*(.*)$/.exec(one(tr.textContent)); if (m) lead = { t: 'prio2', to: m[1], why: m[2].slice(0, 200) }; }
    }
    if (lead && cell) rowBox((box) => cell.append(box), zid, lead);
  };
  const mountRows = () => {
    document.querySelectorAll('table.cc-tbl:not([data-zct])').forEach(tagTable);
    document.querySelectorAll('table.cc-tbl[data-zct]:not([data-zct="0"])').forEach((tbl) => {
      const rows = tbl.querySelectorAll(':scope > tbody > tr:not([data-zc])');
      if (!rows.length) return;
      const heads = headsOf(tbl);
      rows.forEach((tr) => { try { mountRow(tr, tbl.dataset.zct, heads); } catch (err) { /* a row that cannot be read keeps its Zoho link */ } });
    });
    /* Mack's review lists on Founder Network Today (fn-today.js marks the table and each row): the suggested Priority
       with Other, or the role picker; the follow-up list carries the I sent it control from marks.js instead. */
    document.querySelectorAll('table[data-zrev] > tbody > tr[data-zid]:not([data-zc])').forEach((tr) => {
      tr.dataset.zc = '1';
      /* the last cell, or the place a row keeps for it (priocheck.js: beside what the Priority should be) */
      const kind = tr.closest('table').dataset.zrev; const zid = tr.dataset.zid; const cell = tr.querySelector('[data-zslot]') || tr.lastElementChild;
      const lead = kind === 'prio' && /^(1|3|5|9)$/.test(tr.dataset.zwant || '') ? { t: 'prio2', to: tr.dataset.zwant, why: tr.dataset.zwhy || '' }
        : kind === 'norole' ? { t: 'pick', field: 'roles' } : null;
      if (lead && cell && /^\d+$/.test(zid || '')) rowBox((box) => cell.append(box), zid, lead);
    });
    document.querySelectorAll('[data-zbulk="prio"]:not([data-zc])').forEach((slot) => { slot.dataset.zc = '1'; bulkBox(slot); });
    /* Founder Network Today marks its own rows and Create deal buttons (fn-today.js) */
    document.querySelectorAll('li.cc-ft-item[data-zfix]:not([data-zc])').forEach((li) => {
      li.dataset.zc = '1';
      const m = /^(roles|any):(\d+)$/.exec(li.dataset.zfix || '');
      const host = li.querySelector('.cc-ft-top');
      if (m && host) rowBox((box) => host.append(box), m[2], m[1] === 'roles' ? { t: 'pick', field: 'roles' } : { t: 'any' });
    });
    /* Add to B2B on Founder Network Today's people list (the overview's drop-down), in the Roles cell */
    document.querySelectorAll('#ft-list table.cc-ft-tbl > tbody > tr:not([data-zc])').forEach((tr) => {
      tr.dataset.zc = '1';
      const c = tr.querySelector('[data-cid]'); const zid = c && /^\d+$/.test(c.dataset.cid || '') ? c.dataset.cid : null;
      const cell = tr.children[4];
      if (zid && cell) rowBox((box) => cell.append(box), zid, { t: 'b2b' });
    });
    /* a need with no deal on Path to target (target.js): Create deal, filled in from the need; the row says so only for
       the deal made from this very need, since one person can have several */
    document.querySelectorAll('[data-zneed]:not([data-zc])').forEach((slot) => {
      slot.dataset.zc = '1';
      let d = null;
      try { d = JSON.parse(slot.dataset.zneed); } catch (err) { d = null; }
      if (!d || !/^\d+$/.test(str(d.zid))) return;
      rowBox((box) => slot.append(box), str(d.zid), { t: 'deal', types: [], only: true, name: str(d.name).slice(0, 120), next: str(d.next).slice(0, 100), description: str(d.description).slice(0, 2000) });
    });
    /* one fix named by the list that shows it (b2b-work.js): what it is, and for whom */
    document.querySelectorAll('[data-zlead]:not([data-zc])').forEach((slot) => {
      slot.dataset.zc = '1';
      let d = null;
      try { d = JSON.parse(slot.dataset.zlead); } catch (err) { d = null; }
      if (!d || !/^\d+$/.test(str(d.zid)) || !['task', 'priority', 'pick', 'li', 'deal'].includes(d.t)) return;
      const lead = d.t === 'deal' ? { t: 'deal', types: Array.isArray(d.types) ? d.types.map(str) : [], name: str(d.name).slice(0, 120), next: str(d.next).slice(0, 100), description: str(d.description).slice(0, 2000) }
        : { t: d.t, id: str(d.id), to: str(d.to), field: str(d.field), why: str(d.why).slice(0, 200), redate: Boolean(d.redate) };
      rowBox((box) => slot.append(box), str(d.zid), lead);
    });
    document.querySelectorAll('button.cc-ft-deal[data-zdeal]:not([data-zc])').forEach((b) => {
      b.dataset.zc = '1';
      let d = null;
      try { d = JSON.parse(b.dataset.zdeal); } catch (err) { d = null; }
      if (!d || !/^\d+$/.test(str(d.zid))) return;
      const types = d.kind === 'partner' ? [RP_TYPE] : d.kind === 'platform' ? [PP_TYPE] : [];
      rowBox((box) => b.after(box), str(d.zid), { t: 'deal', types, name: str(d.name).slice(0, 120), next: str(d.next).slice(0, 100), description: str(d.description).slice(0, 2000) }, (on) => { b.hidden = on; });
    });
  };

  /* ---------- the brief ---------- */
  const sinceLine = (zid) => {
    const bits = ['Priority', 'LI_Connect', 'Assigned', 'Relationship_Type', 'Tag'].map((f) => { const e = known.get(zid + '|' + f); return e && e.src === 'log' ? `${FIELD_NAME[f]} is now ${(FIELD_FMT[f])(e.v)} (${e.by}, ${stampF(e.at)})` : null; }).filter(Boolean);
    return bits.length ? 'Changed in Zoho from the dashboard since this page was built: ' + bits.join('; ') + '.' : '';
  };
  const briefBox = () => {
    const pnl = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-panel');
    if (!pnl || pnl.querySelector('.cc-zc-brief')) return;
    const head = pnl.querySelector('.cc-fd-head');
    const a = head && head.querySelector('a[href*="/Contacts/"]');
    const m = a && /\/Contacts\/(\d+)/.exec(a.getAttribute('href') || '');
    if (!m) return;
    const zid = m[1];
    const after = pnl.querySelector('.cc-ask-brief') || pnl.querySelector('.cc-fd-ins') || head;
    const since = sinceLine(zid);
    if (!state.can) {
      if (!since) return;
      const note = el('p', 'cc-zc-brief cc-zc-since', since);
      after.after(note);
      return;
    }
    const p = person(zid);
    if (!p) return;
    const st = ps(zid);
    const box = el('details', 'cc-zc-brief');
    box.open = st.open;
    box.addEventListener('toggle', () => { st.open = box.open; });
    const sum = el('summary');
    sum.append(el('span', 'cc-zc-sumtitle', 'Change in Zoho'), el('span', 'cc-zc-sumnow', `${fmtPriority(p.priority)} · LI Connect: ${fmtPlain(p.li)} · Assigned: ${fmtOwner(p.assigned)}`));
    box.append(sum);
    if (since) box.append(el('p', 'cc-zc-since', since));
    const pn = panel(zid, null);
    box.append(pn.root);
    box.dataset.zcLive = '1';
    box.ccZc = { sync: () => { const q = person(zid); if (q) sum.lastChild.textContent = `${fmtPriority(q.priority)} · LI Connect: ${fmtPlain(q.li)} · Assigned: ${fmtOwner(q.assigned)}`; const s = sinceLine(zid); const old = box.querySelector(':scope > .cc-zc-since'); if (old) old.remove(); if (s) sum.after(el('p', 'cc-zc-since', s)); } };
    after.after(box);
  };

  /* ---------- "Now …" beside every row for a person changed since the build ---------- */
  const markText = (zid) => {
    const bits = []; let by = null; let at = null;
    const take = (f, text) => { const e = known.get(zid + '|' + f); if (!e || e.src !== 'log') return; bits.push(text(e.v)); if (!at || e.at > at) { at = e.at; by = e.by; } };
    take('Priority', (v) => fmtPriority(v));
    take('LI_Connect', (v) => 'LI Connect ' + fmtPlain(v));
    take('Assigned', (v) => (v ? 'Assigned ' + v : 'Not assigned'));
    take('Relationship_Type', () => 'Relationship Type changed');
    take('Tag', (v) => (v ? 'In B2B' : 'Not in B2B'));
    return bits.length ? { text: 'Now ' + bits.join(' · '), title: `Changed in Zoho from the dashboard by ${by}, ${stampF(at)}. This list catches up at the next rebuild.` } : null;
  };
  const markAll = () => {
    const want = new Map();
    known.forEach((e, k) => { if (e.src !== 'log') return; const [rec, f] = k.split('|'); if (!FIELD_NAME[f] || !['Priority', 'LI_Connect', 'Assigned', 'Relationship_Type', 'Tag'].includes(f) || want.has(rec)) return; const t = markText(rec); if (t) want.set(rec, t); });
    document.querySelectorAll('.cc-zc-mark').forEach((n) => { const w = want.get(n.dataset.cid); if (!w) n.remove(); else if (n.textContent !== w.text) { n.textContent = w.text; n.title = w.title; } });
    want.forEach((w, cid) => {
      document.querySelectorAll(`.cc-rl[data-cid="${cid}"]`).forEach((box) => {
        const nx = box.nextElementSibling;
        if (nx && nx.classList.contains('cc-zc-mark')) return;
        const n = el('span', 'cc-zc-mark', w.text); n.dataset.cid = cid; n.title = w.title;
        box.after(n);
      });
    });
  };

  /* ---------- keeping the page in step ---------- */
  function refreshUI() {
    document.body.classList.toggle('cc-zc-can', state.can);
    document.querySelectorAll('[data-zc-live]').forEach((n) => { if (n.ccZc) { try { n.ccZc.sync(); } catch (err) { /* one stale row never stops the rest */ } } });
    /* tabs that draw their own Zoho values (Platform Providers) redraw on this */
    try { window.dispatchEvent(new Event('cc-zc-change')); } catch (err) { /* nothing listens */ }
    queue();
  }
  let queued = false;
  const scan = () => {
    queued = false;
    load(false);
    if (!state.loaded) return;
    try { if (state.can) mountRows(); } catch (err) { /* the lists still work without the buttons */ }
    try { briefBox(); } catch (err) { /* the brief still opens without it */ }
    try { markAll(); } catch (err) { /* marks are a courtesy */ }
  };
  function queue() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(scan); } }
  const start = () => {
    scan();
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    setInterval(() => { if (!document.hidden) load(false); }, 60000);
    if (typeof dash.onData === 'function') dash.onData(() => { if (pd.open) refreshUI(); else queue(); });
  };
  /* A signed client deal the team confirms is finished (ops.js, the Accounting tab): Closed to Work Completed, the one
     stage move the backend allows (backend/zoho.js deal_stage), confirmed like every other change. */
  const setDealStage = (d) => runField({ kind: 'deal_stage', id: str(d.id), field: 'Stage', value: str(d.to || 'Work Completed'), expect: str(d.from || 'Closed'), label: 'Stage', fmt: fmtPlain,
    who: str(d.name || 'Deal') + (d.account ? ' · ' + str(d.account) : ''), note: 'This moves the deal to Work Completed in Zoho now, under your name in the dashboard’s log. Accounting then collects what is owed and settles any commission. It can be undone from here.' });
  /* Partner Tier on a company (Platform Providers, partners.js): one value on one Account, confirmed like every change. */
  const setAccountTier = (a) => runField({ kind: 'account_tier', id: str(a.id), field: 'Partner_Tier', value: a.to || null, expect: a.from || null, label: 'Partner Tier', fmt: FIELD_FMT.Partner_Tier,
    who: str(a.name || 'Company'), note: 'This sets the company’s Partner Tier in Zoho now, under your name in the dashboard’s log. It decides the company’s place on Platform Providers for everyone. It can be undone from here.' });
  /* the value the page should show for a field, counting changes made since the build */
  const valueOf = (record, field, fallback) => cur(str(record), field, fallback);
  window.CC_ZCHANGE = { open: openPerson, reload: () => load(true), state: () => ({ loaded: state.loaded, can: state.can, changes: state.log.length }), setDealStage, ready: () => load(false),
    /* a new Contact for someone the team talks with who is not in Zoho (nonzoho.js; Hemang, Dec 22, 2026) */
    createContact: async (value, key) => { const j = await call('POST', '/changes', { kind: 'contact_create', value, key }); absorb(j.change); return j; },
    linkContact: async (id, value, key) => { const j = await call('POST', '/changes', { kind: 'contact_link', id, value, key }); absorb(j.change); return j; },
    options: () => state.options, newKey,
    /* one field of one deal (deal-edit.js, which asks first in its own dialog): written, logged and laid over the page */
    saveField: async ({ kind, id, field, value, expect, key }) => {
      try {
        const j = await call('POST', '/changes', { kind, id, value, expect, key });
        if (j.unchanged) { learn(id, field, j.current); refreshUI(); } else absorb(j.change);
        return j;
      } catch (err) { if (err.code === 'moved' && err.has) { learn(id, field, err.current); refreshUI(); } throw err; }
    },
    toast: (text, change, extra) => showToast(text, change, extra), undoable, isKnown: (record, field) => { const e = known.get(str(record) + '|' + field); return Boolean(e && e.src === 'log'); },
    setAccountTier, valueOf, log: () => state.log.slice(), undo: (c) => undo(c), can: () => state.can, describe, tiers: () => opt('tier', ['Premium', 'Second tier', 'Pursue', 'Not a platform provider']) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

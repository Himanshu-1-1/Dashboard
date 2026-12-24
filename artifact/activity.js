/* Activity (public passcode-locked site only; loaded last).

   Two parts in one file.

   1. The tally. While a signed-in person is active (the page is the visible browser tab and they moved, typed,
      scrolled or clicked in the last minute), every 5 seconds are credited to the section they are on: the card
      under the pointer, else the card filling most of the window, else the dialog that is open. A contact brief
      opened and a list opened are noted with the time. About once a minute the tally goes to the backend
      (backend/activity.js). Nothing a person types is ever read: no search text, no Ask Claude question, no message.

   2. The log. Only for the people the backend names as viewers: an Activity button beside the search, opening a
      dialog with who was here and when, where the time went, what was opened and what was changed.

   A self-contained add-on: it watches the page and changes none of the other files. Undo: drop the two files. */
(() => {
  'use strict';
  if (window.CC_ACTIVITY) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');
  if (!base()) return;

  const TZ = { CT: 'America/Chicago', IST: 'Asia/Kolkata' };
  const TICK_S = 5;
  const IDLE_MS = 60 * 1000;
  const FLUSH_MS = 60 * 1000;
  const VISIT_GAP_MS = 30 * 60 * 1000;
  const ROW_CAP_S = 1800;
  const TAB_RE = /^[a-z][a-z0-9-]{0,23}$/;
  const SECTION_SEL = '.cc-card, section, article';
  /* the dialog on top wins; listed top-most first */
  const DIALOGS = [['cc-zc-confirm', 'Change in Zoho'], ['cc-zc-dlg', 'Change in Zoho'], ['cc-act-dlg', 'Activity log'], ['cc-health-dlg', 'Data health'], ['cc-dl-dlg', 'What the drafts have learned'], ['cc-ask-dlg', 'Ask Claude'], ['cc-fd-dlg', 'Contact brief'], ['cc-fx-drawer', 'Person profile']];

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const str = (v) => (v == null ? '' : String(v));
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();

  const ident = async () => {
    const u = window.CC_USER;
    if (u && u.name && u.auth) return { user: u.name, auth: u.auth };
    return null;
  };

  /* ====================================================================== the tally */
  const newVisit = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return 'v-' + [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); };
  const T = { visit: newVisit(), lastActive: Date.now(), acc: new Map(), opens: [], sent: false, pause: 0, dead: false, busy: false, id: null, viewer: false, brief: null, place: null, px: -1, py: -1, pt: 0, lastTry: 0, findAt: 0, logged: new Map() };

  const locked = () => document.body.classList.contains('cc-locked');
  const visible = (n) => { if (!n || !n.isConnected) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  /* ---------- where the person is ---------- */
  const labels = new WeakMap();
  const labelOf = (card) => {
    const hit = labels.get(card);
    const h = card.querySelector('h2, h3, h4');
    const raw = h ? one(h.textContent) : '';
    if (hit && hit.raw === raw) return hit.label;
    /* a count in brackets at the end of a heading changes through the day; the section is the same one */
    const label = (raw.replace(/\s*\([^()]*\)\s*$/, '').trim() || 'Top of the tab').slice(0, 80);
    labels.set(card, { raw, label });
    return label;
  };
  const cardOf = (node, page) => {
    let hit = null;
    for (let n = node; n && n !== page; n = n.parentElement) if (n.matches && n.matches(SECTION_SEL)) hit = n;
    return hit;
  };
  const sectionInView = (page) => {
    const vw = window.innerWidth; const vh = window.innerHeight;
    if (Date.now() - T.pt < IDLE_MS && T.px >= 0 && T.px < vw && T.py >= 0 && T.py < vh) {
      const under = document.elementFromPoint(T.px, T.py);
      if (under && page.contains(under)) { const c = cardOf(under, page); if (c) return c; }
    }
    let best = null; let area = 0;
    page.querySelectorAll(SECTION_SEL).forEach((c) => {
      const up = c.parentElement && c.parentElement.closest(SECTION_SEL);
      if (up && up !== page && page.contains(up)) return;
      const r = c.getBoundingClientRect();
      const a = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
      if (a > area) { area = a; best = c; }
    });
    return best;
  };
  const tabNow = () => {
    const t = document.querySelector('.cc-tab[aria-selected="true"]');
    const id = t && t.dataset ? str(t.dataset.tab) : '';
    return TAB_RE.test(id) ? id : 'overview';
  };
  const where = (from) => {
    const tab = tabNow();
    const open = [...document.querySelectorAll('dialog[open]')];
    if (open.length && !(from && !from.closest('dialog'))) {
      for (const [cls, label] of DIALOGS) if (open.some((d) => d.classList.contains(cls))) return { tab, section: label, card: null };
      return { tab, section: 'A dialog', card: null };
    }
    const pv = document.getElementById('cc-pv');
    if (pv && !pv.hidden && visible(pv)) return { tab: 'ref', section: 'Partner view', card: null };
    const page = document.getElementById(tab);
    if (!page || page.hidden) return { tab, section: 'Top of the tab', card: null };
    const card = from && page.contains(from) ? cardOf(from, page) : sectionInView(page);
    return { tab, section: card ? labelOf(card) : 'Top of the tab', card };
  };

  /* ---------- activity ---------- */
  const add = (tab, section, secs) => {
    const k = tab + '\n' + section;
    T.acc.set(k, Math.min(ROW_CAP_S, (T.acc.get(k) || 0) + secs));
  };
  const mark = () => {
    const now = Date.now();
    if (now - T.lastActive > VISIT_GAP_MS && T.sent) { flush(); T.visit = newVisit(); T.sent = false; T.brief = null; }
    T.lastActive = now;
  };
  const tick = () => {
    if (T.dead || locked() || document.visibilityState !== 'visible') return;
    if (Date.now() - T.lastActive > IDLE_MS) return;
    let p;
    try { p = where(null); } catch (err) { return; }
    if (p.card || !document.querySelector('dialog[open]')) T.place = p;
    add(p.tab, p.section, TICK_S);
    if (!T.sent && Date.now() - T.lastTry > 15000) flush();
  };

  /* ---------- a brief opened ---------- */
  const briefZid = () => {
    const a = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-head a[href*="/Contacts/"]');
    const m = a && /\/Contacts\/(\d{6,24})/.exec(a.getAttribute('href') || '');
    return m ? m[1] : null;
  };
  const pushOpen = (o) => { if (T.opens.length < 200) T.opens.push({ ...o, at: new Date().toISOString() }); };
  const scanBrief = () => {
    if (locked()) return;
    const zid = briefZid();
    if (zid === T.brief) return;
    T.brief = zid;
    if (!zid) return;
    const from = Date.now() - T.findAt < 4000 ? { tab: tabNow(), section: 'Search' } : click && Date.now() - click.t < 4000 ? click.place : T.place;
    /* a demo login's briefs are of made-up people the reader's own data does not hold, so their name goes along;
       a teammate's brief is named from the reader's data and sends none */
    const head = window.__DEMO_LIVE__ ? document.querySelector('dialog.cc-fd-dlg[open] h2') : null;
    pushOpen({ kind: 'brief', tab: from ? from.tab : tabNow(), section: from ? from.section : null, ref: zid, ...(head ? { label: (head.textContent || '').trim().slice(0, 120) } : {}) });
  };

  /* ---------- a list opened ----------
     A click that reveals a list: a block that was hidden and now shows (the drill under a card, a tile's people),
     a titled panel with its own Close button swapped in, a folded block opened, or a control that reports itself
     expanded. It is named by its own heading, else by the control that opened it. A chip that only filters a card
     reveals nothing new and is not counted. */
  let click = null;
  const NO_LIST = '#lg-root, #cc-find, .cc-act-dlg, .cc-health-dlg, .cc-dl-dlg, .cc-dl-used, .cc-sent, #cc-health, .cc-ask-dlg, .cc-ask-brief, .cc-ask-draft, .cc-zc-confirm, .cc-zc-dlg, .cc-zc-brief, #cc-gate';
  const HEAD_SEL = 'h2, h3, h4, h5';
  const titleText = (h) => one(h.textContent).slice(0, 120);
  const ctlLabel = (ctl) => {
    const a = one(ctl.getAttribute('aria-label'));
    if (/[A-Za-z]{3}/.test(a)) return a.slice(0, 80);
    const line = str(ctl.innerText || ctl.textContent).split('\n').map(one).find((l) => /[A-Za-z]{3}/.test(l));
    return (line || '').slice(0, 80);
  };
  const closable = (h) => { const box = h.parentElement; return Boolean(box && [...box.querySelectorAll('button')].some((x) => one(x.textContent) === 'Close')); };
  const pushList = (c, title) => {
    const label = one(title);
    if (!label || label.replace(/\s*\([^()]*\)\s*$/, '') === c.place.section) return;
    const key = c.place.tab + '|' + label.replace(/\d+/g, '#');
    const now = Date.now();
    if (now - (T.logged.get(key) || 0) < 20000) return;
    T.logged.set(key, now);
    if (T.logged.size > 400) T.logged.clear();
    pushOpen({ kind: 'list', tab: c.place.tab, section: c.place.section, label });
  };
  const settle = (c) => {
    if (c.done || locked()) return;
    c.done = true;
    const sum = c.el.closest('summary');
    if (sum && sum.parentElement && sum.parentElement.tagName === 'DETAILS') { if (sum.parentElement.open) pushList(c, titleText(sum)); return; }
    const inDialog = c.el.closest('dialog');
    const ok = (n) => n.isConnected && n !== c.el && !n.contains(c.el) && !c.el.contains(n) && !n.matches('.cc-page, dialog, [role="tooltip"]') && !n.closest(NO_LIST) && (n.closest('dialog') || null) === (inDialog || null) && visible(n);
    const found = [];
    const take = (t) => { if (t && !found.includes(t) && found.length < 2) found.push(t); };
    c.shown.filter(ok).forEach((r) => {
      const h = r.querySelector(HEAD_SEL);
      take(h ? titleText(h) : ctlLabel(c.el));
    });
    c.roots.filter(ok).forEach((r) => {
      const h = r.matches(HEAD_SEL) ? r : r.querySelector(HEAD_SEL);
      if (h && closable(h)) take(titleText(h));
    });
    if (!found.length && c.el.isConnected && c.el.getAttribute('aria-expanded') === 'true') take(ctlLabel(c.el));
    found.forEach((t) => pushList(c, t));
  };
  document.addEventListener('click', (e) => {
    mark();
    const target = e.target instanceof Element ? e.target : null;
    if (!target || !e.isTrusted || locked()) return;
    const ctl = target.closest('button, a, summary, [role="button"], [tabindex], tr');
    if (!ctl || ctl.closest(NO_LIST) || ctl.closest('.cc-tab, .cc-tabs')) { click = null; return; }
    let place;
    try { place = where(ctl); } catch (err) { return; }
    const c = { t: Date.now(), el: ctl, place, roots: [], shown: [], done: false };
    click = c;
    setTimeout(() => settle(c), 800);
  }, true);

  let scanTimer = 0;
  const queueScan = () => { if (scanTimer) return; scanTimer = setTimeout(() => { scanTimer = 0; try { scanBrief(); } catch (err) { /* the next change tries again */ } }, 250); };
  new MutationObserver((list) => {
    queueScan();
    const c = click;
    if (!c || c.done || Date.now() - c.t > 1500 || c.roots.length > 80) return;
    list.forEach((m) => {
      if (m.type === 'childList') m.addedNodes.forEach((n) => { if (n.nodeType === 1 && c.roots.length <= 80) c.roots.push(n); });
      else if (m.attributeName === 'hidden' && !m.target.hidden && c.shown.length <= 20) c.shown.push(m.target);
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });

  /* ---------- sending ---------- */
  const restore = (views, opens) => {
    views.forEach((v) => add(v.tab, v.section, v.secs));
    T.opens = opens.concat(T.opens).slice(0, 200);
  };
  const send = (id) => {
    const views = [...T.acc].map(([k, secs]) => { const i = k.indexOf('\n'); return { tab: k.slice(0, i), section: k.slice(i + 1), secs }; });
    const opens = T.opens.slice(0, 40);
    if (T.sent && !views.length && !opens.length) return;
    const visit = T.visit;
    T.acc = new Map();
    T.opens = T.opens.slice(opens.length);
    T.busy = true;
    T.lastTry = Date.now();
    fetch(base() + '/activity', { method: 'POST', keepalive: true, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth }, body: JSON.stringify({ visit, views, opens }) })
      .then(async (res) => {
        if (res.ok) {
          if (visit === T.visit) T.sent = true;
          let j = null;
          try { j = await res.json(); } catch (err) { j = null; }
          if (j && j.viewer && !T.viewer) { T.viewer = true; mountViewer(); }
          return;
        }
        if (res.status === 404 || res.status === 405) { T.dead = true; return; }
        if (res.status === 409) { if (visit === T.visit) { T.visit = newVisit(); T.sent = false; } restore(views, opens); return; }
        if (res.status === 401 || res.status === 403) {
          T.pause = Date.now() + 5 * 60 * 1000; T.id = null;
          /* a session the backend no longer takes: the page asks whether this person was signed out or removed */
          if (res.status === 401 && window.CC_SIGNIN && typeof window.CC_SIGNIN.recheck === 'function') window.CC_SIGNIN.recheck();
        }
        else if (res.status === 400 || res.status === 413) return;
        restore(views, opens);
      })
      .catch(() => { restore(views, opens); })
      .finally(() => { T.busy = false; });
  };
  function flush() {
    if (T.dead || T.busy || locked() || Date.now() < T.pause) return;
    if (T.id) { send(T.id); return; }
    T.lastTry = Date.now();
    ident().then((id) => { if (id && !T.busy) { T.id = id; send(id); } }).catch(() => {});
  }

  const touch = (e) => { mark(); const t = e.target instanceof Element ? e.target : null; if (e.type !== 'wheel') T.findAt = t && t.closest('#cc-find') ? Date.now() : 0; };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, touch, { capture: true, passive: true }));
  window.addEventListener('scroll', mark, { capture: true, passive: true });
  window.addEventListener('pointermove', (e) => { T.px = e.clientX; T.py = e.clientY; T.pt = Date.now(); mark(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else mark(); });
  window.addEventListener('pagehide', flush);
  setInterval(tick, TICK_S * 1000);
  setInterval(flush, FLUSH_MS);

  /* ====================================================================== the log (viewers only) */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']];
  const SHARED = 'Shared passcode';
  const V = { range: '7', who: '', tz: 'CT', data: null, err: '', busy: false, seq: 0, openVisits: new Set(), more: {} };

  const dayOf = (d, tz) => d.toLocaleDateString('en-CA', { timeZone: tz });
  const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayLabel = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const timeF = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { timeZone: TZ[V.tz], hour: 'numeric', minute: '2-digit' }); };
  const stampF = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { timeZone: TZ[V.tz], month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const durF = (secs) => { const s = Math.max(0, Math.round(Number(secs) || 0)); if (!s) return '0 min'; if (s < 60) return 'under 1 min'; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
  const personF = (u) => (u === 'Team' ? SHARED : u);
  const tabTitles = () => { const m = new Map(); document.querySelectorAll('.cc-tab[data-tab]').forEach((t) => m.set(t.dataset.tab, one(t.textContent))); return m; };
  const roster = () => {
    try { const d = window.dash && window.dash.data('qa_contact_rows'); return d && d.status === 'ok' && Array.isArray(d.data) ? new Map(d.data.map((r) => [str(r.id), r])) : new Map(); } catch (err) { return new Map(); }
  };

  const rangeDays = () => {
    const today = dayOf(new Date(), TZ.CT);
    if (V.range === 'today') return { from: today, to: today };
    if (V.range === 'yesterday') { const y = addDays(today, -1); return { from: y, to: y }; }
    return { from: addDays(today, -(Number(V.range) - 1)), to: today };
  };
  const load = async () => {
    const seq = (V.seq += 1);
    V.busy = true; V.err = ''; draw();
    try {
      const id = T.id || (await ident());
      if (!id) throw new Error('Sign in again to see the log.');
      const r = rangeDays();
      const res = await fetch(`${base()}/activity?from=${r.from}&to=${r.to}`, { headers: { 'x-cc-user': id.user, 'x-cc-auth': id.auth }, cache: 'no-store' });
      const j = await res.json().catch(() => null);
      if (seq !== V.seq) return;
      if (!res.ok || !j || !j.ok) throw new Error(res.status === 404 ? 'This login cannot see the log.' : 'The log could not be read. Try again.');
      V.data = j;
    } catch (err) {
      if (seq !== V.seq) return;
      V.err = err && err.message ? err.message : 'The log could not be read. Try again.';
    }
    V.busy = false; draw();
  };

  const dlg = el('dialog', 'cc-act-dlg');
  dlg.setAttribute('aria-labelledby', 'cc-act-title');
  const panel = el('div', 'cc-act-panel');
  /* a log, not a work list: no LinkedIn and Zoho icons beside each name */
  panel.dataset.norl = '1';
  dlg.append(panel);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { if (location.hash === '#activity') history.replaceState(null, '', location.pathname + location.search); });

  const chips = (items, current, pick, label) => {
    const box = el('div', 'cc-act-chips'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
    items.forEach(([v, text]) => { const b = btn('cc-chip' + (v === current ? ' cc-act-on' : ''), text, () => pick(v)); b.setAttribute('aria-pressed', v === current ? 'true' : 'false'); box.append(b); });
    return box;
  };
  const table = (heads, rows, cls) => {
    const wrap = el('div', 'cc-act-scroll');
    const t = el('table', 'cc-tbl cc-act-tbl' + (cls ? ' ' + cls : '')); t.dataset.nosort = '1';
    const hr = el('tr');
    heads.forEach((h) => { const th = el('th', h.num ? 'cc-num' : null, h.text); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr);
    const tb = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr', r.cls || null);
      r.cells.forEach((c, i) => {
        const td = el('td', heads[i] && heads[i].num ? 'cc-num' : null);
        if (r.span && i === 0) td.colSpan = r.span;
        if (c instanceof Node) td.append(c); else td.textContent = str(c);
        tr.append(td);
      });
      tb.append(tr);
    });
    t.append(thead, tb); wrap.append(t);
    return wrap;
  };
  const block = (title, sub) => {
    const s = el('section', 'cc-act-block');
    const h = el('h3', null, title);
    s.append(h);
    if (sub) s.append(el('p', 'cc-act-sub', sub));
    return s;
  };
  const capped = (key, rows, n, redraw) => {
    if (rows.length <= n || V.more[key]) return { rows, foot: rows.length > n ? btn('cc-go', 'Show fewer', () => { V.more[key] = false; redraw(); }) : null };
    return { rows: rows.slice(0, n), foot: btn('cc-go', `Show all ${rows.length}`, () => { V.more[key] = true; redraw(); }) };
  };
  const personNode = (zid, people, o, demo) => {
    /* opened by a demo login (a prospect): a made-up person, named as the demo named them, with nothing to open */
    if (o && demo && demo.has(o.user)) return el('span', 'cc-act-dim', `${str(o.label) || 'a made-up person'} (made up, in the demo)`);
    const p = people.get(str(zid));
    if (!p) { const a = el('a', 'cc-act-link', 'Open in Zoho'); a.href = ZOHO + 'Contacts/' + zid; a.target = '_blank'; a.rel = 'noopener'; return a; }
    const b = btn('cc-act-link', p.name || 'Contact', () => { if (window.CC_BRIEF) { dlg.close(); window.CC_BRIEF(str(zid)); } });
    b.dataset.cid = str(zid);
    if (p.account) { const w = el('span'); w.append(b, el('span', 'cc-act-dim', ' · ' + p.account)); return w; }
    return b;
  };
  /* a change on a deal or a company names that record and opens it, never a person who does not exist under its id */
  const recordNode = (module, id) => {
    const rows = (ds) => { try { const d = window.dash.data(ds); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };
    const r = module === 'Deals' ? rows('deals_tagged').find((x) => str(x.id) === str(id)) : rows('qa_account_rows').find((x) => str(x.id) === str(id));
    const a = el('a', 'cc-act-link', (r && str(r.deal || r.name || r.account)) || (module === 'Deals' ? 'A deal' : 'A company'));
    a.href = `${ZOHO}${module === 'Deals' ? 'Potentials' : 'Accounts'}/${id}`; a.target = '_blank'; a.rel = 'noopener';
    return a;
  };
  const placeF = (v) => [v.city, v.region, v.country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ') || 'Not known';
  const FIELD = { Priority: 'Priority', LI_Connect: 'LI Connect', Assigned: 'Assigned', Relationship_Type: 'Relationship Type', Status: 'Task status', Due_Date: 'Task due date', Meeting_Status: 'Meeting Status', Stage: 'Deal stage', Amount: 'Amount', Next_Step: 'Next step', Partner_Tier: 'Partner Tier', Tag: 'B2B tag' };
  const valF = (v) => (v == null || v === '' ? 'empty' : Array.isArray(v) ? (v.length ? v.join(', ') : 'empty') : typeof v === 'object' ? str(v.name || v.Deal_Name || 'set') : str(v));
  const changeF = (c) => (c.kind === 'deal_create' ? 'Deal created: ' + valF(c.new) : c.kind === 'contact_create' ? 'Contact added: ' + [c.new && c.new.first, c.new && c.new.last].filter(Boolean).join(' ') : c.kind === 'contact_link' ? (c.undo_of != null ? 'Undo: ' : '') + 'Linked to ' + (c.about || 'a contact') + ': ' + Object.keys((c.undo_of != null ? c.old : c.new) || {}).join(', ') : `${c.undo_of != null ? 'Undo: ' : ''}${FIELD[c.field] || c.field}: ${valF(c.old)} → ${valF(c.new)}`);
  const HOW = { hand: 'Edited the suggested message by hand', claude: 'Had Claude revise the suggested message', written: 'Had Claude write a message', discard: 'Discarded the edited message' };

  function draw() {
    if (!dlg.open) return;
    const keepScroll = panel.scrollTop;
    const head = el('header', 'cc-act-head');
    const h = el('h2', null, 'Activity'); h.id = 'cc-act-title';
    const tools = el('div', 'cc-act-tools');
    tools.append(
      chips(RANGES, V.range, (v) => { V.range = v; V.more = {}; V.openVisits.clear(); load(); }, 'Days'),
      chips([['CT', 'Central time'], ['IST', 'India time']], V.tz, (v) => { V.tz = v; draw(); }, 'Time zone'),
      btn('cc-chip', 'Refresh', load), btn('cc-chip', 'Close', () => dlg.close()),
    );
    head.append(h, tools);
    const parts = [head];
    const d = V.data;
    if (V.err) parts.push(el('p', 'cc-act-err', V.err));
    if (!d) { parts.push(el('p', 'cc-act-sub', V.busy ? 'Reading the log…' : 'Nothing loaded yet.')); panel.replaceChildren(...parts); return; }

    const people = roster();
    const tabs = tabTitles();
    const tabF = (id) => tabs.get(id) || id;
    const users = [...new Set([...d.visits, ...d.views, ...d.opens, ...d.changes, ...d.drafts, ...d.asks].map((r) => r.user))];
    if (V.who && !users.includes(V.who)) V.who = '';
    const mine = (r) => !V.who || r.user === V.who;
    const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);
    const stat = (u) => {
      const views = d.views.filter((r) => r.user === u);
      const visits = d.visits.filter((r) => r.user === u);
      const last = [...visits.map((v) => v.last), ...d.changes.filter((c) => c.user === u).map((c) => c.at)].sort().pop() || '';
      return { user: u, secs: sum(views, (r) => r.secs), visits: visits.length, last, changes: d.changes.filter((c) => c.user === u && c.state === 'done').length, drafts: d.drafts.filter((c) => c.user === u).length, asks: sum(d.asks.filter((a) => a.user === u), (a) => a.n), briefs: d.opens.filter((o) => o.user === u && o.kind === 'brief').length };
    };
    const stats = users.map(stat).sort((a, b) => b.secs - a.secs || b.visits - a.visits || a.user.localeCompare(b.user));
    /* demo logins (one per prospect, the Logins screen): set apart, since what they looked at is the point of the log */
    const demoSet = new Set(Array.isArray(d.demo) ? d.demo : []);

    const oneDay = d.from === d.to;
    parts.push(el('p', 'cc-act-sub', `${oneDay ? dayLabel(d.from) : `${dayLabel(d.from)} to ${dayLabel(d.to)}`}. Days are Central-time days; clock times are shown in ${V.tz === 'CT' ? 'Central time' : 'India time'}.${V.busy ? ' Refreshing…' : ''}`));

    /* who was here */
    const cards = el('div', 'cc-act-people'); cards.setAttribute('role', 'group'); cards.setAttribute('aria-label', 'People');
    const card = (key, name, lines) => {
      const b = btn('cc-act-person' + (V.who === key ? ' cc-act-on' : ''), null, () => { V.who = key; V.more = {}; draw(); });
      b.setAttribute('aria-pressed', V.who === key ? 'true' : 'false');
      b.append(el('strong', null, name));
      lines.forEach((l) => b.append(el('span', null, l)));
      return b;
    };
    cards.append(card('', 'Everyone', [`${stats.filter((s) => s.visits || s.secs).length} login${stats.filter((s) => s.visits || s.secs).length === 1 ? "" : "s"} seen`, `${durF(sum(stats, (s) => s.secs))} active`, `${sum(stats, (s) => s.changes)} changes to Zoho`]));
    stats.forEach((s) => cards.append(card(s.user, personF(s.user), [...(demoSet.has(s.user) ? ['Demo login (a prospect)'] : []), s.last ? `Last active ${stampF(s.last)}` : 'No visit in these days', `${s.visits} visit${s.visits === 1 ? '' : 's'} · ${durF(s.secs)} active`, `${s.briefs} brief${s.briefs === 1 ? '' : 's'} · ${s.changes} change${s.changes === 1 ? '' : 's'} · ${s.asks} ask${s.asks === 1 ? '' : 's'}`])));
    parts.push(cards);
    if (!users.length) {
      parts.push(el('p', 'cc-act-empty', 'Nothing was recorded on these days. The log starts on the day it was switched on.'));
      panel.replaceChildren(...parts); return;
    }
    const whoName = V.who ? personF(V.who) : 'everyone';

    /* where the time went */
    const views = d.views.filter(mine);
    const total = sum(views, (r) => r.secs);
    const byTab = new Map();
    views.forEach((r) => {
      if (!byTab.has(r.tab)) byTab.set(r.tab, { tab: r.tab, secs: 0, sections: new Map() });
      const t = byTab.get(r.tab); t.secs += r.secs;
      if (!t.sections.has(r.section)) t.sections.set(r.section, { section: r.section, secs: 0, users: new Map() });
      const s = t.sections.get(r.section); s.secs += r.secs; s.users.set(r.user, (s.users.get(r.user) || 0) + r.secs);
    });
    const tabsSorted = [...byTab.values()].sort((a, b) => b.secs - a.secs);
    const top = tabsSorted.length ? Math.max(...tabsSorted.map((t) => Math.max(...[...t.sections.values()].map((s) => s.secs)))) : 0;
    const bar = (secs, strong) => { const w = el('span', 'cc-act-bar' + (strong ? ' cc-act-bar-tab' : '')); const f = el('i'); f.style.width = (top ? Math.max(1.5, Math.min(100, (100 * secs) / top)) : 0) + '%'; w.append(f); return w; };
    const timeBlock = block(`Where the time went: ${whoName}`, total ? `${durF(total)} of active time across ${tabsSorted.length} tab${tabsSorted.length === 1 ? '' : 's'}. Each tab is followed by its sections, longest first.` : null);
    if (!total) timeBlock.append(el('p', 'cc-act-empty', 'No time on the dashboard in these days.'));
    else {
      const rows = [];
      tabsSorted.forEach((t) => {
        rows.push({ cls: 'cc-act-tabrow', cells: [tabF(t.tab), durF(t.secs), `${Math.round((100 * t.secs) / total)}%`, ...(V.who ? [] : ['']), el('span')] });
        [...t.sections.values()].sort((a, b) => b.secs - a.secs).forEach((s) => {
          const who = [...s.users].sort((a, b) => b[1] - a[1]).map(([u, n]) => `${personF(u)} ${durF(n)}`).join(' · ');
          rows.push({ cells: [s.section, durF(s.secs), `${Math.round((100 * s.secs) / total)}%`, ...(V.who ? [] : [who]), bar(s.secs)] });
        });
      });
      timeBlock.append(table([{ text: 'Tab and section' }, { text: 'Active time', num: true }, { text: 'Share', num: true }, ...(V.who ? [] : [{ text: 'Who' }]), { text: '' }], rows, 'cc-act-time'));
    }
    parts.push(timeBlock);

    /* day by day */
    if (!oneDay) {
      const cols = V.who ? [V.who] : stats.filter((s) => s.secs).map((s) => s.user);
      const days = [...new Set(d.views.filter(mine).map((r) => r.day))].sort().reverse();
      if (days.length && cols.length) {
        const b = block('Day by day', 'Active time on each Central-time day. A day with nobody on the dashboard is left out.');
        const rows = days.map((day) => {
          const per = cols.map((u) => sum(d.views.filter((r) => r.day === day && r.user === u), (r) => r.secs));
          return { cells: [dayLabel(day), ...per.map((n) => (n ? durF(n) : '–')), ...(cols.length > 1 ? [durF(sum(per, (n) => n))] : [])] };
        });
        b.append(table([{ text: 'Day' }, ...cols.map((u) => ({ text: personF(u), num: true })), ...(cols.length > 1 ? [{ text: 'Total', num: true }] : [])], rows));
        parts.push(b);
      }
    }

    /* visits */
    const visits = d.visits.filter(mine);
    const vb = block('Visits', 'A visit starts when the dashboard is opened, or when someone comes back after 30 quiet minutes. Sections opens what they looked at in that visit.');
    if (!visits.length) vb.append(el('p', 'cc-act-empty', 'No visits in these days.'));
    else {
      const cap = capped('visits', visits, 15, draw);
      const rows = [];
      cap.rows.forEach((v) => {
        const open = V.openVisits.has(v.id);
        const t = btn('cc-go', open ? 'Hide' : 'Sections', () => { if (open) V.openVisits.delete(v.id); else V.openVisits.add(v.id); draw(); });
        t.setAttribute('aria-expanded', open ? 'true' : 'false');
        rows.push({ cells: [personF(v.user), `${dayLabel(ctDayOf(v.started))}, ${timeF(v.started)}`, timeF(v.last), durF(v.secs), `${v.device || 'Not known'} · ${v.browser || 'Not known'}`, placeF(v), t] });
        if (open) {
          const box = el('div', 'cc-act-detail');
          const vv = d.views.filter((r) => r.visit === v.id).sort((a, b) => b.secs - a.secs);
          const oo = d.opens.filter((r) => r.visit === v.id).sort((a, b) => (a.at < b.at ? -1 : 1));
          const ul = el('ul');
          vv.forEach((r) => ul.append(el('li', null, `${tabF(r.tab)} › ${r.section}: ${durF(r.secs)}`)));
          box.append(el('strong', null, vv.length ? 'Sections' : 'No time on a section was recorded in this visit.'), ul);
          if (oo.length) {
            const ol = el('ul');
            oo.forEach((o) => { const li = el('li'); li.append(document.createTextNode(`${timeF(o.at)}: `)); if (o.kind === 'brief') li.append(document.createTextNode('brief of '), personNode(o.ref, people, o, demoSet)); else li.append(document.createTextNode(`list “${o.label}”`)); li.append(document.createTextNode(` (${tabF(o.tab)}${o.section ? ' › ' + o.section : ''})`)); ol.append(li); });
            box.append(el('strong', null, 'Opened'), ol);
          }
          rows.push({ cls: 'cc-act-detailrow', span: 7, cells: [box] });
        }
      });
      vb.append(table([{ text: 'Who' }, { text: 'Started' }, { text: 'Last active' }, { text: 'Active time', num: true }, { text: 'Device and browser' }, { text: 'Place' }, { text: '' }], rows));
      if (cap.foot) vb.append(cap.foot);
    }
    parts.push(vb);

    /* opened */
    const opens = d.opens.filter(mine);
    const ob = block('Briefs and lists opened', 'A contact brief opened from anywhere, and a list opened under a card. Lists are picked up by their heading, so this part is best effort.');
    if (!opens.length) ob.append(el('p', 'cc-act-empty', 'Nothing opened in these days.'));
    else {
      const cap = capped('opens', opens, 20, draw);
      ob.append(table([{ text: 'When' }, { text: 'Who' }, { text: 'Opened' }, { text: 'From' }], cap.rows.map((o) => {
        const what = el('span');
        if (o.kind === 'brief') what.append(document.createTextNode('Brief: '), personNode(o.ref, people, o, demoSet)); else what.append(document.createTextNode('List: ' + str(o.label)));
        return { cells: [stampF(o.at), personF(o.user), what, `${tabF(o.tab)}${o.section ? ' › ' + o.section : ''}`] };
      })));
      if (cap.foot) ob.append(cap.foot);
    }
    parts.push(ob);

    /* changed */
    const acts = [
      ...d.changes.filter(mine).map((c) => ({ at: c.at, user: c.user, kind: 'Zoho', zid: c.module === 'Contacts' ? c.record : c.about, rec: ['Deals', 'Accounts'].includes(c.module) && c.record ? { m: c.module, id: c.record } : null, what: changeF(c), state: c.state === 'failed' ? 'Did not go through' : c.undone_by != null ? 'Undone later' : 'Done', bad: c.state === 'failed' })),
      ...d.drafts.filter(mine).map((c) => ({ at: c.at, user: c.user, kind: 'Message', zid: c.zid, what: HOW[c.how] || 'Changed the suggested message', state: 'Saved', bad: false })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    const asks = d.asks.filter(mine);
    const askTotal = sum(asks, (a) => a.n);
    const cb = block('What was changed', 'Changes made to Zoho from the dashboard, and edits to suggested messages.');
    if (!acts.length) cb.append(el('p', 'cc-act-empty', 'No changes in these days.'));
    else {
      const cap = capped('acts', acts, 20, draw);
      cb.append(table([{ text: 'When' }, { text: 'Who' }, { text: 'Where' }, { text: 'Person' }, { text: 'What' }, { text: 'Result' }], cap.rows.map((a) => {
        const st = el('span', a.bad ? 'cc-act-bad' : null, a.state);
        return { cells: [stampF(a.at), personF(a.user), a.kind, a.rec ? recordNode(a.rec.m, a.rec.id) : a.zid ? personNode(a.zid, people) : '–', a.what, st] };
      })));
      if (cap.foot) cb.append(cap.foot);
    }
    if (askTotal) {
      const per = new Map(); asks.forEach((a) => per.set(a.user, (per.get(a.user) || 0) + a.n));
      cb.append(el('p', 'cc-act-sub', `Asked Claude ${askTotal} time${askTotal === 1 ? '' : 's'}: ${[...per].sort((a, b) => b[1] - a[1]).map(([u, n]) => `${personF(u)} ${n}`).join(', ')}. The questions themselves are not kept.`));
    }
    parts.push(cb);

    const how = el('details', 'cc-act-how');
    how.append(el('summary', null, 'How this is counted'));
    how.append(el('p', null, `Active time counts only while the dashboard is the visible browser tab and the person moved, typed, scrolled or clicked in the last minute, in 5-second steps, so it is an estimate, not a stopwatch. The section is the card under the pointer, or the card filling most of the window. Someone who opened the dashboard with the shared passcode shows as “${SHARED}”, with no name. Device, browser and place (from the network, never the IP address) are noted once per visit. Search text, Ask Claude questions and anything typed are never recorded. The log keeps ${d.keep_days} days.`));
    if (Object.keys(d.cut || {}).length) how.append(el('p', null, 'This range is long enough that the oldest rows were left out of what is shown. Pick fewer days to see everything.'));
    parts.push(how);

    panel.replaceChildren(...parts);
    panel.scrollTop = keepScroll;
  }
  const ctDayOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? dayOf(new Date(), TZ.CT) : dayOf(d, TZ.CT); };

  const openLog = () => {
    if (!T.viewer) return;
    if (!dlg.isConnected) document.body.append(dlg);
    if (!dlg.open) dlg.showModal();
    load();
  };
  function mountViewer() {
    if (document.getElementById('cc-act-open')) return;
    const b = btn('cc-act-open', 'Activity', openLog);
    b.id = 'cc-act-open';
    b.title = 'Who used the dashboard, what they looked at and what they changed';
    const host = document.getElementById('cc-find');
    const lock = document.getElementById('cc-lock');
    if (host) host.append(b); else if (lock) lock.after(b); else return;
    if (location.hash === '#activity') openLog();
  }
  window.addEventListener('hashchange', () => { if (location.hash === '#activity') openLog(); });

  window.CC_ACTIVITY = { note: (label, tab, section) => pushOpen({ kind: 'list', tab: tab || tabNow(), section: section || null, label: String(label || '').slice(0, 120) }), flush, open: openLog, state: () => ({ visit: T.visit, sent: T.sent, viewer: T.viewer, pending: [...T.acc].map(([k, secs]) => ({ key: k.replace('\n', ' › '), secs })), opens: T.opens.slice() }) };
})();

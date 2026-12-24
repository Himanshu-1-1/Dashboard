/* Role sections on My day, and the countdown to the 1st on the Accounting tab (Hemang, Dec 11, 2026).

   Hemang: "if someone from the legal team comes in, they should see what they need to do", and for accounting "a task
   list that they need to execute on", alerted "when it's the month end": payroll and client invoices are due on the
   1st of every month, and "there should be something that says that you have to do this in 5 days, 4 days, 3 days".

     Month-end   One row each for payroll and client invoices, due on the 1st. Once tracking starts (TRACK_FROM, the
                 Jan 1, 2027 due date), this month's 1st stands as due today or late until it is ticked; otherwise the
                 next 1st counts down, amber from LEAD_DAYS before and green once ticked. Days are Central-time days.
                 Who ticked what is kept by the backend (backend/acct.js) for everyone; the Accounting role, or
                 someone who manages logins, ticks and unticks. Nothing here touches Zoho.
     Accounting  The countdown, then the work from the signed client deals (acct_rows, accounting.js): clients billed
                 every month, signed fixed-fee deals billed on their contract's schedule, work completed and not yet
                 settled, and the records the team has to fix in Zoho before they can be billed right.
     Legal       From the Zoho Sign documents and the client deals at Proposals or signed (the legal part of the data):
                 documents out for signature, soonest deadline first; copies that expired or were declined and were
                 never sent again; signed client deals with no contract on record; and proposals out.

   A person sees a section for each role they hold (window.CC_ROLES, set at sign-in from the Logins screen). Someone
   without the Sales role sees only their role sections on My day (myday.js decides; this file draws).

   Rules are pure (`window.CC_ROLEDAY.rules`, module.exports; tests/roleday.test.mjs). Public passcode-locked site only.
   Undo: drop this file and its stylesheet; My day and the Accounting tab draw without it. */
(function (root) {
  'use strict';
  const DAY = 864e5;
  const CT = 'America/Chicago';
  const TRACK_FROM = '2027-01';
  const LEAD_DAYS = 5;
  const ITEMS = [
    { key: 'payroll', label: 'Payroll', verb: 'is' },
    { key: 'invoices', label: 'Client invoices', verb: 'are' },
  ];
  const str = (v) => (v == null ? '' : String(v));
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDayOf = (t) => dayFmt.format(new Date(t));
  const dayNum = (d) => Math.round(Date.parse(str(d).slice(0, 10) + 'T12:00:00Z') / DAY);
  const addMonths = (p, n) => { const [y, m] = str(p).split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const dueOf = (p) => p + '-01';

  /* One state per item: { item, label, period (YYYY-MM of the 1st it is due), due, state, days, tick, prev }.
     state: today | late (this month's 1st, not ticked) | soon | later (the next 1st) | done (the next 1st, ticked early).
     days: days late for late, days left for soon, later and done. prev: this month's tick, once the next 1st is shown. */
  const monthEnd = ({ now, today, ticks, trackFrom = TRACK_FROM, leadDays = LEAD_DAYS } = {}) => {
    const day = str(today || ctDayOf(now == null ? Date.now() : now)).slice(0, 10);
    const cur = day.slice(0, 7);
    const list = Array.isArray(ticks) ? ticks : [];
    const tickOf = (period, item) => list.find((t) => t && str(t.period) === period && str(t.item) === item) || null;
    return ITEMS.map((it) => {
      const base = { item: it.key, label: it.label, verb: it.verb };
      const curTick = tickOf(cur, it.key);
      if (cur >= trackFrom && !curTick) {
        const late = Math.max(0, dayNum(day) - dayNum(dueOf(cur)));
        return { ...base, period: cur, due: dueOf(cur), state: late === 0 ? 'today' : 'late', days: late, tick: null, prev: null };
      }
      const nx = addMonths(cur, 1);
      const t = tickOf(nx, it.key);
      const left = dayNum(dueOf(nx)) - dayNum(day);
      return { ...base, period: nx, due: dueOf(nx), state: t ? 'done' : left <= leadDays ? 'soon' : 'later', days: left, tick: t, prev: curTick };
    });
  };
  const daysF = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
  /* the countdown's own words, as the pill says them */
  const pillOf = (s) => (s.state === 'today' ? 'Due today' : s.state === 'late' ? `${daysF(s.days)} late` : s.state === 'done' ? 'Done'
    : s.days === 1 ? 'Tomorrow' : `In ${daysF(s.days)}`);
  const phraseOf = (s) => (s.state === 'today' ? 'due today' : s.state === 'late' ? `${daysF(s.days)} late` : s.state === 'done' ? 'done early'
    : s.days === 1 ? 'due tomorrow' : `due in ${daysF(s.days)}`);
  const dueF = (d) => new Date(Date.parse(str(d).slice(0, 10) + 'T12:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const shortDueF = (d) => new Date(Date.parse(str(d).slice(0, 10) + 'T12:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  /* One sentence for the two items: together when they read the same, else each on its own. */
  const sentenceOf = (s, subject, verb) => (s.state === 'done' ? `${subject} ${verb} done for ${dueF(s.due)}.` : `${subject} ${verb} ${phraseOf(s)} (${dueF(s.due)}).`);
  const monthLine = (states) => {
    const list = Array.isArray(states) ? states : [];
    if (!list.length) return '';
    const same = list.every((s) => s.state === list[0].state && s.days === list[0].days && s.due === list[0].due);
    if (same) return sentenceOf(list[0], 'Payroll and client invoices', 'are');
    return list.map((s) => sentenceOf(s, s.label, s.verb || 'is')).join(' ');
  };

  /* ---------- accounting: the work in the signed client deals ---------- */
  const acctDay = (rows) => {
    const list = Array.isArray(rows) ? rows : [];
    const by = (k) => list.filter((r) => r && r.section === k);
    const sum = (l) => l.reduce((n, r) => n + (Number(r.amount) > 0 ? Number(r.amount) : 0), 0);
    const monthly = by('ongoing');
    const schedule = by('delivery');
    const untyped = by('untyped');
    const collect = by('completed');
    /* a settled deal is done with: its gaps are for Quality, not for this month's billing */
    const fixes = list.filter((r) => r && r.section !== 'settled' && Array.isArray(r.gaps) && r.gaps.length);
    return {
      monthly, schedule, untyped, collect, fixes, settled: by('settled'),
      amounts: { monthly: sum(monthly), schedule: sum(schedule), collect: sum(collect) },
      noAmount: [...monthly, ...schedule, ...untyped, ...collect].filter((r) => !(Number(r.amount) > 0)).length,
      total: list.length,
    };
  };

  /* ---------- legal: documents out, lapsed, and contracts missing ---------- */
  const INTERNAL = /tech\s*transpire|true\s+lean\s+solutions/i;
  const NOT_CONTRACT = /(^|[^a-z])(m?nda|non[-_ ]?disclosure|referral)([^a-z]|$)/i;
  const OWN = /^(akhani\s+llc|tech\s*transpire|true\s+lean\s+solutions)\b/i;
  const WON = new Set(['closed', 'work completed', 'amount settled', 'closed completed', 'settled up']);
  const isUrl = (u) => /^https?:\/\/\S+$/i.test(str(u).trim());
  const kindOfDoc = (name) => (/referral/i.test(name) ? 'Referral agreement'
    : /(^|[^a-z])(m?nda|non[-_ ]?disclosure)([^a-z]|$)/i.test(name) || /^akhani/i.test(name) ? 'NDA' : 'Contract');
  const statusOf = (s) => {
    const t = str(s).toLowerCase();
    if (/recalled|draft/.test(t)) return 'ignore';
    if (/declined/.test(t)) return 'declined';
    if (/expired/.test(t)) return 'expired';
    if (/signed|completed/.test(t)) return 'signed';
    if (/out for signature|inprogress|in progress|sent|viewed|pending/.test(t)) return 'out';
    return 'other';
  };
  /* copies of one document: a re-sent copy carries the same name, give or take a version, a date or "final" */
  const nameKey = (name) => str(name).toLowerCase().replace(/\.(pdf|docx?)$/, '').replace(/\b(v\s?\d+|version\s*\d+|final|copy|draft|revised|updated|signed|executed)\b/g, ' ')
    .replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sentOf = (d) => str(d.zohosign__Date_Sent || d.Created_Time).slice(0, 10);
  /* Zoho leaves some copies Out for Signature long after their deadline. One whose deadline passed this many days ago is
     nothing to chase today: it stands with the copies that expired (a year-old one led the legal list on Dec 24, 2026). */
  const RAN_OUT = 45;
  const legalDay = ({ docs, deals, now, today } = {}) => {
    const day = str(today || ctDayOf(now == null ? Date.now() : now)).slice(0, 10);
    const t0 = dayNum(day);
    const all = (Array.isArray(docs) ? docs : []).filter((d) => d && !INTERNAL.test(str(d.zohosign__Account)));
    const groups = new Map();
    all.forEach((d) => {
      const st = statusOf(d.zohosign__Document_Status);
      if (st === 'ignore') return;
      const kind = kindOfDoc(str(d.Name));
      const party = str(d.zohosign__Contact_id || d.zohosign__Account_id || d.zohosign__Deal_id || 'doc:' + str(d.id));
      /* referral agreements and NDAs: one per party whatever they were called; a contract: one per document */
      const k = kind === 'Contract' ? kind + '|' + nameKey(d.Name) + '|' + party : kind + '|' + party;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ d, st, kind });
    });
    const waiting = [];
    const lapsed = [];
    let signed = 0;
    groups.forEach((list) => {
      list.sort((a, b) => sentOf(b.d).localeCompare(sentOf(a.d)));
      if (list.some((x) => x.st === 'signed')) { signed += 1; return; }
      const top = list[0];
      const d = top.d;
      const sent = sentOf(d) || null;
      const deadline = d.zohosign__Document_Deadline ? str(d.zohosign__Document_Deadline).slice(0, 10) : null;
      const row = {
        id: str(d.id), name: str(d.Name) || 'Document', kind: top.kind, status: str(d.zohosign__Document_Status),
        who: str(d.zohosign__Contact || d.zohosign__Account || d.zohosign__Deal) || 'No one linked in Zoho', account: str(d.zohosign__Account) || null,
        deal: str(d.zohosign__Deal) || null, sent, deadline, copies: list.length,
        days_out: sent ? Math.max(0, t0 - dayNum(sent)) : null, days_left: deadline ? dayNum(deadline) - t0 : null,
      };
      const ranOut = top.st === 'out' && row.days_left != null && row.days_left <= -RAN_OUT;
      if (top.st === 'out' && !ranOut) waiting.push(row);
      else if (ranOut || top.st === 'expired' || top.st === 'declined') lapsed.push({ ...row, state: ranOut ? 'expired' : top.st });
    });
    const left = (r) => (r.days_left == null ? Infinity : r.days_left);
    waiting.sort((a, b) => left(a) - left(b) || str(a.sent).localeCompare(str(b.sent)) || a.name.localeCompare(b.name));
    lapsed.sort((a, b) => str(b.sent).localeCompare(str(a.sent)) || a.name.localeCompare(b.name));

    const signedDocs = all.filter((d) => statusOf(d.zohosign__Document_Status) === 'signed');
    const stageOf = (d) => str(d.Stage_full || d.Stage).trim();
    const clientDeals = (Array.isArray(deals) ? deals : []).filter((d) => d && !OWN.test(str(d.Account_Name).trim()));
    const noContract = clientDeals.filter((d) => WON.has(stageOf(d).toLowerCase()) && !isUrl(d.Proposal_URL)
      && !signedDocs.some((g) => str(g.zohosign__Deal_id) && str(g.zohosign__Deal_id) === str(d.id)))
      .map((d) => {
        const acc = str(d.Account_Name_id);
        const con = str(d.Contact_Name_id);
        const near = signedDocs.filter((g) => !g.zohosign__Deal_id && !NOT_CONTRACT.test(str(g.Name))
          && ((acc && str(g.zohosign__Account_id) === acc) || (con && str(g.zohosign__Contact_id) === con)))
          .sort((a, b) => str(b.zohosign__Date_Completed || b.Created_Time).localeCompare(str(a.zohosign__Date_Completed || a.Created_Time)));
        return { id: str(d.id), deal: str(d.Deal_Name) || 'Deal', account: str(d.Account_Name) || null, stage: stageOf(d), type: str(d.Deal_Type) || null,
          near: near[0] ? { id: str(near[0].id), name: str(near[0].Name) || 'Signed document' } : null };
      })
      .sort((a, b) => Number(Boolean(a.near)) - Number(Boolean(b.near)) || str(a.account).localeCompare(str(b.account)) || a.deal.localeCompare(b.deal));
    const proposals = clientDeals.filter((d) => stageOf(d).toLowerCase() === 'proposals')
      .map((d) => ({ id: str(d.id), deal: str(d.Deal_Name) || 'Deal', account: str(d.Account_Name) || null, type: str(d.Deal_Type) || null,
        amount: Number(d.Amount) > 0 ? Number(d.Amount) : null, next: str(d.Next_Step).trim() || null,
        updated: d.Modified_Time ? ctDayOf(d.Modified_Time) : null }))
      .sort((a, b) => str(b.updated).localeCompare(str(a.updated)) || a.deal.localeCompare(b.deal));
    return { waiting, lapsed, noContract, proposals, signed, overdue: waiting.filter((r) => r.days_left != null && r.days_left < 0).length };
  };

  const rules = { monthEnd, monthLine, pillOf, phraseOf, acctDay, legalDay, statusOf, kindOfDoc, nameKey, TRACK_FROM, LEAD_DAYS, ITEMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  if (!root) return;
  root.CC_ROLEDAY = { rules };
  if (!root.document || !root.dash) return;

  /* ====================================================================================================
     the page
     ==================================================================================================== */
  const document = root.document;
  const dash = root.dash;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const apiBase = () => str(root.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const SHOW = 8;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const intF = (v) => Number(v || 0).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;
  const moneyF = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v || 0);
  const dateF = (d) => (d ? new Date(Date.parse(str(d).slice(0, 10) + 'T12:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const atF = (t) => (t ? new Date(t).toLocaleDateString('en-US', { timeZone: CT, month: 'short', day: 'numeric' }) : '');
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d || { status: 'error', data: [] }; };
  const link = (href, text, title) => { const a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; if (title) a.title = title; return a; };
  const rolesNow = () => (root.CC_ROLES instanceof Set && root.CC_ROLES.size ? root.CC_ROLES : new Set(['sales']));
  const st = { open: new Set(), all: new Set() };

  /* ---------- who ticked the month-end checklist (backend/acct.js) ---------- */
  const ticks = { list: [], can: false, ok: false, err: '', at: 0, p: null, busy: '' };
  const call = async (method, body) => {
    const u = root.CC_USER;
    if (!u || !u.name || !u.auth) throw new Error('Sign in to see the month-end checklist.');
    let res;
    try { res = await root.fetch(apiBase() + '/acct/ticks', { method, headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); } catch (err) { throw new Error('The checklist could not be reached. Check the connection and try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || `The checklist did not answer (HTTP ${res.status}).`);
    return j;
  };
  const took = (j) => { ticks.list = Array.isArray(j.ticks) ? j.ticks : []; ticks.can = Boolean(j.can_tick); ticks.ok = true; ticks.err = ''; ticks.at = Date.now(); };
  const loadTicks = (force) => {
    if (ticks.p) return ticks.p;
    if (!force && ticks.at && Date.now() - ticks.at < 3 * 60000) return Promise.resolve();
    if (root.CC_USER === undefined) return Promise.resolve(); /* a local build with no sign-in */
    ticks.p = call('GET').then(took).catch((err) => { ticks.ok = false; ticks.err = (err && err.message) || 'The checklist did not load.'; ticks.at = Date.now(); })
      .then(() => { ticks.p = null; redraw(); });
    return ticks.p;
  };
  /* Done ticks the 1st the row shows; Undo takes back that row's tick, or this month's when the next 1st is shown. */
  const tick = (s, done) => {
    if (ticks.busy) return;
    const period = done || s.tick ? s.period : s.prev ? s.prev.period : s.period;
    ticks.busy = s.item + '|' + period;
    redraw();
    call('POST', { period, item: s.item, done }).then(took).catch((err) => { ticks.err = (err && err.message) || 'That was not saved.'; })
      .then(() => { ticks.busy = ''; redraw(); });
  };

  /* ---------- month-end rows ---------- */
  const TONE = { today: 'cc-rd-bad', late: 'cc-rd-bad', soon: 'cc-rd-warn', later: '', done: 'cc-rd-ok' };
  const monthStates = () => monthEnd({ now: Date.now(), ticks: ticks.ok ? ticks.list : [] });
  const monthRow = (s) => {
    const li = el('li', 'cc-rd-task cc-rd-' + s.state);
    const main = el('div', 'cc-rd-main');
    const p = el('span', 'cc-pill cc-rd-pill ' + (TONE[s.state] || ''), pillOf(s));
    const what = el('span', 'cc-rd-what');
    what.append(el('b', null, s.label), ' ', el('span', 'cc-rd-when', s.state === 'late' ? `was due ${dueF(s.due)}` : `due ${dueF(s.due)}`));
    main.append(p, what);
    const acts = el('div', 'cc-rd-acts');
    const busyOn = (period) => ticks.busy === s.item + '|' + period;
    if (ticks.ok && ticks.can) {
      if (s.state === 'done') acts.append(btn('cc-chip', busyOn(s.period) ? 'Saving…' : 'Undo', () => tick(s, false)));
      else acts.append(btn('cc-chip cc-rd-done', busyOn(s.period) ? 'Saving…' : `Mark done for ${shortDueF(s.due)}`, () => tick(s, true)));
    }
    li.append(main, acts);
    const notes = [];
    if (s.state === 'done' && s.tick) notes.push(`Done for ${shortDueF(s.due)} by ${s.tick.by} on ${atF(s.tick.at)}.`);
    if (s.prev) notes.push(`${shortDueF(s.prev.period + '-01')}: done by ${s.prev.by} on ${atF(s.prev.at)}.`);
    if (s.state === 'late') notes.push(`This month’s 1st has passed and nobody has marked it done.`);
    if (notes.length || (s.prev && ticks.ok && ticks.can)) {
      const n = el('p', 'cc-rd-note', notes.join(' '));
      if (s.prev && ticks.ok && ticks.can && s.state !== 'done') n.append(' ', btn('cc-md-go', busyOn(s.prev.period) ? 'Saving…' : `Undo ${shortDueF(s.prev.period + '-01')}`, () => tick(s, false)));
      li.append(n);
    }
    return li;
  };
  const tickNote = () => {
    if (root.CC_USER === undefined) return null;
    if (!root.CC_USER) return 'Sign in to see who has ticked the checklist.';
    if (ticks.p && !ticks.ok) return 'Checking who has ticked…';
    if (!ticks.ok && ticks.err) return ticks.err + ' Until it loads, nothing reads as done.';
    if (ticks.ok && ticks.err) return ticks.err;
    if (ticks.ok && !ticks.can) return 'The Accounting role, or someone who manages logins, ticks these.';
    return null;
  };

  /* ---------- an expandable task with its list ---------- */
  const taskRow = ({ key, tone, pill, title, detail, rows, heads, cells, empty, extra }) => {
    const li = el('li', 'cc-rd-task' + (tone ? ' ' + tone : ''));
    const main = el('div', 'cc-rd-main');
    main.append(el('span', 'cc-pill cc-rd-pill ' + (tone || ''), pill));
    const what = el('span', 'cc-rd-what');
    what.append(el('b', null, title));
    if (detail) what.append(' ', el('span', 'cc-rd-when', detail));
    main.append(what);
    li.append(main);
    const acts = el('div', 'cc-rd-acts');
    if (rows && rows.length) {
      const open = st.open.has(key);
      const b = btn('cc-chip cc-days-btn', open ? 'Hide' : `Show ${rows.length === 1 ? 'it' : 'them'}`, () => { if (st.open.has(key)) st.open.delete(key); else st.open.add(key); redraw(); });
      b.setAttribute('aria-expanded', String(open));
      acts.append(b);
    }
    if (extra) acts.append(extra);
    li.append(acts);
    if (rows && rows.length && st.open.has(key)) {
      const wrap = el('div', 'cc-b2-wrap cc-rd-wrap');
      const t = el('table', 'cc-tbl cc-rd-tbl');
      t.setAttribute('aria-label', title);
      const hr = el('tr');
      heads.forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
      const th = el('thead'); th.append(hr); t.append(th);
      const tb = el('tbody');
      const all = st.all.has(key);
      (all ? rows : rows.slice(0, SHOW)).forEach((r) => { const tr = el('tr'); cells(r).forEach((c) => tr.append(typeof c === 'string' ? el('td', null, c) : c)); tb.append(tr); });
      t.append(tb); wrap.append(t);
      const box = el('div', 'cc-rd-list');
      box.append(wrap);
      if (rows.length > SHOW) box.append(btn('cc-md-go', all ? `Show the first ${SHOW}` : `Show all ${intF(rows.length)}`, () => { if (all) st.all.delete(key); else st.all.add(key); redraw(); }));
      li.append(box);
    } else if (empty && (!rows || !rows.length)) li.append(el('p', 'cc-rd-note', empty));
    return li;
  };
  const td = (text, cls) => el('td', cls || null, text == null || text === '' ? '—' : text);
  const contractCell = (r) => { const c = el('td'); if (r.contract) c.append(link(r.contract, 'Open the contract', 'The signed contract or proposal, from Proposal URL in Zoho')); else c.append(el('span', 'cc-rd-miss', 'Not linked')); return c; };
  const amountCell = (r) => (Number(r.amount) > 0 ? td(moneyF(r.amount), 'cc-rd-num') : el('td', 'cc-rd-miss', 'No Amount in Zoho'));
  const goTab = (label, id, after) => btn('cc-md-go', label, () => { const t = document.getElementById('tab-' + id); if (t && !t.hidden) t.click(); if (after) after(); });
  const tabOk = (id) => { const t = document.getElementById('tab-' + id); return Boolean(t) && !t.hidden && (typeof root.CC_TAB_OK !== 'function' || root.CC_TAB_OK(id)); };

  /* ---------- the Accounting section on My day ---------- */
  /* With the task list on My day (ops.js, Round 2), the month-end items sit in that list when they fall due, so this
     card keeps the billing lists and says in its first line when the next 1st is. */
  const drawAcct = (slot, lede = true, noMonth = false) => {
    const c = el('section', 'cc-card cc-md-card cc-rd-card');
    c.id = 'md-acct-card';
    const h = el('h2', null, 'Accounting');
    h.id = 'md-acct-title';
    c.setAttribute('aria-labelledby', h.id);
    const sub = el('p', 'cc-md-sub');
    const list = el('ul', 'cc-rd-tasks');
    c.append(h, sub, list);
    const states = monthStates();
    if (!noMonth) states.forEach((s) => list.append(monthRow(s)));
    const note = noMonth ? null : tickNote();
    const r = rowsOf('acct_rows');
    /* the opening line of My day already says when the 1st is and counts this work, so for Accounting alone the card
       starts on its list, as it did before the task list */
    if (noMonth) h.textContent = 'Billing';
    if (r.status !== 'ok') {
      sub.hidden = !lede;
      sub.textContent = monthLine(states);
      c.append(el('p', 'cc-md-sub', r.status === 'loading' ? 'Loading the signed client deals from Zoho…' : r.scope ? 'The signed client deals are not part of this login’s data.' : 'The signed client deals did not load: ' + (r.message || 'no reason given') + '.'));
      if (note) c.append(el('p', 'cc-rd-note', note));
      slot.replaceChildren(c);
      return;
    }
    const a = acctDay(r.data);
    sub.hidden = !lede;
    sub.textContent = `${monthLine(states)} ${plural(a.monthly.length, 'client is', 'clients are')} billed every month, ${plural(a.schedule.length, 'signed deal is billed on its contract’s schedule', 'signed deals are billed on their contracts’ schedules')}, ${plural(a.collect.length, 'deal has', 'deals have')} work completed and money still to settle.`;
    const view = (key, rows, title, detail, heads, cells, tone, empty) => list.append(taskRow({ key: 'acct:' + key, tone, pill: rows.length ? intF(rows.length) : 'None', title, detail, rows, heads, cells, empty }));
    view('monthly', a.monthly, 'Invoice every month', a.monthly.length ? `SaaS or time and material: invoice each of these clients on the 1st until the work is completed.${a.amounts.monthly ? ' ' + moneyF(a.amounts.monthly) + ' in Amounts.' : ''}` : '',
      ['Customer', 'Project', 'Type', 'Amount', 'Signed', 'Contract'], (x) => [td(x.account), td(x.deal), td(x.type), amountCell(x), td(dateF(x.signed)), contractCell(x)], '', 'No client is billed every month right now.');
    view('schedule', a.schedule, 'Bill on the contract’s schedule', a.schedule.length ? 'Fixed fee or placement: check each contract for the payment that falls due this month.' : '',
      ['Customer', 'Project', 'Type', 'Amount', 'Signed', 'Contract'], (x) => [td(x.account), td(x.deal), td(x.type), amountCell(x), td(dateF(x.signed)), contractCell(x)], '', 'No signed fixed-fee deal is being billed right now.');
    if (a.untyped.length) view('untyped', a.untyped, 'Signed, billing way not set', 'Zoho says neither monthly nor on a schedule: ask the team which it is before billing.',
      ['Customer', 'Project', 'Deal Type', 'Amount', 'Contract'], (x) => [td(x.account), td(x.deal), td(x.type), amountCell(x), contractCell(x)], 'cc-rd-warn');
    view('collect', a.collect, 'Collect and settle', a.collect.length ? `Work delivered: collect what is still owed and pay any partner commission. Tell the team once both are done, so the deal moves to Amount settled.${a.amounts.collect ? ' ' + moneyF(a.amounts.collect) + ' in Amounts.' : ''}` : '',
      ['Customer', 'Project', 'Amount', 'Completed', 'Referred by', 'Commission'], (x) => [td(x.account), td(x.deal), amountCell(x), td(dateF(x.completed)), td(x.partner || 'Direct'), td(x.commission != null ? moneyF(x.commission) : x.terms || (x.partner ? 'No terms in Zoho' : '—'))], '', 'Nothing is waiting to be settled.');
    view('fixes', a.fixes, 'For the team to fix in Zoho', a.fixes.length ? `Each of these is missing something you need to bill it right. ${root.CC_PERMS instanceof Set && root.CC_PERMS.has('zoho') ? 'Set an amount from the deal’s row on the Deals tab; the rest is changed on the deal in Zoho.' : 'You cannot change Zoho; send the list to the team.'}` : '',
      ['Customer', 'Project', 'What is missing'], (x) => [td(x.account), td(x.deal), td(x.gaps.join('; '))], a.fixes.length ? 'cc-rd-warn' : '', 'Every deal being billed has what it needs in Zoho.');
    const foot = el('p', 'cc-md-links');
    if (tabOk('acct')) foot.append(goTab('Open the Accounting tab for every signed deal', 'acct'));
    c.append(foot);
    if (note) c.append(el('p', 'cc-rd-note', note));
    slot.replaceChildren(c);
  };

  /* ---------- the Legal section on My day ---------- */
  const zohoDoc = (id, text) => link(ZOHO + 'CustomModule1/' + encodeURIComponent(id), text, 'Open it in Zoho Sign, in Zoho CRM');
  const drawLegal = (slot, lede = true) => {
    const c = el('section', 'cc-card cc-md-card cc-rd-card');
    c.id = 'md-legal-card';
    const h = el('h2', null, 'Legal');
    h.id = 'md-legal-title';
    c.setAttribute('aria-labelledby', h.id);
    const sub = el('p', 'cc-md-sub');
    const list = el('ul', 'cc-rd-tasks');
    c.append(h, sub, list);
    const docs = rowsOf('sign_docs');
    const deals = rowsOf('rb_deals');
    if (docs.status !== 'ok') {
      sub.textContent = docs.status === 'loading' ? 'Loading the Zoho Sign documents…' : docs.scope ? 'The Zoho Sign documents are not part of this login’s data.' : 'The Zoho Sign documents did not load: ' + (docs.message || 'no reason given') + '.';
      slot.replaceChildren(c);
      return;
    }
    const dealsOk = deals.status === 'ok';
    const L = legalDay({ docs: docs.data, deals: dealsOk ? deals.data : [], now: Date.now() });
    sub.hidden = !lede;
    sub.textContent = `${plural(L.waiting.length, 'document is', 'documents are')} out for signature${L.overdue ? ` (${intF(L.overdue)} past ${L.overdue === 1 ? 'its' : 'their'} deadline)` : ''}, ${plural(L.lapsed.length, 'copy', 'copies')} expired or declined and never sent again` + (dealsOk ? `, ${plural(L.noContract.length, 'signed client deal has', 'signed client deals have')} no contract on record.` : '.');
    const docName = (x) => { const c2 = el('td'); c2.append(zohoDoc(x.id, x.name)); if (x.copies > 1) c2.append(el('small', null, `${x.copies} copies sent`)); return c2; };
    const deadlineCell = (x) => {
      if (x.days_left == null) return td('No deadline');
      const c2 = el('td', x.days_left < 0 ? 'cc-rd-late' : null, dateF(x.deadline));
      c2.append(el('small', null, x.days_left < 0 ? `${intF(-x.days_left)} ${-x.days_left === 1 ? 'day' : 'days'} past` : x.days_left === 0 ? 'today' : `in ${intF(x.days_left)} ${x.days_left === 1 ? 'day' : 'days'}`));
      return c2;
    };
    list.append(taskRow({ key: 'legal:waiting', tone: L.overdue ? 'cc-rd-bad' : L.waiting.length ? 'cc-rd-warn' : '', pill: L.waiting.length ? intF(L.waiting.length) : 'None', title: 'Out for signature',
      detail: L.waiting.length ? 'Soonest deadline first. Chase the ones past their deadline, or send them again.' : '', rows: L.waiting,
      heads: ['Document', 'Kind', 'With', 'Sent', 'Deadline'], cells: (x) => [docName(x), td(x.kind), td(x.who), td(dateF(x.sent)), deadlineCell(x)], empty: 'Nothing is out for signature.' }));
    list.append(taskRow({ key: 'legal:lapsed', tone: L.lapsed.length ? 'cc-rd-warn' : '', pill: L.lapsed.length ? intF(L.lapsed.length) : 'None', title: 'Expired or declined, never sent again',
      detail: L.lapsed.length ? 'Decide for each: send it again, change it, or let it go.' : '', rows: L.lapsed,
      heads: ['Document', 'Kind', 'With', 'Sent', 'What happened'], cells: (x) => [docName(x), td(x.kind), td(x.who), td(dateF(x.sent)), td(x.state === 'declined' ? 'Declined' : 'Expired')], empty: 'No copy has lapsed without being sent again.' }));
    if (!dealsOk) c.append(el('p', 'cc-md-sub', deals.status === 'loading' ? 'Loading the client deals from Zoho…' : 'The client deals did not load, so signed deals with no contract and proposals out cannot be listed: ' + (deals.message || 'no reason given') + '.'));
    if (dealsOk) list.append(taskRow({ key: 'legal:nocontract', tone: L.noContract.length ? 'cc-rd-warn' : '', pill: L.noContract.length ? intF(L.noContract.length) : 'None', title: 'Signed deals with no contract on record',
      detail: L.noContract.length ? 'Zoho has the deal as signed, but no signed Zoho Sign document is linked and no contract is in Proposal URL.' : '', rows: L.noContract,
      heads: ['Customer', 'Deal', 'Stage', 'What to do'], cells: (x) => {
        const what = el('td');
        if (x.near) { what.append('A signed document on the customer is not linked to the deal: '); what.append(zohoDoc(x.near.id, x.near.name)); } else what.append('Find the signed contract, or get it signed.');
        return [td(x.account), td(x.deal), td(x.stage), what];
      }, empty: 'Every signed client deal has a contract on record.' }));
    if (dealsOk) list.append(taskRow({ key: 'legal:proposals', tone: '', pill: L.proposals.length ? intF(L.proposals.length) : 'None', title: 'Proposals out',
      detail: L.proposals.length ? 'Client deals at Proposals: the agreement may be next. Most recently updated first.' : '', rows: L.proposals,
      heads: ['Customer', 'Deal', 'Type', 'Amount', 'Next step in Zoho', 'Updated'], cells: (x) => [td(x.account), td(x.deal), td(x.type), x.amount ? td(moneyF(x.amount), 'cc-rd-num') : td('—'), td(x.next), td(dateF(x.updated))], empty: 'No client deal is at Proposals.' }));
    const lg = document.getElementById('tab-legal');
    if (lg && !lg.hidden) {
      const foot = el('p', 'cc-md-links');
      foot.append(goTab('Review a document in Legal review', 'legal'));
      c.append(foot);
    }
    slot.replaceChildren(c);
  };

  /* ---------- the countdown on the Accounting tab ---------- */
  const drawMonthCard = () => {
    const slot = document.getElementById('acct-month');
    if (!slot) return;
    const c = el('article', 'cc-card cc-rd-month');
    c.id = 'acct-monthend';
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, 'Month-end: payroll and client invoices'));
    const states = monthStates();
    head.append(el('p', null, `${monthLine(states)} Both are due on the 1st of every month; the countdown turns amber ${LEAD_DAYS} days before.`));
    const list = el('ul', 'cc-rd-tasks');
    states.forEach((s) => list.append(monthRow(s)));
    c.append(head, list);
    const note = tickNote();
    if (note) c.append(el('p', 'cc-rd-note', note));
    const how = el('details', 'cc-md-how');
    how.append(el('summary', null, 'How the countdown works'));
    [
      'Payroll and client invoices are each due on the 1st. Once a month’s 1st has come, it reads as due today, then late, until someone marks it done. Before that, the next 1st counts down, and turns amber ' + LEAD_DAYS + ' days before.',
      'Marking an item done marks it for everyone who opens the dashboard, with who did it and when. It can be undone. It changes nothing in Zoho, Zoho Books or the accounting sheet.',
      'Tracking starts with the Jan 1, 2027 due date. Days are counted in Central time.',
    ].forEach((t) => how.append(el('p', 'cc-md-sub', t)));
    c.append(how);
    slot.replaceChildren(c);
  };

  /* ---------- for My day (myday.js) ---------- */
  const verdict = (roles) => {
    const r = roles instanceof Set ? roles : rolesNow();
    const parts = [];
    if (r.has('accounting')) {
      const states = monthStates();
      const ar = rowsOf('acct_rows');
      const a = ar.status === 'ok' ? acctDay(ar.data) : null;
      parts.push(monthLine(states) + (a ? ` ${plural(a.monthly.length, 'client', 'clients')} to invoice every month, ${plural(a.collect.length, 'deal', 'deals')} to settle, ${plural(a.fixes.length, 'record', 'records')} for the team to fix.` : ''));
    }
    if (r.has('legal')) {
      const docs = rowsOf('sign_docs');
      const deals = rowsOf('rb_deals');
      if (docs.status === 'ok') {
        const dealsOk = deals.status === 'ok';
        const L = legalDay({ docs: docs.data, deals: dealsOk ? deals.data : [], now: Date.now() });
        parts.push(`${plural(L.waiting.length, 'document', 'documents')} out for signature${L.overdue ? ` (${intF(L.overdue)} past the deadline)` : ''}, ${plural(L.lapsed.length, 'lapsed copy', 'lapsed copies')}` + (dealsOk ? `, ${plural(L.noContract.length, 'signed deal', 'signed deals')} with no contract on record.` : '.'));
      }
    }
    return parts.join(' ') || 'Nothing on My day for this login’s role yet.';
  };
  let mdSlots = null;
  /* opts.tasks: My day draws the task list (ops.js), which carries the month-end items and all of Legal's work, so the
     Accounting card keeps only the billing lists and the Legal card is not drawn. */
  const drawMyDay = (acctSlot, legalSlot, roles, opts) => {
    const r = roles instanceof Set ? roles : rolesNow();
    const tasks = Boolean(opts && opts.tasks);
    mdSlots = { acctSlot, legalSlot, roles: r, opts };
    /* without Sales, My day's opening line is the role summary, so each section starts on its list */
    const lede = r.has('sales');
    if (acctSlot) { if (r.has('accounting')) { drawAcct(acctSlot, lede, tasks); acctSlot.hidden = false; loadTicks(false); } else { acctSlot.replaceChildren(); acctSlot.hidden = true; } }
    if (legalSlot) { if (r.has('legal') && !tasks) { drawLegal(legalSlot, lede); legalSlot.hidden = false; } else { legalSlot.replaceChildren(); legalSlot.hidden = true; } }
  };
  /* for the task list (ops.js): the month-end items and their ticks */
  const ticksInfo = () => ({ ok: ticks.ok, can: ticks.can, busy: ticks.busy, err: ticks.err, loading: Boolean(ticks.p) });
  const tickMonth = (s, done) => tick(s, done);
  function redraw() {
    const on = typeof dash.activeTab === 'function' ? dash.activeTab() : null;
    if (on === 'acct' || on == null) drawMonthCard();
    else if (typeof dash.stale === 'function') dash.stale('acct');
    if (mdSlots && (on === 'myday' || on == null)) {
      if (root.CC_MYDAY && typeof root.CC_MYDAY.render === 'function') root.CC_MYDAY.render();
      else drawMyDay(mdSlots.acctSlot, mdSlots.legalSlot, mdSlots.roles, mdSlots.opts);
    } else if (mdSlots && typeof dash.stale === 'function') dash.stale('myday');
  }

  root.CC_ROLEDAY = { rules, verdict, drawMyDay, loadTicks, monthStates, ticksInfo, tickMonth, tickNote, legalDay: () => {
    const docs = rowsOf('sign_docs'); const deals = rowsOf('rb_deals');
    if (docs.status !== 'ok') return { status: docs.status, scope: Boolean(docs.scope), message: docs.message || '' };
    return { status: 'ok', dealsOk: deals.status === 'ok', L: legalDay({ docs: docs.data, deals: deals.status === 'ok' ? deals.data : [], now: Date.now() }) };
  } };
  const begin = () => {
    dash.onData(() => { drawMonthCard(); loadTicks(false); }, 'acct');
    document.addEventListener('cc-signin', () => { ticks.at = 0; });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
}(typeof window !== 'undefined' ? window : null));

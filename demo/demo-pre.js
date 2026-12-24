/* Campaign Command Center demo, first of its scripts to run. In the standalone demo build it is the first script on
   the page (before world.js and the data layer). On the live dashboard it is run from the locked demo part when a
   demo login signs in (site/index.html startDemo), with window.__DEMO_LIVE__ saying where the real backend is and who
   is really signed in.
   1. The clock. The demo's data rolls with today's date, but the dashboard's campaign windows end on Jan 31, 2027, so
      after HOLD_AT the page's clock is moved back by whole weeks (weekday and time of day kept). ?asof=YYYY-MM-DD
      sets the demo's date for checking.
   2. Who is signed in: a made-up founder login, so the page opens as it does for a teammate (the data layer's
      gateOrLoad signs in window.__DEMO_USER__ when the data is already on the page).
   3. The backend. Every call the page makes to its backend is answered here, from memory, and every other address
      except the page's own files, the chart library and the fonts is refused. Changes "to the CRM", marks and saved
      messages live in this tab only (sessionStorage) and can be undone. For a demo login on the live dashboard two
      things still go to the real backend, under the real login and nothing else with them: the check that the login
      still holds (and signing out), and the tally of which sections were on screen, which the team reads in the
      activity log. */
(function () {
  'use strict';
  const LIVE = window.__DEMO_LIVE__ && typeof window.__DEMO_LIVE__ === 'object' ? window.__DEMO_LIVE__ : null;
  let liveOrigin = null;
  try { liveOrigin = LIVE && LIVE.backend ? new URL(LIVE.backend).origin : null; } catch (err) { liveOrigin = null; }
  /* ---------------------------------------------------------------- 1. the clock */
  const HOLD_AT = Date.parse('2027-01-29T18:00:00Z');
  const WEEK = 7 * 864e5;
  const RealDate = Date;
  const realNow = RealDate.now();
  let shift = 0;
  const asof = /[?&]asof=(\d{4}-\d{2}-\d{2})/.exec(location.search);
  /* On the live dashboard the made-up firm was built by the site build, so the page keeps the clock that build used. */
  if (LIVE && Number.isFinite(LIVE.shift)) shift = LIVE.shift;
  else if (asof) shift = Math.round((Date.parse(asof[1] + 'T12:00:00Z') - Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new RealDate(realNow)) + 'T12:00:00Z')) / 864e5) * 864e5;
  else if (realNow > HOLD_AT) shift = -Math.ceil((realNow - HOLD_AT) / WEEK) * WEEK;
  if (shift) {
    class DemoDate extends RealDate {
      constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); }
      static now() { return RealDate.now() + shift; }
    }
    DemoDate.UTC = RealDate.UTC; DemoDate.parse = RealDate.parse;
    window.Date = DemoDate;
  }
  window.__DEMO_NOW__ = () => Date.now();

  /* ---------------------------------------------------------------- 2. the made-up login */
  window.__DEMO__ = true;
  window.__DEMO_USER__ = { name: 'Mack', perms: ['zoho'], roles: ['sales'], tabs: null, manage: false, team: false };
  window.CC_ASK_URL = 'https://api.demo.invalid';
  try { localStorage.removeItem('cc-start-tab-v1'); } catch (err) { /* no storage */ }

  /* ---------------------------------------------------------------- 3. the backend, answered here */
  const store = (() => {
    const K = 'cc-demo-state-v1';
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(K) || 'null'); } catch (err) { s = null; }
    s = s && typeof s === 'object' ? s : { changes: [], marks: [], drafts: [], ticks: [], seq: 0 };
    return { s, save: () => { try { sessionStorage.setItem(K, JSON.stringify(s)); } catch (err) { /* private mode */ } } };
  })();
  const S = store.s;
  const nowIso = () => new Date().toISOString();
  const OPTIONS = {
    priority: ['1', '3', '5', '9', '11', '99'], li: ['Requested', 'Connected', 'Email Required'], assigned: ['Mack', 'Shruti', 'Hemang'],
    roles: ['Founder Network', 'Client', 'Referral Partner', 'Platform Provider', 'Employee/Contractor', 'Advisor', 'Private Advisor', 'Introducer', 'Personal'],
    deal_types: ['Fixed Bid', 'Time & Material', 'SaaS', 'Placement Fee', 'Platform Solutions', 'Reseller/ Referral Partner', 'Platform Provider Agreement'],
    branding: ['Brightwater'], deal_stage: 'Identify', stage_moves: { 'Work Completed': ['Closed'] }, tier: ['Premium', 'Second tier', 'Pursue', 'Not a platform provider'], next_max: 100,
  };
  const KIND = { contact_priority: ['Contacts', 'Priority'], contact_li: ['Contacts', 'LI_Connect'], contact_assigned: ['Contacts', 'Assigned'], contact_roles: ['Contacts', 'Relationship_Type'], task_done: ['Tasks', 'Status'], task_due: ['Tasks', 'Due_Date'], meeting_done: ['Events', 'Meeting_Status'], deal_stage: ['Deals', 'Stage'], deal_amount: ['Deals', 'Amount'], deal_next: ['Deals', 'Next_Step'], account_tier: ['Accounts', 'Partner_Tier'], contact_b2b: ['Contacts', 'Tag'], deal_create: ['Deals', 'create'] };
  const me = () => (window.__DEMO_USER__ || {}).name || 'Mack';
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const no = (msg) => json(403, { ok: false, code: 'demo', error: msg || 'That part needs your own build. Book a walkthrough to see it on your data.' });
  const toast = (text) => { try { document.dispatchEvent(new CustomEvent('cc-demo-toast', { detail: { text } })); } catch (err) { /* ignore */ } };
  const api = async (method, url, body) => {
    const path = url.pathname;
    const q = url.searchParams;
    if (method === 'GET' && path === '/me') return json(200, { ok: true, name: me(), team: false, perms: ['zoho'], tabs: null, roles: ['sales'], scope: { full: true, parts: [] }, pay: false, manage: false, model: 'demo', usage: { day_used: 0, day_limit: 100, month_pct: 0, month_left: true }, can_change: true, can_activity: false, can_legal: false, can_acct: false, can_tick: false, can_save_drafts: true, can_bb: false, prefs: {}, me_slug: null, can_tasks: false, can_fin_tick: false, can_see_checks: true, can_check: true });
    if (path === '/prefs') return json(200, { ok: true, prefs: {} });
    if (path === '/activity') return json(200, { ok: true });
    if (path === '/changes' && method === 'GET') return json(200, { ok: true, changes: S.changes.filter((c) => !q.get('since') || c.at > q.get('since')), can_change: true, options: OPTIONS, now: nowIso() });
    if (path === '/changes' && method === 'POST') {
      const k = KIND[body.kind];
      if (!k) return json(400, { ok: false, code: 'bad', error: 'That kind of change is not available in the demo.' });
      const again = body.key && S.changes.find((c) => c.key === body.key);
      if (again) return json(200, { ok: true, change: again, repeated: true });
      S.seq += 1;
      const rec = body.kind === 'deal_create' ? 'demo-deal-' + S.seq : String(body.id);
      const change = { id: S.seq, key: body.key || null, at: nowIso(), by: me(), kind: body.kind, module: k[0], record: rec, about: rec, field: k[1], old: body.expect === undefined ? null : body.expect, new: body.kind === 'task_done' ? 'Completed' : body.kind === 'meeting_done' ? 'Completed' : body.value, undo_of: null, undone_by: null };
      S.changes.push(change); store.save();
      toast('Changed in this demo only. In your build this writes to your CRM, with the same undo.');
      try { if (LIVE && window.CC_ACTIVITY && window.CC_ACTIVITY.note) window.CC_ACTIVITY.note('Made a change in the demo: ' + (body.kind === 'deal_create' ? 'created a deal' : k[1].replace(/_/g, ' ')), undefined, 'Demo'); } catch (err) { /* best effort */ }
      return json(200, { ok: true, change });
    }
    if (path === '/changes/undo' && method === 'POST') {
      const c = S.changes.find((x) => x.id === Number(body.id));
      if (!c || c.undone_by) return json(409, { ok: false, code: 'moved', error: 'That change was already undone.' });
      S.seq += 1;
      const u = Object.assign({}, c, { id: S.seq, at: nowIso(), by: me(), old: c.new, new: c.old, undo_of: c.id, key: null });
      c.undone_by = u.id; S.changes.push(u); store.save();
      return json(200, { ok: true, change: u, undid: c.id });
    }
    if (path === '/marks' && method === 'GET') return json(200, { ok: true, marks: S.marks, words: S.words || [], can_mark: true, channels: ['LinkedIn', 'Email', 'WhatsApp', 'Call', 'Text', 'In person', 'Other'], sent_back: 7, now: nowIso() });
    /* words pasted with "I sent it": the demo keeps only that they were given and how long they were, never the words */
    if (path === '/sent/words' && method === 'POST') {
      const w = { zid: String(body.zid), day: String(body.day), by: me(), at: nowIso(), len: String(body.text || '').trim().length };
      S.words = (S.words || []).filter((x) => !(x.zid === w.zid && x.day === w.day)); S.words.push(w); store.save();
      return json(200, { ok: true, words: w });
    }
    if (path === '/sent/words' && method === 'DELETE') { S.words = (S.words || []).filter((x) => !(x.zid === q.get('zid') && x.day === q.get('day'))); store.save(); return json(200, { ok: true }); }
    if (path === '/learn/switches' && method === 'GET') return json(200, { ok: true, switches: S.switches || [], can_switch: true, can_switch_all: false });
    if (path === '/learn/switch' && method === 'POST') {
      const sw = { key: String(body.key), off: Boolean(body.off), by: me(), at: nowIso() };
      S.switches = (S.switches || []).filter((x) => x.key !== sw.key); S.switches.push(sw); store.save();
      return json(200, Object.assign({ ok: true }, sw));
    }
    if (path === '/marks' && method === 'POST') {
      const mark = { kind: body.kind, ref: body.ref, by: me(), at: nowIso(), note: body.note || null };
      S.marks = S.marks.filter((m) => !(m.kind === mark.kind && m.ref === mark.ref)); S.marks.push(mark); store.save();
      return json(200, { ok: true, mark });
    }
    if (path === '/marks/clear' && method === 'POST') { S.marks = S.marks.filter((m) => !(m.kind === body.kind && m.ref === body.ref)); if (body.kind === 'sent') S.words = (S.words || []).filter((x) => x.zid + '|' + x.day !== body.ref); store.save(); return json(200, { ok: true, kind: body.kind, ref: body.ref }); }
    if (path === '/drafts' && method === 'GET') return json(200, { ok: true, drafts: S.drafts });
    if (path === '/drafts' && method === 'POST') { const saved = { zid: String(body.zid), text: String(body.text || ''), by: me(), at: nowIso(), how: 'hand', ask: null, base_at: body.base_at || null }; S.drafts = S.drafts.filter((d) => d.zid !== saved.zid); S.drafts.unshift(saved); store.save(); return json(200, { ok: true, saved }); }
    if (path === '/drafts' && method === 'DELETE') { const zid = q.get('zid'); S.drafts = S.drafts.filter((d) => d.zid !== zid); store.save(); return json(200, { ok: true, zid }); }
    if (path === '/deal-checks') return json(200, method === 'GET' ? { ok: true, checks: [] } : { ok: true });
    if (path === '/work/ticks' || path === '/acct/ticks') return json(200, method === 'GET' ? { ok: true, ticks: [] } : { ok: true });
    if (path === '/ask' && method === 'POST') {
      await new Promise((r) => setTimeout(r, 700 + Math.random() * 600));
      const answer = typeof window.__DEMO_ASK__ === 'function' ? window.__DEMO_ASK__(body) : null;
      if (!answer) return no('The assistant is still loading. Try again in a moment.');
      if (answer.result) return json(200, { ok: true, result: answer.result, usage: { day_used: 1, day_limit: 100, month_pct: 0, month_left: true } });
      if (body.kind === 'draft') {
        const saved = { zid: String(body.draft && body.draft.zid), text: answer.message, by: me(), at: nowIso(), how: 'ask', ask: body.ask, base_at: body.draft ? body.draft.base_at : null };
        S.drafts = S.drafts.filter((d) => d.zid !== saved.zid); S.drafts.unshift(saved); store.save();
        return json(200, { ok: true, message: answer.message, note: answer.note, saved, usage: { day_used: 1, day_limit: 100, month_pct: 0, month_left: true } });
      }
      if (body.kind === 'write') {
        const d = body.draft || {}; const made = { channel: d.channel, from: d.from, note: answer.note || '', by: me(), at: nowIso() };
        const saved = { zid: String(d.zid), text: answer.message, by: me(), at: nowIso(), how: 'written', ask: `${d.channel} from ${d.from}`, base_at: null, made };
        S.drafts = S.drafts.filter((x) => x.zid !== saved.zid); S.drafts.unshift(saved); store.save();
        return json(200, { ok: true, message: saved.text, note: made.note, made: { channel: d.channel, from: d.from }, saved, usage: { day_used: 1, day_limit: 100, month_pct: 0, month_left: true } });
      }
      return json(200, { ok: true, answer: answer.text, cut: false, usage: { day_used: 1, day_limit: 100, month_pct: 0, month_left: true } });
    }
    return no();
  };
  const realFetch = window.fetch.bind(window);
  const ALLOWED = [location.origin, 'https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
  window.fetch = async (input, init) => {
    const href = typeof input === 'string' ? input : input && input.url ? input.url : String(input);
    const url = new URL(href, location.href);
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (url.hostname === 'api.demo.invalid' || /workers\.dev$/.test(url.hostname) || (liveOrigin && url.origin === liveOrigin)) {
      /* the real login's own business with the real backend: is it still signed in, signing out, its visit, and
         the logo and color a manager set for it (backend/brand.js) */
      if (liveOrigin && (url.pathname === '/auth/session' || url.pathname === '/auth/signout' || url.pathname === '/auth/signin' || (url.pathname === '/activity' && method === 'POST') || (url.pathname === '/brand' && method === 'GET'))) {
        const who = LIVE.who();
        const headers = new Headers((init && init.headers) || (input && typeof input === 'object' && input.headers) || {});
        if (url.pathname !== '/auth/signin') { headers.set('x-cc-user', who.name); headers.set('x-cc-auth', who.token); }
        return realFetch(liveOrigin + url.pathname + url.search, Object.assign({}, init || {}, { method, headers }));
      }
      let body = null;
      try { body = init && init.body ? JSON.parse(init.body) : null; } catch (err) { body = null; }
      return api(method, url, body || {});
    }
    if (!ALLOWED.includes(url.origin)) return Promise.reject(new TypeError('The demo does not reach outside addresses.'));
    return realFetch(input, init);
  };
  try { if (navigator.sendBeacon) navigator.sendBeacon = () => true; } catch (err) { /* read-only in some browsers */ }
  /* A button that would open another site in a new tab (the CRM, a profile, a shared folder) explains instead. */
  const tabNote = (url) => (/crm\.example|zoho\./i.test(url) ? 'In your build, this opens the record in your CRM.' : /linkedin\.com/i.test(url) ? 'In your build, this opens their profile on the professional network.' : /drive\.example|google\.com/i.test(url) ? 'In your build, this opens the file in your shared drive.' : 'In the demo, links to other sites stay closed.');
  const realOpen = window.open;
  window.open = function (url) {
    const u = String(url || '');
    if (/^https:\/\/techtranspire\.zohobookings\.com\//.test(u)) return realOpen.apply(window, arguments);
    document.dispatchEvent(new CustomEvent('cc-demo-toast', { detail: { text: tabNote(u) } }));
    return null;
  };
  /* The full conversation history: the live page downloads it locked; the demo hands over world.js's copy. */
  let lazy = null;
  Object.defineProperty(window, 'CC_LAZY', {
    configurable: true,
    get: () => (name) => (name === 'cos_feed' ? Promise.resolve(window.__DEMO_FEED__ || null) : lazy ? lazy(name) : Promise.resolve(null)),
    set: (fn) => { lazy = fn; },
  });
})();

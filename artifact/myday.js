/* My day (Hemang, Dec 10, 2026): the first tab, and the one a named login opens on unless that person chose another.

   The activity log's first day showed where the time goes: 139 of 151 active minutes on B2B Today, most of it on the
   follow-up order, the contact brief and today's meetings, while four other "what to do" lists (Today's queue, Do
   this next, the Priority 3 queue, the Chief of Staff action items) got none. Each answered part of one question:
   what do I do today. This tab answers it once, for one person, from the lists the dashboard already works out:

     Meetings today      the day's meetings, with the meeting brief;
     We owe              one row per person: a reply (the B2B follow-up order's Reply owed band, Founder Network
                         Today's commitments, a LinkedIn or email reply in Today's queue) or a step a conversation
                         note says is ours at Urgent or Soon;
     Message next        the next people to write to, from the B2B order (Ready) and Founder Network Today's next
                         moves, one list by score, each row saying which campaign it is from;
     Path to target      the 90-day campaign and what would close the gap (target.js);
     Fix in Zoho         the clean-up items on that person's records.

   Whose day: the CRM owner (Assigned in Zoho). It opens on the signed-in person; someone who owns nobody opens on
   Everyone, and the chips switch to anyone else. Nothing here is a new rule: a row is in We owe because the list it
   came from says so, and its campaign label says which. A person is listed once, under the most pressing thing owed.

   Founder Network rows need the bot's full history to read email the right way round (our own email reads as
   inbound in every other team mailbox). It is fetched in the background after the tab has drawn, only when this
   person has Founder Network people, and the card says so until it lands.

   The opening tab is each person's own choice, saved against their login in the backend (backend/prefs.js) and
   mirrored on the device so it applies before anything is drawn. The shared passcode keeps the old opening tab.

   By role (Hemang, Dec 11, 2026): a person holding the Accounting or Legal role on the Logins screen sees that role's
   section first (roleday.js draws it into #md-acct and #md-legal). Someone without the Sales role sees only those:
   none of the sales lists, which read data their login is not given.

   The order on a sales day (Hemang, Dec 24, 2026, from the whole-dashboard review: his own 73 tasks pushed the day's
   meetings five screens down on a phone, where Mack spends most of his time here): today's meetings, then who we owe a
   reply or a step, then the person's tasks (what is for today, the rest one button away), then everything else. The
   line on top counts each part and jumps to it. Someone whose work is their task list can keep it at the top.

   Round 2 (Hemang, Dec 11, 2026): the person's own task list comes first (ops.js, #md-tasks). Marketing and Legal see
   only that list; Legal's carries all of the team's legal work, so the Legal section is not drawn beside it.
   Accounting's carries what falls due in the next few days, and the Accounting section keeps the billing lists. On
   the sales day, someone who manages logins is asked about projects that may be finished (#md-finished).

   Rules are pure (`window.CC_MYDAY`, `module.exports`; tests/myday.test.mjs). Public passcode-locked site only. Undo:
   drop this file, its stylesheet, the tab button and the section; nothing else reads it. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const DAY = 864e5;
  const firstName = (v) => str(v).trim().split(/\s+/)[0] || '';
  /* pick: '' everyone, '-' nobody assigned, else a first name */
  const isMine = (pick, owner) => (!pick ? true : pick === '-' ? !firstName(owner) : firstName(owner).toLowerCase() === str(pick).toLowerCase());
  const KIND_RANK = { 'Reply owed': 0, 'Step in': 0.5, 'We owe a step': 2, 'We promised': 2.5, 'Follow up': 3, 'Chase signature': 4, 'Zoho task': 5 };
  const rankOf = (kind) => (kind in KIND_RANK ? KIND_RANK[kind] : 9);
  const CAMP = { b2b: 'B2B', fn: 'Founder Network', icp: 'ICP', mc: 'Medical Courier', none: 'No campaign' };
  /* someone carrying the B2B tag is worked on B2B Today whatever else they are */
  const campOf = (z) => { const c = (z && z.camps) || []; return c.includes('rp') ? 'b2b' : c.includes('fn') ? 'fn' : c.includes('icp') ? 'icp' : c.includes('mc') ? 'mc' : 'none'; };
  /* every label a person carries, for display: someone in the B2B campaign who is also Founder Network shows both
     (Hemang, Dec 10, 2026). Which list they are worked on is still campOf: the B2B tag wins. */
  const campsOf = (z, camp) => { const c = (z && z.camps) || []; return c.includes('rp') && c.includes('fn') ? ['b2b', 'fn'] : [camp || campOf(z)]; };
  const NOTE_NOW = ['urgent', 'soon'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* a plain day as words, with the year only when it is not this one */
  const dayWords = (day, thisYear) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(day)); if (!m) return str(day); const y = thisYear || String(new Date().getUTCFullYear()); return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${m[1] !== y ? ', ' + m[1] : ''}`; };
  const CLEANUP = ['Close in Zoho', 'Update Zoho'];
  const STEP_IN_OWNER = 'Mack';

  /* One person's day from the lists the page already holds.
       b2b       ranked rows of the B2B follow-up order (follow-rank.js `rank`)
       fn        { commits, moves, fixes } from Founder Network Today's queue, or null while it is not built
       notes     live action items from the notes engine
       queue     Today's queue items on B2B Today that are still open
       toMark    people with a past meeting to mark Completed in Zoho
       meetings  today's meeting rows (upcoming.js), each with `z` the contact
       people    Map of Zoho contact id to the contact row (name, account, assigned, priority, dnc, camps)
     Everything is filtered to `owner`; `owners` counts everyone's rows so the chips can say how much each person has. */
  function dayOf({ owner, b2b, fn, notes, queue, toMark, meetings, people, now }) {
    const who = people || new Map();
    const t0 = Number.isFinite(now) ? now : Date.now();
    const owed = new Map();
    const put = (row, as) => {
      const key = as || row.zid;
      const had = owed.get(key);
      if (!had) { owed.set(key, Object.assign({ also: [], key }, row)); return; }
      /* one row per person: the more pressing thing leads, the other rides along */
      const lead = rankOf(row.kind) < rankOf(had.kind) ? row : had;
      const other = lead === row ? had : row;
      const also = [...had.also, ...(row.also || [])];
      if (other.what && other.what !== lead.what && !also.includes(other.what)) also.push(other.what);
      owed.set(key, Object.assign({}, lead, { key, also, draft: lead.draft || other.draft || null }));
    };
    (b2b || []).filter((r) => r.band === 'Reply owed').forEach((r) => {
      /* the message that waits on us, which is not always the last thing they wrote (follow-rank.js waitingOn) */
      const m = (r.reply && r.reply.state === 'owed' && r.reply.msg) || null;
      const words = m && root && root.CC_FOLLOW && root.CC_FOLLOW.saidIn ? root.CC_FOLLOW.saidIn(m) : '';
      const on = m ? (m.ch === 'Chat' ? '' : str(m.ch)) : str(r.theirsLabel).replace(/\s*\(.*$/, '');
      put({
        zid: str(r.id), name: r.name, company: r.account || '', camp: 'b2b', owner: firstName(r.owner), priority: str(r.priority), kind: 'Reply owed',
        what: on ? `Reply on ${on}` : 'Reply to their message', why: (r.reach ? r.reach.why : '') + (words ? ': ' + words : ''), since: m ? m.t : Number.isFinite(r.lastTheirs) ? r.lastTheirs : null, draft: r.draft || null,
        skip: m && root && root.CC_FOLLOW && root.CC_FOLLOW.closedRef ? root.CC_FOLLOW.closedRef(r.id, m) : null,
      });
    });
    ((fn && fn.commits) || []).filter((a) => a && a.r && a.r.zid && a.type !== 'Prepare').forEach((a) => {
      /* A step-in is Mack's move on someone Shruti works in the B2B campaign (Founder Network Today, With Shruti for
         B2B): it is his row whoever the CRM owner is, and it never merges with, or takes the place of, the B2B
         owner's own row for that person. */
      const stepIn = a.type === 'Step in';
      put({
        zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', owner: stepIn ? STEP_IN_OWNER : firstName(a.owner || a.r.owner), priority: str(a.r.priority || ''), kind: a.type,
        what: a.text, why: a.why || '', since: Number.isFinite(a.age) ? t0 - a.age * DAY : null, next: a.next || '', skip: a.skip || null,
      }, stepIn ? 'stepin:' + str(a.r.zid) : null);
    });
    /* a message already listed from the follow-up order is not said twice */
    (queue || []).filter((a) => a && a.type === 'Reply' && a.id && !(a.msg && owed.has(str(a.id)) && owed.get(str(a.id)).kind === 'Reply owed')).forEach((a) => {
      const z = who.get(str(a.id)) || {};
      put({ zid: str(a.id), name: a.name || z.name, company: a.account || z.account || '', camp: campOf(z) === 'none' ? 'b2b' : campOf(z), owner: firstName(z.assigned), priority: str(z.priority || ''), kind: 'Reply owed',
        what: a.action || 'Reply to their message', why: a.why_now || a.why || '', since: a.in_at ? Date.parse(a.in_at) : null });
    });
    (notes || []).filter((n) => n && n.contactId && n.direction === 'ours' && NOTE_NOW.includes(str(n.priority).toLowerCase()) && n.next).forEach((n) => {
      const z = who.get(str(n.contactId));
      if (!z || z.dnc || z.staff || ['9', '11', '33'].includes(str(z.priority))) return;
      put({ zid: str(n.contactId), name: z.name, company: z.account || '', camp: campOf(z), owner: firstName(z.assigned), priority: str(z.priority || ''), kind: 'We owe a step',
        what: str(n.next), why: (n.on ? `From the conversation note of ${dayWords(n.on)}` : 'From a conversation note') + (n.since ? `; we ${n.since.how} ${n.since.how === 'wrote' ? 'to them ' : ''}on ${dayWords(n.since.day)} since` : ''), since: n.on ? Date.parse(n.on + 'T18:00:00Z') : null, urgent: str(n.priority).toLowerCase() === 'urgent' });
    });
    const byOwed = (a, b) => rankOf(a.kind) - rankOf(b.kind)
      /* replies: the newest message first; everything else: the oldest first */
      || (rankOf(a.kind) === 0 ? (b.since || 0) - (a.since || 0) : (a.since || t0) - (b.since || t0))
      || str(a.name).localeCompare(str(b.name));
    const owedAll = [...owed.values()].sort(byOwed);

    const nextAll = [];
    const taken = new Set([...owed.values()].filter((r) => r.kind !== 'Step in').map((r) => r.zid));
    (b2b || []).filter((r) => r.band === 'Ready' && !taken.has(str(r.id))).forEach((r) => nextAll.push({
      zid: str(r.id), name: r.name, company: r.account || '', camp: 'b2b', owner: firstName(r.owner), priority: str(r.priority), score: Number(r.score) || 0,
      what: 'lastOurs' in r && !r.lastOurs ? 'Start a conversation' : r.draft && r.draft.kind === 'reconnect' ? 'Reconnect' : 'Follow up', why: r.reach ? r.reach.why : '', reaction: r.reaction ? r.reaction.label : '', draft: r.draft || null,
    }));
    ((fn && fn.moves) || []).filter((a) => a && a.r && a.r.zid && !taken.has(str(a.r.zid))).forEach((a) => nextAll.push({
      zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', owner: firstName(a.owner || a.r.owner), priority: str(a.r.priority || ''), score: Number(a.score) || 0,
      what: a.text, why: a.why || '', next: a.next || '',
    }));
    const seen = new Set();
    const nextOne = nextAll.sort((a, b) => b.score - a.score || (a.camp === 'b2b' ? 0 : 1) - (b.camp === 'b2b' ? 0 : 1) || str(a.name).localeCompare(str(b.name)))
      .filter((r) => (seen.has(r.zid) ? false : (seen.add(r.zid), true)));

    const fixAll = [];
    ((fn && fn.fixes) || []).filter((a) => a && a.r && a.r.zid).forEach((a) => fixAll.push({ zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', owner: firstName(a.owner || a.r.owner), what: a.text, why: a.why || '' }));
    (queue || []).filter((a) => a && CLEANUP.includes(a.type) && a.id).forEach((a) => { const z = who.get(str(a.id)) || {}; fixAll.push({ zid: str(a.id), name: a.name || z.name, company: a.account || z.account || '', camp: campOf(z) === 'none' ? 'b2b' : campOf(z), owner: firstName(z.assigned), what: a.action, why: a.why_now || '' }); });
    (toMark || []).filter((p) => p && p.id && p.days && p.days.length).forEach((p) => fixAll.push({ zid: str(p.id), name: p.name, company: p.account || '', camp: 'b2b', owner: firstName(p.assigned), what: `Mark the meeting of ${p.days.join(', ')} Completed in Zoho`, why: 'It is on a calendar or a recording and Zoho still shows it open, so Zoho’s own counts miss it' }));

    const meetAll = (meetings || []).map((m) => Object.assign({}, m, { owner: firstName(m.z && m.z.assigned), camp: campOf(m.z) }));

    const tally = new Map();
    const count = (o, k) => { const key = firstName(o) || '-'; if (!tally.has(key)) tally.set(key, { name: key, owed: 0, next: 0, fixes: 0, meetings: 0 }); tally.get(key)[k] += 1; };
    owedAll.forEach((r) => count(r.owner, 'owed')); nextOne.forEach((r) => count(r.owner, 'next')); fixAll.forEach((r) => count(r.owner, 'fixes')); meetAll.forEach((r) => count(r.owner, 'meetings'));
    const owners = [...tally.values()].filter((o) => o.name !== '-').sort((a, b) => (b.owed + b.next) - (a.owed + a.next) || a.name.localeCompare(b.name));

    const mine = (r) => isMine(owner, r.owner);
    const band = (k) => (b2b || []).filter((r) => r.band === k && isMine(owner, r.owner)).length;
    return {
      owner: owner || '',
      owed: owedAll.filter(mine), next: nextOne.filter(mine), fixes: fixAll.filter(mine),
      meetings: meetAll.filter(mine), otherMeetings: owner ? meetAll.filter((r) => !mine(r)) : [],
      resting: band('Resting'), booked: band('Booked'), held: band('Hold'),
      owners, unassigned: tally.get('-') || null,
      total: { owed: owedAll.length, next: nextOne.length },
      fnPeople: ((fn && fn.commits) || []).concat((fn && fn.moves) || []).some((a) => a && isMine(owner, a.owner || (a.r && a.r.owner))),
    };
  }

  const api = { dayOf, isMine, campOf, campsOf, firstName, CAMP, KIND_RANK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root) return;
  root.CC_MYDAY = api;
  if (!root.document || !root.dash) return;

  /* ====================================================================================================
     the page
     ==================================================================================================== */
  const dash = root.dash;
  const document = root.document;
  const mount = document.getElementById('md-root');
  if (!mount) return;
  const CT = 'America/Chicago';
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const apiBase = () => str(root.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const START_KEY = 'cc-start-tab-v1';
  /* on a phone a row is a block of its own, so fewer are open at once */
  const SHOW = root.matchMedia && root.matchMedia('(max-width: 720px)').matches ? 5 : 10;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const intF = (v) => Number(v || 0).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' ? d.data || [] : null; };
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDay = (t) => dayFmt.format(new Date(t));
  const longFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, weekday: 'long', month: 'short', day: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' });
  const istFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
  const shortFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric' });
  const sinceF = (t, now) => {
    if (!Number.isFinite(t)) return '—';
    const n = Math.max(0, Math.round((Date.parse(ctDay(now) + 'T12:00:00Z') - Date.parse(ctDay(t) + 'T12:00:00Z')) / DAY));
    return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : `${shortFmt.format(new Date(t))} (${n} days)`;
  };

  const st = { owner: null, picked: false, open: new Set(), briefs: new Set(), allOwed: false, allNext: false, fnAsked: false, fnTried: false, others: false };

  /* ---------- which tab the dashboard opens on ---------- */
  const pageAt = (hash) => { const id = String(hash || '').split('=')[0]; const n = id ? document.getElementById(id) : null; const p = n ? n.closest('.cc-page') : null; return p ? p.id : null; };
  const start = { named: Boolean(pageAt(root.location.hash.slice(1))), moved: false, saved: null, state: '', user: null };
  /* the tabs this person can see (the Logins screen can hide some) */
  const tabs = () => [...document.querySelectorAll('.cc-tab[data-tab]:not([data-nostart]):not([hidden])')].map((t) => [t.dataset.tab, t.textContent.trim()]);
  const isTab = (id) => tabs().some(([k]) => k === id);
  const cacheRead = () => { try { return JSON.parse(root.localStorage.getItem(START_KEY) || '{}') || {}; } catch (err) { return {}; } };
  const cacheWrite = (name, tab) => { try { const all = cacheRead(); if (tab) all[name] = tab; else delete all[name]; root.localStorage.setItem(START_KEY, JSON.stringify(all)); } catch (err) { /* private mode: the backend still holds it */ } };
  document.addEventListener('click', (e) => { if (e.isTrusted && e.target && e.target.closest && e.target.closest('.cc-tab, .cc-sec, [data-go]')) start.moved = true; }, true);
  root.addEventListener('hashchange', () => { start.moved = true; });
  /* Open `tab` unless the address named a place or the person has already gone somewhere. */
  const openOn = (tab) => { if (start.named || start.moved || !isTab(tab) || typeof dash.showTab !== 'function') return; if (dash.activeTab && dash.activeTab() === tab) return; dash.showTab(tab); };
  const prefCall = async (method, body) => {
    const u = root.CC_USER;
    if (!u || !u.name || !u.auth || !apiBase()) throw new Error('Sign in with your own password to save this.');
    const res = await root.fetch(apiBase() + '/prefs', { method, headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || 'That could not be saved. Try again.');
    return j.prefs || {};
  };
  const signedIn = (name) => {
    start.user = name || null;
    if (!name || name === 'Team') return; /* the shared passcode keeps the page's own opening tab */
    const had = cacheRead()[name] || null;
    start.saved = had;
    openOn(had || 'myday');
    prefCall('GET').then((p) => {
      const tab = p.start_tab && isTab(p.start_tab) ? p.start_tab : null;
      if (tab === start.saved) return;
      start.saved = tab;
      cacheWrite(name, tab);
      openOn(tab || 'myday');
      drawStart();
    }).catch(() => { /* the device's copy stands */ });
  };
  document.addEventListener('cc-signin', (e) => signedIn(e.detail ? e.detail.name : null));

  /* ---------- the page's parts ---------- */
  const hero = el('section', 'cc-card cc-md-hero');
  hero.setAttribute('aria-labelledby', 'md-title');
  const title = el('h2', null, 'My day');
  title.id = 'md-title';
  const dateLine = el('span', 'cc-md-date');
  const verdict = el('p', 'cc-md-verdict');
  const chips = el('div', 'cc-md-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Whose day');
  const startBox = el('div', 'cc-md-start');
  const headRow = el('div', 'cc-md-headrow');
  const titleBox = el('div', 'cc-md-titlebox');
  titleBox.append(title, dateLine);
  headRow.append(titleBox, startBox);
  hero.append(headRow, verdict, chips);
  const card = (id, name) => {
    const c = el('section', 'cc-card cc-md-card');
    c.id = id;
    const h = el('h2', null, name);
    h.id = id + '-title';
    c.setAttribute('aria-labelledby', h.id);
    const sub = el('p', 'cc-md-sub');
    const body = el('div', 'cc-md-body');
    c.append(h, sub, body);
    return { c, h, sub, body };
  };
  const meet = card('md-meet', 'Meetings today');
  const owe = card('md-owed', 'We owe');
  const nxt = card('md-next', 'Message next');
  /* Possibly missed (missed.js) draws itself into this slot */
  const missed = el('div', 'cc-md-missed');
  missed.id = 'md-missed';
  const target = el('div', 'cc-md-target');
  target.id = 'md-target';
  const fix = card('md-fix', 'Fix in Zoho');
  /* the person's own task list (ops.js), first; then the Accounting and Legal sections (roleday.js draws them) for
     whoever holds those roles; then, for someone who manages logins, the projects that may be finished (ops.js) */
  const tasksSlot = el('div', 'cc-rd-slot');
  tasksSlot.id = 'md-tasks';
  const acctSlot = el('div', 'cc-rd-slot');
  acctSlot.id = 'md-acct';
  const legalSlot = el('div', 'cc-rd-slot');
  legalSlot.id = 'md-legal';
  const finSlot = el('div', 'cc-rd-slot');
  finSlot.id = 'md-finished';
  const how = el('details', 'cc-md-how');
  how.append(el('summary', null, 'How this page is put together'));
  [
    'Whose day: the CRM owner, which is Assigned on the contact in Zoho. It opens on whoever signed in; the chips switch to anyone else or to everyone.',
    'We owe: a reply (their message is newer than anything from us, within 30 days) from the B2B follow-up order, Founder Network Today and Today’s queue, and a step a conversation note says is ours at Urgent or Soon. One row per person, the most pressing thing first: replies newest first, then steps oldest first.',
    'Message next: people ready for a message in the B2B follow-up order and the next moves on Founder Network Today, in one list by score. Anyone we wrote to in the last day rests, anyone with a meeting booked is prepared for instead, and anyone unhappy is held.',
    'Possibly missed: what none of the lists above shows. Someone outside the two campaigns who wrote last, a question of theirs nobody answered, something we said we would do, a meeting with nothing after it. Not needed hides that one flag for everyone.',
    'I sent it: marks that you wrote to them on a channel nothing here reads. Everyone sees it, the person stops reading as owed, and it counts as a follow-up. It is kept on the dashboard and never written to Zoho.',
    'Your tasks: when the hourly scan gathers tasks for you, from Jira, your WhatsApp chats and your calls, they come first, with Done to tick them off. Someone who manages logins is also asked whether a project the scan reads as finished really is.',
    'Nothing is sent from this page and nothing on it changes Zoho, except through the confirmed Change in Zoho steps in a person’s brief.',
  ].forEach((t) => how.append(el('p', 'cc-md-sub', t)));
  mount.append(hero, meet.c, owe.c, tasksSlot, acctSlot, legalSlot, finSlot, missed, nxt.c, target, fix.c, how);
  /* the tasks sit under We owe, or at the top for someone who asked for that on this device */
  const TASKS_KEY = 'cc-md-tasks-first-v1';
  const tasksFirst = () => { try { return root.localStorage.getItem(TASKS_KEY) === '1'; } catch (err) { return false; } };
  const placeTasks = () => { const at = tasksFirst() ? hero : owe.c; if (tasksSlot.previousElementSibling !== at) at.after(tasksSlot); };
  const setTasksFirst = (on) => {
    try { if (on) root.localStorage.setItem(TASKS_KEY, '1'); else root.localStorage.removeItem(TASKS_KEY); } catch (err) { /* private mode: it lasts until the page is closed */ }
    render(); tasksSlot.scrollIntoView({ block: 'nearest' });
  };
  const rolesNow = () => (root.CC_ROLES instanceof Set && root.CC_ROLES.size ? root.CC_ROLES : new Set(['sales']));

  /* the campaign's own color, read off its tab so the label and the tab can never disagree; the word always shows */
  const HUE_TAB = { b2b: 'tab-today', fn: 'tab-fn', icp: 'tab-icp', mc: 'tab-mc' };
  const hues = {};
  const hueOf = (camp) => {
    if (!(camp in hues)) { const dot = HUE_TAB[camp] ? document.querySelector('#' + HUE_TAB[camp] + ' .cc-dot') : null; hues[camp] = dot ? dot.style.background || root.getComputedStyle(dot).backgroundColor : ''; }
    return hues[camp];
  };
  const pill = (camp) => { const p = el('span', 'cc-md-camp', CAMP[camp] || CAMP.none); const h = hueOf(camp); if (h) p.style.setProperty('--cc-md-hue', h); return p; };
  /* one label per campaign the person is in: B2B and Founder Network both show when they carry both */
  const pills = (camp, z) => { const w = el('span', 'cc-md-camps'); campsOf(z, camp).forEach((k) => w.append(pill(k))); return w; };
  const nameCell = (r) => {
    const td = el('td', 'cc-md-who');
    const known = people().has(r.zid);
    if (known && typeof root.CC_BRIEF === 'function') {
      const b = btn('cc-md-name', r.name || 'Contact', () => root.CC_BRIEF(r.zid));
      b.dataset.cid = r.zid;
      b.title = `Open ${r.name || 'their'}${r.name ? '’s' : ''} brief: what is on record, the next step and Ask Claude`;
      td.append(b);
    } else { const s = el('span', 'cc-md-name-plain', r.name || 'Contact'); if (known) s.dataset.cid = r.zid; td.append(s); }
    if (r.company) td.append(el('small', null, r.company));
    return td;
  };

  let peopleMemo = { src: null, map: new Map() };
  function people() {
    const rows = rowsOf('qa_contact_rows');
    if (rows !== peopleMemo.src) peopleMemo = { src: rows, map: new Map((rows || []).map((r) => [str(r.id), r])) };
    return peopleMemo.map;
  }
  let draftMemo = { src: null, map: new Map() };
  const draftOf = (zid) => {
    const rows = rowsOf('fn_drafts');
    if (rows !== draftMemo.src) draftMemo = { src: rows, map: new Map((rows || []).filter((x) => x.kind_row === 'draft' && x.zid).map((x) => [str(x.zid), x])) };
    return draftMemo.map.get(str(zid)) || null;
  };
  const KIND = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
  /* where ask.js puts Write one now; these rows carry "I sent it" already */
  const writeSlot = (zid, line, again) => { const s = el('div', 'cc-ask-slot'); s.dataset.writeZid = zid || ''; s.dataset.writeSent = '1'; if (again) s.dataset.writeAgain = '1'; s.append(line); return s; };
  const draftBox = (r) => {
    const d = r.draft || draftOf(r.zid);
    const box = el('div', 'cc-md-draft');
    if (r.also && r.also.length) { const p = el('p', 'cc-md-sub'); p.append(el('b', null, 'Also open with them: '), r.also.join(' · ')); box.append(p); }
    if (r.next) { const p = el('p', 'cc-md-sub'); p.append(el('b', null, 'How: '), r.next); box.append(p); }
    if (!d) {
      box.append(writeSlot(r.zid, el('p', 'cc-md-sub', 'No message is written for them yet. Each day Claude writes up to 200 messages: first for the people we owe something, then by Priority.')));
      return box;
    }
    const h = el('p', 'cc-md-dhead');
    h.append(el('b', null, KIND[d.kind] || 'Suggested message'), ` · ${d.channel} from ${d.from}`);
    /* the class the B2B follow-up list uses, so Ask Claude revises it and the team's edit is shared (ask.js);
       data-sent: this row already carries "I sent it" */
    const ta = el('textarea', 'cc-fu-ta cc-md-ta');
    ta.value = (d.subject ? 'Subject: ' + d.subject + '\n\n' : '') + str(d.message);
    ta.rows = Math.min(18, Math.max(3, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1)));
    ta.setAttribute('aria-label', `${KIND[d.kind] || 'Suggested message'} for ${r.name}, editable`);
    ta.dataset.zid = r.zid;
    ta.dataset.sent = '1';
    const cp = btn('cc-chip', 'Copy', () => { if (root.navigator.clipboard) root.navigator.clipboard.writeText(ta.value); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    box.append(h, ta, cp);
    if (d.basis) box.append(el('p', 'cc-md-sub', 'Based on: ' + d.basis));
    if (d.caution) box.append(el('p', 'cc-md-sub cc-md-warn', 'Check first: ' + d.caution));
    if (d.stale) box.append(writeSlot(r.zid, el('p', 'cc-md-sub cc-md-warn', 'Something has happened since this was drafted. Read the latest exchange before sending, or have a new one written.'), true));
    box.append(el('p', 'cc-md-sub', `Drafted ${d.at ? shortFmt.format(new Date(d.at)) : 'earlier'} by Claude from the records on file. Nothing is sent from here.`));
    return box;
  };
  const actCell = (r, key) => {
    const td = el('td', 'cc-md-acts');
    const open = st.open.has(key);
    const d = r.draft || draftOf(r.zid);
    const mb = btn('cc-chip cc-days-btn', r.kind === 'Reply owed' || (d && d.kind === 'reply') ? 'Reply' : 'Message', () => { if (st.open.has(key)) st.open.delete(key); else st.open.add(key); render(); });
    mb.setAttribute('aria-expanded', String(open));
    const slot = el('span', 'cc-md-sent');
    slot.dataset.sentZid = r.zid;
    td.append(mb, slot);
    if (r.kind === 'Reply owed' && r.skip) { const na = el('span', 'cc-noans-slot'); na.dataset.noreply = r.skip; td.append(na); }
    return td;
  };
  const table = (label, heads, rows, cells, keyOf) => {
    const wrap = el('div', 'cc-b2-wrap cc-md-wrap');
    const t = el('table', 'cc-tbl cc-md-tbl');
    t.setAttribute('aria-label', label);
    const hr = el('tr');
    heads.forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    rows.forEach((r) => {
      const key = keyOf(r);
      const tr = el('tr');
      cells(r, key).forEach((c) => tr.append(c));
      tb.append(tr);
      if (st.open.has(key)) { const dr = el('tr', 'cc-days-row'); const c = el('td'); c.colSpan = heads.length; c.append(draftBox(r)); dr.append(c); tb.append(dr); }
    });
    t.append(tb); wrap.append(t);
    return wrap;
  };
  const moreBar = (all, flag, n) => { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st[flag] ? `Show the first ${SHOW}` : `Show all ${intF(n)}`, () => { st[flag] = !st[flag]; render(); })); return bar; };
  const goTab = (label, id, anchor) => btn('cc-md-go', label, () => { const t = document.getElementById('tab-' + id); if (t) t.click(); if (anchor) root.requestAnimationFrame(() => { const n = root.CC_B2_VIEW ? root.CC_B2_VIEW.reveal(anchor) : document.getElementById(anchor); if (n) n.scrollIntoView({ block: 'start' }); }); });

  /* ---------- the opening-tab control ---------- */
  function drawStart() {
    startBox.replaceChildren();
    const u = root.CC_USER;
    if (u === undefined) return; /* a local build with no sign-in */
    if (!u || !u.name || u.name === 'Team') { startBox.append(el('p', 'cc-md-sub', 'Signed in with the shared passcode. Sign in with your own password to choose the tab the dashboard opens on.')); return; }
    const lab = el('label', 'cc-md-startlab', 'The dashboard opens on ');
    const sel = el('select', 'cc-md-startsel');
    tabs().forEach(([k, name]) => { const o = el('option', null, name); o.value = k; sel.append(o); });
    sel.value = start.saved && isTab(start.saved) ? start.saved : 'myday';
    const note = el('span', 'cc-md-startnote', start.state);
    note.setAttribute('aria-live', 'polite');
    sel.addEventListener('change', () => {
      const tab = sel.value;
      note.textContent = 'Saving…';
      prefCall('POST', { key: 'start_tab', value: tab === 'myday' ? '' : tab }).then(() => {
        start.saved = tab === 'myday' ? null : tab;
        cacheWrite(u.name, start.saved);
        start.state = `Saved for ${firstName(u.name)}, on every device.`;
        note.textContent = start.state;
      }).catch((err) => { start.state = ''; note.textContent = (err && err.message) || 'That could not be saved.'; sel.value = start.saved || 'myday'; });
    });
    lab.append(sel);
    startBox.append(lab, note);
  }

  /* ---------- gather ---------- */
  const gather = (withFn) => {
    const now = Date.now();
    const b2b = root.CC_FOLLOW_VIEW && typeof root.CC_FOLLOW_VIEW.people === 'function' ? root.CC_FOLLOW_VIEW.people() : null;
    let fnModel = null;
    if ((st.fnAsked || withFn) && root.CC_FN_DAY) { try { fnModel = root.CC_FN_DAY.model(); } catch (err) { fnModel = null; } }
    const fn = fnModel && fnModel.queue ? { commits: fnModel.queue.commits, moves: fnModel.queue.moves, fixes: fnModel.queue.fixes } : null;
    const N = root.CC_NOTES;
    const noteRows = rowsOf('contact_notes');
    let notes = [];
    if (N && noteRows && noteRows.length && typeof N.actionItems === 'function') { try { notes = N.actionItems(noteRows, { since: N.sinceIndex ? N.sinceIndex({ touch: rowsOf('touch_all') || [], sent: root.CC_SENT ? root.CC_SENT.all() : [] }) : null }); } catch (err) { notes = []; } }
    /* Today's queue as the B2B tab has it: what is still open, read against every channel (b2b-today.js) */
    const queue = typeof root.CC_B2B_QUEUE === 'function' ? root.CC_B2B_QUEUE().open : [];
    /* Nobody is asked to mark meetings Completed in Zoho any more (Mack, Dec 16, 2026 Sales Engine call: Zoho is a record,
       Outlook is a record; the dashboard works out which meetings were held). The rule still takes the list. */
    const toMark = [];
    const up = root.CC_UPCOMING && typeof root.CC_UPCOMING.build === 'function' ? root.CC_UPCOMING.build() : null;
    const today = ctDay(now);
    const meetings = up ? up.rows.filter((r) => r.day === today) : null;
    return { now, today, b2b, fn, fnModel, notes, queue, toMark, meetings, people: people() };
  };
  /* Everyone's day, whoever is picked on the tab: Ask Claude reads the same lists (ask-data.js, ask.js). */
  api.everyone = () => {
    const g = gather(true);
    if (!g.b2b && !rowsOf('qa_contact_rows')) return null;
    return dayOf({ owner: '', b2b: g.b2b, fn: g.fn, notes: g.notes, queue: g.queue, toMark: g.toMark, meetings: g.meetings, people: g.people, now: g.now });
  };

  /* ---------- draw ---------- */
  const fnLine = () => {
    const F = root.CC_FN_DAY;
    if (!F) return null;
    const s = F.feed();
    if (s === 'ok') return null;
    if (s === 'failed') return 'The full email and chat history did not load, so a Founder Network reply by email may be missing or read the wrong way round. Reload to try again.';
    return 'Reading the full email and chat history for the Founder Network rows; until it lands a reply by email may be missing or read the wrong way round.';
  };
  function render() {
    if (dash.activeTab && dash.activeTab() != null && dash.activeTab() !== 'myday') { dash.stale('myday'); return; }
    const roles = rolesNow();
    const RD = root.CC_ROLEDAY && typeof root.CC_ROLEDAY.drawMyDay === 'function' ? root.CC_ROLEDAY : null;
    const OPS = root.CC_OPS && typeof root.CC_OPS.drawTasks === 'function' ? root.CC_OPS : null;
    const sales = roles.has('sales');
    placeTasks();
    if (OPS) OPS.drawTasks(tasksSlot, roles, sales ? { compact: true, first: tasksFirst(), setFirst: setTasksFirst } : null); else { tasksSlot.replaceChildren(); tasksSlot.hidden = true; }
    if (RD) RD.drawMyDay(acctSlot, legalSlot, roles, { tasks: Boolean(OPS) });
    else { acctSlot.replaceChildren(); legalSlot.replaceChildren(); }
    if (OPS && sales) OPS.drawManager(finSlot, roles); else { finSlot.replaceChildren(); finSlot.hidden = true; }
    [missed, target, how].forEach((n) => { n.hidden = !sales; });
    if (!sales) {
      /* an Accounting or Legal login: only its own sections, none of the sales lists (their data is not on this device) */
      dateLine.textContent = longFmt.format(new Date(Date.now())) + ', Central time';
      drawStart();
      chips.replaceChildren();
      [meet, owe, nxt, fix].forEach((c) => { c.sub.textContent = ''; c.body.replaceChildren(); c.c.hidden = true; });
      /* the task list's line, then for Accounting the month-end and the billing in one sentence each */
      const parts = OPS ? [OPS.verdict(roles), roles.has('accounting') && RD ? RD.verdict(new Set(['accounting'])) : ''] : [RD ? RD.verdict(roles) : 'Loading…'];
      verdict.textContent = parts.filter(Boolean).join(' ') || 'Nothing on My day for this login yet.';
      return;
    }
    const g = gather();
    dateLine.textContent = longFmt.format(new Date(g.now)) + ', Central time';
    drawStart();
    if (!g.b2b && !rowsOf('qa_contact_rows')) {
      verdict.textContent = 'Loading the day from Zoho…';
      chips.replaceChildren(); [meet, owe, nxt, fix].forEach((c) => { c.sub.textContent = ''; c.body.replaceChildren(); c.c.hidden = true; });
      return;
    }
    /* Founder Network's model is worked out after the first paint, so the B2B rows are on screen at once. */
    if (!st.fnAsked && root.CC_FN_DAY) { root.setTimeout(() => { st.fnAsked = true; render(); }, 40); }
    const everyone = dayOf({ owner: '', b2b: g.b2b, fn: g.fn, notes: g.notes, queue: g.queue, toMark: g.toMark, meetings: g.meetings, people: g.people, now: g.now });
    const names = everyone.owners.map((o) => o.name);
    if (!st.picked && st.owner == null) {
      const me = typeof root.CC_OWNER_DEFAULT === 'function' ? root.CC_OWNER_DEFAULT(names) : null;
      /* wait for the owners to be known before settling on Everyone for someone who owns nobody */
      if (me) st.owner = me; else if (names.length && (st.fnAsked || !root.CC_FN_DAY)) st.owner = '';
    }
    const owner = st.owner == null ? '' : st.owner;
    const d = owner ? dayOf({ owner, b2b: g.b2b, fn: g.fn, notes: g.notes, queue: g.queue, toMark: g.toMark, meetings: g.meetings, people: g.people, now: g.now }) : everyone;
    [meet, owe, nxt, fix].forEach((c) => { c.c.hidden = false; });
    /* whose day this is and who is already under We owe, for Possibly missed (missed.js) */
    const mdKey = owner + '|' + d.owed.map((r) => r.zid).join(',');
    root.CC_MYDAY_STATE = { owner, owed: new Set(d.owed.map((r) => r.zid)) };
    if (st.mdKey !== mdKey) { st.mdKey = mdKey; root.setTimeout(() => document.dispatchEvent(new CustomEvent('cc-md-state')), 0); }

    /* the bot's full history, in the background, once we know this person has Founder Network rows */
    if (g.fn && d.fnPeople && !st.fnTried && root.CC_FN_DAY && root.CC_FN_DAY.feed() === 'idle') { st.fnTried = true; root.setTimeout(() => { try { root.CC_FN_DAY.loadFeed(); } catch (err) { /* the rows stand on what is loaded */ } }, 2500); }

    const whose = owner === '-' ? 'Nobody assigned' : owner || 'Everyone';
    const chip = (label, val, n) => { const b = btn('cc-chip', n == null ? label : `${label} (${intF(n)})`, () => { st.owner = val; st.picked = true; st.allOwed = false; st.allNext = false; render(); }); b.setAttribute('aria-pressed', String(owner === val)); return b; };
    chips.replaceChildren(chip('Everyone', '', everyone.total.owed), ...everyone.owners.map((o) => chip(o.name, o.name, o.owed)),
      ...(everyone.unassigned && (everyone.unassigned.owed || everyone.unassigned.next) ? [chip('Not assigned', '-', everyone.unassigned.owed)] : []));
    const cnote = el('span', 'cc-md-chipnote', 'The number is what each person owes.');
    chips.append(cnote);

    const c90 = rowsOf('c90');
    const tgt = c90 && c90[0] ? ` 90-day target: $${Math.round(c90[0].revenue).toLocaleString('en-US')} of $${Math.round(c90[0].target.revenue).toLocaleString('en-US')} closed.` : '';
    /* one line, in the order of the page; each number jumps to its card */
    const jump = (n, words, card2) => { const s = el('span'); s.append(btn('cc-md-jump', intF(n), () => card2.scrollIntoView({ block: 'start' })), ' ' + words); return s; };
    const ahead = d.meetings.filter((m) => !m.past).sort((a, b) => a.t - b.t)[0] || null;
    const replies = d.owed.filter((r) => r.kind === 'Reply owed').length;
    const parts = [
      jump(d.meetings.length, `${d.meetings.length === 1 ? 'meeting' : 'meetings'} today${ahead ? ` (next at ${timeFmt.format(new Date(ahead.t))} CT)` : d.meetings.length ? ' (all earlier today)' : ''}`, meet.c),
      jump(d.owed.length, `${d.owed.length === 1 ? 'person is' : 'people are'} owed something${replies ? `, ${intF(replies)} of them a reply` : ''}`, owe.c),
      ...(OPS && !tasksSlot.hidden && typeof OPS.today === 'function' ? [jump(OPS.today(), 'on your own list for today', tasksSlot)] : []),
      jump(d.next.length, 'to message next', nxt.c),
      jump(d.fixes.length, `${d.fixes.length === 1 ? 'record' : 'records'} to fix in Zoho`, fix.c),
    ];
    verdict.replaceChildren(el('b', null, whose + ': '));
    parts.forEach((p, i) => verdict.append(p, i === parts.length - 1 ? '.' : i === parts.length - 2 ? ' and ' : '; '));
    if (tgt) verdict.append(tgt);

    /* meetings today */
    meet.body.replaceChildren();
    if (!g.meetings) meet.sub.textContent = 'Loading the meetings from Zoho…';
    else {
      const MB = root.CC_MEETBRIEF && typeof root.CC_MEETBRIEF.node === 'function' ? root.CC_MEETBRIEF : null;
      const U = root.CC_UPCOMING;
      const rowsFor = (list) => {
        const wrap = el('div', 'cc-b2-wrap cc-md-wrap');
        const t = el('table', 'cc-tbl cc-md-tbl');
        t.setAttribute('aria-label', 'Meetings today');
        const hr = el('tr');
        ['Time (CT)', 'Person', 'Campaign', 'CRM owner', 'Where', 'Brief'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
        const th = el('thead'); th.append(hr); t.append(th);
        const tb = el('tbody');
        list.forEach((m) => {
          const tr = el('tr', m.past ? 'cc-md-past' : null);
          const tm = el('td', null, timeFmt.format(new Date(m.t)));
          tm.append(el('small', null, `${istFmt.format(new Date(m.t))} IST${m.past ? ', earlier today' : ''}`));
          const who = nameCell({ zid: m.z ? m.id : '', name: m.name, company: m.z ? m.z.account : (m.nz && m.nz.org) || '' });
          if (!m.z) who.append(el('small', 'cc-md-nz', m.nz && m.nz.group ? 'None of them is in Zoho' : m.nz && m.nz.lead ? 'A Lead, not a Contact' : 'Not in Zoho'));
          if (m.z && m.twice) who.append(el('small', 'cc-md-nz', `${m.twice} records in Zoho`));
          if (m.kind) who.append(el('small', 'cc-md-kind', m.kind));
          const key = 'mb:' + m.id;
          const bc = el('td');
          if (MB && MB.has(m.bid || m.id)) {
            const open = st.briefs.has(key);
            const b = btn('cc-chip cc-days-btn', 'Meeting brief', () => { if (st.briefs.has(key)) st.briefs.delete(key); else st.briefs.add(key); render(); });
            b.setAttribute('aria-expanded', String(open));
            bc.append(b);
          } else bc.append(el('span', 'cc-md-dim', 'Not written yet'));
          tr.append(tm, who, (() => { const c = el('td'); if (m.z) c.append(pills(m.camp, m.z)); else c.textContent = 'Not in Zoho'; return c; })(), el('td', null, m.z ? m.owner || 'Not assigned' : '\u2014'), el('td', null, U ? U.whereOf(m) : ''), bc);
          tb.append(tr);
          if (MB && st.briefs.has(key)) {
            const dr = el('tr', 'cc-days-row'); const c = el('td'); c.colSpan = 6;
            const n = MB.node(m.bid || m.id, { compact: Boolean(m.z) });
            if (n) c.append(n);
            if (m.z && typeof root.CC_BRIEF === 'function') c.append(btn('cc-go', 'Open the full brief', () => root.CC_BRIEF(m.id)));
            dr.append(c); tb.append(dr);
          }
        });
        t.append(tb); wrap.append(t);
        return wrap;
      };
      meet.sub.textContent = d.meetings.length
        ? `${plural(d.meetings.length, 'meeting', 'meetings')} today${owner ? ` with people ${owner === '-' ? 'nobody is assigned to' : owner + ' owns'}` : ''}. Times are Central, with India time under them.`
        : `No meeting today${owner && owner !== '-' ? ` with anyone ${owner} owns` : ''}.`;
      if (d.meetings.length) meet.body.append(rowsFor(d.meetings));
      if (d.otherMeetings.length) {
        const det = el('details', 'cc-md-fold');
        det.open = st.others;
        det.addEventListener('toggle', () => { st.others = det.open; });
        det.append(el('summary', null, `Other meetings today (${intF(d.otherMeetings.length)})`), rowsFor(d.otherMeetings));
        meet.body.append(det);
      }
      meet.body.append(goTab('Meetings for the next 7 days', 'today', 'b2-up'));
    }

    /* we owe */
    owe.body.replaceChildren();
    const fnNote = g.fn && d.fnPeople ? fnLine() : null;
    owe.sub.textContent = d.owed.length
      ? `${plural(d.owed.length, 'person', 'people')}: replies first, newest first, then steps we said we would take, oldest first. One row per person.`
      : (g.b2b ? 'Nobody is owed anything right now.' : 'Loading…');
    if (!st.fnAsked && root.CC_FN_DAY) owe.body.append(el('p', 'cc-md-sub cc-md-loading', 'Adding the Founder Network…'));
    if (fnNote) owe.body.append(el('p', 'cc-md-sub cc-md-warn', fnNote));
    if (d.owed.length) {
      const list = st.allOwed ? d.owed : d.owed.slice(0, SHOW);
      owe.body.append(table('We owe', ['Person', 'Campaign', 'What we owe', 'Since', 'CRM owner', 'Do it'], list, (r, key) => {
        const what = el('td', 'cc-md-what');
        /* a reply names itself ("Reply on LinkedIn"); anything else says its kind, then the step */
        if (r.kind === 'Reply owed') what.append(el('b', null, r.what));
        else what.append(el('b', null, r.kind + ': '), r.what);
        if (r.urgent) what.append(' ', el('span', 'cc-md-urgent', 'Urgent'));
        const under = [r.why, r.also.length ? `${plural(r.also.length, 'more thing', 'more things')} open with them` : ''].filter(Boolean).join(' · ');
        if (under) what.append(el('small', null, under));
        return [nameCell(r), (() => { const c = el('td'); c.append(pills(r.camp, people().get(r.zid))); return c; })(), what, el('td', null, sinceF(r.since, g.now)), el('td', null, r.owner || 'Not assigned'), actCell(r, key)];
      }, (r) => 'o:' + r.key));
      if (d.owed.length > SHOW) owe.body.append(moreBar(d.owed, 'allOwed', d.owed.length));
    }

    /* message next */
    nxt.body.replaceChildren();
    const rest = [d.resting ? `${plural(d.resting, 'B2B partner is', 'B2B partners are')} resting (written to in the last day, or asked us to come back later)` : '', d.booked ? `${plural(d.booked, 'has', 'have')} a meeting booked` : '', d.held ? `${intF(d.held)} held (unhappy or declined)` : ''].filter(Boolean).join(', ');
    nxt.sub.textContent = d.next.length
      ? `${plural(d.next.length, 'person', 'people')} in order of score, across B2B and the Founder Network.${rest ? ' ' + rest[0].toUpperCase() + rest.slice(1) + '.' : ''}`
      : (g.b2b ? `Nobody is ready for a message right now.${rest ? ' ' + rest[0].toUpperCase() + rest.slice(1) + '.' : ''}` : 'Loading…');
    if (d.next.length) {
      const list = st.allNext ? d.next : d.next.slice(0, SHOW);
      nxt.body.append(table('Message next', ['#', 'Person', 'Campaign', 'Next step', 'Score', 'CRM owner', 'Do it'], list, (r, key) => {
        const what = el('td', 'cc-md-what');
        what.append(el('b', null, r.what || 'Follow up'));
        if (r.why) what.append(el('small', null, r.why));
        return [el('td', null, String(d.next.indexOf(r) + 1)), nameCell(r), (() => { const c = el('td'); c.append(pills(r.camp, people().get(r.zid))); return c; })(), what, el('td', null, String(Math.round(r.score))), el('td', null, r.owner || 'Not assigned'), actCell(r, key)];
      }, (r) => 'n:' + r.zid));
      if (d.next.length > SHOW) nxt.body.append(moreBar(d.next, 'allNext', d.next.length));
      const links = el('p', 'cc-md-links');
      links.append(goTab('The full B2B list', 'today', 'b2-work'), ' ', goTab('Founder Network Today', 'fn', 'ft-queue'));
      nxt.body.append(links);
    }

    /* fix in Zoho */
    fix.body.replaceChildren();
    fix.sub.textContent = d.fixes.length ? `${plural(d.fixes.length, 'record needs', 'records need')} a change in Zoho. Open the person’s brief to make it there, confirmed and logged.` : 'Nothing to fix in Zoho.';
    if (d.fixes.length) {
      const det = el('details', 'cc-md-fold');
      det.open = st.fixOpen === true;
      det.addEventListener('toggle', () => { st.fixOpen = det.open; });
      det.append(el('summary', null, `Show the ${plural(d.fixes.length, 'fix', 'fixes')}`));
      const wrap = el('div', 'cc-b2-wrap cc-md-wrap');
      const t = el('table', 'cc-tbl cc-md-tbl');
      t.setAttribute('aria-label', 'Fix in Zoho');
      const hr = el('tr');
      ['Person', 'Campaign', 'What to fix', 'Why', 'CRM owner'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      const th = el('thead'); th.append(hr); t.append(th);
      const tb = el('tbody');
      d.fixes.slice(0, 200).forEach((r) => { const tr = el('tr'); tr.append(nameCell(r), (() => { const c = el('td'); c.append(pills(r.camp, people().get(r.zid))); return c; })(), el('td', 'cc-md-what', r.what), el('td', 'cc-md-why', r.why || ''), el('td', null, r.owner || 'Not assigned')); tb.append(tr); });
      t.append(tb); wrap.append(t); det.append(wrap);
      if (d.fixes.length > 200) det.append(el('p', 'cc-md-sub', `The first 200 of ${intF(d.fixes.length)}. Quality Assurance lists them all.`));
      fix.body.append(det);
    }
  }

  root.CC_MYDAY.render = render;
  const begin = () => {
    dash.onData(render, 'myday');
    document.addEventListener('cc-fn-feed', () => { if (!dash.activeTab || dash.activeTab() === 'myday') render(); else dash.stale('myday'); });
    document.addEventListener('cc-marks', () => { if (!dash.activeTab || dash.activeTab() === 'myday') render(); });
    /* a change of role on the Logins screen reaches this device at the next check */
    document.addEventListener('cc-perms', () => { if (!dash.activeTab || dash.activeTab() === 'myday') render(); else dash.stale('myday'); });
    /* the sign-in may have happened before this file loaded (a remembered device with the data kept on it) */
    if ('CC_USER' in root && !start.user) signedIn(root.CC_USER && root.CC_USER.name ? root.CC_USER.name : null);
    render();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
}(typeof window !== 'undefined' ? window : null));

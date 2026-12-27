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

   As it stands since Dec 27, 2026 (Hemang: "Go ahead and do all 7", of a review of how people use the dashboard): what got
   done this week in one line, the day's meetings, about seven things for today (day-list.js), and everything else folded
   under them. A row stands on the page of whoever has to act (`doerOf` in follow-rank.js); messages to send next and
   records to fix go by the CRM owner. The whole of it is in docs/notes/my-day-and-tasks.md.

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
  const DESK = ['Platform agreement', 'Confirm advisor', 'Set their role']; /* Founder Network Today's next moves made on a record */
  const STEP_IN_OWNER = 'Mack';

  /* whose move a row is, by the page's one rule (follow-rank.js) */
  const FR = () => (root && root.CC_FOLLOW) || (typeof module !== 'undefined' && module.exports && typeof require === 'function' ? require('./follow-rank.js') : null);
  const doerOf = (x) => { const F = FR(); return F && F.doerOf ? F.doerOf(x) : firstName(x.owner); };
  /* past this many days a thing we owe is asked about ("still true?") and no longer counted as today's work */
  const OLD_DAYS = 30;

  /* One person's day from the lists the page already holds.
       b2b       ranked rows of the B2B follow-up order (follow-rank.js `rank`)
       fn        { commits, moves, fixes } from Founder Network Today's queue, or null while it is not built
       notes     live action items from the notes engine
       queue     Today's queue items on B2B Today that are still open
       toMark    people with a past meeting to mark Completed in Zoho
       meetings  today's meeting rows (upcoming.js), each with `z` the contact and `cals` the calendars it is on
       people    Map of Zoho contact id to the contact row (name, account, assigned, priority, dnc, camps)
       closed    refs a teammate said are not needed any more (marks.js `missed_skip`)
     A row's `owner` is whose move it is and `crm` who owns the contact in Zoho: messages to send next and records to fix go
     by the CRM owner, everything we owe by whoever has to do it, and a meeting by whose calendar it is on or who owns the
     contact. Everything is filtered to `owner`; `owners` counts everyone's rows.
     What we owe comes back in three lists: `owed`; `older`, the same kinds after OLD_DAYS; and `quiet`, people who stopped
     answering us and whom Mack may step back in on. Those owe us an answer, so they are not work anyone is late with. */
  function dayOf({ owner, b2b, fn, notes, queue, toMark, meetings, people, closed, now }) {
    const who = people || new Map();
    const shut = closed || new Set();
    const t0 = Number.isFinite(now) ? now : Date.now();
    const owed = new Map(); const quietAll = [];
    const put = (row) => {
      if (row.skip && row.kind !== 'Reply owed' && shut.has(row.skip)) return;
      const key = row.zid + '|' + str(row.owner).toLowerCase();
      const had = owed.get(key); const refs = [row.skip].filter(Boolean);
      if (!had) { owed.set(key, Object.assign({ also: [], key }, row, { refs })); return; }
      /* one row per person and teammate: the more pressing thing leads, the other rides along */
      const lead = rankOf(row.kind) < rankOf(had.kind) ? row : had;
      const other = lead === row ? had : row;
      const also = [...had.also, ...(row.also || [])];
      if (other.what && other.what !== lead.what && !also.includes(other.what)) also.push(other.what);
      owed.set(key, Object.assign({}, lead, { key, also, refs: [...new Set([...had.refs, ...refs])], draft: lead.draft || other.draft || null, said: lead.said || (other.kind === lead.kind ? other.said : '') || '', about: lead.about || (other.kind === lead.kind ? other.about : '') || '' }));
    };
    (b2b || []).filter((r) => r.band === 'Reply owed').forEach((r) => {
      /* the message that waits on us, which is not always the last thing they wrote (follow-rank.js waitingOn) */
      const m = (r.reply && r.reply.state === 'owed' && r.reply.msg) || null;
      const F = FR();
      const on = m ? (m.ch === 'Chat' ? '' : str(m.ch)) : str(r.theirsLabel).replace(/\s*\(.*$/, '');
      put({
        zid: str(r.id), name: r.name, company: r.account || '', camp: 'b2b', owner: doerOf({ said: m && m.text, to: m && m.to, owner: r.owner }), crm: firstName(r.owner), priority: str(r.priority), kind: 'Reply owed',
        what: on ? `Reply on ${on}` : 'Reply to their message', why: r.reach ? r.reach.why : '', said: str(m && m.text), about: str(m && m.note), since: m ? m.t : Number.isFinite(r.lastTheirs) ? r.lastTheirs : null, draft: r.draft || null,
        skip: m && F && F.closedRef ? F.closedRef(r.id, m) : null,
      });
    });
    ((fn && fn.commits) || []).filter((a) => a && a.r && a.r.zid && a.type !== 'Prepare').forEach((a) => {
      const base = { zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', crm: firstName(a.r.owner || a.owner), priority: str(a.r.priority || ''), kind: a.type, what: a.text, why: a.why || '', since: Number.isFinite(a.age) ? t0 - a.age * DAY : null, next: a.next || '', skip: a.skip || null };
      /* A step-in is Mack's move on someone Shruti works in the B2B campaign (Founder Network Today, With Shruti for
         B2B): it is his row whoever the CRM owner is, and it stands apart from what is owed to that person. */
      if (a.type === 'Step in') { quietAll.push(Object.assign(base, { owner: STEP_IN_OWNER, key: 'stepin:' + base.zid, also: [], refs: [] })); return; }
      const reply = a.type === 'Reply owed'; const by = a.by || [];
      const doer = doerOf(reply ? { said: a.said, to: by, owner: a.r.owner || a.owner } : a.type === 'We promised' ? { by: by[0], owner: a.r.owner || a.owner } : { step: a.type === 'We owe a step' ? a.text : '', to: by, owner: a.r.owner || a.owner });
      put(Object.assign(base, { owner: doer, said: reply ? str(a.said) : '', about: reply && !a.said ? str(a.about) : '' }, reply ? { why: '' } : {}));
    });
    /* a message already listed from the follow-up order is not said twice */
    const replies = new Set([...owed.values()].filter((r) => r.kind === 'Reply owed').map((r) => r.zid));
    (queue || []).filter((a) => a && a.type === 'Reply' && a.id && !(a.msg && replies.has(str(a.id)))).forEach((a) => {
      const z = who.get(str(a.id)) || {};
      put({ zid: str(a.id), name: a.name || z.name, company: a.account || z.account || '', camp: campOf(z) === 'none' ? 'b2b' : campOf(z), owner: doerOf({ said: a.words, to: a.to, owner: z.assigned }), crm: firstName(z.assigned), priority: str(z.priority || ''), kind: 'Reply owed',
        what: a.msg ? (a.ch && a.ch !== 'Chat' ? `Reply on ${a.ch}` : 'Reply to their message') : a.action || 'Reply to their message', why: a.msg ? '' : a.why_now || a.why || '', said: str(a.words), about: str(a.about), since: a.in_at ? Date.parse(a.in_at) : null, skip: a.msg ? a.skip || null : null });
    });
    (notes || []).filter((n) => n && n.contactId && n.direction === 'ours' && NOTE_NOW.includes(str(n.priority).toLowerCase()) && n.next).forEach((n) => {
      const z = who.get(str(n.contactId));
      if (!z || z.dnc || z.staff || ['9', '11', '33'].includes(str(z.priority))) return;
      put({ zid: str(n.contactId), name: z.name, company: z.account || '', camp: campOf(z), owner: doerOf({ step: n.next, owner: z.assigned }), crm: firstName(z.assigned), priority: str(z.priority || ''), kind: 'We owe a step', skip: n.on ? `said:z:${str(n.contactId)}:n${n.on}` : null,
        what: str(n.next), why: (n.on ? `From the conversation note of ${dayWords(n.on)}` : 'From a conversation note') + (n.since ? `; we ${n.since.how} ${n.since.how === 'wrote' ? 'to them ' : ''}on ${dayWords(n.since.day)} since` : ''), since: n.on ? Date.parse(n.on + 'T18:00:00Z') : null, urgent: str(n.priority).toLowerCase() === 'urgent' });
    });
    /* newest first everywhere: the longest wait on top left the same old names there for weeks */
    const byOwed = (a, b) => rankOf(a.kind) - rankOf(b.kind) || (b.since || 0) - (a.since || 0) || str(a.name).localeCompare(str(b.name));
    const every = [...owed.values()].sort(byOwed);
    const isOld = (r) => r.since != null && t0 - r.since > OLD_DAYS * DAY;
    const owedAll = every.filter((r) => !isOld(r)); const olderAll = every.filter(isOld);
    quietAll.sort((a, b) => (b.since || 0) - (a.since || 0) || str(a.name).localeCompare(str(b.name)));

    const nextAll = [];
    const taken = new Set(owedAll.map((r) => r.zid));
    (b2b || []).filter((r) => r.band === 'Ready' && !taken.has(str(r.id))).forEach((r) => nextAll.push({
      zid: str(r.id), name: r.name, company: r.account || '', camp: 'b2b', owner: firstName(r.owner), crm: firstName(r.owner), priority: str(r.priority), score: Number(r.score) || 0,
      what: 'lastOurs' in r && !r.lastOurs ? 'Start a conversation' : r.draft && r.draft.kind === 'reconnect' ? 'Reconnect' : 'Follow up', why: r.reach ? r.reach.why : '', reaction: r.reaction ? r.reaction.label : '', draft: r.draft || null,
    }));
    /* a next move that is a change to a record, not a word to a person, stands with what to fix in Zoho */
    const moves = ((fn && fn.moves) || []).filter((a) => a && a.r && a.r.zid); const desk = moves.filter((a) => DESK.includes(a.type));
    moves.filter((a) => !DESK.includes(a.type) && !taken.has(str(a.r.zid))).forEach((a) => nextAll.push({
      zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', owner: firstName(a.owner || a.r.owner), crm: firstName(a.owner || a.r.owner), priority: str(a.r.priority || ''), score: Number(a.score) || 0,
      what: a.text, why: a.why || '', next: a.next || '',
    }));
    const seen = new Set();
    const nextOne = nextAll.sort((a, b) => b.score - a.score || (a.camp === 'b2b' ? 0 : 1) - (b.camp === 'b2b' ? 0 : 1) || str(a.name).localeCompare(str(b.name)))
      .filter((r) => (seen.has(r.zid) ? false : (seen.add(r.zid), true)));

    const fixAll = [];
    [...((fn && fn.fixes) || []), ...desk].filter((a) => a && a.r && a.r.zid).forEach((a) => fixAll.push({ zid: str(a.r.zid), name: a.r.name, company: a.r.company || '', camp: 'fn', owner: firstName(a.owner || a.r.owner), what: a.text, why: a.why || '' }));
    (queue || []).filter((a) => a && CLEANUP.includes(a.type) && a.id).forEach((a) => { const z = who.get(str(a.id)) || {}; fixAll.push({ zid: str(a.id), name: a.name || z.name, company: a.account || z.account || '', camp: campOf(z) === 'none' ? 'b2b' : campOf(z), owner: firstName(z.assigned), what: a.action, why: a.why_now || '' }); });
    (toMark || []).filter((p) => p && p.id && p.days && p.days.length).forEach((p) => fixAll.push({ zid: str(p.id), name: p.name, company: p.account || '', camp: 'b2b', owner: firstName(p.assigned), what: `Mark the meeting of ${p.days.join(', ')} Completed in Zoho`, why: 'It is on a calendar or a recording and Zoho still shows it open, so Zoho’s own counts miss it' }));

    /* a meeting is on the day of whoever's calendar it is on and of the person who owns the contact: seeing one too many
       costs a glance, missing one costs the meeting */
    const F = FR(); const mate = (v) => (F && F.mate ? F.mate(v) : '');
    const meetAll = (meetings || []).map((m) => { const own = firstName(m.z && m.z.assigned); return Object.assign({}, m, { owner: own, whose: [...new Set([...(m.cals || []).map(mate), own].filter(Boolean))], camp: campOf(m.z) }); });

    const tally = new Map();
    const count = (o, k) => { const key = firstName(o) || '-'; if (!tally.has(key)) tally.set(key, { name: key, owed: 0, older: 0, next: 0, fixes: 0, meetings: 0 }); tally.get(key)[k] += 1; };
    owedAll.forEach((r) => count(r.owner, 'owed')); nextOne.forEach((r) => count(r.owner, 'next')); fixAll.forEach((r) => count(r.owner, 'fixes')); meetAll.forEach((r) => (r.whose.length ? r.whose : ['']).forEach((o) => count(o, 'meetings')));
    olderAll.concat(quietAll).forEach((r) => { if (!tally.has(firstName(r.owner) || '-')) count(r.owner, 'older'); });
    const owners = [...tally.values()].filter((o) => o.name !== '-').sort((a, b) => (b.owed + b.next) - (a.owed + a.next) || a.name.localeCompare(b.name));

    const mine = (r) => isMine(owner, r.owner);
    const at = (m) => (!owner ? true : owner === '-' ? !m.whose.length : m.whose.some((o) => isMine(owner, o)));
    const band = (k) => (b2b || []).filter((r) => r.band === k && isMine(owner, r.owner)).length;
    return {
      owner: owner || '',
      owed: owedAll.filter(mine), older: olderAll.filter(mine), quiet: quietAll.filter(mine), next: nextOne.filter(mine), fixes: fixAll.filter(mine),
      meetings: meetAll.filter(at), otherMeetings: owner ? meetAll.filter((r) => !at(r)) : [],
      resting: band('Resting'), booked: band('Booked'), held: band('Hold'),
      owners, unassigned: tally.get('-') || null,
      total: { owed: owedAll.length, next: nextOne.length },
      fnPeople: ((fn && fn.commits) || []).concat((fn && fn.moves) || []).some((a) => a && isMine(owner, a.owner || (a.r && a.r.owner))) || every.some((r) => r.camp === 'fn' && mine(r)),
    };
  }

  const api = { dayOf, isMine, campOf, campsOf, firstName, CAMP, KIND_RANK, OLD_DAYS };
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

  const st = { owner: null, picked: false, open: new Set(), briefs: new Set(), all: new Set(), typed: new Map(), used: new Map(), fnAsked: false, fnTried: false, waiting: false, waited: false };
  /* which folded lists this person leaves open, on this device (names of lists only) */
  const FOLDS_KEY = 'cc-md-folds-v1';
  const folds = (() => { try { const v = JSON.parse(root.localStorage.getItem(FOLDS_KEY) || 'null'); if (Array.isArray(v)) return new Set(v.map(str)); return new Set(root.localStorage.getItem('cc-md-tasks-first-v1') === '1' ? ['tasks'] : []); } catch (err) { return new Set(); } })();
  const setFold = (k, on) => { if (on) folds.add(k); else folds.delete(k); try { root.localStorage.setItem(FOLDS_KEY, JSON.stringify([...folds])); } catch (err) { /* private mode: it lasts until the page is closed */ } };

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
  const headRow = el('div', 'cc-md-headrow');
  const titleBox = el('div', 'cc-md-titlebox');
  titleBox.append(title, dateLine);
  headRow.append(titleBox, chips);
  hero.append(headRow, verdict);
  /* A list that is not today's work: its name, its count and one line, with the rows behind a button. The rows are made
     only while it is open. */
  const card = (id, name, key) => {
    const c = el('section', 'cc-card cc-md-card');
    c.id = id;
    const h = el('h2', null, name);
    h.id = id + '-title';
    c.setAttribute('aria-labelledby', h.id);
    const sub = el('p', 'cc-md-sub');
    const body = el('div', 'cc-md-body');
    const x = { c, h, sub, body, key, name };
    if (key) {
      c.classList.add('cc-md-box');
      const text = el('div', 'cc-md-foldtext'); text.append(h, sub);
      x.toggle = btn('cc-go cc-md-toggle', 'Show', () => { setFold(key, !folds.has(key)); render(); x.toggle.focus({ preventScroll: true }); });
      x.toggle.setAttribute('aria-controls', id + '-body'); body.id = id + '-body';
      const head = el('div', 'cc-md-foldhead'); head.append(text, x.toggle);
      c.append(head, body);
      /* the list of sections beside the page opens what it goes to (rail.js) */
      c.addEventListener('cc-open', () => { if (!folds.has(key)) { setFold(key, true); render(); } });
    } else c.append(h, sub, body);
    return x;
  };
  const meet = card('md-meet', 'Meetings today');
  /* the day's list (day-list.js) */
  const daySlot = el('div', 'cc-rd-slot');
  daySlot.id = 'md-day';
  const owe = card('md-owed', 'More replies and steps', 'owed');
  const nxt = card('md-next', 'Message next', 'next');
  const quiet = card('md-quiet', 'Gone quiet: step back in?', 'quiet');
  const older = card('md-older', 'More than a month old: still true?', 'older');
  /* Possibly missed (missed.js) draws itself into this slot */
  const missed = el('div', 'cc-md-missed');
  missed.id = 'md-missed';
  const target = el('div', 'cc-md-target');
  target.id = 'md-target';
  const fix = card('md-fix', 'Fix in Zoho', 'fix');
  /* the person's own task list (ops.js); then the Accounting and Legal sections (roleday.js draws them) for whoever holds
     those roles; then, for someone who manages logins, the projects that may be finished (ops.js) */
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
    'The list for today: about seven things, the newest first of each kind. Up to three replies, two of your own tasks, one thing we said we would do and one new message, then whatever is left. The same seven stay all day, so finishing one shortens the list. Something counts as done as soon as it is no longer open anywhere, whoever did it. A new reply is added at the top. Not today takes a line off until tomorrow, on this device.',
    'Whose move it is: whoever made the promise; a teammate their message greets by name; a teammate our note names; whoever of us the message was written to; and only then Assigned on the contact in Zoho. Messages to send next and records to fix go by Assigned. A meeting is on the page of whoever’s calendar it is on and of the person who owns the contact. The page opens on whoever signed in.',
    'What we owe: a reply (their message is newer than anything from us, within 30 days) from the B2B follow-up order, Founder Network Today and Today’s queue; a step a conversation note says is ours at Urgent or Soon; and a promise the Chief of Staff bot still shows open. One row per person. After a month it moves to its own list, with Not needed for what no longer stands.',
    'Gone quiet: people Mack vouches for who stopped answering in the B2B campaign. They owe us an answer, not we them, so they are not counted as owed.',
    'Message next: people ready for a message in the B2B follow-up order and the next moves on Founder Network Today, in one list by score. Anyone we wrote to in the last day rests, anyone with a meeting booked is prepared for instead, and anyone unhappy is held.',
    'Possibly missed: what none of the lists above shows. Someone outside the two campaigns who wrote last, a question of theirs nobody answered, something we said we would do, a meeting with nothing after it. Not needed hides that one flag for everyone.',
    'I sent it: marks that you wrote to them on a channel nothing here reads. Everyone sees it, the person stops reading as owed, and it counts as a follow-up. It is kept on the dashboard and never written to Zoho.',
    'What got done: people and not messages, from the emails and chats the bot reads, a week at a time (Monday to Sunday, Central time). On a Monday and a Tuesday it is last week’s.',
    'Nothing is sent from this page and nothing on it changes Zoho, except through the confirmed Change in Zoho steps in a person’s brief.',
  ].forEach((t) => how.append(el('p', 'cc-md-sub', t)));
  const startBox = el('div', 'cc-md-start');
  mount.append(hero, meet.c, daySlot, owe.c, tasksSlot, acctSlot, legalSlot, finSlot, missed, nxt.c, quiet.c, older.c, target, fix.c, how, startBox);
  const CARDS = [meet, owe, nxt, quiet, older, fix];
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
  const nameNode = (r) => {
    const known = people().has(r.zid);
    if (known && typeof root.CC_BRIEF === 'function') {
      const b = btn('cc-md-name', r.name || 'Contact', () => root.CC_BRIEF(r.zid));
      b.dataset.cid = r.zid;
      b.title = `Open ${r.name || 'their'}${r.name ? '’s' : ''} brief: what is on record, the next step and Ask Claude`;
      return b;
    }
    const s = el('span', 'cc-md-name-plain', r.name || 'Contact'); if (known) s.dataset.cid = r.zid;
    return s;
  };
  const nameCell = (r) => { const td = el('td', 'cc-md-who'); td.append(nameNode(r)); if (r.company) td.append(el('small', null, r.company)); return td; };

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
  const textIn = (ta) => { const t = ta.value.trim(); const m = /^Subject: ([^\n]*)\n+([\s\S]*)$/.exec(t); return m ? { subject: m[1], text: m[2] } : { subject: '', text: t }; };
  const copyText = (t) => (root.navigator.clipboard && root.navigator.clipboard.writeText ? root.navigator.clipboard.writeText(t) : Promise.reject(new Error('no clipboard')));
  /* Under a message: one button that takes it where it goes, and once that has been pressed, the question whether it went
     out. Yes is the "I sent it" mark (marks.js), so the line is done for everyone. */
  const sendRow = (r, d, ta) => {
    const row = el('div', 'cc-md-send'); const S = root.CC_SENT; const today = ctDay(Date.now());
    const chan = S && S.channels ? S.channels().find((c) => c.toLowerCase() === str(d.channel).toLowerCase()) || '' : '';
    const can = Boolean(S && S.can() && chan && !(S.of(r.zid)[0] && S.of(r.zid)[0].day >= today));
    const used = () => { if (!can) return; st.used.set(r.zid, chan); root.setTimeout(render, 900); };
    if (can && st.used.has(r.zid)) {
      const yes = btn('cc-go cc-do cc-do-first', 'Yes, it is sent', async () => { yes.disabled = true; try { await S.set(r.zid, today, chan); st.used.delete(r.zid); st.typed.delete(r.zid); } catch (err) { yes.disabled = false; yes.after(el('span', 'cc-mk-err', ' ' + ((err && err.message) || 'That could not be saved.'))); } });
      row.append(el('span', 'cc-md-asked', `Did it go out ${chan === 'Email' ? 'by email' : 'on ' + chan}?`), yes, btn('cc-go', 'Not yet', () => { st.used.delete(r.zid); render(); }));
      return row;
    }
    const way = root.CC_WISHES && typeof root.CC_WISHES.way === 'function' ? root.CC_WISHES.way(r.zid) : null;
    const linkTo = (label, href, tip, blank) => { const n = el('a', 'cc-go cc-do', label); n.href = href(); if (blank) { n.target = '_blank'; n.rel = 'noopener noreferrer'; } n.title = tip; ['mousedown', 'focus'].forEach((e) => n.addEventListener(e, () => { n.href = href(); })); n.addEventListener('click', used); return n; };
    if (chan === 'LinkedIn' && way && way.linkedin) { const b = btn('cc-go cc-do', 'Copy and open LinkedIn', () => { copyText(textIn(ta).text).then(() => { b.textContent = 'Copied'; }).catch(() => { b.textContent = 'Press Ctrl-C'; ta.select(); }); root.open(way.linkedin, '_blank', 'noopener'); used(); }); b.title = 'Copies the message and opens their profile. You paste it and press send.'; row.append(b); }
    else if (chan === 'WhatsApp' && way && way.phone) row.append(linkTo('Open in WhatsApp', () => `https://wa.me/${way.phone.digits}?text=${encodeURIComponent(textIn(ta).text)}`, 'Opens WhatsApp with the message typed in. You press send.', true));
    else if (chan === 'Email' && way && way.email) row.append(linkTo('Open in email', () => { const x = textIn(ta); return `mailto:${encodeURIComponent(way.email)}?subject=${encodeURIComponent(x.subject)}&body=${encodeURIComponent(x.text)}`; }, 'Opens your mail app with the subject and the message. You press send.'));
    const cp = btn('cc-go' + (row.childNodes.length ? '' : ' cc-do'), 'Copy', () => { copyText(ta.value).then(() => { cp.textContent = 'Copied'; }).catch(() => { cp.textContent = 'Press Ctrl-C'; ta.select(); }); if (row.childNodes.length < 2) used(); root.setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    row.append(cp);
    return row;
  };
  const draftBox = (r) => {
    const d = r.draft || draftOf(r.zid);
    const box = el('div', 'cc-md-draft');
    if (r.next) { const p = el('p', 'cc-md-sub'); p.append(el('b', null, 'How: '), r.next); box.append(p); }
    if (!d) {
      box.append(writeSlot(r.zid, el('p', 'cc-md-sub', 'No message is written for them yet. Each day Claude writes up to 200 messages: first for the people we owe something, then by Priority.')));
      return box;
    }
    const h = el('p', 'cc-md-dhead');
    h.append(el('b', null, KIND[d.kind] || 'Suggested message'), `, ${d.channel} from ${d.from}`);
    /* the class the B2B follow-up list uses, so Ask Claude revises it and the team's edit is shared (ask.js);
       data-sent: this row already carries "I sent it" */
    const ta = el('textarea', 'cc-fu-ta cc-md-ta');
    const own = (d.subject ? 'Subject: ' + d.subject + '\n\n' : '') + str(d.message);
    ta.value = st.typed.has(r.zid) ? st.typed.get(r.zid) : own;
    ta.dataset.was = own;
    ta.rows = Math.min(18, Math.max(3, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1)));
    ta.setAttribute('aria-label', `${KIND[d.kind] || 'Suggested message'} for ${r.name}, editable`);
    ta.dataset.zid = r.zid;
    ta.dataset.sent = '1';
    box.append(h, ta, sendRow(r, d, ta));
    if (d.basis) box.append(el('p', 'cc-md-sub', 'Based on: ' + d.basis));
    if (d.caution) box.append(el('p', 'cc-md-sub cc-md-warn', 'Check first: ' + d.caution));
    if (d.stale) box.append(writeSlot(r.zid, el('p', 'cc-md-sub cc-md-warn', 'Something has happened since this was drafted. Read the latest exchange before sending, or have a new one written.'), true));
    box.append(el('p', 'cc-md-sub', `Drafted ${d.at ? shortFmt.format(new Date(d.at)) : 'earlier'} by Claude from the records on file. Nothing is sent from here.`));
    return box;
  };
  /* what was typed into a message outlives a redraw, and so does the cursor */
  const keepTyped = () => {
    mount.querySelectorAll('textarea.cc-md-ta[data-zid]').forEach((ta) => { if (ta.value !== ta.dataset.was) st.typed.set(ta.dataset.zid, ta.value); else st.typed.delete(ta.dataset.zid); });
    const n = document.activeElement; if (!n || !n.matches || !n.matches('textarea.cc-md-ta[data-zid]') || !mount.contains(n)) return null;
    return { zid: n.dataset.zid, from: n.selectionStart, to: n.selectionEnd };
  };
  const giveBack = (at) => { if (!at) return; const n = mount.querySelector(`textarea.cc-md-ta[data-zid="${at.zid}"]`); if (n && document.activeElement !== n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(at.from, at.to); } catch (err) { /* the text is there either way */ } } };
  const notNeeded = (ref) => {
    const M = root.CC_MARKS; if (!ref || !M || !M.can('missed_skip')) return null;
    const b = btn('cc-go cc-soft', 'Not needed', async () => { b.disabled = true; try { await M.set('missed_skip', ref); } catch (err) { b.disabled = false; b.after(el('span', 'cc-mk-err', ' ' + ((err && err.message) || 'That could not be saved.'))); } });
    b.title = 'It no longer stands, or it is done. Off every list, for everyone.';
    return b;
  };
  const actCell = (r, key) => {
    const td = el('td', 'cc-md-acts');
    const open = st.open.has(key);
    const d = r.draft || draftOf(r.zid);
    const mb = btn('cc-go cc-do', r.kind === 'Reply owed' || (d && d.kind === 'reply') ? 'Reply' : 'Message', () => { if (st.open.has(key)) st.open.delete(key); else st.open.add(key); render(); });
    mb.setAttribute('aria-expanded', String(open));
    const slot = el('span', 'cc-md-sent');
    slot.dataset.sentZid = r.zid;
    td.append(mb, slot);
    if (r.kind === 'Reply owed' && r.skip) { const na = el('span', 'cc-noans-slot'); na.dataset.noreply = r.skip; td.append(na); }
    else if (r.kind !== 'Reply owed') { const b = notNeeded(r.skip); if (b) td.append(b); }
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
  const moreBar = (k, n) => { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st.all.has(k) ? `Show the first ${SHOW}` : `Show all ${intF(n)}`, () => { if (st.all.has(k)) st.all.delete(k); else st.all.add(k); render(); })); return bar; };
  const goTab = (label, id, anchor) => btn('cc-md-go', label, () => { const t = document.getElementById('tab-' + id); if (t) t.click(); if (anchor) root.requestAnimationFrame(() => { const n = root.CC_REVEAL ? root.CC_REVEAL(anchor) : document.getElementById(anchor); if (n) n.scrollIntoView({ block: 'start' }); }); });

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
    const closed = new Set(root.CC_MARKS && root.CC_MARKS.list ? root.CC_MARKS.list('missed_skip').map((m) => m.ref) : []);
    return { now, today, b2b, fn, fnModel, notes, queue, toMark, meetings, closed, people: people() };
  };
  /* Everyone's day, whoever is picked on the tab: Ask Claude reads the same lists (ask-data.js, ask.js). */
  api.everyone = () => {
    const g = gather(true);
    if (!g.b2b && !rowsOf('qa_contact_rows')) return null;
    return dayOf(Object.assign({ owner: '' }, g));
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
  const orDash = (v) => v || 'Not assigned';
  const mateOf = (v) => { const F = root.CC_FOLLOW; return F && F.mate ? F.mate(v) : ''; };
  /* what got done lately, for the line on top: people written to, people heard from, people met */
  const wonLine = (owner, mine, g) => {
    const DR = root.CC_DAY_RULES; if (!DR || owner === '-') return '';
    const w = DR.weekOf({ done: rowsOf('week_done') || [], met: rowsOf('met_days') || [], ownerOf: (id) => firstName((g.people.get(str(id)) || {}).assigned), who: owner, day: g.today });
    const out = [];
    if (w.wrote) out.push(`${mine ? 'you' : owner || 'the team'} wrote to ${plural(w.wrote, 'person', 'people')}${w.back ? ` and heard from ${intF(w.back)}` : ''}`);
    else if (w.back) out.push(`${plural(w.back, 'person', 'people')} wrote to ${mine ? 'you' : owner || 'us'}`);
    if (w.met) out.push(`${plural(w.met, 'person', 'people')} ${owner ? `${mine ? 'you own' : owner + ' owns'} in Zoho ` : ''}had a meeting with us`);
    const F = root.FN_TODAY; const wk = g.fnModel && g.fnModel.week && (w.last ? g.fnModel.week.lastWeek : g.fnModel.week.thisWeek); const goals = F && F.SET && F.SET.weekGoals;
    let fnLineText = '';
    if (wk && goals && (!owner || owner === STEP_IN_OWNER) && root.CC_FN_DAY && root.CC_FN_DAY.feed() === 'ok') { const keys = Object.keys(goals); const hit = keys.filter((k) => (wk[k] || []).length >= goals[k]).length; if (hit) fnLineText = ` The Founder Network met ${hit === keys.length ? `all ${keys.length}` : `${hit} of ${keys.length}`} of its weekly goals.`; }
    if (!out.length) return fnLineText.trim();
    return `${w.last ? 'Last' : 'This'} week ${out.join(', and ')}.${fnLineText}`;
  };
  /* one folded list: its count in the heading, one line, and the rows while it is open. Until every list has loaded the
     counts would climb while they are read, so none is shown yet. */
  const fold = (x, n, text, build) => {
    x.c.hidden = !n || st.hold; if (x.c.hidden) { x.body.replaceChildren(); return; }
    x.h.textContent = `${x.name} (${intF(n)})`; x.sub.textContent = text;
    const open = folds.has(x.key); x.toggle.textContent = open ? 'Hide' : 'Show'; x.toggle.setAttribute('aria-expanded', String(open)); x.toggle.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} ${x.name.toLowerCase()}`);
    x.c.classList.toggle('cc-md-open', open);
    x.body.replaceChildren(...(open ? build().filter(Boolean) : []));
  };
  const cut = (k, rows) => (st.all.has(k) ? rows : rows.slice(0, SHOW));
  const campCell = (r) => { const c = el('td'); c.append(pills(r.camp, people().get(r.zid))); return c; };
  const whatCell = (r) => {
    const what = el('td', 'cc-md-what');
    /* a reply names itself ("Reply on LinkedIn"); anything else says its kind, then the step */
    if (r.kind === 'Reply owed' || !r.kind || r.kind === 'Step in') what.append(el('b', null, r.what || 'Follow up')); else what.append(el('b', null, r.kind + ': '), r.what);
    if (r.said) what.append(el('q', 'cc-md-said', r.said)); else if (r.about) what.append(el('small', null, r.about));
    const under = [r.kind === 'Reply owed' && r.said ? '' : r.why, r.also && r.also.length ? `Also open: ${r.also.slice(0, 2).join('; ')}${r.also.length > 2 ? ` and ${r.also.length - 2} more` : ''}` : ''].filter(Boolean).join(' ');
    if (under) what.append(el('small', null, under));
    return what;
  };
  /* the people table every folded list uses: whose move it is shows only when the page is everyone's */
  const peopleTable = (label, k, rows, now, owner, extra) => {
    const heads = [...(extra ? [extra.head] : []), 'Person', 'Campaign', label === 'Message next' ? 'Next step' : 'What is open', ...(label === 'Message next' ? ['Score'] : ['Since']), ...(owner ? [] : ['Whose move']), 'Do it'];
    return [table(label, heads, cut(k, rows), (r, key) => [...(extra ? [extra.cell(r)] : []), nameCell(r), campCell(r), whatCell(r), el('td', null, label === 'Message next' ? String(Math.round(r.score)) : sinceF(r.since, now)), ...(owner ? [] : [el('td', null, orDash(r.owner))]), actCell(r, key)], (r) => k + ':' + (r.key || r.zid)),
      rows.length > SHOW ? moreBar(k, rows.length) : null];
  };

  function render() {
    if (dash.activeTab && dash.activeTab() != null && dash.activeTab() !== 'myday') { dash.stale('myday'); return; }
    const typing = keepTyped();
    const roles = rolesNow();
    const RD = root.CC_ROLEDAY && typeof root.CC_ROLEDAY.drawMyDay === 'function' ? root.CC_ROLEDAY : null;
    const OPS = root.CC_OPS && typeof root.CC_OPS.drawTasks === 'function' ? root.CC_OPS : null;
    const sales = roles.has('sales');
    const openTasks = (on) => { setFold('tasks', on); render(); };
    if (OPS) OPS.drawTasks(tasksSlot, roles, sales ? { compact: true, open: folds.has('tasks'), setOpen: openTasks } : null); else { tasksSlot.replaceChildren(); tasksSlot.hidden = true; }
    if (RD) RD.drawMyDay(acctSlot, legalSlot, roles, { tasks: Boolean(OPS) });
    else { acctSlot.replaceChildren(); legalSlot.replaceChildren(); }
    if (OPS && sales) OPS.drawManager(finSlot, roles); else { finSlot.replaceChildren(); finSlot.hidden = true; }
    [missed, target, how, daySlot].forEach((n) => { n.hidden = !sales; });
    drawStart();
    if (!sales) {
      /* an Accounting or Legal login: only its own sections, none of the sales lists (their data is not on this device) */
      dateLine.textContent = longFmt.format(new Date(Date.now())) + ', Central time';
      chips.replaceChildren(); daySlot.replaceChildren();
      CARDS.forEach((c) => { c.sub.textContent = ''; c.body.replaceChildren(); c.c.hidden = true; });
      /* the task list's line, then for Accounting the month-end and the billing in one sentence each */
      const parts = OPS ? [OPS.verdict(roles), roles.has('accounting') && RD ? RD.verdict(new Set(['accounting'])) : ''] : [RD ? RD.verdict(roles) : 'Loading…'];
      verdict.hidden = false; verdict.textContent = parts.filter(Boolean).join(' ') || 'Nothing on My day for this login yet.';
      return;
    }
    const g = gather();
    dateLine.textContent = longFmt.format(new Date(g.now)) + ', Central time';
    if (!g.b2b && !rowsOf('qa_contact_rows')) {
      verdict.hidden = false; verdict.textContent = 'Loading the day from Zoho…';
      chips.replaceChildren(); daySlot.replaceChildren(); CARDS.forEach((c) => { c.sub.textContent = ''; c.body.replaceChildren(); c.c.hidden = true; });
      return;
    }
    /* Founder Network's model is worked out after the first paint, so the B2B rows are on screen at once. */
    if (!st.fnAsked && root.CC_FN_DAY) { root.setTimeout(() => { st.fnAsked = true; render(); }, 40); }
    const everyone = dayOf(Object.assign({ owner: '' }, g));
    const me = mateOf(root.CC_ME) || (typeof root.CC_OWNER_DEFAULT === 'function' ? root.CC_OWNER_DEFAULT(everyone.owners.map((o) => o.name)) : null);
    const names = everyone.owners.map((o) => o.name); if (me && !names.includes(me)) names.unshift(me);
    if (!st.picked && st.owner == null) {
      /* a teammate opens on their own page, however little is on it; anyone else on Everyone, once the owners are known */
      if (me) st.owner = me; else if (names.length && (st.fnAsked || !root.CC_FN_DAY)) st.owner = '';
    }
    const owner = st.owner == null ? '' : st.owner; const mine = Boolean(me) && owner === me;
    const d = owner ? dayOf(Object.assign({}, g, { owner })) : everyone;

    /* the bot's full history, in the background, once we know this person has Founder Network rows: at once on the first
       opening of the day, when the list waits for it, else after the page has settled */
    const F = root.CC_FN_DAY; const DL = root.CC_DAYLIST; const DR = root.CC_DAY_RULES;
    if (g.fn && d.fnPeople && !st.fnTried && F && F.feed() === 'idle') { st.fnTried = true; root.setTimeout(() => { try { F.loadFeed(); } catch (err) { /* the rows stand on what is loaded */ } }, 600); }

    /* the day's list: what this person could do, and the seven picked from it */
    const M = root.CC_MARKS; const MS = root.CC_MISSED;
    const own = mine && OPS && OPS.day ? OPS.day(roles) : { ready: true, today: [], done: [] };
    const flags = MS && MS.flags ? MS.flags(owner) : [];
    const settled = (!F || (st.fnAsked && (!d.fnPeople || ['ok', 'failed'].includes(F.feed())))) && (!M || M.loaded()) && own.ready;
    if (!settled && !st.waiting) { st.waiting = true; root.setTimeout(() => { st.waited = true; render(); }, 12000); } /* a slow line never keeps the list back for good */
    st.hold = !(settled || st.waited);
    const things = DR ? DR.thingsOf({ owed: d.owed, next: d.next, flags, tasks: own.today, now: g.now }) : [];
    const L = DL ? DL.draw(daySlot, { who: owner, mine, everyone: mine ? () => { st.owner = ''; st.picked = true; st.all.clear(); render(); } : null, day: g.today, now: g.now, things, ready: settled || st.waited, doneTasks: own.done, open: st.open,
      name: (zid) => str((g.people.get(str(zid)) || {}).name), nameNode, camps: (r) => campsOf(g.people.get(str(r.zid)), r.camp).map((k) => (k === 'none' ? '' : CAMP[k])).filter(Boolean).join(' and '), draftBox, sinceF: (t) => (Number.isFinite(t) ? sinceF(t, g.now) : ''), redraw: render,
      other: owner && owner !== '-' && !mine ? `As this device works it out. ${owner}’s own page also has ${owner}’s tasks, which only that login can open.` : '' }) : { rows: [] };
    const listed = new Set(); const shownFlags = new Set();
    L.rows.forEach((x) => { if (!x.thing) return; [x.thing, ...x.thing.also].forEach((y) => { if (y.row) listed.add(y.row); if (y.flag) shownFlags.add(y.flag.key); }); });

    /* whose day this is and who is already on it, for Possibly missed (missed.js) */
    const mdKey = owner + '|' + d.owed.map((r) => r.zid).join(',') + '|' + [...shownFlags].join(',');
    root.CC_MYDAY_STATE = { owner, owed: new Set(d.owed.map((r) => r.zid)), flags: shownFlags };
    if (st.mdKey !== mdKey) { st.mdKey = mdKey; root.setTimeout(() => document.dispatchEvent(new CustomEvent('cc-md-state')), 0); }

    const chip = (label, val) => { const b = btn('cc-chip', label, () => { st.owner = val; st.picked = true; st.all.clear(); render(); }); b.setAttribute('aria-pressed', String(owner === val)); return b; };
    chips.replaceChildren(...names.map((n) => chip(n === me ? 'Mine' : n, n)), chip('Everyone', ''),
      ...(everyone.unassigned && (everyone.unassigned.owed || everyone.unassigned.next) ? [chip('Not assigned', '-')] : []));
    const won = wonLine(owner, mine, g); verdict.hidden = !won; verdict.textContent = won;

    /* meetings today */
    drawMeetings(g, d, owner, mine);

    /* the rest, folded: work first, then what is not work today */
    const you = mine ? 'you' : owner && owner !== '-' ? owner : 'us';
    const fnNote = g.fn && d.fnPeople ? fnLine() : null;
    const owedRest = d.owed.filter((r) => !listed.has(r));
    const nReply = owedRest.filter((r) => r.kind === 'Reply owed').length; const nStep = owedRest.length - nReply;
    fold(owe, owedRest.length, `${[nReply ? plural(nReply, 'reply', 'replies') : '', nStep ? plural(nStep, 'step or promise', 'steps and promises') : ''].filter(Boolean).join(' and ')} beyond the list above, from ${you}, newest first.`,
      () => [fnNote ? el('p', 'cc-md-sub cc-md-warn', fnNote) : null, ...peopleTable('More replies and steps', 'owed', owedRest, g.now, owner)]);
    const nextRest = d.next.filter((r) => !listed.has(r));
    const rest = [d.resting ? `${plural(d.resting, 'B2B partner is', 'B2B partners are')} resting (written to in the last day, or asked us to come back later)` : '', d.booked ? `${plural(d.booked, 'has', 'have')} a meeting booked` : '', d.held ? `${intF(d.held)} held (unhappy or declined)` : ''].filter(Boolean).join(', ');
    const rank = new Map(d.next.map((r, i) => [r, i + 1]));
    fold(nxt, nextRest.length, `To draw from, best first: nobody is expected to reach the end.${rest ? ' ' + rest[0].toUpperCase() + rest.slice(1) + '.' : ''}`,
      () => { const links = el('p', 'cc-md-links'); links.append(goTab('The full B2B list', 'today', 'b2-work'), ' ', goTab('Founder Network Today', 'fn', 'ft-queue')); return [...peopleTable('Message next', 'next', nextRest, g.now, owner, { head: '#', cell: (r) => el('td', null, String(rank.get(r))) }), links]; });
    fold(quiet, d.quiet.length, 'They stopped answering in the B2B campaign, so it is their turn and not ours. Step in where you know them best. The most recent first.', () => peopleTable('Gone quiet', 'quiet', d.quiet, g.now, owner));
    fold(older, d.older.length, 'Said or asked more than a month ago. Do it, or press Not needed and it is off every list.', () => peopleTable('More than a month old', 'older', d.older, g.now, owner));
    fold(fix, d.fixes.length, 'Records that need a change in Zoho. Open the person’s brief to make it there, confirmed and logged.', () => {
      const wrap = el('div', 'cc-b2-wrap cc-md-wrap');
      const t = el('table', 'cc-tbl cc-md-tbl');
      t.setAttribute('aria-label', 'Fix in Zoho');
      const hr = el('tr');
      ['Person', 'Campaign', 'What to fix', 'Why', ...(owner ? [] : ['CRM owner'])].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      const th = el('thead'); th.append(hr); t.append(th);
      const tb = el('tbody');
      d.fixes.slice(0, 200).forEach((r) => { const tr = el('tr'); tr.append(nameCell(r), campCell(r), el('td', 'cc-md-what', r.what), el('td', 'cc-md-why', r.why || ''), ...(owner ? [] : [el('td', null, orDash(r.owner))])); tb.append(tr); });
      t.append(tb); wrap.append(t);
      return [wrap, d.fixes.length > 200 ? el('p', 'cc-md-sub', `The first 200 of ${intF(d.fixes.length)}. Quality Assurance lists them all.`) : null];
    });
    giveBack(typing);
  }

  /* the day's meetings: what is ahead, with what is over folded away; one line when there is none */
  function drawMeetings(g, d, owner, mine) {
    meet.c.hidden = false; meet.body.replaceChildren();
    if (!g.meetings) { meet.sub.textContent = 'Loading the meetings from Zoho…'; return; }
    const MB = root.CC_MEETBRIEF && typeof root.CC_MEETBRIEF.node === 'function' ? root.CC_MEETBRIEF : null;
    const U = root.CC_UPCOMING;
    const rowsFor = (list, label) => {
      const wrap = el('div', 'cc-b2-wrap cc-md-wrap');
      const t = el('table', 'cc-tbl cc-md-tbl');
      t.setAttribute('aria-label', label);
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
    const det = (k, label, list) => {
      const x = el('details', 'cc-md-more'); x.open = st.all.has(k);
      const fill = () => { if (x.open && x.childNodes.length < 2) x.append(rowsFor(list, label)); };
      x.addEventListener('toggle', () => { if (x.open) st.all.add(k); else st.all.delete(k); fill(); });
      x.append(el('summary', null, `${label} (${intF(list.length)})`)); fill();
      return x;
    };
    const ahead = d.meetings.filter((m) => !m.past); const past = d.meetings.filter((m) => m.past);
    const whose = owner === '-' ? ' with people nobody is assigned to' : !owner ? '' : mine ? ' for you' : ` for ${owner}`;
    meet.sub.textContent = ahead.length ? `${plural(ahead.length, 'meeting', 'meetings')} ahead${whose}. Times are Central, with India time under them.`
      : d.meetings.length ? `No more meetings today${whose}.` : `No meetings today${whose}.`;
    if (ahead.length) meet.body.append(rowsFor(ahead, 'Meetings today'));
    if (past.length) meet.body.append(det('m:past', 'Earlier today', past));
    if (d.otherMeetings.length) meet.body.append(det('m:others', 'Other meetings today', d.otherMeetings));
    meet.body.append(goTab('Meetings for the next 7 days', 'today', 'b2-up'));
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

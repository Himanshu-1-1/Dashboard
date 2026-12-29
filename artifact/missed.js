/* Possibly missed (Hemang, Dec 10, 2026: "based on all the data that you have, can you not also show potential
   follow-ups that we may be missing?"). Public passcode-locked site only.

   The lists the dashboard already has (We owe, Today's queue, Follow up in this order, Founder Network Today's queue) say
   what is owed inside the two campaigns. This card looks for what none of them shows:
     reply    someone outside those lists wrote last (within 30 days) and nothing from our side came after it;
     ask      a question or request of theirs that we never answered, even when later messages moved on (Claude's read);
     said     something our side said it would do that the records do not show done (Claude's read);
     promise  a promise our side made that the Chief of Staff bot still shows open;
     met      we met or spoke 2 to 45 days ago, nothing from our side since, and nothing is booked;
     later    they asked us to come back later and nobody has;
     intro    someone introduced to us whom nobody has written to or met;
     quiet    a client company where nobody has heard from us in 30 days.
   Who wrote last comes from `touch_all` (worked out from the Chief of Staff feed at each build, for every Zoho Contact
   and for people not in Zoho), the bot's conversation notes, Mack's reviewed LinkedIn conversations, one-to-one
   WhatsApp and the "I sent it" marks. Claude's read comes from the daily drafts job (`fn_drafts`, the `open` list, for
   the Founder Network and B2B partners at Priority 1, 3 and 99) and from `missed_read` (everyone else, where it also
   says whether a person not in the campaigns is worth a follow-up at all: a job applicant, a newsletter or a group
   announcement is not). Client people are flagged like everyone else (Hemang). People with no CRM owner sit under
   Not assigned (Hemang).

   Not needed (Hemang: "for that particular question or follow up never raise it again but anything else that the same
   contact said should be flagged"): a shared mark (`missed_skip`, marks.js) on that one flag. Its key names the event
   (that message's day, that meeting's day, that question), never the person alone, so a new message, meeting or
   question from the same person is a new flag.

   Shown in three places (Hemang): My day (what the chosen person has to do: whoever made a promise, or whoever the message
   was written to, and only then the contact's CRM owner; follow-rank.js `doerOf`, Dec 27, 2026), B2B Today (B2B partners)
   and Founder Network Today (Founder Network people). Rules are pure (`flagsOf`; tests/missed.test.mjs). Read-only apart from the mark. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_MISSED_RULES = api;
}(typeof window !== 'undefined' ? window : null, () => {
  const SET = { promiseShow: 3, replyDays: 30, metMin: 2, metMax: 45, laterMin: 7, laterMax: 180, promiseDays: 45, quietDays: 30, tz: 'America/Chicago' };
  const DAY = 864e5;
  const str = (v) => (v == null ? '' : String(v));
  const OWN_CO = /tech\s*transpire|true\s*lean|akhani/i;
  /* Whether a message of theirs waits on us is one decision, the follow-up order's (follow-rank.js `waitingOn`), read over
     every source at once. This card had its own until Dec 27, 2026: a thank-you hid behind an older question and came back
     from the WhatsApp notes unread, with the usual length of that person's messages where its words should be, so the
     day's list asked for an answer to "19". */
  const FR = () => (typeof window !== 'undefined' && window.CC_FOLLOW) || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./follow-rank.js') : null);
  const RANK = { reply: 0, ask: 1, said: 2, promise: 2, met: 3, later: 4, intro: 5, quiet: 6 };
  const LABEL = { reply: 'They wrote, no answer', ask: 'Their question is open', said: 'We said we would', promise: 'We promised', met: 'Met, nothing since', later: 'Asked us to come back', intro: 'Introduced, never contacted', quiet: 'Client gone quiet' };
  const BOT_OK = new Set(['partner', 'prospect', 'client', 'advisor']);
  const ctDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: SET.tz });
  const firstName = (v) => str(v).trim().split(/\s+/)[0] || '';
  const campOf = (z) => { const c = (z && z.camps) || []; return c.includes('rp') ? 'b2b' : c.includes('fn') ? 'fn' : c.includes('icp') ? 'icp' : c.includes('mc') ? 'mc' : 'none'; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* Dec 9, with the year only when it is not this one */
  const nice = (day, now) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(day)); if (!m) return str(day); const y = ctDay(now).slice(0, 4); return `${MON[Number(m[2]) - 1]} ${Number(m[3])}${m[1] === y ? '' : ', ' + m[1]}`; };
  const cut = (t, n) => { const s = str(t).replace(/\[(link|email|number)\]/g, '').replace(/<(?:mailto:)?\s*>/gi, '').replace(/\s+/g, ' ').trim(); return FR().lineOf(s, n); };

  function flagsOf(inp) {
    const now = inp.now; const skipped = inp.skipped || (() => false); const F = FR();
    const byZ = new Map((inp.contacts || []).map((c) => [str(c.id), c]));
    const S = new Map();
    const get = (key, seed) => {
      let s = S.get(key);
      if (!s) {
        s = Object.assign({ key, zid: null, pid: null, name: '', company: '', bot: '', lead: false, theirs: [], ours: [], held: 0, next: 0, inv: 0, promises: [] }, seed || {});
        if (key.startsWith('z:')) { s.zid = key.slice(2); s.z = byZ.get(s.zid) || null; if (s.z) { s.name = s.z.name || s.name; s.company = s.z.account || s.company; } }
        S.set(key, s);
      }
      return s;
    };
    /* One message, either way, as `waitingOn` takes it: a source that gives only a day keeps the day. `v` is the build's
       reading of the whole message (feed_derive.mjs): 'yes' it asks for something, 'no', or 'later'. */
    const put = (arr, at, ch, more) => { const t = F.ms(at); if (Number.isFinite(t)) arr.push(Object.assign({ t, ch }, /^\d{4}-\d\d-\d\d$/.test(str(at)) ? { day: str(at) } : {}, more)); };
    const putIn = (s, at, ch, more) => put(s.theirs, at, ch, more);
    const putOut = (s, at, ch, by, more) => put(s.ours, at, ch, Object.assign({ by: str(by) }, more));
    const putHeld = (s, t) => { if (Number.isFinite(t) && t <= now && t > s.held) s.held = t; };
    const putNext = (s, t) => { if (Number.isFinite(t) && t > now && (!s.next || t < s.next)) s.next = t; };

    for (const r of inp.touch || []) {
      if (!r || !r.key) continue;
      const s = get(r.key, { pid: r.pid || null, name: r.name || '', company: r.org || '', bot: r.rel || '', lead: Boolean(r.lead) });
      [r.in, r.ask].forEach((e) => { if (e) putIn(s, e.at, e.ch, { text: str(e.text), v: e.v || undefined, to: e.to || [] }); });
      Object.entries(r.quiet || {}).forEach(([ch, at]) => putIn(s, at, ch, { v: 'no' }));
      s.inv = Date.parse(r.inv) || 0;
      if (r.out) putOut(s, r.out.at, r.out.ch, r.out.by);
      putHeld(s, Date.parse(r.held)); putHeld(s, Date.parse(r.call)); putNext(s, Date.parse(r.next));
      (r.promises || []).forEach((p) => s.promises.push(p));
    }
    const zOnly = (zid) => (byZ.has(str(zid)) ? get('z:' + str(zid)) : null);
    if (inp.sides) inp.sides.forEach((e, id) => { const s = zOnly(id); if (!s) return; if (e.ours) putOut(s, e.ours, 'Chat', ''); if (e.theirs) { const w = e.last || {}; putIn(s, e.theirs, w.app || 'Chat', { text: str(w.said), note: str(w.about) }); } });
    for (const r of inp.li || []) { const s = zOnly(r.contact_id); if (!s) continue; putOut(s, r.last_out, 'LinkedIn', 'Mack'); putIn(s, r.last_in, 'LinkedIn', Object.assign({ to: ['Mack'], note: str(r.note) }, r.status && r.status !== 'none' ? { need: Boolean(r.reply_needed), upto: F.reviewedTo(r.last_in, r.as_of) } : {})); }
    for (const t of inp.wa || []) { if (!t || t.internal || !t.one || t.group || (t.mod && t.mod !== 'Contacts')) continue; const s = zOnly(t.zid); if (!s) continue; const to = t.last_ours_by ? [str(t.last_ours_by).split(' ')[0]] : []; if (!(t.msgs || []).length) { putOut(s, t.last_ours, 'WhatsApp', t.last_ours_by); putIn(s, t.last_theirs, 'WhatsApp', { to }); } for (const m of t.msgs || []) { const w = str(m.t).trim(); if (m.side === 'ours') putOut(s, m.at, 'WhatsApp', m.by); else if (m.side === 'theirs') putIn(s, m.at, 'WhatsApp', { text: w, v: w ? undefined : 'no', to }); } }
    /* Box Byte wrote to them from one of our LinkedIn accounts: that is a message from our side (bb_track; Dec 24, 2026, 93
       of the 111 "introduced, never contacted" were people Box Byte had introduced and written to) */
    if ((inp.bb || []).length) {
      const bySlug = new Map(); for (const c of inp.contacts || []) if (c && c.li_slug) bySlug.set(str(c.li_slug).toLowerCase(), str(c.id));
      for (const r of inp.bb) { if (!r || r.kind !== 'lead' || !r.s) continue; const s = zOnly(bySlug.get(str(r.s).toLowerCase())); if (s) putOut(s, r.lo || r.fo, 'LinkedIn', 'Box Byte'); }
    }
    for (const m of inp.sent || []) { const s = zOnly(m.zid); if (s) putOut(s, m.exact === false && m.day ? m.day : m.t, m.channel || 'Marked sent', m.by, { mark: true }); }
    for (const m of inp.mtg || []) { const s = zOnly(m.id); if (!s) continue; if (m.last) putHeld(s, Date.parse(m.last + 'T18:00:00Z')); if (m.next) putNext(s, Date.parse(m.next)); }

    /* Claude's read: the drafts job by Zoho id, the read for everyone else by key */
    const reads = new Map();
    for (const d of inp.drafts || []) if (d && d.zid && Array.isArray(d.open)) reads.set('z:' + str(d.zid), { at: Date.parse(d.at), relevant: true, open: d.open, label: '', why: '' });
    for (const r of inp.reads || []) if (r && r.key && r.kind_row !== 'run') reads.set(str(r.key), { at: Date.parse(r.at), relevant: r.relevant === true, open: Array.isArray(r.open) ? r.open : [], label: str(r.label), why: str(r.why) });
    for (const [key, rd] of reads) if (rd.open.length && !S.has(key) && key.startsWith('z:') && byZ.has(key.slice(2))) get(key);

    const people = new Map();
    const add = (s, f) => {
      if (skipped(f.key)) return;
      let p = people.get(s.key);
      if (!p) {
        const z = s.z || null;
        p = { key: s.key, zid: z ? s.zid : null, pid: s.pid, name: s.name || 'Someone', company: s.company || '', camp: z ? campOf(z) : 'nz', both: Boolean(z && (z.camps || []).includes('rp') && (z.camps || []).includes('fn')), owner: z ? firstName(z.assigned) : '', priority: z ? z.priority || '' : '', nz: !z, lead: !z && s.lead, why: '', flags: [] };
        people.set(s.key, p);
      }
      p.flags.push(f);
    };
    const dayOf = (t) => ctDay(t);
    /* the newest of these; a message known only by its day may be from any hour of it */
    const lastOf = (list) => list.reduce((t, e) => Math.max(t, e.day ? Date.parse(e.day + 'T23:59:00Z') + 6 * 36e5 : e.t), 0);
    const said = (t) => nice(ctDay(t), now);
    const norm = (t) => str(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const s of S.values()) {
      const z = s.z;
      if (s.zid && !z) continue; /* a Contact that is not in this build */
      if (z && (z.dnc || ['9', '11', '33'].includes(str(z.priority)) || OWN_CO.test(str(z.account)))) continue;
      const rd = reads.get(s.key) || null;
      /* someone who is not a Zoho Contact shows only when Claude judged them worth a follow-up, or, before any read,
         when the bot itself labels them a partner, prospect, client or advisor (or ties them to a Lead) */
      if (!z && !(rd ? rd.relevant : (BOT_OK.has(s.bot) || s.lead))) continue;
      const camps = z ? z.camps || [] : [];
      const b2b = camps.includes('rp');
      const onReplyList = Boolean(z) && (b2b || camps.includes('fn')); /* Today's queue covers every B2B partner, at any Priority */
      const outT = lastOf(s.ours);
      /* a meeting settles their message when it was arranged after it, or when nobody knows when it was arranged */
      const w = F.waitingOn({ theirs: s.theirs, ours: s.ours, settled: s.held ? [{ t: s.held }] : [], booked: { next: s.next || NaN, invited: s.inv || Infinity }, closed: (z && inp.closed && inp.closed.get(s.zid)) || [] }, now);
      const m = w.msg; const inT = m ? m.t : 0; const on = m ? (m.ch === 'Chat' ? 'Conversation note' : m.ch) : ''; const day = m ? m.day || dayOf(inT) : '';
      const wrote = m ? `${on}, ${nice(day, now)}${str(m.text).trim() ? ': “' + cut(m.text, 150) + '”' : str(m.note).trim() ? ': ' + cut(m.note, 150) : ''}` : '';
      const worth = !rd || rd.relevant;
      /* "reach out in January" is not a reply owed today: it waits a week, then reads as asked us to come back */
      if (w.state === 'later' || w.why === 'they said later') {
        if (worth && now - inT > SET.laterMin * DAY && now - inT <= SET.laterMax * DAY) add(s, { key: `later:${s.key}:${day}`, kind: 'later', t: inT, text: wrote });
      } else if (w.state === 'owed' && worth && !onReplyList && now - inT <= SET.replyDays * DAY) {
        add(s, { key: `reply:${s.key}:${day}`, kind: 'reply', t: inT, ch: on, said: cut(m.text, 220), about: str(m.text).trim() ? '' : cut(m.note, 220), to: m.to || [], text: wrote });
      }
      const age = s.held ? (now - s.held) / DAY : -1;
      if (s.held && age >= SET.metMin && age <= SET.metMax && !(outT > s.held) && !s.next) {
        add(s, { key: `met:${s.key}:${dayOf(s.held)}`, kind: 'met', t: s.held, text: `Met or spoke on ${said(s.held)}. Nothing from our side since, and nothing is booked.` });
      }
      /* a promise the bot holds open; Founder Network Today already lists these for its own people */
      /* the newest three still open show; the rest are counted, and the next one surfaces when one is dismissed */
      let shownP = 0; let moreP = 0;
      if (!(z && camps.includes('fn') && !b2b)) for (const p of s.promises.slice().sort((x, y) => str(y.at).localeCompare(str(x.at)))) {
        const t = Date.parse(p.at); if (!Number.isFinite(t) || now - t > SET.promiseDays * DAY) continue;
        if (F.notYet(p.due, now) || skipped(`promise:${str(p.id).replace(/[^A-Za-z0-9_-]/g, '')}`)) continue;
        if (shownP >= SET.promiseShow) { moreP += 1; continue; }
        shownP += 1;
        add(s, { key: `promise:${str(p.id).replace(/[^A-Za-z0-9_-]/g, '')}`, kind: 'promise', t, by: str(p.by), step: cut(p.text, 220), text: `${p.by ? p.by + ', ' : ''}${said(t)}: ${cut(p.text, 170)}` });
      }
      if (rd && rd.relevant) for (const o of rd.open) {
        if (!o || !o.k) continue;
        /* a question we have written back since the read is left to the next read to judge */
        if (o.who === 'them' && Number.isFinite(rd.at) && outT > rd.at) continue;
        const kind = o.who === 'them' ? 'ask' : 'said';
        /* the same message is already flagged as a reply with no answer */
        const pp = people.get(s.key);
        if (kind === 'ask' && pp && pp.flags.some((f) => f.kind === 'reply') && m && o.quote && norm(m.text).includes(norm(o.quote))) continue;
        /* or a teammate has said that message needs no answer, here or in Today's queue */
        if (kind === 'ask' && o.date && skipped(`reply:${s.key}:${str(o.date)}`)) continue;
        const t = Date.parse(str(o.date) + 'T18:00:00Z');
        add(s, { key: `${kind}:${s.key}:${o.k}`, kind, t: Number.isFinite(t) ? t : rd.at, step: cut(o.what, 220), said: cut(o.quote, 220), text: `${cut(o.what, 150)}${o.quote ? ' “' + cut(o.quote, 170) + '”' : ''}${o.date ? ' (' + nice(o.date, now) + ')' : ''}`, claude: true });
      }
      const p = people.get(s.key);
      if (p && rd && rd.why) p.why = rd.why;
      if (p && moreP) p.morePromises = moreP;
    }
    /* introduced to us, and nobody has written or met */
    for (const r of inp.intros || []) {
      const zid = str(r.id); const z = byZ.get(zid);
      if (!z || z.dnc || ['9', '11', '33'].includes(str(z.priority)) || OWN_CO.test(str(z.account))) continue;
      const s = S.get('z:' + zid);
      if (s && (s.ours.length || s.held || s.next)) continue;
      const who = str(r.Introduced_By_Contact);
      add(s || get('z:' + zid), { key: `intro:z:${zid}`, kind: 'intro', t: Date.parse(r.Created_Time) || 0, text: `${who ? 'Introduced by ' + who : 'Introduced to us'}. No message from our side and no meeting is on record.` });
    }
    /* a client company where nobody has heard from us */
    const clients = new Map();
    for (const d of inp.deals || []) { if (str(d.stage) !== 'Closed' || !d.account_id || OWN_CO.test(str(d.account))) continue; if (!clients.has(str(d.account_id))) clients.set(str(d.account_id), { id: str(d.account_id), name: str(d.account), contact: str(d.contact_id || ''), last: 0, any: false }); }
    if (clients.size) {
      for (const c of inp.contacts || []) {
        const a = clients.get(str(c.account_id || '')); if (!a) continue;
        const s = S.get('z:' + str(c.id));
        if (!a.contact) a.contact = str(c.id);
        if (s) { a.any = true; a.last = Math.max(a.last, lastOf(s.ours), lastOf(s.theirs), s.held); if (s.next) a.next = true; }
      }
      for (const a of clients.values()) {
        if (!a.any || a.next || !a.last || now - a.last <= SET.quietDays * DAY || !byZ.has(a.contact)) continue;
        add(get('z:' + a.contact), { key: `quiet:${a.id}:${dayOf(a.last)}`, kind: 'quiet', t: a.last, text: `Nobody at ${a.name} has heard from us or met us since ${said(a.last)}.` });
      }
    }
    const out = [...people.values()].filter((p) => p.flags.length);
    for (const p of out) {
      p.flags.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.t - a.t);
      p.top = RANK[p.flags[0].kind]; p.when = Math.max(...p.flags.map((f) => f.t || 0));
    }
    out.sort((a, b) => a.top - b.top || b.when - a.when || a.name.localeCompare(b.name));
    return out;
  }
  return { SET, RANK, LABEL, flagsOf };
}));

(() => {
  if (typeof window === 'undefined' || window.CC_MISSED || !window.dash) return;
  const R = window.CC_MISSED_RULES; const dash = window.dash;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const intF = (n) => Number(n).toLocaleString('en-US');
  const rowsOf = (id) => { try { const d = dash.data(id); return d.status === 'ok' ? d.data || [] : []; } catch (err) { return []; } };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayWords = (t) => { const d = new Date(t).toLocaleDateString('en-CA', { timeZone: R.SET.tz }); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : ''; };
  const CAMP = { b2b: 'B2B', fn: 'Founder Network', icp: 'ICP', mc: 'Medical Courier', none: 'No campaign', nz: 'Not in Zoho' };
  const PHONE = Boolean(window.matchMedia && window.matchMedia('(max-width: 720px)').matches);
  const SHOW = PHONE ? 5 : 8;

  let memo = { sig: null, people: [] };
  const compute = () => {
    const contacts = rowsOf('qa_contact_rows');
    const touch = rowsOf('touch_all');
    const marks = window.CC_MARKS && typeof window.CC_MARKS.list === 'function' ? window.CC_MARKS.list('missed_skip') : [];
    const sent = window.CC_SENT ? window.CC_SENT.all() : [];
    const sig = [contacts.length, touch.length, rowsOf('fn_drafts').length, rowsOf('missed_read').length, rowsOf('contact_notes').length, marks.length, sent.length, (window.__DASH_DATA__ || {}).generated_at || ''].join('|');
    if (memo.sig === sig) return memo.people;
    const skip = new Set(marks.map((m) => m.ref));
    let sides = null;
    const N = window.CC_NOTES;
    if (N && typeof N.lastSides === 'function') {
      const notes = rowsOf('contact_notes').filter((r) => N.isBotNote(r)).map((r) => { try { return N.parseNote(r); } catch (err) { return null; } }).filter(Boolean);
      sides = N.lastSides(notes);
    }
    /* a meeting the team marked as not having taken place, or that a note shows was missed, is not a meeting (marks.js) */
    const V = typeof window.CC_MEET_VOID === 'function' ? window.CC_MEET_VOID : null;
    const ctDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: R.SET.tz });
    const gone = (zid, at, src) => { const t = Date.parse(at); return Boolean(V && zid && Number.isFinite(t) && t <= Date.now() && V(String(zid), ctDay(t), src)); };
    /* the page's one list of meetings held and booked, for everyone in Zoho */
    const shared = rowsOf('met_days');
    const metLast = new Map(shared.map((r) => [String(r.id), r.last]));
    const touchOk = touch.map((r) => (shared.length && r.zid ? Object.assign({}, r, { held: null, call: metLast.get(String(r.zid)) ? r.call : null }) : r)).map((r) => (r.zid && r.held && gone(r.zid, r.held, { zoho: false, fireflies: false }) ? Object.assign({}, r, { held: null }) : r));
    const people = R.flagsOf({ now: Date.now(), contacts, touch: touchOk, sides, li: rowsOf('li_dm'), wa: rowsOf('wa_threads'), sent, mtg: shared, bb: rowsOf('bb_track'),
      intros: rowsOf('introductions'), deals: rowsOf('rb_rows'), drafts: rowsOf('fn_drafts'), reads: rowsOf('missed_read'), skipped: (k) => skip.has(k), closed: window.CC_FOLLOW ? window.CC_FOLLOW.closedIndex(marks) : null });
    memo = { sig, people };
    return people;
  };

  /* `what` says in one plain line what the card is (Dec 16, 2026 Sales Engine call: nobody in the room could say what
     "Possibly missed with B2B partners" meant, and the answer given was wrong). It always shows, open or closed. */
  const SCOPES = {
    myday: { title: 'Possibly missed', open: false, /* one line with its count: the day's list above takes the newest of these (day-list.js) */ what: 'People we may owe something that no other list on this page shows: a message with no answer, a question of theirs left open, something we said we would do, or a meeting with nothing after it.' },
    b2b: { title: 'Possibly missed with B2B partners', open: false, what: 'B2B partners we may owe something that no other list on this page shows: a question of theirs left open, something we said we would do, or a meeting with nothing after it. These are people already tagged B2B, not people still to add.' },
    fn: { title: 'Possibly missed in the Founder Network', open: false, what: 'Founder Network people we may owe something that no other list on this page shows: a question of theirs left open, something we said we would do, or a meeting with nothing after it.' },
  };
  const cards = {};
  /* what the Founder Network tab adds (Hemang, Dec 30, 2026): its filter by where we talk with people, and that column */
  let view = { keep: null, head: [], cell: () => [] };
  const make = (scope) => {
    const cfg = SCOPES[scope];
    const c = el('section', 'cc-card cc-ms');
    c.id = 'cc-ms-' + scope;
    const h = el('h2', null, cfg.title); h.id = c.id + '-title';
    c.setAttribute('aria-labelledby', h.id);
    const toggle = btn('cc-up-toggle cc-ms-toggle', '', () => { st.open = !st.open; render(scope); });
    const head = el('div', 'cc-ms-head'); head.append(h, toggle);
    const what = el('p', 'cc-ms-about', cfg.what);
    const sub = el('p', 'cc-b2-insight cc-ms-sub');
    const chips = el('div', 'cc-ms-chips');
    const body = el('div', 'cc-ms-body');
    const how = el('details', 'cc-ms-how');
    how.append(el('summary', null, 'How this is worked out'));
    [
      'What the other lists already show is left out: a reply owed to a B2B partner is in Today’s queue and one owed in the Founder Network is on its own list, so neither is repeated here.',
      'They wrote, no answer: the last message of theirs that asks for something is newer than anything from our side, within 30 days, with no meeting after it and none arranged since. A thank-you, an accepted invitation or an emoji is not counted.',
      'Their question is open and We said we would: Claude reads each person’s recent history once a day and lists what nothing later settles, each with the sentence it found. A sentence that is not in the record is dropped.',
      'Met, nothing since: a meeting or recorded call 2 to 45 days ago, nothing from our side after it, nothing booked. We promised: a promise our side made that the Chief of Staff bot still shows open.',
      'Someone who is not a Zoho Contact is listed only when Claude judged them worth a follow-up for business: an applicant, a newsletter, a pitch or a group announcement is left out.',
      'Not needed hides that one flag for everyone, for good. A new message, meeting or question from the same person is flagged afresh. I sent it marks that you wrote on a channel nothing here reads.',
      'It can only be as current as its sources: a LinkedIn message the bot has not captured reads as nothing sent.',
    ].forEach((t) => how.append(el('p', 'cc-ms-note', t)));
    const more = el('div', 'cc-ms-more');
    more.append(chips, body, how);
    c.append(head, what, sub, more);
    const st = { open: cfg.open, kind: '', all: false };
    return { c, toggle, sub, chips, body, more, st };
  };
  const cardOf = (scope) => { if (!cards[scope]) cards[scope] = make(scope); return cards[scope]; };

  const forScope = (scope, people) => {
    if (scope === 'b2b') return people.filter((p) => p.camp === 'b2b');
    if (scope === 'fn') return people.filter((p) => p.camp === 'fn' && (!view.keep || view.keep(p.zid)));
    const md = window.CC_MYDAY_STATE || { owner: '', owed: new Set() };
    const owner = md.owner || '';
    return people.map((p) => {
      const flags = p.flags.filter((f) => isFor(owner, p, f)
        /* a reply this page already lists is not repeated, and neither is anything in the day's list above */
        && !(f.kind === 'reply' && p.zid && md.owed && md.owed.has(p.zid)) && !(md.flags && md.flags.has(f.key)));
      return flags.length === p.flags.length ? p : flags.length ? Object.assign({}, p, { flags }) : null;
    }).filter(Boolean);
  };
  /* who has to act on one flag, by the page's one rule; the CRM owner until that rule has loaded */
  const doerOf = (p, f) => { const F = window.CC_FOLLOW; return F && F.doerOf ? F.doerOf({ by: f.by, said: f.kind === 'reply' ? f.said : '', step: f.kind === 'said' ? f.step : '', to: f.to, owner: p.owner }) : p.owner; };
  const isFor = (owner, p, f) => { if (!owner) return true; const d = doerOf(p, f); return owner === '-' ? !d : d.toLowerCase() === owner.toLowerCase(); };

  const nameCell = (p, known) => {
    const td = el('td', 'cc-ms-who');
    if (p.zid && known && typeof window.CC_BRIEF === 'function') {
      const b = btn('cc-ms-name', p.name, () => window.CC_BRIEF(p.zid));
      b.dataset.cid = p.zid;
      b.title = `Open ${p.name}’s brief`;
      td.append(b);
    } else td.append(el('span', 'cc-ms-name-plain', p.name));
    if (p.nz) { const t = el('span', 'cc-up-nz', p.lead ? 'A Lead, not a Contact' : 'Not in Zoho'); t.title = 'Not a Zoho Contact. Add them in Zoho to work them like anyone else.'; td.append(t); }
    if (p.company) td.append(el('small', null, p.company));
    if (p.why) td.append(el('small', 'cc-ms-why', p.why));
    return td;
  };

  const render = (scope) => {
    const k = cards[scope]; if (!k || !k.c.isConnected) return;
    const st = k.st;
    const have = rowsOf('touch_all').length > 0;
    const all = forScope(scope, compute());
    /* people, in the sentence and on the buttons alike: 54 promises beside "22 people" read as two different lists */
    const count = (kind) => all.filter((p) => p.flags.some((f) => f.kind === kind)).length;
    const read = rowsOf('fn_drafts').some((d) => Array.isArray(d.open)) || rowsOf('missed_read').some((r) => r.kind_row === 'run');
    if (!have && !all.length) {
      k.sub.textContent = 'The last-contact list is not in this build yet, so there is nothing to check against.';
      k.toggle.hidden = true; k.more.hidden = true;
      return;
    }
    const parts = [['reply', 'wrote and got no answer'], ['ask', 'asked something still open'], ['said', 'were told we would do something'], ['promise', 'were promised something'], ['met', 'met us with nothing since'], ['later', 'asked us to come back'], ['intro', 'were introduced and never contacted'], ['quiet', 'at a client gone quiet']]
      .map(([kd, words]) => [count(kd), count(kd) === 1 ? words.replace(/^were /, 'was ') : words]).filter((x) => x[0]);
    k.sub.textContent = all.length
      ? `${intF(all.length)} ${all.length === 1 ? 'person' : 'people'} the other lists do not show${parts.reduce((t, [n]) => t + n, 0) > all.length ? ' (some in more than one way)' : ''}: ${parts.map(([n, w]) => `${intF(n)} ${w}`).join(', ')}.${read ? '' : ' Claude’s read of open questions has not run yet.'}`
      : `Nothing found ${scope === 'fn' && view.keep ? 'for the people shown ' : ''}that the other lists do not already show.${read ? '' : ' Claude’s read of open questions has not run yet.'}`;
    if (scope === 'myday') k.c.hidden = !all.length; /* nothing to say is said by not being there */
    k.toggle.hidden = !all.length;
    k.toggle.textContent = st.open ? 'Hide' : `Show the ${intF(all.length)} ${all.length === 1 ? 'person' : 'people'}`;
    k.toggle.setAttribute('aria-expanded', String(st.open));
    k.more.hidden = !st.open || !all.length;
    if (k.more.hidden) { k.chips.replaceChildren(); k.body.replaceChildren(); return; }
    if (st.kind && !count(st.kind)) st.kind = '';
    const chip = (label, val, n) => { const b = btn('cc-chip', `${label} (${intF(n)})`, () => { st.kind = val; st.all = false; render(scope); }); b.setAttribute('aria-pressed', String(st.kind === val)); return b; };
    k.chips.replaceChildren(chip('Everything', '', all.length), ...Object.keys(R.LABEL).filter((kd) => count(kd)).map((kd) => chip(R.LABEL[kd], kd, all.filter((p) => p.flags.some((f) => f.kind === kd)).length)));
    const shown = st.kind ? all.filter((p) => p.flags.some((f) => f.kind === st.kind)) : all;
    const list = st.all ? shown : shown.slice(0, SHOW);
    const known = new Set(rowsOf('qa_contact_rows').map((r) => String(r.id)));
    const can = Boolean(window.CC_MARKS && window.CC_MARKS.can && window.CC_MARKS.can('missed_skip'));
    const wrap = el('div', 'cc-b2-wrap cc-ms-wrap');
    const t = el('table', 'cc-tbl cc-ms-tbl');
    t.dataset.nosort = '1';
    t.setAttribute('aria-label', SCOPES[scope].title);
    const hr = el('tr');
    const more = scope === 'fn' ? view : { head: [], cell: () => [] };
    ['Person', ...more.head, 'Campaign', 'CRM owner', 'What may be missed', ''].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    list.forEach((p) => {
      const tr = el('tr');
      const what = el('td', 'cc-ms-what');
      p.flags.forEach((f) => {
        const line = el('div', 'cc-ms-flag cc-ms-k-' + f.kind);
        const lab = el('b', null, R.LABEL[f.kind]);
        line.append(lab, el('span', 'cc-ms-text', ' ' + f.text));
        if (f.claude) { const tag = el('span', 'cc-ms-claude', 'Claude’s read'); tag.title = 'Found by Claude reading the history; the quoted sentence is in the record.'; line.append(tag); }
        if (can) {
          const nb = btn('cc-ms-skip', 'Not needed', async () => {
            nb.disabled = true; nb.textContent = 'Saving…';
            try { await window.CC_MARKS.set('missed_skip', f.key); memo.sig = null; Object.keys(cards).forEach(render); }
            catch (err) { nb.disabled = false; nb.textContent = 'Not needed'; nb.title = String((err && err.message) || err); line.append(el('span', 'cc-ms-err', ' ' + String((err && err.message) || 'That could not be saved.'))); }
          });
          nb.title = 'Hide this one flag for everyone. Anything else they say or ask is still flagged.';
          line.append(nb);
        }
        what.append(line);
      });
      if (p.morePromises) what.append(el('div', 'cc-ms-moreflags', `and ${intF(p.morePromises)} earlier ${p.morePromises === 1 ? 'promise' : 'promises'} the bot still shows open`));
      const act = el('td', 'cc-ms-act');
      if (p.zid && known.has(p.zid)) { const slot = el('span', 'cc-ms-sent'); slot.dataset.sentZid = p.zid; act.append(slot); }
      const owner = el('td', null, p.nz ? '—' : p.owner || 'Not assigned');
      tr.append(nameCell(p, known.has(p.zid)), ...more.cell(p.zid), el('td', null, p.both ? 'B2B and Founder Network' : CAMP[p.camp] || ''), owner, what, act);
      tb.append(tr);
    });
    t.append(tb); wrap.append(t);
    k.body.replaceChildren(wrap);
    if (shown.length > SHOW) k.body.append(btn('cc-go cc-ms-all', st.all ? `Show the first ${SHOW}` : `Show all ${intF(shown.length)}`, () => { st.all = !st.all; render(scope); }));
  };

  /* where each card sits: My day's own slot, under the B2B follow-up list, and a slot Founder Network Today offers */
  const place = (scope) => {
    const k = cardOf(scope);
    if (scope === 'myday') { const slot = document.getElementById('md-missed'); if (slot && k.c.parentNode !== slot) slot.replaceChildren(k.c); return Boolean(slot); }
    if (scope === 'b2b') {
      if (k.c.isConnected) return true;
      const after = document.getElementById('b2-fu') || document.getElementById('b2-up');
      if (after) { after.after(k.c); return true; }
      return false;
    }
    return k.c.isConnected;
  };
  const draw = (scope) => { if (place(scope)) render(scope); };
  window.CC_MISSED = {
    people: () => compute(),
    ready: () => rowsOf('touch_all').length > 0,
    /* one line per flag for the day's list, each with who has to act */
    flags: (owner) => compute().flatMap((p) => p.flags.filter((f) => isFor(owner || '', p, f)).map((f) => ({ p, f, doer: doerOf(p, f) }))),
    /* Founder Network Today appends this node in its own draw (fn-today.js) */
    card: (scope, adds) => { if (scope === 'fn') view = { keep: null, head: [], cell: () => [], ...(adds || {}) }; const k = cardOf(scope); setTimeout(() => render(scope), 0); return k.c; },
    redraw: () => { memo.sig = null; Object.keys(cards).forEach(draw); },
  };
  const start = () => {
    dash.onData(() => draw('myday'), 'myday');
    dash.onData(() => draw('b2b'), 'today');
    dash.onData(() => { if (cards.fn) render('fn'); }, 'fn');
    document.addEventListener('cc-md-state', () => draw('myday'));
    document.addEventListener('cc-marks', () => { memo.sig = null; Object.keys(cards).forEach(draw); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

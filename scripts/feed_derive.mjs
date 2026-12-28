// Small lists worked out from the Chief of Staff feed at build time (Hemang, Dec 10, 2026), so the page does not have
// to download the 24 MB feed to know who is on the team calendars or who wrote last:
//   matchPeople  which Zoho Contact each person in the feed is. The bot's own link first; where it has none, an exact
//                email address of theirs that exactly one Contact carries, else an exact full name at the same company.
//                (Dec 10, 2026: the bot held one partner twice, and the calendar invite sat on the record with no link,
//                so his meeting showed nowhere.)
//   calAll       every meeting on a team calendar with someone from outside, one row per meeting however many mailboxes
//                hold a copy, with who is on it, whether it is an internal or a recurring call, and no join link.
//   touchAll     per person: the last worded message from them and the last that asks something back (each with which of
//                us it was written to), the last from our side, the last call or meeting held, the next one booked and
//                when it was arranged, and what our side promised them that the bot still shows open.
//   weekTally    per week: how many people each of us wrote to and heard from, and the whole team. Counts only.
//   mailSides    per Zoho Contact: real emails each way and the last of each. An answer to an invitation, an automatic
//                reply and a notice a system sent are none of them.
//   callSolo     person-days whose only recording is short and has one voice on it that is not the guest's: nobody
//                came, so the meeting did not take place (Hemang, Dec 17, 2026).
//   callDays     person-days with a recorded call of five minutes or more that the person was on, by this file's own
//                match, so a partner who joins from an address Zoho does not hold still has their recording.
//   calInPerson  person-days with a meeting on a team calendar whose title says it is in person.
//   mailDays     person-days on which our side sent that person a worded email.
//   feedTies     the bot's records this file tied to a Zoho Contact that the bot itself had not (by address, by name, or
//                a second copy): ids only, so the page can put someone's whole history together (artifact/ask-data.js).
// Pure functions, Node standard library only. Used by scripts/lock_site.mjs (the hourly build), scripts/meeting_briefs.mjs
// and scripts/missed_read.mjs; tests in tests/feed-derive.test.mjs on synthetic data.
import { createRequire } from 'node:module';
import { NOBODY } from './li_chat.mjs';
import { stripSignature } from './mail_words.mjs';
import { noContacts } from './scrub_rules.mjs';

/* whether a message asks anything back is one rule, the page's own (artifact/follow-rank.js) */
const { isAck, lineOf, mailboxReads, saysLater, toOther } = createRequire(import.meta.url)('../artifact/follow-rank.js');

export const OUR_REL = new Set(['internal', 'self']);
const DAY = 864e5;
const str = (v) => (v == null ? '' : String(v));
export const normName = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ').split(',')[0]
  .replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
export const normCo = (v) => normName(v).replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|technologies|technology|solutions|group|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
const EMAIL_RE = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
export const isEmail = (v) => EMAIL_RE.test(str(v).trim());
export const scrub = (t) => noContacts(t).replace(/\s+/g, ' ').trim();
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : str(v));
const CT_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
/* The Central-time day of a moment, as YYYY-MM-DD; null when it is not a time. */
export const ctDay = (iso) => { const t = typeof iso === 'number' ? iso : Date.parse(iso); return Number.isFinite(t) ? CT_DAY.format(new Date(t)) : null; };

/* Rows out of a fetched Zoho dataset, whatever wrapping it arrived in. */
export function rowsOf(answer) {
  if (Array.isArray(answer)) return answer;
  let a = answer;
  for (let i = 0; i < 3 && a && !Array.isArray(a); i += 1) a = a.data;
  return Array.isArray(a) ? a : [];
}

const IN_PERSON_RE = /\bin[\s-]person\b/i;
const NOT_IN_PERSON_RE = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
export const saysInPerson = (title) => IN_PERSON_RE.test(str(title)) && !NOT_IN_PERSON_RE.test(str(title));
const CANCEL_RE = /^\s*cancell?ed:\s*/i;
const INTERNAL_RE = /^\s*internal\b|\b(?:stand-?up|team sync|internal (?:call|meeting|review|sync))\b/i;
const titleKey = (t) => str(t).replace(CANCEL_RE, '').replace(/^\s*(?:fw|fwd|re):\s*/i, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* A name to show for someone the bot knows only by an address: "Dana Toll at northquay.com", never the address itself. The
   whole of the mailbox name, since the last name is what tells two people with one first name apart. */
export function showName(p) {
  const n = str(p && p.name).trim();
  if (!isEmail(n)) return n || 'Someone';
  const [local, domain] = n.split('@');
  const words = local.split('+')[0].split(/[._-]+/).map((w) => w.replace(/\d+/g, '')).filter(Boolean).slice(0, 3);
  return `${(words.length ? words : [local]).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} at ${domain}`;
}
export const emailsOf = (p) => {
  const out = new Set();
  for (const i of (p && p.ids) || []) if (Array.isArray(i) && i[0] === 'email' && isEmail(i[1])) out.add(str(i[1]).trim().toLowerCase());
  if (isEmail(p && p.name)) out.add(str(p.name).trim().toLowerCase());
  return [...out];
};

/* The bot can hold one person twice: once under their name, tied to their Zoho Contact, and once under an address a
   booking or an invite used, tied to nothing (or to a Lead). The second copy is the same person when it sits on a
   meeting with the first, the address is at that Contact's company (one of the Contact's own email domains, or a domain
   that reads as the company's name), and its mailbox name reads as theirs (mailboxReads in artifact/follow-rank.js).
   Never across companies, never for a free mailbox, never without a shared meeting. */
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail)\./i;
const alnum = (v) => str(v).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');
/* an email domain that spells the company's name, or part of it */
const namesFirm = (domain, co) => { const core = alnum(domain.split('.').slice(0, -1).join('.')); return core.length >= 4 && co.length >= 4 && (co.includes(core) || core.includes(co)); };
export function sameAsContact(address, h) {
  if (!h || !isEmail(address)) return false;
  const [local, domain] = str(address).trim().toLowerCase().split('@');
  if (FREE_MAIL.test(domain)) return false;
  if (!h.domains.has(domain) && !namesFirm(domain, h.co)) return false;
  return mailboxReads(local, h.name);
}

/* The addresses a Zoho Contact carries. Additional Email 1 and 2 are the layout's fields for someone's other work
   address (Dec 17, 2026: a partner who had changed employer joined from the new address, which Zoho held nowhere);
   Secondary Email exists in Zoho but is on no layout, so nothing can be saved to it. */
export const EMAIL_FIELDS = ['Email', 'Personal_Email', 'Additional_Email_1', 'Additional_Email_2', 'Secondary_Email'];
const tenDigits = (v) => { const d = str(v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const nameWords = (v) => normName(v).split(/[ '-]+/).filter((w) => w.length >= 3);
/* the words before the @, when they are a person's own and not an office's */
const boxOf = (e) => { const l = str(e).trim().toLowerCase().split('@')[0]; return l.length >= 6 && !/^(?:info|admin|office|contact|sales|support|hello|billing|accounts?|careers?|recruit\w*|jobs|team|success|service\w*|noreply|no-reply)\b/.test(l) ? l : ''; };
const workDomains = (p) => emailsOf(p).map((e) => e.split('@')[1]).filter((d) => d && !FREE_MAIL.test(d));
/* two email domains of one firm: their own words begin alike (acme.com and acme-na.com, acme.co and acmegroup.com) */
const firmWord = (d) => { const l = d.split('.').slice(0, -1); if (l.length > 1 && /^(?:co|com|net|org|ac)$/.test(l[l.length - 1])) l.pop(); return (l.pop() || '').split('-')[0]; };
const oneFirm = (a, b) => { const x = firmWord(a); const y = firmWord(b); return Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)); };
const workBoxes = (list) => list.map((e) => [boxOf(e), str(e).trim().toLowerCase().split('@')[1]]).filter(([l, d]) => l && d && !FREE_MAIL.test(d));
export function matchPeople(feed, contacts) {
  const byEmail = new Map(); const byName = new Map(); const byPhone = new Map(); const boxes = new Map(); const known = new Set(); const hint = new Map();
  const add = (m, k, id) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  for (const c of contacts || []) {
    const id = str(c.id); if (!id) continue;
    known.add(id);
    for (const f of EMAIL_FIELDS) if (isEmail(c[f])) add(byEmail, str(c[f]).trim().toLowerCase(), id);
    const name = normName(c.Full_Name || `${str(c.First_Name)} ${str(c.Last_Name)}`);
    if (name.split(' ').length >= 2) add(byName, name, { id, co: normCo(lookupName(c.Account_Name)) });
    for (const f of ['Phone', 'Mobile']) add(byPhone, tenDigits(c[f]), id);
    boxes.set(id, workBoxes(EMAIL_FIELDS.map((f) => c[f]).filter(isEmail)));
    hint.set(id, { name, co: alnum(normCo(lookupName(c.Account_Name))),
      domains: new Set(EMAIL_FIELDS.map((f) => (isEmail(c[f]) ? str(c[f]).trim().toLowerCase().split('@')[1] : '')).filter((d) => d && !FREE_MAIL.test(d))) });
  }
  const out = new Map();
  for (const p of (feed && feed.people) || []) {
    if (OUR_REL.has(p.rel)) continue;
    if (p.zoho_id) { out.set(p.id, { zid: str(p.zoho_id), by: 'bot' }); continue; }
    const hits = new Set();
    for (const e of emailsOf(p)) for (const id of byEmail.get(e) || []) hits.add(id);
    if (hits.size === 1) { out.set(p.id, { zid: [...hits][0], by: 'email' }); continue; }
    if (hits.size > 1 || isEmail(p.name)) continue;
    const co = normCo(p.org);
    const named = [...(byName.get(normName(p.name)) || [])].filter((x) => co && x.co && (x.co === co || x.co.includes(co) || co.includes(x.co)));
    if (named.length === 1) { out.set(p.id, { zid: named[0].id, by: 'name' }); continue; }
    /* The bot can hold someone twice, and the second record names no company (Dec 24, 2026: a message was written that said
       sorry for a silence to someone met the week before). Their own phone number with their first name says who it
       is, and so does their full name with the same words before the @ at another domain of the same firm. A name alone
       never does, nor a name with an address made of it: two people can both be first.last at two companies. */
    const rung = new Set((p.ids || []).filter((x) => Array.isArray(x) && /phone/i.test(str(x[0]))).flatMap((x) => [...(byPhone.get(tenDigits(x[1])) || [])])
      .filter((id) => { const [first] = nameWords((hint.get(id) || {}).name); return first && nameWords(p.name).includes(first); })); /* the first name: a family can share the last one and the phone */
    if (rung.size === 1) { out.set(p.id, { zid: [...rung][0], by: 'phone' }); continue; }
    const mine = workBoxes(emailsOf(p));
    const boxed = mine.length ? [...(byName.get(normName(p.name)) || [])].filter((x) => mine.some(([l, d]) => boxes.get(x.id).some(([k, at]) => k === l && oneFirm(at, d)))) : [];
    if (boxed.length === 1) out.set(p.id, { zid: boxed[0].id, by: 'address' });
  }
  /* and so does their full name at an email domain that is already theirs, on the contact or on a record tied above (one
     person can write from two mailboxes of one firm), or that spells the company Zoho has for them */
  const home = new Map([...hint].map(([id, h]) => [id, new Set(h.domains)]));
  for (const p of (feed && feed.people) || []) { const m = out.get(p.id); if (m && home.has(m.zid)) for (const d of workDomains(p)) home.get(m.zid).add(d); }
  for (const p of (feed && feed.people) || []) {
    if (out.has(p.id) || OUR_REL.has(p.rel) || isEmail(p.name)) continue;
    const at = workDomains(p);
    const homed = at.length ? [...(byName.get(normName(p.name)) || [])].filter((x) => at.some((d) => home.get(x.id).has(d) || namesFirm(d, hint.get(x.id).co))) : [];
    if (homed.length === 1) out.set(p.id, { zid: homed[0].id, by: 'domain' });
  }
  /* the second copy of someone already matched, found on a meeting they share (see sameAsContact) */
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const alias = new Map();
  for (const m of (feed && feed.meetings) || []) {
    const pids = (m.p || []).map((x) => (Array.isArray(x) ? x[0] : x));
    const zs = [...new Set(pids.map((pid) => out.get(pid)).filter(Boolean).map((x) => x.zid))].filter((z) => known.has(z));
    if (!zs.length) continue;
    for (const pid of pids) {
      if (out.has(pid)) continue;
      const p = person.get(pid);
      if (!p || OUR_REL.has(p.rel) || !isEmail(p.name)) continue;
      const hits = zs.filter((z) => sameAsContact(p.name, hint.get(z)));
      if (hits.length !== 1) continue;
      if (!alias.has(pid)) alias.set(pid, hits[0]); else if (alias.get(pid) !== hits[0]) alias.set(pid, null); /* two different people: neither */
    }
  }
  for (const [pid, zid] of alias) if (zid) out.set(pid, { zid, by: 'alias' });
  return out;
}

const personRow = (p, m) => ({ zid: m ? m.zid : null, by: m ? m.by : null, pid: p.id, name: showName(p), org: str(p.org).slice(0, 80) || null, rel: str(p.rel) || 'unknown', lead: Boolean(p.zoho_lead) && !m });

export function calAll(feed, match, nowMs, opts = {}) {
  const back = (opts.back ?? 3) * DAY; const ahead = (opts.ahead ?? 14) * DAY; const cap = opts.maxPeople ?? 8;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const meetings = ((feed && feed.meetings) || []).filter((m) => m && Number.isFinite(Date.parse(m.at)));
  /* a recurring call: the same title on three or more days within sixty days either side of now */
  const days = new Map();
  for (const m of meetings) {
    const t = Date.parse(m.at); if (Math.abs(t - nowMs) > 60 * DAY) continue;
    const k = titleKey(m.title); if (!k) continue;
    if (!days.has(k)) days.set(k, new Set());
    days.get(k).add(str(m.at).slice(0, 10));
  }
  const groups = new Map();
  for (const m of meetings) {
    const t = Date.parse(m.at);
    if (t < nowMs - back || t > nowMs + ahead) continue;
    /* copies of one meeting sit in several mailboxes, and Outlook renames a cancelled copy "Canceled: ..." */
    const k = `${titleKey(m.title)}|${Math.round(t / 60000)}`;
    let g = groups.get(k);
    if (!g) { g = { id: str(m.id), t, end: Date.parse(m.end) || null, title: str(m.title).replace(CANCEL_RE, ''), boxes: new Set(), live: false, pids: new Set() }; groups.set(k, g); }
    const box = str(m.box).split('@')[0].toLowerCase(); if (box) g.boxes.add(box);
    if (!(m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title)))) g.live = true;
    for (const x of m.p || []) { const pid = Array.isArray(x) ? x[0] : x; const p = person.get(pid); if (p && !OUR_REL.has(p.rel)) g.pids.add(pid); }
  }
  const rows = [];
  for (const g of groups.values()) {
    if (!g.live || !g.pids.size) continue;
    const seen = new Set(); const people = [];
    for (const pid of g.pids) {
      const r = personRow(person.get(pid), match.get(pid));
      const key = r.zid ? 'z:' + r.zid : 'p:' + pid;
      if (seen.has(key)) continue; /* the bot can hold one person twice */
      seen.add(key); people.push(r);
    }
    people.sort((a, b) => Number(Boolean(b.zid)) - Number(Boolean(a.zid)) || a.name.localeCompare(b.name));
    const linked = people.some((r) => r.zid);
    const k = titleKey(g.title);
    rows.push({ k: g.id, at: new Date(g.t).toISOString(), end: g.end ? new Date(g.end).toISOString() : null, cals: [...g.boxes].sort(),
      internal: INTERNAL_RE.test(g.title), series: Boolean(k && (days.get(k) || new Set()).size >= 3), mode: saysInPerson(g.title) ? 'in_person' : null,
      /* a meeting with no Zoho Contact on it goes out without its title: the calendars also hold personal events */
      title: linked ? scrub(g.title).slice(0, 80) : null, n: people.length, people: people.slice(0, cap) });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at));
  return rows;
}

const CH = { m365_mail: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn' };
const MAX_MET = 6;
/* mail a calendar sends about a meeting: one is on, or it is off */
const ARRANGED = /^\s*(?:accepted|tentative(?:ly accepted)?|(?:updated )?invitation|new time propos(?:ed|al))\s*:/i;
const CALLED_OFF = /^\s*(?:declined|cancell?ed(?: event)?|appointment cancell?ed)\b/i;

/* What one message of theirs wants from us, read from all of its words: 'yes' an answer, 'later' they will come back to it
   themselves, 'no' nothing (a thank-you, a wish, a file with no words). */
const askOf = (words, team) => (toOther(words, team) ? 'no' : saysLater(words) ? 'later' : isAck(words) ? 'no' : 'yes');

/* Which of us a message was written to (Hemang, Dec 27, 2026: a promise he made and a note that began with Shruti's name
   both stood on Mack's page, because rows went by who owns the contact in Zoho). An email or a LinkedIn message names its
   reader. A chat does not, so there it is whoever of us wrote in that chat last. Nobody when neither says. */
const readTo = (feed, ours, first) => {
  const chats = new Map();
  for (const it of (feed && feed.items) || []) {
    if (!it.ck || it.crowd) continue;
    const s = ((it.p || []).find((x) => x[1] === 'sender') || [])[0] || it.from; if (!s || !ours(s)) continue;
    const was = chats.get(it.ck); if (!was || str(it.at) > was.at) chats.set(it.ck, { at: str(it.at), name: first(s) });
  }
  return (it) => {
    const named = [...new Set((it.p || []).filter(([pid, role]) => role === 'to' && ours(pid)).map(([pid]) => first(pid)).filter(Boolean))];
    const c = named.length ? null : chats.get(it.ck); return named.length ? named.slice(0, 3) : c && c.name ? [c.name] : [];
  };
};

/* What got done, a week at a time (the same day: My day said what was left and never what was done): how many people each
   of us wrote to and heard from, and the team as a whole (`by` ''). People and not messages, counts and first names only.
   A week runs Monday to Sunday, Central time. */
export function weekTally(feed, match, nowMs, opts = {}) {
  const weeks = opts.weeks ?? 2;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  const first = (pid) => { const n = str((person.get(pid) || {}).name).trim(); return pid === NOBODY || isEmail(n) ? '' : n.split(' ')[0]; };
  const toOf = readTo(feed, ours, first); const meetTitles = meetTitleSet(feed);
  const monday = (day) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const from = new Date(Date.parse(monday(ctDay(nowMs)) + 'T12:00:00Z') - (weeks - 1) * 7 * DAY).toISOString().slice(0, 10);
  const out = new Map();
  const add = (week, by, what, pids) => {
    const k = week + '|' + by; if (!out.has(k)) out.set(k, { week, by, wrote: new Set(), back: new Set() });
    pids.forEach((pid) => { const m = match.get(pid); out.get(k)[what].add(m ? 'z:' + m.zid : pid); });
  };
  for (const it of (feed && feed.items) || []) {
    const t = Date.parse(it.at); if (!CH[it.src] || it.crowd || it.auto || !Number.isFinite(t) || t > nowMs || nowMs - t > (weeks * 7 + 1) * DAY) continue;
    const day = ctDay(t); if (day < from) continue;
    const parts = Array.isArray(it.p) ? it.p : []; const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const outside = [...new Set(parts.map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))]; if (!outside.length || outside.length > 3) continue;
    const text = str(it.text).trim(); const mail = it.src === 'm365_mail'; const week = monday(day);
    if (mail && (CALLED_OFF.test(str(it.title)) || ARRANGED.test(str(it.title)) || isNoticeMail(it.title, text, meetTitles))) continue; /* a calendar or a system wrote it */
    if (ours(sender)) { add(week, '', 'wrote', outside); const by = first(sender); if (by) add(week, by, 'wrote', outside); } else if (text) { add(week, '', 'back', [sender]); toOf(it).forEach((by) => { if (!by.endsWith('@')) add(week, by, 'back', [sender]); }); }
  }
  return [...out.values()].map((r) => ({ week: r.week, by: r.by, wrote: r.wrote.size, back: r.back.size })).sort((a, b) => a.week.localeCompare(b.week) || a.by.localeCompare(b.by));
}

export function touchAll(feed, match, nowMs, opts = {}) {
  const keep = (opts.days ?? 120) * DAY; const fresh = (opts.freshDays ?? 45) * DAY;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  /* a teammate's first name; a shared mailbox by its short name, never its address; nobody for a LinkedIn chat whose
     account is not known */
  const first = (pid) => { const n = str((person.get(pid) || {}).name).trim(); return pid === NOBODY ? '' : isEmail(n) ? n.split('@')[0] + '@' : n.split(' ')[0]; };
  const meetTitles = meetTitleSet(feed);
  const team = [...person.values()].filter((p) => OUR_REL.has(p.rel)).map((p) => str(p.name));
  const toOf = readTo(feed, ours, first);
  const S = new Map();
  const get = (pid) => {
    const p = person.get(pid); if (!p || OUR_REL.has(p.rel)) return null;
    const m = match.get(pid); const key = m ? 'z:' + m.zid : 'p:' + pid;
    let s = S.get(key);
    if (!s) { s = { key, ...personRow(p, m), in: null, ask: null, quiet: {}, out: null, inv: null, call: null, held: null, next: null, promises: [] }; S.set(key, s); }
    return s;
  };
  const itemById = new Map();
  for (const it of (feed && feed.items) || []) {
    itemById.set(it.id, it);
    const t = Date.parse(it.at); if (!Number.isFinite(t)) continue;
    const parts = Array.isArray(it.p) ? it.p : [];
    if (it.src === 'fireflies') {
      if (t > nowMs) continue;
      const guests = guestsOf(it, person);
      if (!guests.length || guests.length > MAX_MET) continue; /* a webinar is not a call with each guest */
      if (saidEmpty(it, guests, person) || ((callMinutes(it) || 0) < SOLO_MAX_MIN && oneVoiceOf(it, guests, person))) continue; /* nobody came */
      for (const pid of guests) { const s = get(pid); if (s && (!s.call || it.at > s.call)) s.call = it.at; }
      continue;
    }
    const ch = CH[it.src]; if (!ch || it.crowd) continue; /* a community group is not a conversation with each member */
    const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const outside = [...new Set(parts.filter(([pid]) => !ours(pid)).map((x) => x[0]))];
    if (outside.length > 3) continue; /* a group thread is not a message to each person on it */
    const mail = it.src === 'm365_mail'; const text = str(it.text).trim();
    /* an invitation, an acceptance or a booking notice, whoever's calendar sent it: when a meeting was arranged */
    const arranged = mail && !CALLED_OFF.test(str(it.title)) && (ARRANGED.test(str(it.title)) || (ours(sender) && isNoticeMail(it.title, text, meetTitles)));
    if (arranged) for (const pid of ours(sender) ? outside : [sender]) { const s = get(pid); if (s && (!s.inv || it.at > s.inv)) s.inv = it.at; }
    if (!ours(sender)) {
      if (!text || it.auto) continue; /* an acceptance or an attachment with no words is contact, nothing to answer */
      const s = get(sender); if (!s) continue;
      const words = mail ? stripSignature(text) : text;
      const v = askOf(words, team);
      const e = { at: it.at, ch, text: lineOf(scrub(words), 240), v }; const to = toOf(it); if (to.length) e.to = to;
      if (!s.in || e.at > s.in.at) s.in = e;
      if (v === 'no') { if (!s.quiet[ch] || e.at > s.quiet[ch]) s.quiet[ch] = e.at; } else if (!s.ask || e.at > s.ask.at) s.ask = e;
    } else {
      if (mail && (it.auto || CALLED_OFF.test(str(it.title)) || ARRANGED.test(str(it.title)) || isNoticeMail(it.title, text, meetTitles))) continue; /* a system wrote it in our name */
      for (const pid of outside) { const s = get(pid); if (s && (!s.out || it.at > s.out.at)) s.out = { at: it.at, ch, by: first(sender) }; }
    }
  }
  for (const m of (feed && feed.meetings) || []) {
    const t = Date.parse(m.at); if (!Number.isFinite(t)) continue;
    if (m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title))) continue;
    const pids = [...new Set((m.p || []).map((x) => (Array.isArray(x) ? x[0] : x)).filter((pid) => person.has(pid) && !ours(pid)))];
    if (!pids.length || pids.length > MAX_MET) continue; /* a party or a webinar is not a meeting with each guest */
    for (const pid of pids) {
      const s = get(pid); if (!s) continue;
      if (t > nowMs) { if (!s.next || m.at < s.next) s.next = m.at; } else if (!s.held || m.at > s.held) s.held = m.at;
    }
  }
  for (const c of (feed && feed.commitments) || []) {
    if (str(c.status) !== 'open' || !ours(c.owner)) continue;
    const t = Date.parse(c.at); if (!Number.isFinite(t) || nowMs - t > fresh) continue;
    const it = itemById.get(c.iid);
    const to = it ? [...new Set((it.p || []).map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))] : [];
    if (!to.length || to.length > 3) continue; /* a promise in a team chat is a task, not a follow-up owed to someone */
    for (const pid of to) { const s = get(pid); if (s) s.promises.push({ id: str(c.id), at: c.at, text: lineOf(scrub(c.text), 200), by: first(c.owner), ...(Date.parse(c.due) ? { due: ctDay(Date.parse(c.due)) } : {}) }); }
  }
  const rows = [];
  for (const s of S.values()) {
    const last = Math.max(Date.parse((s.in || {}).at) || 0, Date.parse((s.out || {}).at) || 0, Date.parse(s.call) || 0, Date.parse(s.held) || 0);
    const recent = Math.max(Date.parse((s.in || {}).at) || 0, Date.parse(s.call) || 0, Date.parse(s.held) || 0);
    if (s.ask && s.in && s.ask.at === s.in.at) s.ask = null; /* the newest message is the one that asks */
    if (s.zid ? (nowMs - last <= keep || s.next || s.promises.length) : (nowMs - recent <= fresh || s.promises.length)) rows.push(s);
  }
  rows.sort((a, b) => a.key.localeCompare(b.key));
  return rows;
}

/* ---------- a recording nobody else spoke on ----------
   Dec 16, 2026 Sales Engine call: a partner whose meeting had moved still showed as met, because the old invite was
   never cancelled and the recorder sat in the empty call for ten minutes. A recording counts as a held call by its
   length alone, so the transcript is read: when every line that names its speaker names the same one, that speaker is
   not the guest, and the call is under SOLO_MAX_MIN minutes, only our side was there. A day is given only when every
   recording with that person that day reads this way, so a second, real call the same day keeps it.
   Not judged: a transcript with no speaker labels, and a long one-voice recording (a call recorded in the room). */
export const SOLO_MAX_MIN = 15;
const SPEAKER_RE = /^(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–]\s*\d{1,2}:\d{2}(?::\d{2})?)?[\])]?\s*[-–]?\s*)?([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’ -]{0,38}?)\s*(?:[[(]\d{1,2}:\d{2}(?::\d{2})?[\])])?\s*:\s+(\S.*)$/;
export function speakersOf(text) {
  const lines = str(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const speakers = new Set(); let labeled = 0;
  for (const l of lines) {
    const m = SPEAKER_RE.exec(l);
    if (m && m[1].trim().split(/\s+/).length <= 4) { labeled += 1; speakers.add(normName(m[1])); }
  }
  return { lines: lines.length, labeled, speakers: [...speakers].filter(Boolean) };
}
const callMinutes = (it) => {
  const a = Date.parse(it.at); const b = Date.parse(it.end);
  if (Number.isFinite(a) && Number.isFinite(b) && b > a && b - a < 6 * 3600e3) return Math.round((b - a) / 60000);
  const words = str(it.text).split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.round(words / 140)) : null;
};
/* The people from outside on one recorded call, and whether the transcript has one voice on it that is not theirs. */
const guestsOf = (it, person) => [...new Set((Array.isArray(it.p) ? it.p : []).map((x) => x[0]).filter((pid) => person.has(pid) && !OUR_REL.has(person.get(pid).rel)))];
const oneVoiceOf = (it, guests, person) => {
  const sp = speakersOf(it.text);
  /* the guest's own name on the one label means they were there and our side was not: not this case */
  const guestWords = new Set(guests.flatMap((pid) => normName(showName(person.get(pid))).split(' ')).filter((w) => w.length >= 3));
  return sp.labeled >= 1 && sp.labeled / sp.lines >= 0.5 && sp.speakers.length === 1 && !sp.speakers[0].split(' ').some((w) => guestWords.has(w));
};
/* The bot's own summary of a recording says so plainly when nobody came: "he was a no-show", "never joined this meeting",
   "did not happen as planned", "Internal call: ...". Dec 23, 2026: two such calls ran half an hour, with our own people
   talking on the open line, so the one-voice rule passed them and a suggested message thanked a partner for joining. The
   summary is believed only when none of the voices named on the recording is the guest's, and an internal meeting that a
   guest was simply invited to (its title says so) is not this case. */
const NO_SHOW_RE = /\b(did ?n[o'’]?t (join|show|attend)|no[- ]show|was absent|were absent|never joined|could not join|couldn['’]t join|didn['’]t make it)\b/i;
const EMPTY_RE = /\b(?:did not|didn['’]t) (?:happen|take place)\b|^\s*(?:(?:this|it) was )?(?:an? )?internal (?:call|chat|prep|session|discussion|working session)\b/i;
const saidEmpty = (it, guests, person) => {
  const sum = str(it.sum); if (!sum) return false;
  if (!NO_SHOW_RE.test(sum) && !(EMPTY_RE.test(sum) && !INTERNAL_RE.test(str(it.title)))) return false;
  const guestWords = new Set(guests.flatMap((pid) => normName(showName(person.get(pid))).split(' ')).filter((w) => w.length >= 3));
  return !speakersOf(it.text).speakers.some((s) => s.split(' ').some((w) => guestWords.has(w)));
};
export function callSolo(feed, match, opts = {}) {
  const max = opts.maxMinutes ?? SOLO_MAX_MIN;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const days = new Map();
  for (const it of (feed && feed.items) || []) {
    if (it.src !== 'fireflies') continue;
    const day = ctDay(it.at); if (!day) continue;
    const guests = guestsOf(it, person);
    if (!guests.length) continue;
    const mins = callMinutes(it) || 0;
    const solo = (oneVoiceOf(it, guests, person) && mins > 0 && mins < max) || saidEmpty(it, guests, person);
    for (const pid of guests) {
      const m = match.get(pid); if (!m) continue;
      const k = `${m.zid}|${day}`;
      const d = days.get(k) || { zid: str(m.zid), day, n: 0, solo: 0, mins: 0, at: it.at };
      d.n += 1; if (solo) { d.solo += 1; d.mins = Math.max(d.mins, mins); }
      if (str(it.at) < str(d.at)) d.at = it.at;
      days.set(k, d);
    }
  }
  return [...days.values()].filter((d) => d.n > 0 && d.solo === d.n).map((d) => ({ zid: d.zid, day: d.day, at: d.at, mins: d.mins }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}

/* ---------- the days a call with someone was recorded ----------
   Dec 17, 2026 (Shruti: "first meeting is done with him it still appears here"): a Priority 1 partner's first call was
   recorded and still read as never met. The page's two lists of recordings (b2b_ff and ff_summaries) find a person by
   the email address on their Zoho record, and he joins from his new employer's address, which Zoho did not hold. This
   list uses matchPeople instead, which also knows the bot's own link, a name at the same company and the second copy
   of someone the bot holds twice. One row per person per Central-time day with a recording of CALL_MIN_HELD minutes or
   more that they were on. Left out, as the other two lists leave them out: a call with someone from an excluded
   company on it, one whose summary says the guest did not join, and a short one-voice recording (callSolo); and a call
   with more than `maxGuests` people from outside, which is a webinar, not a meeting with each of them. Being on the
   invite is what puts a person on a recording, so this is as strong as the other two lists and no stronger. Ids,
   days and minutes only. */
export const CALL_MIN_HELD = 5;
const CALL_EXCLUDED = ['asinpa.com'];
/* someone who belongs to an excluded company: every address the bot holds for them is at that domain */
const isExcluded = (p) => { const e = emailsOf(p); return e.length > 0 && e.every((a) => CALL_EXCLUDED.some((d) => a.endsWith('@' + d))); };
export function callDays(feed, match, nowMs, opts = {}) {
  const min = opts.minMinutes ?? CALL_MIN_HELD; const maxGuests = opts.maxGuests ?? 6;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const days = new Map();
  for (const it of (feed && feed.items) || []) {
    if (it.src !== 'fireflies') continue;
    const t = Date.parse(it.at); if (!Number.isFinite(t) || t > nowMs) continue;
    const pids = [...new Set((Array.isArray(it.p) ? it.p : []).map((x) => x[0]).filter((pid) => person.has(pid)))];
    if (pids.some((pid) => isExcluded(person.get(pid)))) continue;
    const guests = guestsOf(it, person);
    if (!guests.length || guests.length > maxGuests) continue;
    const mins = callMinutes(it);
    if (mins == null || mins < min) continue;
    if (saidEmpty(it, guests, person)) continue;
    if (mins < SOLO_MAX_MIN && oneVoiceOf(it, guests, person)) continue;
    const day = ctDay(t);
    for (const pid of guests) {
      const m = match.get(pid); if (!m) continue;
      const k = `${m.zid}|${day}`;
      const d = days.get(k) || { zid: str(m.zid), day, at: str(it.at), mins: 0 };
      if (str(it.at) < d.at) d.at = str(it.at);
      d.mins = Math.max(d.mins, mins);
      days.set(k, d);
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}

/* ---------- the days a meeting was held, for everyone in Zoho ----------
   Hemang, Dec 24, 2026: one answer to "who have we met" on every tab. The team calendars reached the page for B2B
   prospects only (b2b_cal), so the Founder Network, ICP and everyone else were counted from Zoho's own counter, and
   the same question read three ways. One row per Zoho contact per Central-time day with a team-calendar meeting that
   has passed: copies across mailboxes are one meeting, off only when every copy is cancelled; a meeting with more than
   `maxGuests` people from outside is an event, not a meeting with each of them; nobody from an excluded company. Ids,
   times and our own mailbox names only, never a title, a place or a link. */
export function meetDays(feed, match, nowMs, opts = {}) {
  const maxGuests = opts.maxGuests ?? MAX_MET;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const groups = new Map();
  for (const m of (feed && feed.meetings) || []) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t) || t > nowMs) continue;
    const k = `${titleKey(m.title)}|${Math.round(t / 60000)}`;
    let g = groups.get(k);
    if (!g) { g = { t, live: false, boxes: new Set(), pids: new Set() }; groups.set(k, g); }
    const box = str(m.box).split('@')[0].toLowerCase(); if (/^[a-z]+$/.test(box)) g.boxes.add(box);
    if (!(m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title)))) g.live = true;
    for (const x of m.p || []) { const pid = Array.isArray(x) ? x[0] : x; const p = person.get(pid); if (p && !OUR_REL.has(p.rel)) g.pids.add(pid); }
  }
  const days = new Map();
  for (const g of groups.values()) {
    if (!g.live || !g.pids.size) continue;
    if ([...g.pids].some((pid) => isExcluded(person.get(pid)))) continue;
    /* the bot can hold one person twice: guests are counted by who they are */
    const who = new Set([...g.pids].map((pid) => { const m = match.get(pid); return m ? 'z:' + m.zid : 'p:' + pid; }));
    if (who.size > maxGuests) continue;
    const day = ctDay(g.t);
    for (const key of who) {
      if (!key.startsWith('z:')) continue;
      const zid = key.slice(2); const k = zid + '|' + day;
      const d = days.get(k) || { zid, day, at: new Date(g.t).toISOString(), cals: new Set() };
      if (new Date(g.t).toISOString() < d.at) d.at = new Date(g.t).toISOString();
      g.boxes.forEach((b) => d.cals.add(b));
      days.set(k, d);
    }
  }
  return [...days.values()].map((d) => ({ zid: d.zid, day: d.day, at: d.at, cals: [...d.cals].sort().join(',') })).sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}

/* ---------- in person, by the meeting's own title ----------
   Outlook puts a Teams link on every invite, so a link says nothing about where people met (Dec 14, 2026: a meeting
   titled "In Person ..." counted as online; one teammate did join it from Teams). The title is the team's own word for
   it. Copies of one meeting across mailboxes are one meeting, cancelled only when every copy is. Ids and days only. */
export function calInPerson(feed, match) {
  const groups = new Map();
  for (const m of (feed && feed.meetings) || []) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t)) continue;
    const k = `${titleKey(m.title)}|${Math.round(t / 60000)}`;
    let g = groups.get(k);
    if (!g) { g = { t, title: str(m.title).replace(CANCEL_RE, ''), live: false, pids: new Set() }; groups.set(k, g); }
    if (!(m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title)))) g.live = true;
    for (const x of m.p || []) g.pids.add(Array.isArray(x) ? x[0] : x);
  }
  const out = new Map();
  for (const g of groups.values()) {
    if (!g.live || !saysInPerson(g.title)) continue;
    const day = ctDay(g.t);
    for (const pid of g.pids) { const m = match.get(pid); if (m) out.set(`${m.zid}|${day}`, { zid: str(m.zid), day }); }
  }
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}

/* ---------- the days we emailed someone ----------
   Hemang, Dec 17, 2026: an email our side sends a partner is a follow-up like a LinkedIn or WhatsApp message, and the
   page had no dated list of them. One row per person per Central-time day our side sent them an email with words in
   it, with how many and whose mailbox wrote the last one. A thread with more than three outside people is a mailing,
   not a message to each of them; an invite, an acceptance or a booking notice is not a message. Ids, days,
   counts and a teammate's first name or a shared mailbox's short name; never a subject, an address or the words. */
const INVITE_RE = /\b(?:join the meeting now|microsoft teams meeting|meeting id:|join zoom meeting|join with google meet)\b|^\s*to join the meeting on google meet\b/i;
/* Mail a system sent in our name is not a message one of us wrote. Measured on the live feed, Dec 17, 2026: of 422
   emails from our side to Zoho contacts in 120 days, 152 were a booking service's notices ("30-Min Meeting with …",
   body "Customer Info …") and 22 were calendar invites, which arrive as mail under the meeting's own title with
   the place or the call's separator line as their text. A reply under such a title ("Re: …") is a person writing. */
const AUTO_TITLE = /^\s*(?:\d+\s*-?\s*min(?:ute)?s?\b|reminder\s*:|invoice\s*-|your appointment\b)/i;
const AUTO_TEXT = /^(?:customer info\b|_{8,})/i;
const CAL_REPLY = /^\s*(?:canceled|cancelled|accepted|declined|tentative(?:ly accepted)?|updated|new time proposed)\s*:\s*/i;
const mailTitle = (t) => str(t).replace(CAL_REPLY, '').replace(/\s+/g, ' ').trim().toLowerCase();
/* The titles of the meetings on the team calendars, as an invite's mail carries them; and whether one piece of mail
   from our side is such a notice and not a message a person wrote. Shared with the drafts job (scripts/fn_drafts.mjs),
   which must not learn a teammate's voice from a booking service. */
export const meetTitleSet = (feed) => new Set(((feed && feed.meetings) || []).map((m) => mailTitle(m.title)).filter(Boolean));
/* The same without the words: a file our side sent with nothing written is still something we sent them. */
/* A reply or a forward is a person's own, even when all it carries is a call link pasted under the thread. */
const PERSON_TITLE = /^\s*(?:re|fwd?)\s*:/i;
export function isNoticeMail(title, text, meetTitles) {
  const body = str(text).trim(); const t = str(title);
  if (PERSON_TITLE.test(t)) return false;
  return INVITE_RE.test(body) || AUTO_TEXT.test(body) || AUTO_TITLE.test(t) || Boolean(t && meetTitles && meetTitles.has(mailTitle(t)));
}
export const isAutoMail = (title, text, meetTitles) => !str(text).trim() || isNoticeMail(title, text, meetTitles);
/* ---------- real emails each way ----------
   Dec 23, 2026: the laptop feed counts every mail a person's address sends as an email from them, so an accepted invitation
   read as a message waiting on our reply, although the Email card has always said that meeting responses and automatic
   replies do not count. Counted here from the bot's history once it has been tidied (scripts/feed_tidy.mjs): theirs are
   mails with words of their own, ours are mails a person sent, a file with nothing written included. Every team mailbox a
   mail reached holds a copy, so the same words (or, with none, the same subject) from the same sender on the same day are
   one. `only` is the set of Zoho Contacts to count. Ids, days, counts and our own mailbox's short name only. */
export function mailSides(feed, match, nowMs, only = null) {
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  const boxOf = (pid) => (/^[a-z]+/.exec(normName(str((person.get(pid) || {}).name).split('@')[0])) || [])[0] || null;
  const meetTitles = meetTitleSet(feed);
  const out = new Map(); const weeks = new Map();
  const get = (zid) => { if (!out.has(zid)) out.set(zid, { zid, n_in: 0, n_out: 0, last_in: null, last_out: null, last_out_by: null, seen: new Set() }); return out.get(zid); };
  const week = (iso) => { const d = new Date(ctDay(iso) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  for (const it of (feed && feed.items) || []) {
    if (it.src !== 'm365_mail') continue;
    const t = Date.parse(it.at); if (!Number.isFinite(t) || t > nowMs) continue;
    const parts = Array.isArray(it.p) ? it.p : [];
    const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const mine = ours(sender); const text = str(it.text).trim();
    const to = [...new Set(parts.map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))];
    const zids = [...new Set((mine ? to : [sender]).map((pid) => match.get(pid)).filter(Boolean).map((m) => str(m.zid)))].filter((z) => !only || only.has(z));
    for (const zid of zids) {
      const s = get(zid); /* someone whose every mail is a notice stands here with nothing counted */
      const real = mine ? !it.auto && !CALLED_OFF.test(str(it.title)) && !ARRANGED.test(str(it.title)) && !isNoticeMail(it.title, text, meetTitles) : Boolean(text) && !it.auto;
      if (!real) continue;
      const copy = `${sender}|${ctDay(t)}|${(text || 'title:' + str(it.title)).slice(0, 160).replace(/\s+/g, ' ').toLowerCase()}`;
      const w = week(it.at); if (!weeks.has(w)) weeks.set(w, { week: w, sent: new Set(), received: new Set(), people: new Set() });
      if (mine) { weeks.get(w).sent.add(copy); weeks.get(w).people.add(zid); } else weeks.get(w).received.add(copy);
      if (!s.seen.has(copy)) { s.seen.add(copy); if (mine) s.n_out += 1; else s.n_in += 1; }
      const at = `${new Date(t).toISOString().slice(0, 19)}Z`;
      if (mine) { if (!s.last_out || at > s.last_out) { s.last_out = at; s.last_out_by = boxOf(sender); } } else if (!s.last_in || at > s.last_in) s.last_in = at;
    }
  }
  return { people: new Map([...out].map(([zid, { seen, ...r }]) => [zid, r])), weeks: new Map([...weeks].map(([w, x]) => [w, { week: w, sent: x.sent.size, received: x.received.size, people: x.people }])) };
}

/* The feed's own two email lists with those counts put in. Someone the bot's history holds no mail with keeps their row. */
export function correctMail(rows, weekRows, sides) {
  let changed = 0;
  const people = (rows || []).map((r) => {
    const s = sides.people.get(str(r.Zoho_Id)); if (!s) return r;
    const n = { ...r, n_in: s.n_in, n_out: s.n_out, last_in: s.last_in, last_out: s.last_out, last_out_by: s.last_out ? s.last_out_by || r.last_out_by || null : null };
    if (n.last_in !== r.last_in || n.last_out !== r.last_out) changed += 1;
    return n;
  });
  const weeks = (weekRows || []).map((r) => { const s = sides.weeks.get(str(r.week)); return { ...r, sent: s ? s.sent : 0, received: s ? s.received : 0, people_sent: s ? s.people.size : 0, _people: s ? [...s.people] : [] }; });
  return { rows: people, weeks, changed };
}

export function mailDays(feed, match, nowMs, opts = {}) {
  const keep = (opts.days ?? 120) * DAY;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  /* A teammate's first name; a shared mailbox the bot knows only by its address reads as that mailbox ("info@"),
     never the whole address. */
  const senderName = (pid) => { const n = str((person.get(pid) || {}).name).trim(); return isEmail(n) ? n.split('@')[0] + '@' : n.split(' ')[0] || null; };
  const meetTitles = meetTitleSet(feed);
  const out = new Map();
  for (const it of (feed && feed.items) || []) {
    if (it.src !== 'm365_mail') continue;
    const t = Date.parse(it.at); if (!Number.isFinite(t) || t > nowMs || nowMs - t > keep) continue;
    const parts = Array.isArray(it.p) ? it.p : [];
    const sender = (parts.find((x) => x[1] === 'sender' || x[1] === 'from') || [])[0] || it.from || null;
    if (!sender || !ours(sender)) continue;
    const text = str(it.text).trim();
    if (isAutoMail(it.title, text, meetTitles)) continue;
    const outside = [...new Set(parts.map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))];
    if (!outside.length || outside.length > 3) continue;
    const day = ctDay(t);
    const copy = sender + '|' + text.slice(0, 160).replace(/\s+/g, ' ').toLowerCase();
    for (const pid of outside) {
      const m = match.get(pid); if (!m) continue;
      const k = `${m.zid}|${day}`;
      const d = out.get(k) || { zid: str(m.zid), day, n: 0, by: null, at: '', seen: new Set() };
      /* The feed holds one copy of a message per team mailbox it reached (the sender's own and each teammate on
         copy), so the same words from the same sender on the same day are one email. */
      if (!d.seen.has(copy)) { d.seen.add(copy); d.n += 1; }
      if (str(it.at) > d.at) { d.at = str(it.at); d.by = senderName(sender); }
      out.set(k, d);
    }
  }
  return [...out.values()].map((d) => ({ zid: d.zid, day: d.day, n: d.n, by: d.by })).sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}

/* Everything the build adds to the locked data from the feed. */
export const feedTies = (match) => [...match].filter(([, m]) => m.by !== 'bot').map(([p, m]) => ({ p, z: m.zid }));

export function deriveAll(feed, contacts, nowMs) {
  const match = matchPeople(feed, contacts);
  return { match, feed_ties: feedTies(match), cal_all: calAll(feed, match, nowMs), touch_all: touchAll(feed, match, nowMs),
    call_solo: callSolo(feed, match), call_days: callDays(feed, match, nowMs), meet_days: meetDays(feed, match, nowMs), cal_inperson: calInPerson(feed, match), mail_days: mailDays(feed, match, nowMs), week_done: weekTally(feed, match, nowMs), matched: [...match.values()].reduce((o, m) => { o[m.by] = (o[m.by] || 0) + 1; return o; }, {}) };
}

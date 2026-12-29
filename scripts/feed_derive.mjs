// Small lists worked out from the Chief of Staff feed at build time (Hemang, Dec 10, 2026), so the page does not have
// to download the 24 MB feed to know who is on the team calendars or who wrote last:
//   touchAll     per person: the last worded message from them and the last that asks something back (each with which of
//                us it was written to), the last from our side, the last call or meeting held, the next one booked and
//                when it was arranged, and what our side promised them that the bot still shows open.
//   weekTally    per week: how many people each of us wrote to and heard from, and the whole team. Counts only.
//   mailSides    per Zoho Contact: real emails each way and the last of each. An answer to an invitation, an automatic
//                reply and a notice a system sent are none of them.
//   callSolo     person-days whose only recording is one nobody from outside joined (Hemang, Dec 17, 2026), and
//   callDays     person-days with a recorded call that was held, both for the job that writes suggested messages; what
//                makes a call either is integration/kinds/call.mjs.
//   mailDays     person-days on which our side sent that person a worded email.
//   feedTies     the bot's records this file tied to a Zoho Contact that the bot itself had not (by address, by name, or
//                a second copy): ids only, so the page can put someone's whole history together (artifact/ask-data.js).
// Who somebody is comes from integration/match.mjs, and the meetings, from every app, from integration/meetings.mjs.
// Pure functions, Node standard library only. Used by scripts/lock_site.mjs (the hourly build) and the daily jobs; tests in
// tests/feed-derive.test.mjs on synthetic data.
import { createRequire } from 'node:module';
import { DAY, ctDay, scrub, str } from '../integration/common.mjs';
import { NOBODY } from '../integration/connectors/linkedin.mjs';
import { readCall } from '../integration/kinds/call.mjs';
import { MAX_GUESTS, isOff } from '../integration/kinds/meeting.mjs';
import { OUR_REL, isEmail, matchPeople, normName, personRow } from '../integration/match.mjs';
import { stripSignature } from './mail_words.mjs';

const require = createRequire(import.meta.url);
const A = require('../artifact/apps.js');
/* whether a message asks anything back is one rule, the page's own (artifact/follow-rank.js) */
const { isAck, lineOf, saysLater, toOther } = require('../artifact/follow-rank.js');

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
    const t = Date.parse(it.at); if (!A.withThem(it) || it.crowd || it.auto || !Number.isFinite(t) || t > nowMs || nowMs - t > (weeks * 7 + 1) * DAY) continue;
    const day = ctDay(t); if (day < from) continue;
    const parts = Array.isArray(it.p) ? it.p : []; const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const outside = [...new Set(parts.map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))]; if (!outside.length || outside.length > 3) continue;
    const text = str(it.text).trim(); const mail = A.email(it); const week = monday(day);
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
    if (A.call(it)) {
      if (t > nowMs) continue;
      const c = readCall(it, person);
      if (!c.guests.length || c.guests.length > MAX_GUESTS || c.empty) continue; /* a webinar is not a call with each guest; nobody came */
      for (const pid of c.guests) { const s = get(pid); if (s && (!s.call || it.at > s.call)) s.call = it.at; }
      continue;
    }
    if (!A.withThem(it) || it.crowd) continue; /* a community group is not a conversation with each member */
    const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const outside = [...new Set(parts.filter(([pid]) => !ours(pid)).map((x) => x[0]))];
    if (outside.length > 3) continue; /* a group thread is not a message to each person on it */
    const ch = A.say(it); const mail = A.email(it); const text = str(it.text).trim();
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
    if (isOff(m)) continue;
    const pids = [...new Set((m.p || []).map((x) => (Array.isArray(x) ? x[0] : x)).filter((pid) => person.has(pid) && !ours(pid)))];
    if (!pids.length || pids.length > MAX_GUESTS) continue; /* a party or a webinar is not a meeting with each guest */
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

/* ---------- recorded calls, by person and Central-time day, for the job that writes suggested messages ----------
   `callSolo`: a day whose every recording with somebody is one that nobody from outside joined, so a second, real call the
   same day keeps it. `callDays`: a day with a call that was held. Ids, days and minutes only. The page has the same facts,
   beside what the calendars and Zoho say, from integration/meetings.mjs. */
function callsBy(feed, match, nowMs) {
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p])); const days = new Map();
  for (const it of (feed && feed.items) || []) {
    const t = Date.parse(it.at); if (!A.call(it) || !Number.isFinite(t) || t > nowMs) continue;
    const c = readCall(it, person); const day = ctDay(t);
    for (const pid of c.guests) {
      const m = match.get(pid); if (!m) continue;
      const k = `${m.zid}|${day}`; if (!days.has(k)) days.set(k, { zid: str(m.zid), day, calls: [] });
      days.get(k).calls.push({ ...c, at: str(it.at) });
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day) || a.zid.localeCompare(b.zid));
}
const span = (d, calls) => ({ zid: d.zid, day: d.day, at: calls.reduce((m, c) => (c.at < m ? c.at : m), calls[0].at), mins: Math.max(...calls.map((c) => c.mins || 0)) });
export const callSolo = (feed, match) => callsBy(feed, match, Infinity).filter((d) => d.calls.every((c) => c.solo)).map((d) => span(d, d.calls));
export const callDays = (feed, match, nowMs) => callsBy(feed, match, nowMs).map((d) => ({ ...d, calls: d.calls.filter((c) => c.held) })).filter((d) => d.calls.length).map((d) => span(d, d.calls));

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
   replies do not count. Counted here from the bot's history once it has been tidied (integration/kinds.mjs): theirs are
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
    if (!A.email(it)) continue;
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
    if (!A.email(it)) continue;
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

export function deriveAll(feed, contacts, nowMs, match = matchPeople(feed, contacts)) {
  const matched = {};
  for (const m of match.values()) matched[m.by] = (matched[m.by] || 0) + 1;
  return { match, matched, feed_ties: feedTies(match), touch_all: touchAll(feed, match, nowMs), mail_days: mailDays(feed, match, nowMs), week_done: weekTally(feed, match, nowMs) };
}

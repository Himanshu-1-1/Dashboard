// Where we talk with each person, and how much of it there is on each platform (Hemang, Dec 30, 2026: "the source of
// communication, like in which platform we are recently communicated, and it should be the amount of communication done in
// that platform ... so we can figure it out where we have to reach out to them for each contacts").
//
// One row a Zoho Contact somebody of ours has written with, for every tab to read:
//
//   { id, ways: [{ k, n, in, on, by, heard }], notes: { <note id>: k } }
//     k      the platform: 'email' whichever mailbox, a chat app by its own key ('linkedin', 'whatsapp'), 'text' for a phone
//            text, 'chat' for a chat in the notes that names no app and is in none of the apps we read
//     n, in  how many messages there are, and how many of them are theirs (left out when that is not known)
//     on, by the Central-time day of the last one, and who wrote it: 'them' or 'us'
//     heard  the day of their last one, when the last one is ours
//     notes  the platform of a conversation note that does not say it itself
//   The platform of the newest message stands first. Ids, days and counts only, never a word or a name.
//
// Each platform is counted from the best record of it there is, and nothing twice:
//   email     the bot's history, by the count the Email card uses (mailSides): no invitation, no notice, one copy a mail
//   chat apps the bot's history, a message at a time; a community group is a conversation with nobody in particular
//   LinkedIn  the exports count every message up to their day, and the history what came after
//   WhatsApp  also the bot's notes of a chat, where the history has less
//   notes     a chat somebody copied into Zoho adds to a platform only when nothing else has that day
// No source of ours reads phone texts. They reach us as screenshots of a chat, and a screenshot seldom names its app, so
// the note's own words, the same messages in the history and the platform used that day are asked, in that order. What none
// of them can tell is 'chat', most often a text, since email, WhatsApp and LinkedIn are read in full.
//
// Pure functions, Node standard library only; tests/talk-ways.test.mjs on made-up people.
import { createRequire } from 'node:module';
import { ctDay, str } from '../integration/common.mjs';
import { OUR_REL, normName } from '../integration/match.mjs';
import { mailSides } from './feed_derive.mjs';

const require = createRequire(import.meta.url);
const A = require('../artifact/apps.js');
const NOTES = require('../artifact/notes-engine.js');
const { crowdThread } = require('../artifact/follow-rank.js');

const GROUP = 3; /* one of our messages to more people from outside than this is not a message to each */
const KEY = { LinkedIn: 'linkedin', WhatsApp: 'whatsapp', 'Text message': 'text' }; /* what a note calls its app */
const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
const dayOf = (v) => (/^\d{4}-\d\d-\d\d$/.test(str(v)) ? str(v) : ctDay(v));
const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
const near = (days, day) => [-1, 0, 1].some((d) => days.has(new Date(Date.parse(`${day}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10)));
const words = (v) => str(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const slugOf = (url) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i.exec(str(url)); if (!m) return ''; try { return decodeURIComponent(m[1]).toLowerCase(); } catch { return m[1].toLowerCase(); } };

/* The platform a note says it was on, in its own words: '' when it names none, or more than one. */
const SAID = [
  ['text', /\btext(?:ed|ing)\b|\btext messag|\b(?:by|via|over|on) (?:text|sms|rcs|imessage)\b|\b(?:sms|imessage)\b|\b(?:liked|loved|emphasi[sz]ed|laughed at|disliked|questioned)\s+[“"]/i],
  ['whatsapp', /\bwhats\s?app\b/i],
  ['linkedin', /\b(?:on|via|over|through|by|in) linked\s?in\b|\blinked\s?in (?:messag|dm\b|inmail|chat|thread|conversation|reply|request)/i],
  ['email', /\be-?mailed\b|\b(?:by|via|over|through) e-?mail\b|\b(?:sent|sends|wrote|replied|answered|forwarded|received|got)\b[^.]{0,60}\b(?:an|the|our|his|her|their|a \w+) (?:\w+ ){0,2}e-?mail\b(?! address)/i],
];
export function saidOn(text) {
  const hit = SAID.filter(([, re]) => re.test(str(text))).map(([k]) => k);
  return hit.length === 1 ? hit[0] : '';
}
/* A note of a call, a meeting or a paper signed is no message, whatever verb it opens with. */
const NO_CHAT = /\b(?:held|had|did) (?:a|an|the|our|another)\b[^.]{0,50}\b(?:call|meeting)\b|\bvideo call with\b|^(?:we|our side|mack|shruti|hemang|himanshu)\b[^.]{0,20}\bmet (?:with|in person|for)\b|^partner record\b/i;

export function talkWays({ feed = null, match = new Map(), contacts = [], notes = [], threads = [], liDm = [], twoway = [], network = [], outlook = [], nowMs = Date.now() } = {}) {
  const today = ctDay(nowMs); const known = new Set(contacts.map((c) => str(c.id))); const first = new Map(contacts.map((c) => [str(c.id), normName(c.Full_Name).split(' ')[0]]));
  const people = new Map(); /* contact -> platform -> { in, out, theirs, ours, days } */
  const way = (z, k) => {
    if (!people.has(z)) people.set(z, new Map());
    const w = people.get(z); if (!w.has(k)) w.set(k, { in: 0, out: 0, theirs: '', ours: '', theirsAt: 0, oursAt: 0, days: new Set() });
    return w.get(k);
  };
  /* `n` messages from one side, the last of them on `day`; `at` tells two of one day apart */
  const put = (z, k, side, day, n = 1, at = 0) => {
    if (!z || (known.size && !known.has(z)) || !day || day > today || !(n > 0)) return;
    const w = way(z, k); const end = side === 'in' ? 'theirs' : 'ours';
    w[side] += n; w.days.add(day);
    if (day > w[end]) { w[end] = day; w[`${end}At`] = at || 0; } else if (day === w[end]) w[`${end}At`] = Math.max(w[`${end}At`], at || 0);
  };

  /* ---------- the bot's history ---------- */
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p])); const items = (feed && feed.items) || [];
  const ours = (pid) => OUR_REL.has((person.get(pid) || {}).rel);
  const partsOf = (it) => (Array.isArray(it.p) ? it.p : []); const senderOf = (it) => (partsOf(it).find((x) => x[1] === 'sender') || [])[0] || '';
  const said = (it) => A.wrote(it) && A.withThem(it) && !it.crowd && !it.auto;
  const wrote = new Map(); /* contact -> what was said with them, for a note that does not name its app */
  const need = new Set(); const read = []; const filed = new Set();
  for (const row of notes) {
    let n = null;
    try { const r = { ...row, Parent_Id_id: str(row.Parent_Id_id) || idOf(row.Parent_Id) }; if (NOTES.isBotNote(r)) n = NOTES.parseNote(r); } catch { n = null; /* a note that cannot be read counts for nothing */ }
    if (!n || !n.contactId || !n.on || !['sent', 'first', 'followup', 'theirs'].includes(n.kind)) continue;
    const once = `${n.contactId}|${words(n.text)}`; if (filed.has(once)) continue; filed.add(once); /* one waiting for approval can be in Zoho by now */
    read.push(n); if (!n.app) need.add(n.contactId);
  }
  const boxes = new Map(); /* LinkedIn, by contact and by whose account: what the history has, a day at a time */
  const seen = new Set();
  /* what passed between us and other people; `us` says who speaks for us, `zidOf` which contact somebody else is */
  const hear = (list, us, zidOf) => {
    for (const it of list) {
      if (!said(it)) continue;
      const t = Date.parse(it.at); const sender = senderOf(it); if (!sender || !Number.isFinite(t) || t > nowMs) continue;
      const mine = us(sender); const others = mine ? [...new Set(partsOf(it).map((x) => x[0]).filter((pid) => !us(pid)))] : [sender];
      const to = [...new Set(others.map(zidOf).filter(Boolean))]; if (!to.length) continue;
      const mail = A.email(it); const k = mail ? 'email' : it.src; const day = ctDay(t);
      for (const z of to) if (need.has(z)) { if (!wrote.has(z)) wrote.set(z, []); wrote.get(z).push({ k, day, said: words(it.text) }); }
      if (mail || (mine && others.length > GROUP)) continue; /* emails are counted below */
      const copy = `${sender}|${to.join()}|${str(it.at).slice(0, 16)}|${str(it.text).slice(0, 80)}`; if (seen.has(copy)) continue; seen.add(copy); /* two of our phones can hold one group */
      if (k !== 'linkedin') { for (const z of to) put(z, k, mine ? 'out' : 'in', day, 1, t); continue; }
      const box = normName((person.get(mine ? sender : (partsOf(it).find(([pid]) => us(pid)) || [])[0]) || {}).name).split(' ')[0];
      for (const z of to) { const key = `${z}|${box}`; if (!boxes.has(key)) boxes.set(key, []); boxes.get(key).push({ side: mine ? 'out' : 'in', day, t }); }
    }
  };
  const mails = (view, tie) => {
    for (const [z, m] of mailSides(view, tie, nowMs, known.size ? known : null).people) {
      put(z, 'email', 'in', m.last_in && ctDay(m.last_in), m.n_in, Date.parse(m.last_in)); put(z, 'email', 'out', m.last_out && ctDay(m.last_out), m.n_out, Date.parse(m.last_out));
    }
  };
  if (feed) {
    hear(items, ours, (pid) => str((match.get(pid) || {}).zid)); mails(feed, match);
    /* Some of our own people are contacts too: an employee, an advisor, a partner who works with us. What they tell a client
       they say for us, and it counts as ours with that client. With them we talk in the emails one of us and they are both on,
       in the chats among us alone, and in every chat message of theirs that reached one of our phones: a group chat names its
       writer and seldom the rest. */
    const mates = new Map((feed.people || []).filter((p) => OUR_REL.has(p.rel) && p.zoho_id && known.has(str(p.zoho_id))).map((p) => [p.id, { zid: str(p.zoho_id) }]));
    const us = (pid) => ours(pid) && !mates.has(pid); const mate = (pid) => mates.has(pid);
    const among = !mates.size ? [] : items.filter((it) => {
      if (!said(it)) return false; const from = senderOf(it); const on = [...new Set(partsOf(it).map((x) => x[0]))];
      if (A.email(it)) return mate(from) ? on.some(us) : us(from) && on.some(mate);
      return mate(from) ? it.dir !== 'outbound' : us(from) && on.length <= GROUP + 1 && on.every(ours) && on.some(mate);
    });
    if (among.length) {
      hear(among, us, (pid) => (mates.get(pid) || {}).zid || '');
      mails({ ...feed, people: feed.people.map((p) => (mate(p.id) ? { ...p, rel: 'contact' } : p)), items: among }, mates);
    }
    for (const [z, list] of wrote) { const w = people.get(z) && people.get(z).get('email'); if (w) for (const x of list) if (x.k === 'email') w.days.add(x.day); }
  }

  /* ---------- the LinkedIn exports: every message up to their day ---------- */
  const bySlug = new Map(); for (const c of contacts) { const s = slugOf(c.LinkedIn); if (s) { if (!bySlug.has(s)) bySlug.set(s, []); bySlug.get(s).push(str(c.id)); } }
  const taken = new Map(); /* contact and account -> the fullest count an export gives */
  const through = {}; const upTo = (box, v) => { const d = dayOf(v); if (d) through[box] = later(through[box], d); };
  const take = (z, box, r) => {
    const key = `${z}|${box}`; const was = taken.get(key) || { in: 0, out: 0, theirs: '', ours: '' };
    taken.set(key, { in: Math.max(was.in, Number(r.in) || 0), out: Math.max(was.out, Number(r.out) || 0), theirs: later(was.theirs, dayOf(r.last_in) || ''), ours: later(was.ours, dayOf(r.last_out) || '') });
  };
  for (const r of liDm) { upTo('mack', r.as_of); take(str(r.contact_id), 'mack', { in: r.theirs, out: r.ours, last_in: r.last_in, last_out: r.last_out }); }
  for (const r of twoway) {
    if (r.kind === 'export') { upTo(str(r.who), r.as_of); continue; }
    if (r.kind === 'twoway') for (const z of bySlug.get(str(r.slug).toLowerCase()) || []) take(z, str(r.who), { in: r.n_in, out: r.n_out, last_in: r.last_in, last_out: r.last_out });
  }
  for (const r of network) {
    let dm = r && r.dm; if (typeof dm === 'string') { try { dm = JSON.parse(dm); } catch { dm = null; } }
    if (!dm) continue; upTo('shruti', r.export_date);
    for (const z of bySlug.get(slugOf(r.url)) || []) take(z, 'shruti', { in: dm.n_in, out: dm.n_out, last_in: dm.last_in, last_out: dm.last_out });
  }
  const exported = new Set([...taken].filter(([, x]) => x.in + x.out > 0).map(([key]) => key.split('|')[0]));
  for (const key of new Set([...boxes.keys(), ...taken.keys()])) {
    const [z, box] = key.split('|'); const x = taken.get(key); const list = boxes.get(key) || [];
    for (const side of ['in', 'out']) {
      const all = list.filter((m) => m.side === side); const since = x && through[box] ? all.filter((m) => m.day > through[box]) : [];
      const n = Math.max(all.length, (x ? x[side] : 0) + since.length); if (!n) continue;
      const last = all.reduce((m, y) => (!m || y.t > m.t ? y : m), null); const told = x ? (side === 'in' ? x.theirs : x.ours) : '';
      put(z, 'linkedin', side, later(last && last.day, told), n, last && last.day >= told ? last.t : 0);
      const w = people.get(z) && people.get(z).get('linkedin'); if (w) all.forEach((m) => w.days.add(m.day));
    }
  }

  /* ---------- the bot's notes of a WhatsApp chat, where its history has less ---------- */
  const talked = new Map();
  for (const th of threads) {
    if (!th || !th.zid || th.internal || crowdThread(th)) continue;
    const z = str(th.zid); const w = talked.get(z) || { in: 0, out: 0, theirs: '', ours: '' };
    w.in += Number(th.theirs_n) || 0; w.theirs = later(w.theirs, dayOf(th.last_theirs) || '');
    if (!th.group || th.one || !Number(th.other_n)) { w.out += Number(th.ours_n) || 0; w.ours = later(w.ours, dayOf(th.last_ours) || ''); }
    talked.set(z, w);
  }
  for (const [z, w] of talked) {
    const had = (people.get(z) && people.get(z).get('whatsapp')) || { in: 0, out: 0 };
    if (w.theirs) put(z, 'whatsapp', 'in', w.theirs, w.in - had.in); if (w.ours) put(z, 'whatsapp', 'out', w.ours, w.out - had.out);
  }

  /* ---------- the notes ---------- */
  const named = new Map(); let unnamed = 0; let placed = 0;
  for (const n of read) {
    const z = n.contactId; const text = n.exact ? n.messages.map((m) => m.text).join('\n') : n.story;
    if (!n.exact && NO_CHAT.test(str(text).replace(/^\s*[A-Za-z]{3,9}\.? \d{1,2}, \d{4}:\s*/, ''))) continue;
    let k = KEY[n.app] || '';
    if (!k) {
      unnamed += 1; const said = wrote.get(z) || [];
      k = saidOn(n.exact ? `${text}` : n.story);
      if (!k && n.exact) { const same = n.messages.map((m) => words(m.text)).filter((x) => x.length >= 12); const hit = said.find((x) => same.some((s) => x.said.includes(s.slice(0, 60)))); if (hit) k = hit.k; }
      if (!k) { const on = new Set(said.filter((x) => near(new Set([x.day]), n.on)).map((x) => x.k)); if (on.size === 1) [k] = on; }
      if (k) placed += 1; else k = 'chat';
      if (!named.has(z)) named.set(z, {}); if (n.id) named.get(z)[n.id] = k;
    }
    const w = people.get(z) && people.get(z).get(k);
    if (k !== 'text' && k !== 'chat' && ((w && near(w.days, n.on)) || (k === 'linkedin' && exported.has(z) && n.on <= later(through.mack, through.shruti)))) continue; /* counted already */
    if (!n.exact) { put(z, k, n.kind === 'theirs' ? 'in' : 'out', n.on); continue; }
    const others = new Set(n.messages.filter((m) => !m.ours && !m.unknown).map((m) => normName(m.sender))); /* a screenshot of a group holds other people's words too */
    for (const m of n.messages) {
      if (m.unknown || (!m.ours && others.size > 1 && first.get(z) && normName(m.sender).split(' ')[0] !== first.get(z))) continue;
      const once = `${z}|${k}|${m.ours}|${m.on || n.on}|${words(m.text).slice(0, 80)}`; if (filed.has(once)) continue;
      filed.add(once); put(z, k, m.ours ? 'out' : 'in', m.on || n.on); /* two screenshots of one chat overlap */
    }
  }

  /* ---------- the Outlook search of October 2026: how many, not whose, for people the history holds no mail with ---------- */
  const named1 = new Map(); for (const c of contacts) { const k = normName(c.Full_Name); if (k.includes(' ')) named1.set(k, named1.has(k) ? '' : str(c.id)); } /* a row can go by a full name: one contact's, or nobody's */
  for (const r of outlook) {
    const key = str(r && r.key); const z = !key || known.has(key) || !known.size ? key : named1.get(normName(key)) || key; const n = Number(r && r.email_count) || 0; const day = dayOf(r && r.last_email);
    if (!n || !day || day > today || (known.size && !known.has(z)) || (people.get(z) && people.get(z).has('email'))) continue;
    Object.assign(way(z, 'email'), { any: n, ours: day });
  }

  const rows = [];
  for (const [z, w] of people) {
    const ways = [...w].map(([k, x]) => {
      const them = x.theirs > x.ours || (x.theirs === x.ours && x.theirsAt > x.oursAt); const on = later(x.theirs, x.ours);
      return { at: Math.max(x.theirs === on ? x.theirsAt : 0, x.ours === on ? x.oursAt : 0), row: x.any ? { k, n: x.any, on } : { k, n: x.in + x.out, in: x.in, on, by: them ? 'them' : 'us', ...(!them && x.theirs ? { heard: x.theirs } : {}) } };
    }).filter((x) => x.row.n > 0 && x.row.on).sort((a, b) => b.row.on.localeCompare(a.row.on) || b.at - a.at || b.row.n - a.row.n).map((x) => x.row);
    if (ways.length) rows.push({ id: z, ways, ...(named.has(z) ? { notes: named.get(z) } : {}) });
  }
  rows.sort((a, b) => a.id.localeCompare(b.id));
  return { rows, unnamed, placed };
}

export function waysLine({ rows, unnamed, placed }) {
  const n = {}; for (const r of rows) for (const w of r.ways) n[w.k] = (n[w.k] || 0) + 1;
  const say = { email: 'email', text: 'text message', chat: 'a chat that names no app' };
  return `Where we talk: ${rows.length} contacts (${Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${say[k] || A.name(k)} ${c}`).join(', ')}); ${placed} of the ${unnamed} notes that do not name their app were placed by their words, their messages or the day.`;
}

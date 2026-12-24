// What is true about one person today, worked out from our own systems before a suggested message is written
// (scripts/fn_drafts.mjs; Hemang, Dec 23, 2026: "I want you to focus especially on email drafts and how those should and
// can be improved"). Pure rules: no network, no files and no clock of their own, so the Node tests run them on made-up
// rows (tests/draft-facts.test.mjs).
//
// Until then a message was drafted from the conversation history alone. Nothing told the writer what day it was, that a
// meeting in the list had not happened yet, that an agreement was already signed or that the last word was nine months
// old. So a draft thanked someone for a meeting still two weeks away, old threads read as if they were still going on,
// and every single draft asked its sender to check something the dashboard already knew. Here each of those is looked up
// and handed over as a fact with its date, together with what the message is for.
//
// A line can carry a day in ⟦2026-12-04⟧. For the writer it becomes how long ago that was (or how far ahead); for the
// hash that decides whether a person is drafted again it disappears, so a draft is not rewritten every morning only
// because one more day has gone by.
import { addDays, ctDay, dayMs, MERGE_MS, mergeMeetings, norm, scrub, str } from './meeting_brief_rules.mjs';
import { stripSignature } from './draft_learn.mjs';

const DAY = 864e5;
export const SET = {
  live: 30, /* the last exchange is this recent: the conversation is going on */
  cooling: 90, /* and up to here it can still be continued; past it, it has gone quiet */
  soon: 21, /* a booked meeting this close is what the message is about */
  after: 14, /* a meeting this recent, with nothing sent since, gets the note that should follow it */
  answer: 45, /* a message of theirs this recent still waits for an answer */
  offDays: 30, /* a meeting called off or missed this recently is worth knowing */
  taskStale: 45, /* a task this far past its due date is clean-up, not something to act on (B2B Today's TASK_STALE) */
  promiseDays: 60, promises: 4, tasks: 5, told: 5, deals: 6, names: 5,
};
const TZ = 'America/Chicago';

/* Who is written first after the instructions change: the most recent conversations, with email given three places in five,
   since those are the ones read most closely. */
export function firstPick(list, n) {
  const take = new Set(list.filter((p) => p.s.channel === 'Email').slice(0, Math.ceil(n * 0.6)));
  for (const p of list) { if (take.size >= n) break; take.add(p); }
  return list.filter((p) => take.has(p));
}

/* ---------- one person with two Zoho contacts ----------
   A booking or an inbox import makes a second contact for someone a campaign already has: a name and an address, with no
   Priority, no role and no title. The conversation is then filed on the copy and the message written for the other one,
   blind (Dec 23, 2026: three Priority 1 people got a first note while months of email sat on their copy). Such a bare copy
   stands for the one worked record when both carry the same LinkedIn profile or the same email address; when it holds only
   a first name and its address spells that person's last name, which is how a booking files someone; or when the two are
   the only ones in Zoho with that name, were made within a month of each other, and nothing on either says they are
   different people.
   `rows`: every contact as { zid, name, core, priority, rel, slug, company, mails, domains: [work email domains], made }.
   Returns Map(copy's id -> the worked record's id). */
const SAME_DAYS = 31;
export function samePeople(rows) {
  const by = new Map(); const add = (k, r) => { if (!k) return; if (!by.has(k)) by.set(k, []); if (!by.get(k).includes(r)) by.get(k).push(r); };
  const named = (r) => norm(r.name).split(' ').filter(Boolean);
  for (const r of rows || []) { const n = named(r); if (n.length >= 2) add('n:' + n.join(' '), r); if (r.slug) add('s:' + r.slug, r); for (const m of r.mails || []) add('m:' + m, r); }
  const bare = (r) => !r.core && !str(r.priority) && !str(r.rel).trim();
  const out = new Map();
  for (const [k, list] of by) {
    if (list.length < 2) continue;
    const worked = list.filter((r) => !bare(r)); if (worked.length !== 1) continue;
    const main = worked[0];
    for (const r of list) {
      if (r === main || out.has(r.zid)) continue;
      if (k[0] !== 'n') { out.set(r.zid, main.zid); continue; }
      if (list.length > 2 || (r.slug && main.slug && r.slug !== main.slug)) continue;
      const co = [norm(r.company), norm(main.company)]; if (co[0] && co[1] && co[0] !== co[1]) continue;
      const [a, b] = [r.domains || [], main.domains || []]; if (a.length && b.length && !a.some((d) => b.includes(d))) continue;
      const apart = Math.abs(Date.parse(r.made) - Date.parse(main.made)); if (!(apart <= SAME_DAYS * DAY)) continue;
      out.set(r.zid, main.zid);
    }
  }
  const lastIn = (mails, last) => last.length >= 4 && mails.some((m) => m.split('@')[0].replace(/[^a-z]/g, '').includes(last));
  for (const r of rows || []) {
    const n = named(r); if (n.length !== 1 || !bare(r) || out.has(r.zid) || !(r.mails || []).length) continue;
    const fits = rows.filter((x) => { const w = named(x); return x !== r && !bare(x) && w.length > 1 && w[0] === n[0] && lastIn(r.mails, w[w.length - 1]); });
    if (fits.length === 1) out.set(r.zid, fits[0].zid);
  }
  return out;
}

/* ---------- what to call them ----------
   The name they sign with, else the one our side greets them by, else the first word of their first name in Zoho: that
   field can hold two words or an initial, and "Hi Jordan Lee," reads like a mail merge. A name counts only when it can be
   theirs, because a thread carries other people's names too. `h` is their history, newest first. */
const SHORT = { bill: 'william', will: 'william', billy: 'william', bob: 'robert', bobby: 'robert', rob: 'robert', dick: 'richard', rick: 'richard', rich: 'richard', jim: 'james', jimmy: 'james', jamie: 'james', mike: 'michael', mick: 'michael',
  dave: 'david', tom: 'thomas', joe: 'joseph', tony: 'anthony', chuck: 'charles', charlie: 'charles', ed: 'edward', ted: 'edward', jack: 'john', johnny: 'john', andy: 'andrew', drew: 'andrew', larry: 'lawrence', jerry: 'gerald',
  hank: 'henry', harry: 'henry', peggy: 'margaret', meg: 'margaret', maggie: 'margaret', liz: 'elizabeth', beth: 'elizabeth', betsy: 'elizabeth', kate: 'katherine', katie: 'katherine', kathy: 'katherine', cathy: 'catherine', sue: 'susan',
  debbie: 'deborah', cindy: 'cynthia', becky: 'rebecca', vicky: 'victoria', mandy: 'amanda', marty: 'martin', geoff: 'geoffrey', al: 'albert' };
const HONOR = /^(?:dr|mr|mrs|ms|miss|prof|sir|er)$/;
const fold = (w) => str(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}]/gu, '');
const asName = (w) => { const v = str(w).replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''); return v && (v === v.toLowerCase() || (v.length > 3 && v === v.toUpperCase())) ? v[0].toUpperCase() + v.slice(1).toLowerCase() : v; };
/* words that end or open a message and are no one's name here ("Sure" is not how Suresh signs) */
const NOT_THEM = /^(?:sure|yes|yeah|yep|no|ok|okay|great|good|nice|thanks|thank|thx|cool|done|noted|perfect|awesome|same|best|regards|cheers|agreed|sounds|sent|please|pls|wow|all|both|team|everyone|there|sir|madam|so|and|for|you|again)$/;
const NAME_ONLY = /^[-–—~\s]*(\p{L}[\p{L}'’.-]*(?:\s+\p{L}[\p{L}'’.-]*)?)[\s.,!]*$/u;
const HI = /^\s*(?:hi|hey|hello|dear|good (?:morning|afternoon|evening)|thanks|thank you|happy \w+)[ ,]+(\p{L}[\p{L}'’-]*)/iu;
const NAMED = /^\s*(\p{Lu}[\p{L}'’-]*),\s/u;
export function callName({ first, name, h }) {
  if (/@/.test(str(name)) && !str(first).trim()) return ''; /* a mailbox filed as a person */
  const wordsOf = (v) => str(v).split(/\s+/).filter((w) => fold(w) && !HONOR.test(fold(w)));
  const plain = (v) => { const out = wordsOf(str(v).replace(/\([^)]*\)/g, ' ')); return out.length ? out : wordsOf(v); }; /* a whole field in brackets is the name */
  const all = plain(str(name).split(',')[0]); const own = plain(first);
  const field = own.length ? own : all.slice(0, 1);
  const firsts = field.map(fold);
  /* Can this word be their name? A short form is well short of the whole (Tomo for Tomoyuki); one letter off is a slip of
     ours, unless they wrote it themselves. */
  const theirs = (w, bySelf) => {
    const x = fold(w); if (x.length < 2 || NOT_THEM.test(x)) return false;
    if (firsts.some((f) => f === x || SHORT[x] === f || SHORT[f] === x)) return true;
    if (firsts.some((f) => f.length >= 3 && x.length >= 3 && (f.startsWith(x) || x.startsWith(f)) && (bySelf || Math.abs(f.length - x.length) >= 2))) return true;
    return x.length === 2 && w === str(w).toUpperCase() && all.length > 1 && x[0] === fold(all[0])[0] && all.slice(1).some((w2) => fold(w2)[0] === x[1]); /* JD */
  };
  const lines = (x) => stripSignature(str(x.body || x.text)).split('\n').map((l) => l.trim()).filter(Boolean);
  const words = (h || []).filter((x) => x && !x.mark && !x.bulk && str(x.body || x.text).trim());
  for (const x of words.filter((y) => y.who === 'them').slice(0, 12)) {
    const ls = lines(x); const m = ls.length > 1 ? NAME_ONLY.exec(ls.pop()) : null; if (!m) continue;
    const signed = m[1].split(/\s+/);
    if (signed.length === 1 && theirs(signed[0], true)) return asName(signed[0]);
    if (signed.length === 2 && firsts.length === 2 && signed.every((w, i) => fold(w) === firsts[i])) return signed.map(asName).join(' ');
  }
  const tally = new Map();
  for (const x of words.filter((y) => y.who === 'us').slice(0, 12)) {
    const l = lines(x)[0] || ''; const m = HI.exec(l) || NAMED.exec(l);
    if (m && theirs(m[1])) { const k = fold(m[1]); tally.set(k, { n: (tally.get(k) || { n: 0 }).n + 1, w: (tally.get(k) || { w: m[1] }).w }); }
  }
  const best = [...tally.values()].sort((a, b) => b.n - a.n)[0]; /* the first seen, so the newest, wins a tie */
  if (best) return asName(field.find((w) => fold(w) === fold(best.w)) || best.w); /* as Zoho spells it, accents and all */
  /* a short form in brackets beside the whole name: Christopher (Chris) */
  const aside = (/\(([^)\s]+)\)/.exec(str(first)) || [])[1];
  if (aside && firsts.length && (SHORT[fold(aside)] === firsts[0] || (fold(aside).length >= 3 && fold(aside).slice(0, 3) === firsts[0].slice(0, 3)))) return asName(aside);
  /* the first real word: past an initial, and past a first name that is only one ("B. Ramesh") */
  return asName(field.find((w) => fold(w).length > 1) || all.find((w) => fold(w).length > 1) || field[0] || '');
}

/* ---------- days in words ---------- */
const at = (day) => new Date(day + 'T12:00:00Z');
export const dateWords = (day) => at(day).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
export const weekday = (day) => at(day).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
export const timeWords = (t) => new Date(t).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
export function agoWords(day, today) {
  const n = Math.round((dayMs(today) - dayMs(day)) / DAY);
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'today';
  const a = Math.abs(n);
  const span = a === 1 ? '1 day' : a < 60 ? `${a} days` : a < 640 ? `about ${Math.round(a / 30.4)} months` : `about ${Math.round(a / 365)} years`;
  return n > 0 ? `${span} ago` : `in ${span}`;
}
const MARK = /\s*⟦(\d{4}-\d\d-\d\d)⟧/g;
const when = (day) => `${dateWords(day)}⟦${day}⟧`;
export const spoken = (line, today) => str(line).replace(MARK, (m, day) => ` (${agoWords(day, today)})`);
export const settled = (line) => str(line).replace(MARK, '');
const listWords = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/* ---------- meetings: the page's own rule for what counts as held ----------
   `rows` are one person's calendar rows ({t, end, src: 'Outlook' | 'Zoho', title, mode, place, cancelled, done}).
   `x` says what else is known, by Central-time day: `calls` recorded calls of five minutes or more, `solo` recordings
   with only our side on them, `missed` days a conversation note shows the meeting did not take place, `voided` and
   `confirmed` what the team marked on the dashboard. The order is the one the dashboard uses (artifact/marks.js): the
   team's own word, then Zoho Completed, then an empty recording, then a recording, then the notes, then the calendar.
   A meeting only Zoho holds, with nothing to confirm it, is `unsure`. */
export function meetingState(rows, x, nowMs) {
  const has = (set, day) => Boolean(set && set.has(day));
  const today = ctDay(nowMs);
  const live = mergeMeetings((rows || []).map((r) => ({ ...r, zid: 'one' })));
  const next = live.filter((m) => m.end > nowMs).sort((a, b) => a.t - b.t);
  const held = new Map(); const off = new Map(); const unsure = new Map();
  for (const m of live.filter((r) => r.end <= nowMs)) {
    const cal = m.src.includes('Outlook');
    const why = has(x.voided, m.day) ? 'missed' : has(x.confirmed, m.day) || m.done ? '' : has(x.solo, m.day) ? 'missed' : has(x.calls, m.day) ? '' : !cal ? 'unsure' : has(x.missed, m.day) ? 'missed' : '';
    const into = why === 'missed' ? off : why === 'unsure' ? unsure : held;
    if (!into.has(m.day)) into.set(m.day, { day: m.day, t: m.t, title: m.title, why });
  }
  for (const day of x.calls || []) if (!held.has(day) && day <= today && !has(x.voided, day) && !(has(x.solo, day) && !has(x.confirmed, day))) held.set(day, { day, t: dayMs(day), title: '', why: '' });
  for (const day of x.confirmed || []) if (!held.has(day) && day <= today) held.set(day, { day, t: dayMs(day), title: '', why: '' });
  /* a cancelled entry says something only when no other copy of that meeting still stands */
  for (const c of (rows || []).filter((r) => r && r.cancelled && Number.isFinite(r.t))) {
    const day = ctDay(c.t);
    if (live.some((m) => Math.abs(m.t - c.t) <= MERGE_MS) || off.has(day)) continue;
    off.set(day, { day, t: c.t, title: str(c.title), why: 'called off' });
  }
  const newest = (m) => [...m.values()].sort((a, b) => b.day.localeCompare(a.day));
  const heldList = newest(held);
  return {
    next: next[0] || null, more: next.slice(1),
    held: heldList,
    off: newest(off).filter((r) => !held.has(r.day) && !(next[0] && next[0].day === r.day) && r.day >= addDays(today, -SET.offDays)),
    unsure: newest(unsure).filter((r) => !held.has(r.day) && r.day >= addDays(today, -SET.offDays)),
  };
}

/* ---------- agreements, from Zoho Sign ---------- */
const docKind = (name) => { const n = str(name).replace(/_/g, ' '); return /referral/i.test(n) ? 'referral partner agreement' : /\bm?nda\b|non[-\s]?disclosure|^\s*akhani\b/i.test(n) ? 'mutual NDA' : ''; };
const day10 = (v) => (/^\d{4}-\d\d-\d\d/.test(str(v)) ? str(v).slice(0, 10) : '');
/* `docs`: Zoho Sign documents on this person or their company. A signed copy of a kind settles it; otherwise the newest
   copy that was not recalled or left as a draft decides. */
export function agreementLines(docs, zid) {
  const id = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
  const groups = new Map();
  for (const d of docs || []) {
    if (/recall|draft/i.test(str(d.zohosign__Document_Status))) continue;
    const kind = docKind(d.Name) || `document titled "${scrub(str(d.Name)).replace(/["_]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)}"`;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(d);
  }
  const out = [];
  for (const [kind, list] of groups) {
    list.sort((a, b) => str(b.zohosign__Date_Sent || b.Created_Time).localeCompare(str(a.zohosign__Date_Sent || a.Created_Time)));
    const signed = list.find((d) => /signed|completed/i.test(str(d.zohosign__Document_Status)));
    const d = signed || list[0]; const status = str(d.zohosign__Document_Status);
    const who = id(d.zohosign__Contact) && id(d.zohosign__Contact) !== str(zid) ? ', through a colleague of theirs' : '';
    const sent = day10(d.zohosign__Date_Sent || d.Created_Time); const done = day10(d.zohosign__Date_Completed || (signed ? d.Created_Time : ''));
    const head = kind.startsWith('document') ? kind : `our ${kind}`;
    if (signed) out.push(`Signed: ${head}${done ? `, on ${when(done)}` : ''}${who}. It is settled; there is nothing left to sign.`);
    else if (/out for|in ?progress|sent|viewed|delivered/i.test(status)) out.push(`Out for their signature: ${head}${sent ? `, sent ${when(sent)}` : ''}${day10(d.zohosign__Document_Deadline) ? `, open until ${dateWords(day10(d.zohosign__Document_Deadline))}` : ''}${who}. Not signed yet.`);
    else if (/expired|declined/i.test(status)) out.push(`${/declined/i.test(status) ? 'Declined' : 'Expired without a signature'}: ${head}${sent ? `, sent ${when(sent)}` : ''}${who}. No newer copy has gone out.`);
    else out.push(`On file: ${head}${sent ? `, ${when(sent)}` : ''}${who} (${status || 'no status recorded'}).`);
  }
  return out;
}

/* ---------- how old the conversation is, and what the message is for ---------- */
export function ageOf(lastMs, nowMs) {
  if (!Number.isFinite(lastMs) || lastMs <= 0) return 'none';
  const n = (nowMs - lastMs) / DAY;
  return n <= SET.live ? 'live' : n <= SET.cooling ? 'cooling' : 'old';
}
/* `s`: {next, held, lastUs, lastThem, lastAny (times), themCh, themAck, open (something our side owes), owed}. `owed` is their
   message that waits on us as the dashboard reads it on every channel ({t, ch}, scripts/draft_order.mjs), null when none
   does; without it the newest message of each side decides. */
export function purposeOf(s, nowMs) {
  const today = ctDay(nowMs);
  const age = ageOf(s.lastAny, nowMs);
  const waits = s.owed !== undefined ? Boolean(s.owed) : Number.isFinite(s.lastThem) && s.lastThem > (Number.isFinite(s.lastUs) ? s.lastUs : 0) && !s.themAck && nowMs - s.lastThem <= SET.answer * DAY
    && !(s.held || []).some((h) => h.t > s.lastThem);
  const from = s.owed ? { t: s.owed.t, ch: s.owed.ch } : { t: s.lastThem, ch: s.themCh };
  const their = waits ? `their message of ${when(ctDay(from.t))}${from.ch ? `, sent ${from.ch},` : ''}` : '';
  if (s.next && s.next.day <= addDays(today, SET.soon)) {
    return { k: waits ? 'meeting+answer' : 'meeting', age, text: `${waits ? `Two things. ${their[0].toUpperCase()}${their.slice(1)} has no answer from us: answer it first. Then the` : 'The'} meeting booked for ${weekday(s.next.day)}, ${when(s.next.day)}. It has not happened yet, so never thank them for it or speak of what came out of it. Write about what it will cover and what we will have ready, or what would help to have ready, as far as the records show. Do not ask for another meeting.` };
  }
  if (waits) return { k: 'answer', age, text: `An answer: ${their} has none from us yet. Answer what it says, every point of it that the records let you answer.` };
  const last = (s.held || [])[0];
  if (last && last.day >= addDays(today, -SET.after) && !(Number.isFinite(s.lastUs) && s.lastUs > last.t)) {
    return { k: 'after_meeting', age, text: `The note that should follow the meeting held on ${when(last.day)}; nothing has gone to them since. Name one specific thing they said there that matters, what was agreed, and the next step with who does it. When the records do not say what was discussed, thank them for the time, ask the one question that moves it on, and do not guess at what was said.` };
  }
  if (age === 'none') return { k: 'first', age, text: 'A first note. No message, call or meeting with them is on record. Say in one sentence why you are writing to them in particular, using only the facts above (who introduced them, how long you have been connected, what their company does), then ask one real question about their work. Half a sentence on who the sender is belongs here and nowhere else.' };
  if (s.open && age !== 'old') return { k: 'open', age, text: 'Something our side still owes them (see the facts and the newest records). Hand it over or say where it stands. If the message hands over a document or a link the records say we promised, write it as attached or below and use the check line to say exactly what to attach. Never promise the same thing a second time without a date, and give a date only when the records hold one.' };
  if (age === 'old') return { k: 'reconnect', age, text: `Picking a conversation back up. The last exchange was on ${when(ctDay(s.lastAny))}. Say plainly that it has been a while, name what you last talked about as something from then, and ask where it stands now. Whatever was under way then may be finished or forgotten: never write as if it were still going on, and never say that we or anyone else are still waiting, deciding, reviewing or working on it.` };
  return { k: 'follow_up', age, text: `A follow-up. The last exchange was on ${when(ctDay(s.lastAny))}${s.side === 'us' ? ', and the last word was ours, so there is nothing of theirs to answer' : ''}. Continue from it with something that helps them move, never a reminder that they have not replied.` };
}
/* The kind the dashboard labels it with, and the kind of situation the learned rules go by. */
export const KIND_OF = { answer: 'reply', 'meeting+answer': 'reply', meeting: 'follow_up', after_meeting: 'follow_up', open: 'follow_up', follow_up: 'follow_up', reconnect: 'reconnect', first: 'reconnect' };

/* ---------- the facts, as lines ----------
   `f`: what the job looked up for one person. Everything is optional; a line is written only for what is there.
     meetings  meetingState(), with `next.note` holding what the booking itself says
     docs      Zoho Sign documents on them or their company
     tasks     open Zoho tasks on them ({Subject, Due_Date})
     nexts     the live next step our own conversation notes give ({text, on})
     ours, theirs  open promises found in conversations, by who made them ({text, at})
     by, brought   who introduced them to us, and the people they introduced (names)
     deals     deals on them or their company ({name, stage, type, next})
     links     LinkedIn: who of ours they are connected with, and since when ({who, since})
     does, told    what their company does, from public sources; what they told us about their work ({text, at, src})
     marked    messages a teammate marked as sent whose words are not on record ({day, ch, by})
     cameBack  the day our last email to them came back undelivered */
export function factLines(f, nowMs) {
  const today = ctDay(nowMs);
  const out = []; const add = (t) => out.push(t);
  const m = f.meetings || { next: null, more: [], held: [], off: [], unsure: [] };
  if (m.next) {
    const how = m.next.mode === 'online' ? ', online' : m.next.mode === 'in_person' ? `, in person${m.next.place ? ' at ' + m.next.place : ''}` : '';
    add(`A meeting with them is booked: ${weekday(m.next.day)}, ${when(m.next.day)}, ${timeWords(m.next.t)} Central${how}${m.next.title ? `, on the calendar as "${m.next.title}"` : ''}. It has not happened yet.${m.more.length ? ` ${m.more.length} more ${m.more.length === 1 ? 'is' : 'are'} booked after it.` : ''}`);
    if (m.next.note) add(`What the booking says: ${scrub(str(m.next.note)).replace(/\s+/g, ' ').trim().slice(0, 700)}`);
  } else add('No meeting with them is booked.');
  if (m.held.length) add(`Meetings and calls held with them: ${m.held.length}, the last on ${when(m.held[0].day)}${m.held.length > 1 ? `; before that ${listWords(m.held.slice(1, 4).map((h) => dateWords(h.day)))}${m.held.length > 4 ? ' and earlier' : ''}` : ''}.`);
  for (const o of m.off.slice(0, 2)) add(o.why === 'called off' ? `The meeting set for ${when(o.day)} was called off.` : `The meeting set for ${when(o.day)} did not take place.`);
  for (const u of m.unsure.slice(0, 1)) add(`Zoho lists a meeting on ${when(u.day)}, but nothing confirms that it took place: do not thank them for it.`);
  for (const l of agreementLines(f.docs, f.zid)) add(l);
  if (f.cameBack) add(`The email we sent them on ${when(f.cameBack)} came back undelivered: the address we hold does not work, and they have not seen what it said.`);
  for (const s of (f.marked || []).slice(0, 2)) add(`${s.by || 'A teammate'} wrote to them on ${when(s.day)}${s.ch ? `, by ${s.ch}` : ''}; what it said is not on record, so do not contradict it or repeat an earlier ask as if nothing had been sent.`);
  const day = (v) => ctDay(v) || day10(v);
  const said = (x) => { const d = day(x.at); return `"${scrub(str(x.text)).replace(/"/g, "'").replace(/\s+/g, ' ').trim().slice(0, 240)}"${d ? `, said on ${when(d)}` : ''}`; };
  const fresh = (xs) => (xs || []).filter((x) => str(x.text).trim() && Date.parse(x.at) >= nowMs - SET.promiseDays * DAY).sort((a, b) => str(b.at).localeCompare(str(a.at))).slice(0, SET.promises);
  const ours = fresh(f.ours); const theirs = fresh(f.theirs);
  for (const n of (f.nexts || []).slice(0, 2)) if (str(n.text).trim() && day10(n.on)) add(`Our own note of ${when(day10(n.on))} gives the next step as "${scrub(str(n.text)).replace(/"/g, "'").replace(/\s+/g, ' ').trim().slice(0, 260)}" (internal wording, never quote it).`);
  if (ours.length) add(`Our side said we would, and nothing on record shows it done: ${ours.map(said).join('; ')}.`);
  if (theirs.length) add(`They said they would, and nothing on record shows it done: ${theirs.map(said).join('; ')}.`);
  const tasks = (f.tasks || []).filter((t) => str(t.Subject).trim() && (!day10(t.Due_Date) || day10(t.Due_Date) >= addDays(today, -SET.taskStale)))
    .sort((a, b) => str(a.Due_Date || '9').localeCompare(str(b.Due_Date || '9'))).slice(0, SET.tasks);
  if (tasks.length) add(`On our own list for them (internal: act on it, never mention the list): ${tasks.map((t) => `"${scrub(str(t.Subject)).replace(/"/g, "'").slice(0, 160)}"${day10(t.Due_Date) ? `, due ${dateWords(day10(t.Due_Date))}` : ''}`).join('; ')}.`);
  for (const d of (f.deals || []).slice(0, SET.deals)) add(`Work between us (internal wording, never quote it): ${scrub(str(d.name)).slice(0, 120)}, ${str(d.type) || 'no type recorded'}, stage ${str(d.stage) || 'not recorded'}${str(d.next) ? `; next step on file: ${scrub(str(d.next)).replace(/\s+/g, ' ').slice(0, 200)}` : ''}.`);
  if ((f.by || []).length) add(`They came to us through ${listWords(f.by.slice(0, 3))}.`);
  if ((f.brought || []).length) add(`They have introduced ${f.brought.length} ${f.brought.length === 1 ? 'person' : 'people'} to us: ${listWords(f.brought.slice(0, SET.names))}${f.brought.length > SET.names ? ' and others' : ''}.`);
  for (const l of (f.links || [])) if (day10(l.since)) add(`Connected with ${l.who} on LinkedIn since ${at(day10(l.since)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })}.`);
  if (str(f.does).trim()) add(`What their company does, from public sources: ${scrub(str(f.does)).replace(/\s+/g, ' ').trim().slice(0, 300)}`);
  const told = (f.told || []).filter((x) => str(x.text).trim()).sort((a, b) => str(b.at).localeCompare(str(a.at))).slice(0, SET.told);
  if (told.length) add(`What their company has told us about itself: ${told.map((x) => `${scrub(str(x.text)).replace(/\s+/g, ' ').trim().replace(/\.$/, '').slice(0, 220)}${day10(x.at) ? ` (${dateWords(day10(x.at))})` : ''}`).join('; ')}.`);
  return { lines: out.map((l) => spoken(l, today)), sig: out.map(settled) };
}

/* ---------- the thread an email belongs to ----------
   The subject of the newest real email between us, without its Re: and Fwd:, when it is recent enough to answer in. */
const PREFIX = /^\s*(?:(?:re|fw|fwd|aw|sv)\s*(?:\[\d+\])?\s*:\s*|\[external\]\s*)+/i;
const NOT_A_THREAD = /^\s*(?:canceled|cancelled|accepted|declined|tentative(?:ly accepted)?|updated|new time proposed|invitation|reminder|automatic reply|out of office)\b/i;
export const bareSubject = (s) => str(s).replace(PREFIX, '').replace(/\s+/g, ' ').trim();
export function threadOf(h, nowMs) {
  const x = (h || []).filter((r) => r.ch === 'Email' && (r.who === 'us' || r.who === 'them') && str(r.title).trim() && Number.isFinite(Date.parse(r.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (!x || nowMs - Date.parse(x.at) > 60 * DAY) return null;
  const subject = bareSubject(x.title);
  return subject && !NOT_A_THREAD.test(subject) && norm(subject) ? { subject: subject.slice(0, 160), day: ctDay(x.at) } : null;
}

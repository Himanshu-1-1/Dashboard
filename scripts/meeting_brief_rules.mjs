// Pure rules for the meeting briefs (scripts/meeting_briefs.mjs): which meeting a brief is for, what a model answer may
// keep, and when a brief is frozen as the one used for a meeting. No network, no files, no clock of its own, so the Node
// tests (tests/meeting-briefs.test.mjs) run them on synthetic rows.
import { createHash } from 'node:crypto';

export const CT = 'America/Chicago';
export const TEAM = ['Mack', 'Hemang', 'Shruti', 'Himanshu', 'Vansh'];
export const MERGE_MS = 15 * 60 * 1000;
export const BACK_DAYS = 2; /* a meeting this recent still gets its after-call update */
export const AHEAD_DAYS = 7; /* the same window Meetings today and coming up shows */
export const KEEP_DAYS = 30; /* a brief stays published this long after the person's last meeting */
export const USED_DAYS = 14; /* the brief used for a meeting is kept this long */
export const DEFAULT_MINUTES = 60;
export const STALE_DAYS = 45; /* an open item this far past its due date is clean-up, as on B2B Today (TASK_STALE) */

export const str = (v) => (v == null ? '' : String(v));
export const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
export const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/* Links, addresses and phone numbers never reach the model or the page. A date written 2026-11-20 is not a phone number:
   its digits are set aside while the numbers are looked for (until Dec 23, 2026 it read [number], and the day was lost). */
const hideDay = (m) => m.replace(/\d/g, (d) => String.fromCharCode(0xE000 + Number(d)));
const showDay = (t) => t.replace(/[\uE000-\uE009]/g, (c) => String(c.charCodeAt(0) - 0xE000));
export const scrub = (t) => showDay(str(t).replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
  .replace(/(?<!\d)(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?!\d)/g, hideDay).replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]'));
/* A part of a brief as it was written (Hemang, Dec 23, 2026: a meeting brief has no word limits). Paragraphs and list
   lines stay, long dashes go, and nothing is cut: SANE is far past anything a brief needs and only stops a runaway
   answer from filling the page. */
export const SANE = 20000;
export const prose = (t) => scrub(str(t)).replace(/\r\n?/g, '\n').replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/^[ \t]*[—–•*-][ \t]+/gm, '- ')
  .replace(/(\d)[ \t]*[—–][ \t]*(?=\d)/g, '$1 to ').replace(/[ \t]*[—–][ \t]*/g, ', ').replace(/\[(link|email|number)\]/g, '')
  .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, SANE);
/* the same, for something that reads as one line: an action, a question, a note */
export const oneLine = (t) => prose(t).replace(/^- /, '').replace(/\s*\n\s*(?:- )?/g, ' ').trim();
/* A calendar title or a place, for a row of the page: one line, cut. The house voice has no long dashes. */
export const clean = (t, n) => scrub(str(t)).replace(/\s*[—–]\s*/g, ', ').replace(/\[(link|email|number)\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
export const ctDay = (t) => { const d = new Date(t); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-CA', { timeZone: CT }) : ''; };
export const dayMs = (day) => Date.parse(day + 'T12:00:00Z');
export const addDays = (day, n) => new Date(dayMs(day) + n * 864e5).toISOString().slice(0, 10);
const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(str(v)) && Number.isFinite(dayMs(str(v)));

/* The days a run looks at, as Central-time days. */
export function windowOf(nowMs) {
  const today = ctDay(nowMs);
  return { today, from: addDays(today, -BACK_DAYS), to: addDays(today, AHEAD_DAYS) };
}

/* One row per person per meeting: the same meeting seen in Zoho and on a team calendar (starts within 15 minutes) is
   one meeting naming both. A cancelled copy never makes a meeting; it only loses to an uncancelled one. */
export function mergeMeetings(list) {
  const out = [];
  for (const m of (list || []).filter((x) => x && x.zid && Number.isFinite(x.t) && !x.cancelled).sort((a, b) => a.t - b.t)) {
    let r = out.find((q) => q.zid === m.zid && Math.abs(q.t - m.t) <= MERGE_MS);
    if (!r) { r = { zid: str(m.zid), t: m.t, end: null, day: ctDay(m.t), src: [], title: '', mode: null, place: '' }; out.push(r); }
    if (m.src && !r.src.includes(m.src)) r.src.push(m.src);
    if (m.title && !r.title) r.title = clean(m.title, 120);
    if (m.mode && !r.mode) r.mode = m.mode === 'online' || m.mode === 'in_person' ? m.mode : null;
    if (m.place && !r.place && r.mode !== 'online') r.place = clean(m.place, 80);
    if (Number.isFinite(m.end) && m.end > m.t && (!r.end || m.end > r.end)) r.end = m.end;
    if (m.done) r.done = true; /* Zoho Meeting Status Completed */
  }
  for (const r of out) {
    if (!r.end) r.end = r.t + DEFAULT_MINUTES * 60000;
    /* Outlook adds a Teams link to every invite, so the calendar says online even for a meeting across a table.
       A title that says in person is the organizer's own word and wins. */
    if (saysInPerson(r.title)) r.mode = 'in_person';
  }
  return out;
}

/* "In Person: ...", "in-person lunch"; never "not in person", and never a title that also says online or names a call app. */
const IN_PERSON_RE = /\bin[\s-]person\b/i;
const NOT_IN_PERSON_RE = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
export const saysInPerson = (title) => IN_PERSON_RE.test(str(title)) && !NOT_IN_PERSON_RE.test(str(title));

/* The days a meeting was held, as the job saw them: a team calendar entry that has started (Zoho or Outlook) or a
   recorded call the person took part in. One row per Central-time day, so the page can add the days its own count
   does not tie to the person. `before`: only what started before this moment counts (the meeting the brief is for). */
export function heldDays(meetings, callTimes, nowMs, target) {
  const by = new Map();
  const put = (day) => { if (!by.has(day)) by.set(day, { day, cal: [], rec: false, done: false }); return by.get(day); };
  for (const m of meetings || []) {
    if (!m || m === target || !(m.t <= nowMs) || !m.day) continue;
    const h = put(m.day);
    (m.src || []).forEach((s) => { if (!h.cal.includes(s)) h.cal.push(s); });
    if (m.done) h.done = true;
  }
  for (const at of callTimes || []) { const t = Date.parse(at); if (Number.isFinite(t) && t <= nowMs) put(ctDay(t)).rec = true; }
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-120);
}

/* The meeting a brief prepares for is the first one that has not ended; with none, the brief is the update after the
   latest one that has started. */
export function pickTarget(meetings, nowMs) {
  const list = (meetings || []).slice().sort((a, b) => a.t - b.t);
  const next = list.find((m) => m.end > nowMs) || null;
  const past = list.filter((m) => m.t <= nowMs && m !== next);
  return { next, last: past.length ? past[past.length - 1] : null };
}

/* A booking made through the public booking page carries the booker's address in the meeting description. Only the
   company's domain is kept, never the address, and never a free mailbox provider. */
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail|yandex|rediffmail)\./i;
export function bookingDomain(description) {
  const m = /[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/.exec(str(description));
  if (!m) return '';
  const d = m[1].toLowerCase();
  return FREE_MAIL.test(d) ? '' : d;
}

/* ---------- what a model answer may keep ---------- */
/* A personal note is kept only from the person's own words to us (their message or a call with them), and never on
   health, money, legal or family trouble, whatever the model returned. */
const PERSONAL_BAN = /\b(cancer|diagnos\w*|surgery|hospital\w*|illness|ill|sick\w*|disease|therapy|medical|medication|divorc\w*|lawsuit|sued|debt\w*|bankrupt\w*|salary|loan|visa|immigration|green card|died|death|funeral|passed away|bereave\w*|pregnan\w*|miscarr\w*|arrest\w*|rehab)\b/i;
/* How many rows a list may hold. Set far above what a brief needs, for the same reason as SANE. */
const MOST = { open: 40, done: 20, personal: 12, questions: 15, gaps: 15, sources: 8 };
const ids = (v) => [...new Set([].concat(v == null ? [] : v).map((x) => str(x).trim()).filter(Boolean))];
const int = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };

/* "Join the Dec 9 call", "Attend Tuesday's walkthrough on Dec 15": the meeting the brief prepares for, written up as
   something to do. Dropped only when it names that meeting's own day and no Zoho task or recorded promise stands
   behind it, so an agreed commitment is never lost and preparing or sending something for the meeting still shows. */
const ATTEND_RE = /^(?:to\s+)?(?:join|attend|be (?:on|at|in)|show up (?:for|to|at)|turn up (?:for|to|at)|dial in(?:to)?|take part in)\b[^.;]*\b(?:call|meeting|session|walkthrough|lunch|coffee|breakfast|dinner|demo|review|intro|introduction|catch-?up|check-?in|sync)\b/i;
const AND_MORE_RE = /\b(?:before|ahead of|prior to|in time for|and (?:send|share|bring|prepare|present|confirm|sign|review|walk))\b/i;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function namesDay(text, day) {
  if (!isDay(day)) return false;
  const [y, mo, d] = str(day).split('-').map(Number);
  const name = MONTHS[mo - 1];
  const re = new RegExp(`\\b(?:${name}|${name.slice(0, 3)})\\.?\\s+0?${d}(?:st|nd|rd|th)?(?!\\d)|\\b0?${mo}/0?${d}(?:/(?:${y}|${String(y).slice(2)}))?(?![\\d/])|\\b${day}\\b`, 'i');
  return re.test(str(text));
}
export function isTheMeetingItself(text, cands, meetingDay) {
  if (!meetingDay || !ATTEND_RE.test(str(text)) || AND_MORE_RE.test(str(text)) || !namesDay(text, meetingDay)) return false;
  return !(cands || []).some((c) => c && (c.kind === 'task' || c.kind === 'commitment'));
}

/* ctx: { records: Map(id -> {who, day, ch}), cands: Map(id -> {kind, status, due, done_on, owner, text}), first, name,
   meetingDay: the Central-time day of the meeting the brief is for, when one is booked } */
export function validateActions(list, ctx) {
  const out = []; const seen = new Set(); const cited = new Set();
  const ownerOf = (raw, cands) => {
    const o = norm(raw);
    const mate = TEAM.find((t) => o === t.toLowerCase() || o.split(' ')[0] === t.toLowerCase());
    if (mate) return mate;
    if (o && ctx.first && (o === norm(ctx.first) || o === norm(ctx.name) || o.split(' ')[0] === norm(ctx.first))) return ctx.first;
    if (o === 'our side' || o === 'us' || o === 'we') return 'Our side';
    const c = cands.find((x) => x.owner);
    return c ? c.owner : '';
  };
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== 'object') continue;
    const text = oneLine(a.text);
    const key = norm(text);
    if (!text || seen.has(key)) continue;
    const src = ids(a.src).filter((id) => ctx.cands.has(id) || ctx.records.has(id));
    if (!src.length) continue; /* an action with nothing behind it is the model's own idea, not a commitment */
    const cands = src.map((id) => ctx.cands.get(id)).filter(Boolean);
    if (isTheMeetingItself(text, cands, ctx.meetingDay)) continue; /* turning up to the call the brief is for is not an action item */
    const ev = ids(a.evidence).filter((id) => ctx.records.has(id) || (ctx.cands.has(id) && ctx.cands.get(id).status === 'done'));
    const doneCand = cands.find((c) => c.status === 'done');
    const done = str(a.state) === 'done' && Boolean(doneCand || ev.length);
    const due = isDay(a.due) && cands.some((c) => c.due === str(a.due)) ? str(a.due) : (cands.find((c) => c.due && c.status !== 'done') || {}).due || null;
    const evRec = ev.map((id) => ctx.records.get(id)).find(Boolean);
    const v = int(a.v, 4); const f = int(a.f, 3); const i = int(a.i, 3);
    seen.add(key);
    src.forEach((id) => cited.add(id));
    out.push({ text, state: done ? 'done' : 'open', owner: ownerOf(a.owner, cands), due: done ? null : due,
      done_on: done ? ((doneCand && doneCand.done_on) || (evRec && evRec.day) || null) : null,
      v, f, i, score: v + f + i, why: oneLine(a.why), src, evidence: done ? ev : [] });
  }
  /* An agreed commitment stays visible whatever the model made of it: an open Zoho task or an open promise the bot
     found that no action cites is added as it is recorded, unscored. */
  for (const [id, c] of ctx.cands) {
    if (cited.has(id) || c.status !== 'open' || !(c.kind === 'task' || c.kind === 'commitment')) continue;
    const text = oneLine(c.text);
    if (!text || seen.has(norm(text))) continue;
    seen.add(norm(text));
    out.push({ text, state: 'open', owner: c.owner || '', due: c.due || null, done_on: null, v: null, f: null, i: null, score: null, why: '', src: [id], evidence: [] });
  }
  const open = out.filter((a) => a.state === 'open').slice(0, MOST.open);
  const done = out.filter((a) => a.state === 'done').slice(0, MOST.done);
  return [...open, ...done];
}

/* Overdue, Open and Completed as of a day: Overdue and Open by score then the earliest due date, Completed by the most
   recent. The page runs the same function on the day it is opened, so an item turns overdue without a new run.
   An open item more than STALE_DAYS past its due date is clean-up (close it or give it a new date), oldest first:
   a task nobody has touched since September is not what to deal with first on a call. */
export function groupActions(actions, today) {
  const rank = (a, b) => (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || str(a.due || '9999').localeCompare(str(b.due || '9999')) || str(a.text).localeCompare(str(b.text));
  const list = Array.isArray(actions) ? actions : [];
  const cut = isDay(today) ? addDays(today, -STALE_DAYS) : '';
  const stale = (a) => a.state === 'open' && Boolean(a.due) && Boolean(cut) && a.due < cut;
  return {
    overdue: list.filter((a) => a.state === 'open' && a.due && a.due < today && !stale(a)).sort(rank),
    open: list.filter((a) => a.state === 'open' && !(a.due && a.due < today)).sort(rank),
    done: list.filter((a) => a.state === 'done').sort((a, b) => str(b.done_on).localeCompare(str(a.done_on))),
    stale: list.filter(stale).sort((a, b) => str(a.due).localeCompare(str(b.due)) || str(a.text).localeCompare(str(b.text))),
  };
}

export function validateBrief(out, ctx) {
  if (!out || typeof out !== 'object') return null;
  const d = out.detail && typeof out.detail === 'object' ? out.detail : {};
  const recs = (v) => ids(v).filter((id) => ctx.records.has(id));
  const theirs = (id) => { const r = ctx.records.get(id); return Boolean(r && (r.who === 'them' || r.who === 'call')); };
  const why = out.why && typeof out.why === 'object' ? out.why : {};
  const whySrc = recs(why.src);
  /* "Stated" needs their own words behind it: their message or a call. Anything else is our reading of it. */
  const stated = str(why.kind) === 'stated' && whySrc.some(theirs);
  const personal = [];
  for (const p of Array.isArray(d.personal) ? d.personal : []) {
    const text = oneLine(p && p.text);
    const src = recs(p && p.src).filter(theirs);
    if (!text || !src.length || PERSONAL_BAN.test(text) || personal.length >= MOST.personal) continue;
    personal.push({ text, src: src.slice(0, 2) });
  }
  const brief = {
    stage: prose(out.stage),
    who: prose(out.who),
    last_told: prose(out.last_told),
    why: { kind: stated ? 'stated' : 'inferred', text: prose(why.text), ask: prose(why.ask), src: whySrc.slice(0, 6) },
    open: prose(out.open),
    lead: prose(out.lead),
    validate: prose(out.validate),
    ask: prose(out.ask),
    outcome: prose(out.outcome),
    attention: prose(out.attention),
    detail: {
      person: prose(d.person), personal,
      company: prose(d.company), ecosystem: prose(d.ecosystem), priority: prose(d.priority),
      fit: prose(d.fit), mutual: prose(d.mutual),
      questions: (Array.isArray(d.questions) ? d.questions : []).map(oneLine).filter(Boolean).slice(0, MOST.questions),
      proof: prose(d.proof),
    },
    actions: validateActions(out.actions, ctx),
    gaps: (Array.isArray(out.gaps) ? out.gaps : []).map(oneLine).filter(Boolean).slice(0, MOST.gaps),
  };
  if (!brief.who && !brief.open) return null;
  return brief;
}

/* Company research may keep only sources the search really returned. */
export function validateResearch(out, urls) {
  if (!out || typeof out !== 'object') return null;
  const ok = new Set([...urls].map((u) => str(u)));
  const sources = [];
  for (const s of Array.isArray(out.sources) ? out.sources : []) {
    const url = str(s && s.url).trim();
    if (!/^https:\/\//i.test(url) || !ok.has(url) || sources.some((x) => x.url === url) || sources.length >= MOST.sources) continue;
    sources.push({ title: str(s.title).replace(/\s+/g, ' ').trim().slice(0, 90) || new URL(url).hostname, url });
  }
  const r = { found: out.found === true && sources.length > 0, what: prose(out.what), products: prose(out.products), customers: prose(out.customers), news: prose(out.news), person: prose(out.person), sources };
  if (!r.found) return { found: false, what: '', products: '', customers: '', news: '', person: '', sources: [] };
  return r;
}

/* The brief used for a meeting is the last one written before that meeting started. It is set once, when a run first
   sees the meeting as started, and never rewritten, so a later run cannot change what was in front of the team. */
export function freezeUsed(used, brief, meetings, nowMs) {
  const out = {};
  const today = ctDay(nowMs);
  for (const [day, v] of Object.entries(used || {})) if (isDay(day) && day >= addDays(today, -USED_DAYS)) out[day] = v;
  for (const m of (meetings || []).filter((x) => x.t <= nowMs).sort((a, b) => a.t - b.t)) {
    if (out[m.day] || m.day < addDays(today, -USED_DAYS)) continue;
    if (brief && brief.at && Date.parse(brief.at) <= m.t) out[m.day] = brief;
  }
  return out;
}

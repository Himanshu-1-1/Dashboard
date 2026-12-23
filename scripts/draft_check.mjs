// What a suggested message may not contain, checked in code after the model has written it (scripts/fn_drafts.mjs;
// Hemang, Dec 23, 2026). Pure rules, no network and no files, tested in tests/draft-check.test.mjs.
//
// Every check here is a fault that was really in the 247 email drafts read that day: "[link]" left in the text, "a quick
// yes is plenty", "Founder Network" named to the person it files, "let's talk Monday" in a message read on Thursday, a
// time for a call nobody had looked up, a thank-you for a meeting that had not happened, a promise of a document nobody
// had offered. A message with one of them goes back to the model once with the faults named; whatever is still there after
// that is told to the person sending it, never hidden.
import { LINKS } from '../backend/voice.mjs';
import { similarity, stripSignature, tokens } from './draft_learn.mjs';

const str = (v) => (v == null ? '' : String(v));
const quote = (t) => str(t).replace(/\s+/g, ' ').trim().slice(0, 80);

/* ---------- links ---------- */
const bareUrl = (u) => str(u).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[.,;:!?)\]'"’”]+$/, '').replace(/\/+$/, '');
const ALLOWED = LINKS.map((l) => bareUrl(l.url));
const URL_RE = /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+/gi;
const DOMAIN_RE = /\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|ai|us|co|in|dev|app|biz|info)\b(?:\/[^\s<>"]*)?/gi;

/* ---------- days and times ---------- */
const MONTHS = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sept?(?:ember)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const MON = MONTHS.join('|');
const monthOf = (w) => MONTHS.findIndex((m) => new RegExp(`^(?:${m})$`, 'i').test(w)) + 1;
/* Every calendar day a text names, as month-day: "January 8", "8 Jan", "Jan 8th", "1/8" and 2027-01-08. */
export function daysNamed(text) {
  const t = str(text); const out = new Set();
  const put = (m, d) => { const mm = Number(m); const dd = Number(d); if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) out.add(`${mm}-${dd}`); };
  for (const x of t.matchAll(/\b\d{4}-(\d\d)-(\d\d)\b/g)) put(x[1], x[2]);
  for (const x of t.matchAll(new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])`, 'gi'))) put(monthOf(x[1]), x[2]);
  for (const x of t.matchAll(new RegExp(`(?<![\\d:/])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})\\b`, 'gi'))) put(monthOf(x[2]), x[1]);
  for (const x of t.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?(?![\d/])/g)) put(x[1], x[2]);
  return out;
}
/* Every time of day a text names, as minutes and am or pm: "10 AM", "10:00am", "4.30 p.m.". */
export function timesNamed(text) {
  const out = new Set();
  for (const x of str(text).matchAll(/\b(\d{1,2})(?:[:.](\d\d))?\s*([ap])\.?\s?m\b/gi)) out.add(`${Number(x[1])}:${x[2] || '00'}${x[3].toLowerCase()}`);
  return out;
}
const WD = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
/* A day that means something else by the time the message is sent. A weekday beside its date is fine. */
const RELATIVE = new RegExp(`\\b(?:tomorrow|yesterday|tonight|(?:this|earlier this|later this) (?:morning|afternoon|evening|week|weekend)|(?:next|last|this past|this coming|the coming) (?:week|weekend|month|${WD})|earlier today|later today|(?:${WD})(?!,?\\s+(?:the\\s+)?(?:\\d|(?:${MON})\\b)))\\b`, 'i');
const DATED_BEFORE = new RegExp(`(?:${MON})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*\\(?$`, 'i'); /* "January 8 (Thursday)" */

/* ---------- wording ---------- */
/* Telling them how little they may write back. */
const FORMULA = [
  /\b(?:yes|no|line|liner|word|words|sentence|sentences|reply|note|answer|response|text|thumbs[- ]up|minute)\b[^.?!\n]{0,40}\b(?:is|are|will be|would be|'s|’s) (?:more than |quite )?(?:plenty|enough|sufficient|fine|perfect|all (?:i|we) need|all it takes)\b/i,
  /\b(?:one|a|a single|just a|just one|two)[- ](?:line|word|liner|sentence)s?(?: or two)?\b[^.?!\n]{0,50}\b(?:works?|will do|would do|is good|does it|helps?|tells? (?:me|us))\b/i,
  /\b(?:quick|simple|short|one[- ]word|one[- ]line) (?:yes|no\b|yes or no|yes\/no)/i,
  /\bone[- ](?:word|line|liner) (?:reply|answer|response|note|text)\b/i,
  /\bno need (?:for|to)\b[^.?!\n]{0,40}\b(?:long|reply|respond|detail\w*|elaborate|full)\b/i,
  /\beven (?:just )?(?:a|one) (?:quick|short|single|brief|word|line|sentence|yes)\b/i,
];
/* How we file people, or that we hold a file at all. */
const FILED = [
  /\bfounder network\b/i, /\bB2B (?:campaign|list|pipeline|tag|partner list)\b/i, /\bP(?:1|3|5|9|11|33|99)\b/, /\bpriority (?:1|3|5|9|11|33|99)\b/i,
  /\b(?:our|the) (?:CRM|dashboard|database)\b/i, /\b(?:our|the) (?:records|system|files?) (?:show|say|have|has|list|indicate)s?\b/i,
  /\bvouch(?:es|ed)? for you\b/i, /\bon (?:our|my) (?:outreach |call )?list\b/i,
];
const FILLER = /\bhope (?:this|my) (?:e-?mail|message|note)\b|\bfinds? you well\b|\bjust (?:checking|following|circling|touching|reaching)\b|\b(?:wanted|writing|write|thought i(?:'|’)?d) to (?:reach out|touch base|circle back|check in)\b|\breaching out (?:to|because|about|as|regarding)\b|\btouching base\b|\bcircling back\b/i;
/* Opening on who we are. */
const US_FIRST = /^(?:(?:i(?:'|’)?m|i am|this is|my name is|it(?:'|’)?s) (?:mack|shruti|hemang|himanshu|vansh|with |from |at |the (?:founder|ceo))|(?:here )?at (?:tech transpire|true lean)|(?:tech transpire|true lean(?: solutions)?|tls|we) (?:is |are |helps? |works? |builds? |offers? |provides? |speciali[sz]\w+ ))/i;
/* Something new offered on our behalf. */
const OFFER = /\b(?:i|we)(?:'ll|’ll| will| can| could|'d be (?:happy|glad) to|’d be (?:happy|glad) to| would be (?:happy|glad) to| am (?:happy|glad) to| are (?:happy|glad) to)\s+(?:also |then |gladly )?(?:send|share|forward|put together|pull together|prepare|draft|write up|mock up|build|introduce|connect you|make (?:an|the) intro\w*|set up)\b[^.?!\n]*/i;
const THANKS_MET = /\b(?:thank(?:s| you)[^.?!\n]{0,30}\bfor (?:the|our|today(?:'|’)?s|your time (?:on|in|at) (?:the|our))|(?:great|good|nice|lovely|wonderful) (?:meeting|speaking|talking) (?:with )?(?:you )?(?:on|at|during) (?:the|our)|enjoyed (?:the|our)) (?:\w+ )?(?:call|meeting)\b/i;
const GENERIC_SUBJECT = /^(?:re:\s*)?(?:a |one |just a )?(?:quick |short |brief |friendly )*(?:hello|hi|hey|question|note|update|chat|catch[- ]?up|catching up|check[- ]?in|checking in|follow(?:ing)?[- ]?up|touching base|reconnecting|connecting|staying in touch|introduction|intro|next steps?|thank you|thanks|reminder|our (?:call|conversation|chat|meeting|discussion))[.!?]*$/i;

const greetingOf = (body) => { const l = str(body).trim().split('\n')[0].trim(); return /^(?:hi|hey|hello|dear|good (?:morning|afternoon|evening))\b/i.test(l) || /^[\p{Lu}][\p{L}.'’-]*(?: [\p{Lu}][\p{L}.'’-]*)?,\s*$/u.test(l) ? l : ''; };
/* The first sentence after the greeting. */
function openingOf(body) {
  let t = str(body).trim();
  const g = greetingOf(t);
  if (g) t = t.slice(t.split('\n')[0].length).trim() || t.replace(/^(?:hi|hey|hello|dear)\b[^,\n]*,\s*/i, '');
  else t = t.replace(/^[\p{Lu}][\p{L}.'’-]*,\s+/u, '');
  return t.split(/(?<=[.!?])\s+|\n/)[0] || '';
}

/* ---------- the check ----------
   `c`: { message, subject, channel, from (the teammate), known (they have written to us or met us), met (a meeting or
   call with them is on record), records (everything the model was shown: facts, history), ours (our last message to them),
   offerOk (the offer's own sentence was found in the records), free (a learned rule or a note sets the greeting or the
   sign-off), inThread (the subject is the thread's) }.
   Returns [{ k, say, hard }]: `say` tells the model, and `hard` marks what must never reach the person as it is. */
export function problems(c) {
  const out = []; const add = (k, say, hard = false) => { if (!out.some((p) => p.k === k)) out.push({ k, say, hard }); };
  const message = str(c.message); const records = str(c.records); const email = c.channel === 'Email';
  const body = stripSignature(message);
  const hole = /\[[^\]\n]{1,60}\]|\{[^}\n]{1,60}\}|<[^>\n]{2,60}>|\bX{2,}\b|\bTBD\b|\binsert (?:name|date|link|time|your)\b/i.exec(`${str(c.subject)}\n${message}`);
  if (hole) add('placeholder', `It holds a placeholder, "${quote(hole[0])}". Leave out what is missing, or use one of the links you were given.`, true);
  const inRecords = records.toLowerCase();
  const urls = (message.match(URL_RE) || []).map(bareUrl);
  const domains = (message.replace(URL_RE, ' ').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' ').match(DOMAIN_RE) || []).map(bareUrl);
  const strange = [...urls.filter((u) => !ALLOWED.some((a) => u === a || u.startsWith(a + '/'))), ...domains.filter((d) => !ALLOWED.some((a) => a.startsWith(d)) && !inRecords.includes(d))];
  if (strange.length) add('link', `It holds a link that is not one of the links you were given: "${quote(strange[0])}". Links are taken out of the records, so this one is made up.`, true);
  const detail = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(message) || /(?<![\d/#])\+?\d[\d\s().-]{8,}\d(?![\d/])/.exec(message.replace(URL_RE, ' '));
  if (detail) add('contact', 'It holds an email address or a phone number. Those are taken out of the records, so this one is made up. Leave it out.', true);
  const filed = FILED.map((re) => re.exec(`${str(c.subject)}\n${message}`)).find(Boolean);
  if (filed) add('filing', `It uses our own filing words, "${quote(filed[0])}". They mean nothing to the person and must never be said to them.`, true);
  const formula = FORMULA.map((re) => re.exec(body)).find(Boolean);
  if (formula) add('formula', `It tells them how short their answer can be: "${quote(formula[0])}". Take that out: ask the question or say the next step, and stop.`);
  for (const x of body.matchAll(new RegExp(RELATIVE.source, 'gi'))) {
    if (DATED_BEFORE.test(body.slice(0, x.index))) continue;
    add('relative', `"${quote(x[0])}" will mean another day by the time this is sent. Write the date itself, or say it without a day.`);
    break;
  }
  const known = daysNamed(records);
  const newDay = [...daysNamed(body.replace(URL_RE, ' '))].find((d) => !known.has(d));
  if (newDay) add('date', `It names a date that is in none of the records (month and day ${newDay.replace('-', '/')}). Use only dates the records hold.`);
  const clock = timesNamed(records);
  if ([...timesNamed(body)].some((t) => !clock.has(t))) add('time', 'It names a time of day that is in none of the records. Nobody has checked a calendar: leave the time out.');
  if (c.known && US_FIRST.test(openingOf(body))) add('us_first', `It opens on us: "${quote(openingOf(body))}". They know who we are. Open on them: what they said, asked or are working on.`);
  const filler = FILLER.exec(body);
  if (filler) add('filler', `"${quote(filler[0])}" says nothing. Start with the reason for writing.`);
  const offer = OFFER.exec(body);
  if (offer && !c.offerOk && !(body.match(URL_RE) || []).length) add('offer', `It offers something on our behalf: "${quote(offer[0])}". Keep it only if a record shows we said we would, and copy that sentence into offer_quote. Otherwise take it out.`);
  if (!c.met && THANKS_MET.test(body)) add('not_met', 'It thanks them for a call or a meeting, and none has taken place on record.', true);
  if (str(c.ours).trim() && tokens(c.ours).length >= 6 && similarity(body, stripSignature(c.ours)) >= 0.75) add('repeat', 'It says almost word for word what our side last sent them. Continue from that message instead.');
  const words = tokens(body).length;
  const most = email ? 260 : c.channel === 'LinkedIn' ? 95 : 70;
  if (words > most) add('long', `It runs ${words} words, which is too long for ${email ? 'an email' : c.channel === 'WhatsApp' ? 'a WhatsApp message' : 'a LinkedIn message'}. Keep what matters to them and cut the rest.`);
  if (email) {
    if (!c.inThread && (!str(c.subject).trim() || GENERIC_SUBJECT.test(str(c.subject).trim()))) add('subject', str(c.subject).trim() ? `The subject "${quote(c.subject)}" could be on any email. Name what this one is about in 3 to 9 words.` : 'The subject is empty. Name what this email is about in 3 to 9 words.');
    if (words < 15) add('short', 'It is too short to be an email. Say what this is about and what happens next, in full sentences.');
    if (!c.free && !greetingOf(message)) add('greeting', 'It has no greeting line.');
    const last = message.trim().split('\n').map((l) => l.trim()).filter(Boolean).pop() || '';
    if (!c.free && str(c.from) && !new RegExp(`\\b${str(c.from)}\\b`, 'i').test(last)) add('signoff', `It does not end on the sender's own name, ${c.from}.`);
  }
  return out;
}

/* ---------- what goes back to the model, and what the sender is told ---------- */
export function fixRequest(list, was) {
  return `\n\n<your_last_version>\n${str(was.subject) ? `Subject: ${was.subject}\n\n` : ''}${was.message}\n</your_last_version>\n\nThat version cannot go out as it stands:\n${list.map((p) => `- ${p.say}`).join('\n')}\n\nWrite the message again with each of these put right, and keep everything about it that was good. For this answer reply with JSON holding only these keys: {"subject":"","message":"","offer_quote":"","check":""}. Write line breaks as \\n and never use the double quote character inside a value.`;
}
const TOLD = {
  placeholder: 'a gap is still marked in the text', link: 'it holds a link nobody has checked', contact: 'it holds an address or a number nobody has checked', filing: 'it uses one of our internal labels',
  relative: 'it names a day without its date', date: 'it names a date that is not on record', time: 'it names a time nobody has checked', offer: 'it offers something the records do not show we promised', not_met: 'it thanks them for a meeting that is not on record',
};
/* One line for the "Check first" under a draft, for the faults a sender has to know about; the rest are style. */
export function tellSender(list) {
  const said = (list || []).map((p) => TOLD[p.k]).filter(Boolean).join('; ');
  return said ? `${said[0].toUpperCase()}${said.slice(1)}.` : '';
}

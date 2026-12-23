// What a suggested message may not contain, checked in code after the model has written it (scripts/fn_drafts.mjs;
// Hemang, Dec 23, 2026). Pure rules, no network and no files, tested in tests/draft-check.test.mjs.
//
// Every check here is a fault that was really in the 247 email drafts read that day: "[link]" left in the text, "a quick
// yes is plenty", "Founder Network" named to the person it files, "let's talk Monday" in a message read on Thursday, a
// time for a call nobody had looked up, a thank-you for a meeting that had not happened, a promise of a document nobody
// had offered. A message with one of them goes back to the model once with the faults named; whatever is still there after
// that is told to the person sending it, never hidden.
//
// The first forty drafts written with those checks were read one by one the same day. What they still let through is
// checked here too: "today's meeting" read a day later, a sender named in their own email, an amount nobody had put to the
// person, and a check line that doubted what the message had just said (four in five of them did).
import { LINKS, SUBJECT_RULE } from '../backend/voice.mjs';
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
const RELATIVE = new RegExp(`\\b(?:tomorrow|yesterday|tonight|last night|(?:this|earlier this|later this) (?:morning|afternoon|evening|week|weekend)|(?:next|last|this past|this coming|the coming) (?:week|weekend|month|${WD})|earlier today|later today|(?:${WD})(?!,?\\s+(?:the\\s+)?(?:\\d|(?:${MON})\\b)))\\b`, 'i');
/* "today" beside the thing that happens or happened that day; on its own ("nothing to add today") it stays true. */
const EVENT = 'call|meeting|demo|check[- ]in|session|invite|appointment|talk(?:ing)?|speak(?:ing)?|spoke|met|meet|see(?:ing)? you|connect(?:ing)?';
const TODAY = new RegExp(`\\btoday(?:'|’)s\\b|\\b(?:by|until|before|from) today\\b|\\btime today\\b|\\btoday (?:at|from|around)\\b|\\b(?:${EVENT})\\b[^.?!\\n]{0,40}\\btoday\\b|\\btoday\\b[^.?!\\n]{0,40}(?:\\b(?:call|meeting|demo|check[- ]in|session)\\b|\\b\\d{1,2}(?::\\d\\d)?\\s*[ap]\\.?m\\b)`, 'i');
const DATED_BEFORE = new RegExp(`(?:${MON})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*\\(?$`, 'i'); /* "January 8 (Thursday)" */

/* ---------- amounts ---------- */
const MULT = { k: 1e3, m: 1e6, mm: 1e6, million: 1e6, thousand: 1e3 };
const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|mm?|million|thousand)?\b|\b(\d[\d,]*(?:\.\d+)?)\s?(k|million|thousand)?\s?(?:dollars|usd)\b|\b(\d+(?:\.\d+)?)\s?(?:%|percent\b)/gi;
/* The money and the percentages a text names: [{ said: "$65", n: 65 }]. */
export function amountsNamed(text) {
  return [...str(text).matchAll(MONEY)].map((x) => ({ said: x[0].trim(), n: Number(str(x[1] || x[3] || x[5]).replace(/,/g, '')) * (MULT[str(x[2] || x[4]).toLowerCase()] || 1) })).filter((x) => Number.isFinite(x.n));
}
/* Every number a text holds, written any way, so "65 an hour" in a call covers "$65" in the message. */
const numbersIn = (text) => new Set([...str(text).matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(k|mm?|million|thousand)?\b/gi)].map((x) => Number(x[1].replace(/,/g, '')) * (MULT[str(x[2]).toLowerCase()] || 1)));
/* What the sender is told when a message puts a figure to someone: only a person can say it is final. */
export function moneyLine(message) {
  const said = [...new Set(amountsNamed(message).map((x) => x.said))];
  return said.length ? `It gives ${said.length === 1 ? 'a figure' : 'figures'} (${said.slice(0, 3).join(', ')}): make sure ${said.length === 1 ? 'it is' : 'they are'} final.` : '';
}

/* ---------- the check line ----------
   It is for what only the sender can settle: a question of theirs that nothing on record answers, a file to attach, a
   choice the message leaves open. A line that doubts the message itself means the message says too much, so it goes back;
   a remark that asks nothing of the sender is left out (Dec 23, 2026: of forty drafts 36 carried a line, 29 of them
   doubts the sender had no way to settle and most of the rest remarks). */
const HANDS_OVER = /\b(?:attach(?:ed|ment|ing)?|paste|add the (?:link|file|document))\b/i;
const UNANSWERED = /\b(?:(?:he|she|they)(?: also)? (?:asked|asks|wants?|wanted) (?:to know|whether|what|when|how|who|which|if|for|about)|(?:his|her|their) question|no answer|nothing on record (?:answers|says)|(?:not|never) answered|unanswered)\b/i;
const CHOICE = /\b(?:your (?:call|choice)|(?:for you|yours|you) to (?:decide|choose)|you (?:decide|choose)|decide whether|choose (?:between|whether|which))\b/i;
const HARD_DOUBT = /\b(?:confirm|verify|double[- ]?check|make sure|be sure|reword)\b/i;
const DOUBT = /\b(?:check (?:that|whether|if|the|with)|adjust (?:it|this|the)|change (?:it )?to|drop (?:it|this|that|the)|(?:only send|send (?:this|it) (?:only|once))|still (?:fits?|holds?|stands?|applies|pending)|already (?:has|have|had|happened|answered|sent|went|gone)|not sure|unsure|unclear|uncertain|may (?:be|have|not)|might (?:be|have|not)|could be (?:wrong|out of date)|left (?:it|this|that) out|(?:is|was|are|were) not (?:shown|visible|on record|in the records?)|(?:records?|history|notes?|facts?) (?:do|does|did) not (?:say|show))\b/i;
const sentences = (v) => str(v).split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
/* 'empty', 'fine', 'doubt', or 'talk' for a remark that asks nothing. A sentence that hands a file over is set aside
   first, so it neither counts as a doubt nor excuses one beside it. */
export function checkKind(check) {
  const all = sentences(check); if (!all.length) return 'empty';
  const rest = all.filter((x) => !HANDS_OVER.test(x)).join(' ');
  if (!rest) return 'fine';
  if (HARD_DOUBT.test(rest)) return 'doubt';
  if (UNANSWERED.test(rest) || CHOICE.test(rest)) return 'fine';
  return DOUBT.test(rest) ? 'doubt' : 'talk';
}
export const doubts = (check) => checkKind(check) === 'doubt';
/* What the sender is shown of it: the sentences that ask something of them. */
export const checkLine = (check) => sentences(check).filter((x) => HANDS_OVER.test(x) || UNANSWERED.test(x) || CHOICE.test(x) || HARD_DOUBT.test(x) || DOUBT.test(x)).join(' ');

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
   sign-off), inThread (the subject is the thread's), check (the line written for the sender), to (the name they go by),
   written (the records without what was only said on a call or noted by us, for the amounts) }.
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
  const dayText = `${c.inThread ? '' : str(c.subject)}\n${body}`;
  for (const re of [RELATIVE, TODAY]) {
    for (const x of dayText.matchAll(new RegExp(re.source, 'gi'))) {
      if (DATED_BEFORE.test(dayText.slice(0, x.index))) continue;
      add('relative', `"${quote(x[0])}" will mean another day by the time this is sent. Write the date itself, or say it without a day.`);
      break;
    }
  }
  const known = daysNamed(records);
  const newDay = [...daysNamed(dayText.replace(URL_RE, ' '))].find((d) => !known.has(d));
  if (newDay) add('date', `It names a date that is in none of the records (month and day ${newDay.replace('-', '/')}). Use only dates the records hold.`);
  const clock = timesNamed(records);
  if ([...timesNamed(dayText)].some((t) => !clock.has(t))) add('time', 'It names a time of day that is in none of the records. Nobody has checked a calendar: leave the time out.');
  const figures = numbersIn(records);
  const named = amountsNamed(message); const made = named.find((x) => !figures.has(x.n));
  const written = c.written == null ? null : numbersIn(c.written); const heard = written && named.find((x) => !written.has(x.n));
  if (made) add('amount', `It names an amount that is in none of the records: "${quote(made.said)}". Never work out or guess a price, a rate or a share. Leave it out.`, true);
  else if (heard) add('amount_heard', `It puts "${quote(heard.said)}" in writing, and that figure was only said on a call or noted by us. Refer to what was discussed with no figure.`);
  if (str(c.from)) {
    /* the sender's own name belongs in the sign-off, and in the one line of a first note that says who is writing */
    const own = new RegExp(`(?<!\\b(?:i(?:'|’)?m|i am|this is|my name is|it(?:'|’)?s) )\\b${str(c.from)}\\b`, 'i');
    const inside = body.trim().replace(new RegExp(`[\\s,.!-]*\\b${str(c.from)}\\b[\\w .'’-]{0,24}$`, 'i'), '').replace(/\S+@\S+/g, ' ').replace(URL_RE, ' ');
    /* a first note may open on who is writing ("Mack here, from Tech Transpire") */
    if (own.test(c.known ? inside : inside.slice(140))) add('own_name', `It names the sender, ${c.from}, inside the message. The sender is "I" and the team is "we".`);
  }
  if (doubts(c.check)) add('doubt', `Your check line doubts the message: "${str(c.check).replace(/\s+/g, ' ').trim().slice(0, 240)}". The sender cannot look that up. Take whatever it doubts out of the message, or say it only as far as the records carry it. Then leave the check line empty, unless they asked something nothing on record answers, a file has to be attached, or the message leaves a choice only the sender can make.`);
  if (c.known && US_FIRST.test(openingOf(body))) add('us_first', `It opens on us: "${quote(openingOf(body))}". They know who we are. Open on them: what they said, asked or are working on.`);
  const filler = FILLER.exec(body);
  if (filler) add('filler', `"${quote(filler[0])}" says nothing. Start with the reason for writing.`);
  const offer = OFFER.exec(body);
  if (offer && !c.offerOk && !(body.match(URL_RE) || []).length) add('offer', `It offers something on our behalf: "${quote(offer[0])}". Keep it only if a record shows we said we would, and copy that sentence into offer_quote. Otherwise take it out.`);
  if (!c.met && THANKS_MET.test(body)) add('not_met', 'It thanks them for a call or a meeting, and none has taken place on record.', true);
  if (str(c.ours).trim() && tokens(c.ours).length >= 6 && similarity(body, stripSignature(c.ours)) >= 0.75) add('repeat', 'It says almost word for word what our side last sent them. Continue from that message instead.');
  const words = tokens(body).length;
  const most = email ? 260 : c.channel === 'LinkedIn' ? 95 : 70;
  const a = { Email: 'an email', LinkedIn: 'a LinkedIn message', WhatsApp: 'a WhatsApp message', Text: 'a text message' }[c.channel] || 'a chat message';
  if (words > most) add('long', `It runs ${words} words, which is too long for ${a}. Keep what matters to them and cut the rest.`);
  if (email) {
    const subject = str(c.subject).trim();
    if (!c.inThread && !subject) add('no_subject', 'The subject is empty. Name what this email is about in 3 to 9 words.');
    else if (!c.inThread && GENERIC_SUBJECT.test(subject)) add('subject', `The subject "${quote(subject)}" could be on any email. Name what this one is about in 3 to 9 words.`);
    if (words < 15) add('short', 'It is too short to be an email. Say what this is about and what happens next, in full sentences.');
    if (!c.free && !greetingOf(message)) add('greeting', 'It has no greeting line.');
    const hi = /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\s+([^,\n!:]{2,40})[,!:]/i.exec(message);
    if (!c.free && str(c.to) && hi && hi[1].trim().toLowerCase() !== str(c.to).trim().toLowerCase()) add('name', `It greets them as "${quote(hi[1].trim())}". They go by ${str(c.to).trim()}.`);
    const last = message.trim().split('\n').map((l) => l.trim()).filter(Boolean).pop() || '';
    if (!c.free && str(c.from) && !new RegExp(`\\b${str(c.from)}\\b`, 'i').test(last)) add('signoff', `It does not end on the sender's own name, ${c.from}.`);
  }
  return out;
}

/* ---------- what goes back to the model, and what the sender is told ---------- */
export function fixRequest(list, was) {
  return `\n\n<your_last_version>\n${str(was.subject) ? `Subject: ${was.subject}\n\n` : ''}${was.message}\n</your_last_version>\n\nThat version cannot go out as it stands:\n${list.map((p) => `- ${p.say}`).join('\n')}\n\nWrite the message again with each of these put right, and keep everything about it that was good. For this answer reply with JSON holding only these keys: {"subject":"","message":"","offer_quote":"","check":""}. Write line breaks as \\n and never use the double quote character inside a value.`;
}
/* A missing or empty-handed subject is asked for on its own, and the message stays as it is. */
export const aboutSubject = (f) => f.k === 'subject' || f.k === 'no_subject';
export const SUBJECT_SYSTEM = `You write the subject line of one email that a teammate is about to send. It names only what the email itself says.
${SUBJECT_RULE}
Plain US English, no dashes, and a date as a date (January 8), never as today or tomorrow.
Reply with JSON only, with no double quote character inside a value: {"same_thread":"yes|no","subject":""}`;
export function subjectRequest(message, thread) {
  return `<email>\n${message}\n</email>\n\n${thread ? `The latest email thread with this person is titled "${thread}". When this email continues that subject, answer same_thread with yes and leave the subject empty. Otherwise answer no and write` : 'Answer same_thread with no and write'} the subject.`;
}
const TOLD = {
  placeholder: 'a gap is still marked in the text', link: 'it holds a link nobody has checked', contact: 'it holds an address or a number nobody has checked', filing: 'it uses one of our internal labels',
  relative: 'it names a day without its date', date: 'it names a date that is not on record', time: 'it names a time nobody has checked', offer: 'it offers something the records do not show we promised', not_met: 'it thanks them for a meeting that is not on record',
  amount: 'it names an amount that is not on record', no_subject: 'it still needs a subject line',
};
/* One line for the "Check first" under a draft, for the faults a sender has to know about; the rest are style. */
export function tellSender(list) {
  const said = (list || []).map((p) => TOLD[p.k]).filter(Boolean).join('; ');
  return said ? `${said[0].toUpperCase()}${said.slice(1)}.` : '';
}

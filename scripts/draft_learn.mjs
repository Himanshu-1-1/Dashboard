// What the suggested messages learn from what the team actually sends (Hemang, Dec 17, 2026). Pure rules, no network and
// no files, so the daily drafts job (scripts/fn_drafts.mjs) and the tests run the same code.
//
// The model itself cannot be retrained from here. What changes is what the job hands it for the next draft:
//   - a note about one person, after one message to them was sent differently from its draft;
//   - a rule for one teammate's voice, after the same change shows up in SET.senderMin of their sent messages;
//   - a rule for one kind of situation, after the same change shows up in SET.sitMin messages to SET.sitPeople people.
// A rule is one of a fixed list of small changes (TAGS): shorter, no call ask, a different greeting and so on. Which
// change a sent message made is worked out here where it can be counted (length, greeting, sign-off, a call ask, a
// closing question), and by the model only for the few that need reading (warmer, plainer, more specific). So one
// message never rewrites how drafts are written; it takes a pattern.
// How a message is written (length, greeting, sign-off, tone) is the teammate's voice on that channel, so those
// changes can only become a rule for that teammate and channel. What a message asks for and says (a call ask, a
// closing question, how specific it is) belongs to the situation, so those can only become a rule for that kind of
// situation, whoever writes.
//
// Every channel is its own school (Hemang, Dec 23, 2026: "based on where we talk with someone (texts, email, linkedin etc)
// we may have different kind of message that we send"). How a teammate writes is learned per channel, what lands in a kind
// of situation is learned per channel, a draft is modeled on real messages from its own channel, and its length comes from
// what the person writes there. A screenshot of a chat does not say which app it shows, so it stands on its own ("Chat")
// and teaches no channel anything.
//
// Dec 23, 2026 (Hemang asked for better email drafts, so the first six days of learning were read): 85 messages had been
// compared, and nearly all of the 16 rules in force came from two holiday messages sent to dozens of people on LinkedIn.
// Those rules then shaped emails. So since then:
//   - a message sent in the same words to several people teaches nothing (the names are taken out before the words are
//     compared, which is what had hidden them), neither here nor as a note about the person;
//   - what each channel teaches is kept apart (KINDS ends in the channel: _email, _whatsapp, _text; LinkedIn has none);
//   - a comparison counts toward a rule only when the draft was written with the instructions still in use (`pv`), since a
//     change to an older kind of draft says nothing about the new one. It stays in the weekly numbers.
//
// Node standard library only.
import { createHash } from 'node:crypto';

export const SET = {
  keepDrafts: 3, /* earlier drafts remembered per person */
  pairDays: 14, /* a sent message is compared with a draft written at most this many days before it */
  asIs: 0.9, /* word-for-word likeness at or above this is "sent as drafted" */
  edited: 0.45, /* at or above this the draft was edited; below it, rewritten */
  windowDays: 120, /* evidence older than this no longer supports a rule */
  senderMin: 5, senderShare: 0.25, /* one teammate's voice: the change in 5 of their messages, and a quarter of them */
  sitMin: 3, sitPeople: 2, sitShare: 0.25, /* one kind of situation: 3 messages to 2 different people */
  reverseMin: 3, /* a rule lapses when the team undoes it this many times */
  maxRules: 20,
  notesPerPerson: 4, noteDays: 365,
  examples: 3, exMin: 40, exMax: 900, exMaxEmail: 1800, exDays: 240, massTo: 3, answeredDays: 14,
  lenClip: [0.6, 1.4],
  pairsKeepDays: 400,
  minSentWords: 4,
};

const str = (v) => (v == null ? '' : String(v));
export const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
const DAY = 864e5;

/* ---------- reading a message ---------- */
const SUBJECT_RE = /^\s*subject:[^\n]*\n+/i;
export const bodyOf = (text) => str(text).replace(/\r\n?/g, '\n').replace(SUBJECT_RE, '').trim();
export const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const tokens = (text) => bodyOf(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9'\s]+/g, ' ').split(/\s+/).filter(Boolean);

/* Word-for-word likeness, 0 to 1: one minus the share of words that would have to change (edit distance over words). */
export function similarity(a, b) {
  const x = tokens(a); const y = tokens(b);
  if (!x.length && !y.length) return 1;
  if (!x.length || !y.length) return 0;
  let prev = new Array(y.length + 1); let cur = new Array(y.length + 1);
  for (let j = 0; j <= y.length; j += 1) prev[j] = j;
  for (let i = 1; i <= x.length; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= y.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}

/* An email as the feed keeps it can end on a signature block (name, title, company, a number). Only the message is
   compared: everything after the sign-off name goes. */
const SIGN_WORD = /^(thanks(?: so much| a lot| again)?|thank you(?: so much| again)?|many thanks|regards|best regards|kind regards|warm regards|best|all the best|cheers|sincerely|warmly|talk soon|take care)[,.! ]*$/i;
/* "Thanks, Mack" on one line: a sign-off word, then a name */
const SIGN_INLINE = { exec: (line) => { const m = /^([A-Za-z ]{3,24})[,!]\s+(.+)$/.exec(str(line).trim()); return m && SIGN_WORD.test(m[1].trim()) && NAME_LINE.test(m[2].trim()) ? [m[0], m[1].trim(), m[2].trim()] : null; }, test: (line) => Boolean(SIGN_INLINE.exec(line)) };
const NAME_LINE = /^[A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,2}$/;
/* Where an email stops being the message: a quoted older mail, a meeting's join block, a phone's tag line, a picture in
   a signature. Everything from the first of them on is not something the sender wrote for this message. */
const TAIL = [
  /^\s*-{2,}\s*(?:original message|forwarded message)\s*-{2,}/i, /^\s*from:\s.+/i, /^\s*on .{6,120}\bwrote:\s*$/i, /^\s*_{8,}\s*$/,
  /^\s*(?:microsoft teams|join the meeting now|join (?:zoom|teams) meeting|meeting id:)/i, /^\s*(?:get outlook for|sent from my|sent via)\b/i,
  /^\s*(?:\[(?:image|cid|inline image)[^\]]*\]|<image[^>]*>)\s*$/i,
];
export const cutTail = (text) => {
  const lines = str(text).split('\n');
  const i = lines.findIndex((l, n) => n > 0 && TAIL.some((re) => re.test(l)));
  return (i > 0 ? lines.slice(0, i) : lines).join('\n').trim();
};
export function stripSignature(text) {
  const lines = cutTail(bodyOf(text)).split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i].trim();
    if (SIGN_INLINE.test(l)) return lines.slice(0, i + 1).join('\n').trim();
    if (SIGN_WORD.test(l)) {
      let j = i + 1; while (j < lines.length && !lines[j].trim()) j += 1;
      if (j < lines.length && NAME_LINE.test(lines[j].trim())) return lines.slice(0, j + 1).join('\n').trim();
      if (j >= lines.length) return lines.slice(0, i + 1).join('\n').trim();
    }
  }
  return lines.join('\n').trim();
}

const GREET_RE = /^(hi|hey|hello|dear|good (?:morning|afternoon|evening))\b/i;
const GREET_NAME = /^[A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*)?\s*[,:]\s*$/;
const GREET_NAME_INLINE = /^[A-Z][\w.'-]*,\s+\S/;
/* a first word that is never somebody's name */
const NOT_NAME = /^(thanks|thank|yes|no|sure|ok|okay|great|well|so|also|sorry|absolutely|perfect|noted|understood|agreed|awesome|congrats|congratulations|happy|hope|quick|just|and|but|first|second|finally|please|sounds|good|got|will|let|looking|following|checking|hi|hey|hello|dear)$/i;
const CALL_RE = /\b(call|calls|meet|meeting|catch up|catch-up|chat|coffee|chai|lunch|zoom|teams|calendar|calendly|schedule|hop on|get on|jump on|\d+\s*(?:-|\s)?\s*min(?:ute)?s?|time (?:this|next) week|connect (?:this|next) week)\b/i;
const ASK_RE = /\?|\b(would|could|can we|can you|shall we|let's|lets|open to|are you free|free (?:this|next)|available|does .{0,30} work|work for you|happy to)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const sentences = (t) => str(t).replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/* The countable shape of one message. */
export function shapeOf(text) {
  const body = stripSignature(text);
  const lines = body.split('\n').map((l) => l.trim());
  const idx = lines.map((l, i) => (l ? i : -1)).filter((i) => i >= 0);
  const first = idx.length ? lines[idx[0]] : '';
  const firstWord = first.split(/[\s,:]+/)[0] || '';
  const g = GREET_RE.exec(first);
  let greet = 'none'; let greetLine = false;
  if (g) { greet = g[1].toLowerCase().startsWith('good') ? 'hello' : g[1].toLowerCase(); greetLine = first.split(/\s+/).length <= 4 && idx.length > 1; }
  else if (idx.length > 1 && GREET_NAME.test(first) && !NOT_NAME.test(firstWord)) { greet = 'name'; greetLine = true; }
  else if (GREET_NAME_INLINE.test(first) && !NOT_NAME.test(firstWord)) greet = 'name';
  let sign = 'none'; let signLines = 0;
  const last = idx.length ? lines[idx[idx.length - 1]] : ''; const before = idx.length > 1 ? lines[idx[idx.length - 2]] : '';
  const inl = SIGN_INLINE.exec(last);
  const word = (w) => { const k = w.toLowerCase(); return /thank/.test(k) ? 'thanks' : /regards/.test(k) ? 'regards' : /best/.test(k) ? 'best' : /cheers/.test(k) ? 'cheers' : 'other'; };
  if (inl) { sign = word(inl[1]); signLines = 1; }
  else if (idx.length > 1 && NAME_LINE.test(last) && last.split(/\s+/).length <= 3 && !/[.!?,]$/.test(last) && !NOT_NAME.test(last.split(/\s+/)[0])) {
    if (SIGN_WORD.test(before)) { sign = word(before); signLines = 2; } else { sign = 'name'; signLines = 1; }
  } else if (idx.length > 1 && SIGN_WORD.test(last)) { sign = word(last); signLines = 1; }
  const from = greetLine ? idx[0] + 1 : 0;
  const to = signLines ? idx[idx.length - signLines] : lines.length;
  const core = lines.slice(from, to).join('\n').trim();
  const sents = sentences(core);
  return {
    words: tokens(body).length, greet, sign,
    callAsk: sents.some((x) => CALL_RE.test(x) && ASK_RE.test(x)),
    endsQ: sents.length > 0 && /\?\s*$/.test(sents[sents.length - 1]),
    emoji: EMOJI_RE.test(body), paras: Math.max(1, core.split(/\n\s*\n/).filter((p) => p.trim()).length),
  };
}

/* ---------- the small changes a rule can be ---------- */
const GREETS = { hi: 'Open with "Hi" and their first name.', hey: 'Open with "Hey" and their first name.', hello: 'Open with "Hello" and their first name.', dear: 'Open with "Dear" and their first name.', name: 'Open with their first name alone and a comma.', none: 'No greeting line: start with the point.' };
const SIGNS = { name: 'Sign off with the first name alone.', thanks: 'Sign off with "Thanks," and the first name.', regards: 'Sign off with "Regards," and the first name.', best: 'Sign off with "Best," and the first name.', cheers: 'Sign off with "Cheers," and the first name.', other: 'Close with a short sign-off line and the first name.', none: 'No sign-off line.' };
export const TAGS = {
  shorter: { label: 'Shorter', text: 'Keep it shorter than the target if in doubt.', opp: 'longer', layer: 'voice' },
  longer: { label: 'Longer', text: 'A fuller message is fine; do not cut it to the bone.', opp: 'shorter', layer: 'voice' },
  emoji: { label: 'Emoji', text: 'One emoji is fine where it fits.', layer: 'voice' },
  one_para: { label: 'One paragraph', text: 'One short paragraph, no line breaks.', layer: 'voice' },
  warmer: { label: 'Warmer', text: 'Warmer and more personal.', model: true, layer: 'voice' },
  plainer: { label: 'Plainer', text: 'Plainer, more casual wording.', model: true, opp: 'more_formal', layer: 'voice' },
  more_formal: { label: 'More formal', text: 'More formal wording.', model: true, opp: 'plainer', layer: 'voice' },
  no_call_ask: { label: 'No call ask', text: 'Do not ask for a call or a meeting unless they asked for one.', opp: 'call_ask', layer: 'situation' },
  call_ask: { label: 'Asks for a call', text: 'Close by proposing a short call.', opp: 'no_call_ask', layer: 'situation' },
  no_question: { label: 'No closing question', text: 'Do not end on a question.', opp: 'question', layer: 'situation' },
  question: { label: 'Ends on a question', text: 'End on one direct question.', opp: 'no_question', layer: 'situation' },
  more_specific: { label: 'More specific', text: 'Name the concrete thing from the last exchange instead of speaking generally.', model: true, layer: 'situation' },
  less_context: { label: 'Less recap', text: 'Skip the recap of what was said before; get to the point.', model: true, layer: 'situation' },
  softer_ask: { label: 'Lighter ask', text: 'Ask for less: one easy question, or none. Never say how short their answer can be.', model: true, opp: 'firmer_ask', layer: 'situation' },
  firmer_ask: { label: 'Firmer ask', text: 'Make the ask direct, with one specific next step.', model: true, opp: 'softer_ask', layer: 'situation' },
};
for (const [k, text] of Object.entries(GREETS)) TAGS['greet:' + k] = { label: 'Greeting: ' + (k === 'none' ? 'none' : k === 'name' ? 'first name' : k[0].toUpperCase() + k.slice(1)), text, family: 'greet', layer: 'voice' };
for (const [k, text] of Object.entries(SIGNS)) TAGS['sign:' + k] = { label: 'Sign-off: ' + (k === 'none' ? 'none' : k === 'name' ? 'first name' : k === 'other' ? 'short line' : k[0].toUpperCase() + k.slice(1)), text, family: 'sign', layer: 'voice' };
/* What a message asks and says can be compared across channels; how it is written cannot. */
export const acrossChannels = (tags) => (tags || []).filter((t) => TAGS[t] && TAGS[t].layer === 'situation');
export const MODEL_TAGS = Object.keys(TAGS).filter((k) => TAGS[k].model);
export const OUTCOMES = ['as_is', 'edited', 'rewritten', 'different'];

/* The changes that can be counted without reading for meaning. `ratio` is how long the sent message ran against the draft. */
export function mechTags(draft, sent) {
  const d = shapeOf(draft); const s = shapeOf(sent); const tags = [];
  const ratio = d.words ? s.words / d.words : 1;
  if (ratio <= 0.7) tags.push('shorter'); else if (ratio >= 1.4) tags.push('longer');
  if (s.greet !== d.greet) tags.push('greet:' + s.greet);
  if (s.sign !== d.sign) tags.push('sign:' + s.sign);
  if (d.callAsk && !s.callAsk) tags.push('no_call_ask'); else if (!d.callAsk && s.callAsk) tags.push('call_ask');
  if (d.endsQ && !s.endsQ) tags.push('no_question'); else if (!d.endsQ && s.endsQ) tags.push('question');
  if (!d.emoji && s.emoji) tags.push('emoji');
  if (d.paras > 1 && s.paras === 1) tags.push('one_para');
  return { tags, ratio: Math.round(ratio * 100) / 100 };
}

/* What happened to the draft. Sent as drafted is decided here by likeness alone; the model is asked only when the
   words differ, and may say the message had another purpose altogether. */
export function outcomeOf(sim, said) {
  if (sim >= SET.asIs) return 'as_is';
  if (said === 'different') return 'different';
  if (said === 'edited' || said === 'rewritten') return sim >= SET.edited ? 'edited' : said;
  return sim >= SET.edited ? 'edited' : 'rewritten';
}

/* ---------- which draft a sent message answers ----------
   `drafts` are the drafts written for one person ({at}), `sent` our side's worded messages to them ({k, at, text}),
   `theirs` the times they wrote. A message pairs with the newest draft written before it, within SET.pairDays. It is
   left unpaired, for good, when they wrote in between (the draft was for an earlier moment), when an earlier message
   already answered that draft, or when it is too short to compare. */
export function pairUp({ drafts = [], sent = [], theirs = [], seen = new Set() }) {
  const ds = drafts.filter((d) => Number.isFinite(d.t)).sort((a, b) => a.t - b.t);
  const out = []; const skipped = []; const used = new Set();
  for (const m of sent.filter((x) => Number.isFinite(x.t) && !seen.has(x.k)).sort((a, b) => a.t - b.t)) {
    const d = [...ds].reverse().find((x) => x.t <= m.t);
    if (!d) continue; /* nothing was drafted before it: it may still pair once state exists, so it is not marked */
    if (m.t - d.t > SET.pairDays * DAY) { skipped.push({ k: m.k, why: 'old' }); continue; }
    if (tokens(m.text).length < SET.minSentWords) { skipped.push({ k: m.k, why: 'short' }); continue; }
    if (theirs.some((t) => t > d.t && t < m.t)) { skipped.push({ k: m.k, why: 'stale' }); continue; }
    if (used.has(d.t) || d.paired) { skipped.push({ k: m.k, why: 'later' }); continue; }
    used.add(d.t);
    out.push({ draft: d, sent: m });
  }
  return { pairs: out, skipped };
}

/* ---------- the kind of situation a rule can belong to ---------- */
export const CLASSES = { client: 'Clients', partner: 'B2B partners', network: 'Founder Network', other: 'Other contacts' };
const BASE_KINDS = { reply: 'replies', follow_up: 'follow-ups', reconnect: 'reconnects' };
/* The ending a kind of situation carries for its channel. LinkedIn is the plain one, as the comparisons from before were. */
const ENDING = { LinkedIn: '', Email: '_email', WhatsApp: '_whatsapp', Text: '_text', Telegram: '_telegram', Chat: '_chat' };
const SAID = { '': 'on LinkedIn', _email: 'by email', _whatsapp: 'on WhatsApp', _text: 'by text message', _telegram: 'on Telegram', _chat: 'in chats' };
export const KINDS = Object.fromEntries(Object.entries(BASE_KINDS).flatMap(([k, words]) => Object.entries(SAID).map(([end, on]) => [k + end, `${words} ${on}`])));
const bareKind = (k) => str(k).replace(/_(?:email|whatsapp|text|telegram|chat)$/, '');
export const classOf = (p) => (/\bclient\b/i.test(str(p && p.rel)) ? 'client' : p && p.b2b ? 'partner' : /founder network/i.test(str(p && p.rel)) ? 'network' : 'other');
/* What one channel teaches stays there: a one-line ask that lands on LinkedIn makes a curt email, and a WhatsApp line to
   someone we work with every week is too familiar for a first LinkedIn note. */
export const sitOf = (p, kind, ch) => `${classOf(p)}.${BASE_KINDS[bareKind(kind)] ? bareKind(kind) : 'reconnect'}${ENDING[ch] || ''}`;
/* A comparison kept from before each channel had situations of its own, put where it belongs. */
export const sitAgain = (cls, ch) => { const [c, k] = str(cls).split('.'); return c && k ? `${c}.${bareKind(k)}${ENDING[ch] || ''}` : str(cls); };
export const sitLabel = (cls) => { const [c, k] = str(cls).split('.'); return `${CLASSES[c] || 'Contacts'}, ${KINDS[k] || 'messages'}`; };

/* ---------- rules from the comparisons ----------
   `pairs`: every comparison on record ({zid, by, dby, ch, cls, t, outcome, tags, ratio, rules}). `held`: the rules
   active after the last run ({key: {since}}). `off`: keys switched off on the dashboard ("all" switches everything
   off). A voice rule belongs to one teammate on one channel (key s:<teammate>@<channel>:<change>) and is counted only
   over drafts written in that teammate's voice and sent by them. A situation rule belongs to one kind of situation
   (key c:<situation>:<change>), whoever wrote. A rule starts when the evidence clears its bar. It then stays while
   drafts written with it keep going out without the opposite change, and lapses when nothing has supported it for
   SET.windowDays or the team undid it SET.reverseMin times. */
const famOf = (tag) => (TAGS[tag] && TAGS[tag].family) || null;
const rivals = (tag, counts) => {
  const fam = famOf(tag);
  if (fam) return Math.max(0, ...Object.keys(counts).filter((t) => t !== tag && famOf(t) === fam).map((t) => counts[t]));
  const opp = TAGS[tag] && TAGS[tag].opp;
  return opp ? counts[opp] || 0 : 0;
};
const undoes = (tag, tags) => { const fam = famOf(tag); return tags.some((t) => (fam ? t !== tag && famOf(t) === fam : t === (TAGS[tag] || {}).opp)); };
const median = (xs) => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
const KEY_RE = /^(?:s:([^@:]+)@([^:]+)|c:([^@:]+)):(.+)$/;
export function parseKey(key) {
  const m = KEY_RE.exec(str(key));
  if (!m || !TAGS[m[4]]) return null;
  return m[1] ? { scope: 'sender', by: m[1], ch: m[2], cls: null, tag: m[4] } : { scope: 'situation', by: null, ch: null, cls: m[3], tag: m[4] };
}
const inScope = (k, p) => (k.scope === 'sender' ? p.by === k.by && p.dby === k.by && p.ch === k.ch : p.cls === k.cls);

/* `pv`: the version of the instructions in use; a comparison with a draft from before them supports no rule. */
export function rulesFrom(pairs, held = {}, off = new Set(), nowMs = Date.now(), pv = null) {
  const since = nowMs - SET.windowDays * DAY;
  const win = (pairs || []).filter((p) => p && Number.isFinite(p.t) && p.t >= since && p.t <= nowMs && (!pv || p.pv === pv));
  const compared = win.filter((p) => p.outcome !== 'different');
  const found = new Map();
  const consider = (k, all) => {
    const layer = k.scope === 'sender' ? 'voice' : 'situation';
    const group = all.filter((p) => p.outcome === 'edited' || p.outcome === 'rewritten');
    const counts = {};
    for (const p of group) for (const t of new Set(p.tags || [])) if (TAGS[t] && TAGS[t].layer === layer) counts[t] = (counts[t] || 0) + 1;
    for (const [tag, n] of Object.entries(counts)) {
      const mine = group.filter((p) => (p.tags || []).includes(tag));
      const people = new Set(mine.map((p) => p.zid)).size;
      const share = all.length ? n / all.length : 0;
      const ok = k.scope === 'sender' ? n >= SET.senderMin && share >= SET.senderShare : n >= SET.sitMin && people >= SET.sitPeople && share >= SET.sitShare;
      if (!ok || n < 2 * rivals(tag, counts)) continue;
      const key = (k.scope === 'sender' ? `s:${k.by}@${k.ch}` : `c:${k.cls}`) + ':' + tag;
      found.set(key, { key, scope: k.scope, by: k.by, ch: k.ch, cls: k.cls, tag, n, of: all.length, people, last: Math.max(...mine.map((p) => p.t)),
        ratio: tag === 'shorter' || tag === 'longer' ? median(mine.map((p) => p.ratio)) : null });
    }
  };
  const voices = new Map();
  for (const p of compared) if (p.by && p.by === p.dby && p.ch) voices.set(p.by + '@' + p.ch, { scope: 'sender', by: p.by, ch: p.ch, cls: null });
  for (const k of voices.values()) consider(k, compared.filter((p) => inScope(k, p)));
  for (const cls of new Set(compared.map((p) => p.cls).filter(Boolean))) { const k = { scope: 'situation', by: null, ch: null, cls }; consider(k, compared.filter((p) => inScope(k, p))); }

  const next = {}; const rules = [];
  const keep = (r, sinceMs) => { next[r.key] = { since: new Date(sinceMs).toISOString() }; rules.push(Object.assign(r, { since: new Date(sinceMs).toISOString() })); };
  for (const r of found.values()) keep(r, held[r.key] && Date.parse(held[r.key].since) ? Date.parse(held[r.key].since) : nowMs);
  /* a rule that no longer clears its bar because drafts now follow it: kept while it is used and not undone */
  for (const [key, h] of Object.entries(held || {})) {
    if (found.has(key)) continue;
    const k = parseKey(key); if (!k) continue;
    const sinceMs = Date.parse(h && h.since) || nowMs;
    const used = win.filter((p) => (p.rules || []).includes(key) && p.t >= sinceMs);
    const undone = used.filter((p) => undoes(k.tag, p.tags || [])).length;
    const backing = win.filter((p) => inScope(k, p) && (p.tags || []).includes(k.tag));
    const support = [...used.filter((p) => !undoes(k.tag, p.tags || [])), ...backing];
    if (!support.length || undone >= SET.reverseMin) continue;
    keep({ key, scope: k.scope, by: k.by, ch: k.ch, cls: k.cls, tag: k.tag, n: backing.length, of: null, people: new Set(support.map((p) => p.zid)).size,
      last: Math.max(...support.map((p) => p.t)), ratio: k.tag === 'shorter' || k.tag === 'longer' ? median(backing.map((p) => p.ratio)) : null, held: true }, sinceMs);
  }
  rules.sort((a, b) => b.n - a.n || b.last - a.last || a.key.localeCompare(b.key));
  const capped = rules.slice(0, SET.maxRules);
  const kept = {}; for (const r of capped) kept[r.key] = next[r.key];
  const allOff = off.has('all');
  return { held: kept, rules: capped.map((r) => Object.assign(r, { label: TAGS[r.tag].label, text: TAGS[r.tag].text, last: new Date(r.last).toISOString(), off: allOff || off.has(r.key),
    ratio: Number.isFinite(r.ratio) ? Math.min(SET.lenClip[1], Math.max(SET.lenClip[0], r.ratio)) : null })) };
}

/* The rules one draft is written with: its teammate's voice on its channel, and its kind of situation. */
export function rulesFor(rules, { by, ch, cls }) {
  const live = (rules || []).filter((r) => !r.off);
  return [...live.filter((r) => r.scope === 'situation' && r.cls === cls), ...live.filter((r) => r.scope === 'sender' && r.by === by && r.ch === ch)];
}
/* The target length after a "shorter" or "longer" rule: the usual ratio of what was sent to what was drafted. */
export function targetWords(words, rules) {
  const r = (rules || []).find((x) => (x.tag === 'shorter' || x.tag === 'longer') && Number.isFinite(x.ratio));
  return r ? Math.max(8, Math.round(words * r.ratio)) : words;
}

/* ---------- notes about one person ---------- */
export function addNote(notes, note, nowMs = Date.now()) {
  const text = str(note && note.text).replace(/\s+/g, ' ').trim();
  const live = (notes || []).filter((n) => n && n.text && nowMs - Date.parse(n.at) <= SET.noteDays * DAY);
  if (!text) return live.slice(0, SET.notesPerPerson);
  const rest = live.filter((n) => similarity(n.text, text) < 0.7);
  return [{ at: note.at || new Date(nowMs).toISOString(), text: text.slice(0, 220), src: str(note.src) || 'sent' }, ...rest].slice(0, SET.notesPerPerson);
}

/* ---------- the one number: what happened to the drafts, by week and sender ---------- */
const CT_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
export const weekOf = (t) => { const d = new Date(CT_DAY.format(new Date(t)) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
export function weekStats(pairs, nowMs = Date.now(), weeks = 8) {
  const from = weekOf(nowMs - (weeks - 1) * 7 * DAY);
  const m = new Map();
  for (const p of pairs || []) {
    if (!p || !Number.isFinite(p.t) || !OUTCOMES.includes(p.outcome)) continue;
    const week = weekOf(p.t); if (week < from) continue;
    for (const by of new Set(['', str(p.by)])) {
      const k = week + '|' + by;
      const r = m.get(k) || { week, by, as_is: 0, edited: 0, rewritten: 0, different: 0, n: 0 };
      r[p.outcome] += 1; r.n += 1; m.set(k, r);
    }
  }
  return [...m.values()].sort((a, b) => a.week.localeCompare(b.week) || a.by.localeCompare(b.by));
}

/* ---------- real messages as models ----------
   `corpus`: our side's own messages to people ({zid, by, ch, t, text, kind, cls, name, company, won}). The three closest
   to the draft being written, by the same teammate where there are enough: the same channel, the same kind of message,
   the same kind of person, one that got an answer (`won`) before one that did not, newer first. A message is modeled on
   its own channel alone; only where the teammate has fewer than two there does a chat message fall back on their other
   chats, and an email never does. Never one to this person (their history already holds it), never a message that went to
   several people in the same words, never one too short or too long to teach anything. */
const GREETING = new Set(['hi', 'hey', 'hello', 'dear', 'good', 'morning', 'afternoon', 'evening', 'everyone', 'all', 'team']);
/* The first ten words of a message with its greeting and the person's own name taken out, so the same message to ten
   people reads as one message. Under six words it is an everyday phrase, not a mailing. */
export const openingOf = (c) => {
  const own = new Set([...wordsOf(c.name), ...wordsOf(c.company)].map((w) => norm(w)).filter(Boolean));
  const ws = tokens(stripSignature(c.text)).filter((w) => !own.has(norm(w)));
  while (ws.length && GREETING.has(ws[0])) ws.shift();
  return ws.length < 6 ? '' : ws.slice(0, 10).join(' ');
};
export function massOpenings(corpus) {
  const by = new Map();
  for (const c of corpus || []) { const k = openingOf(c); if (!k) continue; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(str(c.zid)); }
  return new Set([...by].filter(([, z]) => z.size >= SET.massTo).map(([k]) => k));
}
export const isMass = (c, mass) => { const k = openingOf(c); return Boolean(k && mass && mass.has(k)); };
export function pickExamples(corpus, want, nowMs = Date.now(), mass = null) {
  const skip = mass || massOpenings(corpus);
  const mail = want.ch === 'Email';
  const fit = (corpus || []).filter((c) => { const n = c ? bodyOf(c.text).length : 0; return c && str(c.zid) !== str(want.zid) && Number.isFinite(c.t) && nowMs - c.t <= SET.exDays * DAY
    && (c.ch === 'Email') === mail && n >= SET.exMin && n <= (mail ? SET.exMaxEmail : SET.exMax) && !isMass(c, skip); });
  const mine = fit.filter((c) => c.by === want.by);
  const there = mine.filter((c) => c.ch === want.ch);
  const pool = there.length >= 2 ? there : mine.length >= 2 ? mine : [];
  const plain = (cls) => bareKind(cls);
  const score = (c) => (c.ch === want.ch ? 3 : 0) + (c.kind === want.kind ? 2 : 0) + (plain(c.cls) === plain(want.cls) ? 2 : 0) + (c.won ? 2 : 0) + Math.max(0, 1 - (nowMs - c.t) / (SET.exDays * DAY));
  const out = []; const seenPeople = new Set();
  for (const c of pool.sort((a, b) => score(b) - score(a) || b.t - a.t)) {
    if (seenPeople.has(str(c.zid))) continue; /* three different people, so no one conversation sets the pattern */
    seenPeople.add(str(c.zid)); out.push(c);
    if (out.length >= SET.examples) break;
  }
  return out;
}
/* An example goes to the model with its recipient's name and company taken out. */
const GENERIC_CO = /^(inc|llc|ltd|limited|corp|corporation|company|group|solutions|technologies|technology|services|consulting|partners|global|systems|software|labs|health|capital|international|holdings|associates|digital|media|the|and|for)$/i;
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsOf = (v) => str(v).split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, '')).filter(Boolean);
export function maskExample(c) {
  let t = stripSignature(c.text);
  for (const n of new Set(wordsOf(c.name).filter((w) => w.length >= 3))) t = t.replace(new RegExp('\\b' + esc(n) + '\\b', 'gi'), '[name]');
  for (const n of new Set(wordsOf(c.company).filter((w) => w.length >= 4 && !GENERIC_CO.test(w)))) t = t.replace(new RegExp('\\b' + esc(n) + '\\b', 'gi'), '[company]');
  return t.replace(/(\[name\])(?:\s+\[name\])+/g, '$1').replace(/(\[company\])(?:\s+\[company\])+/g, '$1');
}
/* A draft must not carry a name out of an example. A name here is a capitalized word of four letters or more that
   does not open a sentence. One that the examples hold, the draft holds and this person's own records do not is a
   leak; the job then writes the draft again without examples. Returns the words found. */
const EVERYDAY = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'linkedin', 'whatsapp', 'zoom', 'teams', 'email', 'telegram', 'google', 'microsoft', 'outlook', 'tech', 'transpire', 'true', 'lean', 'solutions', 'akhani', 'mack', 'shruti', 'hemang', 'himanshu', 'vansh', 'thanks', 'regards', 'best', 'cheers', 'subject']);
export function properNouns(text) {
  const out = new Set();
  for (const line of str(text).split('\n')) {
    for (const sent of line.split(/(?<=[.!?:])\s+/)) {
      const ws = sent.trim().split(/\s+/);
      ws.forEach((w, i) => { const k = w.replace(/[^\p{L}'-]/gu, ''); if (i > 0 && k.length >= 4 && /^\p{Lu}/u.test(k) && !EVERYDAY.has(k.toLowerCase())) out.add(k); });
    }
  }
  return out;
}
export function leaked(message, exampleTexts, ownText) {
  const own = new Set(tokens(ownText));
  const ex = new Set(); for (const t of exampleTexts || []) for (const w of properNouns(t)) ex.add(w.toLowerCase());
  return [...properNouns(message)].filter((w) => ex.has(w.toLowerCase()) && !own.has(w.toLowerCase().replace(/[^a-z0-9']/g, '')));
}

/* ---------- where things stand, from the records alone ----------
   `h`: one person's history ({at, ch, who: us|them|other|note|call|auto, mate, text}). Who wrote last, and what our
   side last sent, are read here and never asked of the model. A notice a system sent in our name is not a message. */
export function standing(h) {
  const t = (x) => Date.parse(x.at);
  const worded = (h || []).filter((x) => x && (x.who === 'us' || x.who === 'them') && str(x.text).trim() && Number.isFinite(t(x)));
  const ours = worded.filter((x) => x.who === 'us').sort((a, b) => t(b) - t(a))[0] || null;
  const theirs = worded.filter((x) => x.who === 'them').sort((a, b) => t(b) - t(a))[0] || null;
  const side = !ours && !theirs ? 'none' : !ours ? 'them' : !theirs ? 'us' : t(theirs) > t(ours) ? 'them' : 'us';
  const view = (x, n) => (x ? { at: x.at, ch: x.ch, by: x.who === 'us' ? str(x.mate) : '', text: bodyOf(str(x.text).replace(/^\[group "[^"]*"\] /, '')).replace(/\s+/g, ' ').slice(0, n) } : null);
  return { side, ours: view(ours, 200), theirs: view(theirs, 200) };
}

/* ---------- the situation the model wrote, held to what the records show ----------
   `raw` is the model's answer. `ctx.theirs` is everything they wrote or said, `ctx.all` everything on record, both
   already passed through norm(), and `ctx.today` a YYYY-MM-DD day. A line that rests on their words
   is kept only when those words are in the record; a date to wait for must be ahead of today and theirs. */
export function cleanSituation(raw, ctx) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const line = (v, n) => str(v).replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
  const has = (hay, q) => { const k = norm(q); return k.length >= 8 && hay.includes(k); };
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(str(v)) && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));
  const quote = (v) => str(v).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
  const out = { who: line(s.who, 160), stands: line(s.stands, 240), agreed: '', agreed_quote: '', agreed_date: '', wait_until: '', wait_quote: '', works: [], avoid: [] };
  const aq = quote(s.agreed_quote);
  if (line(s.agreed, 200) && has(ctx.all, aq)) { out.agreed = line(s.agreed, 200); out.agreed_quote = aq; out.agreed_date = isDay(s.agreed_date) ? str(s.agreed_date) : ''; }
  const wq = quote(s.wait_quote);
  const maxDay = new Date(Date.parse(ctx.today + 'T12:00:00Z') + 180 * DAY).toISOString().slice(0, 10);
  if (isDay(s.wait_until) && str(s.wait_until) > ctx.today && str(s.wait_until) <= maxDay && has(ctx.theirs, wq)) { out.wait_until = str(s.wait_until); out.wait_quote = wq; }
  const list = (v) => (Array.isArray(v) ? v : []).map((x) => ({ what: line(x && x.what, 120), quote: quote(x && x.quote) })).filter((x) => x.what && has(ctx.theirs, x.quote)).slice(0, 3);
  out.works = list(s.works); out.avoid = list(s.avoid);
  return out.who || out.stands ? out : null;
}

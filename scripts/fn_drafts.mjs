#!/usr/bin/env node
// Daily suggested messages and reactions (Hemang, Dec 7, 2026; widened Dec 8, 2026): for every Founder Network person and
// every B2B partner at Priority 1, 3 or 99, read every conversation on record with them and have Claude (1) draft the next
// message, in the voice of the teammate it should come from and at the length they themselves write, and (2) read how they
// reacted to us lately (happy, neutral or unhappy) with the sentence it judged from. Founder Network Today and B2B Today's
// follow-up list rank on the reaction and show the draft. Runs in .github/workflows/deal-signals.yml after the deal review, never on a laptop and
// never in the page (the page cannot hold an API key).
//
//   ANTHROPIC_API_KEY=... MAIL_KEY=... node scripts/fn_drafts.mjs --zoho review.json --in sealed/ --out out/
//
// Inputs
//   --zoho  the JSON written by `python scripts/fetch_zoho.py --set review` (Founder Network people with Assigned, every
//           deal, the bot's conversation notes, which carry LinkedIn messages word for word, and Zoho meeting descriptions).
//   --in    sealed files opened with MAIL_KEY: cos.sealed.json (the Chief of Staff feed: email, WhatsApp, Telegram,
//           LinkedIn and Fireflies calls), ffsum-*.sealed.json (Fireflies summaries), lidm.sealed.json (Mack's reviewed
//           LinkedIn conversations), shruti.sealed.json (Shruti's network with her reviewed conversations) and, when an
//           earlier run left one, drafts_state.sealed.json (the drafts already written, by input hash).
// Output (--out)
//   fn_drafts.json        one row per person: the draft, its channel, who it is from, what it is based on; plus a run row.
//   fn_drafts_state.json  the cache, so a person goes back to the model only when their history or owner changed.
// The workflow seals both with scripts/seal.mjs onto the orphan drafts-snapshot branch; neither is ever published plainly.
//
// Who it comes from is decided here, not by the model: a LinkedIn reply Mack owes comes from Mack, one Shruti owes from
// Shruti; otherwise the teammate in the latest exchange; otherwise their Zoho owner (Assigned). The model only writes.
// Nothing is sent: the page shows the draft with a Copy button. Node standard library only (Node 20+ for fetch).
import { constants, createDecipheriv, createHash, createPrivateKey, privateDecrypt } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { VOICE } from '../backend/voice.mjs';

const ENV = process.env;
const MODEL = ENV.FN_DRAFTS_MODEL || ENV.DEAL_SIGNALS_MODEL || 'claude-sonnet-5-5';
const MAX_CALLS = Number(ENV.FN_DRAFTS_MAX_CALLS || 1500); /* a backlog carries over to the next day, most recent first */
const HISTORY_CHARS = 24000; /* per person, newest first; older records are summarized by count */
const ITEM_CHARS = 2500; /* one email, message or note */
const CALL_CHARS = 4000; /* one call: its summary, else the start of the transcript */
const API = ENV.DEAL_SIGNALS_API || 'https://api.anthropic.com/v1/messages';
const PROMPT_V = 'd3'; /* bump to redraft everyone after a prompt change (d3, Dec 10, 2026: what is still open with them) */
const B2B_TAG = 'May 2026 - 100 B2B';
const TEAM = ['Mack', 'Hemang', 'Shruti', 'Himanshu', 'Vansh'];
const EXCLUDE_SRC = /neo ?sapien/i;

const fail = (msg) => { console.error('::error::' + msg); process.exit(1); };
const warn = (msg) => console.log('::warning::' + msg);
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const str = (v) => (v == null ? '' : String(v));
const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const lookupId = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : '');
const scrub = (t) => str(t).replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]');
const slugOf = (u) => { const m = /linkedin\.com\/in\/([^/?#]+)/i.exec(str(u)); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };
const parse = (v, d) => { if (v == null || v === '') return d; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return d; } };
const day = (at) => str(at).slice(0, 10);
const tagged = (tag, name) => (Array.isArray(tag) ? tag.map((t) => (t && typeof t === 'object' ? t.name : t)) : str(tag).split(',')).map((t) => str(t).trim()).includes(name);
const today = new Date();

/* ---------- inputs ---------- */
const zohoPath = arg('zoho'); const inDir = arg('in'); const outDir = arg('out');
if (!zohoPath || !inDir || !outDir) fail('usage: node scripts/fn_drafts.mjs --zoho review.json --in sealed/ --out out/');
const apiKey = ENV.ANTHROPIC_API_KEY || '';
if (!apiKey) fail('ANTHROPIC_API_KEY is not set.');
const pem = ENV.MAIL_KEY || '';
if (!pem) fail('MAIL_KEY is not set, so the sealed sources cannot be opened.');
let privateKey;
try { privateKey = createPrivateKey(pem); } catch (err) { fail('MAIL_KEY is not a valid private key: ' + err.message); }
function openSealed(path) {
  const box = JSON.parse(readFileSync(path, 'utf8'));
  if (box.v !== 1 || box.alg !== 'RSA-OAEP-256+A256GCM') throw new Error('unknown sealed format');
  const dataKey = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(box.key, 'base64'));
  const raw = Buffer.from(box.data, 'base64');
  const d = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8'));
}
const zohoRaw = JSON.parse(readFileSync(zohoPath, 'utf8'));
const ds = (name) => { const x = (zohoRaw.datasets || {})[name]; const rows = x && x.data && x.data.data; if (!Array.isArray(rows)) fail(`the Zoho review data has no ${name}`); return rows; };
const dsOpt = (name) => { const x = (zohoRaw.datasets || {})[name]; const rows = x && x.data && x.data.data; return Array.isArray(rows) ? rows : null; };
const fnRows = ds('fn_people'); const notes = ds('contact_notes'); const zMeetings = ds('fn_meeting_notes'); const deals = ds('review_deals');
const b2bRows = dsOpt('b2b_review_people') || []; const waThreads = dsOpt('wa_threads') || [];
if (!dsOpt('b2b_review_people')) warn('No b2b_review_people in the Zoho review data: only Founder Network people are drafted this run.');

let feed = null; const ffsum = []; let liDm = []; let shruti = []; let prevState = [];
for (const f of readdirSync(inDir).filter((x) => x.endsWith('.sealed.json'))) {
  let opened;
  try { opened = openSealed(join(inDir, f)); } catch (err) { warn(`${f} could not be opened (${err.message}); it is left out.`); continue; }
  const d = opened.datasets || {};
  if (opened.lazy && opened.lazy.cos_feed) feed = JSON.parse(gunzipSync(Buffer.from(opened.lazy.cos_feed, 'base64')).toString('utf8'));
  if (Array.isArray(d.ff_summaries)) ffsum.push(...d.ff_summaries);
  if (Array.isArray(d.li_dm)) liDm = d.li_dm;
  if (Array.isArray(d.shruti_network)) shruti = d.shruti_network;
  if (Array.isArray(d.fn_drafts_state)) prevState = d.fn_drafts_state;
}
if (!feed) warn('No Chief of Staff feed (cos.sealed.json): drafts see only Zoho notes, meetings, call summaries and LinkedIn reviews this run.');

/* ---------- who gets a draft: everyone Founder Network Today and B2B Today's follow-up list can show ---------- */
const people = new Map();
for (const z of [...fnRows, ...b2bRows]) {
  const zid = str(z.id); if (!zid || people.has(zid)) continue;
  if (z.DO_NOT_CONTACT === true || z.DO_NOT_CONTACT === 'true' || ['9', '11'].includes(str(z.Priority))) continue;
  people.set(zid, { b2b: tagged(z.Tag, B2B_TAG), zid, name: str(z.Full_Name) || `${str(z.First_Name)} ${str(z.Last_Name)}`.trim(), first: str(z.First_Name) || str(z.Full_Name).split(' ')[0],
    company: lookupName(z.Account_Name), accountId: lookupId(z.Account_Name), title: str(z.Title), priority: str(z.Priority),
    owner: str(z.Assigned).split(' ')[0], rel: [].concat(z.Relationship_Type || []).join(', '), hasEmail: Boolean(str(z.Email) || str(z.Personal_Email)), slug: slugOf(z.LinkedIn), h: [] });
}
const bySlug = new Map([...people.values()].filter((p) => p.slug).map((p) => [p.slug, p]));

/* ---------- history: everything on record, each item with who wrote it ---------- */
const fPeople = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
const ourSide = (pid) => { const p = fPeople.get(pid); return Boolean(p && (p.rel === 'internal' || p.rel === 'self')); };
const ourName = (pid) => { const p = fPeople.get(pid); const n = str(p && p.name).split(' ')[0]; return TEAM.find((t) => t.toLowerCase() === n.toLowerCase()) || n || 'Our side'; };
const zOf = (pid) => { const p = fPeople.get(pid); const z = p && p.zoho_id ? str(p.zoho_id) : ''; return people.has(z) ? z : null; };
const LABEL = { m365_mail: 'Email', whatsapp: 'WhatsApp', telegram: 'Telegram', linkedin: 'LinkedIn', fireflies: 'Call' };
for (const it of (feed && feed.items) || []) {
  if (EXCLUDE_SRC.test(str(it.src)) || !LABEL[it.src]) continue;
  const parts = Array.isArray(it.p) ? it.p : [];
  const theirs = [...new Set(parts.map(([pid]) => zOf(pid)).filter(Boolean))];
  if (!theirs.length) continue; /* the team's own chats naming someone are not a conversation with them */
  const sender = parts.find((x) => x[1] === 'sender');
  const fromUs = sender ? ourSide(sender[0]) : false;
  const teammate = sender && fromUs ? ourName(sender[0]) : (parts.find(([pid]) => ourSide(pid)) ? ourName(parts.find(([pid]) => ourSide(pid))[0]) : '');
  if (it.src === 'fireflies') {
    const body = str(it.sum) ? 'Summary: ' + str(it.sum) : str(it.text).slice(0, CALL_CHARS);
    for (const z of theirs) people.get(z).h.push({ at: it.at, ch: 'Call', who: 'call', mate: teammate, text: [str(it.title) && 'Call: ' + str(it.title), body].filter(Boolean).join('\n').slice(0, CALL_CHARS) });
    continue;
  }
  if (!str(it.text).trim()) continue; /* an acceptance or an attachment with no words is contact, not a message to answer */
  const text = [str(it.title) && it.src === 'm365_mail' ? 'Subject: ' + str(it.title) : '', str(it.text)].filter(Boolean).join('\n').trim();
  const who = sender ? (fromUs ? 'us' : (zOf(sender[0]) ? 'them' : 'other')) : 'other';
  for (const z of theirs) people.get(z).h.push({ at: it.at, ch: LABEL[it.src], who, mate: teammate, text: text.slice(0, ITEM_CHARS) });
}
for (const r of ffsum) {
  const p = people.get(str(r.zid)); if (!p) continue;
  p.h.push({ at: r.at, ch: 'Call', who: 'call', mate: '', text: [str(r.title) && 'Call: ' + str(r.title), str(r.summary) && 'Summary: ' + str(r.summary), str(r.actions) && 'Action items: ' + str(r.actions)].filter(Boolean).join('\n').slice(0, CALL_CHARS) });
}
const NOTE_DAY = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}):/;
const stripTags = (v) => str(v).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
for (const n of notes) {
  const p = people.get(lookupId(n.Parent_Id)); if (!p) continue;
  const body = stripTags(n.Note_Content).trim(); const m = NOTE_DAY.exec(body);
  const at = m ? new Date(`${m[1]} ${m[2]}, ${m[3]} 12:00 UTC`).toISOString() : str(n.Created_Time);
  const mate = (/Logged from (\w+)'s LinkedIn/i.exec(body) || [])[1] || '';
  p.h.push({ at, ch: 'Conversation note', who: 'note', mate, text: body.slice(0, ITEM_CHARS) });
}
for (const e of zMeetings) {
  const p = people.get(lookupId(e.Who_Id)); if (!p || !str(e.Description).trim()) continue;
  p.h.push({ at: e.Start_DateTime, ch: 'Zoho meeting', who: 'call', mate: '', text: ('Meeting: ' + str(e.Event_Title) + '\n' + stripTags(e.Description)).slice(0, ITEM_CHARS) });
}
/* WhatsApp chats the bot filed on the contact (wa_threads, parsed by fetch_zoho.py). Hemang's and Mack's WhatsApp reach the
   feed too, so a note message the feed already carried (same person, day and opening words) is not added twice. Internal
   team groups filed on an outside contact are skipped, and in a group only the contact's own messages count as theirs. */
const feedWa = new Set();
for (const p of people.values()) for (const x of p.h) if (x.ch === 'WhatsApp') feedWa.add(`${p.zid}|${day(x.at)}|${norm(x.text).slice(0, 40)}`);
for (const t of waThreads) {
  const p = people.get(str(t.zid)); if (!p || t.internal) continue;
  for (const m of t.msgs || []) {
    if (!m.t) continue;
    const key = `${p.zid}|${day(m.at)}|${norm(m.t).slice(0, 40)}`;
    if (feedWa.has(key)) continue;
    feedWa.add(key);
    p.h.push({ at: m.at, ch: 'WhatsApp', who: m.side === 'ours' ? 'us' : m.side === 'theirs' ? 'them' : 'other', mate: m.side === 'ours' ? str(m.by) : '', text: (t.group ? `[group "${str(t.chat)}"] ` : '') + m.t });
  }
}
/* reviewed LinkedIn conversations: Mack's by Zoho id, Shruti's by profile; only the review (status, a short note), never message text */
const liMack = new Map(liDm.map((r) => [str(r.contact_id), r]));
const liShruti = new Map();
for (const c of shruti) { const dm = parse(c.dm, null); const p = bySlug.get(slugOf(c.url)); if (dm && p) liShruti.set(p.zid, dm); }

/* ---------- who the message comes from, and on which channel ---------- */
function senderOf(p) {
  const m = liMack.get(p.zid); const s = liShruti.get(p.zid);
  if (m && m.reply_needed === true) return { from: 'Mack', channel: 'LinkedIn', why: 'Mack owes a LinkedIn reply' };
  if (s && s.reply_needed === true) return { from: 'Shruti', channel: 'LinkedIn', why: 'Shruti owes a LinkedIn reply' };
  const ex = p.h.filter((x) => x.mate && x.who !== 'call').sort((a, b) => str(b.at).localeCompare(str(a.at)))[0];
  if (ex && TEAM.includes(ex.mate)) return { from: ex.mate, channel: ex.ch === 'Conversation note' ? 'LinkedIn' : ex.ch, why: `latest exchange was with ${ex.mate}` };
  const from = TEAM.includes(p.owner) ? p.owner : 'Mack';
  return { from, channel: p.hasEmail ? 'Email' : 'LinkedIn', why: TEAM.includes(p.owner) ? 'their Zoho owner' : 'no owner set, so Mack' };
}

/* How long they write: the median word count of their own messages on the draft's channel, else on any channel. */
const CH_MAX = { LinkedIn: 90, Email: 140, WhatsApp: 60, Telegram: 60 };
const CH_DEFAULT = { LinkedIn: 45, Email: 90, WhatsApp: 25, Telegram: 25 };
function lengthOf(p, channel) {
  const w = (xs) => { const v = xs.map((x) => str(x.text).replace(/^\[group "[^"]*"\] /, '').replace(/^Subject: .*\n/, '').split(/\s+/).filter(Boolean).length).filter((n) => n > 0).sort((a, b) => a - b); return v.length ? { median: v[Math.floor(v.length / 2)], n: v.length } : null; };
  const mine = p.h.filter((x) => x.who === 'them');
  const on = w(mine.filter((x) => x.ch === channel)) || w(mine);
  const max = CH_MAX[channel] || 90;
  if (!on) return { words: CH_DEFAULT[channel] || 45, basis: 'they have not written to us yet, so the channel default' };
  return { words: Math.max(8, Math.min(max, on.median)), basis: on.n === 1 ? `their one message ran ${on.median} words` : `their ${on.n} messages run about ${on.median} words each` };
}

/* ---------- the model ---------- */
let calls = 0; let failed = 0;
async function ask(system, user, maxTokens = 2600) {
  calls += 1;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', ...(ENV.ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': ENV.ANTHROPIC_WORKSPACE_ID } : {}) },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }) }).catch((err) => ({ ok: false, status: 0, err }));
    if (res.ok) {
      const j = await res.json();
      const text = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('the model returned no JSON');
      return JSON.parse(m[0]);
    }
    const retry = res.status === 0 || res.status === 429 || res.status >= 500;
    const detail = (await res.text().catch(() => '')).slice(0, 400);
    if (res.status === 401 || res.status === 403 || /api key|workspace|credit balance|permission/i.test(detail)) fail(`Anthropic API ${res.status}, stopping the run: ${detail}`);
    if (!retry) throw new Error(`Anthropic API ${res.status}: ${detail}`);
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw new Error('Anthropic API kept failing');
}

const SYSTEM = `You draft the next message from our team to one person, and judge how they have reacted to us. They are in our Founder Network (people a core teammate vouches for) or are B2B referral partners we are building a relationship with. We are Tech Transpire and True Lean Solutions (Akhani LLC), a US consulting and delivery firm (process, ERP and CRM, custom software and integrations, cloud and IT, data and AI, fractional technology leadership, IT staffing). These people may be clients, referral partners, platform providers, advisors, future hires or simply relationships we keep warm.
Read the whole history before writing. Decide the kind:
- "reply": their latest message has not been answered by us. Answer what they actually said or asked.
- "follow_up": we spoke or met recently and something was left open (a promise, a next step, a question). Move that forward.
- "reconnect": it has gone quiet. A short personal note grounded in something real from the history; no pitch, and at most a light ask.
Rules:
- Use only facts in the history. Never invent results, prices, dates, meetings, names, introductions or commitments. If something is unknown, leave it out rather than guess.
- Never mention internal notes, the CRM, Telegram team chats, this dashboard, or that the message was drafted.
- Plain US English. No em dashes or en dashes. No "I hope this finds you well". No hype.
- Match their length: the user message gives a target word count taken from how long their own messages are. Stay within 20 percent of it. Someone who writes two lines gets two lines; someone who writes paragraphs gets a fuller message.
- Write the way they write: if they are informal, be informal; if they are formal, be formal. Mirror greetings they use with us.
- Never bring up their personal matters: health, money, immigration or visas, family events, bereavement, or anything said in a team group they were not addressing to us.
- One ask at most, specific and easy to say yes to.
Their reaction: from their own messages and calls only (never our messages or our notes about them), judge how they feel about hearing from us lately:
- "happy": warm, engaged, eager, thanking us, asking for more.
- "neutral": polite, brief, transactional, or slow but not negative.
- "unhappy": annoyed, declining, asking us to stop, complaining, or clearly pulling away.
- "none": they have never written or spoken to us in the history.
Quote the one sentence of theirs that best shows it, copied exactly from the history (at most 25 words), and give its date.
What is still open (Hemang, Dec 10, 2026: follow-ups we may be missing). From the last 60 days of the history only, list at most three things that nothing later in the history settles:
- "them": a question they asked us, or something they asked us for, that our side never answered or delivered, even when later messages moved on to other subjects.
- "us": something our side said it would do for them (send a document, make an introduction, come back with an answer or a date) that the history does not show done.
Leave out anything a later record answers, delivers or withdraws, pleasantries, and things that are theirs to do. For each, copy the sentence that shows it exactly from the history (at most 25 words) with its date. An empty list is the right answer when nothing is open.
Reply with JSON only, and never use the double quote character inside a value: {"kind":"reply|follow_up|reconnect","subject":"email only, else empty","message":"the message","basis":"at most 25 words: which part of the history this answers or builds on, with its date","caution":"at most 20 words: anything the sender should check before sending, else empty","mood":"happy|neutral|unhappy|none","mood_quote":"their exact words, else empty","mood_date":"YYYY-MM-DD, else empty","open":[{"who":"them|us","what":"at most 18 words: what is open, in plain words","quote":"the exact sentence","date":"YYYY-MM-DD"}]}.`;

const histText = (p) => {
  const h = p.h.filter((x) => x.at).sort((a, b) => str(b.at).localeCompare(str(a.at)));
  const out = []; let size = 0; let left = 0;
  for (const x of h) {
    const who = x.who === 'us' ? `from our side${x.mate ? ' (' + x.mate + ')' : ''}` : x.who === 'them' ? 'from them' : x.who === 'note' ? `our note${x.mate ? ' (' + x.mate + '\'s LinkedIn)' : ''}` : x.who === 'call' ? 'call or meeting' : 'other';
    const block = `[${day(x.at)} · ${x.ch} · ${who}]\n${scrub(x.text)}`;
    if (size + block.length > HISTORY_CHARS) { left += 1; continue; }
    out.push(block); size += block.length;
  }
  return { text: out.join('\n\n') + (left ? `\n\n[${left} older records left out for length]` : ''), last: h[0] ? h[0].at : null, n: h.length };
};
const reviewLine = (p) => {
  const m = liMack.get(p.zid); const s = liShruti.get(p.zid); const lines = [];
  if (m) lines.push(`Mack's LinkedIn conversation (reviewed): status ${str(m.status) || 'none'}${m.reply_needed ? ', a reply is owed' : ''}; last from them ${day(m.last_in) || 'never'}, last from us ${day(m.last_out) || 'never'}${m.note ? '; note: ' + scrub(m.note) : ''}.`);
  if (s) lines.push(`Shruti's LinkedIn conversation (reviewed): status ${str(s.status) || 'none'}${s.reply_needed ? ', a reply is owed' : ''}; last ${day(s.last) || 'unknown'}${s.note ? '; note: ' + scrub(s.note) : ''}${s.respond ? '; suggested approach: ' + scrub(s.respond) : ''}.`);
  return lines.join('\n');
};
const dealLine = (p) => deals.filter((d) => lookupId(d.Contact_Name) === p.zid || (p.accountId && lookupId(d.Account_Name) === p.accountId))
  .slice(0, 6).map((d) => `- ${str(d.Deal_Name)} (${str(d.Deal_Type) || 'no type'}, ${str(d.Stage)})${str(d.Next_Step) ? ': next step ' + scrub(d.Next_Step).slice(0, 160) : ''}`).join('\n');

/* ---------- draft (incremental) ---------- */
const cache = new Map(prevState.filter((s) => s && s.zid).map((s) => [s.zid, s]));
const work = [];
for (const p of people.values()) {
  const s = senderOf(p); const hist = histText(p); const rev = reviewLine(p); const dl = dealLine(p); const len = lengthOf(p, s.channel);
  const input = { v: PROMPT_V, s, hist: hist.text, rev, dl, len, who: [p.name, p.title, p.company, p.rel, p.priority, p.b2b] };
  p.s = s; p.hist = hist; p.rev = rev; p.dl = dl; p.len = len; p.hh = sha(input);
  const c = cache.get(p.zid);
  if (!c || c.h !== p.hh) work.push(p);
}
/* most recent conversations first, so a backlog never delays someone who just wrote */
work.sort((a, b) => str(b.hist.last).localeCompare(str(a.hist.last)));
let drafted = 0; let streak = 0;
/* a few at a time: one by one, 400 drafts outlast the job's time limit */
const PARALLEL = Math.max(1, Number(ENV.FN_DRAFTS_PARALLEL || 8));
const queue = work.slice(0, MAX_CALLS);
async function draftOne(p) {
  const user = `Person: ${p.name}${p.title ? ', ' + p.title : ''}${p.company ? ' at ' + p.company : ''}. Relationship: ${p.rel || (p.b2b ? 'B2B referral partner prospect' : 'Founder Network')}${p.b2b && p.rel ? '; also a B2B referral partner prospect' : ''}.\n`
    + `Write as: ${VOICE[p.s.from] || VOICE.Mack}\nChannel: ${p.s.channel}. Address them as ${p.first || p.name}.\n`
    + `Target length: about ${p.len.words} words (${p.len.basis}).\n`
    + (p.rev ? `\n${p.rev}\n` : '') + (p.dl ? `\nDeals on them or their company:\n${p.dl}\n` : '')
    + `\nHistory, newest first (${p.hist.n} records):\n${p.hist.text || '(nothing on record beyond the facts above)'}`;
  let out;
  try { out = await ask(SYSTEM, user); streak = 0; } catch (err) {
    failed += 1; streak += 1; warn(`draft for ${p.zid} failed: ${err.message}`);
    if (streak >= 3 && !drafted) fail('three drafts in a row failed before any succeeded; stopping the run.');
    return;
  }
  /* the history the model saw was already scrubbed of links, addresses and numbers; only the dashes the voice forbids go */
  const clean = (t, n) => str(t).replace(/\s*[—–]\s*/g, ', ').trim().slice(0, n);
  const message = clean(out.message, 1400);
  if (!message) { failed += 1; return; }
  /* a reaction is kept only with a quote that is really theirs: the quote must appear in their own messages or calls */
  const theirText = norm(p.h.filter((x) => x.who === 'them' || x.who === 'call').map((x) => scrub(x.text)).join(' \n '));
  const quote = str(out.mood_quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
  let mood = ['happy', 'neutral', 'unhappy', 'none'].includes(out.mood) ? out.mood : null;
  const quoteOk = Boolean(quote) && norm(quote).length >= 6 && theirText.includes(norm(quote));
  if (mood && mood !== 'none' && !quoteOk) mood = null;
  /* what is still open is kept only with a sentence that is really in the history, on the side it is claimed for */
  const sideText = { them: theirText, us: norm(p.h.filter((x) => x.who === 'us' || x.who === 'call' || x.who === 'note').map((x) => scrub(x.text)).join(' \n ')) };
  const cut60 = new Date(today.getTime() - 60 * 864e5).toISOString().slice(0, 10);
  const open = (Array.isArray(out.open) ? out.open : []).map((o) => {
    const who = o && (o.who === 'them' || o.who === 'us') ? o.who : null;
    const q = str(o && o.quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
    const date = /^\d{4}-\d\d-\d\d$/.test(str(o && o.date)) ? str(o.date) : '';
    if (!who || norm(q).length < 8 || !sideText[who].includes(norm(q)) || (date && date < cut60)) return null;
    return { who, what: clean(o.what, 160), quote: q, date, k: sha(norm(q)).slice(0, 10) };
  }).filter((o) => o && o.what).slice(0, 3);
  cache.set(p.zid, { zid: p.zid, h: p.hh, at: today.toISOString(), open, kind: ['reply', 'follow_up', 'reconnect'].includes(out.kind) ? out.kind : 'reconnect',
    channel: p.s.channel, from: p.s.from, fromWhy: p.s.why, subject: p.s.channel === 'Email' ? clean(out.subject, 120) : '', message,
    basis: clean(out.basis, 220), caution: clean(out.caution, 160), last: p.hist.last, records: p.hist.n,
    mood, mood_quote: mood && mood !== 'none' ? quote : '', mood_date: mood && mood !== 'none' && /^\d{4}-\d\d-\d\d$/.test(str(out.mood_date)) ? str(out.mood_date) : '',
    words: p.len.words, words_basis: p.len.basis, b2b: p.b2b });
  drafted += 1;
}
await Promise.all(Array.from({ length: PARALLEL }, async () => { while (queue.length) await draftOne(queue.shift()); }));
const rows = [...people.values()].map((p) => cache.get(p.zid)).filter(Boolean).map((c) => Object.assign({ kind_row: 'draft', stale: c.h !== (people.get(c.zid) || {}).hh }, c));
const pending = [...people.values()].filter((p) => { const c = cache.get(p.zid); return !c || c.h !== p.hh; }).length;
const run = { kind_row: 'run', at: today.toISOString(), model: MODEL, people: people.size, drafted, pending, failed, calls, feed: Boolean(feed), linkedin: liDm.length > 0, shruti: shruti.length > 0 };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'fn_drafts.json'), JSON.stringify([run, ...rows].map(({ h, ...r }) => r)));
const state = [...cache.values()].filter((c) => people.has(c.zid));
writeFileSync(join(outDir, 'fn_drafts_state.json'), JSON.stringify(state.length ? state : [{ kind: 'empty', at: today.toISOString() }]));
console.log(`Drafts: ${people.size} people; drafted ${drafted}, still waiting ${pending}, failed ${failed}, model calls ${calls}.`);
if (failed && !drafted && work.length) process.exit(1);

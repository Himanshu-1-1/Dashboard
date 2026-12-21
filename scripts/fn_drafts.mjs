#!/usr/bin/env node
// Daily suggested messages, the situation behind each, and what they learn from what the team sends.
//
// Dec 7 and 8, 2026 (Hemang): for every Founder Network person and every B2B partner at Priority 1, 3 or 99, read every
// conversation on record and have Claude (1) draft the next message, in the voice of the teammate it should come from
// and at the length they themselves write, and (2) read how they reacted to us lately, with the sentence it judged from.
//
// Dec 17, 2026 (Hemang: the draft should be something the team can copy and paste, so it has to know the person's
// situation, what the team has been sending, and learn from what was actually sent):
//   - Who: also every other Zoho contact with a conversation on record (clients, people in no campaign), never Do Not
//     Contact, Priority 9 or 11, or our own companies.
//   - Situation first: before the message Claude writes what this person is to us, where things stand, what was agreed
//     about the next contact and what they respond to. A line that rests on their words is kept only when those words
//     are in the record. Who wrote last and what our side last sent are read here, never asked of the model.
//   - Always a draft: when the next move is theirs, a light follow-up that fits where they are, never a call ask.
//   - Memory: the last drafts for each person are kept. When our side next writes to them, that message is compared
//     with the draft that was waiting: sent as drafted, edited, rewritten, or about something else.
//   - Learning, in three layers (scripts/draft_learn.mjs): a note about that one person after one message; a rule for
//     one teammate's voice after the same change in five of their messages; a rule for one kind of situation after
//     three messages to two people. Rules apply on their own and can be switched off on the dashboard.
//   - Real messages the teammate sent to other people go to the model as models of voice, with the names taken out.
//   - One number: the share of drafts sent as drafted, edited or rewritten, by week and sender.
//
// Runs in .github/workflows/deal-signals.yml after the deal review, never on a laptop and never in the page.
//
//   ANTHROPIC_API_KEY=... MAIL_KEY=... node scripts/fn_drafts.mjs --zoho review.json --in sealed/ --out out/
//
// Inputs
//   --zoho  the JSON of `python scripts/fetch_zoho.py --set review`: fn_people, b2b_review_people, match_people (every
//           contact), review_deals, contact_notes, fn_meeting_notes, draft_meeting_notes and wa_threads.
//   --in    sealed files opened with MAIL_KEY: cos.sealed.json (the Chief of Staff feed), ffsum-*.sealed.json,
//           lidm.sealed.json, shruti.sealed.json and, when an earlier run left one, drafts_state.sealed.json.
//   The backend (DASH_BACKEND_URL), asked with the job's own proof: what teammates pasted when they marked a message
//   sent, the edits they saved on the dashboard, and which learned rules are switched off. When it does not answer,
//   the run goes on without them.
// Output (--out)
//   fn_drafts.json        a run row and one row per person: the draft, its situation, what it was written with.
//   draft_learn.json      a run row, the rules now in force, the weekly numbers and the latest comparisons.
//   fn_drafts_state.json  the cache: each person's drafts and notes, every comparison, the rules in force.
// The workflow seals all three with scripts/seal.mjs onto the orphan drafts-snapshot branch; none is published plainly.
//
// Decided here, never by the model: who the message comes from and on which channel, who wrote last, which draft a sent
// message answers, whether it went out as drafted, the countable changes, and when a change has become a rule.
// Nothing is sent: the page shows the draft with a Copy button. Node standard library only (Node 20+ for fetch).
import { constants, createDecipheriv, createPrivateKey, privateDecrypt } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { VOICE } from '../backend/voice.mjs';
import { isAutoMail, matchPeople, meetTitleSet, OUR_REL } from './feed_derive.mjs';
import { dataRootFrom, jobAuthOf } from './lock_kdf.mjs';
import * as L from './draft_learn.mjs';
import * as P from './provider_read.mjs';

const NOTES = createRequire(import.meta.url)('../artifact/notes-engine.js'); /* the page's own note reader */
const ENV = process.env;
const MODEL = ENV.FN_DRAFTS_MODEL || ENV.DEAL_SIGNALS_MODEL || 'claude-sonnet-5-5';
const MAX_CALLS = Number(ENV.FN_DRAFTS_MAX_CALLS || 1500); /* drafts a run; a backlog carries over, most recent first */
const LEARN_CALLS = Number(ENV.DRAFT_LEARN_MAX_CALLS || 150); /* comparisons a run that need reading; the rest wait a day */
const ROLL = Number(ENV.DRAFT_LEARN_ROLL || 60); /* drafts a run rewritten only because a new rule applies to them */
const HISTORY_CHARS = 24000; /* per person, newest first; older records are summarized by count */
const ITEM_CHARS = 2500; /* one email, message or note */
const CALL_CHARS = 4000; /* one call: its summary, else the start of the transcript */
const API = ENV.DEAL_SIGNALS_API || 'https://api.anthropic.com/v1/messages';
const BACKEND = /^(off|none|0)$/i.test(str0(ENV.DASH_BACKEND_URL)) ? '' : (ENV.DASH_BACKEND_URL || 'https://dash-ask.tls-dashboard.workers.dev').replace(/\/+$/, '');
const PROMPT_V = 'd4'; /* bump to redraft everyone after a prompt change (d4, Dec 17, 2026: the situation, and what was learned) */
const B2B_TAG = 'May 2026 - 100 B2B';
const TEAM = ['Mack', 'Hemang', 'Shruti', 'Himanshu', 'Vansh'];
const EXCLUDE_SRC = /neo ?sapien/i;
const OWN_CO = /tech\s*transpire|true\s*lean|akhani/i;
const OWN_MAIL = /@(?:techtranspire|trueleansolutions)\.com\s*$/i;
const MAX_OUTSIDE = 3; /* a thread with more outside people than this is a mailing or a group, not a conversation with each */
const DAY = 864e5;

function str0(v) { return v == null ? '' : String(v); }
const fail = (msg) => { console.error('::error::' + msg); process.exit(1); };
const warn = (msg) => console.log('::warning::' + msg);
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const str = str0;
const sha = L.sha;
const norm = L.norm;
const lookupId = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : '');
const scrub = (t) => str(t).replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]');
const slugOf = (u) => { const m = /linkedin\.com\/in\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase() : ''; } catch (e) { return m ? m[1].toLowerCase() : ''; } };
const parse = (v, d) => { if (v == null || v === '') return d; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return d; } };
const day = (at) => str(at).slice(0, 10);
const tagged = (tag, name) => (Array.isArray(tag) ? tag.map((t) => (t && typeof t === 'object' ? t.name : t)) : str(tag).split(',')).map((t) => str(t).trim()).includes(name);
const today = ENV.FN_DRAFTS_NOW ? new Date(ENV.FN_DRAFTS_NOW) : new Date();
const nowMs = today.getTime();
const todayDay = today.toISOString().slice(0, 10);
const clean = (t, n) => str(t).replace(/\s*[—–]\s*/g, ', ').trim().slice(0, n);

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
const fnRows = ds('fn_people'); const notes = ds('contact_notes'); const deals = ds('review_deals');
const b2bRows = dsOpt('b2b_review_people') || []; const waThreads = dsOpt('wa_threads') || [];
const everyone = dsOpt('match_people') || [];
const zMeetings = dsOpt('draft_meeting_notes') || ds('fn_meeting_notes');
if (!dsOpt('b2b_review_people')) warn('No b2b_review_people in the Zoho review data: B2B partners are drafted only where they have a conversation on record.');
if (!everyone.length) warn('No match_people in the Zoho review data: only Founder Network people and B2B partners are drafted this run.');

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

/* ---------- who gets a draft ----------
   As before: everyone Founder Network Today and the B2B follow-up list can show, whether or not anything is on record.
   Since Dec 17, 2026: also every other contact with a conversation on record. They are gathered here and those with
   nothing on record are dropped once the history has been read. */
const out9 = (z) => z.DO_NOT_CONTACT === true || z.DO_NOT_CONTACT === 'true' || ['9', '11', '33'].includes(str(z.Priority));
const person = (z, core) => ({ core, b2b: tagged(z.Tag, B2B_TAG), zid: str(z.id), name: str(z.Full_Name) || `${str(z.First_Name)} ${str(z.Last_Name)}`.trim(), first: str(z.First_Name) || str(z.Full_Name).split(' ')[0],
  company: lookupName(z.Account_Name), accountId: lookupId(z.Account_Name), title: str(z.Title), priority: str(z.Priority),
  owner: str(z.Assigned).split(' ')[0], rel: [].concat(z.Relationship_Type || []).join(', '), hasEmail: Boolean(str(z.Email) || str(z.Personal_Email)), slug: slugOf(z.LinkedIn), h: [] });
const people = new Map();
for (const z of [...fnRows, ...b2bRows]) {
  const zid = str(z.id); if (!zid || people.has(zid) || out9(z)) continue;
  people.set(zid, person(z, true));
}
const coreN = people.size;
const fPeopleAll = (feed && feed.people) || [];
const ourZoho = new Set(fPeopleAll.filter((p) => OUR_REL.has(p.rel) && p.zoho_id).map((p) => str(p.zoho_id)));
for (const z of everyone) {
  const zid = str(z.id); if (!zid || people.has(zid) || out9(z)) continue;
  if (OWN_CO.test(lookupName(z.Account_Name)) || OWN_MAIL.test(str(z.Email)) || ourZoho.has(zid)) continue;
  people.set(zid, person(z, false));
}
const bySlug = new Map([...people.values()].filter((p) => p.slug).map((p) => [p.slug, p]));

/* ---------- history: everything on record, each item with who wrote it ---------- */
const fPeople = new Map(fPeopleAll.map((p) => [p.id, p]));
const match = feed ? matchPeople(feed, everyone.length ? everyone : [...fnRows, ...b2bRows]) : new Map();
const ourSide = (pid) => { const p = fPeople.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
const ourName = (pid) => { const p = fPeople.get(pid); const n = str(p && p.name).split(' ')[0]; return TEAM.find((t) => t.toLowerCase() === n.toLowerCase()) || (/@/.test(n) ? '' : n) || ''; };
const zOf = (pid) => { const m = match.get(pid); return m && people.has(str(m.zid)) ? str(m.zid) : null; };
const LABEL = { m365_mail: 'Email', whatsapp: 'WhatsApp', telegram: 'Telegram', linkedin: 'LinkedIn', fireflies: 'Call' };
const meetTitles = feed ? meetTitleSet(feed) : new Set();
const seenMsg = new Set();
const msgKey = (zid, at, text) => { const t = norm(text); return t.length >= 24 ? `${zid}|${t.slice(0, 60)}` : `${zid}|${day(at)}|${t}`; };
for (const it of (feed && feed.items) || []) {
  if (EXCLUDE_SRC.test(str(it.src)) || !LABEL[it.src]) continue;
  const parts = Array.isArray(it.p) ? it.p : [];
  const outside = [...new Set(parts.map((x) => x[0]).filter((pid) => fPeople.has(pid) && !ourSide(pid)))];
  const theirs = [...new Set(outside.map(zOf).filter(Boolean))];
  if (!theirs.length) continue; /* the team's own chats naming someone are not a conversation with them */
  const sender = parts.find((x) => x[1] === 'sender');
  const fromUs = sender ? ourSide(sender[0]) : false;
  const mateOf = () => { if (sender && fromUs) return ourName(sender[0]); const o = parts.find(([pid]) => ourSide(pid)); return o ? ourName(o[0]) : ''; };
  if (it.src === 'fireflies') {
    const body = str(it.sum) ? 'Summary: ' + str(it.sum) : str(it.text).slice(0, CALL_CHARS);
    for (const z of theirs) people.get(z).h.push({ at: it.at, ch: 'Call', who: 'call', mate: mateOf(), text: [str(it.title) && 'Call: ' + str(it.title), body].filter(Boolean).join('\n').slice(0, CALL_CHARS) });
    continue;
  }
  if (outside.length > MAX_OUTSIDE) continue;
  if (!str(it.text).trim()) continue; /* an acceptance or an attachment with no words is contact, not a message to answer */
  const auto = it.src === 'm365_mail' && fromUs && isAutoMail(it.title, it.text, meetTitles);
  const text = [str(it.title) && it.src === 'm365_mail' ? 'Subject: ' + str(it.title) : '', str(it.text)].filter(Boolean).join('\n').trim();
  for (const z of theirs) {
    const who = auto ? 'auto' : sender ? (fromUs ? 'us' : (zOf(sender[0]) === z ? 'them' : 'other')) : 'other';
    if (it.src !== 'm365_mail') { const k = msgKey(z, it.at, it.text); if (seenMsg.has(k)) continue; seenMsg.add(k); }
    people.get(z).h.push({ at: it.at, ch: LABEL[it.src], who, mate: who === 'us' ? mateOf() : (fromUs ? '' : mateOf()), text: text.slice(0, ITEM_CHARS), body: str(it.text), exact: true });
  }
}
for (const r of ffsum) {
  const p = people.get(str(r.zid)); if (!p) continue;
  p.h.push({ at: r.at, ch: 'Call', who: 'call', mate: '', text: [str(r.title) && 'Call: ' + str(r.title), str(r.summary) && 'Summary: ' + str(r.summary), str(r.actions) && 'Action items: ' + str(r.actions)].filter(Boolean).join('\n').slice(0, CALL_CHARS) });
}
/* The bot's conversation notes, read by the page's own engine: a note of exact messages gives one record per message
   with its side, so "from them" and "from our side" mean the same here as on the page. */
for (const n of notes.map((r) => ({ ...r, Parent_Id_id: lookupId(r.Parent_Id) })).filter((r) => NOTES.isBotNote(r)).map((r) => NOTES.parseNote(r))) {
  const p = people.get(str(n.contactId)); if (!p || !n.on) continue;
  const noteMate = (/(\w+)'s LinkedIn/i.exec(str(n.source)) || [])[1] || '';
  if (n.exact && Array.isArray(n.messages) && n.messages.length) {
    const ch = n.channel === 'linkedin' ? 'LinkedIn' : 'Chat screenshot';
    for (const m of n.messages) {
      const on = m.on || n.on; const key = msgKey(p.zid, on, m.text);
      if (!str(m.text).trim() || seenMsg.has(key)) continue;
      seenMsg.add(key);
      const mate = m.ours ? (TEAM.find((t) => t.toLowerCase() === str(m.sender).split(' ')[0].toLowerCase()) || m.signed || noteMate) : '';
      p.h.push({ at: on + 'T18:00:00Z', ch, who: m.unknown ? 'other' : m.ours ? 'us' : 'them', mate, text: str(m.text).slice(0, ITEM_CHARS), body: str(m.text), exact: false });
    }
  } else {
    p.h.push({ at: n.on + 'T18:00:00Z', ch: 'Conversation note', who: 'note', mate: noteMate, text: (str(n.story) + (n.next ? ' Next: ' + n.next : '')).slice(0, ITEM_CHARS) });
  }
}
const stripTags = (v) => str(v).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
for (const e of zMeetings) {
  const p = people.get(lookupId(e.Who_Id)); if (!p || !str(e.Description).trim()) continue;
  p.h.push({ at: e.Start_DateTime, ch: 'Zoho meeting', who: 'call', mate: '', text: ('Meeting: ' + str(e.Event_Title) + '\n' + stripTags(e.Description)).slice(0, ITEM_CHARS) });
}
/* WhatsApp chats the bot filed on the contact (wa_threads, parsed by fetch_zoho.py). Hemang's and Mack's WhatsApp reach the
   feed too, so a message the feed already carried is not added twice. Internal team groups filed on an outside contact
   are skipped, and in a group only the contact's own messages count as theirs. */
for (const t of waThreads) {
  const p = people.get(str(t.zid)); if (!p || t.internal) continue;
  for (const m of t.msgs || []) {
    if (!m.t) continue;
    const key = msgKey(p.zid, m.at, m.t);
    if (seenMsg.has(key)) continue;
    seenMsg.add(key);
    const exact = m.exact != null ? Boolean(m.exact) : /T/.test(str(m.at));
    p.h.push({ at: exact ? m.at : day(m.at) + 'T18:00:00Z', ch: 'WhatsApp', who: m.side === 'ours' ? 'us' : m.side === 'theirs' ? 'them' : 'other', mate: m.side === 'ours' ? str(m.by) : '', text: (t.group ? `[group "${str(t.chat)}"] ` : '') + m.t, body: str(m.t), exact });
  }
}
/* reviewed LinkedIn conversations: Mack's by Zoho id, Shruti's by profile; only the review (status, a short note), never message text */
const liMack = new Map(liDm.map((r) => [str(r.contact_id), r]));
const liShruti = new Map();
for (const c of shruti) { const dm = parse(c.dm, null); const p = bySlug.get(slugOf(c.url)); if (dm && p) liShruti.set(p.zid, dm); }

/* ---------- what the backend holds: pasted words, saved edits, switches ---------- */
const learnIn = { ok: false, words: [], edits: [], off: new Set(), offInfo: new Map() };
if (BACKEND) {
  try {
    const res = await fetch(`${BACKEND}/learn/export?days=45`, { headers: { 'x-cc-job': jobAuthOf(dataRootFrom(privateKey)) } });
    const j = res.ok ? await res.json() : null;
    if (j && j.ok) {
      learnIn.ok = true;
      learnIn.words = Array.isArray(j.words) ? j.words : [];
      learnIn.edits = Array.isArray(j.edits) ? j.edits : [];
      for (const s of Array.isArray(j.switches) ? j.switches : []) if (s && s.off) { learnIn.off.add(str(s.key)); learnIn.offInfo.set(str(s.key), { by: str(s.by), at: str(s.at) }); }
    } else warn(`The backend did not hand over the pasted messages, saved edits and switches (HTTP ${res.status}); this run learns from the records alone.`);
  } catch (err) { warn('The backend could not be reached for the pasted messages, saved edits and switches; this run learns from the records alone.'); }
}
/* What a teammate pasted when marking a message sent is our message to that person: it joins their history (unless the
   records already hold the same words) and is compared with the draft like any other. */
const ctDayEnd = (d) => Date.parse(d + 'T05:59:00Z') + DAY; /* the end of that Central-time day, near enough */
for (const w of learnIn.words) {
  const p = people.get(str(w.zid)); const text = str(w.text).trim(); if (!p || !text) continue;
  const key = msgKey(p.zid, w.day, text);
  if (seenMsg.has(key)) continue;
  seenMsg.add(key);
  const made = Date.parse(w.at); const sameDay = Number.isFinite(made) && new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(made)) === str(w.day);
  const ch = str(w.channel) || 'Message';
  p.h.push({ at: sameDay ? w.at : new Date(ctDayEnd(str(w.day))).toISOString(), ch, who: 'us', mate: str(w.by).split(' ')[0], text: text.slice(0, ITEM_CHARS), body: text, exact: sameDay, src: 'paste' });
}

/* everyone outside the two campaigns with nothing on record leaves here */
for (const [zid, p] of people) if (!p.core && !p.h.length && !(liMack.get(zid) && Number(liMack.get(zid).msgs) > 0) && !liShruti.has(zid)) people.delete(zid);

/* ---------- who the message comes from, and on which channel ---------- */
const CHANNEL_OF = { 'Conversation note': 'LinkedIn', 'Chat screenshot': 'LinkedIn' };
const chanOf = (c) => CHANNEL_OF[c] || c;
const DRAFT_CH = ['LinkedIn', 'Email', 'WhatsApp', 'Telegram']; /* the channels a draft is written for */
function senderOf(p) {
  const m = liMack.get(p.zid); const s = liShruti.get(p.zid);
  if (m && m.reply_needed === true) return { from: 'Mack', channel: 'LinkedIn', why: 'Mack owes a LinkedIn reply' };
  if (s && s.reply_needed === true) return { from: 'Shruti', channel: 'LinkedIn', why: 'Shruti owes a LinkedIn reply' };
  const ex = p.h.filter((x) => x.mate && x.who !== 'call' && x.who !== 'auto').sort((a, b) => str(b.at).localeCompare(str(a.at)))[0];
  if (ex && TEAM.includes(ex.mate)) return { from: ex.mate, channel: DRAFT_CH.includes(chanOf(ex.ch)) ? chanOf(ex.ch) : (p.hasEmail ? 'Email' : 'LinkedIn'), why: `latest exchange was with ${ex.mate}` };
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
/* The kind of message this will most likely be, read from the records: it picks which learned rules apply. The model
   still names the kind it wrote. */
function expectKind(p) {
  const st = L.standing(p.h);
  const tThem = st.theirs ? Date.parse(st.theirs.at) : NaN;
  if (st.side === 'them' && nowMs - tThem <= 30 * DAY) return 'reply';
  const last = Math.max(0, ...p.h.filter((x) => x.who !== 'auto').map((x) => Date.parse(x.at)).filter(Number.isFinite));
  return last && nowMs - last <= 60 * DAY ? 'follow_up' : 'reconnect';
}

/* ---------- the model ---------- */
let calls = 0; let failed = 0;
async function ask(system, user, maxTokens = 3400) {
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

const SYSTEM = `You work out where things stand with one person, draft the next message from our team to them, and judge how they have reacted to us. They may be in our Founder Network (people a core teammate vouches for), a B2B referral partner we are building a relationship with, a client, or another contact we have been in touch with. We are Tech Transpire and True Lean Solutions (Akhani LLC), a US consulting and delivery firm (process, ERP and CRM, custom software and integrations, cloud and IT, data and AI, fractional technology leadership, IT staffing).
Read the whole history before writing.

The situation, from the history and the facts given, never from guesswork:
- "who": what this person is to us right now, in at most 20 words (a client using what we built, a partner who has referred work, someone we met once).
- "stands": where things stand between us now, in at most 30 words: the last thing that happened and what is open.
- "agreed": what was said about the next contact, if anything (they will come back when ready, we said we would send something, a call is set), in at most 25 words, with the exact sentence from the history that shows it ("agreed_quote") and its date ("agreed_date"). Empty when nothing was said.
- "wait_until": only when their own words ask us to wait or name when to come back: that day as YYYY-MM-DD, with their exact words ("wait_quote"). Otherwise empty.
- "works": up to three things they have responded well to or asked for in how we deal with them. "avoid": up to three things they asked us not to do or reacted badly to. Each with their exact words from the history. Leave both empty rather than guess.
Never put a personal matter in the situation: health, money, immigration or visas, family events, bereavement.

The message. Decide the kind:
- "reply": their latest message has not been answered by us. Answer what they actually said or asked.
- "follow_up": we spoke or met recently and something was left open (a promise, a next step, a question). Move that forward.
- "reconnect": it has gone quiet. A short personal note grounded in something real from the history; no pitch, and at most a light ask.
Rules:
- The message must fit the situation. When the next move is theirs (they said they will come back, they asked for time, they are working on something first), do not ask for a call or a meeting and do not press. Write a light, useful follow-up that fits where they are: ask how the thing they are working on is going, or offer one concrete help, in a way they can answer in a line. When something was agreed, respect it.
- Never repeat what our side last sent them. Continue from it.
- Use only facts in the history. Never invent results, prices, dates, meetings, names, introductions or commitments. If something is unknown, leave it out rather than guess.
- Never mention internal notes, the CRM, Telegram team chats, this dashboard, or that the message was drafted.
- Plain US English. No em dashes or en dashes. No "I hope this finds you well". No hype.
- Match their length: the user message gives a target word count. Stay within 20 percent of it. Someone who writes two lines gets two lines; someone who writes paragraphs gets a fuller message.
- Write the way they write: if they are informal, be informal; if they are formal, be formal. Mirror greetings they use with us.
- Never bring up their personal matters, or anything said in a team group they were not addressing to us.
- One ask at most, specific and easy to say yes to.
What our team has taught us. The user message may carry: notes on this person taken from how our team changed earlier drafts to them; rules for how this teammate writes, or for this kind of situation; earlier drafts for this person; and real messages the teammate sent to other people. Follow the notes and the rules; a note on this person outranks a rule. Do not reuse the wording of an earlier draft. The real messages show voice and shape only: never take a name, a fact or a detail from them.

Their reaction: from their own messages and calls only (never our messages or our notes about them), judge how they feel about hearing from us lately:
- "happy": warm, engaged, eager, thanking us, asking for more.
- "neutral": polite, brief, transactional, or slow but not negative.
- "unhappy": annoyed, declining, asking us to stop, complaining, or clearly pulling away.
- "none": they have never written or spoken to us in the history.
Quote the one sentence of theirs that best shows it, copied exactly from the history (at most 25 words), and give its date.
What you talked about: "talk" is "business" when our side and they have discussed work in the history, in a message or a call (their needs or ours, a project, a deal, a referral or introduction, a partnership, hiring or a service), "personal" when there is contact but only greetings, congratulations or personal news, and "none" when there is no exchange at all. Quote the one sentence that best shows it ("talk_quote", copied exactly from the history, at most 25 words, either side) and its date ("talk_date"); for "none" leave both empty.
What is still open. From the last 60 days of the history only, list at most three things that nothing later in the history settles:
- "them": a question they asked us, or something they asked us for, that our side never answered or delivered, even when later messages moved on to other subjects.
- "us": something our side said it would do for them (send a document, make an introduction, come back with an answer or a date) that the history does not show done.
Leave out anything a later record answers, delivers or withdraws, pleasantries, and things that are theirs to do. For each, copy the sentence that shows it exactly from the history (at most 25 words) with its date. An empty list is the right answer when nothing is open.
${P.PROMPT}

Reply with JSON only, and never use the double quote character inside a value: {"situation":{"who":"","stands":"","agreed":"","agreed_quote":"","agreed_date":"","wait_until":"","wait_quote":"","works":[{"what":"at most 15 words","quote":"their exact words"}],"avoid":[{"what":"at most 15 words","quote":"their exact words"}]},"kind":"reply|follow_up|reconnect","subject":"email only, else empty","message":"the message","basis":"at most 25 words: which part of the history this answers or builds on, with its date","caution":"at most 20 words: anything the sender should check before sending, else empty","mood":"happy|neutral|unhappy|none","mood_quote":"their exact words, else empty","mood_date":"YYYY-MM-DD, else empty","talk":"business|personal|none","talk_quote":"the exact sentence, else empty","talk_date":"YYYY-MM-DD, else empty","open":[{"who":"them|us","what":"at most 18 words: what is open, in plain words","quote":"the exact sentence","date":"YYYY-MM-DD"}],${P.JSON_KEYS}}.`;

const LEARN_SYSTEM = `You compare a message our team was handed as a draft with the message a teammate actually sent to the same person, so that later drafts come closer to what the team sends. The sent message is the better one by definition: the teammate knows the person.
Say what happened:
- "edited": the same purpose, with some of the wording changed.
- "rewritten": the same purpose, in mostly new words.
- "different": the sent message is about another subject altogether (the draft followed up on one thing and the sent message deals with something unrelated). Then tags must be empty.
"tags": which of these describe how the sent message differs from the draft, and only those that clearly apply:
- "warmer": more personal or friendly.
- "plainer": more casual and plain-spoken.
- "more_formal": more formal.
- "more_specific": names a concrete thing where the draft spoke generally.
- "less_context": drops a recap or background the draft carried.
- "softer_ask": the ask is lighter or more optional.
- "firmer_ask": the ask is more direct, with a specific next step.
Length, greeting, sign-off, whether it asks for a call and whether it ends on a question are counted elsewhere: do not report them.
"note": one instruction for the next draft to this one person, at most 25 words, only when the difference shows something about this person or this relationship: what to ask or not to ask them, what to mention, how they are addressed, what stage they are at. Leave it empty when the change is only the teammate's general style. Never a personal matter (health, money, family, immigration).
"why": at most 20 words, plainly, what the teammate changed.
Reply with JSON only, and never use the double quote character inside a value: {"outcome":"edited|rewritten|different","tags":[],"note":"","why":""}.`;

const WHO_LABEL = { us: (x) => `from our side${x.mate ? ' (' + x.mate + ')' : ''}`, them: () => 'from them', note: (x) => `our note${x.mate ? ' (' + x.mate + '\'s LinkedIn)' : ''}`, call: () => 'call or meeting', auto: () => 'automatic notice from our booking or calendar system, not a message anyone wrote', other: () => 'someone else on the thread' };
const histText = (p) => {
  const h = p.h.filter((x) => x.at).sort((a, b) => str(b.at).localeCompare(str(a.at)));
  const out = []; let size = 0; let left = 0;
  for (const x of h) {
    const block = `[${day(x.at)} · ${x.ch} · ${(WHO_LABEL[x.who] || WHO_LABEL.other)(x)}]\n${scrub(x.text)}`;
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

/* ---------- memory: the drafts on file, and what was sent after them ---------- */
const cache = new Map(prevState.filter((s) => s && s.zid).map((s) => [str(s.zid), s]));
const learnRow = prevState.find((s) => s && s.kind === 'learn') || {};
let pairs = (Array.isArray(learnRow.pairs) ? learnRow.pairs : []).filter((p) => p && Number.isFinite(p.t) && nowMs - p.t <= L.SET.pairsKeepDays * DAY);
const pairIds = new Set(pairs.map((p) => p.id));
const seen = new Map((Array.isArray(learnRow.seen) ? learnRow.seen : []).filter((s) => s && s.k && nowMs - s.t <= 60 * DAY).map((s) => [s.k, s.t]));
const held = learnRow.held && typeof learnRow.held === 'object' ? learnRow.held : {};
const draftsOf = (c) => (c && c.message ? [{ at: c.at, kind: c.kind, channel: c.channel, from: c.from, message: c.message, subject: c.subject || '', paired: Boolean(c.paired), rules: c.rules || [], cur: true }, ...(Array.isArray(c.prev) ? c.prev : [])] : []);
const sentKey = (zid, text) => 'm:' + sha(zid + '|' + norm(text).slice(0, 80));
const editsBy = new Map();
for (const e of learnIn.edits) { const z = str(e.zid); if (!str(e.text).trim() || !people.has(z)) continue; if (!editsBy.has(z)) editsBy.set(z, []); editsBy.get(z).push({ t: Date.parse(e.at), text: str(e.text), by: str(e.by).split(' ')[0], how: str(e.how) }); }

const toCompare = []; let skippedStale = 0;
for (const p of people.values()) {
  const c = cache.get(p.zid); const ds0 = draftsOf(c).map((d) => Object.assign(d, { t: Date.parse(d.at) })).filter((d) => Number.isFinite(d.t));
  if (!ds0.length) continue;
  const sent = p.h.filter((x) => x.who === 'us' && str(x.body || x.text).trim()).map((x) => ({ k: sentKey(p.zid, x.body || x.text), t: Date.parse(x.at), text: str(x.body || x.text), by: str(x.mate), ch: chanOf(x.ch), src: x.src || 'record' }));
  /* an edit saved on the dashboard stands for what the team wanted sent: the last one made while a draft was current */
  const edits = (editsBy.get(p.zid) || []).filter((e) => Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
  const lastPer = new Map();
  for (const e of edits) { const d = [...ds0].sort((a, b) => b.t - a.t).find((x) => x.t <= e.t); if (d) lastPer.set(d.t, e); }
  for (const e of lastPer.values()) sent.push({ k: 'e:' + sha(p.zid + '|' + e.t), t: e.t, text: e.text, by: e.by, ch: '', src: 'edit' });
  const theirs = p.h.filter((x) => x.who === 'them' && str(x.text).trim()).map((x) => Date.parse(x.at)).filter(Number.isFinite);
  const r = L.pairUp({ drafts: ds0, sent, theirs, seen: new Set(seen.keys()) });
  for (const s of r.skipped) { seen.set(s.k, nowMs); if (s.why === 'stale') skippedStale += 1; }
  for (const pr of r.pairs) toCompare.push({ p, c, draft: pr.draft, sent: pr.sent });
}
toCompare.sort((a, b) => b.sent.t - a.sent.t);
let learnCalls = 0; let pairsNew = 0; let learnWaiting = 0; let notesNew = 0;
const PARALLEL = Math.max(1, Number(ENV.FN_DRAFTS_PARALLEL || 8));
async function compareOne(x) {
  const { p, c, draft, sent } = x;
  const id = sha(p.zid + '|' + sent.k);
  if (pairIds.has(id)) { seen.set(sent.k, nowMs); return; }
  const dText = L.stripSignature(draft.message); const sText = L.stripSignature(sent.text);
  const sim = Math.round(L.similarity(dText, sText) * 100) / 100;
  /* How a message is written can only be compared on the channel the draft was written for; what it asks can be
     compared anywhere. An edit saved on the dashboard is the draft's own channel. */
  const sameCh = sent.src === 'edit' || !sent.ch || sent.ch === draft.channel;
  const mech0 = L.mechTags(dText, sText);
  const mech = { tags: sameCh ? mech0.tags : L.acrossChannels(mech0.tags), ratio: sameCh ? mech0.ratio : null };
  let said = null; let modelTags = []; let note = ''; let why = '';
  if (sim < L.SET.asIs) {
    if (learnCalls >= LEARN_CALLS) { learnWaiting += 1; return; } /* not marked: it is compared on the next run */
    learnCalls += 1;
    const st = c && c.sit ? `What this person is to us: ${str(c.sit.who)}\nWhere things stood: ${str(c.sit.stands)}\n` : '';
    try {
      const out = await ask(LEARN_SYSTEM, `Person: ${p.name}${p.title ? ', ' + p.title : ''}${p.company ? ' at ' + p.company : ''}. Relationship: ${p.rel || (p.b2b ? 'B2B referral partner prospect' : 'contact')}.\n${st}Teammate: ${sent.by || draft.from}. Channel: ${sent.ch || draft.channel}.\n\nThe draft (${day(draft.at)}):\n${scrub(dText)}\n\nWhat was ${sent.src === 'edit' ? 'saved on the dashboard as the version to send' : 'sent'} (${day(new Date(sent.t).toISOString())}):\n${scrub(sText)}`, 700);
      said = str(out.outcome); modelTags = (Array.isArray(out.tags) ? out.tags : []).map(str).filter((t) => L.MODEL_TAGS.includes(t)).slice(0, 4);
      note = clean(out.note, 220); why = clean(out.why, 180);
    } catch (err) { failed += 1; warn(`a comparison for ${p.zid} failed: ${err.message}`); return; }
  }
  const outcome = L.outcomeOf(sim, said);
  const tags = outcome === 'as_is' || outcome === 'different' ? [] : [...new Set([...mech.tags, ...(sameCh ? modelTags : L.acrossChannels(modelTags))])];
  pairs.push({ id, zid: p.zid, by: sent.by || '', dby: draft.from || '', ch: sameCh ? draft.channel || sent.ch || '' : sent.ch, kind: draft.kind || '', cls: L.sitOf(p, draft.kind), t: sent.t, at: new Date(sent.t).toISOString(), src: sent.src, sim, ratio: mech.ratio, outcome, tags, why, rules: draft.rules || [] });
  pairIds.add(id); seen.set(sent.k, nowMs); pairsNew += 1;
  /* the draft is marked compared, wherever it sits in this person's memory */
  if (c) { if (draft.cur) c.paired = true; else for (const d of c.prev || []) if (d.at === draft.at) d.paired = true; }
  if (note && outcome !== 'as_is') { const before = JSON.stringify(c.notes || []); c.notes = L.addNote(c.notes, { text: note, at: new Date(sent.t).toISOString(), src: sent.src }, nowMs); if (JSON.stringify(c.notes) !== before) notesNew += 1; }
}
{ const q = toCompare.slice(); await Promise.all(Array.from({ length: PARALLEL }, async () => { while (q.length) await compareOne(q.shift()); })); }

/* ---------- the rules now in force ---------- */
const ruled = L.rulesFrom(pairs, held, learnIn.off, nowMs);
const rules = ruled.rules;
const liveKeys = new Set(rules.filter((r) => !r.off).map((r) => r.key));
const allOff = learnIn.off.has('all');

/* ---------- real messages as models: our side's own messages, with what kind each was ---------- */
const corpus = [];
for (const p of people.values()) {
  const h = p.h.filter((x) => Number.isFinite(Date.parse(x.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  h.forEach((x, i) => {
    if (x.who !== 'us' || !TEAM.includes(str(x.mate)) || !str(x.body || x.text).trim()) return;
    const t = Date.parse(x.at); const before = h.slice(0, i).filter((y) => y.who !== 'auto');
    const lastThem = [...before].reverse().find((y) => y.who === 'them'); const lastAny = before[before.length - 1];
    const lastUs = [...before].reverse().find((y) => y.who === 'us');
    const kind = lastThem && t - Date.parse(lastThem.at) <= 14 * DAY && (!lastUs || Date.parse(lastUs.at) < Date.parse(lastThem.at)) ? 'reply' : lastAny && t - Date.parse(lastAny.at) <= 60 * DAY ? 'follow_up' : 'reconnect';
    corpus.push({ zid: p.zid, by: x.mate, ch: chanOf(x.ch), t, text: str(x.body || x.text), kind, cls: L.sitOf(p, kind), name: p.name, company: p.company });
  });
}
const mass = L.massOpenings(corpus);

/* ---------- draft (incremental) ---------- */
const work = []; const roll = [];
for (const p of people.values()) {
  const c = cache.get(p.zid);
  const s = senderOf(p); const hist = histText(p); const rev = reviewLine(p); const dl = dealLine(p); const len = lengthOf(p, s.channel);
  const notesOn = !allOff && !learnIn.off.has('p:' + p.zid);
  const pnotes = notesOn && c && Array.isArray(c.notes) ? L.addNote(c.notes, null, nowMs) : [];
  const input = { v: PROMPT_V, s, hist: hist.text, rev, dl, len, who: [p.name, p.title, p.company, p.rel, p.priority, p.b2b], notes: pnotes.map((n) => n.text) };
  const expect = expectKind(p); const cls = L.sitOf(p, expect);
  const mine = L.rulesFor(rules, { by: s.from, ch: s.channel, cls });
  Object.assign(p, { s, hist, rev, dl, len, hh: sha(input), pnotes, expect, cls, mine });
  if (!c || !c.message || c.h !== p.hh) { work.push(p); continue; }
  /* Dec 18, 2026: Founder Network Priority reads whether we talked business; anyone in the Founder Network and not in
     B2B whose draft predates that read is drafted again once, the rest keep theirs */
  if (p.core && !p.b2b && /Founder Network/.test(p.rel) && !('talk' in c)) { work.push(p); continue; }
  /* Dec 18, 2026: Platform Providers reads whether they could deliver work; anyone in the two campaigns who has talked
     with us and whose draft predates that read is drafted again once */
  if (P.wantsRead(p) && !('provider' in c)) { work.push(p); continue; }
  const had = new Set(c.rules || []);
  if ([...had].some((k) => !liveKeys.has(k))) { work.push(p); continue; } /* written with a rule that is off or has lapsed */
  if (mine.some((r) => !had.has(r.key))) roll.push(p); /* a new rule applies: rewritten a few at a time */
}
/* most recent conversations first, so a backlog never delays someone who just wrote */
const recent = (a, b) => str(b.hist.last).localeCompare(str(a.hist.last));
work.sort(recent); roll.sort(recent);
const queue = [...work, ...roll.slice(0, ROLL)].slice(0, MAX_CALLS);
let drafted = 0; let streak = 0; let redone = 0;
const fmtDay = (iso) => day(iso);
function userText(p, examples) {
  const prev = draftsOf(cache.get(p.zid)).slice(0, L.SET.keepDrafts);
  const words = L.targetWords(p.len.words, p.mine);
  const lines = [
    `Person: ${p.name}${p.title ? ', ' + p.title : ''}${p.company ? ' at ' + p.company : ''}. Relationship: ${p.rel || (p.b2b ? 'B2B referral partner prospect' : p.core ? 'Founder Network' : 'a contact in no campaign')}${p.b2b && p.rel ? '; also a B2B referral partner prospect' : ''}.`,
    `Write as: ${VOICE[p.s.from] || VOICE.Mack}`,
    `Channel: ${p.s.channel}. Address them as ${p.first || p.name}.`,
    `Target length: about ${words} words (${p.len.basis}${words !== p.len.words ? `; adjusted from ${p.len.words} because ${p.s.from} sends these ${words < p.len.words ? 'shorter' : 'longer'} than drafted` : ''}).`,
  ];
  const st = L.standing(p.h);
  lines.push(st.side === 'them' ? `Who wrote last: they did, on ${fmtDay(st.theirs.at)} (${st.theirs.ch}).` : st.side === 'us' ? `Who wrote last: our side did, on ${fmtDay(st.ours.at)} (${st.ours.ch}${st.ours.by ? ', ' + st.ours.by : ''}).` : 'Who wrote last: no message either way is on record.');
  if (p.pnotes.length) lines.push('', 'Notes on this person, from how our team changed earlier drafts to them (follow these):', ...p.pnotes.map((n) => `- ${n.text}`));
  const said = (r) => (r.tag === 'shorter' || r.tag === 'longer' ? !Number.isFinite(r.ratio) : true);
  const voice = p.mine.filter((r) => r.scope === 'sender' && said(r)).map((r) => `- ${r.text}`);
  const sitRules = p.mine.filter((r) => r.scope === 'situation').map((r) => `- ${r.text}`);
  if (voice.length) lines.push('', `How ${p.s.from} writes on ${p.s.channel}, learned from what was actually sent (follow these):`, ...voice);
  if (sitRules.length) lines.push('', `What our team sends in this kind of situation (${L.sitLabel(p.cls)}), learned from what was actually sent (follow these):`, ...sitRules);
  if (p.rev) lines.push('', p.rev);
  if (p.dl) lines.push('', 'Deals on them or their company:', p.dl);
  if (prev.length) lines.push('', 'Earlier drafts for this person, newest first (do not reuse their wording):', ...prev.map((d) => `[drafted ${fmtDay(d.at)}, ${d.kind || 'message'}, ${d.channel || ''}]\n${scrub(d.message).slice(0, 700)}`));
  if (examples.length) lines.push('', `Real messages ${p.s.from} sent to other people (voice and shape only; never take a name, fact or detail from them):`, ...examples.map((c, i) => `${i + 1}. [${c.ch}]\n${scrub(L.maskExample(c)).slice(0, 700)}`));
  lines.push('', `History, newest first (${p.hist.n} records):`, p.hist.text || '(nothing on record beyond the facts above)');
  return lines.join('\n');
}
async function draftOne(p) {
  let examples = L.pickExamples(corpus, { zid: p.zid, by: p.s.from, ch: p.s.channel, kind: p.expect, cls: p.cls }, nowMs, mass);
  const own = [p.name, p.company, p.title, p.rev, p.dl, ...p.h.map((x) => x.text)].join(' \n ');
  let out;
  try {
    out = await ask(SYSTEM, userText(p, examples)); streak = 0;
    /* a name carried over from someone else's message: written again with no examples */
    if (examples.length && L.leaked(str(out.message), examples.map((c) => L.maskExample(c)), own).length) { redone += 1; examples = []; out = await ask(SYSTEM, userText(p, examples)); }
  } catch (err) {
    failed += 1; streak += 1; warn(`draft for ${p.zid} failed: ${err.message}`);
    if (streak >= 3 && !drafted) fail('three drafts in a row failed before any succeeded; stopping the run.');
    return;
  }
  /* the history the model saw was already scrubbed of links, addresses and numbers; only the dashes the voice forbids go */
  const message = clean(out.message, 1400);
  if (!message) { failed += 1; return; }
  /* a reaction is kept only with a quote that is really theirs: the quote must appear in their own messages or calls */
  const theirText = norm(p.h.filter((x) => x.who === 'them' || x.who === 'call').map((x) => scrub(x.text)).join(' \n '));
  const allText = norm(p.h.map((x) => scrub(x.text)).join(' \n '));
  const quote = str(out.mood_quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
  let mood = ['happy', 'neutral', 'unhappy', 'none'].includes(out.mood) ? out.mood : null;
  const quoteOk = Boolean(quote) && norm(quote).length >= 6 && theirText.includes(norm(quote));
  if (mood && mood !== 'none' && !quoteOk) mood = null;
  /* what we talked about: business or personal stands only with a sentence that is really in the history */
  const tq = str(out.talk_quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
  let talk = ['business', 'personal', 'none'].includes(out.talk) ? out.talk : null;
  if (talk && talk !== 'none' && !(norm(tq).length >= 6 && allText.includes(norm(tq)))) talk = null;
  const talkDate = talk && talk !== 'none' && /^\d{4}-\d\d-\d\d$/.test(str(out.talk_date)) ? str(out.talk_date) : '';
  /* what is still open is kept only with a sentence that is really in the history, on the side it is claimed for */
  const sideText = { them: theirText, us: norm(p.h.filter((x) => x.who === 'us' || x.who === 'call' || x.who === 'note').map((x) => scrub(x.text)).join(' \n ')) };
  const cut60 = new Date(nowMs - 60 * DAY).toISOString().slice(0, 10);
  const open = (Array.isArray(out.open) ? out.open : []).map((o) => {
    const who = o && (o.who === 'them' || o.who === 'us') ? o.who : null;
    const q = str(o && o.quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 240);
    const date = /^\d{4}-\d\d-\d\d$/.test(str(o && o.date)) ? str(o.date) : '';
    if (!who || norm(q).length < 8 || !sideText[who].includes(norm(q)) || (date && date < cut60)) return null;
    return { who, what: clean(o.what, 160), quote: q, date, k: sha(norm(q)).slice(0, 10) };
  }).filter((o) => o && o.what).slice(0, 3);
  /* the situation: the model's lines held to the record, and who wrote last read from the record */
  const st = L.standing(p.h);
  const sit = L.cleanSituation(out.situation, { theirs: theirText, all: allText, today: todayDay });
  const provider = P.wantsRead(p) ? P.cleanProvider(out.provider, { allText, norm }) : null;
  const ball = { side: st.side, theirs: st.theirs ? { at: st.theirs.at, ch: st.theirs.ch } : null, ours: st.ours ? { at: st.ours.at, ch: st.ours.ch, by: st.ours.by, text: scrub(st.ours.text).slice(0, 180) } : null };
  const was = cache.get(p.zid);
  const prev = was && was.message ? [{ at: was.at, kind: was.kind, channel: was.channel, from: was.from, message: was.message, paired: Boolean(was.paired), rules: was.rules || [] }, ...(Array.isArray(was.prev) ? was.prev : [])].slice(0, L.SET.keepDrafts) : [];
  cache.set(p.zid, { zid: p.zid, h: p.hh, at: today.toISOString(), open, kind: ['reply', 'follow_up', 'reconnect'].includes(out.kind) ? out.kind : 'reconnect',
    channel: p.s.channel, from: p.s.from, fromWhy: p.s.why, subject: p.s.channel === 'Email' ? clean(out.subject, 120) : '', message,
    basis: clean(out.basis, 220), caution: clean(out.caution, 160), last: p.hist.last, records: p.hist.n,
    talk, talk_date: talkDate, provider,
    mood, mood_quote: mood && mood !== 'none' ? quote : '', mood_date: mood && mood !== 'none' && /^\d{4}-\d\d-\d\d$/.test(str(out.mood_date)) ? str(out.mood_date) : '',
    words: L.targetWords(p.len.words, p.mine), words_basis: p.len.basis, b2b: p.b2b, core: p.core,
    sit: sit ? Object.assign(sit, { ball }) : { who: '', stands: '', agreed: '', agreed_quote: '', agreed_date: '', wait_until: '', wait_quote: '', works: [], avoid: [], ball },
    cls: p.cls, rules: p.mine.map((r) => r.key), ex: examples.length, notes: was && Array.isArray(was.notes) ? was.notes : [], prev, paired: false });
  drafted += 1;
}
await Promise.all(Array.from({ length: PARALLEL }, async () => { while (queue.length) await draftOne(queue.shift()); }));

/* ---------- what is published ---------- */
const notesShown = (c) => (allOff || learnIn.off.has('p:' + c.zid) ? [] : L.addNote(c.notes, null, nowMs).map((n) => ({ at: n.at, text: n.text })));
const rows = [...people.values()].map((p) => [p, cache.get(p.zid)]).filter(([, c]) => c && c.message).map(([p, c]) => {
  const { h, prev, paired, notes: n0, core, open, ...r } = c;
  /* What is still open feeds Possibly missed only for the people it always covered; everyone else is judged there by
     the read for missed follow-ups, which also says whether they are worth one. */
  return Object.assign({ kind_row: 'draft', stale: h !== p.hh }, r, p.core ? { open: open || [] } : {}, { core: p.core, notes: notesShown(c), prev_n: (prev || []).length, rules: (c.rules || []).filter((k) => liveKeys.has(k)) },
    /* Platform Providers: the provider read and the counted facts, for people in the two campaigns who talked with us */
    P.wantsRead(p) ? { name: p.name, title: p.title, company: p.company, account_id: p.accountId || null, rel: p.rel, pf: P.factsOf(p.h, nowMs) } : {});
});
const pending = [...people.values()].filter((p) => { const c = cache.get(p.zid); return !c || !c.message || c.h !== p.hh; }).length;
const others = [...people.values()].filter((p) => !p.core).length;
const run = { kind_row: 'run', at: today.toISOString(), model: MODEL, people: people.size, campaign: people.size - others, others, drafted, pending, failed, calls, feed: Boolean(feed), linkedin: liDm.length > 0, shruti: shruti.length > 0, v: PROMPT_V };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'fn_drafts.json'), JSON.stringify([run, ...rows]));

const ruleRows = rules.map((r) => ({ kind_row: 'rule', key: r.key, scope: r.scope, by: r.by, ch: r.ch, cls: r.cls, cls_label: r.cls ? L.sitLabel(r.cls) : '', tag: r.tag, label: r.label, text: r.text, n: r.n, of: r.of, people: r.people, since: r.since, last: r.last, ratio: r.ratio, kept: Boolean(r.held),
  off: r.off, off_by: (learnIn.offInfo.get(r.key) || learnIn.offInfo.get('all') || {}).by || '', off_at: (learnIn.offInfo.get(r.key) || learnIn.offInfo.get('all') || {}).at || '', used: rows.filter((d) => (d.rules || []).includes(r.key)).length }));
const weekRows = L.weekStats(pairs, nowMs).map((w) => Object.assign({ kind_row: 'week' }, w));
const pairRows = [...pairs].sort((a, b) => b.t - a.t).slice(0, 80).map((p) => ({ kind_row: 'pair', zid: p.zid, by: p.by, ch: p.ch, at: p.at, src: p.src, outcome: p.outcome, tags: p.tags, why: p.why || '' }));
const learnRun = { kind_row: 'run', at: today.toISOString(), backend: learnIn.ok, all_off: allOff, compared_new: pairsNew, compared: pairs.length, waiting: learnWaiting, stale_skipped: skippedStale, learn_calls: learnCalls, notes_new: notesNew,
  notes_people: [...cache.values()].filter((c) => c && c.zid && people.has(c.zid) && Array.isArray(c.notes) && c.notes.length).length, rules: rules.length, rules_off: rules.filter((r) => r.off).length, words: learnIn.words.length, edits: learnIn.edits.length, examples_from: corpus.length, redone };
writeFileSync(join(outDir, 'draft_learn.json'), JSON.stringify([learnRun, ...ruleRows, ...weekRows, ...pairRows]));

/* ---------- capabilities added to Zoho (backend/caps.js), only what changed since the last run ---------- */
const capRow = prevState.find((s) => s && s.kind === 'capw') || {};
const capSent = new Map(Object.entries(capRow.sent || {}));
const capOut = { tried: 0, written: 0, nothing_new: 0, failed: 0, not_theirs: 0, stopped: null };
if (BACKEND && !/^(off|0)$/i.test(str(ENV.CAPS_AUTO))) {
  const capAll = P.capItems(rows, { ownCo: OWN_CO, sizes: new Map((dsOpt('account_sizes') || []).map((a) => [str(a.id), a.No_Of_employees])) });
  capOut.not_theirs = capAll.skipped || 0;
  const items = capAll.map((it) => ({ it, h: sha(JSON.stringify(it)) })).filter(({ it, h }) => capSent.get(it.account_id) !== h);
  const todo = items.slice(0, Number(ENV.CAPS_MAX || 60));
  for (let i = 0; i < todo.length && !capOut.stopped; i += 30) {
    const batch = todo.slice(i, i + 30);
    try {
      const res = await fetch(`${BACKEND}/caps/auto`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cc-job': jobAuthOf(dataRootFrom(privateKey)) }, body: JSON.stringify({ items: batch.map((x) => x.it) }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j || !j.ok) { capOut.stopped = `the backend answered ${res.status}${j && j.error ? ': ' + j.error : ''}`; break; }
      capOut.tried += batch.length; capOut.written += j.written || 0; capOut.nothing_new += j.nothing_new || 0; capOut.failed += j.failed || 0;
      const ok = new Set((j.results || []).filter((x) => x.r === 'written' || x.r === 'nothing_new' || x.r === 'skipped').map((x) => str(x.account_id)));
      for (const { it, h } of batch) if (ok.has(it.account_id)) capSent.set(it.account_id, h);
      if (j.stopped) capOut.stopped = j.stopped;
      if (j.limit) capOut.stopped = 'today’s limit for capability writes was reached';
    } catch (err) { capOut.stopped = 'the backend could not be reached'; }
  }
  if (capOut.stopped) warn(`Capabilities to Zoho stopped: ${capOut.stopped}.`);
}
console.log(`Platform providers: ${rows.filter((r) => r.provider && (r.provider.could === 'yes' || r.provider.could === 'maybe')).length} people could deliver work; capabilities sent for ${capOut.tried} companies, ${capOut.written} written to Zoho, ${capOut.nothing_new} already there, ${capOut.failed} refused; ${capOut.not_theirs} companies left alone because the person does not run them.`);

const state = [...cache.values()].filter((c) => c && c.zid && people.has(c.zid));
state.push({ kind: 'capw', at: today.toISOString(), sent: Object.fromEntries(capSent) });
state.push({ kind: 'learn', at: today.toISOString(), pairs, seen: [...seen].map(([k, t]) => ({ k, t })), held: ruled.held });
writeFileSync(join(outDir, 'fn_drafts_state.json'), JSON.stringify(state));
console.log(`Drafts: ${people.size} people (${people.size - others} in the two campaigns, ${others} others with a conversation on record; ${coreN} campaign people before anyone was dropped); drafted ${drafted}, still waiting ${pending}, failed ${failed}, model calls ${calls}.`);
console.log(`Learning: ${pairsNew} new comparisons (${learnCalls} read by the model, ${learnWaiting} waiting for the next run, ${skippedStale} left out because they wrote in between), ${pairs.length} on record; ${notesNew} new notes on people; ${rules.length} rules in force (${rules.filter((r) => r.off).length} switched off); ${learnIn.words.length} pasted messages and ${learnIn.edits.length} saved edits read from the backend${learnIn.ok ? '' : ' (the backend did not answer)'}; ${redone} drafts written again without examples.`);
if (failed && !drafted && work.length) process.exit(1);

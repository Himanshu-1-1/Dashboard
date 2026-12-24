#!/usr/bin/env node
// Daily review of what Founder Network people said, for needs we could turn into client deals (the Possible deals card on
// Founder Network Today). Runs in .github/workflows/deal-signals.yml, never on a laptop and never in the page.
//
//   ANTHROPIC_API_KEY=... MAIL_KEY=... node scripts/deal_signals.mjs --zoho review.json --in sealed/ --out out/
//
// Inputs
//   --zoho  the JSON written by `python scripts/fetch_zoho.py --set review` (Founder Network people, every deal, the
//           Chief of Staff bot's conversation notes, descriptions of recent Founder Network meetings in Zoho).
//   --in    a folder of sealed files: cos.sealed.json (the Chief of Staff feed: their emails and messages, Fireflies calls
//           with transcripts, the team's Telegram), ffsum-*.sealed.json (Fireflies summaries per Zoho contact) and,
//           when an earlier run left one, state.sealed.json (what has been reviewed already). Opened with MAIL_KEY.
// Output (--out)
//   deal_signals.json        rows for the page: one per distinct need per person, one per need on a call nobody could be
//                            tied to (Unmatched), and one run row saying what was reviewed and what is still waiting.
//   deal_signals_state.json  the review cache, so a record is sent to the model once, not every day.
// The workflow seals both with scripts/seal.mjs; neither is ever written anywhere in plaintext beyond the job's disk.
//
// Two steps. Extract: each new record (a call, or a person's new emails, messages, notes and meeting descriptions) goes to
// the model, which returns the needs a named outside person voiced or implied, each with a verbatim quote that is then
// checked against the record (a quote not found is dropped). Consolidate: each person's needs from the last 90 days go
// back with every deal on them or their company, to merge repeats and say whether an open deal, or a signed one we are
// still delivering, already covers each need. A covered need is kept but marked, so the page can fold it away; everything else is a possible deal.
// Node standard library only (Node 20+ for fetch).
import { constants, createDecipheriv, createHash, createPrivateKey, privateDecrypt } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { makeClaude } from './claude_api.mjs';
import { NOBODY } from './li_chat.mjs';
import { openFeed } from './open_feed.mjs';
import { listRule, repointRows } from './one_person.mjs';
import { noContacts } from './scrub_rules.mjs';

const ENV = process.env;
const DAYS = Number(ENV.DEAL_SIGNALS_DAYS || 90);
const MODEL = ENV.DEAL_SIGNALS_MODEL || 'claude-sonnet-5-5';
const MAX_CALLS = Number(ENV.DEAL_SIGNALS_MAX_CALLS || 150); /* model calls per run; a backlog carries over to the next day */
const CALL_CHARS = 60000; /* a transcript longer than this is cut; the summary always goes with it */
const GROUP_CHARS = 30000; /* a person's small records are sent together up to this size */
const PROMPT_V = 'v2'; /* bump to send everything again after a prompt change */
const MERGE_V = 'm2'; /* bump when only the check of needs against deals changes: one call a person, no record read again */
const TEAM_FIRST = ['mack', 'hemang', 'shruti', 'himanshu', 'vansh', 'meera', 'pulkit', 'harsh', 'bilal', 'devjet'];
const OPEN_STAGES_NOT = new Set(['closed', 'closed lost', 'closed lost to competition', 'closed won',
  'work completed', 'amount settled', 'closed completed', 'settled up', 'negotiation/review']);
/* Closed is signed and being delivered; what the client says about that work is part of it, not a new deal (Dec 24, 2026:
   13 of the 62 needs with no deal came from one client whose project we were building). Work Completed and Amount Settled
   are finished, so new work with that client is a need again. Negotiation/Review is Zoho's own name behind Closed. */
const DELIVERING = new Set(['closed', 'closed won', 'negotiation/review']);
const NOT_CLIENT_TYPES = /referral partner|platform provider/i;
const EXCLUDE_SRC = /neo ?sapien/i;

const fail = (msg) => { console.error('::error::' + msg); process.exit(1); };
const warn = (msg) => console.log('::warning::' + msg);
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const str = (v) => (v == null ? '' : String(v));
const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const nameKey = (first, last) => { const f = norm(first).split(' ')[0]; const l = norm(last).split(' ').filter(Boolean).pop(); return f && l && f.length > 1 && l.length > 1 ? f + ' ' + l : null; };
const lookupId = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : '');
const scrub = noContacts;
const today = new Date();
const since = new Date(today.getTime() - DAYS * 86400000);
const inWindow = (at) => { const t = new Date(at); return !Number.isNaN(t.getTime()) && t >= since && t <= new Date(today.getTime() + 86400000); };

/* ---------- inputs ---------- */
const zohoPath = arg('zoho'); const inDir = arg('in'); const outDir = arg('out');
if (!zohoPath || !inDir || !outDir) fail('usage: node scripts/deal_signals.mjs --zoho review.json --in sealed/ --out out/');
const claude = makeClaude({ model: MODEL, onFatal: fail, planMax: 40 });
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
const fnRows = ds('fn_people'); const deals = ds('review_deals'); const notes = ds('contact_notes'); const zMeetings = ds('fn_meeting_notes');

/* every contact, to tell who the bot means when a contact was merged away; without it nobody is called gone */
const everyone = (((zohoRaw.datasets || {}).match_people || {}).data || {}).data || [];
let feed = null; let gone = new Map(); const ffsum = []; let prevState = [];
for (const f of readdirSync(inDir).filter((x) => x.endsWith('.sealed.json'))) {
  let opened;
  try { opened = openSealed(join(inDir, f)); } catch (err) { warn(`${f} could not be opened (${err.message}); it is left out.`); continue; }
  const d = opened.datasets || {};
  if (opened.lazy && opened.lazy.cos_feed) {
    /* in one shape before anything reads it: one record per person, one item per LinkedIn message, one way to say who wrote (scripts/open_feed.mjs) */
    const r = openFeed(JSON.parse(gunzipSync(Buffer.from(opened.lazy.cos_feed, 'base64')).toString('utf8')), { contacts: everyone, notes: notes, nonZoho: (opened.datasets || {}).non_zoho_people });
    feed = r.feed; gone = r.gone;
  }
  if (Array.isArray(d.ff_summaries)) ffsum.push(...d.ff_summaries);
  if (Array.isArray(d.deal_signals_state)) prevState = d.deal_signals_state;
}
/* a call summary or a LinkedIn review kept on a contact that was merged away belongs to the one that was kept */
ffsum.splice(0, ffsum.length, ...repointRows(ffsum, gone, listRule('ff_summaries')));
if (!feed) warn('No Chief of Staff feed (cos.sealed.json), so emails, messages, Telegram and call transcripts are not reviewed this run.');

/* ---------- who is in scope ---------- */
const people = new Map(); /* zid -> person */
for (const z of fnRows) {
  const zid = str(z.id); if (!zid) continue;
  if (z.DO_NOT_CONTACT === true || ['9', '11', '33'].includes(str(z.Priority))) continue;
  people.set(zid, { zid, name: str(z.Full_Name) || `${str(z.First_Name)} ${str(z.Last_Name)}`.trim(), first: str(z.First_Name), last: str(z.Last_Name),
    company: lookupName(z.Account_Name), accountId: lookupId(z.Account_Name), title: str(z.Title), key: nameKey(z.First_Name, z.Last_Name),
    emails: [z.Email, z.Personal_Email].map((e) => str(e).toLowerCase()).filter(Boolean) });
}
const keyCount = new Map(); for (const p of people.values()) if (p.key) keyCount.set(p.key, (keyCount.get(p.key) || 0) + 1);
const byKey = new Map(); for (const p of people.values()) if (p.key && keyCount.get(p.key) === 1) byKey.set(p.key, p);
const byLast = new Map(); for (const [k, p] of byKey) { const [fi, la] = k.split(' '); if (!byLast.has(la)) byLast.set(la, []); byLast.get(la).push({ fi, p }); }
/* founders named in full (first and last, a pair only one person carries) anywhere in a text */
function named(text) {
  const w = norm(text).split(' '); const hit = new Map();
  for (let i = 1; i < w.length; i += 1) for (const x of byLast.get(w[i]) || []) if (w[i - 1] === x.fi) hit.set(x.p.zid, x.p);
  return [...hit.values()];
}

/* ---------- the feed: their own words, calls and the team's mentions ---------- */
const fPeople = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
const isTeam = (pid) => { const p = fPeople.get(pid); return Boolean(p && (p.rel === 'internal' || p.rel === 'self')); };
const teamNames = new Set(TEAM_FIRST);
for (const p of fPeople.values()) if (p.id !== NOBODY && (p.rel === 'internal' || p.rel === 'self')) { const k = norm(p.name).split(' ')[0]; if (k) teamNames.add(k); }
const zOf = (pid) => { const p = fPeople.get(pid); const z = p && p.zoho_id ? str(p.zoho_id) : ''; return people.has(z) ? z : null; };

const units = []; /* {key, kind, src, at, title, link, zids[], open (true: speaker may be unknown), text} */
const addUnit = (u) => { if (!u.text || !u.text.trim() || EXCLUDE_SRC.test(u.title || '')) return; u.h = sha([PROMPT_V, u.text, u.zids]); units.push(u); };

for (const it of (feed && feed.items) || []) {
  if (!inWindow(it.at) || EXCLUDE_SRC.test(str(it.src))) continue;
  const parts = Array.isArray(it.p) ? it.p : [];
  const mine = [...new Set(parts.map(([pid]) => zOf(pid)).filter(Boolean))];
  const body = [str(it.title) && 'Title: ' + str(it.title), str(it.sum) && 'Summary: ' + str(it.sum), str(it.text)].filter(Boolean).join('\n');
  if (it.src === 'fireflies') {
    const outside = parts.filter(([pid]) => !isTeam(pid) && !zOf(pid));
    const namedIn = named(str(it.title) + ' ' + str(it.text));
    let zids = mine; let open = false;
    if (!mine.length) {
      /* Fireflies joined late, or the call ran on our own bridge: the invite shows only us, or people outside the network.
         Go by the transcript: founders named in it are candidates, and a need from a speaker nobody can be tied to is Unmatched. */
      if (!outside.length) { zids = namedIn.map((p) => p.zid); open = true; }
      else if (namedIn.length) { zids = namedIn.map((p) => p.zid); open = true; }
      else continue;
    }
    const text = body.length > CALL_CHARS ? body.slice(0, CALL_CHARS) + '\n[transcript cut]' : body;
    addUnit({ key: 'feed:' + it.id, kind: 'call', src: 'Call', at: it.at, title: str(it.title) || 'Recorded call', link: str(it.link), zids, open, text });
    continue;
  }
  if (it.src === 'm365_mail' || it.src === 'whatsapp' || it.src === 'telegram' || it.src === 'linkedin') {
    if (it.auto) continue; /* a notice their calendar or mailbox sent */
    const sender = parts.find((x) => x[1] === 'sender');
    const from = sender ? zOf(sender[0]) : null;
    const label = { m365_mail: 'Email', whatsapp: 'WhatsApp', telegram: 'Telegram', linkedin: 'LinkedIn' }[it.src];
    if (from) { addUnit({ key: 'feed:' + it.id, kind: 'msg', src: label, at: it.at, title: str(it.title), link: str(it.link), zids: [from], open: false, text: body.slice(0, 8000) }); continue; }
    /* the team's own chats naming a founder in full: what we know about their needs, never contact */
    if ((it.src === 'telegram' || it.src === 'whatsapp') && (!mine.length || (it.src === 'whatsapp' && sender && isTeam(sender[0])))) {
      const n = named(it.text).filter((p) => !mine.includes(p.zid)); /* whoever the message went to is not named in it, they are being written to */
      if (n.length && n.length < 4) addUnit({ key: 'feed:' + it.id, kind: 'mention', src: label + ' (team chat)', at: it.at, title: str(it.chat), link: '', zids: n.map((p) => p.zid), open: false, text: str(it.text).slice(0, 4000) });
    }
  }
}
for (const r of ffsum) {
  const zid = str(r.zid); if (!people.has(zid) || !inWindow(r.at)) continue;
  const text = [str(r.title) && 'Title: ' + str(r.title), str(r.summary) && 'Summary: ' + str(r.summary), str(r.actions) && 'Action items: ' + str(r.actions)].filter(Boolean).join('\n');
  addUnit({ key: 'ffsum:' + str(r.key || r.ff + '|' + zid), kind: 'summary', src: 'Call summary', at: r.at, title: str(r.title), link: r.ff ? 'https://app.fireflies.ai/view/' + r.ff : '', zids: [zid], open: false, text });
}
const NOTE_DAY = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}):/;
for (const n of notes) {
  const zid = lookupId(n.Parent_Id); if (!people.has(zid)) continue;
  const body = str(n.Note_Content); const m = NOTE_DAY.exec(body.trim());
  const at = m ? new Date(`${m[1]} ${m[2]}, ${m[3]} 12:00 UTC`).toISOString() : str(n.Created_Time);
  if (!inWindow(at)) continue;
  addUnit({ key: 'note:' + str(n.id), kind: 'note', src: 'Conversation note', at, title: '', link: '', zids: [zid], open: false, text: body.slice(0, 6000) });
}
for (const e of zMeetings) {
  const zid = lookupId(e.Who_Id); if (!people.has(zid) || !inWindow(e.Start_DateTime) || !str(e.Description).trim()) continue;
  addUnit({ key: 'event:' + str(e.id), kind: 'meeting', src: 'Zoho meeting', at: e.Start_DateTime, title: str(e.Event_Title), link: '', zids: [zid], open: false, text: ('Meeting: ' + str(e.Event_Title) + '\n' + str(e.Description)).slice(0, 6000) });
}

/* ---------- the model ---------- */
let failed = 0;
/* `max` bounds the thinking and the answer together; an answer that still runs out is asked for again (claude_api.mjs) */
const ask = (system, user, max) => claude.json({ system, user, max, effort: 'medium' });

const ABOUT = 'We are Tech Transpire and True Lean Solutions (Akhani LLC), a US consulting and delivery firm: process improvement, ERP and CRM work, '
  + 'custom apps and software, integrations, cloud and IT support, data and AI, fractional technology leadership, and IT staffing. '
  + `Our team: ${[...teamNames].map((n) => n[0].toUpperCase() + n.slice(1)).join(', ')}. Anyone else is outside our company.`;
const EXTRACT = `${ABOUT}
You read records of conversations with people in our Founder Network and list the business needs an outside person, or the company they run or work for, has that we could sell work against.
Count a need when they ask for it (a proposal, a quote, help, someone to build or fix something) and also when it is only implied: a pain they describe, work done by hand or in spreadsheets, something taking too long, a system they struggle with, a role they cannot fill, a project they are planning or a deadline they face.
Do not count: needs of our own company; things we offered that they did not take up; offers to sell to us, partner with us or refer clients to us; small talk; general interest with no problem behind it.
A need counts only when it belongs to the roster person themselves or the company they run or work for. On calls our team and our partners often discuss other companies (a prospect, a partner's client, another firm on the call): those needs belong to that other company, not to the roster person who happened to be there, so leave them out even when the roster person describes them. Never count what our own team says about someone else.
For each need return: "unit" (the record id it came from), "person" (the roster id of the person it belongs to, or null when the record does not let you tie the speaker to a roster person), "speaker" (the name as written, if any), "need" (plain words, at most 15 words, naming the problem or the work, not us), "quote" (their words copied exactly from the record, at most 30 words, that show the need), "implied" (true when they did not ask outright) and "confidence" ("high", "medium" or "low").
Reply with JSON only, in the form {"needs":[...]}, and {"needs":[]} when there are none. Never invent or reword a quote.`;
const CONSOLIDATE = `${ABOUT}
You get the needs found for one person over the last ${DAYS} days and every deal in our CRM on them or their company.
Merge needs that are the same piece of work into one. For each distinct need say whether a deal already covers that same work. Two kinds can: an open deal (any stage that is not one of those named next), and a signed deal we are still delivering (stage Closed). Work Completed and Amount Settled are finished; Closed Lost and Closed Lost to Competition were lost.
A deal covers a need only when it is for that work. For a signed deal being delivered that takes in what they say about the product or project we are building for them: a feature, a fix, a question, content, a launch detail. Work beyond that project is a new need, even for the same client. A deal for something else, a partner or referral agreement, or a finished or lost deal never covers it (say so in "why" when a finished or lost deal was for it).
Reply with JSON only: {"needs":[{"need":"at most 15 words","evidence":["need ids"],"covered_by":"deal id or null","why":"one short sentence","confidence":"high|medium|low"}]}.`;

const roster = (zids) => zids.map((z) => { const p = people.get(z); return `- ${z}: ${p.name}${p.title ? ', ' + p.title : ''}${p.company ? ' at ' + p.company : ''}`; }).join('\n');
const squash = (t) => norm(t).replace(/'/g, '');
function quoteFound(quote, text) {
  const q = squash(quote); if (q.split(' ').length < 3) return false;
  const t = squash(text); if (t.includes(q)) return true;
  /* tolerate a cut at either end: the middle 70% of the words must appear in order */
  const w = q.split(' '); const a = Math.floor(w.length * 0.15); const mid = w.slice(a, w.length - a).join(' ');
  return mid.split(' ').length >= 3 && t.includes(mid);
}

/* ---------- extract (incremental) ---------- */
const cache = new Map(prevState.filter((s) => s && s.kind === 'unit').map((s) => [s.key, s]));
const groupCache = new Map(prevState.filter((s) => s && s.kind === 'person').map((s) => [s.zid, s]));
const fresh = units.filter((u) => { const c = cache.get(u.key); return !c || c.h !== u.h; });
/* calls one by one; a person's small records together */
const batches = [];
for (const u of fresh.filter((x) => x.kind === 'call')) batches.push([u]);
const small = new Map();
for (const u of fresh.filter((x) => x.kind !== 'call')) { const k = u.zids.slice().sort().join(','); if (!small.has(k)) small.set(k, []); small.get(k).push(u); }
for (const list of small.values()) {
  list.sort((a, b) => str(a.at).localeCompare(str(b.at)));
  let cur = []; let size = 0;
  for (const u of list) { if (cur.length && size + u.text.length > GROUP_CHARS) { batches.push(cur); cur = []; size = 0; } cur.push(u); size += u.text.length; }
  if (cur.length) batches.push(cur);
}
batches.sort((a, b) => str(b[0].at).localeCompare(str(a[0].at))); /* newest first, so a backlog never delays today's records */

let reviewed = 0; let streak = 0;
/* keep a quarter of the calls for checking needs against deals, so a backlog day never leaves every need unchecked */
const EXTRACT_CALLS = Math.max(1, Math.floor(MAX_CALLS * 0.75));
for (const batch of batches) {
  if (claude.tally.calls >= EXTRACT_CALLS) break;
  const zids = [...new Set(batch.flatMap((u) => u.zids))];
  const open = batch.some((u) => u.open);
  const body = batch.map((u, i) => `<record id="r${i}" source="${u.src}" date="${str(u.at).slice(0, 10)}"${u.title ? ` title="${scrub(u.title).replace(/"/g, "'")}"` : ''}>\n${u.text}\n</record>`).join('\n\n');
  const user = `Roster (people in our Founder Network this record may be about):\n${roster(zids) || '- none named'}\n`
    + (open ? 'The call invite does not show who from the roster attended. Count only needs an outside person states on this call about their own work or company. Tie each to a roster person by the speaker names and what is said; if the speaker is not named, set "person" to null and give the speaker label. A named speaker who is not on the roster is out of scope: leave their needs out.\n' : 'Leave out any need that is not the roster person\'s own or their company\'s.\n')
    + '\n' + body;
  let out;
  try { out = await ask(EXTRACT, user, 12000); streak = 0; } catch (err) {
    if (err.fatal) break; /* the rest stay unreviewed and wait for the next run */
    failed += 1; streak += 1; warn(`review of ${batch.map((u) => u.key).join(', ')} failed: ${err.message}`);
    /* the same request rejected three times running is a problem with every request, not with these records */
    if (streak >= 3 && !reviewed) fail('three reviews in a row failed before any succeeded; stopping the run.');
    continue;
  }
  const found = Array.isArray(out.needs) ? out.needs : [];
  for (const [i, u] of batch.entries()) {
    const mine = found.filter((n) => str(n.unit) === 'r' + i || (batch.length === 1 && !n.unit));
    const kept = [];
    for (const n of mine) {
      if (!str(n.need).trim() || !quoteFound(n.quote, u.text)) continue;
      /* a roster id the record was not about is someone out of scope (another person, Priority 9 or 11): never re-pinned on
         the person the record is about. A need with no person is that person's in their own email, note or summary;
         on a call with no invite match it is Unmatched; in a team chat it is dropped, since nobody said it to us. */
      const given = n.person != null && str(n.person) !== '' && str(n.person) !== 'null';
      if (given && !u.zids.includes(str(n.person))) continue;
      const person = given ? str(n.person) : (u.zids.length === 1 && !u.open && u.kind !== 'mention' ? u.zids[0] : null);
      if (!person && u.kind !== 'call') continue;
      kept.push({ person, speaker: scrub(n.speaker).slice(0, 60), need: scrub(n.need).slice(0, 140), quote: scrub(n.quote).slice(0, 260), implied: Boolean(n.implied), conf: ['high', 'medium', 'low'].includes(n.confidence) ? n.confidence : 'medium' });
    }
    cache.set(u.key, { kind: 'unit', key: u.key, h: u.h, at: u.at, src: u.src, title: scrub(u.title).slice(0, 120), link: u.link, reviewed_at: today.toISOString(), needs: kept });
    reviewed += 1;
  }
}
const pending = units.filter((u) => { const c = cache.get(u.key); return !c || c.h !== u.h; }).length;

/* ---------- consolidate per person ---------- */
const live = units.map((u) => cache.get(u.key)).filter((c) => c && c.h && inWindow(c.at));
const raw = []; /* {id, person, ...need, unit} */
const unmatched = [];
for (const c of live) for (const [j, n] of c.needs.entries()) {
  const id = sha(c.key + '|' + j);
  if (n.person) raw.push({ id, ...n, at: c.at, src: c.src, title: c.title, link: c.link });
  /* Unmatched is for a speaker nobody could name; a named speaker who is not in the network is out of scope */
  else if (str(n.speaker).trim() && !/^(speaker\s*\d+|unknown|unidentified|guest|participant\s*\d*)$/i.test(str(n.speaker).trim())) continue;
  else unmatched.push({ kind: 'unmatched', key: id, need: n.need, speaker: n.speaker, quote: n.quote, implied: n.implied, conf: n.conf, at: c.at, src: c.src, title: c.title, link: c.link });
}
const canCover = (d) => { const s = str(d.Stage).toLowerCase(); return DELIVERING.has(s) || !OPEN_STAGES_NOT.has(s); };
const dealsOf = (p) => deals.filter((d) => lookupId(d.Contact_Name) === p.zid || (p.accountId && lookupId(d.Account_Name) === p.accountId));
const rows = [];
const byPerson = new Map(); for (const n of raw) { if (!byPerson.has(n.person)) byPerson.set(n.person, []); byPerson.get(n.person).push(n); }
for (const [zid, list] of byPerson) {
  const p = people.get(zid); if (!p) continue;
  const pd = dealsOf(p).filter((d) => !NOT_CLIENT_TYPES.test(str(d.Deal_Type)));
  const input = { needs: list.map((n) => ({ id: n.id, need: n.need, quote: n.quote, src: n.src, date: str(n.at).slice(0, 10) })),
    deals: pd.map((d) => ({ id: str(d.id), name: str(d.Deal_Name), type: str(d.Deal_Type), stage: str(d.Stage), next: str(d.Next_Step).slice(0, 200), description: scrub(d.Description).slice(0, 400) })) };
  const h = sha([PROMPT_V, MERGE_V, input]);
  let merged = groupCache.get(zid) && groupCache.get(zid).h === h ? groupCache.get(zid).out : null;
  if (!merged) {
    if (list.length === 1 && !pd.some(canCover)) merged = [{ need: list[0].need, evidence: [list[0].id], covered_by: null, why: pd.length ? 'Only finished or lost deals on record.' : 'No deal on them or their company.', confidence: list[0].conf }];
    else if (claude.tally.calls < MAX_CALLS && !claude.stopped) {
      try {
        const out = await ask(CONSOLIDATE, `Person: ${p.name}${p.title ? ', ' + p.title : ''}${p.company ? ' at ' + p.company : ''}\n\n${JSON.stringify(input, null, 1)}`, 8000);
        merged = Array.isArray(out.needs) ? out.needs : [];
      } catch (err) { if (!err.fatal) { failed += 1; warn(`consolidating ${zid} failed: ${err.message}`); } }
    }
    if (merged) groupCache.set(zid, { kind: 'person', zid, h, out: merged });
  }
  /* no merge this run (budget or a failure): show each need on its own, unjudged, rather than nothing */
  const use = merged || (() => {
    const seen = new Map();
    for (const n of list) { const k = norm(n.need) + '|' + norm(n.quote); if (seen.has(k)) seen.get(k).evidence.push(n.id); else seen.set(k, { need: n.need, evidence: [n.id], covered_by: null, why: 'Not yet checked against deals.', confidence: n.conf, unchecked: true }); }
    return [...seen.values()];
  })();
  const byId = new Map(list.map((n) => [n.id, n]));
  for (const m of use) {
    const ev = (Array.isArray(m.evidence) ? m.evidence : []).map((x) => byId.get(str(x))).filter(Boolean);
    if (!ev.length) continue;
    ev.sort((a, b) => str(b.at).localeCompare(str(a.at)));
    const deal = m.covered_by ? pd.find((d) => str(d.id) === str(m.covered_by) && canCover(d)) : null;
    rows.push({ kind: 'need', zid, name: p.name, company: p.company, need: scrub(m.need).slice(0, 140) || ev[0].need, implied: ev.every((e) => e.implied), conf: ['high', 'medium', 'low'].includes(m.confidence) ? m.confidence : ev[0].conf,
      covered: deal ? { id: str(deal.id), name: str(deal.Deal_Name), stage: str(deal.Stage) } : null, why: scrub(m.why).slice(0, 200), unchecked: Boolean(m.unchecked),
      first: ev[ev.length - 1].at, last: ev[0].at, ev: ev.slice(0, 6).map((e) => ({ src: e.src, at: e.at, quote: e.quote, speaker: e.speaker, title: e.title, link: e.link })) });
  }
}
unmatched.sort((a, b) => str(b.at).localeCompare(str(a.at)));
rows.sort((a, b) => str(b.last).localeCompare(str(a.last)));

const run = { kind: 'run', at: today.toISOString(), model: MODEL, days: DAYS, people: people.size, records: units.length, reviewed, pending, failed, calls: claude.tally.calls, spend: claude.row(),
  needs: rows.length, open: rows.filter((r) => !r.covered).length, unmatched: unmatched.length, feed: Boolean(feed), summaries: ffsum.length > 0 };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'deal_signals.json'), JSON.stringify([run, ...rows, ...unmatched]));
/* keep only what still falls in the window, so the cache never outgrows the review */
const state = [...[...cache.values()].filter((c) => inWindow(c.at)), ...[...groupCache.values()].filter((g) => byPerson.has(g.zid))];
writeFileSync(join(outDir, 'deal_signals_state.json'), JSON.stringify(state.length ? state : [{ kind: 'empty', at: today.toISOString() }]));
console.log(`Deal signals: ${units.length} records in the last ${DAYS} days for ${people.size} people; reviewed ${reviewed}, still waiting ${pending}, failed ${failed}. ${claude.line()}. `
  + `${rows.length} needs (${run.open} with no open deal), ${unmatched.length} unmatched.`);
if (claude.stopped) console.log(claude.stopLine());
if (failed && !reviewed) process.exit(1);

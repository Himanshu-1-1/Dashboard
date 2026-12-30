#!/usr/bin/env node
// Locks the published dashboard data so only a signed-in device can open it.
//
//   MAIL_KEY=... DASH_BACKEND_URL=https://... node scripts/lock_site.mjs site
//
// Since Dec 11, 2026 (format 3) the people who may open the dashboard are kept by the dashboard's backend
// (backend/logins.js) and managed on its Logins screen. The data is locked with the key for the backend's current
// epoch (scripts/lock_kdf.mjs): this step asks the backend's /health which epoch that is, checks that the backend
// holds the same key root as MAIL_KEY, and fails, publishing nothing, when it cannot. A signed-in device gets the key
// from the backend. When someone is removed, the epoch moves on and the next build is locked with a key their
// devices never held. DASH_PASSCODE and DASH_USERS are no longer read here.
//
// Reads site/data.js and, when present, site/boxbyte.js, site/courier.js, site/research.js, site/mail.js, site/cal.js, site/ff.js,
// site/linksync.js and site/p3.js (each sets one window.__NAME__ = {...}), plus any site/*.sealed.json written by scripts/seal.mjs (opened with the MAIL_KEY
// secret, the RSA private key, and served to the page as window.__SEALED__.datasets), gzips them together and encrypts the result with
// AES-256-GCM under the data key, deletes the readable files and removes their <script> tags from site/index.html. The page
// decrypts in the browser once the backend has handed it the key.
//
// What it writes (format 3):
//   data.lock.json            a small header: the epoch and key root, the backend's address, how the page turns a password
//                             into what it sends (`signin`), a short `check` that proves the key before anything large is
//                             downloaded, and `core`, which names the data file.
//   data.<hash>.bin           the data: AES-256-GCM over the gzip of the bundle's JSON, raw bytes, no base64.
//   d-<code>.<hash>.bin       the same data in pieces (Dec 26, 2026): one file for each large list and d-head for the
//                             rest, named in the header's `pieces`. The page reads these, and the whole only when one
//                             of them does not arrive.
//   <name>.<hash>.bin         each `lazy` part of a sealed file (name -> base64 gzip of JSON, for example the Chief of
//                             Staff feed), encrypted the same way, listed in the bundle as window.__LAZY__ and fetched
//                             by the page only when something asks for it (CC_LAZY). The feed is cut by month into
//                             <name>-<YYYY-MM>.<hash>.bin files plus a head (SPLIT below).
//   p-<part>.<hash>.bin       the parts a login limited by role is given instead of the whole (Dec 11, 2026:
//                             backend/scope.js, scripts/data_parts.mjs), each holding only its own rows and locked with
//                             its own key; the header's `parts` names each file with its own `check` and its datasets.
// A part's IV is derived from its content (HMAC under the data key), so the same content gives the same bytes and
// the same file name on every build: the page keeps each part in the browser's cache by name and downloads it again
// only when it has changed. Different content gives a different IV, so an IV is never used for two messages.
// Node standard library only.
import { constants, createCipheriv, createDecipheriv, createHash, createHmac, createPrivateKey, privateDecrypt, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { SIGNIN, dataKeyFor, dataRootFrom, partKeyFor, rootIdOf, tasksIdOf } from './lock_kdf.mjs';
import { rowsOf } from '../integration/common.mjs';
import { digestLines } from '../integration/connectors/linkedin.mjs';
import { matchPeople } from '../integration/match.mjs';
import { allMeetings, meetingsLine } from '../integration/meetings.mjs';
import { openFeed } from '../integration/open.mjs';
import { knownMerges, namedIn, repoint, survivors } from '../integration/people.mjs';
import { correctMail, deriveAll, mailSides } from './feed_derive.mjs';
import { wishDays } from './wish_days.mjs';
import { talkWays, waysLine } from './talk_ways.mjs';
import { bbMeetings } from './bb_meet.mjs';
import { splitNonZoho } from './nonzoho.mjs';
import { PART_NAMES, buildPart, partDs, rowsOf as rowsOfPart } from './data_parts.mjs';
import { demoProfile, profileIsSafe } from './demo_profile.mjs';
import { runWorld, worldNames, personKey, companyKey, holdShift } from '../demo/run_world.mjs';
import { SCREEN_NAMES } from '../demo/names.mjs';

/* Datasets sealed as one file per run and joined here by row key (see the append note below). */
const APPEND = new Set(['ff_summaries']);
/* the campaign tag, as in fetch_zoho.py */
const B2B_TAG = 'May 2026 - 100 B2B';
const FILES = ['data.js', 'boxbyte.js', 'courier.js', 'research.js', 'mail.js', 'cal.js', 'ff.js', 'linksync.js', 'p3.js'];
const fail = (msg) => {
  console.error('::error::' + msg);
  process.exit(1);
};

const dir = process.argv[2];
if (!dir) fail('usage: node scripts/lock_site.mjs <site dir>');
const pem = process.env.MAIL_KEY || '';
if (!pem) fail('MAIL_KEY is not set. Add it as a GitHub Actions secret; the site is not published without it.');
let privateKey;
try { privateKey = createPrivateKey(pem); } catch (err) { fail(`MAIL_KEY is not a valid private key: ${err.message}`); }
const backend = (process.env.DASH_BACKEND_URL || '').trim().replace(/\/+$/, '');
if (!/^(https:\/\/[a-z0-9.-]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/i.test(backend)) fail('DASH_BACKEND_URL must be the address of the dashboard\'s backend, like https://dash-ask.example.workers.dev.');

/* Which key to lock with: the backend's current epoch, once the backend holds the same key root as MAIL_KEY. Right
   after both deploy at once the backend may still be starting or on its old code, so this waits for it. */
const root = dataRootFrom(privateKey);
const rootId = rootIdOf(root);
const waitS = Math.max(0, Math.min(1800, Number(process.env.DASH_BACKEND_WAIT ?? 600) || 0));
let epoch = null;
let last = 'no answer';
for (const until = Date.now() + waitS * 1000; ;) {
  try {
    const res = await fetch(backend + '/health', { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
    const h = await res.json();
    if (h && h.root === rootId && Number.isInteger(h.epoch) && h.epoch >= 1) { epoch = h.epoch; break; }
    last = !h || !h.root ? 'sign-in is not set up on it yet' : h.root !== rootId ? 'it holds a different key root' : 'it reported no epoch';
  } catch (err) { last = err.message; }
  if (Date.now() >= until) fail(`The backend at ${backend} is not ready to hand out the data key (${last}). Nothing was published.`);
  await new Promise((r) => setTimeout(r, 15000));
}
const key = dataKeyFor(root, epoch);
console.log(`Locking with the key for epoch ${epoch} (key root ${rootId}).`);

const bundle = {};
let lazyParts = {};
/* Each person's own task list (the ops job's ops_tasks): never in the whole data, only in that person's own part. */
let opsTasks = null;
/* Payroll (Dec 15, 2026): TimeStation (timestation.sealed.json, .github/workflows/timestation.yml) and the accounting
   sheet's pay terms and payments (pay.sealed.json). Never in the whole data: only in the payroll part, whose key the
   backend hands only to logins that see the Accounting tab (backend/scope.js payOf). */
const PAY_DS = ['ts_depts', 'ts_people', 'ts_hours', 'ts_run', 'pay_terms', 'pay_paid', 'pay_import'];
const payData = {};
let opsTeam = [];
let sealedAll = {};
/* When each sealed source was written (dataset build_sources): the page's data-health indicator reads it. */
const buildSources = [];
for (const name of FILES) {
  const path = join(dir, name);
  if (!existsSync(path)) {
    if (name === 'data.js') fail('site/data.js is missing; nothing to lock.');
    continue;
  }
  const text = readFileSync(path, 'utf8');
  const m = /^\s*window\.(__[A-Z0-9_]+__)\s*=\s*([\s\S]*?);?\s*$/.exec(text);
  if (!m) fail(`${name} is not in the form window.__NAME__ = {...};`);
  try {
    bundle[m[1]] = JSON.parse(m[2]);
  } catch (err) {
    fail(`${name} does not hold valid JSON: ${err.message}`);
  }
}

const sealedFiles = readdirSync(dir).filter((f) => f.endsWith('.sealed.json'));
{ /* with no sealed file at all the lists worked out below still come from Zoho */
  const sealed = {};
  const lazy = {};
  const appendParts = {};
  /* What waits for approval in the bot came as a snapshot taken by hand until the feed carried it itself (Dec 23,
     2026). Where both are in the build the feed's own list stands, whichever file is opened first. */
  const FEED_WINS = new Set(['cos_pending']);
  const fromFeed = new Set();
  for (const f of sealedFiles) {
    try {
      const box = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (box.v !== 1 || box.alg !== 'RSA-OAEP-256+A256GCM') throw new Error('unknown format');
      const dataKey = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(box.key, 'base64'));
      const raw = Buffer.from(box.data, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(box.iv, 'base64'));
      decipher.setAuthTag(raw.subarray(raw.length - 16));
      const opened = JSON.parse(Buffer.concat([decipher.update(raw.subarray(0, raw.length - 16)), decipher.final()]).toString('utf8'));
      for (const [name, rows] of Object.entries(opened.datasets || {})) {
        if (APPEND.has(name)) {
          /* An append dataset arrives as one sealed file per run (scripts/ff_summaries.py): the run that writes it
             holds only the public key, so it cannot read back and extend the previous file. The parts are joined
             here, one row per `key`, a later sealing winning over an earlier one for the same key. */
          if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.key !== 'string')) fail(`append dataset ${name} in ${f} needs a string key on every row`);
          (appendParts[name] = appendParts[name] || []).push({ at: String(opened.sealed_at || ''), rows });
          continue;
        }
        if (FEED_WINS.has(name) && f === 'cos.sealed.json') { fromFeed.add(name); sealed[name] = rows; continue; }
        if (fromFeed.has(name)) { console.log(`${name} in ${f} left out: the feed carries its own.`); continue; }
        if (sealed[name]) fail(`dataset ${name} appears in more than one sealed file`);
        sealed[name] = rows;
      }
      for (const [name, b64] of Object.entries(opened.lazy || {})) {
        if (!/^[a-z][a-z0-9_]{1,40}$/.test(name)) fail(`lazy part name ${JSON.stringify(name)} in ${f} is not allowed`);
        if (lazy[name]) fail(`lazy part ${name} appears in more than one sealed file`);
        lazy[name] = Buffer.from(String(b64), 'base64');
      }
      buildSources.push({ file: f, sealed_at: opened.sealed_at ? String(opened.sealed_at) : null, datasets: Object.keys(opened.datasets || {}), lazy: Object.keys(opened.lazy || {}) });
      console.log(`Opened ${f}: ${[...Object.keys(opened.datasets || {}), ...Object.keys(opened.lazy || {}).map((n) => n + ' (lazy)')].join(', ')} (sealed ${opened.sealed_at || 'at an unknown time'}).`);
    } catch (err) {
      console.log(`::warning::${f} could not be opened (${err.message}); the site goes out without it.`);
    }
  }
  for (const [name, parts] of Object.entries(appendParts)) {
    const byKey = new Map();
    parts.sort((a, b) => a.at.localeCompare(b.at)).forEach((p) => p.rows.forEach((r) => byKey.set(r.key, r)));
    sealed[name] = [...byKey.values()];
    console.log(`Joined ${name}: ${parts.length} sealed parts, ${sealed[name].length} rows.`);
  }
  const zoho = (bundle.__DASH_DATA__ && bundle.__DASH_DATA__.datasets) || {};
  const contacts = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].flatMap((id) => rowsOf(zoho[id]));
  /* The bot's history is put in one shape before anything counts who wrote and before the page gets it (Dec 23, 2026;
     integration/open.mjs): one record per person, on a contact that still exists; a LinkedIn chat one message at a time;
     every item naming who sent it and whom it went to. A contact merged away in Zoho goes on being named by the bot and by
     the lists kept by contact id, so those are pointed at the one that was kept, feed or no feed. */
  let gone = null; let moved = new Map(); let history = null; const read = []; /* what each app brought, for the page's list of sources */
  const brought = (where, by) => Object.entries(by).forEach(([app, b]) => read.push({ app, where, n: b.n, bad: b.bad, ...(b.failed ? { failed: true } : {}), newest: b.newest ? new Date(b.newest).toISOString() : null }));
  if (lazy.cos_feed) {
    try { history = JSON.parse(gunzipSync(lazy.cos_feed).toString('utf8')); } catch (err) { console.log(`::warning::the bot's history could not be read (${err.message}); it goes out as it came.`); }
    if (history) {
      const r = openFeed(history, { contacts, notes: rowsOf(zoho.contact_notes), nonZoho: sealed.non_zoho_people, named: namedIn(sealed) });
      gone = r.gone; moved = r.moved; brought('history', r.apps);
      if (r.feed !== history) { history = r.feed; lazy.cos_feed = gzipSync(Buffer.from(JSON.stringify(history), 'utf8'), { level: 6 }); }
    }
  }
  try {
    const n = repoint(sealed, gone || survivors({ contacts, pairs: knownMerges(), named: namedIn(sealed) }), moved);
    if (n) console.log(`Lists kept by contact: ${n} rows named a contact that is gone from Zoho and now name the one that was kept.`);
    if (history && Array.isArray(sealed.cos_digest)) {
      const d = digestLines(sealed.cos_digest, history);
      sealed.cos_digest = d.digest;
      if (d.fixed) console.log(`The bot's one line per person: ${d.fixed} LinkedIn lines written from the message itself.`);
    }
  } catch (err) {
    console.log(`::warning::the lists kept by contact could not be checked for merged contacts (${err.message}); they go out as they came.`);
  }
  /* Small lists worked out from the Chief of Staff feed (scripts/feed_derive.mjs): who wrote last, for every Zoho Contact and
     for people not in Zoho, so no page has to download the feed to know. */
  const match = history ? matchPeople(history, contacts) : new Map();
  if (history && !sealed.touch_all) {
    try {
      const feedObj = history;
      const d = deriveAll(feedObj, contacts, Date.now(), match);
      sealed.touch_all = d.touch_all;
      /* Dec 17, 2026: the days we emailed someone */
      sealed.mail_days = d.mail_days;
      /* Dec 27, 2026: how many people each of us wrote to and heard from, this week and last, for the top of My day */
      sealed.week_done = d.week_done;
      /* Dec 23, 2026: who the bot's untied records are, so Ask Claude reads someone's whole history and not one copy's */
      sealed.feed_ties = d.feed_ties;
      /* Dec 24, 2026: who has wished whom and when, for the Wishes tab (days only, never the words) */
      try {
        sealed.wish_days = wishDays(feedObj, match, { notes: rowsOf(zoho.contact_notes), contacts });
        console.log(`Wishes: ${sealed.wish_days.length} days on which a wish was exchanged with ${new Set(sealed.wish_days.map((r) => r.z)).size} contacts.`);
      } catch (err) { console.log(`::warning::the wishes already exchanged could not be worked out (${err.message}); the Wishes tab goes out without them.`); }
      /* Dec 23, 2026: the feed's email counts, without the mail a calendar or a system sent in someone's name */
      if (Array.isArray(sealed.b2b_mail)) {
        const b2b = new Set(contacts.filter((c) => [].concat(c.Tag || []).some((t) => String((t && t.name) || t) === B2B_TAG)).map((c) => String(c.id)));
        for (const r of sealed.b2b_mail) b2b.add(String(r.Zoho_Id));
        const c = correctMail(sealed.b2b_mail, sealed.b2b_mail_weeks, mailSides(feedObj, match, Date.now(), b2b));
        sealed.b2b_mail = c.rows;
        if (Array.isArray(sealed.b2b_mail_weeks)) sealed.b2b_mail_weeks = c.weeks;
        console.log(`Email with B2B prospects: ${c.changed} of ${c.rows.length} rows had an invitation, an answer to one or a notice as their last email and now carry the last real one.`);
      }
      console.log(`Worked out from the feed: ${d.touch_all.length} people with recent contact (${contacts.length} Zoho contacts; matched by ${JSON.stringify(d.matched)}) and ${d.mail_days.length} person-days with an email from us.`);
    } catch (err) {
      console.log(`::warning::the last-contact lists could not be worked out from the feed (${err.message}); the site goes out without them.`);
    }
  }
  /* Every meeting, once, whichever apps saw it (Hemang, Dec 29, 2026; integration/meetings.mjs): the calendars and recordings
     in the bot's history, its own list for the B2B partners, Zoho's three lists, Fireflies' summaries, the calls imported by
     hand and the notes. The page reads meetings here and nowhere else, so a list that cannot be made stops the build: without
     it everybody we have met would stand as someone to ask for a first meeting. The lists it was made of and nothing on the
     page reads leave the data. */
  /* a list as the page would have read it: the sealed one, or the plain file's (ff.js, cal.js) where that one is empty */
  const plain = Object.values(bundle).map((b) => (b && b.datasets) || {});
  const listOf = (id) => [sealed, ...plain].map((d) => d[id]).find((l) => Array.isArray(l) && l.length) || [];
  if (!sealed.all_meetings) {
    try {
      const made = allMeetings({ history: history || {}, b2b_cal: listOf('b2b_cal'), b2b_ff: listOf('b2b_ff'), ff_summaries: sealed.ff_summaries, fn_ff_meetings: sealed.fn_ff_meetings, fn_ff_links: sealed.fn_ff_links,
        meetings: rowsOf(zoho.meetings), b2b_meetings: rowsOf(zoho.b2b_meetings), fn_events: rowsOf(zoho.fn_events), contact_notes: [...rowsOf(zoho.contact_notes), ...rowsOf(sealed.cos_pending)] }, { contacts, match });
      sealed.all_meetings = made.rows; brought('meetings', made.brought);
      console.log(meetingsLine(made));
    } catch (err) { fail(`The one list of meetings could not be made (${err.message}). Nothing was published.`); }
  }
  /* Where we talk with each person and how much (Hemang, Dec 30, 2026; scripts/talk_ways.mjs): how many messages there are on
     each platform and which was last. Works without the feed too, from the exports and the notes. Ids, days and counts only. */
  if (!sealed.talk_ways) {
    try {
      const made = talkWays({ feed: history, match, contacts, notes: [...rowsOf(zoho.contact_notes), ...rowsOf(sealed.cos_pending)], threads: rowsOf(zoho.wa_threads), liDm: listOf('li_dm'), twoway: listOf('li_twoway'), network: listOf('shruti_network'), outlook: listOf('fn_outlook') });
      sealed.talk_ways = made.rows;
      console.log(waysLine(made));
    } catch (err) { console.log(`::warning::where we talk with people could not be worked out (${err.message}); the page says it is not in this build.`); }
  }
  if (read.length && !sealed.source_apps) sealed.source_apps = read;
  for (const d of [sealed, ...plain]) for (const id of ['b2b_cal', 'b2b_ff', 'b2b_meetings']) delete d[id];
  /* Box Byte's meetings (scripts/bb_meet.mjs): Outlook and Fireflies from the feed, Zoho Meetings and Fireflies
     summaries, matched to Box Byte's outreach records. Works without the feed too, from Zoho and the summaries. */
  if (Array.isArray(sealed.bb_track) && !sealed.bb_meet) {
    try {
      const feedObj = history || (lazy.cos_feed ? JSON.parse(gunzipSync(lazy.cos_feed).toString('utf8')) : null);
      sealed.bb_meet = bbMeetings({ feed: feedObj, contacts, zohoMeetings: rowsOf(zoho.meetings), ffSummaries: sealed.ff_summaries || [], bbTrack: sealed.bb_track, nowMs: Date.now() });
      const by = sealed.bb_meet.reduce((o, r) => { const k = r.kind === 'unmatched' ? 'unmatched' : r.state; o[k] = (o[k] || 0) + 1; return o; }, {});
      console.log(`Box Byte meetings: ${sealed.bb_meet.length} person-days (${JSON.stringify(by)}), ${new Set(sealed.bb_meet.filter((r) => r.s).map((r) => r.s)).size} leads${feedObj ? '' : '; the feed was not in the build, so Outlook and Fireflies calls are missing'}.`);
    } catch (err) {
      console.log(`::warning::Box Byte's meetings could not be worked out (${err.message}); the site goes out without them.`);
    }
  }
  /* People the team talks with on LinkedIn who are not in Zoho (the bot's non_zoho_people; Hemang, Dec 22, 2026):
     the list goes in the core data as non_zoho, the words of the messages as the lazy part non_zoho_msgs. */
  if (sealed.non_zoho_people) {
    const nz = splitNonZoho(sealed.non_zoho_people);
    delete sealed.non_zoho_people;
    if (nz) {
      sealed.non_zoho = nz.rows;
      if (Object.keys(nz.msgs).length) lazy.non_zoho_msgs = gzipSync(Buffer.from(JSON.stringify(nz.msgs), 'utf8'), { level: 9 });
      console.log(`People not in Zoho: ${nz.rows.length} rows, ${Object.keys(nz.msgs).length} with messages${nz.dropped ? `, ${nz.dropped} left out (no key or name, or a repeat)` : ''}.`);
    } else console.log('::warning::non_zoho_people is not in the shape the dashboard reads; the site goes out without it.');
  }
  if (buildSources.length && !sealed.build_sources) sealed.build_sources = buildSources;
  for (const id of PAY_DS) if (Array.isArray(sealed[id])) { payData[id] = sealed[id]; delete sealed[id]; }
  if (Array.isArray(sealed.ops_tasks)) {
    opsTasks = sealed.ops_tasks;
    delete sealed.ops_tasks;
    const run = Array.isArray(sealed.ops_run) ? sealed.ops_run.find((r) => r && r.kind === 'run') : null;
    opsTeam = run && Array.isArray(run.team) ? run.team.flat().map(String) : [];
  }
  /* A part's copy of the run row says when the lists were made and whether Jira answered; it never says who is on the
     team or how many tasks each person has. */
  sealedAll = Array.isArray(sealed.ops_run)
    ? { ...sealed, ops_run: sealed.ops_run.map((r) => { const { team, owners, ...rest } = r || {}; return rest; }) }
    : sealed;
  if (Object.keys(sealed).length) bundle.__SEALED__ = { datasets: sealed };
  lazyParts = lazy;
}

/* One encrypted part: gzip bytes in, raw ciphertext and tag out, named by its own hash. `k` is the data key unless a
   part of the data for limited logins is being locked with its own key. */
const lockPart = (name, gz, k = key) => {
  const piv = createHmac('sha256', k).update('cc-part-iv-v2|' + name + '|').update(gz).digest().subarray(0, 12);
  const c = createCipheriv('aes-256-gcm', k, piv);
  const enc = Buffer.concat([c.update(gz), c.final(), c.getAuthTag()]);
  const file = `${name}.${createHash('sha256').update(enc).digest('hex').slice(0, 16)}.bin`;
  writeFileSync(join(dir, file), enc);
  return { file, iv: piv.toString('base64'), bytes: enc.length };
};
/* A lazy part that is one long dated list is cut by month (Dec 10, 2026). The Chief of Staff feed is 24 MB and
   changes every hour, but only in its newest month: cut this way, a device that already holds the older months
   downloads the head and the current month, a few MB, and nothing else. Items before 2025 go by year. The page
   puts the list back together in the order given here (CC_LAZY); a list that would not come back in its original
   order is left whole. */
const SPLIT = { cos_feed: { list: 'items', by: 'at', min: 1000 } };
const splitKey = (v) => { const d = String(v || ''); return !/^\d{4}-\d{2}/.test(d) ? '0000' : d < '2025-01' ? d.slice(0, 4) : d.slice(0, 7); };
const splitLazy = (name, gz) => {
  const rule = SPLIT[name];
  if (!rule) return null;
  let obj;
  try { obj = JSON.parse(gunzipSync(gz).toString('utf8')); } catch (err) { return null; }
  const list = obj && obj[rule.list];
  if (!Array.isArray(list) || list.length < rule.min) return null;
  const groups = new Map();
  list.forEach((it) => { const k = splitKey(it && it[rule.by]); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); });
  const keys = [...groups.keys()].sort().reverse();
  /* Newest month first, each month in its own order, must be the list as it came. */
  let i = 0;
  for (const k of keys) for (const it of groups.get(k)) { if (it !== list[i]) return null; i += 1; }
  const head = lockPart(name, gzipSync(Buffer.from(JSON.stringify({ ...obj, [rule.list]: [] }), 'utf8'), { level: 9 }));
  const parts = keys.map((k) => ({ key: k, n: groups.get(k).length, ...lockPart(`${name}-${k}`, gzipSync(Buffer.from(JSON.stringify(groups.get(k)), 'utf8'), { level: 9 })) }));
  return { split: rule.list, head, parts };
};
/* Lazy parts: the page fetches, decrypts and gunzips each on demand. */
const lazyFiles = {};
for (const [name, gz] of Object.entries(lazyParts)) {
  const cut = splitLazy(name, gz);
  lazyFiles[name] = cut || lockPart(name, gz);
  if (cut) console.log(`Locked lazy part ${name} in ${cut.parts.length + 1} files by month (${cut.head.bytes + cut.parts.reduce((n, x) => n + x.bytes, 0)} bytes; the newest, ${cut.parts[0].key}, is ${cut.parts[0].bytes}).`);
  else console.log(`Locked lazy part ${name} into ${lazyFiles[name].file} (${lazyFiles[name].bytes} bytes).`);
}
if (Object.keys(lazyFiles).length) bundle.__LAZY__ = lazyFiles;
const plain = Buffer.from(JSON.stringify(bundle), 'utf8');
const core = lockPart('data', gzipSync(plain, { level: 6 })); /* the fallback now, so made quickly */
/* The same data in pieces (Dec 26, 2026). The whole is one file of 4 MB, under a new name after every build, and most
   of what is in it has not changed for hours or for weeks: of the 4.2 MB, 0.1 MB differed between two builds ten
   minutes apart. So each large list also goes out as a file of its own, the rest in a small head that says what is in
   which, and a device downloads only the files that are new to it. A list under PIECE_MIN stays in the head.
   A piece is named by a code made with the data key and never by its list: the files of a public site then do not say
   which list has changed. The whole stays beside them, for a copy of the page from before this and for a piece that
   does not arrive. */
const PIECE_MIN = Number(process.env.LOCK_PIECE_MIN) || 12 * 1024; /* smaller only in the tests */
const inPieces = () => {
  const head = { ...bundle }; const list = [];
  for (const into of ['__DASH_DATA__', '__SEALED__']) {
    const from = bundle[into] && bundle[into].datasets;
    if (!from) continue;
    const stays = {};
    for (const [id, v] of Object.entries(from)) {
      const gz = gzipSync(Buffer.from(JSON.stringify(v), 'utf8'), { level: 9 });
      stays[id] = gz.length < PIECE_MIN ? v : null; /* null keeps its place in the order */
      if (stays[id] === v) continue;
      list.push({ into, id, ...lockPart('d-' + createHmac('sha256', key).update(`cc-piece-name|${into}|${id}`).digest('hex').slice(0, 10), gz) });
    }
    head[into] = { ...bundle[into], datasets: stays };
  }
  if (!list.length) return null;
  const top = lockPart('d-head', gzipSync(Buffer.from(JSON.stringify({ ...head, __PIECES__: list }), 'utf8'), { level: 9 }));
  console.log(`The same in pieces: a head of ${top.bytes} bytes and ${list.length} lists of ${list.reduce((n, x) => n + x.bytes, 0)}.`);
  return { head: top, files: list.map((x) => ({ file: x.file, bytes: x.bytes })) };
};
const pieces = inPieces();
const civ = randomBytes(12);
const cc = createCipheriv('aes-256-gcm', key, civ);
/* A short proof under a key, so the page tells a wrong key from a failed download before anything large arrives. */
const checkFor = (k) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  return { iv: iv.toString('base64'), data: Buffer.concat([c.update('cc-lock-check-v3', 'utf8'), c.final(), c.getAuthTag()]).toString('base64') };
};
/* The parts a login limited by role is given instead of the whole (backend/scope.js, scripts/data_parts.mjs), each
   under its own key. A part file is named p-<part>, so the page can keep it apart from the whole data in its cache. */
const parts = {};
for (const name of PART_NAMES) {
  const pk = partKeyFor(root, epoch, name);
  const pb = buildPart(name, bundle.__DASH_DATA__, sealedAll, { boxbyte: bundle.__BOXBYTE__ });
  const pjson = Buffer.from(JSON.stringify(pb), 'utf8');
  parts[name] = { ...lockPart('p-' + name, gzipSync(pjson, { level: 9 }), pk), check: checkFor(pk), ds: partDs(name), enc: 'gzip-json' };
  const counts = [...Object.entries(pb.__DASH_DATA__.datasets).map(([id, a]) => `${id} ${rowsOfPart(a).length}`), ...Object.entries((pb.__SEALED__ || {}).datasets || {}).map(([id, r]) => `${id} ${r.length}`)].join(', ');
  console.log(`Locked the ${name} part into ${parts[name].file} (${counts || 'no datasets in this build'}).`);
}
/* One part per person on the ops job's task list (backend/scope.js tasksPart), under a key only their login is handed,
   listed under a name made from that key (lock_kdf.mjs tasksIdOf): the header never says whose list is whose. Everyone
   on the team gets a part, an empty list included, so "no tasks" is told apart from "not scanned yet". */
if (opsTasks) {
  const SLUG = /^[a-z]+(?:-[a-z]+)*$/;
  const by = new Map(opsTeam.filter((s) => SLUG.test(s)).map((s) => [s, []]));
  for (const t of opsTasks) { const s = String((t && t.owner) || ''); if (!SLUG.test(s)) continue; if (!by.has(s)) by.set(s, []); by.get(s).push(t); }
  const run = Array.isArray(sealedAll.ops_run) ? sealedAll.ops_run : [];
  for (const [slug, rows] of by) {
    const pk = partKeyFor(root, epoch, 'tasks-' + slug);
    const id = tasksIdOf(pk);
    const pjson = Buffer.from(JSON.stringify({ __SEALED__: { datasets: { my_tasks: rows, ops_run: run } } }), 'utf8');
    parts[id] = { ...lockPart('p-' + id, gzipSync(pjson, { level: 9 }), pk), check: checkFor(pk), ds: ['my_tasks', 'ops_run'], enc: 'gzip-json' };
  }
  console.log(`Locked ${by.size} task lists, one per person (${opsTasks.length} tasks).`);
}
/* The payroll part, always written (empty when neither source is in the build) so the page tells "not read yet" apart
   from a key it was never handed. */
{
  const pk = partKeyFor(root, epoch, 'pay');
  const pjson = Buffer.from(JSON.stringify({ __SEALED__: { datasets: payData } }), 'utf8');
  parts.pay = { ...lockPart('p-pay', gzipSync(pjson, { level: 9 }), pk), check: checkFor(pk), ds: PAY_DS, enc: 'gzip-json' };
  console.log(`Locked the payroll part (${PAY_DS.map((id) => `${id} ${(payData[id] || []).length}`).join(', ')}).`);
}
/* The demo (Hemang, Dec 16, 2026: a demo login on the dashboard itself, one per prospect, that opens a made-up firm
   and never the real data). A login with the Demo role is handed the key to this part and nothing else (backend/
   scope.js). The part holds a made-up firm, already worked out, and the scripts that frame the page as a demo
   (demo/demo-pre.js, demo.js, demo.css).
   The firm is made here, where the real data is: demo/world.js is run once, sized from counts of the real records
   (scripts/demo_profile.mjs: whole numbers only, each nudged a few percent, no name, id or amount), so the demo's
   numbers sit near the real ones; and told every real person and company in this build (the CRM, the teammates'
   connections, the candidates), so it never gives a made-up person or firm a real one's name. Neither the counts nor
   the real names go into the part: only the finished made-up records do. The result is checked once more before it
   is locked, and the part is left out, with a demo login told so, if a real name is in it after all. */
try {
  const demoDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'demo');
  const extra = {};
  Object.entries(bundle).forEach(([name, v]) => { if (name !== '__DASH_DATA__' && v && v.datasets && typeof v.datasets === 'object') Object.entries(v.datasets).forEach(([id, rows]) => { if (Array.isArray(rows) && rows.length) extra[id] = rows; }); });
  /* The demo's clock is the moment this build's data was fetched, so the same data gives the same demo file and a
     device keeps its copy until the data changes. */
  const fetched = Date.parse((bundle.__DASH_DATA__ && bundle.__DASH_DATA__.generated_at) || '');
  const demoNow = Number.isFinite(fetched) ? fetched : Date.now();
  let profile = {};
  try { profile = demoProfile(bundle.__DASH_DATA__, extra, demoNow); } catch (err) { console.log(`::warning::the demo could not be sized from this build (${err.message}); it keeps its own size.`); profile = {}; }
  if (!profileIsSafe(profile)) { console.log('::warning::the demo counts were not whole numbers under known names; the demo keeps its own size.'); profile = {}; }
  const avoid = { people: new Set(), companies: new Set() };
  const addP = (n) => { const k = personKey(n); if (k.split(' ').length >= 2) avoid.people.add(k); };
  const addC = (n) => { const k = companyKey(n); if (k) avoid.companies.add(k); };
  const zoho = (bundle.__DASH_DATA__ && bundle.__DASH_DATA__.datasets) || {};
  ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].forEach((id) => rowsOfPart(zoho[id]).forEach((r) => addP(r && r.Full_Name)));
  rowsOfPart(zoho.qa_accounts).forEach((r) => addC(r && r.Account_Name));
  (extra.mack_network || []).concat(extra.shruti_network || []).forEach((r) => { addP(`${(r && r.first) || ''} ${(r && r.last) || ''}`); addC(r && r.company); });
  (extra.res_people || []).forEach((r) => { if (r && r.kind === 'person') { addP(r.n); addC(r.c); } });
  (extra.res_candidates || []).forEach((r) => addP(r && r.n));
  /* After the campaign windows end the demo's clock is held back by whole weeks; the page is told the same shift. */
  const shift = holdShift(demoNow);
  const w = runWorld({ profile, avoid, now: demoNow + shift });
  /* the demo says its data was fetched when this build's was */
  if (w.__DASH_DATA__) w.__DASH_DATA__.generated_at = new Date(demoNow + shift).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const shown = worldNames(w);
  let clash = 0;
  for (const n of shown.people) if (avoid.people.has(n)) clash += 1;
  for (const n of shown.companies) if (avoid.companies.has(n)) clash += 1;
  if (clash) {
    console.log(`::warning::the demo is left out of this build: ${clash} made-up name${clash === 1 ? '' : 's'} matched a real one after the names were made.`);
  } else {
    const read = (f) => readFileSync(join(demoDir, f), 'utf8');
    const pk = partKeyFor(root, epoch, 'demo');
    const data = { __DASH_DATA__: w.__DASH_DATA__, __SEALED__: w.__SEALED__, __DEMO_FEED__: w.__DEMO_FEED__, __DEMO_WORLD__: { ...w.__DEMO_WORLD__, built_at: new Date(demoNow + shift).toISOString() } };
    const body = { demo: { v: 1, shift, names: SCREEN_NAMES, pre: read('demo-pre.js'), post: read('demo.js'), css: read('demo.css'), data } };
    parts.demo = { ...lockPart('p-demo', gzipSync(Buffer.from(JSON.stringify(body), 'utf8'), { level: 9 }), pk), check: checkFor(pk), ds: [], enc: 'gzip-json' };
    console.log(`Locked the demo part into ${parts.demo.file} (a made-up firm sized from ${Object.keys(profile).length} counts of this build; ${shown.people.size} made-up people and ${shown.companies.size} companies, none sharing a name with ${avoid.people.size || avoid.companies.size ? 'a real one' : 'anyone: no real records in this build'}).`);
  }
} catch (err) {
  console.log(`::warning::the demo part could not be built (${err.message}); a demo login is told it is not in this copy yet.`);
}
const lockFile = {
  v: 3, epoch, root: rootId, backend,
  /* How the page turns a password into what it sends to sign in: the password itself never leaves the browser. */
  signin: { kdf: SIGNIN.kdf, iterations: SIGNIN.iterations, salt: Buffer.from(SIGNIN.salt, 'utf8').toString('base64') },
  /* A few bytes under the data key: the page opens them to tell a wrong key from a failed download. */
  check: { iv: civ.toString('base64'), data: Buffer.concat([cc.update('cc-lock-check-v3', 'utf8'), cc.final(), cc.getAuthTag()]).toString('base64') },
  core: { ...core, enc: 'gzip-json' },
  ...(pieces ? { pieces } : {}),
  parts,
  built_at: new Date().toISOString(),
};
writeFileSync(join(dir, 'data.lock.json'), JSON.stringify(lockFile));

for (const name of [...FILES, ...sealedFiles]) rmSync(join(dir, name), { force: true });
const indexPath = join(dir, 'index.html');
const html = readFileSync(indexPath, 'utf8');
const stripped = html.replace(/^[ \t]*<script src="(?:data|boxbyte|courier|research|mail|cal|ff|linksync|p3)\.js"><\/script>\r?\n/gm, '');
writeFileSync(indexPath, stripped);
const left = FILES.filter((f) => stripped.includes(`src="${f}"`));
if (left.length) fail('index.html still loads ' + left.join(', '));
console.log(`Locked ${Object.keys(bundle).join(', ')} into ${core.file} (${plain.length} bytes of JSON, ${core.bytes} sent).`);

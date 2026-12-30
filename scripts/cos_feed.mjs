#!/usr/bin/env node
// Chief of Staff feed for the locked dashboard (Hemang, Nov 3, 2026).
//
//   node cos_feed.mjs --db C:\chief-of-staff\data\cos.db --memories C:\chief-of-staff\memories --key seal_key.pub.pem [--push] [--dry-run]
//
// Reads the Chief of Staff bot's SQLite database READ-ONLY (it never writes to it and never touches the bot's folder),
// keeps every work conversation (all history) and leaves out everything the bot labels personal or family, spam or
// automated. Builds:
//   - cos_digest: one small row per person linked to a Zoho contact, with a concise context line (goes into the main
//     locked bundle, so every tab can show it);
//   - cos_feed: the full detail (people, every message, email, call transcript, CRM activity, text the bot read from
//     images, call summaries, commitments, partner notes, calendar meetings, memory notes), gzipped and loaded only
//     when the Chief of Staff tab opens.
// Both are sealed with the dashboard's RSA public key (same envelope as scripts/seal.mjs), so only the MAIL_KEY secret
// in GitHub Actions opens them. With --push it force-pushes cos.sealed.json as the only file on the orphan branch
// cos-snapshot and dispatches refresh.yml; when nothing changed since the last run it skips the push.
//
// b2b_ff is built but NOT published, because the dashboard's Fireflies task still owns it (Hemang, Nov 9, 2026).
// That task's partner briefs need each call's Fireflies id to fetch its summary, and a Fireflies id may never travel
// on a plaintext branch — b2b_ff.py strips it from ff.js for exactly that reason — so the task has to page the
// Fireflies API whatever supplies b2b_ff, and taking the dataset over would save nothing while overriding the more
// complete rows (the sealed file wins over ff.js in the page's merge order). Set "publish_b2b_ff": true in
// cos_feed.config.json to hand the dataset over: the sealed file then carries it and ff.js goes out on the orphan
// branch ff-snapshot, in the shape b2b_ff.py jsfile wrote. Turn the Fireflies task's own ff-snapshot push off in the
// same move, or the two will overwrite each other.
//
// Dec 11, 2026 (Hemang): three additions.
//   - inbox.sealed.json: finance and e-signature mail (invoices, payment notices, receipts, tax notices, documents to
//     sign or signed), which the bot files as automated and the feed above leaves out. Pushed to the orphan branch
//     inbox-snapshot when it changes. Only the dashboard's hourly ops job opens it; the site never copies it. Payroll
//     and pay mail never goes in (pay amounts stay out of the dashboard, Mack, Dec 7, 2026), and neither do sign-in
//     codes or calendar replies.
//   - Settings that name phone numbers live in cos_feed.config.json on this laptop, never in this file, so the script
//     can sit in the public repo: "private_chats" (chat keys that never leave the bot; the build stops when the list is
//     missing, because running without it would publish those chats) and "person_aliases" (the same person under two
//     records in the bot, such as a WhatsApp number it never tied to the person: { "<from id>": "<to id>" }).
//   - feed.chat_names: WhatsApp chat names by the item's ck, from the bot's wa_chats table, for jobs that need to say
//     which group a message came from. Items keep their chat field as before.
//
// Dec 22, 2026 (Hemang, D-74 in the bot's docs/DECISIONS.md): non_zoho_people, a sealed dataset of people the team talks
// to who have no Zoho record, for the dashboard bot's builder. See buildNonZoho below for the exact fields. Off until
// "publish_non_zoho": true; point "non_zoho_json" at the LinkedIn export importer's file to add counts and messages.
// Dec 23, 2026 (Hemang): cos_pending, what still waits for approval in the bot (conversation notes, and new contacts
// from the LinkedIn inbox), so the dashboard counts it as it stands and not from a snapshot taken by hand. Off until
// "publish_pending": true. The team's own names moved to "team_names" in the config, so this file names nobody.
// Dec 29, 2026 (Hemang): LinkedIn. b2b_coverage gives the day each inbox was read through, and counts notes not filed yet
// in `unfiled` instead of holding the day back; each LinkedIn chat's text names its inbox ("Account: ..."), as
// scripts/cos_note_contract.md asks; and an "add them?" card that opens with the person's headline is read too.
// Node 24 standard library only (node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createHash, createPublicKey, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync, statSync, openSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BRANCH = 'cos-snapshot';
const FF_BRANCH = 'ff-snapshot';
const INBOX_BRANCH = 'inbox-snapshot';
const MAX_SEALED_BYTES = 90 * 1024 * 1024;
const LOCK_STALE_MS = 2 * 60 * 60 * 1000;

/* ---------- arguments and config ---------- */
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const CONFIG_PATH = resolve(opt('--config', join(HERE, 'cos_feed.config.json')));
const config = existsSync(CONFIG_PATH) ? JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) : {};
/* Where the sealed branches go and the site build is started: the public repository the jobs run in (Dec 30, 2026). */
const REPO = /^[\w.-]+\/[\w.-]+$/.test(config.repo || '') ? config.repo : 'True-Lean-Solutions/dashboard';
const DB_PATH = resolve(opt('--db', config.db || 'C:\\chief-of-staff\\data\\cos.db'));
const MEM_ROOT = resolve(opt('--memories', config.memories || join(dirname(dirname(DB_PATH)), 'memories')));
const KEY_PATH = resolve(opt('--key', config.key || join(HERE, 'seal_key.pub.pem')));
const OUT_DIR = resolve(opt('--out', config.out || join(HERE, 'out')));
const STATE_PATH = join(OUT_DIR, 'state.json');
const LOG_PATH = join(OUT_DIR, 'cos_feed.log');
const LOCK_PATH = join(OUT_DIR, 'run.lock');
/* Chats to leave out by name even when the bot hasn't labeled them personal (exact channel names, case-insensitive). */
/* BotFather and the bot's own approvals group are bot chatter, not conversations with people. */
const EXCLUDE_CHATS = new Set(['botfather', 'tt/tls chief of staff', ...(config.exclude_chats || [])].map((s) => String(s).trim().toLowerCase()));
const PUBLISH_FF = config.publish_b2b_ff === true;
/* Dec 2, 2026 (Hemang): two additions the dashboard asked for. Each is off until its config key is true, so the
   dashboard's own checker can be taught the new shape before the first row carrying it arrives.
     "publish_cal_place": true  -> b2b_cal rows gain mode ("online" | "in_person" | null) and place (in person only,
                                   80 characters at most; never a join link, an email address or a phone number).
     "publish_coverage": true   -> a new dataset b2b_coverage: { source, account, through } per source. */
const PUBLISH_PLACE = config.publish_cal_place === true;
const PUBLISH_COVERAGE = config.publish_coverage === true;
/* Dec 23, 2026 (Hemang): "publish_pending": true -> cos_pending, see buildPending below. */
const PUBLISH_PENDING = config.publish_pending === true;
const PUSH = flag('--push');
const DRY = flag('--dry-run');
const IMMUTABLE = flag('--immutable');
/* How far back the inbox reaches: long enough for a quarterly bill or a tax notice to still be there. */
const INBOX_DAYS = Number.isFinite(config.inbox_days) && config.inbox_days > 0 ? config.inbox_days : 120;
const PRIVATE_CHATS = new Set((Array.isArray(config.private_chats) ? config.private_chats : []).map((s) => String(s)));
const ALIASES = new Map(Object.entries(config.person_aliases && typeof config.person_aliases === 'object' ? config.person_aliases : {})
  .filter(([a, b]) => a && b && a !== b).map(([a, b]) => [String(a), String(b)]));
const ali = (pid) => (pid && ALIASES.has(pid) ? ALIASES.get(pid) : pid);

mkdirSync(OUT_DIR, { recursive: true });
const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  try { appendFileSync(LOG_PATH, line + '\n'); } catch { /* the log is a convenience */ }
};
const die = (msg) => { log('ERROR ' + msg); releaseLock(); process.exit(1); };

/* One run at a time: a slow push must not overlap the next hourly start. A lock older than 2 hours is a crash leftover. */
let haveLock = false;
function takeLock() {
  if (existsSync(LOCK_PATH)) {
    const age = Date.now() - statSync(LOCK_PATH).mtimeMs;
    if (age < LOCK_STALE_MS) { log(`another run holds ${LOCK_PATH} (${Math.round(age / 60000)} min old); skipping`); process.exit(0); }
    rmSync(LOCK_PATH, { force: true });
  }
  closeSync(openSync(LOCK_PATH, 'wx'));
  haveLock = true;
}
function releaseLock() { if (haveLock) { rmSync(LOCK_PATH, { force: true }); haveLock = false; } }
process.on('exit', releaseLock);
/* Fail closed: without its private chat list the feed would publish Hemang and Mack's own chats. */
if (!Array.isArray(config.private_chats) || !config.private_chats.length) die(`${CONFIG_PATH} has no "private_chats" list; refusing to build`);

/* ---------- text helpers ---------- */
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\n{3,}/g, '\n\n').trim();
/* An email body without the quoted thread under it: the earlier messages are their own rows. */
const QUOTE_RE = /^(?:On .{4,200}wrote:\s*$|-{2,}\s*Original Message\s*-{2,}|_{20,}\s*$|From:\s.+\n(?:Sent|Date):\s.+$)/im;
const stripQuoted = (s) => { const t = clean(s); const m = QUOTE_RE.exec(t); return m && m.index > 0 ? t.slice(0, m.index).trim() : t; };
const words = (s, n) => { const w = clean(s).replace(/\s+/g, ' ').split(' ').filter(Boolean); return w.length > n ? w.slice(0, n).join(' ') + '…' : w.join(' '); };
const firstSentence = (s) => { const t = clean(s).replace(/\s+/g, ' '); const m = /^(.{20,220}?[.!?])(\s|$)/.exec(t); return m ? m[1] : t; };
/* The short line other tabs show: no tracking tags or boilerplate headers, one sentence's worth of words. */
const gistOf = (s) => clean(s).replace(/\[cid:[^\]]*\]/g, '').replace(/<?https?:\/\/[^\s>]+>?/g, '').replace(/[_=-]{5,}/g, ' ').replace(/^(?:\[[A-Z0-9_-]+:[^\]]*\]\s*)+/, '').replace(/^[A-Z][A-Z /&-]{8,}(?:\([^)]*\)|:)\s*/, '').replace(/\s+/g, ' ').trim();
/* Invitation replies and meeting-link boilerplate say nothing about the conversation. */
const NOISE_TITLE = /^(?:accepted|declined|tentative|tentatively accepted|canceled|cancelled|updated invitation|invitation|automatic reply|out of office)\b/i;
const jparse = (s, d) => { if (s == null || s === '') return d; try { return JSON.parse(s); } catch { return d; } };

/* ---------- read the bot's database (read-only) ---------- */
function openDb() {
  if (!existsSync(DB_PATH)) die(`database not found: ${DB_PATH}`);
  const path = IMMUTABLE ? `file:${DB_PATH}?mode=ro&immutable=1` : DB_PATH;
  const db = new DatabaseSync(path, { readOnly: true, open: true });
  db.exec('PRAGMA query_only = ON;');
  return db;
}

const PERSONAL_CATEGORIES = new Set(['personal', 'spam', 'automated']);
const WORK_RELS = new Set(['client', 'prospect', 'partner', 'referral_partner', 'advisor', 'vendor', 'third_party_vendor']);

/* ---------- b2b_cal: the dashboard's calendar dataset, built from the same database ----------
   This replaces the dashboard's own calendar task, which searched four mailboxes with parallel agents for hours.
   The bot already holds those calendars, so the feed derives the dataset directly.

   The contract (scripts/b2b_cal.py in the dashboard repo) is exactly six fields per row and nothing else:
     Zoho_Id, at, cancelled, cals, by, as_of
   plus one row with at = null for every prospect covered and found to have no meeting, because the page reads the
   presence of ANY row for a prospect as "the calendars were checked for them" and would otherwise report every
   prospect without a meeting as never searched.

   Two deliberate differences from the agent search it replaces:
     - It covers every B2B-tagged contact, not only those at Priority 1 or 99. The bot's Zoho mirror doesn't carry
       Priority, and the dashboard knows current Priority from Zoho directly, so it filters there. That also fixes a
       wart in the old data: a prospect who left Priority 1 used to vanish from past days as well.
     - Copies of one meeting on several calendars collapse into one row carrying the list of calendars, which is what
       `cals` was always meant to be.
   Only the four calendars the dashboard's contract names are read, so moving the source does not also widen the
   scope — two changes at once would make the verification week meaningless. */
const B2B_TAG = 'May 2026 - 100 B2B';
/* The dashboard's field contract is second-precision UTC: b2b_cal.py, b2b_ff.py and p3_track.py all refuse a time
   that carries anything after the seconds, and the briefs task compares these strings between runs. The bot's own
   timestamps carry milliseconds, so every time these three datasets publish goes through isoSec first. */
const ISO_SEC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const isoSec = (v) => {
  if (v == null || v === '') return null;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[Zz]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, 'Z');
};
/* Normalize in one place per dataset, so a new timestamp field can't slip out unnormalized. */
const normTimes = (rows, fields) => rows.map((r) => {
  const out = { ...r };
  fields.forEach((f) => { if (f in out) out[f] = isoSec(out[f]); });
  return out;
});

const CAL_FROM = '2026-01-01';
const CAL_FIELDS = new Set(['Zoho_Id', 'at', 'cancelled', 'cals', 'by', 'as_of', ...(PUBLISH_PLACE ? ['mode', 'place'] : [])]);

/* Where a meeting is. In person wins (Hemang, Dec 17, 2026): Outlook puts a Teams link on every invite, so a link says
   nothing about where people met, and a meeting in a room often has someone joining from Teams (Dec 14, 2026: a
   meeting titled "In Person ..." counted as online, and no in-person meeting had ever been counted). In person when
   the subject says so, or the invite's Location holds a real place: a part of it that is not a link, names no call
   service and is not a filler word. Otherwise online when any copy has a join link, Graph says so, or the location
   is itself a link or names a meeting service. The join link never leaves. */
const ONLINE_WORDS = /https?:\/\/|www\.|\b(?:microsoft teams|ms teams|teams meeting|zoom|google meet|meet\.google|webex|gotomeeting|skype|online|virtual|video call|phone call|dial[- ]?in)\b/i;
const NOT_A_PLACE = /^(?:tbd|tba|n\/?a|none|call|phone|telephone|conference call|teams|web|video|remote|whatsapp|facetime)$/i;
/* A location that says someone will ring ("I will call you", "Call me on my cell") is a call, never a place. */
const CALL_WORDS = /\b(?:calls?|calling|phone|cell|whatsapp|facetime)\b/i;
const IN_PERSON_SUBJECT = /\bin[\s-]person\b/i;
const NOT_IN_PERSON_SUBJECT = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
const saysInPerson = (subject) => IN_PERSON_SUBJECT.test(String(subject ?? '')) && !NOT_IN_PERSON_SUBJECT.test(String(subject ?? ''));
const placeText = (raw) => {
  let t = String(raw ?? '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, ' ')
    .replace(/(?<![\w.])\+?\d[\d\s().-]{7,}\d(?!\w)/g, (m) => (m.replace(/\D/g, '').length >= 9 ? ' ' : m))
    .replace(/[\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[;,\s-]+|[;,\s-]+$/g, '');
  if (t.length > 80) t = t.slice(0, 80).trim();
  return t;
};
/* The part of a Location that is a place. Outlook joins several locations with a semicolon, and a Teams meeting's
   own location reads "Microsoft Teams Meeting". A link beside an address (a map link) is dropped and the address kept;
   a part that is only a link, names a call service, or says someone will call, is not a place. */
const realPlace = (raw) => String(raw ?? '').split(/[;\n|]+/)
  .map((part) => { const bare = part.replace(/https?:\/\/\S+|www\.\S+/gi, ' '); return ONLINE_WORDS.test(bare) || CALL_WORDS.test(bare) ? '' : placeText(bare); })
  .find((t) => t && !NOT_A_PLACE.test(t) && /[A-Za-z]/.test(t)) || '';
const meetingPlace = (copies) => {
  const place = copies.map((c) => realPlace(c.location)).find(Boolean) || '';
  if (place || copies.some((c) => saysInPerson(c.subject))) return { mode: 'in_person', place: place || null };
  const online = copies.some((c) => c.join_url || c.is_online === 1 || ONLINE_WORDS.test(String(c.location || '')));
  return online ? { mode: 'online', place: null } : { mode: null, place: null };
};

/* ---------- b2b_coverage: how far each source has been processed and filed ----------
   One row per source: the last Central calendar day that is fully done, so the dashboard can tell a quiet day from a
   day not reached yet. A source, an account word and a date; nothing else. */
const COVERAGE_SOURCES = new Set(['linkedin', 'screenshots', 'email', 'calendar']);
const CT_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' });
const ctDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : CT_DAY.format(d); };
const dayBefore = (ymd) => (ymd ? new Date(Date.parse(`${ymd}T12:00:00Z`) - 86400000).toISOString().slice(0, 10) : null);
const minDay = (a, b) => (a && b ? (a < b ? a : b) : a && !b ? a : null);
function buildCoverage(all, has) {
  const rows = [];
  const health = new Map(has('connector_health') ? all('SELECT connector, status, last_success_at FROM connector_health').map((r) => [r.connector, r]) : []);
  /* A connector that last succeeded on day D has everything before D. */
  const fromHealth = (name) => { const h = health.get(name); return h && h.last_success_at ? dayBefore(ctDay(h.last_success_at)) : null; };
  rows.push({ source: 'email', account: 'team', through: fromHealth('m365mail') });
  rows.push({ source: 'calendar', account: 'team', through: fromHealth('m365calendar') });

  /* Notes not in Zoho yet (waiting for an approval or for a "who is this" answer) hold the day they belong to open.
     Only the last 14 days count, so one old unanswered card does not pin the marker forever. */
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const unfiled = has('partner_log') ? all(
    `SELECT i.source AS source, i.channel_ref AS ref, i.occurred_at AS at
       FROM partner_log pl JOIN interactions i ON i.id = pl.interaction_id
       LEFT JOIN approvals a ON a.id = pl.zoho_approval_id
      WHERE i.occurred_at >= ? AND (pl.status = 'needs_id' OR (pl.status = 'logged' AND a.state IN ('pending', 'edited', 'approved')))`, since) : [];
  const oldestOpen = (pick) => unfiled.filter(pick).map((r) => ctDay(r.at)).filter(Boolean).sort()[0] || null;

  if (has('linkedin_dm_runs')) {
    const accounts = new Set(['mack', 'shruti', ...all('SELECT DISTINCT account FROM linkedin_dm_runs').map((r) => String(r.account))]);
    for (const account of [...accounts].filter((a) => /^[a-z]+$/.test(a)).sort()) {
      const last = all("SELECT started_at FROM linkedin_dm_runs WHERE account = ? AND status IN ('logged', 'nothing_new') ORDER BY started_at DESC LIMIT 1", account)[0];
      /* The day the inbox was read through. One unanswered "who is this" used to hold it back for days while the
         inbox was read every day, so notes not filed yet are counted beside the day and no longer move it. */
      const through = last ? dayBefore(ctDay(last.started_at)) : null;
      const unfiledHere = unfiled.filter((r) => r.source === 'linkedin' && r.ref === `linkedin-dm:${account}`).length;
      rows.push({ source: 'linkedin', account, through, unfiled: unfiledHere });
    }
  }
  /* Screenshots are read as they arrive: done through yesterday unless a note from an earlier day is still open. */
  let shots = fromHealth('telegram');
  const openShot = oldestOpen((r) => r.source !== 'linkedin');
  if (shots && openShot) shots = minDay(shots, dayBefore(openShot));
  rows.push({ source: 'screenshots', account: 'team', through: shots });
  return rows;
}
function checkCoverageRows(rows) {
  for (const r of rows) {
    const keys = Object.keys(r).sort().join(',');
    if (keys !== (r.source === 'linkedin' ? 'account,source,through,unfiled' : 'account,source,through')) return `b2b_coverage has unexpected fields "${keys}"`;
    if (!COVERAGE_SOURCES.has(r.source)) return `b2b_coverage has an unexpected source "${r.source}"`;
    if (r.source === 'linkedin' && !(Number.isInteger(r.unfiled) && r.unfiled >= 0)) return 'b2b_coverage: unfiled is not a count';
    if (typeof r.account !== 'string' || !/^[a-z]+$/.test(r.account)) return `b2b_coverage has a bad account "${r.account}"`;
    if (r.through !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(r.through))) return `b2b_coverage has a bad day "${r.through}"`;
  }
  return null;
}
const CAL_BOXES_DEFAULT = { 'info@techtranspire.com': 'info', 'mack@techtranspire.com': 'mack', 'hemang@techtranspire.com': 'hemang', 'shruti@techtranspire.com': 'shruti' };

/* Every row must be IDs, times, flags and our own mailbox names — the same guarantee b2b_cal.py's jsfile gives.
   Anything else is a bug on our side, and publishing it would put contact details on a public branch. */
function checkCalRows(rows) {
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (!CAL_FIELDS.has(k)) return `b2b_cal has an unexpected field "${k}"`;
      if (v !== null && typeof v !== 'string' && typeof v !== 'boolean') return `b2b_cal field "${k}" is a ${typeof v}`;
    }
    if (typeof r.Zoho_Id !== 'string' || !/^\d{6,}$/.test(r.Zoho_Id)) return 'b2b_cal has a row without a Zoho contact id';
    for (const f of ['at', 'as_of']) if (r[f] !== null && !ISO_SEC.test(String(r[f]))) return `b2b_cal has a bad ${f} "${r[f]}"`;
    if (r.cals !== null && !String(r.cals).split(',').filter(Boolean).every((c) => /^[a-z]+$/.test(c))) return `b2b_cal has a bad calendar list "${r.cals}"`;
    if (r.by !== null && r.by !== 'email' && r.by !== 'name') return `b2b_cal has an unexpected match kind "${r.by}"`;
    if (PUBLISH_PLACE) {
      if (r.mode !== null && r.mode !== 'online' && r.mode !== 'in_person') return `b2b_cal has an unexpected mode "${r.mode}"`;
      if (r.place !== null && r.mode !== 'in_person') return 'b2b_cal has a place on a meeting that is not in person';
      if (r.place !== null && (typeof r.place !== 'string' || !r.place || r.place.length > 80 || /https?:|www\.|@/i.test(r.place))) return 'b2b_cal has a place that is too long or carries a link or an address';
    }
  }
  return null;
}

/* ---------- b2b_mail and b2b_mail_weeks: the dashboard's email dataset ----------
   Replaces nine parallel agents searching four mailboxes per prospect. Contracts (scripts/b2b_mail.py):
     b2b_mail        Zoho_Id, n_in, n_out, last_in, last_out, last_out_by, bounced, as_of, mailboxes
     b2b_mail_weeks  week, sent, received, people_sent, _sent_ids, _received_ids, _people
   Dates, counts, flags and our own mailbox names only — never a subject, a body, a recipient or an address.

   Only the four mailboxes the dashboard's contract names are read, even though the bot watches twelve. Widening the
   scope in the same step as moving the source would make the two datasets disagree by construction, and then a week of
   comparison proves nothing. Widen it afterwards, as its own visible change.

   `bounced` means our mail to them came back undelivered and nothing has arrived from them since. The bot keeps those
   notifications (they are not in the categories the feed drops), so a bounce counts when an inbound non-delivery
   message naming that person arrives after our last outbound and nothing from them follows it. */
const MAIL_FIELDS = new Set(['Zoho_Id', 'n_in', 'n_out', 'last_in', 'last_out', 'last_out_by', 'bounced', 'as_of', 'mailboxes']);
const WEEK_FIELDS = new Set(['week', 'sent', 'received', 'people_sent', '_sent_ids', '_received_ids', '_people']);
const BOUNCE_TITLE = /^undeliverable|delivery status notification|delivery has failed|could not be delivered/i;
/* A message id is only ever needed to count one message once a week. The raw Internet-Message-ID carries the sending
   domain, so it travels as a one-way hash, the same way b2b_mail.py keeps them. */
const msgHash = (key) => createHash('sha256').update(String(key)).digest('hex').slice(0, 16);

function checkMailRows(rows, weeks) {
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (!MAIL_FIELDS.has(k)) return `b2b_mail has an unexpected field "${k}"`;
      if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return `b2b_mail field "${k}" is a ${typeof v}`;
    }
    if (typeof r.Zoho_Id !== 'string' || !/^\d{6,}$/.test(r.Zoho_Id)) return 'b2b_mail has a row without a Zoho contact id';
    for (const f of ['last_in', 'last_out', 'as_of']) if (r[f] !== null && !ISO_SEC.test(String(r[f]))) return `b2b_mail has a bad ${f} "${r[f]}"`;
    if (r.last_out_by !== null && !/^[a-z]+$/.test(String(r.last_out_by))) return `b2b_mail has a bad sender "${r.last_out_by}"`;
    if (/@/.test(String(r.mailboxes).replace(/@(,|$)/g, '$1'))) return 'b2b_mail mailboxes looks like a full address';
  }
  for (const w of weeks) {
    for (const [k, v] of Object.entries(w)) {
      if (!WEEK_FIELDS.has(k)) return `b2b_mail_weeks has an unexpected field "${k}"`;
      if (k.startsWith('_')) { if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || /@/.test(x))) return `b2b_mail_weeks "${k}" must be a list of ids`; }
      else if (typeof v !== 'string' && typeof v !== 'number') return `b2b_mail_weeks field "${k}" is a ${typeof v}`;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(w.week))) return `b2b_mail_weeks has a bad week "${w.week}"`;
  }
  return null;
}

function buildB2bMail(all, people, prospects, boxes) {
  const asOf = new Date().toISOString();
  const shortNames = [...new Set(Object.values(boxes))];
  const label = shortNames.map((s) => s + '@').join(', ');

  /* Which person rows belong to each prospect: the bot's own Zoho link, or the address the mirror holds. */
  const personToZoho = new Map();
  for (const p of people.values()) if (p.zoho_contact_id && prospects.has(String(p.zoho_contact_id))) personToZoho.set(p.id, String(p.zoho_contact_id));
  const emailToZoho = new Map();
  for (const [zid, email] of prospects) if (email) emailToZoho.set(email, zid);
  for (const r of all("SELECT person_id, value FROM identities WHERE kind = 'email' AND value IS NOT NULL")) {
    const zid = emailToZoho.get(String(r.value).toLowerCase());
    if (zid && !personToZoho.has(r.person_id)) personToZoho.set(r.person_id, zid);
  }
  if (!personToZoho.size) return { rows: [], weeks: [], note: 'no B2B prospect matched a person in the bot' };

  /* Who is us: the team's own person rows, so a message can be called ours or theirs without reading addresses. */
  const isUs = (pid) => { const p = people.get(pid); return p && (p.relationship === 'self' || p.relationship === 'internal'); };

  const parts = new Map();
  for (const r of all('SELECT interaction_id, person_id, role FROM interaction_participants')) {
    if (!parts.has(r.interaction_id)) parts.set(r.interaction_id, []);
    parts.get(r.interaction_id).push([r.person_id, r.role]);
  }

  const per = new Map();     // zoho id -> tallies
  const weeks = new Map();   // Monday (CT) -> tallies
  const tally = (zid) => { if (!per.has(zid)) per.set(zid, { n_in: 0, n_out: 0, last_in: null, last_out: null, last_out_by: null, bounce_at: null }); return per.get(zid); };
  const monday = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const ct = new Date(d.getTime() - 6 * 3600 * 1000);            /* Central, near enough for week bucketing */
    const dow = (ct.getUTCDay() + 6) % 7;
    return new Date(ct.getTime() - dow * 86400000).toISOString().slice(0, 10);
  };
  const week = (key) => { if (!weeks.has(key)) weeks.set(key, { sent: 0, received: 0, people: new Set(), sent_ids: new Set(), recv_ids: new Set() }); return weeks.get(key); };

  /* One message, not one copy of it. The bot stores a row per mailbox, so a message copied to info@, mack@ and
     hemang@ is three interactions with one internet_message_id; counting the copies would treble the totals, and
     b2b_mail.py has always counted the message once. The earliest copy carries the time, and the mailbox that holds
     our outbound copy is the one `last_out_by` names. */
  const msgs = new Map();
  for (const m of all(`SELECT i.id, i.channel_ref, i.occurred_at, i.title, i.internet_message_id
      FROM interactions i WHERE i.source = 'm365_mail' AND i.duplicate_of IS NULL ORDER BY i.occurred_at`)) {
    const box = boxes[m.channel_ref];
    if (!box || !m.occurred_at) continue;
    const key = m.internet_message_id ? `mid:${m.internet_message_id}` : `row:${m.id}`;
    const seen = msgs.get(key);
    if (seen) { seen.ids.push(m.id); seen.boxes.push(box); continue; }
    msgs.set(key, { ids: [m.id], boxes: [box], at: m.occurred_at, title: m.title, key });
  }

  for (const m of [...msgs.values()].map((x) => ({ ...x, box: x.boxes[0], occurred_at: x.at, id: x.key }))) {
    const box = m.box;
    const ps = m.ids.flatMap((id) => parts.get(id) || []);
    const sender = (ps.find(([, role]) => role === 'from' || role === 'sender') || [])[0];
    const bounce = BOUNCE_TITLE.test(String(m.title || ''));
    const wk = monday(m.occurred_at);
    /* One message counts once per prospect, however many participant rows name them (to and cc both, say). */
    for (const pid of new Set(ps.map(([p]) => p))) {
      const zid = personToZoho.get(pid);
      if (!zid) continue;
      const t = tally(zid);
      if (bounce) { if (!t.bounce_at || m.occurred_at > t.bounce_at) t.bounce_at = m.occurred_at; continue; }
      const theirs = sender ? sender === pid : false;
      const ours = sender ? isUs(sender) : false;
      if (theirs) {
        t.n_in += 1;
        if (!t.last_in || m.occurred_at > t.last_in) t.last_in = m.occurred_at;
        if (wk) { const w = week(wk); w.received += 1; w.recv_ids.add(msgHash(m.id)); }
      } else if (ours) {
        t.n_out += 1;
        if (!t.last_out || m.occurred_at > t.last_out) { t.last_out = m.occurred_at; t.last_out_by = box; }
        if (wk) { const w = week(wk); w.sent += 1; w.sent_ids.add(msgHash(m.id)); w.people.add(zid); }
      }
    }
  }

  /* Only prospects whose Zoho record carries an address, which is what the dataset has always covered. A prospect with
     no address must have NO row, because the page reads a missing row as "no address in Zoho" and a row with zero
     counts as "never emailed" — two different things to act on. */
  const covered = [...prospects.entries()].filter(([, email]) => email).map(([zid]) => zid);
  const rows = covered.map((zid) => {
    const t = per.get(zid) || { n_in: 0, n_out: 0, last_in: null, last_out: null, last_out_by: null, bounce_at: null };
    /* Bounced only while it is still the last word: after our last send, and nothing from them since. */
    const bounced = Boolean(t.bounce_at && (!t.last_in || t.bounce_at > t.last_in) && (!t.last_out || t.bounce_at >= t.last_out));
    return { Zoho_Id: zid, n_in: t.n_in, n_out: t.n_out, last_in: t.last_in, last_out: t.last_out, last_out_by: t.last_out_by, bounced, as_of: asOf, mailboxes: label };
  });
  rows.sort((a, b) => a.Zoho_Id.localeCompare(b.Zoho_Id));

  const weekRows = [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([wk, w]) => ({
    week: wk, sent: w.sent, received: w.received, people_sent: w.people.size,
    _sent_ids: [...w.sent_ids], _received_ids: [...w.recv_ids], _people: [...w.people],
  }));
  const bounced = rows.filter((r) => r.bounced).length;
  return { rows, weeks: weekRows, note: `${rows.length} prospects, ${rows.filter((r) => r.n_in || r.n_out).length} with mail, ${bounced} bounced, ${weekRows.length} weeks` };
}

/* The B2B prospects, from the bot's read-only mirror of Zoho Contacts: id -> their address, when the mirror has one.
   The mirror carries Tag and Email but not Priority, so both datasets cover every tagged contact and the dashboard
   filters by Priority, which it reads from Zoho directly. */
function readProspects(all) {
  const prospects = new Map();
  /* Their names ride along on the Map as `.names` (zoho id -> {first, last}), for the subject matcher below. Every
     existing reader still walks the Map as id -> address and is untouched by it. */
  const names = new Map();
  for (const r of all("SELECT zoho_id, data_json FROM crm_records WHERE module = 'Contacts' AND (deleted IS NULL OR deleted = 0)")) {
    const d = jparse(r.data_json, null);
    if (!d) continue;
    const tags = Array.isArray(d.Tag) ? d.Tag.map((t) => String((t && t.name) || t)) : [];
    if (!tags.includes(B2B_TAG)) continue;
    const zid = String(r.zoho_id);
    prospects.set(zid, String(d.Email || '').toLowerCase() || null);
    /* The same split b2b_cal.py's load_contacts makes: suffixes dropped, and a record that holds the whole name in
       Last Name gives up its first token as the first name. */
    let first = toks(d.First_Name);
    let last = toks(d.Last_Name).filter((t) => !NAME_SUFFIXES.has(t));
    if (!first.length && last.length > 1) { first = last.slice(0, 1); last = last.slice(1); }
    names.set(zid, { first: first[0] || '', last });
  }
  prospects.names = names;
  return prospects;
}

/* ---------- matching a prospect named in a meeting's subject ----------
   Ported from scripts/b2b_cal.py (names_match, BOOKING_SUBJECT, counts_for), because attendees alone are not enough:
   when a booking lands on info@ with the customer attached, the copy that mirrors onto Mack's calendar can arrive with
   an empty attendee list (365 of his 2,733 events this year). Matching only on addresses sees the cancelled info@ copy
   and not Mack's live one, and the meeting then reads as cancelled — which is what it did for the Nov 5 Ragsdale call.
   An internal prep/review/travel/hold note never counts, the same as in the task's own rule. */
const INTERNAL_SUBJECT = /\b(prep|prepare|preparation|review|reminder|placeholder|travel|drive|block|need to set|hold)\b/i;
const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'phd', 'md', 'mba', 'ed', 'd', 'dr', 'cpa', 'pmp']);
const BOOKING_SUBJECT = /^\s*\d+\s*-?\s*min(?:ute)?s?\s+meeting\s+with\s+(.+?)\s*$/i;
const toks = (s) => String(s || '').replace(/&amp;/gi, ' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/* Every token of the last name has to be in the subject, plus the first name or a form either one starts with. */
const namesMatch = (c, subjectToks) => {
  if (!c.last.length || !c.first) return false;
  if (!c.last.every((x) => subjectToks.includes(x))) return false;
  const f = c.first;
  return subjectToks.some((x) => !c.last.includes(x)
    && (x === f || (f.length >= 3 && x.startsWith(f)) || (x.length >= 3 && f.startsWith(x))));
};

/* Candidates are looked up by last-name token rather than walked per event: every token of the last name must appear
   in the subject, so a prospect the subject can possibly name is always reachable from one of its own tokens. */
function subjectIndex(names) {
  const byLast = new Map();
  const firstCount = new Map();
  for (const c of names.values()) if (c.first) firstCount.set(c.first, (firstCount.get(c.first) || 0) + 1);
  const byFirstAlone = new Map();
  for (const [zid, c] of names) {
    for (const t of c.last) {
      if (!byLast.has(t)) byLast.set(t, []);
      byLast.get(t).push([zid, c]);
    }
    /* A booking titled with a first name only counts when that first name belongs to exactly one prospect and is
       long enough to be distinctive — b2b_cal.py's own guard. */
    if (c.first && c.first.length >= 4 && firstCount.get(c.first) === 1) byFirstAlone.set(c.first, zid);
  }
  return { byLast, byFirstAlone };
}

/* The prospects a subject names, leaving out any the event already matched by address. */
function zidsFromSubject(subject, idx, already) {
  const out = new Set();
  if (!subject) return out;
  const t = toks(subject);
  if (!t.length) return out;
  if (!INTERNAL_SUBJECT.test(subject)) {
    const seen = new Set();
    for (const tok of t) {
      for (const [zid, c] of idx.byLast.get(tok) || []) {
        if (seen.has(zid) || already.has(zid)) continue;
        seen.add(zid);
        if (namesMatch(c, t)) out.add(zid);
      }
    }
  }
  const b = BOOKING_SUBJECT.exec(subject);
  if (b) {
    const g = toks(b[1]);
    if (g.length === 1) {
      const zid = idx.byFirstAlone.get(g[0]);
      if (zid && !already.has(zid)) out.add(zid);
    }
  }
  return out;
}

/* ---------- b2b_ff: the dashboard's recorded-call dataset ----------
   Contract (scripts/b2b_ff.py): Zoho_Id, at, held, minutes, by, as_of. One prospect on one call is one row, and
   calls with anyone from asinpa.com are skipped, as they are everywhere else.

   `held` is the field that matters, because it drives the "3 a weekday" target and the meetings-before-signing
   history on Closed Won. The bot now records it directly as interaction_participants.attended, per person per
   call, which is a better signal than the dashboard's own test. But it is only filled in for the calls the bot
   has analysed, so where it is null this falls back to exactly what b2b_ff.py does: the call ran at least
   HELD_MINUTES and the summary does not read as a no-show. The threshold and the regex are copied from that
   script rather than reinvented, so the two pipelines agree by construction on the rows the flag doesn't cover. */
const FF_FIELDS = new Set(['Zoho_Id', 'at', 'held', 'minutes', 'by', 'as_of']);
const FF_FROM = '2026-01-01';
const FF_EXCLUDED = ['asinpa.com'];
const HELD_MINUTES = 5;
const NO_SHOW = /\b(did ?n[o']?t (join|show|attend)|no[- ]show|was absent|were absent|never joined|could not join|couldn't join|didn't make it)\b/i;
/* Someone who belongs to an excluded company: every address the bot has for them is at that domain. */
const isExcludedPerson = (addrs) => Array.isArray(addrs) && addrs.length > 0
  && addrs.every((a) => FF_EXCLUDED.some((d) => a.endsWith('@' + d)));

function checkFfRows(rows) {
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (!FF_FIELDS.has(k)) return `b2b_ff has an unexpected field "${k}"`;
      if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return `b2b_ff field "${k}" is a ${typeof v}`;
    }
    if (typeof r.Zoho_Id !== 'string' || !/^\d{6,}$/.test(r.Zoho_Id)) return 'b2b_ff has a row without a Zoho contact id';
    for (const f of ['at', 'as_of']) if (!ISO_SEC.test(String(r[f]))) return `b2b_ff has a bad ${f} "${r[f]}"`;
    if (typeof r.held !== 'boolean') return 'b2b_ff has a row whose held is not a boolean';
    if (!Number.isInteger(r.minutes) || r.minutes < 0) return `b2b_ff has bad minutes "${r.minutes}"`;
    if (!['email', 'domain', 'name'].includes(r.by)) return `b2b_ff has an unexpected match kind "${r.by}"`;
  }
  return null;
}

function buildB2bFf(all, people, prospects) {
  const asOf = new Date().toISOString();
  const personToZoho = new Map();
  for (const p of people.values()) if (p.zoho_contact_id && prospects.has(String(p.zoho_contact_id))) personToZoho.set(p.id, String(p.zoho_contact_id));
  const emailToZoho = new Map();
  for (const [zid, email] of prospects) if (email) emailToZoho.set(email, zid);
  const addrOf = new Map();
  for (const r of all("SELECT person_id, value FROM identities WHERE kind = 'email' AND value IS NOT NULL")) {
    const a = String(r.value).toLowerCase();
    if (!addrOf.has(r.person_id)) addrOf.set(r.person_id, []);
    addrOf.get(r.person_id).push(a);
    const zid = emailToZoho.get(a);
    if (zid && !personToZoho.has(r.person_id)) personToZoho.set(r.person_id, zid);
  }
  if (!personToZoho.size) return { rows: [], note: 'no B2B prospect matched a person in the bot' };

  const parts = new Map();
  for (const r of all(`SELECT p.interaction_id, p.person_id, p.attended FROM interaction_participants p
      JOIN interactions i ON i.id = p.interaction_id WHERE i.source = 'fireflies'`)) {
    if (!parts.has(r.interaction_id)) parts.set(r.interaction_id, []);
    parts.get(r.interaction_id).push([r.person_id, r.attended]);
  }
  /* The text the no-show fallback reads: the bot's own summary of the call. */
  const textOf = new Map();
  for (const r of all(`SELECT e.interaction_id, e.summary FROM extractions e
      JOIN interactions i ON i.id = e.interaction_id WHERE i.source = 'fireflies' AND e.summary IS NOT NULL`)) {
    textOf.set(r.interaction_id, String(r.summary));
  }

  const rows = [];
  let fromFlag = 0, fromFallback = 0, skipped = 0;
  for (const m of all(`SELECT id, occurred_at, ended_at FROM interactions WHERE source = 'fireflies'`)) {
    if (!m.occurred_at || String(m.occurred_at) < FF_FROM) continue;
    const ps = parts.get(m.id) || [];
    /* A call is dropped when someone FROM an excluded company is on it. The test is that every address the bot
       holds for that person is at the excluded domain — one of our own people who once had an address there (Mack
       has an old asinpa.com one among six) is not an Asinpa participant, and treating him as one dropped 553 of
       735 calls the first time this ran. */
    if (ps.some(([pid]) => isExcludedPerson(addrOf.get(pid)))) { skipped += 1; continue; }
    const mins = m.ended_at ? Math.max(0, Math.round((Date.parse(m.ended_at) - Date.parse(m.occurred_at)) / 60000)) : 0;
    const fallbackHeld = mins >= HELD_MINUTES && !NO_SHOW.test(textOf.get(m.id) || '');
    const seen = new Set();
    for (const [pid, attended] of ps) {
      const zid = personToZoho.get(pid);
      if (!zid || seen.has(zid)) continue;
      seen.add(zid);
      let held;
      if (attended === 1 || attended === 0) { held = attended === 1; fromFlag += 1; }
      else { held = fallbackHeld; fromFallback += 1; }
      rows.push({ Zoho_Id: zid, at: String(m.occurred_at), held, minutes: mins, by: 'email', as_of: asOf });
    }
  }
  rows.sort((a, b) => a.Zoho_Id.localeCompare(b.Zoho_Id) || a.at.localeCompare(b.at));
  return {
    rows,
    note: `${rows.length} rows, ${new Set(rows.map((r) => r.Zoho_Id)).size} prospects, ${rows.filter((r) => r.held).length} held `
      + `(${fromFlag} from the attended flag, ${fromFallback} from the no-show fallback), ${skipped} calls skipped as excluded`,
  };
}

function buildB2bCal(all, people, byEmail, prospects, boxes) {
  const asOf = new Date().toISOString();
  if (!prospects.size) return { rows: [], note: 'the Zoho mirror holds no B2B-tagged contacts' };

  /* An attendee address reaches a prospect either through a person the bot has linked to that Zoho contact,
     or through the address the mirror holds for them. Both are email matches, so `by` is always 'email'. */
  const emailToZoho = new Map();
  for (const [zid, email] of prospects) if (email) emailToZoho.set(email, zid);
  const personToZoho = new Map();
  for (const p of people.values()) if (p.zoho_contact_id && prospects.has(String(p.zoho_contact_id))) personToZoho.set(p.id, String(p.zoho_contact_id));

  const idx = subjectIndex(prospects.names || new Map());

  /* One record per meeting, however many calendars carry a copy. Cancelled only when every copy is.
     Copies are collapsed on subject and start time rather than on the iCal UID: a booking that lands on two of our
     mailboxes gets a UID of its own in each, and Outlook renames the cancelled copy "Canceled: <subject>", so the UID
     would split one meeting into two rows and the rename would keep them apart. */
  const sameMeeting = (m) => `${String(m.subject || '').replace(/^\s*cancel?l?ed:\s*/i, '').trim().toLowerCase() || m.ical_uid || ''}|${m.start_utc}`;
  const meets = new Map();
  /* location and is_online arrived with the bot's migration 0089; an older database simply has neither. */
  const calCols = new Set(all('PRAGMA table_info(calendar_events)').map((c) => c.name));
  const placeCols = `${calCols.has('location') ? 'location' : 'NULL AS location'}, ${calCols.has('is_online') ? 'is_online' : 'NULL AS is_online'}, join_url`;
  for (const m of all(`SELECT mailbox, subject, start_utc, attendees_json, organizer_email, cancelled, ical_uid, ${placeCols} FROM calendar_events`)) {
    const box = boxes[m.mailbox];
    if (!box) continue;
    if (!m.start_utc || String(m.start_utc) < CAL_FROM) continue;
    const att = jparse(m.attendees_json, []);
    const addrs = (Array.isArray(att) ? att : [])
      .map((a) => String((a && (a.email || a.address || (a.emailAddress && a.emailAddress.address))) || '').toLowerCase())
      .filter(Boolean);
    if (m.organizer_email) addrs.push(String(m.organizer_email).toLowerCase());
    const zids = new Set();
    for (const a of addrs) {
      if (emailToZoho.has(a)) zids.add(emailToZoho.get(a));
      const pid = byEmail.get(a);
      if (pid && personToZoho.has(pid)) zids.add(personToZoho.get(pid));
    }
    const named = zidsFromSubject(m.subject, idx, zids);
    if (!zids.size && !named.size) continue;
    const key = sameMeeting(m);
    for (const [zid, by] of [...[...zids].map((z) => [z, 'email']), ...[...named].map((z) => [z, 'name'])]) {
      const k = `${zid}|${key}`;
      let rec = meets.get(k);
      if (!rec) { rec = { Zoho_Id: zid, at: String(m.start_utc), cals: new Set(), cancelled: true, by, copies: [] }; meets.set(k, rec); }
      rec.cals.add(box);
      rec.copies.push({ join_url: m.join_url, is_online: m.is_online, location: m.location, subject: m.subject });
      if (!m.cancelled) rec.cancelled = false;
      if (by === 'email') rec.by = 'email';          /* an address is firmer than a subject, as it is in b2b_cal.py */
      /* The earliest copy's start wins so the row's time doesn't jitter with whichever mailbox is read first. */
      if (String(m.start_utc) < rec.at) rec.at = String(m.start_utc);
    }
  }

  const rows = [...meets.values()].map((r) => ({
    Zoho_Id: r.Zoho_Id, at: r.at, cancelled: r.cancelled, cals: [...r.cals].sort().join(','), by: r.by, as_of: asOf,
    ...(PUBLISH_PLACE ? meetingPlace(r.copies) : {}),
  }));
  /* Covered and nothing found: the page needs this to tell "no meetings" from "never checked". */
  const withMeetings = new Set(rows.map((r) => r.Zoho_Id));
  for (const zid of prospects.keys()) {
    if (!withMeetings.has(zid)) rows.push({ Zoho_Id: zid, at: null, cancelled: false, cals: '', by: null, as_of: asOf, ...(PUBLISH_PLACE ? { mode: null, place: null } : {}) });
  }
  rows.sort((a, b) => a.Zoho_Id.localeCompare(b.Zoho_Id) || String(a.at).localeCompare(String(b.at)));
  return { rows, note: `${prospects.size} B2B contacts covered, ${withMeetings.size} with a meeting, ${rows.length} rows` };
}
const CHAT_SOURCES = new Set(['telegram', 'whatsapp']);
const SOURCE_NAME = { telegram: 'Telegram', whatsapp: 'WhatsApp', m365_mail: 'Email', fireflies: 'Call', zoho_activity: 'Zoho', recording: 'Recording', calendar: 'Meeting' };

/* A LinkedIn chat's text, with a line under the first saying whose inbox "Me" is (integration/connectors/linkedin.mjs reads it). */
const liLabeled = (text, ref) => { const a = /^linkedin-dm:([a-z]+)$/.exec(String(ref || '')); return a && /^Chat with:/.test(String(text || '')) && !/\nAccount: /.test(text) ? text.replace(/\n|$/, `\nAccount: ${a[1][0].toUpperCase()}${a[1].slice(1)}$&`) : text; };

function build(db) {
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const people = new Map(all('SELECT p.id, p.display_name, p.role_title, p.relationship, p.seniority, p.zoho_contact_id, p.zoho_lead_id, p.memory_file, o.name AS org, o.domain AS org_domain, o.zoho_account_id FROM people p LEFT JOIN organizations o ON o.id = p.org_id').map((r) => [r.id, r]));
  const isPersonal = (pid) => (people.get(pid) || {}).relationship === 'personal';
  const isSelf = (pid) => (people.get(pid) || {}).relationship === 'self';

  /* A person the bot holds twice (config person_aliases) is read as the record it should have been all along. */
  const parts = new Map();
  for (const r of all('SELECT interaction_id, person_id, role FROM interaction_participants')) {
    if (!parts.has(r.interaction_id)) parts.set(r.interaction_id, []);
    const list = parts.get(r.interaction_id);
    const pid = ali(r.person_id);
    if (pid !== r.person_id && list.some(([p, role]) => p === pid && role === r.role)) continue;
    list.push([pid, r.role]);
  }

  const rows = all(`SELECT i.id, i.source, i.kind, i.channel_ref, i.thread_key, i.direction, i.occurred_at, i.ended_at, i.title, i.category, i.web_link,
      ic.body_text, o.name AS org
    FROM interactions i
    LEFT JOIN interaction_content ic ON ic.interaction_id = i.id
    LEFT JOIN organizations o ON o.id = i.org_id
    WHERE i.duplicate_of IS NULL`);

  /* Chats are judged as a whole: a chat with someone the bot labels personal (family included) and nobody from outside
     the team on the business side is personal, every message in it. Emails, calls and CRM activity are judged one by one. */
  const chatTitle = new Map();
  const chatMembers = new Map();
  for (const r of rows) {
    if (!CHAT_SOURCES.has(r.source)) continue;
    const key = `${r.source}|${r.channel_ref || r.thread_key || ''}`;
    if (r.title && !chatTitle.has(key)) chatTitle.set(key, r.title);
    if (!chatMembers.has(key)) chatMembers.set(key, new Set());
    for (const [pid] of parts.get(r.id) || []) chatMembers.get(key).add(pid);
  }
  const personalChat = new Set();
  for (const [key, members] of chatMembers) {
    const ids = [...members];
    const name = (chatTitle.get(key) || key.split('|')[1] || '').trim().toLowerCase();
    if (EXCLUDE_CHATS.has(name)) { personalChat.add(key); continue; }
    /* Hemang and Mack's own 1:1 chat (Telegram and WhatsApp, both phones, and the export) never leaves the bot
       (Hemang, Dec 8, 2026, D-66). Everything built from it (summaries, commitments, partner notes) follows. */
    if (PRIVATE_CHATS.has(key) || PRIVATE_CHATS.has(key.toLowerCase())) { personalChat.add(key); continue; }
    if (ids.some(isPersonal) && !ids.some((pid) => WORK_RELS.has((people.get(pid) || {}).relationship))) personalChat.add(key);
  }

  const kept = [];
  let dropped = 0;
  for (const r of rows) {
    if (PERSONAL_CATEGORIES.has(r.category)) { dropped += 1; continue; }
    const ps = (parts.get(r.id) || []).filter(([pid]) => people.has(pid));
    if (CHAT_SOURCES.has(r.source)) {
      if (personalChat.has(`${r.source}|${r.channel_ref || r.thread_key || ''}`)) { dropped += 1; continue; }
    } else if (ps.some(([pid]) => isPersonal(pid)) && !ps.some(([pid]) => WORK_RELS.has(people.get(pid).relationship))) { dropped += 1; continue; }
    kept.push({ ...r, ps });
  }
  const keptIds = new Set(kept.map((r) => r.id));

  /* Text the bot read from images and files, and call or chat summaries. Images it marked personal stay out. */
  const att = new Map();
  for (const a of all("SELECT interaction_id, mime, reading_text FROM attachments WHERE read_status = 'done' AND reading_text IS NOT NULL AND trim(reading_text) <> ''")) {
    if (!keptIds.has(a.interaction_id)) continue;
    const t = clean(a.reading_text);
    if (!t || /^personal\b/i.test(t)) continue;
    if (!att.has(a.interaction_id)) att.set(a.interaction_id, []);
    att.get(a.interaction_id).push({ mime: a.mime || '', text: t });
  }
  const summ = new Map();
  for (const e of all('SELECT interaction_id, summary, decisions_json, topics_json, created_at FROM extractions WHERE summary IS NOT NULL ORDER BY created_at')) {
    if (!keptIds.has(e.interaction_id)) continue;
    summ.set(e.interaction_id, { summary: clean(e.summary), decisions: jparse(e.decisions_json, []), topics: jparse(e.topics_json, []) });
  }

  const usedPeople = new Set();
  const items = kept.map((r) => {
    const chatKey = CHAT_SOURCES.has(r.source) ? `${r.source}|${r.channel_ref || r.thread_key || ''}` : null;
    const body = r.source === 'm365_mail' ? stripQuoted(r.body_text) : clean(r.body_text);
    const p = r.ps.filter(([pid]) => !isSelf(pid));
    p.forEach(([pid]) => usedPeople.add(pid));
    /* Who wrote it, from the participants (the bot's direction is relative to the mailbox that received a copy). */
    const sender = (r.ps.find(([, role]) => role === 'from' || role === 'sender') || [])[0];
    if (sender) usedPeople.add(sender);
    const s = summ.get(r.id);
    return {
      id: r.id,
      src: r.source,
      kind: r.kind,
      at: r.occurred_at,
      end: r.ended_at || undefined,
      dir: r.direction || undefined,
      from: sender || undefined,
      chat: chatKey ? (chatTitle.get(chatKey) || r.channel_ref || '') : undefined,
      ck: chatKey ? createHash('sha1').update(chatKey).digest('hex').slice(0, 12) : undefined,
      title: r.source === 'm365_mail' || r.source === 'fireflies' || r.source === 'zoho_activity' ? (r.title || undefined) : undefined,
      org: r.org || undefined,
      cat: r.category || undefined,
      p: p.map(([pid, role]) => [pid, role]),
      text: body || undefined,
      img: att.get(r.id) || undefined,
      sum: s ? s.summary : undefined,
      dec: s && Array.isArray(s.decisions) && s.decisions.length ? s.decisions : undefined,
      link: r.web_link || undefined,
    };
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));

  /* WhatsApp chats carry no title on their messages; the bot keeps their names in wa_chats. Keyed by ck, only for
     chats that are in this feed. */
  const chatNames = {};
  try {
    const waName = new Map(all("SELECT chat_jid, chat_name FROM wa_chats WHERE chat_name IS NOT NULL AND trim(chat_name) <> ''").map((r) => [`whatsapp|${r.chat_jid}`, clean(r.chat_name)]));
    const ckOf = new Map(items.filter((it) => it.src === 'whatsapp' && it.ck).map((it) => [it.ck, it]));
    for (const r of kept) {
      if (r.source !== 'whatsapp') continue;
      const key = `whatsapp|${r.channel_ref || r.thread_key || ''}`;
      const ck = createHash('sha1').update(key).digest('hex').slice(0, 12);
      if (ckOf.has(ck) && waName.has(key) && !chatNames[ck]) chatNames[ck] = waName.get(key);
    }
  } catch { /* an older bot database without wa_chats: names stay unknown */ }

  /* Commitments, partner notes and calendar meetings tied to the people kept. */
  const commitments = all('SELECT id, interaction_id, owner_person_id, counterparty_person_id, text, due_at, status, evidence_quote, business_category, created_at, updated_at, closed_reason FROM commitments')
    .map((c) => ({ ...c, owner_person_id: ali(c.owner_person_id), counterparty_person_id: ali(c.counterparty_person_id) }))
    .filter((c) => (!c.interaction_id || keptIds.has(c.interaction_id)) && !isPersonal(c.owner_person_id) && !isPersonal(c.counterparty_person_id) && (c.owner_person_id || c.counterparty_person_id))
    .map((c) => {
      [c.owner_person_id, c.counterparty_person_id].forEach((pid) => { if (pid && people.has(pid) && !isSelf(pid)) usedPeople.add(pid); });
      return { id: c.id, iid: c.interaction_id || undefined, owner: c.owner_person_id || undefined, who: c.counterparty_person_id || undefined, text: clean(c.text), due: c.due_at || undefined, status: c.status, quote: clean(c.evidence_quote) || undefined, cat: c.business_category || undefined, at: c.created_at, upd: c.updated_at, why_closed: c.closed_reason || undefined };
    });
  const partnerNotes = all('SELECT interaction_id, group_title, status, person_id, partner_name, note_text, confidence, created_at FROM partner_log')
    .map((n) => ({ ...n, person_id: ali(n.person_id) }))
    .filter((n) => (!n.interaction_id || keptIds.has(n.interaction_id)) && !isPersonal(n.person_id) && clean(n.note_text))
    .map((n) => { if (n.person_id && people.has(n.person_id)) usedPeople.add(n.person_id); return { iid: n.interaction_id, group: n.group_title || undefined, status: n.status, pid: n.person_id || undefined, name: n.partner_name || undefined, text: clean(n.note_text), conf: n.confidence ?? undefined, at: n.created_at }; });

  /* Identities (emails, phones, Telegram, WhatsApp names) for the people kept. */
  const ids = new Map();
  for (const r of all('SELECT person_id, kind, value FROM identities')) {
    const pid = ali(r.person_id);
    if (!ids.has(pid)) ids.set(pid, []);
    ids.get(pid).push([r.kind, r.value]);
  }
  const byEmail = new Map();
  for (const [pid, list] of ids) for (const [k, v] of list) if (k === 'email' && v) byEmail.set(String(v).toLowerCase(), pid);

  const meetings = [];
  for (const m of all('SELECT id, mailbox, subject, start_utc, end_utc, attendees_json, organizer_email, cancelled, external FROM calendar_events')) {
    const att = jparse(m.attendees_json, []);
    const emails = (Array.isArray(att) ? att : []).map((a) => String((a && (a.email || a.address || (a.emailAddress && a.emailAddress.address))) || '').toLowerCase()).filter(Boolean);
    const pids = [...new Set([...emails, String(m.organizer_email || '').toLowerCase()].map((e) => byEmail.get(e)).filter(Boolean))];
    if (pids.some(isPersonal) && !pids.some((pid) => WORK_RELS.has((people.get(pid) || {}).relationship))) continue;
    const ext = pids.filter((pid) => !isSelf(pid) && (people.get(pid) || {}).relationship !== 'internal');
    if (!ext.length) continue;
    ext.forEach((pid) => usedPeople.add(pid));
    meetings.push({ id: m.id, box: m.mailbox, title: clean(m.subject) || undefined, at: m.start_utc, end: m.end_utc || undefined, p: ext, cancelled: Boolean(m.cancelled) || undefined, external: Boolean(m.external) || undefined });
  }
  meetings.sort((a, b) => String(b.at).localeCompare(String(a.at)));

  /* People: everyone the team talks to about work (never someone labeled personal), with the bot's memory notes. */
  const readMemory = (rel) => {
    if (!rel) return undefined;
    const path = resolve(dirname(MEM_ROOT), rel);
    if (!path.startsWith(dirname(MEM_ROOT)) || !existsSync(path)) return undefined;
    try { return clean(readFileSync(path, 'utf8')) || undefined; } catch { return undefined; }
  };
  const personList = [...usedPeople].map((pid) => people.get(pid)).filter((p) => p && p.relationship !== 'personal').map((p) => ({
    id: p.id, name: clean(p.display_name), rel: p.relationship, title: clean(p.role_title) || undefined, seniority: p.seniority || undefined,
    org: p.org || undefined, org_domain: p.org_domain || undefined, zoho_id: p.zoho_contact_id || undefined, zoho_lead: p.zoho_lead_id || undefined, zoho_account: p.zoho_account_id || undefined,
    ids: (ids.get(p.id) || []).length ? ids.get(p.id) : undefined, memory: readMemory(p.memory_file),
  }));
  const keepIds = new Set(personList.map((p) => p.id));
  const strip = (pid) => (pid && keepIds.has(pid) ? pid : undefined);
  items.forEach((it) => { it.p = it.p.filter(([pid]) => keepIds.has(pid)); it.from = strip(it.from); });
  commitments.forEach((c) => { c.owner = strip(c.owner); c.who = strip(c.who); });
  partnerNotes.forEach((n) => { n.pid = strip(n.pid); });
  meetings.forEach((m) => { m.p = m.p.filter((pid) => keepIds.has(pid)); });

  /* Concise per-person context for the other tabs: last contact per channel and one short line. */
  const lastBy = new Map();
  const latest = new Map();
  const latestZoho = new Map();
  const counts = new Map();
  for (const it of items) {
    for (const [pid] of it.p) {
      counts.set(pid, (counts.get(pid) || 0) + 1);
      const l = lastBy.get(pid) || {};
      if (!l[it.src]) { l[it.src] = { at: it.at, dir: it.dir }; lastBy.set(pid, l); }
      /* The digest line comes from the newest conversation the CRM doesn't already hold; Zoho notes only as a last resort. */
      if ((it.sum || it.text || (it.img && it.img.length)) && !NOISE_TITLE.test(it.title || '')) {
        if (it.src !== 'zoho_activity' && !latest.has(pid)) latest.set(pid, it);
        else if (it.src === 'zoho_activity' && !latestZoho.has(pid)) latestZoho.set(pid, it);
      }
    }
  }
  const openBy = new Map();
  for (const c of commitments) if (c.status === 'open') [c.owner, c.who].forEach((pid) => { if (pid) openBy.set(pid, (openBy.get(pid) || 0) + 1); });
  const digest = personList.filter((p) => p.zoho_id && p.rel !== 'self').map((p) => {
    const it = latest.get(p.id) || latestZoho.get(p.id);
    const body = it ? gistOf(it.sum ? firstSentence(it.sum) : it.text ? it.text : (it.img[0] || {}).text || '') : '';
    const invite = /^(?:Microsoft Teams meeting|Join Zoom Meeting|You have been invited)/i.test(body);
    const gist = it && it.title && it.src === 'm365_mail' ? (invite ? `Meeting invite: ${gistOf(it.title)}` : `${gistOf(it.title)}: ${body}`) : body;
    const by = it && it.from && people.has(it.from) ? clean(people.get(it.from).display_name) : '';
    const line = it ? `${SOURCE_NAME[it.src] || it.src} ${String(it.at).slice(0, 10)}${by ? `, ${by}` : ''}: ${words(gist, 22)}` : '';
    return { zoho_id: p.zoho_id, pid: p.id, name: p.name, n: counts.get(p.id) || 0, last: lastBy.get(p.id) || {}, open: openBy.get(p.id) || 0, line };
  });

  /* The dashboard's own datasets, built from the same database the rest of this feed reads: they replace scheduled
     tasks that searched these mailboxes and calendars with parallel agents. Metadata only, whitelisted before it
     leaves this process. */
  const boxes = config.cal_mailboxes || CAL_BOXES_DEFAULT;
  const prospects = readProspects(all);
  const cal = buildB2bCal(all, people, byEmail, prospects, boxes);
  cal.rows = normTimes(cal.rows, ['at', 'as_of']);
  const calBad = checkCalRows(cal.rows);
  if (calBad) die(calBad);
  const mail = buildB2bMail(all, people, prospects, boxes);
  mail.rows = normTimes(mail.rows, ['last_in', 'last_out', 'as_of']);
  const mailBad = checkMailRows(mail.rows, mail.weeks);
  if (mailBad) die(mailBad);
  const ff = buildB2bFf(all, people, prospects);
  ff.rows = normTimes(ff.rows, ['at', 'as_of']);
  const ffBad = checkFfRows(ff.rows);
  if (ffBad) die(ffBad);

  const tables = new Set(all("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name));
  const coverage = PUBLISH_COVERAGE ? buildCoverage(all, (t) => tables.has(t)) : [];
  const covBad = checkCoverageRows(coverage);
  if (covBad) die(covBad);

  const nz = buildNonZoho(all);
  const nzBad = checkNonZohoRows(nz.rows);
  if (nzBad) die(nzBad);

  /* A side list, as the inbox is: when it cannot be built the feed still goes out without it, and the log says why. */
  let pend;
  try {
    pend = buildPending(all("SELECT id, payload_json, created_at FROM approvals WHERE action = 'zoho_create' AND state = 'pending' ORDER BY created_at"));
    const pendBad = checkPendingRows(pend.rows);
    if (pendBad) throw new Error(pendBad);
  } catch (err) { pend = { rows: null, note: `not built: ${String((err && err.message) || err).split('\n')[0]}` }; }

  /* After the digest, whose one-line gist is no place for the label. */
  const liRef = new Map(kept.filter((r) => r.source === 'linkedin').map((r) => [r.id, r.channel_ref]));
  items.forEach((it) => { if (it.src === 'linkedin' && it.text) it.text = liLabeled(it.text, liRef.get(it.id)); });

  const bySource = {};
  items.forEach((it) => { bySource[it.src] = (bySource[it.src] || 0) + 1; });
  return {
    b2bCoverage: coverage,
    nonZoho: nz.rows,
    pending: pend.rows,
    feed: { v: 1, built_at: new Date().toISOString(), people: personList, items, commitments, partner_notes: partnerNotes, meetings, chat_names: chatNames, stats: { items: items.length, by_source: bySource, people: personList.length, dropped_personal: dropped } },
    digest,
    b2bCal: cal.rows,
    b2bMail: mail.rows,
    b2bMailWeeks: mail.weeks,
    b2bFf: ff.rows,
    stats: { kept: items.length, dropped, people: personList.length, digest: digest.length, bySource, cal: cal.note, mail: mail.note, ff: ff.note, nz: nz.note, pend: pend.note },
  };
}

/* ---------- cos_pending: what waits for approval in the bot (Hemang, Dec 4, 2026: count them, marked pending) ----------
   Work the team already did that Zoho does not hold yet. Rows are shaped like Zoho Notes rows, so every view that reads
   conversation notes takes them:
     - a conversation note the bot has written: its own words, with the contact it is about (Parent_Id);
     - a new contact from the LinkedIn inbox job: the last message in its Description as a one-message note, with no
       Parent_Id and Pending_New, because the person has no Zoho record and is shown by name only.
   Links, addresses and numbers are taken out. Anything in another shape is left out and counted in the log. */
const PN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PN_FIELDS = new Set(['id', 'Note_Title', 'Note_Content', 'Parent_Id', 'Created_Time', 'Pending', 'Pending_New']);
/* The dashboard jobs' rule for phone numbers (scripts/scrub_rules.mjs in the repo), copied because this script runs alone
   on the laptop: nine digits or more, whichever hyphen is between them; a date's digits and an amount's are facts and stay. */
const PN_FACT = /(?<!\d)(?:(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-.](?:0?[1-9]|[12]\d|3[01])[-.](?:19|20)\d\d)(?!\d)|(?<![\d.])\d{1,9}\.\d\d(?![\d.])/g;
const pnScrub = (s) => String(s || '').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060\ufeff]/g, '')
  .replace(/(?:https?:\/\/|www\.)\S+/gi, '[link]').replace(/\S+@\S+\.\S+/g, '[email]')
  .replace(PN_FACT, (m) => m.replace(/\d/g, (d) => String.fromCharCode(0xE000 + Number(d))))
  .replace(/\+?\(?\d[\d\s().\-\u2010-\u2015\u2212]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? '[number]' : m))
  .replace(/[\uE000-\uE009]/g, (c) => String(c.charCodeAt(0) - 0xE000));
const pnLine = (s) => clean(s).replace(/\s+/g, ' ').trim();
/* one line, scrubbed; a name typed with a mark nobody sees is the name without it */
const pnWords = (s) => pnLine(pnScrub(pnLine(s)));

function buildPending(rows) {
  const out = []; const left = {};
  const skip = (why) => { left[why] = (left[why] || 0) + 1; };
  for (const r of rows) {
    const p = jparse(r.payload_json, null); const d = (p && (p.data || p.fields)) || {};
    if (Number.isNaN(Date.parse(r.created_at))) { skip('no time'); continue; }
    const base = { id: `pending:${r.id}`, Created_Time: r.created_at, Pending: true };
    if (p && p.module === 'Notes') {
      const who = d.Parent_Id && typeof d.Parent_Id === 'object' ? d.Parent_Id.id : d.Parent_Id; const title = pnWords(d.Note_Title);
      if (!/^Conversation note:/.test(title) || !/^\d{6,25}$/.test(String(who || ''))) { skip('not a conversation note'); continue; }
      out.push({ ...base, Note_Title: title, Note_Content: pnScrub(clean(d.Note_Content)), Parent_Id: { id: String(who), name: title.replace(/^Conversation note:\s*/, '') }, Pending_New: false });
      continue;
    }
    if (!p || p.module !== 'Contacts') { skip('neither a note nor a contact'); continue; }
    const m = /^(?:LinkedIn headline: .*?\. )?In (\p{L}{1,40})'s LinkedIn messages\.\s*Last message\s+(\d{1,2}:\d{2}\s?[AP]M|[A-Z][a-z]{2}\s+\d{1,2}(?:,\s*\d{4})?)\s*:\s*(.*)$/u.exec(pnLine(d.Description));
    const said = m && /^([^:]{1,60}):\s+(.+)$/.exec(m[3]); const first = pnWords(d.First_Name); const name = pnWords(`${first} ${pnWords(d.Last_Name)}`);
    const text = said ? pnWords(said[2]).slice(0, 600).trim() : '';
    if (!text || !name) { skip('no message in the inbox shape'); continue; }
    /* a time alone means the Central-time day the bot read it; a day without a year is the latest one not after that */
    const seen = CT_DAY.format(new Date(r.created_at)); let day = seen; let when = ` ${m[2].replace(/\s*([AP]M)$/, ' $1')}`;
    if (!/^\d/.test(m[2])) {
      const [, mon, dd, yy] = /^([A-Z][a-z]{2})\s+(\d{1,2})(?:,\s*(\d{4}))?$/.exec(m[2]); const mm = PN_MONTHS.indexOf(mon) + 1;
      const on = (y) => `${y}-${String(mm).padStart(2, '0')}-${dd.padStart(2, '0')}`;
      day = on(yy || seen.slice(0, 4)); if (!yy && day > seen) day = on(Number(seen.slice(0, 4)) - 1);
      if (!mm || Number.isNaN(Date.parse(day)) || new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) !== day) { skip('date not readable'); continue; }
      when = '';
    }
    const onDay = `${PN_MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`; const sender = pnWords(said[1]); const low = sender.toLowerCase();
    const by = low === 'you' ? m[1] : [name, first, first.split(' ')[0]].some((x) => x && x.toLowerCase() === low) ? name : sender;
    out.push({ ...base, Note_Title: `Conversation note: ${name}`, Note_Content: `${onDay}, ${day.slice(0, 4)}: Exact messages:\n${by} (${onDay}${when ? ',' + when : ''}): "${text}"\nLogged from ${m[1]}'s LinkedIn messages.`, Parent_Id: null, Pending_New: true });
  }
  return { rows: out, note: `${out.length} waiting for approval (${out.filter((r) => r.Pending_New).length} new contacts; left out: ${Object.entries(left).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})` };
}

function checkPendingRows(rows) {
  for (const r of rows) {
    for (const f of Object.keys(r)) if (!PN_FIELDS.has(f)) return `cos_pending: unexpected field ${f}`;
    if (!/^pending:\S+$/.test(r.id) || Number.isNaN(Date.parse(r.Created_Time)) || r.Pending !== true || r.Pending_New !== (r.Parent_Id === null)) return 'cos_pending: a row without its flags';
    if ([r.Note_Title, r.Note_Content].some((x) => pnScrub(x) !== x)) return 'cos_pending: a row still holds a link, an address or a number';
    if (r.Pending_New && !/^[A-Z][a-z]{2} \d{1,2}, \d{4}: Exact messages:\n.+? \([A-Z][a-z]{2} \d{1,2}(?:, \d{1,2}:\d{2} [AP]M)?\): ".+"\nLogged from .+'s LinkedIn messages\.$/.test(r.Note_Content)) return 'cos_pending: a new contact in another shape';
  }
  return '';
}

/* ---------- non_zoho_people: people the team talks to who have no Zoho record (Hemang, Dec 22, 2026) ----------
   For the dashboard bot's builder, so it can work them. Hemang's choices (Dec 22, 2026, D-39 amended): per person,
   name and company; channel and date of the last message each way; how many messages each way; what the bot thinks
   the relationship is; the email domain AND the full email addresses; phone numbers; and the messages themselves
   (subject and text, HTML stripped, the newest NZ_MAX_MSGS per person). Personal and family contacts and teammates are
   included and labeled in `category` (teammate, personal, work or unknown). Still never included, whatever the
   source: Hemang himself as the counterpart, and Hemang and Mack's private chat (D-66) on any channel. Published
   only when cos_feed.config.json has "publish_non_zoho": true; a dry run always builds it and prints counts and three
   masked samples.

   Sources today (LinkedIn only; other channels plug in as more `add()` calls with their own channel name):
     1. the LinkedIn inbox job's "add them?" questions in the bot (approvals keyed linkedin-dm:add:*) that are still
        pending or expired, for people the export file does not already cover. Done ones are now in Zoho; rejected ones
        the team chose to leave out. Each carries which way the last message went and its first 300 characters; its
        time is when the bot asked, which can be a few hours after the message.
     (v: 2, Dec 22, 2026: each row also says why it has no Zoho match: profile_url, unmatched_reason, unmatched_detail,
     zoho_candidates; Hemang wanted the dashboard to show it.)
     2. optional: the JSON the LinkedIn export importer writes (config "non_zoho_json", or --non-zoho-json <path>):
          { "v": 1, "generated_at": ISO, "people": [ { "name", "profile_url"?, "account": "mack"|"shruti",
            "company"?, "emails"?: [..], "email_domain"?, "phones"?: [..], "last_in"?: ISO, "last_out"?: ISO,
            "n_in"?: int, "n_out"?: int, "last_message"?: ISO, "count"?: int, "unmatched_reason"?: code, "unmatched_detail"?: str, "zoho_candidates"?: [ids],
            "messages"?: [ { "at": ISO, "dir": "in"|"out", "subject"?: str, "text": str } ] } ] }
        n_in/n_out/last_in/last_out win; a file with only count/last_message still gives a total.
   Anyone who is a live Zoho Contact or Lead (by name, or by LinkedIn slug through zoho_linkedin_links) is left out, teammates excepted:
   the Zoho sections already carry them. People seen in both inboxes are one row. */
const NZ_MAX_MSGS = 50;
const NZ_TEXT_MAX = 4000;
const NZ_FIELDS = new Set(['key', 'name', 'company', 'category', 'channels', 'accounts', 'last_in', 'last_in_channel', 'last_out', 'last_out_channel', 'n_in', 'n_out', 'n_total', 'relationship', 'email_domain', 'emails', 'phones', 'messages', 'messages_capped', 'profile_url', 'unmatched_reason', 'unmatched_detail', 'zoho_candidates', 'as_of']);
const NZ_MSG_FIELDS = new Set(['at', 'dir', 'channel', 'account', 'subject', 'text']);
const NZ_JSON = opt('--non-zoho-json', config.non_zoho_json || '');
const PUBLISH_NZ = config.publish_non_zoho === true;
const nzNameKey = (s) => String(s || '').split(',')[0].replace(/\([^)]*\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
  .split(' ').filter((w) => !NAME_SUFFIXES.has(w)).join(' ');
/* whose inbox an "add them?" card came from; the card may open with the person's LinkedIn headline */
const nzInbox = (desc) => { const m = /(?:^|\. )In (\p{L}+)'s LinkedIn messages\./u.exec(String(desc || '')); return m ? m[1].toLowerCase() : ''; };
const nzSlug = (u) => { const m = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(String(u || '')); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };
const nzEmail = (v) => { const s = String(v || '').trim().toLowerCase(); return /^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : ''; };
const nzDomain = (v) => { const s = String(v || '').trim().toLowerCase(); const at = s.lastIndexOf('@'); const d = at >= 0 ? s.slice(at + 1) : s; return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : ''; };
const nzPhone = (v) => { const s = String(v || '').replace(/[^\d+]/g, ''); return /^\+?\d{7,15}$/.test(s) ? s : ''; };
const nzText = (v) => clean(String(v || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"))
  .replace(/[ \t]+/g, ' ').slice(0, NZ_TEXT_MAX);
/* Hemang as the counterpart, under any of his names. Never a row (D-66 and Hemang, Dec 22, 2026). */
const NZ_HEMANG = /^hemang\b|\bdwivedi$/;

function buildNonZoho(all) {
  const asOf = isoSec(new Date().toISOString());
  /* Who is in Zoho: live Contacts and Leads by name, and LinkedIn slugs Zoho holds. */
  const zohoNames = new Set();
  for (const r of all("SELECT data_json FROM crm_records WHERE module IN ('Contacts','Leads') AND deleted = 0")) {
    const d = jparse(r.data_json, {});
    const k = nzNameKey(d.Full_Name || [d.First_Name, d.Last_Name].filter(Boolean).join(' '));
    if (k) zohoNames.add(k);
  }
  const zohoSlugs = new Set(all('SELECT slug FROM zoho_linkedin_links WHERE slug IS NOT NULL').map((r) => String(r.slug).toLowerCase()));
  /* Teammates: users, bot colleagues and the team's own names. Labeled, not left out (Hemang, Dec 22, 2026). */
  const named = (Array.isArray(config.team_names) ? config.team_names : []).map(nzNameKey).filter(Boolean);
  if (!named.length) log('cos_feed.config.json has no "team_names": teammates are known only by the bot\'s own lists');
  const team = new Set(named); const firsts = new Set(named.map((n) => n.split(' ')[0]));
  for (const u of all('SELECT name FROM users')) team.add(nzNameKey(u.name));
  const bc = all("SELECT value_json FROM settings WHERE key = 'bot_colleagues'")[0];
  for (const c of jparse(bc && bc.value_json, []) || []) if (c && c.name) team.add(nzNameKey(c.name));
  const isTeam = (k) => team.has(k) || (team.has(k.split(' ')[0]) && firsts.has(k.split(' ')[0]));
  /* What the bot thinks of a person with this name, when exactly one person row has it; and their email and phone. */
  const byName = new Map();
  for (const p of all('SELECT p.id, p.display_name, p.relationship, o.name AS org FROM people p LEFT JOIN organizations o ON o.id = p.org_id WHERE p.zoho_contact_id IS NULL AND p.zoho_lead_id IS NULL')) {
    const k = nzNameKey(p.display_name); if (!k) continue;
    byName.set(k, byName.has(k) ? null : p);
  }
  const ids = new Map();
  for (const r of all("SELECT person_id, kind, value FROM identities WHERE kind IN ('email', 'phone')")) {
    if (!ids.has(r.person_id)) ids.set(r.person_id, { emails: [], phones: [] });
    const v = r.kind === 'email' ? nzEmail(r.value) : nzPhone(r.value);
    const list = ids.get(r.person_id)[r.kind === 'email' ? 'emails' : 'phones'];
    if (v && !list.includes(v)) list.push(v);
  }

  const rows = new Map();
  const nameIdx = new Map();
  const skipped = { in_zoho: 0, hemang: 0, no_name: 0 };
  const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
  function add(src, onlyIfNew = false) {
    const k = nzNameKey(src.name);
    if (!k || !k.includes(' ')) { skipped.no_name += 1; return; }
    if (NZ_HEMANG.test(k)) { skipped.hemang += 1; return; }
    const slug = nzSlug(src.profile_url);
    /* Teammates are labeled rows even when Zoho holds a record for them (Hemang, Dec 22, 2026). */
    if (!isTeam(k) && (zohoNames.has(k) || (slug && zohoSlugs.has(slug)))) { skipped.in_zoho += 1; return; }
    const p = byName.get(k);
    if (p && p.relationship === 'self') { skipped.hemang += 1; return; }
    /* One row per person across both inboxes: by profile slug when known, else by name. */
    const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
    const bySlug = slug ? hash(`in:${slug}`) : '';
    const byNm = hash(`name:${k}`);
    const id = bySlug && rows.has(bySlug) ? bySlug : nameIdx.has(k) ? nameIdx.get(k) : bySlug || byNm;
    if (onlyIfNew && rows.has(id)) {
      const e = rows.get(id);
      if (src.account && !e.accounts.includes(src.account)) e.accounts.push(src.account);
      if (!e.unmatched_reason && src.unmatched_reason) { e.unmatched_reason = src.unmatched_reason; e.unmatched_detail = src.unmatched_detail; }
      return;
    }
    const r = rows.get(id) || { key: id, name: clean(String(src.name).split(',')[0]).replace(/\s+/g, ' ').slice(0, 80), company: '', category: 'unknown', channels: [], accounts: [], last_in: null, last_in_channel: null, last_out: null, last_out_channel: null, n_in: null, n_out: null, n_total: null, relationship: 'unknown', email_domain: '', emails: [], phones: [], messages: [], messages_capped: false, profile_url: '', unmatched_reason: '', unmatched_detail: '', zoho_candidates: [], as_of: asOf };
    if (!r.channels.includes(src.channel)) r.channels.push(src.channel);
    /* Why Zoho had no match: the importer's own reason wins; the bot's question is the fallback. */
    if (!r.profile_url && slug) r.profile_url = `https://www.linkedin.com/in/${encodeURIComponent(slug)}`;
    const code = /^[a-z][a-z0-9_]{0,39}$/.test(String(src.unmatched_reason || '')) ? src.unmatched_reason : '';
    if (code && (!r.unmatched_reason || r.unmatched_reason === 'not_in_zoho_when_seen')) { r.unmatched_reason = code; r.unmatched_detail = clean(src.unmatched_detail || '').replace(/\s+/g, ' ').slice(0, 400); }
    for (const z of Array.isArray(src.zoho_candidates) ? src.zoho_candidates : []) { const id = String(z).trim(); if (/^\d{6,25}$/.test(id) && !r.zoho_candidates.includes(id)) r.zoho_candidates.push(id); }
    if (src.account && !r.accounts.includes(src.account)) r.accounts.push(src.account);
    if (!r.company && src.company) r.company = clean(src.company).replace(/\s+/g, ' ').slice(0, 80);
    if (!r.company && p && p.org) r.company = clean(p.org).slice(0, 80);
    const li = isoSec(src.last_in), lo = isoSec(src.last_out);
    if (li && li !== r.last_in && later(r.last_in, li) === li) { r.last_in = li; r.last_in_channel = src.channel; }
    if (lo && lo !== r.last_out && later(r.last_out, lo) === lo) { r.last_out = lo; r.last_out_channel = src.channel; }
    if (Number.isInteger(src.n_in)) r.n_in = (r.n_in || 0) + src.n_in;
    if (Number.isInteger(src.n_out)) r.n_out = (r.n_out || 0) + src.n_out;
    const tot = Number.isInteger(src.n_in) || Number.isInteger(src.n_out) ? (src.n_in || 0) + (src.n_out || 0) : Number.isInteger(src.count) ? src.count : null;
    if (tot != null) r.n_total = (r.n_total || 0) + tot;
    if (p && p.relationship && r.relationship === 'unknown') r.relationship = p.relationship;
    r.category = isTeam(k) ? 'teammate' : r.relationship === 'personal' ? 'personal' : r.relationship === 'unknown' ? (r.category === 'unknown' ? 'unknown' : r.category) : 'work';
    if (r.category === 'unknown' && src.channel === 'linkedin') r.category = 'work';
    const known = p ? ids.get(p.id) || { emails: [], phones: [] } : { emails: [], phones: [] };
    for (const e of [...(Array.isArray(src.emails) ? src.emails : []), ...known.emails].map(nzEmail).filter(Boolean)) if (!r.emails.includes(e)) r.emails.push(e);
    for (const ph of [...(Array.isArray(src.phones) ? src.phones : []), ...known.phones].map(nzPhone).filter(Boolean)) if (!r.phones.includes(ph)) r.phones.push(ph);
    r.email_domain = r.email_domain || nzDomain(src.email_domain) || (r.emails[0] ? nzDomain(r.emails[0]) : '');
    for (const m of Array.isArray(src.messages) ? src.messages : []) {
      const at = isoSec(m && m.at); const text = nzText(m && m.text);
      if (!at || !text) continue;
      const dir = m.dir === 'out' ? 'out' : 'in';
      if (r.messages.some((x) => x.at === at && x.text === text)) continue;
      r.messages.push({ at, dir, channel: src.channel, account: src.account || '', subject: nzText(m.subject).slice(0, 200), text });
    }
    rows.set(id, r);
    if (!nameIdx.has(k)) nameIdx.set(k, id);
  }

  /* 1. The export importer's file, when there is one. */
  let fromFile = 0;
  if (NZ_JSON) {
    const path = resolve(NZ_JSON);
    if (!existsSync(path)) log(`non_zoho_people: ${path} not found; built from the bot's questions only`);
    else {
      const j = jparse(readFileSync(path, 'utf8'), null);
      for (const p of (j && Array.isArray(j.people) ? j.people : [])) {
        if (!p || typeof p.name !== 'string') continue;
        add({
          channel: 'linkedin', name: p.name, profile_url: p.profile_url, account: p.account, company: p.company,
          email_domain: p.email_domain, emails: p.emails, phones: p.phones, messages: p.messages,
          unmatched_reason: p.unmatched_reason, unmatched_detail: p.unmatched_detail, zoho_candidates: p.zoho_candidates,
          last_in: p.last_in ?? (Number.isInteger(p.n_in) ? null : p.last_message), last_out: p.last_out ?? null,
          n_in: Number.isInteger(p.n_in) ? p.n_in : undefined, n_out: Number.isInteger(p.n_out) ? p.n_out : undefined, count: p.count,
        });
        fromFile += 1;
      }
    }
  }
  /* 2. The inbox job's open "add them?" questions. */
  let fromAsk = 0;
  for (const a of all("SELECT payload_json, created_at, state FROM approvals WHERE idempotency_key LIKE 'linkedin-dm:add:%' AND state IN ('pending', 'expired')")) {
    const d = (jparse(a.payload_json, {}) || {}).data || {};
    const name = [d.First_Name, d.Last_Name].filter(Boolean).join(' ');
    const desc = String(d.Description || '');
    const account = nzInbox(desc);
    const snip = /Last message [^:]*?(?:\d{1,2}:\d{2} [AP]M)?:\s*(.*)$/s.exec(desc);
    const text0 = snip ? snip[1] : '';
    const out = /^You:\s*/.test(text0);
    const at = a.created_at;
    const state = a.state === 'expired' ? 'expired' : 'pending';
    add({ channel: 'linkedin', name, profile_url: d.LinkedIn, account, last_in: out ? null : at, last_out: out ? at : null,
      messages: text0 ? [{ at, dir: out ? 'out' : 'in', text: text0.replace(/^You:\s*/, '') }] : [],
      unmatched_reason: 'not_in_zoho_when_seen', unmatched_detail: `The LinkedIn bot found no Zoho Contact or Lead for this person and asked the team to add them (card ${state})` }, true);
    fromAsk += 1;
  }

  const list = [...rows.values()].map((r) => {
    const msgs = r.messages.sort((a, b) => b.at.localeCompare(a.at));
    return { ...r, messages: msgs.slice(0, NZ_MAX_MSGS), messages_capped: msgs.length > NZ_MAX_MSGS };
  }).sort((a, b) => String(later(b.last_in, b.last_out)).localeCompare(String(later(a.last_in, a.last_out))));
  return { rows: list, note: `${list.length} people (${fromAsk} from open "add them?" questions, ${fromFile} from the export file; left out: ${Object.entries(skipped).map(([k, v]) => `${k} ${v}`).join(', ')})` };
}

/* Only whitelisted fields leave; Hemang never appears as a row; times are second-precision UTC. */
function checkNonZohoRows(rows) {
  for (const r of rows) {
    for (const f of Object.keys(r)) if (!NZ_FIELDS.has(f)) return `non_zoho_people: unexpected field ${f}`;
    if (NZ_HEMANG.test(nzNameKey(r.name))) return 'non_zoho_people: a row for Hemang';
    if (!['teammate', 'personal', 'work', 'unknown'].includes(r.category)) return `non_zoho_people: bad category ${r.category}`;
    for (const f of ['last_in', 'last_out', 'as_of']) if (r[f] != null && !ISO_SEC.test(r[f])) return `non_zoho_people: ${f} is not second-precision UTC`;
    for (const f of ['n_in', 'n_out', 'n_total']) if (r[f] != null && !(Number.isInteger(r[f]) && r[f] >= 0)) return `non_zoho_people: ${f} is not a count`;
    if (r.profile_url && !/^https:\/\/www\.linkedin\.com\/in\/[^/?#\s]+$/.test(r.profile_url)) return 'non_zoho_people: profile_url is not a LinkedIn profile link';
    if (r.unmatched_reason && !/^[a-z][a-z0-9_]{0,39}$/.test(r.unmatched_reason)) return 'non_zoho_people: bad unmatched_reason';
    if (typeof r.unmatched_detail !== 'string' || r.unmatched_detail.length > 400) return 'non_zoho_people: bad unmatched_detail';
    if (!Array.isArray(r.zoho_candidates) || r.zoho_candidates.some((z) => !/^\d{6,25}$/.test(z))) return 'non_zoho_people: bad zoho_candidates';
    if (!Array.isArray(r.messages) || r.messages.length > NZ_MAX_MSGS) return 'non_zoho_people: messages over the cap';
    for (const m of r.messages) {
      for (const f of Object.keys(m)) if (!NZ_MSG_FIELDS.has(f)) return `non_zoho_people: unexpected message field ${f}`;
      if (!ISO_SEC.test(m.at)) return 'non_zoho_people: message time is not second-precision UTC';
      if (/<[a-z][^>]*>/i.test(m.text)) return 'non_zoho_people: message text still carries HTML';
    }
  }
  return '';
}

/* ---------- inbox: finance and e-signature mail (Hemang, Dec 11, 2026) ----------
   The bot files invoices, payment notices, tax mail and e-signature notices as automated, and the feed above leaves
   automated mail out. This picks them back up for the dashboard's hourly ops job, which turns them into Devjet's
   to-do list and the legal team's documents to review. Pay is never included: payroll services and anything about
   salaries, payslips or contractor pay stays in the bot. */
const INBOX_FIN = /(^|\.)(intuit\.com|quickbooks\.com|zohobooks\.com|zohoinvoice\.com|zohoexpense\.com|avalara\.com|stripe\.com|paypal\.com|squareup\.com|square\.com|bill\.com|melio\.com|brex\.com|ramp\.com|mercury\.com|chase\.com|bankofamerica\.com|wellsfargo\.com|americanexpress\.com|aexp\.com|capitalone\.com|citi\.com|usbank\.com|irs\.gov|comptroller\.texas\.gov|cpa\.texas\.gov|sos\.texas\.gov)$/i;
const INBOX_SIGN = /(^|\.)(zohosign\.com|boldsign\.com|docusign\.net|docusign\.com|echosign\.com|adobesign\.com|hellosign\.com|dropboxsign\.com|pandadoc\.com|signnow\.com|signwell\.com|yousign\.com|odoo\.com)$/i;
const INBOX_SUBJECT = /\binvoice|\bbill(?:ing|ed)?\b|\bpayment|\bpaid\b|\breceipt|\bstatement (?:is )?(?:ready|available)|\bpast due|\boverdue|\bremittance|\brefund|\bcharged?\b|\bsubscription|\brenewal|\btax(?:es)?\b|\b1099\b|\bw-?9\b|\bsignature|\bsigned\b|\bsign (?:this|now|here|the)\b|\bplease sign|\be-?sign|\benvelope|\bdemande de signature|^completed:|\bdeclined\b|\bvoided\b|\bagreement|\bcontract|\bpurchase order|\bquote\b|\bestimate\b/i;
const INBOX_PAY = /(^|\.)(zohopayroll\.com|gusto\.com|adp\.com|paychex\.com|paylocity\.com|rippling\.com|deel\.com|remote\.com|justworks\.com|trinet\.com|onpay\.com|wagepoint\.com|oysterhr\.com|multiplier\.com)$/i;
const INBOX_PAY_WORDS = /\b(payroll|payslip|pay ?stub|pay ?check|salar(?:y|ies)|wages?|pay run|direct deposit|contractor pay(?:ment)?s?|bonus)\b/i;
const INBOX_NOISE = /\b(sign[- ]?in|log[- ]?in|verification code|one[- ]time (?:code|password)|otp\b|password|security alert|new device|unusual activity|webinar|register now|last chance|join us|seats? filling|introducing|has landed|tell us how we did|upgrade to|wallet credits|now includes|newsletter|planning a trip|let us quote|this week in|worse than|are you aware)\b/i;
/* Recruiting and staffing mail that says "contract" in the job sense, from anyone who is not a billing or signing service. */
const INBOX_JOBS = /\b(consultants?|professionals?|engagements?|candidates?|resumes?|hiring|jobs?|opportunit(?:y|ies)|positions?|requirements?|bench|submission|staffing|talent|recruit(?:ing|ers?)?|c2c|w2)\b/i;
/* Jira mails are read from Jira itself; meal and ride receipts are personal spending, not company bills. */
const INBOX_SKIP = /(^|\.)(atlassian\.net|atlassian\.com|toasttab\.com|doordash\.com|ubereats\.com|uber\.com|lyft\.com|grubhub\.com|opentable\.com|starbucks\.com|instacart\.com|blogicsystems\.com)$/i;
const INBOX_TEXT_MAX = 8000;
const INBOX_ATT_MAX = 20000;

function buildInbox(db) {
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const since = new Date(Date.now() - INBOX_DAYS * 86400000).toISOString();
  const rows = all(`SELECT i.id, i.occurred_at, i.title, ic.body_text, ic.raw_json FROM interactions i
    LEFT JOIN interaction_content ic ON ic.interaction_id = i.id
    WHERE i.source = 'm365_mail' AND i.category = 'automated' AND i.duplicate_of IS NULL AND i.occurred_at >= ?`, since);
  const out = [];
  const seen = new Set();
  let pay = 0;
  for (const r of rows) {
    const raw = jparse(r.raw_json, {});
    const f = raw && raw.from;
    const addr = String((f && typeof f === 'object' ? ((f.emailAddress && f.emailAddress.address) || f.address) : f) || '').trim().toLowerCase();
    const name = clean((f && typeof f === 'object' ? ((f.emailAddress && f.emailAddress.name) || f.name) : '') || '');
    const dom = addr.includes('@') ? addr.split('@').pop() : '';
    const subject = clean(r.title || '');
    const body = stripQuoted(r.body_text || '');
    if (!subject && !body) continue;
    if (NOISE_TITLE.test(subject)) continue;
    if (INBOX_PAY.test(dom) || INBOX_PAY_WORDS.test(subject) || INBOX_PAY_WORDS.test(body.slice(0, 1500))) { pay += 1; continue; }
    if (INBOX_SKIP.test(dom)) continue;
    const fromSender = INBOX_FIN.test(dom) || INBOX_SIGN.test(dom);
    if (!fromSender && (!INBOX_SUBJECT.test(subject) || INBOX_JOBS.test(subject))) continue;
    if (INBOX_NOISE.test(subject)) continue;
    /* One copy per message, however many team mailboxes received it. */
    const key = raw.internetMessageId || `${dom}|${subject}|${String(r.occurred_at).slice(0, 16)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: r.id,
      at: isoSec(r.occurred_at) || r.occurred_at,
      box: String(raw.mailbox || '').toLowerCase() || undefined,
      from: name || undefined,
      dom: dom || undefined,
      kind: INBOX_SIGN.test(dom) ? 'esign' : INBOX_FIN.test(dom) ? 'finance' : 'subject',
      subject: subject.slice(0, 240) || undefined,
      text: body.slice(0, INBOX_TEXT_MAX) || undefined,
    });
  }
  const byId = new Map(out.map((m) => [m.id, m]));
  if (byId.size) {
    for (const a of all("SELECT interaction_id, mime, original_name, reading_text FROM attachments WHERE read_status = 'done' AND reading_text IS NOT NULL AND trim(reading_text) <> ''")) {
      const m = byId.get(a.interaction_id);
      if (!m) continue;
      const t = clean(a.reading_text);
      if (!t || /^personal\b/i.test(t) || INBOX_PAY_WORDS.test(t.slice(0, 600))) continue;
      (m.att = m.att || []).push({ mime: a.mime || '', name: clean(a.original_name || '') || undefined, text: t.slice(0, INBOX_ATT_MAX) });
    }
  }
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { rows: out, note: `${out.length} finance and e-signature mails over ${INBOX_DAYS} days (${out.filter((m) => m.kind === 'esign').length} e-signature, ${out.filter((m) => m.att).length} with attachment text), ${pay} pay mails left out` };
}

/* ---------- seal (same envelope as scripts/seal.mjs) ---------- */
function seal(payload) {
  const pub = createPublicKey(readFileSync(KEY_PATH, 'utf8'));
  const dataKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  const key = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey);
  return JSON.stringify({ v: 1, alg: 'RSA-OAEP-256+A256GCM', key: key.toString('base64'), iv: iv.toString('base64'), data: body.toString('base64') });
}

/* ---------- publish ---------- */
const run = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true });
/* One orphan branch, one file, one commit, force-pushed: the branch holds nothing but what this run wrote. */
function pushBranch(branch, name, body, message) {
  const work = mkdtempSync(join(tmpdir(), 'cos-feed-'));
  try {
    const git = (...a) => run('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', ...a], work);
    git('init', '-q', '-b', branch);
    writeFileSync(join(work, name), body);
    git('add', name);
    git('-c', 'user.name=CoS feed', '-c', 'user.email=cos-feed@users.noreply.github.com', 'commit', '-q', '-m', message);
    git('push', '-q', '-f', `https://github.com/${REPO}.git`, `${branch}:${branch}`);
    log(`pushed ${branch}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function push(sealedPath, ffText) {
  pushBranch(BRANCH, 'cos.sealed.json', readFileSync(sealedPath),
    'cos.sealed.json: Chief of Staff feed, sealed for the locked public site');
  /* ff.js is the only source of b2b_ff on the public site once the dashboard's own task stops building it, so a run
     that found no calls leaves the branch as it stands rather than publishing an empty list over real rows. */
  if (ffText) {
    pushBranch(FF_BRANCH, 'ff.js', ffText,
      'ff.js: b2b_ff from the Chief of Staff feed (contact ids, times, minutes and flags only)');
  } else {
    log(PUBLISH_FF ? `no b2b_ff rows this run; ${FF_BRANCH} left as it stands`
      : `b2b_ff built but not published; the dashboard's Fireflies task owns ${FF_BRANCH}`);
  }
  run('gh', ['workflow', 'run', 'refresh.yml', '--ref', 'main', '-R', REPO]);
  log('dispatched refresh.yml');
}

/* The plaintext file for ff-snapshot, in the shape scripts/b2b_ff.py jsfile wrote (window.__FF__, dataset b2b_ff).
   checkFfRows has already refused anything that isn't an id, time, number or flag. */
const ffJsText = (rows) => PUBLISH_FF && rows.length
  ? 'window.__FF__ = ' + JSON.stringify({ generated_at: new Date().toISOString(), datasets: { b2b_ff: rows } }) + ';\n'
  : '';

/* ---------- main ---------- */
takeLock();
const t0 = Date.now();
const db = openDb();
let built;
let inbox = null;
try {
  built = build(db);
  /* The inbox is a side output: if it fails, the feed still goes out and the log says why. */
  try { inbox = buildInbox(db); } catch (err) { log(`inbox not built: ${String(err && err.message || err).split('\n')[0]}`); }
} finally { db.close(); }
const lazy = gzipSync(Buffer.from(JSON.stringify(built.feed), 'utf8'), { level: 9 });
/* The content hash leaves the build time out, so an hour with no new messages pushes nothing. */
/* b2b_cal rows carry a fresh as_of each run, so they are left out of the change hash; otherwise every hour would
   look different and push a file whose conversations hadn't changed. */
const calForHash = built.b2bCal.map(({ as_of, ...rest }) => rest);
const mailForHash = built.b2bMail.map(({ as_of, ...rest }) => rest);
const hash = createHash('sha256').update(JSON.stringify({ ...built.feed, built_at: null })).update(JSON.stringify(built.digest))
  .update(JSON.stringify(calForHash)).update(JSON.stringify(mailForHash)).update(JSON.stringify(built.b2bMailWeeks))
  .update(JSON.stringify(PUBLISH_FF ? built.b2bFf.map(({ as_of, ...rest }) => rest) : []))
  .update(JSON.stringify(PUBLISH_COVERAGE ? built.b2bCoverage : []))
  .update(JSON.stringify(PUBLISH_NZ ? built.nonZoho.map(({ as_of, ...rest }) => rest) : []))
  .update(JSON.stringify(PUBLISH_PENDING ? built.pending : [])).digest('hex');
log(`built in ${Date.now() - t0} ms: ${built.stats.kept} items (${Object.entries(built.stats.bySource).map(([k, v]) => `${k} ${v}`).join(', ')}), ${built.stats.people} people, ${built.stats.digest} linked to Zoho, ${built.stats.dropped} left out as personal; feed ${(lazy.length / 1048576).toFixed(1)} MB gzipped; b2b_cal ${built.stats.cal}; b2b_mail ${built.stats.mail}; b2b_ff ${built.stats.ff}${ALIASES.size ? `; ${ALIASES.size} person alias${ALIASES.size === 1 ? '' : 'es'} applied` : ''}${inbox ? `; inbox ${inbox.note}` : ''}; non_zoho_people ${built.stats.nz}${PUBLISH_NZ ? '' : ' (not published: publish_non_zoho is off)'}; cos_pending ${built.stats.pend}${PUBLISH_PENDING ? '' : ' (not published: publish_pending is off)'}`);
const state = existsSync(STATE_PATH) ? jparse(readFileSync(STATE_PATH, 'utf8'), {}) : {};
const saveState = (patch) => { Object.assign(state, patch); writeFileSync(STATE_PATH, JSON.stringify(state)); };
const sealedPath = join(OUT_DIR, 'cos.sealed.json');
const sealedText = seal({
  sealed_at: new Date().toISOString(),
  datasets: {
    cos_digest: built.digest, b2b_cal: built.b2bCal, b2b_mail: built.b2bMail, b2b_mail_weeks: built.b2bMailWeeks,
    ...(PUBLISH_FF ? { b2b_ff: built.b2bFf } : {}),
    ...(PUBLISH_COVERAGE ? { b2b_coverage: built.b2bCoverage } : {}),
    ...(PUBLISH_NZ ? { non_zoho_people: { v: 2, max_messages: NZ_MAX_MSGS, rows: built.nonZoho } } : {}),
    ...(PUBLISH_PENDING && built.pending ? { cos_pending: built.pending } : {}),
  },
  lazy: { cos_feed: lazy.toString('base64') },
});
if (sealedText.length > MAX_SEALED_BYTES) die(`sealed file is ${(sealedText.length / 1048576).toFixed(1)} MB, over the ${MAX_SEALED_BYTES / 1048576} MB limit`);
writeFileSync(sealedPath, sealedText);
const ffText = ffJsText(built.b2bFf);
/* The inbox's own change hash: a new invoice pushes the inbox without the feed having changed, and the reverse. */
const inboxHash = inbox ? createHash('sha256').update(JSON.stringify(inbox.rows)).digest('hex') : null;
const inboxPath = join(OUT_DIR, 'inbox.sealed.json');
if (inbox) writeFileSync(inboxPath, seal({ sealed_at: new Date().toISOString(), datasets: { inbox_mail: inbox.rows } }));
if (DRY) {
  writeFileSync(join(OUT_DIR, 'cos_feed.json.gz'), lazy);
  writeFileSync(join(OUT_DIR, 'cos_digest.json'), JSON.stringify(built.digest));
  writeFileSync(join(OUT_DIR, 'b2b_cal.json'), JSON.stringify(built.b2bCal));
  writeFileSync(join(OUT_DIR, 'b2b_mail.json'), JSON.stringify(built.b2bMail));
  writeFileSync(join(OUT_DIR, 'b2b_mail_weeks.json'), JSON.stringify(built.b2bMailWeeks));
  writeFileSync(join(OUT_DIR, 'b2b_ff.json'), JSON.stringify(built.b2bFf));
  writeFileSync(join(OUT_DIR, 'b2b_coverage.json'), JSON.stringify(built.b2bCoverage));
  writeFileSync(join(OUT_DIR, 'non_zoho_people.json'), JSON.stringify(built.nonZoho));
  writeFileSync(join(OUT_DIR, 'cos_pending.json'), JSON.stringify(built.pending));
  {
    const mask = (n) => String(n).split(' ').map((w) => (w ? w[0] + '*'.repeat(Math.max(0, w.length - 1)) : w)).join(' ');
    const c = (f) => built.nonZoho.filter((r) => Array.isArray(r[f]) ? r[f].length : r[f] != null && r[f] !== '').length;
    const cats = {}; built.nonZoho.forEach((r) => { cats[r.category] = (cats[r.category] || 0) + 1; });
    log(`non_zoho_people dry run: ${built.nonZoho.length} rows ${JSON.stringify(cats)}; with counts ${c('n_total')}, last inbound ${c('last_in')}, last outbound ${c('last_out')}, company ${c('company')}, emails ${c('emails')}, phones ${c('phones')}, messages ${c('messages')} (${built.nonZoho.reduce((s, r) => s + r.messages.length, 0)} total), relationship known ${built.nonZoho.filter((r) => r.relationship !== 'unknown').length}`);
    for (const r of built.nonZoho.slice(0, 3)) log(`  sample: ${JSON.stringify({ ...r, key: '…', name: mask(r.name), company: r.company ? mask(r.company) : '', emails: r.emails.map(() => '***@***'), email_domain: r.email_domain ? '***' : '', phones: r.phones.map(() => '***'), profile_url: r.profile_url ? 'https://www.linkedin.com/in/***' : '', unmatched_detail: r.unmatched_detail.replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, '*** ***'), messages: r.messages.map((m) => ({ ...m, subject: m.subject ? '***' : '', text: `[${m.text.length} chars]` })) })}`);
  }
  writeFileSync(join(OUT_DIR, 'ff.js'), ffText);
  if (inbox) writeFileSync(join(OUT_DIR, 'inbox.json'), JSON.stringify(inbox.rows));
  log('dry run: wrote out/cos.sealed.json, out/inbox.sealed.json, out/cos_feed.json.gz, the dataset files, out/inbox.json and out/ff.js; nothing pushed');
  process.exit(0);
}
if (!PUSH) { log('built; pass --push to publish'); process.exit(0); }
if (state.hash === hash && state.pushed_at) log(`unchanged since ${state.pushed_at}; nothing pushed`);
else {
  try {
    push(sealedPath, ffText);
    saveState({ hash, pushed_at: new Date().toISOString() });
  } catch (err) {
    die(`publish failed: ${String(err.stderr || err.message || err).trim().split('\n').slice(-3).join(' | ')}`);
  }
}
/* The ops job reads the inbox on its own schedule, so nothing is dispatched for it. A failed inbox push is retried
   next hour and never stops the feed. */
if (inbox) {
  if (state.inbox_hash === inboxHash && state.inbox_pushed_at) log(`inbox unchanged since ${state.inbox_pushed_at}`);
  else {
    try {
      pushBranch(INBOX_BRANCH, 'inbox.sealed.json', readFileSync(inboxPath), 'inbox.sealed.json: finance and e-signature mail for the ops job, sealed');
      saveState({ inbox_hash: inboxHash, inbox_pushed_at: new Date().toISOString() });
    } catch (err) {
      log(`ERROR inbox push failed: ${String(err.stderr || err.message || err).trim().split('\n').slice(-3).join(' | ')}`);
    }
  }
}

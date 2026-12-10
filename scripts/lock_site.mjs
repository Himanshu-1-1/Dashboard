#!/usr/bin/env node
// Locks the published dashboard data behind the shared passcode (GitHub Actions secret DASH_PASSCODE).
//
//   DASH_PASSCODE=... node scripts/lock_site.mjs site
//
// With DASH_USERS (a JSON object, name -> that person's own password) each person unlocks with their own password,
// which also tells the page who they are; DASH_PASSCODE then stays as the master key nobody types.
//
// Reads site/data.js and, when present, site/boxbyte.js, site/courier.js, site/research.js, site/mail.js, site/cal.js, site/ff.js,
// site/linksync.js and site/p3.js (each sets one window.__NAME__ = {...}), plus any site/*.sealed.json written by scripts/seal.mjs (opened with the MAIL_KEY
// secret, the RSA private key, and served to the page as window.__SEALED__.datasets), gzips them together and encrypts the result with
// AES-256-GCM under a key derived from the passcode (PBKDF2-SHA256), deletes the readable files and removes their <script> tags from
// site/index.html. The page decrypts in the browser after the passcode is entered.
//
// What it writes (format 2, Dec 10, 2026):
//   data.lock.json            a small header: the key derivation, a short `check` that proves a password before anything
//                             large is downloaded, the per-person entries, and `core`, which names the data file.
//   data.<hash>.bin           the data: AES-256-GCM over the gzip of the bundle's JSON, raw bytes, no base64.
//   <name>.<hash>.bin         each `lazy` part of a sealed file (name -> base64 gzip of JSON, for example the Chief of
//                             Staff feed), encrypted the same way, listed in the bundle as window.__LAZY__ and fetched
//                             by the page only when something asks for it (CC_LAZY). The feed is cut by month into
//                             <name>-<YYYY-MM>.<hash>.bin files plus a head (SPLIT below).
// A part's IV is derived from its content (HMAC under the data key), so the same content gives the same bytes and
// the same file name on every build: the page keeps each part in the browser's cache by name and downloads it again
// only when it has changed. Different content gives a different IV, so an IV is never used for two messages.
// Node standard library only.
import { constants, createCipheriv, createDecipheriv, createHash, createHmac, createPrivateKey, pbkdf2Sync, privateDecrypt, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { KDF } from './lock_kdf.mjs';
import { deriveAll, rowsOf } from './feed_derive.mjs';

export { KDF };

/* Datasets sealed as one file per run and joined here by row key (see the append note below). */
const APPEND = new Set(['ff_summaries']);
const FILES = ['data.js', 'boxbyte.js', 'courier.js', 'research.js', 'mail.js', 'cal.js', 'ff.js', 'linksync.js', 'p3.js'];
const MIN_LENGTH = 16;
/* Per-person logins (Hemang, Dec 9, 2026). DASH_USERS is a JSON object, name -> that person's own password. Each
   person's password wraps the data key, so typing it both unlocks the data and says who they are. Everyone uses one
   salt, so the page derives once and tries each entry. The page opens every CRM owner filter on the person's first
   name when it is one of that filter's owners. `auth` is what the Ask Claude backend checks: an HMAC of the name
   under a key only the build and the backend hold, so nobody can make another person's. */
const USER_SALT = 'campaign-command-center|Himanshu-1-1/Dashboard|users|v1';
const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;

const fail = (msg) => {
  console.error('::error::' + msg);
  process.exit(1);
};

const dir = process.argv[2];
if (!dir) fail('usage: node scripts/lock_site.mjs <site dir>');
const passcode = process.env.DASH_PASSCODE || '';
if (!passcode) fail('DASH_PASSCODE is not set. Add it as a GitHub Actions secret; the site is not published without it.');
if ([...passcode].length < MIN_LENGTH) fail(`DASH_PASSCODE must be at least ${MIN_LENGTH} characters.`);

let users = null;
if ((process.env.DASH_USERS || '').trim()) {
  let parsed;
  try { parsed = JSON.parse(process.env.DASH_USERS); } catch (err) { fail('DASH_USERS is not valid JSON. It must look like {"Mack":"<password>","Shruti":"<password>"}.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('DASH_USERS must be a JSON object of name -> password.');
  users = Object.entries(parsed).map(([name, pw]) => ({ name: String(name).trim(), pw }));
  if (!users.length || users.length > 20) fail('DASH_USERS needs between 1 and 20 people.');
  const seenNames = new Set();
  const seenPw = new Set();
  users.forEach((u) => {
    if (!NAME_RE.test(u.name)) fail('DASH_USERS has a name that is not letters and spaces (40 characters at most).');
    if (u.name.toLowerCase() === 'team') fail('DASH_USERS cannot name a person Team: that name is the shared login.');
    if (typeof u.pw !== 'string' || [...u.pw].length < MIN_LENGTH) fail(`The password for ${u.name} in DASH_USERS must be at least ${MIN_LENGTH} characters.`);
    if (seenNames.has(u.name.toLowerCase())) fail(`DASH_USERS lists ${u.name} twice.`);
    if (seenPw.has(u.pw)) fail('Two people in DASH_USERS have the same password. Each person needs their own.');
    if (u.pw === passcode) fail(`The password for ${u.name} in DASH_USERS is the same as DASH_PASSCODE. It must be different.`);
    seenNames.add(u.name.toLowerCase());
    seenPw.add(u.pw);
  });
}

const bundle = {};
let lazyParts = {};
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
if (sealedFiles.length) {
  const pem = process.env.MAIL_KEY || '';
  if (!pem) {
    console.log(`::warning::MAIL_KEY is not set, so ${sealedFiles.join(', ')} can't be opened; the site goes out without them.`);
  } else {
    let privateKey;
    try {
      privateKey = createPrivateKey(pem);
    } catch (err) {
      fail(`MAIL_KEY is not a valid private key: ${err.message}`);
    }
    const sealed = {};
    const lazy = {};
    const appendParts = {};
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
    /* Small lists worked out from the Chief of Staff feed (scripts/feed_derive.mjs): who is on the team calendars and who
       wrote last, for every Zoho Contact and for people not in Zoho, so no page has to download the feed to know. */
    if (lazy.cos_feed && !sealed.cal_all && !sealed.touch_all) {
      try {
        const feedObj = JSON.parse(gunzipSync(lazy.cos_feed).toString('utf8'));
        const zoho = (bundle.__DASH_DATA__ && bundle.__DASH_DATA__.datasets) || {};
        const contacts = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].flatMap((id) => rowsOf(zoho[id]));
        const d = deriveAll(feedObj, contacts, Date.now());
        sealed.cal_all = d.cal_all;
        sealed.touch_all = d.touch_all;
        console.log(`Worked out from the feed: ${d.cal_all.length} calendar meetings and ${d.touch_all.length} people with recent contact (${contacts.length} Zoho contacts; matched by ${JSON.stringify(d.matched)}).`);
      } catch (err) {
        console.log(`::warning::the calendar and last-contact lists could not be worked out from the feed (${err.message}); the site goes out without them.`);
      }
    }
    if (buildSources.length && !sealed.build_sources) sealed.build_sources = buildSources;
    if (Object.keys(sealed).length) bundle.__SEALED__ = { datasets: sealed };
    lazyParts = lazy;
  }
}

const key = pbkdf2Sync(Buffer.from(passcode, 'utf8'), Buffer.from(KDF.salt, 'utf8'), KDF.iterations, 32, 'sha256');
/* One encrypted part: gzip bytes in, raw ciphertext and tag out, named by its own hash. */
const lockPart = (name, gz) => {
  const piv = createHmac('sha256', key).update('cc-part-iv-v2|' + name + '|').update(gz).digest().subarray(0, 12);
  const c = createCipheriv('aes-256-gcm', key, piv);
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
const core = lockPart('data', gzipSync(plain, { level: 9 }));
const civ = randomBytes(12);
const cc = createCipheriv('aes-256-gcm', key, civ);
const lockFile = {
  v: 2, kdf: KDF.name, iterations: KDF.iterations, salt: Buffer.from(KDF.salt, 'utf8').toString('base64'),
  /* A few bytes under the data key: the page opens them to tell a wrong password from a failed download. */
  check: { iv: civ.toString('base64'), data: Buffer.concat([cc.update('cc-lock-check-v2', 'utf8'), cc.final(), cc.getAuthTag()]).toString('base64') },
  core: { ...core, enc: 'gzip-json' },
  built_at: new Date().toISOString(),
};
if (users) {
  const authKey = createHmac('sha256', Buffer.from(passcode, 'utf8')).update('cc-ask-auth-v1').digest();
  lockFile.user_salt = Buffer.from(USER_SALT, 'utf8').toString('base64');
  lockFile.users = users.map((u) => {
    const kek = pbkdf2Sync(Buffer.from(u.pw, 'utf8'), Buffer.from(USER_SALT, 'utf8'), KDF.iterations, 32, 'sha256');
    const uiv = randomBytes(12);
    const uc = createCipheriv('aes-256-gcm', kek, uiv);
    const payload = JSON.stringify({
      name: u.name, key: key.toString('base64'),
      auth: createHmac('sha256', authKey).update(u.name).digest('base64'),
    });
    return { iv: uiv.toString('base64'), data: Buffer.concat([uc.update(payload, 'utf8'), uc.final(), uc.getAuthTag()]).toString('base64') };
  }).sort((x, y) => x.data.localeCompare(y.data));
  console.log(`Per-person logins: ${users.length} people.`);
}
writeFileSync(join(dir, 'data.lock.json'), JSON.stringify(lockFile));

for (const name of [...FILES, ...sealedFiles]) rmSync(join(dir, name), { force: true });
const indexPath = join(dir, 'index.html');
const html = readFileSync(indexPath, 'utf8');
const stripped = html.replace(/^[ \t]*<script src="(?:data|boxbyte|courier|research|mail|cal|ff|linksync|p3)\.js"><\/script>\r?\n/gm, '');
writeFileSync(indexPath, stripped);
const left = FILES.filter((f) => stripped.includes(`src="${f}"`));
if (left.length) fail('index.html still loads ' + left.join(', '));
console.log(`Locked ${Object.keys(bundle).join(', ')} into ${core.file} (${plain.length} bytes of JSON, ${core.bytes} sent).`);

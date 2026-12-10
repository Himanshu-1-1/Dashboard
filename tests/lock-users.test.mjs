/* Per-person logins in scripts/lock_site.mjs, on a synthetic site folder only. Opens the lock the way the page does. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as wc } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'lock_site.mjs');
const MASTER = 'synthetic-master-passcode-1';
const USERS = { Ann: 'annpw-aaaaa-bbbbb', 'Bo Lee': 'bolee-ccccc-ddddd' };
const b64 = (s) => Uint8Array.from(Buffer.from(s, 'base64'));

const lock = (env) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1,2,3]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const run = spawnSync(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, DASH_PASSCODE: MASTER, ...env }, encoding: 'utf8' });
  const file = join(dir, 'data.lock.json');
  const l = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (l) Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  return { run, lock: l, dir };
};
const derive = async (pass, salt, iterations) => {
  const base = await wc.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(salt), iterations }, base, 256));
};
const aes = (raw) => wc.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
const openUser = async (pass, l) => {
  const kek = await aes(await derive(pass, l.user_salt, l.iterations));
  for (const u of l.users) {
    try { return JSON.parse(new TextDecoder().decode(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(u.iv) }, kek, b64(u.data)))); } catch (err) { /* not theirs */ }
  }
  return null;
};
/* As the page does: the short check first, then the data file the header names (gzip of JSON, raw bytes). */
const openData = async (raw, l) => {
  const key = await aes(raw);
  await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(l.check.iv) }, key, b64(l.check.data));
  const body = readFileSync(join(l.dir, l.core.file));
  return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(l.core.iv) }, key, body))).toString('utf8'));
};

test('each person opens the data with their own password and is named by it', async () => {
  const { run, lock: l } = lock({ DASH_USERS: JSON.stringify(USERS) });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(l.users.length, 2);
  assert.ok(!JSON.stringify(l).includes('Ann') && !JSON.stringify(l).includes('Bo Lee'), 'no name in plaintext');
  const ann = await openUser(USERS.Ann, l);
  const bo = await openUser(USERS['Bo Lee'], l);
  assert.equal(ann.name, 'Ann');
  assert.equal(bo.name, 'Bo Lee');
  assert.notEqual(ann.auth, bo.auth);
  assert.deepEqual((await openData(b64(ann.key), l)).__DASH_DATA__.datasets.x, [1, 2, 3]);
  assert.equal(await openUser('wrong-password-wrong', l), null);
  assert.equal(await openUser(MASTER, l), null, 'the master passcode is nobody');
  assert.deepEqual((await openData(await derive(MASTER, l.salt, l.iterations), l)).__DASH_DATA__.datasets.x, [1, 2, 3]);
});

test('without DASH_USERS the header carries no people, and never the data itself', async () => {
  const { run, lock: l, dir } = lock({});
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(Object.keys(l).sort(), ['built_at', 'check', 'core', 'iterations', 'kdf', 'salt', 'v']);
  assert.equal(l.v, 2);
  assert.match(l.core.file, /^data\.[0-9a-f]{16}\.bin$/);
  assert.equal(readFileSync(join(dir, l.core.file)).length, l.core.bytes);
  assert.ok(!existsSync(join(dir, 'data.js')), 'the readable file is gone');
  assert.deepEqual((await openData(await derive(MASTER, l.salt, l.iterations), l)).__DASH_DATA__.datasets.x, [1, 2, 3]);
  await assert.rejects(async () => openData(await derive('some-other-passcode-xx', l.salt, l.iterations), l), 'a wrong passcode fails on the check');
});

test('the same data gives the same file on every build, so a device keeps its copy', () => {
  const a = lock({});
  const b = lock({});
  assert.equal(a.lock.core.file, b.lock.core.file);
  assert.equal(a.lock.core.iv, b.lock.core.iv);
  assert.notEqual(a.lock.check.iv, b.lock.check.iv, 'the check is fresh each build');
  assert.deepEqual(readdirSync(a.dir).filter((f) => f.endsWith('.bin')), [a.lock.core.file]);
});

test('a weak, repeated or malformed DASH_USERS stops the build', () => {
  for (const bad of ['{"Ann":"short"}', '{"Ann":"same-same-same-same","Bo":"same-same-same-same"}', 'not json', '["Ann"]', '{"A<b":"aaaaaaaaaaaaaaaaaaaa"}', JSON.stringify({ Ann: MASTER })]) {
    const { run, lock: l } = lock({ DASH_USERS: bad });
    assert.notEqual(run.status, 0, bad);
    assert.equal(l, null, bad);
  }
});

/* The Chief of Staff feed, cut by month in the lock step. Sealed here the way scripts/seal.mjs seals, with a key
   pair made for the test. */
const { generateKeyPairSync, publicEncrypt, randomBytes, createCipheriv, constants } = await import('node:crypto');
const { gzipSync } = await import('node:zlib');
const { rmSync } = await import('node:fs');
const PAIR = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sealTo = (file, body) => {
  const dataKey = randomBytes(32); const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', dataKey, iv);
  const enc = Buffer.concat([c.update(JSON.stringify(body), 'utf8'), c.final(), c.getAuthTag()]);
  writeFileSync(file, JSON.stringify({ v: 1, alg: 'RSA-OAEP-256+A256GCM', key: publicEncrypt({ key: PAIR.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey).toString('base64'), iv: iv.toString('base64'), data: enc.toString('base64') }));
};
const feedOf = (tweak) => {
  const items = [];
  for (let i = 0; i < 1300; i += 1) {
    const month = ['2026-12', '2026-11', '2026-10', '2025-03', '2024-07', '2023-01'][Math.min(5, Math.floor(i / 220))];
    items.push({ id: 'i' + i, at: `${month}-${String(28 - (i % 20)).padStart(2, '0')}T10:00:00Z`, text: 'synthetic ' + i + (i === 5 ? tweak : '') });
  }
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  items.push({ id: 'undated', at: '', text: 'no date' });
  return { v: 1, built_at: '2026-12-09T14:00:00Z', people: [{ id: 'p1' }], items, commitments: [], meetings: [] };
};
const lockFeed = (tweak) => {
  const dir = mkdtempSync(join(tmpdir(), 'lockfeed-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const feed = feedOf(tweak);
  sealTo(join(dir, 'cos.sealed.json'), { sealed_at: '2026-12-09T14:05:00Z', datasets: { y: [2] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  const run = spawnSync(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, DASH_PASSCODE: MASTER, MAIL_KEY: PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' }) }, encoding: 'utf8' });
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8'));
  Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  return { run, l, dir, feed };
};
const openFile = async (raw, dir, part) => JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(part.iv) }, await aes(raw), readFileSync(join(dir, part.file))))).toString('utf8'));

test('the feed is cut by month, comes back whole and in order, and says when it was sealed', async () => {
  const { run, l, dir, feed } = lockFeed('');
  assert.equal(run.status, 0, run.stderr);
  const raw = await derive(MASTER, l.salt, l.iterations);
  const bundle = await openData(raw, l);
  assert.deepEqual(bundle.__SEALED__.datasets.y, [2]);
  assert.deepEqual(bundle.__SEALED__.datasets.build_sources, [{ file: 'cos.sealed.json', sealed_at: '2026-12-09T14:05:00Z', datasets: ['y'], lazy: ['cos_feed'] }]);
  const entry = bundle.__LAZY__.cos_feed;
  assert.equal(entry.split, 'items');
  assert.deepEqual(entry.parts.map((x) => x.key), ['2026-12', '2026-11', '2026-10', '2025-03', '2024', '2023', '0000'], 'newest first, years before 2025, undated last');
  const head = await openFile(raw, dir, entry.head);
  assert.deepEqual(head.items, []);
  assert.deepEqual(head.people, [{ id: 'p1' }]);
  const back = [];
  for (const part of entry.parts) back.push(...await openFile(raw, dir, part));
  assert.deepEqual(back, feed.items, 'every item, in the order the feed had them');
  assert.ok(!existsSync(join(dir, 'cos.sealed.json')), 'the sealed file is not published');
  rmSync(dir, { recursive: true, force: true });
});

test('a change in one month renames only that month’s file', () => {
  const a = lockFeed('');
  const b = lockFeed(' edited');
  const names = (x) => readdirSync(x.dir).filter((f) => /^cos_feed/.test(f)).sort();
  const na = names(a); const nb = names(b);
  assert.equal(na.length, 8);
  const changed = na.filter((f) => !nb.includes(f));
  assert.equal(changed.length, 1);
  assert.match(changed[0], /^cos_feed-2026-12\./, 'item 5 is a December item');
});

test('a feed that is not in date order is left in one file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lockfeed-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const feed = feedOf(''); feed.items.reverse();
  sealTo(join(dir, 'cos.sealed.json'), { datasets: {}, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  const run = spawnSync(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, DASH_PASSCODE: MASTER, MAIL_KEY: PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' }) }, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const entry = (await openData(await derive(MASTER, l.salt, l.iterations), l)).__LAZY__.cos_feed;
  assert.ok(!entry.parts && /^cos_feed\.[0-9a-f]{16}\.bin$/.test(entry.file));
});

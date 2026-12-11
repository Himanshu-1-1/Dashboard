/* The lock step (scripts/lock_site.mjs), format 3, on a synthetic site folder against a stand-in for the backend's
   /health. Opens the lock the way the page does, with the key the backend would hand a signed-in device. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as wc, generateKeyPairSync, publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { SIGNIN, dataKeyFor, dataRootFrom, rootIdOf } from '../scripts/lock_kdf.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'lock_site.mjs');
const b64 = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
const PAIR = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' });
const ROOT = dataRootFrom(PEM);

/* The backend's /health, as the lock step reads it. */
const health = { root: rootIdOf(ROOT), epoch: 1 };
const server = createServer((req, res) => {
  if (req.url !== '/health') { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ ok: true, service: 'dash-ask', db: true, signin: Boolean(health.root), ...health }));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BACKEND = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

const runLock = (dir, env) => new Promise((resolve) => {
  const p = spawn(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, MAIL_KEY: PEM, DASH_BACKEND_URL: BACKEND, DASH_BACKEND_WAIT: '0', ...env } });
  let stdout = ''; let stderr = '';
  p.stdout.on('data', (c) => { stdout += c; }); p.stderr.on('data', (c) => { stderr += c; });
  p.on('close', (status) => resolve({ status, stdout, stderr }));
});
const lock = async (env = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1,2,3]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const run = await runLock(dir, env);
  const file = join(dir, 'data.lock.json');
  const l = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (l) Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  return { run, lock: l, dir };
};
const aes = (raw) => wc.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
/* As the page does: the short check first, then the data file the header names (gzip of JSON, raw bytes). */
const openData = async (raw, l) => {
  const key = await aes(raw);
  await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(l.check.iv) }, key, b64(l.check.data));
  const body = readFileSync(join(l.dir, l.core.file));
  return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(l.core.iv) }, key, body))).toString('utf8'));
};

test('the data opens with the key for the backend’s epoch, and the header says how to sign in, with no one in it', async () => {
  health.epoch = 4;
  const { run, lock: l, dir } = await lock();
  health.epoch = 1;
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(Object.keys(l).sort(), ['backend', 'built_at', 'check', 'core', 'epoch', 'root', 'signin', 'v']);
  assert.deepEqual([l.v, l.epoch, l.root, l.backend], [3, 4, rootIdOf(ROOT), BACKEND]);
  assert.deepEqual(l.signin, { kdf: SIGNIN.kdf, iterations: SIGNIN.iterations, salt: Buffer.from(SIGNIN.salt).toString('base64') });
  assert.match(l.core.file, /^data\.[0-9a-f]{16}\.bin$/);
  assert.equal(readFileSync(join(dir, l.core.file)).length, l.core.bytes);
  assert.ok(!existsSync(join(dir, 'data.js')), 'the readable file is gone');
  assert.deepEqual((await openData(dataKeyFor(ROOT, 4), l)).__DASH_DATA__.datasets.x, [1, 2, 3]);
  await assert.rejects(async () => openData(dataKeyFor(ROOT, 3), l), 'the key for another epoch fails on the check');
});

test('nothing is published when the backend holds another key root, does not answer, or the secrets are missing', async () => {
  health.root = 'aaaaaaaaaaaa';
  const other = await lock();
  health.root = rootIdOf(ROOT);
  assert.notEqual(other.run.status, 0);
  assert.equal(other.lock, null);
  assert.match(other.run.stderr, /different key root/);
  assert.ok(existsSync(join(other.dir, 'data.js')), 'the readable file was not touched, and the workflow publishes nothing');
  const down = await lock({ DASH_BACKEND_URL: 'http://127.0.0.1:9' });
  assert.notEqual(down.run.status, 0);
  assert.equal(down.lock, null);
  for (const env of [{ MAIL_KEY: '' }, { MAIL_KEY: 'not a key' }, { DASH_BACKEND_URL: '' }, { DASH_BACKEND_URL: 'http://example.com' }]) {
    const r = await lock(env);
    assert.notEqual(r.run.status, 0, JSON.stringify(Object.keys(env)));
    assert.equal(r.lock, null);
  }
});

test('the same data gives the same file on every build of an epoch, so a device keeps its copy', async () => {
  const a = await lock();
  const b = await lock();
  assert.equal(a.lock.core.file, b.lock.core.file);
  assert.equal(a.lock.core.iv, b.lock.core.iv);
  assert.notEqual(a.lock.check.iv, b.lock.check.iv, 'the check is fresh each build');
  assert.deepEqual(readdirSync(a.dir).filter((f) => f.endsWith('.bin')), [a.lock.core.file]);
  health.epoch = 2;
  const c = await lock();
  health.epoch = 1;
  assert.notEqual(c.lock.core.file, a.lock.core.file, 'a new epoch locks the same data under a new key');
});

/* The Chief of Staff feed, cut by month in the lock step. Sealed here the way scripts/seal.mjs seals, with a key
   pair made for the test. */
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
const lockFeed = async (tweak) => {
  const dir = mkdtempSync(join(tmpdir(), 'lockfeed-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const feed = feedOf(tweak);
  sealTo(join(dir, 'cos.sealed.json'), { sealed_at: '2026-12-09T14:05:00Z', datasets: { y: [2] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  const run = await runLock(dir, {});
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8'));
  Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  return { run, l, dir, feed };
};
const openFile = async (raw, dir, part) => JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(part.iv) }, await aes(raw), readFileSync(join(dir, part.file))))).toString('utf8'));

test('the feed is cut by month, comes back whole and in order, and says when it was sealed', async () => {
  const { run, l, dir, feed } = await lockFeed('');
  assert.equal(run.status, 0, run.stderr);
  const raw = dataKeyFor(ROOT, 1);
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

test('a change in one month renames only that month’s file', async () => {
  const a = await lockFeed('');
  const b = await lockFeed(' edited');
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
  const run = await runLock(dir, {});
  assert.equal(run.status, 0, run.stderr);
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const entry = (await openData(dataKeyFor(ROOT, 1), l)).__LAZY__.cos_feed;
  assert.ok(!entry.parts && /^cos_feed\.[0-9a-f]{16}\.bin$/.test(entry.file));
});

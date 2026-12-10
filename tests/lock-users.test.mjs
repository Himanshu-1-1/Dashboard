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

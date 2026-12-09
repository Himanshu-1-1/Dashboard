/* Per-person logins in scripts/lock_site.mjs, on a synthetic site folder only. Opens the lock the way the page does. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as wc } from 'node:crypto';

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
  return { run, lock: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null };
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
const openData = async (raw, l) => JSON.parse(new TextDecoder().decode(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(l.iv) }, await aes(raw), b64(l.data))));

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

test('without DASH_USERS the lock file is as it was', () => {
  const { run, lock: l } = lock({});
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(Object.keys(l).sort(), ['data', 'iterations', 'iv', 'kdf', 'salt', 'v']);
});

test('a weak, repeated or malformed DASH_USERS stops the build', () => {
  for (const bad of ['{"Ann":"short"}', '{"Ann":"same-same-same-same","Bo":"same-same-same-same"}', 'not json', '["Ann"]', '{"A<b":"aaaaaaaaaaaaaaaaaaaa"}', JSON.stringify({ Ann: MASTER })]) {
    const { run, lock: l } = lock({ DASH_USERS: bad });
    assert.notEqual(run.status, 0, bad);
    assert.equal(l, null, bad);
  }
});

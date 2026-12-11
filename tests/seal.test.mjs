/* scripts/seal.mjs: a dataset must carry rows unless it is passed as name?=file.json (Dec 12, 2026). The first hourly
   ops scan found no finished project, and the sealing step refused the empty list, so nothing it worked out was kept.
   Synthetic data and a throwaway key only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEAL = join(ROOT, 'scripts', 'seal.mjs');

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
const dir = mkdtempSync(join(tmpdir(), 'seal-'));
const pub = join(dir, 'key.pub.pem');
writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
const file = (name, value) => { const p = join(dir, name); writeFileSync(p, JSON.stringify(value)); return p; };
const seal = (...pairs) => spawnSync(process.execPath, [SEAL, pub, join(dir, 'out.sealed.json'), ...pairs], { encoding: 'utf8' });
const open = () => {
  const box = JSON.parse(readFileSync(join(dir, 'out.sealed.json'), 'utf8'));
  const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(box.key, 'base64'));
  const raw = Buffer.from(box.data, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8'));
};

test('a dataset passed as name?= may be empty; every other one still needs rows', () => {
  const empty = file('empty.json', []);
  const rows = file('rows.json', [{ k: 'a' }]);
  let r = seal(`quiet?=${empty}`, `kept=${rows}`);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(open().datasets, { quiet: [], kept: [{ k: 'a' }] }, 'the ? is not part of the name');
  r = seal(`quiet=${empty}`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /non-empty JSON array/);
  r = seal(`quiet?=${file('object.json', { k: 'a' })}`);
  assert.equal(r.status, 1, 'name?= still needs a list');
  r = seal(`?=${empty}`);
  assert.equal(r.status, 1, 'and a name');
});

test('the ops scan seals every list it writes as one that may be empty, and the run row as one that may not', () => {
  const scan = readFileSync(join(ROOT, 'scripts', 'ops_scan.mjs'), 'utf8');
  const block = scan.match(/const out = \{([\s\S]*?)\n\};/);
  assert.ok(block, 'the scan still builds its lists in one object');
  const lists = [...block[1].matchAll(/^\s*([a-z_]+):/gm)].map((m) => m[1]);
  assert.ok(lists.length >= 5, `found ${lists.join(', ')}`);
  const wf = readFileSync(join(ROOT, '.github', 'workflows', 'ops-scan.yml'), 'utf8');
  for (const k of lists) assert.ok(wf.includes(`"${k}?=$out/${k}.json"`), `${k} goes in as ${k}?=, quoted`);
  assert.ok(wf.includes('ops_run="$out/ops_run.json"'));
  assert.ok(wf.includes('ops_state="$out/ops_state.json"'));
});

test.after(() => rmSync(dir, { recursive: true, force: true }));

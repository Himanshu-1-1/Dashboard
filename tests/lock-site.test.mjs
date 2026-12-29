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
import { webcrypto as wc, createHash, generateKeyPairSync, publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { SIGNIN, dataKeyFor, dataRootFrom, partKeyFor, rootIdOf, tasksIdOf } from '../scripts/lock_kdf.mjs';
import { partDs } from '../scripts/data_parts.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'lock_site.mjs');
const b64 = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
const wcHash = (v) => createHash('sha512').update(v).digest('base64');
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
const lock = async (env = {}, data = { datasets: { x: [1, 2, 3] } }) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify(data) + ';');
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
  assert.deepEqual(Object.keys(l).sort(), ['backend', 'built_at', 'check', 'core', 'epoch', 'parts', 'root', 'signin', 'v']);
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
  /* a real build's data says when it was fetched; the demo part takes its clock from that, so it repeats too */
  const same = { generated_at: '2026-12-11T10:00:00Z', datasets: { x: [1, 2, 3] } };
  const a = await lock({}, same);
  const b = await lock({}, same);
  assert.equal(a.lock.core.file, b.lock.core.file);
  assert.equal(a.lock.core.iv, b.lock.core.iv);
  assert.notEqual(a.lock.check.iv, b.lock.check.iv, 'the check is fresh each build');
  assert.deepEqual(readdirSync(a.dir).filter((f) => f.endsWith('.bin')).sort(), [a.lock.core.file, ...Object.values(a.lock.parts).map((p) => p.file)].sort());
  assert.deepEqual(Object.values(a.lock.parts).map((p) => p.file), Object.values(b.lock.parts).map((p) => p.file), 'and the same parts');
  health.epoch = 2;
  const c = await lock({}, same);
  health.epoch = 1;
  assert.notEqual(c.lock.core.file, a.lock.core.file, 'a new epoch locks the same data under a new key');
  assert.notEqual(c.lock.parts.demo.file, a.lock.parts.demo.file, 'and the demo with it');
});

test('each part opens only with its own key and holds only its own rows; the data key opens no part (Dec 11, 2026)', async () => {
  const ans = (rows) => ({ status: 'success', data: { data: rows, info: { count: rows.length, more_records: false } } });
  const data = { generated_at: '2026-12-11T10:00:00Z', datasets: {
    rb_deals: ans([
      { id: 'd1', Deal_Name: 'Won', Stage: 'Closed', Account_Name: { name: 'Acme', id: 'a1' }, Contact_Name: { name: 'Ann Lee', id: 'c1' } },
      { id: 'd2', Deal_Name: 'Open', Stage: 'Discovery', Account_Name: { name: 'Beta', id: 'a2' } },
      { id: 'd3', Deal_Name: 'Proposal', Stage: 'Proposals', Account_Name: { name: 'Gamma', id: 'a3' } },
      { id: 'd4', Deal_Name: 'Our own', Stage: 'Amount Settled', Account_Name: { name: 'Tech Transpire', id: 'a9' } },
      { id: 'd5', Deal_Name: 'Done', Stage: 'Work Completed', Account_Name: { name: 'Delta', id: 'a4' } },
    ]),
    deal_stage_history: ans([
      { id: 'h1', Potential_Name: { name: 'Won', id: 'd1' }, Stage: 'Closed', Moved_To__s: null, Modified_Time: '2026-11-02T10:00:00-06:00' },
      { id: 'h2', Potential_Name: { name: 'Open', id: 'd2' }, Stage: 'Discovery', Moved_To__s: null, Modified_Time: '2026-11-03T10:00:00-06:00' },
    ]),
    sign_docs: ans([
      { id: 's1', Name: 'Acme Services Agreement', zohosign__Document_Status: 'Signed', zohosign__Deal: { name: 'Won', id: 'd1' } },
      { id: 's2', Name: 'Akhani_LLC_MNDA', zohosign__Document_Status: 'Signed', zohosign__Account: { name: 'Acme', id: 'a1' } },
      { id: 's3', Name: 'Beta SOW', zohosign__Document_Status: 'Out for signature', zohosign__Account: { name: 'Beta', id: 'a2' } },
      { id: 's4', Name: 'Delta Statement of Work', zohosign__Document_Status: 'Signed', zohosign__Account: { name: 'Delta', id: 'a4' } },
    ]),
    deals: ans([{ id: 'd1', Deal_Name: 'Won' }, { id: 'd2', Deal_Name: 'Open' }]),
    referral_links: ans([]),
    qa_contacts: ans([{ id: 'c1', Email: 'ann@acme.example' }]),
  } };
  const { run, lock: l } = await lock({}, data);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(Object.keys(l.parts).sort(), ['accounting', 'boxbyte', 'deals', 'demo', 'legal', 'pay']);
  const open = async (raw, p) => {
    const key = await aes(raw);
    await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.check.iv) }, key, b64(p.check.data));
    return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.iv) }, key, readFileSync(join(l.dir, p.file))))).toString('utf8'));
  };
  const ids = (b, id) => (b.__DASH_DATA__.datasets[id] ? b.__DASH_DATA__.datasets[id].data.data.map((r) => r.id) : null);
  const acct = await open(partKeyFor(ROOT, 1, 'accounting'), l.parts.accounting);
  assert.match(l.parts.accounting.file, /^p-accounting\.[0-9a-f]{16}\.bin$/);
  assert.deepEqual(ids(acct, 'rb_deals'), ['d1', 'd5'], 'signed client deals only, never work for our own company');
  assert.deepEqual(ids(acct, 'deal_stage_history'), ['h1']);
  assert.deepEqual(ids(acct, 'sign_docs'), ['s1', 's4'], 'a signed contract on the deal or its customer; never an MNDA or a document still out');
  assert.deepEqual(Object.keys(acct.__DASH_DATA__.datasets).sort(), ['deal_stage_history', 'rb_deals', 'sign_docs'], 'nothing about contacts, meetings or messages');
  assert.equal(acct.__DASH_DATA__.generated_at, '2026-12-11T10:00:00Z');
  const legal = await open(partKeyFor(ROOT, 1, 'legal'), l.parts.legal);
  assert.deepEqual(ids(legal, 'rb_deals'), ['d1', 'd3', 'd5']);
  assert.deepEqual(ids(legal, 'sign_docs'), ['s1', 's2', 's3', 's4']);
  const deals = await open(partKeyFor(ROOT, 1, 'deals'), l.parts.deals);
  assert.deepEqual(ids(deals, 'deals'), ['d1', 'd2']);
  assert.deepEqual(ids(deals, 'rb_deals'), ['d1', 'd2', 'd3', 'd4', 'd5']);
  assert.equal(ids(deals, 'qa_contacts'), null);
  const bb = await open(partKeyFor(ROOT, 1, 'boxbyte'), l.parts.boxbyte);
  assert.deepEqual(ids(bb, 'qa_contacts'), [], 'a contact that is not Box Byte’s never reaches the Box Byte part');
  for (const [k, p] of Object.entries(l.parts)) if (k !== 'pay') assert.deepEqual(p.ds, partDs(k));
  await assert.rejects(() => open(dataKeyFor(ROOT, 1), l.parts.accounting), 'the data key does not open a part');
  await assert.rejects(() => open(partKeyFor(ROOT, 1, 'legal'), l.parts.accounting), 'one part’s key does not open another');
  await assert.rejects(() => open(partKeyFor(ROOT, 2, 'accounting'), l.parts.accounting), 'nor a key for another epoch');
  await assert.rejects(() => openData(partKeyFor(ROOT, 1, 'accounting'), l), 'a part key does not open the whole');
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
    items.push({ id: 'i' + i, src: 'telegram', kind: 'message', at: `${month}-${String(28 - (i % 20)).padStart(2, '0')}T10:00:00Z`, text: 'synthetic ' + i + (i === 5 ? tweak : '') });
  }
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  items.push({ id: 'undated', src: 'telegram', kind: 'message', at: '', text: 'no date' });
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
  assert.deepEqual(entry.parts.map((x) => x.key), ['2026-12', '2026-11', '2026-10', '2025-03', '2024', '2023'], 'newest first, years before 2025');
  const head = await openFile(raw, dir, entry.head);
  assert.deepEqual(head.items, []);
  assert.deepEqual(head.people, [{ id: 'p1' }]);
  const back = [];
  for (const part of entry.parts) back.push(...await openFile(raw, dir, part));
  assert.deepEqual(back, feed.items.slice(0, -1), 'every item, in the order the feed had them, but the one with no time');
  assert.match(run.stdout, /1 without an id, an app or a time were left out/);
  assert.ok(!existsSync(join(dir, 'cos.sealed.json')), 'the sealed file is not published');
  rmSync(dir, { recursive: true, force: true });
});

test('a change in one month renames only that month’s file', async () => {
  const a = await lockFeed('');
  const b = await lockFeed(' edited');
  const names = (x) => readdirSync(x.dir).filter((f) => /^cos_feed/.test(f)).sort();
  const na = names(a); const nb = names(b);
  assert.equal(na.length, 7);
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

test('what waits for approval: the feed’s own list stands over the snapshot taken by hand (Dec 23, 2026)', async () => {
  const build = async (files) => {
    const dir = mkdtempSync(join(tmpdir(), 'lockpend-'));
    writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"datasets":{"x":[1]}};');
    writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
    for (const [name, datasets] of Object.entries(files)) sealTo(join(dir, name), { sealed_at: '2026-12-23T12:36:00Z', datasets });
    const run = await runLock(dir, {});
    if (run.status) return { run };
    const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
    return { run, d: (await openData(dataKeyFor(ROOT, 1), l)).__SEALED__.datasets };
  };
  const both = await build({ 'cos.sealed.json': { y: [2], cos_pending: [{ id: 'live' }] }, 'pending.sealed.json': { cos_pending: [{ id: 'old' }] } });
  assert.equal(both.run.status, 0, both.run.stderr);
  assert.deepEqual(both.d.cos_pending, [{ id: 'live' }]);
  /* an emptied queue is an answer too, and a file opened before the feed's gives way as well */
  assert.deepEqual((await build({ 'cos.sealed.json': { cos_pending: [] }, 'pending.sealed.json': { cos_pending: [{ id: 'old' }] } })).d.cos_pending, []);
  assert.deepEqual((await build({ 'approvals.sealed.json': { cos_pending: [{ id: 'old' }] }, 'cos.sealed.json': { cos_pending: [{ id: 'live' }] } })).d.cos_pending, [{ id: 'live' }]);
  assert.deepEqual((await build({ 'cos.sealed.json': { y: [2] }, 'pending.sealed.json': { cos_pending: [{ id: 'old' }] } })).d.cos_pending, [{ id: 'old' }], 'the snapshot still counts while the feed carries none');
  /* any other list in two files is still refused */
  assert.notEqual((await build({ 'cos.sealed.json': { y: [2] }, 'pending.sealed.json': { y: [3] } })).run.status, 0);
});

test('who wrote what is put in one shape before anything is counted, and the feed’s email lists lose the mail a calendar sent (Dec 23, 2026)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'locktidy-'));
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const rows = (list) => ({ status: 'success', data: { data: list, info: { count: list.length, more_records: false } } });
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify({ datasets: { qa_contacts: rows([{ id: '100', Full_Name: 'Ana Reyes', Tag: ['May 2026 - 100 B2B'] }, { id: '101', Full_Name: 'Ben Ode', Tag: ['May 2026 - 100 B2B'] }]) } }) + ';');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const mail = (id, n, p, title, text) => ({ id, src: 'm365_mail', at: day(n), title, text, p });
  const feed = { people: [{ id: 'me', name: 'Mack', rel: 'self' }, { id: 'a', name: 'Ana Reyes', rel: 'partner', zoho_id: '100' }, { id: 'b', name: 'Ben Ode', rel: 'partner', zoho_id: '101' }], meetings: [], commitments: [], items: [
    mail('4', 1, [['a', 'sender'], ['me', 'to']], 'Accepted: Sync', 'Ana Reyes has accepted this invitation.'),
    mail('3', 2, [['me', 'from'], ['a', 'to']], 'Re: Pricing', 'Here it is'),
    mail('2', 3, [['a', 'sender'], ['me', 'to']], 'Pricing', 'Can you send the pricing?'),
    mail('1', 4, [['b', 'sender'], ['me', 'to']], 'Accepted: Sync', 'Ben Ode has accepted this invitation.'),
  ] };
  const was = (id, last_in) => ({ Zoho_Id: id, n_in: 2, n_out: 0, last_in, last_out: null, last_out_by: null, bounced: false });
  sealTo(join(dir, 'cos.sealed.json'), { datasets: { b2b_mail: [was('100', day(1)), was('101', day(4))], b2b_mail_weeks: [] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  const run = await runLock(dir, {});
  assert.equal(run.status, 0, run.stderr);
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const bundle = await openData(dataKeyFor(ROOT, 1), l);
  const d = bundle.__SEALED__.datasets;
  const sec = (v) => String(v).slice(0, 19) + 'Z';
  assert.deepEqual(d.b2b_mail.map((r) => [r.Zoho_Id, r.n_in, r.n_out]), [['100', 1, 1], ['101', 0, 0]]);
  assert.deepEqual([d.b2b_mail[1].last_in, d.b2b_mail[1].last_out], [null, null]);
  assert.equal(d.b2b_mail[0].last_in, sec(feed.items[2].at));
  assert.equal(d.b2b_mail[0].last_out, sec(feed.items[1].at));
  const ana = d.touch_all.find((r) => r.zid === '100');
  assert.deepEqual([ana.in.at, ana.in.v, ana.out.at], [feed.items[2].at, 'yes', feed.items[1].at]);
  /* the page downloads the same history the lists were counted from */
  const whole = await openFile(dataKeyFor(ROOT, 1), dir, bundle.__LAZY__.cos_feed);
  assert.deepEqual(whole.items.map((i) => i.text), ['', 'Here it is', 'Can you send the pricing?', '']);
  assert.deepEqual(whole.items[1].p, [['me', 'sender'], ['a', 'to']]);
  assert.match(run.stdout, /Email with B2B prospects: 2 of 2 rows/);
  assert.doesNotMatch(run.stdout, /Ana|Ben/, 'the log is public');
  rmSync(dir, { recursive: true, force: true });
});

test('someone whose contact was merged away in Zoho stands on the one that was kept, in every list and in the history (Dec 23, 2026)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lockmerge-'));
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const rows = (list) => ({ status: 'success', data: { data: list, info: { count: list.length, more_records: false } } });
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify({ datasets: { qa_contacts: rows([{ id: '100', Full_Name: 'Ana Reyes', Email: 'ana@tidemark.example', Tag: ['May 2026 - 100 B2B'] }]) } }) + ';');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const mail = (id, n, p, title, text) => ({ id, src: 'm365_mail', at: day(n), title, text, p });
  /* the bot holds her twice: under her name on the contact that is gone, and under the address a booking used */
  const feed = { people: [{ id: 'me', name: 'Mack', rel: 'self' }, { id: 'a1', name: 'Ana Reyes', rel: 'partner', zoho_id: '900' }, { id: 'a2', name: 'ana@tidemark.example', rel: 'unknown', ids: [['email', 'ana@tidemark.example']] }], meetings: [], commitments: [], items: [
    mail('3', 1, [['a2', 'sender'], ['me', 'to']], 'Yard walk', 'Is Friday still on?'),
    mail('2', 5, [['me', 'sender'], ['a1', 'to']], 'Yard walk', 'Friday suits us, Ana.'),
    mail('1', 6, [['a1', 'sender'], ['me', 'to']], 'Yard walk', 'Could you walk the yard with us on Friday?'),
  ] };
  sealTo(join(dir, 'cos.sealed.json'), { datasets: { cos_digest: [{ pid: 'a1', zoho_id: '900', n: 2, open: 0, last: { m365_mail: { at: day(5) } }, line: 'We confirmed Friday.' }] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  sealTo(join(dir, 'ffsum-1.sealed.json'), { datasets: { ff_summaries: [{ key: 'f1|900', zid: '900', ff: 'f1', at: day(9), title: 'Intro', summary: 'They run a yard.' }] } });
  const run = await runLock(dir, {});
  assert.equal(run.status, 0, run.stderr);
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const bundle = await openData(dataKeyFor(ROOT, 1), l);
  const d = bundle.__SEALED__.datasets;
  assert.deepEqual(d.cos_digest.map((r) => [r.pid, r.zoho_id]), [['a1', '100']]);
  assert.deepEqual(d.ff_summaries.map((r) => [r.key, r.zid]), [['f1|100', '100']]);
  assert.deepEqual(d.touch_all.map((r) => [r.zid, r.in.at, r.out.at]), [['100', feed.items[0].at, feed.items[1].at]], 'one person, with what was said on both records');
  const whole = await openFile(dataKeyFor(ROOT, 1), dir, bundle.__LAZY__.cos_feed);
  assert.deepEqual(whole.people.filter((p) => p.zoho_id).map((p) => [p.id, p.name, p.zoho_id, p.was]), [['a1', 'Ana Reyes', '100', ['a2']]]);
  assert.deepEqual(whole.items.map((i) => i.p[0][0]), ['a1', 'me', 'a1']);
  assert.match(run.stdout, /One record per person: 1 people were tied to a contact that is gone/);
  assert.match(run.stdout, /Lists kept by contact: 2 rows named a contact that is gone/);
  assert.doesNotMatch(run.stdout, /Ana|tidemark/, 'the log is public');
  rmSync(dir, { recursive: true, force: true });
});

test('a list of meetings counts whichever file it came in, and only the one list they make is published (Dec 29, 2026)', async () => {
  const at = (n) => `${new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)}T17:00:00Z`;
  const rows = (list) => ({ status: 'success', data: { data: list, info: { count: list.length, more_records: false } } });
  const build = async (extra) => {
    const dir = mkdtempSync(join(tmpdir(), 'lockmeet-'));
    writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify({ datasets: {
      qa_contacts: rows([{ id: '100', Full_Name: 'Ana Reyes', Tag: ['May 2026 - 100 B2B'] }]),
      b2b_meetings: rows([{ id: 'z1', Who_Id: { id: '100', name: 'Ana Reyes' }, Event_Title: 'Scope', Start_DateTime: at(20), End_DateTime: at(20), Meeting_Status: 'Completed' }]) } }) + ';');
    writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
    sealTo(join(dir, 'cos.sealed.json'), { datasets: { b2b_cal: [{ Zoho_Id: '100', at: at(8), cancelled: false, cals: 'mack', by: 'email', as_of: at(0), mode: 'online', place: null }] } });
    extra(dir);
    const run = await runLock(dir, {});
    assert.equal(run.status, 0, run.stderr);
    const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
    const b = await openData(dataKeyFor(ROOT, 1), l);
    rmSync(dir, { recursive: true, force: true });
    return b;
  };
  /* the daily list of Fireflies' calls is no sealed file but a plain one of its own */
  const list = [{ Zoho_Id: '100', at: at(4), held: true, minutes: 38, by: 'email', as_of: at(0) }];
  const plain = (dir) => writeFileSync(join(dir, 'ff.js'), 'window.__FF__ = ' + JSON.stringify({ generated_at: at(0), datasets: { b2b_ff: list } }) + ';');
  const inSealed = (dir) => sealTo(join(dir, 'ffb.sealed.json'), { datasets: { b2b_ff: list } });
  for (const how of [plain, inSealed]) {
    const b = await build(how);
    assert.deepEqual(b.__SEALED__.datasets.all_meetings.map((m) => [m.at.slice(0, 10), m.seen.map((x) => x.src).join('+'), m.z]).sort(),
      [[at(20).slice(0, 10), 'zoho', ['100']], [at(8).slice(0, 10), 'outlook', ['100']], [at(4).slice(0, 10), 'fireflies', ['100']]]);
    for (const file of Object.values(b)) for (const id of ['b2b_cal', 'b2b_ff', 'b2b_meetings']) assert.equal(file && file.datasets && file.datasets[id], undefined, `${id} is not published beside it`);
  }
});

test('where we talk with each person is worked out in the build, from the history and the lists kept by hand (Dec 30, 2026)', async () => {
  const at = (n) => `${new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)}T17:00:00Z`; const day = (n) => at(n).slice(0, 10);
  const rows = (list) => ({ status: 'success', data: { data: list, info: { count: list.length, more_records: false } } });
  const dir = mkdtempSync(join(tmpdir(), 'lockways-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify({ datasets: {
    qa_contacts: rows([{ id: '100', Full_Name: 'Ana Reyes', LinkedIn: 'https://www.linkedin.com/in/ana-reyes' }, { id: '200', Full_Name: 'Bo Lang', LinkedIn: null }]),
    wa_threads: rows([{ zid: '200', group: false, one: true, internal: false, ours_n: 2, theirs_n: 3, other_n: 0, last_ours: at(9), last_theirs: at(8) }]) } }) + ';');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const p = (from, to) => [[from, 'sender'], [to, 'to']];
  sealTo(join(dir, 'cos.sealed.json'), { datasets: {}, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify({ generated_at: at(0), meetings: [], commitments: [], chats: [],
    people: [{ id: 'u1', name: 'Mack Desk', rel: 'self' }, { id: 'a', name: 'Ana Reyes', rel: 'partner', zoho_id: '100' }],
    items: [{ id: 'i1', src: 'whatsapp', kind: 'message', at: at(6), text: 'Are you around on Thursday?', p: p('u1', 'a') }, { id: 'i2', src: 'whatsapp', kind: 'message', at: at(5), text: 'Yes, after two', p: p('a', 'u1') }] }), 'utf8')).toString('base64') } });
  sealTo(join(dir, 'lidm.sealed.json'), { datasets: { li_dm: [{ contact_id: '100', msgs: 4, ours: 3, theirs: 1, last_in: day(40), last_out: day(39), as_of: at(20) }] } });
  const run = await runLock(dir, {}); assert.equal(run.status, 0, run.stderr); assert.match(run.stdout, /Where we talk: 2 contacts \(WhatsApp 2, LinkedIn 1\)/);
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const b = await openData(dataKeyFor(ROOT, 1), l); rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(b.__SEALED__.datasets.talk_ways, [
    { id: '100', ways: [{ k: 'whatsapp', n: 2, in: 1, on: day(5), by: 'them' }, { k: 'linkedin', n: 4, in: 1, on: day(39), by: 'us', heard: day(40) }] },
    { id: '200', ways: [{ k: 'whatsapp', n: 5, in: 3, on: day(8), by: 'them' }] }]);
});

/* Round 2 (Dec 11, 2026): the ops job's lists. Everyone's tasks travel in the job's sealed file; the lock step takes
   them out of the whole data and gives each person a part of their own, under a key only their login is handed,
   listed under a name made from that key. */
test('each person’s tasks open only with their own key; the whole data holds no one’s tasks; the parts carry no names', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lockops-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"generated_at":"2026-12-11T10:00:00Z","datasets":{"x":[1]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const ops = {
    ops_tasks: [
      { owner: 'bilal', key: 'bilal|jira:TT-4', src: 'jira', title: 'Landing page copy', status: 'open' },
      { owner: 'bilal', key: 'bilal|wa:aaaaaaaaaa:bbbbbbbbbb', src: 'whatsapp', title: 'Post the event photos', status: 'open' },
      { owner: 'vansh', key: 'vansh|cm:C1', src: 'call', title: 'Send the redlines', status: 'open' },
      { owner: '../escape', key: 'x|y', title: 'Not a login name' },
    ],
    acct_inbox: [{ key: 'fin:a', kind: 'bill_to_pay', party: 'Cloud host', at: '2026-12-10T10:00:00Z' }],
    legal_items: [{ key: 'legal:inbox:1', src: 'esign', action: 'Sign the NDA', at: '2026-12-10T10:00:00Z' }],
    deal_finished: [{ deal_id: '101', deal: 'Portal build', flag_at: '2026-12-09T10:00:00Z', conclusion: 'The handover is confirmed.' }],
    deal_finished_ev: [{ deal_id: '101', quotes: ['we have everything we need'] }],
    ops_run: [{ kind: 'run', at: '2026-12-11T09:45:00Z', jira: 'ok', team: ['bilal', 'vansh', 'divya'], owners: { bilal: 2, vansh: 1 } }],
  };
  sealTo(join(dir, 'ops.sealed.json'), { sealed_at: '2026-12-11T09:50:00Z', datasets: ops });
  const run = await runLock(dir, {});
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /bilal|vansh|divya/i, 'the build log, which is public, names no one');
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const whole = await openData(dataKeyFor(ROOT, 1), l);
  const sd = whole.__SEALED__.datasets;
  assert.equal(sd.ops_tasks, undefined, 'no one’s tasks in the whole data');
  assert.deepEqual(sd.ops_run[0].team, ['bilal', 'vansh', 'divya'], 'a login that holds everything sees the full run row');
  assert.equal(sd.deal_finished_ev.length, 1);
  const taskIds = Object.keys(l.parts).filter((k) => /^tasks-/.test(k));
  assert.equal(taskIds.length, 3, 'one part for each person on the team, an empty list included; a bad owner name gets none');
  assert.ok(taskIds.every((k) => /^tasks-[0-9a-f]{16}$/.test(k)), 'listed under a name made from the key, never the person');
  assert.doesNotMatch(JSON.stringify(l), /bilal|vansh|divya/i, 'the header names no one');
  const openPart = async (raw, p) => {
    const key = await aes(raw);
    await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.check.iv) }, key, b64(p.check.data));
    return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.iv) }, key, readFileSync(join(dir, p.file))))).toString('utf8'));
  };
  const keyOf = (slug) => partKeyFor(ROOT, 1, 'tasks-' + slug);
  const idOf = (slug) => tasksIdOf(keyOf(slug));
  const bilal = await openPart(keyOf('bilal'), l.parts[idOf('bilal')]);
  assert.deepEqual(bilal.__SEALED__.datasets.my_tasks.map((t) => t.key), ['bilal|jira:TT-4', 'bilal|wa:aaaaaaaaaa:bbbbbbbbbb']);
  assert.deepEqual(Object.keys(bilal.__SEALED__.datasets.ops_run[0]).sort(), ['at', 'jira', 'kind'], 'their copy of the run row says nothing about who else is on the list');
  assert.equal(bilal.__DASH_DATA__, undefined, 'and holds nothing else');
  const divya = await openPart(keyOf('divya'), l.parts[idOf('divya')]);
  assert.deepEqual(divya.__SEALED__.datasets.my_tasks, [], 'on the team with nothing to do: an empty list, told apart from not scanned');
  assert.deepEqual(l.parts[idOf('vansh')].ds, ['my_tasks', 'ops_run']);
  await assert.rejects(() => openPart(keyOf('vansh'), l.parts[idOf('bilal')]), 'one person’s key does not open another’s tasks');
  await assert.rejects(() => openPart(dataKeyFor(ROOT, 1), l.parts[idOf('bilal')]), 'nor does the data key');
  await assert.rejects(() => openPart(partKeyFor(ROOT, 2, 'tasks-bilal'), l.parts[idOf('bilal')]), 'nor their key for another epoch');
  const acct = await openPart(partKeyFor(ROOT, 1, 'accounting'), l.parts.accounting);
  assert.deepEqual(Object.keys(acct.__SEALED__.datasets).sort(), ['acct_inbox', 'deal_finished', 'ops_run'], 'the accountant sees the conclusion, never the messages behind it');
  assert.equal(acct.__SEALED__.datasets.ops_run[0].team, undefined);
  const legal = await openPart(partKeyFor(ROOT, 1, 'legal'), l.parts.legal);
  assert.deepEqual(Object.keys(legal.__SEALED__.datasets).sort(), ['legal_items', 'ops_run']);
  const deals = await openPart(partKeyFor(ROOT, 1, 'deals'), l.parts.deals);
  assert.equal(deals.__SEALED__, undefined);
  rmSync(dir, { recursive: true, force: true });
});

test('payroll opens only with its own key; the whole data and the other parts hold no hours, rates or pay (Dec 15, 2026)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lockpay-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = {"generated_at":"2026-12-15T10:00:00Z","datasets":{"x":[1]}};');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  sealTo(join(dir, 'timestation.sealed.json'), { sealed_at: '2026-12-15T10:05:00Z', datasets: {
    ts_depts: [{ id: 'dpt_a', name: 'Acme' }],
    ts_people: [{ id: 'emp_1', name: 'Pat Example', rate: 12, depts: [{ id: 'dpt_a', rate: null, primary: true }] }],
    ts_hours: [{ e: 'emp_1', d: 'dpt_a', day: '2026-12-14', min: 480, n: 1, open: 0 }],
    ts_run: [{ kind: 'run', at: '2026-12-15T10:05:00Z', ok: true }],
  } });
  sealTo(join(dir, 'pay.sealed.json'), { sealed_at: '2026-12-15T05:30:00Z', datasets: {
    pay_terms: [{ name: 'Pat', amount: 12, currency: 'USD', unit: 'hour' }],
    pay_paid: [{ name: 'Pat', period: '2026-11', usd: 960, paid: true }],
    pay_import: [{ kind: 'run', at: '2026-12-15T05:30:00Z' }],
  } });
  const run = await runLock(dir, {});
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /Pat Example|Acme|\b960\b/, 'the public build log carries counts only');
  const l = JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')); Object.defineProperty(l, 'dir', { value: dir, enumerable: false });
  const whole = await openData(dataKeyFor(ROOT, 1), l);
  const sd = (whole.__SEALED__ || {}).datasets || {};
  for (const id of ['ts_depts', 'ts_people', 'ts_hours', 'ts_run', 'pay_terms', 'pay_paid', 'pay_import']) assert.equal(sd[id], undefined, id + ' is not in the whole data');
  assert.match(l.parts.pay.file, /^p-pay\.[0-9a-f]{16}\.bin$/);
  const pay = await openFile(partKeyFor(ROOT, 1, 'pay'), dir, l.parts.pay);
  assert.deepEqual(Object.keys(pay.__SEALED__.datasets).sort(), ['pay_import', 'pay_paid', 'pay_terms', 'ts_depts', 'ts_hours', 'ts_people', 'ts_run']);
  assert.equal(pay.__SEALED__.datasets.ts_hours[0].min, 480);
  await assert.rejects(() => openFile(dataKeyFor(ROOT, 1), dir, l.parts.pay), 'the data key does not open payroll');
  await assert.rejects(() => openFile(partKeyFor(ROOT, 1, 'accounting'), dir, l.parts.pay), 'nor the accounting part key');
  await assert.rejects(() => openFile(partKeyFor(ROOT, 2, 'pay'), dir, l.parts.pay), 'nor the next epoch’s key');
  const acct = await openFile(partKeyFor(ROOT, 1, 'accounting'), dir, l.parts.accounting);
  assert.equal(JSON.stringify(acct).includes('Pat'), false, 'the accounting part carries no pay');
  assert.ok(!existsSync(join(dir, 'timestation.sealed.json')) && !existsSync(join(dir, 'pay.sealed.json')), 'the sealed files are gone');
});

test('the data also goes out in pieces, and a build renames only what has changed (Dec 26, 2026)', async () => {
  /* words that do not compress to nothing, the same on every run */
  const long = (seed, n) => Array.from({ length: n }, (_, i) => ({ id: `${seed}${i}`, note: wcHash(`${seed}|${i}`) }));
  const data = (over = {}) => ({ generated_at: '2026-12-26T10:00:00Z', datasets: { small: [1, 2, 3], contacts: long('c', 400), notes: long('n', 300), late: [4], ...over } });
  const a = await lock({}, data());
  assert.equal(a.run.status, 0, a.run.stderr);
  const l = a.lock; const key = await aes(dataKeyFor(ROOT, 1));
  const read = async (dir, p) => JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.iv) }, key, readFileSync(join(dir, p.file))))).toString('utf8'));
  assert.match(l.pieces.head.file, /^d-head\.[0-9a-f]{16}\.bin$/);
  assert.equal(l.pieces.files.length, 2, 'the two long lists');
  for (const f of l.pieces.files) { assert.match(f.file, /^d-[0-9a-f]{10}\.[0-9a-f]{16}\.bin$/, 'a name that says nothing of the list'); assert.deepEqual(Object.keys(f).sort(), ['bytes', 'file']); assert.equal(readFileSync(join(a.dir, f.file)).length, f.bytes); }
  assert.doesNotMatch(JSON.stringify(l.pieces), /contacts|notes/, 'nor does the header');
  /* put together as the page does, it is the whole, in the same order */
  const whole = await openData(dataKeyFor(ROOT, 1), l);
  const top = await read(a.dir, l.pieces.head); const list = top.__PIECES__; delete top.__PIECES__;
  assert.deepEqual(list.map((x) => [x.into, x.id]), [['__DASH_DATA__', 'contacts'], ['__DASH_DATA__', 'notes']]);
  for (const x of list) { assert.equal(top[x.into].datasets[x.id], null); top[x.into].datasets[x.id] = await read(a.dir, x); }
  assert.equal(JSON.stringify(top), JSON.stringify(whole));
  /* one short list changed: the head has a new name, the long lists keep theirs */
  const names = (x) => x.pieces.files.map((f) => f.file);
  const b = await lock({}, data({ small: [1, 2, 3, 4] }));
  assert.deepEqual(names(b.lock), names(l)); assert.notEqual(b.lock.pieces.head.file, l.pieces.head.file); assert.notEqual(b.lock.core.file, l.core.file);
  const c = await lock({}, data({ notes: long('m', 300) }));
  assert.equal(names(c.lock)[0], names(l)[0]); assert.notEqual(names(c.lock)[1], names(l)[1]);
  assert.equal(names(c.lock)[1].split('.')[0], names(l)[1].split('.')[0], 'the same list keeps its code, so a device drops its old copy');
  /* nothing long in it: only the whole */
  assert.equal('pieces' in (await lock()).lock, false);
});

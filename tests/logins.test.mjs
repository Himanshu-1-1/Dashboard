/* Logins (backend/logins.js) through the backend's routes, against a fake database. Synthetic people and passwords. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { dataKey, rootId, vhash } from '../backend/logins.js';
import { dataKeyFor, dataRootFrom, rootIdOf, verifierOf, vhashOf } from '../scripts/lock_kdf.mjs';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { ROOT, TEAM_PASS, authFor, loginEnv, seedLogins, verifierB64 } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const PW = { shruti: 'shruti-own-password-001', shruti2: 'shruti-new-password-002', devjet: 'devjet-own-password-003' };
const V = {};
const v = (k) => (V[k] = V[k] || verifierB64(PW[k] || k));

const setup = (over = {}) => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv(over) };
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'legal', 'activity', 'manage'], Team: [] });
  let clock = new Date('2026-12-11T15:00:00Z');
  const RealDate = Date;
  const call = async (method, path, { user = 'Mack', auth, body, ua } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (ua) headers['user-agent'] = ua;
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = auth || authFor(user); }
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock.getTime()])); } static now() { return clock.getTime(); } };
    try {
      const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
      return { status: res.status, json: await res.json() };
    } finally { globalThis.Date = RealDate; }
  };
  const signin = (body, ua) => call('POST', '/auth/signin', { user: null, body, ua });
  return { env, call, signin, later: (h) => { clock = new RealDate(clock.getTime() + h * 3600000); } };
};
const add = (call, name, pw, perms, tabs = null) => call('POST', '/logins/add', { body: { name, v: v(pw), perms, tabs } });
const idOf = async (call, name) => (await call('GET', '/logins')).json.people.find((p) => p.name === name && !p.removed_at).id;

test('the backend and the build work out the same keys from the root', async () => {
  const env = loginEnv();
  assert.equal(await dataKey(env, 3), dataKeyFor(ROOT, 3).toString('base64'));
  assert.notEqual(await dataKey(env, 3), await dataKey(env, 4));
  assert.equal(await rootId(env), rootIdOf(ROOT));
  const ver = verifierOf('any-password-at-all-01');
  assert.equal(await vhash(env, ver.toString('base64')), vhashOf(ROOT, ver));
});

test('a manager adds a person, who signs in with their password and gets the key for the epoch asked', async () => {
  const { call, signin } = setup();
  const added = await add(call, 'Shruti', 'shruti', ['zoho'], ['today', 'myday']);
  assert.equal(added.status, 200);
  assert.equal(added.json.rotated, false);
  const p = added.json.people.find((x) => x.name === 'Shruti');
  assert.deepEqual([p.perms, p.tabs, p.created_by], [['zoho'], ['today', 'myday'], 'Mack']);
  const r = await signin({ v: v('shruti'), epoch: 1, remember: true }, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0');
  assert.equal(r.status, 200);
  assert.deepEqual([r.json.user.name, r.json.user.perms, r.json.user.tabs, r.json.user.team, r.json.epoch], ['Shruti', ['zoho'], ['today', 'myday'], false, 1]);
  assert.equal(r.json.key, dataKeyFor(ROOT, 1).toString('base64'));
  const me = await call('GET', '/me', { user: 'Shruti', auth: r.json.token });
  assert.equal(me.status, 200);
  assert.deepEqual([me.json.perms, me.json.tabs, me.json.manage, me.json.can_legal], [['zoho'], ['today', 'myday'], false, false]);
  const s = await call('POST', '/auth/session', { user: 'Shruti', auth: r.json.token, body: { epoch: 1 } });
  assert.equal(s.status, 200);
  assert.equal(s.json.key, r.json.key);
  assert.equal((await call('POST', '/auth/session', { user: 'Shruti', auth: r.json.token, body: { epoch: 2 } })).status, 409, 'never a key for an epoch still to come');
  assert.equal((await call('GET', '/me', { user: 'Mack', auth: r.json.token })).status, 401, 'a token works only for its own name');
  const list = (await call('GET', '/logins')).json;
  assert.equal(list.people.find((x) => x.name === 'Shruti').devices[0].device, 'Chrome on Windows computer');
});

test('a wrong password is refused, and many in a row make sign-in wait', async () => {
  const { signin } = setup();
  const bad = await signin({ v: randomBytes(32).toString('base64') });
  assert.deepEqual([bad.status, bad.json.code], [401, 'wrong']);
  for (let i = 1; i < 30; i += 1) await signin({ v: randomBytes(32).toString('base64') });
  const wait = await signin({ v: randomBytes(32).toString('base64') });
  assert.deepEqual([wait.status, wait.json.code], [429, 'wait']);
  assert.equal((await signin({ v: 'not a verifier' })).status, 400);
});

test('the shared passcode signs in as Team, which can look but not manage, until a manager retires it', async () => {
  const { call, signin } = setup();
  const t = await signin({ v: verifierB64(TEAM_PASS), remember: true });
  assert.equal(t.status, 200);
  assert.deepEqual([t.json.user.name, t.json.user.team, t.json.user.perms], ['Team', true, []]);
  assert.equal((await call('GET', '/logins', { user: 'Team', auth: t.json.token })).status, 403);
  assert.equal((await call('POST', '/logins/add', { user: 'Team', auth: t.json.token, body: { name: 'X', v: v('shruti'), perms: [] } })).status, 403);
  const r = await call('POST', '/logins/retire-team', { body: {} });
  assert.equal(r.status, 200);
  assert.deepEqual([r.json.rotated, r.json.team.open, r.json.epoch], [true, false, 2]);
  const after = await call('POST', '/auth/session', { user: 'Team', auth: t.json.token, body: { epoch: 2 } });
  assert.deepEqual([after.status, after.json.code], [401, 'retired']);
  assert.equal((await signin({ v: verifierB64(TEAM_PASS) })).status, 401);
  assert.equal((await call('POST', '/logins/retire-team', { body: {} })).status, 409);
  assert.equal((await call('GET', '/health', { user: null })).json.team, false, 'health says the passcode is retired');
});

test('removing a person signs them out everywhere, moves the key on, and keeps them on the list as removed', async () => {
  const { call, signin } = setup();
  await add(call, 'Shruti', 'shruti', ['zoho']);
  const a = await signin({ v: v('shruti'), remember: true });
  const b = await signin({ v: v('shruti'), remember: false });
  const id = await idOf(call, 'Shruti');
  const r = await call('POST', '/logins/remove', { body: { id } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.json.rotated, r.json.epoch], [true, 2]);
  const gone = r.json.people.find((x) => x.name === 'Shruti');
  assert.deepEqual([Boolean(gone.removed_at), gone.removed_by, gone.devices.length], [true, 'Mack', 0]);
  for (const s of [a, b]) {
    const x = await call('POST', '/auth/session', { user: 'Shruti', auth: s.json.token, body: { epoch: 2 } });
    assert.deepEqual([x.status, x.json.code], [401, 'removed']);
  }
  assert.equal((await signin({ v: v('shruti') })).status, 401, 'the old password no longer signs in');
  assert.equal((await call('GET', '/me', { user: 'Shruti', auth: a.json.token })).status, 401);
  const back = await add(call, 'Shruti', 'shruti', []);
  assert.equal(back.status, 200, 'the name and even the password can be used again once removed');
});

test('a manager cannot remove themselves or give up managing; names and passwords stay unique', async () => {
  const { call } = setup();
  const me = await idOf(call, 'Mack');
  assert.deepEqual([(await call('POST', '/logins/remove', { body: { id: me } })).json.code], ['self']);
  assert.deepEqual([(await call('POST', '/logins/update', { body: { id: me, perms: ['zoho'], tabs: null } })).json.code], ['self']);
  assert.equal((await add(call, 'Shruti', 'shruti', [])).status, 200);
  assert.equal((await add(call, 'shruti', 'devjet', [])).status, 409, 'one active login a name');
  assert.equal((await add(call, 'Devjet', 'shruti', [])).json.code, 'password', 'one password a login');
  assert.equal((await call('POST', '/logins/add', { body: { name: 'Devjet', v: verifierB64(TEAM_PASS), perms: [] } })).json.code, 'password', 'never the shared passcode');
  assert.equal((await add(call, 'Team', 'devjet', [])).status, 400);
  assert.equal((await add(call, 'Deploy check', 'devjet', [])).status, 400);
  assert.equal((await add(call, 'Rob<script>', 'devjet', [])).status, 400);
  assert.equal((await add(call, 'Devjet', 'devjet', ['root'])).status, 400, 'only the four known permissions');
  assert.equal((await add(call, 'Devjet', 'devjet', [], [])).status, 400, 'at least one tab, or every tab');
  assert.equal((await add(call, 'Devjet', 'devjet', [], ['deals', 'Bad Tab'])).status, 400);
  assert.equal((await add(call, 'Devjet', 'devjet', [], ['deals'])).status, 200);
});

test('a change to what someone may do holds at their next request, and the log keeps who did it', async () => {
  const { call, signin } = setup();
  await add(call, 'Shruti', 'shruti', ['zoho', 'legal']);
  const s = await signin({ v: v('shruti') });
  assert.equal((await call('GET', '/me', { user: 'Shruti', auth: s.json.token })).json.can_legal, true);
  const id = await idOf(call, 'Shruti');
  const u = await call('POST', '/logins/update', { body: { id, perms: ['zoho'], tabs: ['today', 'acct'] } });
  assert.equal(u.json.rotated, false, 'what someone may do changes without moving the key on');
  const me = (await call('GET', '/me', { user: 'Shruti', auth: s.json.token })).json;
  assert.deepEqual([me.can_legal, me.tabs, me.pay], [false, ['today', 'acct'], true]);
  assert.equal((await call('POST', '/legal', { user: 'Shruti', auth: s.json.token, body: { text: 'x'.repeat(300) } })).status, 403);
  const log = (await call('GET', '/logins')).json.log;
  assert.deepEqual(log.slice(0, 2).map((l) => [l.by, l.action, l.target]), [['Mack', 'update', 'Shruti'], ['Mack', 'add', 'Shruti']]);
  assert.match(log[0].detail, /Changes Zoho; 2 tabs; all the data, with payroll/);
  /* Dec 15, 2026: hiding the Accounting tab takes payroll away, which is less data: the key moves on */
  const off = await call('POST', '/logins/update', { body: { id, perms: ['zoho'], tabs: ['today'] } });
  assert.deepEqual([off.json.rotated, off.json.people.find((p) => p.id === id).pay], [true, false]);
  assert.match(off.json.log[0].detail, /all the data; less data than before/);
  const s2 = await call('POST', '/auth/session', { user: 'Shruti', auth: s.json.token, body: { epoch: off.json.epoch } });
  assert.equal(s2.status, 200);
  assert.ok(!s2.json.keys || !s2.json.keys.pay, 'no payroll key any more');
});

test('a new password signs the person out everywhere; the new one works and the old one does not', async () => {
  const { call, signin } = setup();
  await add(call, 'Shruti', 'shruti', []);
  const s = await signin({ v: v('shruti') });
  const id = await idOf(call, 'Shruti');
  const r = await call('POST', '/logins/password', { body: { id, v: v('shruti2') } });
  assert.deepEqual([r.status, r.json.rotated, r.json.epoch], [200, true, 2]);
  assert.equal((await call('POST', '/auth/session', { user: 'Shruti', auth: s.json.token, body: { epoch: 2 } })).status, 401);
  assert.equal((await signin({ v: v('shruti') })).status, 401);
  const n = await signin({ v: v('shruti2'), epoch: 2 });
  assert.equal(n.status, 200);
  assert.equal(n.json.key, dataKeyFor(ROOT, 2).toString('base64'));
});

test('sign out everywhere ends a person’s sessions but keeps the manager’s own current one', async () => {
  const { call, signin } = setup();
  const mine = await idOf(call, 'Mack');
  const r = await call('POST', '/logins/signout', { body: { id: mine } });
  assert.deepEqual([r.status, r.json.rotated], [200, true]);
  assert.equal((await call('GET', '/me')).status, 200, 'the device the manager is using stays signed in');
  await add(call, 'Shruti', 'shruti', []);
  const s = await signin({ v: v('shruti') });
  await call('POST', '/logins/signout', { body: { id: await idOf(call, 'Shruti') } });
  const x = await call('POST', '/auth/session', { user: 'Shruti', auth: s.json.token, body: {} });
  assert.deepEqual([x.status, x.json.code], [401, 'signed_out']);
  assert.equal((await signin({ v: v('shruti') })).status, 200, 'their password still works');
});

test('a device not kept signed in lasts 12 hours; signing out ends the session at once', async () => {
  const { call, signin, later } = setup();
  await add(call, 'Shruti', 'shruti', []);
  const short = await signin({ v: v('shruti'), remember: false });
  const kept = await signin({ v: v('shruti'), remember: true });
  later(13);
  assert.equal((await call('GET', '/me', { user: 'Shruti', auth: short.json.token })).status, 401);
  assert.equal((await call('GET', '/me', { user: 'Shruti', auth: kept.json.token })).status, 200);
  assert.equal((await call('POST', '/auth/signout', { user: 'Shruti', auth: kept.json.token })).status, 200);
  assert.equal((await call('GET', '/me', { user: 'Shruti', auth: kept.json.token })).status, 401);
});

test('only a manager sees or changes logins; the deploy check and a look-only login are refused', async () => {
  const { call, signin } = setup();
  await add(call, 'Shruti', 'shruti', ['zoho', 'legal']);
  const s = await signin({ v: v('shruti') });
  assert.equal((await call('GET', '/logins', { user: 'Shruti', auth: s.json.token })).status, 403);
  assert.equal((await call('POST', '/logins/remove', { user: 'Shruti', auth: s.json.token, body: { id: 1 } })).status, 403);
  assert.equal((await call('GET', '/logins', { user: 'Deploy check' })).status, 403);
  assert.equal((await call('POST', '/logins/nonsense', { body: {} })).status, 404);
  assert.equal((await call('GET', '/logins', { user: 'Mack', auth: 'A'.repeat(43) })).status, 401);
});

test('health says which key root and epoch the build should lock with, and nothing private', async () => {
  const { call } = setup();
  const h = await call('GET', '/health', { user: null });
  assert.deepEqual([h.json.signin, h.json.epoch, h.json.root, h.json.team], [true, 1, rootIdOf(ROOT), true]);
  const none = setup({ DATA_ROOT: '' });
  const h2 = await none.call('GET', '/health', { user: null });
  assert.deepEqual([h2.json.signin, h2.json.root], [false, null]);
  const r = await none.signin({ v: v('shruti') });
  assert.deepEqual([r.status, r.json.code], [503, 'setup']);
});

test('the logins in DASH_USERS are carried over once, with what each may do, and sign in', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const root = dataRootFrom(pem);
  const dir = mkdtempSync(join(tmpdir(), 'seed-'));
  const run = (users) => {
    const out = join(dir, 'seed.sql');
    execFileSync(process.execPath, [join(HERE, '..', 'backend', 'derive.mjs'), 'seed-sql', out], { stdio: 'pipe', env: { PATH: process.env.PATH, MAIL_KEY: pem, DASH_USERS: JSON.stringify(users), DASH_PASSCODE: TEAM_PASS } });
    return readFileSync(out, 'utf8');
  };
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, DATA_ROOT: root.toString('base64') };
  env.DB.sqlite.exec(run({ Hemang: PW.shruti2, Shruti: PW.shruti, Devjet: PW.devjet }));
  env.DB.sqlite.exec(run({ Someone: 'someone-else-password-9' }));
  const rows = env.DB.sqlite.prepare('SELECT name, perms, created_by FROM users ORDER BY name').all();
  assert.deepEqual(rows.map((r) => [r.name, JSON.parse(r.perms), r.created_by]), [
    ['Devjet', [], 'Carried over'], ['Hemang', ['zoho', 'legal', 'activity', 'manage'], 'Carried over'], ['Shruti', ['zoho', 'legal'], 'Carried over'],
  ], 'the second run inserted nothing');
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM login_log WHERE action = 'import'").get().n, 1);
  const res = await worker.fetch(new Request('https://ask.test/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ v: v('shruti') }) }), env);
  const j = await res.json();
  assert.deepEqual([res.status, j.user.name, j.key], [200, 'Shruti', dataKeyFor(root, 1).toString('base64')]);
  assert.throws(() => run({ A: 'same-password-for-two', B: 'same-password-for-two' }), 'two people with one password are refused');
  assert.throws(() => run({ Team: 'a-password-long-enough' }));
});

test('a demo login can be renamed, which signs it out; a teammate cannot be renamed', async () => {
  const { call, signin } = setup();
  await call('POST', '/logins/add', { body: { name: 'Wrong Name', v: v('demo-pass-for-rename-01'), perms: [], tabs: null, roles: ['demo'] } });
  await add(call, 'Shruti', 'shruti', ['zoho']);
  const r = await signin({ v: v('demo-pass-for-rename-01'), epoch: 1, remember: true });
  assert.equal(r.status, 200);
  const id = await idOf(call, 'Wrong Name');
  const ren = await call('POST', '/logins/rename', { body: { id, name: 'Acme Demo' } });
  assert.equal(ren.status, 200);
  assert.ok(ren.json.people.some((p) => p.name === 'Acme Demo'));
  assert.ok(!ren.json.people.some((p) => p.name === 'Wrong Name' && !p.removed_at));
  assert.equal(ren.json.rotated, false, 'a demo login never held the data key');
  assert.match(ren.json.log[0].detail, /Renamed from Wrong Name/);
  assert.equal((await call('POST', '/auth/session', { user: 'Wrong Name', auth: r.json.token, body: { epoch: 1 } })).status, 401, 'signed out');
  const again = await signin({ v: v('demo-pass-for-rename-01'), epoch: 1, remember: true });
  assert.equal(again.json.user.name, 'Acme Demo', 'same password, new name');
  assert.equal((await call('POST', '/logins/rename', { body: { id: await idOf(call, 'Shruti'), name: 'Shruti S' } })).status, 400);
  assert.equal((await call('POST', '/logins/rename', { body: { id, name: 'Shruti' } })).status, 409);
});

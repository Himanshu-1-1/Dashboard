/* Roles and the data a login gets (backend/scope.js, Dec 11, 2026), through the backend's routes against a fake
   database. Synthetic people and passwords; nothing here is a real key. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { partKey } from '../backend/logins.js';
import { ROLES, PARTS, TAB_PARTS, rolesOf, scopeOf, narrowed } from '../backend/scope.js';
import { PART_NAMES, PART_DATASETS } from '../scripts/data_parts.mjs';
import { partKeyFor, dataKeyFor } from '../scripts/lock_kdf.mjs';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { ROOT, authFor, loginEnv, seedLogins, verifierB64 } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const V = {};
const v = (k) => (V[k] = V[k] || verifierB64(k + '-own-password-0001'));

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv() };
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'legal', 'activity', 'manage'], Shruti: ['zoho', 'legal'], Team: [] });
  let clock = new Date('2026-12-11T15:00:00Z');
  const RealDate = Date;
  const call = async (method, path, { user = 'Mack', auth, body } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = auth || authFor(user); }
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock.getTime()])); } static now() { return clock.getTime(); } };
    try {
      const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
      return { status: res.status, json: await res.json() };
    } finally { globalThis.Date = RealDate; }
  };
  const signin = (body) => call('POST', '/auth/signin', { user: null, body });
  return { env, call, signin, setClock: (iso) => { clock = new RealDate(iso); } };
};
const idOf = async (call, name) => (await call('GET', '/logins')).json.people.find((p) => p.name === name && !p.removed_at).id;
const epoch = async (call) => (await call('GET', '/logins')).json.epoch;

test('the rule: Sales, every tab or a sales tab gets all the data; anyone else gets their parts', () => {
  assert.deepEqual(rolesOf(null), ['sales'], 'a login made before roles existed is Sales');
  assert.deepEqual(rolesOf('["legal","nope"]'), ['legal']);
  assert.deepEqual(rolesOf('[]'), ['sales']);
  assert.deepEqual(scopeOf(['sales'], ['myday']), { full: true, parts: [] });
  assert.deepEqual(scopeOf(['accounting'], null), { full: true, parts: [] }, 'every tab is all the data');
  assert.deepEqual(scopeOf(['accounting'], ['myday', 'acct']), { full: false, parts: ['accounting'] });
  assert.deepEqual(scopeOf(['accounting'], ['myday']), { full: false, parts: ['accounting'] }, 'the role brings its own part');
  assert.deepEqual(scopeOf(['accounting'], ['myday', 'pipeline']), { full: false, parts: ['accounting', 'deals'] });
  assert.deepEqual(scopeOf(['legal'], ['myday', 'legal']), { full: false, parts: ['legal'] });
  assert.deepEqual(scopeOf(['accounting', 'legal'], ['acct']), { full: false, parts: ['accounting', 'legal'] });
  assert.deepEqual(scopeOf(['accounting'], ['myday', 'today']), { full: true, parts: [] }, 'B2B Today is a sales tab');
  assert.deepEqual(scopeOf(['accounting', 'sales'], ['acct']), { full: true, parts: [] });
  assert.equal(narrowed({ full: true, parts: [] }, { full: false, parts: ['accounting'] }), true);
  assert.equal(narrowed({ full: false, parts: ['accounting'] }, { full: true, parts: [] }), false);
  assert.equal(narrowed({ full: false, parts: ['accounting', 'deals'] }, { full: false, parts: ['accounting'] }), true);
  assert.equal(narrowed({ full: false, parts: ['accounting'] }, { full: false, parts: ['accounting', 'deals'] }), false);
  assert.deepEqual(PARTS, PART_NAMES, 'the backend hands out exactly the parts the build writes');
  assert.ok(Object.values(TAB_PARTS).flat().every((p) => PARTS.includes(p)));
  assert.deepEqual(Object.keys(PART_DATASETS), PART_NAMES);
  assert.deepEqual(ROLES, ['sales', 'accounting', 'legal', 'marketing', 'boxbyte', 'demo']);
  assert.deepEqual(scopeOf(['marketing'], ['myday']), { full: false, parts: [] }, 'Marketing with My day alone gets no shared part, only its own tasks');
});

test('the backend and the build work out the same part keys, and a part key is not the data key', async () => {
  for (const p of PARTS) assert.equal(await partKey(loginEnv(), 3, p), partKeyFor(ROOT, 3, p).toString('base64'));
  assert.notEqual(partKeyFor(ROOT, 3, 'accounting').toString('base64'), dataKeyFor(ROOT, 3).toString('base64'));
  assert.notEqual(partKeyFor(ROOT, 3, 'accounting').toString('base64'), partKeyFor(ROOT, 4, 'accounting').toString('base64'));
});

test('a login limited to the accounting data is handed only that key, at sign-in and on every load', async () => {
  const { call, signin } = setup();
  const added = await call('POST', '/logins/add', { body: { name: 'Devjet', v: v('devjet'), perms: [], tabs: ['myday', 'acct'], roles: ['accounting'] } });
  assert.equal(added.status, 200);
  const p = added.json.people.find((x) => x.name === 'Devjet');
  assert.deepEqual([p.roles, p.scope], [['accounting'], { full: false, parts: ['accounting'] }]);
  assert.deepEqual(added.json.roles.map((r) => r.key), ['sales', 'accounting', 'legal', 'marketing', 'boxbyte', 'demo']);
  assert.deepEqual(added.json.rules.parts, PARTS);
  const r = await signin({ v: v('devjet'), epoch: 1, remember: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.key, undefined, 'never the data key');
  assert.deepEqual(Object.keys(r.json.keys).sort(), ['accounting', 'pay', 'tasks-devjet'], 'its part, payroll because it sees the Accounting tab, and its own task list');
  assert.equal(r.json.keys.pay, partKeyFor(ROOT, 1, 'pay').toString('base64'));
  assert.equal(r.json.keys.accounting, partKeyFor(ROOT, 1, 'accounting').toString('base64'));
  assert.equal(r.json.keys['tasks-devjet'], partKeyFor(ROOT, 1, 'tasks-devjet').toString('base64'));
  assert.deepEqual(r.json.user.scope, { full: false, parts: ['accounting'] });
  assert.deepEqual(r.json.user.roles, ['accounting']);
  const s = await call('POST', '/auth/session', { user: 'Devjet', auth: r.json.token, body: { epoch: 1 } });
  assert.equal(s.status, 200);
  assert.equal(s.json.key, undefined);
  assert.deepEqual(Object.keys(s.json.keys).sort(), ['accounting', 'pay', 'tasks-devjet']);
  const me = await call('GET', '/me', { user: 'Devjet', auth: r.json.token });
  assert.deepEqual([me.json.roles, me.json.scope, me.json.can_acct, me.json.can_tick, me.json.can_change, me.json.can_save_drafts], [['accounting'], { full: false, parts: ['accounting'] }, true, true, false, false]);
  /* a full login is still handed the data key, as before, plus the key to its own task list and nobody else's */
  const mack = await call('POST', '/auth/session', { user: 'Mack', body: { epoch: 1 } });
  assert.equal(mack.json.key, dataKeyFor(ROOT, 1).toString('base64'));
  assert.deepEqual(Object.keys(mack.json.keys).sort(), ['pay', 'tasks-mack'], 'every tab includes Accounting, so payroll too');
  assert.equal(mack.json.keys['tasks-mack'], partKeyFor(ROOT, 1, 'tasks-mack').toString('base64'));
  /* the shared passcode has no task list */
  const team = await call('POST', '/auth/session', { user: 'Team', body: { epoch: 1 } });
  assert.equal(team.status, 200);
  assert.ok(!team.json.keys || !Object.keys(team.json.keys).length, 'the shared login holds no task list');
  assert.deepEqual(mack.json.user.roles, ['sales']);
});

test('a limited login is refused what is outside its data: changes, marks, saved messages, the activity log', async () => {
  const { call, signin } = setup();
  await call('POST', '/logins/add', { body: { name: 'Vansh', v: v('vansh'), perms: ['zoho', 'activity', 'legal'], tabs: ['myday'], roles: ['legal'] } });
  const t = (await signin({ v: v('vansh'), epoch: 1 })).json.token;
  const as = { user: 'Vansh', auth: t };
  for (const [m, path, body] of [['GET', '/changes'], ['GET', '/marks'], ['GET', '/drafts'], ['POST', '/drafts', { zid: '5000000000001', text: 'x' }], ['POST', '/marks', { kind: 'sent', ref: '5000000000001|2026-12-11', note: 'Email' }], ['POST', '/changes/undo', { id: 1 }]]) {
    const r = await call(m, path, { ...as, body });
    assert.equal(r.status, 403, `${m} ${path}`);
  }
  assert.equal((await call('GET', '/activity', as)).status, 404, 'the activity log needs all the data, whatever the tick says');
  const me = (await call('GET', '/me', as)).json;
  assert.deepEqual([me.can_change, me.can_activity, me.can_legal, me.can_acct, me.can_tick], [false, false, true, false, false]);
  assert.equal((await call('POST', '/prefs', { ...as, body: { key: 'start_tab', value: 'legal' } })).status, 200, 'their own settings still save');
  assert.equal((await call('GET', '/acct/ticks', as)).status, 403, 'legal data has no month-end checklist');
  /* Shruti, with all the data, is not affected */
  assert.equal((await call('GET', '/marks', { user: 'Shruti' })).status, 200);
  assert.equal((await call('GET', '/drafts', { user: 'Shruti' })).status, 200);
});

test('giving someone less data moves the data key on; more data, or a change of permissions only, does not', async () => {
  const { call } = setup();
  const id = await idOf(call, 'Shruti');
  assert.equal(await epoch(call), 1);
  const less = await call('POST', '/logins/update', { body: { id, perms: ['zoho', 'legal'], tabs: ['myday', 'acct'], roles: ['accounting'] } });
  assert.equal(less.status, 200);
  assert.equal(less.json.rotated, true);
  assert.equal(less.json.epoch, 2);
  assert.match(less.json.log[0].detail, /Accounting; Changes Zoho, Legal review; 2 tabs; only accounting data, with payroll; less data than before/);
  const more = await call('POST', '/logins/update', { body: { id, perms: ['zoho', 'legal'], tabs: ['myday', 'acct', 'deals'], roles: ['accounting'] } });
  assert.equal(more.json.rotated, false);
  assert.equal(more.json.epoch, 2);
  const fewer = await call('POST', '/logins/update', { body: { id, perms: ['zoho', 'legal'], tabs: ['myday', 'acct'], roles: ['accounting'] } });
  assert.equal(fewer.json.rotated, true, 'dropping the deals part is less data');
  const back = await call('POST', '/logins/update', { body: { id, perms: ['zoho'], tabs: null, roles: ['sales'] } });
  assert.equal(back.json.rotated, false);
  const same = await call('POST', '/logins/update', { body: { id, perms: ['zoho', 'legal'], tabs: null } });
  assert.equal(same.json.rotated, false, 'roles left out of an update are kept');
  assert.deepEqual(same.json.people.find((p) => p.id === id).roles, ['sales']);
  assert.equal((await call('POST', '/logins/update', { body: { id, perms: [], tabs: null, roles: [] } })).status, 400);
  assert.equal((await call('POST', '/logins/update', { body: { id, perms: [], tabs: null, roles: ['boss'] } })).status, 400);
  assert.equal((await call('POST', '/logins/update', { user: 'Shruti', body: { id, perms: [], tabs: null, roles: ['legal'] } })).status, 403, 'only a manager changes roles');
});

test('the month-end checklist: Accounting and managers tick, anyone with the accounting data reads', async () => {
  const { call, signin, setClock } = setup();
  await call('POST', '/logins/add', { body: { name: 'Devjet', v: v('devjet'), perms: [], tabs: ['myday', 'acct'], roles: ['accounting'] } });
  const dev = { user: 'Devjet', auth: (await signin({ v: v('devjet'), epoch: 1 })).json.token };
  const list = await call('GET', '/acct/ticks', dev);
  assert.equal(list.status, 200);
  assert.deepEqual([list.json.ticks, list.json.can_tick, list.json.items], [[], true, ['payroll', 'invoices']]);
  const done = await call('POST', '/acct/ticks', { ...dev, body: { period: '2027-01', item: 'payroll', done: true } });
  assert.equal(done.status, 200);
  assert.deepEqual(done.json.ticks.map((x) => [x.period, x.item, x.by]), [['2027-01', 'payroll', 'Devjet']]);
  /* Shruti has all the data but no Accounting role and does not manage logins: she reads, and cannot tick */
  const sh = await call('GET', '/acct/ticks', { user: 'Shruti' });
  assert.deepEqual([sh.status, sh.json.can_tick, sh.json.ticks.length], [200, false, 1]);
  assert.equal((await call('POST', '/acct/ticks', { user: 'Shruti', body: { period: '2027-01', item: 'invoices', done: true } })).status, 403);
  assert.equal((await call('POST', '/acct/ticks', { user: 'Team', body: { period: '2027-01', item: 'invoices', done: true } })).status, 403);
  /* a manager can */
  assert.equal((await call('POST', '/acct/ticks', { body: { period: '2027-01', item: 'invoices', done: true } })).status, 200);
  const undone = await call('POST', '/acct/ticks', { ...dev, body: { period: '2027-01', item: 'payroll', done: false } });
  assert.deepEqual(undone.json.ticks.map((x) => [x.item, x.by]), [['invoices', 'Mack']]);
  for (const body of [{ period: '2027-01', item: 'rent', done: true }, { period: '2027-13', item: 'payroll', done: true }, { period: '2027-04', item: 'payroll', done: true }, { period: '2026-11', item: 'payroll', done: true }]) {
    assert.equal((await call('POST', '/acct/ticks', { ...dev, body })).status, 400, JSON.stringify(body));
  }
  setClock('2027-02-03T15:00:00Z');
  assert.equal((await call('POST', '/acct/ticks', { ...dev, body: { period: '2027-04', item: 'payroll', done: true } })).status, 200, 'two months ahead is allowed');
  const log = (await call('GET', '/logins')).json;
  assert.ok(log.ok);
});

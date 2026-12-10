/* A person's own settings (backend/prefs.js through backend/worker.js) against a fake database. Synthetic only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const AUTH_KEY = Buffer.from('synthetic-auth-key-0123456789abcdef');
const TEAM_AUTH = Buffer.from('synthetic-team-auth-0123456789abcdef').toString('base64');
const authFor = (name) => createHmac('sha256', AUTH_KEY).update(name).digest('base64');
const ORIGIN = 'https://dash.example';

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_AUTH_KEY: AUTH_KEY.toString('base64'), ASK_TEAM_AUTH: TEAM_AUTH, ASK_ORIGINS: ORIGIN, CHANGE_ALLOW: 'Mack,Shruti,Hemang,Himanshu' };
  const call = async (method, path, { user = 'Shruti', body } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = user === 'Team' ? TEAM_AUTH : authFor(user); }
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const rows = () => env.DB.sqlite.prepare('SELECT * FROM prefs ORDER BY user, key').all();
  return { call, rows };
};

test('each named login keeps its own opening tab, changes it, and clears it', async () => {
  const { call, rows } = setup();
  assert.deepEqual((await call('GET', '/prefs')).json.prefs, {});
  const a = await call('POST', '/prefs', { body: { key: 'start_tab', value: 'today' } });
  assert.equal(a.status, 200);
  assert.deepEqual(a.json.prefs, { start_tab: 'today' });
  await call('POST', '/prefs', { user: 'Devjet', body: { key: 'start_tab', value: 'deals' } });
  await call('POST', '/prefs', { body: { key: 'start_tab', value: 'fn' } });
  assert.deepEqual(rows().map((r) => [r.user, r.key, r.value]), [['Devjet', 'start_tab', 'deals'], ['Shruti', 'start_tab', 'fn']]);
  assert.deepEqual((await call('GET', '/me')).json.prefs, { start_tab: 'fn' });
  assert.deepEqual((await call('GET', '/me', { user: 'Mack' })).json.prefs, {});
  const c = await call('POST', '/prefs', { body: { key: 'start_tab', value: '' } });
  assert.deepEqual(c.json.prefs, {});
  assert.deepEqual(rows().map((r) => r.user), ['Devjet']);
});

test('the shared login keeps no settings, and only known keys and well-formed values are stored', async () => {
  const { call, rows } = setup();
  assert.equal((await call('POST', '/prefs', { user: 'Team', body: { key: 'start_tab', value: 'today' } })).status, 403);
  assert.deepEqual((await call('GET', '/prefs', { user: 'Team' })).json.prefs, {});
  assert.equal((await call('POST', '/prefs', { body: { key: 'theme', value: 'dark' } })).status, 400);
  assert.equal((await call('POST', '/prefs', { body: { key: 'start_tab', value: '<script>' } })).status, 400);
  assert.equal((await call('POST', '/prefs', { body: { key: 'start_tab', value: 'a-very-long-tab-name-that-is-not-one' } })).status, 400);
  assert.equal((await call('POST', '/prefs', { user: '', body: { key: 'start_tab', value: 'today' } })).status, 401);
  assert.equal(rows().length, 0);
});

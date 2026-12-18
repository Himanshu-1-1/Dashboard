/* The Update data button's route (backend/refresh.js through backend/worker.js) against a fake database and GitHub. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';

const setup = (over = {}) => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, REFRESH_GH_TOKEN: 'tok', REFRESH_REPO: 'acme/dash', REFRESH_PRESS_GAP: '15', ...loginEnv(), ...over };
  seedLogins(env.DB.sqlite, { Shruti: ['zoho'], Devjet: [], Team: [] });
  const starts = [];
  const g = { refuse: false };
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith('https://api.github.com/repos/acme/dash/actions/workflows/refresh.yml/dispatches')) throw new Error('unexpected ' + u);
    starts.push(JSON.parse(init.body));
    return new Response(null, { status: g.refuse ? 500 : 204 });
  };
  const call = async (method, user) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = authFor(user); }
    const res = await worker.fetch(new Request('https://ask.test/refresh', { method, headers }), env, { waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  return { env, call, starts, g, restore: () => { globalThis.fetch = prev; } };
};

test('a named login starts one build; a second press inside 15 minutes starts nothing and says who and when', async () => {
  const s = setup();
  try {
    const a = await s.call('POST', 'Devjet');
    assert.equal(a.status, 200);
    assert.equal(a.json.state, 'started');
    assert.equal(a.json.last.by, 'Devjet');
    assert.equal(Date.parse(a.json.next_at) - Date.parse(a.json.last.at), 15 * 60000);
    const b = await s.call('POST', 'Shruti');
    assert.equal(b.json.state, 'wait');
    assert.equal(b.json.last.by, 'Devjet');
    assert.equal(s.starts.length, 1);
    assert.deepEqual(s.starts[0], { ref: 'main' });
    const st = await s.call('GET', 'Shruti');
    assert.equal(st.json.can, true);
    assert.equal(st.json.last.by, 'Devjet');
    /* the press also covers a rebuild a Zoho change was waiting for */
    const due = s.env.DB.sqlite.prepare("SELECT v FROM kv WHERE k = 'rebuild_due'").get();
    assert.ok(!due || due.v === '0');
  } finally { s.restore(); }
});

test('after the gap a new press starts another build', async () => {
  const s = setup();
  try {
    await s.call('POST', 'Shruti');
    s.env.DB.sqlite.prepare("UPDATE kv SET exp = exp - 16 * 60000 WHERE k = 'manual_refresh'").run();
    const b = await s.call('POST', 'Devjet');
    assert.equal(b.json.state, 'started');
    assert.equal(s.starts.length, 2);
  } finally { s.restore(); }
});

test('the shared passcode may not press it, and GitHub refusing gives the slot back', async () => {
  const s = setup();
  try {
    const t = await s.call('POST', 'Team');
    assert.equal(t.status, 403);
    assert.equal((await s.call('GET', 'Team')).json.can, false);
    s.g.refuse = true;
    const f = await s.call('POST', 'Shruti');
    assert.equal(f.status, 502);
    assert.equal(s.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM kv WHERE k = 'manual_refresh'").get().n, 0);
    s.g.refuse = false;
    assert.equal((await s.call('POST', 'Shruti')).json.state, 'started');
  } finally { s.restore(); }
});

test('without the GitHub token nothing can start', async () => {
  const s = setup({ REFRESH_GH_TOKEN: '' });
  try {
    assert.equal((await s.call('GET', 'Shruti')).json.can, false);
    assert.equal((await s.call('POST', 'Shruti')).status, 503);
  } finally { s.restore(); }
});

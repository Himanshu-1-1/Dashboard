/* The team's list of who signed up for the free demo (backend/freedemo.js through backend/worker.js), and making a Zoho
   contact of one of them (backend/newcontact.js). Two fake databases and a fake Zoho; everybody here is made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins } from './helpers/logins.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://dash.example';
const setup = ({ free = true } = {}) => {
  const env = { DB: fakeD1(join(ROOT, 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv(), ZOHO_WRITE_CLIENT_ID: 'id', ZOHO_WRITE_CLIENT_SECRET: 'secret', ZOHO_WRITE_REFRESH_TOKEN: 'refresh', ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.test', ZOHO_API_DOMAIN: 'https://api.zoho.test' };
  if (free) env.FREE_DB = fakeD1(join(ROOT, 'free-demo', 'worker', 'schema.sql'));
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'manage'], Shruti: ['zoho'], Looker: [], Counter: ['zoho'], Prospect: [], Team: [] });
  const role = (name, roles, tabs) => { const id = Number(env.DB.sqlite.prepare('SELECT id FROM users WHERE name = ?').get(name).id); env.DB.sqlite.prepare('UPDATE users SET tabs = ? WHERE id = ?').run(JSON.stringify(tabs), id); env.DB.sqlite.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?, ?, ?, ?)').run(id, JSON.stringify(roles), '2026-12-14T00:00:00Z', 'Test'); };
  role('Counter', ['accounting'], ['acct']); role('Prospect', ['demo'], ['myday']);
  const add = (o) => { const v = { name: 'Dana Cole', email: 'dana@northline.example', first_at: '2026-12-30T05:00:00.000Z', asked_at: '2026-12-30T05:00:00.000Z', ...o }; const k = Object.keys(v); env.FREE_DB.sqlite.prepare(`INSERT INTO visitors (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...Object.values(v)); return Number(env.FREE_DB.sqlite.prepare('SELECT MAX(id) AS id FROM visitors').get().id); };
  const zoho = { posts: [], contacts: [] };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url); const reply = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (u.host === 'accounts.zoho.test') return reply({ access_token: 'tok', expires_in: 3600 }); if (u.host !== 'api.zoho.test') throw new Error('unexpected call to ' + url);
    const mod = u.pathname.split('/')[3]; if ((init.method || 'GET') === 'GET') { const hits = mod === 'Contacts' && u.searchParams.get('email') ? zoho.contacts.filter((c) => c.Email === u.searchParams.get('email')) : []; return hits.length ? reply({ data: hits }) : reply(null, 204); }
    const row = JSON.parse(init.body).data[0]; const id = '51000000000000009' + (zoho.posts.length + 10); zoho.posts.push({ mod, id, ...row }); return reply({ data: [{ code: 'SUCCESS', details: { id } }] }, 201);
  };
  const call = async (method, path, { user = 'Mack', body } = {}) => { const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-cc-user': user, 'x-cc-auth': authFor(user) }, body: body ? JSON.stringify(body) : undefined }), env); return { status: res.status, json: await res.json() }; };
  return { env, add, zoho, call };
};

test('a login with all the data sees who signed up, newest first, and nothing that opens their demo', async () => {
  const { add, call } = setup();
  add({ opened_at: '2026-12-30T05:04:00.000Z', seen_at: '2026-12-30T06:00:00.000Z', visits: 2, secs: 840, changes: 5, books: 1, firm: 'Northline', site: 'northline.io', how: 'New inquiry, Site visit, Signed', typed: 'They call us', setup: '{"steps":[]}', logo: 'data:image/png;base64,AAAA' }); add({ email: 'sam@other.example', name: 'Sam Reed', asked_at: '2026-12-31T05:00:00.000Z' });
  const r = await call('GET', '/free-demo', { user: 'Looker' }); assert.equal(r.status, 200); assert.equal(r.json.on, true); assert.equal(r.json.can_remove, false);
  assert.deepEqual(r.json.people.map((p) => p.name), ['Sam Reed', 'Dana Cole']); const d = r.json.people[1]; assert.deepEqual([d.firm, d.how, d.typed, d.visits, d.secs, d.changes, d.books, d.logo, d.zoho], ['Northline', 'New inquiry, Site visit, Signed', 'They call us', 2, 840, 5, 1, true, null]);
  assert.ok(!('setup' in d) && !JSON.stringify(r.json).includes('base64')); assert.equal((await call('GET', '/free-demo')).json.can_remove, true);
  for (const user of ['Counter', 'Prospect', 'Team', 'Deploy check']) assert.equal((await call('GET', '/free-demo', { user })).status, 403, user);
});

test('before the free demo is deployed the list is simply empty', async () => {
  assert.deepEqual((await setup({ free: false }).call('GET', '/free-demo')).json, { ok: true, on: false, can_remove: true, people: [] });
  const { env, call } = setup(); env.FREE_DB.sqlite.exec('DROP TABLE visitors'); assert.deepEqual((await call('GET', '/free-demo')).json.people, []);
});

test('removing somebody takes everything the demo kept of them, and only a manager can', async () => {
  const { env, add, call } = setup(); const id = add(); const other = add({ email: 'sam@other.example' });
  [id, other].forEach((v) => { env.FREE_DB.sqlite.prepare('INSERT INTO passes (visitor, link, pass, at, link_until) VALUES (?, ?, ?, ?, ?)').run(v, 'l' + v, 'p', 'x', 1); env.FREE_DB.sqlite.prepare('INSERT INTO sessions (id, visitor, at, until) VALUES (?, ?, ?, ?)').run('s' + v, v, 'x', 1); });
  assert.equal((await call('POST', '/free-demo/remove', { user: 'Shruti', body: { id } })).status, 403); assert.equal((await call('POST', '/free-demo/remove', { body: { id: 'x' } })).status, 400);
  assert.equal((await call('POST', '/free-demo/remove', { body: { id } })).status, 200); for (const [t, c] of [['visitors', 'id'], ['passes', 'visitor'], ['sessions', 'visitor']]) assert.deepEqual(env.FREE_DB.sqlite.prepare(`SELECT ${c} AS v FROM ${t}`).all().map((r) => r.v), [other], t);
  assert.equal((await call('POST', '/free-demo/remove', { body: { id } })).status, 404);
});

test('a sign-up becomes a Zoho contact that says how they sell, from the demo’s own record and not from the page', async () => {
  const { env, add, call, zoho } = setup(); const id = add({ firm: 'Northline', how: 'New inquiry, Site visit, Signed', typed: 'They call us, we visit' });
  const make = (value, key, user = 'Shruti') => call('POST', '/changes', { user, body: { kind: 'contact_create', key, value } });
  const r = await make({ first: 'Dana', last: 'Cole', company: 'Northline', email: 'dana@northline.example', icp: true, b2b: false, priority: '3', demo: id, how: 'made up by the page' }, 'fd-key-0001'); assert.equal(r.status, 200, JSON.stringify(r.json));
  const c = zoho.posts.find((p) => p.mod === 'Contacts'); assert.deepEqual([c.First_Name, c.Email, c.Priority, c.Tag, c.LinkedIn], ['Dana', 'dana@northline.example', '3', [{ name: '2026ICP' }], undefined]);
  assert.match(c.Description, /^Added from the dashboard by Shruti on [A-Z][a-z]{2} \d+, \d{4}: they signed up for the free demo on Dec 29, 2026\. How they sell: New inquiry, Site visit, Signed\. In their words: They call us, we visit$/); assert.ok(!c.Description.includes('LinkedIn'));
  const row = env.FREE_DB.sqlite.prepare('SELECT zoho, zoho_by FROM visitors').get(); assert.deepEqual([row.zoho, row.zoho_by], [c.id, 'Shruti']); assert.equal((await call('GET', '/free-demo')).json.people[0].zoho, c.id);
  const again = await make({ first: 'Dana', last: 'Other', demo: id }, 'fd-key-0002'); assert.deepEqual([again.status, again.json.record], [409, c.id], 'nobody is added twice');
  assert.equal((await make({ first: 'A', last: 'B', demo: 999 }, 'fd-key-0003')).status, 404); assert.equal((await make({ first: 'A', last: 'B', demo: id }, 'fd-key-0004', 'Looker')).status, 403);
  zoho.contacts.push({ id: '5100000000000000777', First_Name: 'Sam', Last_Name: 'Reed', Email: 'sam@other.example' }); const two = add({ email: 'sam@other.example', name: 'Sam Reed' }); const dup = await make({ first: 'Sam', last: 'Reed', email: 'sam@other.example', demo: two }, 'fd-key-0005'); assert.deepEqual([dup.status, dup.json.record], [409, '5100000000000000777']);
  const both = add({ email: 'lee@third.example', name: 'Lee Park' }); await make({ first: 'Lee', last: 'Park', icp: true, b2b: true, demo: both }, 'fd-key-0006'); assert.deepEqual(zoho.posts.at(-1).Tag, [{ name: 'May 2026 - 100 B2B' }, { name: '2026ICP' }]);
});

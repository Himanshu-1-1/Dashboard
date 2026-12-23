/* Changes to Zoho from the dashboard (backend/zoho.js through backend/worker.js), against a fake database, a fake
   Zoho and a fake GitHub. Synthetic records only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins, ROOT } from './helpers/logins.mjs';
import { jobAuthOf } from '../scripts/lock_kdf.mjs';
import { mergeCaps, normCaps } from '../backend/caps.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEAM_AUTH = authFor('Team');
const ORIGIN = 'https://dash.example';
const C1 = '5000000000000000001'; const T1 = '5000000000000000101'; const E1 = '5000000000000000201'; const E2 = '5000000000000000202'; const A1 = '5000000000000000301';

const setup = (over = {}) => {
  const zoho = {
    Contacts: { [C1]: { id: C1, Priority: '3', LI_Connect: 'Requested', Assigned: null, Relationship_Type: ['Founder Network'] } },
    Tasks: { [T1]: { id: T1, Status: 'Not Started', Due_Date: '2026-12-01', Who_Id: { id: C1, name: 'Ann Example' } } },
    Events: { [E1]: { id: E1, Meeting_Status: 'Scheduled', Start_DateTime: '2026-12-01T10:00:00-06:00', Who_Id: { id: C1 } }, [E2]: { id: E2, Meeting_Status: null, Start_DateTime: '2099-01-01T10:00:00-06:00', Who_Id: null } },
    Accounts: { [A1]: { id: A1 } },
    Deals: {},
  };
  const seen = { tags: [], tagRefuse: null, token: 0, puts: [], posts: [], gets: 0, github: [], refuse: null, down: false, expireOnce: false };
  const env = {
    DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv(),
    ZOHO_WRITE_CLIENT_ID: 'id', ZOHO_WRITE_CLIENT_SECRET: 'secret', ZOHO_WRITE_REFRESH_TOKEN: 'refresh',
    ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.test', ZOHO_API_DOMAIN: 'https://api.zoho.test', ...over,
  };
  seedLogins(env.DB.sqlite, { Mack: ['zoho'], Shruti: ['zoho'], Devjet: [], Team: [] });
  const reply = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host === 'accounts.zoho.test') { seen.token += 1; return reply(200, { access_token: 'tok' + seen.token, expires_in: 3600 }); }
    if (u.host === 'api.github.com') { seen.github.push(u.pathname); return new Response(null, { status: 204 }); }
    if (u.host !== 'api.zoho.test') throw new Error('unexpected call to ' + url);
    if (seen.down) throw new Error('network down');
    if (seen.expireOnce) { seen.expireOnce = false; return reply(401, { code: 'INVALID_TOKEN' }); }
    assert.match(init.headers.authorization, /^Zoho-oauthtoken tok\d+$/);
    const [, , , mod, id] = u.pathname.split('/');
    if (init.method === 'GET') {
      seen.gets += 1;
      const rec = zoho[mod] && zoho[mod][id];
      if (!rec) return reply(204, null);
      const want = u.searchParams.get('fields').split(',');
      return reply(200, { data: [Object.fromEntries([['id', rec.id], ...want.filter((f) => f in rec).map((f) => [f, rec[f]])])] });
    }
    const tagAct = u.pathname.split('/')[6];
    if (init.method === 'POST' && tagAct) {
      const names = JSON.parse(init.body).tags.map((t) => t.name);
      seen.tags.push({ mod, id, act: tagAct, names });
      if (seen.tagRefuse) return reply(401, { code: seen.tagRefuse, message: 'scope', status: 'error' });
      const rec = zoho[mod][id]; const cur = (rec.Tag || []).map((t) => t.name);
      rec.Tag = (tagAct === 'add_tags' ? [...new Set([...cur, ...names])] : cur.filter((n) => !names.includes(n))).map((name) => ({ name }));
      return reply(200, { data: [{ code: 'SUCCESS', details: { id }, status: 'success' }] });
    }
    const row = JSON.parse(init.body).data[0];
    if (seen.refuse) return reply(400, { data: [{ code: seen.refuse, details: { api_name: 'Priority' }, status: 'error' }] });
    if (init.method === 'PUT') { seen.puts.push({ mod, id, row }); Object.assign(zoho[mod][id], row); return reply(200, { data: [{ code: 'SUCCESS', details: { id }, status: 'success' }] }); }
    if (init.method === 'POST' && mod === 'Deals') { const nid = '50000000000000009' + String(seen.posts.length).padStart(2, '0'); seen.posts.push(row); zoho.Deals[nid] = { id: nid, ...row }; return reply(201, { data: [{ code: 'SUCCESS', details: { id: nid }, status: 'success' }] }); }
    throw new Error('unexpected ' + init.method + ' ' + u.pathname);
  };
  const waits = [];
  const ctx = { waitUntil: (p) => { waits.push(p); } };
  const call = async (method, path, { user = 'Shruti', auth, body, job } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (job) headers['x-cc-job'] = job;
    else if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = auth || (user === 'Team' ? TEAM_AUTH : authFor(user)); }
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, ctx);
    await Promise.all(waits.splice(0));
    return { status: res.status, json: await res.json() };
  };
  const log = () => env.DB.sqlite.prepare('SELECT id, user, kind, record, about, field, old, new, state, error, undo_of, undone_by FROM changes ORDER BY id').all();
  return { env, zoho, seen, call, log };
};

test('one field changes in Zoho, is logged with who and the old value, and shows in the list', async () => {
  const { zoho, seen, call, log } = setup();
  const r = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1', expect: '3', key: 'key-0001-abcd' } });
  assert.equal(r.status, 200);
  assert.equal(zoho.Contacts[C1].Priority, '1');
  assert.deepEqual(seen.puts, [{ mod: 'Contacts', id: C1, row: { id: C1, Priority: '1' } }]);
  assert.deepEqual({ by: r.json.change.by, kind: r.json.change.kind, record: r.json.change.record, about: r.json.change.about, old: r.json.change.old, new: r.json.change.new }, { by: 'Shruti', kind: 'contact_priority', record: C1, about: C1, old: '3', new: '1' });
  const rows = log();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'done');
  const list = await call('GET', '/changes', { user: 'Devjet' });
  assert.equal(list.json.changes.length, 1);
  assert.equal(list.json.can_change, false);
  assert.deepEqual(list.json.options.priority, ['1', '3', '5', '9', '11', '33', '99']);
  assert.equal((await call('GET', '/changes')).json.can_change, true);
});

test('the same request sent twice changes Zoho once', async () => {
  const { seen, call, log } = setup();
  const body = { kind: 'contact_li', id: C1, value: 'Connected', key: 'key-0002-abcd' };
  const a = await call('POST', '/changes', { body });
  const b = await call('POST', '/changes', { body });
  assert.equal(seen.puts.length, 1);
  assert.equal(b.json.repeated, true);
  assert.equal(b.json.change.id, a.json.change.id);
  assert.equal((await call('POST', '/changes', { user: 'Mack', body })).status, 409);
  assert.equal(log().length, 1);
});

test('only named people who are allowed can change; the shared login, the accountant and a stranger cannot', async () => {
  const { seen, call, log } = setup();
  const body = { kind: 'contact_priority', id: C1, value: '1' };
  assert.equal((await call('POST', '/changes', { user: 'Team', body })).status, 403);
  assert.equal((await call('POST', '/changes', { user: 'Devjet', body })).status, 403);
  assert.equal((await call('POST', '/changes', { user: 'Deploy check', body })).status, 403);
  assert.equal((await call('POST', '/changes', { user: 'Mack', auth: authFor('Shruti'), body })).status, 401);
  assert.equal((await call('POST', '/changes', { user: null, body })).status, 401);
  assert.equal((await call('POST', '/changes/undo', { user: 'Team', body: { id: 1 } })).status, 403);
  assert.equal(seen.puts.length + seen.gets, 0);
  assert.equal(log().length, 0);
});

test('a value outside the field’s own list never reaches Zoho', async () => {
  const { seen, call } = setup();
  for (const body of [
    { kind: 'contact_priority', id: C1, value: '2' }, { kind: 'contact_priority', id: C1, value: null }, { kind: 'contact_li', id: C1, value: 'Pending' },
    { kind: 'contact_assigned', id: C1, value: 'Himanshu' }, { kind: 'contact_roles', id: C1, value: ['Founder Network', 'Supplier'] }, { kind: 'contact_roles', id: C1, value: 'Client' },
    { kind: 'task_due', id: T1, value: '2026-02-31' }, { kind: 'task_due', id: T1, value: '2040-01-01' }, { kind: 'contact_delete', id: C1 }, { kind: 'contact_priority', id: 'abc', value: '1' },
    { kind: 'contact_priority', id: C1, value: '1', key: 'x' },
  ]) assert.equal((await call('POST', '/changes', { body })).status, 400, JSON.stringify(body));
  assert.equal(seen.puts.length, 0);
});

test('a record that changed in Zoho since the page loaded is left alone, and the current value comes back', async () => {
  const { zoho, seen, call, log } = setup();
  zoho.Contacts[C1].Priority = '9';
  const r = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1', expect: '3' } });
  assert.equal(r.status, 409);
  assert.equal(r.json.code, 'moved');
  assert.equal(r.json.current, '9');
  assert.equal(seen.puts.length, 0);
  assert.equal(log().length, 0);
  const same = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '9' } });
  assert.equal(same.json.unchanged, true);
  assert.equal(seen.puts.length, 0);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: '5000000000000000999', value: '1' } })).status, 404);
});

test('a Relationship Type value the dashboard cannot set is kept when the roles are written, and comes back on undo', async () => {
  const { zoho, call } = setup();
  zoho.Contacts[C1].Relationship_Type = ['Founder Network', 'Supplier'];
  const r = await call('POST', '/changes', { body: { kind: 'contact_roles', id: C1, value: ['Client'], expect: ['Supplier', 'Founder Network'] } });
  assert.equal(r.status, 200);
  assert.deepEqual(zoho.Contacts[C1].Relationship_Type, ['Client', 'Supplier']);
  assert.deepEqual(r.json.change.old, ['Founder Network', 'Supplier']);
  const same = await call('POST', '/changes', { body: { kind: 'contact_roles', id: C1, value: ['Client'] } });
  assert.equal(same.json.unchanged, true);
  assert.equal((await call('POST', '/changes/undo', { body: { id: r.json.change.id } })).status, 200);
  assert.deepEqual(zoho.Contacts[C1].Relationship_Type, ['Founder Network', 'Supplier']);
});

test('roles, owner, task and meeting changes each write one field, and clearing works', async () => {
  const { zoho, seen, call } = setup({ CHANGE_ASSIGNED: 'Mack,Shruti,Hemang,Himanshu' });
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_roles', id: C1, value: ['Client', 'Founder Network', 'Client'], expect: ['Founder Network'] } })).status, 200);
  assert.deepEqual(zoho.Contacts[C1].Relationship_Type, ['Client', 'Founder Network']);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_assigned', id: C1, value: 'Himanshu', expect: null } })).status, 200);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_li', id: C1, value: null } })).status, 200);
  assert.equal(zoho.Contacts[C1].LI_Connect, null);
  const t = await call('POST', '/changes', { body: { kind: 'task_done', id: T1, expect: 'Not Started' } });
  assert.equal(zoho.Tasks[T1].Status, 'Completed');
  assert.equal(t.json.change.about, C1);
  assert.equal((await call('POST', '/changes', { body: { kind: 'task_due', id: T1, value: '2026-12-20' } })).status, 200);
  assert.equal(zoho.Tasks[T1].Due_Date, '2026-12-20');
  assert.equal((await call('POST', '/changes', { body: { kind: 'meeting_done', id: E1 } })).status, 200);
  assert.equal(zoho.Events[E1].Meeting_Status, 'Completed');
  const future = await call('POST', '/changes', { body: { kind: 'meeting_done', id: E2 } });
  assert.equal(future.status, 409);
  assert.equal(zoho.Events[E2].Meeting_Status, null);
  assert.ok(seen.puts.every((p) => Object.keys(p.row).length === 2 && p.row.id === p.id));
});

test('a deal’s Amount and Next Step are each written on their own, empty reads the same as Zoho’s 0, and undo puts them back', async () => {
  const D1 = '5000000000000000401';
  const { zoho, seen, call, log } = setup();
  zoho.Deals[D1] = { id: D1, Amount: 0, Next_Step: null, Stage: 'Discovery' };
  let r = await call('POST', '/changes', { body: { kind: 'deal_amount', id: D1, value: 12500.5, expect: null } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.json.change.old, r.json.change.new, r.json.change.field, r.json.change.record], [null, 12500.5, 'Amount', D1]);
  assert.deepEqual(seen.puts.at(-1), { mod: 'Deals', id: D1, row: { id: D1, Amount: 12500.5 } });
  r = await call('POST', '/changes', { body: { kind: 'deal_next', id: D1, value: '  Send the revised\n scope  ', expect: '' } });
  assert.equal(r.status, 200);
  assert.deepEqual(seen.puts.at(-1).row, { id: D1, Next_Step: 'Send the revised scope' });
  /* the page showed another amount than Zoho holds: nothing is written */
  r = await call('POST', '/changes', { body: { kind: 'deal_amount', id: D1, value: 9000, expect: 5000 } });
  assert.deepEqual([r.status, r.json.code, r.json.current], [409, 'moved', 12500.5]);
  /* not amounts, and a step longer than the field holds */
  for (const value of [0, -5, '12,000', 6e7]) assert.equal((await call('POST', '/changes', { body: { kind: 'deal_amount', id: D1, value } })).status, 400);
  r = await call('POST', '/changes', { body: { kind: 'deal_next', id: D1, value: 'x'.repeat(101) } });
  assert.equal(r.status, 400); assert.match(r.json.error, /100 characters/);
  /* undo, then clearing one */
  const amt = log().find((c) => c.field === 'Amount');
  r = await call('POST', '/changes/undo', { body: { id: amt.id } });
  assert.equal(r.status, 200); assert.equal(zoho.Deals[D1].Amount, null);
  r = await call('POST', '/changes', { body: { kind: 'deal_next', id: D1, value: null, expect: 'Send the revised scope' } });
  assert.equal(r.status, 200); assert.equal(zoho.Deals[D1].Next_Step, null);
  assert.equal((await call('POST', '/changes', { user: 'Devjet', body: { kind: 'deal_amount', id: D1, value: 5 } })).status, 403);
  r = await call('GET', '/changes');
  assert.equal(r.json.options.next_max, 100);
  assert.equal(r.json.changes.filter((c) => c.kind === 'deal_amount').length, 2);
});

test('undo writes the old value back once, and refuses when Zoho has moved on', async () => {
  const { zoho, call, log } = setup();
  const a = await call('POST', '/changes', { body: { kind: 'task_done', id: T1 } });
  const u = await call('POST', '/changes/undo', { user: 'Mack', body: { id: a.json.change.id } });
  assert.equal(u.status, 200);
  assert.equal(zoho.Tasks[T1].Status, 'Not Started');
  assert.equal(u.json.change.by, 'Mack');
  assert.equal(u.json.change.undo_of, a.json.change.id);
  const rows = log();
  assert.equal(rows[0].undone_by, rows[1].id);
  assert.equal((await call('POST', '/changes/undo', { body: { id: a.json.change.id } })).status, 409);
  assert.equal((await call('POST', '/changes/undo', { body: { id: u.json.change.id } })).status, 400);
  const b = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } });
  zoho.Contacts[C1].Priority = '99';
  const late = await call('POST', '/changes/undo', { body: { id: b.json.change.id } });
  assert.equal(late.status, 409);
  assert.equal(late.json.current, '99');
  assert.equal(zoho.Contacts[C1].Priority, '99');
  assert.equal((await call('POST', '/changes/undo', { body: { id: 999 } })).status, 404);
});

test('a new deal is created once at Identify with its required fields, and cannot be removed from here', async () => {
  const { seen, call, log } = setup();
  const value = { name: 'Example Co: ERP clean-up', types: ['Time & Material'], branding: 'Tech Transpire', account_id: A1, contact_id: C1, next_step: 'Send the proposal', description: 'From the Dec call.' };
  const r = await call('POST', '/changes', { body: { kind: 'deal_create', value, key: 'key-0003-abcd' } });
  assert.equal(r.status, 200);
  assert.deepEqual(seen.posts, [{ Deal_Name: value.name, Stage: 'Identify', Deal_Type: ['Time & Material'], Branding: 'Tech Transpire', Account_Name: { id: A1 }, Contact_Name: { id: C1 }, Next_Step: 'Send the proposal', Description: 'From the Dec call.' }]);
  assert.match(r.json.change.record, /^\d{19}$/);
  assert.equal(r.json.change.about, C1);
  assert.equal((await call('POST', '/changes', { body: { kind: 'deal_create', value: { ...value, name: 'EXAMPLE CO: ERP clean-up' } } })).status, 409);
  for (const bad of [{ ...value, types: [] }, { ...value, types: ['Retainer'] }, { ...value, branding: 'Akhani' }, { ...value, account_id: '' }, { ...value, name: 'ab' }, { ...value, account_id: '5000000000000000999', name: 'Other deal' }, { ...value, stage: 'Closed', name: 'x'.repeat(121) }])
    assert.ok([400, 404].includes((await call('POST', '/changes', { body: { kind: 'deal_create', value: bad } })).status), JSON.stringify(bad).slice(0, 80));
  assert.equal(seen.posts.length, 1);
  assert.equal((await call('POST', '/changes/undo', { body: { id: r.json.change.id } })).status, 400);
  assert.equal(log().filter((x) => x.state === 'done').length, 1);
});

test('when Zoho refuses or cannot be reached, the log says so and nothing is reported as changed', async () => {
  const { zoho, seen, call, log } = setup();
  seen.refuse = 'INVALID_DATA';
  const r = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } });
  assert.equal(r.status, 502);
  assert.match(r.json.error, /INVALID_DATA \(Priority\)/);
  assert.equal(zoho.Contacts[C1].Priority, '3');
  assert.deepEqual(log().map((x) => [x.state, x.error]), [['failed', 'INVALID_DATA (Priority)']]);
  seen.refuse = null; seen.down = true;
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } })).status, 502);
  seen.down = false;
  assert.equal((await call('GET', '/changes')).json.changes.length, 0);
});

test('the Zoho token is asked for once and reused, and renewed when Zoho says it expired', async () => {
  const { seen, call } = setup();
  await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } });
  await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '5' } });
  const before = seen.token;
  assert.ok(before <= 1);
  seen.expireOnce = true;
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '9' } })).status, 200);
  assert.equal(seen.token, before + 1);
});

test('without the Zoho secrets changes are off, and a daily limit stops a runaway', async () => {
  const off = setup({ ZOHO_WRITE_REFRESH_TOKEN: '' });
  assert.equal((await off.call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } })).status, 503);
  assert.equal((await off.call('GET', '/me')).json.can_change, false);
  const { call } = setup({ CHANGE_PER_DAY: '2' });
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } })).status, 200);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '5' } })).status, 200);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '9' } })).status, 429);
  assert.equal((await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_priority', id: C1, value: '9' } })).status, 200);
});

test('with a GitHub token a change asks for one rebuild, and a second change inside the gap waits its turn', async () => {
  const { seen, call, env } = setup({ REFRESH_GH_TOKEN: 'ghp_test', REFRESH_REPO: 'owner/repo', REFRESH_MIN_GAP: '5' });
  await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } });
  assert.deepEqual(seen.github, ['/repos/owner/repo/actions/workflows/refresh.yml/dispatches']);
  await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '5' } });
  await call('GET', '/changes');
  assert.equal(seen.github.length, 1);
  env.DB.sqlite.prepare("UPDATE kv SET exp = exp - 600000 WHERE k = 'rebuild_at'").run();
  await call('GET', '/changes');
  assert.equal(seen.github.length, 2);
  await call('GET', '/changes');
  assert.equal(seen.github.length, 2);
  const none = setup();
  await none.call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '1' } });
  assert.equal(none.seen.github.length, 0);
});

test('Add to B2B adds only the B2B tag to a Founder Network contact, keeps every other tag, and undo takes only it off', async () => {
  const { zoho, seen, call, log } = setup();
  zoho.Contacts[C1].Tag = [{ name: 'Founder_Network' }, { name: 'Other tag' }];
  const r = await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: true, expect: false } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(seen.tags, [{ mod: 'Contacts', id: C1, act: 'add_tags', names: ['May 2026 - 100 B2B'] }]);
  assert.deepEqual(zoho.Contacts[C1].Tag.map((t) => t.name), ['Founder_Network', 'Other tag', 'May 2026 - 100 B2B']);
  assert.equal(seen.puts.length, 0);
  assert.equal(zoho.Contacts[C1].Priority, '3');
  assert.equal(zoho.Contacts[C1].Assigned, null);
  assert.equal(r.json.change.old, false); assert.equal(r.json.change.new, true);
  const again = await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: true } });
  assert.equal(again.json.unchanged, true);
  assert.equal(seen.tags.length, 1);
  const moved = await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: true, expect: false } });
  assert.equal(moved.status, 409);
  const u = await call('POST', '/changes/undo', { body: { id: r.json.change.id } });
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.deepEqual(seen.tags[1], { mod: 'Contacts', id: C1, act: 'remove_tags', names: ['May 2026 - 100 B2B'] });
  assert.deepEqual(zoho.Contacts[C1].Tag.map((t) => t.name), ['Founder_Network', 'Other tag']);
  assert.equal(log().filter((x) => x.kind === 'contact_b2b' && x.state === 'done').length, 2);
});

test('Add to B2B is refused for someone outside the Founder Network, for any other value, and says why when Zoho refuses', async () => {
  const { zoho, seen, call } = setup();
  zoho.Contacts[C1].Relationship_Type = ['Client']; zoho.Contacts[C1].Tag = [];
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: true } })).status, 409);
  zoho.Contacts[C1].Tag = [{ name: 'Founder_Network' }];
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: false } })).status, 400);
  assert.equal((await call('POST', '/changes', { user: 'Devjet', body: { kind: 'contact_b2b', id: C1, value: true } })).status, 403);
  seen.tagRefuse = 'OAUTH_SCOPE_MISMATCH';
  const r = await call('POST', '/changes', { body: { kind: 'contact_b2b', id: C1, value: true } });
  assert.equal(r.status, 502);
  assert.match(r.json.error || r.json.message || JSON.stringify(r.json), /OAUTH_SCOPE_MISMATCH/);
  assert.equal(zoho.Contacts[C1].Tag.length, 1);
  assert.equal((await call('GET', '/changes')).json.options.b2b_tag, 'May 2026 - 100 B2B');
});

test('Partner Tier is set on an Account from the list of values, logged and undone like any field', async () => {
  const { zoho, call, log } = setup();
  assert.equal((await call('POST', '/changes', { body: { kind: 'account_tier', id: A1, value: 'Gold', key: 'key-tier-0001' } })).status, 400);
  const r = await call('POST', '/changes', { body: { kind: 'account_tier', id: A1, value: 'Premium', expect: null, key: 'key-tier-0002' } });
  assert.equal(r.status, 200);
  assert.equal(zoho.Accounts[A1].Partner_Tier, 'Premium');
  assert.equal(log().at(-1).field, 'Partner_Tier');
  const opts = (await call('GET', '/changes')).json.options;
  assert.deepEqual(opts.tier, ['Premium', 'Second tier', 'Pursue', 'Not a platform provider']);
  const u = await call('POST', '/changes/undo', { body: { id: r.json.change.id } });
  assert.equal(u.status, 200);
  assert.equal(zoho.Accounts[A1].Partner_Tier, null);
  assert.equal((await call('POST', '/changes', { user: 'Devjet', body: { kind: 'account_tier', id: A1, value: 'Pursue', key: 'key-tier-0003' } })).status, 403);
});

test('Claude adds capabilities only at the bottom, never overwrites, marks its confidence only where none was set', () => {
  const cur = normCaps({ Capability_Areas: ['Cloud & DevOps'], Skills_Tools: 'AWS, Terraform', Capability_Notes: 'Met at the expo.', Capability_Confidence: 'Confirmed' });
  const next = mergeCaps(cur, { areas: ['Data & Analytics', 'Cloud & DevOps', 'Not an area'], skills: ['aws', 'Snowflake', 'dbt'], note: 'They run a data engineering team of eight.' }, 'Dec 18, 2026');
  assert.deepEqual(next.Capability_Areas, ['Cloud & DevOps', 'Data & Analytics']);
  assert.equal(next.Skills_Tools, 'AWS, Terraform\nAdded by Claude, Dec 18, 2026: Snowflake, dbt');
  assert.equal(next.Capability_Notes, 'Met at the expo.\nClaude, Dec 18, 2026: They run a data engineering team of eight.');
  assert.equal(next.Capability_Confidence, 'Confirmed');
  assert.equal(mergeCaps(next, { areas: ['Data & Analytics'], skills: ['Snowflake'], note: 'They run a data engineering team of eight.' }, 'Dec 19, 2026'), null);
  const empty = mergeCaps(normCaps({ Capability_Confidence: 'Not recorded' }), { areas: ['Legal'] }, 'Dec 18, 2026');
  assert.equal(empty.Capability_Confidence, 'Inferred by Claude');
  assert.equal(empty.Skills_Tools, null);
});

test('the daily job writes capabilities with its own proof only, logs them under its name, and a person can undo them', async () => {
  const { zoho, call, log } = setup();
  zoho.Accounts[A1] = { id: A1, Capability_Areas: ['Legal'], Skills_Tools: null, Capability_Notes: null, Capability_Confidence: null };
  const body = { items: [{ account_id: A1, areas: ['Data & Analytics'], skills: ['Power BI'], note: 'Builds Power BI dashboards for distributors.' }] };
  assert.equal((await call('POST', '/caps/auto', { body })).status, 401);
  assert.equal((await call('POST', '/caps/auto', { body, job: 'wrong' })).status, 401);
  const r = await call('POST', '/caps/auto', { body, job: jobAuthOf(ROOT) });
  assert.equal(r.status, 200);
  assert.equal(r.json.written, 1);
  assert.deepEqual(zoho.Accounts[A1].Capability_Areas, ['Data & Analytics', 'Legal']);
  assert.equal(zoho.Accounts[A1].Capability_Confidence, 'Inferred by Claude');
  assert.match(zoho.Accounts[A1].Capability_Notes, /^Claude, .*: Builds Power BI dashboards for distributors\.$/);
  const row = log().at(-1);
  assert.equal(row.user, 'Claude (daily review)');
  assert.equal(row.kind, 'acct_caps');
  const again = await call('POST', '/caps/auto', { body, job: jobAuthOf(ROOT) });
  assert.equal(again.json.written, 0);
  assert.equal(again.json.nothing_new, 1);
  const listed = (await call('GET', '/changes')).json.changes.find((c) => c.kind === 'acct_caps');
  assert.ok(listed);
  assert.equal((await call('POST', '/changes/undo', { user: 'Devjet', body: { id: row.id } })).status, 403);
  const u = await call('POST', '/changes/undo', { body: { id: row.id } });
  assert.equal(u.status, 200);
  assert.deepEqual(zoho.Accounts[A1].Capability_Areas, ['Legal']);
  assert.equal(zoho.Accounts[A1].Capability_Notes, null);
  assert.equal(zoho.Accounts[A1].Capability_Confidence, null);
});

test('undo of Claude’s additions is refused once someone has edited the capabilities in Zoho', async () => {
  const { zoho, call, log } = setup();
  zoho.Accounts[A1] = { id: A1, Capability_Areas: [], Skills_Tools: null, Capability_Notes: null, Capability_Confidence: null };
  await call('POST', '/caps/auto', { body: { items: [{ account_id: A1, areas: ['Legal'] }] }, job: jobAuthOf(ROOT) });
  zoho.Accounts[A1].Skills_Tools = 'Typed by a person';
  const u = await call('POST', '/changes/undo', { body: { id: log().at(-1).id } });
  assert.equal(u.status, 409);
  assert.equal(zoho.Accounts[A1].Skills_Tools, 'Typed by a person');
});

test('a refusal from Zoho over Accounts stops the run and is logged as failed', async () => {
  const { zoho, seen, call, log } = setup();
  zoho.Accounts[A1] = { id: A1, Capability_Areas: [] };
  seen.refuse = 'OAUTH_SCOPE_MISMATCH';
  const r = await call('POST', '/caps/auto', { body: { items: [{ account_id: A1, areas: ['Legal'] }, { account_id: A1, areas: ['Legal'] }] }, job: jobAuthOf(ROOT) });
  assert.equal(r.json.written, 0);
  assert.match(r.json.stopped, /Accounts/);
  assert.equal(log().filter((x) => x.kind === 'acct_caps').length, 1);
  assert.equal(log().at(-1).state, 'failed');
});

test('moving a signed partner out of Priority 99 needs a reason, kept beside the change and shown in the list', async () => {
  const { zoho, seen, call } = setup();
  zoho.Contacts[C1].Priority = '99';
  const none = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '33', expect: '99' } });
  assert.equal(none.status, 400);
  assert.equal(none.json.code, 'reason');
  assert.equal(seen.puts.length, 0);
  const short = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '33', expect: '99', reason: 'gone' } });
  assert.equal(short.status, 400);
  const ok = await call('POST', '/changes', { body: { kind: 'contact_priority', id: C1, value: '33', expect: '99', reason: 'Both sides stopped working together; call me at 214 555 0100 or a@b.com' } });
  assert.equal(ok.status, 200);
  assert.equal(zoho.Contacts[C1].Priority, '33');
  const list = await call('GET', '/changes');
  const c = list.json.changes.find((x) => x.id === ok.json.change.id);
  assert.match(c.note, /^Both sides stopped working together/);
  assert.doesNotMatch(c.note, /555|a@b\.com/);
  /* undoing it back to 99 needs no reason */
  const u = await call('POST', '/changes/undo', { body: { id: ok.json.change.id } });
  assert.equal(u.status, 200);
  assert.equal(zoho.Contacts[C1].Priority, '99');
});

/* The activity log (backend/activity.js through backend/worker.js) against a fake database. Synthetic records only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { deviceOf } from '../backend/activity.js';
import { fakeD1 } from './helpers/fake-d1.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const AUTH_KEY = Buffer.from('synthetic-auth-key-0123456789abcdef');
const TEAM_AUTH = Buffer.from('synthetic-team-auth-0123456789abcdef').toString('base64');
const authFor = (name) => createHmac('sha256', AUTH_KEY).update(name).digest('base64');
const ORIGIN = 'https://dash.example';
const C1 = '5000000000000000001';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const V1 = 'visit-0001-abcdef'; const V2 = 'visit-0002-abcdef';

const setup = (over = {}) => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_AUTH_KEY: AUTH_KEY.toString('base64'), ASK_TEAM_AUTH: TEAM_AUTH, ASK_ORIGINS: ORIGIN, ACTIVITY_VIEWERS: 'Hemang,Mack,Himanshu', ...over };
  const call = async (method, path, { user = 'Shruti', body, ua = UA, cf = { country: 'US', region: 'Texas', city: 'Frisco' }, ip = '203.0.113.9' } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN, 'user-agent': ua, 'cf-connecting-ip': ip, 'x-forwarded-for': ip };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = user === 'Team' ? TEAM_AUTH : authFor(user); }
    const req = new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    Object.defineProperty(req, 'cf', { value: cf });
    const res = await worker.fetch(req, env, { waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const rows = (table) => env.DB.sqlite.prepare(`SELECT * FROM ${table}`).all();
  return { env, call, rows };
};

test('a tally records the visit with device, browser and place, adds seconds up, and never keeps the IP address', async () => {
  const { call, rows } = setup();
  const a = await call('POST', '/activity', { body: { visit: V1, views: [{ tab: 'today', section: 'Who to talk to next', secs: 40 }, { tab: 'today', section: 'Partner Funnel Overview', secs: 20 }], opens: [{ kind: 'brief', tab: 'today', section: 'Who to talk to next', ref: C1, at: new Date().toISOString() }] } });
  assert.equal(a.status, 200);
  assert.deepEqual(a.json, { ok: true, viewer: false });
  await call('POST', '/activity', { body: { visit: V1, views: [{ tab: 'today', section: 'Who to talk to next', secs: 60 }], opens: [{ kind: 'list', tab: 'today', section: 'B2B Deals Created', label: 'Not Created (4)' }] } });
  const v = rows('act_visits');
  assert.equal(v.length, 1);
  assert.equal(v[0].user, 'Shruti'); assert.equal(v[0].secs, 120);
  assert.equal(v[0].device, 'Windows computer'); assert.equal(v[0].browser, 'Chrome');
  assert.equal(v[0].country, 'US'); assert.equal(v[0].region, 'Texas'); assert.equal(v[0].city, 'Frisco');
  const views = rows('act_views').sort((x, y) => y.secs - x.secs);
  assert.deepEqual(views.map((r) => [r.tab, r.section, r.secs]), [['today', 'Who to talk to next', 100], ['today', 'Partner Funnel Overview', 20]]);
  const opens = rows('act_opens');
  assert.deepEqual(opens.map((r) => [r.kind, r.ref, r.label]), [['brief', C1, null], ['list', null, 'Not Created (4)']]);
  const everything = JSON.stringify([v, views, opens, rows('kv')]);
  assert.ok(!everything.includes('203.0.113.9'), 'the IP address is nowhere in the database');
  assert.ok(!everything.includes('Mozilla'), 'the raw user agent is not kept');
});

test('what the page sends is checked: bad rows dropped, seconds capped, addresses and phone numbers removed', async () => {
  const { call, rows } = setup();
  const r = await call('POST', '/activity', { body: { visit: V1,
    views: [{ tab: 'Today!', section: 'x', secs: 30 }, { tab: 'qa', section: '', secs: 30 }, { tab: 'qa', section: 'Duplicates', secs: -5 }, { tab: 'qa', section: 'Data health checks', secs: 999999 }, { tab: 'deals', section: 'Deals board', secs: 999999 }, { tab: 'deals', section: 'Open stages', secs: 50 }],
    opens: [{ kind: 'brief', tab: 'qa', ref: 'not-an-id' }, { kind: 'list', tab: 'qa', label: '' }, { kind: 'search', tab: 'qa', label: 'what they typed' }, { kind: 'list', tab: 'qa', section: 'Data health checks', label: 'Email ann@example.com or call +1 (214) 555-0100 now', at: '2001-01-01T00:00:00Z' }] } });
  assert.equal(r.status, 200);
  const views = rows('act_views');
  assert.deepEqual(views.map((x) => [x.tab, x.section, x.secs]), [['qa', 'Data health checks', 1800], ['deals', 'Deals board', 1800]]);
  assert.equal(rows('act_visits')[0].secs, 3600);
  const opens = rows('act_opens');
  assert.equal(opens.length, 1);
  assert.equal(opens[0].label, 'Email or call now');
  assert.ok(opens[0].at > '2026', 'a time far from now is replaced by the time it arrived');
  assert.equal((await call('POST', '/activity', { body: { visit: 'short' } })).status, 400);
});

test('nobody writes into another person’s visit, and an unsigned tally is refused', async () => {
  const { call, rows } = setup();
  await call('POST', '/activity', { body: { visit: V1, views: [{ tab: 'today', section: 'Today’s queue', secs: 30 }] } });
  const other = await call('POST', '/activity', { user: 'Hemang', body: { visit: V1, views: [{ tab: 'today', section: 'Today’s queue', secs: 30 }] } });
  assert.equal(other.status, 409); assert.equal(other.json.code, 'visit');
  assert.equal(rows('act_visits')[0].secs, 30);
  assert.equal((await call('POST', '/activity', { user: null, body: { visit: V2 } })).status, 401);
  const team = await call('POST', '/activity', { user: 'Team', body: { visit: V2, views: [{ tab: 'overview', section: 'Targets at a glance', secs: 15 }] } });
  assert.equal(team.status, 200);
  assert.equal(rows('act_visits').find((v) => v.id === V2).user, 'Team');
});

test('only the named viewers read the log, with changes, draft edits and ask counts beside it', async () => {
  const { env, call } = setup();
  await call('POST', '/activity', { body: { visit: V1, views: [{ tab: 'today', section: 'Who to talk to next', secs: 45 }], opens: [{ kind: 'brief', tab: 'today', ref: C1 }] } });
  const nowIso = new Date().toISOString();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  env.DB.sqlite.prepare("INSERT INTO changes (key, at, day, user, kind, module, record, about, field, old, new, state) VALUES ('k1', ?, ?, 'Shruti', 'contact_priority', 'Contacts', ?, NULL, 'Priority', '\"3\"', '\"1\"', 'done')").run(nowIso, day, C1);
  env.DB.sqlite.prepare("INSERT INTO draft_log (zid, text, by, at, how, ask) VALUES (?, 'A private draft message', 'Shruti', ?, 'hand', 'make it warmer')").run(C1, nowIso);
  env.DB.sqlite.prepare("INSERT INTO asks (at, day, month, user, kind, ok) VALUES (?, ?, ?, 'Shruti', 'person', 1)").run(nowIso, day, day.slice(0, 7));

  for (const user of ['Shruti', 'Team', 'Devjet']) {
    const no = await call('GET', '/activity', { user });
    assert.equal(no.status, 404, user + ' cannot read the log');
    assert.equal(no.json.visits, undefined);
  }
  assert.equal((await call('GET', '/me', { user: 'Shruti' })).json.can_activity, false);
  assert.equal((await call('GET', '/me', { user: 'Mack' })).json.can_activity, true);

  const r = await call('GET', '/activity', { user: 'Hemang' });
  assert.equal(r.status, 200);
  assert.equal(r.json.keep_days, 90);
  assert.equal(r.json.visits.length, 1); assert.equal(r.json.visits[0].user, 'Shruti'); assert.equal(r.json.visits[0].city, 'Frisco');
  assert.deepEqual(r.json.views.map((v) => [v.user, v.tab, v.section, v.secs]), [['Shruti', 'today', 'Who to talk to next', 45]]);
  assert.deepEqual(r.json.opens.map((o) => [o.kind, o.ref]), [['brief', C1]]);
  assert.deepEqual(r.json.changes.map((c) => [c.user, c.field, c.old, c.new, c.state]), [['Shruti', 'Priority', '3', '1', 'done']]);
  assert.deepEqual(r.json.drafts.map((d) => [d.user, d.zid, d.how]), [['Shruti', C1, 'hand']]);
  assert.deepEqual(r.json.asks.map((a) => [a.user, a.kind, a.n]), [['Shruti', 'person', 1]]);
  const text = JSON.stringify(r.json);
  assert.ok(!text.includes('A private draft message') && !text.includes('make it warmer'), 'draft text and the request to Claude stay out');
  const mine = await call('POST', '/activity', { user: 'Hemang', body: { visit: V2 } });
  assert.deepEqual(mine.json, { ok: true, viewer: true });
});

test('the log reaches back 90 days and no further, and older rows are removed', async () => {
  const { env, call, rows } = setup();
  const ins = env.DB.sqlite.prepare('INSERT INTO act_visits (id, user, day, started, last, secs) VALUES (?, ?, ?, ?, ?, 60)');
  const view = env.DB.sqlite.prepare("INSERT INTO act_views (visit, user, day, tab, section, secs, last) VALUES (?, 'Shruti', ?, 'today', 'Today’s queue', 60, ?)");
  const dayAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
  [['old-visit-000001', 200], ['mid-visit-000001', 40], ['new-visit-000001', 2]].forEach(([id, n]) => { const at = dayAgo(n); ins.run(id, 'Shruti', at.slice(0, 10), at, at); view.run(id, at.slice(0, 10), at); });
  const wide = await call('GET', '/activity?from=2020-01-01&to=2099-01-01', { user: 'Hemang' });
  assert.ok(wide.json.from > dayAgo(91).slice(0, 10), 'the range is held to the days that are kept');
  assert.equal(wide.json.to, wide.json.today);
  assert.deepEqual(wide.json.visits.map((v) => v.id).sort(), ['mid-visit-000001', 'new-visit-000001']);
  const week = await call('GET', '/activity', { user: 'Hemang' });
  assert.deepEqual(week.json.visits.map((v) => v.id), ['new-visit-000001']);
  await call('POST', '/activity', { body: { visit: V1 } });
  assert.deepEqual(rows('act_visits').map((v) => v.id).sort(), ['mid-visit-000001', 'new-visit-000001', V1].sort());
  assert.equal(rows('act_views').length, 2);
});

test('devices and browsers are named from the user agent', () => {
  assert.deepEqual(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), { device: 'iPhone', browser: 'Safari' });
  assert.deepEqual(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0'), { device: 'Mac computer', browser: 'Edge' });
  assert.deepEqual(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'), { device: 'Android phone', browser: 'Chrome' });
  assert.deepEqual(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0'), { device: 'Windows computer', browser: 'Firefox' });
  assert.deepEqual(deviceOf(''), { device: 'Not known', browser: 'Not known' });
});

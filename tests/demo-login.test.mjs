/* The Demo role (backend/scope.js, Dec 16, 2026): a login for a prospect that opens a made-up firm and none of the
   real data. Through the backend's routes against a fake database, the lock step on a synthetic site, and the counts
   the demo is sized from. Synthetic people and passwords; nothing here is a real key or a real record. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as wc, generateKeyPairSync } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import worker from '../backend/worker.js';
import { scopeOf, rolesOf, narrowed, payOf } from '../backend/scope.js';
import { partKeyFor, dataKeyFor, dataRootFrom, rootIdOf } from '../scripts/lock_kdf.mjs';
import { demoProfile, profileIsSafe, KEYS, near } from '../scripts/demo_profile.mjs';
import { runWorld, worldNames, personKey, holdShift } from '../demo/run_world.mjs';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { ROOT, authFor, loginEnv, seedLogins, verifierB64 } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const V = {};
const v = (k) => (V[k] = V[k] || verifierB64(k + '-own-password-0001'));
const NOW = Date.parse('2026-12-16T18:00:00Z');

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv() };
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'legal', 'activity', 'manage'], Shruti: ['zoho', 'legal'], Team: [] });
  const clock = new Date('2026-12-16T15:00:00Z');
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
  return { env, call, signin: (body) => call('POST', '/auth/signin', { user: null, body }) };
};
const person = (r, name) => r.json.people.find((p) => p.name === name && !p.removed_at);

test('the rule: the Demo role opens the made-up demo alone, whatever else is asked for', () => {
  assert.deepEqual(rolesOf(['sales', 'demo']), ['demo'], 'never combined');
  assert.deepEqual(scopeOf(['demo'], null), { full: false, parts: [], demo: true }, 'every tab still opens no real data');
  assert.deepEqual(scopeOf(['demo'], ['today', 'acct', 'deals']), { full: false, parts: [], demo: true }, 'a tab that needs a part brings no part');
  assert.equal(payOf(['demo'], null), false, 'never payroll');
  assert.equal(narrowed(scopeOf(['sales'], null), scopeOf(['demo'], null)), true, 'a teammate turned into a demo login has less than before');
  assert.equal(narrowed(scopeOf(['demo'], null), scopeOf(['sales'], null)), false);
  assert.equal(narrowed(scopeOf(['demo'], ['today']), scopeOf(['demo'], null)), false);
});

test('a demo login is handed the key to the demo and no other, and every route but its sign-in and its visit is closed', async () => {
  const { call, signin } = setup();
  const added = await call('POST', '/logins/add', { body: { name: 'Acme Demo', v: v('acme'), perms: [], tabs: ['myday', 'today', 'fn'], roles: ['demo'] } });
  assert.equal(added.status, 200, JSON.stringify(added.json));
  const p = person(added, 'Acme Demo');
  assert.deepEqual([p.roles, p.scope, p.pay, p.tabs], [['demo'], { full: false, parts: [], demo: true }, false, ['myday', 'today', 'fn']]);
  assert.match(added.json.log[0].detail, /^Demo; Looks only; 3 tabs; the made-up demo, none of the real data$/);
  assert.equal(added.json.rules.demo_role, 'demo');

  const r = await signin({ v: v('acme'), epoch: 1, remember: false });
  assert.equal(r.status, 200);
  assert.equal(r.json.key, undefined, 'never the data key');
  assert.deepEqual(Object.keys(r.json.keys), ['demo'], 'no task list, no payroll, no part of the real data');
  assert.equal(r.json.keys.demo, partKeyFor(ROOT, 1, 'demo').toString('base64'));
  assert.notEqual(r.json.keys.demo, dataKeyFor(ROOT, 1).toString('base64'));
  assert.deepEqual([r.json.user.roles, r.json.user.scope, r.json.user.perms], [['demo'], { full: false, parts: [], demo: true }, []]);
  const as = { user: 'Acme Demo', auth: r.json.token };
  const s = await call('POST', '/auth/session', { ...as, body: { epoch: 1 } });
  assert.deepEqual([s.status, Object.keys(s.json.keys), s.json.key], [200, ['demo'], undefined]);

  for (const [method, path, body] of [
    ['GET', '/me'], ['GET', '/changes'], ['POST', '/changes', { kind: 'contact_priority', id: '1', value: '1' }], ['POST', '/changes/undo', { id: 1 }], ['GET', '/marks'], ['POST', '/marks', { kind: 'sent', ref: 'x' }],
    ['GET', '/drafts'], ['POST', '/drafts', { zid: '1', text: 'x' }], ['POST', '/ask', { kind: 'insights', ask: 'who', context: 'x' }], ['POST', '/legal', { text: 'x'.repeat(300) }], ['GET', '/legal/history'],
    ['GET', '/logins'], ['GET', '/prefs'], ['POST', '/prefs', { key: 'start_tab', value: 'today' }], ['GET', '/acct/ticks'], ['GET', '/work/ticks?kind=task'], ['GET', '/deal-checks'], ['GET', '/bb/state'], ['GET', '/activity'],
  ]) {
    const res = await call(method, path, { ...as, body });
    assert.deepEqual([res.status, res.json.code], [403, 'demo'], `${method} ${path}`);
  }
  const out = await call('POST', '/auth/signout', as);
  assert.equal(out.status, 200);
  assert.equal((await call('POST', '/auth/session', { ...as, body: { epoch: 1 } })).status, 401);
});

test('a demo login cannot hold another role or anything it may change', async () => {
  const { call } = setup();
  const mixed = await call('POST', '/logins/add', { body: { name: 'Mixed', v: v('mixed'), perms: [], tabs: null, roles: ['sales', 'demo'] } });
  assert.deepEqual([mixed.status, mixed.json.code], [400, 'bad']);
  const able = await call('POST', '/logins/add', { body: { name: 'Able', v: v('able'), perms: ['zoho'], tabs: null, roles: ['demo'] } });
  assert.deepEqual([able.status, able.json.code], [400, 'bad']);
  const ok = await call('POST', '/logins/add', { body: { name: 'Plain Demo', v: v('plain'), perms: [], tabs: null, roles: ['demo'] } });
  assert.equal(ok.status, 200);
  const up = await call('POST', '/logins/update', { body: { id: person(ok, 'Plain Demo').id, perms: ['legal'], tabs: null } });
  assert.deepEqual([up.status, up.json.code], [400, 'bad'], 'an update that keeps the role still cannot add a permission');
});

test('removing a demo login, or giving it a new password, leaves the data key alone; turning a teammate into one moves it on', async () => {
  const { call, signin } = setup();
  const a = await call('POST', '/logins/add', { body: { name: 'Prospect One', v: v('one'), perms: [], tabs: null, roles: ['demo'] } });
  const id = person(a, 'Prospect One').id;
  const s = await signin({ v: v('one'), epoch: 1, remember: true });
  const pw = await call('POST', '/logins/password', { body: { id, v: v('one-b') } });
  assert.deepEqual([pw.status, pw.json.rotated, pw.json.epoch], [200, false, 1]);
  assert.equal((await call('POST', '/auth/session', { user: 'Prospect One', auth: s.json.token, body: { epoch: 1 } })).status, 401, 'signed out of every device all the same');
  const s2 = await signin({ v: v('one-b'), epoch: 1, remember: true });
  assert.equal(s2.status, 200);
  const so = await call('POST', '/logins/signout', { body: { id } });
  assert.deepEqual([so.json.rotated, so.json.epoch], [false, 1]);
  const s3 = await signin({ v: v('one-b'), epoch: 1, remember: true });
  const rm = await call('POST', '/logins/remove', { body: { id } });
  assert.deepEqual([rm.status, rm.json.rotated, rm.json.epoch], [200, false, 1]);
  const gone = await call('POST', '/auth/session', { user: 'Prospect One', auth: s3.json.token, body: { epoch: 1 } });
  assert.deepEqual([gone.status, gone.json.code], [401, 'removed']);
  assert.equal((await signin({ v: v('one-b'), epoch: 1, remember: true })).status, 401, 'the password opens nothing any more');

  const shruti = (await call('GET', '/logins')).json.people.find((x) => x.name === 'Shruti').id;
  const down = await call('POST', '/logins/update', { body: { id: shruti, perms: [], tabs: null, roles: ['demo'] } });
  assert.deepEqual([down.status, down.json.rotated, down.json.epoch], [200, true, 2], 'her devices held the real data');
  const upAgain = await call('POST', '/logins/update', { body: { id: shruti, perms: ['zoho'], tabs: null, roles: ['sales'] } });
  assert.deepEqual([upAgain.json.rotated, upAgain.json.epoch], [false, 2]);
});

test('a demo login’s visit is counted, with the made-up names of the briefs it opened, and the log says which logins are demos', async () => {
  const { call, signin } = setup();
  await call('POST', '/logins/add', { body: { name: 'Northwind Demo', v: v('nw'), perms: [], tabs: null, roles: ['demo'] } });
  const s = await signin({ v: v('nw'), epoch: 1, remember: false });
  const as = { user: 'Northwind Demo', auth: s.json.token };
  const post = await call('POST', '/activity', { ...as, body: { visit: 'visit-demo-0001', views: [{ tab: 'today', section: 'Follow up in this order', secs: 40 }, { tab: 'acct', section: 'Locked in the demo', secs: 10 }],
    opens: [{ kind: 'brief', tab: 'today', section: 'Follow up in this order', ref: '51000000042', label: 'Grace Ashcombe', at: '2026-12-16T14:59:00Z' }, { kind: 'list', tab: 'demo', section: 'Demo', label: 'Clicked Book a walkthrough', at: '2026-12-16T14:59:30Z' }] } });
  assert.deepEqual([post.status, post.json.viewer], [200, false]);
  /* a teammate's brief still keeps no name: the reader's own data names it */
  await call('POST', '/activity', { user: 'Shruti', body: { visit: 'visit-team-00001', views: [{ tab: 'today', section: 'Today’s queue', secs: 20 }], opens: [{ kind: 'brief', tab: 'today', section: 'x', ref: '6988700000001', label: 'A Real Person', at: '2026-12-16T14:58:00Z' }] } });
  const log = await call('GET', '/activity?from=2026-12-16&to=2026-12-16');
  assert.equal(log.status, 200);
  assert.deepEqual(log.json.demo, ['Northwind Demo']);
  const mine = log.json.opens.filter((o) => o.user === 'Northwind Demo').map((o) => [o.kind, o.ref, o.label]).sort();
  assert.deepEqual(mine, [['brief', '51000000042', 'Grace Ashcombe'], ['list', null, 'Clicked Book a walkthrough']]);
  assert.deepEqual(log.json.opens.filter((o) => o.user === 'Shruti').map((o) => o.label), [null]);
  assert.equal(log.json.visits.find((x) => x.user === 'Northwind Demo').secs, 50);
});

/* ---------- the counts the demo is sized from ---------- */
test('the counts are whole numbers under known names and nothing else, near the real ones, and never an amount', () => {
  const w = runWorld({ now: NOW });
  const D = w.__DASH_DATA__; const S = w.__SEALED__.datasets;
  const p = demoProfile(D, S, NOW);
  assert.ok(profileIsSafe(p));
  assert.ok(Object.keys(p).length > 100);
  assert.ok(Object.keys(p).every((k) => KEYS.includes(k)));
  assert.ok(Object.values(p).every((n) => Number.isInteger(n) && n >= 0));
  assert.ok(!/name|amount|\$|[A-Z]/.test(JSON.stringify(p).replace(/"deals_noamount"/, '')), 'no text beyond the count names');
  /* near: a few percent either way, the same on every run; small counts by one at most */
  assert.equal(near(1000, 'x'), near(1000, 'x'));
  assert.ok(Math.abs(near(1000, 'b2b_p1_connected') - 1000) <= 60);
  assert.equal(near(5, 'b2b_p99_connected'), 5);
  const b2b = D.datasets.qa_contacts.data.filter((r) => (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B'));
  const p1 = b2b.filter((r) => r.Priority === '1').length;
  const got = ['connected', 'requested', 'email', 'none'].reduce((n, k) => n + p[`b2b_p1_${k}`], 0);
  assert.ok(Math.abs(got - p1) <= Math.ceil(p1 * 0.06) + 1, `Priority 1 partners ${p1}, handed over as ${got}`);
  /* amounts make no difference: doubling every amount gives the very same counts */
  const D2 = JSON.parse(JSON.stringify(D));
  ['deals', 'rb_deals'].forEach((id) => D2.datasets[id].data.forEach((d) => { if (d.Amount) d.Amount *= 2; }));
  assert.deepEqual(demoProfile(D2, S, NOW), p);
  /* a build with no contacts hands over nothing, and anything that is not a count is refused */
  assert.deepEqual(demoProfile({ datasets: {} }, {}, NOW), {});
  assert.equal(profileIsSafe({ b2b_accounts: 3, who: 'A Person' }), false);
  assert.equal(profileIsSafe({ b2b_accounts: 3.5 }), false);
  assert.equal(profileIsSafe({ made_up_key: 3 }), false);
});

test('a world sized from the counts has about that many of everything, with the same people from day to day', () => {
  const sized = { b2b_p5_none: 300, b2b_p5_requested: 80, b2b_p3_connected: 180, b2b_p3_requested: 110, b2b_p1_connected: 93, b2b_p99_connected: 14, b2b_p9_connected: 50, b2b_accounts: 500, b2b_added_month: 31,
    fn_client: 78, fn_partner: 40, fn_norole: 200, fn_b2b: 143, fn_accounts: 250, icp_accounts: 300, icp_contacts: 1200, client_accounts: 12, other_contacts: 200, other_accounts: 80,
    p1_met0: 56, p1_met1: 16, p1_met2: 11, p1_met3: 4, p1_met4: 6, mtg_week: 12, followups_day: 40, deals_client_identify: 14, deals_client_proposals: 6, deals_client_closed: 9, deals_client_lost: 11, deals_partner_open: 20, intro_people: 28, intro_by: 6, intro_top: 23,
    net_mack: 2400, net_shruti: 500, net_both: 90 };
  const w = runWorld({ now: NOW, profile: sized });
  const D = w.__DASH_DATA__.datasets; const S = w.__SEALED__.datasets;
  const b2b = D.qa_contacts.data.filter((r) => (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B'));
  const at = (pr) => b2b.filter((r) => r.Priority === pr).length;
  assert.deepEqual([at('1'), at('99'), at('9')], [93, 14, 50]);
  assert.ok(Math.abs(at('5') - 380) <= 4 && Math.abs(at('3') - 290) <= 4, 'the few planted duplicates aside');
  assert.equal(new Set(b2b.map((r) => r.Account_Name.id)).size, 500);
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(NOW)).slice(0, 7);
  assert.equal(D.b2b_added.data.filter((r) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(r.Created_Time)).slice(0, 7) === month).length, 31);
  assert.deepEqual([S.mack_network.length, S.shruti_network.length, S.shruti_network.filter((r) => r.shared).length], [2400, 500, 90]);
  assert.equal(D.introductions.data.length, 28);
  const client = D.rb_deals.data;
  assert.deepEqual(['Identify', 'Proposals', 'Closed', 'Closed Lost'].map((s) => client.filter((d) => d.Stage === s).length), [14, 6, 9, 11]);
  assert.equal(new Set(client.map((d) => d.Deal_Name)).size, client.length, 'no two deals share a name');
  /* counted back, the sized world gives the counts it was built from */
  const back = demoProfile(w.__DASH_DATA__, S, NOW);
  const off = (k, want, by) => assert.ok(Math.abs(back[k] - want) <= by, `${k}: wanted about ${want}, counted back ${back[k]}`);
  off('p1_met0', 56, 6); off('p1_met1', 16, 5); off('icp_contacts', 1200, 80); off('fn_b2b', 143, 9); off('mtg_week', 12, 3); off('followups_day', 40, 8);
  /* the same people on another day, and with a few more partners at one Priority */
  const names = (x) => new Set(x.__DASH_DATA__.datasets.qa_contacts.data.filter((r) => r.Priority === '1' && (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B')).map((r) => [r.Full_Name, r.id, r.Title, r.Account_Name.name].join('|')));
  const later = runWorld({ now: NOW + 9 * 864e5, profile: { ...sized, b2b_p5_none: 320 } });
  const a = names(w); const b = names(later);
  assert.ok([...a].filter((n) => b.has(n)).length >= a.size - 2, 'Priority 1 partners keep their name, record number, title and firm');
  /* told the real names, the world gives nobody one of them */
  const taken = new Set([...a].slice(0, 5).map((n) => personKey(n.split('|')[0])));
  const clear = runWorld({ now: NOW, profile: sized, avoid: { people: taken, companies: new Set() } });
  assert.equal([...worldNames(clear).people].filter((n) => taken.has(n)).length, 0);
});

/* ---------- the lock step ---------- */
const SCRIPT = join(HERE, '..', 'scripts', 'lock_site.mjs');
const PAIR = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' });
const KROOT = dataRootFrom(PEM);
const server = createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, service: 'dash-ask', db: true, signin: true, root: rootIdOf(KROOT), epoch: 1 })); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const lockSite = (data) => new Promise((resolve) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-demo-'));
  writeFileSync(join(dir, 'data.js'), 'window.__DASH_DATA__ = ' + JSON.stringify(data) + ';');
  writeFileSync(join(dir, 'index.html'), '<script src="data.js"></script>\n');
  const p = spawn(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, MAIL_KEY: PEM, DASH_BACKEND_URL: `http://127.0.0.1:${server.address().port}`, DASH_BACKEND_WAIT: '0' } });
  let stdout = ''; let stderr = '';
  p.stdout.on('data', (c) => { stdout += c; }); p.stderr.on('data', (c) => { stderr += c; });
  p.on('close', (status) => resolve({ status, stdout, stderr, dir, lock: existsSync(join(dir, 'data.lock.json')) ? JSON.parse(readFileSync(join(dir, 'data.lock.json'), 'utf8')) : null }));
});
const b64 = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
const openPart = async (raw, part, dir) => {
  const key = await wc.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(part.check.iv) }, key, b64(part.check.data));
  return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: 'AES-GCM', iv: b64(part.iv) }, key, readFileSync(join(dir, part.file))))).toString('utf8'));
};

test('the build locks the demo under its own key: a made-up firm near the real one in size, with no real record or name in it', async () => {
  /* a "real" build: the made-up world stands in for the CRM, every person and company renamed so they are its own */
  const real = runWorld({ now: NOW }).__DASH_DATA__;
  const firstNames = new Map();
  real.datasets.qa_contacts.data.forEach((r) => { r.Full_Name = 'Real ' + r.Full_Name; r.Email = null; });
  real.datasets.qa_accounts.data.forEach((r) => { r.Account_Name = 'Real ' + r.Account_Name; });
  /* ...and two real people who carry names the demo would otherwise give its first Priority 1 partner and its first
     client, and a real company that carries the name of the demo's first client account */
  const made = runWorld({ now: NOW }).__DASH_DATA__.datasets;
  const b2b1 = made.qa_contacts.data.find((r) => r.Priority === '1' && (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B'));
  const clashPerson = b2b1.Full_Name;
  const clashCo = made.deals.data.find((d) => d.Stage === 'Closed' && !/Referral/.test(d.Deal_Name)).Account_Name.name;
  real.datasets.qa_contacts.data[0].Full_Name = clashPerson;
  real.datasets.qa_accounts.data[0].Account_Name = clashCo + ', LLC';
  const marker = 'Zzyzx Realperson';
  real.datasets.qa_contacts.data[1].Full_Name = marker;
  void firstNames;
  const { status, stdout, stderr, dir, lock } = await lockSite(real);
  assert.equal(status, 0, stderr);
  assert.ok(lock.parts.demo, stdout);
  assert.match(lock.parts.demo.file, /^p-demo\.[0-9a-f]{16}\.bin$/);
  assert.deepEqual(lock.parts.demo.ds, []);
  const body = await openPart(partKeyFor(KROOT, 1, 'demo'), lock.parts.demo, dir);
  assert.deepEqual(Object.keys(body), ['demo']);
  assert.deepEqual(Object.keys(body.demo).sort(), ['css', 'data', 'names', 'post', 'pre', 'shift', 'v'], 'the finished records and the demo’s frame: no generator, no counts');
  assert.equal(body.demo.shift, 0, 'before the campaign windows end the clock is not held');
  assert.equal(body.demo.data.__DASH_DATA__.generated_at, real.generated_at, 'the demo carries the moment this build’s data was fetched');
  assert.deepEqual(Object.keys(body.demo.data).sort(), ['__DASH_DATA__', '__DEMO_FEED__', '__DEMO_WORLD__', '__SEALED__']);
  const text = JSON.stringify(body);
  assert.ok(!text.includes(marker) && !text.includes('Realperson') && !text.includes('"Real '), 'no real name rides along');
  assert.ok(!text.includes('__DEMO_PROFILE__') || !/b2b_p1_connected"\s*:/.test(text), 'the counts stay in the build');
  /* nobody and no company in the demo carries a real one's name, the two planted clashes included */
  const D = body.demo.data.__DASH_DATA__.datasets;
  const people = new Set(D.qa_contacts.data.map((r) => r.Full_Name));
  const cos = new Set(D.qa_accounts.data.map((r) => r.Account_Name));
  assert.ok(!people.has(clashPerson), 'the Priority 1 partner got another name');
  assert.ok(!cos.has(clashCo), 'the client account got another name');
  const realPeople = new Set(real.datasets.qa_contacts.data.map((r) => personKey(r.Full_Name)));
  assert.equal([...worldNames(body.demo.data).people].filter((n) => realPeople.has(n)).length, 0);
  /* sized like the build it came from: about as many partners at Priority 1 */
  const realP1 = real.datasets.qa_contacts.data.filter((r) => r.Priority === '1' && (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B')).length;
  const demoP1 = D.qa_contacts.data.filter((r) => r.Priority === '1' && (r.Tag || []).some((t) => t.name === 'May 2026 - 100 B2B')).length;
  assert.ok(Math.abs(demoP1 - realP1) <= Math.ceil(realP1 * 0.06) + 1, `${realP1} real, ${demoP1} in the demo`);
  /* neither the data key nor another part's key opens it */
  await assert.rejects(() => openPart(dataKeyFor(KROOT, 1), lock.parts.demo, dir));
  await assert.rejects(() => openPart(partKeyFor(KROOT, 1, 'accounting'), lock.parts.demo, dir));
  assert.match(stdout, /Locked the demo part into p-demo\.[0-9a-f]{16}\.bin \(a made-up firm sized from \d+ counts of this build; \d+ made-up people and \d+ companies, none sharing a name with a real one\)/);
  assert.ok(!stdout.includes(clashPerson) && !stdout.includes(marker), 'the log names nobody');
});

test('after the campaign windows end, the build holds the demo’s clock back by whole weeks and tells the page the same shift', async () => {
  assert.equal(holdShift(Date.parse('2026-12-16T18:00:00Z')), 0);
  assert.equal(holdShift(Date.parse('2027-01-29T18:00:00Z')), 0, 'exactly at the hold is not yet held');
  assert.equal(holdShift(Date.parse('2027-01-29T18:00:01Z')), -7 * 864e5);
  assert.equal(holdShift(Date.parse('2027-03-10T15:00:00Z')), -42 * 864e5, 'whole weeks, so the weekday and the time of day are kept');
  assert.throws(() => holdShift(0, 'no constant here'), /HOLD_AT/);
  const real = runWorld({ now: Date.parse('2027-03-10T15:00:00Z') }).__DASH_DATA__;
  real.datasets.qa_contacts.data.forEach((r) => { r.Full_Name = 'Real ' + r.Full_Name; });
  real.generated_at = '2027-03-10T15:00:00.000Z';
  const { status, stderr, dir, lock } = await lockSite(real);
  assert.equal(status, 0, stderr);
  const body = await openPart(partKeyFor(KROOT, 1, 'demo'), lock.parts.demo, dir);
  assert.equal(body.demo.shift, -42 * 864e5);
  assert.equal(body.demo.data.__DASH_DATA__.generated_at, '2027-01-27T15:00:00Z', 'the made-up firm is dated on the held clock');
  /* the page side reads the same shift instead of working out its own */
  assert.match(body.demo.pre, /if \(LIVE && Number\.isFinite\(LIVE\.shift\)\) shift = LIVE\.shift;/);
  assert.match(readFileSync(join(HERE, '..', 'site', 'index.html'), 'utf8'), /shift: Number\.isFinite\(d\.shift\) \? d\.shift : 0,/);
});

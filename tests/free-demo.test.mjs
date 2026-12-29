/* The free demo's own backend (free-demo/worker): asking for a demo, the one email it sends, the link and the password in
   it, what is kept and what is refused. A fake database, a fake Microsoft and a fake website; every person, company and
   address here is made up. */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { LIMITS, emailOf, nameOf, networkIn, newPassword, proofOf } from '../free-demo/worker/worker.js';
import { forgetToken, letterFor, mailReady } from '../free-demo/worker/mail.js';
import { fakeD1 } from './helpers/fake-d1.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)('../free-demo/page/model.js');
const API = 'https://free-demo.test'; const PAGE = 'https://www.techtranspire.com';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const realFetch = globalThis.fetch;
beforeEach(() => { forgetToken(); globalThis.fetch = realFetch; });

const setup = (over = {}) => {
  const env = {
    DB: fakeD1(join(HERE, '..', 'free-demo', 'worker', 'schema.sql')), DEMO_KEY: 'a-made-up-key-for-the-free-demo-tests-01', PAGE_URL: PAGE + '/demo/', PAGE_ORIGINS: PAGE, BRAND: 'Tech Transpire', BRAND_SITE: PAGE + '/', BRAND_PRIVACY: PAGE + '/privacy-policy/',
    MAIL_FROM: 'info@techtranspire.com', M365_TENANT_ID: 'tenant', M365_CLIENT_ID: 'client', M365_CLIENT_SECRET: 'secret', ...over,
  };
  const net = { tokens: 0, sent: [], asked: [], mail: 202, token: 200, pages: {} };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://login.microsoftonline.com/')) { net.tokens += 1; assert.equal(u, 'https://login.microsoftonline.com/tenant/oauth2/v2.0/token'); assert.equal(init.body.get('grant_type'), 'client_credentials'); assert.equal(init.body.get('scope'), 'https://graph.microsoft.com/.default'); return net.token === 200 ? Response.json({ access_token: 'token-' + net.tokens, expires_in: 3600 }) : Response.json({ error: 'invalid_client', error_codes: [7000215] }, { status: net.token }); }
    if (u.startsWith('https://graph.microsoft.com/')) { net.sent.push({ url: u, auth: init.headers.authorization, ...JSON.parse(init.body) }); return net.mail === 202 ? new Response(null, { status: 202 }) : Response.json({ error: { code: 'ErrorAccessDenied' } }, { status: net.mail }); }
    net.asked.push(u); const p = net.pages[u]; if (!p) throw new TypeError('no such host');
    return new Response(p.body, { status: 200, headers: { 'content-type': p.type } });
  };
  const call = async (method, path, { body, token, ip = '203.0.113.7', origin = PAGE, raw } = {}) => {
    const headers = { 'cf-connecting-ip': ip }; if (origin) headers.origin = origin; if (body) headers['content-type'] = 'application/json'; if (token) headers.authorization = 'Bearer ' + token;
    const res = await worker.fetch(new Request(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
    if (raw) return res; return { status: res.status, headers: res.headers, json: await res.json() };
  };
  const ask = (o = {}) => call('POST', '/api/signup', { ip: o.ip, body: { name: 'Dana Cole', email: 'Dana@Northline.example', t: 9000, ...o } });
  const letter = (i = -1) => { const m = net.sent.at(i).message; const html = m.body.content; return { to: m.toRecipients.map((r) => r.emailAddress.address), subject: m.subject, html, k: /#k=([A-Za-z0-9_-]{43})"/.exec(html)[1], password: />([A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4})</.exec(html)[1] }; };
  const withPassword = async (email, password, keep) => call('POST', '/api/signin', { body: { email, v: await proofOf(email, password), keep } });
  const rows = (table) => env.DB.sqlite.prepare(`SELECT * FROM ${table}`).all();
  const later = (table, col, ms) => env.DB.sqlite.prepare(`UPDATE ${table} SET ${col} = ${col} - ?`).run(ms);
  return { env, net, call, ask, letter, withPassword, rows, later };
};

test('what somebody types is read strictly', () => {
  assert.equal(emailOf('  Dana.Cole+demo@North-Line.co.uk '), 'dana.cole+demo@north-line.co.uk');
  ['', 'dana', 'dana@', '@x.com', 'dana@localhost', 'da na@x.com', 'dana@x..com', 'dana@x.com, sam@x.com', 'a..b@x.com', '.a@x.com', 'a.@x.com', 'dana@x.com\nbcc: y@x.com', '<dana@x.com>', 'dana@-x.com', 'x'.repeat(120) + '@x.com'].forEach((v) => assert.equal(emailOf(v), '', v));
  assert.equal(nameOf('  Zoë   O’Neil-Smith '), 'Zoë O’Neil-Smith'); assert.equal(nameOf('李 小龙'), '李 小龙');
  assert.equal(nameOf('<b>Win</b> $500 at http://bad.example/x'), 'b Win b at http bad example x', 'nothing that could be a link or markup is left'); assert.equal(nameOf('1234 !!'), ''); assert.ok(nameOf('a'.repeat(300)).length <= 50);
  assert.deepEqual(['203.0.113.7', '2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:0db8:0001:0002::9', '2001:db8::1', '2001:db8:0:0:5::', '::1', ''].map(networkIn), ['203.0.113.7', '2001:db8:1:2', '2001:db8:1:2', '2001:db8:0:0', '2001:db8:0:0', '0:0:0:0', 'none']);
  const seen = new Set(Array.from({ length: 400 }, newPassword)); assert.equal(seen.size, 400); seen.forEach((p) => assert.match(p, /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/));
});

test('asking for a demo sends one email with a link and a password, and keeps neither', async () => {
  const { net, ask, letter, rows } = setup();
  const r = await ask(); assert.deepEqual([r.status, r.json], [200, { ok: true }]);
  assert.equal(net.sent.length, 1); const m = letter();
  assert.equal(net.sent[0].url, 'https://graph.microsoft.com/v1.0/users/info%40techtranspire.com/sendMail'); assert.equal(net.sent[0].auth, 'Bearer token-1'); assert.equal(net.sent[0].saveToSentItems, false, 'a password never lies in Sent Items');
  assert.deepEqual(m.to, ['dana@northline.example']); assert.equal(m.subject, 'Your dashboard is ready, Dana'); assert.ok(m.html.includes(`href="${PAGE}/demo/#k=${m.k}"`) && m.html.includes('Hi Dana,') && m.html.includes('Tech Transpire, a DBA of Akhani LLC') && m.html.includes('/privacy-policy/'));
  assert.ok(!/<img|<script|<link|url\(/i.test(m.html), 'nothing in the email loads from anywhere');
  const all = JSON.stringify([rows('visitors'), rows('passes'), rows('counts'), rows('sessions')]);
  assert.ok(!all.includes(m.password) && !all.includes(m.password.replace(/-/g, '')) && !all.includes(m.k), 'the database holds neither the password nor the link'); assert.ok(!all.includes('203.0.113.7'), 'nor the network it came from');
  assert.deepEqual(rows('visitors').map((v) => [v.email, v.name, v.asks, v.opened_at]), [['dana@northline.example', 'Dana Cole', 1, null]]);
  await ask({ email: 'sam@other.example', name: 'Sam', ip: '203.0.113.8' }); assert.equal(net.tokens, 1, 'one token serves for its hour');
});

test('the name goes into the email as plain letters', () => {
  const l = letterFor({ first: 'A<b>"&', link: 'https://x.example/#k=1', password: 'AAAA-BBBB-CCCC', brand: 'T&T', site: 'https://www.x.example/', privacy: 'https://x.example/p', from: 'a@x.example' });
  assert.ok(l.html.includes('A&lt;b&gt;&quot;&amp;') && l.html.includes('T&amp;T') && !l.html.includes('<b>"')); assert.ok(l.html.includes('>x.example</a>'));
});

test('what is wrong is told, and a script is told nothing', async () => {
  const { net, ask, rows } = setup();
  assert.deepEqual([(await ask({ name: ' ' })).json.code, (await ask({ email: 'dana@northline' })).json.code], ['name', 'email']);
  for (const o of [{ more: 'filled in' }, { t: 90 }, { t: undefined }]) { const r = await ask(o); assert.deepEqual([r.status, r.json], [200, { ok: true }]); }
  assert.equal(net.sent.length, 0); assert.equal(rows('visitors').length, 0);
});

test('nobody can use it to send mail at people', async () => {
  const { net, ask, env, later } = setup({ MAILS_PER_DAY: '12' });
  for (let i = 0; i < LIMITS.mailsEach; i += 1) assert.equal((await ask({ ip: '203.0.113.' + i })).status, 200);
  const more = await ask({ ip: '203.0.113.99' }); assert.equal(more.status, 429); assert.match(more.json.error, /Three emails went to this address today/); assert.equal(net.sent.length, 3);
  let ok = 0; for (let i = 0; i < LIMITS.mailsNetwork + 2; i += 1) if ((await ask({ email: `p${i}@many.example`, ip: '198.51.100.4' })).status === 200) ok += 1;
  assert.equal(ok, LIMITS.mailsNetwork, 'one network, so many a day'); assert.equal(net.sent.length, 11);
  assert.equal((await ask({ email: 'x1@a.example', ip: '192.0.2.1' })).status, 200); const full = await ask({ email: 'x2@a.example', ip: '192.0.2.2' }); assert.deepEqual([full.status, full.json.code], [429, 'full'], 'and so many a day in all');
  later('counts', 'until', 2 * 86400000); assert.equal((await ask({ ip: '203.0.113.99' })).status, 200, 'a day later it goes on'); assert.ok(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM counts').get().n <= 3, 'and old counts are gone');
});

test('an email that does not go out leaves nothing behind and spoils nothing', async () => {
  const { net, ask, letter, rows, call, withPassword } = setup();
  net.mail = 403; const r = await ask(); assert.deepEqual([r.status, r.json.code], [502, 'mail']); assert.equal(rows('visitors').length + rows('passes').length, 0); assert.ok(rows('counts').every((c) => c.n === 0), 'and it counts toward no limit');
  net.mail = 202; await ask(); const one = letter(); net.token = 401; forgetToken(); assert.equal((await ask()).status, 502); net.token = 200;
  assert.equal(rows('visitors').length, 1, 'somebody already here stays'); assert.equal((await withPassword('dana@northline.example', one.password)).status, 200, 'and the email they have still works');
  assert.equal((await call('POST', '/api/link', { body: { k: one.k } })).status, 200);
});

test('sign-up is closed until the mail is set up', async () => {
  const { ask, call, env } = setup({ M365_CLIENT_SECRET: '' }); assert.equal(mailReady(env), false);
  const r = await ask(); assert.deepEqual([r.status, r.json.code], [503, 'off']); const h = (await call('GET', '/health')).json; assert.deepEqual([h.ok, h.db, h.key, h.mail], [true, true, true, false]);
  assert.ok(!JSON.stringify(h).includes('secret') && !JSON.stringify(h).includes(env.DEMO_KEY));
});

test('the link opens it, more than once, for thirty days', async () => {
  const { ask, letter, call, rows, later } = setup(); await ask(); const { k } = letter();
  const who = await call('POST', '/api/link', { body: { k } }); assert.deepEqual([who.json.email, who.json.name, who.json.firm, who.json.logo], ['dana@northline.example', 'Dana Cole', '', null]); assert.equal(rows('visitors')[0].opened_at, null, 'asking who it is for opens nothing');
  const a = await call('POST', '/api/signin', { body: { k } }); const b = await call('POST', '/api/signin', { body: { k } }); assert.equal(a.status, 200); assert.notEqual(a.json.token, b.json.token); assert.equal(rows('visitors')[0].visits, 2); assert.ok(rows('visitors')[0].opened_at);
  assert.ok(!JSON.stringify(rows('sessions')).includes(a.json.token), 'a token is kept only as its hash');
  assert.equal((await call('GET', '/api/me', { token: a.json.token })).json.setup, null);
  for (const bad of ['', 'short', k.slice(0, 42), k.slice(0, 42) + (k.endsWith('A') ? 'B' : 'A'), { a: 1 }]) assert.equal((await call('POST', '/api/link', { body: { k: bad } })).status, 401);
  later('passes', 'link_until', 31 * 86400000); assert.equal((await call('POST', '/api/signin', { body: { k } })).json.code, 'link'); assert.equal((await call('GET', '/api/me', { token: a.json.token })).status, 200, 'a device that is signed in stays so');
});

test('the password opens it, and guessing does not', async () => {
  const { ask, letter, call, withPassword, later } = setup(); await ask(); const { password } = letter(); const mail = 'dana@northline.example';
  for (const typed of [password, password.toLowerCase(), password.replace(/-/g, ' '), ' ' + password.replace(/-/g, '') + ' ']) assert.equal((await withPassword(mail, typed)).status, 200, typed);
  assert.equal((await withPassword('nobody@northline.example', password)).json.error, (await withPassword(mail, 'AAAA-BBBB-CCCC')).json.error, 'whether somebody is on the list is not told');
  assert.equal((await call('POST', '/api/signin', { body: { email: mail, v: password } })).status, 401, 'only the hash is taken');
  for (let i = 0; i < LIMITS.tries; i += 1) await withPassword(mail, 'WRONG' + i); const shut = await withPassword(mail, password); assert.deepEqual([shut.status, shut.json.code], [429, 'many'], 'after ten wrong ones even the right one waits');
  assert.equal((await call('POST', '/api/signin', { body: { k: letter().k } })).status, 200, 'the link still opens it'); later('counts', 'until', 16 * 60000); assert.equal((await withPassword(mail, password)).status, 200);
});

test('the newest three emails work, and an address nobody opened takes the newest name', async () => {
  const { ask, letter, withPassword, rows, env } = setup(); await ask({ name: 'Somebody Else' }); await ask(); assert.equal(rows('visitors')[0].name, 'Dana Cole');
  assert.equal((await withPassword('dana@northline.example', letter(0).password)).status, 200); await ask({ name: 'Mallory' }); assert.equal(rows('visitors')[0].name, 'Dana Cole', 'once it was opened the name stays');
  env.DB.sqlite.exec('DELETE FROM counts'); await ask(); assert.equal(rows('passes').length, LIMITS.passes); assert.equal((await withPassword('dana@northline.example', letter(0).password)).status, 401); assert.equal((await withPassword('dana@northline.example', letter(-1).password)).status, 200); assert.equal(rows('visitors').length, 1);
});

test('what they set up is kept, checked and given back', async () => {
  const { ask, letter, call, rows } = setup(); await ask(); const token = (await call('POST', '/api/signin', { body: { k: letter().k } })).json.token;
  const cfg = M.fromWords('We get a call, visit the site, send a quote, follow up, they sign', M.fromPreset('visit', { firm: 'Northline', site: 'northline.io', color: '#0a7a5c' })).cfg;
  const put = (body, t = token) => call('POST', '/api/save', { body, token: t });
  assert.equal((await put({ setup: { ...cfg, tone: 'dark', evil: 'x', steps: cfg.steps.concat([{ name: '<script>alert(1)</script>' }]) }, logo: PNG, changes: 4, secs: 95 })).status, 200);
  const v = rows('visitors')[0]; assert.equal(v.how, 'New inquiry, Site visit, Quote sent, Follow-up, Signed, script>alert(1)/script>'); assert.deepEqual([v.firm, v.site, v.changes, v.secs, v.typed], ['Northline', 'northline.io', 4, 95, 'We get a call, visit the site, send a quote, follow up, they sign']); assert.ok(!v.setup.includes('evil') && !v.setup.includes('<'));
  await put({ changes: 2, secs: 5, books: 1 }); const w = rows('visitors')[0]; assert.deepEqual([w.changes, w.secs, w.books, w.logo], [4, 100, 1, PNG], 'a count never goes back, and what is not sent stays');
  const me = (await call('GET', '/api/me', { token })).json; assert.equal(me.logo, PNG); assert.equal(me.setup.tone, 'dark'); assert.deepEqual(me.setup.steps.slice(0, 5).map((s) => s.name), cfg.steps.map((s) => s.name)); assert.equal(me.changes, 4);
  await put({ logo: null }); assert.equal(rows('visitors')[0].logo, null);
  for (const [body, code] of [[{ setup: { steps: [{ name: 'One' }] } }, 'bad'], [{ setup: 'x' }, 'bad'], [{ logo: 'data:image/svg+xml,<svg/>' }, 'logo'], [{ logo: 'data:image/png;base64,' + 'A'.repeat(LIMITS.logo) }, 'logo']]) { const r = await put(body); assert.deepEqual([r.status, r.json.code], [400, code]); }
  assert.equal((await put({ secs: 1 }, 'A'.repeat(43))).status, 401); assert.equal((await call('POST', '/api/save', { token, body: { setup: { x: 'y'.repeat(LIMITS.body) } } })).status, 413);
  assert.equal((await call('POST', '/api/signout', { token, body: {} })).status, 200); assert.equal((await call('GET', '/api/me', { token })).status, 401);
});

test('one visitor never reaches another', async () => {
  const { ask, letter, call, rows } = setup(); await ask(); const a = (await call('POST', '/api/signin', { body: { k: letter().k } })).json.token; await ask({ email: 'sam@other.example', name: 'Sam Reed' }); const b = (await call('POST', '/api/signin', { body: { k: letter().k } })).json.token;
  await call('POST', '/api/save', { token: a, body: { setup: M.fromPreset('demo', { firm: 'A firm' }), id: 2, email: 'sam@other.example' } }); assert.deepEqual(rows('visitors').map((v) => v.firm), ['A firm', null]); assert.equal((await call('GET', '/api/me', { token: b })).json.email, 'sam@other.example');
});

test('a website is read for its logo only for somebody signed in, and only so often', async () => {
  const { ask, letter, call, net } = setup(); assert.equal((await call('POST', '/api/site', { body: { site: 'northwind.io' } })).status, 401); assert.equal((await call('GET', '/api/picture?u=https%3A%2F%2Fnorthwind.io%2Fl.png')).status, 401);
  await ask(); const token = (await call('POST', '/api/signin', { body: { k: letter().k } })).json.token;
  net.pages['https://northwind.io/'] = { type: 'text/html', body: '<title>Northwind | Freight</title><img class="logo" src="/l.svg">' }; net.pages['https://northwind.io/l.svg'] = { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' };
  const got = await call('POST', '/api/site', { token, body: { site: 'https://northwind.io/about' } }); assert.equal(got.json.name, 'Northwind'); assert.equal(got.json.candidates[0].url, 'https://northwind.io/l.svg');
  const pic = await call('GET', '/api/picture?u=' + encodeURIComponent('https://northwind.io/l.svg'), { token, raw: true }); assert.equal(pic.headers.get('content-type'), 'image/svg+xml'); assert.match(pic.headers.get('content-security-policy'), /sandbox/); assert.equal(pic.headers.get('access-control-allow-origin'), PAGE);
  const before = net.asked.length; for (const s of ['localhost', '10.0.0.8', 'http://169.254.169.254/latest', 'northwind.io:8080', '']) assert.equal((await call('POST', '/api/site', { token, body: { site: s } })).status, 400, s); assert.equal((await call('GET', '/api/picture?u=' + encodeURIComponent('http://10.0.0.5/x.png'), { token })).status, 400); assert.equal(net.asked.length, before, 'nothing inside a network is ever asked');
  let ok = 0; for (let i = 0; i < LIMITS.sitesEach + 3; i += 1) if ((await call('POST', '/api/site', { token, body: { site: 'northwind.io' } })).status === 200) ok += 1; assert.equal(ok, LIMITS.sitesEach - 1);
});

test('only its own pages may use it from a browser', async () => {
  const { call } = setup(); assert.equal((await call('GET', '/health', { origin: 'https://elsewhere.example' })).status, 403); assert.equal((await call('GET', '/health', { origin: '' })).status, 200); assert.equal((await call('GET', '/health', { origin: API })).headers.get('access-control-allow-origin'), null, 'its own page needs no permission');
  const pre = await call('OPTIONS', '/api/save', { raw: true }); assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), PAGE); assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
  assert.equal((await call('GET', '/api/nothing')).status, 404); assert.equal((await call('POST', '/api/nothing', { body: {} })).status, 401);
});

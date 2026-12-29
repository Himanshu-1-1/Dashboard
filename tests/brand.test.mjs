/* A demo login's own look (backend/brand.js, Dec 16, 2026): who may set it, what is kept, what the prospect's page
   may read, and which outside addresses the logo grab will and will not touch. A fake database and a fake web; every
   company, site and password here is made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { safeHost, siteHost, safeUrl, candidatesFrom, pngOk, LIMITS } from '../backend/brand.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins, verifierB64 } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const V = {};
const v = (k) => (V[k] = V[k] || verifierB64(k + '-own-password-0001'));
/* the smallest PNG there is: one transparent pixel */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv() };
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'legal', 'activity', 'manage'], Shruti: ['zoho', 'legal'], Team: [] });
  const call = async (method, path, { user = 'Mack', auth, body, raw } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = auth || authFor(user); }
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
    if (raw) return res;
    return { status: res.status, json: await res.json() };
  };
  const addDemo = async (name, key) => {
    const r = await call('POST', '/logins/add', { body: { name, v: v(key), perms: [], tabs: ['myday', 'today'], roles: ['demo'] } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json.people.find((p) => p.name === name && !p.removed_at);
  };
  const signin = (key) => call('POST', '/auth/signin', { user: null, body: { v: v(key), epoch: 1 } });
  return { env, call, addDemo, signin };
};
/* A made-up web: { 'https://host/path': { status, type, body, location } }. Returns what was asked for. */
const fakeWeb = (pages) => {
  const prev = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push(String(url));
    assert.equal(init.redirect, 'manual', 'every hop is checked here, never followed blind');
    const p = pages[String(url)];
    if (!p) throw new TypeError('no such host');
    const headers = new Headers();
    if (p.type) headers.set('content-type', p.type);
    if (p.location) headers.set('location', p.location);
    return new Response(p.status >= 300 && p.status < 400 ? null : p.body == null ? '' : p.body, { status: p.status || 200, headers });
  };
  return { seen, restore: () => { globalThis.fetch = prev; } };
};

test('only a public website over https is ever read', () => {
  ['acme.example.com', 'www.northwind.io', 'a-b.co.uk'].forEach((h) => assert.equal(safeHost(h), h));
  ['localhost', '127.0.0.1', '10.0.0.8', '169.254.169.254', 'intranet', 'db.internal', 'printer.local', 'site.test', 'x.example', 'a..b.com', '-a.com', '[::1]', 'acme.com:8443', 'acme.123', ''].forEach((h) => assert.equal(safeHost(h), null, h));
  assert.equal(siteHost(' HTTPS://Www.Northwind.io/about?x=1 '), 'www.northwind.io');
  assert.equal(siteHost('northwind.io'), 'northwind.io');
  assert.equal(siteHost('pat@northwind.io'), null, 'an email address is never sent as a site');
  assert.equal(siteHost('northwind.io:8080'), null);
  assert.equal(safeUrl('http://northwind.io/logo.png'), 'https://northwind.io/logo.png', 'http is read as https');
  assert.equal(safeUrl('/img/logo.svg', 'https://northwind.io/home'), 'https://northwind.io/img/logo.svg');
  assert.equal(safeUrl('//cdn.northwind.io/l.png', 'https://northwind.io/'), 'https://cdn.northwind.io/l.png');
  ['ftp://northwind.io/x', 'https://user:pw@northwind.io/', 'https://192.168.1.4/x.png', 'https://northwind.io:8443/x', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'file:///etc/passwd'].forEach((u) => assert.equal(safeUrl(u, 'https://northwind.io/'), null, u));
});

test('a logo drawn in the page, named in its description or kept as a data address is found too', () => {
  const drawn = `<header><a class="navbar-brand" href="/"><svg viewBox="0 0 90 30" onload="steal()"><script>steal()</script><use href="#x"/></svg><svg viewBox="0 0 90 30" onload="steal()"><script>steal()</script><path d="M0 0h9v9z" fill="#0a5"/><a href="https://bad.example/x"><text>Acme</text></a></svg></a>
    <button><svg viewBox="0 0 9 9"><path d="M1 1h7"/></svg></button><div class="partner-logos"><svg><path d="M0 0h1"/></svg></div></header>`;
  const one = candidatesFrom(drawn, 'https://acme.io/').candidates;
  assert.equal(one.length, 2, 'the drawing and the favicon, not the button, the partner or the one that points elsewhere');
  const svg = decodeURIComponent(one[0].url.replace('data:image/svg+xml,', ''));
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.includes('fill="#0a5"'));
  assert.ok(!/steal|onload|bad\.example/.test(svg), 'nothing that could run or load something is left in it');
  const both = `<header><a class="logo"><svg viewBox="0 0 9 9"><path d="M0 0h9"/></svg></a></header><footer><img class="logo-small" src="/small.png"></footer>`;
  assert.deepEqual(candidatesFrom(both, 'https://acme.io/').candidates.map((c) => c.url.slice(0, 18)).slice(0, 2), ['data:image/svg+xml', 'https://acme.io/sm'], 'the one that stands first on the page comes first');
  const link = candidatesFrom('<header><a class="brand" href="/"><img src="/_astro/abc.webp" alt=""></a></header><div class="our-clients"><img class="logo" src="/theirs.png"></div><p class="brand">We <b>build</b></p><img src="/team.jpg" alt="Us">', 'https://acme.io/').candidates.map((c) => c.url);
  assert.deepEqual(link, ['https://acme.io/_astro/abc.webp', 'https://acme.io/favicon.ico'], 'a picture inside the link called brand is the logo, a client’s is not');
  const t0 = performance.now(); candidatesFrom('<svg class="logo">'.repeat(22000), 'https://acme.io/'); assert.ok(performance.now() - t0 < 150, 'a page that never closes its drawings is not read over and over');
  const said = `<script type="application/ld+json">{"@graph":[{"@type":"Organization","name":"Acme","logo":{"@type":"ImageObject","url":"/media/acme.png"}}]}</script><script type="application/ld+json">{ not json</script><link rel="apple-touch-icon" href="/t.png">`;
  assert.deepEqual(candidatesFrom(said, 'https://acme.io/').candidates.map((c) => c.url).slice(0, 2), ['https://acme.io/media/acme.png', 'https://acme.io/t.png']);
  assert.equal(candidatesFrom('<script type="application/ld+json">{"logo":"http://10.0.0.5/l.png"}</script>', 'https://acme.io/').candidates.length, 1, 'an address inside a network is not read from there either');
  const own = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(candidatesFrom(`<img class="site-logo" src="${own}">`, 'https://acme.io/').candidates[0].url, own);
  assert.equal(candidatesFrom(`<img class="hero" src="${own}"><img class="logo" src="data:text/html,x">`, 'https://acme.io/').candidates.length, 1, 'only a picture that is called a logo');
  assert.ok(candidatesFrom('<div class="logo">' + '<svg><path d="M0 0"/></svg>'.repeat(30) + '</div>', 'https://acme.io/').candidates.length <= LIMITS.candidates);
});

test('a home page gives its logo candidates best first, its name and its color', () => {
  const html = `<html><head><title>Northwind Traders | Freight you can plan around</title>
    <meta property="og:site_name" content="Northwind &amp; Co">
    <meta name="theme-color" content="#0A5">
    <meta property="og:image" content="https://cdn.northwind.io/share.jpg">
    <link rel="icon" href="/favicon-32.png" sizes="32x32"><link rel="apple-touch-icon" href="/touch.png">
    <link rel="mask-icon" href="/mask.svg"><link rel="stylesheet" href="/site.css">
    </head><body><header><img class="site-logo" src="/img/northwind-logo.svg" alt="Northwind"></header>
    <img src="/img/hero.jpg" alt="A truck"><img class="partner-logo" src="/img/partner-logo.png">
    <img class="logo" src="data:image/gif;base64,R0lGOD" data-src="/img/lazy-logo.png">
    <img alt="logo" src="http://10.0.0.5/logo.png"><img alt="our logo" src="javascript:alert(1)"></body></html>`;
  const out = candidatesFrom(html, 'https://northwind.io/');
  assert.equal(out.name, 'Northwind & Co');
  assert.equal(out.theme, '#00aa55');
  assert.deepEqual(out.candidates.map((c) => [c.kind, c.url]), [
    ['logo', 'https://northwind.io/img/northwind-logo.svg'], ['logo', 'https://northwind.io/img/lazy-logo.png'],
    ['icon', 'https://northwind.io/touch.png'], ['icon', 'https://northwind.io/favicon-32.png'],
    ['shared', 'https://cdn.northwind.io/share.jpg'], ['icon', 'https://northwind.io/favicon.ico'],
  ], 'a partner’s logo, the hero, a private address and a script are never candidates');
  assert.equal(candidatesFrom('<title>Acme Robotics - Home</title>', 'https://acme.io/').name, 'Acme Robotics');
  assert.ok(candidatesFrom('<img class="logo" src="/a.png">'.repeat(40), 'https://acme.io/').candidates.length <= LIMITS.candidates);
});

test('only a small PNG is kept as a logo', () => {
  assert.equal(pngOk(PNG), PNG);
  assert.equal(pngOk(PNG.replace('image/png', 'image/svg+xml')), null);
  assert.equal(pngOk('data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64')), null, 'the bytes must be a PNG, whatever the label says');
  assert.equal(pngOk('data:image/png;base64,' + 'iVBORw0KGgo' + 'A'.repeat(Math.ceil(LIMITS.logo / 3) * 4 + 100)), null, 'too large');
  assert.equal(pngOk('https://northwind.io/logo.png'), null);
});

test('a manager sets a demo login’s logo, name and color; the prospect’s page reads only its own', async () => {
  const { env, call, addDemo, signin } = setup();
  const acme = await addDemo('Acme Demo', 'acme');
  const globex = await addDemo('Globex Demo', 'globex');
  assert.equal(acme.brand, null);
  const before = await signin('acme');
  assert.equal(before.json.brand, null, 'no brand yet');
  /* who may */
  for (const user of ['Shruti', 'Team']) {
    const r = await call('POST', '/logins/brand/save', { user, body: { id: acme.id, name: 'Acme Robotics', accent: '#0a55aa', logo: PNG } });
    assert.equal(r.status, 403, user);
  }
  const demoTry = await call('POST', '/logins/brand/save', { user: 'Acme Demo', auth: before.json.token, body: { id: acme.id, name: 'X', logo: PNG } });
  assert.deepEqual([demoTry.status, demoTry.json.code], [403, 'demo'], 'a demo login cannot set its own');
  /* what is refused */
  const shruti = (await call('GET', '/logins')).json.people.find((p) => p.name === 'Shruti');
  assert.equal((await call('POST', '/logins/brand/save', { body: { id: shruti.id, name: 'Acme', logo: PNG } })).status, 400, 'only a demo login has a brand');
  assert.equal((await call('POST', '/logins/brand/save', { body: { id: acme.id, name: '   ', logo: PNG } })).status, 400);
  assert.equal((await call('POST', '/logins/brand/save', { body: { id: acme.id, name: 'Acme', accent: 'red', logo: PNG } })).status, 400);
  assert.equal((await call('POST', '/logins/brand/save', { body: { id: acme.id, name: 'Acme', site: 'http://10.0.0.5', logo: PNG } })).status, 400);
  assert.equal((await call('POST', '/logins/brand/save', { body: { id: acme.id, name: 'Acme', logo: 'data:image/svg+xml;base64,PHN2Zz4=' } })).status, 400);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM brands').get().n, 0, 'nothing kept from a refused save');
  /* saved */
  const saved = await call('POST', '/logins/brand/save', { body: { id: acme.id, name: '  Acme <b>Robotics</b>\n', site: 'https://www.acme-robotics.io/about', accent: '#0A55AA', tone: 'dark', logo: PNG } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.deepEqual([saved.json.brand.name, saved.json.brand.site, saved.json.brand.accent, saved.json.brand.tone, saved.json.brand.has_logo], ['Acme b Robotics /b', 'www.acme-robotics.io', '#0a55aa', 'dark', true]);
  assert.equal('logo' in saved.json.brand, false);
  const list = await call('GET', '/logins');
  const row = list.json.people.find((p) => p.id === acme.id);
  assert.equal(row.brand.rev, saved.json.brand.rev);
  assert.equal('logo' in row.brand, false, 'the list never carries logos');
  assert.equal(list.json.people.find((p) => p.name === 'Mack').brand, null);
  assert.match(list.json.log[0].detail, /their logo and their color/);
  assert.equal(list.json.log[0].action, 'brand');
  const full = await call('GET', `/logins/brand?id=${acme.id}`);
  assert.equal(full.json.brand.logo, PNG);
  assert.equal((await call('GET', `/logins/brand?id=${acme.id}`, { user: 'Shruti' })).status, 403);
  /* the prospect */
  const s = await signin('acme');
  assert.deepEqual(s.json.brand, { rev: saved.json.brand.rev });
  const own = await call('GET', '/brand', { user: 'Acme Demo', auth: s.json.token });
  assert.equal(own.status, 200);
  assert.deepEqual(own.json.brand, { rev: saved.json.brand.rev, name: 'Acme b Robotics /b', accent: '#0a55aa', tone: 'dark', logo: PNG }, 'how it looks, not who set it or from which site');
  const check = await call('POST', '/auth/session', { user: 'Acme Demo', auth: s.json.token, body: { epoch: 1 } });
  assert.deepEqual(check.json.brand, { rev: saved.json.brand.rev }, 'the session check says when the look changed');
  for (const [m, p] of [['GET', '/me'], ['GET', '/logins'], ['GET', `/logins/brand?id=${acme.id}`], ['POST', '/logins/brand/grab'], ['GET', '/changes']]) {
    const r = await call(m, p, { user: 'Acme Demo', auth: s.json.token, body: m === 'POST' ? { site: 'acme.io' } : undefined });
    assert.deepEqual([r.status, r.json.code], [403, 'demo'], `${m} ${p} stays closed`);
  }
  const other = await signin('globex');
  assert.equal(other.json.brand, null);
  assert.equal((await call('GET', '/brand', { user: 'Globex Demo', auth: other.json.token })).json.brand, null, 'another prospect sees nothing of it');
  assert.equal((await call('GET', '/brand')).json.brand, null, 'a teammate has no brand');
  assert.equal((await call('GET', '/brand', { user: null })).status, 401);
  /* a change gives a new version; setting a brand never moves the data key */
  const again = await call('POST', '/logins/brand/save', { body: { id: acme.id, name: 'Acme Robotics', accent: '#0a55aa', tone: 'dark', logo: PNG } });
  assert.notEqual(again.json.brand.rev, saved.json.brand.rev);
  assert.equal((await call('GET', '/health', { user: null })).json.epoch, 1);
  /* cleared, and removed with the login */
  assert.equal((await call('POST', '/logins/brand/clear', { body: { id: acme.id } })).json.brand, null);
  assert.equal((await signin('acme')).json.brand, null);
  await call('POST', '/logins/brand/save', { body: { id: globex.id, name: 'Globex', logo: PNG } });
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM brands').get().n, 1);
  assert.equal((await call('POST', '/logins/remove', { body: { id: globex.id } })).status, 200);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM brands').get().n, 0, 'a removed login leaves no brand behind');
});

test('the logo grab reads the site a manager typed, checks every redirect, and passes only images through', async () => {
  const { call } = setup();
  const web = fakeWeb({
    'https://northwind.io/': { status: 301, location: 'https://www.northwind.io/' },
    'https://www.northwind.io/': { status: 200, type: 'text/html; charset=utf-8', body: '<title>Northwind</title><meta name="theme-color" content="#123456"><img class="logo" src="/logo.png"><link rel="icon" href="//cdn.northwind.io/i.svg" type="image/svg+xml">' },
    'https://www.northwind.io/logo.png': { status: 200, type: 'image/png', body: 'PNGBYTES' },
    'https://cdn.northwind.io/i.svg': { status: 200, type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    'https://www.northwind.io/page.html': { status: 200, type: 'text/html', body: '<html>' },
    'https://www.northwind.io/big.png': { status: 200, type: 'image/png', body: 'x'.repeat(LIMITS.image + 10) },
    'https://sneaky.io/': { status: 302, location: 'http://169.254.169.254/latest/meta-data' },
    'https://loop.io/': { status: 302, location: 'https://loop.io/' },
    'https://www.onlywww.io/': { status: 200, type: 'text/html', body: '<title>Only WWW</title>' },
    'https://down.io/': { status: 503, type: 'text/html', body: 'down' },
    'https://www.northwind.io/hop.png': { status: 302, location: 'https://internal.corp/logo.png' },
  });
  try {
    const g = await call('POST', '/logins/brand/grab', { body: { site: 'https://Northwind.io/contact' } });
    assert.equal(g.status, 200, JSON.stringify(g.json));
    assert.deepEqual([g.json.site, g.json.page, g.json.name, g.json.theme], ['northwind.io', 'https://www.northwind.io/', 'Northwind', '#123456']);
    assert.deepEqual(g.json.candidates, [{ kind: 'logo', url: 'https://www.northwind.io/logo.png' }, { kind: 'icon', url: 'https://cdn.northwind.io/i.svg' }, { kind: 'icon', url: 'https://www.northwind.io/favicon.ico' }]);
    /* refused before anything is fetched */
    const n0 = web.seen.length;
    for (const site of ['localhost', '10.1.2.3', 'http://169.254.169.254/', 'files.internal', 'pat@northwind.io', '']) {
      const r = await call('POST', '/logins/brand/grab', { body: { site } });
      assert.equal(r.status, 400, site);
    }
    assert.equal(web.seen.length, n0, 'no request left for a refused address');
    /* a redirect to an address inside a network is not followed */
    const sneaky = await call('POST', '/logins/brand/grab', { body: { site: 'sneaky.io' } });
    assert.deepEqual([sneaky.status, sneaky.json.code], [502, 'unreachable']);
    assert.ok(!web.seen.some((u) => u.includes('169.254')), 'the private address was never asked');
    assert.equal((await call('POST', '/logins/brand/grab', { body: { site: 'loop.io' } })).status, 502);
    assert.equal((await call('POST', '/logins/brand/grab', { body: { site: 'down.io' } })).status, 502);
    assert.equal((await call('POST', '/logins/brand/grab', { body: { site: 'onlywww.io' } })).json.name, 'Only WWW', 'a site that answers only on www');
    /* who may */
    assert.equal((await call('POST', '/logins/brand/grab', { user: 'Shruti', body: { site: 'northwind.io' } })).status, 403);
    assert.equal((await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://www.northwind.io/logo.png'), { user: 'Shruti' })).status, 403);
    /* images */
    const img = await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://www.northwind.io/logo.png'), { raw: true });
    assert.deepEqual([img.status, img.headers.get('content-type'), img.headers.get('access-control-allow-origin'), await img.text()], [200, 'image/png', ORIGIN, 'PNGBYTES']);
    assert.match(img.headers.get('content-security-policy'), /sandbox/);
    const svg = await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://cdn.northwind.io/i.svg'), { raw: true });
    assert.equal(svg.headers.get('content-type'), 'image/svg+xml');
    assert.equal((await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://www.northwind.io/page.html'))).status, 502, 'a page is not an image');
    assert.equal((await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://www.northwind.io/big.png'))).status, 413);
    assert.equal((await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://www.northwind.io/hop.png'))).status, 502);
    assert.equal((await call('GET', '/logins/brand/image?u=' + encodeURIComponent('https://192.168.0.9/logo.png'))).status, 400);
    assert.ok(!web.seen.some((u) => /internal\.corp|192\.168/.test(u)));
  } finally { web.restore(); }
});

test('a manager can read only so many websites in a day', async () => {
  const { env, call } = setup();
  const web = fakeWeb({ 'https://acme.io/': { status: 200, type: 'text/html', body: '<title>Acme</title>' } });
  try {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
    env.DB.sqlite.prepare('INSERT INTO kv (k, v, exp) VALUES (?, ?, ?)').run(`brand_grab:Mack:${day}`, String(LIMITS.grabsPerDay - 1), Date.now() + 1e6);
    assert.equal((await call('POST', '/logins/brand/grab', { body: { site: 'acme.io' } })).status, 200);
    const over = await call('POST', '/logins/brand/grab', { body: { site: 'acme.io' } });
    assert.deepEqual([over.status, over.json.code], [429, 'day']);
  } finally { web.restore(); }
});

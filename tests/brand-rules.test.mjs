/* The rules behind a demo login's own look (artifact/brand-rules.js): which site a CRM person or company points to,
   what a logo's pixels say, and an accent that stays readable on the dashboard's light and dark surfaces. Synthetic
   people, companies and pixels. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../artifact/brand-rules.js');

test('any accent is made readable on both surfaces, and keeps its hue', () => {
  const brands = ['#0a55aa', '#e4002b', '#ffcc00', '#00a651', '#ff7a00', '#6f2da8', '#00bcd4', '#f9d5e5', '#1b1f3b', '#7cfc00', '#ff69b4', '#003300', '#fdfd96', '#8b0000'];
  brands.forEach((hex) => {
    const s = R.accentSet(hex);
    assert.equal(s.neutral, false, hex);
    for (const [mode, surf] of [['light', R.SURF.light.bg], ['dark', R.SURF.dark.panel]]) {
      const m = s[mode];
      assert.ok(R.contrast(m.fill, surf) >= 3, `${hex} ${mode} fill against the page: ${R.contrast(m.fill, surf).toFixed(2)}`);
      assert.ok(R.contrast(m.ink, m.fill) >= 4.5, `${hex} ${mode} words on the fill: ${R.contrast(m.ink, m.fill).toFixed(2)}`);
      assert.ok(R.contrast(m.text, surf) >= 4.5, `${hex} ${mode} accent as words: ${R.contrast(m.text, surf).toFixed(2)}`);
      const d = Math.abs(R.toOklch(m.fill).h - R.toOklch(hex).h);
      assert.ok(Math.min(d, 2 * Math.PI - d) < 0.35, `${hex} ${mode} keeps its hue`);
    }
  });
  /* a color that already works is left as it is */
  assert.equal(R.accentSet('#0a55aa').light.fill, '#0a55aa');
  assert.equal(R.accentSet('#0A55AA').accent, '#0a55aa');
});

test('a black, white or gray brand leaves the dashboard neutral', () => {
  ['#000000', '#ffffff', '#777777', '#1a1a19', '#f2f2f0'].forEach((hex) => assert.equal(R.accentSet(hex).neutral, true, hex));
  assert.equal(R.accentSet('not a color'), null);
  assert.equal(R.accentSet(''), null);
});

const pixels = (w, h, paint) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const [r, g, b, a] = paint(x, y); d.set([r, g, b, a], 4 * (y * w + x)); } return d; };
test('a logo’s pixels give its colors, most used first, and say whether the mark is dark or light', () => {
  /* a blue mark with an orange block beside it, and one stray green pixel, on a clear background */
  const blue = R.palette(pixels(40, 20, (x, y) => (x > 4 && x < 30 && y > 3 && y < 16 ? [10, 85, 170, 255] : x >= 32 && x < 39 && y > 3 && y < 16 ? [255, 122, 0, 255] : x === 0 && y === 19 ? [0, 200, 0, 255] : [0, 0, 0, 0])), 40, 20);
  assert.equal(blue.colors.length, 2, 'a speck is not a brand color');
  assert.ok(Math.abs(R.toOklch(blue.colors[1]).h - R.toOklch('#ff7a00').h) < 0.1, 'orange second');
  assert.ok(Math.abs(R.toOklch(blue.colors[0]).h - R.toOklch('#0a55aa').h) < 0.1, 'blue first');
  assert.equal(blue.boxed, false);
  assert.equal(blue.neutral, false);
  /* a black wordmark on a clear background needs a light plate in dark mode */
  const black = R.palette(pixels(30, 10, (x, y) => (y > 2 && y < 8 ? [12, 12, 12, 255] : [0, 0, 0, 0])), 30, 10);
  assert.deepEqual([black.colors, black.tone, black.neutral], [[], 'dark', true]);
  /* a white wordmark needs a dark plate in light mode */
  assert.equal(R.palette(pixels(30, 10, (x, y) => (y > 2 && y < 8 ? [250, 250, 250, 255] : [0, 0, 0, 0])), 30, 10).tone, 'light');
  /* a logo with its own white background is shown as it is */
  const boxed = R.palette(pixels(30, 10, (x, y) => (y > 2 && y < 8 && x > 3 && x < 26 ? [228, 0, 43, 255] : [255, 255, 255, 255])), 30, 10);
  assert.deepEqual([boxed.boxed, boxed.tone, boxed.colors.length], [true, 'mid', 1]);
  assert.deepEqual(R.palette(new Uint8ClampedArray(0), 0, 0), { colors: [], tone: 'mid', boxed: false, neutral: true });
  assert.deepEqual(R.fitLogo(2000, 500), { w: 480, h: 120 });
  assert.deepEqual(R.fitLogo(64, 64), { w: 64, h: 64 }, 'a small icon is never blown up');
  assert.deepEqual(R.fitLogo(300, 900), { w: 53, h: 160 });
});

const ACCOUNTS = [
  { id: 'a1', name: 'Northwind Traders', website: 'https://www.northwind.io/about', domain: 'northwind.io' },
  { id: 'a2', name: 'Acme Robotics', website: null, domain: null },
  { id: 'a3', name: 'Lone Pine Consulting', website: null, domain: null },
];
const PEOPLE = [
  { id: 'p1', name: 'Nora West', title: 'COO', account: 'Northwind Traders', account_id: 'a1', email: 'nora@gmail.com' },
  { id: 'p2', name: 'Ravi Acharya', title: 'CEO', account: 'Acme Robotics', account_id: 'a2', email: 'ravi@acme-robotics.io' },
  { id: 'p3', name: 'Lena Pine', title: 'Owner', account: 'Lone Pine Consulting', account_id: 'a3', email: 'lena.pine@yahoo.com' },
  { id: 'p4', name: 'Noah Pike', title: null, account: null, account_id: null, email: 'noah@pike-partners.com' },
];
test('the website comes from the company in the CRM, else from a work email’s domain, never a mailbox provider', () => {
  assert.deepEqual(R.siteFor({ account: ACCOUNTS[0], person: PEOPLE[0] }), { site: 'northwind.io', from: 'website' });
  assert.deepEqual(R.siteFor({ account: { name: 'X', website: 'HTTP://WWW.Example-Co.com/path?x=1', domain: null } }), { site: 'example-co.com', from: 'website' });
  assert.deepEqual(R.siteFor({ account: ACCOUNTS[1], person: PEOPLE[1] }), { site: 'acme-robotics.io', from: 'email' });
  assert.deepEqual(R.siteFor({ account: ACCOUNTS[2], person: PEOPLE[2] }), { site: '', from: null }, 'a personal mailbox is not a company site');
  assert.deepEqual(R.siteFor({ account: ACCOUNTS[1], people: [PEOPLE[1], { email: 'x@gmail.com' }] }), { site: 'acme-robotics.io', from: 'email' }, 'a company with no website: its people’s work domain');
  assert.deepEqual(R.siteFor({ person: PEOPLE[3] }), { site: 'pike-partners.com', from: 'email' });
  assert.deepEqual(R.siteFor(null), { site: '', from: null });
  assert.equal(R.emailDomain('Pat@Sub.Example-Co.com'), 'sub.example-co.com');
  assert.equal(R.hostOf('pat@example.com'), '', 'an address is never read as a site');
});

test('one search finds people and companies, and says where each one’s logo would be looked for', () => {
  const rows = R.suggest('no', PEOPLE, ACCOUNTS);
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.site, r.from]), [
    ['account', 'Northwind Traders', 'northwind.io', 'website'], ['person', 'Noah Pike', 'pike-partners.com', 'email'], ['person', 'Nora West', 'northwind.io', 'website'],
  ]);
  assert.equal(rows[2].company, 'Northwind Traders');
  assert.deepEqual(R.suggest('acme', PEOPLE, ACCOUNTS).map((r) => [r.label, r.site, r.from]), [['Acme Robotics', 'acme-robotics.io', 'email']]);
  assert.deepEqual(R.suggest('pine', PEOPLE, ACCOUNTS).map((r) => [r.label, r.site]), [['Lone Pine Consulting', ''], ['Lena Pine', '']], 'found, with no site to offer');
  assert.deepEqual(R.suggest('n', PEOPLE, ACCOUNTS), [], 'two letters start it');
  assert.equal(R.suggest('a', PEOPLE, ACCOUNTS).length, 0);
  assert.ok(R.suggest('ro', PEOPLE, ACCOUNTS, 1).length === 1);
  assert.ok(!JSON.stringify(R.suggest('no', PEOPLE, ACCOUNTS)).includes('@'), 'no address leaves the search');
});

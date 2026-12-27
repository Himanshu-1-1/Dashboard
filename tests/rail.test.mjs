/* The list of the open tab's sections beside the page (artifact/rail.js, CC_RAIL_RULES). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../artifact/rail.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('a heading becomes a line of the list: no count at its end, nothing after a dash or a colon', () => {
  assert.equal(R.short('  Who we\n  spoke with  '), 'Who we spoke with');
  assert.equal(R.short('Duplicates (12)'), 'Duplicates');
  assert.equal(R.short('Account coverage — executives per account'), 'Account coverage');
  assert.equal(R.short('Priority 3: people to move'), 'Priority 3');
  assert.equal(R.short('To do: this week'), 'To do: this week', 'too little would be left');
  assert.equal(R.short('Follow-ups we missed'), 'Follow-ups we missed', 'a hyphen is not a dash');
  assert.equal(R.short('(none)'), '(none)', 'a heading is never emptied');
  assert.equal(R.short(null), '');
});

test('a card goes by the name kept for its id, then for its class, and an empty name leaves it out', () => {
  assert.equal(R.nameOf('overview', 'attention', ['cc-card', 'cc-backlog']), 'Backlog');
  assert.equal(R.nameOf('qa', '', ['cc-card', 'cc-qa-hero']), 'Score');
  assert.equal(R.nameOf('deals', '', ['cc-card', 'cc-qa-hero']), null, 'only on its own tab');
  assert.equal(R.nameOf('today', 'b2-list', ['cc-card']), '', 'the drill is never a place of its own');
  assert.equal(R.nameOf('today', 'b2-work', ['cc-card'], { 'b2-work': 'Who to contact' }), 'Who to contact', 'the tab’s own names come first');
  assert.equal(R.nameOf('overview', 'something-new', ['cc-card']), null, 'a new card goes by its heading');
  assert.equal(R.nameOf('a-new-tab', 'something-new', ['cc-card']), null, 'and so does a new tab’s');
  assert.equal(R.nameOf('constructor', 'constructor', ['toString'], {}), null);
});

test('cards side by side under one name are one line, which goes to the first of them', () => {
  const list = R.merge([{ name: 'Backlog', nodes: [1] }, { name: 'Each campaign', nodes: [2] }, { name: 'Each campaign', nodes: [3] }, { name: 'Targets', nodes: [4] }, { name: 'Each campaign', nodes: [5] }]);
  assert.deepEqual(list, [{ name: 'Backlog', nodes: [1] }, { name: 'Each campaign', nodes: [2, 3] }, { name: 'Targets', nodes: [4] }, { name: 'Each campaign', nodes: [5] }]);
  assert.deepEqual(R.merge([]), []);
});

test('the section being read is the last one past the line', () => {
  assert.equal(R.currentAt([120, 900, 1700], 200), 0);
  assert.equal(R.currentAt([-800, 190, 990], 200), 1);
  assert.equal(R.currentAt([-1600, -600, 201], 200), 2, 'a pixel of rounding counts as reached');
  assert.equal(R.currentAt([420, 900], 200), 0, 'at the very top it is the first there is');
  assert.equal(R.currentAt([-900, 100, 104, 800], 200), 1, 'of two side by side, the first');
  assert.equal(R.currentAt([-900, null, 800], 200), 0, 'a card a redraw took away is passed over');
  assert.equal(R.currentAt([], 200), -1);
});

test('the line slides down the window over the last screenful, so the last sections get their turn', () => {
  const at = (y, max = 5000, vh = 1000) => Math.round(R.lineAt({ y, vh, max }));
  assert.equal(at(0), 333);
  assert.equal(at(4000), 333, 'a screenful from the end nothing has changed yet');
  assert.equal(at(4500), 667);
  assert.equal(at(5000), 1000, 'at the end the line is the bottom of the window');
  assert.equal(at(0, 5000, 1400), 400, 'on a tall window it stays near the top');
  assert.equal(at(0, 0), 333, 'a page with nothing to scroll');
  assert.ok(at(0, 300) < 340 && at(300, 300) === 1000, 'a short page has the whole way from its top to its end');
  /* on the way down no section is passed over: every one is marked at some point */
  const tops = [300, 1100, 2400, 4600, 4900, 5300, 5700, 5950]; const seen = new Set();
  for (let y = 0; y <= 5000; y += 10) seen.add(R.currentAt(tops.map((t) => t - y), R.lineAt({ y, vh: 1000, max: 5000 })));
  assert.deepEqual([...seen], [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('every name in the list belongs to something still on the page', () => {
  const code = read('site/index.html') + readdirSync(new URL('../artifact', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'rail.js').map((f) => read('artifact/' + f)).join('\n');
  const gone = Object.values(R.NAMES).flatMap((own) => Object.keys(own)).filter((k) => {
    const name = k.slice(1).replace(/^cc-tg-(myday|deals)$/, 'cc-tg-').replace(/^cc-ms-(fn|b2b|myday)$/, 'cc-ms-');
    return !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(code);
  });
  assert.deepEqual(gone, [], 'renamed or removed: change it in NAMES too');
  /* a tab with more than one bar names them all, with a comma between */
  for (const [tab, bars] of Object.entries(R.VIEWS)) for (const bar of bars.split(', ')) assert.ok(code.includes(bar.slice(1)), `${tab}: ${bar}`);
  for (const tab of [...Object.keys(R.NAMES), ...Object.keys(R.VIEWS), ...R.INSIDE]) assert.ok(code.includes(`id="${tab}" role="tabpanel"`), tab);
});

test('every section of the B2B tab has a short name, the one its row of links uses too', () => {
  const src = read('artifact/b2b-work.js');
  const place = src.slice(src.indexOf('const PLACE = {'), src.indexOf('const OLD = '));
  const pairs = [...place.matchAll(/\['([\w-]+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]);
  assert.equal(pairs.length, 30);
  assert.equal(new Set(pairs.map((p) => p[0])).size, 30, 'each stands in one view');
  assert.equal(new Set(pairs.map((p) => p[1])).size, 30, 'no two read the same');
  pairs.forEach(([id, name]) => assert.ok(name.length <= 26, `${id}: ${name}`));
  assert.ok(Object.values(R.NAMES).flatMap((own) => Object.values(own)).every((n) => n.length <= 26), 'a line of the list stays short');
});

test('every section of the Founder Network tab stands in one of its three views', () => {
  const src = read('artifact/fn-today.js');
  const at = src.indexOf('const PLACE = {'); assert.ok(at > 0, 'the list of views');
  const place = src.slice(at, src.indexOf('};', at));
  const ids = [...place.matchAll(/'((?:ft|cc)-[\w-]+)'/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'each stands in one view');
  const cards = [...new Set([...src.matchAll(/\bcard\('(ft-[\w-]+)'/g)].map((m) => m[1]))];
  assert.deepEqual(cards.filter((id) => !ids.includes(id)), [], 'a new card needs its view in PLACE');
});

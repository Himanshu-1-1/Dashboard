// The public demo's made-up world (demo/world.js): it builds every dataset the live page reads, keeps the same people
// on every day, and never carries a real-looking address, phone number or the team's own surnames.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, existsSync, readFileSync as rf } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = readFileSync(join(root, 'demo', 'world.js'), 'utf8');
const run = (day) => {
  const RD = Date;
  const off = day ? Date.parse(day + 'T18:00:00Z') - RD.now() : 0;
  class D extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } }
  const box = { window: { __DEMO_NOW__: () => D.now() }, Intl, Date: D, Math, JSON, String, Number, Object, Array, Map, Set };
  vm.runInNewContext(SRC, box);
  return box.window;
};

test('the world fills the datasets the page reads', () => {
  const W = run('2026-12-15');
  const D = W.__DASH_DATA__.datasets; const S = W.__SEALED__.datasets;
  ['qa_contacts', 'qa_accounts', 'deals', 'rb_deals', 'meetings', 'b2b_meetings', 'contact_notes', 'open_tasks', 'sign_docs', 'p3_hist', 'introductions', 'b2b_all', 'wi_b2b_people'].forEach((id) => assert.ok(D[id] && D[id].data.length > 0, id));
  ['b2b_cal', 'b2b_ff', 'ff_summaries', 'li_dm', 'li_twoway', 'meet_briefs', 'fn_drafts', 'deal_signals', 'cal_all', 'touch_all', 'mack_network', 'res_people', 'wa_threads', 'b2b_mail'].forEach((id) => assert.ok(Array.isArray(S[id]) && S[id].length > 0, id));
  assert.ok(W.__DEMO_FEED__.items.length > 50, 'the conversation history has items');
});

test('the same people and companies on every day', () => {
  const names = (W) => new Set([...W.__DASH_DATA__.datasets.qa_contacts.data.map((r) => r.Full_Name), ...W.__DASH_DATA__.datasets.qa_accounts.data.map((r) => r.Account_Name), ...W.__SEALED__.datasets.mack_network.map((r) => r.first + ' ' + r.last)]);
  const a = names(run('2026-12-15')); const b = names(run('2026-12-19')); const c = names(run('2027-01-27'));
  assert.deepEqual([...a].sort(), [...b].sort());
  assert.deepEqual([...a].sort(), [...c].sort());
});

test('no real-looking address, number or surname', () => {
  const W = run('2026-12-15');
  const contacts = W.__DASH_DATA__.datasets.qa_contacts.data;
  contacts.forEach((r) => {
    if (r.Email) assert.match(r.Email, /\.example$/);
    if (r.Phone) assert.match(r.Phone, /555-01\d\d$/);
    assert.doesNotMatch(r.Full_Name, /Akhani/);
  });
  W.__DASH_DATA__.datasets.qa_accounts.data.forEach((a) => assert.match(a.Website, /\.example$/));
  const text = JSON.stringify(W.__DASH_DATA__) + JSON.stringify(W.__SEALED__);
  assert.doesNotMatch(text, /@(techtranspire|trueleansolutions|akhani)\./i);
});

const hasEsbuild = existsSync(join(root, 'demo', 'node_modules', 'esbuild'));
test('the demo build ships only minified files named by hash, and no data file', { skip: hasEsbuild ? false : 'esbuild is not installed (npm install --prefix demo)' }, () => {
  const out = mkdtempSync(join(tmpdir(), 'demo-'));
  execFileSync(process.execPath, [join(root, 'demo', 'build.mjs'), out], { stdio: 'pipe' });
  const html = rf(join(out, 'index.html'), 'utf8');
  const files = readdirSync(out);
  // every script and stylesheet the page names is there, under a hashed name
  const refs = [...html.matchAll(/(?:src|href)="([^":]+\.(?:js|css))"/g)].map((m) => m[1]);
  assert.ok(refs.length > 40, 'the page loads its scripts');
  refs.forEach((f) => { assert.match(f, /^[0-9a-f]{10}\.(js|css)$/); assert.ok(files.includes(f), f); });
  files.filter((f) => /\.(js|css)$/.test(f)).forEach((f) => assert.match(f, /^[0-9a-f]{10}\.(js|css)$/, f));
  // nothing that explains the page: no comments, no source map, no data file, no markup for a hidden tab
  assert.doesNotMatch(html, /<!--(?! \(c\))/);
  files.forEach((f) => assert.doesNotMatch(f, /\.map$|^data\.|\.sealed\.json$|\.bin$/));
  const js = files.filter((f) => f.endsWith('.js')).map((f) => rf(join(out, f), 'utf8'));
  js.forEach((code) => { assert.ok(code.length / code.split('\n').length > 300, 'minified'); assert.doesNotMatch(code, /Hemang, (Nov|Dec) \d/); });
  assert.doesNotMatch(html, /id="bb-track"|Medical Courier<\/button>|Box Byte<\/button>/);
  assert.match(html, /All rights reserved/);
});

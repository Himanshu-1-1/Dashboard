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
import { createRequire } from 'node:module';
import { ctDay } from '../integration/common.mjs';
import { allMeetings } from '../integration/meetings.mjs';

const M = createRequire(import.meta.url)('../artifact/meetings.js');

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
  ['qa_contacts', 'qa_accounts', 'deals', 'rb_deals', 'meetings', 'contact_notes', 'open_tasks', 'sign_docs', 'p3_hist', 'introductions', 'b2b_all', 'wi_b2b_people'].forEach((id) => assert.ok(D[id] && D[id].data.length > 0, id));
  ['all_meetings', 'ff_summaries', 'li_dm', 'li_twoway', 'meet_briefs', 'fn_drafts', 'deal_signals', 'touch_all', 'mack_network', 'res_people', 'wa_threads', 'b2b_mail'].forEach((id) => assert.ok(Array.isArray(S[id]) && S[id].length > 0, id));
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

test('the made-up meetings are written the way the live build writes them, and count by the same rule', () => {
  const W = run('2026-12-15'); const D = W.__DASH_DATA__.datasets; const rows = W.__SEALED__.datasets.all_meetings; const now = Date.parse('2026-12-15T18:00:00Z');
  /* what the build itself writes, from a meeting every kind of app saw */
  const people = [{ id: 'p1', name: 'Ana Ruiz', rel: 'partner', org: 'Northwind', zoho_id: '100' }, { id: 'p2', name: 'Ravi Stonebrook', rel: 'partner', org: 'Northwind' }, { id: 'me', name: 'Mack', rel: 'self' }];
  const day = '2026-12-14T15:00:00Z'; const cal = (id, title, at, p, more) => ({ id, box: 'mack@us.test', title, at, end: new Date(Date.parse(at) + 36e5).toISOString(), p, ...more });
  const { rows: live } = allMeetings({
    history: { people, meetings: [cal('m1', 'In person: yard walk', day, ['p1', 'p2']), cal('m2', 'Internal: weekly', '2026-12-15T21:30:00Z', ['p2']), cal('m3', 'Internal: weekly', '2026-12-08T21:30:00Z', ['p2']), cal('m4', 'Internal: weekly', '2026-12-01T21:30:00Z', ['p2']), cal('m5', 'Lunch', '2026-12-16T18:00:00Z', ['p1'], { cancelled: true })], items: [] },
    b2b_cal: [{ Zoho_Id: '100', at: day, cals: 'mack', cancelled: false, mode: 'in_person', place: 'North yard' }],
    meetings: [{ id: 'z1', Who_Id: { id: '100' }, Start_DateTime: day, Meeting_Status: 'Completed', Event_Title: 'Yard walk', Meet_Mode: 'in_person', Venue: 'North yard' }],
    ff_summaries: [{ key: 'f|100', ff: 'f', zid: '100', at: day, title: 'Yard walk', mins: 40 }],
  }, { contacts: [{ id: '100', Full_Name: 'Ana Ruiz' }], nowMs: now, log: () => {} });
  const shape = (list) => { const o = {}; const put = (k, v) => { if (v !== undefined && v !== null) (o[k] = o[k] || new Set()).add(Array.isArray(v) ? 'list' : typeof v); }; for (const m of list) { Object.entries(m).forEach(([k, v]) => put(k, v)); m.seen.forEach((x) => Object.entries(x).forEach(([k, v]) => put(`${x.src}.${k}`, v))); (m.people || []).forEach((x) => Object.entries(x).forEach(([k, v]) => put(`people.${k}`, v))); } return o; };
  const known = shape(live); const made = shape(rows);
  for (const [k, types] of Object.entries(made)) { assert.ok(known[k], `${k} is in the made-up list and not in the live one`); assert.deepEqual([...types], [...known[k]], k); }
  ['at', 'end', 'title', 'mode', 'place', 'internal', 'series', 'z', 'people', 'n', 'outlook.cals', 'zoho.done', 'zoho.state', 'fireflies.ff', 'fireflies.mins'].forEach((k) => assert.ok(made[k], k));
  assert.equal(new Set(rows.map((m) => m.id)).size, rows.length);
  /* every meeting Zoho calls Completed counts for the person it is with, on its own day */
  const done = D.meetings.data.filter((m) => m.Meeting_Status === 'Completed'); assert.ok(done.length > 20);
  const held = new Map();
  for (const m of done) { const z = String((m.Who_Id && m.Who_Id.id) || m.Who_Id_id); if (!held.has(z)) held.set(z, M.meetingsOf(rows, z, { now, day: ctDay }).held); assert.ok(held.get(z).has(ctDay(m.Start_DateTime)), 'a completed meeting counts'); }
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const B = require('../artifact/bbtrack.js');

const lead = (o) => ({ kind: 'lead', acc: 'deep', no: 2, ni: 1, first: 'us', fo: '2026-10-01T10:00:00Z', lo: '2026-10-02T10:00:00Z', li: '2026-10-03T10:00:00Z', ...o });
const rows = [
  lead({ s: 'ann-a', n: 'Ann Able', lab: 'yes' }),
  lead({ s: 'bob-b', n: 'Bob Baker', lab: 'no', li: '2026-10-01T12:00:00Z' }),
  lead({ s: 'cat-c', n: 'Cat Cole', lab: 'yes', acc: 'sneha' }),
  lead({ s: 'dan-d', n: 'Dan Dale', lab: 'ask', acc: 'arjun' }),
  lead({ s: 'eve-e', n: 'Eve Erl', lab: null, ni: 0, li: null }),
  { kind: 'handoff', s: 'fay-f', n: 'Fay Fox', at: '2026-11-01' },
  { kind: 'month', acc: 'deep', m: '2026-10', inv: 100, acc_n: 30, msg: 3, rep: 2 },
  { kind: 'month', acc: 'sneha', m: '2026-10', inv: 50, acc_n: 10, msg: 1, rep: 1 },
  { kind: 'export', acc: 'deep', as_of: '2026-12-10' },
];
const contacts = [
  { id: '1', name: 'Ann Able', li_slug: 'ann-a', tags: 'BoxByte', priority: '1' },
  { id: '2', name: 'Bob Baker', li_slug: 'bob-b', tags: 'BoxByte', priority: '1' },
  { id: '3', name: 'Dan Dale', li_slug: null, tags: '', priority: '5' },
  { id: '4', name: 'Gus Grey', li_slug: 'gus-g', tags: 'BoxByte, May 2026 - 100 B2B', priority: '3' },
  { id: '5', name: 'Hal Hatt', li_slug: 'hal-h', tags: '', priority: '1' },
];
const intros = [
  { id: '1', Introduced_By_Contact: 'Vivekanand Kirubanandan', Introduced_By_Contact_id: '6988700000008322020' },
  { id: '5', Introduced_By_Contact: 'Vivekanand Kirubanandan', Introduced_By_Contact_id: '6988700000008322020' },
];

test('leads are checked against Zoho both ways', () => {
  const d = B.build(rows, contacts, intros, [], Date.parse('2026-12-14T12:00:00Z'));
  assert.deepEqual(d.notInZoho.map((p) => p.s).sort(), ['cat-c', 'fay-f']);
  assert.deepEqual(d.notCredited.map((p) => p.s).sort(), ['bob-b', 'dan-d']);
  const dan = d.notCredited.find((p) => p.s === 'dan-d');
  assert.equal(dan.by, 'name');
  assert.deepEqual(d.prio.map((p) => [p.s, p.want]).sort(), [['bob-b', '9'], ['dan-d', '1']]);
  assert.deepEqual(d.unknown.map((u) => u.zid), ['4']);
  assert.equal(d.unknownLow.length, 1);
});

test('someone introduced by Vivek but not in the exports is never flagged', () => {
  const d = B.build(rows, contacts, intros, [], Date.now());
  for (const k of ['notInZoho', 'notCredited', 'prio']) assert.ok(!d[k].some((p) => p.zid === '5'));
  assert.ok(!d.unknown.some((u) => u.zid === '5'));
});

test('replies owed and the funnel per account', () => {
  const d = B.build(rows, contacts, intros, [], Date.now());
  assert.deepEqual(d.owed.map((p) => p.s).sort(), ['ann-a', 'cat-c', 'dan-d']);
  const all = B.funnel(d, '');
  assert.equal(all.inv, 150); assert.equal(all.accepted, 40);
  assert.equal(all.written.length, 5); assert.equal(all.replied.length, 4);
  assert.equal(all.yes.length, 2); assert.equal(all.no.length, 1);
  const deep = B.funnel(d, 'deep');
  assert.equal(deep.inv, 100); assert.equal(deep.written.length, 3); assert.equal(deep.yes.length, 1);
});

test('the import file carries the tag and the right Priority, never a message', () => {
  const d = B.build(rows, contacts, intros, [], Date.now());
  const csv = B.csvOf(d.notInZoho);
  assert.match(csv, /"Cat","Cole"/);
  assert.match(csv, /"BoxByte","Vivekanand Kirubanandan"/);
  assert.match(csv, /linkedin\.com\/in\/cat-c\//);
});

test('waits for the contacts before judging anything', () => {
  assert.equal(B.build(rows, [], intros, []), null);
  assert.equal(B.build(null, contacts, intros, []), null);
});

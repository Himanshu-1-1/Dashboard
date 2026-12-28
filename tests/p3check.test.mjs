/* Requests pending 45+ days, or no longer pending (artifact/p3check.js), on made-up people. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { check, statusOf, checkedLine, introOf, whyOf } = require('../artifact/p3check.js');

const TODAY = '2026-12-28';
const P = (id, over = {}) => ({ id, name: 'Person ' + id, account: 'Firm ' + id, account_id: 'a' + id, priority: '3', li: 'Requested', ...over });
const C = (id, over = {}) => ({ id, assigned: 'Shruti', linkedin: 'https://www.linkedin.com/in/p' + id, dnc: false, ...over });
const EXPORTS = [{ kind: 'export', who: 'Mack', as_of: '2026-12-21' }, { kind: 'export', who: 'Shruti', as_of: '2026-12-21' }];
const pend = (id, sent, who = 'Shruti') => ({ kind: 'pending', contact_id: id, who, sent });
const run = (ids, invites, over = {}) => check({ people: ids.map((x) => (typeof x === 'string' ? P(x) : x)), contacts: ids.map((x) => C(typeof x === 'string' ? x : x.id)), invites, today: TODAY, ...over });

test('a status says the day it was seen, never that it still holds', () => {
  const d = run(['1'], [pend('1', '2026-11-09'), ...EXPORTS]);
  assert.deepEqual(d.due.map((r) => [r.id, r.status, r.days, r.sinceNote, statusOf(r, TODAY)]), [['1', 'pending', 49, 'Sent on Shruti’s LinkedIn', 'Pending on Dec 21']]);
  assert.equal(checkedLine(d), 'LinkedIn was last checked on Dec 21, 2026, 7 days ago');
  assert.match(introOf(d), /no answer for 45 days or more, oldest first\. LinkedIn was last checked on Dec 21, 2026, 7 days ago\. Someone who accepted since then is still listed/);
  assert.doesNotMatch(introOf(d) + statusOf(d.due[0], TODAY), /still pending|nothing here changes/i);
  assert.equal(whyOf(d.due[0], TODAY), 'LinkedIn request sent Nov 9, 2026. Pending on Dec 21');
  assert.equal(statusOf(d.due[0], '2027-01-04'), 'Pending on Dec 21, 2026', 'the year is said once it is another one');
});

test('each account answers for its own day', () => {
  const ex = [{ kind: 'export', who: 'mack', as_of: '2026-11-30' }, { kind: 'export', who: 'shruti', as_of: '2026-12-27' }];
  const d = run(['1', '2'], [pend('1', '2026-10-01', 'mack'), pend('2', '2026-10-02', 'shruti'), ...ex]);
  assert.deepEqual(d.due.map((r) => statusOf(r, TODAY)), ['Pending on Nov 30', 'Pending on Dec 27']);
  assert.equal(checkedLine(d), 'LinkedIn was last checked on Nov 30, 2026, 28 days ago, for Mack and Dec 27, 2026, yesterday, for Shruti');
  assert.equal(d.due[0].sinceNote, 'Sent on Mack’s LinkedIn', 'whichever way the name was written');
});

test('someone who accepted comes first and is to be marked Connected, whatever the age', () => {
  const d = run(['1', '2'], [pend('1', '2026-10-01'), { kind: 'accepted', contact_id: '2', who: 'Shruti', sent: '2026-12-15', on: '2026-12-16' }, ...EXPORTS]);
  assert.deepEqual(d.due.map((r) => [r.id, statusOf(r, TODAY)]), [['2', 'Accepted on Dec 16'], ['1', 'Pending on Dec 21']]);
  assert.equal(d.accepted, 1);
  assert.equal(whyOf(d.due[0], TODAY), 'Accepted the LinkedIn request on Dec 16, 2026');
  const both = run(['3'], [pend('3', '2026-12-20', 'Mack'), { kind: 'accepted', contact_id: '3', who: 'Shruti', sent: '2026-11-01', on: '2026-11-02' }, ...EXPORTS]);
  assert.equal(both.due[0].status, 'accepted', 'connected with one of us is connected');
});

test('45 days is the line, and what is under it is counted with the day the next ones cross', () => {
  const d = run(['1', '2', '3', '4'], [pend('1', '2026-11-13'), pend('2', '2026-11-14'), pend('3', '2026-11-14'), pend('4', '2026-12-15'), ...EXPORTS]);
  assert.deepEqual(d.due.map((r) => [r.id, r.days]), [['1', 45]]);
  assert.deepEqual([d.young.length, d.next], [3, { on: '2026-12-29', n: 2 }]);
});

test('on neither account: gone when Zoho had it before the exports, not checkable when it came after', () => {
  const events = [{ contact_id: '1', to: 'Requested', at: '2026-12-01T17:00:00Z' }, { contact_id: '2', to: 'Requested', at: '2026-12-23T17:00:00Z' }];
  const d = run(['1', '2', '3', '4'], EXPORTS, { events, base: [{ contact_id: '3', li: 'Requested', at: '2026-10-28T12:00:00Z' }] });
  assert.deepEqual(d.due.map((r) => [r.id, r.status, r.lower, statusOf(r, TODAY)]), [['3', 'gone', true, 'No longer pending on Dec 21'], ['1', 'gone', false, 'No longer pending on Dec 21']]);
  assert.deepEqual([d.gone, d.newer, d.unknown], [2, 1, 1]);
});

test('with no export in the build Zoho’s own day stands and nothing is said about LinkedIn', () => {
  const d = run(['1'], [], { events: [{ contact_id: '1', to: 'Requested', at: '2026-10-01T17:00:00Z' }] });
  assert.equal(statusOf(d.due[0], TODAY), 'Requested in Zoho');
  assert.equal(checkedLine(d), null);
  assert.match(introOf(d), /by Zoho’s own record.*isn’t in this build/);
});

test('only Priority 3 at Requested, for the CRM Owner picked', () => {
  const ids = [P('1'), P('2', { priority: '9' }), P('3', { li: 'Connected' }), P('4')];
  const inv = [...ids.map((p) => pend(p.id, '2026-10-01')), ...EXPORTS];
  assert.deepEqual(run(ids, inv).due.map((r) => r.id), ['1', '4']);
  const contacts = [C('1'), C('4', { assigned: null })];
  assert.deepEqual(check({ people: ids, contacts, invites: inv, owner: 'Shruti', today: TODAY }).due.map((r) => r.id), ['1']);
  assert.deepEqual(check({ people: ids, contacts, invites: inv, owner: 'Not assigned', today: TODAY }).due.map((r) => r.id), ['4']);
});

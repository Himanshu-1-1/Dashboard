/* My day rules (artifact/myday.js), on synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../artifact/myday.js');

const NOW = Date.parse('2026-12-10T18:00:00Z');
const hAgo = (h) => NOW - h * 36e5;
const people = new Map([
  ['101', { id: '101', name: 'Ann Reply', account: 'Acme', assigned: 'Shruti Rao', priority: '1', camps: ['rp'] }],
  ['102', { id: '102', name: 'Bo Ready', account: 'Beta', assigned: 'Shruti Rao', priority: '3', camps: ['rp'] }],
  ['103', { id: '103', name: 'Cy Founder', account: 'Gamma', assigned: 'Mack Akhani', priority: '1', camps: ['fn'] }],
  ['104', { id: '104', name: 'Di Note', account: 'Delta', assigned: 'Mack Akhani', priority: '1', camps: ['icp'] }],
  ['105', { id: '105', name: 'Ed Dnc', account: 'Echo', assigned: 'Mack Akhani', priority: '1', camps: ['rp'], dnc: true }],
  ['106', { id: '106', name: 'Flo Nobody', account: 'Fox', assigned: null, priority: '3', camps: ['rp'] }],
]);
const b2b = [
  { id: '101', name: 'Ann Reply', account: 'Acme', priority: '1', owner: 'Shruti', band: 'Reply owed', score: 80, lastTheirs: hAgo(5), theirsLabel: 'LinkedIn (Shruti)', reach: { why: 'They wrote today, we have not answered' }, draft: { kind: 'reply' } },
  { id: '102', name: 'Bo Ready', account: 'Beta', priority: '3', owner: 'Shruti', band: 'Ready', score: 61, lastOurs: hAgo(22 * 24), reach: { why: 'Our last message was 22 days ago' }, reaction: { label: 'Neutral' } },
  { id: '106', name: 'Flo Nobody', account: 'Fox', priority: '3', owner: '', band: 'Ready', score: 40, lastOurs: null, draft: { kind: 'reconnect' }, reach: { why: 'We have never written to them' } },
  { id: '107', name: 'Gus Resting', account: 'Golf', priority: '1', owner: 'Shruti', band: 'Resting', score: 0, reach: { why: 'We wrote in the last day' } },
];
const fr = (zid, name, owner) => ({ zid, name, company: 'Co ' + zid, owner, priority: '1' });
const fn = {
  commits: [
    { r: fr('103', 'Cy Founder', 'Mack'), owner: 'Mack', type: 'We promised', text: 'Send the deck', why: 'Mack promised Dec 4', age: 6 },
    { r: fr('103', 'Cy Founder', 'Mack'), owner: 'Mack', type: 'Reply owed', text: 'Reply on Email', why: 'They wrote 2 days ago', age: 2 },
    { r: fr('108', 'Hal Prep', 'Mack'), owner: 'Mack', type: 'Prepare', text: 'Prepare for the meeting', why: '', age: 0 },
  ],
  moves: [
    { r: fr('109', 'Ivy Move', 'Mack'), owner: 'Mack', type: 'Reconnect', text: 'Reconnect', why: 'last contact 70 days ago', score: 72, move: true },
    { r: fr('103', 'Cy Founder', 'Mack'), owner: 'Mack', type: 'Book the next talk', text: 'Book the next talk', score: 99, move: true },
  ],
  fixes: [{ r: fr('109', 'Ivy Move', 'Mack'), owner: 'Mack', type: 'Fix in Zoho', text: 'Set their role', why: 'Founder Network with no role' }],
};
const notes = [
  { contactId: '104', direction: 'ours', priority: 'urgent', next: 'We owe Di a pricing answer', on: '2026-12-08' },
  { contactId: '101', direction: 'ours', priority: 'soon', next: 'We owe Ann the case study', on: '2026-12-09' },
  { contactId: '105', direction: 'ours', priority: 'urgent', next: 'We owe Ed a call', on: '2026-12-09' },
  { contactId: '102', direction: 'theirs', priority: 'watch', next: 'Waiting on Bo', on: '2026-12-09' },
  { contactId: '102', direction: 'ours', priority: 'backlog', next: 'We owe Bo an old thing', on: '2026-10-01' },
];
const queue = [
  { type: 'Reply', id: '101', name: 'Ann Reply', action: 'Answer their LinkedIn message', in_at: '2026-12-10T12:00:00Z' },
  { type: 'Close in Zoho', id: '102', name: 'Bo Ready', action: 'Close “Follow up with Bo”', why_now: 'We emailed after the task was created' },
];
const meetings = [
  { id: '103', name: 'Cy Founder', t: NOW + 36e5, day: '2026-12-10', z: people.get('103') },
  { id: '102', name: 'Bo Ready', t: NOW + 2 * 36e5, day: '2026-12-10', z: people.get('102') },
];
const day = (owner) => M.dayOf({ owner, b2b, fn, notes, queue, toMark: [{ id: '101', name: 'Ann Reply', assigned: 'Shruti Rao', days: ['Dec 2'] }], meetings, people, now: NOW });

test('each person is listed once under the most pressing thing owed, with the rest riding along', () => {
  const d = day('');
  assert.deepEqual(d.owed.map((r) => [r.zid, r.kind, r.camp]), [['101', 'Reply owed', 'b2b'], ['103', 'Reply owed', 'fn'], ['104', 'We owe a step', 'icp']]);
  const ann = d.owed[0];
  assert.equal(ann.what, 'Reply on LinkedIn');
  assert.deepEqual(ann.also.sort(), ['Answer their LinkedIn message', 'We owe Ann the case study']);
  assert.ok(ann.draft, 'the B2B draft stays with the row');
  assert.deepEqual(d.owed[1].also, ['Send the deck'], 'the promise rides under the reply');
  assert.equal(d.owed[2].urgent, true);
  assert.ok(!d.owed.some((r) => r.zid === '105'), 'a Do Not Contact record is never listed from a note');
  assert.ok(!d.owed.some((r) => r.zid === '108'), 'preparing for a meeting belongs to the meetings, not to what we owe');
  assert.ok(!d.owed.some((r) => r.zid === '102'), 'their move and an old backlog step are not owed today');
});

test('message next is one list by score across campaigns, without anyone already owed something', () => {
  const d = day('');
  assert.deepEqual(d.next.map((r) => [r.zid, r.camp, r.score]), [['109', 'fn', 72], ['102', 'b2b', 61], ['106', 'b2b', 40]]);
  assert.equal(d.resting, 1);
  assert.deepEqual(d.next.map((r) => r.what), ['Reconnect', 'Follow up', 'Start a conversation'], 'nobody is asked to reconnect with someone we never wrote to');
});

test('the owner filter gives one person their rows, and the chips count everyone’s', () => {
  const s = day('Shruti');
  assert.deepEqual(s.owed.map((r) => r.zid), ['101']);
  assert.deepEqual(s.next.map((r) => r.zid), ['102']);
  assert.deepEqual(s.fixes.map((r) => [r.zid, r.what.slice(0, 5)]), [['102', 'Close'], ['101', 'Mark ']]);
  assert.deepEqual(s.meetings.map((m) => m.id), ['102']);
  assert.deepEqual(s.otherMeetings.map((m) => m.id), ['103']);
  assert.equal(s.fnPeople, false);
  const m = day('mack');
  assert.deepEqual(m.owed.map((r) => r.zid), ['103', '104']);
  assert.deepEqual(m.next.map((r) => r.zid), ['109']);
  assert.equal(m.fnPeople, true);
  assert.deepEqual(m.owners.map((o) => [o.name, o.owed, o.next]), [['Mack', 2, 1], ['Shruti', 1, 1]]);
  const none = day('-');
  assert.deepEqual(none.next.map((r) => r.zid), ['106']);
  assert.equal(none.unassigned.next, 1);
  assert.equal(day('').otherMeetings.length, 0, 'everyone has no “other” meetings');
});

test('it works before Founder Network is built, and with nothing at all', () => {
  const d = M.dayOf({ owner: 'Shruti', b2b, fn: null, notes: [], queue: [], toMark: [], meetings: null, people, now: NOW });
  assert.deepEqual(d.owed.map((r) => r.zid), ['101']);
  assert.equal(d.fnPeople, false);
  const empty = M.dayOf({ owner: '', now: NOW });
  assert.deepEqual([empty.owed.length, empty.next.length, empty.fixes.length, empty.meetings.length, empty.owners.length], [0, 0, 0, 0, 0]);
});

test('a step-in is Mack’s own row, and the B2B owner keeps hers for the same person', () => {
  const fnS = { commits: [{ r: { zid: '102', name: 'Bo Ready', company: 'Beta', owner: 'Shruti Rao', priority: '3' }, owner: 'Shruti Rao', type: 'Step in', text: 'Step back in: they have gone quiet with Shruti', why: 'nothing from them for 40 days', age: 40 }], moves: [], fixes: [] };
  const all = M.dayOf({ owner: '', b2b, fn: fnS, notes: [], queue: [], people, now: NOW });
  const step = all.owed.find((r) => r.kind === 'Step in');
  assert.deepEqual([step.zid, step.owner, step.key], ['102', 'Mack', 'stepin:102']);
  assert.ok(all.next.some((r) => r.zid === '102' && r.owner === 'Shruti'), 'she still has him in her list to message next');
  assert.deepEqual(M.dayOf({ owner: 'Shruti', b2b, fn: fnS, notes: [], queue: [], people, now: NOW }).owed.map((r) => r.kind), ['Reply owed'], 'and the step-in is not on her day');
  assert.deepEqual(M.dayOf({ owner: 'Mack', b2b, fn: fnS, notes: [], queue: [], people, now: NOW }).owed.map((r) => r.kind), ['Step in']);
});

test('someone in B2B and Founder Network is labelled as both, and still worked on B2B', () => {
  assert.deepEqual(M.campsOf({ camps: ['fn', 'rp'] }), ['b2b', 'fn']);
  assert.equal(M.campOf({ camps: ['fn', 'rp'] }), 'b2b', 'the B2B tag still decides the list');
  assert.deepEqual(M.campsOf({ camps: ['fn'] }), ['fn']);
  assert.deepEqual(M.campsOf({ camps: ['rp', 'icp'] }), ['b2b']);
  assert.deepEqual(M.campsOf({ camps: [] }, 'b2b'), ['b2b'], 'a row keeps the label its list gave it');
  assert.deepEqual(M.campsOf({ camps: ['fn', 'rp'] }, 'fn'), ['b2b', 'fn'], 'a step-in row on a B2B person shows both');
  assert.deepEqual(M.campsOf(null), ['none']);
});

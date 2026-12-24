/* The B2B tab's one list of who to contact (artifact/b2b-work.js listOf), on made-up people. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = require('../artifact/b2b-work.js');

const NOW = Date.parse('2026-12-23T16:00:00Z'); const D = 864e5;
const who = (id, o = {}) => ({ id, name: 'P' + id, account: 'Co ' + id, title: 'Owner', priority: '1', owner: 'Shruti', band: 'Ready', score: 50, lastOurs: NOW - 20 * D, lastTheirs: null, meetings: 0, lastMeeting: null, nextMeeting: null, sides: {},
  reach: { v: 1, daysSince: 20, why: 'Our last message was 20 days ago' }, reaction: { key: 'neutral', label: 'Neutral', v: 0.55 }, business: { band: 'Low', v: 0.1, reasons: ['Runs their firm'] }, ...o });
const base = (id, o = {}) => ({ id, li: 'Connected', connected: true, ...o });
const of = (inp) => W.listOf({ now: NOW, queue: { open: [], done: [], rest: [] }, missed: [], plan: null, p3: [], nz: [], ...inp });
const kinds = (r) => r.reasons.map((x) => x.kind);

test('one row a person, led by the most pressing thing, with the rest beside it', () => {
  const { rows } = of({
    who: [who('1', { lastOurs: NOW - 3 * D })], base: [base('1')],
    queue: { open: [{ type: 'Agreement', id: '1', action: 'Chase the signature', why_now: 'Out for signature.', sop: 5 }, { type: 'Reply', msg: true, ch: 'LinkedIn', id: '1', action: 'Answer', why_now: 'They wrote Dec 22.', in_at: '2026-12-22T15:00:00Z', skip: 'reply:z:1:2026-12-22' }, { type: 'Close in Zoho', id: '1', task_id: '77', action: 'Close “Call back” if it’s done', why_now: 'We wrote since' }], done: [], rest: [] },
    missed: [{ zid: '1', flags: [{ kind: 'said', key: 'said:1', text: 'Send the deck', t: NOW - 5 * D, claude: true }] }],
  });
  assert.equal(rows.length, 1);
  assert.deepEqual(kinds(rows[0]), ['reply', 'promise', 'sign', 'fix']);
  assert.deepEqual([rows[0].reasons[0].step, rows[0].reasons[0].skip, rows[0].reasons[1].flag], ['Reply on LinkedIn', 'reply:z:1:2026-12-22', 'said:1']);
  assert.deepEqual(rows[0].reasons[3].lead, { t: 'task', id: '77', redate: false });
  assert.ok(!kinds(rows[0]).includes('message'), 'something particular to write about beats "message them next"');
});

test('someone ready is messaged, asked to connect, or waited on, by what LinkedIn and the history say', () => {
  const fresh = { lastOurs: null, reach: { v: 1, daysSince: null, why: 'We have never written to them' }, priority: '3' };
  const { rows } = of({
    who: [who('1'), who('2', fresh), who('3', fresh), who('4', fresh), who('5', { ...fresh }), who('6', { meetings: 2, lastMeeting: '2026-10-01' }), who('7', { meetings: 1, lastMeeting: '2026-12-15', lastOurs: NOW - 12 * D })],
    base: [base('1'), base('2', { li: null, connected: false }), base('3', { li: 'Requested', connected: false }), base('4', { li: 'Email Required', connected: false }), base('5'), base('6'), base('7')],
    p3: [{ id: '2', status: 'Untouched', evidence: ['Founder, owner or CEO', 'Consulting or IT firm'], strength: 2 }],
  });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual([by[1].reasons[0].kind, by[1].reasons[0].step], ['message', 'Follow up']);
  assert.deepEqual([by[2].reasons[0].kind, by[2].reasons[0].lead.to, by[2].reasons[0].why], ['connect', 'Requested', 'Founder, owner or CEO; Consulting or IT firm.']);
  assert.deepEqual([by[3].quiet, by[4].quiet], ['requested', 'blocked']);
  assert.equal(by[5].reasons[0].step, 'Start a conversation');
  assert.equal(by[6].reasons[0].step, 'Suggest a follow-up call');
  assert.equal(by[7].reasons[0].step, 'Follow up on the last meeting');
});

test('the pauses hold: a day after we write, until the day they named, and nobody chased who declined', () => {
  const open = [{ type: 'Meeting ask', id: '1', action: 'Ask for a first meeting' }, { type: 'Meeting ask', id: '2', action: 'Ask for a first meeting' }, { type: 'Agreement', id: '2', action: 'Re-send the agreement' }, { type: 'Follow-up', id: '1', task_id: '9', action: 'Send the notes', late: 2 }, { type: 'Update Zoho', id: '3', action: 'Move to Priority 9', why_now: 'Declined on LinkedIn' }];
  const missed = [{ zid: '1', flags: [{ kind: 'promise', key: 'promise:a', text: 'Send the deck', t: NOW - 4 * D }] }, { zid: '2', flags: [{ kind: 'promise', key: 'promise:b', text: 'Send the case study', t: NOW - 4 * D }] }, { zid: '3', flags: [{ kind: 'met', key: 'met:3', text: 'Met Dec 10', t: NOW - 13 * D }] }];
  const { rows } = of({
    who: [who('1', { band: 'Resting', reach: { resting: true, why: 'We wrote in the last day; give it a day' } }), who('2', { band: 'Resting', reach: { resting: true, wait: true, why: 'They asked us to come back on Jan 6' } }), who('3', { band: 'Hold', reaction: { label: 'Declined', v: 0, hold: true } }), who('4', { band: 'Booked', nextMeeting: '2026-12-29T16:00:00Z' }), who('5', { band: 'Resting', reach: { resting: true, why: 'We wrote in the last day; give it a day' } })],
    base: ['1', '2', '3', '4', '5'].map((i) => base(i)), queue: { open, done: [], rest: [] }, missed,
  });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(kinds(by[1]), ['task'], 'we wrote yesterday, so only what Zoho holds is left');
  assert.deepEqual(kinds(by[2]), ['promise', 'sign'], 'they asked us to wait, but what we promised and the agreement still stand');
  assert.deepEqual(kinds(by[3]), ['fix'], 'declined: the record is fixed, nobody chases');
  assert.equal(by[3].reasons[0].lead.to, '9');
  assert.deepEqual([by[4].quiet, by[5].quiet, by[5].quietWhy], ['booked', 'resting', 'We wrote in the last day; give it a day']);
});

test('somebody who already agreed to meet is not also asked for a first meeting', () => {
  const ask = (id) => ({ type: 'Meeting ask', id, action: 'Ask for a first meeting' }); const book = (id) => ({ type: 'Meeting ask', id, action: 'Book the meeting they agreed to' });
  const { rows } = of({ who: [who('1'), who('2')], base: [base('1'), base('2')], queue: { open: [ask('1'), book('1'), ask('2')], done: [], rest: [] } });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(by[1].reasons.map((r) => r.step), ['Book the meeting they agreed to']);
  assert.deepEqual(by[2].reasons.map((r) => r.step), ['Ask for a first meeting']);
});

test('a flag that a message or a meeting has already settled is left out', () => {
  const flags = [{ kind: 'intro', key: 'intro:z:1', text: 'Introduced by R', t: 0 }, { kind: 'met', key: 'met:1', text: 'Met Dec 10', t: Date.parse('2026-12-10T18:00:00Z') }, { kind: 'later', key: 'later:1', text: 'Reach out in December', t: Date.parse('2026-11-10T18:00:00Z') }];
  const run = (o) => kinds(of({ who: [who('1', o)], base: [base('1')], missed: [{ zid: '1', flags }] }).rows[0]);
  assert.deepEqual(run({ lastOurs: Date.parse('2026-12-12T18:00:00Z') }), ['message']);
  assert.deepEqual(run({ lastOurs: null, meetings: 0 }), ['met', 'task', 'message'], 'nothing from us: all three stand, the introduction as a first message');
});

test('records to fix: no Priority, met but still at Priority 3, no partner deal, and no reply behind a Priority 1', () => {
  const plan = new Map([['3', { step: 'Create their Referral Partner deal (SOP 002)', dealGap: true, group: 'recent' }], ['4', { step: 'No reply on record: confirm the conversation, or move back to Priority 3', check: true, group: 'ask' }]]);
  const { rows } = of({ who: [who('1', { priority: '', band: 'Ready' }), who('2', { priority: '3', meetings: 1, lastMeeting: '2026-12-01' }), who('3', { meetings: 1, lastMeeting: '2026-12-12' }), who('4')], base: ['1', '2', '3', '4'].map((i) => base(i)), plan, p3: [{ id: '2', status: 'Met', evidence: [], strength: 0 }] });
  const fix = (i) => rows.find((r) => r.id === i).reasons.find((r) => r.kind === 'fix');
  assert.deepEqual([fix('1').lead.field, fix('2').lead.to, fix('3').lead.t, fix('4').lead.field], ['priority', '1', 'deal', 'priority']);
  assert.ok(fix('3').lead.next.length <= 100 && fix('3').lead.name.length <= 120);
});

test('people not in Zoho sit with the replies when they wrote last, else on their own', () => {
  const { rows } = of({ who: [], nz: [{ key: 'a1', name: 'N One', reply: true, at: '2026-12-22T10:00:00Z', why: 'They wrote.' }, { key: 'b2', name: 'N Two', reply: false, at: '2026-12-01T10:00:00Z', why: 'We wrote.' }] });
  assert.deepEqual(rows.map((r) => [r.nz, kinds(r)]), [[true, ['reply', 'nz']], [true, ['nz']]]);
});

test('the order, the counts and what each choice shows agree', () => {
  const { rows } = of({
    who: [who('1', { score: 90 }), who('2', { score: 60 }), who('3', { score: 10 }), who('4', { band: 'Booked' }), who('5')], base: ['1', '2', '3', '4', '5'].map((i) => base(i)),
    queue: { open: [{ type: 'Reply', msg: true, ch: 'Email', id: '3', in_at: '2026-12-20T10:00:00Z', action: 'Answer' }, { type: 'Reply', msg: true, ch: 'Email', id: '5', in_at: '2026-12-22T10:00:00Z', action: 'Answer' }, { type: 'Agreement', id: '5', action: 'Chase the signature' }], done: [], rest: [] },
  });
  const ids = (k) => W.pickRows(rows, k).map((x) => x.row.id);
  assert.deepEqual(ids(''), ['5', '3', '1', '2'], 'replies newest first, then by score');
  assert.deepEqual([ids('sign'), ids('message'), ids('booked')], [['5'], ['1', '2'], ['4']]);
  assert.equal(W.pickRows(rows, 'sign')[0].lead.kind, 'sign', 'a choice leads with its own reason');
  const n = W.countsOf(rows);
  for (const k of [...W.KINDS, ...W.QUIET].map((x) => x.k)) assert.equal(n[k], ids(k).length, k);
  assert.equal(n.all, ids('').length);
  assert.ok(W.matches({ name: 'José Marín', company: 'Harbor Co', title: '' }, 'jose harb')); assert.ok(!W.matches({ name: 'José Marín', company: 'Harbor Co', title: '' }, 'jose pine'));
});

/* Follow-up ranking (artifact/follow-rank.js), on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const F = require('../artifact/follow-rank.js');

const NOW = Date.parse('2026-12-08T18:00:00Z');
const hAgo = (h) => new Date(NOW - h * 36e5).toISOString();
const dAgo = (d) => hAgo(d * 24);

test('a reply they are owed comes first, whatever the score', () => {
  const r = F.rank([
    { id: 'a', name: 'Strong', lastOurs: dAgo(30), biz: { fit: 'A', title: 'CEO', referred: 2 }, mood: 'happy' },
    { id: 'b', name: 'Owed', lastOurs: dAgo(10), lastTheirs: dAgo(2), biz: {} },
  ], NOW);
  assert.equal(r[0].id, 'b');
  assert.equal(r[0].band, 'Reply owed');
});

test('a reply older than replyDays is no longer owed', () => {
  const r = F.scoreOne({ id: 'a', lastOurs: dAgo(60), lastTheirs: dAgo(45), biz: {} }, NOW);
  assert.equal(r.band, 'Ready');
});

test('the 1-day pause: rests for 24 hours after our message, then is ready again', () => {
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(5), biz: {} }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(23.5), biz: {} }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(25), biz: {} }, NOW).band, 'Ready');
  /* they answered after our message: no pause, the reply is owed */
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(5), lastTheirs: hAgo(2), biz: {} }, NOW).band, 'Reply owed');
});

test('a date-only WhatsApp time is read at midday UTC', () => {
  assert.equal(F.ms('2026-12-08'), Date.parse('2026-12-08T12:00:00Z'));
});

test('unhappy or declined is held, never chased', () => {
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), mood: 'unhappy', biz: { fit: 'A' } }, NOW).band, 'Hold');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), liStatus: 'declined', biz: {} }, NOW).band, 'Hold');
  /* Claude's read wins over the LinkedIn review */
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), mood: 'happy', liStatus: 'declined', biz: {} }, NOW).band, 'Ready');
});

test('happy ranks above neutral with everything else equal', () => {
  const r = F.rank([
    { id: 'n', name: 'N', lastOurs: dAgo(10), mood: 'neutral', biz: {} },
    { id: 'h', name: 'H', lastOurs: dAgo(10), mood: 'happy', biz: {} },
  ], NOW);
  assert.deepEqual(r.map((x) => x.id), ['h', 'n']);
});

test('the longer since our last message, the higher, up to the 20-day cadence', () => {
  const a = F.scoreOne({ id: 'a', lastOurs: dAgo(3), biz: {} }, NOW);
  const b = F.scoreOne({ id: 'b', lastOurs: dAgo(15), biz: {} }, NOW);
  const c = F.scoreOne({ id: 'c', lastOurs: dAgo(40), biz: {} }, NOW);
  assert.ok(a.score < b.score && b.score < c.score);
  assert.equal(c.reach.v, 1);
});

test('business proxies add up and are halved outside the ICP', () => {
  const us = F.businessOf({ fit: 'A', title: 'Founder & CEO', intros: 1, referred: 1, country: 'United States' });
  assert.equal(us.band, 'High');
  const ind = F.businessOf({ fit: 'A', title: 'Founder & CEO', intros: 1, referred: 1, country: 'India' });
  assert.ok(Math.abs(ind.v - us.v / 2) < 1e-9);
  assert.ok(ind.reasons.some((r) => /Outside the ICP/.test(r)));
  assert.equal(F.businessOf({ fit: 'X', title: 'CEO' }).v, 0);
  assert.ok(F.businessOf({ title: 'VP Sales' }).reasons.includes('Sells for a living'));
  assert.equal(F.businessOf({}).band, 'Low');
});

test('a booked meeting is its own band, after the ready ones', () => {
  const r = F.rank([
    { id: 'b', name: 'B', lastOurs: dAgo(30), nextMeeting: dAgo(-2), biz: { fit: 'A' } },
    { id: 'r', name: 'R', lastOurs: dAgo(5), biz: {} },
  ], NOW);
  assert.deepEqual(r.map((x) => x.band), ['Ready', 'Booked']);
});

const threads = [
  { zid: '1', internal: false, group: false, chat: '[number]', msgs: [
    { at: '2026-12-08T10:00:00Z', exact: true, side: 'ours', by: 'Mack', t: 'Hi' },
    { at: '2026-12-07T10:00:00Z', exact: true, side: 'theirs', by: null, t: 'Hello' }] },
  { zid: '2', internal: true, group: true, chat: 'TLS sales', msgs: [{ at: '2026-12-08T10:00:00Z', exact: true, side: 'ours', by: 'Mack', t: 'Team note' }] },
  { zid: '3', internal: false, group: true, chat: 'Partner group', msgs: [{ at: '2026-12-08', exact: false, side: 'ours', by: 'Hemang', t: 'Sent' }] },
];

test('WhatsApp from us after their message clears a reply', () => {
  const idx = F.waIndex(threads);
  const done = F.waClear({ type: 'Reply', id: '1', in_at: '2026-12-07T10:00:00Z' }, idx, NOW);
  assert.equal(done.by, 'Mack');
  assert.equal(F.waClear({ type: 'Reply', id: '1', in_at: '2026-12-08T11:00:00Z' }, idx, NOW), null);
});

test('an internal team group never clears anything', () => {
  const idx = F.waIndex(threads);
  assert.equal(F.waClear({ type: 'Meeting ask', id: '2' }, idx, NOW), null);
});

test('only message-type items clear; a date-only message compares by day', () => {
  const idx = F.waIndex(threads);
  assert.equal(F.waClear({ type: 'Agreement', id: '1' }, idx, NOW), null);
  assert.equal(F.waClear({ type: 'Close in Zoho', id: '1' }, idx, NOW), null);
  const fu = F.waClear({ type: 'Follow-up', id: '3', task_created: '2026-12-08' }, idx, NOW);
  assert.equal(fu.by, 'Hemang');
  assert.equal(fu.chat, 'Partner group');
  assert.equal(F.waClear({ type: 'Follow-up', id: '3', task_created: '2026-12-09' }, idx, NOW), null);
});

test('an item with no date of its own clears on a WhatsApp message inside the pause window', () => {
  const idx = F.waIndex(threads);
  assert.ok(F.waClear({ type: 'Meeting ask', id: '1' }, idx, NOW));
  assert.equal(F.waClear({ type: 'Meeting ask', id: '1' }, idx, NOW + 3 * 864e5), null);
});

test('days since contact reads the newest of ours, theirs and a meeting', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const r = F.reachOf({ lastOurs: '2026-11-13', lastTheirs: null, lastMeeting: '2026-11-28' }, now);
  assert.equal(r.daysSince, 10);
  assert.equal(F.reachOf({}, now).daysSince, null);
});

test('closers: thanks, emoji, a bare file and ok are acknowledgments; a question never is', () => {
  for (const t of ['Thank you Mack!', '👍', '[media not included in the export]', 'Okay', 'Got it.', 'sure thank you', '', 'Great, let me know of any further information needed.']) assert.equal(F.isAck(t), true, t);
  for (const t of ['Can you please review when you get a chance?', 'Tuesday works, what time?', 'We are mid-rollout and it is messy, happy to talk next week']) assert.equal(F.isAck(t), false, t);
  const idx = F.waIndex([{ zid: '1', msgs: [{ at: '2026-11-27T13:00:00Z', side: 'theirs', t: 'Thanks!' }] }]);
  assert.equal(idx.theirs.get('1')[0].ack, true);
});

test('Claude finding no message from them gives way to the reviewed LinkedIn status', () => {
  assert.equal(F.reactionOf({ mood: 'none', liStatus: 'said_yes' }).label, 'Said yes (LinkedIn)');
  assert.equal(F.reactionOf({ mood: 'none' }).label, 'No reply on record');
  assert.equal(F.reactionOf({ mood: 'happy', liStatus: 'declined' }).label, 'Happy');
});

test('a message a teammate marked as sent does a queue item, by time when marked that day and by day when marked later', () => {
  const sameDay = [{ t: Date.parse('2026-12-08T15:00:00Z'), day: '2026-12-08', exact: true, by: 'Shruti', channel: 'Call' }];
  const done = F.sentClear({ type: 'Reply', id: '1', in_at: '2026-12-08T11:00:00Z' }, sameDay, NOW);
  assert.deepEqual([done.by, done.via, done.day], ['Shruti', 'Call, marked sent', '2026-12-08']);
  assert.equal(F.sentClear({ type: 'Reply', id: '1', in_at: '2026-12-08T16:00:00Z' }, sameDay, NOW), null, 'their message came after the marked one');
  const later = [{ t: Date.parse('2026-12-07T05:59:00Z'), day: '2026-12-06', exact: false, by: 'Mack', channel: 'Text' }];
  assert.ok(F.sentClear({ type: 'Follow-up', id: '1', in_at: '2026-12-06T20:00:00Z' }, later, NOW), 'a day-only mark counts on its own day');
  assert.equal(F.sentClear({ type: 'Follow-up', id: '1', in_at: '2026-12-07T09:00:00Z' }, later, NOW), null);
  assert.equal(F.sentClear({ type: 'Close in Zoho', id: '1' }, sameDay, NOW), null, 'clean-up items are never done by a message');
  assert.equal(F.sentClear({ type: 'Reply', id: '1' }, [], NOW), null);
});

test('a marked-sent message rests the person for a day like any message from us', () => {
  const sentAt = NOW - 2 * 36e5;
  const r = F.rank([{ id: 'a', name: 'Owed then answered', lastOurs: sentAt, lastTheirs: dAgo(1), biz: {} }], NOW);
  assert.equal(r[0].band, 'Resting');
});

test('a day they named rests the person until it comes; a reply owed and a later message from them never wait', () => {
  const base = { id: 'a', lastOurs: dAgo(9), lastTheirs: dAgo(8), biz: {}, waitAt: dAgo(2) };
  const w = F.scoreOne({ ...base, waitUntil: '2026-12-20' }, NOW);
  assert.equal(w.band, 'Resting');
  assert.equal(w.reach.wait, true);
  assert.equal(w.reach.why, 'They asked us to come back on Dec 20');
  assert.equal(w.reach.until, Date.parse('2026-12-20T06:00:00Z'));
  /* the day has come, or nothing usable was named: their message is ours to answer again */
  for (const v of ['2026-12-08', '2026-11-30', '', null, 'January']) assert.equal(F.scoreOne({ ...base, waitUntil: v }, NOW).band, 'Reply owed', String(v));
  /* we wrote last and they named a day: resting until it, then ready */
  assert.equal(F.scoreOne({ id: 'b', lastOurs: dAgo(5), biz: {}, waitAt: dAgo(2), waitUntil: '2026-12-20' }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'b', lastOurs: dAgo(5), biz: {}, waitAt: dAgo(2), waitUntil: '2026-12-08' }, NOW).band, 'Ready');
  /* they wrote after it was read: the reply is owed, not waited on */
  assert.equal(F.scoreOne({ ...base, lastOurs: dAgo(9), lastTheirs: dAgo(1), waitUntil: '2026-12-20' }, NOW).band, 'Reply owed');
  /* an unhappy reaction still holds */
  assert.equal(F.scoreOne({ ...base, mood: 'unhappy', waitUntil: '2026-12-20' }, NOW).band, 'Hold');
});

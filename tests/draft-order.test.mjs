/* Who gets one of today's suggested messages, and in what order (scripts/draft_order.mjs). Made-up people only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, groupOf, SET, tally, talkOf, turnOf } from '../scripts/draft_order.mjs';

const NOW = Date.parse('2026-12-23T16:00:00Z'); const DAY = 864e5;
const ago = (d) => new Date(NOW - d * DAY).toISOString();
const us = (d, text = 'We looked at the import order you sent.', o = {}) => ({ at: ago(d), ch: 'Email', who: 'us', mate: 'Mack', text, exact: true, ...o });
const them = (d, text = 'Can you send the import order for the second warehouse?', o = {}) => ({ at: ago(d), ch: 'Email', who: 'them', text, exact: true, ...o });
const turn = (o) => turnOf({ priority: '1', core: true, reachable: true, held: [], next: NaN, ...o }, NOW);
const k = (o) => turn(o).k;

test('a message of theirs that asks for something comes first, wherever it was written', () => {
  const t = turn({ h: [us(9), them(4)] });
  assert.deepEqual([t.k, t.at, t.reply.ch], ['reply', NOW - 4 * DAY, 'Email']);
  assert.equal(k({ h: [them(9), us(4)] }), null, 'we answered it, and that was this week');
  assert.equal(turn({ h: [us(12), them(8, 'Thank you!', { ch: 'WhatsApp' })] }).k, 'due', 'a thank-you is no question');
  assert.equal(turn({ h: [us(12), them(8), them(7, 'Thanks again.', { ch: 'LinkedIn' })] }).reply.ch, 'Email', 'the question stands under the thank-you that came after it');
  assert.equal(k({ h: [them(8)], held: [NOW - 5 * DAY] }), 'meeting', 'we met since, so what is owed is the note after the meeting');
  assert.equal(k({ h: [them(4)], closed: [{ day: '2026-12-19', t: NOW - DAY, by: 'Shruti' }] }), 'due', 'somebody said it needs no answer');
  /* a LinkedIn conversation known only from the review of an export */
  const rev = (o) => ({ by: 'Shruti', status: 'they_wrote', need: true, last_in: '2026-11-10', last_out: '2026-11-08', as_of: '2026-12-21', ...o });
  assert.equal(turn({ h: [], reviews: [rev()] }).k, 'reply');
  assert.equal(turn({ h: [], reviews: [rev({ need: false })] }).k, 'due');
});

test('a meeting in the coming week, or one just held with nothing sent since', () => {
  assert.deepEqual([turn({ h: [us(10)], next: NOW + 5 * DAY }).k, turn({ h: [us(10)], next: NOW + 5 * DAY }).at], ['meeting', NOW + 5 * DAY]);
  assert.equal(turn({ h: [us(10)], next: NOW + 12 * DAY }).why, 'a meeting is booked', 'it gets its message in the week of the meeting');
  assert.equal(k({ h: [us(30)], held: [NOW - 3 * DAY] }), 'meeting');
  assert.equal(k({ h: [us(2)], held: [NOW - 3 * DAY] }), null, 'the note has gone out');
  assert.equal(k({ h: [us(30)], held: [NOW - (SET.after + 2) * DAY] }), 'due');
});

test('what our side said it would do, then everyone due a follow-up', () => {
  assert.equal(k({ h: [us(9)], promised: NOW - 9 * DAY }), 'promise');
  assert.equal(k({ h: [us(3)], promised: NOW - 3 * DAY }), null, 'said this week: it stands in the message they already have');
  assert.equal(k({ h: [us(45)], promised: NOW - 45 * DAY }), 'due', 'too long ago to pick up as if it were said yesterday');
  assert.equal(k({ h: [] }), 'due');
  assert.equal(k({ h: [us(SET.rest + 1)] }), 'due');
});

test('nobody is chased: they said no, asked us to wait, heard from us this week, or cannot be reached', () => {
  assert.match(turn({ h: [us(20), them(19, 'We are not interested, please stop.')], mood: 'unhappy' }).why, /turned us down/);
  assert.match(turn({ h: [us(20)], liStatus: 'declined' }).why, /turned us down/);
  assert.match(turn({ h: [us(20)], waitUntil: '2027-01-15', waitAt: ago(3) }).why, /come back later/);
  assert.match(turn({ h: [us(9), them(2, 'Not right now, maybe in Q1.')] }).why, /come back later/);
  assert.match(turn({ h: [us(0.5)] }).why, /last day/);
  assert.match(turn({ h: [us(5)] }).why, /last week/);
  assert.match(turn({ h: [], reachable: false }).why, /not connected on LinkedIn/);
  assert.equal(turn({ h: [them(3)], reachable: false }).k, 'reply', 'whoever wrote to us can be answered');
});

test('two messages known only by their day keep the order they were written down in', () => {
  const on = (n, who, text) => ({ at: new Date(Date.parse('2026-12-22T18:00:00Z') + n * 1000).toISOString(), ch: 'Chat screenshot', who, mate: who === 'us' ? 'Mack' : '', text, exact: false });
  assert.equal(turn({ h: [on(1, 'them', 'It did. When do we start on the second line?'), on(0, 'us', 'Did the printer arrive?')] }).k, 'reply');
  assert.equal(turn({ h: [on(1, 'us', 'We start on the second line in January.'), on(0, 'them', 'When do we start on the second line?')] }).k, null);
  const t = talkOf({ h: [on(1, 'them', 'Second'), on(0, 'us', 'First')] });
  assert.deepEqual([t.ours[0].before, t.ours[0].day], [true, '2026-12-22']);
});

test('the order: replies newest first, the nearest meeting, the newest promise, then Priority and score', () => {
  const P = (name, t, had) => ({ name, turn: { group: 0, score: 0, at: 0, ...t }, had });
  const list = [
    P('Due, P3, high score', { k: 'due', group: 2, score: 90 }), P('Due, P1, has one', { k: 'due', group: 0, score: 80 }, true), P('Due, P1, low score', { k: 'due', group: 0, score: 20 }), P('Due, P1, high score', { k: 'due', group: 0, score: 60 }),
    P('Promise', { k: 'promise', at: NOW - 6 * DAY }), P('Newer promise', { k: 'promise', at: NOW - 3 * DAY }),
    P('Met last week', { k: 'meeting', at: NOW - 5 * DAY }), P('Meets tomorrow', { k: 'meeting', at: NOW + DAY }),
    P('Older reply', { k: 'reply', at: NOW - 9 * DAY }), P('Reply', { k: 'reply', at: NOW - DAY, group: 4 }), P('Nobody', { k: null }),
  ];
  assert.deepEqual(list.sort((a, b) => compare(a, b, NOW)).map((p) => p.name), ['Reply', 'Older reply', 'Meets tomorrow', 'Met last week', 'Newer promise', 'Promise', 'Due, P1, high score', 'Due, P1, low score', 'Due, P1, has one', 'Due, P3, high score', 'Nobody']);
  assert.deepEqual(tally(list), { reply: 2, meeting: 2, promise: 2, due: 4 });
  assert.deepEqual([groupOf({ priority: '1', core: true }), groupOf({ client: true, priority: '' }), groupOf({ priority: '99', core: true }), groupOf({ priority: '3' }), groupOf({ core: true })], [0, 0, 1, 2.5, 4]);
});

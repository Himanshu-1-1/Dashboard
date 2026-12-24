/* Who has wished whom (scripts/wish_days.mjs), on made-up people only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wishDays, SAYS } from '../scripts/wish_days.mjs';

const people = [
  { id: 'us1', name: 'Rowan Hale', rel: 'self' }, { id: 'us2', name: 'Tess Marlow', rel: 'internal' },
  { id: 'a', name: 'Jordan Pike', rel: 'external' }, { id: 'b', name: 'Lena Orsk', rel: 'external' }, { id: 'c', name: 'Not Matched', rel: 'external' },
];
const match = new Map([['a', { zid: '1000000001' }], ['b', { zid: '1000000002' }]]);
let n = 0;
const msg = (from, to, text, at, more = {}) => ({ id: 'i' + (n += 1), src: 'linkedin', at, title: '', text, p: [[from, 'sender'], ...[].concat(to).map((x) => [x, 'recipient'])], ...more });
const run = (items) => wishDays({ people, items }, match).map((r) => `${r.z.slice(-1)} ${r.k} ${r.d} ${r.by} ${r.ch}`);

test('a wish counts from either side, once a day, on its Central-time day', () => {
  assert.deepEqual(run([
    msg('us1', 'a', 'Merry Christmas and happy holidays!', '2026-12-23T18:00:00Z'), msg('us1', 'a', 'Merry Christmas again', '2026-12-23T19:00:00Z'),
    msg('b', 'us1', 'Merry Christmas, my friend', '2026-12-24T04:30:00Z'), msg('us2', 'b', 'Wishing you both a happy holiday season.', '2026-12-22T15:00:00Z', { src: 'm365_mail' }),
  ]), ['1 christmas 2026-12-23 us LinkedIn', '2 christmas 2026-12-22 us Email', '2 christmas 2026-12-23 them LinkedIn']);
});

test('a group, an automatic reply and someone with no Zoho contact do not count', () => {
  assert.deepEqual(run([
    msg('us1', ['a', 'b'], 'Merry Christmas to all of you', '2026-12-23T18:00:00Z'), msg('us1', 'a', 'Merry Christmas', '2026-12-23T18:00:00Z', { crowd: true }),
    msg('us1', 'a', 'Merry Christmas', '2026-12-23T18:00:00Z', { auto: true }), msg('us1', 'c', 'Merry Christmas', '2026-12-23T18:00:00Z'),
    msg('us1', 'a', 'We will reply to all non-urgent emails once we return, and we wish you a happy holiday season.', '2026-12-26T18:00:00Z', { src: 'm365_mail' }),
  ]), []);
});

test('Holi is not a holiday, and each occasion knows its own words', () => {
  assert.match('Happy Holi to you', SAYS.holi); assert.doesNotMatch('Happy holidays', SAYS.holi); assert.doesNotMatch('Happy Holi', SAYS.christmas);
  assert.match('Shubh Deepavali', SAYS.diwali); assert.match('Happy Diwali', SAYS.diwali); assert.match('Eid Mubarak', SAYS.eid); assert.match('a very happy and prosperous new year'.replace('very ', ''), SAYS.new_year);
  assert.match('Happy belated birthday!', SAYS.birthday); assert.doesNotMatch('She was the first to mention my birthday', SAYS.birthday);
});

test('a birthday is taken from our own greeting, never from theirs or from one that names someone else', () => {
  assert.deepEqual(run([
    msg('us1', 'a', 'Happy birthday, Jordan! Have a great day.', '2026-03-14T15:00:00Z'), msg('b', 'us1', 'Happy birthday Rowan', '2026-04-17T15:00:00Z'),
    msg('us1', 'b', 'Happy Birthday to Milo! He must be excited', '2026-05-02T15:00:00Z'), msg('us1', 'a', 'I still remember you being the first person to wish me a happy birthday!', '2026-12-09T15:00:00Z'), msg('us1', 'b', 'Happy birthday sir', '2026-06-01T15:00:00Z'),
  ]), ['1 birthday 2026-03-14 us LinkedIn', '2 birthday 2026-06-01 us LinkedIn']);
});

test('a chat export kept as a note counts line by line, on the day of each line', () => {
  const note = (text, pid = 'a') => ({ id: 'n' + (n += 1), src: 'zoho_activity', at: '2026-12-18T00:00:00Z', title: 'WhatsApp', text, p: [[pid, 'about']] });
  assert.deepEqual(run([note('[WA] WHATSAPP MESSAGES: Jordan Pike 2025-01-02 01:29 UTC | Rowan Hale: Wish you happy birthday once again 2025-10-21 13:05 UTC | Jordan Pike: Happy Diwali to you and your family 2025-10-21 13:56 UTC | Rowan Hale: Thank you, happy Diwali')]),
    ['1 birthday 2025-01-01 us ', '1 diwali 2025-10-21 them ', '1 diwali 2025-10-21 us ']);
  /* a group: their own line counts, ours is to everyone in it, and so is a line by somebody else */
  assert.deepEqual(run([note('[WA] WHATSAPP MESSAGES: Neighbors 2025-10-21 13:05 UTC | Jordan Pike: Happy Diwali all 2025-10-21 13:56 UTC | Rowan Hale: happy Diwali 2025-10-21 14:00 UTC | Some One: happy Diwali')]), ['1 diwali 2025-10-21 them ']);
});

test('a belated birthday wish says so, because its day is not the birthday', () => {
  assert.deepEqual(wishDays({ people, items: [msg('us1', 'a', 'I am sorry this is late. Happy belated birthday!', '2026-09-14T15:00:00Z')] }, match), [{ z: '1000000001', k: 'birthday', d: '2026-09-14', by: 'us', ch: 'LinkedIn', late: true }]);
});

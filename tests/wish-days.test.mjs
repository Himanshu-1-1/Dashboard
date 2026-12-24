/* Who has wished whom (scripts/wish_days.mjs), on made-up people only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copied, wishDays, SAYS } from '../scripts/wish_days.mjs';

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

test('messages copied word for word into a note count too: from either side, on their own day, with where they were', () => {
  const note = (text, at = '2026-12-23T22:00:00Z', pid = 'a') => ({ id: 'n' + (n += 1), src: 'zoho_activity', at, title: 'Chat', text, p: [[pid, 'about']] });
  assert.deepEqual(run([note('Dec 23, 2026: Exact messages: Rowan Hale (Dec 23, 10:13 AM): "Let us get together after the holidays. Wishing you and your family a Merry Christmas and a wonderful New Year!" Jordan Pike (Dec 23, 10:15 AM): "That would be great, Rowan. Merry Chrostmas to you also. See you in 2027." Jordan Pike (Dec 23, 10:15 AM): "Christmas" Logged from Rowan\'s LinkedIn messages. Next: Happy holidays to all')]),
    ['1 christmas 2026-12-23 them LinkedIn', '1 christmas 2026-12-23 us LinkedIn', '1 new_year 2026-12-23 us LinkedIn']);
  /* first names, “our side”, and a sender the picture does not show, who counts for nobody */
  assert.deepEqual(run([note('Dec 18, 2026: Exact messages: Tess (Dec 17, 8:44 AM): "Happy holidays!" Unknown (Dec 17): "Merry Christmas" Logged from a shared screenshot.', '2026-12-18T18:00:00Z', 'b')]), ['2 christmas 2026-12-17 us ']);
  assert.deepEqual(run([note('Dec 18, 2026: Exact messages: Our side (Dec 17): "Merry Christmas to all" Some One (Dec 17): "Thanks" Jordan Pike (Dec 18): "Happy holidays"', '2026-12-18T18:00:00Z')]), ['1 christmas 2026-12-18 them '], 'with somebody else in it our words are to the group');
  /* a day with no year, across a new year, and one that was already the next day in India */
  const days = (text, at) => copied('Exact messages: ' + text, at).map((x) => x.day);
  assert.deepEqual(days('Tess (Jan 15, 9:00 AM): "Hello" Tess (Dec 22, 12:32 AM): "Hi"', '2026-12-21T19:10:00Z'), ['2026-01-15', '2026-12-21']); assert.deepEqual(days('Tess (Dec 31): "Hello"', '2027-01-01T19:10:00Z'), ['2026-12-31']); assert.deepEqual(days('Tess (Jan 1, 2:00 AM): "Hello"', '2026-12-31T21:00:00Z'), ['2026-12-31']); assert.deepEqual(days('Tess (Mar 2, 2025): "Hello"', '2026-12-31T21:00:00Z'), ['2025-03-02']);
  assert.deepEqual(copied('Rowan wrote “Merry Christmas” (Dec 23)', '2026-12-23T22:00:00Z'), [], 'a story about a message is not one');
});

test('a gentle word at Christmas counts as the wish it is', () => {
  for (const t of ['Wishing you peace and a gentle holiday season.', 'I hope you have a relaxing holiday filled with beautiful memories.', 'Merry Cristmas!', 'Merry Christmas']) assert.match(t, SAYS.christmas, t);
  for (const t of ['We are closed for the holiday', 'Let us talk after the holidays', 'the Christmas party']) assert.doesNotMatch(t, SAYS.christmas, t);
});


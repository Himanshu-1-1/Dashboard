// What the meeting brief works out in the page (artifact/meetbrief.js), on synthetic rows only.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { groupActions as jobGroup } from '../scripts/meeting_brief_rules.mjs';

const R = createRequire(import.meta.url)('../artifact/meetbrief.js');

test('the upcoming meeting is one more than the days a meeting was held before it', () => {
  assert.deepEqual(R.numberOf(['2026-11-22', '2026-12-02', '2026-12-02'], '2026-12-10'), { held: 2, upcoming: 3, last: '2026-12-02' });
  assert.equal(R.numberOf(['2026-11-22', '2026-12-10'], '2026-12-10').upcoming, 2, 'a meeting under way today is not counted as held before itself');
  assert.deepEqual(R.numberOf([], '2026-12-10'), { held: 0, upcoming: 1, last: null });
  assert.equal(R.numberOf(['2026-11-22', '2026-12-08'], null).held, 2, 'with nothing booked, every held day counts');
});

test('what needs attention first: the top overdue action, else what the brief named, else the top open action', () => {
  const acts = [{ text: 'Send the MNDA', state: 'open', due: '2026-12-04', score: 6, owner: 'Mack' }, { text: 'Share pricing', state: 'open', due: '2026-12-01', score: 8, owner: '' }, { text: 'Intro', state: 'open', due: null, score: 9, owner: 'Shruti' }];
  const a = R.attentionOf({ actions: acts, attention: 'They asked for the deck.' }, '2026-12-09');
  assert.deepEqual([a.kind, a.text, a.due, a.tone], ['overdue', 'Share pricing', '2026-12-01', 'bad']);
  const b = R.attentionOf({ actions: acts, attention: 'They asked for the deck.' }, '2026-11-30');
  assert.deepEqual([b.kind, b.text], ['named', 'They asked for the deck.']);
  const c = R.attentionOf({ actions: acts, attention: '' }, '2026-11-30');
  assert.deepEqual([c.kind, c.text, c.owner], ['open', 'Intro', 'Shruti']);
  assert.equal(R.attentionOf({ actions: [], attention: '' }, '2026-12-09'), null);
});

test('the page groups actions exactly as the job does', () => {
  const acts = [{ text: 'b', state: 'open', due: '2026-12-04', score: 6 }, { text: 'a', state: 'open', due: '2026-12-01', score: 8 }, { text: 'c', state: 'open', due: null, score: null }, { text: 'd', state: 'done', done_on: '2026-11-21' }, { text: 'e', state: 'done', done_on: '2026-12-02' }];
  assert.deepEqual(R.groupActions(acts, '2026-12-09'), jobGroup(acts, '2026-12-09'));
});

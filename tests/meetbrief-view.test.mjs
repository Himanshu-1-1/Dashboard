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

test('an item more than 45 days past its date never leads the brief', () => {
  const acts = [{ text: 'Intro meeting from September', state: 'open', due: '2026-09-24', score: 6, owner: 'Our side' }, { text: 'Send the brief', state: 'open', due: null, score: 7, owner: 'Mack' }];
  const a = R.attentionOf({ actions: acts, attention: '' }, '2026-12-10');
  assert.deepEqual([a.kind, a.text], ['open', 'Send the brief']);
  const b = R.attentionOf({ actions: acts, attention: 'Their Dec 8 question is unanswered.' }, '2026-12-10');
  assert.equal(b.kind, 'named');
  assert.equal(R.attentionOf({ actions: [acts[0]], attention: '' }, '2026-12-10'), null, 'clean-up alone is nothing to raise on the call');
  const g = R.groupActions(acts, '2026-12-10');
  assert.deepEqual([g.overdue.length, g.stale.length, g.open.length], [0, 1, 1]);
  assert.deepEqual(g, jobGroup(acts, '2026-12-10'), 'the page and the job agree');
  assert.equal(R.STALE_DAYS, 45);
});

test('the interaction number adds the days the job saw that the page does not tie to the person', () => {
  /* a recorded call the page's count missed */
  const a = R.mergeHeld([], [{ day: '2026-12-03', cal: [], rec: true, done: false }], null);
  assert.deepEqual(a, { days: ['2026-12-03'], extra: ['2026-12-03'] });
  assert.equal(R.numberOf(a.days, '2026-12-15').upcoming, 2);
  /* a day the page already has is not counted twice; a Zoho meeting nobody marked Completed adds nothing */
  const b = R.mergeHeld(['2026-11-20', '2026-12-03'], [
    { day: '2026-12-03', cal: ['Outlook'], rec: true, done: false },
    { day: '2026-11-25', cal: ['Zoho'], rec: false, done: false },
    { day: '2026-11-27', cal: ['Zoho'], rec: false, done: true },
    { day: '2026-12-01', cal: ['Outlook'], rec: false, done: false },
    { day: 'soon', cal: ['Outlook'], rec: true },
  ], null);
  assert.deepEqual(b.days, ['2026-11-20', '2026-11-27', '2026-12-01', '2026-12-03']);
  assert.deepEqual(b.extra, ['2026-11-27', '2026-12-01']);
  /* a day the team marked did not take place stays out */
  const c = R.mergeHeld([], [{ day: '2026-12-01', cal: ['Outlook'], rec: false, done: false }, { day: '2026-12-03', cal: [], rec: true, done: false }], (h) => h.day === '2026-12-01');
  assert.deepEqual(c.days, ['2026-12-03']);
  /* a row written before the job published held days counts as before */
  assert.deepEqual(R.mergeHeld(['2026-12-02'], undefined, null), { days: ['2026-12-02'], extra: [] });
});

test('a Founder Network person’s brief says Mack may know more, whether or not they are also in B2B', () => {
  assert.equal(R.fnNoteOf({ camps: ['fn'] }).label, 'Founder Network');
  assert.equal(R.fnNoteOf({ camps: ['fn', 'rp'] }).label, 'Founder Network and B2B');
  assert.match(R.fnNoteOf({ camps: ['fn'] }).text, /^Mack may know more about them/);
  assert.equal(R.fnNoteOf({ camps: ['rp'] }), null, 'B2B alone gets no note');
  assert.equal(R.fnNoteOf({ camps: [] }), null);
  assert.equal(R.fnNoteOf(null), null, 'someone not in the build gets no note');
});

test('a brief from when parts were cut by length shows whole sentences; a later one is left as it is', () => {
  const old = { at: '2026-12-18T17:50:00Z', stage: 'Agreement sent and unsigned. A pilot was discussed. Partn', who: 'Runs a bakery with Dr. Sol', open: 'How is the second shop going?', why: { kind: 'stated', text: 'She wants to start in spring', ask: '' }, detail: { person: 'Bakes. Sails on week', questions: ['Which day'] } };
  const m = R.mend(old);
  assert.equal(m.stage, 'Agreement sent and unsigned. A pilot was discussed.'); assert.equal(m.who, 'Runs a bakery with Dr…', 'a title is not the end of a sentence'); assert.equal(m.open, old.open);
  assert.equal(m.why.text, 'She wants to start in…'); assert.equal(m.why.ask, ''); assert.equal(m.detail.person, 'Bakes.'); assert.deepEqual(m.detail.questions, ['Which day']); assert.equal(old.stage.slice(-5), 'Partn', 'the row itself is not changed');
  const now = { at: '2026-12-23T17:50:00Z', stage: 'Waiting on the menu', used: [{ day: '2026-12-18', at: '2026-12-18T11:50:00Z', stage: 'New to us. First cal' }] };
  assert.equal(R.mend(now).stage, 'Waiting on the menu'); assert.equal(R.mend(now).used[0].stage, 'New to us.', 'the brief used for an earlier meeting may be an older one'); assert.equal(R.mend(null), null);
});

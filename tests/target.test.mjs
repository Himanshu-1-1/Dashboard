/* Path to target rules (artifact/target.js), on synthetic figures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../artifact/target.js');

const deal = (amount) => ({ amount });
const c = (over = {}) => Object.assign({
  from: '2026-11-01', to: '2027-01-31', target: { revenue: 82500 }, revenue: 5200, state: 'reachable',
  openValue: 140000, openCount: 9, openDeals: [deal(100000), deal(40000), deal(0), deal(null), deal(0), deal(0), deal(0), deal(0), deal(0)],
  tracks: [
    { key: 'ref', label: 'Referral Business', target: { revenue: 60000, closed: 3, avg: 20000 }, revenue: 5200, closed: 1, openValue: 15000, openCount: 2, openDeals: [deal(15000), deal(0)], state: 'short' },
    { key: 'fn', label: 'Founder Network', target: { revenue: 22500, closed: 3, avg: 7500 }, revenue: 0, closed: 0, openValue: 25000, openCount: 1, openDeals: [deal(25000)], state: 'reachable' },
    { key: 'dir', label: 'Direct', target: { revenue: null }, revenue: 0, closed: 0, openValue: 100000, openCount: 6, openDeals: [], state: 'none' },
  ],
}, over);

test('the gap, what the open deals carry, and how many more deals a short track needs', () => {
  const p = T.pathOf({ c: c(), meetings: [], signals: [], today: '2026-12-10' });
  assert.equal(p.gap, 77300);
  assert.equal(p.left, T.weekdaysBetween('2026-12-11', '2027-01-31'));
  assert.equal(p.openNoAmount, 7);
  assert.equal(p.state, 'short', 'a campaign track that cannot reach its number makes the whole card short, whatever Direct carries');
  const ref = p.tracks.find((t) => t.key === 'ref');
  assert.deepEqual([ref.need, ref.short, ref.moreDeals, ref.openNoAmount], [54800, 39800, 2, 1]);
  const fn = p.tracks.find((t) => t.key === 'fn');
  assert.deepEqual([fn.need, fn.short, fn.moreDeals], [22500, 0, 0]);
  assert.equal(p.tracks.length, 2, 'Direct has no target and is reported apart');
  assert.equal(p.direct.open, 100000);
  assert.ok(p.perWeek > 0 && p.perWeek % 100 === 0);
});

test('possible deals are counted from the daily review: uncovered, recent, by need and by person', () => {
  const signals = [
    { kind: 'run', at: '2026-12-09T10:41:00Z' },
    { kind: 'need', zid: '1', covered: false, last: '2026-12-01T00:00:00Z' },
    { kind: 'need', zid: '1', covered: false, last: '2026-11-20T00:00:00Z' },
    { kind: 'need', zid: '2', covered: true, last: '2026-12-01T00:00:00Z' },
    { kind: 'need', zid: '3', covered: false, last: '2026-08-01T00:00:00Z' },
    { kind: 'unmatched', last: '2026-12-01T00:00:00Z' },
  ];
  const p = T.pathOf({ c: c(), meetings: [], signals, today: '2026-12-10' });
  assert.deepEqual([p.needs, p.needPeople, p.reviewed], [2, 1, true]);
  assert.equal(T.pathOf({ c: c(), meetings: [], signals: [], today: '2026-12-10' }).reviewed, false);
});

test('partner meetings count held and booked this week against 3 a weekday, and next week at the weekend', () => {
  const meetings = [
    { key: '10|2026-12-08', day: '2026-12-08', status: 'held' },
    { key: '11|2026-12-09', day: '2026-12-09', status: 'held' },
    { key: '12|2026-12-11', day: '2026-12-11', status: 'scheduled' },
    { key: '13|2026-12-09', day: '2026-12-09', status: 'cancelled' },
    { key: '14|2026-12-10', day: '2026-12-10', status: 'held' },
    { key: '15|2026-12-15', day: '2026-12-15', status: 'scheduled' },
  ];
  const p = T.pathOf({ c: c(), meetings, signals: [], today: '2026-12-10', skip: ['14'] });
  assert.deepEqual([p.meet.held, p.meet.booked, p.meet.target, p.meet.short, p.meet.nextWeek], [2, 1, 15, 12, false]);
  const sat = T.pathOf({ c: c(), meetings, signals: [], today: '2026-12-12' });
  assert.deepEqual([sat.meet.held, sat.meet.booked, sat.meet.nextWeek], [0, 1, true]);
});

test('a meeting on a day off that week still counts, against a target that asks for the working days only', () => {
  const was = globalThis.CC_RULES; globalThis.CC_RULES = { daysOff: new Set(['2026-12-25']) };
  try {
    const meetings = [{ key: '10|2026-12-21', day: '2026-12-21', status: 'held' }, { key: '10|2026-12-24', day: '2026-12-24', status: 'scheduled' }, { key: '10|2026-12-25', day: '2026-12-25', status: 'scheduled' }, { key: '11|2026-12-28', day: '2026-12-28', status: 'scheduled' }];
    const p = T.pathOf({ c: c(), meetings, signals: [], today: '2026-12-23' });
    assert.deepEqual([p.meet.held, p.meet.booked, p.meet.target, p.meet.short, p.meet.weekTo], [1, 2, 12, 9, '2026-12-24']);
  } finally { if (was === undefined) delete globalThis.CC_RULES; else globalThis.CC_RULES = was; }
});

test('a met target and a finished window read as such', () => {
  const met = T.pathOf({ c: c({ revenue: 90000, state: 'met' }), meetings: [], signals: [], today: '2027-02-02' });
  assert.deepEqual([met.state, met.gap, met.left, met.perWeek], ['met', 0, 0, 0]);
  assert.equal(T.pathOf({ c: null }), null);
});

const d = (id, stage, amount, next, modified) => ({ id, deal: 'Deal ' + id, stage, amount, next_step: next, modified });
test('deals to fill in come closest to signing first; an amount set since the build counts at once', () => {
  const open = [d('1', 'Identify', null, null, '2026-12-20'), d('2', 'Proposals', null, 'Send it', '2026-12-01'), d('3', 'Discovery', 9000, 'Call them', '2026-12-05'), d('4', 'Proposals', 5000, null, '2026-12-10')];
  const row = c({ openValue: 14000, openCount: 4, openDeals: open, holdDeals: [d('8', 'Hold', 2000, null, '2026-10-01'), d('9', 'Hold', 225000, null, '2026-10-29')], holdCount: 2, holdValue: 227000, tracks: [{ key: 'ref', label: 'Referral Business', target: { revenue: 60000, avg: 20000 }, revenue: 5200, openValue: 14000, openCount: 4, openDeals: open, state: 'short' }] });
  let p = T.pathOf({ c: row, meetings: [], signals: [], today: '2026-12-10' });
  assert.deepEqual(p.toFix.map((x) => x.id), ['4', '2', '1']);
  assert.deepEqual([p.openNoAmount, p.openNoNext, p.open, p.hold, p.holdCount], [2, 2, 14000, 227000, 2]);
  assert.deepEqual(p.held.map((x) => x.id), ['9', '8'], 'on Hold, the largest first');
  const now = (id, field, was) => (id === '2' && field === 'Amount' ? 50000 : was);
  p = T.pathOf({ c: T.laidOver(row, now), meetings: [], signals: [], today: '2026-12-10' });
  assert.deepEqual([p.open, p.openNoAmount, p.toFix.map((x) => x.id), p.tracks[0].open, p.tracks[0].state], [64000, 1, ['4', '1'], 64000, 'reachable']);
});

test('needs are grouped by person, asked before implied; a client we deliver for is counted apart and listed last', () => {
  const need = (zid, text, implied, last, extra) => ({ kind: 'need', zid, name: 'P' + zid, company: 'Co ' + zid, covered: null, implied, last, need: text, ev: [{ src: 'Call', at: last, quote: 'their words' }], ...extra });
  const signals = [{ kind: 'run', at: '2026-12-09T10:41:00Z' }, need('1', 'A portal', true, '2026-12-08T00:00:00Z'), need('1', 'A report', false, '2026-11-20T00:00:00Z'), need('2', 'An app fix', false, '2026-12-09T00:00:00Z'), need('3', 'Older ask', false, '2026-12-01T00:00:00Z')];
  const opts = { c: c(), meetings: [], signals, today: '2026-12-10', delivering: (zid) => (zid === '2' ? { id: '77', deal: 'Their app' } : null) };
  const p = T.pathOf(opts);
  assert.deepEqual([p.needs, p.needPeople, p.needsInWork], [3, 2, 1]);
  assert.deepEqual(p.groups.map((g) => [g.zid, g.needs.map((x) => x.need), g.asked]), [['3', ['Older ask'], 1], ['1', ['A report', 'A portal'], 1], ['2', ['An app fix'], 1]]);
  /* what a deal made from a need is prefilled with, and the need leaves the list once that deal exists */
  const made = T.needDeal(signals[2], '2026-12-10');
  assert.equal(made.name, 'Co 1: A report'); assert.ok(made.next.length <= 100 && made.description.includes('"their words"'));
  assert.equal(T.pathOf({ ...opts, made: (zid, name) => zid === '1' && name === made.name }).needs, 2);
  assert.ok(T.needDeal(need('4', 'x'.repeat(300), false, '2026-12-01T00:00:00Z'), '2026-12-10').next.length <= 100);
});

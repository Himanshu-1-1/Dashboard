/* Which platform providers to recommend (artifact/providers-rules.js). Synthetic people only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../artifact/providers-rules.js');
const now = Date.parse('2026-12-18T12:00:00Z');

const warmFirm = { provider: { could: 'yes', offers: 'Power BI dashboards', quality: 'good', quality_why: 'a client praised them', quality_quote: 'x' }, pf: { n_them: 6, n_us: 5, two_way: true, two_way_90: true, call_days: 3, warmth: 72, first: '2025-06-01T00:00:00Z', last_them: '2026-12-10T00:00:00Z', channels: ['Email'] }, rel: 'Founder Network', signed: false, intros: 1 };

test('a firm that delivers work and that we know well is recommended, with every factor explained', () => {
  const s = R.scoreOf(warmFirm, now);
  assert.ok(s.recommended);
  assert.ok(s.score >= 70, String(s.score));
  for (const k of ['comm', 'relationship', 'depth', 'warmth', 'quality', 'fit']) assert.ok(s.factors[k].word && s.factors[k].why, k);
  assert.equal(s.factors.quality.inferred, true);
  assert.equal(s.factors.warmth.word, 'Warm');
});

test('nobody is recommended without a sign they deliver work, or once Mack rules them out', () => {
  assert.equal(R.scoreOf({ ...warmFirm, provider: { ...warmFirm.provider, could: 'unknown' } }, now).recommended, false);
  assert.equal(R.scoreOf({ ...warmFirm, provider: { ...warmFirm.provider, could: 'no' } }, now).recommended, false);
  assert.equal(R.scoreOf({ ...warmFirm, tier: 'Not a platform provider' }, now).recommended, false);
  const cold = R.scoreOf({ provider: { could: 'maybe', quality: 'unknown' }, pf: { n_them: 1 }, rel: '' }, now);
  assert.equal(cold.recommended, false);
  assert.equal(cold.factors.quality.word, 'Not known yet');
});

test('the tier decides the order over the score, and the default view keeps tiered, recommended and delivering firms', () => {
  const rows = [{ n: 'low premium', tier: 'Premium', score: 20 }, { n: 'top', score: 90, recommended: true }, { n: 'second', tier: 'Second tier', score: 50 }, { n: 'plain', score: 95 }];
  assert.deepEqual(rows.sort(R.rank).map((r) => r.n), ['low premium', 'second', 'top', 'plain']);
  assert.equal(R.inDefault({ delivers: true }), true);
  assert.equal(R.inDefault({ tier: 'Pursue' }), true);
  assert.equal(R.inDefault({ recommended: true, tier: 'Not a platform provider' }), false);
  assert.equal(R.inDefault({ score: 99 }), false);
});

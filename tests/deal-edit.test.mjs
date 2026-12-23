/* Setting a deal's Amount and Next Step from the dashboard (artifact/deal-edit.js): the pure rules, on synthetic deals. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../artifact/deal-edit.js');

test('an amount is read the way people type it, and anything else is refused with a reason', () => {
  const v = (t) => E.readMoney(t).value;
  assert.deepEqual(['12500', '$12,500', ' 12.5k ', '1.2m', '$ 750', '12,500.75', ''].map(v), [12500, 12500, 12500, 1200000, 750, 12500.75, null]);
  for (const t of ['about 12', '12,50', '0', '-5', '$', '99999m', '12 500']) assert.ok(E.readMoney(t).error, t);
  assert.equal(E.readMoney('').error, null, 'empty clears the field');
});

test('a deal reads with what was changed since the build, and an agreement asks for no amount', () => {
  const now = (id, field, was) => (id === '7' && field === 'Amount' ? 4000 : was);
  const d = E.dealNow({ id: 7, deal: ' App  phase 1 ', deal_type: 'Fixed Bid', stage: 'Proposals', amount: 0, next_step: '' }, now);
  assert.deepEqual([d.deal, d.amount, d.next_step, d.agreement], ['App phase 1', 4000, null, false]);
  assert.deepEqual(E.missing(d), ['Next step']);
  const p = E.dealNow({ id: 8, deal: 'Partner agreement', deal_type: 'Reseller/ Referral Partner', stage: 'Identify', amount: 0, next_step: null });
  assert.equal(p.agreement, true); assert.deepEqual(E.missing(p), ['Next step']);
});

test('only what differs from Zoho is changed, each field on its own, and a fault in one field names it', () => {
  const d = E.dealNow({ id: 7, deal: 'App', deal_type: 'Fixed Bid', stage: 'Proposals', amount: 5000, next_step: 'Send the quote' });
  assert.deepEqual(E.changesOf(d, { amount: '5,000', next: 'Send the  quote ' }, 100).changes, [], 'the same values, typed another way');
  const r = E.changesOf(d, { amount: '6k', next: '' }, 100);
  assert.deepEqual(r.changes.map((c) => [c.kind, c.from, c.to]), [['deal_amount', 5000, 6000], ['deal_next', 'Send the quote', null]]);
  const bad = E.changesOf(d, { amount: 'soon', next: 'x'.repeat(101) }, 100);
  assert.deepEqual([bad.changes.length, Boolean(bad.errors.amount), /100/.test(bad.errors.next)], [0, true, true]);
  assert.equal(E.isLost('Closed Lost to Competition'), true); assert.equal(E.isLost('Closed'), false);
});

/* Role sections on My day and the month-end countdown (artifact/roleday.js), on synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../artifact/roleday.js');

const at = (today, ticks) => R.monthEnd({ today, ticks });
const pick = (list, item) => list.find((s) => s.item === item);

test('before tracking starts, the next 1st counts down, amber from five days before', () => {
  const dec11 = at('2026-12-11');
  assert.deepEqual(dec11.map((s) => [s.item, s.period, s.due, s.state, s.days]), [['payroll', '2027-01', '2027-01-01', 'later', 21], ['invoices', '2027-01', '2027-01-01', 'later', 21]]);
  assert.equal(R.pillOf(dec11[0]), 'In 21 days');
  assert.equal(pick(at('2026-12-26'), 'payroll').state, 'later');
  const dec27 = pick(at('2026-12-27'), 'payroll');
  assert.equal(dec27.state, 'soon');
  assert.equal(dec27.days, 5);
  assert.equal(R.pillOf(dec27), 'In 5 days');
  assert.equal(R.pillOf(pick(at('2026-12-31'), 'invoices')), 'Tomorrow');
  /* December 2026 itself is before tracking: nothing reads late for Dec 1 */
  assert.ok(at('2026-12-02').every((s) => s.period === '2027-01'));
});

test('from the 1st it is due today, then late, until it is ticked; never an older month', () => {
  const jan1 = at('2027-01-01');
  assert.ok(jan1.every((s) => s.state === 'today' && s.period === '2027-01' && s.days === 0));
  assert.equal(R.pillOf(jan1[0]), 'Due today');
  const jan3 = pick(at('2027-01-03'), 'invoices');
  assert.equal(jan3.state, 'late');
  assert.equal(jan3.days, 2);
  assert.equal(R.pillOf(jan3), '2 days late');
  assert.equal(R.pillOf(pick(at('2027-01-02'), 'invoices')), '1 day late');
  /* February: January's 1st is never brought back, only February's */
  const feb10 = pick(at('2027-02-10'), 'payroll');
  assert.equal(feb10.period, '2027-02');
  assert.equal(feb10.state, 'late');
  assert.equal(feb10.days, 9);
});

test('a tick done for this month shows the next 1st with who did it; an early tick reads done', () => {
  const ticks = [{ period: '2027-01', item: 'payroll', by: 'Devjet', at: '2027-01-01T15:00:00Z' }];
  const jan3 = at('2027-01-03', ticks);
  const pay = pick(jan3, 'payroll');
  assert.equal(pay.period, '2027-02');
  assert.equal(pay.state, 'later');
  assert.equal(pay.days, 29);
  assert.equal(pay.prev.by, 'Devjet');
  /* the other item is untouched by it */
  assert.equal(pick(jan3, 'invoices').state, 'late');
  const early = at('2026-12-30', [{ period: '2027-01', item: 'invoices', by: 'Devjet', at: '2026-12-30T20:00:00Z' }]);
  assert.equal(pick(early, 'invoices').state, 'done');
  assert.equal(R.pillOf(pick(early, 'invoices')), 'Done');
  assert.equal(pick(early, 'payroll').state, 'soon');
  /* a year boundary: the month after December is January of the next year */
  assert.equal(pick(at('2027-12-15'), 'payroll').period, '2027-12');
  assert.equal(pick(at('2027-12-15', [{ period: '2027-12', item: 'payroll', by: 'X', at: '2027-12-01T12:00:00Z' }]), 'payroll').period, '2028-01');
});

test('one sentence when both read the same, one each when they differ', () => {
  assert.equal(R.monthLine(at('2026-12-11')), 'Payroll and client invoices are due in 21 days (Fri, Jan 1, 2027).');
  const mixed = R.monthLine(at('2027-01-03', [{ period: '2027-01', item: 'payroll', by: 'Devjet', at: '2027-01-01T15:00:00Z' }]));
  assert.match(mixed, /^Payroll is due in 29 days \(Mon, Feb 1, 2027\)\. Client invoices are 2 days late \(Fri, Jan 1, 2027\)\.$/);
  assert.equal(R.monthLine(at('2026-12-30', [{ period: '2027-01', item: 'payroll', by: 'D', at: '2026-12-30T12:00:00Z' }, { period: '2027-01', item: 'invoices', by: 'D', at: '2026-12-30T12:00:00Z' }])), 'Payroll and client invoices are done for Fri, Jan 1, 2027.');
});

test('accounting: the signed client deals sorted into the month’s work', () => {
  const rows = [
    { id: '1', section: 'ongoing', amount: 3000, gaps: [] },
    { id: '2', section: 'ongoing', amount: null, gaps: ['No Amount in Zoho'] },
    { id: '3', section: 'delivery', amount: 12000, gaps: [] },
    { id: '4', section: 'untyped', amount: 500, gaps: ['Deal Type is neither Delivery nor Ongoing'] },
    { id: '5', section: 'completed', amount: 8000, gaps: [] },
    { id: '6', section: 'settled', amount: 1000, gaps: ['No signed contract linked in Proposal URL'] },
  ];
  const a = R.acctDay(rows);
  assert.deepEqual(a.monthly.map((r) => r.id), ['1', '2']);
  assert.deepEqual(a.schedule.map((r) => r.id), ['3']);
  assert.deepEqual(a.untyped.map((r) => r.id), ['4']);
  assert.deepEqual(a.collect.map((r) => r.id), ['5']);
  /* a settled deal's gaps are not this month's billing work */
  assert.deepEqual(a.fixes.map((r) => r.id), ['2', '4']);
  assert.equal(a.amounts.monthly, 3000);
  assert.equal(a.noAmount, 1);
  assert.deepEqual(R.acctDay(null).monthly, []);
});

test('Zoho Sign statuses and kinds are read the way the rest of the page reads them', () => {
  assert.equal(R.statusOf('Out for Signature'), 'out');
  assert.equal(R.statusOf('Inprogress'), 'out');
  assert.equal(R.statusOf('Signed'), 'signed');
  assert.equal(R.statusOf('Completed'), 'signed');
  assert.equal(R.statusOf('Declined'), 'declined');
  assert.equal(R.statusOf('Expired'), 'expired');
  assert.equal(R.statusOf('Recalled'), 'ignore');
  assert.equal(R.statusOf('Draft'), 'ignore');
  assert.equal(R.kindOfDoc('Akhani_LLC_MNDA'), 'NDA');
  assert.equal(R.kindOfDoc('TT & TLS Referral Partner Agreement'), 'Referral agreement');
  assert.equal(R.kindOfDoc('Services and Subscription Agreement'), 'Contract');
  assert.equal(R.nameKey('Statement of Work v2 (final).pdf'), R.nameKey('Statement of Work'));
});

test('legal: out for signature by deadline, lapsed copies never re-sent, signed deals with no contract, proposals', () => {
  const doc = (id, name, status, sent, extra = {}) => ({ id, Name: name, zohosign__Document_Status: status, zohosign__Date_Sent: sent, ...extra });
  const docs = [
    /* one party's MNDA expired, then was sent again and is out: out, not lapsed */
    doc('d1', 'Akhani_LLC_MNDA', 'Expired', '2026-10-01', { zohosign__Contact: 'Ann', zohosign__Contact_id: 'c1' }),
    doc('d2', 'Akhani_LLC_MNDA', 'Out for Signature', '2026-12-01', { zohosign__Contact: 'Ann', zohosign__Contact_id: 'c1', zohosign__Document_Deadline: '2026-12-20' }),
    /* declined and never sent again: lapsed */
    doc('d3', 'TT & TLS Referral Partner Agreement', 'Declined', '2026-11-15', { zohosign__Contact: 'Bo', zohosign__Contact_id: 'c2' }),
    /* signed: not listed */
    doc('d4', 'TT & TLS Referral Partner Agreement', 'Signed', '2026-11-01', { zohosign__Contact: 'Cy', zohosign__Contact_id: 'c3' }),
    /* a customer's MSA is signed while its SOW is out: the SOW is still waiting */
    doc('d5', 'Master Services Agreement', 'Signed', '2026-11-20', { zohosign__Account: 'Delta Co', zohosign__Account_id: 'a4', zohosign__Date_Completed: '2026-11-22' }),
    doc('d6', 'Statement of Work', 'Out for Signature', '2026-12-05', { zohosign__Account: 'Delta Co', zohosign__Account_id: 'a4', zohosign__Document_Deadline: '2026-12-08' }),
    /* recalled, and our own test send: left out */
    doc('d7', 'Statement of Work', 'Recalled', '2026-12-06', { zohosign__Account: 'Echo', zohosign__Account_id: 'a5' }),
    doc('d8', 'Statement of Work', 'Out for Signature', '2026-12-06', { zohosign__Account: 'Tech Transpire', zohosign__Account_id: 'a6' }),
  ];
  const deals = [
    { id: 'p1', Deal_Name: 'Delta build', Stage: 'Closed', Account_Name: 'Delta Co', Account_Name_id: 'a4' },
    { id: 'p2', Deal_Name: 'Fox app', Stage: 'Closed', Stage_full: 'Work completed', Account_Name: 'Fox', Account_Name_id: 'a7' },
    { id: 'p3', Deal_Name: 'Golf linked', Stage: 'Closed', Account_Name: 'Golf', Account_Name_id: 'a8', Proposal_URL: 'https://drive.example/contract' },
    { id: 'p4', Deal_Name: 'Hotel quote', Stage: 'Proposals', Account_Name: 'Hotel', Amount: 9000, Modified_Time: '2026-12-09T15:00:00-06:00' },
    { id: 'p5', Deal_Name: 'Our own', Stage: 'Closed', Account_Name: 'Akhani LLC', Account_Name_id: 'a9' },
  ];
  const L = R.legalDay({ docs, deals, today: '2026-12-11' });
  assert.deepEqual(L.waiting.map((r) => r.id), ['d6', 'd2']); /* past its deadline first, then the next deadline */
  assert.equal(L.waiting[0].days_left, -3);
  assert.equal(L.waiting[1].copies, 2);
  assert.equal(L.overdue, 1);
  assert.deepEqual(L.lapsed.map((r) => [r.id, r.state]), [['d3', 'declined']]);
  assert.equal(L.signed, 2);
  /* Delta has a signed MSA on the customer but not linked to the deal; Fox has nothing; Golf has its link; ours is left out */
  assert.deepEqual(L.noContract.map((r) => [r.id, r.near ? r.near.id : null]), [['p2', null], ['p1', 'd5']]);
  assert.equal(L.noContract[0].stage, 'Work completed');
  assert.deepEqual(L.proposals.map((r) => [r.id, r.amount, r.updated]), [['p4', 9000, '2026-12-09']]);
  const empty = R.legalDay({ docs: null, deals: null, today: '2026-12-11' });
  assert.deepEqual([empty.waiting.length, empty.lapsed.length, empty.noContract.length, empty.proposals.length], [0, 0, 0, 0]);
});

test('legal: a copy still marked out for signature 45 days past its deadline stands with the expired ones', () => {
  const doc = (id, sent, deadline, who) => ({ id, Name: 'Vendor MNDA', zohosign__Document_Status: 'Out for Signature', zohosign__Date_Sent: sent, zohosign__Document_Deadline: deadline, zohosign__Account: who, zohosign__Account_id: 'a-' + who });
  const L = R.legalDay({ today: '2026-12-11', deals: [], docs: [
    doc('old', '2025-12-01', '2025-12-15', 'Ivy Co'), doc('edge', '2026-10-13', '2026-10-27', 'Jay Co'), doc('late', '2026-10-14', '2026-10-28', 'Kay Co'), { ...doc('open', '2026-01-05', '', 'Lee Co'), zohosign__Document_Deadline: null },
  ] });
  assert.deepEqual(L.waiting.map((r) => r.id), ['late', 'open'], '44 days late is still chased, and one with no deadline has not run out');
  assert.deepEqual(L.lapsed.map((r) => [r.id, r.state]), [['edge', 'expired'], ['old', 'expired']]);
  assert.equal(L.overdue, 1);
});

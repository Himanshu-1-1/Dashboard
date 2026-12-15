/* Payroll and TimeStation rules (artifact/payroll-rules.js) and the TimeStation reader's helpers
   (scripts/timestation.mjs). Synthetic people, rates and clients only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ctDay, cleanEmployee, hoursOf, months, readTimeStation, SHIFT_CAP } from '../scripts/timestation.mjs';

const require = createRequire(import.meta.url);
const P = require('../artifact/payroll-rules.js');

const people = [
  { id: 'e1', name: 'Ada Lane', rate: 20, depts: [{ id: 'd1', rate: null, primary: true }, { id: 'd2', rate: 25, primary: false }] },
  { id: 'e2', name: 'Raj Kumar', rate: null, depts: [{ id: 'd1', rate: null, primary: true }] },
  { id: 'e3', name: 'Sam Moe', rate: 9, depts: [{ id: 'd3', rate: null, primary: true }] },
];
const depts = [{ id: 'd1', name: 'Tech' }, { id: 'd2', name: 'Acme Widgets' }, { id: 'd3', name: 'Beta Co' }, { id: 'd4', name: 'Gamma Studio' }];
const hours = [
  { e: 'e1', d: 'd1', day: '2026-11-03', min: 600, n: 2, open: 0 },
  { e: 'e1', d: 'd2', day: '2026-11-04', min: 120, n: 1, open: 1 },
  { e: 'e2', d: 'd1', day: '2026-11-05', min: 300, n: 1, open: 0 },
  { e: 'e3', d: 'd3', day: '2026-11-06', min: 60, n: 1, open: 0 },
  { e: 'e1', d: 'd2', day: '2026-12-01', min: 60, n: 1, open: 0 },
];
const terms = [
  { name: 'Ada', amount: 20, currency: 'USD', unit: 'hour' },
  { name: 'Raj', amount: 500, currency: 'INR', unit: 'hour' },
  { name: 'Mo', amount: 3000, currency: 'USD', unit: 'month' },
  { name: 'Lee', amount: 40, currency: 'USD', unit: 'hour' },
  { name: 'Boss', amount: 150, currency: 'USD', unit: null },
];
const paid = [
  { name: 'Ada', period: '2026-11', usd: 250, paid: true },
  { name: 'Mo', period: '2026-11', usd: 3000, paid: false },
  { name: 'Raj', period: '2026-11', usd: 30, inr: 2500, paid: true },
];

test('pay: hours times the TimeStation rate, a department’s rate first; monthly from the sheet; totals per currency', () => {
  const r = P.payroll({ people, terms, paid, hours, depts, period: '2026-11' });
  const by = Object.fromEntries(r.rows.map((x) => [x.name, x]));
  assert.equal(by.Ada.due, 250, '10 h × 20 + 2 h × 25');
  assert.deepEqual(by.Ada.lines.map((l) => [l.dept_name, l.rate, l.rate_src]), [['Tech', 20, 'person'], ['Acme Widgets', 25, 'department']]);
  assert.ok(by.Ada.issues.some((i) => /\$25 differs from the sheet’s \$20/.test(i)), 'a department rate unlike the sheet is flagged');
  assert.ok(by.Ada.issues.some((i) => /1 shift not clocked out/.test(i)));
  assert.equal(by.Ada.check, null, 'paid what was due');
  assert.equal(by.Raj.due, 2500, 'no rate in TimeStation: the sheet’s rate, in its currency');
  assert.equal(by.Raj.currency, 'INR');
  assert.ok(by.Raj.issues.some((i) => /sheet’s rate is used/.test(i)));
  assert.equal(by.Raj.check, null, 'compared in rupees');
  assert.equal(by.Mo.due, 3000);
  assert.equal(by.Mo.paid.paid, false);
  assert.ok(by['Sam Moe'] && by['Sam Moe'].issues.includes('No pay terms in the accounting sheet'), 'hours on TimeStation with no sheet row still show');
  assert.equal(by['Sam Moe'].due, 9);
  assert.deepEqual(r.totals, { USD: 3259, INR: 2500 });
  assert.deepEqual(r.notOnTs, ['Lee'], 'an hourly sheet row with no TimeStation login and no payment is named once');
  assert.deepEqual(r.noUnit, ['Boss']);
});

test('pay: a payment that does not match what was due is flagged, unless it includes a bonus', () => {
  const r = P.payroll({ people, terms, paid: [{ name: 'Ada', period: '2026-11', usd: 200, paid: true }], hours, depts, period: '2026-11' });
  assert.deepEqual(r.rows.find((x) => x.name === 'Ada').check, { due: 250, got: 200 });
  const b = P.payroll({ people, terms, paid: [{ name: 'Ada', period: '2026-11', usd: 900, paid: true, bonus: true }], hours, depts, period: '2026-11' });
  assert.equal(b.rows.find((x) => x.name === 'Ada').check, null);
});

test('people: a sheet first name matches one TimeStation person; two people sharing it are not guessed', () => {
  const m = P.matchPeople(people.concat([{ id: 'e9', name: 'Raj Mehta', depts: [] }]), [{ name: 'Raj' }, { name: 'Ada Lane' }, { name: 'Zed' }]);
  assert.equal(m.byTerm.get('Ada Lane').id, 'e1');
  assert.equal(m.byTerm.has('Raj'), false);
  assert.deepEqual(m.ambiguous, ['Raj']);
  const r = P.payroll({ people: people.concat([{ id: 'e9', name: 'Raj Mehta', depts: [] }]), terms, paid, hours, depts, period: '2026-11' });
  assert.ok(r.rows.find((x) => x.name === 'Raj').issues.includes('Two people on TimeStation share this first name'));
});

test('clients: a department ties to the Zoho account it names; our own teams are internal; hours only', () => {
  const accounts = [{ id: 'a1', name: 'Acme Widgets LLC' }, { id: 'a2', name: 'Beta Company' }, { id: 'a3', name: 'Gamma Studio Inc' }];
  assert.equal(P.deptClient({ id: 'x', name: 'Tech' }, accounts), 'internal');
  assert.equal(P.deptClient({ id: 'x', name: 'Marketting' }, accounts), 'internal');
  assert.equal(P.deptClient({ id: 'x', name: 'Acme Widgets' }, accounts).id, 'a1');
  assert.equal(P.deptClient({ id: 'x', name: 'Beta Co' }, accounts).id, 'a2', 'legal endings are ignored');
  assert.equal(P.deptClient({ id: 'x', name: 'Gamma' }, accounts).id, 'a3', 'one name the start of the other, word for word');
  assert.equal(P.deptClient({ id: 'x', name: 'Gamma' }, accounts.concat([{ id: 'a7', name: 'Gamma Labs' }])), null, 'two clients it could be: not guessed');
  assert.equal(P.deptClient({ id: 'x', name: 'Ac' }, accounts), null, 'too short to stand for a client');
  assert.equal(P.deptClient({ id: 'dpt_m82pjgegx6', name: 'Anything' }, accounts), 'internal', 'the map wins');
  const list = P.hoursByClient({ depts, hours, people, period: '2026-11', accounts });
  assert.deepEqual(list.map((x) => [x.name, x.client && x.client.id, x.internal, x.minutes]), [['Acme Widgets', 'a1', false, 120], ['Beta Co', 'a2', false, 60], ['Tech', null, true, 900]]);
  assert.equal(JSON.stringify(list).includes('rate'), false, 'no rates or amounts in the client view');
});

test('checks: a signed client with no department; nobody logging on a project in progress; finished work is not chased', () => {
  const deals = [
    { id: 'p1', deal: 'Widget portal', account: 'Acme Widgets LLC', account_id: 'a1', stage: 'Closed', signed: '2026-10-01' },
    { id: 'p2', deal: 'Beta build', account: 'Beta Company', account_id: 'a2', stage: 'Closed', signed: '2026-11-01' },
    { id: 'p3', deal: 'Delta app', account: 'Delta Health', account_id: 'a4', stage: 'Work completed', signed: '2026-09-01' },
    { id: 'p4', deal: 'Gamma site', account: 'Gamma Studio Inc', account_id: 'a3', stage: 'Closed', signed: '2026-12-01' },
    { id: 'p5', deal: 'Lost one', account: 'Omega', account_id: 'a5', stage: 'Closed Lost' },
    { id: 'p6', deal: 'Kappa build', account: 'Kappa Labs', account_id: 'a6', stage: 'Closed', signed: '2026-12-02' },
  ];
  const c = P.projectChecks({ deals, depts, people, hours, today: '2026-12-15' });
  assert.deepEqual(c.noDept.map((x) => x.deal.id), ['p6'], 'a project in progress with no department; finished work (Work completed, settled) and a lost deal never');
  const q = Object.fromEntries(c.quiet.map((x) => [x.deal.id, x]));
  assert.deepEqual(q.p1.people.map((p) => [p.name, p.last, p.days]), [['Ada Lane', '2026-12-01', 14]]);
  assert.deepEqual(q.p2.people.map((p) => [p.name, p.last]), [['Sam Moe', '2026-11-06']]);
  assert.equal(q.p4.nobody, true, 'a department with nobody in it');
  const fresh = P.projectChecks({ deals: deals.slice(0, 1), depts, people, hours: hours.concat([{ e: 'e1', d: 'd2', day: '2026-12-12', min: 30 }]), today: '2026-12-15' });
  assert.equal(fresh.quiet.length, 0, 'hours in the last week clear it');
  assert.deepEqual(c.loose.map((d) => d.name), [], 'every client department here is tied to a signed deal');
});

test('months offered: this month so far, last month, and every month with hours or payments, newest first', () => {
  assert.deepEqual(P.monthsOffered('2026-12-15', hours, paid), ['2026-12', '2026-11']);
  assert.deepEqual(P.monthsOffered('2026-12-15', [], [{ period: '2026-06' }]), ['2026-12', '2026-11', '2026-06']);
});

test('TimeStation reader: Central-time days, whitelisted fields, minutes per person, department and day', () => {
  assert.equal(ctDay('2026-12-15T03:30:00Z'), '2026-12-14', 'evening in Chicago');
  const e = cleanEmployee({ employee_id: 'e1', name: 'Ada Lane', title: 'Dev', primary_department_id: 'd1', hourly_rate: '20.00', pin: '1111', card_number: '1', card_qr_code: 'q', email: 'a@x.example', custom_fields: { a: 1 } }, [{ department_id: 'd1', name: 'Tech', hourly_rate: '', is_primary: 'true' }]);
  assert.deepEqual(e, { id: 'e1', name: 'Ada Lane', title: 'Dev', primary: 'd1', rate: 20, depts: [{ id: 'd1', rate: null, primary: true }] });
  const h = hoursOf([
    { employee_id: 'e1', department_id: 'd1', total_minutes: 120, in: { time: '2026-12-14T15:00:00Z', device: 'x', location: { coordinates: { latitude: 1 } } }, out: { time: '2026-12-14T17:00:00Z' } },
    { employee_id: 'e1', department_id: 'd1', total_minutes: '30', in: { time: '2026-12-14T20:00:00Z' } },
  ]);
  assert.deepEqual(h, [{ e: 'e1', d: 'd1', day: '2026-12-14', min: 150, n: 2, open: 1 }]);
  assert.deepEqual(months('2026-11-20', '2027-01-05'), [['2026-11-20', '2026-11-30'], ['2026-12-01', '2026-12-31'], ['2027-01-01', '2027-01-05']]);
});

test('TimeStation reader: GET only, Basic auth, a full answer asked again by month, a refused key said plainly', async () => {
  const seen = [];
  const json = (b, status = 200) => ({ ok: status < 400, status, json: async () => b });
  const fake = async (url, init) => {
    seen.push([init.method || 'GET', url.pathname, url.searchParams.get('start_date'), init.headers.authorization]);
    if (url.pathname.endsWith('/departments') && !url.pathname.includes('employees')) return json({ departments: [{ department_id: 'd1', name: 'Tech', type: 'x', employees_total: 1 }] });
    if (url.pathname.endsWith('/employees')) return json({ employees: [{ employee_id: 'e1', name: 'Ada Lane', pin: '9' }] });
    if (url.pathname.includes('/employees/e1/departments')) return json({ departments: [{ department_id: 'd1', is_primary: 'true' }] });
    if (url.pathname.endsWith('/shifts')) {
      if (url.searchParams.get('start_date') === '2026-01-01' && url.searchParams.get('end_date') === '2026-02-10') return json({ shifts: Array.from({ length: SHIFT_CAP }, () => ({})) });
      return json({ shifts: [{ department_id: 'd1', total_minutes: 60, in: { time: url.searchParams.get('start_date') + 'T15:00:00Z' }, out: { time: 'x' } }] });
    }
    return json({}, 404);
  };
  const r = await readTimeStation('k', '2026-02-10', fake);
  assert.ok(seen.every((s) => s[0] === 'GET'));
  assert.equal(seen[0][3], 'Basic ' + Buffer.from('k:').toString('base64'));
  assert.deepEqual(r.hours.map((x) => x.day), ['2026-01-01', '2026-02-01'], 'asked again for January and February');
  assert.equal(JSON.stringify(r).includes('"9"'), false, 'no PIN');
  await assert.rejects(() => readTimeStation('bad', '2026-02-10', async () => json({}, 401)), /refused the API key/);
});

test('a department tied in DEPT_MAP links its client whatever its name, and Legal is our own team', () => {
  const R = P;
  const id = Object.keys(R.DEPT_MAP).find((k) => R.DEPT_MAP[k] !== 'internal');
  const acct = { id: R.DEPT_MAP[id], name: 'Some Client, LLC' };
  assert.equal(R.deptClient({ id, name: 'Anything AZ' }, [acct]), acct);
  assert.equal(R.deptClient({ id: 'dpt_other', name: 'Legal' }, [acct]), 'internal');
});

test('invoices to raise: kinds by billing type, hours by client department, finished and settled work handled, Books marks invoiced', () => {
  const deals = [
    { id: 'i1', deal: 'Widget support', account: 'Acme Widgets LLC', account_id: 'a1', type: 'Time & Material', section: 'ongoing', stage: 'Closed', signed: '2026-10-01', contract: 'https://x.test/c1' },
    { id: 'i2', deal: 'Beta SaaS', account: 'Beta Company', account_id: 'a2', type: 'SaaS', section: 'ongoing', stage: 'Closed', signed: '2026-11-01' },
    { id: 'i3', deal: 'Gamma build', account: 'Gamma Studio Inc', account_id: 'a3', type: 'Fixed Bid', section: 'delivery', stage: 'Closed', signed: '2026-09-01' },
    { id: 'i4', deal: 'Delta app', account: 'Delta Health', account_id: 'a4', type: 'Fixed Bid', section: 'completed', stage: 'Work completed', signed: '2026-06-01' },
    { id: 'i5', deal: 'Old one', account: 'Omega', account_id: 'a5', type: 'Fixed Bid', section: 'settled', stage: 'Amount settled', signed: '2026-06-02' },
    { id: 'i6', deal: 'Later deal', account: 'Kappa Labs', account_id: 'a6', type: 'Time & Material', section: 'ongoing', stage: 'Closed', signed: '2027-01-05' },
    { id: 'i7', deal: 'Kappa T&M', account: 'Kappa Labs', account_id: 'a6', type: 'Time & Material', section: 'ongoing', stage: 'Closed', signed: '2026-11-20' },
    { id: 'i8', deal: 'Pi app and hosting', account: 'Pi Couriers', account_id: 'a7', type: 'Fixed Bid, SaaS', section: 'delivery', both: true, stage: 'Closed', signed: '2026-10-22' },
  ];
  const r = P.invoiceList({ deals, depts, people, hours, month: '2026-12', invoices: [{ deal_id: 'i2', date: '2027-01-01', number: 'INV-1', status: 'sent' }, { deal_id: 'i1', date: '2026-10-01', number: 'INV-0', status: 'paid' }] });
  assert.equal(r.raise_on, '2027-01-01');
  const by = Object.fromEntries(r.rows.map((x) => [x.id, x]));
  assert.deepEqual(r.rows.map((x) => x.id), ['i1', 'i7', 'i2', 'i8', 'i3', 'i4'], 'hours first, then fee, schedule, final; settled and not-yet-signed left out');
  assert.equal(by.i1.kind, 'hours');
  assert.equal(by.i1.dept, true);
  assert.equal(by.i1.minutes, hours.filter((h) => h.d === 'd2' && h.day.startsWith('2026-12')).reduce((a, h) => a + h.min, 0));
  assert.equal(by.i7.dept, false, 'billed by the hour with no department: hours unknown');
  assert.equal(by.i7.minutes, null);
  assert.equal(by.i2.kind, 'fee');
  assert.deepEqual(by.i2.invoiced.map((v) => v.number), ['INV-1'], 'an invoice dated on the 1st of the next month counts');
  assert.deepEqual(by.i1.invoiced, [], 'an older invoice does not');
  assert.equal(by.i3.kind, 'schedule');
  assert.equal(by.i8.kind, 'fee', 'a fixed bid with a SaaS fee is billed monthly for the fee');
  assert.match(by.i8.action, /schedule/, 'and the schedule is still named');
  assert.equal(by.i4.kind, 'final');
  assert.equal(JSON.stringify(r).includes('rate'), false, 'hours only, no rates');
});

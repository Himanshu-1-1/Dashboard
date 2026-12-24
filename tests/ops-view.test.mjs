/* The task list on My day and the Accounting tab's finance mail and finished projects (artifact/ops.js), on synthetic
   rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const O = require('../artifact/ops.js');

const TODAY = '2026-12-11';
const when = (x) => O.whenOf(x, TODAY);

test('a thing to do falls today when it is late, due, urgent, under way or new; this week when due within seven days', () => {
  assert.equal(when({ due: '2026-12-08' }), 'today');
  assert.equal(when({ due: '2026-12-11' }), 'today');
  assert.equal(when({ due: '2026-12-15' }), 'week');
  assert.equal(when({ due: '2026-12-18' }), 'week');
  assert.equal(when({ due: '2026-12-19' }), 'backlog', 'a date further out is the backlog, however new');
  assert.equal(when({ due: '2026-12-30', date: '2026-12-11' }), 'backlog');
  assert.equal(when({ prio: 'urgent' }), 'today');
  assert.equal(when({ prog: true, due: '2027-01-20' }), 'today', 'under way in Jira is today');
  assert.equal(when({ prio: 'soon' }), 'week');
  assert.equal(when({ prio: 'later', date: '2026-12-11' }), 'backlog', 'a priority the scan gave decides over newness');
  assert.equal(when({ date: '2026-12-09' }), 'today');
  assert.equal(when({ date: '2026-12-08' }), 'backlog');
  assert.equal(when({ stale: true, due: '2026-10-01' }), 'older', 'raised long ago with nothing since: older, not 70 days late');
  assert.equal(when({ done: true, due: '2026-12-01' }), 'done');
});

test('within a group: the latest first in Today, the soonest due first this week, the newest first in the backlog', () => {
  const g = O.groupItems([
    { key: 'a', title: 'A', date: '2026-12-11', at: '2026-12-11' },
    { key: 'b', title: 'B', due: '2026-12-05' },
    { key: 'c', title: 'C', due: '2026-12-11' },
    { key: 'd', title: 'D', prio: 'urgent', at: '2026-12-01' },
    { key: 'e', title: 'E', due: '2026-12-17' },
    { key: 'f', title: 'F', due: '2026-12-13' },
    { key: 'g', title: 'G', prio: 'soon', at: '2026-12-10' },
    { key: 'h', title: 'H', date: '2026-11-01', at: '2026-11-01' },
    { key: 'i', title: 'I', date: '2026-11-20', at: '2026-11-20' },
    { key: 'j', title: 'J', done: true, doneAt: '2026-12-10T10:00:00Z' },
    { key: 'k', title: 'K', done: true, doneAt: '2026-12-11T10:00:00Z' },
  ], TODAY);
  assert.deepEqual(g.today.map((x) => x.key), ['b', 'c', 'd', 'a']);
  assert.deepEqual(g.week.map((x) => x.key), ['f', 'e', 'g']);
  assert.deepEqual(g.backlog.map((x) => x.key), ['i', 'h']);
  assert.deepEqual(g.done.map((x) => x.key), ['k', 'j']);
  assert.deepEqual(O.countsOf(g), { today: 4, week: 3, backlog: 2, older: 0, done: 2 });
});

test('a person’s own tasks: a tick marks it done with who and when; a Jira issue is never ticked here', () => {
  const rows = [
    { owner: 'bilal', key: 'bilal|wa:aaa:bbb', src: 'whatsapp', chat: 'Marketing', title: 'Post the event photos', quote: 'please post the photos', date: '2026-12-10', at: '2026-12-10', due: '', status: 'open' },
    { owner: 'bilal', key: 'bilal|jira:TT-4', src: 'jira', title: 'Landing page copy', status: 'open', prog: true, jstatus: 'In Progress', due: '2026-12-20', prio: 'High', date: '2026-12-01', at: '2026-12-01T10:00:00Z', url: 'https://example.atlassian.net/browse/TT-4', project: 'TT' },
    { owner: 'bilal', key: 'bilal|cm:C9', src: 'call', title: 'Send the brand kit', about: 'Weekly marketing call', date: '2026-12-02', at: '2026-12-02T15:00:00Z', due: '', status: 'done' },
    { owner: 'bilal', key: 'bilal|jira:TT-9', src: 'jira', title: 'Fix the banner', status: 'done', done_at: '2026-12-09T12:00:00Z', url: 'javascript:alert(1)' },
  ];
  const ticks = [{ kind: 'task', key: 'bilal|wa:aaa:bbb', by: 'Bilal', at: '2026-12-11T09:00:00Z' }, { kind: 'task', key: 'bilal|jira:TT-4', by: 'Bilal', at: '2026-12-11T09:00:00Z' }];
  const items = O.fromTasks(rows, ticks);
  const by = Object.fromEntries(items.map((x) => [x.key, x]));
  assert.equal(by['bilal|wa:aaa:bbb'].done, true);
  assert.equal(by['bilal|wa:aaa:bbb'].doneBy, 'Bilal');
  assert.equal(by['bilal|wa:aaa:bbb'].tick, 'task');
  assert.equal(by['bilal|jira:TT-4'].done, false, 'a tick on a Jira key is ignored: Jira says whether it is done');
  assert.equal(by['bilal|jira:TT-4'].tick, null);
  assert.equal(by['bilal|jira:TT-4'].prog, true);
  assert.equal(by['bilal|cm:C9'].done, true);
  assert.equal(by['bilal|cm:C9'].doneHow, 'source');
  assert.equal(by['bilal|cm:C9'].where, 'Weekly marketing call');
  assert.equal(by['bilal|jira:TT-9'].doneHow, 'jira');
  assert.equal(by['bilal|jira:TT-9'].url, '', 'only an https link is kept');
  assert.equal(O.canTickTask('bilal|wa:aaa:bbb', 'bilal', false), true);
  assert.equal(O.canTickTask('vansh|wa:aaa:bbb', 'bilal', false), false);
  assert.equal(O.canTickTask('vansh|wa:aaa:bbb', 'hemang', true), true, 'a manager ticks anyone’s');
});

test('legal work in one list: reviews waiting, open items, signatures to chase and contracts missing', () => {
  const docs = [
    { id: 4, source: 'auto', name: 'Mutual NDA', org: 'Vendor Works', received_at: '2026-12-10T15:00:00Z', created_at: '2026-12-10T16:00:00Z', score: 52, band: 'Not ready to sign as it stands', counts: { critical: 0, high: 2, medium: 1, low: 0 } },
    { id: 5, source: 'auto', name: 'MSA', org: 'Acme', created_at: '2026-12-09T16:00:00Z', score: 88, counts: { critical: 0, high: 0, medium: 2, low: 1 } },
    { id: 6, source: 'auto', name: 'Signed off already', reviewed_at: '2026-12-10T00:00:00Z' },
    { id: 7, source: 'auto', name: 'Archived', archived_at: '2026-12-10T00:00:00Z' },
    { id: 8, source: 'manual', name: 'Kept by a person', reviewed_at: '2026-12-10T00:00:00Z' },
  ];
  const rv = O.fromReviews(docs);
  assert.deepEqual(rv.map((x) => [x.docId, x.prio]), [[4, 'urgent'], [5, 'soon']], 'a low score or a critical finding is urgent');
  const items = O.fromLegal([
    { key: 'legal:inbox:1', src: 'esign', at: '2026-12-10T14:00:00Z', kind: 'signature_requested', document: 'Vendor NDA', party: 'Vendor Works', action: 'Sign the Vendor NDA', prio: 'soon', why: 'They asked twice', due: '', notices: 2 },
    { key: 'legal:mail:2:x', src: 'email', at: '2026-12-09', kind: 'redline', document: 'MSA', party: 'Acme', action: 'Send back the redlines', prio: 'urgent', quote: 'please send the redlines', where: 'Re: MSA', due: '2026-12-12' },
  ], [{ kind: 'legal', key: 'legal:inbox:1', by: 'Vansh', at: '2026-12-11T10:00:00Z' }]);
  assert.equal(items[0].done, true);
  assert.equal(items[0].doneBy, 'Vansh');
  assert.equal(items[0].notices, 2);
  assert.equal(items[1].done, false);
  assert.equal(items[1].date, '2026-12-09');
  const L = {
    waiting: [
      { id: 's1', name: 'Services Agreement', kind: 'Contract', who: 'Dana', sent: '2026-11-20', deadline: '2026-12-08', days_out: 21, days_left: -3, copies: 1 },
      { id: 's2', name: 'Order Form', kind: 'Contract', who: 'Lee', sent: '2026-12-05', deadline: '2026-12-15', days_out: 6, days_left: 4, copies: 1 },
      { id: 's3', name: 'Referral Agreement', kind: 'Referral agreement', who: 'Kim', sent: '2026-11-01', deadline: null, days_out: 40, days_left: null, copies: 2 },
      { id: 's4', name: 'NDA', kind: 'NDA', who: 'Pat', sent: '2026-12-08', deadline: null, days_out: 3, days_left: null, copies: 1 },
    ],
    lapsed: [{ id: 'x1', name: 'Old NDA', kind: 'NDA', who: 'Sam', sent: '2026-10-01', state: 'expired' }],
    noContract: [{ id: 'd1', deal: 'Build', account: 'Acme' }, { id: 'd2', deal: 'Support', account: 'Globex' }],
  };
  const sg = O.fromSignatures(L, TODAY);
  const k = Object.fromEntries(sg.map((x) => [x.key, x]));
  assert.equal(k['sign:s1'].prio, 'urgent');
  assert.match(k['sign:s1'].title, /^Chase the signature/);
  assert.equal(O.whenOf(k['sign:s1'], TODAY), 'today');
  assert.equal(O.whenOf(k['sign:s2'], TODAY), 'week');
  assert.equal(k['sign:s3'].prio, 'soon', 'out more than two weeks with no deadline: chase it');
  assert.equal(O.whenOf(k['sign:s4'], TODAY), 'backlog');
  assert.equal(k.lapsed.title, '1 agreement expired, and nothing was sent again');
  assert.equal(O.whenOf(k.lapsed, TODAY), 'backlog');
  assert.equal(k.nocontract.rows.length, 2);
  assert.match(k.nocontract.title, /^2 signed client deals have/);
  const g = O.groupItems([...rv, ...items, ...sg], TODAY);
  assert.deepEqual(g.today.map((x) => x.key), ['sign:s1', 'legal:mail:2:x', 'review:4']);
});

test('an item whose document has been signed since is done; one signed before, or of another kind, is not', () => {
  const doc = (Name, contact, account, done, status = 'Signed') => ({ Name, zohosign__Contact: contact, zohosign__Account: account, zohosign__Date_Completed: done, zohosign__Document_Status: status });
  const signed = O.signedList([
    doc('Firm_LLC_MNDA', 'Nora Quillfeather', 'Harbor Pine Systems', '2026-12-22'),
    doc('HPS SOW 001 - Phase 1 Review', 'Nora Quillfeather', 'Harbor Pine Systems', '2026-12-22'),
    doc('Firm_LLC_MNDA', 'Ike Marrow', null, '2026-10-01'),
    doc('2026 Referral Partner Agreement', 'Ola Brightwell', null, null, 'Out for Signature'),
    doc('Firm_LLC_MNDA', 'Tess Alder', null, '2026-12-20'),
    doc('Firm_LLC_MNDA', 'Tess Bramwell', null, null, 'Expired'),
  ], [
    { name: 'Us+Larkspur Data INC Affiliate Agreement', day: '2026-12-16', svc: 'Zoho Sign' },
    { name: '20261016_Pine_Street_Couriers_Subscription_Agreement_Final', day: '2026-10-20', svc: 'Zoho Sign' },
  ]);
  const is = (document, party, day) => { const x = O.signedFor({ document, party, day }, signed); return x ? x.day : null; };
  assert.equal(is('Mutual NDA (MNDA) for the platform build', 'Harbor Pine Systems (Nora Quillfeather)', '2026-12-18'), '2026-12-22', 'by the person and the kind');
  assert.equal(is('Phase 1 SOW', 'Nora', '2026-12-21'), '2026-12-22', 'a first name only one signer carries');
  assert.equal(is('MNDA', 'Nora (HPS)', '2026-12-22'), '2026-12-22', 'signed the day the item was raised');
  assert.equal(is('MNDA', 'Tess', '2026-12-18'), null, 'two people share the first name');
  assert.equal(is('HPS Master Services Agreement and Joinder', 'Harbor Pine Systems', '2026-12-18'), null, 'another kind of document');
  assert.equal(is('MNDA and Master Services Agreement', 'Harbor Pine Systems', '2026-12-18'), null, 'every kind it names has to be signed');
  assert.equal(is('MNDA', 'Ike Marrow', '2026-12-10'), null, 'signed long before this one was asked for');
  assert.equal(is('Referral Partner Agreement', 'Ola Brightwell', '2026-12-10'), null, 'still out for signature');
  assert.equal(is('Affiliate Agreement', 'Edda Winslow', '2026-12-10'), null, 'a name every such agreement carries matches nobody');
  assert.equal(is('Phase 1 SOW', 'Edda Winslow', '2026-12-21'), null, 'nor does Phase 1');
  assert.equal(is('Pine Street Couriers Subscription Agreement (Final, 20261016)', 'Pine Street Couriers', '2026-10-21'), '2026-10-20', 'by the document’s own name');
  assert.equal(is('Larkspur agreement (from Mina)', 'Larkspur', '2026-12-14'), '2026-12-16', 'the service’s own notice carries the firm’s name');
  assert.equal(is('Written agreement for the on-site work', 'Harbor Pine Systems', '2026-12-18'), null, 'no kind and no name: left open');
  const rows = [{ key: 'legal:mail:9:a', src: 'email', at: '2026-12-18', kind: 'signature_requested', document: 'MNDA', party: 'Nora', action: 'Chase Nora to sign the MNDA', prio: 'urgent' }];
  const [x] = O.fromLegal(rows, [], signed);
  assert.deepEqual([x.done, x.doneHow, x.doneAt, x.signedVia], [true, 'signed', '2026-12-22', 'Zoho Sign']);
  assert.equal(O.fromLegal(rows, [{ key: 'legal:mail:9:a', by: 'Vansh', at: '2026-12-19T10:00:00Z' }], signed)[0].doneHow, 'ticked', 'a tick keeps its own word');
  assert.equal(O.fromLegal(rows, [])[0].done, false, 'with no signing records nothing is settled');
});

test('agreements that ran out are one line with its list; one let go leaves it, and can be put back', () => {
  const L = { lapsed: [
    { id: '11', name: 'Referral Partner Agreement', kind: 'Referral agreement', who: 'Ann', sent: '2026-12-02', state: 'expired' },
    { id: '12', name: 'Firm_LLC_MNDA', kind: 'NDA', who: 'Bo', sent: '2026-12-01', state: 'expired' },
    { id: '13', name: 'Firm_LLC_MNDA', kind: 'NDA', who: 'Cy', sent: '2026-11-01', state: 'declined' },
  ] };
  const all = O.fromSignatures(L, TODAY);
  assert.equal(all.length, 1);
  assert.equal(all[0].title, '2 agreements expired and 1 was declined, and nothing was sent again');
  const after = O.fromSignatures(L, TODAY, [{ key: 'lapsed:12', by: 'Vansh', at: '2026-12-11T10:00:00Z' }]);
  assert.deepEqual(after.map((x) => [x.key, x.done, x.title]), [['lapsed', false, '1 agreement expired and 1 was declined, and nothing was sent again'], ['lapsed:12', true, 'Let go: Firm_LLC_MNDA, Bo']]);
  assert.equal(after[1].tick, 'legal', 'Undo puts it back');
});

test('a review of a document that came in already signed asks for no sign-off', () => {
  const { arrivedSigned } = require('../artifact/legal.js');
  const docs = [
    { id: 1, source: 'auto', name: 'Document 2026_Pi_Couriers_Agreement_Final has been completed', created_at: '2026-12-09T16:00:00Z', score: 46 },
    { id: 2, source: 'auto', name: 'Mutual_NDA_-_Kappa_-_Us.pdf has been signed', created_at: '2026-12-09T16:00:00Z', score: 69 },
    { id: 3, source: 'auto', name: 'Completed: Please DocuSign: Kappa SOW.pdf', created_at: '2026-12-09T16:00:00Z', score: 69 },
    { id: 4, source: 'auto', name: 'Kappa SOW has been signed by Lee and waits for you', created_at: '2026-12-09T16:00:00Z', score: 69 },
    { id: 5, source: 'auto', name: 'Signed copy wanted: Kappa MSA', created_at: '2026-12-09T16:00:00Z', score: 69 },
  ];
  assert.deepEqual(O.fromReviews(docs, arrivedSigned).map((x) => x.docId), [4, 5]);
});

test('the finance mail: what to pay soonest first, what falls due on My day, and what was marked', () => {
  const rows = [
    { key: 'fin:a', at: '2026-12-01T10:00:00Z', kind: 'bill_to_pay', party: 'Cloud host', amount: 120, currency: 'USD', due: '2026-12-09', action: 'Pay the invoice', subject: 'Invoice 1' },
    { key: 'fin:b', at: '2026-12-08T10:00:00Z', kind: 'bill_to_pay', party: 'Insurer', amount: 900, due: '2026-12-16' },
    { key: 'fin:c', at: '2026-12-08T10:00:00Z', kind: 'bill_to_pay', party: 'Telecom', amount: 60, due: '2027-01-15' },
    { key: 'fin:d', at: '2026-12-05T10:00:00Z', kind: 'tax_notice', party: 'State', due: '' },
    { key: 'fin:e', at: '2026-11-01T10:00:00Z', kind: 'tax_notice', party: 'County', due: '' },
    { key: 'fin:f', at: '2026-12-09T10:00:00Z', kind: 'payment_received', party: 'Client One', amount: 5000 },
    { key: 'fin:g', at: '2026-12-09T10:00:00Z', kind: 'invoice_sent', party: 'Client Two', amount: 2000 },
    { key: 'fin:h', at: '2026-12-02T10:00:00Z', kind: 'bill_to_pay', party: 'Old vendor', amount: 40, due: '2026-12-03' },
  ];
  const ticks = [{ kind: 'fin', key: 'fin:h', by: 'Devjet', at: '2026-12-10T10:00:00Z' }];
  const g = O.finGroups(rows, ticks, TODAY);
  assert.deepEqual(g.pay.map((r) => r.key), ['fin:a', 'fin:b', 'fin:c', 'fin:d', 'fin:e'], 'the soonest due first; with no date, the newest first');
  assert.equal(g.late, 1);
  assert.deepEqual(g.received.map((r) => r.key), ['fin:f']);
  assert.deepEqual(g.other.map((r) => r.key), ['fin:g']);
  assert.deepEqual(g.done.map((r) => [r.key, r.doneBy]), [['fin:h', 'Devjet']]);
  const due = O.finDue(rows, ticks, TODAY);
  assert.deepEqual(due.map((x) => x.key).sort(), ['fin:a', 'fin:b', 'fin:d', 'fin:h'], 'due within a week or late, a notice with no date for two weeks, done in the last week');
  const d = Object.fromEntries(due.map((x) => [x.key, x]));
  assert.equal(O.whenOf(d['fin:a'], TODAY), 'today');
  assert.equal(O.whenOf(d['fin:b'], TODAY), 'week');
  assert.equal(O.whenOf(d['fin:d'], TODAY), 'week');
  assert.equal(O.whenOf(d['fin:h'], TODAY), 'done');
  assert.equal(d['fin:a'].title, 'Pay Cloud host');
  assert.equal(d['fin:d'].title, 'Handle the tax notice from State');
});

test('a finished project: finished stays finished; not finished is asked again only by newer messages', () => {
  const flags = [
    { deal_id: '101', deal: 'Portal build', account: 'Acme', flag_at: '2026-12-09T10:00:00Z', conclusion: 'The client confirmed the handover.' },
    { deal_id: '102', deal: 'Support', account: 'Globex', flag_at: '2026-12-10T10:00:00Z' },
    { deal_id: '103', deal: 'App', account: 'Initech', flag_at: '2026-12-08T10:00:00Z' },
    { deal_id: '104', deal: 'Audit', account: 'Umbrella', flag_at: '2026-12-11T10:00:00Z' },
  ];
  const checks = [
    { deal_id: '101', verdict: 'finished', flag_at: '2026-12-01T10:00:00Z', by: 'Devjet', at: '2026-12-02T10:00:00Z' },
    { deal_id: '102', verdict: 'not_finished', reason: 'Phase 2 in January', flag_at: '2026-12-05T10:00:00Z', by: 'Hemang', at: '2026-12-06T10:00:00Z' },
    { deal_id: '103', verdict: 'not_finished', reason: 'One more change', flag_at: '2026-12-08T10:00:00Z', by: 'Devjet', at: '2026-12-09T10:00:00Z' },
  ];
  const s = Object.fromEntries(O.flagStates(flags, checks).map((f) => [f.deal_id, f.state]));
  assert.deepEqual(s, { 101: 'finished', 102: 'again', 103: 'not_finished', 104: 'open' });
  const items = O.fromFlags(O.flagStates(flags, checks));
  assert.deepEqual(items.map((x) => x.key).sort(), ['flag:102', 'flag:104']);
  assert.equal(items.find((x) => x.key === 'flag:104').title, 'Is Audit for Umbrella finished?');
  assert.equal(O.whenOf(items[0], TODAY), 'week');
});

test('the month-end items join the list five days before, and a tick shows as done for a week', () => {
  const soon = O.fromMonth([{ item: 'payroll', label: 'Payroll', period: '2027-01', due: '2027-01-01', state: 'soon', days: 5 }, { item: 'invoices', label: 'Client invoices', period: '2027-01', due: '2027-01-01', state: 'later', days: 21 }], '2026-12-27');
  assert.deepEqual(soon.map((x) => [x.key, O.whenOf(x, '2026-12-27')]), [['month:payroll:2027-01', 'week']]);
  const late = O.fromMonth([{ item: 'payroll', label: 'Payroll', period: '2027-01', due: '2027-01-01', state: 'late', days: 2 }], '2027-01-03');
  assert.equal(O.whenOf(late[0], '2027-01-03'), 'today');
  const ticked = O.fromMonth([{ item: 'payroll', label: 'Payroll', period: '2027-02', due: '2027-02-01', state: 'later', days: 29, tick: null, prev: { period: '2027-01', item: 'payroll', by: 'Devjet', at: '2027-01-02T15:00:00Z' } }], '2027-01-03');
  assert.equal(ticked.length, 1);
  assert.equal(ticked[0].done, true);
  assert.equal(ticked[0].doneBy, 'Devjet');
  const old = O.fromMonth([{ item: 'payroll', label: 'Payroll', period: '2027-02', due: '2027-02-01', state: 'later', days: 20, tick: null, prev: { period: '2027-01', item: 'payroll', by: 'Devjet', at: '2027-01-02T15:00:00Z' } }], '2027-01-12');
  assert.equal(old.length, 0, 'a week after the tick, it is off the list');
});

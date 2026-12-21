/* Signed referral agreements and Priority 99 (artifact/p99check.js), on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { check, leftP99 } = require('../artifact/p99check.js');

const C = (id, over = {}) => Object.assign({ id, name: 'Person ' + id, account: 'Firm ' + id, account_id: 'a' + id, priority: '3', assigned: 'Shruti', dnc: false, staff: false, camps: ['rp'] }, over);
const AG = (over = {}) => Object.assign({ kind: 'Referral agreement', state: 'Signed', partner: 'Someone', contact_id: null, account: '—', account_id: null, doc_id: 'd1', sent: '2026-11-01', completed: '2026-11-02' }, over);
const ids = (rows) => rows.map((r) => r.zid || r.account_id).sort();

test('a partner who signed is listed until they are at Priority 99', () => {
  const contacts = [C('1'), C('2', { priority: '99' }), C('3', { priority: null, camps: [] })];
  const ags = [AG({ contact_id: '1', account_id: 'a1', doc_id: 'd1', completed: '2026-11-02' }), AG({ contact_id: '2', account_id: 'a2', doc_id: 'd2' }), AG({ contact_id: '3', account_id: 'a3', doc_id: 'd3', completed: '2026-12-01T10:00:00-06:00' })];
  const d = check(ags, contacts, []);
  assert.deepEqual(ids(d.signed), ['1', '3']);
  assert.equal(d.signed[0].zid, '3', 'newest signing first');
  assert.equal(d.signed[0].signed, '2026-12-01');
  assert.equal(d.signed[0].b2b, false);
  assert.equal(d.signed[0].priority, null);
  assert.equal(d.signed[1].priority, '3');
  assert.equal(d.signed[1].doc_id, 'd1');
  assert.equal(d.signedTotal, 3);
  assert.equal(d.p99.length, 0, 'the Priority 99 partner signed, so nothing to flag the other way');
});

test('only signed referral agreements count, never an MNDA or one still out for signature', () => {
  const contacts = [C('1'), C('2')];
  const ags = [AG({ kind: 'MNDA', contact_id: '1' }), AG({ contact_id: '2', state: 'Out for signature' })];
  const d = check(ags, contacts, []);
  assert.equal(d.signed.length, 0);
  assert.equal(d.signedTotal, 0);
});

test('a company that signed with nobody on the agreement is in step once anyone there is at Priority 99', () => {
  const contacts = [
    C('1', { account_id: 'x', account: 'Xco', priority: '99' }), C('2', { account_id: 'x', account: 'Xco' }),
    C('3', { account_id: 'y', account: 'Yco', camps: [] }), C('4', { account_id: 'y', account: 'Yco', priority: '1' }), C('5', { account_id: 'y', account: 'Yco', staff: true, priority: '99' }),
  ];
  const ags = [AG({ account: 'Xco', account_id: 'x' }), AG({ account: 'Yco', account_id: 'y', doc_id: 'dy' })];
  const d = check(ags, contacts, []);
  assert.equal(d.signed.length, 1);
  const r = d.signed[0];
  assert.equal(r.kind, 'company');
  assert.equal(r.zid, null, 'no contact, so no button can act on anyone');
  assert.equal(r.name, 'Yco');
  assert.deepEqual(r.people.map((p) => p.name), ['Person 4', 'Person 3'], 'B2B-tagged people first, our own team never named');
  assert.equal(d.p99.length, 0, 'Xco signed, so its Priority 99 contact is covered; our own staff never count');
});

test('an agreement whose contact is not in the data is listed without a contact to act on', () => {
  const d = check([AG({ contact_id: '9', partner: 'Gone Person', account: 'Old Co', account_id: 'o' })], [C('1')], []);
  assert.equal(d.signed.length, 1);
  assert.equal(d.signed[0].kind, 'gone');
  assert.equal(d.signed[0].name, 'Gone Person');
  assert.equal(d.signed[0].priority, null);
});

test('Priority 99 with no signed agreement says what Zoho Sign does hold', () => {
  const contacts = [
    C('1', { priority: '99' }),
    C('2', { priority: '99' }),
    C('3', { priority: '99', account_id: 'k', account: 'Kco' }), C('4', { account_id: 'k', account: 'Kco', name: 'Kim Signer' }),
    C('5', { priority: '99', camps: [] }),
    C('6', { priority: '99' }),
  ];
  const ags = [
    AG({ contact_id: '2', account_id: 'a2', state: 'Out for signature', sent: '2026-12-03', doc_id: 'd2' }),
    AG({ contact_id: '4', account_id: 'k', doc_id: 'd4', completed: '2026-10-20' }),
    AG({ contact_id: '6', account_id: 'a6', state: 'Expired, not re-sent', doc_id: 'd6' }),
  ];
  const docs = [
    { Name: 'Akhani_LLC_MNDA', zohosign__Document_Status: 'Completed', zohosign__Contact_id: '5', zohosign__Account: 'Firm 5' },
    { Name: 'Akhani_LLC_MNDA', zohosign__Document_Status: 'Out for signature', zohosign__Contact_id: '1' },
    { Name: 'Test send', zohosign__Document_Status: 'Completed', zohosign__Contact_id: '1', zohosign__Account: 'Tech Transpire' },
    { Name: 'Some Referral Partner Agreement', zohosign__Document_Status: 'Completed', zohosign__Contact_id: '1' },
  ];
  const d = check(ags, contacts, docs);
  const by = Object.fromEntries(d.p99.map((r) => [r.zid, r]));
  assert.deepEqual(Object.keys(by).sort(), ['1', '2', '3', '5', '6']);
  assert.equal(by['1'].holds.state, 'none');
  assert.deepEqual(by['1'].docs, [], 'unsigned documents, our own test sends and referral documents are not listed as other signed documents');
  assert.deepEqual(by['2'].holds, { state: 'out', on: '2026-12-03', doc_id: 'd2', who: null });
  assert.deepEqual(by['3'].holds, { state: 'colleague', on: '2026-10-20', doc_id: 'd4', who: 'Kim Signer' });
  assert.deepEqual(by['5'].docs, ['Akhani LLC MNDA']);
  assert.equal(by['5'].b2b, false);
  assert.equal(by['6'].holds.state, 'expired');
  assert.equal(d.p99Total, 5);
  assert.deepEqual(d.signed.map((r) => r.zid), ['4'], 'Kim signed but is not at 99, so Kim is in the signed list too');
});

test('the colleague who signed is listed on their own row when they are not at Priority 99', () => {
  const contacts = [C('3', { priority: '99', account_id: 'k' }), C('4', { account_id: 'k', name: 'Kim Signer' })];
  const d = check([AG({ contact_id: '4', account_id: 'k' })], contacts, []);
  assert.deepEqual(d.signed.map((r) => r.zid), ['4']);
  assert.deepEqual(d.p99.map((r) => r.zid), ['3']);
});

test('our own team at Priority 99 is never listed, by work address or by our own company', () => {
  const contacts = [C('1', { priority: '99', staff: true }), C('2', { priority: '99', account: 'Tech Transpire' }), C('3', { priority: '99', account: 'Akhani LLC' })];
  const d = check([], contacts, []);
  assert.deepEqual([d.p99.length, d.p99Total], [0, 0]);
});

test('nothing is reported on data that did not load', () => {
  assert.equal(check(null, [C('1')], []), null);
  assert.equal(check([], [], []), null);
  assert.equal(check([AG({ contact_id: '1' })], null, []), null);
  const d = check([], [C('1')], null);
  assert.deepEqual([d.signed.length, d.p99.length], [0, 0]);
});

test('moves out of Priority 99 are listed newest first, with the reason given on the dashboard', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const contacts = [C('1', { priority: '33' }), C('2', { priority: '9' }), C('3', { priority: '99' }), C('4', { priority: '3', staff: true })];
  const ev = [
    { contact_id: '1', field: 'Priority', from: '99', to: '33', at: '2026-12-20T10:00:00Z' },
    { contact_id: '2', field: 'Priority', from: '99', to: '9', at: '2026-12-01T10:00:00Z' },
    { contact_id: '3', field: 'Priority', from: '1', to: '99', at: '2026-12-10T10:00:00Z' },
    { contact_id: '4', field: 'Priority', from: '99', to: '3', at: '2026-12-11T10:00:00Z' },
    { contact_id: '1', field: 'LI_Connect', from: '99', to: 'x', at: '2026-12-20T10:00:00Z' },
    { contact_id: '2', field: 'Priority', from: '99', to: '9', at: '2026-01-01T10:00:00Z' },
  ];
  const changes = [{ kind: 'contact_priority', record: '1', old: '99', new: '33', note: 'Both sides stopped', by: 'Shruti', at: '2026-12-20T10:00:00Z', undo_of: null }];
  const out = leftP99(ev, contacts, changes, now);
  assert.deepEqual(out.map((r) => [r.zid, r.to]), [['1', '33'], ['2', '9']]);
  assert.equal(out[0].why.note, 'Both sides stopped');
  assert.equal(out[1].why, null);
  assert.equal(leftP99(null, contacts, changes, now), null);
});

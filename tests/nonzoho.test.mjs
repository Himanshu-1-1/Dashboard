import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitNonZoho, cleanRow } from '../scripts/nonzoho.mjs';

const row = (o) => ({
  key: 'a1b2c3d4e5f60718', name: 'Pat Example', company: 'Example Co', profile_url: 'https://www.linkedin.com/in/pat-example/',
  category: 'work', relationship: 'prospect', accounts: ['mack'], channels: ['linkedin'],
  last_in: '2026-12-20T15:00:00Z', last_out: '2026-12-19T15:00:00Z', n_in: 2, n_out: 1, n_total: 3,
  emails: [], email_domain: '', phones: [],
  messages: [
    { at: '2026-12-19T15:00:00Z', dir: 'out', channel: 'linkedin', account: 'mack', subject: '', text: 'Hello' },
    { at: '2026-12-20T15:00:00Z', dir: 'in', channel: 'linkedin', account: 'mack', subject: '', text: 'Hi back' },
  ],
  unmatched_reason: 'no_zoho_record', unmatched_detail: 'Nobody in Zoho with this name.', zoho_candidates: [], as_of: '2026-12-22T10:00:00Z',
  ...o,
});

test('the bot list splits into a light list and the messages', () => {
  const out = splitNonZoho({ v: 2, max_messages: 50, rows: [row({}), row({ key: 'bad' }), row({})] });
  assert.equal(out.rows.length, 1);
  assert.equal(out.dropped, 2, 'a bad key and a repeat are left out');
  const r = out.rows[0];
  assert.equal(r.reason, 'no_zoho_record');
  assert.deepEqual(r.m, [['2026-12-20T15:00:00.000Z', 'in', 'mack'], ['2026-12-19T15:00:00.000Z', 'out', 'mack']], 'newest first, no words');
  assert.ok(!JSON.stringify(r).includes('Hi back'), 'the words stay out of the light list');
  assert.equal(out.msgs[r.key][0].text, 'Hi back');
});

test('unknown values read as unknown, never guessed', () => {
  const { row: r } = cleanRow(row({ category: 'family', unmatched_reason: 'whatever', n_in: null, n_out: '', profile_url: 'javascript:alert(1)', zoho_candidates: ['6988700000001', 'x'] }));
  assert.equal(r.category, 'unknown');
  assert.equal(r.reason, 'unknown');
  assert.equal(r.n_in, null);
  assert.equal(r.n_out, null);
  assert.equal(r.profile_url, null);
  assert.deepEqual(r.candidates, ['6988700000001']);
});

test('a bare list is read too, and an unreadable dataset gives null', () => {
  assert.equal(splitNonZoho([row({})]).rows.length, 1);
  assert.equal(splitNonZoho('nope'), null);
});

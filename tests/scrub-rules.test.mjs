// What is taken out of anybody's words before a job sends them to the model (scripts/scrub_rules.mjs). Made-up numbers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noContacts } from '../scripts/scrub_rules.mjs';
import { scrub as briefScrub } from '../scripts/meeting_brief_rules.mjs';
import { scrub as feedScrub } from '../scripts/feed_derive.mjs';
import { scrubKeep } from '../scripts/ops_rules.mjs';

test('a phone number goes however it is written, a link and an address with it', () => {
  for (const n of ['(214) 555-0188', '214.555.0188', '214 555 0188', '+1 214 555 0188', '1-214-555-0188', '2145550188', '+91 98765 00000', '+1 (214) 555\u20110188', '214\u2013555\u20130188', '\u202a214-555-0188\u202c']) {
    for (const [f, name] of [[noContacts, 'jobs'], [briefScrub, 'briefs and drafts'], [feedScrub, 'the feed'], [scrubKeep, 'the hourly scan']]) assert.equal(f(`Call ${n} today`), 'Call [number] today', `${name}: ${JSON.stringify(n)}`);
  }
  assert.equal(noContacts('(call 214-555-0188)'), '(call [number])');
  assert.equal(noContacts('Pat (214-555-0188) and Lee'), 'Pat ([number]) and Lee');
  assert.equal(noContacts('Write to pat.lee@north-fen.example.'), 'Write to [email].');
  assert.equal(noContacts('See https://ours.example/a?b=1 first'), 'See [link] first');
});

test('dates, ranges of years, hours and amounts are facts and stay', () => {
  assert.equal(scrubKeep('Lines 200.00 300.00  400.00 total 900.00'), 'Lines 200.00 300.00 400.00 total 900.00');
  assert.equal(noContacts('Lines 200.00 300.00 400.00'), 'Lines 200.00 300.00 400.00');
  const t = 'The 2026-2027 budget, 2026 \u2013 2027 plan, due 2026-12-09 14:00, or 12-20-2026 10:30, $12,500 to $82,500, 10 - 12 people';
  assert.equal(noContacts(t), t);
  assert.equal(briefScrub(t), t);
  assert.equal(feedScrub(t), t);
  assert.equal(scrubKeep(t), t);
});

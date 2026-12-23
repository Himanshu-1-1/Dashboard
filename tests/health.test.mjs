/* Data health rules (artifact/health.js) on synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const H = createRequire(import.meta.url)('../artifact/health.js');
const NOW = Date.parse('2026-12-10T18:00:00Z'); /* Thu, Dec 10, 2026, noon Central */
const iso = (hoursAgo) => new Date(NOW - hoursAgo * 3600e3).toISOString();
const run = (sets, genHoursAgo = 0.5) => H.sourcesOf((id) => sets[id] || [], iso(genHoursAgo), NOW);
const by = (list, key) => list.find((s) => s.key === key);

test('Zoho inside its limit is current; past it the indicator is red and says the age', () => {
  const ok = run({});
  assert.equal(by(ok, 'zoho').state, 'ok');
  assert.deepEqual(H.summarize(ok).level, 'ok');
  assert.equal(H.summarize(ok).text, 'Data current');
  const old = run({}, 9);
  assert.equal(by(old, 'zoho').state, 'behind');
  assert.equal(H.summarize(old).level, 'bad');
  assert.equal(H.summarize(old).text, 'Zoho data is 9 hours old');
});

test('a source the build does not carry is left out, never shown as current', () => {
  const s = run({});
  assert.deepEqual(s.map((x) => x.key), ['zoho']);
});

test('daily jobs: each run row is read, and one past its limit is named', () => {
  const s = run({
    deal_signals: [{ kind: 'run', at: iso(20) }, { kind: 'need' }],
    fn_drafts: [{ kind_row: 'run', at: iso(50) }, { kind_row: 'draft', zid: '1' }],
    meet_briefs: [{ kind_row: 'run', at: iso(30) }, { kind_row: 'brief' }],
  });
  assert.equal(by(s, 'review').state, 'ok');
  assert.equal(by(s, 'drafts').state, 'behind');
  assert.equal(by(s, 'briefs').state, 'behind');
  const sum = H.summarize(s);
  assert.equal(sum.level, 'warn');
  assert.equal(sum.text, '2 sources behind');
  assert.equal(H.ageWords(by(s, 'drafts')), '2 days');
});

test('a job with rows but no run time is not known, and the indicator does not call the data current for it alone', () => {
  const s = run({ deal_signals: [{ kind: 'need' }] });
  assert.equal(by(s, 'review').state, 'unknown');
  assert.equal(H.summarize(s).level, 'ok', 'unknown is listed, but only a source past its limit turns the indicator');
  assert.equal(H.summarize(s).unknown.length, 1);
});

test('the bot’s coverage is compared by Central-time day; screenshots are for reference only', () => {
  const s = run({ b2b_coverage: [
    { source: 'linkedin', account: 'mack', through: '2026-12-09' },
    { source: 'linkedin', account: 'shruti', through: '2026-12-06' },
    { source: 'email', account: 'team', through: '2026-12-08' },
    { source: 'screenshots', account: 'team', through: '2026-11-29' },
  ] });
  assert.equal(by(s, 'cov-linkedin-mack').state, 'ok');
  assert.equal(by(s, 'cov-linkedin-shruti').state, 'behind');
  assert.equal(by(s, 'cov-linkedin-shruti').age, 4);
  assert.match(by(s, 'cov-linkedin-shruti').label, /Shruti$/);
  assert.equal(by(s, 'cov-email-team').state, 'ok', 'two days back is still inside the limit');
  assert.equal(by(s, 'cov-screens').state, 'info');
  assert.equal(H.summarize(s).text, '1 source behind');
});

test('hand-made exports: messages get two weeks, connection lists get 45 days', () => {
  const s = run({
    li_dm: [{ as_of: '2026-11-30' }, { as_of: '2026-11-10' }],
    li_invites: [{ kind: 'export', who: 'Mack', as_of: '2026-11-30' }, { kind: 'pending', who: 'Mack' }],
    li_twoway: [{ kind: 'export', who: 'Shruti', as_of: '2026-11-20' }],
    mack_network: [{ export_date: '2026-10-15' }],
    shruti_network: [{ export_date: '2026-11-14' }],
    res_people: [{ kind: 'export', who: 'mack', as_of: '2026-11-30' }, { kind: 'person', n: 'A' }],
  });
  assert.equal(by(s, 'li-dm').state, 'ok');
  assert.equal(by(s, 'li-dm').day, '2026-11-30');
  assert.equal(by(s, 'li-exp-mack').state, 'ok');
  assert.equal(by(s, 'li-exp-shruti').state, 'behind');
  assert.equal(by(s, 'net-mack').state, 'behind');
  assert.equal(by(s, 'net-mack').age, 56);
  assert.equal(by(s, 'net-shruti').state, 'ok');
  assert.equal(by(s, 'res').state, 'ok');
});

test('notes: the newest approved note dates the source; the approval snapshot is dated by when it was sealed', () => {
  const s = run({
    contact_notes: [
      { Created_Time: iso(10) }, { Created_Time: iso(200) },
      { Created_Time: iso(100), Pending: true }, { Created_Time: iso(130), Pending: true },
    ],
    build_sources: [{ file: 'pending.sealed.json', sealed_at: iso(144) }, { file: 'cos.sealed.json', sealed_at: iso(3) }],
    cos_digest: [{ zid: '1' }],
  });
  assert.equal(by(s, 'notes').state, 'ok');
  assert.equal(by(s, 'pending').state, 'behind');
  assert.match(by(s, 'pending').label, /\(2\)$/);
  assert.equal(H.ageWords(by(s, 'pending')), '6 days');
  assert.equal(by(s, 'feed').state, 'ok');
});

test('notes awaiting approval: when the feed carries the queue it is as fresh as the feed, whatever the old snapshot says', () => {
  const s = run({
    contact_notes: [{ Created_Time: iso(10) }, { Created_Time: iso(100), Pending: true }],
    build_sources: [{ file: 'pending.sealed.json', sealed_at: iso(144), datasets: ['cos_pending'] }, { file: 'cos.sealed.json', sealed_at: iso(3), datasets: ['cos_digest', 'cos_pending'] }],
  });
  assert.equal(by(s, 'pending').state, 'ok');
  assert.match(by(s, 'pending').label, /\(1\)$/);
});

test('the feed is behind after 26 hours without a push from the laptop', () => {
  const s = run({ build_sources: [{ file: 'cos.sealed.json', sealed_at: iso(30) }] });
  assert.equal(by(s, 'feed').state, 'behind');
});

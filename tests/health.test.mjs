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

test('a job Claude turned down partway is behind however recent it is, and the list can say why', () => {
  const s = run({
    fn_drafts: [{ kind_row: 'run', at: iso(1), spend: { calls: 60, stopped: 'credit' } }, { kind_row: 'draft', zid: '1' }],
    meet_briefs: [{ kind_row: 'run', at: iso(3), spend: { calls: 9 } }, { kind_row: 'brief' }],
  });
  assert.equal(by(s, 'drafts').state, 'behind');
  assert.equal(by(s, 'drafts').stop, 'credit');
  assert.equal(H.STOP.credit.why, 'the Claude account ran out of credit');
  assert.equal(by(s, 'briefs').state, 'ok');
  const sum = H.summarize(s);
  assert.equal(sum.text, 'Claude is out of credit', 'the newest job that asked it says how the account stands');
  assert.equal(sum.level, 'warn');
  assert.equal(sum.stop, 'credit');
  assert.equal(by(run({ fn_drafts: [{ kind_row: 'run', at: iso(1), spend: { calls: 2, stopped: 'something new' } }] }), 'drafts').stop, 'access', 'a reason this page does not know is still a stop');
});

test('the account is called out of credit only while the newest job that asked Claude was turned down', () => {
  const drafts = [{ kind_row: 'run', at: iso(5), spend: { calls: 60, stopped: 'credit' } }, { kind_row: 'draft' }];
  /* the hourly scan read something afterwards: credit was added, and only the drafts still wait for their next run */
  const after = H.summarize(run({ fn_drafts: drafts, ops_run: [{ kind: 'run', at: iso(1), spend: { calls: 2 } }] }));
  assert.equal(after.stop, undefined);
  assert.equal(after.text, '1 source behind');
  /* an hour with nothing to read says nothing about the account */
  assert.equal(H.summarize(run({ fn_drafts: drafts, ops_run: [{ kind: 'run', at: iso(1), spend: { calls: 0 } }] })).text, 'Claude is out of credit');
  assert.equal(H.summarize(run({ fn_drafts: drafts }, 9)).text, 'Zoho data is 9 hours old', 'Zoho behind is still the one red state');
  assert.equal(by(run({ ops_run: [{ kind: 'run', at: iso(4) }] }), 'ops').state, 'behind', 'the hourly scan is behind after three hours');
});

test('a run written on the Claude plan is current, and the indicator still says credit is out (Dec 24, 2026)', () => {
  const onPlan = { calls: 12, plan: { why: 'credit', calls: 12, answers: 12 } };
  const s = run({ fn_drafts: [{ kind_row: 'run', at: iso(5), spend: onPlan }, { kind_row: 'draft' }], ops_run: [{ kind: 'run', at: iso(1), spend: { calls: 3, plan: { why: 'credit', calls: 3, answers: 3 } } }] });
  assert.deepEqual([by(s, 'drafts').state, by(s, 'drafts').plan, by(s, 'ops').state], ['ok', true, 'ok']);
  const sum = H.summarize(s);
  assert.deepEqual([sum.level, sum.text, sum.plan, sum.behind.length], ['warn', 'API credit is out', true, 0]);
  /* a run that used its share, or met the plan's own limit, is behind and says which */
  const cut = run({ fn_drafts: [{ kind_row: 'run', at: iso(1), spend: { ...onPlan, stopped: 'plan_cap' } }, { kind_row: 'draft' }] });
  assert.deepEqual([by(cut, 'drafts').state, by(cut, 'drafts').stop], ['behind', 'plan_cap']);
  assert.match(H.STOP.plan_cap.why, /share of the Claude plan/);
  assert.equal(H.summarize(run({ ops_run: [{ kind: 'run', at: iso(1), spend: { calls: 1, stopped: 'plan_limit' } }] })).text, 'Claude is out of credit');
  /* credit is back: the next job that asked the API says so */
  assert.equal(H.summarize(run({ fn_drafts: [{ kind_row: 'run', at: iso(5), spend: onPlan }, { kind_row: 'draft' }], ops_run: [{ kind: 'run', at: iso(1), spend: { calls: 3 } }] })).level, 'ok');
});

test('with the plan first, credit is what the hourly scan heard from the API itself, and a job stopped by the plan says so', () => {
  const first = (o = {}) => ({ calls: 9, first: true, plan: { why: 'first', calls: 9, answers: 9 }, ...o }); const ops = (o, h = 1) => [{ kind: 'run', at: iso(h), ...o }];
  const fine = H.summarize(run({ fn_drafts: [{ kind_row: 'run', at: iso(5), spend: first() }, { kind_row: 'draft' }], ops_run: ops({ spend: first(), credit: 'ok' }) })); assert.equal(fine.level, 'ok', 'written on the plan is how it is meant to be');
  const out = run({ fn_drafts: [{ kind_row: 'run', at: iso(5), spend: first() }, { kind_row: 'draft' }], ops_run: ops({ spend: first({ calls: 0, plan: undefined }), credit: 'credit' }) }); const s = H.summarize(out);
  assert.deepEqual([s.level, s.text, s.credit, s.behind.length], ['warn', 'API credit is out', 'credit', 0], 'the jobs are current; only the buttons wait'); assert.equal(H.creditOf(out).state, 'credit'); assert.equal(H.summarize(run({ ops_run: ops({ spend: first(), credit: 'limit' }) })).text, 'API is at its spend limit');
  /* the plan's own limit is not about credit */
  const full = H.summarize(run({ fn_drafts: [{ kind_row: 'run', at: iso(1), spend: first({ stopped: 'plan_limit' }) }, { kind_row: 'draft' }], ops_run: ops({ spend: first(), credit: 'ok' }, 2) })); assert.deepEqual([full.text, full.about.why], ['Claude plan at its limit', 'the Claude plan reached its own limit']);
  /* the plan could not be used, so the jobs are eating the credit meant for the buttons */
  assert.equal(H.summarize(run({ ops_run: ops({ spend: first({ off: 'token' }), credit: 'ok' }) })).text, 'Jobs are using API credit');
  /* a row from before the change does not say credit is out once the API itself has said otherwise */
  const old = [{ kind_row: 'run', at: iso(5), spend: { calls: 12, plan: { why: 'credit', calls: 12, answers: 12 } } }, { kind_row: 'draft' }]; assert.equal(H.summarize(run({ fn_drafts: old, ops_run: ops({ spend: first({ calls: 0, plan: undefined }), credit: 'ok' }) })).level, 'ok'); assert.equal(H.summarize(run({ fn_drafts: old, ops_run: ops({ spend: { calls: 0 } }) })).text, 'API credit is out');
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

test('an app whose records the build could not use is named, with how many and where; one read in full says nothing', () => {
  const app = (o) => ({ app: 'm365_mail', where: 'history', n: 200, bad: 0, newest: iso(1), ...o });
  assert.deepEqual(run({ source_apps: [app({}), app({ app: 'outlook', where: 'meetings' })] }).filter((s) => s.key.startsWith('app-')), []);
  const list = run({ source_apps: [app({ bad: 12, n: 188 }), app({ app: 'fireflies', where: 'meetings', n: 0, bad: 0, failed: true, newest: null })] });
  const mail = by(list, 'app-history-m365_mail'); const calls = by(list, 'app-meetings-fireflies');
  assert.deepEqual([mail.label, mail.state, mail.why], ['Outlook: conversations', 'behind', '12 of 200 left out: no date, or nobody named on them']);
  assert.deepEqual([calls.label, calls.state, calls.why, calls.at], ['Fireflies: meetings', 'behind', 'could not be read in this build', null]);
  assert.equal(H.summarize(list).text, '2 sources behind');
});

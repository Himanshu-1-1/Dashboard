/* Cloudflare's timer (backend/timer.js) against a fake database and a fake GitHub. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobsDue, runTimer, timerState } from '../backend/timer.js';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = join(HERE, '..', 'backend', 'schema.sql');

const fakeGitHub = (opts = {}) => {
  const seen = { checks: [], starts: [] };
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith('https://api.github.com/repos/acme/dash/actions/workflows/')) throw new Error('unexpected ' + u);
    if (opts.down) throw new Error('network');
    const wf = decodeURIComponent(u.split('/workflows/')[1].split('/')[0]);
    if (init.method === 'POST') {
      seen.starts.push({ wf, body: JSON.parse(init.body), auth: init.headers.authorization });
      return new Response(null, { status: opts.refuse ? 403 : 204 });
    }
    const since = decodeURIComponent(u.split('created=')[1]).slice(2);
    seen.checks.push({ wf, since });
    if (opts.checkFails) return new Response('{}', { status: 500 });
    const ran = (opts.ran || []).includes(wf);
    return new Response(JSON.stringify({ total_count: ran ? 1 : 0, workflow_runs: [] }), { status: 200 });
  };
  return { seen, restore: () => { globalThis.fetch = prev; } };
};

const envWith = (over = {}) => ({ DB: fakeD1(SCHEMA), REFRESH_GH_TOKEN: 'tok', REFRESH_REPO: 'acme/dash', ...over });

test('jobsDue: each job on its own minute, the twice- and once-a-day jobs only in their hours', () => {
  const at = (iso) => jobsDue(iso).map((j) => j.wf);
  assert.deepEqual(at('2026-12-15T13:10:00Z'), ['timestation.yml']);
  assert.deepEqual(at('2026-12-15T13:25:00Z'), ['refresh.yml']);
  assert.deepEqual(at('2026-12-15T13:50:00Z'), ['ops-scan.yml']);
  assert.deepEqual(at('2026-12-15T13:45:00Z'), []);
  assert.deepEqual(at('2026-12-15T11:45:00Z'), ['meeting-briefs.yml']);
  assert.deepEqual(at('2026-12-15T00:45:00Z'), ['meeting-briefs.yml']);
  assert.deepEqual(at('2026-12-15T10:45:00Z'), ['deal-signals.yml']);
  assert.deepEqual(at('2026-12-15T13:15:00Z'), []);
});

test('starts a job when GitHub has not, and looks back over its own window', async () => {
  const g = fakeGitHub();
  try {
    const env = envWith();
    const done = await runTimer(env, Date.parse('2026-12-15T13:25:00Z'));
    assert.deepEqual(done, [{ wf: 'refresh.yml', result: 'started' }]);
    assert.equal(g.seen.checks[0].since, '2026-12-15T13:00:00.000Z');
    assert.deepEqual(g.seen.starts, [{ wf: 'refresh.yml', body: { ref: 'main' }, auth: 'Bearer tok' }]);
    const state = await timerState(env);
    assert.deepEqual(state.find((s) => s.wf === 'refresh.yml').last, { at: '2026-12-15T13:25:00.000Z', result: 'started' });
    assert.equal(state.find((s) => s.wf === 'timestation.yml').last, null);
  } finally { g.restore(); }
});

test('leaves a job alone when a run already started in the slot, and never repeats a slot', async () => {
  const g = fakeGitHub({ ran: ['timestation.yml'] });
  try {
    const env = envWith();
    assert.deepEqual(await runTimer(env, Date.parse('2026-12-15T13:10:00Z')), [{ wf: 'timestation.yml', result: 'already running or ran' }]);
    assert.equal(g.seen.starts.length, 0);
    assert.deepEqual(await runTimer(env, Date.parse('2026-12-15T13:10:20Z')), [{ wf: 'timestation.yml', result: 'already handled' }]);
    assert.equal(g.seen.checks.length, 1);
  } finally { g.restore(); }
});

test('no token: nothing is asked of GitHub; a failed check still starts the job; a refusal is recorded', async () => {
  const g = fakeGitHub({ checkFails: true });
  try {
    assert.deepEqual(await runTimer(envWith({ REFRESH_GH_TOKEN: '' }), Date.parse('2026-12-15T13:50:00Z')), [{ wf: 'ops-scan.yml', result: 'off: no GitHub token' }]);
    assert.equal(g.seen.checks.length + g.seen.starts.length, 0);
    assert.deepEqual(await runTimer(envWith(), Date.parse('2026-12-15T13:50:00Z')), [{ wf: 'ops-scan.yml', result: 'started (could not check for a run first)' }]);
  } finally { g.restore(); }
  const r = fakeGitHub({ refuse: true });
  try {
    assert.deepEqual(await runTimer(envWith(), Date.parse('2026-12-15T13:50:00Z')), [{ wf: 'ops-scan.yml', result: 'refused 403' }]);
  } finally { r.restore(); }
  const d = fakeGitHub({ down: true });
  try {
    assert.deepEqual(await runTimer(envWith(), Date.parse('2026-12-15T13:50:00Z')), [{ wf: 'ops-scan.yml', result: 'unreachable' }]);
  } finally { d.restore(); }
});

test('the Worker runs the timer on Cloudflare\'s schedule and reports it on /health', async () => {
  const g = fakeGitHub();
  try {
    const env = envWith({ ASK_ORIGINS: 'https://dash.example' });
    const pending = [];
    await worker.scheduled({ scheduledTime: Date.parse('2026-12-15T13:10:00Z'), cron: '*/5 * * * *' }, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    assert.equal(g.seen.starts[0].wf, 'timestation.yml');
    const res = await worker.fetch(new Request('https://w.example/health'), env, { waitUntil() {} });
    const body = await res.json();
    assert.equal(body.timer.find((t) => t.wf === 'timestation.yml').last.result, 'started');
    assert.equal(body.timer.length, 5);
  } finally { g.restore(); }
});

/* The team's Claude plan as the jobs' writer (scripts/claude_plan.mjs, scripts/claude_api.mjs): first, with API credit kept
   for what only it can pay for, or, with CLAUDE_FIRST=api, once credit runs out. Against a stand-in for the `claude` program
   and a fake API. No network, no real token, no real data. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerOf, makePlan, readResult } from '../scripts/claude_plan.mjs';
import { makeClaude } from '../scripts/claude_api.mjs';

const dir = mkdtempSync(join(tmpdir(), 'plan-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));
/* What `claude -p --output-format json` prints (Claude Code 2.1.352 and 2.1.357, run against a stand-in API on Dec 24, 2026). */
const RESULT = (over = {}) => ({ type: 'result', subtype: 'success', is_error: false, api_error_status: null, stop_reason: 'end_turn', result: '{"ok":true}', usage: { input_tokens: 100, cache_creation_input_tokens: 40, cache_read_input_tokens: 0, output_tokens: 20 }, modelUsage: { 'claude-sonnet-5-5': {} }, total_cost_usd: 0.0004, ...over });
const LIMIT = RESULT({ is_error: true, api_error_status: 429, stop_reason: 'stop_sequence', result: 'You\'ve hit your 5-hour limit · resets 2:46am (UTC)' });
const REFUSED = RESULT({ is_error: true, api_error_status: 401, stop_reason: 'stop_sequence', result: 'Failed to authenticate. API Error: 401 Invalid bearer token' });
let made = 0;
/* A program that writes down how it was called and answers with the given results, one a call, the last one from then on. */
const program = (results, { code = 0, ms = 0 } = {}) => {
  made += 1; const at = join(dir, `p${made}`); const log = join(dir, `p${made}.log`); writeFileSync(log, '');
  writeFileSync(at, `#!/usr/bin/env node
const fs = require('fs'); const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(${code}); }
let input = ''; process.stdin.on('data', (d) => { input += d; }); process.stdin.on('end', () => {
  const sys = args[args.indexOf('--system-prompt-file') + 1];
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ t: Date.now(), args, input, sys, system: fs.readFileSync(sys, 'utf8'), env: process.env, cwd: process.cwd(), cwdFiles: fs.readdirSync('.') }) + '\\n');
  const n = fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').length; const all = ${JSON.stringify(results)};
  const r = all[Math.min(n, all.length) - 1];
  setTimeout(() => { if (r === 'dies') process.exit(3); fs.appendFileSync(${JSON.stringify(log + '.end')}, Date.now() + '\\n'); console.log(JSON.stringify(r)); process.exit(r.is_error ? 1 : 0); }, ${ms});
});
`); chmodSync(at, 0o755);
  return { at, calls: () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
};
const SECRETS = { ANTHROPIC_API_KEY: 'sk-test', MAIL_KEY: 'private', ZOHO_REFRESH_TOKEN: 'zoho', GH_TOKEN: 'gh' };
const ENV = (p) => ({ PATH: process.env.PATH, ...SECRETS, CLAUDE_CODE_OAUTH_TOKEN: 'plan-token', CLAUDE_BIN: p.at, CLAUDE_RETRY_MS: '1', DEAL_SIGNALS_API: 'https://claude.test/v1/messages' });

test('without the token there is no plan to go on with', () => {
  assert.equal(makePlan({ env: SECRETS }), null);
  assert.equal(makePlan({ env: { CLAUDE_CODE_OAUTH_TOKEN: '  ' } }), null);
});

test('the program is a plain writer: the records on standard input, no tools, no session, and none of the job’s secrets', async () => {
  const p = program([RESULT({ result: '{"message":"Hi Dana"}' })]);
  const plan = makePlan({ env: ENV(p) });
  const a = await plan.ask({ model: 'claude-sonnet-5-5', system: [{ type: 'text', text: 'Write one note.' }], user: 'Dana asked about the harbor.', max: 9000, effort: 'medium' });
  assert.deepEqual([a.model, a.content[0].text, a.stop_reason, a.usage.input_tokens], ['claude-sonnet-5-5', '{"message":"Hi Dana"}', 'end_turn', 100]);
  const [c] = p.calls();
  assert.equal(c.input, 'Dana asked about the harbor.');
  assert.equal(c.system, 'Write one note.');
  assert.ok(!c.args.join(' ').includes('harbor') && !c.args.join(' ').includes('Write one note'), 'nothing of either on the command line');
  const after1 = (k) => c.args[c.args.indexOf(k) + 1];
  assert.deepEqual([c.args[0], after1('--model'), after1('--effort'), after1('--tools'), after1('--output-format')], ['-p', 'claude-sonnet-5-5', 'medium', '', 'json']);
  for (const flag of ['--strict-mcp-config', '--safe-mode', '--disable-slash-commands', '--no-session-persistence']) assert.ok(c.args.includes(flag), flag);
  assert.ok(!c.args.includes('--bare'), 'which would not read the plan’s token');
  for (const k of Object.keys(SECRETS)) assert.equal(c.env[k], undefined, k);
  assert.equal(c.env.CLAUDE_CODE_OAUTH_TOKEN, 'plan-token');
  assert.equal(c.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS, '9000');
  assert.ok(c.env.HOME !== process.env.HOME && c.env.HOME.includes('claude-plan-'), 'a home of its own');
  assert.deepEqual(c.cwdFiles, [], 'in an empty folder');
});

test('its errors in words the jobs act on; a stumble is tried again', async () => {
  assert.throws(() => answerOf(LIMIT), (e) => e.kind === 'limit' && /5-hour limit/.test(e.message));
  assert.throws(() => answerOf(REFUSED), (e) => e.kind === 'token');
  assert.throws(() => answerOf(RESULT({ is_error: true, api_error_status: 529, result: 'API Error: Overloaded' })), (e) => e.kind === 'busy');
  assert.equal(answerOf(RESULT({ stop_reason: 'refusal' })).stop_reason, 'refusal');
  assert.equal(answerOf(RESULT({ is_error: true, result: 'API Error: Claude\'s response exceeded the 9000 output token maximum.' })).stop_reason, 'max_tokens', 'the caller then asks with more room');
  assert.equal(readResult('nothing here'), null);
  assert.equal(readResult('{"type":"system"}'), null);
  const p = program(['dies', RESULT({ is_error: true, api_error_status: 529, result: 'API Error: Overloaded' }), RESULT({ result: 'third time' })]);
  const a = await makePlan({ env: ENV(p) }).ask({ model: 'm', system: 's', user: 'u' });
  assert.equal(a.content[0].text, 'third time'); assert.equal(p.calls().length, 3);
  const never = program(['dies']);
  await assert.rejects(makePlan({ env: ENV(never) }).ask({ model: 'm', system: 's', user: 'u' }), (e) => e.kind === 'busy');
  assert.equal(never.calls().length, 3);
  await assert.rejects(makePlan({ env: { ...ENV(p), CLAUDE_BIN: join(dir, 'not-there') } }).ask({ model: 'm', system: 's', user: 'u' }), (e) => e.kind === 'start');
  const slow = program([RESULT()], { ms: 3000 });
  await assert.rejects(makePlan({ env: ENV(slow), timeout: 150, tries: 1 }).ask({ model: 'm', system: 's', user: 'u' }), /took too long/);
});

test('a few answers at a time, never all at once', async () => {
  const p = program([RESULT()], { ms: 120 });
  const plan = makePlan({ env: ENV(p), parallel: 2 });
  await Promise.all(Array.from({ length: 6 }, (_, i) => plan.ask({ model: 'm', system: 's', user: 'u' + i })));
  const starts = p.calls().map((c) => c.t).sort((a, b) => a - b);
  const ends = readFileSync(join(dir, readdirSync(dir).find((f) => f === `p${made}.log.end`)), 'utf8').trim().split('\n').map(Number).sort((a, b) => a - b);
  for (let i = 2; i < 6; i += 1) assert.ok(starts[i] >= ends[i - 2] - 5, `the one at place ${i + 1} waited for a place`);
});

/* ---------- the jobs' own client ---------- */
const answer = (text) => ({ status: 200, json: { model: 'claude-sonnet-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 } } });
const NO_CREDIT = { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } } };
const setup = (p, replies, opts = {}) => {
  const calls = []; const logs = []; let ended = null;
  globalThis.fetch = async (url, init) => { calls.push(JSON.parse(init.body)); const r = replies[Math.min(calls.length, replies.length) - 1]; return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'content-type': 'application/json' } }); };
  const claude = makeClaude({ model: 'claude-sonnet-5-5', log: (l) => logs.push(l), onFatal: (m) => { ended = m; }, ...opts, env: { CLAUDE_FIRST: 'api', ...(opts.env || ENV(p)) } });
  return { claude, calls, logs, ended: () => ended };
};

const first = (p, replies, opts = {}) => setup(p, replies, { ...opts, env: { ...(opts.env || ENV(p)), CLAUDE_FIRST: '' } });
const SEARCH = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }];

test('the plan writes first and the API is not asked at all, however much credit there is', async () => {
  const p = program([RESULT({ result: '{"n":2}' })]); const { claude, calls, logs } = first(p, [answer('{"n":1}')], { planMax: 1 });
  for (const user of ['a', 'b', 'c']) assert.deepEqual(await claude.json({ system: 'rules', user, max: 6000, effort: 'medium' }), { n: 2 }, 'the share for a run without credit does not bind');
  assert.equal(calls.length, 0); assert.equal(claude.first, true); assert.equal(claude.stopped, null); assert.deepEqual(logs, []);
  const row = claude.row(); assert.deepEqual([row.first, row.usd, row.plan.why, row.plan.answers, row.off, row.stopped], [true, 0, 'first', 3, undefined, undefined]);
});

test('a search of the web is what credit is for: it goes to the API, and without credit it alone waits', async () => {
  const p = program([RESULT()]); const { claude, calls, logs } = first(p, [answer('found it'), NO_CREDIT]);
  assert.equal((await claude.text({ system: 's', user: 'look it up', tools: SEARCH })).text, 'found it'); assert.deepEqual(await claude.json({ system: 's', user: 'write it' }), { ok: true }); assert.equal(calls.length, 1);
  await assert.rejects(claude.text({ system: 's', user: 'look this up', tools: SEARCH }), (e) => e.fatal === true && /needs API credit/.test(e.message)); await assert.rejects(claude.text({ system: 's', user: 'and this', tools: SEARCH }), /needs API credit/);
  assert.equal(calls.length, 2, 'once turned down, it is not asked again in this run'); assert.equal(logs.length, 1); assert.match(logs[0], /ran out of credit, so nothing can be looked up on the web/);
  assert.equal(claude.stopped, null); assert.deepEqual(await claude.json({ system: 's', user: 'write on' }), { ok: true });
});

test('at the plan’s own limit the run stops, and credit is left alone', async () => {
  const p = program([RESULT(), LIMIT]); const { claude, calls, ended } = first(p, [answer('{"n":1}')]);
  await claude.json({ system: 's', user: 'a' }); await assert.rejects(claude.json({ system: 's', user: 'b' }), (e) => e.fatal === true); await assert.rejects(claude.json({ system: 's', user: 'c' }), (e) => e.fatal === true);
  assert.equal(calls.length, 0); assert.equal(claude.stopped, 'plan_limit'); assert.equal(claude.row().stopped, 'plan_limit'); assert.match(claude.stopLine(), /^::error::Stopped early: the Claude plan reached its own limit\./); assert.equal(ended(), null, 'what was written is kept');
  const none = first(program([LIMIT]), [answer('x')]); await assert.rejects(none.claude.json({ system: 's', user: 'a' })); assert.match(none.ended(), /5-hour limit/, 'a run with nothing to show ends there, and the later one tries again');
});

test('when the plan cannot be used at all, the run goes on with credit and says so', async () => {
  const p = program([REFUSED]); const { claude, calls, logs } = first(p, [answer('{"n":1}')]);
  assert.deepEqual(await claude.json({ system: 's', user: 'a' }), { n: 1 }, 'the very request the plan refused'); assert.deepEqual(await claude.json({ system: 's', user: 'b' }), { n: 1 });
  assert.equal(p.calls().length, 1, 'the plan is not asked again in this run'); assert.equal(calls.length, 2); assert.equal(claude.row().off, 'token'); assert.equal(logs.length, 1); assert.match(logs[0], /token was refused, so the rest of this run uses API credit/);
  const both = first(program([REFUSED]), [NO_CREDIT]); await assert.rejects(both.claude.json({ system: 's', user: 'a' }), (e) => e.fatal === true); assert.equal(both.claude.stopped, 'plan_token'); assert.match(both.claude.stopLine(), /API credit ran out, and the Claude plan token was refused/);
});

test('whether the account pays is asked of the API itself, in one word', async () => {
  const ask = async (r) => first(program([RESULT()]), [r]).claude.credit(); const e = (status, message, type = 'invalid_request_error') => ({ status, json: { type: 'error', error: { type, message } } });
  assert.equal(await ask(answer('H')), 'ok'); assert.equal(await ask(NO_CREDIT), 'credit'); assert.equal(await ask(e(400, 'You have reached your specified API usage limits.')), 'limit'); assert.equal(await ask(e(401, 'invalid x-api-key', 'authentication_error')), 'key'); assert.equal(await ask(e(529, 'Overloaded', 'overloaded_error')), '', 'a busy API says nothing about the account');
  const { claude, calls } = first(program([RESULT()]), [answer('H')]); await claude.credit(); assert.equal(calls[0].max_tokens, 1); assert.equal(claude.row().calls, 0);
});

test('credit runs out partway: the rest of the run is written through the plan, and the row and the log say so', async () => {
  const p = program([RESULT({ result: '{"n":2}' })]);
  const { claude, calls, logs, ended } = setup(p, [answer('{"n":1}'), NO_CREDIT]);
  assert.deepEqual(await claude.json({ system: 'rules', user: 'first', max: 6000, effort: 'medium' }), { n: 1 });
  assert.equal(claude.onPlan, null); assert.equal(claude.row().plan, undefined);
  assert.deepEqual(await claude.json({ system: 'rules', user: 'second', max: 6000, effort: 'medium' }), { n: 2 }, 'the very request that was turned down');
  assert.deepEqual(await claude.json({ system: 'rules', user: 'third', max: 6000, effort: 'medium' }), { n: 2 });
  assert.equal(calls.length, 2, 'the API is not asked again in this run');
  assert.deepEqual(p.calls().map((c) => c.input), ['second', 'third']);
  assert.equal(claude.stopped, null); assert.equal(claude.onPlan, 'credit'); assert.equal(ended(), null);
  assert.equal(logs.length, 1); assert.match(logs[0], /^::warning::The Claude account ran out of credit\. The rest of this run is written through the Claude plan, at most 80 answers\.$/);
  const row = claude.row();
  assert.deepEqual(row.plan, { why: 'credit', calls: 2, answers: 2, tokens_in: 280, tokens_out: 40 });
  assert.equal(row.tokens_in, 100, 'what the plan read is not counted as spending'); assert.equal(row.stopped, undefined);
  assert.match(claude.line(), /; 2 more answers through the Claude plan, 280 tokens read, 40 written$/);
});

test('a run’s share of the plan is limited, and the plan’s own limit or a refused token ends the calls', async () => {
  const p = program([RESULT()]);
  const { claude, ended } = setup(p, [NO_CREDIT], { planMax: 2 });
  await claude.json({ system: 's', user: 'a' }); await claude.json({ system: 's', user: 'b' });
  await assert.rejects(claude.json({ system: 's', user: 'c' }), (e) => e.fatal === true);
  assert.equal(claude.stopped, 'plan_cap'); assert.equal(p.calls().length, 2);
  assert.match(claude.stopLine(), /used its share of the Claude plan/);
  assert.equal(ended(), null, 'what was written is kept');
  const full = setup(program([RESULT(), LIMIT]), [NO_CREDIT]);
  await full.claude.json({ system: 's', user: 'a' });
  await assert.rejects(full.claude.json({ system: 's', user: 'b' }), (e) => e.fatal === true);
  assert.equal(full.claude.stopped, 'plan_limit'); assert.equal(full.claude.row().stopped, 'plan_limit');
  const bad = setup(program([REFUSED]), [NO_CREDIT]);
  await assert.rejects(bad.claude.json({ system: 's', user: 'a' }), (e) => e.fatal === true);
  assert.equal(bad.claude.stopped, 'plan_token');
  assert.match(bad.ended(), /Invalid bearer token/, 'nothing at all was answered, so the run ends there');
});

test('a run started by hand may take more of the plan, until a time', async () => {
  const p = program([RESULT()]); const more = { CLAUDE_PLAN_MAX: '3', CLAUDE_PLAN_UNTIL: '2999-01-01T00:00:00Z' };
  const one = setup(p, [NO_CREDIT], { planMax: 1, env: { ...ENV(p), ...more } });
  for (const user of ['a', 'b', 'c']) await one.claude.json({ system: 's', user });
  await assert.rejects(one.claude.json({ system: 's', user: 'd' }), (e) => e.fatal === true); assert.equal(p.calls().length, 3);
  const q = program([RESULT()]);
  const late = setup(q, [NO_CREDIT], { env: { ...ENV(q), ...more, CLAUDE_PLAN_UNTIL: '2020-01-01T00:00:00Z' } });
  await assert.rejects(late.claude.json({ system: 's', user: 'a' }), (e) => e.fatal === true);
  assert.equal(late.claude.stopped, 'plan_cap'); assert.equal(q.calls().length, 0, 'after the time nothing new is started');
});

test('being turned away for a moment is not the plan’s limit', async () => {
  const CROWD = RESULT({ is_error: true, api_error_status: 429, stop_reason: 'stop_sequence', result: 'API Error: 429 Too many requests' });
  const p = program([CROWD, RESULT()]); const { claude } = setup(p, [NO_CREDIT]);
  assert.deepEqual(await claude.json({ system: 's', user: 'a' }), { ok: true });
  assert.equal(claude.stopped, null); assert.equal(p.calls().length, 2);
});

test('a search of the web waits for credit, and everything else goes on; a refused key never reaches the plan', async () => {
  const p = program([RESULT()]);
  const { claude } = setup(p, [NO_CREDIT]);
  const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }];
  await assert.rejects(claude.text({ system: 's', user: 'look it up', tools }), (e) => e.fatal === true && /web/i.test(e.message));
  assert.equal(claude.stopped, null);
  assert.deepEqual(await claude.json({ system: 's', user: 'write it' }), { ok: true });
  const key = setup(program([RESULT()]), [{ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }]);
  await assert.rejects(key.claude.json({ system: 's', user: 'a' }), (e) => e.fatal === true);
  assert.equal(key.claude.stopped, 'key'); assert.equal(key.claude.onPlan, null);
});

test('nothing of it is left behind when the job ends', async () => {
  const p = program([RESULT()]);
  const { spawnSync } = await import('node:child_process');
  const script = join(dir, 'job.mjs');
  writeFileSync(script, `import { makePlan } from ${JSON.stringify(join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'claude_plan.mjs'))};\nawait makePlan().ask({ model: 'm', system: 'rules', user: 'records' });\nconsole.log('done');\n`);
  const r = spawnSync(process.execPath, [script], { env: { ...ENV(p) }, encoding: 'utf8' });
  assert.equal(r.stdout.trim(), 'done', r.stderr);
  const [c] = p.calls();
  assert.equal(existsSync(c.sys), false); assert.equal(existsSync(c.env.HOME), false);
});

test('the check says whether the token opens the plan, and never prints it', () => {
  const check = (env) => { const r = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/claude_plan.mjs', import.meta.url)), 'check'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }); return { said: r.stdout.trim(), code: r.status }; };
  assert.deepEqual(check({}), { said: 'Claude plan token: not set. The jobs use API credit, and wait when it runs out.', code: 0 });
  assert.deepEqual(check(ENV(program([RESULT({ result: 'ready' })]))), { said: 'Claude plan token: works.', code: 0 });
  assert.deepEqual(check(ENV(program([LIMIT]))), { said: 'Claude plan token: accepted, but the plan is at its limit right now.', code: 0 });
  const no = check(ENV(program([REFUSED])));
  assert.match(no.said, /^Claude plan token: REFUSED\. Make a new one/); assert.equal(no.code, 1);
  assert.ok(!no.said.includes('plan-token'));
});

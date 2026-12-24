/* How the daily and hourly jobs call Claude (scripts/claude_api.mjs) and what a request costs (backend/models.js),
   against a fake API. No network, no real data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jsonIn, makeClaude } from '../scripts/claude_api.mjs';
import { cannotUse, costOf, priceOf, refusalOf, refusedWords, tokensIn, usageOf, unpaid } from '../backend/models.js';

const ENV = { ANTHROPIC_API_KEY: 'sk-test', DEAL_SIGNALS_API: 'https://claude.test/v1/messages', CLAUDE_RETRY_MS: '1' };
const answer = (text, over = {}) => ({ status: 200, json: { model: over.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 }, ...over } });
const setup = (replies, opts = {}) => {
  const calls = []; const logs = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body); calls.push({ url, headers: init.headers, body });
    const r = typeof replies === 'function' ? replies(body, calls.length) : replies[Math.min(calls.length, replies.length) - 1];
    if (r instanceof Response) return r;
    return new Response(typeof r.json === 'string' ? r.json : JSON.stringify(r.json), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers || {}) } });
  };
  const claude = makeClaude({ model: 'claude-sonnet-5-5', env: ENV, log: (l) => logs.push(l), ...opts });
  return { claude, calls, logs };
};
const err = (type, message, status) => ({ status, json: { type: 'error', error: { type, message } } });

test('every request states its effort and never tries to switch thinking off', async () => {
  const { claude, calls } = setup([answer('{"ok":true}')]);
  assert.deepEqual(await claude.json({ system: 's', user: 'u', max: 8000, effort: 'medium' }), { ok: true });
  assert.deepEqual(calls[0].body.output_config, { effort: 'medium' });
  assert.equal('thinking' in calls[0].body, false);
  assert.equal(calls[0].body.max_tokens, 8000);
  assert.equal(calls[0].headers['x-api-key'], 'sk-test');
  await claude.text({ system: 's', user: 'u' });
  assert.deepEqual(calls[1].body.output_config, { effort: 'low' }, 'low unless a job says otherwise');
});

test('an answer that ran out of room is asked for again at low effort with twice the limit', async () => {
  const { claude, calls } = setup((b) => (b.max_tokens === 4000 ? { status: 200, json: { content: [{ type: 'thinking', thinking: '' }], stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 4000 } } } : answer('{"a":1}')));
  assert.deepEqual(await claude.json({ system: 's', user: 'u', max: 4000, effort: 'medium' }), { a: 1 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.max_tokens, 8000);
  assert.deepEqual(calls[1].body.output_config, { effort: 'low' });
  assert.equal('thinking' in calls[1].body, false);
  assert.equal(claude.tally.again, 1);
  /* half an answer is not an answer: cut a second time, it is an error rather than a broken result */
  const never = setup([{ status: 200, json: { content: [{ type: 'text', text: '{"a":' }], stop_reason: 'max_tokens', usage: {} } }]);
  await assert.rejects(never.claude.json({ system: 's', user: 'u', max: 4000 }), /did not fit in 8000 tokens/);
});

test('an answer that does not parse is asked for once more; a raw line break inside a value is mended first', async () => {
  assert.deepEqual(jsonIn('Here: {"m":"Hi Dana,\n\nThanks.\tBen","n":1} done'), { m: 'Hi Dana,\n\nThanks.\tBen', n: 1 });
  assert.deepEqual(jsonIn('{"m":"a \\"quoted\\" word\nnext"}'), { m: 'a "quoted" word\nnext' });
  assert.throws(() => jsonIn('no object here'), /no JSON/);
  const { claude, calls } = setup((b, n) => answer(n === 1 ? '{"m":"she said "yes" to it"}' : '{"m":"she said yes to it"}'));
  assert.deepEqual(await claude.json({ system: 's', user: 'the request' }), { m: 'she said yes to it' });
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages[0].content, /^the request\n\nYour last answer to this could not be read as JSON/);
  assert.equal(claude.tally.reworded, 1);
  const twice = setup([answer('nothing useful')]);
  await assert.rejects(twice.claude.json({ system: 's', user: 'u' }), /no JSON/);
  assert.equal(twice.calls.length, 2, 'and only once more');
});

test('a refusal is an error of its own, named and counted, never an empty answer', async () => {
  const { claude, calls } = setup([{ status: 200, json: { content: [{ type: 'text', text: 'I started to' }], stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber', explanation: 'x' }, usage: { input_tokens: 40, output_tokens: 4 } } }]);
  await assert.rejects(claude.json({ system: 's', user: 'u' }), (e) => e.refused === true && e.category === 'cyber' && /declined to answer/.test(e.message));
  assert.equal(calls.length, 1, 'asking the same thing again would be declined again');
  assert.equal(claude.row().refused, 1);
  assert.equal(claude.row().tokens_in, 40, 'what it cost is still counted');
  assert.match(claude.line(), /1 declined by Claude/);
});

test('a model this account cannot use gives way to the fallback for the rest of the run, said once', async () => {
  const { claude, calls, logs } = setup((b) => (b.model === 'claude-opus-5-6' ? err('invalid_request_error', 'claude-opus-5-6 requires 30 days of data retention for org_01ABCDEF.', 400) : answer('{"a":1}')), { model: 'claude-opus-5-6', fallback: 'claude-sonnet-5-5' });
  await claude.json({ system: 's', user: 'u' }); await claude.json({ system: 's', user: 'u' });
  assert.deepEqual(calls.map((c) => c.body.model), ['claude-opus-5-6', 'claude-sonnet-5-5', 'claude-sonnet-5-5']);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^::warning::This account cannot use claude-opus-5-6/);
  assert.ok(!/org_01ABCDEF/.test(logs[0]), 'the log is public: no account id in it');
  assert.deepEqual(claude.row().fell, { from: 'claude-opus-5-6', to: 'claude-sonnet-5-5' });
  assert.equal(claude.model, 'claude-sonnet-5-5');
});

test('busy is retried, a key problem ends the run, and a model with no effort field is asked the plain way', async () => {
  const busy = setup([err('overloaded_error', 'Overloaded', 529), err('rate_limit_error', 'slow down', 429), answer('{"a":1}')]);
  assert.deepEqual(await busy.claude.json({ system: 's', user: 'u' }), { a: 1 });
  assert.equal(busy.calls.length, 3);
  assert.equal(busy.claude.tally.calls, 1, 'one request, however often it was tried');
  const stops = [];
  const key = setup([err('authentication_error', 'invalid x-api-key', 401)], { onFatal: (m) => stops.push(m) });
  await assert.rejects(key.claude.json({ system: 's', user: 'u' }), (e) => e.fatal === true);
  assert.equal(stops.length, 1); assert.equal(key.calls.length, 1);
  const old = setup((b) => (b.output_config ? err('invalid_request_error', 'output_config: Extra inputs are not permitted', 400) : answer('{"a":1}')));
  await old.claude.json({ system: 's', user: 'u' }); await old.claude.json({ system: 's', user: 'u' });
  assert.deepEqual(old.calls.map((c) => Boolean(c.body.output_config)), [true, false, false]);
  const bad = setup([err('invalid_request_error', 'messages: something is wrong', 400)]);
  await assert.rejects(bad.claude.json({ system: 's', user: 'u' }), /400/);
  assert.equal(bad.calls.length, 1, 'a request that is wrong is not sent again');
});

test('credit that runs out partway keeps the run going to its end: nothing more is asked, and the row says why', async () => {
  const out = err('invalid_request_error', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.', 400);
  const stops = [];
  const { claude, calls } = setup((b, n) => (n <= 2 ? answer('{"a":1}') : out), { onFatal: (m) => stops.push(m) });
  await claude.json({ system: 's', user: 'u' }); await claude.json({ system: 's', user: 'u' });
  assert.equal(claude.stopped, null); assert.equal('stopped' in claude.row(), false);
  await assert.rejects(claude.json({ system: 's', user: 'u' }), (e) => e.fatal === true);
  assert.deepEqual(stops, [], 'there is work to keep, so the run is not ended from here');
  assert.equal(claude.stopped, 'credit'); assert.equal(claude.row().stopped, 'credit');
  await assert.rejects(claude.json({ system: 's', user: 'u' }), (e) => e.fatal === true && e.message === 'the Claude account ran out of credit');
  assert.equal(calls.length, 3, 'a call after that is never sent');
  assert.equal(claude.tally.calls, 3);
  assert.match(claude.stopLine(), /^::error::Stopped early: the Claude account ran out of credit\. What was done before that is kept/);
  /* a run with nothing answered yet has nothing to keep: the job ends it, as with a refused key */
  const first = setup([out], { onFatal: (m) => stops.push(m) });
  await assert.rejects(first.claude.json({ system: 's', user: 'u' }), (e) => e.fatal === true);
  assert.equal(stops.length, 1); assert.match(stops[0], /credit balance/);
  /* a refusal overtakes an answer that is still on its way: that answer is kept, and the run goes to its end */
  const race = setup((b) => (b.messages[0].content === 'paid' ? new Response(new ReadableStream({ async start(c) { await new Promise((r) => { setTimeout(r, 40); }); c.enqueue(new TextEncoder().encode(JSON.stringify(answer('{"a":2}').json))); c.close(); } }), { status: 200, headers: { 'content-type': 'application/json' } }) : out), { onFatal: (m) => stops.push(m) });
  const [kept, lost] = await Promise.allSettled([race.claude.json({ system: 's', user: 'paid' }), race.claude.json({ system: 's', user: 'not paid' })]);
  assert.deepEqual(kept.value, { a: 2 }); assert.equal(lost.reason.fatal, true);
  assert.equal(stops.length, 1); assert.equal(race.claude.stopped, 'credit');
  const both = setup([out], { onFatal: (m) => stops.push(m) });
  await Promise.allSettled([both.claude.json({ system: 's', user: 'u' }), both.claude.json({ system: 's', user: 'u' })]);
  assert.equal(stops.length, 2, 'with every request on its way refused, the last one ends the run, once');
  const limit = setup([answer('{"a":1}'), err('invalid_request_error', 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.', 400)]);
  await limit.claude.json({ system: 's', user: 'u' });
  await assert.rejects(limit.claude.json({ system: 's', user: 'u' }), (e) => e.fatal === true);
  assert.equal(limit.claude.stopped, 'limit'); assert.equal(limit.calls.length, 2, 'and it is not retried');
});

test('a long answer is streamed and put back together; a stream that breaks off is asked for again', async () => {
  const ev = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
  const whole = ev({ type: 'message_start', message: { model: 'claude-opus-5-6', usage: { input_tokens: 700, cache_read_input_tokens: 20, output_tokens: 1 } } }) + ev({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hm' } }) + ev({ type: 'ping' })
    + ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: '{"a":' } }) + ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: '"é"}' } }) + ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 90 } }) + ev({ type: 'message_stop' });
  const stream = (s) => new Response(new ReadableStream({ start(c) { const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += 37) c.enqueue(b.slice(i, i + 37)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const { claude, calls } = setup((b, n) => stream(n === 1 ? whole.slice(0, whole.length - 60) : whole), { model: 'claude-opus-5-6' });
  assert.deepEqual(await claude.json({ system: 's', user: 'u', max: 24000, effort: 'medium' }), { a: 'é' });
  assert.equal(calls.length, 2); assert.equal(calls[0].body.stream, true);
  assert.deepEqual([claude.row().tokens_in, claude.row().tokens_out], [720, 90]);
  const refused = setup([stream(ev({ type: 'message_start', message: { usage: { input_tokens: 5 } } }) + ev({ type: 'message_delta', delta: { stop_reason: 'refusal', stop_details: { category: 'bio' } }, usage: { output_tokens: 0 } }) + ev({ type: 'message_stop' }))]);
  await assert.rejects(refused.claude.text({ system: 's', user: 'u', max: 24000 }), (e) => e.refused && e.category === 'bio');
});

test('each model is priced on its own, and what the cache holds is priced apart', () => {
  const u = usageOf({ input_tokens: 1000, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_5m_input_tokens: 2000, ephemeral_1h_input_tokens: 1000 }, cache_read_input_tokens: 10000, output_tokens: 500 });
  assert.equal(tokensIn(u), 14000);
  assert.equal(costOf('claude-sonnet-5-5', u), 1000 * 2 + 2000 * 2.5 + 1000 * 4 + 10000 * 0.1 + 500 * 10);
  assert.equal(costOf('claude-opus-5-6', u), 1000 * 4 + 2000 * 5 + 1000 * 8 + 10000 * 0.2 + 500 * 20);
  assert.equal(costOf('claude-opus-5-6-20261115', usageOf({ input_tokens: 10 })), 40, 'a dated copy costs what the model does');
  assert.ok(priceOf('some-new-model').out >= priceOf('claude-opus-5-6').out, 'an unknown model is never costed too low');
  assert.equal(costOf('claude-sonnet-5-5', usageOf({ server_tool_use: { web_search_requests: 3 } })), 30000);
  assert.deepEqual(usageOf(null), { in: 0, w5: 0, w1h: 0, read: 0, out: 0, searches: 0 });
});

test('what counts as a model this account cannot use, and the words for a refusal', () => {
  const e = (message, type = 'invalid_request_error') => ({ type: 'error', error: { type, message } });
  assert.equal(cannotUse(404, e('model: claude-opus-5-6', 'not_found_error')), true);
  assert.equal(cannotUse(403, e('Your organization does not have access to this model.', 'permission_error')), true);
  assert.equal(cannotUse(400, e('This model requires data retention of 30 days.')), true);
  assert.equal(cannotUse(400, e('output_config.effort is not supported on this model')), false, 'the effort field is a different fault');
  assert.equal(cannotUse(400, e('max_tokens: too large for this model')), false);
  assert.equal(cannotUse(401, e('invalid x-api-key', 'authentication_error')), false);
  assert.equal(refusalOf({ stop_reason: 'end_turn' }), null);
  assert.match(refusedWords('answer this', refusalOf({ stop_reason: 'refusal', stop_details: { category: 'reasoning_extraction' } })), /declined to answer this: its own safety rules stopped the answer \(the reason it gives: reasoning extraction\)/);
  assert.match(refusedWords('review this document', refusalOf({ stop_reason: 'refusal', stop_details: null })), /stopped the answer\. Nothing is wrong/);
});

test('out of credit and at the monthly limit are told apart, and nothing else is taken for either', () => {
  const said = (message, type = 'invalid_request_error') => unpaid({ type: 'error', error: { type, message } });
  assert.match(said('Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'), /out of API credit.*under Billing/); assert.doesNotMatch(said('Your credit balance is too low to access the Anthropic API.'), /spend limit/i);
  assert.match(said('You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'), /spend limit for this month.*under Spend limits/); assert.match(said('payment required', 'billing_error'), /under Billing/);
  for (const m of ['messages: roles must alternate', 'model: claude-x not found', 'Overloaded']) assert.equal(said(m), '', m); assert.equal(unpaid(null), '');
});

/* The deploy check knows the backend that cannot pay from the backend that is broken by these words. When they were
   reworded without it, a good deploy was marked as failed (Dec 24, 2026). */
test('the deploy check still knows the answer of an account that cannot pay', () => {
  const yml = readFileSync(new URL('../.github/workflows/backend.yml', import.meta.url), 'utf8');
  const known = new RegExp((/grep -qE '([^']+)' "\$RUNNER_TEMP\/ping\.json"/.exec(yml) || [])[1] || '^$');
  for (const m of ['Your credit balance is too low to access the Anthropic API.', 'You have reached your specified API usage limits.']) assert.match(unpaid({ error: { message: m } }), known, m);
  assert.doesNotMatch('The Claude API key was refused. Tell Hemang.', known); assert.doesNotMatch('Claude is busy right now. Try again in a minute.', known);
});

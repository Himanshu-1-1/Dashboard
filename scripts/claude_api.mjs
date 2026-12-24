// One way for every job in GitHub Actions to call Claude (Dec 23, 2026; until then six scripts each had their own copy).
// Node standard library only (Node 20+ for fetch).
//
//   const claude = makeClaude({ model, fallback, onFatal });
//   const answer = await claude.json({ system, user, max: 8000, effort: 'medium' });
//   console.log(claude.line());
//
// What it takes care of, so no job has to:
//   - the effort level is always sent, never left to the model's default (Claude Sonnet 5.5 defaults to high, Opus 5.6 to
//     medium), and no `thinking` field is: both models think as much as the effort allows, and Opus 5.6 refuses a request
//     that tries to switch thinking off, which is what the old retry did;
//   - an answer that ran out of room is asked for again at low effort with twice the limit, never handed back empty or
//     half written;
//   - an answer that does not parse as JSON is asked for once more with the rule restated. A raw line break inside a value
//     is mended first, since it can only be part of the text; nothing else is guessed at;
//   - a refusal (Claude's own safety rules stopped the answer) is an error of its own, counted and named, never read as an
//     empty answer;
//   - a busy or failing API is retried; a key, permission or credit problem ends the calls, since every later one would
//     fail the same way. A run with nothing answered yet ends there (`onFatal`). One that has work to show keeps it: the
//     error carries `fatal`, `claude.stopped` says why, every later call fails at once without being sent, and the job
//     writes out what it has and logs `claude.stopLine()` (on Dec 23, 2026 the credit ran out partway through the drafts
//     and everything written and paid for in that run was lost);
//   - with the CLAUDE_CODE_OAUTH_TOKEN secret the team's Claude plan writes first (scripts/claude_plan.mjs; Hemang, Dec 24,
//     2026), and API credit is kept for what only it can pay for: Ask Claude, Legal review and the other buttons on the
//     dashboard, and here a request that searches the web. When the plan is at its own limit the run stops and the rest
//     waits for the next one; credit is not touched. Only when the plan cannot be used at all (its token is refused, or
//     Claude Code does not start) does the run go on with credit, and it says so. CLAUDE_FIRST=api puts credit first again:
//     the plan then takes over once credit or the spend limit runs out, with at most `planMax` answers a run;
//   - a model this account cannot use (Opus 5.6 needs 30 days of data retention) is replaced by `fallback` for the rest of
//     the run, said once in the log and on the run row;
//   - every token is counted by model and priced. The log line carries the counts (Actions logs of a public repo are
//     public); what the run cost in dollars goes on its run row, which travels sealed.
import { addUsage, cannotUse, costOf, noUsage, refusalOf, tokensIn, usageOf } from '../backend/models.js';
import { makePlan, textIn } from './claude_plan.mjs';

const str = (v) => (v == null ? '' : String(v));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
export const textOf = (content) => (Array.isArray(content) ? content : []).filter((c) => c && c.type === 'text').map((c) => str(c.text)).join('');

/* Raw line breaks and tabs inside a JSON string, written as escapes. Everything outside strings is left alone. */
function mendBreaks(s) {
  let out = ''; let inStr = false; let esc = false;
  for (const ch of s) {
    if (!inStr) { if (ch === '"') inStr = true; out += ch; continue; }
    if (esc) { out += ch; esc = false; continue; }
    if (ch === '\\') { out += ch; esc = true; continue; }
    if (ch === '"') { inStr = false; out += ch; continue; }
    out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch === '\t' ? '\\t' : ch < ' ' ? ' ' : ch;
  }
  return out;
}
/* The JSON object in an answer: the first opening brace to the last closing one. */
export function jsonIn(text) {
  const t = str(text); const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('the model returned no JSON');
  const body = t.slice(a, b + 1);
  try { return JSON.parse(body); } catch (err) { return JSON.parse(mendBreaks(body)); }
}
const AGAIN = '\n\nYour last answer to this could not be read as JSON. Answer again with the whole JSON object and nothing else. Inside a value never use the double quote character, and write a line break as \\n.';

export class Refused extends Error {
  constructor(category) { super(`Claude declined to answer (stop reason refusal${category ? `, ${category}` : ''})`); this.refused = true; this.category = category; }
}

/* An event stream put back together: the text, how it ended and the token counts. */
async function readStream(res) {
  const out = { content: [], stop_reason: null, stop_details: null, usage: {}, model: null };
  let text = ''; let buf = ''; let done = false; let failure = '';
  const line = (l) => {
    if (!l.startsWith('data:')) return;
    let j; try { j = JSON.parse(l.slice(5)); } catch (err) { return; }
    if (j.type === 'message_start' && j.message) { out.model = j.message.model || null; Object.assign(out.usage, j.message.usage); }
    else if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') text += str(j.delta.text);
    else if (j.type === 'message_delta') {
      if (j.delta && j.delta.stop_reason) out.stop_reason = j.delta.stop_reason;
      out.stop_details = (j.delta && j.delta.stop_details) || j.stop_details || out.stop_details;
      for (const [k, v] of Object.entries(j.usage || {})) if (v != null) out.usage[k] = v;
    } else if (j.type === 'message_stop') done = true;
    else if (j.type === 'error') failure = str(j.error && (j.error.type || j.error.message)) || 'error';
  };
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
  }
  if (buf) line(buf);
  if (!done) throw new Error(failure ? `the answer broke off (${failure})` : 'the answer broke off before its end');
  out.content = [{ type: 'text', text }];
  return out;
}

/* Why the account turned a request down, in one word for the run row. */
const stopOf = (msg) => (/credit balance|billing/i.test(msg) ? 'credit' : /usage limit/i.test(msg) ? 'limit' : /api[ -]key|\b401\b/i.test(msg) ? 'key' : 'access');
const STOPPED = { credit: 'the Claude account ran out of credit', limit: 'the Claude account reached its spend limit', key: 'the Claude API key was refused', access: 'the Claude account refused the request',
  plan_limit: 'API credit ran out, and then the Claude plan reached its own limit', plan_cap: 'API credit ran out, and this run used its share of the Claude plan', plan_token: 'API credit ran out, and the Claude plan token was refused', plan_start: 'API credit ran out, and Claude Code could not be started for the plan' };
/* with the plan first, these two have nothing to do with credit */
const STOPPED_FIRST = { ...STOPPED, plan_limit: 'the Claude plan reached its own limit', plan_cap: 'this run used the share of the Claude plan it may use' };
const RUN_SHARE = 600; /* answers a run at most with the plan first: more than any job's own limit asks for on a normal day */

/* `onFatal(message)` ends a run that has nothing to show yet; without it, or later on, the error is thrown with `fatal` set. */
export function makeClaude({ model, fallback = null, onFatal = null, env = process.env, api = null, log = console.log, planMax = 80, plan = makePlan({ env }) } = {}) {
  const key = env.ANTHROPIC_API_KEY || '';
  const url = api || env.DEAL_SIGNALS_API || 'https://api.anthropic.com/v1/messages';
  const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', ...(env.ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': env.ANTHROPIC_WORKSPACE_ID } : {}) };
  const tally = { calls: 0, again: 0, reworded: 0, refused: 0, fell: null };
  const spent = new Map(); /* model -> usage */
  const plain = new Set(); /* models that do not take the effort field */
  const wait = Number(env.CLAUDE_RETRY_MS || 2000);
  let now = model; let stopped = null; let why = ''; let sent = 0; /* requests on their way */
  const first = Boolean(plan) && str(env.CLAUDE_FIRST).trim().toLowerCase() !== 'api'; const words = first ? STOPPED_FIRST : STOPPED;
  let onPlan = first ? 'first' : null; const planned = { calls: 0, used: noUsage(), answers: 0 }; /* what the plan was asked and gave */
  let off = ''; let broke = ''; /* why the plan could not be used after all; why the account would not pay for a web search */
  /* A run started by hand may be given more of the plan, and a time to stop at (the workflow's `until`). */
  const share = Number(env.CLAUDE_PLAN_MAX) || (first ? RUN_SHARE : planMax); const until = Date.parse(env.CLAUDE_PLAN_UNTIL || '');
  const over = (msg) => { const e = new Error(msg); e.fatal = true; return e; };
  /* A refusal comes back sooner than an answer, so a run is ended only once nothing is on its way any more: a request sent
     beside the refused one may still bring an answer worth keeping. */
  const end = () => { if (onFatal && stopped && !spent.size && !planned.answers && !sent) onFatal(why); };
  const fatal = (msg) => {
    const kind = stopOf(msg);
    if (plan && !off && (first || kind === 'credit' || kind === 'limit')) { /* with the plan first, the API is only asked for a web search */
      if (first && !broke) { broke = kind; log(`::warning::${STOPPED[kind][0].toUpperCase()}${STOPPED[kind].slice(1)}, so nothing can be looked up on the web in this run. The writing goes on through the Claude plan.`); }
      if (!onPlan) { onPlan = kind; log(`::warning::${STOPPED[kind][0].toUpperCase()}${STOPPED[kind].slice(1)}. The rest of this run is written through the Claude plan, at most ${share} answers${Number.isFinite(until) ? `, until ${new Date(until).toISOString()}` : ''}.`); }
      const e = new Error(msg); e.plan = true; throw e;
    }
    stopped = stopped || (off && (kind === 'credit' || kind === 'limit') ? 'plan_' + off : kind); why = why || msg; end(); throw over(msg);
  };
  /* The same request, answered on the plan. */
  async function viaPlan(body) {
    if (body.tools) throw over(broke && broke !== 'credit' ? `Searching the web needs the API: ${STOPPED[broke]}.` : 'Searching the web needs API credit, which ran out.');
    if (body.messages.length !== 1) throw new Error('a conversation cannot go on through the plan');
    const give = (kind, msg) => { stopped = stopped || kind; why = why || msg; throw over(words[stopped]); };
    if (stopped) throw over(words[stopped]);
    if (planned.calls >= share || Date.now() >= until) give('plan_cap', words.plan_cap); /* no `until` is NaN, which nothing reaches */
    planned.calls += 1;
    try {
      const data = await plan.ask({ model: body.model, system: textIn(body.system), user: textIn(body.messages[0].content), max: body.max_tokens, effort: (body.output_config || {}).effort });
      planned.answers += 1; addUsage(planned.used, usageOf(data.usage));
      return data;
    } catch (err) {
      if (first && (err && (err.kind === 'token' || err.kind === 'start'))) {
        if (!off) { off = err.kind; onPlan = null; log(`::warning::${err.kind === 'token' ? 'The Claude plan token was refused' : 'Claude Code could not be started for the Claude plan'}, so the rest of this run uses API credit.`); }
        const e = new Error(str(err.message)); e.back = true; throw e;
      }
      if (['limit', 'token', 'start'].includes(err && err.kind)) give('plan_' + err.kind, str(err.message));
      throw err;
    }
  }
  if (!key && !first) fatal('ANTHROPIC_API_KEY is not set.');

  /* One request, tried until it is answered. Only what a retry can fix is retried. */
  async function post(body) {
    if (stopped) throw over(words[stopped]);
    tally.calls += 1; sent += 1;
    try {
      if (!onPlan || (first && body.tools && !broke)) { try { return await tries(body); } catch (err) { if (!err.plan) throw err; } }
      try { return await viaPlan(body); } catch (err) { if (!err.back) throw err; }
      return await tries(body); /* the plan cannot be used in this run */
    } finally { sent -= 1; end(); }
  }
  async function tries(body) {
    let last = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }).catch((err) => ({ ok: false, status: 0, err }));
      if (res.ok) {
        try {
          const data = /event-stream/i.test(str(res.headers && res.headers.get('content-type'))) ? await readStream(res) : await res.json();
          const m = str(data.model) || body.model;
          if (!spent.has(m)) spent.set(m, noUsage());
          addUsage(spent.get(m), usageOf(data.usage));
          return data;
        } catch (err) { last = str(err && err.message); }
      } else {
        const detail = res.status === 0 ? str(res.err && res.err.message) : (await res.text().catch(() => '')).slice(0, 600);
        last = `${res.status || 'no answer'}: ${detail}`;
        if (cannotUse(res.status, detail)) { const e = new Error(`Anthropic API ${last}`); e.model = true; throw e; }
        if (res.status === 401 || res.status === 403 || /invalid x-api-key|api key|workspace|credit balance|usage limit|billing|permission/i.test(detail)) fatal(`Anthropic API ${last}`);
        if (!(res.status === 0 || res.status === 429 || res.status >= 500)) { const e = new Error(`Anthropic API ${last}`); e.status = res.status; e.detail = detail; throw e; }
      }
      const after = Number(res.headers && res.headers.get && res.headers.get('retry-after'));
      await sleep(Number.isFinite(after) && after > 0 && after <= 60 ? after * 1000 : wait * 2 ** attempt);
    }
    throw new Error(`Anthropic API kept failing (${last.slice(0, 160)})`);
  }

  /* The model in use, with the effort where it takes one; the fallback from the first time it is needed. A long answer is
     streamed, so the connection never sits silent for minutes; the answer is the same either way. */
  async function send({ system, messages, max, effort, tools }) {
    const body = () => ({ model: now, max_tokens: max, system, messages, ...(tools ? { tools } : {}), ...(plain.has(now) ? {} : { output_config: { effort } }), ...(max > 16000 && !tools ? { stream: true } : {}) });
    for (;;) {
      try { return await post(body()); } catch (err) {
        if (err.model && fallback && now !== fallback) {
          tally.fell = { from: now, to: fallback };
          log(`::warning::This account cannot use ${now} (${str(err.message).replace(/[0-9a-f]{8}-[0-9a-f-]{20,}|(?:org|req|wrkspc)_\w+/gi, '…').slice(0, 300)}). The rest of this run uses ${fallback}. Opus 5.6 needs 30 days of data retention, set in the Claude Console.`);
          now = fallback; continue;
        }
        if (err.model) fatal(err.message);
        if (err.status === 400 && !plain.has(now) && /effort|output_config/i.test(str(err.detail))) { plain.add(now); continue; }
        throw err;
      }
    }
  }

  /* The written answer. `messages` for a conversation, or `user` for a single request. */
  async function text({ system, user, messages, max = 6000, effort = 'low', tools }) {
    const ask = messages || [{ role: 'user', content: user }];
    let data = await send({ system, messages: ask, max, effort, tools });
    let r = refusalOf(data);
    if (!r && data.stop_reason === 'max_tokens') {
      tally.again += 1;
      data = await send({ system, messages: ask, max: max * 2, effort: 'low', tools });
      r = refusalOf(data);
      if (!r && data.stop_reason === 'max_tokens') throw new Error(`the answer did not fit in ${max * 2} tokens`);
    }
    if (r) { tally.refused += 1; throw new Refused(r.category); }
    const t = textOf(data.content);
    if (!t.trim() && data.stop_reason !== 'pause_turn') throw new Error('the answer had no text');
    return { text: t, data };
  }
  async function json(opts) {
    const first = await text(opts);
    try { return jsonIn(first.text); } catch (err) {
      tally.reworded += 1;
      const ask = opts.messages || [{ role: 'user', content: opts.user }];
      const last = ask[ask.length - 1];
      const again = typeof last.content === 'string' ? [...ask.slice(0, -1), { role: 'user', content: last.content + AGAIN }] : ask;
      return jsonIn((await text({ ...opts, messages: again })).text);
    }
  }

  const micro = () => [...spent].reduce((s, [m, u]) => s + costOf(m, u), 0);
  const total = () => [...spent.values()].reduce((s, u) => addUsage(s, u), noUsage());
  return {
    text, json, tally,
    get model() { return now; },
    /* null, or why the calls ended before the work did: credit, limit, key or access */
    get stopped() { return stopped; },
    /* is the plan asked first */
    first,
    /* Does the account still pay? One word asked of the API itself, for Data health and the buttons that need it: 'ok',
       'credit', 'limit', 'key' or 'access', and '' when it could not be told. */
    async credit() {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ model: fallback || now, max_tokens: 1, messages: [{ role: 'user', content: 'Hi' }] }) }).catch(() => null);
      if (!res) return '';
      if (res.ok) return 'ok';
      const detail = `${res.status}: ${(await res.text().catch(() => '')).slice(0, 600)}`;
      return res.status === 401 || res.status === 403 || /credit balance|usage limit|billing/i.test(detail) ? stopOf(detail) : '';
    },
    stopLine: () => `::error::Stopped early: ${words[stopped]}. What was done before that is kept; the rest waits for the next run.`,
    /* null, or why the plan is answering: first, credit or limit */
    get onPlan() { return onPlan; },
    /* for the run row: what was used and what it cost, in dollars at list price */
    row() {
      const u = total();
      return { calls: tally.calls, asked_again: tally.again + tally.reworded, refused: tally.refused, tokens_in: tokensIn(u), tokens_out: u.out, usd: Math.round(micro() / 1e4) / 100, ...(tally.fell ? { fell: tally.fell } : {}), ...(planned.calls ? { plan: { why: onPlan, calls: planned.calls, answers: planned.answers, tokens_in: tokensIn(planned.used), tokens_out: planned.used.out } } : {}), ...(first ? { first: true } : {}), ...(off ? { off } : {}), ...(stopped ? { stopped } : {}) };
    },
    line() {
      const u = total(); const k = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1000 ? `${Math.round(x / 1000)}k` : String(x));
      const extra = [tally.again && `${tally.again} asked again after running out of room`, tally.reworded && `${tally.reworded} asked again because the answer did not parse`, tally.refused && `${tally.refused} declined by Claude`].filter(Boolean);
      return `${tally.calls} model calls${extra.length ? ` (${extra.join(', ')})` : ''}, ${k(tokensIn(u))} tokens read, ${k(u.out)} written (${[...spent.keys()].join(', ') || now})${planned.calls ? `; ${planned.answers} more ${planned.answers === 1 ? 'answer' : 'answers'} through the Claude plan, ${k(tokensIn(planned.used))} tokens read, ${k(planned.used.out)} written` : ''}`;
    },
  };
}

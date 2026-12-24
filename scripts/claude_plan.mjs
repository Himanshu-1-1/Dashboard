// Claude Code on the team's own Claude plan, for the jobs when API credit runs out (Hemang, Dec 24, 2026: "so that this
// does not like us running out of credits does not happen again"). Node standard library only.
//
// Off until the CLAUDE_CODE_OAUTH_TOKEN secret exists (made once with `claude setup-token`; it lasts a year). With it, a
// run whose API requests are turned down for credit or for the spend limit goes on through `claude -p`, which draws on the
// plan's own limits instead (scripts/claude_api.mjs decides when; the API is always asked first).
//
// It is used as a plain writer and nothing else: no tools, no MCP servers, no settings, skills or CLAUDE.md, no session
// kept. The instructions go in a file, the records on standard input, never on a command line. The process gets a home of
// its own that is deleted at the end, and none of the job's other secrets: in `claude -p` an ANTHROPIC_API_KEY would be
// used before the plan's token, and it has no business with the rest.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve as full } from 'node:path';
import { fileURLToPath } from 'node:url';

const str = (v) => (v == null ? '' : String(v));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const PACKAGE = '@anthropic-ai/claude-code';
const PASS = ['PATH', 'LANG', 'LC_ALL', 'TZ', 'SystemRoot', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'ANTHROPIC_BASE_URL'];

/* What went wrong, in one word the caller acts on: limit and token end the use of the plan for this run, start means the
   program could not be run at all; anything else is worth another try. */
export class PlanError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }

/* The one JSON object `claude -p --output-format json` prints. */
export function readResult(stdout) {
  const t = str(stdout); const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { const j = JSON.parse(t.slice(a, b + 1)); return j && j.type === 'result' ? j : null; } catch (err) { return null; }
}
/* Its answer in the shape the API gives, or the error it stands for. */
export function answerOf(j) {
  const said = str(j.result); const status = Number(j.api_error_status) || 0;
  if (j.is_error) {
    if (/hit your [^.]*limit|usage limit|limit reached/i.test(said)) throw new PlanError('limit', said.slice(0, 200));
    if (status === 429) throw new PlanError('crowded', said.slice(0, 200) || 'too many answers at once'); /* turned away for now, and not for the plan's limit */
    if (status === 401 || status === 403 || /authenticat|log ?in|oauth|credential/i.test(said)) throw new PlanError('token', said.slice(0, 200));
    if (/output token maximum/i.test(said)) return { model: '', content: [], stop_reason: 'max_tokens', usage: j.usage || {} };
    throw new PlanError('busy', said.slice(0, 200) || 'the answer did not come');
  }
  const model = Object.keys(j.modelUsage || {})[0] || '';
  return { model, content: [{ type: 'text', text: said }], stop_reason: ['refusal', 'max_tokens'].includes(j.stop_reason) ? j.stop_reason : 'end_turn', usage: j.usage || {} };
}
export const textIn = (c) => (Array.isArray(c) ? c.map((b) => str(b && (b.text != null ? b.text : b.content))).join('\n\n') : str(c));

/* Null without the token. `parallel` answers are written at a time; `timeout` is for one of them. */
export function makePlan({ env = process.env, parallel = Number(env.CLAUDE_PLAN_PARALLEL) || 4, timeout = 600000, tries = 3 } = {}) {
  const token = str(env.CLAUDE_CODE_OAUTH_TOKEN).trim();
  if (!token) return null;
  const wait = Number(env.CLAUDE_RETRY_MS || 2000);
  let home = null; let ready = null; const files = new Map(); const line = []; let busy = 0;
  const room = () => {
    if (!home) { home = mkdtempSync(join(tmpdir(), 'claude-plan-')); mkdirSync(join(home, 'work')); process.on('exit', () => { try { rmSync(home, { recursive: true, force: true }); } catch (err) { /* the machine goes away with it */ } }); }
    return home;
  };
  const child = (more = {}) => Object.assign(Object.fromEntries(PASS.filter((k) => env[k]).map((k) => [k, env[k]])), { HOME: room(), USERPROFILE: room(), TMPDIR: room(), DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, more);
  const run = (cmd, args, { input = '', cwd, vars, limit }) => new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: vars, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; let err = ''; let over = false;
    const clock = setTimeout(() => { over = true; p.kill('SIGKILL'); }, limit);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(clock); resolve({ code: -1, out, err: str(e && e.code) || str(e) }); });
    p.on('close', (code) => { clearTimeout(clock); resolve({ code: over ? -2 : code, out, err }); });
    p.stdin.on('error', () => { /* it ended before it had read everything; the exit code says why */ });
    p.stdin.end(input);
  });
  /* The program itself: the one named or already on the machine, else installed once beside the job's other files, where
     the next step of the same run finds it. */
  const program = () => {
    if (!ready) ready = (async () => {
      const named = str(env.CLAUDE_BIN).trim(); const works = async (bin) => (await run(bin, ['--version'], { cwd: room(), vars: child(), limit: 30000 })).code === 0;
      for (const bin of named ? [named] : ['claude']) if (await works(bin)) return bin;
      if (named) throw new PlanError('start', 'Claude Code could not be started');
      const at = join(env.RUNNER_TEMP || room(), 'claude-code'); const bin = join(at, 'node_modules', '.bin', 'claude');
      if (!existsSync(bin)) { mkdirSync(at, { recursive: true }); await run('npm', ['install', '--prefix', at, '--no-audit', '--no-fund', '--loglevel=error', `${PACKAGE}@${str(env.CLAUDE_CODE_VERSION).trim() || 'stable'}`], { cwd: room(), vars: child(), limit: 240000 }); }
      if (!existsSync(bin) || !(await works(bin))) throw new PlanError('start', 'Claude Code could not be installed');
      return bin;
    })();
    return ready;
  };
  const instructions = (system) => {
    const k = createHash('sha256').update(system).digest('hex').slice(0, 16);
    if (!files.has(k)) { const f = join(room(), `${k}.txt`); writeFileSync(f, system, { mode: 0o600 }); files.set(k, f); }
    return files.get(k);
  };
  async function one({ model, system, user, max, effort }) {
    const bin = await program();
    const args = ['-p', '--model', model, '--effort', effort || 'low', '--system-prompt-file', instructions(textIn(system)), '--tools', '', '--strict-mcp-config', '--safe-mode', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json'];
    let last = null;
    for (let i = 0; i < tries; i += 1) {
      if (i) await sleep(wait * 2 ** (i - 1) * (last && last.kind === 'crowded' ? 8 : 1));
      const r = await run(bin, args, { input: textIn(user), cwd: join(room(), 'work'), vars: child({ CLAUDE_CODE_OAUTH_TOKEN: token, ...(max ? { CLAUDE_CODE_MAX_OUTPUT_TOKENS: str(max) } : {}) }), limit: timeout });
      const j = readResult(r.out);
      try {
        if (!j) throw new PlanError('busy', r.code === -2 ? 'the answer took too long' : `Claude Code ended with code ${r.code} and no answer`);
        return answerOf(j);
      } catch (err) { last = err; if (err.kind !== 'busy' && err.kind !== 'crowded') throw err; }
    }
    throw last;
  }
  const next = () => { while (busy < parallel && line.length) { const go = line.shift(); busy += 1; go(); } };
  return { ask: (req) => new Promise((resolve, reject) => { line.push(() => { one(req).then(resolve, reject).finally(() => { busy -= 1; next(); }); }); next(); }) };
}

/* `node scripts/claude_plan.mjs check` (.github/workflows/cf-check.yml): is the token there, and does it open the plan?
   One short question to the plan; prints the verdict and never a value. */
if (process.argv[2] === 'check' && process.argv[1] && full(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plan = makePlan({ tries: 2, timeout: 120000 });
  const WHY = { limit: 'accepted, but the plan is at its limit right now', token: 'REFUSED. Make a new one with claude setup-token', start: 'not tried: Claude Code would not start here' };
  let said = 'not set. When API credit runs out, the daily jobs wait for it';
  if (plan) {
    try { await plan.ask({ model: 'claude-sonnet-5-5', system: 'Answer in one word.', user: 'Reply with the word ready.', max: 1024, effort: 'low' }); said = 'works'; } catch (err) { said = WHY[err.kind] || 'not tried: no answer came. Run this again'; if (err.kind === 'token') process.exitCode = 1; }
  }
  console.log(`Claude plan token: ${said}.`);
}

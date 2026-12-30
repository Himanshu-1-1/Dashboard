// The jobs run in the public repository and what they do stands here (scripts/job_files.mjs). These hold the public copy
// to two promises: it says nothing of ours, and it runs every step, in order, handed exactly what the step asks for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_REPO, HEAD, JOBS_REPO, README, allPublic, jobFiles, publicJob, pushPaths, stepsOf } from '../scripts/job_files.mjs';
import { jobsFor, matches, run } from '../scripts/start_jobs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(ROOT, 'jobs', f), 'utf8');
const names = (t, re) => [...new Set([...t.matchAll(re)].map((m) => m[0]))].sort();
const SAMPLE = `name: Sample job

# Why it is there.
on:
  schedule:
    - cron: "5 * * * *"  # before the hour
  workflow_dispatch:
    inputs:
      part:
        description: "Only one part of it."
        type: string
  push:
    branches: [main]
    paths:
      - 'backend/**'  # the backend
      - "site/index.html"

jobs:
  first:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Say it
        id: say
        if: always()
        env:
          KEY: \${{ secrets.SOME_KEY }}  # a remark
        run: |
          # a remark in the command
          echo "one"

          if true; then
            echo "two"
          fi
      - name: One line
        run: echo three  # said once
      - run: |
          echo four
        env:
          A: b
`;

test('a step is read as YAML would read it', () => {
  const s = stepsOf(SAMPLE);
  assert.deepEqual(s.map((x) => [x.n, x.name, x.script]), [
    [1, 'Say it', '# a remark in the command\necho "one"\n\nif true; then\n  echo "two"\nfi\n'],
    [2, 'One line', 'echo three\n'],
    [3, '', 'echo four\n'],
  ]);
  assert.deepEqual(pushPaths(SAMPLE), ['backend/**', 'site/index.html']);
  assert.equal(pushPaths('on:\n  workflow_dispatch: {}\n'), null);
  assert.deepEqual(pushPaths('on:\n  push:\n    branches: [main]\n'), []);
  assert.deepEqual(pushPaths("on:\n  push:\n    paths: ['a/**', 'b.js']\n"), ['a/**', 'b.js']);
  assert.throws(() => stepsOf('      - run: >\n          folded\n'), /line 1/);
});

test('the public copy keeps when and with what, and says nothing else', () => {
  const p = publicJob('sample.yml', SAMPLE);
  assert.ok(p.startsWith(`${HEAD}\nname: sample\non:\n  schedule:\n    - cron: "5 * * * *"\n  workflow_dispatch:\n    inputs:\n      part:\n        type: string\njobs:\n`), p);
  assert.ok(p.includes('      - id: say\n        if: always()\n        env:\n          KEY: ${{ secrets.SOME_KEY }}\n        run: node "$GITHUB_WORKSPACE/scripts/job_step.mjs" sample.yml 1\n'), p);
  assert.ok(p.includes('      - run: node "$GITHUB_WORKSPACE/scripts/job_step.mjs" sample.yml 2\n      - run: node "$GITHUB_WORKSPACE/scripts/job_step.mjs" sample.yml 3\n        env:\n          A: b\n'), p);
  assert.doesNotMatch(p, /remark|Why|echo "one"|Say it|Only one part|push/);
  assert.throws(() => publicJob('x.yml', SAMPLE.replace('      - uses: actions/checkout@v4\n', '')), /has no code/);
  assert.throws(() => publicJob('x.yml', SAMPLE.replace('echo "one"', 'echo "${{ inputs.part }}"')), /in env/);
  assert.throws(() => publicJob('x.yml', SAMPLE.replace('checkout@v4\n', 'checkout@v4\n        with:\n          fetch-depth: 0\n')), /takes no settings/);
});

test('every job of ours has a public copy that runs each of its steps with the same keys and settings', () => {
  const all = allPublic(); assert.deepEqual(Object.keys(all), jobFiles()); assert.ok(jobFiles().length >= 10);
  for (const [f, p] of Object.entries(all)) {
    const s = src(f); const steps = stepsOf(s);
    assert.ok(steps.length > 0 && steps.every((x) => x.script.trim()), f);
    assert.deepEqual([...p.matchAll(/job_step\.mjs" ([\w-]+\.yml) (\d+)$/gm)].map((m) => [m[1], Number(m[2])]), steps.map((x) => [f, x.n]), `${f}: each step once, in order`);
    const yml = s.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    assert.deepEqual(names(p, /secrets\.[A-Z]\w+/g).filter((x) => x !== 'secrets.CODE_TOKEN'), names(yml, /secrets\.[A-Z]\w+/g), `${f}: the same keys`);
    assert.deepEqual(names(p, /vars\.[A-Z]\w+/g), names(yml, /vars\.[A-Z]\w+/g), `${f}: the same settings`);
    assert.equal((p.match(/^\s+(?:- )?if:/gm) || []).length, (yml.match(/^\s+(?:- )?if:\s*\S*(?:steps|always|inputs|env|\$)/gm) || []).length, `${f}: every condition`);
    assert.equal((p.match(/repository: /g) || []).length, (p.match(/^ {6}- uses: actions\/checkout@/gm) || []).length, `${f}: the code after each checkout`);
    assert.ok(p.includes(`repository: ${CODE_REPO}`) && !p.includes(`repository: ${JOBS_REPO}\n`));
    for (const x of steps) assert.equal(spawnSync('bash', ['-n'], { input: x.script }).status, 0, `${f}, ${x.name}: bash can read it`);
  }
});

test('nothing of ours stands in the public repository: no person, no client, no word of what a step does', () => {
  const all = { ...allPublic(), 'README.md': README() };
  for (const [f, p] of Object.entries(all)) {
    assert.doesNotMatch(p, /hemang|mack|shruti|himanshu|devj|box ?byte|courier|founder|b2b/i, f);
    if (f !== 'README.md') { assert.equal(p.split('\n').filter((l) => /^\s*#/.test(l)).length, 1, `${f}: one line of explanation`); assert.doesNotMatch(p, /description:|\becho "(?!BUILD_SHA)/, f); }
  }
});

test('the code laid over the public checkout cannot be added to a commit there', () => {
  const dir = mkdtempSync(join(tmpdir(), 'over-')); const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  try {
    git('init', '-q'); writeFileSync(join(dir, 'README.md'), 'public'); git('add', '-A'); git('commit', '-qm', 'x');
    const place = /name: In place\n {8}run: \|\n((?: {10}.*\n)+)/.exec(publicJob('refresh.yml', src('refresh.yml')))[1].replace(/^ {10}/gm, '');
    const code = join(dir, '.code'); mkdirSync(join(code, 'scripts'), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: code });
    writeFileSync(join(code, 'secret.js'), 'ours'); writeFileSync(join(code, 'scripts/job_files.mjs'), 'process.exit(0)');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x', '--allow-empty'], { cwd: code });
    const env = join(dir, '..', `env-${process.pid}`); writeFileSync(env, '');
    const r = spawnSync('bash', ['-e', '-c', place], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_ENV: env } });
    assert.equal(r.status, 0, r.stderr); assert.match(readFileSync(env, 'utf8'), /^BUILD_SHA=[0-9a-f]{40}\n$/); rmSync(env);
    assert.equal(readFileSync(join(dir, 'secret.js'), 'utf8'), 'ours'); assert.ok(!existsSync(code));
    git('add', '-A'); assert.equal(git('status', '--porcelain').trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a job stops when the public file is not the one written from this code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jobs-'));
  try {
    for (const d of ['scripts', 'jobs']) { mkdirSync(join(dir, d)); for (const f of readdirSync(join(ROOT, d)).filter((x) => /^(?:job_\w+\.mjs|.*\.yml|public-readme\.md)$/.test(x))) cpSync(join(ROOT, d, f), join(dir, d, f)); }
    const same = () => spawnSync(process.execPath, ['scripts/job_files.mjs', '--same', 'refresh.yml'], { cwd: dir, encoding: 'utf8' });
    assert.equal(same().status, 1, 'no public file at all');
    mkdirSync(join(dir, '.git')); execFileSync(process.execPath, ['scripts/job_files.mjs', dir], { cwd: dir });
    assert.equal(same().status, 0); assert.ok(existsSync(join(dir, 'README.md')));
    assert.equal(spawnSync(process.execPath, ['scripts/job_files.mjs', '--check', dir], { cwd: dir }).status, 0);
    const at = join(dir, '.github/workflows/refresh.yml'); writeFileSync(at, readFileSync(at, 'utf8').replace('MAIL_KEY', 'OTHER'));
    const off = same(); assert.equal(off.status, 1); assert.match(off.stdout, /::error::/);
    assert.equal(spawnSync(process.execPath, ['scripts/job_files.mjs', '--check', dir], { cwd: dir }).status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a step runs in its folder with what it was handed, passes on what it writes, and its failure is the job\'s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'step-test-'));
  try {
    mkdirSync(join(dir, 'scripts')); mkdirSync(join(dir, 'jobs')); mkdirSync(join(dir, 'in'));
    for (const f of ['job_files.mjs', 'job_step.mjs']) cpSync(join(ROOT, 'scripts', f), join(dir, 'scripts', f));
    writeFileSync(join(dir, 'jobs', 't.yml'), 'jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n      - name: One\n        run: |\n          pwd\n          echo "got $WHAT"\n          echo "x=1" >> "$GITHUB_OUTPUT"\n      - name: Two\n        run: |\n          false\n          echo "never"\n      - run: exit 7\n');
    const step = (n) => spawnSync(process.execPath, [join(dir, 'scripts/job_step.mjs'), 't.yml', String(n)], { cwd: join(dir, 'in'), encoding: 'utf8', env: { ...process.env, WHAT: 'a "quoted" $thing', GITHUB_OUTPUT: join(dir, 'out'), RUNNER_TEMP: dir } });
    const one = step(1); assert.equal(one.status, 0, one.stderr); assert.match(one.stdout, /\/in\ngot a "quoted" \$thing\n$/); assert.equal(readFileSync(join(dir, 'out'), 'utf8'), 'x=1\n');
    const two = step(2); assert.equal(two.status, 1); assert.doesNotMatch(two.stdout, /never/);
    assert.equal(step(3).status, 7); assert.equal(step(4).status, 1); assert.equal(step('x').status, 2);
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('step-')), [], 'nothing is left behind');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a push starts the site build always, and the jobs whose own files it changed', () => {
  assert.ok(matches('backend/**', 'backend/a/b.js')); assert.ok(matches('artifact/nav.*', 'artifact/nav.css')); assert.ok(!matches('artifact/nav.*', 'artifact/xnav.css')); assert.ok(!matches('site/index.html', 'site/index-html')); assert.ok(!matches('a/*', 'a/b/c'));
  const jobs = Object.fromEntries(jobFiles().map((f) => [f, pushPaths(src(f))]));
  assert.deepEqual(jobsFor(['docs/notes/demo.md'], jobs), ['refresh.yml']);
  assert.deepEqual(jobsFor(['backend/zoho.js', 'artifact/fn.js'], jobs), ['backend.yml', 'demo-guard.yml', 'refresh.yml']);
  assert.deepEqual(jobsFor(['jobs/free-demo.yml'], jobs), ['free-demo.yml', 'refresh.yml']);
  assert.equal(jobsFor(null, jobs)[0], 'backend.yml'); assert.ok(!jobsFor(null, jobs).includes('deal-signals.yml'), 'a push never starts a job that writes');
  for (const [f, paths] of Object.entries(jobs)) if (paths && paths.length) assert.ok(paths.includes(`jobs/${f}`), `${f} is started when its own file changes`);
});

test('nothing is started while the public files are behind, or without the key', async () => {
  const real = globalThis.fetch; const all = allPublic(); const asked = []; let behind = false;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); asked.push(`${init.method || 'GET'} ${u.replace('https://api.github.com/', '')}`);
    const f = /contents\/\.github\/workflows\/([\w-]+\.yml)/.exec(u);
    if (f) return new Response(behind && f[1] === 'refresh.yml' ? 'old' : all[f[1]]);
    if (u.includes('/compare/')) return Response.json({ files: [{ filename: 'backend/zoho.js' }] });
    return new Response(null, { status: 204 });
  };
  const env = { CODE_TOKEN: 'k', GH_TOKEN: 'g', BEFORE: 'a'.repeat(40), GITHUB_SHA: 'b'.repeat(40), GITHUB_REPOSITORY: CODE_REPO }; const said = [];
  try {
    assert.equal(await run(env, (m) => said.push(m)), 0);
    assert.deepEqual(asked.filter((a) => a.startsWith('POST')), ['backend.yml', 'refresh.yml'].map((f) => `POST repos/${JOBS_REPO}/actions/workflows/${f}/dispatches`));
    asked.length = 0; behind = true; assert.equal(await run(env, (m) => said.push(m)), 1); assert.equal(asked.filter((a) => a.startsWith('POST')).length, 0); assert.match(said.at(-1), /refresh\.yml.*job_files\.mjs/);
    asked.length = 0; assert.equal(await run({ ...env, CODE_TOKEN: '' }, (m) => said.push(m)), 0); assert.equal(asked.length, 0); assert.match(said.at(-1), /CODE_TOKEN/);
  } finally { globalThis.fetch = real; }
});

test('once a week every job is kept on, and one turned off by hand stays off', async () => {
  const real = globalThis.fetch; const asked = []; const said = []; const files = jobFiles(); let gone = '';
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url).replace(`https://api.github.com/repos/${JOBS_REPO}/actions/workflows`, ''); asked.push(`${init.method || 'GET'} ${u}`);
    if (u.startsWith('?')) return Response.json({ workflows: files.filter((f) => f !== gone).map((f, i) => ({ id: i + 1, path: `.github/workflows/${f}`, state: i === 0 ? 'disabled_manually' : i === 1 ? 'disabled_inactivity' : 'active' })) });
    return new Response(null, { status: 204 });
  };
  const env = { CODE_TOKEN: 'k', EVENT: 'schedule' };
  try {
    assert.equal(await run(env, (m) => said.push(m)), 0);
    assert.deepEqual(asked.filter((a) => !a.startsWith('GET')), files.slice(1).map((f, i) => `PUT /${i + 2}/enable`));
    assert.match(said[0], new RegExp(`${files[0]} is turned off by hand`)); assert.equal(said.at(-1), `${files.length - 1} of ${files.length} jobs are on.`);
    gone = files[2]; assert.equal(await run(env, (m) => said.push(m)), 1); assert.match(said.at(-2), new RegExp(`${files[2]} is not in`));
  } finally { globalThis.fetch = real; }
});

test('a test run in a public log says how many passed, and only of a failed one which', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quiet-'));
  try {
    writeFileSync(join(dir, 'a.test.mjs'), "import test from 'node:test'; import assert from 'node:assert/strict';\ntest('what we built', () => {}); test('the one that broke', () => assert.equal(1, 2));\n");
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--test', `--test-reporter=${join(ROOT, 'tests/quiet.mjs')}`, join(dir, 'a.test.mjs')], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 1); assert.match(r.stdout, /^not ok: the one that broke\nExpected values[\s\S]*1 tests pass, 1 fail\n$/); assert.doesNotMatch(r.stdout, /what we built|\.mjs/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  for (const f of jobFiles()) for (const s of stepsOf(src(f))) if (/node --test/.test(s.script)) assert.match(s.script, /--test-reporter=\.\/tests\/quiet\.mjs/, f);
});

test('the private repository runs one small workflow of its own and no job', () => {
  assert.deepEqual(readdirSync(join(ROOT, '.github', 'workflows')), ['start-jobs.yml']);
});

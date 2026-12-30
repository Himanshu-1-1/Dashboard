// The jobs run in a small public repository, because GitHub runs jobs and serves a page for free only there; the code
// they run is here, in the private one (Hemang, Dec 30, 2026). jobs/*.yml are the jobs as written, with their steps and
// the reasons for them. This writes the copy the public repository holds: when a job runs, which keys and settings each
// step is handed, and a number for the step. What a step does is read from here when it runs (scripts/job_step.mjs).
//
//   node scripts/job_files.mjs <a clone of the public repository>   write the job files into it
//   node scripts/job_files.mjs --check <the same>                   say which of them are out of step, and fail if any is
//   node scripts/job_files.mjs --same refresh.yml                   the first thing a job does: stop unless the file it
//                                                                   runs from is the one written from here
//   node scripts/job_files.mjs --steps refresh.yml                  which number is which step
//
// Reads only the YAML our own job files are written in: two spaces a level, `run: |` blocks, comments with a # after a
// space. Node standard library only.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const JOBS = join(ROOT, 'jobs');
export const CODE_REPO = 'True-Lean-Solutions/dashboard-code';
export const JOBS_REPO = 'True-Lean-Solutions/dashboard';
export const HEAD = '# Written by a program from the code. A change made here is lost.';

const depth = (l) => l.length - l.trimStart().length;
const blank = (l) => !l.trim();
const comment = (l) => /^\s*#/.test(l);
const bare = (l) => l.replace(/\s+#\s.*$/, '').trimEnd(); /* a remark at the end of a line; no value of ours holds " # " */

/* The lines under the key on lines[i]: everything deeper than it, blank lines between them included. Returns the line after. */
function under(lines, i) {
  const d = lines[i].search(/[^\s-]/); let j = i + 1; let last = i;
  while (j < lines.length && (blank(lines[j]) || depth(lines[j]) > d)) { if (!blank(lines[j])) last = j; j += 1; }
  return last + 1;
}

/* Every step that runs something, in the order they stand in the file: { n, name, script, at, end }. The script is what
   YAML would read: a block without its indent and with one line break at its end, or the rest of the line. */
export function stepsOf(text) {
  const lines = text.split('\n'); const out = []; let name = '';
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (comment(l)) continue;
    const named = /^\s*(?:- )?name:\s*(.+)$/.exec(l); if (named && /^\s{6}/.test(l)) name = bare(named[1]).replace(/^(["'])(.*)\1$/, '$2');
    if (/^\s*- (?!name:)/.test(l)) name = '';
    const run = /^(\s*)(?:- )?run:\s*(.*)$/.exec(l); if (!run) continue;
    if (run[2].trim() !== '|') {
      if (!run[2].trim() || /^[|>]/.test(run[2].trim())) throw new Error(`line ${i + 1}: write "run: |" or the command on the same line`);
      out.push({ n: out.length + 1, name, script: bare(run[2]).trim() + '\n', at: i, end: i + 1 });
      continue;
    }
    const end = under(lines, i); const body = lines.slice(i + 1, end); const d = Math.min(...body.filter((x) => !blank(x)).map(depth));
    out.push({ n: out.length + 1, name, script: body.map((x) => x.slice(d)).join('\n') + '\n', at: i, end });
    i = end - 1;
  }
  return out;
}

/* What a push to the code starts: null when it starts nothing, [] when every push does, or the paths it names. */
export function pushPaths(text) {
  const lines = text.split('\n'); const i = lines.findIndex((l) => /^ {2}push:/.test(l)); if (i < 0) return null;
  const part = lines.slice(i + 1, under(lines, i)); const p = part.findIndex((l) => /^\s+paths:/.test(l)); if (p < 0) return [];
  const inline = /paths:\s*\[(.*)\]/.exec(part[p]);
  const raw = inline ? inline[1].split(',') : part.slice(p + 1).filter((l) => /^\s*- /.test(l)).map((l) => bare(l).replace(/^\s*- /, ''));
  return raw.map((x) => x.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
}

/* The code, laid over the public repository's own files. That checkout is told to leave every file it does not know alone,
   so nothing run here can add the code to a commit by mistake; what the jobs push they commit in folders of their own. */
const CODE = (file) => [
  '      - name: The code',
  '        uses: actions/checkout@v4',
  '        with:',
  `          repository: ${CODE_REPO}`,
  '          token: ${{ secrets.CODE_TOKEN }}',
  '          path: .code',
  '          persist-credentials: false',
  '      - name: In place',
  '        run: |',
  '          echo "BUILD_SHA=$(git -C .code rev-parse HEAD)" >> "$GITHUB_ENV"',
  "          echo '*' >> .git/info/exclude",
  '          rm -rf .code/.git && cp -a .code/. . && rm -rf .code',
  `          node scripts/job_files.mjs --same ${file}`,
];

/* The public copy of one job file: no remarks, no names, no word of what a step does. */
export function publicJob(file, text) {
  const lines = text.split('\n'); const steps = new Map(stepsOf(text).map((s) => [s.at, s])); const out = [];
  let dash = false; let code = false; /* the step's first line lost its name, so the next line begins it; whether this job has the code yet */
  for (let i = 0; i < lines.length; i += 1) {
    const step = steps.get(i);
    if (blank(lines[i]) || comment(lines[i])) continue;
    if (/^ {2}push:/.test(lines[i])) { i = under(lines, i) - 1; continue; }
    if (/^ {2}[\w-]+:$/.test(bare(lines[i]))) code = false;
    let l = bare(lines[i]);
    if (/^name:/.test(l)) { out.push(`name: ${file.replace(/\.yml$/, '')}`); continue; }
    if (/^ {6}- name:\s/.test(l)) { dash = true; continue; }
    if (/^\s+description:/.test(l)) continue;
    if (dash) { l = l.replace(/^ {8}/, '      - '); dash = false; }
    if (step) {
      if (/\$\{\{/.test(step.script)) throw new Error(`${file}, step ${step.n}: hand it what it needs in env, not inside the command`);
      if (!code) throw new Error(`${file}, step ${step.n}: a job that runs a step needs "- uses: actions/checkout@v4" before it, or it has no code`);
      l = l.replace(/run:.*$/, `run: node "$GITHUB_WORKSPACE/scripts/job_step.mjs" ${file} ${step.n}`);
      i = step.end - 1;
    }
    out.push(l);
    if (/^ {6}- uses: actions\/checkout@/.test(l)) {
      if (/^ {8}\S/.test(lines.slice(i + 1).find((x) => !blank(x) && !comment(x)) || '')) throw new Error(`${file}, line ${i + 1}: the checkout takes no settings, because the code is put in place right after it`);
      code = true; out.push(...CODE(file));
    }
  }
  return [HEAD, ...out].join('\n') + '\n';
}

export const jobFiles = () => readdirSync(JOBS).filter((f) => f.endsWith('.yml')).sort();
export const allPublic = () => Object.fromEntries(jobFiles().map((f) => [f, publicJob(f, readFileSync(join(JOBS, f), 'utf8'))]));
export const README = () => readFileSync(join(JOBS, 'public-readme.md'), 'utf8');

function main(argv) {
  const [a, b] = argv;
  if (a === '--steps' && b) { for (const s of stepsOf(readFileSync(join(JOBS, b), 'utf8'))) console.log(`${String(s.n).padStart(2)}  ${s.name || s.script.split('\n')[0]}`); return 0; }
  if (a === '--same' && b) {
    const at = join(ROOT, '.github', 'workflows', b); const want = publicJob(b, readFileSync(join(JOBS, b), 'utf8'));
    if (existsSync(at) && readFileSync(at, 'utf8') === want) return 0;
    console.log(`::error::This job file is not the one the code was written for. In the code: node scripts/job_files.mjs <a clone of ${JOBS_REPO}>, then push that.`);
    return 1;
  }
  const check = a === '--check'; const to = check ? b : a;
  if (!to || !existsSync(join(to, '.git'))) { console.error(`usage: node scripts/job_files.mjs [--check] <a clone of ${JOBS_REPO}>`); return 2; }
  const files = { 'README.md': README(), ...Object.fromEntries(Object.entries(allPublic()).map(([f, t]) => [`.github/workflows/${f}`, t])) };
  let off = 0;
  for (const [f, t] of Object.entries(files)) {
    const at = join(to, f); if (existsSync(at) && readFileSync(at, 'utf8') === t) continue;
    off += 1; console.log(check ? `out of step: ${f}` : `written: ${f}`);
    if (!check) { mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, t); }
  }
  const there = existsSync(join(to, '.github/workflows')) ? readdirSync(join(to, '.github/workflows')) : [];
  for (const f of there) if (!files[`.github/workflows/${f}`]) { off += 1; console.log(`not written from here: .github/workflows/${f}`); }
  if (!off) console.log('Every job file is in step.');
  return check && off ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));

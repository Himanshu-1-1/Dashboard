// Runs in the private repository on every push to main (.github/workflows/start-jobs.yml): starts, in the public
// repository, the jobs the push calls for. A job names what it is started by in its own file, under `push: paths`
// (jobs/*.yml); one with a push and no paths, the site build, is started by every push. Nothing is started while the
// public repository's job files are not the ones written from this commit, because each of them would stop at once
// (scripts/job_files.mjs --same); that is said here instead, with what to do about it.
//
// Once a week it only makes sure they still run: GitHub turns a public repository's timed jobs off after 60 days without
// activity in it, and with the code here nobody has to push there for months.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JOBS, JOBS_REPO, allPublic, jobFiles, pushPaths } from './job_files.mjs';

const str = (v) => (v == null ? '' : String(v));

/* GitHub's path patterns, as far as ours go: ** crosses folders, * stays in one. */
export function matches(pattern, path) {
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*');
  return new RegExp(`^${re}$`).test(path);
}

/* Which jobs these changed files start; `changed` null (a first push, or a list GitHub cut short) starts every one a push can. */
export function jobsFor(changed, jobs) {
  return Object.entries(jobs).filter(([, paths]) => paths && (!paths.length || !changed || changed.some((f) => paths.some((p) => matches(p, f))))).map(([f]) => f)
    .sort((a, b) => (a === 'backend.yml' ? -1 : b === 'backend.yml' ? 1 : a < b ? -1 : 1)); /* the backend first: a site build waits for it */
}

const api = (token, path, init = {}) => fetch(`https://api.github.com/${path}`, { ...init, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'dashboard', 'x-github-api-version': '2022-11-28', ...(init.headers || {}) } });

async function changedFiles(env) {
  if (!/^[0-9a-f]{40}$/.test(str(env.BEFORE)) || /^0+$/.test(env.BEFORE)) return null;
  const res = await api(env.GH_TOKEN, `repos/${env.GITHUB_REPOSITORY}/compare/${env.BEFORE}...${env.GITHUB_SHA}`);
  if (!res.ok) return null;
  const files = (await res.json()).files || [];
  return files.length >= 300 ? null : files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean));
}

/* The public files that are not the ones written from this commit. */
async function outOfStep(token, want) {
  const off = [];
  for (const [f, text] of Object.entries(want)) {
    const res = await api(token, `repos/${JOBS_REPO}/contents/.github/workflows/${f}?ref=main`, { headers: { accept: 'application/vnd.github.raw+json' } });
    if (!res.ok || await res.text() !== text) off.push(f);
  }
  return off;
}

/* Turns every job on, which also starts the 60 days again; one that a person turned off stays off. */
async function keep(env, say) {
  const res = await api(env.CODE_TOKEN, `repos/${JOBS_REPO}/actions/workflows?per_page=100`);
  if (!res.ok) { say(`::error::The jobs could not be looked up (HTTP ${res.status}).`); return 1; }
  const list = (await res.json()).workflows || []; let bad = 0; let off = 0;
  for (const f of jobFiles()) {
    const w = list.find((x) => x.path === `.github/workflows/${f}`);
    if (!w) { bad += 1; say(`::error::${f} is not in ${JOBS_REPO}.`); continue; }
    if (w.state === 'disabled_manually') { off += 1; say(`::warning::${f} is turned off by hand, and stays off.`); continue; }
    const on = await api(env.CODE_TOKEN, `repos/${JOBS_REPO}/actions/workflows/${w.id}/enable`, { method: 'PUT' });
    if (!on.ok) { bad += 1; say(`::error::${f} could not be kept on (HTTP ${on.status}).`); }
  }
  say(`${jobFiles().length - bad - off} of ${jobFiles().length} jobs are on.`);
  return bad ? 1 : 0;
}

export async function run(env, say = console.log) {
  if (!str(env.CODE_TOKEN)) { say('::warning::CODE_TOKEN is not set here, so nothing was started. The hourly build picks the change up.'); return 0; }
  if (env.EVENT === 'schedule') return keep(env, say);
  const off = await outOfStep(env.CODE_TOKEN, allPublic());
  if (off.length) { say(`::error::The job files in ${JOBS_REPO} are not the ones this commit writes (${off.join(', ')}). Run: node scripts/job_files.mjs <a clone of it>, push that, then start this again.`); return 1; }
  const jobs = Object.fromEntries(jobFiles().map((f) => [f, pushPaths(readFileSync(join(JOBS, f), 'utf8'))]));
  let bad = 0;
  for (const f of jobsFor(await changedFiles(env), jobs)) {
    const res = await api(env.CODE_TOKEN, `repos/${JOBS_REPO}/actions/workflows/${f}/dispatches`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: 'main' }) });
    if (res.ok) say(`${f}: started`); else { bad += 1; say(`::error::${f} could not be started (HTTP ${res.status}).`); }
  }
  return bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await run(process.env);

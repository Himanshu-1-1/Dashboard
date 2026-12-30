// Runs one step of a job: `node scripts/job_step.mjs refresh.yml 3`. The public repository's job file only says which step
// comes when and what it is handed; what the step does stands in jobs/refresh.yml, here in the code (scripts/job_files.mjs
// says why, and `--steps refresh.yml` which number is which). It runs as GitHub would run it, with `bash -e`, in the folder
// the job is in, and answers with the step's own exit code.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { JOBS, stepsOf } from './job_files.mjs';

const [file, n] = process.argv.slice(2);
if (!/^[\w-]+\.yml$/.test(file || '') || !/^\d+$/.test(n || '')) { console.error('usage: node scripts/job_step.mjs <job file> <step number>'); process.exit(2); }
const step = stepsOf(readFileSync(join(JOBS, basename(file)), 'utf8'))[Number(n) - 1];
if (!step) { console.log(`::error::${file} has no step ${n}.`); process.exit(1); }
const dir = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'step-'));
const at = join(dir, 'step.sh');
writeFileSync(at, step.script, { mode: 0o600 });
const ran = spawnSync('bash', ['-e', at], { stdio: 'inherit' });
rmSync(dir, { recursive: true, force: true });
if (ran.error) { console.log(`::error::Step ${n} of ${file} could not be started: ${ran.error.message}`); process.exit(1); }
process.exit(ran.status === null ? 1 : ran.status);

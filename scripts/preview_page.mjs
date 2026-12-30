// Puts the page of the branch you are on where it can be looked at on the live data without publishing it: its markup,
// scripts and stylesheets, without remarks and names (scripts/pack_site.mjs), on the `preview` branch of the public
// repository. Until the code went private (Dec 30, 2026) a browser could read any branch of it. Needs push access there.
//
//   npm ci --prefix demo --ignore-scripts   (once)
//   node scripts/preview_page.mjs           prints the commit; CLAUDE.md, Commands, says how to look at it
//
// No job runs from that branch and no data is on it. It holds one commit, replaced each time.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOBS_REPO } from './job_files.mjs';
import { reduceFiles, reducer } from './pack_site.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const less = reducer();
const dir = mkdtempSync(join(tmpdir(), 'preview-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
try {
  for (const f of readdirSync(join(ROOT, 'artifact')).filter((x) => /\.(?:js|css)$/.test(x))) copyFileSync(join(ROOT, 'artifact', f), join(dir, f));
  reduceFiles(dir, less);
  const page = readFileSync(join(ROOT, 'site', 'index.html'), 'utf8')
    .replace(/<script>([\s\S]*?)<\/script>/g, (m, c) => `<script>${less('js')(c)}</script>`)
    .replace(/<style>([\s\S]*?)<\/style>/g, (m, c) => `<style>${less('css')(c)}</style>`)
    .replace(/<!--[\s\S]*?-->/g, '');
  writeFileSync(join(dir, 'index.html'), page);
  git('init', '-q', '-b', 'preview'); git('add', '-A');
  git('-c', 'user.name=Preview', '-c', 'user.email=preview@users.noreply.github.com', 'commit', '-q', '-m', 'A page to look at');
  git('push', '-q', '-f', `https://github.com/${JOBS_REPO}.git`, 'preview:preview');
  console.log(git('rev-parse', 'HEAD'));
} finally { rmSync(dir, { recursive: true, force: true }); }

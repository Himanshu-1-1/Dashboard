// The project record: a short CLAUDE.md that every session loads, and one notes file per area that is read when that area
// is worked on (docs/notes). These checks keep the two from drifting apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const short = read('CLAUDE.md');
const files = readdirSync(join(root, 'docs/notes')).filter((f) => f.endsWith('.md'));
const notes = new Map(files.map((f) => [f, read('docs/notes/' + f)]));
const headings = (t) => t.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());

test('CLAUDE.md stays short enough to load whole', () => {
  assert.ok(short.length < 40000, `CLAUDE.md is ${short.length} characters; move what was added to its file in docs/notes`);
});

test('the table in CLAUDE.md names every notes file, and only files that exist', () => {
  const named = [...new Set([...short.matchAll(/\]\(docs\/notes\/([^)]+)\)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(named, [...files].sort());
});

test('a heading names one entry, so "see <title>" leads to one place', () => {
  const seen = new Map(); const twice = [];
  for (const [f, t] of notes) for (const h of headings(t)) { if (seen.has(h)) twice.push(`${h} (${seen.get(h)}, ${f})`); seen.set(h, f); }
  assert.deepEqual(twice, []);
});

test('every pointer from one notes file to another finds its entry', () => {
  const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-'); /* the anchor GitHub gives a heading */
  const lost = []; let n = 0;
  for (const [f, t] of notes) {
    for (const [, title, to, at] of t.matchAll(/\[([^\]]+)\]\(([\w-]+\.md)#([^)]*)\)/g)) {
      n += 1;
      if (!notes.has(to) || !headings(notes.get(to)).includes(title) || slug(title) !== at) lost.push(`${f}: "${title}" in ${to}`);
    }
  }
  assert.ok(n > 100);
  assert.deepEqual(lost, []);
});

test('every file of the page, the jobs, the backend and the demo has a notes file that covers it', () => {
  const covered = new Set([...notes.values()].flatMap((t) => (t.split('\n').find((l) => l.startsWith('Files: ')) || '').match(/`[^`]+`/g) || []).map((x) => x.slice(1, -1)));
  const code = ['artifact', 'jobs', 'integration', 'integration/kinds', 'integration/connectors', 'scripts', 'backend', 'demo', 'free-demo', 'free-demo/page', 'free-demo/worker'].flatMap((d) => readdirSync(join(root, d), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${d}/${e.name}`))
    .filter((p) => !/package-lock\.json$|\.pyc$|\.DS_Store$/.test(p));
  assert.deepEqual(code.filter((p) => !covered.has(p)), [], 'add it to the Files line of the notes file it belongs to');
  assert.deepEqual([...covered].filter((p) => !/^(site|\.github)\//.test(p) && !code.includes(p)), [], 'named in docs/notes but no longer in the repository');
});

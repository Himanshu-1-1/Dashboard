/* The step that joins the page's files (scripts/pack_site.mjs), on a made-up page and on the real one. No esbuild here:
   taking the white space out is that program's work, and joining is this one's. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { pack, reduceFiles, scriptRun, styleOrder, wrap } from '../scripts/pack_site.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const same = (t) => t;
const PAGE = `<!doctype html>
<html><head>
<meta charset="utf-8">
<style>
/* in the page */ p { margin: 0; }
</style>
<script src="https://cdn.example/lib.js"></script>
<script src="first.js"></script>
<script>window.layer = [];</script>
</head>
<body><link rel="stylesheet" href="base.css">
<section><link rel="stylesheet" href="a.css"><b>A</b></section>
<section><link rel="stylesheet" href="b.css"><link rel="stylesheet" href="a.css"><!-- a word for whoever reads this --><b>B</b></section>
<script>layer.push('markup');</script>
<script src="one.js"></script>
<script>/* between */ layer.push('between');</script>
<script src="two.js"></script>
<link rel="stylesheet" href="last.css">
<script src="three.js"></script>
</body></html>
`;
const FILES = {
  'first.js': "(() => { layer0 = 'first'; })();", 'one.js': "(() => { 'use strict'; layer.push('one'); })();",
  'two.js': "(() => { layer.push('two'); throw new Error('two broke'); })();", 'three.js': "(function (root) { root.layer.push('three'); })(window);",
  'base.css': 'b { color: red; }', 'a.css': 'b { color: green; }', 'b.css': 'b { color: blue; }', 'last.css': 'i { color: red; }',
};
const read = (f) => { if (!(f in FILES)) throw new Error('no ' + f); return FILES[f]; };

/* The scripts of a page, run in order the way a browser does, over the files it can get. */
const open = (html, files) => {
  const seen = { late: [], wrote: '' };
  const win = { layer0: null, setTimeout: (fn) => { try { fn(); } catch (e) { seen.late.push(e.message); } }, document: { write: (t) => { seen.wrote += t; } } };
  win.window = win; const ctx = vm.createContext(win);
  const go = (text) => { for (const m of text.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) { if (/^https:/.test(m[1] || '')) continue; const code = m[1] ? files[m[1]] : m[2]; if (code == null) continue; try { vm.runInContext(code, ctx); } catch (e) { seen.late.push(e.message); } if (seen.wrote) { const t = seen.wrote; seen.wrote = ''; go(t); } } };
  go(html);
  return { layer: [...win.layer], late: seen.late, win };
};

test('one script and one stylesheet, run in the order of the page; one that fails stops none of the others', () => {
  const m = pack(PAGE, { read, js: same, css: same, backend: 'https://api.example' });
  const [js, css] = ['.js', '.css'].map((e) => Object.keys(m.files).find((f) => f.endsWith(e)));
  assert.match(js, /^app\.[0-9a-f]{12}\.js$/); assert.match(css, /^app\.[0-9a-f]{12}\.css$/);
  assert.deepEqual([m.scripts, m.styles], [4, 4]);
  const before = open(PAGE, FILES); const now = open(m.html, m.files);
  assert.deepEqual(before.layer, ['markup', 'one', 'between', 'two', 'three']);
  assert.deepEqual(now.layer, before.layer); assert.deepEqual(now.late, ['two broke'], 'and the error is still said');
  assert.equal(now.win.layer0, 'first', 'what the head loads first is in the page itself');
  /* asked for at the top, before anything else the page needs */
  const head = m.html.slice(0, m.html.indexOf('<style>'));
  for (const t of [`<link rel="preconnect" href="https://api.example" crossorigin>`, `<link rel="preload" as="script" href="${js}">`, `<link rel="preload" as="style" href="${css}">`]) assert.ok(head.includes(t), t);
  assert.equal([...m.html.matchAll(/<script src="(?!https:)/g)].length, 1);
  assert.doesNotMatch(m.html, /a word for whoever/);
  assert.match(m.html, /cdn\.example\/lib\.js/);
});

test('when the joined script does not arrive, the page loads them one by one, as before', () => {
  const m = pack(PAGE, { read, js: same, css: same });
  const old = open(m.html, FILES); /* an old copy of the page: its joined file is gone, the separate ones are there */
  assert.deepEqual(old.layer, ['markup', 'one', 'between', 'two', 'three']);
  assert.match(m.html, /href="app\.[0-9a-f]+\.css" onerror="ccStyles\(this\)"/);
  assert.match(m.html, /function ccStyles\(l\)\{\["base\.css","b\.css","a\.css","last\.css"\]/);
});

test('no remark of ours goes out: not in the page, not in the joined files, not in what stands in for them', () => {
  const less = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const m = pack(PAGE, { read, js: less, css: less });
  assert.doesNotMatch(m.html + Object.values(m.files).join('\n'), /\/\* |a word for whoever/);
  assert.deepEqual(open(m.html, FILES).layer, ['markup', 'one', 'between', 'two', 'three']);
  const dir = mkdtempSync(join(tmpdir(), 'less-'));
  try {
    for (const [f, t] of Object.entries({ 'one.js': '/* why */ go();', 'a.css': '/* why */ b { top: 0; }', 'index.html': '/* the page */', 'data.lock.json': '{"a":"/* data */"}' })) writeFileSync(join(dir, f), t);
    assert.equal(reduceFiles(dir, () => less), 2);
    const now = (f) => readFileSync(join(dir, f), 'utf8');
    assert.deepEqual([now('one.js'), now('a.css'), now('index.html'), now('data.lock.json')], ['go();\n', 'b { top: 0; }\n', '/* the page */', '{"a":"/* data */"}'], 'the page and the data are not its business');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the stylesheets keep the order that decides which rule wins, and the page keeps its shape', () => {
  assert.deepEqual(styleOrder(PAGE), ['base.css', 'b.css', 'a.css', 'last.css'], 'one named twice counts where it is named last');
  const m = pack(PAGE, { read, js: same, css: same });
  const css = Object.entries(m.files).find(([f]) => f.endsWith('.css'))[1];
  assert.equal(css, 'b { color: red; }\nb { color: blue; }\nb { color: green; }\ni { color: red; }\n');
  assert.match(m.html, /<section><link><b>A<\/b><\/section>/, 'a rule such as :first-child still counts what stood there');
  assert.match(m.html, /<section><link><link><b>B<\/b><\/section>/);
});

test('a page or a file it does not know is left alone', () => {
  assert.equal(scriptRun(PAGE.replace('<script src="two.js"></script>', '<p>words</p><script src="two.js"></script>')), null);
  assert.throws(() => pack(PAGE.replace('<script src="two.js"></script>', '<p>words</p><script src="two.js"></script>'), { read, js: same, css: same }), /not a plain run/);
  assert.throws(() => wrap('x.js', 'const shared = 1;\n(() => {})();'), /declares something at its top level/);
  assert.throws(() => pack(PAGE, { read: (f) => (f === 'b.css' ? 'b { background: url(pic.png); }' : read(f)), js: same, css: same }), /names another file/);
  assert.throws(() => pack(PAGE, { read: (f) => { if (f === 'two.js') throw new Error('gone'); return read(f); }, js: same, css: same }), /gone/);
});

test('the dashboard’s own page can be joined, with every script and stylesheet it names', () => {
  const html = readFileSync(join(ROOT, 'site', 'index.html'), 'utf8').replace(/^<script src="(?:data|boxbyte|courier|research|mail|cal|ff|linksync|p3)\.js"><\/script>\n/gm, ''); /* as the lock step leaves it */
  const m = pack(html, { read: (f) => readFileSync(join(ROOT, 'artifact', f), 'utf8'), js: same, css: same });
  const js = Object.entries(m.files).find(([f]) => f.endsWith('.js'))[1];
  new vm.Script(js);
  const own = [...html.matchAll(/<script src="([\w-]+\.js)"><\/script>/g)].map((x) => x[1]);
  assert.ok(own.length > 50); assert.ok(own.includes('fast-dates.js'));
  assert.equal([...js.matchAll(/^try\{\(function\(\)\{/gm)].length, m.scripts);
  assert.equal(m.scripts, own.length - 1 + 1, 'all but the one in the head, and the lines written between two of them');
  assert.equal([...m.html.matchAll(/<(?:script src|link rel="stylesheet" href)="(?!https:)/g)].length, 2);
  /* the four places a new script goes: the build copies each one in */
  const build = readFileSync(join(ROOT, 'jobs', 'refresh.yml'), 'utf8'); const kept = readFileSync(join(ROOT, '.gitignore'), 'utf8');
  for (const f of [...own, ...styleOrder(html)]) { assert.ok(build.includes(`artifact/${f} `), `${f} is on the cp line of refresh.yml`); assert.ok(kept.includes(`site/${f}\n`), `${f} is in .gitignore`); }
});

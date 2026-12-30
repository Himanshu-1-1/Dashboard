#!/usr/bin/env node
// Joins the page's scripts into one file and its stylesheets into another: the last step of the site build.
//
//   npm ci --prefix demo --ignore-scripts      (esbuild, the version the demo build is pinned to)
//   node scripts/pack_site.mjs site            (DASH_BACKEND_URL is optional)
//
// Why (Hemang, Dec 26, 2026: "can you take a look at how we can improve the system to be more efficient?"). The page
// asked for 104 files, again after every build, because GitHub Pages marks every file as changed each time the site goes
// out. In a tab someone is looking at they come side by side and take about half a second on his laptop. In a tab opened
// behind another one Chrome lets three through at a time, and they took ten.
//
// What it writes into the folder:
//   app.<hash>.css   every stylesheet, in the order the page names them.
//   app.<hash>.js    every script after the page's own markup, in order, the few lines written between them included.
//                    Each runs apart from the others, as it did in a file of its own: one that fails does not stop
//                    the rest, and says so in the console.
//   index.html       names the two, asks for them at the top, and has the white space and comments taken out of what is
//                    written in the page itself.
//
// The files stay in the folder one by one: a page that cannot get the joined ones (an old copy of the page just after a
// build, say) loads them instead. Anyone can open the address, and the code is private since Dec 30, 2026, so what goes
// out, joined or one by one, has lost its remarks and the names used inside it. Sources stay as they are.
//
// When joining fails, the site goes out file by file, with a warning; when esbuild is not there, as it was before this step.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const TAG = /<script src="([\w-]+\.js)"><\/script>/g;
const LINK = /<link rel="stylesheet" href="([\w-]+\.css)">/g;
const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
/* text that is safe inside a <script> of the page */
const inPage = (v) => JSON.stringify(v).replace(/<(?=\/script|script|!--)/gi, '\\u003c');

/* The scripts after the page's markup, from the first to the last, with what is written between them. Null when
   something stands between them that is neither a script nor a stylesheet, so nothing is ever lost by joining. */
export function scriptRun(html) {
  const from = html.indexOf('</head>');
  const tags = [...html.matchAll(TAG)].filter((m) => m.index > from);
  if (tags.length < 2) return null;
  const start = tags[0].index; const last = tags[tags.length - 1]; const end = last.index + last[0].length;
  const items = []; let rest = html.slice(start, end);
  while (rest) {
    let m;
    if ((m = /^\s+/.exec(rest)) || (m = /^<!--[\s\S]*?-->/.exec(rest))) { /* nothing to run */ }
    else if ((m = /^<script src="([\w-]+\.js)"><\/script>/.exec(rest))) items.push({ file: m[1] });
    else if ((m = /^<script>([\s\S]*?)<\/script>/.exec(rest))) items.push({ code: m[1] });
    else if (!(m = /^<link rel="stylesheet" href="[\w-]+\.css">/.exec(rest))) return null;
    rest = rest.slice(m[0].length);
  }
  return { start, end, items };
}

/* Stylesheets in the order that decides which rule wins. One named twice counts where it is named last: its rules
   there win over everything before them, which is what naming it twice does. */
export function styleOrder(html) {
  const all = [...html.matchAll(LINK)].map((m) => m[1]);
  return all.filter((f, i) => all.lastIndexOf(f) === i);
}

/* One script among the others: a function of its own, so `use strict` and anything it declares stay inside it. */
const TOP = /^(?:var|let|const|class|function|async function|import|export)\b/m;
export function wrap(name, code) {
  if (TOP.test(code)) throw new Error(`${name} declares something at its top level, which joining would hide from the other scripts`);
  return `try{(function(){${code}\n}).call(window)}catch(e){setTimeout(function(){throw e})}`;
}

/* The page, with its scripts and stylesheets joined. `read` gives a file's text; `js` and `css` take the white space
   out. Throws when the page is not in the shape this step knows. */
export function pack(html, { read, js, css, backend = '' }) {
  const run = scriptRun(html);
  if (!run) throw new Error('the scripts at the end of the page are not a plain run of scripts');
  const styles = styleOrder(html);
  if (!styles.length) throw new Error('the page names no stylesheet of its own');
  const cssText = styles.map((f) => {
    const text = read(f);
    if (/@import|@charset/i.test(text) || /url\(\s*["']?(?!["']?(?:#|data:))/i.test(text)) throw new Error(`${f} names another file`);
    return css(text, f);
  }).join('\n');
  const parts = run.items.map((it, i) => (it.file ? { name: it.file, code: js(read(it.file), it.file) } : { name: `the lines after ${(run.items[i - 1] || {}).file || 'the markup'}`, code: js(it.code, 'an inline script') }));
  const body = parts.map((p) => wrap(p.name, p.code)).join('\n');
  const id = hashOf(body); const cssId = hashOf(cssText);
  const code = `${body}\nwindow.CC_PACKED="${id}";\n`;
  const files = { [`app.${id}.js`]: code, [`app.${cssId}.css`]: cssText + '\n' };

  /* in place of the run: the joined file, and the same scripts one by one when it did not arrive whole */
  const apart = run.items.map((it) => (it.file ? `<script src="${it.file}"></script>` : `<script>${js(it.code, 'an inline script')}</script>`)).join('');
  let out = `${html.slice(0, run.start)}<script src="app.${id}.js"></script>\n<script>window.CC_PACKED||document.write(${inPage(apart)})</script>${html.slice(run.end)}`;

  /* The first stylesheet's place takes the joined one. Every other tag stays as an empty one, because rules such as
     :first-child count it. */
  let first = true;
  out = out.replace(LINK, () => {
    if (!first) return '<link>';
    first = false;
    return `<link rel="stylesheet" href="app.${cssId}.css" onerror="ccStyles(this)">`;
  });
  /* scripts the head loads before anything else go into the page */
  const head = out.indexOf('</head>');
  out = out.slice(0, head).replace(TAG, (m, f) => `<script>${read(f).replace(/<\/script/gi, '<\\/script')}</script>`) + out.slice(head);
  const ask = [
    ...(/^https:\/\/[\w.-]+$/.test(backend) ? [`<link rel="preconnect" href="${backend}" crossorigin>`] : []),
    `<link rel="preload" as="script" href="app.${id}.js">`,
    `<link rel="preload" as="style" href="app.${cssId}.css">`,
    `<script>function ccStyles(l){${inPage(styles)}.forEach(function(f){var n=document.createElement("link");n.rel="stylesheet";n.href=f;l.before(n)})}</script>`,
  ].join('\n');
  if (!out.includes('<meta charset="utf-8">\n')) throw new Error('the page no longer starts with its character set');
  out = out.replace('<meta charset="utf-8">\n', () => `<meta charset="utf-8">\n${ask}\n`);

  /* what is written in the page itself */
  out = out.replace(/<script>([\s\S]*?)<\/script>/g, (m, c) => `<script>${js(c, 'a script in the page')}</script>`)
    .replace(/<style>([\s\S]*?)<\/style>/g, (m, c) => `<style>${css(c, 'a style in the page')}</style>`)
    .replace(/<!--[\s\S]*?-->/g, '');
  return { html: out, files, scripts: run.items.length, styles: styles.length };
}

/* What takes the remarks, the white space and, in a script, the names used inside it out of a file. What one script shares
   with another is on `window` and keeps its name. */
export function reducer() {
  const esbuild = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', 'demo', 'package.json'))('esbuild');
  return (loader) => (text) => esbuild.transformSync(text, { loader, minifyWhitespace: true, minifyIdentifiers: loader === 'js', legalComments: 'none', charset: 'utf8' }).code.trim();
}

/* The page's own files, one by one, as they may go out. */
export function reduceFiles(dir, less) {
  const names = readdirSync(dir).filter((f) => /^[\w-]+\.(?:js|css)$/.test(f));
  for (const f of names) { const p = join(dir, f); writeFileSync(p, less(f.endsWith('.js') ? 'js' : 'css')(readFileSync(p, 'utf8')) + '\n'); }
  return names.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/pack_site.mjs <site folder>'); process.exit(1); }
  let less = null;
  try {
    less = reducer();
    const page = join(dir, 'index.html');
    const before = readFileSync(page, 'utf8');
    const read = (f) => { const p = join(dir, f); if (!existsSync(p)) throw new Error(`the page names ${f}, which is not in ${dir}`); return readFileSync(p, 'utf8'); };
    const made = pack(before, { read, js: less('js'), css: less('css'), backend: process.env.DASH_BACKEND_URL || '' });
    for (const [name, text] of Object.entries(made.files)) {
      if (name.endsWith('.js')) new Script(text, { filename: name }); /* it can be read as a whole, or it does not go out */
      writeFileSync(join(dir, name), text);
    }
    writeFileSync(page, made.html);
    console.log(`Joined ${made.scripts} scripts and ${made.styles} stylesheets: ${Object.entries(made.files).map(([n, t]) => `${n} (${Math.round(t.length / 1024)} KB)`).join(', ')}; index.html ${Math.round(before.length / 1024)} to ${Math.round(made.html.length / 1024)} KB.`);
  } catch (err) {
    console.log(`::warning::The page's files were not joined (${String((err && err.message) || err).split('\n')[0]}); the site goes out with them one by one, which is slower to open.`);
  }
  if (less) {
    try { console.log(`${reduceFiles(dir, less)} single files go out without remarks.`); } catch (err) { console.log(`::warning::The single files go out with their remarks (${String((err && err.message) || err).split('\n')[0]}).`); }
  }
}

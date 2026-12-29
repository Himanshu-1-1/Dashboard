#!/usr/bin/env node
/* Builds the free demo's page: one file made of the real dashboard's shell (its styles, menu, side list and glass, read
   from site/ and artifact/ so the demo keeps looking like the product) and the free demo's own files (free-demo/page).

     npm ci --prefix demo --ignore-scripts
     node free-demo/build.mjs <out folder> [--api https://<the free demo's backend>]

   Without --api the page talks to the address it is served from. The folder gets index.html, and _headers and robots.txt
   for Cloudflare. It fails when anything of ours is left in the page: a name, our own campaigns, or another address.
   --stand-in <file> puts a file in place of page/net.js, for a preview that has no backend behind it. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const { transformSync } = createRequire(join(REPO, 'demo', 'package.json'))('esbuild');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? '' : args.splice(i, 2)[1] || ''; };
const fail = (m) => { console.error('free demo build: ' + m); process.exit(1); };
const api = opt('--api').replace(/\/+$/, ''); const standIn = opt('--stand-in'); const extraCss = opt('--css'); const out = args[0] && resolve(args[0]);
if (!out) fail('usage: node free-demo/build.mjs <out folder> [--api https://…]');
if (api && !/^https?:\/\/[a-z0-9.:-]+$/i.test(api)) fail('--api takes an address with nothing after it.');
const read = (...p) => readFileSync(join(...p), 'utf8');
const small = (text, loader) => transformSync(text, { loader, minify: true, legalComments: 'none', charset: 'utf8' }).code.trim();
const site = { ...JSON.parse(read(HERE, 'settings.json')), api };

/* ---------------------------------------------------------------- the real dashboard's shell */
const art = (name) => read(REPO, 'artifact', name);
const blocks = [...read(REPO, 'site', 'index.html').matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
if (blocks.length < 2) fail('the dashboard no longer keeps its styles in site/index.html.');
const css = [
  ...blocks,
  ...['nav', 'rail', 'search', 'ask', 'day-list', 'myday', 'meetbrief'].map((n) => art(n + '.css').split('\n').filter((l) => !/data-src=/.test(l)).join('\n')),
  read(REPO, 'demo', 'demo.css'), art('glass.css'), read(HERE, 'page', 'fd.css'), ...(extraCss ? [readFileSync(extraCss, 'utf8')] : []),
].map((t) => small(t, 'css')).join('\n');
/* the side list keeps short names for the sections of our own tabs: none of them goes out */
const NAMES = {
  myday: { '#fd-hero': '' }, line: { '#fd-line': 'Where it is held up', '#fd-do': 'What to do', '#fd-steps': 'Step by step' }, qa: { '#fd-score': 'Score' },
  deals: { '#fd-kpi': 'At a glance', '#fd-board': 'Board' }, overview: { '#fd-wait': 'What is waiting', ...Object.fromEntries([0, 1, 2, 3, 4].map((i) => ['#fd-src-' + i, 'Each source'])) },
};
let rail = art('rail.js'); const from = rail.indexOf('const NAMES = {'); const to = rail.indexOf('\n  };', from);
if (from < 0 || to < 0) fail('artifact/rail.js no longer has NAMES.');
rail = rail.slice(0, from) + `const NAMES = ${JSON.stringify(NAMES)};` + rail.slice(to + 5);
for (const [re, by] of [[/const VIEWS = \{[^\n]*\};/, 'const VIEWS = {};'], [/const INSIDE = \[[^\n]*\];/, 'const INSIDE = [];']]) { if (!re.test(rail)) fail(`artifact/rail.js no longer has ${by.split(' ')[1]}.`); rail = rail.replace(re, by); }
const nav = art('nav.js').replace(/'Ask Claude'/g, "'Ask AI'");

/* ---------------------------------------------------------------- one page */
const mark = 'data:image/png;base64,' + readFileSync(join(HERE, 'mark.png')).toString('base64');
const page = (name) => read(HERE, 'page', name + '.js');
const scripts = [
  `window.FD_SITE = ${JSON.stringify({ ...site, mark })};`, art('brand-rules.js'), page('model'), page('world'), standIn ? readFileSync(standIn, 'utf8') : page('net'), page('logo'),
  page('ui'), page('panel'), page('after'), nav, rail, art('glass.js'), page('door'),
].map((t) => { const js = small(t, 'js'); if (/<\/script/i.test(js)) fail('a script would close its own tag.'); return js; });
const tab = (id) => `<button type="button" class="cc-tab" role="tab" id="tab-${id}" data-tab="${id}" aria-controls="${id}" hidden><i class="cc-dot"></i></button>`;
const TABS = ['myday', 'overview', 'src0', 'src1', 'src2', 'src3', 'src4', 'line', 'who', 'meets', 'calls', 'deals', 'pipeline', 'acct', 'legal', 'qa', 'cos'];
/* Only the scripts below run, and the page can reach nothing but its own backend and the two font addresses. */
const policy = [
  "default-src 'none'", 'script-src ' + scripts.map((js) => `'sha256-${createHash('sha256').update(js).digest('base64')}'`).join(' '), "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com', 'img-src data: blob:', `connect-src ${api || "'self'"}`, "base-uri 'none'", "form-action 'none'",
].join('; ');
const meta = standIn ? '<meta name="claude:search" content="A working preview of the free demo: a sales dashboard for a made-up company that changes to the way a visitor sells. Everyone in it is made up.">'
  : `<meta name="robots" content="noindex, nofollow">\n<meta name="referrer" content="no-referrer">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="description" content="A sales dashboard with a made-up company in it. Change the steps, the names and the look until it works the way you sell.">`;
const put = (html, at, by) => { if (html.split(at).length !== 2) fail(`page.html has no place for ${at}`); return html.replace(at, () => by); };
let html = read(HERE, 'page', 'page.html');
html = put(html, '<!--TITLE-->', `${site.brand}: your sales process as a dashboard`);
html = put(html, '<!--META-->', meta);
html = put(html, '<!--STYLES-->', `<style>${css}</style>`);
html = put(html, '<!--SOURCES-->', [0, 1, 2, 3, 4].map((i) => tab('src' + i)).join('\n      '));
html = put(html, '<!--PAGES-->', TABS.map((id) => `<section class="cc-page" id="${id}" role="tabpanel" aria-labelledby="tab-${id}" hidden></section>`).join('\n  '));
html = put(html, '<!--SCRIPTS-->', scripts.map((js) => `<script>${js}</script>`).join('\n'));

/* ---------------------------------------------------------------- nothing of ours may be in it */
const NOT = [/hemang/i, /shruti/i, /himanshu/i, /devj[ie]t/i, /akhani/i, /\bmack\b/i, /zoho crm/i, /workers\.dev/i, /github\.io/i, /founder network/i, /\bICP\b/, /priority 99/i, /box ?byte/i, /medical courier/i, /fireflies/i, /telegram/i, /chief of staff/i];
const seen = api ? html.split(api).join('') : html;
const bad = NOT.map((re) => re.exec(seen)).filter(Boolean).map((m) => m[0] + ': … ' + seen.slice(Math.max(0, m.index - 40), m.index + 50).replace(/\s+/g, ' '));
if (bad.length) fail('left in the page:\n' + bad.join('\n'));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
if (!standIn) {
  writeFileSync(join(out, '_headers'), "/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: frame-ancestors 'none'\n");
  writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}
console.log(`free demo: ${Math.round(html.length / 1024)} KB in ${join(out, 'index.html')}`);

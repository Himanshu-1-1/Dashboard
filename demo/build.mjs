// Builds the public demo of the Campaign Command Center into a folder: the live page and its scripts on the made-up
// data (world.js), framed by demo-pre.js, demo.js and demo.css.
//
// What leaves this build is only what a visitor's browser needs, and nothing that explains it:
//   - every script and stylesheet is minified, with its comments gone (they name real people and decisions);
//   - files are named by a hash of their content, so a file's name says nothing about what it does;
//   - scripts and stylesheets of the tabs the demo hides or locks are left out, and so is the markup of hidden tabs;
//   - no source map, no data file, nothing from site/ but the page itself.
// It cannot stop a determined reader: whatever a browser runs, its user can read. It makes copying slow work.
//
// Usage: node demo/build.mjs [outDir]   (default: demo-out). Needs esbuild: npm install --prefix demo
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { NAMES } from './names.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, 'demo-out'));
const fail = (msg) => { console.error('demo build: ' + msg); process.exit(1); };

let esbuild;
try { esbuild = await import('esbuild'); } catch (err) { fail('esbuild is not installed. Run: npm install --prefix demo'); }

const NOTICE = '(c) 2026 Akhani LLC d/b/a True Lean Solutions. All rights reserved. No license is granted to copy this page, its design or its code.';
const minJs = (code, name) => {
  try { return esbuild.transformSync(code, { loader: 'js', minify: true, legalComments: 'none', charset: 'utf8' }).code.trim(); }
  catch (err) { return fail(`could not minify ${name}: ${String(err.message || err).split('\n')[0]}`); }
};
const minCss = (code, name) => {
  try { return esbuild.transformSync(code, { loader: 'css', minify: true, legalComments: 'none', charset: 'utf8' }).code.trim(); }
  catch (err) { return fail(`could not minify ${name}: ${String(err.message || err).split('\n')[0]}`); }
};
// The page's own code names the team that built it, their documents and their systems. Each is swapped for a made-up
// one, the same way in every file, so the code still agrees with itself and with the made-up data: first names the
// rules key on, example names in a sentence, links to the team's own guides, the CRM's and the call recorder's
// addresses, the organization and record numbers, and the address of the real backend.
// The code writes these names capitalized in sentences and lower-case in its lists and patterns; both are swapped.
const recase = (found, to) => (found === found.toLowerCase() ? to.toLowerCase() : found === found.toUpperCase() ? to.toUpperCase() : to);
const scrub = (text) => {
  let t = text;
  NAMES.forEach(([from, to]) => { t = t.replace(new RegExp(`\\b${from}\\b`, 'gi'), (m) => recase(m, to)); });
  // the same names inside the code's own dataset and field names (mack_network, wi_mack, mack_old)
  t = t.replace(/(?<![A-Za-z])(mack|shruti)(?=_)|(?<=_)(mack|shruti)(?![A-Za-z])/g, (m) => (m === 'mack' ? 'marcus' : 'priya'));
  // a partner and a campaign the demo hides
  t = t.replace(/boxbyte/g, 'outreachp').replace(/Box Byte/g, 'Outreach partner').replace(/BoxByte/g, 'OutreachPartner').replace(/BOXBYTE/g, 'OUTREACHP').replace(/2026MedicalCourier/g, '2026FieldPilot').replace(/Medical Courier/g, 'Field pilot');
  return t
    .replace(/https:\/\/docs\.google\.com\/[^\s'"`\\<>)]+/g, 'https://drive.example/guide')
    .replace(/https:\/\/dash-ask\.tls-dashboard\.workers\.dev/g, 'https://api.demo.invalid')
    .replace(/crm\.zoho\.com/g, 'crm.example')
    .replace(/app\.fireflies\.ai/g, 'recorder.example')
    .replace(/org899412015/g, 'org0')
    .replace(/\b6988700\d{12}\b/g, '1000000000000000000')
    // a job title that is also the name of a placeholder company in the real CRM
    .replace(/Founder & CEO/g, 'Founder and CEO');
};
// A made-up name must be new to the code and the data, or the swap would merge two people. Priya is the one
// exception: the code already lists a teammate by that first name, and the demo shows one Priya either way.
const worldSrc = readFileSync(join(root, 'demo', 'world.js'), 'utf8');
NAMES.forEach(([, to]) => { if (to !== 'Priya' && new RegExp(`['"\\s]${to}['"\\s]`).test(worldSrc)) fail(`the made-up name ${to} is already a name in demo/world.js; pick another in demo/build.mjs.`); });
const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/* ------------------------------------------------------------------ the page */
let html = readFileSync(join(root, 'site', 'index.html'), 'utf8');

// The data files the live build writes are replaced by the made-up world, loaded after the demo's first script.
const DATA_TAGS = ['data.js', 'boxbyte.js', 'courier.js', 'research.js', 'mail.js', 'cal.js', 'ff.js', 'linksync.js', 'p3.js'];
DATA_TAGS.forEach((f, i) => {
  const tag = `<script src="${f}"></script>`;
  if (!html.includes(tag)) fail(`site/index.html no longer loads ${f}.`);
  html = html.replace(tag + '\n', i === 0 ? '<script src="demo-pre.js"></script>\n<script src="world.js"></script>\n' : '');
});
if (!html.includes('window.__DEMO_USER__')) fail('site/index.html no longer signs in the demo login (gateOrLoad).');
if (!html.includes('</body>')) fail('site/index.html has no </body>.');
html = html.replace('</body>', '<link rel="stylesheet" href="demo.css">\n<script src="demo.js"></script>\n</body>');
html = html.replace(/<title>([^<]*)<\/title>/, '<title>$1 · Demo</title>');
html = html.replace(/<meta name="robots"[^>]*>\n?/, '');
html = html.replace('<head>', '<head>\n<meta name="robots" content="noindex">');

// Tabs the demo hides or locks never run, so their scripts and stylesheets stay out of the build.
const LEFT_OUT = ['bbtrack', 'legal-read', 'legal', 'brand-rules', 'brand', 'users', 'activity', 'accounting', 'payroll-rules', 'payroll', 'invoices', 'cos', 'ops', 'roleday', 'gaps-rules', 'gaps', 'nonzoho', 'wishes', 'wishes-tab', 'agent-copy', 'priocheck'];
LEFT_OUT.forEach((name) => {
  const tag = `<script src="${name}.js"></script>`;
  if (!html.includes(tag)) fail(`site/index.html no longer loads ${name}.js; update LEFT_OUT in demo/build.mjs.`);
  html = html.replace(tag, '');
  html = html.split(`<link rel="stylesheet" href="${name}.css">`).join('');
});

// One element of the page's markup, from its opening tag to the matching close.
const elementAt = (startsWith, tag) => {
  const open = html.indexOf(startsWith);
  if (open < 0) fail(`site/index.html no longer has ${startsWith}; update demo/build.mjs.`);
  const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  re.lastIndex = open + 1;
  let depth = 1; let m;
  while ((m = re.exec(html))) { depth += m[0][1] === '/' ? -1 : 1; if (!depth) return [open, m.index + m[0].length]; }
  return fail(`site/index.html never closes ${startsWith}.`);
};
const cut = (startsWith, tag) => { const [a, b] = elementAt(startsWith, tag); html = html.slice(0, a) + html.slice(b); };
// The words inside an element go; its structure stays, for the page's scripts that draw into it.
const silence = (startsWith, tag) => {
  const [a, b] = elementAt(startsWith, tag);
  const inner = html.slice(a, b).replace(/>[^<>]*[^\s<>][^<>]*</g, '><').replace(/\s(title|placeholder|aria-label)="[^"]*"/g, ' $1=""');
  html = html.slice(0, a) + inner + html.slice(b);
};

// Hidden tabs keep their structure, for the page's scripts that draw into it, but none of their words, and an
// unnamed button, so nothing in the page's markup describes them.
const HIDDEN_TABS = ['mc', 'bb'];
// Two tabs stand in the menu, locked: their names stay, what is written in them goes.
const SILENT_TABS = ['legal', 'ws'];
SILENT_TABS.forEach((id) => silence(`<section class="cc-page" id="${id}"`, 'section'));
HIDDEN_TABS.forEach((id) => {
  silence(`<section class="cc-page" id="${id}"`, 'section');
  const btn = new RegExp(`(<button[^>]*data-tab="${id}"[^>]*>)[\\s\\S]*?(</button>)`);
  if (!btn.test(html)) fail(`site/index.html has no #${id} tab button.`);
  html = html.replace(btn, '$1$2');
});
// The page's written rules stay with the full build: what each campaign counts, how a referral is recorded (it names
// real deals as its examples), how warm paths are scored. The hidden campaign's card on the overview loses its words.
cut('<article class="cc-card" id="definitions">', 'article');
cut('<article class="cc-card" id="ref-howto">', 'article');
cut('<details class="cc-wi-how">', 'details');
silence('<article class="cc-card" id="ov-mc">', 'article');
html = html.replace(" Medical Courier's backlog is on its own tab.", '');

/* ------------------------------------------------------------------ scripts and styles, minified and renamed */
// The list beside the page keeps short names for every tab's sections: those of the tabs the demo hides or locks go.
const UNNAMED = [...HIDDEN_TABS, ...SILENT_TABS, 'gaps', 'acct', 'cos'];
const unname = (text) => {
  const t = UNNAMED.reduce((x, id) => x.replace(new RegExp(`^    ${id}: \\{[^\\n]*\\},\\n`, 'm'), ''), text);
  if (t === text || new RegExp(`^ *(${UNNAMED.join('|')}): \\{`, 'm').test(t)) fail('artifact/rail.js no longer keeps the names of a tab on one line.');
  return t;
};
const srcOf = (name) => {
  for (const dir of ['demo', 'artifact']) { const p = join(root, dir, name); if (existsSync(p)) { const text = readFileSync(p, 'utf8'); return scrub(name === 'rail.js' ? unname(text) : text); } }
  return fail(`the page loads ${name}, which is in neither demo/ nor artifact/.`);
};
const written = new Map();
const emit = (name) => {
  if (written.has(name)) return written.get(name);
  const isCss = name.endsWith('.css');
  const body = isCss ? minCss(srcOf(name), name) : minJs(srcOf(name), name);
  const file = hashOf(name + '\n' + body) + (isCss ? '.css' : '.js');
  writeFileSync(join(out, file), (isCss ? `/* ${NOTICE} */\n` : `/*! ${NOTICE} */\n`) + body + '\n');
  written.set(name, file);
  return file;
};
html = html.replace(/<script src="([^":]+\.js)"><\/script>/g, (m, name) => `<script src="${emit(name)}"></script>`);
html = html.replace(/<link rel="stylesheet" href="([^":]+\.css)">/g, (m, name) => `<link rel="stylesheet" href="${emit(name)}">`);
const leftover = html.match(/(?:src|href)="(?!https:\/\/)[^"#]+\.(?:js|css)"/g) || [];
leftover.forEach((ref) => { const f = ref.split('"')[1]; if (![...written.values()].includes(f)) fail(`the page still names ${f}.`); });

// The page's own markup and inline scripts get the same swaps as the files, once the files are named.
html = scrub(html);
let inlineJs = 0;
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (m, code) => {
  const min = minJs(code, 'an inline script');
  if (/<\/script/i.test(min)) fail('an inline script would close its own tag after minifying.');
  inlineJs += 1;
  return `<script>${min}</script>`;
});
if (inlineJs < 3) fail('site/index.html no longer carries its inline scripts where the demo expects them.');
html = html.replace(/<style>([\s\S]*?)<\/style>/g, (m, code) => `<style>${minCss(code, 'an inline style')}</style>`);
// Comments in the markup, then the notice.
html = html.replace(/<!--[\s\S]*?-->/g, '');
html = html.replace(/^<!DOCTYPE html>/i, `<!DOCTYPE html>\n<!-- ${NOTICE} -->`);
if (!html.includes(NOTICE)) fail('site/index.html does not start with <!DOCTYPE html>.');
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log(`demo build: ${written.size} scripts and stylesheets into ${out}, ${LEFT_OUT.length} left out`);

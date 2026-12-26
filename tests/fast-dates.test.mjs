/* The kept formatters (artifact/fast-dates.js) say what the browser's own date functions say, for every way the page's
   files ask, on both sides of the changes of the clock. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../artifact/fast-dates.js', import.meta.url), 'utf8');
/* one world with the file loaded and one without */
const plain = vm.createContext({}); const quick = vm.createContext({});
vm.runInContext(CODE, quick);
const ask = (ctx, name, iso, args) => vm.runInContext(`(() => { const d = new Date(${JSON.stringify(iso)}); return d.${name}(${args}); })()`, ctx);

const DAYS = ['2026-01-15T05:59:00Z', '2026-03-08T07:59:59Z', '2026-03-08T08:00:00Z', '2026-07-04T23:30:00Z', '2026-11-01T06:30:00Z', '2026-11-01T07:30:00Z', '2026-12-26T18:05:09Z', '2027-01-01T05:59:59Z', '2027-01-01T06:00:00Z', '2024-02-29T12:00:00Z'];
/* every set of options the page's own code writes out */
const used = () => {
  const out = new Set();
  const texts = [readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'), ...readdirSync(new URL('../artifact', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL('../artifact/' + f, import.meta.url), 'utf8'))];
  const zones = { CT: 'America/Chicago', TZ: 'America/Chicago', IST: 'Asia/Kolkata', tz: 'Asia/Kolkata' };
  for (const t of texts) for (const m of t.matchAll(/\.(toLocale(?:Date|Time)?String)\((\s*(?:'[\w-]+'|undefined|\[\])\s*,\s*\{[^{}]*\})\)/g)) {
    const args = m[2].replace(/timeZone: (\w+)(?=[ ,}])/g, (x, z) => `timeZone: '${zones[z] || 'America/Chicago'}'`);
    try { ask(plain, m[1], DAYS[0], args); } catch (err) { continue; } /* built from something else on the way */
    out.add(m[1] + '\n' + args);
  }
  return [...out].map((x) => x.split('\n'));
};

test('every date the page writes reads the same', () => {
  const ways = used();
  assert.ok(ways.length >= 15, `only ${ways.length} ways found: the page is written differently now`);
  let n = 0;
  for (const [name, args] of ways) for (const d of DAYS) { n += 1; assert.equal(ask(quick, name, d, args), ask(plain, name, d, args), `${name}(${args}) of ${d}`); }
  assert.ok(n > 150);
});

test('what it does not know goes to the browser’s own function, errors included', () => {
  for (const [name, args] of [['toLocaleDateString', ''], ['toLocaleString', ''], ['toLocaleTimeString', "'en-GB'"], ['toLocaleDateString', "['de-DE', 'en-US']"], ['toLocaleString', "'en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Chicago' }"], ['toLocaleDateString', "'en-US', { hour: 'numeric' }"], ['toLocaleTimeString', "'en-US', { month: 'short' }"]]) {
    for (const d of DAYS) assert.equal(ask(quick, name, d, args), ask(plain, name, d, args), `${name}(${args})`);
  }
  assert.equal(ask(quick, 'toLocaleDateString', 'not a day', "'en-US', { timeZone: 'America/Chicago' }"), 'Invalid Date');
  for (const ctx of [quick, plain]) assert.throws(() => ask(ctx, 'toLocaleDateString', DAYS[0], "'en-US', { timeZone: 'Nowhere/Here' }"), /time zone/i);
});

test('a formatter is built once for each way of asking', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`let built = 0; const Real = Intl.DateTimeFormat; Intl.DateTimeFormat = function (...a) { built += 1; return new Real(...a); };`, ctx);
  vm.runInContext(CODE, ctx);
  assert.equal(vm.runInContext(`for (let i = 0; i < 500; i += 1) new Date(17e11 + i * 864e5).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }); built`, ctx), 1);
});

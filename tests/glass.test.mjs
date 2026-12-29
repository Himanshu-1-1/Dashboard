// The glass look (artifact/glass.css) changes nothing until it is chosen: every rule stands under the root's own mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../artifact/glass.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* The heads of the rules at one level: what stands before each outermost pair of braces, with what is inside it. */
function rules(text) {
  const out = []; let depth = 0; let from = 0; let open = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') { if (!depth) open = i; depth += 1; } else if (text[i] === '}') { depth -= 1; if (!depth) { out.push([text.slice(from, open).trim(), text.slice(open + 1, i)]); from = i + 1; } }
  }
  assert.equal(depth, 0, 'the braces match');
  return out;
}

test('every rule of the glass look stands under its own mark on the root', () => {
  const heads = [];
  const read = (list) => list.forEach(([head, body]) => { if (/^@(media|supports)/.test(head)) read(rules(body)); else heads.push(head); });
  read(rules(css));
  assert.ok(heads.length > 5);
  for (const head of heads) assert.ok(head.startsWith(':root[data-look="glass"]') || /^@keyframes gl-/.test(head), `"${head.slice(0, 80)}" would change today's look`);
});

test('what the glass look asks for by name is there', () => {
  const made = new Set([...css.matchAll(/(--gl-[\w-]+)\s*:/g)].map((m) => m[1]));
  const js = readFileSync(new URL('../artifact/glass.js', import.meta.url), 'utf8');
  for (const m of js.matchAll(/(--gl-[\w-]+)/g)) made.add(m[1]);
  const asked = new Set([...css.matchAll(/var\((--gl-[\w-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...asked].filter((name) => !made.has(name)), []);
});

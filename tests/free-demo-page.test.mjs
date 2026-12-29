/* The rules behind the free demo's page (free-demo/page): the steps read out of what somebody types, the methods it knows,
   the made-up company worked out from them, what may be kept of a setup, and that the built page holds nothing of ours. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(import.meta.url); const M = need('../free-demo/page/model.js'); const W = need('../free-demo/page/world.js');
const names = (t) => M.parse(t).join(' | ');

test('steps are read out of plain sentences', () => {
  for (const [said, steps] of [
    ['They call us, we visit the site, send a quote, follow up, they sign.', 'New inquiry | Site visit | Quote sent | Follow-up | Signed'],
    ['We get a call from the website, then we visit the site, send a quote, follow up twice and sign the contract.', 'New inquiry | Site visit | Quote sent | Follow-up | Signed'],
    ['Our process is: lead, demo, trial, contract', 'Lead | Demo | Trial | Contract'], ['1. Lead 2. Demo 3. Pilot 4. Contract', 'Lead | Demo | Pilot | Contract'], ['Lead -> Tasting -> Menu agreed -> Deposit', 'Lead | Tasting | Menu agreed | Deposit'],
    ['Walk-in\nMeasurements\nFitting\nPaid', 'Walk-in | Measurements | Fitting | Paid'], ['They walk in, we take measurements, do a fitting, send the price, they pay a deposit, we deliver', 'New inquiry | Measurements | Fitting | Quote sent | Deposit paid | Delivery'], ['hello', 'Hello'], ['', ''],
  ]) assert.equal(names(said), steps);
  assert.equal(M.parse(Array.from({ length: 20 }, (_, i) => 'Step' + i).join(',')).length, M.MAX_STEPS);
});

test('every ready-made process has one yes and something to do at each step', () => {
  M.PRESETS.forEach((p) => { const s = M.settle(p.steps); assert.equal(s.filter((x) => x.kind === 'won').length, 1, p.name); assert.ok(s.slice(1).every((x) => x.act), p.name); });
});

test('a method is known by its name: some bring their steps, others a list for every deal', () => {
  const base = M.fromPreset('visit'); const cfg = (t) => M.fromWords(t, base).cfg;
  assert.equal(cfg('we follow hormozi').daily, 100); assert.equal(cfg('Sandler').steps.length, 7); assert.equal(M.goalOf(cfg('Sandler').steps), 5);
  assert.equal(cfg('meddpicc').check.length, 8); assert.equal(cfg('MEDDIC').check.length, 6); assert.deepEqual(cfg('meddpicc').steps, base.steps); assert.equal(cfg('NEPQ').as, 'asked');
  assert.equal(M.fromWords('hm', base).ok, false); assert.match(M.fromWords('Gravitas selling', base).why, /reads as one step/);
});

test('what a person typed stays when a step beside it changes', () => {
  const s = M.fromPreset('visit').steps.map((x) => ({ ...x })); Object.assign(s[2], { act: 'Go and look', ownAct: true, days: 9, ownDays: true }); s[3].name = 'Estimate sent';
  const t = M.settle(s); assert.deepEqual([t[2].act, t[2].days, t[3].act, t[4].act, t[2].id], ['Go and look', 9, 'Send the estimate', 'Follow up on the estimate', s[2].id]);
});

test('words in the plural, and a firm\u2019s name from its address', () => {
  assert.deepEqual(['person', 'company', 'key account', 'box'].map(M.plural), ['people', 'companies', 'key accounts', 'boxes']); assert.equal(M.count(1, 'job'), '1 job'); assert.equal(M.firmOf('north-line.com'), 'North Line');
});

/* ---------------------------------------------------------------- the made-up company */
const DAYS = ['2026-12-29T11:30:00', '2026-12-26T09:00:00', '2027-01-04T18:00:00', '2027-02-01T08:00:00'].map((d) => Date.parse(d));
const OWN = ['Walk-in, Measurements, Fitting, Paid', 'Lead, Yes', 'Drawing, Permit, Build, Handover', 'We meet at events, have a coffee, they introduce us, we call, send a proposal, they sign', 'a1, b2, c3, d4, e5, f6, g7, h8', 'Sandler', 'hormozi', 'MEDDPICC'];
const setups = () => M.PRESETS.map((p) => [p.name, M.fromPreset(p.key)]).concat(OWN.map((t) => [t, M.fromWords(t, M.fromPreset('visit')).cfg]));
test('any process gives a company that agrees with itself', () => {
  setups().forEach(([name, cfg]) => DAYS.forEach((now) => [true, false].forEach((team) => {
    cfg.team = team; const w = W.make(cfg, now, 'Dana'); const at = `${name} ${new Date(now).toDateString()} ${team}`;
    assert.equal(new Set(w.people.map((p) => p.name)).size, w.people.length, at); assert.equal(w.line.reduce((a, l) => a + l.here, 0), w.open.length, at);
    assert.ok(w.line.every((l, i) => (i === 0 || l.got <= w.line[i - 1].got) && (l.rate == null || (l.rate >= 0 && l.rate <= 1))), at);
    assert.ok(w.open.length > 25 && w.people.some((p) => p.won) && w.held && w.meetings.filter((m) => !m.day).length >= 3 && w.due.length > 15, at);
    w.people.forEach((p) => { assert.equal(p.reached.length, p.at + 1, at); assert.ok(p.reached.every((d, i) => d >= 0 && (i === 0 || d <= p.reached[i - 1])), at); assert.ok(p.src < cfg.sources.length, at); });
    w.due.forEach((d) => { const t = W.draft(cfg, w, d.p); assert.ok(t.startsWith('Hi ' + d.p.first) && !/[{}]|undefined|null|the the /.test(t), at + '\n' + t); assert.ok(d.what && !/undefined/.test(d.what), at); });
    if (!team) assert.ok(w.people.every((p) => p.owner === 'Dana'), at);
  })));
});
test('the same people stay when a step goes, and moving somebody on counts everywhere', () => {
  const cfg = M.fromPreset('visit'); const now = DAYS[0]; const w = W.make(cfg, now, 'Dana'); const less = cfg.steps.slice(); less.splice(4, 1);
  assert.deepEqual(W.make({ ...cfg, steps: M.settle(less) }, now, 'Dana').people.map((p) => p.name), w.people.map((p) => p.name));
  const p = w.open.find((x) => x.at === 2); const v = W.make(cfg, now, 'Dana', { moves: { [p.id]: 3 }, closed: {} }); const q = v.people.find((x) => x.id === p.id);
  assert.deepEqual([q.at, q.age, q.saidBy, v.line[3].here, v.line[2].here], [3, 0, 'us', w.line[3].here + 1, w.line[2].here - 1]);
});

/* ---------------------------------------------------------------- what may be kept of a setup */
test('a setup comes back as it was, and nothing else gets in', () => {
  setups().forEach(([name, cfg]) => { const back = M.tidy(JSON.parse(JSON.stringify(cfg))); const { tone, ...rest } = back; assert.equal(tone, ''); assert.deepEqual(rest, { ...cfg, logo: null, team: true }, name); assert.deepEqual(M.tidy(back), back, name + ' twice'); });
  const cfg = M.fromPreset('visit');
  for (const bad of [null, 'x', [], {}, { steps: 'x' }, { steps: [{ name: 'One' }] }, { steps: [null, { name: '' }, { name: '  ' }] }]) assert.equal(M.tidy(bad), null);
  const odd = M.tidy({ ...cfg, firm: ' <b>Acme</b>\u0000 ' + 'x'.repeat(80), site: 'javascript:alert(1)', color: 'red;}', theme: 'neon', off: ['calls', '__proto__', 'myday'], preset: 'nope', method: 'nope', as: 'constructor', check: Array(30).fill('A <i>'), sources: Array(9).fill({ name: 'S', hue: 99 }), person: '', deal: { a: 1 }, daily: 1e9, to: 'x', logo: { src: 'https://x.example/l.png' }, steps: cfg.steps.map((s) => ({ ...s, id: '"><img>', days: -5, ownDays: true })).concat(cfg.steps) });
  assert.ok(!/[<\u0000]/.test(JSON.stringify(odd))); assert.equal(odd.firm.length, 40); assert.deepEqual([odd.site, odd.color, odd.theme, odd.preset, odd.method, odd.as, odd.logo, odd.person, odd.deal, odd.daily, odd.to], ['', '', '', '', '', '', null, 'customer', 'deal', 0, 'firms']);
  assert.deepEqual(odd.off, ['calls'], 'My day always stays'); assert.equal(odd.check.length, 10); assert.equal(odd.sources.length, M.MAX_SOURCES); assert.ok(odd.sources.every((s) => s.hue === 0)); assert.equal(odd.steps.length, M.MAX_STEPS); assert.ok(odd.steps.slice(0, 5).every((s) => /^s[a-z0-9]+$/i.test(s.id) && s.days === (s.kind === 'won' ? 5 : 5)));
  assert.ok(W.make(odd, DAYS[0], 'Dana').people.length > 30, 'and a page can still be drawn from it');
});

/* ---------------------------------------------------------------- the page as it is published */
test('the built page runs only its own scripts, reaches only its own backend and holds nothing of ours', { skip: existsSync(join(ROOT, 'demo', 'node_modules', 'esbuild')) ? false : 'esbuild is not installed here (npm ci --prefix demo)' }, () => {
  const out = mkdtempSync(join(tmpdir(), 'free-demo-')); const build = (...a) => execFileSync(process.execPath, [join(ROOT, 'free-demo', 'build.mjs'), out, ...a], { stdio: 'pipe' });
  try {
    build(); const html = readFileSync(join(out, 'index.html'), 'utf8'); const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`); assert.ok(scripts.length > 8 && !/<script [^>]*src/.test(html));
    assert.deepEqual(/script-src ([^;]+)/.exec(policy)[1].split(' '), scripts); assert.match(policy, /default-src 'none'.*connect-src 'self'; base-uri 'none'; form-action 'none'/);
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/); assert.match(readFileSync(join(out, '_headers'), 'utf8'), /X-Robots-Tag: noindex/); assert.ok(!/workers\.dev|github\.io/.test(html));
    build('--api', 'https://free-demo.elsewhere.workers.dev'); assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /connect-src https:\/\/free-demo\.elsewhere\.workers\.dev;/);
    assert.throws(() => build('--api', 'https://x.example/path'), /Command failed/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

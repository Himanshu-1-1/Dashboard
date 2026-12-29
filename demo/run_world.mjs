/* Runs demo/world.js outside a browser and hands back what it wrote on `window`: the made-up CRM answers, the other
   sources and the conversation history. Used by the leak guard, by the build (scripts/lock_site.mjs checks the
   made-up names against the real ones before it locks the demo) and by the tests. `profile` is the set of counts the
   world sizes itself from (scripts/demo_profile.mjs); `now` pins the clock; `avoid` is the real names to stay clear of. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const WORLD_PATH = join(dirname(fileURLToPath(import.meta.url)), 'world.js');

export function runWorld({ profile = null, now = null, source = null, avoid = null } = {}) {
  const window = {};
  if (profile) window.__DEMO_PROFILE__ = profile;
  if (now != null) window.__DEMO_NOW__ = () => now;
  /* avoid: { people: Set, companies: Set } of keys (personKey, companyKey) the world must not use as names */
  if (avoid) window.__DEMO_AVOID__ = { person: (name) => avoid.people.has(personKey(name)), company: (name) => avoid.companies.has(companyKey(name)) };
  const box = { window, Intl, Date, Math, JSON, String, Number, Object, Array, Map, Set, console };
  vm.runInNewContext(source == null ? readFileSync(WORLD_PATH, 'utf8') : source, box, { timeout: 120000 });
  return window;
}

const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const LEGAL = /\b(llc|inc|incorporated|ltd|limited|corp|corporation|co|company|llp|lp|pllc|pvt|private|gmbh|plc)\b/g;
export const personKey = (name) => norm(name);
export const companyKey = (name) => norm(name).replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();

/* Every person and company name the world can put on screen, as keys to compare with real ones. */
export function worldNames(w) {
  const people = new Set(); const companies = new Set();
  const addP = (n) => { const k = personKey(n); if (k.split(' ').length >= 2) people.add(k); };
  const addC = (n) => { const k = companyKey(n); if (k) companies.add(k); };
  const D = (w.__DASH_DATA__ && w.__DASH_DATA__.datasets) || {};
  const S = (w.__SEALED__ && w.__SEALED__.datasets) || {};
  const rows = (id) => (D[id] && D[id].data) || [];
  rows('qa_contacts').forEach((r) => addP(r.Full_Name));
  rows('qa_accounts').forEach((r) => addC(r.Account_Name));
  (S.mack_network || []).concat(S.shruti_network || []).forEach((r) => { addP(`${r.first || ''} ${r.last || ''}`); addC(r.company); });
  (S.res_people || []).forEach((r) => { if (r.kind === 'person') { addP(r.n); addC(r.c); } });
  (S.res_candidates || []).forEach((r) => addP(r.n));
  (S.all_meetings || []).forEach((m) => (m.people || []).forEach((p) => { if (p.name) addP(p.name); if (p.org) addC(p.org); }));
  (S.touch_all || []).forEach((t) => { if (t.name) addP(t.name); if (t.org) addC(t.org); });
  return { people, companies };
}

/* How far the demo's clock is held back at a given moment (0 before the hold): the same rule, read from the same
   constant, as demo-pre.js applies in the standalone demo. The site build uses it so the made-up firm and the page a
   demo login opens share one clock. */
export function holdShift(nowMs, pre = readFileSync(new URL('./demo-pre.js', import.meta.url), 'utf8')) {
  const m = /HOLD_AT = Date\.parse\('([^']+)'\)/.exec(pre);
  const hold = m ? Date.parse(m[1]) : NaN;
  if (!Number.isFinite(hold)) throw new Error('demo-pre.js no longer names HOLD_AT');
  const WEEK = 7 * 864e5;
  return nowMs > hold ? -Math.ceil((nowMs - hold) / WEEK) * WEEK : 0;
}

/* Claude's search in Find a resource (artifact/smart-search.js), on synthetic data only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../artifact/smart-search.js');
const E = require('../artifact/resource-engine.js');

const person = (o) => ({ name: 'X', position: '', company: '', country: null, state: null, city: null, locSrc: null, heardEv: [], c: { skills: [] }, ...o });
const PEOPLE = [
  person({ name: 'Ana Ruiz', position: 'Network Engineer', company: 'Redes Norte', country: 'Mexico', state: null, locSrc: 'hq', c: { skills: [{ key: 'networking' }] } }),
  person({ name: 'Bo Lind', position: 'Senior Network Administrator', company: 'Acme', country: 'United States', state: 'Texas', locSrc: 'contact', c: { skills: [{ key: 'networking' }] } }),
  person({ name: 'Cy Moss', position: 'CEO', company: 'Baja Nearshore', country: 'Mexico', locSrc: 'hq', firmWhat: 'Nearshore staffing of engineers from Tijuana and Guadalajara.' }),
  person({ name: 'Di Park', position: 'Founder', company: 'Quiet Co', heardEv: [{ t: 'Our NOC team in Monterrey runs Cisco networks for clients.', src: 'call', at: '2026-11-12' }] }),
  person({ name: 'Ed Fox', position: 'Pastry Chef', company: 'Cakes', country: 'Mexico', locSrc: 'name' }),
  person({ name: 'Fay Dnc', position: 'Network Engineer', company: 'Mx', country: 'Mexico', dnc: true }),
];
const INTENT_RAW = { need: 'network engineer in Mexico', skills: ['networking', 'not_a_key'], terms: ['Network Engineer', 'noc', 'ccna', 'cisco', 'ingeniero de redes'], places: [{ name: 'Mexico', country: 'Mexico', alts: ['Monterrey', 'Guadalajara', 'Tijuana', 'CDMX'] }], nearby: false, kinds: ['does', 'supplies', 'sources', 'bogus'], seniority: 'senior' };

test('the request Claude read is held to the agreed shape', () => {
  const it = S.normIntent(INTENT_RAW, E, 'network engineer in mexico');
  assert.deepEqual(it.skills, ['networking'], 'a skill key the dashboard does not know is dropped');
  assert.ok(it.terms.includes('network engineer') && it.terms.includes('ingeniero de redes'));
  assert.deepEqual(it.kinds, ['does', 'supplies', 'sources']);
  assert.ok(it.places[0].alts.includes('monterrey') && it.places[0].alts.includes('mexico'));
  assert.equal(it.by, 'claude');
  const bare = S.normIntent({ terms: 'not a list', kinds: [] }, E, 'Salesforce admin');
  assert.ok(bare.terms.includes('salesforce admin') && bare.terms.includes('salesforce'), 'with no terms the request’s own words are used');
  assert.deepEqual(bare.kinds, ['does', 'leads', 'supplies', 'sources']);
});

test('the page reads the request itself when Claude cannot be reached', () => {
  const it = S.localIntent('network engineer in Mexico', E, 'Mexico');
  assert.equal(it.by, 'page');
  assert.ok(it.skills.includes('networking'));
  assert.equal(it.places[0].name, 'Mexico');
});

test('the shortlist reaches people by what they said and firms that supply the work, puts those there first, and leaves out Do Not Contact', () => {
  const docs = S.docsOf({ people: PEOPLE, accounts: [{ id: '77', name: 'Andes Networks', caps: ['IT Infrastructure & Network'], skills: 'Cisco, NOC services', coverage: 'Mexico, Colombia', country: 'Colombia' }, { id: '78', name: 'Tech Transpire', skills: 'Cisco' }], ownCo: /^tech ?transpire/i });
  assert.ok(!docs.some((d) => d.name === 'Fay Dnc'), 'Do Not Contact is never searched');
  assert.ok(!docs.some((d) => d.name === 'Tech Transpire'), 'our own company is not a firm to find');
  const it = S.normIntent(INTENT_RAW, E, 'network engineer in mexico');
  const got = S.retrieve(docs, it, E);
  const names = got.list.map((x) => x.d.name);
  assert.equal(names[0], 'Ana Ruiz', 'does the work and is there');
  ['Di Park', 'Cy Moss', 'Andes Networks', 'Bo Lind'].forEach((n) => assert.ok(names.includes(n), n + ' reached'));
  assert.ok(!names.includes('Ed Fox'), 'being in Mexico alone with nothing to do with the work does not reach the list');
  const where = Object.fromEntries(got.list.map((x) => [x.d.name, x.where]));
  assert.equal(where['Di Park'], 'mentions');
  assert.equal(where['Andes Networks'], 'mentions');
  assert.equal(where['Bo Lind'], 'elsewhere');
  assert.ok(names.indexOf('Bo Lind') > names.indexOf('Di Park'), 'someone elsewhere ranks after someone with a team there');
});

test('what goes to Claude carries no link, address or number, and only ids it can point at', () => {
  const ppl = [person({ name: 'Gil Ito', position: 'Network Engineer', company: 'Ito Labs', heardEv: [{ t: 'Reach me at gil@ito.example or +1 (512) 555-0199, see https://ito.example/x for our Cisco work.', src: 'email', at: '2026-12-01' }] })];
  const docs = S.docsOf({ people: ppl });
  const it = S.normIntent(INTENT_RAW, E, 'network engineer');
  const got = S.retrieve(docs, it, E);
  const pack = S.packOf('network engineer', it, got.list, got.C);
  assert.ok(!/gil@ito|555-0199|https?:/.test(pack.text));
  assert.ok(/\[address\]/.test(pack.text) && /\[number\]/.test(pack.text) && /\[link\]/.test(pack.text));
  assert.ok(pack.map.P1 && Object.keys(pack.map.P1.ev).includes('E1'));
});

test('Claude’s ranking is kept only where it points at a candidate and at lines under that candidate', () => {
  const docs = S.docsOf({ people: PEOPLE.slice(0, 4) });
  const it = S.normIntent(INTENT_RAW, E, 'network engineer in mexico');
  const got = S.retrieve(docs, it, E);
  const pack = S.packOf('q', it, got.list, got.C);
  const p1 = Object.keys(pack.map.P1.ev)[0];
  const p2 = Object.keys(pack.map.P2.ev)[0];
  const out = S.readRank({ summary: 'Ana does it — and is there.', gaps: 'No rates on record.', results: [
    { id: 'P1', fit: 'strong', role: 'does', where: 'matches', why: 'Network engineer in Mexico.', evidence: [p1, 'E999'] },
    { id: 'P1', fit: 'good', role: 'does', evidence: [p1] },
    { id: 'P2', fit: 'excellent', role: 'wizard', where: 'moon', evidence: [p1] },
    { id: 'P9', fit: 'strong', evidence: ['E1'] },
    { id: 'P2', fit: 'possible', role: 'leads', evidence: [p2] },
  ] }, pack.map);
  assert.equal(out.results.length, 2);
  assert.equal(out.results[0].ev.length, 1, 'an evidence id that does not exist is dropped');
  assert.equal(out.results[1].id, 'P2', 'P2 with another candidate’s line was dropped, then kept with its own');
  assert.equal(out.results[1].role, 'leads');
  assert.ok(!/—/.test(out.summary), 'no dashes');
  assert.deepEqual(S.readRank(null, pack.map).results, []);
});

test('the vocabulary Claude reads names every skill key and the countries in the data', () => {
  const v = S.vocabOf(E, ['Mexico', 'India', 'Mexico']);
  assert.ok(v.includes('networking | Networking'));
  assert.ok(/Countries in our data: India, Mexico$/.test(v));
});

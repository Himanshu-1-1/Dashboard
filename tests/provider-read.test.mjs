/* The provider read beside each draft (scripts/provider_read.mjs). Synthetic people and words only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../scripts/provider_read.mjs';

const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const history = 'We run a team of six Power BI developers for distributors. Our last client said the rollout was the smoothest they had seen. Happy holidays to you.';
const allText = norm(history);

test('a yes stands only with the sentence that shows it, and areas, skills and quality are held to the record', () => {
  const ok = P.cleanProvider({ could: 'yes', offers: 'Power BI dashboards for distributors', offers_quote: 'We run a team of six Power BI developers for distributors.', areas: ['Data & Analytics', 'Space travel'], skills: ['Power BI', 'Tableau'], quality: 'strong', quality_why: 'a client praised the rollout', quality_quote: 'Our last client said the rollout was the smoothest they had seen.' }, { allText, norm });
  assert.equal(ok.could, 'yes');
  assert.deepEqual(ok.areas, ['Data & Analytics']);
  assert.deepEqual(ok.skills, ['Power BI']);
  assert.equal(ok.quality, 'strong');
  const invented = P.cleanProvider({ could: 'yes', offers: 'Cloud migrations', offers_quote: 'We migrate whole data centers to AWS.', areas: ['Cloud & DevOps'], skills: ['AWS'], quality: 'strong', quality_quote: 'They are the best in Texas.' }, { allText, norm });
  assert.equal(invented.could, 'unknown');
  assert.deepEqual(invented.areas, []);
  assert.equal(invented.quality, 'unknown');
  assert.equal(invented.quality_quote, '');
  const no = P.cleanProvider({ could: 'no', areas: ['Legal'], skills: ['Power BI'] }, { allText, norm });
  assert.deepEqual([no.could, no.areas, no.skills], ['no', [], []]);
  assert.equal(P.cleanProvider(null, { allText, norm }).could, 'unknown');
});

test('facts are counted from the records: who wrote last, two-way, calls and warmth', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  const h = [
    { at: '2026-12-10T15:00:00Z', ch: 'Email', who: 'them' },
    { at: '2026-12-12T15:00:00Z', ch: 'LinkedIn', who: 'us' },
    { at: '2026-11-20T15:00:00Z', ch: 'Call', who: 'call' },
    { at: '2026-11-20T16:00:00Z', ch: 'Call', who: 'call' },
    { at: '2026-12-01T15:00:00Z', ch: 'Email', who: 'auto' },
  ];
  const f = P.factsOf(h, now);
  assert.equal(f.n_them, 1); assert.equal(f.n_us, 1); assert.equal(f.call_days, 1);
  assert.equal(f.side, 'us'); assert.equal(f.two_way_90, true);
  assert.ok(f.warmth > 38 && f.warmth < 44, String(f.warmth));
  assert.deepEqual(f.channels.sort(), ['Email', 'LinkedIn']);
  assert.equal(P.factsOf([], now).side, null);
});

test('only people in the two campaigns who talked with us get a read, and capabilities go out one item per company', () => {
  assert.equal(P.wantsRead({ core: true, h: [{ who: 'us' }] }), false);
  assert.equal(P.wantsRead({ core: true, h: [{ who: 'them' }] }), true);
  assert.equal(P.wantsRead({ core: false, h: [{ who: 'them' }] }), false);
  const rows = [
    { name: 'Ann Example', title: 'Founder & CEO', company: 'Example Data', account_id: '5000000000000000301', provider: { could: 'yes', offers: 'Power BI dashboards', areas: ['Data & Analytics'], skills: ['Power BI'] } },
    { name: 'Bo Example', title: 'Principal Consultant', company: 'Example Data', account_id: '5000000000000000301', provider: { could: 'maybe', offers: 'Data migrations', areas: ['Data & Analytics', 'Cloud & DevOps'], skills: ['dbt'] } },
    { name: 'Cy Example', company: 'Our Own Co', account_id: '5000000000000000302', provider: { could: 'yes', offers: 'x', areas: ['Legal'], skills: [] } },
    { name: 'Di Example', company: 'Other', account_id: '5000000000000000303', provider: { could: 'no', offers: '', areas: [], skills: [] } },
    { name: 'Ed Example', company: 'No Account', account_id: null, provider: { could: 'yes', offers: 'x', areas: ['Legal'], skills: [] } },
  ];
  const items = P.capItems(rows, { ownCo: /our own co/i });
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].areas, ['Data & Analytics', 'Cloud & DevOps']);
  assert.deepEqual(items[0].skills, ['Power BI', 'dbt']);
  assert.match(items[0].note, /Power BI dashboards \(from conversations with Ann Example\) Data migrations \(from conversations with Bo Example; not yet clear\)/);
});

test('skills go on an Account only when the person runs that firm or it is very small', () => {
  for (const t of ['Founder', 'Co-Founder & CTO', 'Owner', 'Managing Partner', 'President', 'CEO', 'Independent Consultant', 'Partner', 'Principal'])
    assert.equal(P.runsFirm(t, null), 'title', t);
  for (const t of ['Vice President, Sales', 'Senior Salesforce Consultant', 'Partner Manager', 'Account Executive', '', null])
    assert.equal(P.runsFirm(t, null), null, String(t));
  assert.equal(P.runsFirm('Consultant', '8+'), 'small');
  assert.equal(P.runsFirm('Consultant', '2-10'), 'small');
  assert.equal(P.runsFirm('Consultant', '11+'), null);
  assert.equal(P.runsFirm('Consultant', '1,200'), null);
  assert.equal(P.runsFirm('Consultant', 'about ten'), null);
  const rows = [
    { name: 'Fay Example', title: 'Salesforce Consultant', company: 'Big Security Co', account_id: '5000000000000000401', provider: { could: 'yes', offers: 'Salesforce work', areas: ['ERP & CRM Platforms'], skills: ['Salesforce'] } },
    { name: 'Gus Example', title: 'Advisor', company: 'Tiny Shop', account_id: '5000000000000000402', provider: { could: 'yes', offers: 'Ads', areas: ['Marketing & Content'], skills: ['Google Ads'] } },
  ];
  const items = P.capItems(rows, { ownCo: /our own co/i, sizes: new Map([['5000000000000000401', '12000+'], ['5000000000000000402', '3']]) });
  assert.deepEqual(items.map((x) => x.account_id), ['5000000000000000402']);
  assert.equal(items.skipped, 1);
});

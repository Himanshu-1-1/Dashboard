// Sales process rules (artifact/gaps-rules.js) on synthetic numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../artifact/gaps-rules.js');

const TODAY = '2026-12-16'; /* a Wednesday */
const days = (from, n, each) => Array.from({ length: n }, (_, i) => G.addDays(from, i)).flatMap((d) => Array.from({ length: each }, () => ({ day: d })));

test('weeks run Monday to Sunday, oldest first, and the running week ends today', () => {
  const w = G.weeksOf(TODAY, 8);
  assert.equal(w.length, 9);
  assert.deepEqual([w[8].from, w[8].to, w[8].current], ['2026-12-14', TODAY, true]);
  assert.deepEqual([w[7].from, w[7].to], ['2026-12-07', '2026-12-13']);
  assert.equal(w[0].from, '2026-10-19');
  const s = G.weekSeries([{ day: '2026-12-07' }, { day: '2026-12-13' }, { day: '2026-12-14' }, { day: '2026-09-01' }, { day: '' }], TODAY);
  assert.equal(s[7].n, 2);
  assert.equal(s[8].n, 1);
  assert.equal(s.reduce((t, x) => t + x.n, 0), 3, 'a day outside the window lands nowhere');
});

test('a stage with a target is judged over the last four finished weeks, never the running one', () => {
  /* 6 a day on weekdays = 30 a week against 50 */
  const ev = [];
  G.weeksOf(TODAY, 8).filter((w) => !w.current).forEach((w) => ev.push(...days(w.from, 5, 6)));
  ev.push(...days('2026-12-14', 3, 40)); /* a huge running week must not rescue it */
  const st = G.flowStatus(G.weekSeries(ev, TODAY), 50);
  assert.equal(st.state, 'short');
  assert.equal(st.att, 0.6);
  assert.equal(st.avg, 30);
  assert.equal(G.flowStatus(G.weekSeries(ev, TODAY), 30).state, 'met');
  assert.equal(G.flowStatus(G.weekSeries(ev, TODAY), 36).state, 'near');
});

test('with no target a stage is read against our own earlier weeks, and too few events is said to be too few', () => {
  const weeks = G.weeksOf(TODAY, 8).filter((w) => !w.current);
  const busy = weeks.slice(0, 6).flatMap((w) => days(w.from, 5, 4)); /* 20 a week */
  const quiet = weeks.slice(6).flatMap((w) => days(w.from, 5, 2)); /* then 10 a week */
  assert.equal(G.flowStatus(G.weekSeries([...busy, ...quiet], TODAY), null).state, 'down');
  assert.equal(G.flowStatus(G.weekSeries(busy.concat(weeks.slice(6).flatMap((w) => days(w.from, 5, 4))), TODAY), null).state, 'ok');
  assert.equal(G.flowStatus(G.weekSeries(busy.concat(weeks.slice(6).flatMap((w) => days(w.from, 5, 9))), TODAY), null).state, 'up');
  const few = G.flowStatus(G.weekSeries([{ day: weeks[0].from }, { day: weeks[7].from }], TODAY), null);
  assert.equal(few.state, 'thin');
  assert.equal(few.trend, 'thin');
  /* weeks before the source began are not counted as empty weeks */
  const since = weeks[6].from;
  const late = G.flowStatus(G.weekSeries(weeks.slice(6).flatMap((w) => days(w.from, 5, 4)), TODAY, since), 20);
  assert.equal(late.weeks, 2);
  assert.equal(late.state, 'met');
  assert.equal(late.trend, 'thin');
});

test('a count against a yearly or 90-day target is paced by how much of the period is gone', () => {
  assert.equal(G.paceStatus(48, 100, 0.5).state, 'near');
  assert.equal(G.paceStatus(30, 100, 0.5).state, 'short');
  assert.equal(G.paceStatus(60, 100, 0.5).state, 'met');
  assert.equal(G.paceStatus(5, 0, 0.5).state, 'none');
  assert.equal(G.rateOf(3, 7).thin, true);
  assert.equal(G.rateOf(3, 12).thin, false);
});

test('the constraint is the short stage with a queue in front of it, not the one starved by the stage before', () => {
  const stages = [
    { key: 'added', state: 'short', att: 0.7, goalWeek: 12, ahead: null },
    { key: 'followed', state: 'short', att: 0.5, goalWeek: 50, ahead: 400 },
    { key: 'twoway', state: 'short', att: 0.3, goalWeek: 10, ahead: 6 },   /* starved: under two weeks of its target waiting */
    { key: 'met', state: 'near', att: 0.9, goalWeek: 15, ahead: 80 },
  ];
  const c = G.constraintOf(stages);
  assert.equal(c.key, 'followed');
  assert.equal(c.why, 'fed');
  assert.deepEqual(c.starved, ['twoway']);
  /* every short stage starved: the most upstream one is the place to start */
  const all = G.constraintOf([{ key: 'a', state: 'short', att: 0.6, goalWeek: 10, ahead: 3 }, { key: 'b', state: 'short', att: 0.2, goalWeek: 10, ahead: 1 }]);
  assert.deepEqual([all.key, all.why], ['a', 'upstream']);
  /* nothing short of a target: the stage that fell furthest against our own weeks */
  const drop = G.constraintOf([{ key: 'a', state: 'ok', recent: 9, base: 10 }, { key: 'b', state: 'down', recent: 2, base: 10 }, { key: 'c', state: 'down', recent: 6, base: 10 }]);
  assert.deepEqual([drop.key, drop.why], ['b', 'drop']);
  assert.equal(G.constraintOf([{ key: 'a', state: 'met', att: 1.2 }, { key: 'b', state: 'thin' }]), null);
  /* a stage judged on a whole year: one person waiting is not enough to be behind by seventeen, whatever a week of the target is */
  const yearly = G.constraintOf([{ key: 'meetings', state: 'short', att: 0.01, goalWeek: 5.8, gap: 286, ahead: 183 }, { key: 'deals', state: 'short', att: 0, goalWeek: 0.35, gap: 17, ahead: 1 }]);
  assert.deepEqual([yearly.key, yearly.starved], ['meetings', ['deals']]);
});

const IDEA = 'Protect a fixed block every day for prospecting and treat it as an appointment that cannot move.';
const HBR = 'https://hbr.org/2025/03/what-the-best-follow-ups-have-in-common';
const OWN = 'https://www.salesgravy.com/fanatical-prospecting-golden-hours';
const SITE = 'https://jordanwhitfield.com/blog/first-call';
const RESULTS = new Map([
  [HBR, 'What the Best Follow-Ups Have in Common'],
  [OWN, 'Protect the Golden Hours | Jeb Blount'],
  [SITE, 'How I open a first call'],
  ['https://www.youtube.com/@JordanWhitfield/videos', 'Jordan Whitfield - YouTube'],
  ['https://www.youtube.com/watch?v=abc123', 'Jordan Whitfield on first calls'],
  ['https://toolvendor.example/blog/follow-up', 'How many follow-ups it takes'],
  ['https://outboundrepublic.example/blog/reply', 'How to earn a reply'],
  ['https://summaries.example/100m-leads-alex-hormozi', '$100M Leads by Alex Hormozi: summary'],
  ['https://www.forbes.com/councils/forbesbusinesscouncil/2026/01/05/follow-up/', 'Council Post: Follow Up'],
  ['https://www.forbes.com/sites/someone/2026/01/05/follow-up/', 'The Follow-Up Rule'],
  ['https://www.gong.io/blog/cold-email-reply-rates', 'Cold email reply rates: what the data says'],
  ['https://crossbeam.example/blog/partners', 'Partner selling'],
]);
const point = (extra) => Object.assign({ who: '', idea: IDEA, how: 'Block the first hour of the day.', fits: 'b2b' }, extra);

test('a researched point is kept only from a page the search returned and a kind of source the rule keeps', () => {
  const pub = G.cleanPrinciple(point({ who: 'Jeb Blount', url: HBR, kind: 'publication' }), RESULTS, 'outreach.volume', TODAY);
  assert.deepEqual([pub.src.kind, pub.src.host, pub.rv], ['pub', 'hbr.org', G.SET.srcRule]);
  assert.equal(pub.src.title, 'What the Best Follow-Ups Have in Common', 'the title is the search result’s, not the model’s');
  assert.equal(pub.named, false, 'the page does not carry his name, so the screen will not say he said it');
  assert.equal(G.cleanPrinciple(point({ url: 'https://www.forbes.com/sites/someone/2026/01/05/follow-up/' }), RESULTS, 'outreach.cadence', TODAY).src.kind, 'pub');
  assert.equal(G.cleanPrinciple(point({ url: 'https://www.forbes.com/councils/forbesbusinesscouncil/2026/01/05/follow-up/' }), RESULTS, 'outreach.cadence', TODAY), null, 'a pay-to-publish section is not the publication');
  /* a sales tool's or an agency's own blog, and someone else's summary of a practitioner's book, are dropped whatever the model calls them */
  for (const [url, who] of [['https://toolvendor.example/blog/follow-up', ''], ['https://outboundrepublic.example/blog/reply', 'Outbound Republic'], ['https://summaries.example/100m-leads-alex-hormozi', 'Alex Hormozi']]) {
    assert.equal(G.cleanPrinciple(point({ who, url, kind: 'own', person: true }), RESULTS, 'reply.rate', TODAY), null, url);
  }
  /* a vendor's own study is for outside figures only, never a point */
  assert.equal(G.cleanPrinciple(point({ url: 'https://www.gong.io/blog/cold-email-reply-rates', kind: 'study' }), RESULTS, 'reply.rate', TODAY), null);
  assert.equal(G.cleanPrinciple(point({ url: 'https://not-returned.example/a' }), RESULTS, 'reply.rate', TODAY), null);
  assert.equal(G.cleanPrinciple(point({ url: HBR }), RESULTS, 'no.such.symptom', TODAY), null);
  assert.equal(G.cleanPrinciple(point({ url: HBR, idea: 'He writes “one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen” in the book.' }), RESULTS, 'reply.rate', TODAY), null, 'a copied passage is dropped');
});

test('a page counts as a person’s own only when the model says so and the address agrees', () => {
  /* a site listed for a practitioner */
  const listed = G.cleanPrinciple(point({ who: 'Jeb Blount', url: OWN, kind: 'own', person: true }), RESULTS, 'outreach.volume', TODAY);
  assert.deepEqual([listed.src.kind, listed.named], ['own', true]);
  assert.equal(G.cleanPrinciple(point({ who: 'Jeb Blount', url: OWN }), RESULTS, 'outreach.volume', TODAY), null, 'the address alone is not enough');
  assert.equal(G.cleanPrinciple(point({ who: 'Jeb Blount', url: OWN, kind: 'own', person: false }), RESULTS, 'outreach.volume', TODAY), null);
  assert.equal(G.cleanPrinciple(point({ who: 'Jordan Whitfield', url: OWN, kind: 'own', person: true }), RESULTS, 'outreach.volume', TODAY), null, 'the site is listed for someone else');
  /* their own site: the name is in the address */
  assert.equal(G.cleanPrinciple(point({ who: 'Jordan Whitfield', url: SITE, kind: 'own', person: true }), RESULTS, 'call.open', TODAY).src.kind, 'own');
  assert.equal(G.cleanPrinciple(point({ who: 'Jordan Whitfield (founder)', url: SITE, kind: 'own', person: true }), RESULTS, 'call.open', TODAY).src.kind, 'own', 'a note in brackets after the name is ignored');
  /* their own channel counts; a video that only names them does not say whose it is */
  assert.equal(G.cleanPrinciple(point({ who: 'Jordan Whitfield', url: 'https://www.youtube.com/@JordanWhitfield/videos', kind: 'own', person: true }), RESULTS, 'call.open', TODAY).src.kind, 'own');
  assert.equal(G.cleanPrinciple(point({ who: 'Jordan Whitfield', url: 'https://www.youtube.com/watch?v=abc123', kind: 'own', person: true }), RESULTS, 'call.open', TODAY), null);
  /* a short last name inside another word proves nothing: the first name has to be in the address too */
  assert.equal(G.ownPage('https://crossbeam.example/blog/partners', 'Dana Ross'), false);
  assert.equal(G.ownPage('https://danaross.example/blog', 'Dana Ross'), true);
  /* a firm is not a person, even on its own domain */
  for (const who of ['Outbound Republic', 'Exceptional Sales', 'Modern Sales Training', 'Whitfield Consulting', 'Belkins', '']) assert.equal(G.personOf(who), null, who);
  assert.deepEqual(G.personOf('Morgan J. Whitfield'), { first: 'morgan', last: 'whitfield' });
  /* a page on a trusted list is that kind, never someone's own page */
  assert.equal(G.ownPage(HBR, 'Jordan Whitfield'), false);
});

test('what kind a source is comes from its address alone', () => {
  const kinds = {
    'https://hbr.org/2025/03/x': 'pub',
    'https://sloanreview.mit.edu/article/x': 'pub',
    'https://www.mckinsey.com/capabilities/growth-marketing-and-sales/x': 'research',
    'https://knowledge.wharton.upenn.edu/article/x': 'research',
    'https://www.lse.ac.uk/research/x': 'research',
    'https://go.sandler.com/praxis/insights/x': 'trainer',
    'https://www.rainsalestraining.com/blog/x': 'trainer',
    'https://www.gong.io/blog/x': 'vstudy',
    'https://business.linkedin.com/sales-solutions/x': 'vstudy',
    'https://www.linkedin.com/pulse/x': '',
    'http://hbr.org/2025/03/x': '',
    'https://hbr.org.example.com/x': '',
    'https://nothbr.org/x': '',
    'https://belkins.example/blog/x': '',
    'not a url': '',
  };
  for (const [url, kind] of Object.entries(kinds)) assert.equal(G.sourceKind(url), kind, url);
  assert.deepEqual(Object.keys(G.SRC_LABEL).sort(), ['own', 'pub', 'research', 'trainer', 'vstudy']);
});

test('an outside figure is kept from a publication, research, a training firm or a named vendor’s own study', () => {
  const study = G.cleanBench({ low: 20, high: 35, note: 'for targeted requests', url: 'https://www.gong.io/blog/cold-email-reply-rates' }, RESULTS, 'connect.accept', TODAY);
  assert.deepEqual([study.low, study.high, study.unit, study.sym, study.src.kind, study.rv], [20, 35, '%', 'connect.rate', 'vstudy', G.SET.srcRule]);
  assert.equal(G.cleanBench({ low: 20, high: 35, url: HBR }, RESULTS, 'connect.accept', TODAY).src.kind, 'pub');
  assert.equal(G.cleanBench({ low: 20, high: 35, url: 'https://toolvendor.example/blog/follow-up' }, RESULTS, 'connect.accept', TODAY), null, 'any other vendor’s blog');
  assert.equal(G.cleanBench({ low: 20, high: 35, url: OWN }, RESULTS, 'connect.accept', TODAY), null, 'one person’s page is not a measurement');
  assert.equal(G.cleanBench({ low: 40, high: 20, url: HBR }, RESULTS, 'connect.accept', TODAY), null);
  assert.equal(G.cleanBench({ low: 20, high: 30, url: 'https://elsewhere.example' }, RESULTS, 'connect.accept', TODAY), null);
});

test('what the library held is put through the source rule again, and a topic researched under an older rule is due', () => {
  const old = (url, who, extra) => Object.assign({ kind: 'principle', sym: 'reply.rate', who: who || '', named: false, idea: IDEA, how: '', fits: 'general', src: { title: 't', url, host: G.hostOf(url) }, seen: '2026-12-16', last: '2026-12-16', by: 'research' }, extra);
  const held = [
    old('https://go.sandler.com/praxis/insights/x', 'Sandler'),
    old('https://summaries.example/100m-leads-alex-hormozi', 'Alex Hormozi'),
    old('https://toolvendor.example/blog/reply', ''),
    old('https://www.acquisition.com/training/leads', 'Alex Hormozi'),
    old('https://www.acquisition.com/training/offers', 'Some Agency'),
    /* a person's own site, kept under the old rule with no word from the model on whose page it is: researched again rather than trusted */
    old('https://jordanwhitfield.com/blog/first-call', 'Jordan Whitfield'),
    /* checked under this rule already: its stamp stands */
    old('https://jordanwhitfield.com/blog/second-call', 'Jordan Whitfield', { rv: G.SET.srcRule, named: true, src: { title: 't', url: 'https://jordanwhitfield.com/blog/second-call', host: 'jordanwhitfield.com', kind: 'own' } }),
    /* a stamp of a kind a point may not have is not trusted */
    old('https://www.gong.io/blog/x', '', { rv: G.SET.srcRule, src: { title: 't', url: 'https://www.gong.io/blog/x', host: 'gong.io', kind: 'vstudy' } }),
    { kind: 'bench', metric: 'reply.rate', sym: 'reply.rate', low: 3, high: 6, src: { title: 't', url: 'https://toolvendor.example/benchmarks', host: 'toolvendor.example' }, last: '2026-12-16' },
    { kind: 'bench', metric: 'connect.accept', sym: 'connect.rate', low: 26, high: 37, src: { title: 't', url: 'https://www.gong.io/blog/y', host: 'gong.io' }, last: '2026-12-16' },
  ];
  const kept = G.mergeLibrary(held, []);
  assert.deepEqual(kept.map((e) => [e.kind, e.src.host, e.src.kind, e.rv]).sort(), [
    ['bench', 'gong.io', 'vstudy', 2],
    ['principle', 'acquisition.com', 'own', 2],
    ['principle', 'go.sandler.com', 'trainer', 2],
    ['principle', 'jordanwhitfield.com', 'own', 2],
  ]);
  assert.equal(kept.find((e) => e.src.host === 'acquisition.com').named, true, 'a listed own site names its person');
  assert.equal(kept.filter((e) => e.src.host === 'jordanwhitfield.com')[0].src.url.endsWith('second-call'), true);
  assert.equal(G.keepStored({ kind: 'sym', sym: 'reply.rate' }), null);
  assert.equal(G.keepStored(null), null);
  /* due again: never researched, or researched before this rule */
  assert.equal(G.researchAge(undefined, TODAY), Infinity);
  assert.equal(G.researchAge({ sym: 'reply.rate', last: TODAY }, TODAY), Infinity, 'researched today, but under the old rule');
  assert.equal(G.researchAge({ sym: 'reply.rate', last: TODAY, rv: G.SET.srcRule, av: G.SET.askRule }, TODAY), 0);
});

test('the library keeps what it had, moves a re-found source to today, and caps each symptom', () => {
  /* each point on a university site of its own, so the per-voice cap is not what this test meets */
  const e = (sym, n, last, seen) => ({ kind: 'principle', sym, who: 'A', named: false, idea: 'idea ' + n, how: '', fits: 'general', src: { title: 't', url: 'https://school' + n + '.edu/' + n, host: 'school' + n + '.edu' }, seen: seen || last, last, by: 'research' });
  const old = [e('reply.rate', 1, '2026-12-01'), e('reply.rate', 2, '2026-12-01')];
  const merged = G.mergeLibrary(old, [e('reply.rate', 2, '2026-12-15'), e('reply.rate', 3, '2026-12-15')]);
  assert.equal(merged.length, 3);
  const two = merged.find((x) => x.src.url.endsWith('/2'));
  assert.deepEqual([two.seen, two.last], ['2026-12-01', '2026-12-15']);
  const many = G.mergeLibrary([], Array.from({ length: 12 }, (_, i) => e('reply.rate', i, '2026-12-' + String(i + 1).padStart(2, '0'))));
  assert.equal(many.length, G.SET.perSym);
  assert.equal(many[0].last, '2026-12-12', 'the newest are the ones kept');
  const b = (low) => ({ kind: 'bench', metric: 'reply.rate', sym: 'reply.rate', low, high: 20, src: { url: 'https://hbr.org/b' }, last: '2026-12-15' });
  assert.equal(G.mergeLibrary([b(5)], [b(8)]).filter((x) => x.kind === 'bench').length, 1);
  const plays = G.playsFor('outreach.cadence', [e('outreach.cadence', 1, '2026-12-01'), Object.assign(e('outreach.cadence', 2, '2026-11-01'), { fits: 'partner' }), Object.assign(e('outreach.cadence', 3, '2026-12-10'), { named: true })]);
  assert.equal(plays.house.length, 2, 'the team’s own rules come with it');
  assert.deepEqual(plays.taught.map((x) => x.src.url.slice(-1)), ['2', '3', '1'], 'a partner fit first, then a named source, then the newest');
});

test('no one voice fills a weak point: two kept a person or site, one taken in a run', () => {
  const pt = (sym, url, who, kind, last) => ({ kind: 'principle', sym, who, named: kind === 'own', idea: IDEA, how: '', fits: 'general', src: { title: 't', url, host: G.hostOf(url), kind }, seen: last, last, by: 'research', rv: G.SET.srcRule });
  /* a voice is the person for their own page, the site otherwise, and a listed site with its subdomains is one voice */
  assert.equal(G.voiceOf(pt('a', 'https://www.salesgravy.com/x', 'Jeb Blount', 'own')), 'p:jebblount');
  assert.equal(G.voiceOf(pt('a', 'https://www.youtube.com/@JebBlount/videos', 'Jeb Blount', 'own')), 'p:jebblount', 'their channel is the same voice as their site');
  assert.equal(G.voiceOf(pt('a', 'https://go.sandler.com/x', 'Sandler', 'trainer')), G.voiceOf(pt('a', 'https://www.sandler.com/y', 'Sandler Training', 'trainer')));
  assert.notEqual(G.voiceOf(pt('a', 'https://hbr.org/x', 'Frank Reyes', 'pub')), G.voiceOf(pt('a', 'https://sloanreview.mit.edu/x', 'Frank Reyes', 'pub')), 'two publications are two voices, whoever wrote');
  /* what the first run under the source rule left: four points from one person on one weak point */
  const held = [
    pt('outreach.cadence', 'https://www.thesalesblog.com/1', 'Anthony Iannarino', 'own', '2026-12-13'),
    pt('outreach.cadence', 'https://www.thesalesblog.com/2', 'Anthony Iannarino', 'own', '2026-12-16'),
    pt('outreach.cadence', 'https://www.thesalesblog.com/3', 'Anthony Iannarino', 'own', '2026-12-15'),
    pt('outreach.cadence', 'https://www.thesalesblog.com/4', 'Anthony Iannarino', 'own', '2026-12-14'),
    pt('outreach.cadence', 'https://hbr.org/a', '', 'pub', '2026-12-10'),
    pt('reply.rate', 'https://www.thesalesblog.com/5', 'Anthony Iannarino', 'own', '2026-12-10'),
    { kind: 'bench', metric: 'reply.rate', sym: 'reply.rate', low: 3, high: 6, src: { title: 't', url: 'https://www.gong.io/blog/y', host: 'gong.io', kind: 'vstudy' }, last: '2026-12-16', rv: G.SET.srcRule },
  ];
  const shown = G.shownLibrary(held);
  assert.deepEqual(shown.filter((e) => e.sym === 'outreach.cadence').map((e) => e.src.url.slice(-1)), ['2', '3', 'a'], 'the newest two of the four, and the other voice');
  assert.equal(shown.filter((e) => e.sym === 'reply.rate' && e.kind === 'principle').length, 1, 'the cap is per weak point');
  assert.equal(shown.filter((e) => e.kind === 'bench').length, 1, 'outside figures are not capped');
  assert.equal(G.mergeLibrary(held, []).filter((e) => e.sym === 'outreach.cadence').length, 3, 'the stored library is capped the same way');
  /* a new point from a voice already held in full takes the place of its oldest */
  const merged = G.mergeLibrary(held, [pt('outreach.cadence', 'https://www.thesalesblog.com/9', 'Anthony Iannarino', 'own', '2026-12-17')]);
  assert.deepEqual(merged.filter((e) => e.sym === 'outreach.cadence').map((e) => e.src.url.slice(-1)), ['9', '2', 'a']);
  /* in one run: the first point of each voice, in the order offered */
  const offered = [pt('call.open', 'https://www.salesgravy.com/1', 'Jeb Blount', 'own', TODAY), pt('call.open', 'https://www.salesgravy.com/2', 'Jeb Blount', 'own', TODAY), pt('call.open', 'https://hbr.org/1', '', 'pub', TODAY), pt('call.open', 'https://hbr.org/2', '', 'pub', TODAY), pt('call.open', 'https://jordanwhitfield.com/1', 'Jordan Whitfield', 'own', TODAY)];
  assert.deepEqual(G.capVoices(offered, G.SET.perVoiceRun).map((e) => e.src.url.replace('https://', '')), ['www.salesgravy.com/1', 'hbr.org/1', 'jordanwhitfield.com/1']);
});

test('a weak point never researched comes before one researched under an older rule, and that before the rest', () => {
  const S = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key }));
  const rows = new Map([
    ['a', { sym: 'a', last: TODAY, rv: G.SET.srcRule }],                          /* the current source rule, the older way of asking */
    ['b', { sym: 'b', last: '2026-12-10' }],                                       /* before either rule */
    ['d', { sym: 'd', last: '2026-12-01', rv: G.SET.srcRule, av: G.SET.askRule }],  /* current, 15 days ago */
    ['e', { sym: 'e', last: '2026-12-14', rv: G.SET.srcRule, av: G.SET.askRule }],  /* current, 2 days ago: not due */
    ['f', { sym: 'f', last: '2026-12-08', rv: G.SET.srcRule, av: G.SET.askRule }],  /* current, 8 days ago */
  ]);
  assert.deepEqual(G.researchOrder(S, rows, TODAY, 7).map((s) => s.key), ['c', 'b', 'a', 'd', 'f']);
  assert.equal(G.researchAge(rows.get('a'), TODAY), Infinity, 'asked the older way: due again');
  assert.equal(G.researchAge(rows.get('e'), TODAY), 2);
  assert.deepEqual(G.researchOrder(S, new Map(), TODAY, 7).map((s) => s.key), ['a', 'b', 'c', 'd', 'e', 'f'], 'nothing researched yet: the order of the list itself');
});

const TRANSCRIPT = [
  'Mack Akhani: Thanks for making the time. Before I say anything about us, what made you take this call?',
  'Dana Reyes: Honestly our onboarding takes three weeks and we lose clients in that window.',
  'Mack Akhani: What does a lost client cost you? And who else feels that?',
  'Dana Reyes: About forty thousand a year each. My COO owns it.',
  'Mack Akhani: Understood. How many did you lose last quarter? What have you tried so far? Why did that not hold?',
  'Dana Reyes: Three last quarter. We tried a checklist tool. I am not sure we have budget until January though.',
  'Mack Akhani: That is fair. If we scope it now you would have a plan ready when the budget opens. Would it help to see how we did it for a firm your size?',
  'Dana Reyes: Yes it would.',
  'Mack Akhani: Then I would like to send a one page scope and walk your COO through it. Can we do Thursday at two?',
  'Dana Reyes: Thursday at two works.',
].join('\n');

test('a transcript with speaker names gives our share of the talking and our questions; one without gives neither', () => {
  const t = G.parseTranscript(TRANSCRIPT, ['Mack', 'Shruti']);
  assert.equal(t.readable, true);
  assert.equal(t.led, 'Mack Akhani');
  assert.equal(t.questions, 8);
  assert.ok(t.share > 0.55 && t.share < 0.8, 'we did most of the talking here: ' + t.share);
  const plain = G.parseTranscript('We talked about onboarding. It takes three weeks.\nThen we agreed to meet Thursday.', ['Mack']);
  assert.equal(plain.readable, false);
  assert.equal(plain.share, null);
  const timed = G.parseTranscript(TRANSCRIPT.split('\n').map((l, i) => `[00:0${i}:10] ${l}`).join('\n'), ['Mack']);
  assert.equal(timed.readable, true);
  assert.equal(timed.questions, 8);
  const strangers = G.parseTranscript(TRANSCRIPT, ['Hemang']);
  assert.equal(strangers.share, null, 'none of our names among the speakers: who talked how much is not known');
});

test('a call is scored here: a yes needs its sentence in the transcript on the right side, and the model gives no score', () => {
  const t = G.parseTranscript(TRANSCRIPT, ['Mack']);
  const answer = { kind: 'discovery', score: 10, items: {
    opened: { met: true, quote: 'what made you take this call?' },
    problem: { met: true, quote: 'our onboarding takes three weeks and we lose clients in that window' },
    impact: { met: true, quote: 'About forty thousand a year each' },
    ask: { met: true, quote: 'We would like you to sign the agreement today' }, /* not in the call */
    next: { met: true, quote: 'Thursday at two works' },
    objection: { raised: true, met: true, quote: 'If we scope it now you would have a plan ready when the budget opens' },
  }, best: 'Found the cost of a lost client early.', fix: 'Talk less — let her finish.' };
  const s = G.scoreCall(answer, TRANSCRIPT, t, 30);
  assert.equal(s.kind, 'discovery');
  assert.equal(s.items.ask.s, 'unknown', 'a sentence that is not in the call is not judged either way');
  assert.equal(s.items.opened.s, 'yes');
  assert.equal(s.items.talk.s, 'no');
  assert.equal(s.items.questions.s, 'yes');
  assert.deepEqual([s.items.questions.value, s.items.questions.want], [8, 6]);
  assert.equal(s.of, 7);
  assert.equal(s.met, 6);
  assert.equal(s.score, 8.6);
  assert.equal(s.fix, 'Talk less, let her finish.');
  /* their sentence offered as ours does not count */
  const wrongSide = G.scoreCall({ kind: 'discovery', items: { ask: { met: true, quote: 'Thursday at two works' } } }, TRANSCRIPT, t, 30);
  assert.equal(wrongSide.items.ask.s, 'unknown');
  /* no hesitation raised: the item does not apply */
  assert.equal(G.scoreCall({ kind: 'partner', items: { objection: { raised: false } } }, TRANSCRIPT, t, 30).items.objection.s, 'na');
  /* a delivery call is labeled, never scored */
  const delivery = G.scoreCall({ kind: 'delivery', items: { next: { met: true, quote: 'Thursday at two works' } } }, TRANSCRIPT, t, 30);
  assert.deepEqual([delivery.sales, delivery.score, delivery.of], [false, null, 0]);
  /* with no speaker names the two counted items are unknown; what the model did not find is a no */
  const flat = 'We agreed to meet Thursday.';
  const blind = G.scoreCall({ kind: 'discovery', items: { next: { met: true, quote: 'agreed to meet Thursday' } } }, flat, G.parseTranscript(flat, ['Mack']), 30);
  assert.equal(blind.items.talk.s, 'unknown');
  assert.deepEqual([blind.of, blind.met, blind.score], [5, 1, 2]);
  /* fewer than four judged items give no score */
  const unsure = { met: true, quote: 'a sentence nobody said on this call' };
  const few = G.scoreCall({ kind: 'discovery', items: { opened: unsure, problem: unsure, impact: unsure, ask: unsure, next: { met: true, quote: 'agreed to meet Thursday' } } }, flat, G.parseTranscript(flat, ['Mack']), 30);
  assert.deepEqual([few.of, few.score], [1, null]);
});

test('across recent sales calls each rubric item shows how often it was met, and the weakest is named only with enough calls', () => {
  const call = (day, next, ask, kind) => ({ kind_row: 'call', sales: kind !== 'delivery', kind: kind || 'discovery', day, score: 6, items: { next: { s: next }, ask: { s: ask }, opened: { s: 'yes' }, problem: { s: 'unknown' }, impact: { s: 'yes' }, talk: { s: 'yes' }, questions: { s: 'yes' }, objection: { s: 'na' } } });
  const calls = [call('2026-12-10', 'no', 'yes'), call('2026-12-09', 'no', 'yes'), call('2026-12-08', 'yes', 'no'), call('2026-12-04', 'no', 'yes'), call('2026-12-02', 'no', 'yes'), call('2026-11-20', 'yes', 'yes'), call('2026-09-01', 'no', 'no'), call('2026-12-11', 'no', 'no', 'delivery')];
  const p = G.callPatterns(calls, TODAY);
  assert.equal(p.calls.length, 6, 'only sales calls of the last 45 days');
  const next = p.items.find((i) => i.key === 'next');
  assert.deepEqual([next.met, next.of, next.missed.length], [2, 6, 4]);
  assert.equal(p.weakest.key, 'next');
  assert.equal(p.items.find((i) => i.key === 'problem').thin, true);
  assert.equal(p.avg, 6);
  assert.equal(G.callPatterns(calls.slice(0, 3), TODAY).weakest, null, 'three calls are too few to name a weakness');
});

test('every symptom the rubric, the team rules and the outside figures point at is one the research covers', () => {
  const keys = new Set(G.SYMPTOMS.map((s) => s.key));
  assert.equal(keys.size, G.SYMPTOMS.length);
  [...G.RUBRIC, ...G.HOUSE, ...G.BENCH].forEach((x) => assert.ok(keys.has(x.sym), x.sym));
  G.SYMPTOMS.forEach((s) => assert.ok(s.label && s.about && s.stage, s.key));
});

/* ---------- the chains ---------- */
const WEEKS = G.weeksOf(TODAY, 8).filter((w) => !w.current);
const spread = (perWeek, make) => WEEKS.flatMap((w, wi) => Array.from({ length: perWeek }, (_, i) => make(G.addDays(w.from, i % 5), wi * 100 + i)));
const weekday = (day) => { const n = new Date(day + 'T12:00:00Z').getUTCDay(); return n >= 1 && n <= 5; };

test('the B2B chain names the short stage with a queue, gives the rate from the stage before, and lists where work sits', () => {
  const who = (id) => ({ name: 'Person ' + id, account: 'Firm ' + id, owner: 'Shruti' });
  const people = Array.from({ length: 300 }, (_, i) => ({ id: String(i), name: 'Person ' + i, priority: '3', li: i < 200 ? 'Connected' : i < 240 ? 'Requested' : '', connected: i < 200, dnc: i === 0 }));
  const chain = G.chainB2B({
    today: TODAY, who, people,
    added: spread(12, (day, i) => ({ id: 'a' + i, name: 'New ' + i, account: 'Co', assigned: 'Shruti', day, counted: true })).concat([{ id: 'x', day: WEEKS[7].from, counted: false }]),
    li: spread(10, (day, i) => ({ contact_id: i, field: 'LI_Connect', to: 'Requested', at: day + 'T15:00:00Z' })).concat(spread(3, (day, i) => ({ contact_id: i, field: 'LI_Connect', to: 'Connected', at: day + 'T15:00:00Z' })), [{ contact_id: 1, field: 'Priority', to: '1', at: WEEKS[7].from + 'T15:00:00Z' }]),
    spoke: {
      since: '2026-10-01', twoFrom: '2026-11-02', coveredTo: WEEKS[7].to, tracked: weekday, goals: { follow: 10, two: 2 },
      followed: spread(20, (day, i) => ({ day, id: String(i % 150), name: 'P', owner: 'Shruti' })), /* 20 a week against 50 */
      two: spread(9, (day, i) => ({ day, id: String(i), name: 'P', owner: 'Shruti' })),
    },
    meetings: spread(14, (day, i) => ({ key: i + '|' + day, day, status: 'held', people: [{ id: i, name: 'P' + i, account: 'F', assigned: 'Mack' }] })).concat([{ key: 'c', day: WEEKS[7].from, status: 'cancelled', people: [{ id: 9 }] }]),
    meetingsFrom: '2026-11-01',
    plan: [{ id: '5', name: 'Five', n: 2, group: 'again', since: 44, last: '2026-11-02', assigned: 'Mack' }, { id: '6', name: 'Six', n: 0, group: 'ask' }, { id: '7', name: 'Seven', n: 1, group: 'recent' }],
    agreements: [
      { kind: 'Referral agreement', partner: 'Signed One', contact_id: '11', account: 'A', account_id: 'acc11', state: 'Signed', sent: '2026-11-03', completed: '2026-11-10' },
      { kind: 'Referral agreement', partner: 'Signed Two', contact_id: '12', account: 'B', account_id: 'acc12', state: 'Signed', sent: '2026-11-04', completed: '2026-11-12' },
      { kind: 'Referral agreement', partner: 'Waiting', contact_id: '13', account: 'C', state: 'Out for signature', sent: '2026-12-01', days_left: -2 },
      { kind: 'MNDA', partner: 'Not counted', contact_id: '14', state: 'Signed', sent: '2026-11-03', completed: '2026-11-04' },
    ],
    rb: [
      { id: 'd1', deal: 'Deal one', account: 'Client', referred: true, fn: false, by: 'Signed One', by_id: '11', status: 'open', stage: 'Discovery', created: '2026-11-20T10:00:00-06:00', modified: '2026-11-21T10:00:00-06:00', amount: 0 },
      { id: 'd2', deal: 'Deal two', account: 'Client', referred: true, fn: false, by: 'Signed One', by_id: '11', status: 'won', stage: 'Closed', created: '2026-11-05T10:00:00-06:00', won_on: '2026-12-02', modified: '2026-12-02T10:00:00-06:00', amount: 5000 },
      { id: 'd3', deal: 'Founder deal', referred: true, fn: true, by_id: '11', status: 'open', created: '2026-11-20T10:00:00-06:00' },
      { id: 'd4', deal: 'Direct deal', referred: false, fn: false, status: 'lost', created: '2026-11-20T10:00:00-06:00' },
    ],
    c90: { from: '2026-11-01', to: '2027-01-31', share: 0.5, weekdaysTotal: 65, tracks: [{ key: 'ref', target: { logged: 15, closed: 3 }, logged: 2, closed: 1 }] },
    follow: [{ id: '20', name: 'Owes', owner: 'Shruti', band: 'Reply owed', lastOurs: '2026-12-01', lastTheirs: '2026-12-10T10:00:00Z', theirsLabel: 'Email' }, { id: '21', name: 'Never', owner: 'Mack', band: 'Ready', lastOurs: null }, { id: '22', name: 'Held', band: 'Hold', lastOurs: null }],
  });
  const st = Object.fromEntries(chain.stages.map((s) => [s.key, s]));
  assert.deepEqual(chain.stages.map((s) => s.key), ['added', 'requested', 'connected', 'followed', 'twoway', 'met', 'sent', 'signed', 'deals', 'won']);
  assert.equal(st.added.state, 'met');
  assert.equal(st.added.total, 96, 'an addition that does not count is left out');
  assert.equal(st.followed.state, 'short');
  assert.equal(st.followed.goalWeek, 50);
  assert.equal(st.followed.ahead, 199, 'connected partners, without the Do Not Contact record');
  assert.equal(st.twoway.state, 'near');
  assert.equal(st.met.state, 'near');
  assert.deepEqual([st.connected.conv.n, st.connected.conv.d], [24, 80]);
  assert.equal(st.requested.state, 'ok', 'no target: read against our own weeks');
  assert.equal(st.signed.state, 'thin');
  assert.deepEqual([st.deals.value, st.deals.target, st.deals.state], [2, 15, 'short']);
  assert.deepEqual([st.won.value, st.won.state], [1, 'short']);
  assert.equal(st.deals.ours.n, 1, 'one of the two signed partners has referred a deal');
  assert.equal(st.met.ours.d, 107, 'held and cancelled meetings of the last 8 weeks');
  assert.deepEqual([chain.constraint.key, chain.constraint.why], ['followed', 'fed']);
  assert.deepEqual(chain.constraint.starved, ['deals'], 'two signed partners cannot feed 15 referred deals: that stage is starved, not the constraint');
  const leaks = Object.fromEntries(chain.leaks.map((l) => [l.key, l.rows.length]));
  assert.deepEqual(leaks, { reply: 1, never: 1, again: 1, out: 1, idle: 1, stalled: 1, noamount: 1 });
  assert.equal(G.verdictOf(chain), 'Held back at Followed up: 20 a week against 50, with 199 waiting in front of it (connected partners).');
  assert.match(G.stageLine(st.followed), /^Followed up: 20 a week against 50 over 4 finished weeks/);
});

test('a week the follow-up log has not been written up for is not counted as a miss', () => {
  const sp = { since: '2026-10-01', twoFrom: '2026-11-02', coveredTo: WEEKS[6].to, tracked: weekday, goals: { follow: 10, two: 2 }, followed: WEEKS.slice(0, 7).flatMap((w) => Array.from({ length: 50 }, (_, i) => ({ day: G.addDays(w.from, i % 5), id: String(i) }))), two: [] };
  const chain = G.chainB2B({ today: TODAY, spoke: sp });
  const f = chain.stages.find((s) => s.key === 'followed');
  assert.equal(f.series[7].pending, true);
  assert.equal(f.state, 'met');
  /* a holiday week carries the target of its tracked days only */
  const short = { ...sp, tracked: (d) => weekday(d) && d !== WEEKS[6].from };
  assert.equal(G.chainB2B({ today: TODAY, spoke: short }).stages.find((s) => s.key === 'followed').goalWeek, 47.5);
  /* a week with no tracked day at all is not judged: the four weeks before it are */
  const off = G.chainB2B({ today: TODAY, spoke: { ...sp, coveredTo: WEEKS[7].to, tracked: (d) => weekday(d) && !(d >= WEEKS[7].from && d <= WEEKS[7].to) } }).stages.find((s) => s.key === 'followed');
  assert.deepEqual([off.series[7].off, off.goalWeek, off.weeks, off.state], [true, 50, 4, 'met']);
  assert.match(G.chainB2B({ today: TODAY }).note, /follow-up log has not loaded/);
});

test('the Founder Network chain counts a person once a week and takes its weekly goals from Founder Network Today', () => {
  const day = WEEKS[7].from;
  const rows = [
    { id: '1', name: 'One', company: 'A', owner: 'Mack', touches: [{ dir: 'out', day }, { dir: 'out', day: G.addDays(day, 2) }, { dir: 'in', day: G.addDays(day, 3) }], meetDays: [G.addDays(day, 4)], intros: [{ day, name: 'Newcomer' }] },
    { id: '2', name: 'Two', company: 'B', owner: 'Mack', touches: [{ dir: 'out', day }, { dir: 'both', day: WEEKS[6].from }], meetDays: [], intros: [] },
  ];
  const chain = G.chainFN({ today: TODAY, fn: { rows, goals: { touched: 40, twoWay: 15, meetings: 8, intros: 2 }, stages: { 'Two-way': 6, Met: 3 }, lists: { owe: [{ id: '1', name: 'One', detail: 'Reply owed' }], needs: [] } }, rb: [], c90: null });
  const st = Object.fromEntries(chain.stages.map((s) => [s.key, s]));
  assert.equal(st.touched.series[7].n, 2, 'two messages to one person in a week are one');
  assert.equal(st.touched.series[6].n, 1);
  assert.equal(st.twoway.series[7].n, 1);
  assert.equal(st.touched.goalWeek, 40);
  assert.equal(st.touched.state, 'short');
  assert.equal(st.met.ahead, 6);
  assert.equal(st.twoway.ahead, 1, 'person 2 was written to and has not answered since');
  assert.equal(st.deals.state, 'thin');
  assert.deepEqual(chain.leaks.map((l) => l.key), ['owe']);
  assert.deepEqual([chain.constraint.key, chain.constraint.why], ['touched', 'upstream'], 'every later stage has too few people in front of it, so the start is the place to work');
});

test('a signed partner whose referrals count on the Founder Network chain has still referred', () => {
  const ag = (partner, id) => ({ kind: 'Referral agreement', partner, contact_id: id, account_id: 'acc' + id, state: 'Signed', sent: '2026-11-03', completed: '2026-11-10' });
  const chain = G.chainB2B({ today: TODAY, agreements: [ag('One', '11'), ag('Two', '12'), ag('Three', '13')],
    rb: [{ id: 'd1', deal: 'A', referred: true, fn: true, by_id: '11', status: 'open', created: '2026-11-20T10:00:00-06:00' }, { id: 'd2', deal: 'B', referred: true, fn: false, by_id: null, by_account_id: 'acc12', status: 'lost', created: '2026-11-20T10:00:00-06:00' }] });
  const by = Object.fromEntries(chain.leaks.map((l) => [l.key, l.rows.map((r) => r.name)]));
  assert.deepEqual(by.idle, ['Three']);
  assert.deepEqual([chain.stages.find((s) => s.key === 'deals').ours.n, chain.stages.find((s) => s.key === 'deals').ours.d], [2, 3]);
  assert.equal(chain.stages.find((s) => s.key === 'deals').value, 1, 'the stage itself still counts its own track');
});

test('the ICP chain is paced over the period its targets run for when the page gives one', () => {
  const funnel = [{ campaign: 'icp', step: 'meetings', value: 10, target: 40 }];
  const chain = G.chainICP({ today: TODAY, funnel, period: { share: 0.5, weeks: 24, label: 'Aug 17 to Jan 31, 2027', by: 'by Jan 31' } });
  const s = chain.stages.find((x) => x.key === 'meetings');
  assert.deepEqual([s.expected, s.goalText, s.period], [20, '40 by Jan 31', 'Aug 17 to Jan 31, 2027']);
  assert.match(chain.note, /targets for Aug 17 to Jan 31, 2027/);
});

test('the ICP chain is paced against the yearly tracker and says so', () => {
  const funnel = [['accounts', 480, 500], ['total', 900, 2000], ['invited', 600, null], ['connected', 300, 1000], ['met1', 40, null], ['meetings', 60, 300], ['met4', 5, 150], ['deals', 4, 18], ['won', 1, null]].map(([step, value, target]) => ({ campaign: 'icp', step, value, target }));
  const chain = G.chainICP({
    today: TODAY, funnel: funnel.concat([{ campaign: 'rp', step: 'total', value: 9, target: 100 }]),
    people: [{ id: '1', name: 'Exec', title: 'COO', priority_label: 'P1', li_status: 'Connected', meetings: 0 }, { id: '2', name: 'Met', li_status: 'Connected', meetings: 2, priority_label: 'P1' }, { id: '3', name: 'Pending', li_status: 'Requested', priority_label: 'P3' }],
    accounts: [{ id: 'a', Account_Name: 'Thin Co', Count_of_associated_Contacts: 1 }, { id: 'b', Account_Name: 'Full Co', Count_of_associated_Contacts: 6 }],
    meetings: [{ when: WEEKS[7].from + 'T15:00:00Z', contact: 'Met', title: 'Intro' }],
    deals: [{ id: 'd', deal: 'ICP deal', stage: 'Discovery', open: true, created: '2026-10-01T10:00:00Z', updated: '2026-10-02T10:00:00Z', amount: 0 }],
  });
  const st = Object.fromEntries(chain.stages.map((s) => [s.key, s]));
  assert.equal(st.accounts.state, 'met');
  assert.equal(st.contacts.state, 'short');
  assert.equal(st.connected.ahead, 600);
  assert.deepEqual([st.connected.ours.n, st.connected.ours.d], [300, 600]);
  assert.equal(st.won.state, 'bare', 'no target and no dated history: a count, never a verdict');
  assert.equal(st.meetings.series[7].n, 1);
  assert.equal(chain.constraint.why, 'fed');
  assert.deepEqual(chain.leaks.map((l) => [l.key, l.rows.length]), [['nevermet', 1], ['pending', 1], ['thin', 1], ['stalled', 1]]);
  assert.match(chain.note, /yearly tracker/);
});

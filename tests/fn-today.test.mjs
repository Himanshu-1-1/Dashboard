/* Founder Network Today rules, on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../artifact/fn-engine.js');
const T = require('../artifact/fn-today.js');
require('../artifact/follow-rank.js');

const TODAY = '2026-12-07';
const X = (over = {}) => Object.assign({
  digest: new Map(), ff: new Map(), meetings: new Map(), twoway: new Map(), liExports: [],
  introsBy: new Map(), referredBy: new Map(), notesFor: () => [], noteItems: new Map(),
}, over);
const founder = (over = {}) => {
  const f = Object.assign({ id: 'z:1', name: 'Pat Doe', company: 'Acme', title: 'Founder', linkedin: '', zoho: { id: '1' }, inFN: true, priority: '1', owner: 'Mack',
    dnc: false, identities: [], activities: [], notes: [], tgActions: [], issues: [], outlook: null, linkedinConn: null, liDm: null }, over);
  f.facts = E.facts(f, TODAY);
  f.actions = over.actions || [];
  return f;
};

test('day math: weekdays and Mondays', () => {
  assert.equal(T.weekdaysBetween('2026-12-05', '2026-12-18'), 10);
  assert.equal(T.mondayOf('2026-12-06'), '2026-11-30');
  assert.equal(T.mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(T.addDays('2026-12-31', 1), '2027-01-01');
});

test('a message from them with nothing back is a reply owed, first in the queue', () => {
  const dg = new Map([['1', { last: { m365_mail: { at: '2026-12-03T15:00:00Z', dir: 'inbound' } } }]]);
  const r = T.readFounder(founder(), X({ digest: dg }), E, TODAY);
  assert.equal(r.owed.who, 'ours');
  const acts = T.actionsOf(r, E, TODAY);
  assert.equal(acts[0].type, 'Reply owed');
  assert.equal(acts[0].group, 'commit');
});

test('our reply after theirs clears it', () => {
  const dg = new Map([['1', { last: { m365_mail: { at: '2026-12-03T15:00:00Z', dir: 'inbound' }, telegram: { at: '2026-12-04T15:00:00Z', dir: 'outbound' } } }]]);
  const r = T.readFounder(founder(), X({ digest: dg }), E, TODAY);
  assert.notEqual(r.owed && r.owed.who, 'ours');
  assert.ok(!T.actionsOf(r, E, TODAY).some((a) => a.type === 'Reply owed'));
});

test('stages are the relationship only: known, two-way, met, not a fit; introductions never move the stage', () => {
  const met = founder({ activities: [{ type: 'Meeting', held: true, day: '2026-11-01', source: 'Zoho CRM' }] });
  assert.equal(T.readFounder(met, X(), E, TODAY).stage, 'Met');
  const q = founder({ activities: met.activities, linkedinConn: { fit: 'A', ties: [] } });
  assert.equal(T.readFounder(q, X(), E, TODAY).stage, 'Met');
  const one = T.readFounder(founder(), X({ introsBy: new Map([['1', [{ Created_Time: '2026-11-20T10:00:00-06:00', Full_Name: 'A B' }]]]) }), E, TODAY);
  assert.equal(one.stage, 'Known');
  assert.equal(one.intros.length, 1);
  assert.equal(T.readFounder(founder({ linkedinConn: { fit: 'X', ties: [] } }), X(), E, TODAY).stage, 'Not a fit');
  assert.ok(!T.STAGES.includes('Partner-qualified'));
});

test('after a meeting the move follows the role: no role asks to set one, a pursued referral partner gets the agreement', () => {
  const acts = [{ type: 'Meeting', held: true, day: '2026-10-01', source: 'Zoho CRM' }];
  const moveOf = (z) => T.actionsOf(T.readFounder(founder({ activities: acts, zoho: Object.assign({ id: '1' }, z) }), X(), E, TODAY), E, TODAY).find((a) => a.move);
  const none = moveOf({ Relationship_Type: 'Founder Network' });
  assert.equal(none.type, 'Set their role');
  assert.match(none.why, /What the records suggest|Nothing on record/);
  assert.equal(moveOf({ Relationship_Type: 'Founder Network, Referral Partner' }).type, 'Send agreement');
  assert.equal(moveOf({ Relationship_Type: 'Founder Network, Employee/Contractor' }).type, 'Send the MNDA');
  const adv = moveOf({ Relationship_Type: 'Founder Network, Private Advisor' });
  assert.equal(adv.type, 'Book the next talk');
  assert.match(adv.text, /advice/);
  /* a client with no deal is under Possible deals, never a queue item or a clean-up row */
  const cl = T.actionsOf(T.readFounder(founder({ activities: acts, zoho: { id: '1', Relationship_Type: 'Founder Network, Client' } }), X(), E, TODAY), E, TODAY);
  assert.ok(!cl.some((a) => a.type === 'Create the deal' || a.type === 'Add a role'));
});

test('suggestions leave out teammates and clients and count them', () => {
  const rows = [
    { url: 'https://www.linkedin.com/in/meera-t', name: 'Meera Thacker', calls: 3 },
    { url: 'https://www.linkedin.com/in/greg-h', name: 'Greg Hackbart', zoho_id: '9', calls: 5 },
    { url: 'https://www.linkedin.com/in/sam-k', name: 'Sam King', calls: 1 },
  ];
  const S = T.suggestions({ networks: [['Mack', rows]], twoway: new Map(), liDm: new Map(), today: TODAY,
    exclude: (x) => (x.name === 'Meera Thacker' ? 'team' : x.zid === '9' ? 'client' : null) });
  assert.deepEqual(S.map((x) => x.name), ['Sam King']);
  assert.deepEqual(S.left, { team: 1, client: 1 });
});

test('known and never contacted: due, dormant when a strong fit, and gets a reconnect', () => {
  const r = T.readFounder(founder(), X(), E, TODAY);
  assert.equal(r.stage, 'Known');
  assert.equal(r.due, true);
  assert.equal(r.dormant, true);
  assert.equal(T.actionsOf(r, E, TODAY).filter((a) => a.group !== 'fix')[0].type, 'Reconnect');
});

test('warmth decays by half every 90 days', () => {
  const now = T.warmthOf([{ day: TODAY, kind: 'meeting', dir: 'both' }], TODAY).score;
  const old = T.warmthOf([{ day: '2026-09-08', kind: 'meeting', dir: 'both' }], TODAY).score;
  assert.equal(now, 30);
  assert.equal(old, 15);
});

test('a follow-up is owed two days after a meeting with nothing sent since', () => {
  const f = founder({ activities: [{ type: 'Meeting', held: true, day: '2026-12-03', source: 'Zoho CRM' }] });
  const acts = T.actionsOf(T.readFounder(f, X(), E, TODAY), E, TODAY);
  assert.ok(acts.some((a) => a.type === 'Follow up'));
});

test('the queue keeps room for next moves however many commitments there are', () => {
  const r = { name: 'x', dormant: false };
  const commits = Array.from({ length: 20 }, (_, i) => ({ group: 'commit', type: 'Reply owed', age: i, r, key: 'c' + i }));
  const moves = Array.from({ length: 10 }, (_, i) => ({ group: 'advance', type: 'Reconnect', score: 50 - i, r: { name: 'm' + i, dormant: i > 7 }, key: 'm' + i }));
  const q = T.queueOf([...commits, ...moves]);
  assert.equal(q.commits.length, 20);
  assert.equal(q.shown.length, T.SET.minMoves);
  assert.ok(q.shown.filter((a) => a.r.dormant).length >= 2);
});

test('next moves: a client comes before a partner, a partner before the rest, whatever the score', () => {
  const mk = (name, keys, score) => ({ group: 'advance', type: 'Reconnect', score, key: name, r: { name, dormant: false, roles: keys.map((key) => ({ key })) } });
  const q = T.queueOf([mk('plain', [], 90), mk('partner', ['b2b'], 70), mk('client', ['client'], 20), mk('client2', ['client', 'b2b'], 40)]);
  assert.deepEqual(q.moves.map((a) => a.r.name), ['client2', 'client', 'partner', 'plain']);
});

const FEED = () => ({
  people: [
    { id: 'us', name: 'Mack Akhani', rel: 'internal' },
    { id: 'pat', name: 'Pat Doe', rel: 'partner', zoho_id: '1' },
    { id: 'x', name: 'Someone Else', rel: 'prospect' },
  ],
  items: [
    { id: 'm1', src: 'm365_mail', at: '2026-12-01T15:00:00Z', p: [['us', 'sender'], ['pat', 'to']], text: '' },
    { id: 'm2', src: 'm365_mail', at: '2026-12-03T15:00:00Z', p: [['pat', 'sender'], ['us', 'to']], text: 'Can you send the deck?' },
    { id: 'm3', src: 'm365_mail', at: '2026-12-02T15:00:00Z', p: [['x', 'sender'], ['pat', 'cc']], text: '' },
    { id: 't1', src: 'telegram', at: '2026-12-04T15:00:00Z', p: [['us', 'sender']], text: 'Spoke about Pat Doe today, wants an intro' },
    { id: 't2', src: 'telegram', at: '2026-12-04T16:00:00Z', p: [['us', 'sender']], text: 'Pat called, Doe Industries is a client' },
  ],
  commitments: [
    { id: 'c1', iid: 'm2', owner: 'us', who: 'pat', status: 'open', text: 'Send Pat the capability deck', quote: 'I will send the deck', at: '2026-12-03T16:00:00Z' },
    { id: 'c2', iid: 'm2', owner: 'pat', who: 'us', status: 'open', text: 'Pat sends a list', at: '2026-12-03T16:00:00Z' },
    { id: 'c3', iid: 'm2', owner: 'us', who: 'pat', status: 'done', text: 'Old', at: '2026-11-03T16:00:00Z' },
  ],
});

test('the full Chief of Staff history: direction per email, a reply owed, a third party is not us', () => {
  const fx = T.feedIndex(FEED(), [{ zid: '1', keys: ['pat doe'] }]);
  const t = fx.touches.get('1');
  assert.deepEqual(t.map((x) => x.dir).sort(), ['in', 'out']);
  const r = T.readFounder(founder(), X({ feed: fx }), E, TODAY);
  assert.equal(r.owed.who, 'ours');
  assert.equal(r.owed.ch, 'Email');
});

test('Telegram: a full name is a mention, never contact; a first name alone is not', () => {
  const fx = T.feedIndex(FEED(), [{ zid: '1', keys: ['pat doe'] }]);
  assert.equal(fx.mentions.get('1').length, 1);
  const r = T.readFounder(founder(), X({ feed: fx }), E, TODAY);
  assert.ok(!r.touches.some((x) => x.ch === 'Telegram'));
  assert.match(r.timingWhy || '', /Team discussed on Telegram/);
});

test('a name two founders share is never guessed between', () => {
  const fx = T.feedIndex(FEED(), [{ zid: '1', keys: ['pat doe'] }, { zid: '2', keys: ['pat doe'] }]);
  assert.equal(fx.mentions.size, 0);
});

test('open commitments we made become We promised; theirs and closed ones do not', () => {
  const fx = T.feedIndex(FEED(), [{ zid: '1', keys: ['pat doe'] }]);
  const r = T.readFounder(founder(), X({ feed: fx }), E, TODAY);
  const acts = T.actionsOf(r, E, TODAY).filter((a) => a.type === 'We promised');
  assert.equal(acts.length, 1);
  assert.equal(acts[0].text, 'Send Pat the capability deck');
});

test('a promise for a day of its own is not on the list before the day before it', () => {
  const on = (due) => { const f = FEED(); f.commitments[0].due = due; return T.actionsOf(T.readFounder(founder(), X({ feed: T.feedIndex(f, [{ zid: '1', keys: ['pat doe'] }]) }), E, TODAY), E, TODAY).some((a) => a.type === 'We promised'); };
  const day = (n) => new Date(Date.parse(TODAY + 'T17:00:00Z') + n * 864e5).toISOString();
  assert.deepEqual([on(day(8)), on(day(2)), on(day(1)), on(day(0)), on(day(-3)), on(null)], [false, false, true, true, true, true]);
});

test('Fireflies action items: only the lines under our side, timestamps dropped', () => {
  const lines = T.ourCallActions('**Mack Akhani**\nSend proposal (03:40)\nBook follow-up (12:00)\n\n**Pat Doe**\nSign NDA (05:00)');
  assert.deepEqual(lines, ['Send proposal', 'Book follow-up']);
  /* inside the follow-up window the call's items say how to follow up */
  const recent = new Map([['1', [{ at: '2026-11-30T15:00:00Z', title: 'Intro', actions: '**Mack Akhani**\nSend proposal (03:40)' }]]]);
  const fu = T.actionsOf(T.readFounder(founder(), X({ ff: recent }), E, TODAY), E, TODAY).find((x) => x.type === 'Follow up');
  assert.match(fu.next, /Send proposal/);
  /* past it, with nothing sent since, they become the founder's next move */
  const older = new Map([['1', [{ at: '2026-11-10T15:00:00Z', title: 'Intro', actions: '**Mack Akhani**\nSend proposal (03:40)' }]]]);
  const a = T.actionsOf(T.readFounder(founder(), X({ ff: older }), E, TODAY), E, TODAY).find((x) => x.type === 'From the call');
  assert.equal(a.text, 'Send proposal');
});

test('suggested for Founder Network: 5 from them and 3 from us, a call, or a recommendation; FN and B2B left out', () => {
  const row = (o) => Object.assign({ url: 'https://www.linkedin.com/in/' + o.s, name: o.s, position: 'Owner', company: 'Co', crm: null, fit: 'B', calls: 0, ties: [] }, o);
  const S = T.suggestions({
    networks: [['Mack', [row({ s: 'a' }), row({ s: 'b' }), row({ s: 'c', calls: 2 }), row({ s: 'd', ties: ['They recommended Mack'] }), row({ s: 'e', crm: 'fn', calls: 3 }), row({ s: 'f', crm: 'b2b', calls: 3 }), row({ s: 'g', ties: ['They endorsed Mack'] })]],
      ['Shruti', [row({ s: 'b', dm: JSON.stringify({ n_in: 6, n_out: 3, last: '2026-11-30' }) })]]],
    twoway: new Map([['a', [{ who: 'mack', n_in: 4, n_out: 9, last_in: '2026-11-20' }]]]),
    liDm: new Map(), today: TODAY,
  });
  assert.deepEqual(S.map((x) => x.slug).sort(), ['b', 'c', 'd']);
  assert.match(S.find((x) => x.slug === 'b').why[0], /6 messages from them, 3 replies from us/);
});

test('roles: agreed from the record, pursued until then, labels and fixes', () => {
  const site = T.siteIndex([{ site: 'Tech Transpire', name: 'Dr. Ann Lee, Ed.D', linkedin: 'https://www.linkedin.com/in/annlee/' }]);
  const R = (rt, ctx = {}) => T.rolesOf({ Relationship_Type: rt }, Object.assign({ deals: [], agreements: [], site, b2bTagged: false, linkedin: '', name: 'Pat Doe', inFN: true }, ctx));
  const c = R('Founder Network, Client');
  assert.equal(c.roles[0].state, 'pursued');
  assert.equal(R('Client', { deals: [{ Deal_Name: 'X', Deal_Type: 'Fixed Bid', Stage: 'Identify' }] }).roles[0].state, 'agreed');
  assert.equal(R('Referral Partner', { agreements: [{ kind: 'Referral agreement', state: 'Signed' }] }).roles[0].state, 'agreed');
  assert.equal(R('Platform Provider', { deals: [{ Deal_Type: 'Platform Provider Agreement', Stage: 'Discovery' }] }).roles[0].state, 'pursued');
  assert.equal(R('Platform Provider', { deals: [{ Deal_Type: 'Platform Provider Agreement', Stage: 'Closed' }] }).roles[0].state, 'agreed');
  const emp = R('Employee/Contractor, Personal');
  assert.equal(emp.roles[0].label, 'Future employee');
  assert.equal(R('Employee/Contractor', { agreements: [{ kind: 'MNDA', state: 'Signed' }] }).roles[0].state, 'agreed');
  assert.equal(R('Advisor', { name: 'Ann Lee' }).roles[0].state, 'agreed');
  assert.equal(R('Advisor', { linkedin: 'https://linkedin.com/in/annlee' , name: 'A. Lee' }).roles[0].state, 'agreed');
  assert.equal(R('Advisor').roles[0].state, 'pursued');
  assert.equal(R('Advisor', { site: null }).roles[0].evidence, 'The website check did not run in this build');
  const priv = R('Private Advisor');
  assert.equal(priv.roles[0].state, 'agreed'); assert.equal(priv.roles[0].label, 'Advisor (private)');
  assert.equal(R('Introducer').roles[0].state, 'label');
  assert.equal(R('Founder Network').qa, true);
  assert.equal(R('Founder Network', { b2bTagged: true }).roles[0].key, 'b2b');
  assert.equal(R('Founder Network', { deals: [{ Deal_Type: 'SaaS', Stage: 'Identify', Deal_Name: 'Y' }] }).fixes[0].role, 'client');
  assert.ok(R('Client, Referral Partner').angles > R('Referral Partner').angles);
  assert.ok(R('Client').angles > R('Referral Partner').angles);
  assert.ok(R('Referral Partner').angles > R('Advisor').angles);
});

test('more angles rank higher, client above partner', () => {
  const mk = (rt) => T.readFounder(founder({ zoho: { id: '1', Relationship_Type: rt } }), X(), E, TODAY).score;
  assert.ok(mk('Founder Network, Client, Referral Partner') > mk('Founder Network, Client'));
  assert.ok(mk('Founder Network, Client') > mk('Founder Network, Referral Partner'));
  assert.ok(mk('Founder Network, Referral Partner') > mk('Founder Network, Advisor'));
});

test('step in on a B2B handoff: unanswered two weeks, or a month of silence after talking', () => {
  const r = (out, inn) => ({ lastOut: out ? { day: out, ch: 'LinkedIn' } : null, lastIn: inn ? { day: inn, ch: 'LinkedIn' } : null });
  assert.equal(T.stepInOf(r('2026-11-20', '2026-11-18'), TODAY).length, 1);
  assert.equal(T.stepInOf(r('2026-12-01', '2026-11-30'), TODAY).length, 0);
  assert.equal(T.stepInOf(r(null, '2026-10-01'), TODAY).length, 1);
  assert.equal(T.stepInOf(r(null, null), TODAY).length, 0);
  /* silence older than 120 days is a dormant relationship, not a handoff going cold */
  assert.equal(T.stepInOf(r('2026-06-01', '2026-05-01'), TODAY).length, 0);
});

test('possible deals come from the daily review only: a Client role with no deal is no signal, a covered need is set apart', () => {
  const rows = [
    { kind: 'run', at: '2026-12-06T10:41:00Z', records: 4, people: 2, pending: 0, feed: true },
    { kind: 'need', zid: '1', need: 'Invoicing on spreadsheets', implied: true, conf: 'high', covered: null, last: '2026-12-03T15:00:00Z', ev: [{ src: 'Call', at: '2026-12-03T15:00:00Z', quote: 'month end takes a week' }] },
    { kind: 'need', zid: '1', need: 'CRM move to Zoho', implied: false, conf: 'high', covered: { id: 'd1', name: 'CRM migration', stage: 'Discovery' }, last: '2026-12-01T15:00:00Z', ev: [{ src: 'Email', at: '2026-12-01T15:00:00Z', quote: 'send a quote' }] },
    { kind: 'need', zid: '1', need: 'Too old to show', implied: false, conf: 'high', covered: null, last: '2026-06-01T15:00:00Z', ev: [{ src: 'Email', at: '2026-06-01T15:00:00Z', quote: 'old' }] },
    { kind: 'unmatched', key: 'u1', need: 'Dispatch app rebuild', quote: 'rebuild our dispatch app', at: '2026-12-02T15:00:00Z', src: 'Call', link: 'https://app.fireflies.ai/view/x' },
  ];
  const S = T.signalIndex(rows);
  assert.equal(S.unmatched.length, 1);
  assert.equal(S.run.records, 4);
  const r = T.readFounder(founder({ zoho: { id: '1', Relationship_Type: 'Founder Network, Client' } }), X(), E, TODAY);
  const out = T.dealSignalsOf(r, S, TODAY);
  assert.deepEqual(out.open.map((x) => x.sig.need), ['Invoicing on spreadsheets']);
  assert.deepEqual(out.covered.map((x) => x.sig.need), ['CRM move to Zoho']);
  /* Client in Relationship Type with nothing said is not a possible deal any more */
  const quiet = T.readFounder(founder({ zoho: { id: '2', Relationship_Type: 'Founder Network, Client' } }), X(), E, TODAY);
  assert.equal(T.dealSignalsOf(quiet, S, TODAY).open.length, 0);
  /* no review in the build: nothing, not an error */
  assert.equal(T.signalIndex(undefined).run, null);
});

test('Referral Partner and Platform Provider each need their own deal; Client does not', () => {
  const need = (rt, deals) => T.rolesOf({ Relationship_Type: rt }, { deals, agreements: [], inFN: true }).fixes.map((f) => f.deal).filter(Boolean);
  assert.deepEqual(need('Founder Network, Referral Partner', []), ['partner']);
  assert.deepEqual(need('Founder Network, Referral Partner', [{ Deal_Type: 'Reseller/ Referral Partner', Stage: 'Identify' }]), []);
  assert.deepEqual(need('Founder Network, Platform Provider', []), ['platform']);
  assert.deepEqual(need('Founder Network, Platform Provider', [{ Deal_Type: 'Platform Provider Agreement', Stage: 'Discovery' }]), []);
  assert.deepEqual(need('Founder Network, Client', []), []);
});

test('a roster message naming four founders is not a mention; numbers and links are scrubbed from the snippet', () => {
  const feed = FEED();
  feed.items.push({ id: 't3', src: 'telegram', at: '2026-12-05T15:00:00Z', p: [['us', 'sender']], text: 'Ann Lee Bo Kim Cy Wu Pat Doe' });
  feed.items.push({ id: 't4', src: 'telegram', at: '2026-12-05T16:00:00Z', p: [['us', 'sender']], text: 'Pat Doe 615 319 3709 https://linkedin.com/in/patdoe' });
  const fx = T.feedIndex(feed, [{ zid: '1', keys: ['pat doe'] }, { zid: '2', keys: ['ann lee'] }, { zid: '3', keys: ['bo kim'] }, { zid: '4', keys: ['cy wu'] }]);
  assert.equal(fx.mentions.get('2'), undefined);
  assert.equal(fx.mentions.get('1')[0].text, 'Pat Doe [number] [link]');
});

test('a commitment over a month old asks to be closed, not chased', () => {
  const feed = FEED(); feed.commitments[0].at = '2026-10-20T16:00:00Z';
  const r = T.readFounder(founder(), X({ feed: T.feedIndex(feed, [{ zid: '1', keys: ['pat doe'] }]) }), E, TODAY);
  const a = T.actionsOf(r, E, TODAY).find((x) => x.key === 'cos:c1');
  assert.equal(a.group, 'fix');
});

test('urgency: a need they asked for in the last 30 days and no open deal ranks them higher; an old or covered need does not', () => {
  const sig = (over) => ({ signals: T.signalIndex([Object.assign({ kind: 'need', zid: '1', need: 'Payroll help', last: '2026-12-01T10:00:00Z', ev: [{ quote: 'q' }] }, over)]) });
  const base = T.readFounder(founder(), X(), E, TODAY);
  const asked = T.readFounder(founder(), X(sig({})), E, TODAY);
  const implied = T.readFounder(founder(), X(sig({ implied: true })), E, TODAY);
  const old = T.readFounder(founder(), X(sig({ last: '2026-10-01T10:00:00Z' })), E, TODAY);
  const covered = T.readFounder(founder(), X(sig({ covered: { id: 'd1' } })), E, TODAY);
  assert.ok(asked.score > implied.score && implied.score > base.score);
  assert.equal(old.score, base.score);
  assert.equal(covered.score, base.score);
  assert.equal(asked.urgent.need, 'Payroll help');
  const w = T.SET.weights; assert.equal(Math.round(Object.values(w).reduce((a, b) => a + b, 0) * 100), 100);
});

test("Mack's view: scope split by B2B, follow-ups missed by Priority, Priority 5 to review, Telegram people not in Zoho", () => {
  const B2B = 'May 2026 - 100 B2B';
  const mail = (day) => [{ type: 'Email', day, twoWay: false }];
  const f1 = founder({ id: 'z:1', zoho: { id: '1', Relationship_Type: 'Founder Network' }, priority: '1', activities: mail('2026-10-01') });
  const f2 = founder({ id: 'z:2', name: 'Sam Roe', zoho: { id: '2', Relationship_Type: 'Founder Network' }, priority: '1', activities: mail('2026-12-01') });
  const f3 = founder({ id: 'z:3', name: 'Lee Poe', zoho: { id: '3', Relationship_Type: 'Founder Network' }, priority: '' });
  const f4 = founder({ id: 'z:4', name: 'Kim Woe', zoho: { id: '4', Relationship_Type: 'Founder Network, Referral Partner', Tag: B2B }, priority: '3' });
  const tg = founder({ id: 'tg:Ravi Kumar', name: 'Ravi Kumar', zoho: null, inFN: false, identities: [{ source: 'Telegram', record: 'Ravi Kumar' }],
    activities: [{ source: 'Telegram', type: 'Telegram message', day: '2026-11-20' }], issues: [{ type: 'Missing from Zoho', fix: 'Add the contact in Zoho', severity: 'high' }] });
  const tgNot = founder({ id: 'tg:Bank', name: 'Bank', zoho: null, inFN: false, identities: [{ source: 'Telegram', record: 'Bank' }], issues: [{ type: 'Missing from Zoho', severity: 'low' }] });
  const model = { all: [f1, f2, f3, f4, tg, tgNot] };
  const run = (scope) => T.build({ model, d: {}, today: TODAY, E, notesApi: null, owner: '', role: '', scope });
  const m = run();
  assert.equal(m.scope, 'fn');
  assert.deepEqual(m.scopeCounts, { fn: 3, b2b: 1, all: 4 });
  assert.equal(m.rows.length, 3);
  assert.deepEqual(run('b2b').rows.map((r) => r.zid), ['4']);
  assert.equal(run('all').rows.length, 4);
  const p1 = m.missed.find((x) => x.p === '1');
  assert.deepEqual(p1.list.map((r) => r.zid), ['1']);
  assert.equal(p1.talked, 2);
  assert.equal(p1.dormant.length, 0);
  assert.deepEqual(m.priorityReview.map((r) => r.zid), ['3']);
  assert.deepEqual(m.tgMissing.map((x) => x.name), ['Ravi Kumar']);
  assert.equal(m.tgMissing[0].last, '2026-11-20');
  assert.ok(m.combos.some((c) => c.label === 'No role set' && c.list.length === 3));
});

test('an email from them with no text (a meeting response) is contact, never a reply owed', () => {
  const f = FEED();
  f.items = f.items.filter((it) => it.src !== 'm365_mail').concat([
    { id: 'a1', src: 'm365_mail', at: '2026-12-01T15:00:00Z', p: [['us', 'sender'], ['pat', 'to']], text: 'Sending the invite.' },
    { id: 'a2', src: 'm365_mail', at: '2026-12-03T15:00:00Z', p: [['pat', 'sender'], ['us', 'to']], text: '' },
  ]);
  const fx = T.feedIndex(f, [{ zid: '1', keys: ['pat doe'] }]);
  const r = T.readFounder(founder(), X({ feed: fx }), E, TODAY);
  assert.ok(!(r.owed && r.owed.who === 'ours' && r.owed.ch === 'Email'));
});

test('tgCandidates: a written last-name start must match, and decides strength', () => {
  const zs = [
    { id: '1', First_Name: 'Sreekar', Last_Name: 'Pasupureddi', Title: 'Lead Agile Coach', Account_Name: 'Humana' },
    { id: '2', First_Name: 'Sreekar', Last_Name: 'Reddy' },
  ];
  const c = T.tgCandidates({ name: 'Sreekar P' }, zs);
  assert.equal(c.cands.length, 1); assert.equal(c.cands[0].z.id, '1'); assert.equal(c.strong, true);
  assert.equal(T.tgCandidates({ name: 'Sreekar Q' }, zs).cands.length, 0);
});

test('tgCandidates: bracket hints rank by company or title; Founder Network alone is strong only when unique', () => {
  const zs = [
    { id: '1', First_Name: 'Pranav', Last_Name: 'Shingala', Account_Name: { name: 'Cope Equities' } },
    { id: '2', First_Name: 'Pranav', Last_Name: 'Patel', Relationship_Type: 'Founder Network' },
    { id: '3', First_Name: 'Maitri', Last_Name: 'Shah', Relationship_Type: 'Founder Network' },
    { id: '4', First_Name: 'Mike', Last_Name: 'One' }, { id: '5', First_Name: 'Mike', Last_Name: 'Two' },
  ];
  const p = T.tgCandidates({ name: 'Pranav (COPE DFW)' }, zs);
  assert.equal(p.cands[0].z.id, '1'); assert.equal(p.strong, true);
  assert.equal(T.tgCandidates({ name: 'Maitri' }, zs).strong, true);
  const mk = T.tgCandidates({ name: 'Mike “Magic Mike” (Fiserv)' }, zs);
  assert.equal(mk.total, 2); assert.equal(mk.strong, false);
  assert.equal(T.tgCandidates({ name: 'Elie Abo…' }, [{ id: '9', First_Name: 'Elie', Last_Name: 'Aboujawde' }]).strong, true);
  assert.equal(T.tgCandidates({ name: "Sushil's boss" }, [{ id: '8', First_Name: 'Sushil', Last_Name: 'X' }]).cands.length, 0);
  assert.equal(T.tgCandidates({ name: 'Maitri' }, zs, { isStaff: (z) => z.id === '3' }).cands.length, 0);
});

test('tgCandidates: a hint plus Founder Network never stands in for a last-name match', () => {
  const zs = [{ id: '1', First_Name: 'John', Last_Name: 'Hollar', Title: 'Chief Executive Officer', Relationship_Type: 'Founder Network' }];
  assert.equal(T.tgCandidates({ name: 'John McKeon', title: 'Chief Technology Officer' }, zs).cands.length, 0);
});

test('reviewOf: Priority follows where they stand (1 interested or helping, 3 talked business, 5 not yet), 99 kept, Founder Network only', () => {
  const T0 = '2026-12-08';
  const mk = (name, priority, extra = {}) => ({ zid: name, name, priority, f: { inFN: true }, sinceTouch: null, lastTouch: null, meetDays: [], intros: [], deals: [], roles: [], ...extra });
  const rows = [
    mk('intro', '5', { intros: [{ kind: 'Introduced', who: 'Ana Ray', day: '2026-06-01' }] }),
    mk('oldIntro', '5', { intros: [{ kind: 'Introduced', who: 'Old One', day: '2025-06-01' }] }),
    mk('advisor', '3', { roles: [{ key: 'advisor', state: 'agreed', evidence: 'Listed on the Tech Transpire website' }] }),
    mk('pursuedAdvisor', '1', { roles: [{ key: 'advisor', state: 'pursued' }] }),
    mk('client', '3', { deals: [{ Deal_Type: 'Fixed Bid', Stage: 'Discovery', Deal_Name: 'App' }] }),
    mk('lost', '1', { deals: [{ Deal_Type: 'Fixed Bid', Stage: 'Closed Lost', Deal_Name: 'App' }] }),
    mk('booked', '5', { upcoming: '2026-12-10' }),
    mk('metRecent', '3', { meetDays: ['2026-11-20'], lastMeet: '2026-11-20' }),
    mk('metOld', '1', { meetDays: ['2026-05-01'], lastMeet: '2026-05-01' }),
    mk('bizTwoWay', '5', { talk: { key: 'business', day: '2026-12-01' }, lastIn: { day: '2026-12-01' }, lastOut: { day: '2026-12-02' } }),
    mk('bizDeclined', '1', { talk: { key: 'business', day: '2026-12-01' }, lastIn: { day: '2026-12-01' }, lastOut: { day: '2026-12-02' }, declined: true }),
    mk('bizOneWay', '1', { talk: { key: 'business', day: '2026-11-01' }, lastOut: { day: '2026-12-02' } }),
    mk('personal', '1', { talk: { key: 'personal' }, lastIn: { day: '2026-12-01' }, lastOut: { day: '2026-12-02' }, lastTouch: { day: '2026-12-02', ch: 'WhatsApp' } }),
    mk('declinedOnly', '5', { declined: true }),
    mk('fine5', '5'), mk('none', ''), mk('p99', '99'), mk('outside', '5', { f: { inFN: false }, upcoming: '2026-12-10' }),
    mk('handed', '5', { handoff: true, upcoming: '2026-12-10' }),
  ];
  const rv = T.reviewOf(rows, T0);
  const got = Object.fromEntries(rv.prio.map((x) => [x.r.name, x.want]));
  assert.deepEqual(got, { intro: '1', advisor: '1', pursuedAdvisor: '5', client: '1', lost: '3', booked: '1', metRecent: '1', metOld: '3', bizTwoWay: '1', bizDeclined: '3', bizOneWay: '3', personal: '5', none: '5' });
  assert.equal(T.wantOf(rows.find((r) => r.name === 'declinedOnly'), T0).want, '5');
  assert.match(rv.prio.find((x) => x.r.name === 'metOld').detail, /^Priority 1 → 3: last met May 1, nothing booked since$/);
  assert.match(rv.prio.find((x) => x.r.name === 'none').detail, /^Priority none → 5: no conversation on record$/);
  assert.match(rv.prio.find((x) => x.r.name === 'advisor').detail, /advisor: Listed on the Tech Transpire website/);
  assert.deepEqual(rv.prio.map((x) => x.want), [...rv.prio.map((x) => x.want)].sort());
});

test('reviewOf: a follow-up we owe is ours only, newest first', () => {
  const r = (name, owed) => ({ zid: name, name, priority: '1', sinceTouch: 3, lastTouch: { day: '2026-12-05', ch: 'Email' }, f: { inFN: true }, owed });
  const rv = T.reviewOf([r('x', { who: 'ours', why: 'They wrote on Email 2026-12-01', day: '2026-12-01' }), r('y', { who: 'theirs', why: 'w', day: '2026-12-02' }), r('z', { who: 'ours', why: 'Conversation note: We owe Z a call', day: '2026-12-04' }), r('n', null)], '2026-12-08');
  assert.deepEqual(rv.owed.map((x) => x.r.name), ['z', 'x']);
  assert.equal(rv.owed[1].detail, 'They wrote on Email 2026-12-01');
});

test('reviewOf: anyone handed over to B2B is never counted, whatever their role', () => {
  const r = (name, extra) => ({ zid: name, name, priority: '1', sinceTouch: 3, lastTouch: { day: '2026-12-05', ch: 'Email' }, f: { inFN: true }, owed: { who: 'ours', why: 'w', day: '2026-12-05' }, ...extra });
  const rv = T.reviewOf([r('fn'), r('client', { roles: ['client'] }), r('b2b', { handoff: true })], '2026-12-08');
  assert.deepEqual(rv.prio.map((x) => x.r.name).sort(), ['client', 'fn']);
  assert.deepEqual(rv.owed.map((x) => x.r.name).sort(), ['client', 'fn']);
});

test('introGraph: chains across groups, reach downstream, branch both ways, duplicates and cycles safe', () => {
  const r = (id, name, by, byName) => ({ id, Full_Name: name, Introduced_By_Contact_id: by, Introduced_By_Contact: byName, Created_Time: '2026-11-02T10:00:00-06:00' });
  const rows = [r('h', 'Hemal', 'k', 'Ketul'), r('a', 'A', 'h', 'Hemal'), r('b', 'B', 'h', 'Hemal'), r('c', 'C', 'b', 'B'), r('a', 'A', 'h', 'Hemal'), r('k', 'Ketul', 'c', 'C'), r('x', 'X', 'x', 'X'), r('z', 'Z', null, null)];
  const G = T.introGraph(rows, (id) => (id === 'b' ? { name: 'B Full', company: 'Co', group: 'b2b' } : null));
  assert.equal(G.edges.length, 5);
  assert.equal(G.byId.get('b').name, 'B Full');
  assert.equal(G.byId.get('b').group, 'b2b');
  assert.deepEqual([...G.down('h')].sort(), ['a', 'b', 'c', 'k']);
  assert.ok(G.branch('b').has('k') && G.branch('b').has('c'));
  assert.equal(G.introducers[0].reach, 4);
  const G2 = T.introGraph([r('h', 'Hemal', 'k', 'Ketul'), r('a', 'A', 'h', 'Hemal'), r('c', 'C', 'a', 'A')]);
  assert.equal(G2.longest, 3);
  assert.deepEqual(G2.roots.map((n) => n.id), ['k']);
  assert.deepEqual([...G2.up('c')].sort(), ['a', 'h', 'k']);
});

/* Dec 8, 2026: WhatsApp from the bot's notes, Claude's read of their reaction, and the 1-day pause. */
const waX = (msgs, over = {}) => X(Object.assign({ wa: new Map([['1', [{ zid: '1', internal: false, msgs }]]]) }, over));
test('a WhatsApp message from them with nothing back is a reply owed on WhatsApp', () => {
  const r = T.readFounder(founder(), waX([{ at: '2026-12-01T15:00:00Z', side: 'ours', t: 'hi' }, { at: '2026-12-03T15:00:00Z', side: 'theirs', t: 'Could we talk Tuesday about the rollout' }]), E, TODAY);
  assert.equal(r.owed.who, 'ours');
  assert.equal(r.owed.ch, 'WhatsApp');
  assert.equal(r.stage, 'Two-way');
});
test('a third party in a WhatsApp group is neither side; a phone-time day counts as that day', () => {
  const r = T.readFounder(founder(), waX([{ at: '2026-12-02', side: 'ours', t: 'hello' }, { at: '2026-12-04T15:00:00Z', side: 'other', t: 'noise' }]), E, TODAY);
  assert.equal(r.lastTouch.day, '2026-12-02');
  assert.equal(r.lastTouch.ch, 'WhatsApp');
  assert.equal(r.owed, null);
});
test('our message in the last day rests the person: no next move until the day has passed', () => {
  const r = T.readFounder(founder(), waX([{ at: '2026-12-07T20:00:00Z', side: 'ours', t: 'quick note' }]), E, TODAY);
  assert.ok(r.resting);
  assert.equal(T.actionsOf(r, E, TODAY).filter((a) => a.move).length, 0);
  const old = T.readFounder(founder(), waX([{ at: '2026-11-01T20:00:00Z', side: 'ours', t: 'quick note' }]), E, TODAY);
  assert.equal(old.resting, null);
});
test('an unhappy reaction holds the next move; a happy one ranks higher', () => {
  const d = (mood) => ({ drafts: new Map([['1', { zid: '1', kind_row: 'draft', mood, mood_quote: 'q', mood_date: '2026-11-20' }]]) });
  const base = T.readFounder(founder(), X(), E, TODAY);
  const sad = T.readFounder(founder(), X(d('unhappy')), E, TODAY);
  assert.equal(sad.held, true);
  assert.equal(T.actionsOf(sad, E, TODAY).filter((a) => a.move).length, 0);
  const glad = T.readFounder(founder(), X(d('happy')), E, TODAY);
  assert.ok(glad.score > base.score);
  assert.equal(T.readFounder(founder(), X(d('none')), E, TODAY).mood, null);
});

test('a day they named holds the next move until it comes, unless they have written since it was read', () => {
  const dr = (wait_until, at = '2026-12-06T11:00:00Z') => ({ drafts: new Map([['1', { zid: '1', kind_row: 'draft', at, sit: { wait_until } }]]) });
  const wait = T.readFounder(founder(), X(dr('2026-12-20')), E, TODAY);
  assert.equal(wait.resting.ch, 'wait');
  assert.equal(wait.resting.day, '2026-12-20');
  assert.equal(T.actionsOf(wait, E, TODAY).filter((a) => a.move).length, 0);
  /* the day has come, no day was named, or the value is not a day: the usual rules */
  for (const v of ['2026-12-07', '2026-12-01', null, 'soon']) assert.equal(T.readFounder(founder(), X(dr(v)), E, TODAY).resting, null, String(v));
  /* they wrote after the draft was made: the wait is over */
  const wrote = T.readFounder(founder(), waX([{ at: '2026-12-06T09:00:00Z', side: 'ours', t: 'Checking in on the plan' }, { at: '2026-12-07T15:00:00Z', side: 'theirs', t: 'Actually, can we talk this week?' }], dr('2026-12-20')), E, TODAY);
  assert.equal(wrote.resting, null);
  /* they wrote before it: still waiting */
  const before = T.readFounder(founder(), waX([{ at: '2026-12-05T15:00:00Z', side: 'theirs', t: 'Thanks, talk after the holidays' }], dr('2026-12-20')), E, TODAY);
  assert.equal(before.resting.ch, 'wait');
  assert.equal(before.owed, null, 'the message that named the day is not a reply owed');
  assert.equal(T.readFounder(founder(), waX([{ at: '2026-12-05T15:00:00Z', side: 'theirs', t: 'Can you send the deck?' }]), E, TODAY).owed.who, 'ours');
});

test('a WhatsApp thank-you after our message is contact, never a reply owed; a question is', () => {
  const thanks = T.readFounder(founder(), waX([{ at: '2026-11-27T13:00:00Z', side: 'ours', t: 'Happy Thanksgiving' }, { at: '2026-11-27T17:00:00Z', side: 'theirs', t: 'Thank you Mack! Wishing you and your family the same' }]), E, TODAY);
  assert.equal(thanks.owed, null);
  assert.equal(thanks.lastTouch.day, '2026-11-27');
  const ask = T.readFounder(founder(), waX([{ at: '2026-11-27T13:00:00Z', side: 'ours', t: 'Sent the file' }, { at: '2026-11-27T17:00:00Z', side: 'theirs', t: 'Thanks, can you please review when you get a chance?' }]), E, TODAY);
  assert.equal(ask.owed.ch, 'WhatsApp');
});

/* Dec 23, 2026: the build reads the words of their newest messages (touch_all), so a courtesy waits on nobody on any channel. */
const heard = (row) => ({ touch: new Map([['1', Object.assign({ zid: '1', in: null, ask: null, quiet: {}, out: null }, row)]]) });
const feedX = (items, over = {}) => X(Object.assign({ feed: T.feedIndex({ people: [{ id: 'us', rel: 'self', name: 'Mack' }, { id: 'pat', zoho_id: '1', rel: 'partner', name: 'Pat Doe' }], items, commitments: [] }, [{ zid: '1', keys: ['pat doe'] }]) }, over));
const mailIt = (id, at, by, o) => Object.assign({ id, src: 'm365_mail', at, title: 'Pricing', text: 'words', p: by === 'us' ? [['us', 'sender'], ['pat', 'to']] : [['pat', 'sender'], ['us', 'to']] }, o);

test('a thank-you by email is contact and no reply owed; the question before it still is', () => {
  const thanks = { at: '2026-12-04T21:00:00Z', ch: 'Email', text: 'Thank you', v: 'no' };
  const only = T.readFounder(founder(), feedX([mailIt('1', thanks.at, 'pat')], heard({ in: thanks, quiet: { Email: thanks.at } })), E, TODAY);
  assert.equal(only.owed, null);
  assert.equal(only.lastTouch.day, '2026-12-04');
  assert.equal(T.readFounder(founder(), feedX([mailIt('1', thanks.at, 'pat')]), E, TODAY).owed.who, 'ours', 'a build without the reading goes by the date, as before');
  const ask = { at: '2026-12-04T19:00:00Z', ch: 'Email', text: 'Can you send the pricing?', v: 'yes' };
  const both = [mailIt('1', ask.at, 'pat'), mailIt('3', thanks.at, 'pat')];
  const row = heard({ in: thanks, ask, quiet: { Email: thanks.at } });
  assert.equal(T.readFounder(founder(), feedX(both, row), E, TODAY).owed.ch, 'Email', 'they asked and thanked us the same day');
  const between = T.readFounder(founder(), feedX([...both, mailIt('2', '2026-12-04T20:00:00Z', 'us')], row), E, TODAY);
  assert.ok(!(between.owed && between.owed.who === 'ours'), 'asked at 1 PM, answered at 2, thanked at 3');
});

test('what they wrote is shown even where the build read no words for them, and a chat with no words is nothing to answer', () => {
  const wa = (id, at, text) => ({ id, src: 'whatsapp', at, text, p: [['pat', 'sender'], ['us', 'to']] });
  const r = T.readFounder(founder(), feedX([wa('1', '2026-12-04T18:00:00Z', 'Thank you'), wa('2', '2026-12-04T19:00:00Z', 'Call me on 214-555-0100 when the draft is ready'), wa('3', '2026-12-04T20:00:00Z', '')]), E, TODAY);
  assert.equal(r.owed.ch, 'WhatsApp');
  assert.equal(r.owed.said, 'Call me on [number] when the draft is ready', 'the message that asks, with the number taken out');
  assert.equal(T.readFounder(founder(), feedX([wa('1', '2026-12-04T18:00:00Z', ''), wa('2', '2026-12-04T19:00:00Z', 'Happy holidays to you too!')]), E, TODAY).owed, null);
  /* the build's reading, where there is one, is the one used */
  const ask = { at: '2026-12-04T19:00:00Z', ch: 'WhatsApp', text: 'As the build reads it', v: 'yes', to: ['Shruti'] };
  const b = T.readFounder(founder(), feedX([wa('2', ask.at, 'The message as it came')], heard({ in: ask })), E, TODAY);
  assert.deepEqual([b.owed.said, b.owed.to], ['As the build reads it', ['Shruti']]);
});

test('an export holds the UTC day of a message the bot read the evening before; one courtesy, not a message to answer', () => {
  const at = '2026-12-05T02:30:00Z'; /* 8:30 PM Central on the 4th */
  const x = (over) => X(Object.assign({ twoway: new Map([['pat-doe', [{ slug: 'pat-doe', last_in: '2026-12-05', last_out: '2026-12-01' }]]]) }, over));
  const f = founder({ linkedin: 'https://www.linkedin.com/in/pat-doe' });
  assert.equal(T.readFounder(f, x(), E, TODAY).owed.who, 'ours');
  assert.equal(T.readFounder(f, x(heard({ in: { at, ch: 'LinkedIn', text: 'Likewise', v: 'no' }, quiet: { LinkedIn: at } })), E, TODAY).owed, null);
});

test('"I will reach out in January", an accepted invitation, an automatic reply and a community group are nothing to answer', () => {
  const later = { at: '2026-12-04T21:00:00Z', ch: 'Email', text: 'I will reach out in early January', v: 'later' };
  assert.equal(T.readFounder(founder(), feedX([mailIt('1', later.at, 'pat')], heard({ in: later })), E, TODAY).owed, null);
  assert.equal(T.readFounder(founder(), feedX([mailIt('1', later.at, 'pat', { title: 'Accepted: Sync', text: '' })]), E, TODAY).owed, null);
  assert.equal(T.readFounder(founder(), feedX([mailIt('1', later.at, 'pat', { title: 'Automatic reply: Pricing', auto: true })]), E, TODAY).owed, null);
  const group = T.readFounder(founder(), feedX([{ id: '1', src: 'whatsapp', at: later.at, crowd: true, text: 'Who is coming?', p: [['pat', 'sender']] }]), E, TODAY);
  assert.equal(group.owed, null);
  assert.equal(group.lastTouch, null, 'what they say to a whole community is not contact with us');
  const wa = (o) => T.indexes({ wa_threads: [Object.assign({ zid: '1', group: true, msgs: [{ at: later.at, side: 'theirs', t: 'Who is coming?' }] }, o)] }, null).wa;
  assert.equal(wa({ ours_n: 1, theirs_n: 1, other_n: 30 }).size, 0);
  assert.equal(wa({ ours_n: 5, theirs_n: 4, other_n: 3 }).size, 1);
});

test('a message a teammate says needs no answer is not owed; what they write after the mark is', () => {
  const closed = (at) => ({ closed: new Map([['1', [{ day: '2026-12-04', t: Date.parse(at), by: 'Mack' }]]]) });
  const ask = [mailIt('1', '2026-12-04T19:00:00Z', 'pat')];
  assert.equal(T.readFounder(founder(), feedX(ask), E, TODAY).owed.who, 'ours');
  assert.equal(T.readFounder(founder(), feedX(ask, closed('2026-12-04T22:00:00Z')), E, TODAY).owed, null);
  assert.equal(T.readFounder(founder(), feedX([...ask, mailIt('2', '2026-12-04T23:00:00Z', 'pat')], closed('2026-12-04T22:00:00Z')), E, TODAY).owed.who, 'ours', 'written an hour after the mark');
  /* an export's row holds the UTC day of the same evening message, the day after the one the mark names */
  const x = (over) => X(Object.assign({ twoway: new Map([['pat-doe', [{ slug: 'pat-doe', last_in: '2026-12-05', last_out: '2026-12-01' }]]]) }, over));
  const f = founder({ linkedin: 'https://www.linkedin.com/in/pat-doe' });
  assert.equal(T.readFounder(f, x(), E, TODAY).owed.who, 'ours');
  assert.equal(T.readFounder(f, x(closed('2026-12-05T18:00:00Z')), E, TODAY).owed, null);
  /* the reviewed LinkedIn reply goes with it */
  const li = founder({ actions: [{ kind: 'reply', status: 'Overdue', due: '2026-12-04', owner: 'Mack', text: 'They wrote' }] });
  assert.ok(T.readFounder(li, X(), E, TODAY).liOwed);
  assert.equal(T.readFounder(li, X(closed('2026-12-05T18:00:00Z')), E, TODAY).liOwed, null);
  /* `indexes` reads the marks as they are kept */
  assert.equal(T.indexes({ closed_marks: [{ ref: 'reply:z:100001:2026-12-04', at: '2026-12-04T22:00:00Z', by: 'Mack' }] }, null).closed.get('100001')[0].day, '2026-12-04');
});

test('a message a teammate marked as sent is a touch from our side and answers a reply owed', () => {
  const dg = new Map([['1', { last: { m365_mail: { at: '2026-12-03T15:00:00Z', dir: 'inbound' } } }]]);
  const owed = T.readFounder(founder(), X({ digest: dg }), E, TODAY);
  assert.equal(owed.owed.who, 'ours');
  const sent = new Map([['1', [{ zid: '1', day: '2026-12-05', by: 'Mack', channel: 'Call', exact: true, t: Date.parse('2026-12-05T18:00:00Z') }]]]);
  const r = T.readFounder(founder(), X({ digest: dg, sent }), E, TODAY);
  assert.ok(!r.owed || r.owed.who !== 'ours');
  assert.ok(T.touchesOf(founder(), X({ digest: dg, sent }), TODAY).some((t) => t.dir === 'out' && t.ch === 'Call' && /Marked sent by Mack/.test(t.src)));
});

test('a step a conversation note says we owe, at urgent or soon, is a commitment in the queue', () => {
  const item = (priority) => new Map([['1', [{ id: 'n1', contactId: '1', direction: 'ours', priority, next: 'We owe Pat the case studies', on: '2026-12-05', age: 2 }]]]);
  for (const pri of ['urgent', 'soon']) {
    const acts = T.actionsOf(T.readFounder(founder(), X({ noteItems: item(pri) }), E, TODAY), E, TODAY);
    const step = acts.find((a) => a.type === 'We owe a step');
    assert.ok(step, pri + ' reaches the queue');
    assert.equal(step.group, 'commit');
    assert.equal(step.reasons[0], pri === 'urgent' ? 'Urgent' : 'Soon');
  }
  const back = T.actionsOf(T.readFounder(founder(), X({ noteItems: item('backlog') }), E, TODAY), E, TODAY);
  assert.ok(!back.some((a) => a.type === 'We owe a step'), 'an old backlog step is not chased as a commitment');
});

test('a reply says what they wrote and which of us it was written to, or that the words are not on record (Dec 27, 2026)', () => {
  const dg = new Map([['1', { last: { m365_mail: { at: '2026-12-03T15:00:00Z', dir: 'inbound' } } }]]);
  const touch = new Map([['1', { in: { at: '2026-12-03T15:00:00Z', ch: 'Email', text: 'Could you send the outline?', v: 'yes', to: ['Mack'] } }]]);
  const reply = (over, f) => T.actionsOf(T.readFounder(founder(f), X({ digest: dg, ...over }), E, TODAY), E, TODAY)[0];
  const a = reply({ touch });
  assert.deepEqual([a.type, a.said, a.by], ['Reply owed', 'Could you send the outline?', ['Mack']]);
  assert.match(a.why, /“Could you send the outline\?”/);
  const none = reply({ touch: new Map() });
  assert.deepEqual([none.said, none.by], ['', []]);
  assert.match(none.why, /What they wrote is not on record here/);
  /* the words of another day or another channel are never put in their mouth */
  assert.equal(reply({ touch: new Map([['1', { in: { at: '2026-12-01T15:00:00Z', ch: 'Email', text: 'An older one', to: ['Mack'] } }]]) }).said, '');
  assert.equal(reply({ touch: new Map([['1', { in: { at: '2026-12-03T15:00:00Z', ch: 'LinkedIn', text: 'Elsewhere', to: ['Mack'] } }]]) }).said, '');
});

test('replies are newest first, and stepping back in comes after everything we owe', () => {
  const r = { name: 'x', dormant: false };
  const c = (type, age, key) => ({ group: 'commit', type, age, r, key });
  const q = T.queueOf([c('Reply owed', 97, 'old'), c('Step in', 20, 'quiet'), c('We owe a step', 3, 's3'), c('Reply owed', 1, 'new'), c('We owe a step', 9, 's9')]);
  assert.deepEqual(q.commits.map((a) => a.key), ['new', 'old', 's9', 's3', 'quiet']);
  assert.deepEqual(q.owed.map((a) => a.key), ['new', 'old', 's9', 's3'], 'their turn is not something we owe');
});

test('the filter by where we talk leaves the others out of every list, and out of nothing counted for the whole network (Dec 30, 2026)', () => {
  const B2B = 'May 2026 - 100 B2B'; const FN = { Relationship_Type: 'Founder Network, Client' };
  const mail = (day) => [{ type: 'Email', day, twoWay: false }]; const met = { days: ['2026-10-05'] };
  const a = founder({ id: 'z:1', zoho: { id: '1', ...FN }, priority: '1', activities: mail('2026-09-01'), met });
  const b = founder({ id: 'z:2', name: 'Sam Roe', zoho: { id: '2', ...FN }, priority: '1', activities: mail('2026-09-02'), met });
  const c = founder({ id: 'z:3', name: 'Lee Poe', zoho: { id: '3', ...FN, Tag: B2B }, priority: '3', met });
  const model = { all: [a, b, c] }; const ask = (o) => T.build({ model, d: {}, today: TODAY, E, notesApi: null, owner: '', role: '', scope: 'fn', ...o });
  const all = ask({}); const one = ask({ talks: (r) => r.zid === '2' }); const none = ask({ talks: () => false });
  const ids = (list) => list.map((x) => (x.r || x).zid);
  assert.deepEqual([ids(all.rows), ids(all.reach)], [['1', '2'], ['1', '2']]); assert.deepEqual([ids(one.rows), ids(one.reach)], [['2'], ['1', '2']], 'the filter still knows whom it chooses from');
  assert.deepEqual([ids(one.clients), ids(one.missed.flatMap((x) => x.list)), one.tally.people, ids(one.handoff), one.scopeCounts], [['2'], ['2'], 1, [], all.scopeCounts]);
  assert.ok(one.actions.length && one.actions.every((x) => x.r.zid === '2')); assert.deepEqual(ids(ask({ talks: (r) => r.zid === '3' }).handoff), ['3']);
  assert.deepEqual([none.meetingsAll.length, ids(none.review.people)], [all.meetingsAll.length, ids(all.review.people)], 'the scorecard and what Quality Assurance is handed are everybody’s'); assert.equal(none.rows.length, 0);
});

test('a screenshot that does not name its app is called by it where the build could tell, and nothing counted moves for it (Dec 30, 2026)', () => {
  const note = (id, on, kind) => ({ id, on, kind, app: null }); const digest = new Map([['1', { last: { whatsapp: { at: '2026-12-03T18:00:00Z', dir: 'inbound' } } }]]);
  const notes = [note('n1', '2026-12-03', 'theirs'), note('n2', '2026-12-04', 'sent'), note('n3', '2026-12-05', 'sent'), note('n4', '2026-12-06', 'sent')];
  const read = (shotOn) => T.readFounder(founder(), X({ digest, notesFor: () => notes, shotOn }), E, TODAY); const r = read(new Map([['n1', 'whatsapp'], ['n2', 'text'], ['n3', 'chat']])); const was = read(undefined);
  assert.deepEqual(r.touches.map((x) => [x.day, x.ch, x.dir]), [['2026-12-06', 'Chat screenshot', 'out'], ['2026-12-05', 'Chat screenshot', 'out'], ['2026-12-04', 'Text message', 'out'], ['2026-12-03', 'WhatsApp', 'in'], ['2026-12-03', 'WhatsApp', 'in']]);
  assert.deepEqual(was.touches.map((x) => x.ch), ['Chat screenshot', 'Chat screenshot', 'Chat screenshot', 'WhatsApp', 'Chat screenshot']); assert.deepEqual([r.warmth, r.owed, r.stage, r.due], [was.warmth, was.owed, was.stage, was.due]);
});

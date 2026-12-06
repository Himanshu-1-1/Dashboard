/* Founder Network Today rules, on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../artifact/fn-engine.js');
const T = require('../artifact/fn-today.js');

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

test('stages: met, partner-qualified, activated, repeat referrer, not a fit', () => {
  const met = founder({ activities: [{ type: 'Meeting', held: true, day: '2026-11-01', source: 'Zoho CRM' }] });
  assert.equal(T.readFounder(met, X(), E, TODAY).stage, 'Met');
  const q = founder({ activities: met.activities, linkedinConn: { fit: 'A', ties: [] } });
  assert.equal(T.readFounder(q, X(), E, TODAY).stage, 'Partner-qualified');
  const one = T.readFounder(founder(), X({ introsBy: new Map([['1', [{ Created_Time: '2026-11-20T10:00:00-06:00', Full_Name: 'A B' }]]]) }), E, TODAY);
  assert.equal(one.stage, 'Activated');
  const two = T.readFounder(founder(), X({ introsBy: new Map([['1', [{ Created_Time: '2026-11-20', Full_Name: 'A' }, { Created_Time: '2026-11-21', Full_Name: 'B' }]]]) }), E, TODAY);
  assert.equal(two.stage, 'Repeat referrer');
  assert.equal(T.readFounder(founder({ linkedinConn: { fit: 'X', ties: [] } }), X(), E, TODAY).stage, 'Not a fit');
});

test('known and never contacted: due, dormant when a strong fit, and gets a reconnect', () => {
  const r = T.readFounder(founder(), X(), E, TODAY);
  assert.equal(r.stage, 'Known');
  assert.equal(r.due, true);
  assert.equal(r.dormant, true);
  assert.equal(T.actionsOf(r, E, TODAY)[0].type, 'Reconnect');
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

const FEED = () => ({
  people: [
    { id: 'us', name: 'Mack Akhani', rel: 'internal' },
    { id: 'pat', name: 'Pat Doe', rel: 'partner', zoho_id: '1' },
    { id: 'x', name: 'Someone Else', rel: 'prospect' },
  ],
  items: [
    { id: 'm1', src: 'm365_mail', at: '2026-12-01T15:00:00Z', p: [['us', 'sender'], ['pat', 'to']], text: '' },
    { id: 'm2', src: 'm365_mail', at: '2026-12-03T15:00:00Z', p: [['pat', 'sender'], ['us', 'to']], text: '' },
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

test('founders to bring in: talking first, strong fits next, Founder Network and B2B left out', () => {
  const row = (o) => Object.assign({ url: 'https://www.linkedin.com/in/' + o.s, name: o.s, position: 'Founder & CEO', company: 'Co', crm: null, fit: 'B', calls: 0 }, o);
  const P = T.prospects({
    networks: [['Mack', [row({ s: 'a', fit: 'C' }), row({ s: 'b', fit: 'A' }), row({ s: 'c', crm: 'fn' }), row({ s: 'd', crm: 'b2b' }), row({ s: 'e', position: 'Vice President, Sales' }), row({ s: 'f', fit: 'C' })]]],
    twoway: new Map([['a', [{ who: 'mack', n_in: 2, n_out: 1, last_in: '2026-11-20' }]]]),
    today: TODAY,
  });
  assert.deepEqual(P.talking.map((x) => x.slug), ['a']);
  assert.deepEqual(P.fits.map((x) => x.slug), ['b']);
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

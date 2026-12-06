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

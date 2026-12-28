/* Possibly missed rules (artifact/missed.js), on synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../artifact/missed.js');

const NOW = Date.parse('2026-12-10T18:00:00Z');
const dAgo = (d) => new Date(NOW - d * 864e5).toISOString();
const contacts = [
  { id: '1', name: 'Ann Outside', account: 'Acme', assigned: 'Mack Akhani', priority: '5', camps: [] },
  { id: '2', name: 'Bo Partner', account: 'Beta', assigned: 'Shruti Rao', priority: '1', camps: ['rp'] },
  { id: '3', name: 'Cy Founder', account: 'Gamma', assigned: '', priority: '3', camps: ['fn'] },
  { id: '4', name: 'Di Blocked', account: 'Delta', assigned: '', priority: '1', camps: [], dnc: true },
  { id: '5', name: 'Ed Nine', account: 'Eps', assigned: '', priority: '9', camps: ['rp'] },
  { id: '6', name: 'Fay Client', account: 'ClientCo', account_id: 'A9', assigned: '', priority: '', camps: [] },
  { id: '7', name: 'Gus Intro', account: 'Zeta', assigned: '', priority: '5', camps: [] },
  { id: '8', name: 'Hal Team', account: 'Tech Transpire', assigned: '', priority: '', camps: [] },
  { id: '9', name: 'Ivy Low', account: 'Iota', assigned: 'Shruti Rao', priority: '5', camps: ['rp'] },
];
const touch = (key, o) => Object.assign({ key, zid: key.startsWith('z:') ? key.slice(2) : null, pid: key.startsWith('p:') ? key.slice(2) : null, name: '', org: '', rel: 'unknown', lead: false, promises: [] }, o);
const run = (extra) => M.flagsOf(Object.assign({ now: NOW, contacts }, extra));
const kinds = (people, key) => { const p = people.find((x) => x.key === key); return p ? p.flags.map((f) => f.kind) : []; };

test('a reply is flagged only where no other list shows it, and a thank-you is not a reply owed', () => {
  const people = run({ touch: [
    touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send the pricing for the pilot?' }, out: { at: dAgo(9), ch: 'Email', by: 'Mack' } }),
    touch('z:2', { in: { at: dAgo(2), ch: 'Email', text: 'Can we talk Friday?' } }), /* B2B Priority 1: on the follow-up list already */
    touch('z:3', { in: { at: dAgo(2), ch: 'Email', text: 'Can we talk Friday?' } }), /* Founder Network: on its own queue */
    touch('z:9', { in: { at: dAgo(2), ch: 'LinkedIn', text: 'Is the referral fee the same for renewals?' } }), /* B2B Priority 5: Today's queue lists every B2B partner */
    touch('z:4', { in: { at: dAgo(1), ch: 'Email', text: 'Any update?' } }), /* Do Not Contact */
    touch('z:5', { in: { at: dAgo(1), ch: 'Email', text: 'Any update?' } }), /* Priority 9 */
    touch('z:8', { in: { at: dAgo(1), ch: 'Email', text: 'Any update?' } }), /* our own company */
    touch('z:7', { in: { at: dAgo(1), ch: 'Email', text: 'Thanks so much!' } }),
  ] });
  assert.deepEqual(kinds(people, 'z:1'), ['reply']);
  for (const k of ['z:2', 'z:3', 'z:4', 'z:5', 'z:8', 'z:7', 'z:9']) assert.deepEqual(kinds(people, k), [], k);
  const ann = people.find((p) => p.key === 'z:1');
  assert.equal(ann.owner, 'Mack');
  assert.equal(ann.flags[0].key, `reply:z:1:${new Date(NOW - 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })}`);
});

test('the build’s reading of a message decides: what asks, what is a courtesy, what they put off', () => {
  const people = run({ touch: [
    /* a thank-you after their question leaves the question standing */
    touch('z:1', { in: { at: dAgo(1), ch: 'Email', text: 'Thanks Dana', v: 'no' }, ask: { at: dAgo(3), ch: 'WhatsApp', text: 'Could you send the pricing?', v: 'yes' } }),
    /* the words kept look like a question of ours to answer, but the whole message was an accepted invitation */
    touch('z:7', { in: { at: dAgo(1), ch: 'Email', text: 'See you there', v: 'no' } }),
    touch('z:6', { in: { at: dAgo(20), ch: 'Email', text: 'We will pick this up once the audit is over', v: 'later' } }),
  ] });
  assert.deepEqual(kinds(people, 'z:1'), ['reply']);
  assert.match(people.find((p) => p.key === 'z:1').flags[0].text, /^WhatsApp, .*“Could you send the pricing\?”$/);
  assert.deepEqual(kinds(people, 'z:7'), []);
  assert.deepEqual(kinds(people, 'z:6'), ['later']);
});

test('a meeting on the calendar settles their message only when it was arranged after it', () => {
  const ask = { at: dAgo(3), ch: 'Email', text: 'Could you send the pricing?', v: 'yes' };
  const next = new Date(NOW + 3 * 864e5).toISOString();
  const kindsOf = (o) => kinds(run({ touch: [touch('z:1', Object.assign({ in: ask, next }, o))] }), 'z:1');
  assert.deepEqual(kindsOf({ inv: dAgo(2) }), []);
  assert.deepEqual(kindsOf({ inv: dAgo(9) }), ['reply'], 'it stood on the calendar before they wrote');
  assert.deepEqual(kindsOf({}), [], 'nobody knows when it was arranged');
});

test('our later message, a meeting after it, a booked meeting or an old message clear a reply', () => {
  const people = run({ touch: [
    touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send pricing?' }, out: { at: dAgo(1), ch: 'WhatsApp', by: 'Mack' } }),
    touch('z:7', { in: { at: dAgo(40), ch: 'Email', text: 'Could you send pricing?' } }),
    touch('z:9', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send pricing?' }, next: new Date(NOW + 864e5).toISOString() }),
  ] });
  assert.equal(people.length, 0);
  /* an "I sent it" mark is a message from us */
  const marked = run({ touch: [touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send pricing?' } })], sent: [{ zid: '1', t: NOW - 36e5, channel: 'Call', by: 'Mack' }] });
  assert.equal(marked.length, 0);
});

test('met with nothing since, a promise the bot holds open, and an ask to come back later', () => {
  const people = run({ touch: [
    touch('z:1', { held: dAgo(10), out: { at: dAgo(20), ch: 'Email', by: 'Mack' }, promises: [{ id: 'c-77', at: dAgo(10), text: 'Send the case study', by: 'Mack' }, { id: 'c-old', at: dAgo(90), text: 'Old one', by: 'Mack' }] }),
    touch('z:2', { held: dAgo(10), out: { at: dAgo(4), ch: 'Email', by: 'Shruti' } }), /* we wrote after the meeting */
    touch('z:9', { held: dAgo(1) }), /* too soon */
    touch('z:7', { in: { at: dAgo(20), ch: 'Email', text: 'Busy until then, please reach out in January.' }, out: { at: dAgo(25), ch: 'Email', by: 'Mack' } }),
    touch('z:3', { promises: [{ id: 'c-fn', at: dAgo(3), text: 'Intro to Sam', by: 'Mack' }] }), /* Founder Network Today lists its own promises */
  ] });
  assert.deepEqual(kinds(people, 'z:1'), ['promise', 'met']);
  assert.equal(people.find((p) => p.key === 'z:1').flags[0].key, 'promise:c-77');
  assert.deepEqual(kinds(people, 'z:2'), []);
  assert.deepEqual(kinds(people, 'z:9'), []);
  assert.deepEqual(kinds(people, 'z:7'), ['later']);
  assert.deepEqual(kinds(people, 'z:3'), []);
});

test('Claude’s read: open questions and things we said, for campaign people too; answered since the read is dropped', () => {
  const drafts = [{ zid: '2', at: dAgo(1), open: [{ who: 'them', what: 'Asked for the referral agreement in Word', quote: 'can you send it as a Word file', date: '2026-12-01', k: 'abc123' }, { who: 'us', what: 'Said we would share two case studies', quote: 'I will send two case studies', date: '2026-11-28', k: 'def456' }] }];
  let people = run({ touch: [touch('z:2', { in: { at: dAgo(12), ch: 'Email', text: 'x' }, out: { at: dAgo(5), ch: 'Email', by: 'Shruti' } })], drafts });
  assert.deepEqual(kinds(people, 'z:2'), ['ask', 'said']);
  assert.ok(people[0].flags.every((f) => f.claude));
  assert.equal(people[0].flags[0].key, 'ask:z:2:abc123');
  /* we wrote after the read: the question waits for the next read, what we said still stands */
  people = run({ touch: [touch('z:2', { out: { at: new Date(NOW - 3600e3).toISOString(), ch: 'Email', by: 'Shruti' } })], drafts });
  assert.deepEqual(kinds(people, 'z:2'), ['said']);
  /* a person with a read and no touch row still shows */
  people = run({ touch: [], drafts });
  assert.deepEqual(kinds(people, 'z:2'), ['ask', 'said']);
});

test('a message put away with “No answer needed” takes the question read from it along, and no other', () => {
  const drafts = [{ zid: '2', at: dAgo(1), open: [{ who: 'them', what: 'Asked for the agreement in Word', quote: 'can you send it as a Word file', date: '2026-12-01', k: 'abc123' }, { who: 'them', what: 'Asked about pricing', quote: 'what does it cost', date: '2026-11-28', k: 'def456' }] }];
  const t = [touch('z:2', { in: { at: dAgo(12), ch: 'Email', text: 'x' }, out: { at: dAgo(20), ch: 'Email', by: 'Shruti' } })];
  assert.deepEqual(kinds(run({ touch: t, drafts }), 'z:2').filter((k) => k === 'ask').length, 2);
  const people = run({ touch: t, drafts, skipped: (k) => k === 'reply:z:2:2026-12-01' });
  assert.deepEqual(people.find((p) => p.key === 'z:2').flags.filter((f) => f.kind === 'ask').map((f) => f.key), ['ask:z:2:def456']);
});

test('someone not in Zoho shows only when judged worth it; before a read, only by the bot’s own label', () => {
  const t = [
    touch('p:10', { name: 'Ravi K', org: 'Northquay', rel: 'partner', in: { at: dAgo(2), ch: 'Email', text: 'Shall we extend the pilot?' } }),
    touch('p:11', { name: 'Job Seeker', rel: 'unknown', in: { at: dAgo(2), ch: 'Email', text: 'Please find my resume attached. Any openings?' } }),
    touch('p:12', { name: 'Lee Lead', rel: 'unknown', lead: true, in: { at: dAgo(2), ch: 'Email', text: 'Do you build courier apps?' } }),
    touch('p:13', { name: 'Vera Vendor', rel: 'partner', in: { at: dAgo(2), ch: 'Email', text: 'Would you like a demo of our tool?' } }),
  ];
  let people = run({ touch: t });
  assert.deepEqual(people.map((p) => p.key).sort(), ['p:10', 'p:12', 'p:13']);
  assert.equal(people.find((p) => p.key === 'p:12').lead, true);
  assert.ok(people.every((p) => p.nz && p.camp === 'nz' && !p.zid));
  /* the read overrules the label both ways */
  people = run({ touch: t, reads: [
    { kind_row: 'run', at: dAgo(0) },
    { kind_row: 'read', key: 'p:11', at: dAgo(0), relevant: false, label: 'applicant', why: 'A job application.', open: [] },
    { kind_row: 'read', key: 'p:13', at: dAgo(0), relevant: false, label: 'vendor_pitch', why: 'Selling to us.', open: [] },
    { kind_row: 'read', key: 'p:12', at: dAgo(0), relevant: true, label: 'prospect', why: 'Asked whether we build courier apps.', open: [] },
  ] });
  assert.deepEqual(people.map((p) => p.key).sort(), ['p:10', 'p:12']);
  assert.equal(people.find((p) => p.key === 'p:12').why, 'Asked whether we build courier apps.');
});

test('Not needed hides that one flag only; a newer message from the same person is a new flag', () => {
  const day = (d) => new Date(NOW - d * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const skip = new Set([`reply:z:1:${day(3)}`, 'promise:c-77']);
  let people = run({ skipped: (k) => skip.has(k), touch: [touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send pricing?' }, promises: [{ id: 'c-77', at: dAgo(3), text: 'Send it', by: 'Mack' }, { id: 'c-78', at: dAgo(2), text: 'Call back', by: 'Mack' }] })] });
  assert.deepEqual(kinds(people, 'z:1'), ['promise']);
  assert.equal(people[0].flags[0].key, 'promise:c-78');
  people = run({ skipped: (k) => skip.has(k), touch: [touch('z:1', { in: { at: dAgo(1), ch: 'Email', text: 'Following up on pricing, any news?' } })] });
  assert.deepEqual(kinds(people, 'z:1'), ['reply']);
  /* every key fits the backend's pattern for the mark */
  const re = /^(reply|met|intro|promise|later|quiet|ask|said):[A-Za-z0-9:_-]{3,90}$/;
  const all = run({ touch: [touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Pricing?' }, held: dAgo(8), promises: [{ id: 'c 9/x', at: dAgo(3), text: 'y', by: '' }] }), touch('p:10', { rel: 'client', in: { at: dAgo(20), ch: 'Email', text: 'circle back in Q1' } })],
    drafts: [{ zid: '1', at: dAgo(5), open: [{ who: 'us', what: 'w', quote: 'q', date: '2026-12-01', k: 'a1b2c3d4e5' }] }], intros: [{ id: '7', Introduced_By_Contact: 'Ina', Created_Time: dAgo(30) }] });
  for (const p of all) for (const f of p.flags) assert.match(f.key, re);
});

test('someone Box Byte wrote to from one of our LinkedIn accounts has been contacted', () => {
  const people = [{ id: '7', name: 'Gus Intro', account: 'Zeta', priority: '1', camps: [], li_slug: 'gus-intro' }, { id: '6', name: 'Fay Client', account: 'Q', priority: '1', camps: [], li_slug: 'fay-client' }];
  const intros = ['7', '6'].map((id) => ({ id, Introduced_By_Contact: 'Box Byte Person', Created_Time: dAgo(5) }));
  const bb = [{ kind: 'lead', s: 'Gus-Intro', fo: dAgo(40), lo: dAgo(30), li: dAgo(20) }, { kind: 'handoff', s: 'fay-client' }];
  assert.deepEqual(M.flagsOf({ now: NOW, contacts: people, intros, bb }).map((p) => p.zid), ['6']);
  assert.equal(M.flagsOf({ now: NOW, contacts: people, intros }).length, 2, 'without their record both read as never contacted');
});

test('introduced and never contacted; a client company gone quiet; order and owner', () => {
  const people = run({
    touch: [touch('z:6', { out: { at: dAgo(50), ch: 'Email', by: 'Hemang' } }), touch('z:1', { in: { at: dAgo(2), ch: 'Email', text: 'A question for you?' } })],
    intros: [{ id: '7', Introduced_By_Contact: 'Ina Introducer', Created_Time: dAgo(30) }, { id: '1', Introduced_By_Contact: 'Ina Introducer', Created_Time: dAgo(30) }, { id: '4', Introduced_By_Contact: 'X', Created_Time: dAgo(30) }],
    deals: [{ stage: 'Closed', account_id: 'A9', account: 'ClientCo', contact_id: '6' }, { stage: 'Identify', account_id: 'A1', account: 'Acme' }],
  });
  assert.deepEqual(people.map((p) => p.key), ['z:1', 'z:7', 'z:6']);
  assert.deepEqual(kinds(people, 'z:1'), ['reply', 'intro']); /* no message from us and no meeting: still never contacted */
  assert.deepEqual(kinds(people, 'z:7'), ['intro']);
  assert.deepEqual(kinds(people, 'z:6'), ['quiet']);
  assert.equal(people.find((p) => p.key === 'z:7').owner, '');
  /* many open promises: the newest three show and the rest are counted */
  const many = run({ touch: [touch('z:1', { promises: [1, 2, 3, 4, 5].map((i) => ({ id: 'c-' + i, at: dAgo(i), text: 'Promise ' + i, by: 'Mack' })) })] });
  assert.deepEqual(many[0].flags.map((f) => f.key), ['promise:c-1', 'promise:c-2', 'promise:c-3']);
  assert.equal(many[0].morePromises, 2);
  const after = run({ skipped: (k) => k === 'promise:c-1', touch: [touch('z:1', { promises: [1, 2, 3, 4, 5].map((i) => ({ id: 'c-' + i, at: dAgo(i), text: 'Promise ' + i, by: 'Mack' })) })] });
  assert.deepEqual(after[0].flags.map((f) => f.key), ['promise:c-2', 'promise:c-3', 'promise:c-4']);
  assert.equal(after[0].morePromises, 1);
});

test('each flag says what was asked and of whom, for the day’s list (Dec 27, 2026)', () => {
  const people = run({ touch: [touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send the pricing for the pilot?', to: ['Shruti'] }, promises: [{ id: 'c-1', by: 'Hemang', text: 'Send the case study', at: dAgo(4) }] })],
    reads: [{ key: 'z:1', at: dAgo(1), relevant: true, open: [{ k: 'k1', who: 'us', what: 'We said we would book a room', quote: 'I will book the room', date: '2026-12-08' }] }] });
  const f = Object.fromEntries(people[0].flags.map((x) => [x.kind, x]));
  assert.deepEqual([f.reply.said, f.reply.to, f.reply.ch], ['Could you send the pricing for the pilot?', ['Shruti'], 'Email']);
  assert.deepEqual([f.promise.by, f.promise.step], ['Hemang', 'Send the case study']);
  assert.deepEqual([f.said.step, f.said.said], ['We said we would book a room', 'I will book the room']);
});

test('a promise for a later day waits until the day before it', () => {
  const on = (due) => run({ touch: [touch('z:1', { promises: [{ id: 'c-1', at: dAgo(4), text: 'Pick the work up again', by: 'Mack', ...(due ? { due } : {}) }] })] }).length;
  assert.deepEqual([on(dAgo(-7).slice(0, 10)), on(dAgo(-1).slice(0, 10)), on(dAgo(2).slice(0, 10)), on(null), on('not a day')], [0, 1, 1, 1, 1]);
});

test('a WhatsApp note gives their words and is read like any other message; a thank-you never comes back from it', () => {
  const at = (d) => dAgo(d).slice(0, 16) + ':00Z';
  const chat = (msgs, o) => Object.assign({ zid: '1', mod: 'Contacts', one: true, group: false, internal: false, last_ours_by: 'Shruti', last_ours: null, last_theirs: null, their_words: 19, msgs }, o);
  const one = (wa, extra) => { const p = run(Object.assign({ wa: [wa] }, extra)).find((x) => x.key === 'z:1'); return p ? p.flags[0] : null; };
  const f = one(chat([{ at: at(5), side: 'ours', by: 'Shruti', t: 'Sharing the file' }, { at: at(3), side: 'theirs', t: 'Which day suits you for the visit?' }]));
  assert.deepEqual([f.kind, f.ch, f.said, f.to], ['reply', 'WhatsApp', 'Which day suits you for the visit?', ['Shruti']], 'never the usual length of their messages, which is what `their_words` holds');
  assert.equal(one(chat([{ at: at(3), side: 'theirs', t: 'Thanks, happy holidays to you too!' }])), null);
  assert.equal(one(chat([{ at: at(3), side: 'theirs', t: null }])), null, 'a picture with no words');
  assert.equal(one(chat([{ at: at(3), side: 'theirs', t: 'Scope_draft_v2.pdf' }])), null, 'a file with no words');
  /* the build read their wish as a courtesy and their older question as answered: the note’s copy of the wish changes nothing */
  const row = touch('z:1', { in: { at: dAgo(2), ch: 'WhatsApp', text: 'Same to you!', v: 'no' }, ask: { at: dAgo(12), ch: 'WhatsApp', text: 'Can we use the other form?', v: 'yes' }, out: { at: dAgo(11), ch: 'WhatsApp', by: 'Mack' } });
  const both = chat([{ at: at(12), side: 'theirs', t: 'Can we use the other form?' }, { at: at(11), side: 'ours', by: 'Mack', t: 'Yes, go ahead' }, { at: at(2), side: 'theirs', t: 'Same to you!' }]);
  assert.equal(one(both, { touch: [row] }), null);
  /* and the question still stands when nobody answered it */
  assert.equal(one(chat([{ at: at(12), side: 'theirs', t: 'Can we use the other form?' }, { at: at(2), side: 'theirs', t: 'Same to you!' }]), { touch: [Object.assign({}, row, { out: null })] }).said, 'Can we use the other form?');
});

test('a reviewed LinkedIn conversation that needs no answer is not flagged by its date; one that does says what it was about', () => {
  const li = (o) => run({ li: [Object.assign({ contact_id: '1', last_in: dAgo(4), last_out: dAgo(9), status: 'open', as_of: dAgo(1).slice(0, 10), note: 'Asked who handles onboarding' }, o)] });
  assert.equal(li({ reply_needed: false }).length, 0);
  const f = li({ reply_needed: true })[0].flags[0];
  assert.deepEqual([f.kind, f.ch, f.said, f.about], ['reply', 'LinkedIn', '', 'Asked who handles onboarding']);
});

test('No answer needed covers that message and what came before it, from any source', () => {
  const F = require('../artifact/follow-rank.js');
  const day = dAgo(3).slice(0, 10);
  const t = [touch('z:1', { in: { at: dAgo(3), ch: 'Email', text: 'Could you send the pricing?' } })];
  const wa = [{ zid: '1', mod: 'Contacts', one: true, msgs: [{ at: dAgo(8), side: 'theirs', t: 'Is Friday fine?' }] }];
  assert.equal(run({ touch: t, wa }).length, 1);
  assert.equal(run({ touch: t, wa, closed: F.closedIndex([{ ref: `reply:z:100001:${day}`, at: dAgo(1), by: 'Mack' }].map((m) => ({ ...m }))) }).length, 1, 'somebody else’s mark');
  const closed = new Map([['1', [{ day, t: Date.parse(dAgo(1)), by: 'Mack' }]]]);
  assert.equal(run({ touch: t, wa, closed }).length, 0);
});

test('a message known from a conversation note comes with its words, or with what the note tells of it', () => {
  const day = (n) => dAgo(n).slice(0, 10);
  const sides = new Map([
    ['1', { ours: null, theirs: day(3), last: { said: 'Can you resend the form?', about: '', app: 'LinkedIn' } }],
    ['7', { ours: null, theirs: day(2), last: { said: '', about: 'Gus replied and asked for a call next week.', app: null } }],
  ]);
  const by = Object.fromEntries(run({ sides }).map((p) => [p.key, p.flags.find((f) => f.kind === 'reply')]));
  assert.deepEqual([by['z:1'].ch, by['z:1'].said, by['z:1'].about], ['LinkedIn', 'Can you resend the form?', '']);
  assert.deepEqual([by['z:7'].ch, by['z:7'].said, by['z:7'].about], ['Conversation note', '', 'Gus replied and asked for a call next week.']);
  assert.match(by['z:7'].text, /: Gus replied and asked for a call next week\.$/);
});

/* Wishes (artifact/wishes.js): the days, who gets one and in what order, the wordings, and what Claude is asked to write. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const W = createRequire(import.meta.url)('../artifact/wishes.js');
const at = (day, time = '15:00:00Z') => Date.parse(`${day}T${time}`);
const inSeason = (day, time) => W.due(at(day, time)).map((w) => `${w.key} ${w.days}`);
const ask = (key, day) => W.ask(key, 'Jordan', at(day));

test('each wish is offered from a few days before its day to a few days after, the nearest day first', () => {
  assert.deepEqual(inSeason('2026-12-19'), []);
  assert.deepEqual(inSeason('2026-12-20'), ['christmas 5']);
  assert.deepEqual(inSeason('2026-12-24'), ['christmas 1']);
  assert.deepEqual(inSeason('2026-12-26'), ['christmas -1', 'new_year 6']);
  assert.deepEqual(inSeason('2026-12-28'), ['christmas -3', 'new_year 4']);
  assert.deepEqual(inSeason('2026-12-29'), ['new_year 3']);
  assert.deepEqual(inSeason('2027-01-01'), ['new_year 0'], 'in January it is the day just past, not next year’s');
  assert.deepEqual(inSeason('2027-01-07'), ['new_year -6']);
  assert.deepEqual(inSeason('2027-01-08'), []); assert.deepEqual(inSeason('2027-06-15'), []);
});

test('a day is a Central-time day', () => {
  assert.deepEqual(inSeason('2026-12-25', '05:30:00Z'), ['christmas 1'], '11:30 PM on the 24th in Dallas');
  assert.deepEqual(inSeason('2026-12-25', '06:30:00Z'), ['christmas 0']);
  assert.match(W.ask('christmas', 'Jordan', at('2026-12-25', '05:30:00Z')), /to send today, December 24, 2026\. Today is Christmas Eve\./);
});

test('the words follow the day: ahead of it, on it, and after it without calling it late', () => {
  assert.match(ask('christmas', '2026-12-21'), /Christmas is in 4 days, so wish it ahead of time\./);
  assert.match(ask('christmas', '2026-12-24'), /Today is Christmas Eve\. Say both merry Christmas and happy holidays\./);
  assert.match(ask('christmas', '2026-12-25'), /Today is Christmas Day\./);
  assert.match(ask('christmas', '2026-12-26'), /Christmas Day was yesterday: hope that they had a wonderful Christmas/);
  assert.match(ask('christmas', '2026-12-27'), /2 days ago.*Never write “belated”/);
  assert.match(ask('new_year', '2026-12-31'), /Today is New Year’s Eve\. Wish them a happy new year\./);
  assert.match(ask('new_year', '2027-01-03'), /New Year’s Day was 2 days ago: hope that their year has started well\..*Never write “belated”/);
  for (const d of ['2026-12-21', '2026-12-24', '2026-12-25']) assert.doesNotMatch(ask('christmas', d), /belated|ago/, d);
});

test('a wish is personal, asks for nothing, and never guesses what someone celebrates', () => {
  const t = ask('christmas', '2026-12-24');
  assert.match(t, /^Write a short Christmas wish for Jordan, for me to send today/);
  assert.match(t, /one warm detail from what we last talked about/); assert.match(t, /make nothing up/);
  assert.match(t, /Do not guess from a name what someone celebrates/); assert.match(t, /a loss or an illness/);
  assert.match(t, /No question, no request, no link, no offer/);
  assert.doesNotMatch(t, /[–—]/);
  assert.equal(W.ask('christmas', 'Jordan', at('2027-03-01')), '', 'nothing to ask out of season');
});

test('the buttons carry a short label, the whole request, and start from the newest part of the record alone', () => {
  const [b, ...rest] = W.buttons('Jordan', at('2026-12-24'));
  assert.equal(rest.length, 0); assert.equal(b.label, 'Christmas wish'); assert.equal(b.ask, ask('christmas', '2026-12-24')); assert.equal(b.quick, W.RECORD);
  assert.ok(b.tip); assert.ok(b.ask.length < 8000, 'the backend takes 8,000 characters');
  assert.deepEqual(W.buttons('Jordan', at('2027-02-01')), []);
});

/* ---------- every occasion ---------- */
const days = (key, y) => W.get(key).md(y);
test('the days that move: Thanksgiving, Easter, and the ones that follow the moon', () => {
  assert.deepEqual([2026, 2027, 2028].map((y) => days('thanksgiving', y)), ['11-26', '11-25', '11-23']);
  assert.deepEqual([2026, 2027, 2028, 2030].map((y) => days('easter', y)), ['04-05', '03-28', '04-16', '04-21']);
  assert.deepEqual([days('diwali', 2027), days('holi', 2027), days('holi', 2099)], ['10-29', '03-22', null]);
});

test('every occasion is listed with its next day, soonest first, and one whose table ran out says so', () => {
  const c = W.coming(at('2026-12-24')); assert.deepEqual(c.slice(0, 2).map((x) => [x.key, x.day, x.days]), [['christmas', '2026-12-25', 1], ['new_year', '2027-01-01', 8]]); assert.equal(c.length, W.OCCASIONS.length - 1);
  assert.equal(W.coming(at('2026-12-27'))[0].key, 'christmas', 'until its last day'); assert.equal(W.coming(at('2026-12-29'))[0].key, 'new_year');
  assert.deepEqual(W.coming(at('2032-01-15')).filter((x) => x.days == null).map((x) => x.key).sort(), ['diwali', 'eid', 'holi']);
});

const P = (o) => ({ id: '1', name: 'Jordan Pike', first: 'Jordan', priority: '5', staff: false, dnc: false, talked: true, lastAt: '2026-12-01T00:00:00Z', land: '', bday: null, seen: {}, ...o });
const on = (key, o) => W.listed(W.get(key), P(o));
test('who is on a list: the people we know, never someone left out of the campaigns or not to be contacted', () => {
  assert.ok(on('christmas', {})); assert.ok(on('christmas', { talked: false, priority: '1' })); assert.ok(!on('christmas', { talked: false }), 'Priority 5 and nothing said');
  for (const o of [{ priority: '9' }, { priority: '33' }, { dnc: true }, { staff: true }, { off: new Set(['christmas']) }]) assert.ok(!on('christmas', o), JSON.stringify(o));
  assert.ok(W.listed(W.get('christmas'), P({ priority: '9', on: new Set(['christmas']) })), 'unless the team adds them');
});

test('a day that not everyone keeps needs a reason other than a name', () => {
  assert.ok(!on('diwali', { name: 'Anyone At All' })); assert.ok(on('diwali', { seen: { diwali: { us: [], them: ['2025-10-20'] } } })); assert.ok(on('diwali', { land: 'IN' })); assert.ok(on('diwali', { on: new Set(['diwali']) }));
  assert.ok(on('thanksgiving', {})); assert.ok(on('thanksgiving', { land: 'US' })); assert.ok(!on('thanksgiving', { land: 'IN' }));
});

test('birthdays: the person’s own day, in any year, on Feb 28 for Feb 29', () => {
  const due = (bday, day) => W.dueFor(P({ bday }), at(day)).map((w) => `${w.key} ${w.day} ${w.days}`);
  assert.deepEqual(due('03-14', '2027-03-14'), ['birthday 2027-03-14 0']); assert.deepEqual(due('03-14', '2027-03-16'), ['birthday 2027-03-14 -2']); assert.deepEqual(due('03-14', '2027-03-13'), []); assert.deepEqual(due('02-29', '2027-02-28'), ['birthday 2027-02-28 0']); assert.deepEqual(due('12-31', '2027-01-02').filter((x) => /birthday/.test(x)), ['birthday 2026-12-31 -2']);
  assert.equal(W.next(W.get('birthday'), '2026-12-24', '01-02').days, 9);
});

test('the order: those who wished us first, Priority 1, then 99, then 3, and the latest contact ahead', () => {
  assert.deepEqual(['1', '99', '3', '5', null].map((priority) => W.groupOf(P({ priority }), false)), ['1', '99', '3', 'rest', 'rest']); assert.equal(W.groupOf(P({ priority: '3' }), true), 'answer'); assert.deepEqual(W.GROUPS.map((g) => g.k), ['answer', '1', '99', '3', 'rest']);
  const l = [P({ id: 'a', name: 'B', talked: false, lastAt: null }), P({ id: 'b', lastAt: '2026-11-01T00:00:00Z' }), P({ id: 'c', lastAt: '2026-12-20T00:00:00Z' }), P({ id: 'd', name: 'A', talked: false, lastAt: null })]; assert.deepEqual(l.sort(W.order).map((p) => p.id), ['c', 'b', 'd', 'a']);
});

test('what was already said this season counts, last year’s does not', () => {
  const s = (us, them) => W.said(W.get('christmas'), '2026-12-25', P({ seen: { christmas: { us, them } } }));
  assert.deepEqual(s(['2025-12-24'], []), { ours: null, theirs: null }); assert.deepEqual(s(['2026-12-08'], ['2026-12-23']), { ours: '2026-12-08', theirs: '2026-12-23' }); assert.equal(W.tag('new_year', '2027-01-01'), 'new_year-2027');
});

test('where someone is, and the number WhatsApp takes: nothing is guessed', () => {
  assert.deepEqual(['Dallas-Fort Worth Metroplex', 'Atlanta, Georgia,US', 'Pune, Maharashtra, India', 'Dubai, United Arab Emirates', 'Greater Chicago Area', 'Berlin, Germany', 'someone@x.example', ''].map((g) => W.landOf(g)), ['US', 'US', 'IN', 'AE', 'US', 'XX', '', '']); assert.equal(W.landOf('', null, '+91 98765 43210'), 'IN');
  const d = (raw, land) => (W.phoneOf(raw, land) || {}).digits || null;
  assert.equal(d('+1 (214) 555-0100'), '12145550100'); assert.equal(d('(972) 555-0100'), '19725550100'); assert.equal(d('2145550100'), '12145550100'); assert.equal(d('+44 20 7946 0958'), '442079460958');
  assert.equal(d('9725550100'), null, 'ten digits that could be an Indian mobile number'); assert.equal(d('9725550100', 'US'), '19725550100'); assert.equal(d('9876543210', 'IN'), '919876543210'); assert.equal(d('555-0100'), null); assert.equal(d(null), null);
});

test('a name to greet someone by', () => {
  assert.deepEqual([['JOHN', 'JOHN DOE'], ['Dr. Amy', ''], ['J. Robert', ''], ['', 'sales@x.example'], ['mary', ''], ['AJ', 'AJ Stone'], ['PIA', 'Pia Sample'], ['Lt Cdr Sam', 'Lt Cdr Sam Stone']].map(([f, n]) => W.firstName(f, n)), ['John', 'Amy', 'Robert', '', 'Mary', 'AJ', 'Pia', 'Sam']);
  assert.ok(!on('christmas', { name: 'accounts@x.example' }), 'a mailbox filed as a person is wished nothing');
});

test('the ready wordings: every occasion, before and after its day, with and without a name', () => {
  for (const o of W.OCCASIONS) for (const n of [2, 1, 0, -1, -2]) for (const first of ['Jordan', '']) {
    const list = W.ready(o.key, { id: '77', first, talked: true, days: n, day: '2027-01-01' }); assert.ok(list.length >= 2, o.key); assert.equal(new Set(list.map((r) => r.text)).size, list.length, `${o.key}: no two alike`);
    for (const r of list) { assert.doesNotMatch(r.text, /[–—?]|undefined|NaN|belated|, !| {2}/, r.text); assert.match(r.text, /[.!]$/); if (first) assert.match(r.text, /Jordan/); }
    assert.ok(W.subject(o.key, first, n, '2027-01-01'));
  }
  assert.ok(W.ready('christmas', { id: '1', first: 'Jordan', talked: false, days: 1, day: '2026-12-25' }).every((r) => r.id !== 'thanks'), 'glad to know them is for people we have talked with');
  const open = new Set(Array.from({ length: 40 }, (_, i) => W.ready('christmas', { id: String(6000 + i), first: 'X', talked: true, days: 1, day: '2026-12-25' })[0].id)); assert.ok(open.size >= 3, 'people next to each other do not open on the same words'); assert.ok(!open.has('short'));
});

test('a record somebody made to try Zoho is on no list; a real name that only looks like one is', () => {
  const p = (name) => ({ id: '1', name, talked: true, priority: '3', seen: {} }); const o = W.get('christmas');
  for (const n of ['Test', 'Jordan Test', 'test contact', 'hello@pine.example']) assert.equal(W.listed(o, p(n)), false, n);
  for (const n of ['Jordan Testa', 'Contessa Reyes', 'Protestant Hill']) assert.equal(W.listed(o, p(n)), true, n);
});

test('where to message someone: one place each, and LinkedIn only when it would let us', () => {
  const at = (o) => W.placeOf({ linkedin: 'https://www.linkedin.com/in/x', ...o });
  assert.equal(at({ channel: 'LinkedIn', linked: true, phone: { digits: '1' }, email: 'a@b.c' }), 'LinkedIn', 'where we last wrote');
  assert.equal(at({ channel: 'WhatsApp', linked: true }), 'WhatsApp', 'also a chat whose number Zoho does not have');
  assert.equal(at({ channel: 'Email', linked: true, email: 'a@b.c' }), 'Email');
  assert.equal(at({ channel: '', linked: true, email: 'a@b.c' }), 'LinkedIn', 'a connection we never wrote with');
  assert.equal(at({ channel: 'LinkedIn', linked: false }), '', 'a request with a note, never accepted, is no way to reach them');
  assert.equal(at({ channel: 'LinkedIn', linked: false, email: 'a@b.c' }), 'Email'); assert.equal(at({ channel: '', linked: false, talked: true, phone: { digits: '1' }, email: 'a@b.c' }), 'WhatsApp', 'met, never written to');
  assert.equal(at({ channel: '', linked: false, phone: { digits: '1' } }), '', 'nobody gets their first word from us on WhatsApp'); assert.equal(at({ channel: '', linked: false, phone: { digits: '1' }, email: 'a@b.c' }), 'Email');
  assert.equal(at({ channel: '', linked: false }), ''); assert.equal(at({ channel: 'a call', linked: false, email: 'a@b.c' }), 'Email', 'a call is no place to write to');
  assert.equal(W.placeOf({ channel: '', linked: true, linkedin: null }), '', 'a connection whose profile nobody filed');
});

test('on LinkedIn it goes to whoever they are assigned to: Mack’s to Mack, Shruti’s to Shruti', () => {
  const list = [{ owner: 'Shruti' }, { owner: 'Mack' }, { owner: 'Mack' }, { owner: '' }, { owner: null }, { owner: 'Hemang' }, { owner: 'Zed' }, { owner: 'Zed' }];
  assert.deepEqual(W.owners(list), [{ k: 'Mack', name: 'Mack', n: 2 }, { k: 'Shruti', name: 'Shruti', n: 1 }, { k: 'Zed', name: 'Zed', n: 2 }, { k: 'Hemang', name: 'Hemang', n: 1 }, { k: '-', name: 'Not assigned', n: 2 }]);
  assert.equal(W.owners(list).reduce((n, x) => n + x.n, 0), list.length, 'they add up to the list');
  assert.deepEqual(W.owners([]).map((x) => [x.name, x.n]), [['Mack', 0], ['Shruti', 0]], 'the two are always there');
  assert.deepEqual([{ owner: 'Mack' }, { owner: ' Shruti ' }, { owner: null }].map(W.ownerOf), ['Mack', 'Shruti', '-']);
});

test('a row says whose connection someone is only when it is not the one they are assigned to', () => {
  const net = (Mack, Shruti) => ({ Mack, Shruti });
  assert.equal(W.connection({ owner: 'Mack', net: net(true, false) }), ''); assert.equal(W.connection({ owner: 'Mack', net: net(true, true) }), '');
  assert.equal(W.connection({ owner: 'Shruti', net: net(true, false) }), 'Connected with Mack on LinkedIn, not with Shruti');
  assert.equal(W.connection({ owner: '', net: net(false, true) }), 'Connected with Shruti on LinkedIn'); assert.equal(W.connection({ owner: 'Hemang', net: net(true, true) }), 'Connected with Mack and Shruti on LinkedIn');
  assert.equal(W.connection({ owner: 'Shruti', net: net(false, false) }), '', 'nothing is said when no export has them'); assert.equal(W.connection({ owner: 'Mack' }), '');
});

test('words written from somebody else never open first on a person’s own list', () => {
  const o = (id, who) => ({ id, claude: who ? { from: who } : undefined }); const list = [o('c1', 'Shruti'), o('c2', 'Shruti'), o('r1'), o('r2')];
  const ids = (as) => W.from(list, as).map((x) => x.id);
  assert.deepEqual(ids('Shruti'), ['c1', 'c2', 'r1', 'r2']); assert.deepEqual(ids(''), ['c1', 'c2', 'r1', 'r2'], 'with nobody chosen the order stands');
  assert.deepEqual(ids('Mack'), ['r1', 'r2', 'c1', 'c2'], 'still there to pick'); assert.deepEqual(W.from([{ id: 'c', claude: {} }, o('r')], 'Mack').map((x) => x.id), ['c', 'r'], 'one that names nobody is anyone’s');
});

test('who a wish is written from: on LinkedIn the one they are assigned to, elsewhere whoever is in the conversation', () => {
  const team = ['Mack', 'Shruti', 'Hemang']; const s = (o) => W.senderOf(o, team);
  assert.equal(s({ channel: 'LinkedIn', owner: 'Mack', from: 'Shruti' }), 'Mack'); assert.equal(s({ channel: 'LinkedIn', owner: 'Shruti', from: 'Mack' }), 'Shruti');
  assert.equal(s({ channel: 'WhatsApp', owner: 'Mack', from: 'Hemang' }), 'Hemang', 'the chat is on his phone'); assert.equal(s({ channel: 'Email', owner: 'Shruti', from: null }), 'Shruti');
  assert.equal(s({ channel: 'LinkedIn', owner: '', from: 'Shruti' }), 'Shruti', 'assigned to nobody'); assert.equal(s({ channel: 'LinkedIn', owner: 'Someone', from: null }), 'Mack');
});

test('a bare second contact stands for the one other contact of that name, and for nobody else', () => {
  const c = (id, name, bare = false) => ({ id, name, bare }); const of = (...rows) => [...W.copies(rows)];
  assert.deepEqual(of(c('1', 'Avery Quill'), c('2', 'avery  quill', true)), [['2', '1']]);
  assert.deepEqual(of(c('1', 'J. Avery Quill'), c('2', 'Avery Quill', true)), [['2', '1']], 'an initial in front');
  assert.deepEqual(of(c('1', 'Avery Quill'), c('2', 'Avery Quill')), [], 'two that both say something may be two people');
  assert.deepEqual(of(c('1', 'Avery Quill'), c('2', 'Avery Quill'), c('3', 'Avery Quill', true)), [], 'nobody is guessed between two');
  assert.deepEqual(of(c('1', 'Avery Quill', true), c('2', 'Avery Quill', true)), []); assert.deepEqual(of(c('1', 'Avery'), c('2', 'Avery', true)), [], 'a first name is not a name');
});

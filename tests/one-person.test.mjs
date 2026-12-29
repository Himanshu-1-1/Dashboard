/* One record per person in the bot's history, on a contact that still exists (integration/people.mjs), and the one way every
   reader opens that history (integration/open.mjs). Made-up people, addresses and ids only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knownMerges, listRule, namedIn, onePerson, onePersonLine, repoint, repointRows, survivors } from '../integration/people.mjs';
import { openFeed } from '../integration/open.mjs';
import { matchPeople } from '../integration/match.mjs';
import { touchAll } from '../scripts/feed_derive.mjs';
import { idHash, teamOf } from '../scripts/ops_rules.mjs';

const contact = (id, name, more = {}) => { const w = name.split(' '); return { id, Full_Name: name, First_Name: w[0], Last_Name: w.slice(1).join(' '), ...more }; };
const CONTACTS = [
  contact('100', 'Orla Venn', { Email: 'orla@tidemark.example', Additional_Email_1: 'orla.venn@oldfirm.example', Phone: '+1 (555) 010-2233' }),
  contact('200', 'Teo Marsh', { Phone: '555-010-7788' }),
  contact('300', 'Pia Holt', { Email: 'shared@holt.example' }),
  contact('301', 'Rex Holt', { Email: 'shared@holt.example' }),
  contact('400', 'Kit Doran'), contact('401', 'Kit Doran'),
  contact('500', 'Lena (Fay) Quill', { Account_Name: { id: '9', name: 'Quill & Co' } }),
];
const person = (id, name, more = {}) => ({ id, name, rel: 'prospect', title: '', org: '', zoho_id: null, ids: [], memory: '', ...more });
const trace = (people, opts = {}) => Object.fromEntries([...survivors({ contacts: CONTACTS, feed: { people }, ...opts })].map(([id, g]) => [id, `${g.to} by ${g.by}`]));

test('a contact that is gone is traced to the one that was kept', () => {
  assert.deepEqual(trace([
    person('a', 'Orla', { zoho_id: '900', ids: [['email', 'Orla.Venn@OldFirm.example']] }), /* any address the kept contact carries */
    person('b', 'Teo', { zoho_id: '901', ids: [['phone', '15550107788']] }), /* their phone, and a word of the name */
    person('c', 'Lena Quill', { zoho_id: '902' }), /* the only one of that full name, brackets and accents aside */
    person('d', 'Rex Holt', { zoho_id: '903', ids: [['email', 'shared@holt.example']] }), /* two share the address: the name says which */
    person('e', 'Orla Venn', { zoho_id: '100', ids: [['email', 'orla@tidemark.example']] }), /* still there: nothing to trace */
    person('f', 'Lena Quill', { zoho_id: '904', org: 'The Quill Group LLC' }), /* the same company, written another way */
  ]), { 900: '100 by email', 901: '200 by phone', 902: '500 by name', 903: '301 by email', 904: '500 by name' });
});

test('nobody is guessed', () => {
  assert.deepEqual(trace([
    person('a', 'Kit Doran', { zoho_id: '910' }), /* two contacts of that name */
    person('b', 'Orla', { zoho_id: '911' }), /* a first name alone */
    person('c', 'Sam Birch', { zoho_id: '912', ids: [['phone', '+1 555 010 7788']] }), /* someone else on that phone */
    person('d', 'Uma Holt', { zoho_id: '913', ids: [['email', 'shared@holt.example']] }), /* neither of the two who share it */
    person('e', 'Nobody Known', { zoho_id: '914' }),
    person('f', 'Lena Quill', { zoho_id: '915', org: 'Harbor Freightways' }), /* the same name at a company that has nothing to do with it */
  ]), {});
  assert.equal(survivors({ contacts: [], feed: { people: [person('a', 'Orla Venn', { zoho_id: '900' })] } }).size, 0, 'with no contacts to look at, nothing can be called gone');
});

test('a merge we know of comes first, follows a second merge, and waits while the contact is still there', () => {
  const pairs = [['920', '921'], ['921', '100'], ['200', '100'], ['930', '931']];
  assert.deepEqual(trace([person('a', 'Teo Marsh', { zoho_id: '920' })], { pairs }), { 920: '100 by merge', 921: '100 by merge' });
  assert.deepEqual(trace([], { named: [{ id: '940', name: 'Lena Quill' }, { id: '941', name: 'Orla' }, { id: null, name: 'Teo Marsh' }] }), { 940: '500 by name' });
  const all = knownMerges();
  assert.ok(all.length && all.every((p) => p.length === 2 && p.every((id) => /^\d{15,}$/.test(id)) && p[0] !== p[1]), 'record ids and nothing else');
  assert.equal(new Set(all.map((p) => p[0])).size, all.length, 'each contact was merged into one other');
});

const FEED = () => ({
  v: 1,
  people: [
    person('us', 'Mack', { rel: 'internal' }),
    person('p1', 'Orla', { rel: 'client', zoho_id: '900', ids: [['email', 'orla@tidemark.example']], memory: 'Runs the yard.' }),
    person('p2', 'Orla Venn', { rel: 'unknown', zoho_id: '100', title: 'Owner', ids: [['linkedin', 'orla-venn']], memory: 'Met in May.' }),
    person('p3', 'teo@marsh.example', { rel: 'unknown' }),
  ],
  items: [
    { id: 'i1', src: 'm365_mail', at: '2026-12-10T15:00:00Z', from: 'p1', p: [['us', 'to'], ['p2', 'cc'], ['p1', 'sender']], text: 'Can you send the quote for the yard?' },
    { id: 'i2', src: 'linkedin', at: '2026-12-08T15:00:00Z', from: 'us', p: [['us', 'sender'], ['p2', 'to']], text: 'Good to meet you, Orla.' },
    { id: 'i3', src: 'm365_mail', at: '2026-12-07T15:00:00Z', from: 'p3', p: [['p3', 'sender'], ['us', 'to']], text: 'Is Friday still on?' },
  ],
  commitments: [{ id: 'c1', iid: 'i1', owner: 'us', who: 'p1', text: 'Send the quote', status: 'open' }],
  partner_notes: [{ iid: 'i1', pid: 'p1', text: 'Asked for a quote' }],
  meetings: [{ id: 'm1', title: 'Yard walk', at: '2026-12-12T15:00:00Z', end: '2026-12-12T16:00:00Z', p: ['p1', 'p2', 'us'] }],
});

test('two records of one person become one, with everything either took part in', () => {
  const before = FEED(); const asked = JSON.stringify(before);
  const r = onePerson(before, CONTACTS);
  assert.equal(JSON.stringify(before), asked, 'the history handed in is left alone');
  assert.deepEqual(r.feed.people.map((p) => p.id), ['us', 'p2', 'p3']);
  const orla = r.feed.people.find((p) => p.id === 'p2');
  assert.deepEqual([orla.name, orla.rel, orla.title, orla.zoho_id, orla.was, orla.memory], ['Orla Venn', 'client', 'Owner', '100', ['p1'], 'Met in May.\n\nRuns the yard.']);
  assert.deepEqual(orla.ids, [['linkedin', 'orla-venn'], ['email', 'orla@tidemark.example']]);
  assert.deepEqual(r.feed.items[0].p, [['us', 'to'], ['p2', 'sender']], 'on a message under both records, once, and as its sender');
  assert.equal(r.feed.items[0].from, 'p2');
  assert.deepEqual(r.feed.items[1], before.items[1]);
  assert.deepEqual([r.feed.commitments[0].who, r.feed.partner_notes[0].pid, r.feed.meetings[0].p], ['p2', 'p2', ['p2', 'us']]);
  assert.deepEqual([...r.gone], [['900', { to: '100', by: 'email' }]]);
  assert.deepEqual([...r.moved], [['p1', 'p2']]);
  assert.deepEqual(r.joined, { relinked: 1, by: { email: 1 }, copies: 1, tied: 0, how: {} });
  assert.match(onePersonLine(r.joined), /^One record per person: 1 people were tied to a contact that is gone .* \(1 by their address\); 1 second records joined/);
  /* what the lists say afterwards: her question of Dec 10 is the newest thing on her record */
  const row = touchAll(r.feed, matchPeople(r.feed, CONTACTS), Date.parse('2026-12-11T12:00:00Z')).find((x) => x.key === 'z:100');
  assert.equal(row.in.at, '2026-12-10T15:00:00Z');
  assert.equal(row.out.at, '2026-12-08T15:00:00Z');
});

test('a person the build ties to a contact by address carries the tie, and a second run changes nothing', () => {
  const contacts = [...CONTACTS, contact('600', 'Teo Vale', { Email: 'teo@marsh.example' })];
  const r = onePerson(FEED(), contacts);
  assert.equal(r.feed.people.find((p) => p.id === 'p3').zoho_id, '600');
  assert.match(onePersonLine(r.joined), /1 people the bot had not tied to any contact are on theirs; the records it had not tied were by the address they used 1\./);
  const again = onePerson(r.feed, contacts);
  assert.equal(again.feed, r.feed);
  assert.equal(again.moved, undefined);
  const right = { people: [person('a', 'Orla Venn', { zoho_id: '100' })], items: [] };
  assert.equal(onePerson(right, CONTACTS).feed, right);
  assert.equal(onePerson(right, []).feed, right, 'no contacts, nothing to say about anyone');
});

test('our own team keeps its records, and a teammate is still found under a joined one', () => {
  const people = [person('m1', 'Orla Venn', { rel: 'internal', zoho_id: '100' }), person('m2', 'Orla Venn', { rel: 'self', ids: [['email', 'orla@tidemark.example']] })];
  const feed = { people, items: [] };
  assert.equal(onePerson(feed, CONTACTS).feed, feed);
  const r = onePerson(FEED(), CONTACTS);
  const file = { people: [{ show: 'Orla', logins: ['Orla'], bot: [idHash('p1')], jira: [] }] };
  assert.deepEqual([...teamOf(file, r.feed)[0].pids], ['p2'], 'the team file may know them by the record that was joined');
});

test('lists kept by contact id name the contact that was kept', () => {
  const gone = new Map([['900', { to: '100', by: 'merge' }], ['901', { to: '200', by: 'merge' }]]);
  const lists = {
    cos_digest: [
      { zoho_id: '100', pid: 'p2', n: 4, open: 1, last: { m365_mail: { at: '2026-12-01T10:00:00Z', dir: 'outbound' }, linkedin: { at: '2026-12-08T10:00:00Z', dir: 'outbound' } }, line: 'LinkedIn 2026-12-08' },
      { zoho_id: '900', pid: 'p1', n: 3, open: 1, last: { m365_mail: { at: '2026-12-10T10:00:00Z', dir: 'inbound' }, zoho_activity: { at: '2026-12-20T10:00:00Z' } }, line: 'Email 2026-12-10' },
      { zoho_id: '901', pid: 'p9', n: 1, open: 0, last: {}, line: '' },
    ],
    ff_summaries: [{ key: 'ff1|100', ff: 'ff1', zid: '100', summary: 'kept' }, { key: 'ff1|900', ff: 'ff1', zid: '900', summary: 'same call' }, { key: 'ff2|900', ff: 'ff2', zid: '900', summary: 'their other call' }],
    fn_drafts: [{ kind_row: 'run', at: 'x' }, { kind_row: 'draft', zid: '900', message: 'old' }, { kind_row: 'draft', zid: '100', message: 'new' }],
    missed_read: [{ kind_row: 'read', key: 'z:901' }, { kind_row: 'read', key: 'p:901' }],
    deal_signals: [{ kind: 'need', zid: '900', need: 'one' }, { kind: 'need', zid: '100', need: 'two' }],
    untouched: [{ zid: '900' }],
  };
  const same = lists.untouched;
  const n = repoint(lists, gone, new Map([['p1', 'p2']]));
  assert.equal(n, 7);
  assert.deepEqual(lists.cos_digest, [
    { zoho_id: '100', pid: 'p2', n: 7, open: 2, last: { m365_mail: { at: '2026-12-10T10:00:00Z', dir: 'inbound' }, linkedin: { at: '2026-12-08T10:00:00Z', dir: 'outbound' }, zoho_activity: { at: '2026-12-20T10:00:00Z' } }, line: 'Email 2026-12-10' },
    { zoho_id: '200', pid: 'p9', n: 1, open: 0, last: {}, line: '' },
  ]);
  assert.deepEqual(lists.ff_summaries.map((r) => [r.key, r.zid, r.summary]), [['ff1|100', '100', 'kept'], ['ff2|100', '100', 'their other call']]);
  assert.deepEqual(lists.fn_drafts.map((r) => r.message || r.kind_row), ['run', 'new'], 'the kept contact has its own draft');
  assert.deepEqual(lists.missed_read.map((r) => r.key).sort(), ['p:901', 'z:200']);
  assert.deepEqual(lists.deal_signals.map((r) => [r.zid, r.need]), [['100', 'one'], ['100', 'two']]);
  assert.equal(lists.untouched, same);
  const rows = [{ zid: '100', ff: 'a' }];
  assert.equal(repointRows(rows, gone, listRule('ff_summaries')), rows, 'a list that names nobody who is gone is the same list');
  assert.equal(repoint({ ff_summaries: rows }, new Map()), 0);
  assert.deepEqual(namedIn({ fn_tg_people: [{ zoho_id: '900', name: 'Orla Venn' }], res_people: [{ zid: '901', n: 'Teo Marsh' }] }), [{ id: '900', name: 'Orla Venn' }, { id: '901', name: 'Teo Marsh', firm: undefined }]);
});

test('the history is opened one way: one person, one message, one sender', () => {
  const raw = FEED();
  /* one chat, scanned on each of her two records */
  const block = ['Chat with: Orla Venn', 'Date: 2026-12-08', 'Me: Good to meet you, Orla. (3:00 PM)', 'Date: 2026-12-09', 'Orla Venn: Likewise, shall we talk Friday? (11:00 AM)'].join('\n');
  raw.items.push({ id: 'i4', src: 'linkedin', at: '2026-12-09T18:00:00Z', p: [['p1', 'sender']], text: block }, { id: 'i6', src: 'linkedin', at: '2026-12-09T20:00:00Z', p: [['p2', 'sender']], text: block });
  raw.items.push({ id: 'i5', src: 'm365_mail', at: '2026-12-11T18:00:00Z', title: 'Accepted: Yard walk', from: 'p1', p: [['us', 'to']], text: 'Orla has accepted this invitation.' });
  const log = [];
  const r = openFeed(raw, { contacts: CONTACTS, pairs: [], log: (x) => log.push(x) });
  assert.equal(log.length, 3, log.join('\n'));
  assert.match(log[0], /^One record per person/); assert.match(log[1], /^LinkedIn chats/); assert.match(log[2], /^The bot's history/);
  assert.ok(!JSON.stringify(r.feed).includes('"p1","'), 'nothing is left on the second record');
  assert.equal(r.feed.items.filter((i) => /shall we talk Friday/.test(i.text)).length, 1, 'a chat found on both records is one chat');
  assert.equal(r.feed.items.find((i) => i.id === 'i5').text, '');
  assert.deepEqual(r.feed.items.find((i) => i.id === 'i5').p[0], ['p2', 'sender']);
  assert.equal(r.gone.get('900').to, '100'); assert.equal(r.moved.get('p1'), 'p2');
  const quiet = []; const again = openFeed(r.feed, { contacts: CONTACTS, pairs: [], log: (x) => quiet.push(x) });
  assert.equal(again.feed, r.feed, quiet.join('\n')); assert.equal(quiet.length, 0);
  /* with no contacts at hand the other two steps still run, and a step that fails says so and goes on */
  assert.equal(openFeed(FEED(), { log: () => {} }).gone.size, 0);
  const broken = []; const bad = openFeed({ people: [{ get id() { throw new Error('a record that cannot be read'); } }], items: [] }, { contacts: CONTACTS, log: (x) => broken.push(x) });
  assert.ok(bad.feed && /could not be put together \(a record that cannot be read\)/.test(broken[0]), broken[0]);
});

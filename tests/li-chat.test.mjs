// LinkedIn chats in the bot's feed, one item per message (integration/connectors/linkedin.mjs). Made-up people and made-up words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { accountsFrom, digestLines, localMs, NOBODY, parseChat, splitChats, splitLine, timesOf } from '../integration/connectors/linkedin.mjs';

const people = [
  { id: 'P-MACK', name: 'Mack Example', rel: 'internal', ids: [['email', 'm@example.com']], memory: null, zoho_id: null },
  { id: 'P-SHRUTI', name: 'Shruti Example', rel: 'internal', ids: [], memory: null, zoho_id: null },
  { id: 'P-DANA', name: 'Dana Reyes', rel: 'partner', ids: [], zoho_id: 'Z1' },
  { id: 'P-LUIS', name: 'Luis Ortega', rel: 'prospect', ids: [], zoho_id: 'Z2' },
];
const chat = (id, at, pid, text) => ({ id, src: 'linkedin', kind: 'message', at, title: '', p: pid ? [[pid, 'sender']] : [], text });
const feedOf = (items, extra = {}) => ({ v: 1, people, items, commitments: [], stats: { items: items.length, by_source: { linkedin: items.length } }, ...extra });
const senderOf = (it) => ((it.p || []).find((x) => x[1] === 'sender') || [])[0] || null;

test('a block is read into its messages, whoever wrote them', () => {
  const c = parseChat(['Chat with: Dana Reyes', 'LinkedIn headline of Dana Reyes: Operations lead | Board member', 'Date: 2026-12-09', 'Me: Hi Dana,', '', 'Two things: the plan, and the date.', 'Topics: one, two', '', 'Mack (10:50 AM)', 'Date: 2026-12-10', 'Dana Reyes: Thank you, both work (4:05 PM)', 'Me: Good (5:13 PM)'].join('\n'));
  assert.equal(c.name, 'Dana Reyes');
  assert.equal(c.headline, 'Operations lead | Board member');
  assert.deepEqual(c.messages.map((m) => [m.who, m.day, m.clock]), [['me', '2026-12-09', [10, 50]], ['them', '2026-12-10', [16, 5]], ['me', '2026-12-10', [17, 13]]]);
  assert.equal(c.messages[0].text, 'Hi Dana,\n\nTwo things: the plan, and the date.\nTopics: one, two\n\nMack');
  assert.equal(parseChat('Hi Dana, a plain message'), null);
});

test('a time after the scan is read as India time, and nothing is later than the scan', () => {
  const scan = Date.parse('2026-12-22T02:57:40.855Z');
  const m = [{ who: 'me', day: '2026-12-22', clock: [0, 28], text: 'a' }, { who: 'them', day: '2026-12-22', clock: [1, 19], text: 'b' }];
  assert.deepEqual(timesOf(m, scan).map((t) => new Date(t).toISOString()), ['2026-12-21T18:58:00.000Z', '2026-12-21T19:49:00.000Z']);
  /* Central fits, so Central it is */
  assert.equal(new Date(timesOf([{ who: 'me', day: '2026-12-10', clock: [17, 13], text: 'a' }], Date.parse('2026-12-10T23:13:00Z'))[0]).toISOString(), '2026-12-10T23:13:00.000Z');
  /* no time, no day, and two messages in one minute still come in order and before the scan */
  const t = timesOf([{ who: 'me', day: null, clock: null, text: 'a' }, { who: 'them', day: null, clock: null, text: 'b' }], scan);
  assert.ok(t[0] < t[1] && t[1] <= scan);
  assert.equal(new Date(localMs('2026-07-01', 9, 0, 'America/Chicago')).toISOString(), '2026-07-01T14:00:00.000Z');
});

test('a chat that ends on our own message is no longer a message from them', () => {
  const { feed, split } = splitChats(feedOf([chat('A', '2026-12-22T02:57:40.855Z', 'P-DANA', 'Chat with: Dana Reyes\nDate: 2026-12-22\nMe: Hi Dana, sharing a short video about partnerships. (12:28 AM)')]), { notes: [{ Note_Content: "Dec 21, 2026: Exact messages:\nOur side (Dec 21): \"Hi Dana, sharing a short video about partnerships.\"\nLogged from Shruti's LinkedIn messages.", Parent_Id: { id: 'Z1' } }] });
  assert.equal(feed.items.length, 1);
  assert.equal(senderOf(feed.items[0]), 'P-SHRUTI');
  assert.deepEqual(feed.items[0].p, [['P-SHRUTI', 'sender'], ['P-DANA', 'to']]);
  assert.equal(feed.items[0].id, 'A');
  assert.equal(feed.items[0].text, 'Hi Dana, sharing a short video about partnerships.');
  assert.equal(feed.items[0].at, '2026-12-21T18:58:00.000Z');
  assert.deepEqual([split.chats, split.ours, split.theirs, split.whose_unknown], [1, 1, 0, 0]);
  assert.match(splitLine(split), /1 read into 1 messages, 1 from our side/);
});

test('both sides come apart in order, newest first, and the last one keeps the id', () => {
  const { feed } = splitChats(feedOf([
    { id: 'M', src: 'm365_mail', kind: 'message', at: '2026-12-10T20:00:00.000Z', title: 'Plan', p: [['P-LUIS', 'sender']], text: 'Hello' },
    chat('B', '2026-12-10T23:13:00.000Z', 'P-DANA', 'Chat with: Dana Reyes\nDate: 2026-12-10\nDana Reyes: Are you free? (1:00 PM)\nMe: Yes, Mack (5:13 PM)'),
  ]));
  assert.deepEqual(feed.items.map((i) => [i.id, i.at, senderOf(i)]), [['B', '2026-12-10T23:13:00.000Z', 'P-MACK'], ['M', '2026-12-10T20:00:00.000Z', 'P-LUIS'], ['B.1', '2026-12-10T19:00:00.000Z', 'P-DANA']]);
  assert.equal(feed.stats.items, 3);
  assert.equal(feed.stats.by_source.linkedin, 2);
});

test('the sender field and the direction follow the writer, as the page reads them', () => {
  const block = { ...chat('B', '2026-12-10T23:13:00.000Z', 'P-DANA', 'Chat with: Dana Reyes\nDate: 2026-12-10\nDana Reyes: Are you free? (1:00 PM)\nMe: Yes, Mack (5:13 PM)'), from: 'P-DANA', dir: 'n/a' };
  const { feed } = splitChats(feedOf([block]));
  assert.deepEqual(feed.items.map((i) => [i.from, i.dir]), [['P-MACK', 'outbound'], ['P-DANA', 'inbound']]);
});

test('the one line per person comes from the message, not from the top of the block', () => {
  const { feed } = splitChats(feedOf([chat('B', '2026-12-10T23:13:00.000Z', 'P-DANA', 'Chat with: Dana Reyes\nLinkedIn headline of Dana Reyes: Operations lead\nDate: 2026-12-10\nDana Reyes: Are you free? (1:00 PM)\nMe: Yes, here is the page https://example.test/x and the plan. Mack (5:13 PM)')]));
  const rows = [
    { zoho_id: 'Z1', pid: 'P-DANA', n: 3, last: { linkedin: { at: '2026-12-10T23:13:00.000Z', dir: 'n/a' } }, line: 'linkedin 2026-12-10, Dana Reyes: Chat with: Dana Reyes LinkedIn headline of Dana Reyes: Operations lead' },
    { zoho_id: 'Z1', pid: 'P-DANA', n: 3, last: { linkedin: { at: 'x', dir: 'n/a' }, m365_mail: { at: 'y', dir: 'inbound' } }, line: 'Email 2026-12-12, Dana Reyes: Thank you for the plan.' },
    { zoho_id: 'Z2', pid: 'P-LUIS', n: 1, last: {}, line: 'Call 2026-12-01: Went through the plan.' },
  ];
  const { digest, fixed } = digestLines(rows, feed);
  assert.equal(fixed, 1);
  assert.match(digest[0].line, /^LinkedIn 2026-12-10, Mack[^:]*: Yes, here is the page and the plan\. Mack$/);
  assert.deepEqual(digest[0].last.linkedin, { at: '2026-12-10T23:13:00.000Z', dir: 'outbound' });
  assert.equal(digest[1].line, rows[1].line, 'a newer email keeps its line'); assert.equal(digest[1].last.linkedin.dir, 'outbound'); assert.deepEqual(digest[1].last.m365_mail, rows[1].last.m365_mail);
  assert.equal(digest[2], rows[2]);
  assert.equal(rows[0].last.linkedin.dir, 'n/a', 'the input is left as it was');
  assert.deepEqual(digestLines(null, feed).digest, []);
});

test('a block that says whose account it is, and by which clock, is taken at its word', () => {
  const at = (top) => splitChats(feedOf([chat('X', '2026-12-11T20:00:00.000Z', 'P-LUIS', `Chat with: Luis Ortega\n${top}\nDate: 2026-12-10\nMe: Would next month suit you better? (5:13 PM)`)])).feed.items[0];
  assert.deepEqual([senderOf(at('Account: Shruti (times in Asia/Kolkata)')), at('Account: Shruti (times in Asia/Kolkata)').at], ['P-SHRUTI', '2026-12-10T11:43:00.000Z']);
  assert.deepEqual([senderOf(at('Account: mack')), at('Account: mack').at], ['P-MACK', '2026-12-10T23:13:00.000Z']);
  assert.equal(at('Account: Mack (times in Nowhere/Land)').at, '2026-12-10T23:13:00.000Z', 'a clock nobody knows is ignored');
  assert.equal(parseChat('Chat with: Luis Ortega\nDate: 2026-12-10\nMe: Account: Mack is the name on it (5:13 PM)').account, '', 'only at the top of the block');
});

test('a message seen in two scans is kept once, and a promise tied to the dropped copy follows it', () => {
  const text = 'Chat with: Dana Reyes\nDate: 2026-12-08\nMe: I will send the outline this week. (10:29 AM)';
  const { feed, split } = splitChats(feedOf([chat('NEW', '2026-12-09T17:00:00.000Z', 'P-DANA', text), chat('OLD', '2026-12-08T17:08:00.000Z', 'P-DANA', text)], { commitments: [{ id: 'c1', iid: 'OLD', text: 'send the outline' }] }));
  assert.equal(feed.items.length, 1);
  assert.equal(split.repeats, 1);
  assert.equal(feed.commitments[0].iid, feed.items[0].id);
});

test('whose account it was: the notes first, then the list of people not in Zoho, a signature, a greeting', () => {
  const run = (text, opts, pid = 'P-LUIS') => senderOf(splitChats(feedOf([chat('X', '2026-12-10T23:13:00.000Z', pid, text)]), opts).feed.items.slice(-1)[0]);
  const mine = 'Chat with: Luis Ortega\nDate: 2026-12-10\nMe: Would next month suit you better? (5:13 PM)';
  /* the only account the notes on this contact name */
  assert.equal(run(mine, { notes: [{ Note_Content: 'Dec 1, 2026: Exact messages:\nLogged from Mack’s LinkedIn messages.', Parent_Id_id: 'Z2' }] }), 'P-MACK');
  assert.equal(run(mine, { nonZoho: { rows: [{ name: 'Luis Ortega', accounts: ['shruti'] }] } }), 'P-SHRUTI');
  assert.equal(run('Chat with: Luis Ortega\nDate: 2026-12-10\nMe: Talk soon.\nMack (5:13 PM)', {}), 'P-MACK');
  assert.equal(run('Chat with: Luis Ortega\nDate: 2026-12-10\nMe: How was the trip? (5:13 PM)\nLuis Ortega: Hi Shruti, all good (5:20 PM)', {}), 'P-SHRUTI');
  /* nothing to go by: ours, by nobody in particular, and never theirs */
  const { feed, split } = splitChats(feedOf([chat('X', '2026-12-10T23:13:00.000Z', 'P-LUIS', mine)]));
  assert.equal(senderOf(feed.items[0]), NOBODY);
  assert.equal(feed.people.find((p) => p.id === NOBODY).rel, 'self', 'ours, and in no list of people');
  assert.deepEqual(feed.people.find((p) => p.id === NOBODY).ids, []);
  assert.equal(split.whose_unknown, 1);
  assert.equal(accountsFrom([{ Note_Content: 'no source', Parent_Id: { id: 'Z1' } }]).byContact.size, 0);
});

test('a group chat: a teammate by name is ours, a stranger is nobody’s message', () => {
  const { feed, split } = splitChats(feedOf([chat('G', '2026-12-10T23:40:00.000Z', 'P-DANA', 'Chat with: Planning group\nLinkedIn group conversation: Dana, Shruti and Mack\nDate: 2026-12-10\nMe: Welcome all (5:00 PM)\nShruti Example: Glad to be here (5:05 PM)\nDana Reyes: Same here (5:10 PM)\nPat Stranger: Hello (5:20 PM)')]), { nonZoho: { rows: [{ name: 'Planning group', accounts: ['mack'] }] } });
  const by = feed.items.slice().reverse().map((i) => [senderOf(i), i.text]);
  assert.deepEqual(by, [['P-MACK', 'Welcome all'], ['P-SHRUTI', 'Glad to be here'], ['P-DANA', 'Same here'], [null, 'Pat Stranger: Hello']]);
  assert.equal(split.others, 2);
});

test('running it again, or on a feed with no such blocks, changes nothing', () => {
  const once = splitChats(feedOf([chat('B', '2026-12-10T23:13:00.000Z', 'P-DANA', 'Chat with: Dana Reyes\nDate: 2026-12-10\nDana Reyes: Are you free? (1:00 PM)\nMe: Yes (5:13 PM)')])).feed;
  const twice = splitChats(once);
  assert.equal(twice.feed, once);
  assert.equal(twice.split.chats, 0);
  const none = { people, items: [{ id: 'W', src: 'whatsapp', at: '2026-12-10T00:00:00.000Z', p: [['P-DANA', 'sender']], text: 'Chat with: this is only a phrase' }] };
  assert.equal(splitChats(none).feed, none);
  assert.deepEqual(splitChats(null), { feed: null, split: { chats: 0, messages: 0, ours: 0, theirs: 0, others: 0, repeats: 0, whose_unknown: 0, unread: 0 } });
});

/* The bot's history in one shape (scripts/feed_tidy.mjs), on made-up mail and chats only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedWords, chatParties, CROWD, groupName, isNotice, senderOf, tidyFeed, tidyLine } from '../scripts/feed_tidy.mjs';

const people = [
  { id: 'tm', name: 'Mack', rel: 'self' }, { id: 'ts', name: 'Shruti', rel: 'internal' },
  { id: 'a', name: 'Ana Reyes', rel: 'partner' }, { id: 'b', name: 'Ben Ode', rel: 'client' },
  ...Array.from({ length: 12 }, (_, i) => ({ id: 'g' + i, name: 'Guest ' + i, rel: 'unknown' })),
];
const mail = (o) => Object.assign({ id: 'm', src: 'm365_mail', at: '2026-12-05T15:00:00Z', title: 'Pricing', text: 'Hello', p: [] }, o);

test('every item says who sent it in the role `sender`, however the bot named them', () => {
  const { feed, tidy } = tidyFeed({ people, items: [
    mail({ id: '1', p: [['a', 'sender'], ['tm', 'to']] }),
    mail({ id: '2', p: [['tm', 'from'], ['a', 'to']] }),
    mail({ id: '3', from: 'ts', p: [['a', 'to'], ['ts', 'cc']] }), /* copied on her own mail */
    mail({ id: '4', p: [['a', 'to']] }), /* nobody knows */
    { id: '5', src: 'fireflies', at: '2026-12-05T15:00:00Z', p: [['a', 'attendee'], ['tm', 'from']] }, /* a call has no sender */
  ] });
  assert.deepEqual(feed.items.map(senderOf), ['a', 'tm', 'ts', null, 'tm']);
  assert.deepEqual(feed.items[1].p, [['tm', 'sender'], ['a', 'to']]);
  assert.deepEqual(feed.items[2].p, [['ts', 'sender'], ['a', 'to']], 'once, as the sender');
  assert.deepEqual(feed.items[4].p, [['a', 'attendee'], ['tm', 'from']]);
  assert.equal(tidy.senders, 2);
});

test('an answer to an invitation keeps only the words a person added', () => {
  const google = 'Dana Reyes has accepted this invitation.\n\nPartner sync\nWhen\nFri Dec 11, 2026 10am\nWhere\nhttps://meet.example/abc';
  assert.equal(addedWords('Accepted: Partner sync', google), '');
  assert.equal(addedWords('Accepted: Partner sync', ''), '');
  assert.equal(addedWords('Declined: Partner sync', 'Dana Reyes has declined this invitation with this note:\n\n"Travelling that day, can we do Monday?"\n\nPartner sync'), 'Travelling that day, can we do Monday?');
  assert.equal(addedWords('Accepted: Partner sync', 'Looking forward to it, please bring the deck.\n\nDISCLAIMER: This email is confidential.'), 'Looking forward to it, please bring the deck.');
  assert.equal(addedWords('Tentative: Partner sync', '[cid:logo.png] https://northquay.example'), '');
  assert.equal(addedWords('Accepted: Partner sync', 'Sent from my iPhone'), '');
  /* not an answer to an invitation at all */
  assert.equal(addedWords('Re: Partner sync', google), null);
  assert.equal(addedWords('We accepted: new terms', 'Hello'), null);
});

test('a system’s notice from someone outside is contact, not a message; ours are left for the reader to tell', () => {
  for (const t of ['Automatic reply: Pricing', 'Out of Office: Pricing', 'Invitation: Sync @ Fri', 'Updated invitation: Sync', 'Canceled: Sync', 'Cancelled event: Sync', 'Meeting Forward Notification: Sync', 'A reminder for our upcoming meeting', 'Reminder for your appointment']) assert.equal(isNotice(t), true, t);
  for (const t of ['Re: invitation to bid', 'Cancel my order', 'Pricing', 'Office hours', 'Re: A reminder for our upcoming meeting', 'Reminder for our meeting notes', 'A reminder about the NDA']) assert.equal(isNotice(t), false, t);
  const { feed, tidy } = tidyFeed({ people, items: [
    mail({ id: '1', title: 'Automatic reply: Pricing', text: 'I am away until Monday.', p: [['a', 'sender'], ['tm', 'to']] }),
    mail({ id: '2', title: 'Invitation: Sync', text: 'Join here', p: [['tm', 'from'], ['a', 'to']] }),
    mail({ id: '3', title: 'Accepted: Sync', text: 'Ana Reyes has accepted this invitation.', p: [['a', 'sender'], ['tm', 'to']] }),
    mail({ id: '4', title: 'Accepted: Sync', text: 'Can we push it by an hour?', p: [['a', 'sender'], ['tm', 'to']] }),
  ] });
  const by = Object.fromEntries(feed.items.map((i) => [i.id, i]));
  assert.equal(by['1'].auto, true);
  assert.equal(by['1'].text, 'I am away until Monday.', 'its words stay: they say when someone is back');
  assert.equal(by['2'].auto, undefined);
  assert.deepEqual([by['3'].text, by['4'].text], ['', 'Can we push it by an hour?']);
  assert.deepEqual([tidy.answers, tidy.answers_kept, tidy.notices], [2, 1, 1]);
});

test('our WhatsApp messages say who they went to: the other person, or the few who write in a small group', () => {
  const wa = (id, chat, by, ck) => ({ id, src: 'whatsapp', at: '2026-12-05T15:00:00Z', chat, ck: ck || chat, text: 'x', p: [[by, 'sender']] });
  const { feed, tidy } = tidyFeed({ people, items: [
    wa('1', '111@s.whatsapp.net', 'a'), wa('2', '111@s.whatsapp.net', 'tm'),
    wa('3', '222@g.us', 'a'), wa('4', '222@g.us', 'b'), wa('5', '222@g.us', 'ts'),
    wa('6', '333@s.whatsapp.net', 'tm'), /* nobody has answered there: nobody to name */
  ] });
  const p = Object.fromEntries(feed.items.map((i) => [i.id, i.p]));
  assert.deepEqual(p['1'], [['a', 'sender']], 'theirs is left as it was');
  assert.deepEqual(p['2'], [['tm', 'sender'], ['a', 'to']]);
  assert.deepEqual(p['5'], [['ts', 'sender'], ['a', 'to'], ['b', 'to']]);
  assert.deepEqual(p['6'], [['tm', 'sender']]);
  assert.equal(tidy.addressed, 2);
});

test('a group many outside people write in is a community, and someone who spoke twice in a thousand is nobody’s addressee', () => {
  const ours = new Set(['tm', 'ts']);
  const say = (n, by, chat) => Array.from({ length: n }, () => ({ src: 'whatsapp', chat, ck: chat, p: [[by, 'sender']] }));
  const community = Array.from({ length: CROWD.writers + 1 }, (_, i) => say(1, 'g' + i, 'c@g.us')).flat();
  const busy = Array.from({ length: CROWD.regular + 1 }, (_, i) => say(10, 'g' + i, 'd@g.us')).flat();
  const team = [...say(1000, 'tm', 'e@g.us'), ...say(300, 'a', 'e@g.us'), ...say(2, 'b', 'e@g.us')];
  const chats = chatParties([...community, ...busy, ...team], ours);
  assert.equal(chats.get('c@g.us').crowd, true);
  assert.equal(chats.get('d@g.us').crowd, true);
  assert.deepEqual(chats.get('e@g.us'), { crowd: false, to: ['a'] });
  const { feed, tidy } = tidyFeed({ people, items: community.concat(say(1, 'tm', 'c@g.us')) });
  assert.ok(feed.items.every((i) => i.crowd === true));
  assert.deepEqual(feed.items[feed.items.length - 1].p, [['tm', 'sender']], 'what we say there is said to nobody in particular');
  assert.equal(tidy.crowd, CROWD.writers + 2);
});

test('an imported chat has its title where another has an address, and one person can stand under two records', () => {
  const wa = (by, chat, ck) => ({ src: 'whatsapp', chat, ck, p: [[by, 'sender']] });
  const chats = chatParties([wa('a', '111@s.whatsapp.net', 'k1'), wa('b', '111@s.whatsapp.net', 'k1'), wa('tm', '111@s.whatsapp.net', 'k1')], new Set(['tm']));
  assert.deepEqual(chats.get('k1').to, ['a', 'b'], 'in a one-to-one chat every record from outside is that one person');
  assert.equal(groupName({ ck: 'k', chat: '1@g.us' }, { k: 'Harbor build' }), 'Harbor build');
  assert.equal(groupName({ ck: 'k', chat: '1@g.us' }, {}), 'a WhatsApp group');
  assert.equal(groupName({ ck: 'k', chat: '1@s.whatsapp.net' }, { k: 'Ana' }), '');
  assert.equal(groupName({ chat: 'Northquay & Tech Transpire' }, {}), 'Northquay & Tech Transpire');
  assert.equal(groupName({ chat: 'Ana Reyes' }, {}), '');
});

test('running it twice changes nothing, a feed that needs nothing passes untouched, and the log line counts', () => {
  const feed = { people, items: [
    mail({ id: '1', title: 'Accepted: Sync', text: 'Ana Reyes has accepted this invitation.', p: [['a', 'from'], ['tm', 'to']] }),
    { id: '2', src: 'whatsapp', chat: '111@s.whatsapp.net', ck: 'k', text: 'x', p: [['a', 'sender']] },
    { id: '3', src: 'whatsapp', chat: '111@s.whatsapp.net', ck: 'k', text: 'y', p: [['tm', 'sender']] },
  ] };
  const before = JSON.stringify(feed);
  const once = tidyFeed(feed); const twice = tidyFeed(once.feed);
  assert.equal(JSON.stringify(feed), before, 'the input is left alone');
  assert.deepEqual(twice.feed.items, once.feed.items);
  assert.equal(twice.feed, once.feed);
  assert.deepEqual(tidyFeed(null), { feed: null, tidy: { items: 0, senders: 0, answers: 0, answers_kept: 0, notices: 0, addressed: 0, crowd: 0 } });
  assert.match(tidyLine(once.tidy), /^The bot's history: 1 of 3 items named their sender another way/);
  assert.doesNotMatch(tidyLine(once.tidy), /Ana|undefined|NaN/);
});

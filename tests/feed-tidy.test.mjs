/* The bot's history in one shape (integration/kinds.mjs), on made-up mail and chats only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senderOf } from '../integration/kinds/conversation.mjs';
import { addedWords, isNotice } from '../integration/kinds/email.mjs';
import { chatParties, CROWD, groupName } from '../integration/kinds/message.mjs';
import { KINDS, lacks, lineage, tidyFeed, tidyLine } from '../integration/kinds.mjs';
import { createRequire } from 'node:module';

const A = createRequire(import.meta.url)('../artifact/apps.js');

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
  const say = (n, by, chat) => Array.from({ length: n }, (_, i) => ({ id: `${chat}|${by}|${i}`, src: 'whatsapp', at: '2026-12-05T15:00:00Z', chat, ck: chat, p: [[by, 'sender']] }));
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
  const src = 'whatsapp';
  assert.equal(groupName({ src, ck: 'k', chat: '1@g.us' }, { k: 'Harbor build' }), 'Harbor build');
  assert.equal(groupName({ src, ck: 'k', chat: '1@g.us' }, {}), 'a WhatsApp group');
  assert.equal(groupName({ src, ck: 'k', chat: '1@s.whatsapp.net' }, { k: 'Ana' }), '');
  assert.equal(groupName({ src, chat: 'Northquay & Tech Transpire' }, {}), 'Northquay & Tech Transpire');
  assert.equal(groupName({ src, chat: 'Ana Reyes' }, {}), '');
  assert.equal(groupName({ src: 'm365_mail', chat: 'Northquay & Tech Transpire' }, {}), '', 'an email was written in no chat');
});

test('running it twice changes nothing, a feed that needs nothing passes untouched, and the log line counts', () => {
  const feed = { people, items: [
    mail({ id: '1', title: 'Accepted: Sync', text: 'Ana Reyes has accepted this invitation.', p: [['a', 'from'], ['tm', 'to']] }),
    { id: '2', src: 'whatsapp', at: '2026-12-05T15:00:00Z', chat: '111@s.whatsapp.net', ck: 'k', text: 'x', p: [['a', 'sender']] },
    { id: '3', src: 'whatsapp', at: '2026-12-05T15:01:00Z', chat: '111@s.whatsapp.net', ck: 'k', text: 'y', p: [['tm', 'sender']] },
  ] };
  const before = JSON.stringify(feed);
  const once = tidyFeed(feed); const twice = tidyFeed(once.feed);
  assert.equal(JSON.stringify(feed), before, 'the input is left alone');
  assert.deepEqual(twice.feed.items, once.feed.items);
  assert.equal(twice.feed, once.feed);
  assert.deepEqual(tidyFeed(null), { feed: null, tidy: { items: 0, senders: 0, answers: 0, answers_kept: 0, notices: 0, addressed: 0, crowd: 0, left_out: 0 }, apps: {} });
  assert.deepEqual(once.apps, { m365_mail: { n: 1, bad: 0, newest: once.feed.items[0].at }, whatsapp: { n: 2, bad: 0, newest: '2026-12-05T15:01:00Z' } }, 'what each app brought');
  assert.match(tidyLine(once.tidy), /^The bot's history: 1 of 3 items named their sender another way/);
  assert.doesNotMatch(tidyLine(once.tidy), /Ana|undefined|NaN/);
});

test('a kind goes through its parent’s steps first and then its own, and says what a record must carry', () => {
  assert.deepEqual(lineage('email'), ['record', 'conversation', 'email']);
  assert.deepEqual(lineage('message'), ['record', 'conversation', 'message']);
  assert.deepEqual(lineage('call'), ['record', 'call'], 'a call was not written to anybody');
  assert.deepEqual(lineage('hologram'), ['record']);
  for (const k of Object.keys(KINDS)) for (const a of lineage(k)) assert.ok(KINDS[a], a);
  /* every app brings a kind that is described */
  for (const k of A.keys()) assert.ok(KINDS[A.kindOf(k)], k);
  assert.deepEqual(lacks({ src: 'whatsapp', at: 'yesterday' }), ['id', 'at']);
  assert.deepEqual(lacks({ id: '1', src: 'outlook', at: '2026-12-05T15:00:00Z', who: [] }), ['who'], 'a meeting is with somebody');
  assert.deepEqual(lacks(null), ['everything']);
});

test('an item with no id or no time is left out and counted, and every other one says its kind in our words', () => {
  const { feed, tidy } = tidyFeed({ people, items: [
    { id: '1', src: 'fireflies', kind: 'meeting', at: '2026-12-05T15:00:00Z', p: [] },
    { id: '2', src: 'zoho_activity', kind: 'crm_activity', at: '2026-12-05T15:00:00Z', p: [] },
    { id: '3', src: 'whatsapp', at: 'yesterday', p: [['a', 'sender']] },
    { src: 'whatsapp', at: '2026-12-05T15:00:00Z', p: [['a', 'sender']] }, null,
  ] });
  assert.deepEqual(feed.items.map((i) => [i.id, i.kind]), [['1', 'call'], ['2', 'activity']]);
  assert.equal(tidy.left_out, 3);
});

/* What the layer is for (Hemang, Dec 29, 2026): Gmail beside Outlook, text messages beside WhatsApp. The app gets one line in
   artifact/apps.js and hands over records; nothing written for emails or for messages is written again. */
const withApps = (more, run) => { Object.assign(A.APPS, more); try { run(); } finally { for (const k of Object.keys(more)) delete A.APPS[k]; } };
test('a second mail app and a second chat app go through what every email and every message goes through', () => {
  withApps({ gmail: { kind: 'email', say: 'Email', name: 'Gmail' }, sms: { kind: 'message', say: 'Text message', name: 'Text messages' } }, () => {
    const at = '2026-12-05T15:00:00Z';
    const { feed } = tidyFeed({ people, items: [
      { id: '1', src: 'gmail', at, title: 'Accepted: Sync', text: 'Ana Reyes has accepted this invitation.', p: [['a', 'from'], ['tm', 'to']] },
      { id: '2', src: 'gmail', at, title: 'Automatic reply: Pricing', text: 'Away until Monday.', p: [['a', 'sender'], ['tm', 'to']] },
      { id: '3', src: 'sms', at, ck: 't1', text: 'On my way', p: [['a', 'sender']] },
      { id: '4', src: 'sms', at, ck: 't1', text: 'See you there', p: [['tm', 'sender']] },
    ] });
    const by = Object.fromEntries(feed.items.map((i) => [i.id, i]));
    assert.deepEqual([by['1'].kind, by['1'].text, by['1'].p[0]], ['email', '', ['a', 'sender']], 'an answer to an invitation says nothing by itself, whichever mailbox it came to');
    assert.equal(by['2'].auto, true);
    assert.deepEqual([by['4'].kind, by['4'].p], ['message', [['tm', 'sender'], ['a', 'to']]], 'our text message names who it went to');
    assert.deepEqual([A.say(by['4']), A.withThem(by['4']), A.talk(by['1'])], ['Text message', true, true]);
  });
  /* an app nobody has given a line yet still reads as what its connector said it is */
  const it = tidyFeed({ people, items: [{ id: '9', src: 'signal', kind: 'message', at: '2026-12-05T15:00:00Z', p: [['a', 'sender']] }] }).feed.items[0];
  assert.deepEqual([it.kind, A.message(it), A.say(it), A.name(it)], ['message', true, 'Message', 'signal']);
});

// What the suggested messages learn from what was sent (scripts/draft_learn.mjs). Made-up messages only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SET, TAGS, MODEL_TAGS, similarity, stripSignature, shapeOf, mechTags, outcomeOf, pairUp, classOf, sitOf, sitLabel, rulesFrom, rulesFor, targetWords, addNote,
  weekOf, weekStats, sitAgain, pickExamples, massOpenings, isMass, maskExample, leaked, standing, cleanSituation, norm, parseKey, acrossChannels } from '../scripts/draft_learn.mjs';

const DAY = 864e5;
const NOW = Date.parse('2026-12-17T15:00:00Z');
const DRAFT = 'Hi Jordan,\n\nGood to hear the pilot went well. Would you be open to a 20 minute call next week to go through the next phase?\n\nMack';

test('likeness is word for word, and a signature block never counts as part of the message', () => {
  assert.equal(similarity(DRAFT, DRAFT), 1);
  assert.equal(similarity('Subject: Next phase\n\n' + DRAFT, DRAFT), 1, 'the subject line is not the message');
  assert.ok(similarity(DRAFT, DRAFT.replace('Good to hear', 'Glad')) > 0.85);
  assert.ok(similarity(DRAFT, 'Jordan, send me the numbers when you have them.') < 0.3);
  assert.equal(similarity('', ''), 1);
  assert.equal(similarity('Hello there', ''), 0);
  const mail = 'Hi Jordan,\n\nThe numbers look right.\n\nThanks,\nMack\nFounder, Example Co\n[number]\n[link]';
  assert.equal(stripSignature(mail), 'Hi Jordan,\n\nThe numbers look right.\n\nThanks,\nMack');
  assert.equal(stripSignature('One line with no sign-off'), 'One line with no sign-off');
  assert.equal(stripSignature('All set.\n\nRegards, Mack\nExample Co'), 'All set.\n\nRegards, Mack');
});

test('the shape of a message: greeting, sign-off, a call ask, a closing question', () => {
  const d = shapeOf(DRAFT);
  assert.deepEqual({ greet: d.greet, sign: d.sign, callAsk: d.callAsk, endsQ: d.endsQ, emoji: d.emoji, paras: d.paras }, { greet: 'hi', sign: 'name', callAsk: true, endsQ: true, emoji: false, paras: 1 });
  const s = shapeOf('Jordan, glad the pilot went well. Send me the numbers when you have them and I will take it from there.');
  assert.deepEqual({ greet: s.greet, sign: s.sign, callAsk: s.callAsk, endsQ: s.endsQ }, { greet: 'name', sign: 'none', callAsk: false, endsQ: false });
  assert.equal(shapeOf('Thanks, got it. Talk soon.').greet, 'none', 'a first word that is not a name is no greeting');
  assert.equal(shapeOf('Hey Jordan\n\nAll good here 👍\n\nThanks,\nShruti').sign, 'thanks');
  assert.equal(shapeOf('Hey Jordan\n\nAll good here 👍\n\nThanks,\nShruti').emoji, true);
  assert.equal(shapeOf('First part.\n\nSecond part.\n\nMack').paras, 2);
  assert.equal(shapeOf('We spoke on the call last week and the plan stands.').callAsk, false, 'mentioning a call is not asking for one');
});

test('the countable changes between a draft and what was sent', () => {
  const sent = 'Jordan, glad the pilot went well. Send me the numbers when you are ready.';
  const m = mechTags(DRAFT, sent);
  assert.ok(m.ratio < 0.7);
  for (const t of ['shorter', 'greet:name', 'sign:none', 'no_call_ask', 'no_question']) assert.ok(m.tags.includes(t), t);
  assert.deepEqual(mechTags(DRAFT, DRAFT).tags, []);
  assert.ok(mechTags('Short note.', 'Short note. And here is a good deal more that the teammate chose to add, with detail on timing, scope and the people involved.').tags.includes('longer'));
  for (const t of mechTags(DRAFT, sent).tags) assert.ok(TAGS[t], `${t} is in the list of changes`);
  assert.ok(MODEL_TAGS.includes('warmer') && !MODEL_TAGS.includes('shorter'));
});

test('sent as drafted is decided by likeness; the model is heard only when the words differ', () => {
  assert.equal(outcomeOf(0.95, 'different'), 'as_is');
  assert.equal(outcomeOf(0.7, 'rewritten'), 'edited');
  assert.equal(outcomeOf(0.2, 'edited'), 'edited');
  assert.equal(outcomeOf(0.2, 'rewritten'), 'rewritten');
  assert.equal(outcomeOf(0.2, 'different'), 'different');
  assert.equal(outcomeOf(0.2, 'nonsense'), 'rewritten');
  assert.equal(outcomeOf(0.6, null), 'edited');
});

test('a sent message pairs with the newest draft before it, once, and never across a message of theirs', () => {
  const t = (s) => Date.parse(s);
  const drafts = [{ t: t('2026-12-10T10:45:00Z'), id: 'a' }, { t: t('2026-12-12T10:45:00Z'), id: 'b' }];
  const sent = [
    { k: 'm0', t: t('2026-12-09T15:00:00Z'), text: 'Sent before anything was drafted for them' },
    { k: 'm1', t: t('2026-12-10T16:00:00Z'), text: 'Jordan, send me the numbers when ready.' },
    { k: 'm2', t: t('2026-12-12T18:00:00Z'), text: 'Following up on the numbers from Thursday.' },
    { k: 'm3', t: t('2026-12-13T18:00:00Z'), text: 'One more thought on the numbers and timing.' },
    { k: 'm4', t: t('2026-12-12T19:00:00Z'), text: 'ok' },
  ];
  const r = pairUp({ drafts, sent, theirs: [] });
  assert.deepEqual(r.pairs.map((p) => [p.draft.id, p.sent.k]), [['a', 'm1'], ['b', 'm2']]);
  assert.deepEqual(r.skipped.map((s) => [s.k, s.why]).sort(), [['m3', 'later'], ['m4', 'short']]);
  /* they wrote between the draft and our message: that draft was for an earlier moment */
  const r2 = pairUp({ drafts: [drafts[0]], sent: [sent[1]], theirs: [t('2026-12-10T12:00:00Z')] });
  assert.equal(r2.pairs.length, 0); assert.equal(r2.skipped[0].why, 'stale');
  /* too long after the draft */
  const r3 = pairUp({ drafts: [drafts[0]], sent: [{ k: 'x', t: drafts[0].t + 15 * DAY, text: 'A message sent two weeks and a day later.' }] });
  assert.equal(r3.skipped[0].why, 'old');
  /* a message already looked at, and a draft already compared, are left alone */
  assert.equal(pairUp({ drafts, sent, theirs: [], seen: new Set(['m1', 'm2', 'm3', 'm4']) }).pairs.length, 0);
  assert.equal(pairUp({ drafts: [{ ...drafts[0], paired: true }], sent: [sent[1]] }).skipped[0].why, 'later');
});

test('the kind of situation comes from the record, not from the model', () => {
  assert.equal(classOf({ rel: 'Client, Founder Network', b2b: true }), 'client');
  assert.equal(classOf({ rel: 'Founder Network', b2b: true }), 'partner');
  assert.equal(classOf({ rel: 'Founder Network' }), 'network');
  assert.equal(classOf({ rel: '' }), 'other');
  assert.equal(sitOf({ rel: 'Client' }, 'reply'), 'client.reply');
  assert.equal(sitOf({ rel: '' }, 'something else'), 'other.reconnect');
  assert.equal(sitLabel('client.follow_up'), 'Clients, follow-ups on LinkedIn');
});

const pair = (o) => Object.assign({ zid: '1001', by: 'Mack', dby: 'Mack', ch: 'Email', cls: 'partner.follow_up', t: NOW - DAY, outcome: 'edited', tags: [], ratio: 1, rules: [] }, o);

test('one message never makes a rule; five of one teammate on one channel do', () => {
  const four = [1, 2, 3, 4].map((i) => pair({ zid: String(1000 + i), cls: 'c' + i + '.reply', tags: ['shorter', 'no_call_ask'], ratio: 0.6 }));
  assert.equal(rulesFrom(four, {}, new Set(), NOW).rules.length, 0);
  const five = [...four, pair({ zid: '1005', cls: 'c5.reply', tags: ['shorter'], ratio: 0.5 })];
  const r = rulesFrom(five, {}, new Set(), NOW);
  assert.deepEqual(r.rules.map((x) => x.key), ['s:Mack@Email:shorter']);
  assert.equal(r.rules[0].n, 5); assert.equal(r.rules[0].label, 'Shorter'); assert.equal(r.rules[0].off, false); assert.equal(r.rules[0].ch, 'Email');
  assert.equal(r.rules[0].ratio, 0.6, 'the usual length against the draft, within its limits');
  assert.ok(r.held['s:Mack@Email:shorter'].since);
  assert.deepEqual(parseKey('s:Mack@Email:shorter'), { scope: 'sender', by: 'Mack', ch: 'Email', cls: null, tag: 'shorter' });
  assert.deepEqual(parseKey('c:client.reply:no_call_ask'), { scope: 'situation', by: null, ch: null, cls: 'client.reply', tag: 'no_call_ask' });
  assert.equal(parseKey('s:Mack@Email:made_up'), null); assert.equal(parseKey('nonsense'), null);
  /* how a teammate writes on LinkedIn says nothing about their email: the five must be on one channel */
  assert.equal(rulesFrom(five.map((p, i) => ({ ...p, ch: i % 2 ? 'Email' : 'LinkedIn' })), {}, new Set(), NOW).rules.length, 0);
  /* the same five changes lost among many messages sent as drafted are not a pattern */
  const diluted = [...five, ...Array.from({ length: 20 }, (_, i) => pair({ zid: String(2000 + i), cls: 'd' + i + '.reply', outcome: 'as_is' }))];
  assert.equal(rulesFrom(diluted, {}, new Set(), NOW).rules.length, 0);
  /* a message written in one teammate's voice and sent by another teaches nothing about either voice */
  assert.equal(rulesFrom(five.map((p) => ({ ...p, dby: 'Shruti' })), {}, new Set(), NOW).rules.length, 0);
  /* as many the other way: no rule */
  const split = [...five, ...[1, 2, 3].map((i) => pair({ zid: String(3000 + i), cls: 'e' + i + '.reply', tags: ['longer'], ratio: 1.6 }))];
  assert.equal(rulesFrom(split, {}, new Set(), NOW).rules.length, 0);
  /* greetings are one family: the most common wins, and only clearly */
  const greets = [...[1, 2, 3, 4, 5].map((i) => pair({ zid: 'g' + i, cls: 'g' + i + '.reply', tags: ['greet:name'] })), ...[6, 7, 8].map((i) => pair({ zid: 'g' + i, cls: 'g' + i + '.reply', tags: ['greet:hey'] }))];
  assert.equal(rulesFrom(greets, {}, new Set(), NOW).rules.length, 0, 'five against three is not clear enough');
  assert.deepEqual(rulesFrom(greets.slice(0, 7), {}, new Set(), NOW).rules.map((x) => x.key), ['s:Mack@Email:greet:name']);
  /* evidence older than the window does not count */
  assert.equal(rulesFrom(five.map((p) => ({ ...p, t: NOW - (SET.windowDays + 2) * DAY })), {}, new Set(), NOW).rules.length, 0);
});

test('what a message asks belongs to the situation: three messages to two different people, whoever wrote', () => {
  const same = [1, 2, 3].map(() => pair({ zid: '1001', by: 'Hemang', dby: 'Mack', cls: 'client.follow_up', tags: ['no_call_ask'] }));
  assert.equal(rulesFrom(same, {}, new Set(), NOW).rules.length, 0, 'three messages to one person are one case');
  const two = [pair({ zid: '1001', by: 'Hemang', ch: 'WhatsApp', cls: 'client.follow_up', tags: ['no_call_ask', 'shorter'] }), pair({ zid: '1001', by: 'Mack', cls: 'client.follow_up', tags: ['no_call_ask'] }), pair({ zid: '1002', by: 'Shruti', dby: 'Shruti', ch: 'LinkedIn', cls: 'client.follow_up', tags: ['no_call_ask'] })];
  const r = rulesFrom(two, {}, new Set(), NOW);
  assert.deepEqual(r.rules.map((x) => x.key), ['c:client.follow_up:no_call_ask'], 'across senders and channels');
  assert.equal(r.rules[0].people, 2);
  /* how it is written never becomes a rule for a situation, however often */
  const style = [1, 2, 3, 4].map((i) => pair({ zid: 's' + i, by: 'T' + i, dby: 'x', cls: 'client.follow_up', tags: ['shorter', 'sign:none'] }));
  assert.equal(rulesFrom(style, {}, new Set(), NOW).rules.length, 0);
  /* and what it asks never becomes one teammate's voice */
  const asks = [1, 2, 3, 4, 5, 6].map((i) => pair({ zid: 'a' + i, cls: 'k' + i + '.reply', tags: ['no_call_ask'] }));
  assert.equal(rulesFrom(asks, {}, new Set(), NOW).rules.length, 0);
  assert.deepEqual(acrossChannels(['shorter', 'no_call_ask', 'greet:name', 'more_specific', 'warmer', 'nonsense']), ['no_call_ask', 'more_specific']);
});

test('a rule stays while drafts written with it go out unchanged, and lapses when the team undoes it', () => {
  const key = 's:Mack@Email:shorter';
  const held = { [key]: { since: new Date(NOW - 30 * DAY).toISOString() } };
  /* drafts now follow the rule, so nobody shortens them any more: sent as drafted keeps it alive */
  const used = [pair({ zid: '1', outcome: 'as_is', rules: [key], t: NOW - 3 * DAY })];
  const r = rulesFrom(used, held, new Set(), NOW);
  assert.deepEqual(r.rules.map((x) => x.key), [key]);
  assert.equal(r.rules[0].since, held[key].since, 'its start date is kept');
  assert.equal(r.rules[0].held, true);
  /* nothing has used or backed it within the window */
  assert.equal(rulesFrom([], held, new Set(), NOW).rules.length, 0);
  assert.deepEqual(rulesFrom([], held, new Set(), NOW).held, {});
  /* the team lengthened three drafts written with it */
  const undone = [1, 2, 3].map((i) => pair({ zid: String(i), rules: [key], tags: ['longer'], ratio: 1.5, t: NOW - i * DAY }));
  assert.equal(rulesFrom(undone, held, new Set(), NOW).rules.some((x) => x.key === key), false);
  /* a key that is not a known change is dropped */
  assert.equal(rulesFrom([], { 's:Mack@Email:made_up': { since: new Date(NOW).toISOString() } }, new Set(), NOW).rules.length, 0);
});

test('switched off rules stay in the list but are not used; a draft takes its teammate’s voice on its channel and its situation’s rules', () => {
  const voice = [1, 2, 3, 4, 5].map((i) => pair({ zid: String(100 + i), cls: 'x' + i + '.reply', tags: ['shorter'], ratio: 0.7 }));
  const sit = [pair({ zid: '201', by: 'Hemang', ch: 'WhatsApp', cls: 'client.follow_up', tags: ['no_call_ask'] }), pair({ zid: '202', by: 'Hemang', ch: 'WhatsApp', cls: 'client.follow_up', tags: ['no_call_ask'] }), pair({ zid: '203', by: 'Shruti', dby: 'Shruti', ch: 'LinkedIn', cls: 'client.follow_up', tags: ['no_call_ask'] })];
  const all = rulesFrom([...voice, ...sit], {}, new Set(), NOW).rules;
  assert.deepEqual(all.map((x) => x.key).sort(), ['c:client.follow_up:no_call_ask', 's:Mack@Email:shorter']);
  assert.deepEqual(rulesFor(all, { by: 'Mack', ch: 'Email', cls: 'client.follow_up' }).map((x) => x.key), ['c:client.follow_up:no_call_ask', 's:Mack@Email:shorter']);
  assert.deepEqual(rulesFor(all, { by: 'Mack', ch: 'LinkedIn', cls: 'partner.reply' }), [], 'his email voice is not his LinkedIn voice');
  assert.deepEqual(rulesFor(all, { by: 'Shruti', ch: 'Email', cls: 'client.follow_up' }).map((x) => x.key), ['c:client.follow_up:no_call_ask']);
  const off = rulesFrom([...voice, ...sit], {}, new Set(['s:Mack@Email:shorter']), NOW).rules;
  assert.equal(off.find((x) => x.key === 's:Mack@Email:shorter').off, true);
  assert.deepEqual(rulesFor(off, { by: 'Mack', ch: 'Email', cls: 'partner.reply' }), []);
  assert.ok(rulesFrom([...voice, ...sit], {}, new Set(['all']), NOW).rules.every((x) => x.off));
  assert.equal(targetWords(50, [{ tag: 'shorter', ratio: 0.6 }]), 30);
  assert.equal(targetWords(50, [{ tag: 'no_call_ask', ratio: null }]), 50);
  assert.equal(targetWords(10, [{ tag: 'shorter', ratio: 0.6 }]), 8, 'never under eight words');
});

test('there are never more than twenty rules', () => {
  const pairs = [];
  for (let c = 0; c < 30; c += 1) for (let i = 0; i < 3; i += 1) pairs.push(pair({ zid: `${c}-${i}`, by: 'T' + c + i, dby: 'x', cls: `cls${c}.reply`, tags: ['no_call_ask'] }));
  assert.equal(rulesFrom(pairs, {}, new Set(), NOW).rules.length, SET.maxRules);
});

test('notes about one person: newest first, no repeats, four at most, a year at most', () => {
  let notes = addNote([], { text: 'Do not ask for a call; he will say when he is ready.', at: new Date(NOW - 2 * DAY).toISOString() }, NOW);
  notes = addNote(notes, { text: 'Do not ask for a call, he will say when he is ready' }, NOW);
  assert.equal(notes.length, 1, 'the same note in other punctuation is one note');
  for (const t of ['Ask how the pilot is going.', 'Keep it to two lines.', 'Mention the demo, not the proposal.', 'Use his first name alone.']) notes = addNote(notes, { text: t }, NOW);
  assert.equal(notes.length, SET.notesPerPerson);
  assert.equal(notes[0].text, 'Use his first name alone.');
  assert.equal(addNote([{ at: new Date(NOW - 400 * DAY).toISOString(), text: 'An old note' }], null, NOW).length, 0);
  assert.equal(addNote(notes, { text: '   ' }, NOW).length, SET.notesPerPerson);
});

test('the weekly number counts each comparison once for its sender and once for everyone', () => {
  assert.equal(weekOf(Date.parse('2026-12-17T15:00:00Z')), '2026-12-14');
  assert.equal(weekOf(Date.parse('2026-12-14T03:00:00Z')), '2026-12-07', 'Sunday evening in Central time is still last week');
  const rows = weekStats([pair({ outcome: 'as_is' }), pair({ outcome: 'edited' }), pair({ by: 'Shruti', outcome: 'rewritten' }), pair({ by: '', outcome: 'different' }), pair({ t: NOW - 100 * DAY })], NOW);
  const all = rows.find((r) => r.by === '' && r.week === '2026-12-14');
  assert.deepEqual([all.as_is, all.edited, all.rewritten, all.different, all.n], [1, 1, 1, 1, 4]);
  assert.equal(rows.find((r) => r.by === 'Mack').n, 2);
  assert.equal(rows.some((r) => r.week < '2026-10-26'), false, 'eight weeks back at most');
});

test('examples: the same teammate, three different people, never a mass message or their own', () => {
  const mk = (o) => Object.assign({ zid: '1', by: 'Mack', ch: 'Email', t: NOW - 5 * DAY, kind: 'follow_up', cls: 'partner.follow_up', name: 'Riley Stone', company: 'Stonebridge Advisors', text: 'Riley, good talking yesterday. I will send the two profiles we discussed by Friday so you can share them with your client.' }, o);
  const mass = ['2', '3', '4'].map((z) => mk({ zid: z, text: 'Wishing you and your family a wonderful Thanksgiving, and thank you for the year we have had together.' }));
  const corpus = [mk({ zid: '10' }), mk({ zid: '11', ch: 'LinkedIn', kind: 'reply', text: 'Thanks Casey, that timing works. I will hold Tuesday morning and send over the outline before then.' }), mk({ zid: '11', t: NOW - 9 * DAY, text: 'A second message to the same person that should not be picked as well as the first one.' }),
    mk({ zid: '12', by: 'Shruti', text: 'A message from another teammate, which says nothing about how Mack writes his own.' }), mk({ zid: '13', text: 'Too short.' }), mk({ zid: '14', t: NOW - 300 * DAY, text: 'Far too old to be a model for anything written today, though long enough.' }),
    mk({ zid: '99', text: 'A message to this very person, which their own history already holds in full.' }), ...mass];
  assert.equal(massOpenings(corpus).size, 1);
  const got = pickExamples(corpus, { zid: '99', by: 'Mack', ch: 'Email', kind: 'follow_up', cls: 'partner.follow_up' }, NOW);
  assert.deepEqual(got.map((c) => c.zid), ['10', '11']);
  assert.equal(pickExamples(corpus, { zid: '99', by: 'Shruti', ch: 'Email', kind: 'follow_up', cls: 'x' }, NOW).length, 0, 'one message is not enough to show a voice');
  const masked = maskExample(corpus[0]);
  assert.ok(!/Riley|Stone/.test(masked) && masked.startsWith('[name], good talking'));
  assert.ok(!/Stonebridge/.test(maskExample(mk({ text: 'Riley Stone at Stonebridge Advisors asked for the two profiles again this morning.' }))));
});

test('a name carried out of an example is caught; this person’s own names are not', () => {
  const ex = ['[name], the Northwind rollout with Priya went live on Monday and the team is pleased.'];
  assert.deepEqual(leaked('Hi Jordan, the Northwind rollout is a good model for what we could do together.', ex, 'Jordan Lee at Example Co. History: we met in March.'), ['Northwind']);
  assert.deepEqual(leaked('Hi Jordan, the Northwind rollout is a good model.', ex, 'Jordan Lee. They asked about the Northwind rollout last week.'), []);
  assert.deepEqual(leaked('Hi Jordan, shall we talk on Monday about LinkedIn?', ex, 'Jordan Lee'), [], 'everyday capitalized words are not names');
  assert.deepEqual(leaked('Priya will join. Thanks for asking.', ex, 'Jordan Lee'), [], 'a word that opens a sentence is not read as a name');
  assert.deepEqual(leaked('I asked Priya to join us.', ex, 'Jordan Lee'), ['Priya']);
  /* Dec 25, 2026: half of the day's drafts went back, without the team's messages to go by, for a holiday or an hour */
  const xmas = ['Hi [name], merry Christmas to you and yours. Happy Holidays, and see you in the New Year.', 'Does Tuesday at 2 PM Central work? The [company] Services team will be there, and so will Priya.'];
  assert.deepEqual(leaked('Hi Jordan, I hope that you had a merry Christmas. Shall we say 3 PM Central in the New Year, with your Services team?', xmas, 'Jordan Lee'), []);
  assert.deepEqual(leaked('Hi Jordan, merry Christmas from me and Priya.', xmas, 'Jordan Lee'), ['Priya'], 'a name beside them still counts');
});

test('who wrote last is read from the records; a system notice is not a message', () => {
  const h = [
    { at: '2026-12-07T15:00:00Z', ch: 'WhatsApp', who: 'us', mate: 'Hemang', text: '[group "Build"] Pushed the new build, have a look when you can.' },
    { at: '2026-12-08T21:36:00Z', ch: 'WhatsApp', who: 'them', mate: '', text: 'Looks good. I will run it past two prospects this week.' },
    { at: '2026-12-09T10:00:00Z', ch: 'Email', who: 'auto', mate: '', text: 'Customer Info: 30 minute meeting booked' },
    { at: '2026-12-09T11:00:00Z', ch: 'Call', who: 'call', mate: '', text: 'Summary: ...' },
  ];
  const s = standing(h);
  assert.equal(s.side, 'them');
  assert.equal(s.ours.by, 'Hemang'); assert.equal(s.ours.text.startsWith('Pushed the new build'), true, 'the group label is not part of the message');
  assert.equal(s.theirs.at, '2026-12-08T21:36:00Z');
  assert.equal(standing([]).side, 'none');
  assert.equal(standing([h[0]]).side, 'us');
});

test('the situation is held to the record: a line that rests on their words needs those words', () => {
  const theirs = norm('Looks good. I will run it past two prospects this week. Let us talk once I have their feedback, probably after January 10. Please keep emails short, I read them on my phone.');
  const all = theirs + ' ' + norm('We agreed to wait for his prospect feedback before the next call.');
  const raw = { who: 'Client on the first MVP — now selling it', stands: 'He is showing the MVP to prospects.', agreed: 'A call once he has prospect feedback', agreed_quote: 'Let us talk once I have their feedback', agreed_date: '2026-12-08',
    wait_until: '2027-01-10', wait_quote: 'probably after January 10', works: [{ what: 'Short emails', quote: 'Please keep emails short' }, { what: 'Invented', quote: 'I love long emails with attachments' }], avoid: [{ what: 'No quote given', quote: '' }] };
  const s = cleanSituation(raw, { theirs, all, today: '2026-12-17' });
  assert.equal(s.who, 'Client on the first MVP, now selling it', 'no dashes');
  assert.equal(s.agreed, 'A call once he has prospect feedback'); assert.equal(s.agreed_date, '2026-12-08');
  assert.equal(s.wait_until, '2027-01-10');
  assert.deepEqual(s.works.map((w) => w.what), ['Short emails']);
  assert.deepEqual(s.avoid, []);
  /* a date that has passed, is too far ahead, or rests on words that are not theirs is dropped */
  assert.equal(cleanSituation({ ...raw, wait_until: '2026-12-01' }, { theirs, all, today: '2026-12-17' }).wait_until, '');
  assert.equal(cleanSituation({ ...raw, wait_until: '2028-01-01' }, { theirs, all, today: '2026-12-17' }).wait_until, '');
  assert.equal(cleanSituation({ ...raw, wait_quote: 'We agreed to wait for his prospect feedback' }, { theirs, all, today: '2026-12-17' }).wait_until, '');
  assert.equal(cleanSituation({ ...raw, agreed_quote: 'never said' }, { theirs, all, today: '2026-12-17' }).agreed, '');
  assert.equal(cleanSituation({}, { theirs, all, today: '2026-12-17' }), null);
  assert.equal(cleanSituation('not an object', { theirs, all, today: '2026-12-17' }), null);
});

/* ---------- Dec 23, 2026: what two holiday mailings had taught ---------- */
test('the same words to several people are one mailing, with or without each person’s name in them', () => {
  const line = (first) => `Hi ${first}, wishing you and your family a peaceful holiday season and a strong start to the new year. Mack`;
  const one = (zid, name, text) => ({ zid, by: 'Mack', ch: 'LinkedIn', t: NOW - DAY, text, kind: 'follow_up', cls: 'partner.follow_up', name, company: '' });
  const corpus = [one('1', 'Kai Rowe', line('Kai')), one('2', 'Lane Stroud', line('Lane')), one('3', 'Noor Vale', line('Noor')),
    one('4', 'Jules Penn', 'Jules, spring is a good time to change payroll. What does your current provider get wrong most often?'),
    one('5', 'Avery Quill', 'Sounds good, thank you.'), one('6', 'Blake Marlow', 'Sounds good, thank you.'), one('7', 'Casey Thorne', 'Sounds good, thank you.')];
  const mass = massOpenings(corpus);
  assert.deepEqual(corpus.map((c) => isMass(c, mass)), [true, true, true, false, false, false, false], 'an everyday phrase is no mailing');
});

test('emails are modeled on emails, chat on chat, and one that got an answer comes first', () => {
  const c = (zid, ch, text, o = {}) => ({ zid, by: 'Shruti', ch, t: NOW - 5 * DAY, text, kind: 'reply', cls: 'partner.reply', name: '', company: '', ...o });
  const words = ['The first thing we talked about was the order of the two sites and the people who run them.', 'Your question on the data move has a short answer, and it is that the old orders come across.', 'It was good to hear how the clinic side works, and which of the two teams feels it the most.', 'We settled the scope for the second phase and wrote down who does what on both of our sides.'];
  const corpus = [c('1', 'Email', words[0]), c('2', 'Email', words[1], { won: true, t: NOW - 40 * DAY }), c('3', 'Email', words[2]), c('4', 'Email', words[3]), c('5', 'LinkedIn', words[0] + ' Truly.'), c('6', 'WhatsApp', words[1] + ' Truly.')];
  const mail = pickExamples(corpus, { zid: '9', by: 'Shruti', ch: 'Email', kind: 'reply', cls: 'partner.reply_email' }, NOW);
  assert.deepEqual([mail.length, mail[0].zid, mail.every((x) => x.ch === 'Email')], [3, '2', true]);
  const chat = pickExamples(corpus, { zid: '9', by: 'Shruti', ch: 'LinkedIn', kind: 'reply', cls: 'partner.reply' }, NOW);
  assert.deepEqual(chat.map((x) => x.zid).sort(), ['5', '6']);
});

test('what emails teach stays with emails, and a draft from older instructions supports no rule', () => {
  const p = { rel: 'Client' };
  assert.equal(sitOf(p, 'reply', 'Email'), 'client.reply_email');
  assert.equal(sitOf(p, 'reply', 'LinkedIn'), 'client.reply');
  assert.equal(sitOf(p, 'reply'), 'client.reply');
  assert.equal(sitLabel('client.follow_up_email'), 'Clients, follow-ups by email');
  const pair = (i, cls, pv) => ({ id: 'x' + i, zid: String(i), by: 'Mack', dby: 'Mack', ch: /email/.test(cls) ? 'Email' : 'LinkedIn', cls, t: NOW - DAY, outcome: 'rewritten', tags: ['softer_ask'], rules: [], pv });
  const chat = [1, 2, 3].map((i) => pair(i, 'client.follow_up', 'd5'));
  const { rules } = rulesFrom(chat, {}, new Set(), NOW, 'd5');
  assert.deepEqual(rules.map((r) => r.key), ['c:client.follow_up:softer_ask']);
  assert.equal(rulesFor(rules, { by: 'Mack', ch: 'Email', cls: sitOf(p, 'follow_up', 'Email') }).length, 0, 'an email is not written by what LinkedIn taught');
  assert.ok(!/plenty|one line/i.test(rules[0].text) && /Never say how short/.test(rules[0].text));
  assert.equal(rulesFrom(chat.map((x) => ({ ...x, pv: 'd4' })), {}, new Set(), NOW, 'd5').rules.length, 0);
  assert.equal(rulesFrom(chat.map((x) => ({ ...x, pv: 'd4' })), {}, new Set(), NOW).rules.length, 1, 'with no version named, every comparison counts');
  assert.ok(parseKey('c:client.reconnect_email:question'), 'the key still parses');
});

test('every channel is its own school: what LinkedIn, WhatsApp, texts and email teach never cross', () => {
  const p = { rel: 'Client' };
  assert.deepEqual(['LinkedIn', 'Email', 'WhatsApp', 'Text', 'Telegram', 'Chat'].map((ch) => sitOf(p, 'follow_up', ch)), ['client.follow_up', 'client.follow_up_email', 'client.follow_up_whatsapp', 'client.follow_up_text', 'client.follow_up_telegram', 'client.follow_up_chat']);
  assert.equal(sitOf(p, 'reply_whatsapp', 'Email'), 'client.reply_email', 'the channel is the one asked for');
  assert.deepEqual([sitAgain('client.reply', 'WhatsApp'), sitAgain('client.reply_email', 'Email'), sitAgain('', 'Email')], ['client.reply_whatsapp', 'client.reply_email', '']);
  assert.equal(sitLabel('partner.reply_text'), 'B2B partners, replies by text message');
  const pair = (i, ch) => ({ id: ch + i, zid: String(i), by: 'Mack', dby: 'Mack', ch, cls: sitOf(p, 'follow_up', ch), t: NOW - DAY, outcome: 'rewritten', tags: ['softer_ask', 'shorter'], ratio: 0.5, rules: [], pv: 'd6' });
  const { rules } = rulesFrom([1, 2, 3, 4, 5].map((i) => pair(i, 'WhatsApp')), {}, new Set(), NOW, 'd6');
  assert.deepEqual(rules.map((r) => r.key).sort(), ['c:client.follow_up_whatsapp:softer_ask', 's:Mack@WhatsApp:shorter']);
  const on = (ch) => rulesFor(rules, { by: 'Mack', ch, cls: sitOf(p, 'follow_up', ch) }).length;
  assert.deepEqual([on('WhatsApp'), on('LinkedIn'), on('Email'), on('Text')], [2, 0, 0, 0]);
  /* a screenshot of a chat whose app nobody recorded teaches no channel */
  const shots = rulesFrom([1, 2, 3, 4, 5].map((i) => ({ ...pair(i, 'Chat'), dby: 'Mack' })), {}, new Set(), NOW, 'd6').rules;
  assert.deepEqual(['LinkedIn', 'WhatsApp', 'Text', 'Email'].map((ch) => rulesFor(shots, { by: 'Mack', ch, cls: sitOf(p, 'follow_up', ch) }).length), [0, 0, 0, 0]);
});

test('a draft is modeled on its own channel, and falls back on other chats only where there is too little', () => {
  const c = (zid, ch, text) => ({ zid, by: 'Mack', ch, t: NOW - 5 * DAY, text, kind: 'reply', cls: sitOf({ rel: 'Client' }, 'reply', ch), name: '', company: '' });
  const t = (n) => `The ${n} point from last month still stands, and the team would like to walk through it with you soon.`;
  const corpus = [c('1', 'WhatsApp', t('first')), c('2', 'WhatsApp', t('second')), c('3', 'LinkedIn', t('third')), c('4', 'LinkedIn', t('fourth')), c('5', 'LinkedIn', t('fifth')), c('6', 'Email', t('sixth')), c('7', 'Text', t('seventh'))];
  const got = (ch) => pickExamples(corpus, { zid: '9', by: 'Mack', ch, kind: 'reply', cls: sitOf({ rel: 'Client' }, 'reply', ch) }, NOW).map((x) => x.ch);
  assert.deepEqual(got('WhatsApp'), ['WhatsApp', 'WhatsApp'], 'two of its own are enough');
  assert.ok(got('LinkedIn').every((x) => x === 'LinkedIn'));
  assert.equal(got('Text').length, 3); assert.equal(got('Text')[0], 'Text'); assert.ok(!got('Text').includes('Email'));
  assert.equal(got('Email').length, 0, 'one email is not enough to show a voice, and a chat never stands in for one');
});

test('an email ends where the sender stopped writing', () => {
  const own = 'Hi Jordan,\n\nThe plan is attached.\n\nRegards,\nShruti';
  for (const tail of ['\n\nFrom: Jordan Hale\nSent: Monday\nHere is what we need.', '\n\n________________________________\nMicrosoft Teams meeting\nJoin the meeting now', '\n\nOn Mon, Dec 1, 2026 at 9:14 AM Jordan Hale wrote:\n> the plan', '\nGet Outlook for iOS', '\n[image: logo]\nPartner Desk\n[number]']) assert.equal(stripSignature(own + tail), own, JSON.stringify(tail.slice(0, 30)));
  assert.equal(stripSignature('From: here on it is simple. Send the file.'), 'From: here on it is simple. Send the file.', 'a first line is never a header');
});

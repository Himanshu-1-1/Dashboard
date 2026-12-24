/* What a suggested message may not contain (scripts/draft_check.mjs). Made-up messages only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountsNamed, checkKind, checkLine, daysNamed, doubts, fixRequest, hasDay, hasTime, moneyLine, mustGoBack, ownSentences, problems, says, sharedWith, subjectRequest, tellSender, timesNamed } from '../scripts/draft_check.mjs';
import { EXAMPLES, LINKS } from '../backend/voice.mjs';

const EMAIL = (body, sign = 'Best Regards,\nMack') => `Hi Jordan,\n\n${body}\n\n${sign}`;
const FINE = 'Your note about the two warehouses was helpful, and we have put the import in that order. The test run will be on your own files.';
const kinds = (o) => problems({ channel: 'Email', from: 'Mack', subject: 'Order of the two warehouses', known: true, met: true, records: '', ...o }).map((p) => p.k);

test('the worked examples given to the writer pass every check a draft has to pass', () => {
  for (const [channel, list] of Object.entries(EXAMPLES)) {
    for (const x of list) assert.deepEqual(problems({ message: x.message, subject: x.subject || '', channel, from: x.from, known: true, met: true, inThread: Boolean(x.thread), check: x.check, written: x.when, records: x.when + ' 2026-11-19 2026-12-09' }), [], `${channel}: ${x.when}`);
  }
  assert.deepEqual(kinds({ message: EMAIL(FINE) }), []);
});

test('gaps, invented links and invented contact details', () => {
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The file is here: [link].') }), ['placeholder']);
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: 'For {company}' }), ['placeholder']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' See https://example.com/plan for more.') }), ['link']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' It is all on ledgerfix.io already.') }), ['link'], 'a bare domain nobody mentioned');
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' It is all on ledgerfix.io already.'), records: 'They run ledgerfix.io themselves' }), []);
  for (const l of LINKS) assert.deepEqual(kinds({ message: EMAIL(`${FINE} This page has it:\n${l.url}`) }), [], l.url);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Write to me at mack@example.com.') }), ['contact']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' My number is +1 214 555 0100.') }), ['contact']);
});

test('a verb after a day is not a month', () => {
  assert.deepEqual([...daysNamed('My note from December 9 may have been lost.')], ['12-9']);
  assert.deepEqual([...daysNamed('We met on 9 May and again on 3 March.')], ['5-9', '3-3']);
});

test('a feeling nobody had, and what our records say, are never put to the person', () => {
  const DAYS = 'October 5, October 14 and December 9';
  for (const t of ['What stayed with me was your plan for 2027.', 'I have been thinking about our October 14 call.', 'I have thought of that conversation since.', 'We have been connected since 2024 and I have followed what your firm does in design.', 'I enjoy following what you are building.', 'You have been on my mind.']) {
    assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`), records: DAYS }), ['feeling'], t); assert.ok(mustGoBack(EMAIL(t)), t);
  }
  for (const t of ['I do not have a reply from you on record.', 'Our records do not show an answer.', 'The records I have from that call are thin.', 'From the notes, you will send the deck.', 'I do not have notes on where things stand.']) { assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`) }), ['filing'], t); assert.ok(mustGoBack(EMAIL(t)), t); }
  for (const t of ['I followed up with the client on October 5.', 'My note from December 9 may have been lost.', 'Your thoughts on the plan would help.', 'We followed your outline step by step.', 'Medical records are where most of the delay sits.', 'Here is my calendar.']) { assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`), records: DAYS }), [], t); assert.ok(!mustGoBack(EMAIL(t)), t); }
});

test('our own filing words, and telling them how little to write', () => {
  for (const t of ['We value everyone in the Founder Network.', 'You are a P1 for us.', 'Our CRM has you down for a call.', 'Casey vouched for you.', 'You are on our list.']) assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`) }), ['filing'], t);
  for (const t of ['A quick yes is plenty.', 'One line is enough.', 'A one-word answer works.', 'No need for a long reply.', 'Even a short note helps.', 'A simple yes or no will do.', 'Two words would do.']) assert.ok(kinds({ message: EMAIL(`${FINE} ${t}`) }).includes('formula'), t);
  for (const t of ['Thank you for the quick reply.', 'Is the current team enough for that?', 'The report line on page two is the one I meant.', 'Yes, we do that work.']) assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`) }), [], t);
});

test('days and times: a date from the records, never one that will mean another day, never one nobody looked up', () => {
  for (const t of ['Let us talk tomorrow.', 'I will write again next week.', 'It was good to hear on Monday.', 'We finished it last week.', 'See you this Friday.']) assert.ok(kinds({ message: EMAIL(`${FINE} ${t}`) }).includes('relative'), t);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' We meet on Friday, January 8.'), records: 'booked 2027-01-08' }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' We meet on January 8 (Friday).'), records: 'January 8, 2027' }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Your Friday reports come in too.') }), ['relative'], 'read strictly: the writer can say weekly');
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' We meet on January 9.'), records: 'booked 2027-01-08' }), ['date']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Shall we say 3 PM Central?') }), ['time']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' We start at 10 AM Central.'), records: 'January 8, 2027, 10:00 AM Central' }), []);
  assert.deepEqual([...daysNamed('Jan 8th, 9 Feb, 3/4, 2026-05-06 and 24/7')].sort(), ['1-8', '2-9', '3-4', '5-6']);
  assert.deepEqual([...timesNamed('10 AM, 4.30 p.m. and 11:05pm')], ['10:00a', '4:30p', '11:05p']);
});

test('today is a day like any other: beside a meeting, or in the subject, it goes stale by tomorrow', () => {
  for (const t of ['I am looking forward to today’s check-in.', 'You said it would be ready by today.', 'Looking forward to talking today at 3:00 PM Central.', 'Thank you for your time today.', 'Thank you for the time last night.', 'Our call today is at 3:00 PM.', 'See you today.']) assert.ok(kinds({ message: EMAIL(`${FINE} ${t}`), records: 'the call is at 3:00 PM Central' }).includes('relative'), t);
  for (const t of ['I do not have a new role to add today.', 'It still works the same way today.']) assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`) }), [], t);
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: 'Today’s 10:45 meeting and the two warehouses', records: '10:45 AM' }), ['relative']);
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: 'Re: Great speaking today', inThread: true }), [], 'a thread keeps its own subject');
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: 'The 10:45 AM walkthrough of the two warehouses' }), ['time'], 'the subject is held to the records too');
});

test('an amount has to be on record, and the sender is told whenever one is given', () => {
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The rate stays at $65 an hour.'), records: 'he said 65 an hour works until March' }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The rate stays at $70 an hour.'), records: 'he said 65 an hour works until March' }), ['amount']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The budget is $1.2M.'), records: 'budget 1,200,000 for the year' }), []);
  assert.deepEqual(amountsNamed('$65, $1,200.50, 20% and 3k dollars, page 4').map((x) => x.n), [65, 1200.5, 20, 3000]);
  assert.equal(moneyLine('The rate is $65 an hour.'), 'It gives a figure ($65): make sure it is final.');
  assert.equal(moneyLine('We take 10% of $5,000.'), 'It gives figures (10%, $5,000): make sure they are final.');
  assert.equal(moneyLine('We meet on January 8.'), '');
  assert.match(tellSender([{ k: 'amount' }]), /amount that is not on record/);
  /* a figure only heard on a call is not put in writing for them */
  const call = 'Call: he said 65 an hour works until March';
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The rate stays at $65 an hour.'), records: call, written: '' }), ['amount_heard']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The rate stays at $65 an hour.'), records: call + ' and wrote: $65 is fine', written: 'and wrote: $65 is fine' }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' The rate we discussed stays as it is.'), records: call, written: '' }), []);
});

test('an email greets them by the name they go by', () => {
  assert.deepEqual(kinds({ message: EMAIL(FINE), to: 'Jordan' }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE).replace('Hi Jordan,', 'Hi Jordan Lee,'), to: 'Jordan' }), ['name']);
  assert.deepEqual(kinds({ message: EMAIL(FINE).replace('Hi Jordan,', 'Hi Jordan Lee,'), to: 'Jordan', free: true }), [], 'a note on the person decides how they are addressed');
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: 'Jordan, which warehouse goes first?', to: 'Jo' }), []);
});

test('the sender is I: their name is in the sign-off, never in the message', () => {
  assert.deepEqual(kinds({ message: EMAIL(FINE + '\n- Mack: send the outline.\n- You: the two files.') }), ['own_name']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Shruti will send the outline.') }), [], 'a colleague is named');
  assert.deepEqual(kinds({ channel: 'WhatsApp', subject: '', message: 'Yes, the same link works. Talk then. Mack' }), []);
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: 'Jordan, Mack here. Which warehouse goes first?' }), ['own_name']);
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: 'Hi Jordan, Mack here from Tech Transpire. Casey thought we should meet. Which warehouse goes first?', known: false }), [], 'a first note says who is writing');
});

test('a check line that doubts the message sends it back; one that names what only the sender can settle does not', () => {
  for (const t of ['Confirm the Slack channel is not already set up.', 'The code review was his to deliver. Reword that line if it is wrong.', 'The demo has passed, so confirm the wording still fits.', 'The records do not show whether the call happened.', 'He may have answered elsewhere; drop it if so.']) { assert.ok(doubts(t), t); assert.deepEqual(kinds({ message: EMAIL(FINE), check: t }), ['doubt'], t); }
  assert.ok(doubts('Attach the outline. Confirm the date is still right.'), 'a file to attach does not excuse a doubt beside it');
  for (const t of ['Send this only once the name of the site is settled.', 'Drop it if her note was answered elsewhere.', 'She goes by Jo in one message, so change to Jo if you prefer.', 'If he already has the outline, take the promise out.']) assert.ok(doubts(t), t);
  /* a remark that asks nothing of the sender is no reason to write again; it is left out of what they read */
  for (const t of ['The records hold only the booking and no earlier conversation.', 'The agreement is fully signed and nothing is owed, so this is an acknowledgment.']) { assert.equal(checkKind(t), 'talk', t); assert.equal(checkLine(t), ''); assert.deepEqual(kinds({ message: EMAIL(FINE), check: t }), []); }
  assert.equal(checkLine('Attach the outline. The records hold only the booking.'), 'Attach the outline.');
  assert.equal(checkLine('He asked what the second phase costs; nothing on record answers that.'), 'He asked what the second phase costs; nothing on record answers that.');
  assert.equal(checkLine(''), ''); assert.equal(checkKind(''), 'empty');
  for (const t of ['', 'She also asked what the second phase would cost; nothing on record answers that.', 'Attach the revised outline.', 'Make sure the signed outline is attached.', 'He asked whether the channel is set up; the records do not say.', 'Paste the demo link: it is not in the records.', 'Your call whether to offer a new copy of the agreement.']) { assert.equal(doubts(t), false, t); assert.deepEqual(kinds({ message: EMAIL(FINE), check: t }), [], t); }
  assert.match(fixRequest(problems({ channel: 'Email', from: 'Mack', subject: 'Order of the two warehouses', known: true, met: true, records: '', message: EMAIL(FINE), check: 'Confirm the date.' }), { message: 'x' }), /Take whatever it doubts out of the message/);
});

test('opening on us, filler, and an empty or generic subject', () => {
  assert.deepEqual(kinds({ message: EMAIL('I am Mack from Tech Transpire, and we help firms like yours with their systems every day of the year.') }), ['us_first']);
  assert.deepEqual(kinds({ message: EMAIL('I am Mack from Tech Transpire, and Casey thought the two of us should know each other this year.'), known: false }), [], 'a first note may say who is writing');
  assert.deepEqual(kinds({ message: EMAIL('Just checking in on the two warehouses and the order you had in mind for the import of the files.') }), ['filler']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Feel free to reach out with questions.') }), []);
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: '' }), ['no_subject']);
  for (const s of ['Checking in', 'Quick hello', 'A quick question', 'Following up', 'Thank you!']) assert.deepEqual(kinds({ message: EMAIL(FINE), subject: s }), ['subject'], s);
  for (const s of ['Quick question about CAHPS', 'Following up on the December 9 walkthrough', 'Where your ERP decision landed']) assert.deepEqual(kinds({ message: EMAIL(FINE), subject: s, records: '2026-12-09' }), [], s);
  assert.deepEqual(kinds({ message: EMAIL(FINE), subject: 'Re: Hello', inThread: true }), [], 'a reply keeps the thread’s own subject');
});

test('an offer needs its sentence in the records; thanks for a meeting needs a meeting; no message twice', () => {
  const offer = EMAIL(FINE + ' I will send over a case study on it.');
  assert.deepEqual(kinds({ message: offer }), ['offer']);
  assert.deepEqual(kinds({ message: offer, offerOk: true }), []);
  assert.deepEqual(kinds({ message: EMAIL('Thank you for the call. ' + FINE), met: false }), ['not_met']);
  assert.deepEqual(kinds({ message: EMAIL('Thank you for the call. ' + FINE), met: true }), []);
  assert.deepEqual(kinds({ message: EMAIL('Enjoyed our meeting. ' + FINE), met: false }), ['not_met']);
  assert.deepEqual(kinds({ message: EMAIL(FINE), before: [EMAIL(FINE.replace('helpful', 'useful'))] }), ['repeat']);
  assert.deepEqual(kinds({ message: EMAIL(FINE), before: ['Thanks!'] }), []);
});

test('nothing is said twice: not to the same person, and not to several (Dec 24, 2026)', () => {
  /* a sentence they already had from us, in a message that is otherwise new */
  const again = 'We have put the import in the order you asked for, warehouse by warehouse.';
  assert.deepEqual(kinds({ message: EMAIL(`The new screens are ready to look at. ${again}`), before: ['Hi Jordan,\n\nThanks for the list. ' + again + '\n\nBest Regards,\nMack', 'Hi Jordan,\n\nSomething else from last month about the label printer.\n\nMack'] }), ['said_before']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + '\n\nLooking forward to hearing how the test run goes for you and the team.'), before: ['Hi Jordan,\n\nA different note about the printer.\n\nLooking forward to hearing how the test run goes for you and the team.\n\nMack'] }), [], 'a closer is said to everybody');
  /* what a sentence is compared on: its words, without the name it opens on */
  assert.deepEqual(ownSentences('Kai, what would make the biggest difference for your team this winter?')[0].key, ownSentences('Hi Lane, what would make the biggest difference for your team this winter?')[0].key);
  assert.deepEqual(ownSentences('Kai, thank you for telling us how things work on your side.'), []);
  const long = 'You said the month-end close takes your team nine days because every branch keeps its own spreadsheet.';
  const has = (map) => (key) => map[key] || [];
  const key = (t) => ownSentences(t)[0].key;
  assert.deepEqual(sharedWith(long, has({ [key(long)]: ['a'] })), [long], 'one long sentence is enough');
  const one = 'What does the second week of the month look like?'; const two = 'Which branch would you want to see first?';
  assert.deepEqual(sharedWith(`${one} ${two}`, has({ [key(one)]: ['a'] })), [], 'one ordinary line in common is no template');
  assert.deepEqual(sharedWith(`${one} ${two}`, has({ [key(one)]: ['a'], [key(two)]: ['a'] })), [one, two], 'two with one person are');
  assert.deepEqual(sharedWith(`${one} ${two}`, has({ [key(one)]: ['a'], [key(two)]: ['b'] })), [], 'not one each with two people');
  assert.deepEqual(sharedWith(`${one} ${two}`, has({ [key(two)]: ['a', 'b'] })), [two], 'and any line two others already have');
  assert.deepEqual(kinds({ message: EMAIL(long + ' We can show what one shared sheet does to that.'), others: has({ [key(long)]: ['a'] }) }), ['shared']);
  assert.match(fixRequest(problems({ message: EMAIL(long), subject: 'Nine days', channel: 'Email', from: 'Mack', known: true, met: true, records: '', others: has({ [key(long)]: ['a'] }) }), { message: EMAIL(long) }), /somebody else/);
});

test('a long record is asked for the days, times and sentences a message names, and agrees with the lists of them', () => {
  const rec = 'Booked 2027-01-08, a call at 10:00am and 4.30 p.m., Jan 9th, 3 of February, 5/6/2026, then 11/20. "We will send one example, this month."';
  for (const d of ['1-8', '1-9', '2-3', '5-6', '11-20', '1-7', '6-5', '12-1', '11-2', '1-2']) assert.equal(hasDay(rec, d), daysNamed(rec).has(d), d);
  for (const t of ['10:00a', '4:30p', '10:00p', '4:00p', '1:00a']) assert.equal(hasTime(rec, t), timesNamed(rec).has(t), t);
  assert.equal(says(rec, 'We will send one example this month'), true, 'whatever the punctuation');
  assert.equal(says(rec, 'We will send two examples'), false);
  assert.equal(says(rec, 'We'), false, 'a word is no sentence');
  assert.equal(says('ünser Büro ist zu', 'Büro ist zu'), true);
});

test('the shape of an email, and of a chat message', () => {
  assert.deepEqual(kinds({ message: 'The import is ready for the first warehouse, and the second one follows once you have seen how it runs.\n\nMack' }), ['greeting']);
  assert.deepEqual(kinds({ message: EMAIL(FINE, 'Best Regards,') }), ['signoff']);
  assert.deepEqual(kinds({ message: 'The import is ready for the first warehouse, and the second one follows once you have seen how it runs.', free: true }), [], 'a learned rule or a note on the person sets these');
  assert.deepEqual(kinds({ message: 'Hi Jordan,\n\nThe import is ready.\n\nBest Regards,\nMack' }), ['short']);
  assert.ok(kinds({ message: EMAIL(Array(40).fill(FINE).join(' ')) }).includes('long'));
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: 'Jordan, which warehouse goes first?' }), []);
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: Array(6).fill(FINE).join(' ') }), ['long']);
  /* an email never asks for the address it goes to; a chat may */
  for (const t of ['Could you send me the best email address to reach you at?', 'What is your best email address?', 'Please confirm your email address for the invite.', 'I do not yet have your email address on my side. Could you send me the best one to use?']) {
    assert.deepEqual(kinds({ message: EMAIL(`${FINE} ${t}`) }), ['address'], t); assert.ok(mustGoBack(EMAIL(t), '', 'Email'), t);
    assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: `Jordan, ${t}` }), [], t); assert.equal(mustGoBack(t, '', 'LinkedIn'), false, t);
  }
  for (const t of ['Your email of December 9 answers most of it.', 'I will send your email to the client team.', 'Tell me which email of ours you mean.']) assert.equal(kinds({ message: EMAIL(`${FINE} ${t}`), records: 'December 9' }).includes('address'), false, t);
});

test('what goes back to the writer, and what the sender is told', () => {
  const list = problems({ channel: 'Email', from: 'Mack', subject: 'Checking in', known: true, met: true, records: '', message: EMAIL(FINE + ' See [link] tomorrow at 3 PM.') });
  const ask = fixRequest(list, { subject: 'Checking in', message: 'x' });
  for (const p of list) assert.ok(ask.includes(p.say));
  assert.match(ask, /\{"subject":"","message":"","offer_quote":"","check":""\}/);
  assert.equal(tellSender([]), '');
  assert.equal(tellSender([{ k: 'filler' }, { k: 'subject' }]), '', 'style is not the sender’s to check');
  assert.equal(tellSender(list), 'A gap is still marked in the text; it names a day without its date; it names a time nobody has checked.');
  assert.equal(tellSender([{ k: 'no_subject' }]), 'It still needs a subject line.', 'a missing one is');
  assert.match(subjectRequest('Hi Casey,', 'Freight audit'), /<email>\nHi Casey,\n<\/email>[\s\S]*titled "Freight audit"/);
  assert.match(subjectRequest('Hi Casey,', ''), /Answer same_thread with no/);
});

test('a message signed by another teammate never reaches the sender as it is', () => {
  const at = (message, from, x) => problems({ message, subject: '', channel: 'LinkedIn', from, known: true, met: true, records: message, before: [], to: 'Jordan', ...x }).filter((f) => f.k === 'wrong_sign');
  assert.equal(at('Jordan, which warehouse goes first?\n\nShruti', 'Mack').length, 1);
  assert.ok(at('Jordan, which warehouse goes first?\nThanks, Shruti', 'Mack')[0].hard);
  assert.equal(at('Jordan, which warehouse goes first?\n\nMack', 'Mack').length, 0);
  assert.equal(at('Jordan, which warehouse goes first?\nRegards,\nMack Akhani', 'Mack').length, 0);
  assert.equal(at('Jordan, the outline is ready. I will bring in Shruti', 'Mack').length, 0, 'naming a colleague is not signing');
  assert.equal(at('The outline is ready.\nThank you, Shruti', 'Mack', { to: 'Shruti' }).length, 0, 'someone we write to can have the same name');
  assert.match(tellSender(at('Jordan, hello.\n\nShruti', 'Mack')), /signed by somebody else/);
});

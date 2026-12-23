/* What a suggested message may not contain (scripts/draft_check.mjs). Made-up messages only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysNamed, fixRequest, problems, tellSender, timesNamed } from '../scripts/draft_check.mjs';
import { EXAMPLES, LINKS } from '../backend/voice.mjs';

const EMAIL = (body, sign = 'Best Regards,\nMack') => `Hi Jordan,\n\n${body}\n\n${sign}`;
const FINE = 'Your note about the two warehouses was helpful, and we have put the import in that order. The test run will be on your own files.';
const kinds = (o) => problems({ channel: 'Email', from: 'Mack', subject: 'Order of the two warehouses', known: true, met: true, records: '', ...o }).map((p) => p.k);

test('the worked examples given to the writer pass every check a draft has to pass', () => {
  for (const [channel, list] of Object.entries(EXAMPLES)) {
    for (const x of list) assert.deepEqual(problems({ message: x.message, subject: x.subject || '', channel, from: x.from, known: true, met: true, inThread: Boolean(x.thread), records: x.when + ' 2026-11-19 2026-12-09' }), [], `${channel}: ${x.when}`);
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

test('opening on us, filler, and an empty or generic subject', () => {
  assert.deepEqual(kinds({ message: EMAIL('I am Mack from Tech Transpire, and we help firms like yours with their systems every day of the year.') }), ['us_first']);
  assert.deepEqual(kinds({ message: EMAIL('I am Mack from Tech Transpire, and Casey thought the two of us should know each other this year.'), known: false }), [], 'a first note may say who is writing');
  assert.deepEqual(kinds({ message: EMAIL('Just checking in on the two warehouses and the order you had in mind for the import of the files.') }), ['filler']);
  assert.deepEqual(kinds({ message: EMAIL(FINE + ' Feel free to reach out with questions.') }), []);
  for (const s of ['', 'Checking in', 'Quick hello', 'A quick question', 'Following up', 'Thank you!']) assert.deepEqual(kinds({ message: EMAIL(FINE), subject: s }), ['subject'], s || '(empty)');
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
  assert.deepEqual(kinds({ message: EMAIL(FINE), ours: EMAIL(FINE.replace('helpful', 'useful')) }), ['repeat']);
  assert.deepEqual(kinds({ message: EMAIL(FINE), ours: 'Thanks!' }), []);
});

test('the shape of an email, and of a chat message', () => {
  assert.deepEqual(kinds({ message: 'The import is ready for the first warehouse, and the second one follows once you have seen how it runs.\n\nMack' }), ['greeting']);
  assert.deepEqual(kinds({ message: EMAIL(FINE, 'Best Regards,') }), ['signoff']);
  assert.deepEqual(kinds({ message: 'The import is ready for the first warehouse, and the second one follows once you have seen how it runs.', free: true }), [], 'a learned rule or a note on the person sets these');
  assert.deepEqual(kinds({ message: 'Hi Jordan,\n\nThe import is ready.\n\nBest Regards,\nMack' }), ['short']);
  assert.ok(kinds({ message: EMAIL(Array(40).fill(FINE).join(' ')) }).includes('long'));
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: 'Jordan, which warehouse goes first?' }), []);
  assert.deepEqual(kinds({ channel: 'LinkedIn', subject: '', message: Array(6).fill(FINE).join(' ') }), ['long']);
});

test('what goes back to the writer, and what the sender is told', () => {
  const list = problems({ channel: 'Email', from: 'Mack', subject: 'Checking in', known: true, met: true, records: '', message: EMAIL(FINE + ' See [link] tomorrow at 3 PM.') });
  const ask = fixRequest(list, { subject: 'Checking in', message: 'x' });
  for (const p of list) assert.ok(ask.includes(p.say));
  assert.match(ask, /\{"subject":"","message":"","offer_quote":"","check":""\}/);
  assert.equal(tellSender([]), '');
  assert.equal(tellSender([{ k: 'filler' }, { k: 'subject' }]), '', 'style is not the sender’s to check');
  assert.equal(tellSender(list), 'A gap is still marked in the text; it names a day without its date; it names a time nobody has checked.');
});

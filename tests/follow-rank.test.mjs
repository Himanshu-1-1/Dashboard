/* Follow-up ranking (artifact/follow-rank.js), on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const F = require('../artifact/follow-rank.js');

const NOW = Date.parse('2026-12-08T18:00:00Z');
const hAgo = (h) => new Date(NOW - h * 36e5).toISOString();
const dAgo = (d) => hAgo(d * 24);

test('a reply they are owed comes first, whatever the score', () => {
  const r = F.rank([
    { id: 'a', name: 'Strong', lastOurs: dAgo(30), biz: { fit: 'A', title: 'CEO', referred: 2 }, mood: 'happy' },
    { id: 'b', name: 'Owed', lastOurs: dAgo(10), lastTheirs: dAgo(2), biz: {} },
  ], NOW);
  assert.equal(r[0].id, 'b');
  assert.equal(r[0].band, 'Reply owed');
});

test('a reply older than replyDays is no longer owed', () => {
  const r = F.scoreOne({ id: 'a', lastOurs: dAgo(60), lastTheirs: dAgo(45), biz: {} }, NOW);
  assert.equal(r.band, 'Ready');
});

test('the 1-day pause: rests for 24 hours after our message, then is ready again', () => {
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(5), biz: {} }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(23.5), biz: {} }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(25), biz: {} }, NOW).band, 'Ready');
  /* they answered after our message: no pause, the reply is owed */
  assert.equal(F.scoreOne({ id: 'a', lastOurs: hAgo(5), lastTheirs: hAgo(2), biz: {} }, NOW).band, 'Reply owed');
});

test('a date-only WhatsApp time is read at midday UTC', () => {
  assert.equal(F.ms('2026-12-08'), Date.parse('2026-12-08T12:00:00Z'));
});

test('unhappy or declined is held, never chased', () => {
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), mood: 'unhappy', biz: { fit: 'A' } }, NOW).band, 'Hold');
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), liStatus: 'declined', biz: {} }, NOW).band, 'Hold');
  /* Claude's read wins over the LinkedIn review */
  assert.equal(F.scoreOne({ id: 'a', lastOurs: dAgo(30), mood: 'happy', liStatus: 'declined', biz: {} }, NOW).band, 'Ready');
});

test('happy ranks above neutral with everything else equal', () => {
  const r = F.rank([
    { id: 'n', name: 'N', lastOurs: dAgo(10), mood: 'neutral', biz: {} },
    { id: 'h', name: 'H', lastOurs: dAgo(10), mood: 'happy', biz: {} },
  ], NOW);
  assert.deepEqual(r.map((x) => x.id), ['h', 'n']);
});

test('the longer since our last message, the higher, up to the 20-day cadence', () => {
  const a = F.scoreOne({ id: 'a', lastOurs: dAgo(3), biz: {} }, NOW);
  const b = F.scoreOne({ id: 'b', lastOurs: dAgo(15), biz: {} }, NOW);
  const c = F.scoreOne({ id: 'c', lastOurs: dAgo(40), biz: {} }, NOW);
  assert.ok(a.score < b.score && b.score < c.score);
  assert.equal(c.reach.v, 1);
});

test('business proxies add up and are halved outside the ICP', () => {
  const us = F.businessOf({ fit: 'A', title: 'Founder & CEO', intros: 1, referred: 1, country: 'United States' });
  assert.equal(us.band, 'High');
  const ind = F.businessOf({ fit: 'A', title: 'Founder & CEO', intros: 1, referred: 1, country: 'India' });
  assert.ok(Math.abs(ind.v - us.v / 2) < 1e-9);
  assert.ok(ind.reasons.some((r) => /Outside the ICP/.test(r)));
  assert.equal(F.businessOf({ fit: 'X', title: 'CEO' }).v, 0);
  assert.ok(F.businessOf({ title: 'VP Sales' }).reasons.includes('Sells for a living'));
  assert.equal(F.businessOf({}).band, 'Low');
});

test('a booked meeting is its own band, after the ready ones', () => {
  const r = F.rank([
    { id: 'b', name: 'B', lastOurs: dAgo(30), nextMeeting: dAgo(-2), biz: { fit: 'A' } },
    { id: 'r', name: 'R', lastOurs: dAgo(5), biz: {} },
  ], NOW);
  assert.deepEqual(r.map((x) => x.band), ['Ready', 'Booked']);
});

/* ---------- does a message of theirs still wait on us (waitingOn) ---------- */
const at = (d, h) => Date.parse(`2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`);
const day = (d) => ({ t: F.ms(`2026-12-${String(d).padStart(2, '0')}`), day: `2026-12-${String(d).padStart(2, '0')}` });
const wrote = (d, h, ch, text, more) => Object.assign({ t: at(d, h), ch, text }, more);
const sent = (d, h, ch, by) => ({ t: at(d, h), ch: ch || 'Email', by: by || 'Mack' });
const state = (x) => { const w = F.waitingOn(x, NOW); return w.state === 'none' ? w.why : w.state; };

test('a message is answered by anything our side sent after it, on whatever channel', () => {
  const theirs = [wrote(5, 15, 'Email', 'Could you send the pricing?')];
  assert.equal(state({ theirs }), 'owed');
  assert.equal(state({ theirs, ours: [sent(5, 16, 'LinkedIn')] }), 'answered');
  assert.equal(state({ theirs, ours: [sent(5, 14, 'Email')] }), 'owed', 'ours came first');
  assert.equal(state({ theirs, ours: [sent(6, 10, 'WhatsApp')] }), 'answered');
  assert.equal(state({ theirs: [], ours: [sent(6, 10)] }), 'nothing from them');
});

test('on a day with no hour, ours answers theirs unless the note shows them writing after us', () => {
  /* both sides on the 5th and nobody knows the hours: read as answered */
  assert.equal(state({ theirs: [Object.assign({ ch: 'LinkedIn', text: 'When can we talk?' }, day(5))], ours: [Object.assign({ ch: 'LinkedIn' }, day(5))] }), 'answered');
  /* the note holds both messages in order, ours first */
  assert.equal(state({ theirs: [Object.assign({ ch: 'LinkedIn', text: 'When can we talk?' }, day(5))], ours: [Object.assign({ ch: 'LinkedIn', before: true }, day(5))] }), 'owed');
  /* ours has an hour and theirs only the day */
  assert.equal(state({ theirs: [Object.assign({ ch: 'LinkedIn', text: 'When can we talk?' }, day(5))], ours: [sent(5, 20, 'LinkedIn')] }), 'answered');
  assert.equal(state({ theirs: [Object.assign({ ch: 'LinkedIn', text: 'When can we talk?' }, day(5))], ours: [sent(4, 20, 'LinkedIn')] }), 'owed');
});

test('a thank-you, an accepted invitation and a wish wait on nobody, and hide no question asked before them', () => {
  assert.equal(state({ theirs: [wrote(6, 15, 'Email', 'Thanks so much!')] }), 'asks nothing back');
  assert.equal(state({ theirs: [{ t: at(6, 15), ch: 'Email', v: 'no' }] }), 'asks nothing back', 'the build read the whole message: an answer to an invitation');
  const w = F.waitingOn({ theirs: [wrote(5, 15, 'WhatsApp', 'Can you share the deck with me?'), wrote(5, 16, 'WhatsApp', 'Thank you')] }, NOW);
  assert.equal(w.state, 'owed');
  assert.equal(w.msg.text, 'Can you share the deck with me?');
  assert.equal(state({ theirs: [wrote(3, 15, 'WhatsApp', 'Can you share the deck with me?'), wrote(6, 16, 'WhatsApp', 'Thank you')], ours: [sent(4, 10, 'WhatsApp')] }), 'answered');
});

test('meeting or speaking since settles it, and so does a meeting arranged after it, not one that already stood', () => {
  const theirs = [wrote(3, 15, 'Email', 'Can we find a time to talk?')];
  assert.equal(state({ theirs, settled: [{ t: at(4, 17) }] }), 'met or spoke since');
  assert.equal(state({ theirs, settled: [{ t: at(3, 14) }] }), 'owed', 'the call came first, their question after it');
  assert.equal(state({ theirs, settled: [Object.assign({}, day(3))] }), 'owed', 'a meeting some time that day proves nothing about the order');
  assert.equal(state({ theirs, booked: { next: at(12, 16), invited: at(4, 9) } }), 'a meeting was arranged after it');
  assert.equal(state({ theirs, booked: { next: at(12, 16), invited: at(1, 9) } }), 'owed', 'it was on the calendar before they wrote');
  assert.equal(state({ theirs, booked: { next: at(12, 16) } }), 'owed', 'nobody knows when it was arranged');
});

test('"I will come back to you" is left alone for a week, then is ours to pick up again', () => {
  const later = (d) => [wrote(d, 15, 'LinkedIn', 'I will reach out in early January to set something up.')];
  assert.equal(state({ theirs: later(6) }), 'later');
  assert.equal(F.waitingOn({ theirs: [Object.assign(later(6)[0], { t: NOW - 9 * 864e5 })] }, NOW).why, 'they said later');
  const r = F.scoreOne({ id: 'a', lastOurs: dAgo(9), biz: {}, reply: F.waitingOn({ theirs: later(6) }, NOW) }, NOW);
  assert.equal(r.band, 'Resting');
  assert.equal(r.reach.wait, true);
  for (const t of ['Not right now, maybe in Q1. Keep me posted.', 'Not at this time, perhaps early next year', 'Probably after the new year', 'Not until March for us']) assert.equal(F.saysLater(t), true, t);
  for (const t of ['Not right now. Please send the pricing first', 'Maybe we can talk about the Q1 rollout', 'Probably best to email me the deck', 'We may need two engineers in January']) assert.equal(F.saysLater(t), false, t);
  for (const t of ['Hold on to this till I am back from vacation', 'Let’s reconnect after the holidays', 'I will circle back next month']) assert.equal(F.saysLater(t), true, t);
  /* the next move is theirs though no day is named */
  for (const t of ['It was pleasure connecting with you Dana.', 'It was such a pleasure meeting you both', 'gotcha.', 'Understood', 'Hello Sam, Ignore this email.', 'Please disregard my previous message']) assert.equal(F.isAck(t), true, t);
  for (const t of ['Yes', 'It was a pleasure meeting you. Our team needs two engineers in March.', 'Please ignore the last file. Please use this one and send it back']) assert.equal(F.isAck(t), false, t);
  for (const t of ['oh..ok', 'Ohh okay', 'Ah, thanks', 'Hmm', 'I’ll be there in around 30 mins. on the way.', 'We will be there by 5', 'To join the meeting on Google Meet, click this link: [link] Or open Meet and enter this code: abc-defg-hij']) assert.equal(F.isAck(t), true, t);
  for (const t of ['Oh, one more thing: the invoice has the old address', 'Ah ok, so which day works?', 'I’ll be there on Friday with the team and we need a room with a screen for two hours']) assert.equal(F.isAck(t), false, t);
  for (const t of ['Brief - Discussion 12.09.26.docx', 'PITCH DECK_24DEC2026.pdf']) assert.equal(F.isAck(t), true, `${t}: a file with no words`);
  for (const t of ['Please review the attached contract.pdf', 'Can you open pricing.xlsx?', 'The new contract.pdf has a clause we cannot sign as it stands today, so I would like to change it before we send it on.docx']) assert.equal(F.isAck(t), false, t);
  for (const t of ['I checked with a few people and nobody is ready to start. I will try again tomorrow and keep you posted as I hear more', 'We will review it this week and get back to you']) assert.equal(F.saysLater(t), true, t);
  for (const t of ['I will send the list today and let you know. Can you confirm the rate?', 'I will review it and keep you posted. Please send the deck']) assert.equal(F.saysLater(t), false, t);
  for (const t of ['Hi! I’ll have to let you know. I told Dana I’d be traveling', 'Thanks for setting up the group. I will be checking your portal', 'Let me check with my partner and get back to you', 'Got it, we will review the draft and get back to you', 'I’ll take a look', 'We haven’t had a chance, our designer was out. Will update you soon', 'Not yet. I plan to do it over the holidays', 'I will send you the lease tomorrow']) assert.equal(F.saysLater(t), true, t);
  for (const t of ['We need the invoice today. I will get back to you on the rest', 'I will let you know. Please send the deck again', 'I will check with my partner. Are you around on Friday?', 'I look at your posts every week', 'We will be at the show in Dallas', 'Can they email it I will take a look at the lease', 'Will you be at the event', 'The agency will send the lease to our office']) assert.equal(F.saysLater(t), false, t);
  for (const t of ['I wanted to circle back on the proposal', 'We launched in January 2020', 'Can we connect next week?', 'I am free after the holidays, let me know a time']) assert.equal(F.saysLater(t), false, t);
});

test('the review of a LinkedIn conversation decides for its last message, and for everything before it when no reply is needed', () => {
  const seen = { upto: at(7, 0) };
  assert.equal(state({ theirs: [Object.assign({ t: at(5, 15), ch: 'LinkedIn', need: true }, seen)] }), 'owed');
  assert.equal(state({ theirs: [Object.assign({ t: at(5, 15), ch: 'LinkedIn', need: false }, seen), wrote(4, 15, 'LinkedIn', 'What do you offer?')] }), 'asks nothing back');
  /* written after the export was read: nobody has reviewed it */
  assert.equal(state({ theirs: [Object.assign({ t: at(5, 15), ch: 'LinkedIn', need: false }, seen), wrote(8, 9, 'LinkedIn', 'What do you offer?')] }), 'owed');
  /* a review covers its own channel only */
  assert.equal(state({ theirs: [Object.assign({ t: at(5, 15), ch: 'LinkedIn', need: false }, seen), wrote(4, 15, 'Email', 'What do you offer?')] }), 'owed');
  /* one the review marked stays longer than an ordinary message */
  assert.equal(F.waitingOn({ theirs: [{ t: NOW - 50 * 864e5, ch: 'LinkedIn', need: true }] }, NOW).state, 'owed');
  assert.equal(F.waitingOn({ theirs: [{ t: NOW - 50 * 864e5, ch: 'LinkedIn', text: 'What do you offer?' }] }, NOW).why, 'too long ago');
});

test('the same message from two sources is one: a bare date takes the reading of the message whose words are known', () => {
  /* an export's row (a UTC day), the count of emails (a time, no words) and the message itself */
  const words = wrote(7, 2, 'LinkedIn', 'Likewise, happy to be connected!');
  assert.equal(state({ theirs: [words, Object.assign({ ch: 'LinkedIn' }, day(7))] }), 'asks nothing back');
  assert.equal(state({ theirs: [words, Object.assign({ ch: 'LinkedIn' }, day(6))] }), 'asks nothing back', 'the 6th in Central time, the 7th in UTC');
  assert.equal(state({ theirs: [{ t: at(5, 15), ch: 'Email', v: 'no' }, { t: at(5, 15) + 60000, ch: 'Email' }] }), 'asks nothing back');
  /* a date nothing explains is a message until something says otherwise */
  assert.equal(state({ theirs: [{ t: at(5, 15), ch: 'Email' }] }), 'owed');
  assert.equal(state({ theirs: [{ t: at(5, 15), ch: 'Email' }, wrote(5, 15, 'LinkedIn', 'Likewise')] }), 'owed', 'another channel explains nothing');
  /* our answer later the same day still counts when their message is also known by its day alone */
  const asked = wrote(5, 15, 'LinkedIn', 'Could you send the one-pager?');
  assert.equal(state({ theirs: [asked, Object.assign({ ch: 'LinkedIn' }, day(5))], ours: [sent(5, 17, 'LinkedIn')] }), 'answered');
});

test('a courtesy that came back does not break the day of rest after we write', () => {
  const x = { theirs: [{ t: NOW - 36e5, ch: 'WhatsApp', text: 'Thank you!' }], ours: [{ t: NOW - 2 * 36e5, ch: 'WhatsApp' }] };
  const r = F.scoreOne({ id: 'a', lastOurs: NOW - 2 * 36e5, lastTheirs: NOW - 36e5, biz: {}, reply: F.waitingOn(x, NOW) }, NOW);
  assert.equal(r.band, 'Resting');
});

/* ---------- WhatsApp threads ---------- */
test('WhatsApp threads: our own team’s group and a community group say nothing about any one person', () => {
  const m = (side, t) => ({ at: '2026-12-08T10:00:00Z', exact: true, side, by: 'Mack', t });
  const idx = F.waIndex([
    { zid: '1', group: false, msgs: [m('ours', 'Hi'), m('theirs', 'Hello, can we talk?')] },
    { zid: '2', internal: true, group: true, msgs: [m('ours', 'Team note')] },
    { zid: '3', group: true, ours_n: 4, theirs_n: 6, other_n: 3, msgs: [m('ours', 'Sent')] },
    { zid: '4', group: true, ours_n: 1, theirs_n: 2, other_n: 40, msgs: [m('ours', 'Happy Diwali everyone')] },
  ]);
  assert.deepEqual([...idx.ours.keys()], ['1', '3']);
  assert.equal(idx.theirs.get('1')[0].ack, false);
});

/* ---------- Today's queue, kept current (liveQueue) ---------- */
const person = (id, o) => F.scoreOne(Object.assign({ id, name: 'Person ' + id, account: 'Acme', priority: '1', meetings: 0, biz: {}, sides: { ours: null, theirs: null } }, o), NOW);
const sides = (ours, theirs) => ({ sides: { ours: ours || null, theirs: theirs || null }, lastOurs: ours ? ours.t : null, lastTheirs: theirs ? theirs.t : null });
const live = (base, people) => F.liveQueue(base, new Map(people.map((p) => [p.id, p])), NOW);
const item = (type, id, o) => Object.assign({ key: type + id, order: 5, type, id, name: 'Person ' + id, why_now: 'Because', action: 'Do it', late: 0 }, o);

test('a Reply row stands for a message that waits on us now, whatever the sources that queued it', () => {
  const theirs = [wrote(5, 15, 'WhatsApp', 'Can you share the deck with me?')];
  const waiting = person('1', Object.assign(sides(sent(1, 10, 'Email', 'Shruti'), theirs[0]), { reply: F.waitingOn({ theirs, ours: [sent(1, 10)] }, NOW), meetings: 2 }));
  /* the email count queued someone who only accepted an invitation */
  const accepted = person('2', Object.assign(sides(sent(4, 10), { t: at(6, 10), ch: 'Email', v: 'no' }), { reply: F.waitingOn({ theirs: [{ t: at(6, 10), ch: 'Email', v: 'no' }] }, NOW) }));
  const q = live([item('Reply', '2', { mail: true, in_at: '2026-12-06T10:00:00Z' }), item('Reply', '3', { li: true })], [waiting, accepted]);
  /* someone the follow-up order does not hold keeps the row they had */
  assert.deepEqual(q.open.map((a) => [a.type, a.id]), [['Reply', '1'], ['Reply', '3']]);
  const r = q.open[0];
  assert.match(r.why_now, /They wrote Dec 5 on WhatsApp: “Can you share the deck with me\?” We last wrote Dec 1 by email \(Shruti\)\./);
  assert.equal(r.action, 'Answer their WhatsApp message, or close the loop');
  assert.equal(r.late, 3);
  assert.equal(r.why, 'Met 2 times');
  assert.equal(q.done.length, 0);
});

test('a thank-you for an introduction that greets someone else is theirs to answer, not ours', () => {
  const team = ['Mack', 'Shruti'];
  const both = 'Thanks Mack, I appreciate the introduction. Dana, great to connect. Would a quick call in January work for you?';
  assert.equal(F.toOther(both, team), true);
  assert.equal(F.toOther('Thank you for the intro, Mack! Hi Dana, nice to meet you. Here is my calendar.', team), true);
  /* the other way round: someone else introduced them to us */
  assert.equal(F.toOther('Thanks for the introduction, Dana. Mack, great to meet you. Are you free on Tuesday?', team), false);
  assert.equal(F.toOther('Thanks Mack, I appreciate the introduction. When can we talk?', team), false);
  assert.equal(F.toOther('Dana, great to connect with you last week', team), false);
  /* without the team's names nothing is taken for somebody else's */
  assert.equal(F.toOther(both, []), false);
});

test('the same message from two sources is read once, from the one with a clock', () => {
  const words = 'Thanks Mack, I appreciate the introduction. Dana, great to connect. Would a quick call in January work for you?';
  const exact = { t: at(6, 17), ch: 'LinkedIn', text: words, v: 'no' };
  const note = Object.assign(day(6), { ch: 'LinkedIn', text: words });
  assert.equal(state({ theirs: [note] }), 'owed', 'the note alone cannot tell who it was for');
  assert.equal(state({ theirs: [exact, note] }), 'asks nothing back');
  /* the same few words weeks apart are two messages */
  assert.equal(state({ theirs: [{ t: at(1, 9) - 20 * 864e5, ch: 'Chat', text: 'Any news on this?', v: 'no' }, Object.assign(day(6), { ch: 'Chat', text: 'Any news on this?' })] }), 'owed');
});

/* "No answer needed" (marks.js, the mark Possibly missed keeps for its reply flag) */
const noAnswer = (d, h, o) => Object.assign({ kind: 'missed_skip', ref: `reply:z:100001:2026-12-${String(d).padStart(2, '0')}`, by: 'Shruti', at: new Date(at(d, h)).toISOString() }, o);

test('a message a teammate says needs no answer waits on nobody, and the next one they write does', () => {
  const closed = F.closedIndex([noAnswer(6, 20), { kind: 'missed_skip', ref: 'reply:p:01ABC:2026-12-06', at: '' }, { ref: 'met:z:100001:2026-12-06' }, { ref: 'reply:z:100001:soon' }, null]).get('100001');
  assert.equal(closed.length, 1);
  assert.equal(closed[0].by, 'Shruti');
  const m = wrote(6, 15, 'LinkedIn', 'Always happy to talk about pricing');
  assert.equal(state({ theirs: [m] }), 'owed');
  assert.equal(state({ theirs: [m], closed }), 'no answer needed');
  assert.equal(F.closedRef('100001', m), 'reply:z:100001:2026-12-06');
  /* what came before it goes with it; a source that knows only that day is the same message */
  assert.equal(state({ theirs: [wrote(5, 9, 'Email', 'Which plan fits us?')], closed }), 'no answer needed');
  assert.equal(state({ theirs: [Object.assign(day(6), { ch: 'Chat', text: 'Which plan fits us?' })], closed }), 'no answer needed');
  /* written after the mark, the same evening or the next day */
  assert.equal(state({ theirs: [m, wrote(6, 22, 'LinkedIn', 'Which plan fits us?')], closed }), 'owed');
  assert.equal(state({ theirs: [m, wrote(7, 9, 'Email', 'Which plan fits us?')], closed }), 'owed');
  /* "I will come back to it" can be put away too, and an answer of ours still reads as an answer */
  assert.equal(state({ theirs: [wrote(6, 15, 'Email', 'Let me check and get back to you')], closed }), 'no answer needed');
  assert.equal(state({ theirs: [m], ours: [sent(6, 16)], closed }), 'answered');
});

test('the queue lists what was put away today under Done, with the mark to undo it, and nothing older', () => {
  const m = wrote(5, 15, 'LinkedIn', 'Always happy to talk about pricing');
  const mk = (marks) => person('100001', Object.assign(sides(null, m), { reply: F.waitingOn({ theirs: [m], closed: F.closedIndex(marks).get('100001') }, NOW) }));
  const open = live([], [mk([])]);
  assert.equal(open.open[0].skip, 'reply:z:100001:2026-12-05', 'the row carries the mark that would put it away');
  const today = live([], [mk([noAnswer(5, 20, { at: new Date(NOW - 3600e3).toISOString() })])]);
  assert.equal(today.open.length, 0);
  assert.deepEqual(today.done.map((a) => [a.id, a.shut, a.skip, a.wa]), [['100001', true, 'reply:z:100001:2026-12-05', undefined]]);
  const before = live([], [mk([noAnswer(5, 20)])]);
  assert.deepEqual([before.open.length, before.done.length, before.rest.length], [0, 0, 0]);
});

test('a review that read the conversation outranks one of ours known only by the day', () => {
  const review = { t: at(4, 16), ch: 'LinkedIn', need: true, upto: at(7, 0), note: 'Open to a call; not answered' };
  const words = { t: at(4, 16) + 5e3, ch: 'LinkedIn', text: 'Happy to compare notes on a call' };
  const ours = Object.assign(day(4), { ch: 'LinkedIn', by: 'Mack' });
  const w = F.waitingOn({ theirs: [review, words], ours: [ours] }, NOW);
  assert.equal(w.state, 'owed');
  assert.equal(w.msg.text, 'Happy to compare notes on a call', 'and the row shows their own words, not our note about them');
  assert.equal(w.msg.need, true);
  assert.equal(state({ theirs: [review, words], ours: [Object.assign({}, ours, { after: true })] }), 'answered', 'a note shows ours came after theirs');
  assert.equal(state({ theirs: [review, words], ours: [Object.assign({}, ours, { mark: true })] }), 'answered', 'a teammate marked it sent');
  assert.equal(state({ theirs: [review, words], ours: [Object.assign(day(5), { ch: 'LinkedIn' })] }), 'answered', 'a later day answers it');
  assert.equal(state({ theirs: [words], ours: [ours] }), 'answered', 'with no review the day decides');
});

test('replies stand newest first, to the hour, and a message of ours from the same day says so', () => {
  const mk = (id, msg, ours) => person(id, Object.assign(sides(ours, msg), { name: 'Person ' + (9 - Number(id)), reply: F.waitingOn({ theirs: [msg], ours: [ours] }, NOW) }));
  const q = live([], [mk('1', wrote(5, 16, 'Email', 'Which plan fits us?'), sent(5, 9, 'Email', 'Mack')), mk('2', wrote(5, 11, 'Email', 'Can you join on Friday?'), sent(1, 9, 'Email', 'Mack')), mk('3', wrote(4, 23, 'Email', 'Who signs for you?'), sent(1, 9, 'Email', 'Mack'))]);
  assert.deepEqual(q.open.map((a) => a.id), ['1', '2', '3']);
  assert.equal(new Set(q.open.slice(0, 2).map((a) => a.late)).size, 1, 'the first two have waited as many whole days');
  assert.match(q.open[0].why_now, /We last wrote earlier that day by email \(Mack\)\.$/);
  assert.match(q.open[1].why_now, /We last wrote Dec 1 by email \(Mack\)\.$/);
  /* a reply task from Zoho stands after the messages themselves */
  const withTask = live([item('Reply', '9', { order: 1, late: 40, task_id: 't', task_kind: 'reply' })], [mk('1', wrote(5, 16, 'Email', 'Which plan fits us?'), sent(5, 9, 'Email', 'Mack'))]);
  assert.deepEqual(withTask.open.map((a) => a.id), ['1', '9']);
});

test('a reply sent today moves to Done today with who and where; one sent before today is simply gone', () => {
  const theirs = [wrote(7, 15, 'Email', 'Could you send the pricing?')];
  const mk = (o) => person('1', Object.assign(sides(o, theirs[0]), { reply: F.waitingOn({ theirs, ours: [o] }, NOW) }));
  const now = live([], [mk(sent(8, 16, 'LinkedIn', 'Shruti'))]);
  assert.equal(now.open.length, 0);
  assert.deepEqual(now.done.map((a) => a.wa), [{ day: 'Dec 8', via: 'LinkedIn', by: 'Shruti' }]);
  const before = live([], [mk(sent(7, 16, 'LinkedIn', 'Shruti'))]);
  assert.equal(before.open.length + before.done.length, 0);
});

test('a reply task we have acted on since asks to be closed; one we have not says when we last wrote', () => {
  const p = person('1', sides(sent(7, 10, 'LinkedIn', 'Mack')));
  const task = (created, kind) => item('Follow-up', '1', { task_id: 't', task_kind: kind || 'follow-up', task_created: created, action: 'Follow up on the deck' });
  const closed = live([task('2026-12-03')], [p]).open[0];
  assert.equal(closed.type, 'Close in Zoho');
  assert.equal(closed.probably_done, true);
  assert.equal(closed.action, 'Close “Follow up on the deck” if it’s done');
  assert.equal(closed.why_now, 'We wrote Dec 7 on LinkedIn (Mack), after this task was created on Dec 3');
  const stands = live([task('2026-12-08')], [p]).open[0];
  assert.equal(stands.type, 'Follow-up');
  assert.match(stands.why_now, /We last wrote Dec 7 on LinkedIn \(Mack\)\.$/);
  /* a task that is not about writing to them is not closed by a message */
  assert.equal(live([task('2026-12-03', 'other')], [p]).open[0].type, 'Follow-up');
});

test('a deal we are talking about is updated, not revived', () => {
  const deal = item('Revive deal', '1', { action: 'Move the Acme partnership deal forward', why_now: 'Not updated for 30 days' });
  const alive = live([deal], [person('1', sides(sent(2, 10, 'LinkedIn'), Object.assign(wrote(6, 10, 'LinkedIn', 'Sounds good'), {})))]).open[0];
  assert.equal(alive.action, 'Update the Acme partnership deal in Zoho');
  assert.equal(alive.talked, true);
  assert.equal(alive.why_now, 'Not updated for 30 days, but they wrote Dec 6 on LinkedIn: record the stage and next step');
  const old = Object.assign(sides({ t: NOW - 20 * 864e5, ch: 'Email', by: '' }));
  const quiet = live([deal], [person('1', old)]).open[0];
  assert.equal(quiet.action, 'Move the Acme partnership deal forward');
  assert.match(quiet.why_now, /^Not updated for 30 days\. We last wrote Nov 18 by email\.$/);
});

test('meeting asks: agreed ones first, then the follow-up order; written to today is done, yesterday evening rests, declined is not chased', () => {
  const ask = (id, o) => item('Meeting ask', id, o);
  const strong = person('1', Object.assign(sides(sent(1, 10)), { biz: { fit: 'A', title: 'CEO' } }));
  const weak = person('2', sides(sent(5, 10)));
  const agreed = person('3', sides(sent(6, 10)));
  const today = person('4', sides({ t: NOW - 36e5, ch: 'WhatsApp', by: 'Mack' }));
  const evening = person('5', sides({ t: at(8, 2), ch: 'LinkedIn', by: 'Shruti' })); /* 8 PM Central on the 7th */
  const declined = person('6', Object.assign(sides(sent(1, 10)), { liStatus: 'declined' }));
  const asked = person('7', Object.assign(sides(sent(1, 10)), { waitUntil: '2027-01-06', waitAt: dAgo(3) }));
  const never = person('8', sides(null));
  const q = live([ask('2'), ask('1'), ask('4'), ask('5'), ask('6'), ask('7'), ask('3', { li: true }), item('First introduction', '8')], [strong, weak, agreed, today, evening, declined, asked, never]);
  assert.deepEqual(q.open.map((a) => a.id), ['3', '1', '8', '2']);
  assert.deepEqual(q.done.map((a) => [a.id, a.wa.via]), [['4', 'WhatsApp']]);
  assert.deepEqual(q.rest.map((a) => a.id).sort(), ['5', '7']);
  assert.equal(q.rest.find((a) => a.id === '7').why_now, 'They asked us to come back on Jan 6');
  assert.match(q.rest.find((a) => a.id === '5').why_now, /^We wrote Dec 7 on LinkedIn \(Shruti\): give it a day$/);
  assert.match(q.open.find((a) => a.id === '8').why_now, /Nothing from us on any channel on record\.$/);
});

test('someone who declined is answered only when their message asks for something; clean-up rows are never settled by a message', () => {
  const theirs = [wrote(5, 15, 'LinkedIn', 'We are all set, please take us off the list')];
  const mk = (need) => person('1', Object.assign(sides(sent(1, 10), theirs[0]), { liStatus: 'declined', reply: F.waitingOn({ theirs: [Object.assign({}, theirs[0], need == null ? {} : { need })] }, NOW) }));
  assert.equal(live([], [mk()]).open.length, 0);
  assert.match(live([], [mk(true)]).open[0].why_now, /read it before you answer\.$/);
  const p = person('2', sides({ t: NOW - 36e5, ch: 'Email', by: 'Mack' }));
  const q = live([item('Close in Zoho', '2'), item('Update Zoho', '2'), item('Agreement', '2', { why_now: 'Out since Dec 1' })], [p]);
  assert.equal(q.open.length, 3);
  assert.match(q.open.find((a) => a.type === 'Agreement').why_now, /^Out since Dec 1\. We last wrote Dec 8 by email \(Mack\)\.$/);
});

test('waiting on the day they named shows under resting, with what they said', () => {
  const theirs = [wrote(4, 15, 'LinkedIn', 'Could we talk once I am back?')];
  const p = person('1', Object.assign(sides(sent(1, 10), theirs[0]), { reply: F.waitingOn({ theirs }, NOW), waitUntil: '2026-12-20', waitAt: dAgo(1) }));
  const q = live([], [p]);
  assert.equal(q.open.length, 0);
  assert.equal(q.rest[0].why_now, 'They asked us to come back on Dec 20: “Could we talk once I am back?”');
});

test('days since contact reads the newest of ours, theirs and a meeting', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const r = F.reachOf({ lastOurs: '2026-11-13', lastTheirs: null, lastMeeting: '2026-11-28' }, now);
  assert.equal(r.daysSince, 10);
  assert.equal(F.reachOf({}, now).daysSince, null);
});

test('closers: thanks, emoji, a bare file and ok are acknowledgments; a question never is', () => {
  for (const t of ['Thank you Mack!', '👍', '[media not included in the export]', 'Okay', 'Got it.', 'sure thank you', '', 'Great, let me know of any further information needed.']) assert.equal(F.isAck(t), true, t);
  /* what comes back to a holiday wish */
  for (const t of ['Thanks!! Merry Christmas to you and yours also. And here’s to a healthy and prosperous 2027!!', 'Hi Mack thank you for your warm wishes ..... happy christmas to you .may God bless your family with good health', 'Happy New Year! May this year bring you joy.']) assert.equal(F.isAck(t), true, t);
  for (const t of ['Happy Holidays, and sorry for the delay. If there is something I can do to help, please let me know when to call.', 'Merry Christmas! Can we talk on Monday?', 'May I send you the file?', 'Here is to-do list for the site']) assert.equal(F.isAck(t), false, t);
  for (const t of ['Congrats on the new role!', 'Congratulations Sam', 'Congratz!']) assert.equal(F.isAck(t), true, t);
  assert.equal(F.isAck('Congrats on the new role! We are looking for a partner who knows ERP.'), false);
  for (const t of ['Hi Sam Merry Christmas to you and your family as well', 'hello Sam happy new year', 'Dear Sam thank you']) assert.equal(F.isAck(t), true, `${t}: no comma after the name`);
  for (const t of ['Hello Sam Thanks for connecting. I run a staffing firm in Dallas.', 'Hi Sam I need the file', 'Hi there We are hiring two engineers']) assert.equal(F.isAck(t), false, t);
  for (const t of ['Reaching in 20 mins', 'I’m on my way', 'Running a little late', 'Joining now']) assert.equal(F.isAck(t), true, t);
  for (const t of ['Running late, can we start at 3?', 'Reaching out to see whether you handle payroll systems for clinics', 'Running late on the invoice, please send it again']) assert.equal(F.isAck(t), false, t);
  for (const t of ['Can you please review when you get a chance?', 'Tuesday works, what time?', 'We are mid-rollout and it is messy, happy to talk next week']) assert.equal(F.isAck(t), false, t);
  const idx = F.waIndex([{ zid: '1', msgs: [{ at: '2026-11-27T13:00:00Z', side: 'theirs', t: 'Thanks!' }] }]);
  assert.equal(idx.theirs.get('1')[0].ack, true);
});

test('Claude finding no message from them gives way to the reviewed LinkedIn status', () => {
  assert.equal(F.reactionOf({ mood: 'none', liStatus: 'said_yes' }).label, 'Said yes (LinkedIn)');
  assert.equal(F.reactionOf({ mood: 'none' }).label, 'No reply on record');
  assert.equal(F.reactionOf({ mood: 'happy', liStatus: 'declined' }).label, 'Happy');
});

test('a message a teammate marked as sent answers theirs, by time when marked that day and by day when marked later', () => {
  const theirs = [wrote(8, 11, 'Email', 'Any news on pricing?')];
  assert.equal(state({ theirs, ours: [{ t: at(8, 15), ch: 'Call', by: 'Shruti' }] }), 'answered');
  assert.equal(state({ theirs: [wrote(8, 16, 'Email', 'Any news on pricing?')], ours: [{ t: at(8, 15), ch: 'Call', by: 'Shruti' }] }), 'owed', 'their message came after the marked one');
  assert.equal(state({ theirs: [wrote(6, 20, 'Email', 'Any news on pricing?')], ours: [Object.assign({ ch: 'Text', by: 'Mack' }, day(6))] }), 'answered', 'a day-only mark counts on its own day');
  assert.equal(state({ theirs: [wrote(7, 9, 'Email', 'Any news on pricing?')], ours: [Object.assign({ ch: 'Text', by: 'Mack' }, day(6))] }), 'owed');
});

test('a marked-sent message rests the person for a day like any message from us', () => {
  const sentAt = NOW - 2 * 36e5;
  const r = F.rank([{ id: 'a', name: 'Owed then answered', lastOurs: sentAt, lastTheirs: dAgo(1), biz: {} }], NOW);
  assert.equal(r[0].band, 'Resting');
});

test('a day they named rests the person until it comes; a reply owed and a later message from them never wait', () => {
  const base = { id: 'a', lastOurs: dAgo(9), lastTheirs: dAgo(8), biz: {}, waitAt: dAgo(2) };
  const w = F.scoreOne({ ...base, waitUntil: '2026-12-20' }, NOW);
  assert.equal(w.band, 'Resting');
  assert.equal(w.reach.wait, true);
  assert.equal(w.reach.why, 'They asked us to come back on Dec 20');
  assert.equal(w.reach.until, Date.parse('2026-12-20T06:00:00Z'));
  /* the day has come, or nothing usable was named: their message is ours to answer again */
  for (const v of ['2026-12-08', '2026-11-30', '', null, 'January']) assert.equal(F.scoreOne({ ...base, waitUntil: v }, NOW).band, 'Reply owed', String(v));
  /* we wrote last and they named a day: resting until it, then ready */
  assert.equal(F.scoreOne({ id: 'b', lastOurs: dAgo(5), biz: {}, waitAt: dAgo(2), waitUntil: '2026-12-20' }, NOW).band, 'Resting');
  assert.equal(F.scoreOne({ id: 'b', lastOurs: dAgo(5), biz: {}, waitAt: dAgo(2), waitUntil: '2026-12-08' }, NOW).band, 'Ready');
  /* they wrote after it was read: the reply is owed, not waited on */
  assert.equal(F.scoreOne({ ...base, lastOurs: dAgo(9), lastTheirs: dAgo(1), waitUntil: '2026-12-20' }, NOW).band, 'Reply owed');
  /* an unhappy reaction still holds */
  assert.equal(F.scoreOne({ ...base, mood: 'unhappy', waitUntil: '2026-12-20' }, NOW).band, 'Hold');
});

test('a mailbox name is read whole: a first name two colleagues share is not enough (Dec 23, 2026)', () => {
  const yes = (box, name) => assert.equal(F.mailboxReads(box, name), true, `${box} is ${name}`);
  const no = (box, name) => assert.equal(F.mailboxReads(box, name), false, `${box} is not ${name}`);
  no('john.rivers', 'John Marsh'); no('gregg.landry', 'Greg Hobart'); no('john.marsh', 'Jane Marsh'); no('bob.marsh', 'Robert Marsh');
  no('johnr', 'John Marsh'); no('info', 'Ines Folger'); no('jane', 'Viktor Sandoval'); no('', 'Dana Toll'); no('dana', '');
  yes('dreston', 'Dalia Reston'); yes('v', 'Viktor Sandoval'); yes('vs', 'Viktor Sandoval'); yes('viktor', 'Viktor Sandoval'); yes('viktor.s', 'Viktor Sandoval');
  yes('Dana Toll', 'Dana Toll'); yes('toll.dana2', 'Dana Toll'); yes('gregory.hobart', 'Greg Hobart'); yes('greg.hobart', 'Gregory Hobart'); yes('john.q.marsh', 'John Marsh');
  yes('dmarie.toll', 'Dana Marie Toll'); yes('dmt', 'Dana Marie Toll'); yes('kvesna', 'Kira Vesna Zoran'); yes('jose.garcia', 'José García'); yes('dtoll', 'Dana Toll, PMP');
  yes('dana', 'Dana'); no('dana.toll', 'Dana');
});

test('what kind of partner someone is reads in words, never as a code, and the words decide whether it is one', () => {
  assert.equal(F.kindName('MGMT_CONSULT'), 'Management or operations consultant');
  assert.equal(F.kindName('advisor_fin'), 'Finance, legal or M&A advisor');
  assert.equal(F.kindName('NEW_KIND'), 'New kind', 'a kind nobody has named yet');
  assert.equal(F.kindName('Fractional CFO'), 'Fractional CFO', 'words stay as they are');
  assert.equal(F.kindName(null), '');
  const of = (kind) => F.businessOf({ kind }).reasons;
  assert.deepEqual(of('MGMT_CONSULT'), ['Management or operations consultant']);
  assert.deepEqual(of('IT_SERVICES'), ['IT services, MSP or software firm'], 'the rule names MSPs, so an IT firm counts');
  assert.deepEqual(of('ERP_CRM'), ['ERP or CRM consultant']);
  for (const k of ['EMPLOYEE', 'INVESTOR', 'ENTERPRISE_EXEC', 'STUDENT', 'SALES_BD']) assert.deepEqual(of(k), [], k);
  for (const k of ['COACH', 'SALES_BD', 'MGMT_CONSULT', 'ADVISOR_FIN', 'FRACTIONAL', 'STAFFING', 'IT_SERVICES', 'ERP_CRM', 'AGENCY', 'VENDOR_ALLIANCE', 'INVESTOR', 'ENTERPRISE_EXEC', 'EMPLOYEE']) assert.doesNotMatch(F.kindName(k), /_|^[A-Z ]+$/, k);
});

test('whose move it is: the promise, the greeting, the note, who it was written to, and only then the CRM owner (Dec 27, 2026)', () => {
  const is = (x, who, why) => assert.equal(F.doerOf(x), who, why);
  is({ by: 'Hemang', said: 'Hi Mack', owner: 'Mack Stone' }, 'Hemang', 'whoever promised');
  is({ said: 'Hi Shruti, could you send it?', to: ['Mack'], owner: 'Mack Akhani' }, 'Shruti', 'greeted by name');
  is({ said: 'Mack, are we still on?', to: ['Shruti'], owner: 'Shruti Rao' }, 'Mack', 'called by name');
  is({ said: 'Mackenzie, are we still on?', to: ['Shruti'], owner: 'Mack Akhani' }, 'Shruti', 'part of another name is not his');
  is({ said: 'I spoke with Mack about it', to: ['Shruti'], owner: 'Mack Akhani' }, 'Shruti', 'being spoken of is not being asked');
  is({ step: 'Shruti to send the deck', owner: 'Mack Akhani' }, 'Shruti');
  is({ step: 'Waiting on Devjit for the invoice', owner: 'Mack Akhani' }, 'Devjet', 'either spelling');
  is({ step: 'We owe them a call with Shruti', owner: 'Mack Akhani' }, 'Mack', 'a name further on is not the one who acts');
  is({ said: 'Sounds good', to: ['Mack', 'Shruti'], owner: 'Shruti Rao' }, 'Shruti', 'the owner when they are among its readers');
  is({ said: 'Sounds good', to: ['info@'], owner: 'Mack Akhani' }, 'Mack', 'a shared mailbox is nobody');
  is({ by: 'Someone Else', owner: 'Mack Akhani' }, 'Mack', 'somebody with no login here has no page to see it on');
  is({ owner: 'Pat Smith' }, 'Pat'); is({}, ''); is(undefined, '');
});

test('which of us a message was written to comes along with it, from whichever source says so', () => {
  const now = Date.parse('2026-12-10T18:00:00Z'); const t = now - 5 * 36e5;
  const r = F.waitingOn({ theirs: [{ t, ch: 'Email', text: 'Could you share the plan?', v: 'yes' }, { t: t + 1000, ch: 'Email', to: ['Shruti'] }] }, now);
  assert.equal(r.state, 'owed'); assert.deepEqual(r.msg.to, ['Shruti']); assert.equal(r.msg.text, 'Could you share the plan?');
});

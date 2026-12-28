// Tests for artifact/notes-engine.js. Synthetic fixtures only: no real Zoho note text, names or contact ids.
// The fixtures copy the shapes seen in the real data (a body date that disagrees with the filing time, two notes on one
// contact from the same day, a clause that is both theirs and ours, a note with no Next: clause).
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.fetch = () => { throw new Error('the engine must not call the network'); };
const N = require('../artifact/notes-engine.js');

const TODAY = '2026-11-20';
const note = (id, contact, body, filed, title) => ({
  id, Parent_Id_id: contact, Note_Content: body, Created_Time: filed,
  Note_Title: title === undefined ? 'Conversation note: Testperson Alpha' : title,
});

test('only the bot’s Conversation note: notes are read, whatever created them', () => {
  assert.equal(N.isBotNote({ Note_Title: 'Conversation note: Someone' }), true);
  assert.equal(N.isBotNote({ Note_Title: '  conversation NOTE: Someone' }), true, 'case and leading space do not matter');
  assert.equal(N.isBotNote({ Note_Title: 'LinkedIn DM: Someone (2026-09-07 to 2026-10-21) [abc]' }), false);
  assert.equal(N.isBotNote({ Note_Title: '30-Min Meeting with Someone' }), false);
  assert.equal(N.isBotNote({ Note_Title: null }), false, 'an untitled note is not the bot’s');
  assert.equal(N.isBotNote({}), false);
});

test('the conversation date comes from the body, not the filing time, and says which it used', () => {
  // Seen in the real data: a note filed on the 18th whose body describes the 19th.
  assert.deepEqual(N.conversationDate('Nov 19, 2026: they wrote.', '2026-11-18T17:46:30-06:00'), { on: '2026-11-19', src: 'body' });
  assert.deepEqual(N.conversationDate('Sept 3, 2026 - a call happened.', '2026-09-04T10:00:00-05:00'), { on: '2026-09-03', src: 'body' });
  assert.deepEqual(N.conversationDate('3rd Nov 2026: no leading month.', '2026-11-04T10:00:00-06:00'), { on: '2026-11-04', src: 'filed' });
});

test('an impossible body date falls back to the filing day rather than inventing one', () => {
  assert.deepEqual(N.conversationDate('Feb 31, 2026: a typo.', '2026-03-01T10:00:00-06:00'), { on: '2026-03-01', src: 'filed' });
  assert.deepEqual(N.conversationDate('Nov 18, 1026: a typo.', '2026-11-19T10:00:00-06:00'), { on: '2026-11-19', src: 'filed' });
  assert.deepEqual(N.conversationDate('no date at all', null), { on: null, src: null });
});

test('the filing time is read as a Central-time day, so a late-evening note keeps its own date', () => {
  // 23:30 CT on the 19th is already the 20th in UTC; the day must not slide.
  assert.equal(N.conversationDate('no date here', '2026-11-19T23:30:00-06:00').on, '2026-11-19');
});

test('the Next: clause is split out and its absence is normal', () => {
  assert.equal(N.nextClause('Nov 18, 2026: things happened. Next: We owe them a reply'), 'We owe them a reply');
  assert.equal(N.nextClause('Nov 18, 2026: things happened.\nNext:   We owe them\n  a reply  '), 'We owe them a reply');
  assert.equal(N.nextClause('Nov 18, 2026: a screenshot that was not a conversation.'), null);
  assert.equal(N.nextClause(''), null);
});

test('whose move it is: ours when we owe something, even where the clause opens on waiting for them', () => {
  assert.equal(N.directionOf('We owe them a time and place for the morning meeting. They are waiting on us.'), 'ours');
  assert.equal(N.directionOf('Waiting on them to review the file and judge fit.'), 'theirs');
  // The real shape that matters: both sides in one clause. There is work for us, so it is ours.
  assert.equal(N.directionOf('Waiting on them to review the file. We owe further examples after the call.'), 'ours');
  assert.equal(N.directionOf('Waiting on us to send the agreement.'), 'ours', 'waiting on us is ours');
  assert.equal(N.directionOf('They will come back with a date.'), 'theirs');
  assert.equal(N.directionOf(''), null);
});

test('a clause pinned to a moment is recognized without guessing what moment', () => {
  assert.equal(N.isTimeBound('We owe the cancellation of today’s 10:30 am meeting'), true);
  assert.equal(N.isTimeBound('We owe examples after the Friday call'), true);
  assert.equal(N.isTimeBound('We need to finish our reply about tomorrow night'), true);
  assert.equal(N.isTimeBound('We owe them a set of case studies'), false);
});

test('priority: ours and someone waiting on us is urgent on day one', () => {
  const item = { on: TODAY, next: 'We owe them a time and place. They are waiting on us.', direction: 'ours', timeBound: false };
  const p = N.priorityOf(item, TODAY);
  assert.equal(p.priority, 'urgent');
  assert.equal(p.age, 0);
  assert.match(p.reasons.join(' | '), /waiting on us/);
});

test('priority: a moment-pinned clause is urgent once the note is a day old, not on the day itself', () => {
  const mk = (on) => ({ on, next: 'We owe the cancellation of today’s 10:30 am meeting', direction: 'ours', timeBound: true });
  assert.equal(N.priorityOf(mk(TODAY), TODAY).priority, 'soon', 'raised today: the moment may still be ahead');
  const past = N.priorityOf(mk('2026-11-19'), TODAY);
  assert.equal(past.priority, 'urgent');
  assert.match(past.reasons.join(' | '), /that moment has passed/);
});

test('priority: age alone is never red, it is the backlog', () => {
  // Corrected against the real corpus: age-alone red was 55 of 74 reds, and a red that never clears itself is noise.
  const mk = (on) => ({ on, next: 'We owe them a set of case studies', direction: 'ours', timeBound: false });
  assert.equal(N.priorityOf(mk('2026-11-14'), TODAY).priority, 'soon', 'six days is this week\u2019s work');
  const old = N.priorityOf(mk('2026-11-13'), TODAY);
  assert.equal(old.priority, 'backlog', 'seven days drops out of Soon, it does not become red');
  assert.match(old.reasons.join(' | '), /nothing says anyone is waiting/);
});

test('priority: an explicit signal is red at any age, and still says how old it is', () => {
  const waiting = N.priorityOf({ on: '2026-09-20', next: 'We owe them a reply. They are waiting on us.', direction: 'ours', timeBound: false }, TODAY);
  assert.equal(waiting.priority, 'urgent', 'an old item someone is waiting on is still urgent');
  assert.match(waiting.reasons.join(' | '), /waiting on us/);
  assert.match(waiting.reasons.join(' | '), /Open 61 days/);
  assert.equal(waiting.stale, true);
});

test('priority: their move is Watching, and becomes ours to chase after chaseDays', () => {
  const mk = (on) => ({ on, next: 'Waiting on them to review the file.', direction: 'theirs', timeBound: false });
  const fresh = N.priorityOf(mk('2026-11-18'), TODAY);
  assert.equal(fresh.priority, 'watch');
  assert.match(fresh.reasons.join(' '), /Their move, 2 days ago/);
  const old = N.priorityOf(mk('2026-11-05'), TODAY);
  assert.equal(old.priority, 'backlog', 'chaseDays is longer than urgentDays, so a promoted item is already old');
  assert.match(old.reasons.join(' '), /the chase is ours now/);
});

test('priority: past staleDays an item is flagged stale and says to close it or raise it again', () => {
  const p = N.priorityOf({ on: '2026-09-01', next: 'We owe them a reply', direction: 'ours', timeBound: false }, TODAY);
  assert.equal(p.stale, true);
  assert.equal(p.priority, 'backlog');
  assert.match(p.reasons.join(' | '), /close it or raise it again/);
});

test('every priority carries the reasons it landed on, never an empty list', () => {
  for (const dir of ['ours', 'theirs']) {
    for (const on of [TODAY, '2026-11-10', '2026-08-01']) {
      const p = N.priorityOf({ on, next: 'We owe them something', direction: dir, timeBound: false }, TODAY);
      assert.ok(p.reasons.length > 0, `${dir} ${on} has no reason`);
      assert.ok(N.PRIORITY[p.priority], `${dir} ${on} has an unknown priority`);
    }
  }
});

test('a parsed note keeps the narrative without repeating the action under it', () => {
  const p = N.parseNote(note('1', '77', 'Nov 18, 2026: they asked for a date. Next: We owe them a date', '2026-11-18T08:00:00-06:00'));
  assert.equal(p.story, 'Nov 18, 2026: they asked for a date.');
  assert.equal(p.next, 'We owe them a date');
  assert.equal(p.person, 'Testperson Alpha');
  assert.equal(p.on, '2026-11-18');
  assert.equal(p.contactId, '77');
});

test('a contact’s timeline is newest conversation first, and two notes from one day keep the bot’s order', () => {
  const rows = [
    note('a', '77', 'Nov 5, 2026: older. Next: We owe A', '2026-11-05T08:00:00-06:00'),
    note('b', '77', 'Nov 18, 2026: the first of two. Next: We owe B', '2026-11-18T08:00:51-06:00'),
    note('c', '77', 'Nov 18, 2026: the second of two. Next: We owe C', '2026-11-18T08:00:52-06:00'),
    note('d', '88', 'Nov 19, 2026: another person. Next: We owe D', '2026-11-19T08:00:00-06:00'),
    { id: 'e', Parent_Id_id: '77', Note_Title: 'LinkedIn DM: Testperson Alpha', Note_Content: 'verbatim', Created_Time: '2026-11-19T08:00:00-06:00' },
  ];
  const t = N.timelineFor(rows, '77');
  assert.deepEqual(t.map((x) => x.id), ['c', 'b', 'a'], 'later filing first within a shared day; the DM note is not read');
  assert.deepEqual(N.timelineFor(rows, '88').map((x) => x.id), ['d']);
  assert.deepEqual(N.timelineFor(rows, null), []);
  assert.deepEqual(N.timelineFor(rows, '99'), []);
});

test('action items: a later note supersedes an older clause, and two notes from one day both stand', () => {
  const rows = [
    note('a', '77', 'Nov 5, 2026: older. Next: We owe the old thing', '2026-11-05T08:00:00-06:00'),
    note('b', '77', 'Nov 18, 2026: one. Next: We owe them a time and place', '2026-11-18T08:00:51-06:00'),
    note('c', '77', 'Nov 18, 2026: two. Next: We need to finish our reply', '2026-11-18T08:00:52-06:00'),
  ];
  const items = N.actionItems(rows, { today: TODAY });
  assert.deepEqual(items.map((i) => i.id).sort(), ['b', 'c']);
  assert.ok(!items.some((i) => i.next.includes('old thing')), 'the superseded clause is history, not work');
});

test('action items: a note with no Next: clause produces none, and neither does a note with no contact', () => {
  const rows = [
    note('a', '77', 'Nov 18, 2026: a screenshot, nothing to do.', '2026-11-18T08:00:00-06:00'),
    note('b', null, 'Nov 18, 2026: orphaned. Next: We owe something', '2026-11-18T08:00:00-06:00'),
  ];
  assert.deepEqual(N.actionItems(rows, { today: TODAY }), []);
});

test('action items sort urgent first, then soon, then the backlog, with fresh before stale inside each', () => {
  const rows = [
    note('watch', '1', 'Nov 19, 2026: a. Next: Waiting on them to reply', '2026-11-19T08:00:00-06:00'),
    note('soon', '2', 'Nov 19, 2026: b. Next: We owe them a set of examples', '2026-11-19T08:00:00-06:00'),
    note('urgent', '3', 'Nov 10, 2026: c. Next: We owe them a reply. They are waiting on us.', '2026-11-10T08:00:00-06:00'),
    note('backlog', '4', 'Nov 1, 2026: d. Next: We owe them a reply', '2026-11-01T08:00:00-06:00'),
    note('stale', '5', 'Sep 1, 2026: e. Next: We owe them a reply', '2026-09-01T08:00:00-06:00'),
  ];
  const items = N.actionItems(rows, { today: TODAY });
  assert.deepEqual(items.map((i) => i.id), ['urgent', 'soon', 'backlog', 'stale', 'watch']);
  assert.equal(items[2].stale, false);
  assert.equal(items[3].stale, true, 'stale keeps its priority but sorts behind fresh inside the same band');
});

test('a Zoho task is matched to the clause it covers, and only on the same contact', () => {
  const item = { contactId: '77', next: 'We owe them the signed referral agreement' };
  const tasks = [
    { Who_Id_id: '88', Subject: 'Send the signed referral agreement' },
    { Who_Id_id: '77', Subject: 'Send the signed referral agreement' },
  ];
  assert.equal(N.taskFor(item, tasks).Who_Id_id, '77');
  assert.equal(N.taskFor(item, []), null);
  assert.equal(N.taskFor({ contactId: '77', next: 'We owe them a reply' }, [{ Who_Id_id: '77', Subject: 'Book flights to Dallas' }]), null);
});

test('sameWork needs real overlap, not a shared word', () => {
  assert.equal(N.sameWork('Send the signed referral agreement', 'We owe them the signed referral agreement'), true);
  assert.equal(N.sameWork('Call them', 'We owe them a call'), false, 'too short to judge');
  assert.equal(N.sameWork('Book the flights to Dallas for the team', 'We owe them a set of case studies'), false);
});

test('the summary separates today\u2019s work from the backlog', () => {
  const rows = [
    note('a', '1', 'Nov 19, 2026: a. Next: We owe them a reply. They are waiting on us.', '2026-11-19T08:00:00-06:00'),
    note('b', '2', 'Nov 19, 2026: b. Next: We owe them a set of examples', '2026-11-19T08:00:00-06:00'),
    note('c', '3', 'Nov 19, 2026: c. Next: Waiting on them to reply', '2026-11-19T08:00:00-06:00'),
    note('d', '4', 'Sep 1, 2026: d. Next: We owe them a reply', '2026-09-01T08:00:00-06:00'),
  ];
  const s = N.summary(N.actionItems(rows, { today: TODAY }));
  assert.equal(s.urgent, 1);
  assert.equal(s.soon, 1);
  assert.equal(s.backlog, 1);
  assert.equal(s.watch, 1);
  assert.equal(s.act, 2, 'needs action is urgent plus soon, never the backlog');
  assert.equal(s.stale, 1);
  assert.equal(s.people, 4);
  assert.equal(s.ours, 3, 'the watching item is not ours');
});

test('the engine never mutates the rows it is given', () => {
  const rows = [note('a', '77', 'Nov 18, 2026: a. Next: We owe something', '2026-11-18T08:00:00-06:00')];
  const before = JSON.stringify(rows);
  N.actionItems(rows, { today: TODAY });
  N.timelineFor(rows, '77');
  assert.equal(JSON.stringify(rows), before);
});

test('a clause saying we owe nothing is not ours, and "nothing owed by him" still is', () => {
  // Both shapes are in the live corpus; the first was wrongly red for naming a weekday.
  assert.equal(N.directionOf('Friday booking made by them, nothing owed. We are also due to connect soon.'), 'theirs');
  assert.equal(N.directionOf('Waiting on them to book a time; nothing owed by us.'), 'theirs');
  assert.equal(N.directionOf('We follow up around Q1 (no date given). Nothing owed by him.'), 'ours', 'owed by him means it is on us');
  assert.equal(N.directionOf('No reply is needed from us here.'), 'theirs');
});

test('a moment that passed decays: urgent inside the week, backlog after it', () => {
  const mk = (on) => ({ on, next: 'We owe them a call tomorrow, or a confirmed time.', direction: 'ours', timeBound: true });
  assert.equal(N.priorityOf(mk('2026-11-19'), TODAY).priority, 'urgent', 'passed yesterday');
  assert.equal(N.priorityOf(mk('2026-11-13'), TODAY).priority, 'urgent', 'seven days is still inside the window');
  assert.equal(N.priorityOf(mk('2026-11-12'), TODAY).priority, 'backlog', 'eight days past the moment is a reconnect');
  assert.equal(N.priorityOf(mk('2026-10-20'), TODAY).priority, 'backlog');
});

test('waiting on us does not decay, however old the note is', () => {
  const mk = (on) => ({ on, next: 'We owe them a reply. They are waiting on us.', direction: 'ours', timeBound: false });
  assert.equal(N.priorityOf(mk('2026-11-19'), TODAY).priority, 'urgent');
  assert.equal(N.priorityOf(mk('2026-10-07'), TODAY).priority, 'urgent', '44 days unanswered is still unanswered');
});

// Added Nov 20, 2026 after the Chief of Staff build session flagged that it had been writing our own moves as
// "Waiting on <teammate> ...". All three of its real phrasings read as Watching before this, so work we owed sat in
// the column for things we are waiting on. The bot now writes "We owe ...", but the notes already in Zoho keep the
// old wording, so the engine has to recognize the shape too.
test('waiting on a teammate, or on our own reply, is our move and not theirs', () => {
  assert.equal(N.directionOf('Waiting on Mack to reply to the partner'), 'ours');
  assert.equal(N.directionOf('Testperson Beta is waiting on Shruti to call him'), 'ours');
  assert.equal(N.directionOf('Waiting on our reply to the partner'), 'ours');
  assert.equal(N.directionOf('Waiting on us to send the agreement'), 'ours');
  assert.equal(N.directionOf('Waiting on the team to confirm the slot'), 'ours');
  assert.equal(N.directionOf('Waiting on Testperson Gamma to review the agreement'), 'theirs',
    'a partner named as the subject is still their move');
});

test('a teammate waiting shape is urgent, through the same test directionOf uses', () => {
  // One regex, shared: the two copies of this test drifted apart once already.
  assert.equal(N.waitingOnUs('Waiting on Mack to reply to the partner'), true);
  assert.equal(N.waitingOnUs('Waiting on Testperson Gamma to reply'), false);
  const mk = (next) => ({ on: '2026-11-19', next, direction: 'ours', timeBound: false });
  assert.equal(N.priorityOf(mk('Waiting on Hemang to send the SOW'), TODAY).priority, 'urgent');
  assert.equal(N.priorityOf(mk('Waiting on our answer on scope'), TODAY).priority, 'urgent');
});

test('a teammate name only counts straight after "waiting on", not anywhere in the clause', () => {
  assert.equal(N.directionOf('Waiting on Testperson Gamma to send Mack the signed copy'), 'theirs');
});

test('the team list is configurable and an empty one falls back to us/our/the team', () => {
  const s = Object.assign({}, N.DEFAULTS, { team: [] });
  assert.equal(N.directionOf('Waiting on Mack to reply', s), 'theirs', 'no team configured, so no teammate to spot');
  assert.equal(N.directionOf('Waiting on us to reply', s), 'ours');
});

// Zoho returns note content with its entities intact ("TT &amp; TLS Referral Partner Agreement"), and the page renders
// every string with textContent, so an undecoded entity shows literally on screen.
test('HTML entities in note content are decoded once, in one place', () => {
  assert.equal(N.decodeEnts('TT &amp; TLS'), 'TT & TLS');
  assert.equal(N.decodeEnts('&quot;scope&quot; and &#39;terms&#39;'), '"scope" and \'terms\'');
  assert.equal(N.decodeEnts('&#x41;&#66;'), 'AB');
  assert.equal(N.decodeEnts('&amp;lt; stays escaped'), '&lt; stays escaped', 'one pass, never two');
  assert.equal(N.decodeEnts('5 &lt; 7 &amp;&amp; 8 &gt; 6'), '5 < 7 && 8 > 6');
  assert.equal(N.decodeEnts('an &unknown; entity &amp a bare ampersand'), 'an &unknown; entity &amp a bare ampersand');
  assert.equal(N.decodeEnts(null), '');
});

test('a parsed note carries decoded text in its story, clause and person', () => {
  const n = N.parseNote(note('n1', 'c1',
    'Nov 18, 2026: We sent the TT &amp; TLS agreement. Next: We owe a follow-up on the TT &amp; TLS terms',
    '2026-11-18T12:00:00-06:00', 'Conversation note: Testperson Delta &amp; Co'));
  assert.equal(n.person, 'Testperson Delta & Co');
  assert.equal(n.story, 'Nov 18, 2026: We sent the TT & TLS agreement.');
  assert.equal(n.next, 'We owe a follow-up on the TT & TLS terms');
  assert.ok(!n.text.includes('&amp;'), 'the evidence panel reads .text and must be decoded too');
});

// A body date far ahead of the filing day is a typo. Left unguarded it sorts newest, supersedes every real note on
// that contact, and the person's actual work vanishes from the list without an error anywhere.
test('a body date more than a day past the filing day falls back to the filing day', () => {
  const filed = '2026-11-18T17:46:00-06:00';
  assert.equal(N.conversationDate('Nov 19, 2026: filed late the evening before', filed).on, '2026-11-19',
    'one day ahead is the real case and must still win');
  assert.equal(N.conversationDate('Nov 19, 2026: filed late the evening before', filed).src, 'body');
  const typo = N.conversationDate('Dec 25, 2026: a mistyped month', filed);
  assert.equal(typo.on, '2026-11-18');
  assert.equal(typo.src, 'filed');
  assert.equal(N.conversationDate('Nov 18, 2027: a mistyped year', filed).src, 'filed');
  assert.equal(N.conversationDate('Nov 18, 2026: no filing time to compare against', null).on, '2026-11-18',
    'with no Created_Time the body date is all there is');
});

test('a mistyped future date cannot supersede a contact’s real action item', () => {
  const rows = [
    note('r1', 'c1', 'Nov 18, 2026: Narrative. Next: We owe them the SOW', '2026-11-18T12:00:00-06:00'),
    note('r2', 'c1', 'Dec 25, 2026: Narrative. Next: We owe them a call', '2026-11-18T12:00:00-06:00'),
  ];
  const ids = N.actionItems(rows, { today: TODAY }).map((i) => i.id).sort();
  assert.deepEqual(ids, ['r1', 'r2'], 'both land on the same filed day, so neither supersedes the other');
  assert.ok(N.actionItems(rows, { today: TODAY }).every((i) => i.age >= 0), 'no negative ages');
});

/* kindOf: which notes record our side sending something (Hemang, Dec 1, 2026). Synthetic sentences in the bot's style. */
test('kindOf: our side sent something', () => {
  const k = N.kindOf;
  assert.equal(k('Nov 19, 2026: On LinkedIn, Shruti from our side sent Alex the partner portal link.'), 'sent');
  assert.equal(k('We emailed Brook and Mack Akhani to thank them for signing.'), 'sent');
  assert.equal(k('Pat and our side set up an in-person catch-up.'), 'sent');
  assert.equal(k('Since we leave on a cruise on November 22, we asked to meet in his office.'), 'sent');
  assert.equal(k('On 17 Aug we asked Lee for his thoughts on the site.'), 'sent');
  assert.equal(k('A LinkedIn outreach message addressed to Sam said we look forward to meeting.'), 'sent');
});
test('kindOf: follow-up and opener wording', () => {
  assert.equal(N.kindOf('Our side (Shruti) got Kim\'s email, reminded her of the 10:30 meeting.'), 'followup');
  assert.equal(N.kindOf('Shruti checked in with Jo after the conference.'), 'followup');
  assert.equal(N.kindOf('Shruti from our side sent Max a short LinkedIn opener asking how he is.'), 'first');
});
test('kindOf: not ours', () => {
  assert.equal(N.kindOf('Nick emailed us 27 days ago and our side has not replied yet.'), 'theirs');
  assert.equal(N.kindOf('Craig asked whether the intro meeting can move to tomorrow.'), 'theirs');
  assert.equal(N.kindOf('On a 30-minute call, Amy was promised the ICP PDF.'), 'meeting');
  assert.equal(N.kindOf('This is a Zoho CRM screen, not a chat. It shows two records.'), 'other');
  assert.equal(N.kindOf('Mack asked our side to review an email from Raj.'), 'other');
  assert.equal(N.kindOf('Himanshu asked in the B2B Partners chat whether the counts open.'), 'other');
  assert.equal(N.kindOf('Our reply is hidden behind the reaction toolbar, so it is not clear whether it was sent.'), 'theirs');
});
test('parseNote carries the kind, read from the narrative and never the Next: clause', () => {
  const n = N.parseNote({ id: 'x', Note_Title: 'Conversation note: Ty', Note_Content: 'Nov 3, 2026: Ty asked about pricing. Next: We owe Ty a reply and should follow up.', Created_Time: '2026-11-03T10:00:00-06:00' });
  assert.equal(n.kind, 'theirs');
  assert.equal(N.isOutbound('followup') && N.isOutbound('first') && N.isOutbound('sent') && !N.isOutbound('theirs'), true);
});

/* The bot's category tag (Dec 1, 2026). Synthetic notes in the bot's format. */
test('parseNote: a tag decides nothing (Hemang, Dec 3, 2026) and is still cut from the text', () => {
  const row = (c) => ({ id: '1', Parent_Id_id: '9', Note_Title: 'Conversation note: Ann Example', Created_Time: '2026-11-25T10:00:00-06:00', Note_Content: c });
  const f = N.parseNote(row('Nov 19, 2026: [Follow-up] Ann wrote back about the deck. Next: Waiting on Ann to send dates'));
  assert.equal(f.kindSrc, 'read'); assert.equal(f.tag, 'Follow-up'); assert.equal(f.kind, 'theirs', 'the narrative, not the tag, says who wrote');
  assert.equal(f.on, '2026-11-19'); assert.equal(f.onSrc, 'body');
  assert.ok(!f.text.includes('[')); assert.ok(f.story.startsWith('Nov 19, 2026: Ann wrote'));
  /* Every tag reads exactly as the same note without it. */
  for (const [tag, body] of [['Reach out', 'We sent Ann an intro.'], ['Reply', 'We sent Ann a note and she replied.'], ['Meeting', 'We met Ann in person.'], ['Lunch', 'Our side followed up with Ann.']]) {
    const t = N.parseNote(row(`Nov 19, 2026: [${tag}] ${body}`)); const u = N.parseNote(row(`Nov 19, 2026: ${body}`));
    assert.equal(t.kind, u.kind, tag); assert.equal(t.aboutMeeting, u.aboutMeeting, tag); assert.ok(!t.text.includes('[' + tag));
  }
  assert.ok(N.isOutbound(N.parseNote(row('Nov 19, 2026: [Reply] We sent Ann a note and she replied.')).kind), 'a Reply tag no longer hides our message');
});

/* Exact messages (the bot's body since Dec 2, 2026). Synthetic notes in the bot's contract. */
const xrow = (id, c, filed, contact) => ({ id, Parent_Id_id: contact || '9', Note_Title: 'Conversation note: Pat Example', Created_Time: filed || '2026-12-02T15:00:00-06:00', Note_Content: c });
const EXACT = [
  'Dec 2, 2026: [Follow-up] Exact messages:',
  'Mack (Dec 1, 9:14 AM): "Hi Pat, following up. Did you say "yes" to Friday?"',
  'Pat Example (Dec 2): "Next : week works better. He said: call me."',
  'Mack (Dec 2, 10:05 AM): "Sure, sending two times."',
  "Logged from Mack's LinkedIn messages. Next: We owe Pat two times for next week.",
].join('\n');

test('exact messages: each line is parsed, quotes inside a message survive, and the clause is the last Next:', () => {
  const n = N.parseNote(xrow('1', EXACT));
  assert.equal(n.exact, true); assert.equal(n.tag, 'Follow-up'); assert.equal(n.kind, 'sent'); assert.equal(n.on, '2026-12-02');
  assert.equal(n.next, 'We owe Pat two times for next week.'); assert.equal(n.direction, 'ours');
  assert.equal(n.messages.length, 3);
  assert.deepEqual(n.messages[0], { sender: 'Mack', ours: true, on: '2026-12-01', time: '9:14 AM', text: 'Hi Pat, following up. Did you say "yes" to Friday?' });
  assert.deepEqual(n.messages[1], { sender: 'Pat Example', ours: false, on: '2026-12-02', time: null, text: 'Next : week works better. He said: call me.' });
  assert.equal(n.source, "Mack's LinkedIn messages"); assert.equal(n.channel, 'linkedin'); assert.equal(N.channelLabel(n), 'LinkedIn');
  assert.deepEqual(n.ourDays, ['2026-12-01', '2026-12-02'], 'a LinkedIn note can span days');
  assert.equal(N.msgWhen(n.messages[0]), 'Dec 1, 9:14 AM'); assert.equal(N.msgWhen(n.messages[1]), 'Dec 2');
});

test('exact messages: the log line is our last message in the note, else theirs with their name', () => {
  assert.equal(N.parseNote(xrow('1', EXACT)).logLine, 'Sure, sending two times.');
  const theirs = N.parseNote(xrow('2', 'Dec 2, 2026: [Reply] Exact messages:\nPat Example (Dec 2, 4:02 PM): "Thanks, got it."\nLogged from a shared screenshot.'));
  assert.equal(theirs.logLine, 'Pat Example: Thanks, got it.'); assert.equal(theirs.logOurs, false);
  assert.equal(theirs.next, null, 'no next step: the last line is just the source'); assert.equal(theirs.channel, 'screenshot');
  /* a screenshot that says which app it shows */
  const from = (src) => N.parseNote(xrow('9', `Dec 2, 2026: Exact messages:\nPat Example (Dec 2): "Sounds good."\nLogged from ${src}. Next: We owe Pat the plan.`));
  assert.deepEqual(['a shared WhatsApp screenshot', 'a shared text message screenshot', 'a shared LinkedIn screenshot', 'a shared screenshot'].map((x) => [from(x).channel, N.channelLabel(from(x))]), [['whatsapp', 'WhatsApp'], ['text', 'Text message'], ['linkedin', 'LinkedIn'], ['screenshot', 'Screenshot']]);
  assert.equal(from('a shared WhatsApp screenshot').next, 'We owe Pat the plan.');
  assert.equal(theirs.kind, 'theirs'); assert.deepEqual(theirs.ourDays, []);
  const shot = N.parseNote(xrow('3', 'Dec 2, 2026: [Reach out] Exact messages:\nOur side (Dec 2): "Hello Pat."\nLogged from a shared screenshot. Next: Waiting on Pat to reply.'));
  assert.equal(shot.messages[0].ours, true, '“Our side” is ours'); assert.equal(shot.logLine, 'Hello Pat.'); assert.equal(shot.direction, 'theirs');
  assert.equal(N.previewOf(shot), 'Hello Pat.');
});

test('exact messages: a note that crosses New Year works the year backward from line 1', () => {
  const n = N.parseNote(xrow('1', [
    'Jan 2, 2027: [Follow-up] Exact messages:',
    'Mack (Dec 30, 5:00 PM): "Happy new year soon."',
    'Pat Example (Jan 1): "Same to you."',
    'Mack (Jan 2): "Talk Monday."',
    "Logged from Mack's LinkedIn messages.",
  ].join('\n'), '2027-01-02T12:00:00-06:00'));
  assert.deepEqual(n.messages.map((m) => m.on), ['2026-12-30', '2027-01-01', '2027-01-02']);
  assert.deepEqual(n.ourDays, ['2026-12-30', '2027-01-02']);
});

test('the prose shape is untouched: fallback notes and everything before Dec 2, 2026', () => {
  const p = N.parseNote(xrow('1', 'Dec 2, 2026: [Reach out] Our side sent Pat a first note on LinkedIn. Next: Waiting on Pat to reply.'));
  assert.equal(p.exact, false); assert.equal(p.messages, null); assert.equal(p.channel, null); assert.equal(p.logLine, null);
  assert.equal(p.story, 'Dec 2, 2026: Our side sent Pat a first note on LinkedIn.'); assert.equal(p.next, 'Waiting on Pat to reply.');
  assert.equal(N.previewOf(p), 'Our side sent Pat a first note on LinkedIn.');
  /* The clause is the LAST Next: in the body. */
  const two = N.parseNote(xrow('2', 'Dec 2, 2026: Pat wrote. Next: was his word for the plan. We agreed. Next: We owe Pat the plan.'));
  assert.equal(two.next, 'We owe Pat the plan.'); assert.ok(two.story.endsWith('We agreed.'));
  /* A quoted message never decides who did what on an untagged note. */
  const quoted = N.parseNote(xrow('3', 'Dec 2, 2026: Exact messages:\nPat Example (Dec 2): "We sent you the deck and followed up twice."\nLogged from a shared screenshot.'));
  assert.equal(quoted.kindSrc, 'read'); assert.equal(quoted.kind, 'theirs');
});

test('action items: a screenshot note and a LinkedIn note of one day with the same step are one item citing both', () => {
  const rows = [
    xrow('a', 'Dec 2, 2026: [Follow-up] Exact messages:\nOur side (Dec 2): "Two times coming."\nLogged from a shared screenshot. Next: We owe Pat two meeting times for next week.', '2026-12-02T15:00:00-06:00'),
    xrow('b', EXACT, '2026-12-02T16:00:00-06:00'),
    xrow('c', 'Dec 2, 2026: [Follow-up] Our side asked Pat for the signed agreement. Next: Waiting on Pat to sign the agreement.', '2026-12-02T17:00:00-06:00'),
    xrow('d', 'Dec 2, 2026: [Follow-up] Our side wrote. Next: We owe Pat two times for next week.', '2026-12-02T15:00:00-06:00', '77'),
  ];
  const items = N.actionItems(rows, { today: '2026-12-02' });
  assert.equal(items.length, 3, 'different work on the same person stays separate; another person is never merged');
  const merged = items.find((i) => i.contactId === '9' && i.direction === 'ours');
  assert.equal(merged.id, 'b', 'the note filed last leads'); assert.deepEqual(merged.also.map((o) => o.id), ['a']);
  assert.equal(items.find((i) => i.id === 'c').also.length, 0);
  assert.equal(N.sameClause('We owe Pat two times for next week.', 'We owe Pat two meeting times for next week.'), true);
  assert.equal(N.sameClause('We owe Pat two times for next week.', 'Waiting on Pat to sign the agreement.'), false);
});

/* New two-way conversations (Hemang, Dec 2, 2026): judged per person, on the first day they write after we have. */
test('firstTwoWay: our message in one note and their reply alone in the next is two-way on the reply day', () => {
  const P = (rows) => N.firstTwoWay(rows.map((r) => N.parseNote(r)));
  const li = (id, c, day, lines, next) => xrow(id, [`${day}: [${lines.tag}] Exact messages:`, ...lines.m, `Logged from Shruti's LinkedIn messages.${next ? ' Next: ' + next : ''}`].join('\n'), '2026-12-03T10:00:00-06:00', c);
  const m = P([
    li('a1', '1', 'Dec 1, 2026', { tag: 'Reach out', m: ['Shruti (Dec 1, 9:00 AM): "Hello Pat."'] }, 'Waiting on Pat to reply.'),
    li('a2', '1', 'Dec 3, 2026', { tag: 'Reply', m: ['Pat Example (Dec 3): "Hi, happy to talk."'] }),
    /* Outreach alone never counts. */
    li('b1', '2', 'Dec 1, 2026', { tag: 'Reach out', m: ['Shruti (Dec 1): "Hello Sam."'] }),
    /* A message from them with nothing from us before it (a cold pitch) never counts. */
    li('c1', '3', 'Dec 2, 2026', { tag: 'Reply', m: ['Cold Caller (Dec 2): "Want free leads?"'] }),
    /* One note carrying both sides: the day is their message's own date, not line 1. */
    li('d1', '4', 'Dec 3, 2026', { tag: 'Follow-up', m: ['Shruti (Nov 30): "Hello Di."', 'Di Example (Dec 1): "Hello!"', 'Shruti (Dec 3): "Great."'] }),
  ]);
  assert.deepEqual([...m.keys()].sort(), ['1', '4']);
  assert.equal(m.get('1').on, '2026-12-03'); assert.equal(m.get('1').ourOn, '2026-12-01'); assert.equal(m.get('1').note.id, 'a2');
  assert.equal(m.get('4').on, '2026-12-01', 'the reply day comes from the message, not the note’s first line');
});

test('firstTwoWay: prose notes go by their narrative whatever the tag, and each person has one first day', () => {
  const P = (rows) => N.firstTwoWay(rows.map((r) => N.parseNote(r)));
  const m = P([
    xrow('p1', 'Nov 10, 2026: [Reach out] Our side sent Pat an intro note.', '2026-11-10T10:00:00-06:00', '1'),
    xrow('p2', 'Nov 12, 2026: [Reply] Pat wrote back and asked for the deck.', '2026-11-12T10:00:00-06:00', '1'),
    xrow('p3', 'Nov 20, 2026: [Reply] Pat wrote again.', '2026-11-20T10:00:00-06:00', '1'),
    /* A prose note telling both sides in one sentence is read as ours only: a reply needs its own record. */
    xrow('q1', 'Nov 14, 2026: [Reply] Our side asked Sam about a call and Sam replied yes.', '2026-11-14T10:00:00-06:00', '2'),
    /* A prose Reply with nothing from us anywhere: not two-way. */
    xrow('r1', 'Nov 14, 2026: [Reply] Lee sent a pitch for lead generation.', '2026-11-14T10:00:00-06:00', '3'),
    /* Tagged Meeting, but the words say we asked and Kim answered: that is two-way. */
    xrow('s1', 'Nov 14, 2026: [Meeting] Our side asked Kim for a call on Friday.', '2026-11-14T10:00:00-06:00', '4'),
    xrow('s2', 'Nov 15, 2026: [Meeting] Kim confirmed Friday at 10.', '2026-11-15T10:00:00-06:00', '4'),
    /* Their message first, ours later, then theirs again: two-way on their first message after ours. */
    xrow('t1', 'Nov 3, 2026: [Reply] Jo sent a pitch.', '2026-11-03T10:00:00-06:00', '5'),
    xrow('t2', 'Nov 5, 2026: [Follow-up] Our side asked Jo a question.', '2026-11-05T10:00:00-06:00', '5'),
    xrow('t3', 'Nov 9, 2026: [Reply] Jo answered.', '2026-11-09T10:00:00-06:00', '5'),
  ]);
  assert.deepEqual([...m.keys()].sort(), ['1', '4', '5']);
  assert.equal(m.get('1').on, '2026-11-12', 'the first reply, never a later one'); assert.equal(m.get('4').on, '2026-11-15');
  assert.equal(m.get('5').on, '2026-11-09'); assert.equal(m.get('5').note.id, 't3');
});

test('untagged notes (the bot from Dec 2, 2026): who wrote, two-way and meeting talk are read from the messages', () => {
  const day = (b, id = 'u1') => N.parseNote(xrow(id, b, '2026-12-03T10:00:00-06:00', '7'));
  const ours = day('Dec 2, 2026: Exact messages:\nShruti (Dec 2, 9:01 AM): "I have joined the meeting, are you joining?"\nLogged from Shruti\'s LinkedIn messages.');
  assert.equal(ours.tag, null); assert.equal(ours.kind, 'sent'); assert.equal(ours.logOurs, true); assert.equal(ours.aboutMeeting, true);
  const theirs = day('Dec 2, 2026: Exact messages:\nKim Lee (Dec 2): "Sounds great, thanks."\nLogged from a shared screenshot.');
  assert.equal(theirs.kind, 'theirs'); assert.equal(theirs.aboutMeeting, false);
  const plain = day('Dec 2, 2026: Exact messages:\nOur side (Dec 2): "Sharing the case study we spoke about."\nLogged from a shared screenshot.');
  assert.equal(plain.kind, 'sent'); assert.equal(plain.aboutMeeting, false);
  assert.equal(day('Nov 14, 2026: [Meeting] Our side asked Kim for Friday.').aboutMeeting, false, 'a Meeting tag says nothing; the words have to');
  const m = N.firstTwoWay([
    xrow('v1', 'Dec 1, 2026: Exact messages:\nOur side (Dec 1): "Hi Kim, would you be open to an intro?"\nLogged from a shared screenshot.', '2026-12-01T10:00:00-06:00', '8'),
    xrow('v2', 'Dec 2, 2026: Exact messages:\nKim Lee (Dec 2): "Sure, happy to."\nLogged from a shared screenshot.', '2026-12-02T10:00:00-06:00', '8'),
  ].map((r) => N.parseNote(r)));
  assert.equal(m.get('8').on, '2026-12-02', 'two-way on the day they answer, with no tag on either note');
});

test('exact messages: an "Unknown" sender (a cropped screenshot) is neither ours nor theirs', () => {
  const only = N.parseNote(xrow('1', 'Dec 2, 2026: Exact messages:\nUnknown (Dec 2): "Sounds good."\nLogged from a shared screenshot.'));
  assert.equal(only.messages[0].ours, false); assert.equal(only.messages[0].unknown, true);
  assert.equal(only.logLine, null, 'nothing known to log'); assert.deepEqual(only.ourDays, []);
  const ours = N.parseNote(xrow('2', 'Dec 1, 2026: Exact messages:\nOur side (Dec 1): "Hi Pat, following up."\nLogged from a shared screenshot.'));
  const mixed = N.parseNote(xrow('3', 'Dec 2, 2026: Exact messages:\nUnknown (Dec 2): "Thanks."\nLogged from a shared screenshot.'));
  assert.equal(N.firstTwoWay([ours, mixed]).size, 0, 'an Unknown reply never makes a two-way conversation');
  const named = N.parseNote(xrow('4', 'Dec 2, 2026: Exact messages:\nUnknown (Dec 2): "Thanks."\nPat Example (Dec 2): "Talk soon."\nLogged from a shared screenshot.'));
  assert.equal(named.logLine, 'Pat Example: Talk soon.', 'the log line skips the unknown sender');
  assert.equal(N.firstTwoWay([ours, named]).size, 1);
});

test('exact messages: an Unknown sender whose message ends on a teammate\'s sign-off is ours (Hemang, Dec 3, 2026)', () => {
  const note = (msg) => N.parseNote(xrow('s1', `Dec 2, 2026: [Reach out] Exact messages:\nUnknown (Dec 2): "${msg}"\nLogged from a shared screenshot.`));
  const ed = note('teams. Would be great to stay connected and get to know each other. Regards Shruti');
  assert.equal(ed.messages[0].ours, true); assert.equal(ed.messages[0].signed, 'Shruti'); assert.ok(!ed.messages[0].unknown);
  assert.equal(ed.logOurs, true); assert.deepEqual(ed.ourDays, ['2026-12-02']); assert.equal(ed.kind, 'sent');
  assert.equal(note('Thanks, Mack.').messages[0].ours, true);
  assert.equal(note('Would be great to stay connected and get to know each other. Mack').messages[0].signed, 'Mack', 'the name alone after the last sentence (Dec 28, 2026)');
  const split = N.parseNote(xrow('s2', 'Dec 2, 2026: Exact messages:\nUnknown (Dec 2): "teams. Would be great to stay connected."\nUnknown (Dec 2): "Regards"\nUnknown (Dec 2): "Shruti"\nLogged from a shared screenshot.'));
  assert.ok(split.messages.every((m) => m.ours && m.signed === 'Shruti'), 'a sign-off split across lines still signs the whole run');
  assert.equal(split.logOurs, true); assert.equal(split.logLine, 'teams. Would be great to stay connected. Regards Shruti', 'the log line is the whole bubble'); assert.equal(split.aboutMeeting, false, 'a cut-off "teams." is not a Teams meeting');
  for (const m of ['Regards Priya', 'Shruti mentioned you, regards', 'Talk soon', 'Best wishes', 'Great to connect. Priya', 'I spoke with Mack']) {
    const n = note(m); assert.equal(n.messages[0].ours, false, m); assert.equal(n.messages[0].unknown, true, m); assert.equal(n.logOurs, false, m);
  }
});

test('a note showing the meeting set for its day did not take place (Dec 9, 2026)', () => {
  const ex = (body) => N.parseNote(xrow('m1', `Dec 8, 2026: Exact messages:\n${body}\nLogged from a shared screenshot. Next: We owe Pat a new time`));
  assert.equal(N.missedMeeting(ex('Our side (Dec 8, 11:02 AM): "Hi Pat, good morning waiting for you on the call"\nPat Example (Dec 8, 4:17 PM): "Sorry, the call did not make it to my calendar."')), true);
  assert.equal(N.missedMeeting(ex('Our side (Dec 8): "I will resend the invite for tomorrow"')), true);
  assert.equal(N.missedMeeting(ex('Pat Example (Dec 8): "Can we reschedule to Thursday?"')), true);
  assert.equal(N.missedMeeting(ex('Pat Example (Dec 8): "I couldn’t make it this morning, apologies."')), true);
  const prose = (t) => N.parseNote(xrow('m2', `Dec 8, 2026: ${t}`));
  assert.equal(N.missedMeeting(prose('Pat did not join the intro call. Next: We owe Pat a new invite.')), true);
  assert.equal(N.missedMeeting(prose('Pat was a no-show today. Next: Waiting on Pat.')), true);
  for (const t of [
    'Shruti sent Pat a short message saying she will see him soon on the call. Next: Attend the call.',
    'We met Pat on Teams for 30 minutes and agreed to send the deck. Next: We owe Pat the deck.',
    'Pat thanked us for the call and asked us to resend the deck. Next: We owe Pat the deck.',
    'Pat said the proposal did not make it past his partner. Next: Waiting on Pat.',
  ]) assert.equal(N.missedMeeting(prose(t)), false, t);
  assert.equal(N.missedMeeting(null), false);
  const carried = N.parseNote(xrow('m3', 'Dec 9, 2026: Exact messages:\nOur side (Dec 8, 11:02 AM): "Hi Pat, waiting for you on the call"\nOur side (Dec 9, 9:00 AM): "See you at 4 today."\nLogged from Shruti\'s LinkedIn messages. Next: Waiting on Pat to join the 4 pm call on Dec 9'));
  assert.deepEqual(N.missedDays(carried), ['2026-12-08'], 'yesterday’s message in today’s note marks yesterday, never today');
  assert.equal(N.missedMeeting(prose('A call planned for last week was canceled and would be rescheduled with the same link. Pat and our side then confirmed a call for today at 4. Next: Join the call with Pat today at 4.')), false, 'a moved call that is on today is not missed');
  const pj = prose('Pat did not join the intro call. Next: We owe Pat a new invite.');
  assert.deepEqual(N.missedDays(pj), [pj.on], 'a prose note marks its own day');
  assert.equal(N.missedMeeting(prose('Pat asked whether Sam has joined our team. Sam hasn’t joined yet. Next: Waiting on Pat.')), false);
});

test('a call moved to the note’s own day is on, not missed (Dec 17, 2026)', () => {
  const exact = (msgs, next) => N.parseNote(xrow('r1', `Dec 11, 2026: Exact messages:\n${msgs}\nLogged from Mack's LinkedIn messages. Next: ${next}`, '2026-12-11T15:00:00-06:00'));
  /* the case from the page: the call was moved from Dec 10 to Dec 11, and the note written on Dec 11 says to join it */
  const moved = exact('Pat Example (Dec 10, 9:10 AM): "Can we reschedule to tomorrow at 10:30?"\nOur side (Dec 10, 9:20 AM): "Sure, sending a new time."', 'Waiting on Pat to join the rescheduled Teams call at 10:30 am CT on Dec 11');
  assert.deepEqual(N.missedDays(moved), ['2026-12-10'], 'the day it was moved from is missed; the day it was moved to is not');
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11, 10:28 AM): "Joining the rescheduled call now."', 'Waiting on Pat')), [], 'a message about joining the moved call is not a miss');
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11): "See you soon."', 'Join the rescheduled call with Pat today at 4')), []);
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11): "See you soon."', 'The call was rescheduled to Dec 11 at 4 pm; join it')), []);
  /* still a miss: moved to another day, no day named, a request to move it, or another sign beside it */
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11): "No problem."', 'Waiting on Pat to join the rescheduled call on Dec 15')), ['2026-12-11']);
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11): "No problem."', 'Waiting on Pat to join the rescheduled call')), ['2026-12-11'], 'no day named: nothing says the new call is on this day');
  assert.deepEqual(N.missedDays(exact('Pat Example (Dec 11): "Can we reschedule today’s call?"', 'We owe Pat a new time')), ['2026-12-11']);
  assert.deepEqual(N.missedDays(exact('Our side (Dec 11): "You did not join, so I will see you on the rescheduled call today."', 'Waiting on Pat')), ['2026-12-11']);
  const prose = (t) => N.parseNote(xrow('r2', `Dec 11, 2026: ${t}`, '2026-12-11T15:00:00-06:00'));
  assert.equal(N.missedMeeting(prose('Pat joined the rescheduled call today and agreed to review the deck. Next: We owe Pat the deck.')), false);
  assert.equal(N.missedMeeting(prose('Pat rescheduled the call to Dec 15. Next: Waiting on Pat.')), true);
  assert.equal(N.namesDay('at 10:30 am CT on Dec 11', '2026-12-11'), true);
  assert.equal(N.namesDay('December 11th', '2026-12-11'), true);
  assert.equal(N.namesDay('12/11 at noon', '2026-12-11'), true);
  assert.equal(N.namesDay('on Dec 1', '2026-12-11'), false, 'Dec 1 is not Dec 11');
  assert.equal(N.namesDay('on Dec 11', '2026-12-01'), false, 'Dec 11 is not Dec 1');
  assert.equal(N.namesDay('at 12:11 pm', '2026-12-11'), false, 'a time is not a day');
});

test('a note that says our side was on a call with them is a call, not a message of theirs (Dec 23, 2026)', () => {
  assert.equal(N.kindOf('Dec 7, 2026: Our side was on a WhatsApp call with Dana Reyes, which had run 4 minutes when the screenshot was taken.'), 'meeting');
  assert.equal(N.kindOf('Dec 7, 2026: Mack and Shruti were on a call with Dana Reyes about the rollout.'), 'meeting');
  /* asking for one, or their own words about one, is not */
  assert.equal(N.kindOf('Dec 7, 2026: Dana Reyes asked for a call with our side next week.'), 'theirs');
  assert.equal(N.kindOf('Dec 7, 2026: Our side asked Dana Reyes for a call next week.'), 'sent');
});

test('a note that ends on "No reply from them is visible yet" is a message of ours, whatever word it uses (Dec 28, 2026)', () => {
  for (const t of [
    'Dec 3, 2026: Mack reached back out to Dana on LinkedIn after several years, sharing what he has started since. No reply from Dana is visible yet.',
    'Dec 3, 2026: Mack reconnected with Dana on LinkedIn after a long gap. He recalled her work and suggested a quick catch-up. No reply from Dana is visible yet.',
    'Dec 4, 2026: Mack resurfaced his earlier LinkedIn message to Dana in case it got buried. No reply from Dana is visible yet.',
  ]) assert.equal(N.kindOf(t), 'followup', t);
  for (const t of [
    'Dec 4, 2026: Mack’s note to Dana went out on LinkedIn. No reply from Dana is visible yet.',
    'Dec 4, 2026: Mack put a LinkedIn message in front of Dana. No response from Dana Reyes has been seen.',
  ]) assert.equal(N.kindOf(t), 'sent', t);
  for (const t of [
    'Dec 1, 2026: Dana sent a Thanksgiving note over LinkedIn. No reply from our side is visible.',
    'Dec 1, 2026: Dana reached back out on LinkedIn. No response from Mack is visible yet.',
    'Dec 1, 2026: Dana asked for the date. No reply from us was seen that day.',
    'Dec 1, 2026: Dana shared a post. No reply is visible.',
  ]) assert.equal(N.kindOf(t), 'theirs', t);
  /* "We reconnected with ..." alone is a talk both had, as before */
  assert.equal(N.kindOf('Dec 1, 2026: We reconnected with Dana in the group chat. Dana said she is doing well.'), 'theirs');
  /* so nobody who never answered counts as a two-way conversation */
  const two = N.firstTwoWay([
    note('1', '900', 'Dec 9, 2026: Mack reached back out to Dana on LinkedIn after a long gap. No reply from Dana is visible yet.', '2026-12-09T18:00:00-06:00'),
    note('2', '900', 'Dec 9, 2026: Our side sent Dana a LinkedIn message.', '2026-12-09T19:00:00-06:00'),
  ].map((r) => N.parseNote(r)));
  assert.equal(two.size, 0);
});

test('the newest day each side wrote, per contact', () => {
  const notes = [
    xrow('l1', 'Oct 1, 2026: Exact messages:\nOur side (Oct 1): "Hi Pat, following up."\nLogged from a shared screenshot.', '2026-10-01T10:00:00-05:00', '9'),
    xrow('l2', 'Sep 20, 2026: Exact messages:\nPat Example (Sep 20): "Talk soon."\nUnknown (Sep 25): "Thanks."\nLogged from a shared screenshot.', '2026-09-20T10:00:00-05:00', '9'),
    xrow('l3', 'Oct 3, 2026: Mack sent Kim a follow-up message on LinkedIn. Next: Waiting on Kim.', '2026-10-03T10:00:00-05:00', '10'),
  ].map((r) => N.parseNote(r));
  const m = N.lastSides(notes);
  assert.deepEqual(m.get('9'), { ours: '2026-10-01', theirs: '2026-09-20', last: { said: 'Talk soon.', about: '', app: null } }, 'an Unknown sender moves neither side');
  assert.deepEqual(m.get('10'), { ours: '2026-10-03', theirs: null, last: null });
  /* what they wrote comes with the day, from the newest note that has it (Dec 27, 2026) */
  const w = N.lastSides([
    xrow('l4', 'Oct 5, 2026: Exact messages:\nLee Example (Oct 5): "Can we talk?"\nLee Example (Oct 5): "Friday works."\nLogged from a shared WhatsApp screenshot.', '2026-10-05T10:00:00-05:00', '11'),
    xrow('l5', 'Oct 4, 2026: Lee replied on LinkedIn that Friday may work. Next: We owe Lee a reply.', '2026-10-04T10:00:00-05:00', '11'),
    xrow('l6', 'Oct 6, 2026: Jo replied on LinkedIn and asked for a call. Next: We owe Jo a reply.', '2026-10-06T10:00:00-05:00', '12'),
  ].map((r) => N.parseNote(r)));
  assert.deepEqual(w.get('11').last, { said: 'Friday works.', about: '', app: 'WhatsApp' }, 'the newest message, whatever order the notes come in');
  assert.deepEqual([w.get('12').last.said, w.get('12').last.about], ['', 'Jo replied on LinkedIn and asked for a call.'], 'a note that tells of it gives its own words, not a quote');
});

/* ---------- settled since (Dec 24, 2026) ---------- */
test('a step a later message settles leaves Urgent and Soon; one about sending something stays and says we wrote', () => {
  const mk = (id, person, day, next) => note(id, 'c' + id, `${day}: They wrote on LinkedIn. Next: ${next}`, '2026-12-10T18:00:00Z', `Conversation note: ${person}`);
  const rows = [
    mk('1', 'Ada Sample', 'Dec 10, 2026', 'We owe Ada a reply. She is waiting on us.'),
    mk('2', 'Ben Sample', 'Dec 10, 2026', 'We owe Ben the case studies. He is waiting on us.'),
    mk('3', 'Cy Sample', 'Dec 10, 2026', 'We owe Cy a reply. He is waiting on us.'),
    mk('4', 'Di Sample', 'Dec 10, 2026', 'We owe Di a reply. She is waiting on us.'),
  ];
  const since = N.sinceIndex({ touch: [
    { zid: 'c1', out: { at: '2026-12-15T15:00:00Z', ch: 'Email' }, call: null, held: null },
    { zid: 'c2', out: { at: '2026-12-15T15:00:00Z', ch: 'Email' } },
    { zid: 'c3', out: { at: '2026-12-10T20:00:00Z', ch: 'LinkedIn' } },
  ], sent: [{ zid: 'c4', t: Date.parse('2026-12-16T15:00:00Z'), channel: 'Call' }] });
  const by = Object.fromEntries(N.actionItems(rows, { today: '2026-12-17', since }).map((x) => [x.contactId, x]));
  assert.equal(by.c1.priority, 'backlog'); assert.match(by.c1.reasons[0], /We wrote to them on Dec 15, after this note, so it reads as settled/);
  assert.equal(by.c2.priority, 'urgent', 'a message does not show that the case studies went out'); assert.match(by.c2.reasons.join(' '), /We wrote to them on Dec 15, after this note: check whether it went out/);
  assert.equal(by.c3.priority, 'urgent', 'a message of the same day may be the one the note describes');
  assert.equal(by.c4.priority, 'backlog', 'an I sent it mark counts');
  assert.ok(N.actionItems(rows, { today: '2026-12-17' }).every((x) => x.priority === 'urgent'), 'with nothing known about later messages, nothing changes');
});

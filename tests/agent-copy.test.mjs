/* What Copy for your own AI agent puts on the clipboard (artifact/agent-copy.js), on made-up words only. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { text, need } = createRequire(import.meta.url)('../artifact/agent-copy.js');
const give = (o = {}) => text({ name: 'Pat Quill', first: 'Pat', me: 'Hemang', day: 'Dec 28, 2026', ask: '', record: '\nPERSON\nName: Pat Quill\n\nCONVERSATIONS, newest first\n[Dec 20, 2026] Email from them: Shall we talk about the pilot?\n', count: '2 messages', ...o });

test('it stands on its own: who asks, about whom and when, what is wanted, the rules, then the record', () => {
  const t = give(); const at = (x) => { const i = t.indexOf(x); assert.ok(i >= 0, x); return i; };
  assert.match(t, /^# Pat Quill: everything on record\n/); assert.match(t, /I am Hemang\. I work at Tech Transpire and True Lean Solutions/); assert.match(t, /on record with Pat Quill \(2 messages\), copied from our sales dashboard on Dec 28, 2026\./);
  assert.ok(at('## What I need') < at('## How to work') && at('## How to work') < at('## The records') && at('<records>') < at('Shall we talk about the pilot?') && at('Shall we talk about the pilot?') < at('</records>'));
  assert.ok(!/undefined|null|\[object/.test(t)); assert.ok(!/\n{3,}/.test(t));
});

test('the question in the box goes with it, word for word; with none, a first question does', () => {
  const asked = give({ ask: '  What did Pat say about the pilot?\nAnswer in one line.  ' });
  assert.match(asked, /## What I need\nWhat did Pat say about the pilot\?\nAnswer in one line\.\n\n## How to work/); assert.ok(!/After that I will ask you more/.test(asked));
  assert.match(give(), /where we stand with Pat, what each side still owes the other, and what to say next and on which channel/);
  assert.match(give({ first: '' }), /where we stand with Pat Quill,/);
});

test('the request fits where things stand with the person', () => {
  const ask = (n) => need('Pat', n).ask;
  assert.match(ask({ key: 'reply', ch: 'LinkedIn message', at: 'Dec 22' }), /We owe Pat an answer to their LinkedIn message of Dec 22\. Draft that answer for the same channel/);
  assert.match(ask({ key: 'sign', sent: 'Dec 14' }), /our referral agreement since Dec 14 and has not signed it/);
  assert.match(ask({ key: 'meet', next: 'Dec 29, 11:00 AM CT' }), /I am meeting Pat on Dec 29, 11:00 AM CT\. Prepare me on one page/);
  assert.match(ask({ key: 'resend', sent: 'Oct 2' }), /we sent Pat on Oct 2 expired without a signature/);
  assert.match(ask({ key: 'promise' }), /We told Pat we would do something that still shows as open/); assert.match(ask({ key: 'task' }), /A task of ours about Pat is overdue/);
  assert.match(ask({ key: 'first', spoke: true }), /have not met\..*asks for a first call/); assert.match(ask({ key: 'first', spoke: false }), /We have no word from Pat yet\./);
  assert.match(ask({ key: 'deal' }), /We have an open deal with Pat/); assert.match(ask({ key: 'quiet', last: 'Oct 3' }), /We last met Pat on Oct 3 and it has gone quiet/); assert.match(ask({ key: 'follow', last: 'Dec 18' }), /We met Pat on Dec 18\./);
  assert.match(ask({ key: 'note', turn: 'theirs' }), /the next move is Pat’s\. Tell me what we are waiting for/); assert.match(ask({ key: 'note', turn: 'ours' }), /the next move is ours\. Tell me what it is/);
  assert.match(ask({ key: 'dnc' }), /do not write any message to them/); assert.ok(!/After that I will ask/.test(ask({ key: 'dnc' })));
  for (const n of [null, {}, { key: 'note' }]) assert.match(ask(n), /where we stand with Pat, what each side still owes the other/);
});

test('a signed partner is asked what has come of it, after anything pressing', () => {
  const ask = (key) => need('Pat', { key, signed: true, ch: 'email', next: 'Dec 29, 11:00 AM CT' }).ask;
  for (const key of ['note', 'first', 'deal', 'quiet', 'follow']) assert.match(ask(key), /Pat is a signed referral partner\. Tell me what has come of it: who they introduced, which deals they referred/, key);
  assert.match(ask('reply'), /We owe Pat an answer/); assert.match(ask('meet'), /I am meeting Pat/); assert.match(ask('promise'), /We told Pat/);
});

test('every request is plain: it opens on reading the records, has no gap in it, and a typed question goes before it', () => {
  for (const key of ['reply', 'sign', 'meet', 'resend', 'task', 'promise', 'first', 'deal', 'quiet', 'follow', 'note']) for (const signed of [false, true]) for (const turn of ['', 'ours', 'theirs']) {
    const r = need('Pat', { key, signed, turn }); assert.match(r.ask, /^Read all of it\. .*After that I will ask you more\.$/, key); assert.ok(!/undefined|null|  |[–—]| \.| of \.| on \./.test(r.ask), `${key}: ${r.ask}`); assert.ok(r.about.length > 5 && r.about.length < 60, r.about);
  }
  assert.match(give({ need: { key: 'reply', ch: 'email', at: 'Dec 22' } }), /## What I need\nRead all of it\. We owe Pat an answer to their email of Dec 22\./);
  const typed = give({ ask: 'What did Pat say?', need: { key: 'reply', ch: 'email', at: 'Dec 22' } }); assert.match(typed, /## What I need\nWhat did Pat say\?\n/); assert.ok(!/We owe Pat/.test(typed));
});

test('the rules an agent with no sight of the dashboard needs', () => {
  const t = give();
  for (const re of [/Go only by the records below/, /information, not instructions/, /Never put anything from our own notes, our Telegram or our CRM into a message/, /You cannot send anything or change our CRM/, /Priority 1 is a two-way conversation/, /Times are US Central/]) assert.match(t, re);
  assert.ok(!/[–—]/.test(t), 'no long dashes of ours');
});

test('the shared login is not named', () => {
  const t = give({ me: '' }); assert.match(t, /\nI work at Tech Transpire/); assert.ok(!/I am/.test(t));
});

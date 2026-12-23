/* What still waits for approval in the bot (scripts/cos_feed.mjs, buildPending). The script runs against the bot's
   database when it is loaded, so the rule is read out of the file and run on its own, on made-up people. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../scripts/cos_feed.mjs', import.meta.url), 'utf8');
const between = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a > 0 && b > a, `${from} is where this test expects it`); return src.slice(a, b); };
const line = (start) => { const l = src.split('\n').find((x) => x.startsWith(start)); assert.ok(l, start); return l; };
const { buildPending, checkPendingRows } = new Function(`${line('const clean =')}\n${line('const jparse =')}\n${line('const CT_DAY =')}
${between('const PN_MONTHS', '/* ---------- non_zoho_people')}\nreturn { buildPending, checkPendingRows };`)();

const contact = (id, description, created_at = '2026-12-22T21:10:00.000Z', data = {}) => ({ id, created_at,
  payload_json: JSON.stringify({ v: 1, module: 'Contacts', data: { First_Name: 'Ada', Last_Name: 'Quillfeather', Lead_Source: 'LinkedIn', LinkedIn: 'https://www.linkedin.com/in/ada-example', Description: description, ...data } }) });
const said = (when, text, owner = 'Mack') => `In ${owner}'s LinkedIn messages. Last message ${when}: ${text}`;
const only = (r) => { const b = buildPending([r]); assert.equal(b.rows.length, 1, b.note); assert.equal(checkPendingRows(b.rows), ''); return b.rows[0]; };

test('a new contact becomes a one-message note, dated and signed by whoever wrote', () => {
  const theirs = only(contact('A1', said('3:05 PM', 'Ada: Could we talk on Tuesday?')));
  assert.deepEqual(theirs, { id: 'pending:A1', Created_Time: '2026-12-22T21:10:00.000Z', Pending: true, Note_Title: 'Conversation note: Ada Quillfeather',
    Note_Content: 'Dec 22, 2026: Exact messages:\nAda Quillfeather (Dec 22, 3:05 PM): "Could we talk on Tuesday?"\nLogged from Mack\'s LinkedIn messages.', Parent_Id: null, Pending_New: true });
  const ours = only(contact('A2', said('Dec 20', 'You: Happy to share the deck', 'Shruti')));
  /* a name pasted with a mark nobody sees is the same name, and does not stop the list */
  const marked = only(contact('A3', said('Dec 20', 'Ada\u200b: Hello'), undefined, { First_Name: 'Ada\u200b' }));
  assert.deepEqual([marked.Note_Title, marked.Note_Content.split('\n')[1]], ['Conversation note: Ada Quillfeather', 'Ada Quillfeather (Dec 20): "Hello"']);
  assert.match(ours.Note_Content, /^Dec 20, 2026: Exact messages:\nShruti \(Dec 20\): "Happy to share the deck"\nLogged from Shruti's LinkedIn messages\.$/);
});

test('the day is the Central-time day the bot read it; a day with no year is never in the future', () => {
  /* 2:30 AM UTC on Dec 23 is the evening of Dec 22 in Central time */
  assert.match(only(contact('B1', said('8:12 PM', 'Ada: Thanks'), '2026-12-23T02:30:00.000Z')).Note_Content, /^Dec 22, 2026:/);
  assert.match(only(contact('B2', said('Dec 30', 'Ada: Happy new year'), '2027-01-04T15:00:00.000Z')).Note_Content, /^Dec 30, 2026:/);
  assert.match(only(contact('B3', said('Mar 3, 2025', 'Ada: Hello'))).Note_Content, /^Mar 3, 2025:/);
  for (const bad of ['Feb 31', 'Xyz 4']) assert.deepEqual(buildPending([contact('B4', said(bad, 'Ada: Hello'))]).rows, [], bad);
});

test('a conversation note keeps its words and its contact', () => {
  const r = { id: 'N1', created_at: '2026-12-22T09:00:00.000Z', payload_json: JSON.stringify({ module: 'Notes', data: { Note_Title: 'Conversation note: Ada Quillfeather', Note_Content: 'Dec 21, 2026: We met.\nNext: We owe Ada a quote.', Parent_Id: { id: '6000000000000000001', module: { api_name: 'Contacts' } }, se_module: 'Contacts' } }) };
  assert.deepEqual(only(r), { id: 'pending:N1', Created_Time: '2026-12-22T09:00:00.000Z', Pending: true, Note_Title: 'Conversation note: Ada Quillfeather', Note_Content: 'Dec 21, 2026: We met.\nNext: We owe Ada a quote.', Parent_Id: { id: '6000000000000000001', name: 'Ada Quillfeather' }, Pending_New: false });
});

test('no link, address or number leaves, and a date stays a date', () => {
  const t = only(contact('C1', said('Dec 21', 'Ada: See https://example.test/a?b=1 or www.example.test, mail ada@desk.example or ring +1 (469) 555\u20110100 by 2026-12-24; it is 1,500,000 or 200.00 300.00 a month'))).Note_Content;
  assert.match(t, /See \[link\] or \[link\] mail \[email\] or ring \[number\] by 2026-12-24; it is 1,500,000 or 200\.00 300\.00 a month"/);
  assert.equal(checkPendingRows([{ id: 'pending:x', Note_Title: 'Conversation note: A', Note_Content: 'mail ada@desk.example', Parent_Id: { id: '1', name: 'A' }, Created_Time: '2026-12-22T09:00:00Z', Pending: true, Pending_New: false }]), 'cos_pending: a row still holds a link, an address or a number');
});

test('anything in another shape is left out and counted, never guessed', () => {
  const b = buildPending([
    contact('D1', 'Met at a conference'), contact('D2', said('3:05 PM', 'no sender here')), { id: 'D3', created_at: '2026-12-22T09:00:00Z', payload_json: 'not json' }, contact('D7', said('3:05 PM', 'Ada: Yes'), 'soon'),
    { id: 'D4', created_at: '2026-12-22T09:00:00Z', payload_json: JSON.stringify({ module: 'Tasks', data: { Subject: 'x' } }) },
    { id: 'D5', created_at: '2026-12-22T09:00:00Z', payload_json: JSON.stringify({ module: 'Notes', data: { Note_Title: 'LinkedIn DM: x', Note_Content: 'y', Parent_Id: { id: '6000000000000000001' } } }) },
    contact('D6', said('3:05 PM', 'Ada: Yes, let us do it')),
  ]);
  assert.deepEqual(b.rows.map((r) => r.id), ['pending:D6']);
  assert.equal(b.note, '1 waiting for approval (1 new contacts; left out: no message in the inbox shape 2, neither a note nor a contact 2, no time 1, not a conversation note 1)');
  assert.match(checkPendingRows([{ ...b.rows[0], phone: '1' }]), /unexpected field phone/);
});

test('the page reads such a row as a message from the right side, awaiting approval', () => {
  const ctx = { window: {}, module: { exports: {} } }; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../artifact/notes-engine.js', import.meta.url), 'utf8'), ctx);
  const E = ctx.module.exports.parseNote ? ctx.module.exports : ctx.window.CC_NOTES;
  const flat = (r) => ({ ...r, Parent_Id: r.Parent_Id && r.Parent_Id.name, Parent_Id_id: r.Parent_Id && r.Parent_Id.id });
  const n = E.parseNote(flat(only(contact('E1', said('Dec 20', 'You: Happy to share the deck', 'Shruti')))));
  assert.deepEqual([n.exact, n.on, n.messages.length, n.messages[0].ours, n.messages[0].text, n.channel], [true, '2026-12-20', 1, true, 'Happy to share the deck', 'linkedin']);
  assert.equal(E.parseNote(flat(only(contact('E2', said('3:05 PM', 'Ada: Could we talk?'))))).messages[0].ours, false);
});

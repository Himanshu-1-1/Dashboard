import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* scripts/cos_feed.mjs runs against the bot's database when it is loaded, so the rule for where a meeting is gets read
   out of the file and run on its own: the text from ONLINE_WORDS to the end of meetingPlace. */
const src = readFileSync(new URL('../scripts/cos_feed.mjs', import.meta.url), 'utf8');
const a = src.indexOf('const ONLINE_WORDS');
const b = src.indexOf('/* ---------- b2b_coverage');
assert.ok(a > 0 && b > a, 'the place rule is where this test expects it');
const meetingPlace = new Function(`${src.slice(a, b)}\nreturn meetingPlace;`)();
const TEAMS = 'https://teams.microsoft.com/l/meetup-join/abc';

test('in person wins: the subject or a real location beats the Teams link every invite carries', () => {
  assert.deepEqual(meetingPlace([{ join_url: TEAMS, is_online: 1, location: 'Microsoft Teams Meeting', subject: 'In Person meeting with a partner and our team' }]), { mode: 'in_person', place: null });
  assert.deepEqual(meetingPlace([{ join_url: TEAMS, is_online: 1, location: 'Partner office, Plano; Microsoft Teams Meeting', subject: 'Quarterly review' }]), { mode: 'in_person', place: 'Partner office, Plano' });
  assert.deepEqual(meetingPlace([{ join_url: null, is_online: 0, location: 'Cafe on Main', subject: 'Coffee' }]), { mode: 'in_person', place: 'Cafe on Main' });
  /* one copy in a second mailbox carries the place */
  assert.equal(meetingPlace([{ join_url: TEAMS, location: 'Microsoft Teams Meeting', subject: 'Review' }, { join_url: TEAMS, location: 'Client HQ', subject: 'Review' }]).mode, 'in_person');
});

test('online and unknown stay what they were', () => {
  assert.deepEqual(meetingPlace([{ join_url: TEAMS, is_online: 1, location: 'Microsoft Teams Meeting', subject: 'Intro call' }]), { mode: 'online', place: null });
  assert.deepEqual(meetingPlace([{ join_url: null, is_online: 0, location: 'https://zoom.us/j/123', subject: 'Sync' }]), { mode: 'online', place: null });
  assert.deepEqual(meetingPlace([{ join_url: null, is_online: 0, location: '', subject: 'Sync' }]), { mode: null, place: null });
  for (const filler of ['TBD', 'Call', 'Phone', 'Teams', 'N/A', '+1 469 555 0100', 'Zoom']) {
    assert.notEqual(meetingPlace([{ join_url: TEAMS, location: filler, subject: 'Sync' }]).mode, 'in_person', `${filler} is not a place`);
  }
  assert.equal(meetingPlace([{ join_url: TEAMS, location: 'Microsoft Teams Meeting', subject: 'Not in person this time' }]).mode, 'online');
  /* a location that says someone will ring is a call: online with a join link, not known without one */
  for (const ring of ['I will call you', 'Call me on my cell', 'Phone call on your drive back', 'WhatsApp']) {
    assert.equal(meetingPlace([{ join_url: null, is_online: 0, location: ring, subject: 'Catch up' }]).mode === 'in_person', false, `${ring} is not a place`);
    assert.equal(meetingPlace([{ join_url: TEAMS, is_online: 1, location: ring, subject: 'Catch up' }]).mode, 'online');
  }
  assert.deepEqual(meetingPlace([{ join_url: null, is_online: 0, location: 'I will call you', subject: 'Catch up' }]), { mode: null, place: null });
  assert.equal(meetingPlace([{ join_url: TEAMS, location: 'Microsoft Teams Meeting', subject: 'In person or Teams, your choice' }]).mode, 'online', 'a subject that also names a call app decides nothing');
  /* the place never carries a link, an address or a number */
  assert.equal(meetingPlace([{ location: 'Suite 400, see https://maps.example/x or mail front@desk.test', subject: 'Visit' }]).place, 'Suite 400, see or mail');
});

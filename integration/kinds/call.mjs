// What every recorded call goes through, whichever app recorded it (integration/kinds.mjs): how long it ran, who from outside
// was on it, and whether anybody came.
//
// Dec 16, 2026 Sales Engine call: a partner whose meeting had moved still showed as met, because the old invite was never
// cancelled and the recorder sat in the empty call for ten minutes. A recording counts as a held call by its length alone, so
// the transcript is read: when every line that names its speaker names the same one, that speaker is not the guest, and the
// call is under SOLO_MAX_MIN minutes, only our side was there. Not judged: a transcript with no speaker labels, and a long
// one-voice recording (a call recorded in the room).
import { str } from '../common.mjs';
import { OUR_REL, emailsOf, normName, showName } from '../match.mjs';
import { MAX_GUESTS, saysInternal } from './meeting.mjs';

/* a recording shorter than this is a call that never started, not evidence of a meeting */
export const CALL_MIN_HELD = 5;
export const SOLO_MAX_MIN = 15;
const SPEAKER_RE = /^(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–]\s*\d{1,2}:\d{2}(?::\d{2})?)?[\])]?\s*[-–]?\s*)?([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’ -]{0,38}?)\s*(?:[[(]\d{1,2}:\d{2}(?::\d{2})?[\])])?\s*:\s+(\S.*)$/;
export function speakersOf(text) {
  const lines = str(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const speakers = new Set(); let labeled = 0;
  for (const l of lines) {
    const m = SPEAKER_RE.exec(l);
    if (m && m[1].trim().split(/\s+/).length <= 4) { labeled += 1; speakers.add(normName(m[1])); }
  }
  return { lines: lines.length, labeled, speakers: [...speakers].filter(Boolean) };
}
export const callMinutes = (it) => {
  const a = Date.parse(it.at); const b = Date.parse(it.end);
  if (Number.isFinite(a) && Number.isFinite(b) && b > a && b - a < 6 * 3600e3) return Math.round((b - a) / 60000);
  const words = str(it.text).split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.round(words / 140)) : null;
};
/* The people from outside on one recorded call, and whether the transcript has one voice on it that is not theirs. */
export const guestsOf = (it, person) => [...new Set((Array.isArray(it.p) ? it.p : []).map((x) => x[0]).filter((pid) => person.has(pid) && !OUR_REL.has(person.get(pid).rel)))];
const oneVoiceOf = (it, guests, person) => {
  const sp = speakersOf(it.text);
  /* the guest's own name on the one label means they were there and our side was not: not this case */
  const guestWords = new Set(guests.flatMap((pid) => normName(showName(person.get(pid))).split(' ')).filter((w) => w.length >= 3));
  return sp.labeled >= 1 && sp.labeled / sp.lines >= 0.5 && sp.speakers.length === 1 && !sp.speakers[0].split(' ').some((w) => guestWords.has(w));
};
/* The bot's own summary of a recording says so plainly when nobody came: "he was a no-show", "never joined this meeting",
   "did not happen as planned", "Internal call: ...". Dec 23, 2026: two such calls ran half an hour, with our own people
   talking on the open line, so the one-voice rule passed them and a suggested message thanked a partner for joining. The
   summary is believed only when none of the voices named on the recording is the guest's, and an internal meeting that a
   guest was simply invited to (its title says so) is not this case. */
const NO_SHOW_RE = /\b(did ?n[o'’]?t (join|show|attend)|no[- ]show|was absent|were absent|never joined|could not join|couldn['’]t join|didn['’]t make it)\b/i;
const EMPTY_RE = /\b(?:did not|didn['’]t) (?:happen|take place)\b|^\s*(?:(?:this|it) was )?(?:an? )?internal (?:call|chat|prep|session|discussion|working session)\b/i;
const saidEmpty = (it, guests, person) => {
  const sum = str(it.sum); if (!sum) return false;
  if (!NO_SHOW_RE.test(sum) && !(EMPTY_RE.test(sum) && !saysInternal(it.title))) return false;
  const guestWords = new Set(guests.flatMap((pid) => normName(showName(person.get(pid))).split(' ')).filter((w) => w.length >= 3));
  return !speakersOf(it.text).speakers.some((s) => s.split(' ').some((w) => guestWords.has(w)));
};

const EXCLUDED = ['asinpa.com'];
/* someone who belongs to an excluded company: every address the bot holds for them is at that domain */
export const isExcluded = (p) => { const e = emailsOf(p); return e.length > 0 && e.every((a) => EXCLUDED.some((d) => a.endsWith('@' + d))); };

/* Whether somebody is one of the voices named on a recording: a word of their name of three letters or more is enough. */
export const heardOn = (voices, name) => { const own = new Set(normName(name).split(' ').filter((w) => w.length >= 3)); return voices.some((v) => v.split(' ').some((w) => own.has(w))); };

/* One recording read once: { guests, mins, voices, empty, solo, held }.
     solo   only our side is on it, by its one voice or by what the summary says;
     held   five minutes or more with one to six people from outside, somebody came, and nobody from an excluded company. */
export function readCall(it, person) {
  const guests = guestsOf(it, person); const mins = callMinutes(it); const voices = guests.length ? speakersOf(it.text).speakers : [];
  if (!guests.length) return { guests, mins, voices, empty: false, solo: false, held: false };
  const said = saidEmpty(it, guests, person); const oneVoice = (mins || 0) < SOLO_MAX_MIN && oneVoiceOf(it, guests, person);
  const out = (Array.isArray(it.p) ? it.p : []).some((x) => person.has(x[0]) && isExcluded(person.get(x[0])));
  return { guests, mins, voices, empty: said || oneVoice, solo: said || (oneVoice && mins > 0), held: !said && !oneVoice && !out && guests.length <= MAX_GUESTS && mins != null && mins >= CALL_MIN_HELD };
}

/* Marks: small decisions the team makes on the dashboard that Zoho has no field for, shared by everyone who opens it.

   Kinds (the first three: Hemang, Dec 9, 2026, from that day's Sales Engine call):
     meeting_void    ref "<Zoho contact id>|<Central-time day>": a meeting on a calendar that day did not take place
                     (the partner did not join, or it was moved and the old entry stayed), so it must not count;
     meeting_held    same ref: the page's own reading of that day's notes says the meeting was missed, and a person
                     says it did happen. One day holds one or the other, never both;
     noacct_dismiss  ref "<Zoho contact id>": leave this person off the "no Account" list;
     sent            ref "<Zoho contact id>|<Central-time day>" (Hemang, Dec 10, 2026): a teammate says they wrote to
                     this person that day on a channel the dashboard does not read, or has not read yet. The mark
                     holds who, the day and the channel (one of CHANNELS), never what was said, and it can be set
                     only for the last SENT_BACK days. It is never written to Zoho: Zoho's record of a conversation
                     comes from the source itself, through the bot.
     missed_skip     ref "<kind>:<who>:<what>" (Hemang, Dec 10, 2026): a teammate says one Possibly missed flag is not
                     needed. It hides that one flag for everyone for good: that question, that meeting or that
                     promise, never the person, so anything else they say or ask is flagged afresh.
     nz_dismiss      ref "<the bot's 16-hex key>" (Hemang, Dec 22, 2026): leave this person off People we talk with
                     who are not in Zoho for everyone; their messages still count as follow-ups. Restorable.

     prio_ok         ref "<Zoho contact id>|<Central-time day>|<Priority>" (Hemang, Dec 28, 2026): a teammate says this
                     person's Priority is right as it is, knowing what had happened up to that day. It takes them off In the
                     wrong Priority (artifact/priocheck.js) until something newer happens or their Priority changes. It never
                     changes the Priority: that is Zoho's, and has its own confirmed button.

     wish_sent       ref "<Zoho contact id>|<occasion>-<year>" (Hemang, Dec 24, 2026): a teammate sent this person the wish
                     for that occasion (artifact/wishes.js names them), so nobody sends a second one. The mark holds who,
                     when and, when it is known, the channel; never the words. It is no follow-up and no answer: it moves
                     no count and closes nothing that is owed;
     wish_on         ref "<Zoho contact id>|<occasion>": a teammate says this person keeps that occasion, so they are on its
                     list every year; wish_off, same ref: leave them out of it. One or the other, never both.

   Rules: a named login allowed to change Zoho may set or clear any mark. A login with "Marks things done" (Hemang, Dec 27,
   2026: whoever works the messages could not tick one off) may set and clear the kinds that take
   something off a list (`light` below) and no other: never one that changes a count of meetings or an Account list. The
   shared login, a look-only login and the deploy check set none; everyone signed in reads them. A mark is one row, so setting it twice changes nothing; every
   set and clear is logged with who and when. Nothing here touches Zoho, and nothing is deleted from the log. Stored:
   record ids, days and names of teammates; the optional note is cut to 160 characters with addresses and phone
   numbers removed. */

const str = (v) => (v == null ? '' : String(v));
const TZ = 'America/Chicago';
const ZID = '[0-9]{6,24}';
const DAY = '\\d{4}-\\d{2}-\\d{2}';
const KINDS = {
  meeting_void: { re: new RegExp(`^(${ZID})\\|(${DAY})$`), day: true, other: 'meeting_held' },
  meeting_held: { re: new RegExp(`^(${ZID})\\|(${DAY})$`), day: true, other: 'meeting_void' },
  noacct_dismiss: { re: new RegExp(`^(${ZID})$`) },
  sent: { re: new RegExp(`^(${ZID})\\|(${DAY})$`), day: true, back: 7, channel: true, light: true },
  missed_skip: { re: /^(reply|met|intro|promise|later|quiet|ask|said):[A-Za-z0-9:_-]{3,90}$/, light: true },
  nz_dismiss: { re: /^[0-9a-f]{16}$/ },
  prio_ok: { re: new RegExp(`^(${ZID})\\|(${DAY})\\|(?:1|3|5|9)$`), day: true },
  wish_sent: { re: new RegExp(`^(${ZID})\\|([a-z][a-z0-9_]{2,19})-20\\d{2}$`), channel: 'maybe', wish: true, light: true },
  wish_on: { re: new RegExp(`^(${ZID})\\|([a-z][a-z0-9_]{2,19})$`), other: 'wish_off', wish: true, light: true },
  wish_off: { re: new RegExp(`^(${ZID})\\|([a-z][a-z0-9_]{2,19})$`), other: 'wish_on', wish: true, light: true },
};
/* The kinds a login with "Marks things done" may set and clear. */
export const LIGHT = Object.keys(KINDS).filter((k) => KINDS[k].light);
export const CHANNELS = ['LinkedIn', 'Email', 'WhatsApp', 'Call', 'Text', 'In person', 'Other'];
export const SENT_BACK = KINDS.sent.back;
/* Sent marks are read for this many days; the meeting and no-Account marks are read for as long as they stand. */
const SENT_KEEP_DAYS = 120;
const PER_DAY = 300;
const LIST_MAX = 5000;
/* Wishes go out by the hundred in a few days, so they have a limit and a list of their own and never crowd the other marks
   out. A sent one is read for this many days: longer than any occasion is offered. */
const WISH_PER_DAY = 2000;
const WISH_KEEP_DAYS = 60;
const WISH_LIST_MAX = 8000;

export class MarkRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const ctDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const realDay = (s) => { const d = new Date(s + 'T12:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const cleanNote = (v) => str(v).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ').replace(/\+?\d[\d\s().-]{8,}\d/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) || null;

const check = (body, now) => {
  const kind = str(body && body.kind);
  const ref = str(body && body.ref);
  const spec = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
  if (!spec) throw new MarkRefused(400, 'bad', 'That is not something the dashboard can mark.');
  const m = spec.re.exec(ref);
  if (!m) throw new MarkRefused(400, 'bad', 'The mark is not tied to a record.');
  if (spec.day && (!realDay(m[2]) || m[2] > ctDay(now))) throw new MarkRefused(400, 'bad', 'Only a day that has come can be marked.');
  if (spec.back && m[2] < ctDay(new Date(now.getTime() - spec.back * 86400000))) throw new MarkRefused(400, 'bad', `That day is more than ${spec.back} days back, which is too far to mark now.`);
  return { kind, ref, spec };
};
const channelOf = (v) => {
  const want = str(v).trim().toLowerCase();
  const hit = CHANNELS.find((c) => c.toLowerCase() === want);
  if (!hit) throw new MarkRefused(400, 'bad', 'Say how it was sent: ' + CHANNELS.join(', ') + '.');
  return hit;
};
/* `may`: true for any kind, or the list of kinds this login may mark */
const allowed = (may, kind) => {
  if (may === true || (Array.isArray(may) && may.includes(kind))) return;
  throw new MarkRefused(403, 'forbidden', Array.isArray(may) && may.length ? 'This login can mark messages and wishes as sent, and not this. Ask someone who can change Zoho.' : 'This login can look, and cannot mark anything.');
};

export async function listMarks(env) {
  const from = ctDay(new Date(Date.now() - SENT_KEEP_DAYS * 86400000));
  const [rows, wishes] = await Promise.all([
    env.DB.prepare("SELECT kind, ref, by, at, note FROM marks WHERE substr(kind, 1, 5) <> 'wish_' AND (kind <> 'sent' OR substr(ref, instr(ref, '|') + 1) >= ?2) ORDER BY at DESC LIMIT ?1").bind(LIST_MAX, from).all(),
    env.DB.prepare("SELECT kind, ref, by, at, note FROM marks WHERE substr(kind, 1, 5) = 'wish_' AND (kind <> 'wish_sent' OR at >= ?2) ORDER BY at DESC LIMIT ?1").bind(WISH_LIST_MAX, new Date(Date.now() - WISH_KEEP_DAYS * 86400000).toISOString()).all(),
  ]);
  return [...(rows.results || []), ...(wishes.results || [])].map((r) => ({ kind: r.kind, ref: r.ref, by: r.by, at: r.at, note: r.note || null }));
}

export async function setMark(env, now, who, may, body) {
  allowed(may, str(body && body.kind));
  const { kind, ref, spec } = check(body, now);
  const note = spec.channel === 'maybe' ? (str(body.note).trim() ? channelOf(body.note) : null) : spec.channel ? channelOf(body.note) : cleanNote(body.note);
  const at = now.toISOString();
  const had = await env.DB.prepare('SELECT by, at, note FROM marks WHERE kind = ?1 AND ref = ?2').bind(kind, ref).first();
  if (had) return { ok: true, repeated: true, mark: { kind, ref, by: had.by, at: had.at, note: had.note || null } };
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM mark_log WHERE by = ?1 AND substr(at, 1, 10) = ?2 AND (substr(kind, 1, 5) = 'wish_') = ?3").bind(who.name, at.slice(0, 10), spec.wish ? 1 : 0).first();
  if (today && Number(today.n) >= (spec.wish ? WISH_PER_DAY : PER_DAY)) throw new MarkRefused(429, 'limit', 'That is a lot of marks for one day. Try again tomorrow, or ask Hemang.');
  const batch = [
    env.DB.prepare('INSERT INTO marks (kind, ref, by, at, note) VALUES (?1, ?2, ?3, ?4, ?5)').bind(kind, ref, who.name, at, note),
    env.DB.prepare("INSERT INTO mark_log (kind, ref, by, at, what, note) VALUES (?1, ?2, ?3, ?4, 'set', ?5)").bind(kind, ref, who.name, at, note),
  ];
  /* A day is either "did not happen" or "did happen", and a person is on an occasion's list or left out of it: setting one
     takes the other away. */
  if (spec.other) {
    const was = await env.DB.prepare('SELECT 1 AS one FROM marks WHERE kind = ?1 AND ref = ?2').bind(spec.other, ref).first();
    if (was) batch.unshift(
      env.DB.prepare('DELETE FROM marks WHERE kind = ?1 AND ref = ?2').bind(spec.other, ref),
      env.DB.prepare("INSERT INTO mark_log (kind, ref, by, at, what, note) VALUES (?1, ?2, ?3, ?4, 'clear', NULL)").bind(spec.other, ref, who.name, at),
    );
  }
  await env.DB.batch(batch);
  return { ok: true, mark: { kind, ref, by: who.name, at, note } };
}

export async function clearMark(env, now, who, may, body) {
  allowed(may, str(body && body.kind));
  const { kind, ref } = check(body, now);
  const had = await env.DB.prepare('SELECT 1 AS one FROM marks WHERE kind = ?1 AND ref = ?2').bind(kind, ref).first();
  if (!had) return { ok: true, repeated: true, kind, ref };
  await env.DB.batch([
    env.DB.prepare('DELETE FROM marks WHERE kind = ?1 AND ref = ?2').bind(kind, ref),
    env.DB.prepare("INSERT INTO mark_log (kind, ref, by, at, what, note) VALUES (?1, ?2, ?3, ?4, 'clear', NULL)").bind(kind, ref, who.name, now.toISOString()),
  ]);
  return { ok: true, kind, ref };
}

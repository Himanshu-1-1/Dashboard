// Who gets one of today's suggested messages, and in what order (Hemang, Dec 24, 2026: "Up to 200 but they shouldn't be
// repeated and the messages should be drafted based on priority"). Pure rules, no network and no files, read by the daily
// drafts job (scripts/fn_drafts.mjs) and tested in tests/draft-order.test.mjs.
//
// Until then the job wrote for everyone with a conversation on record, most recent first: about 1,100 people, most of whom
// nobody was about to write to, and on Dec 23 the account ran out of credit partway through. Now a run writes at most
// SET.aDay messages, to people somebody is due to write to:
//   1. reply     a message of theirs that waits on an answer from us, newest first;
//   2. meeting   a meeting with them in the next week, or one just held with nothing sent since, the nearest first;
//   3. promise   something our side said it would do, still open;
//   4. due       the follow-up lists, by Priority (1 and clients, then 99, 3, 5, none) and by the score those lists use.
// Everyone else keeps the message they have, and a teammate can have one written on the spot from the dashboard: someone we
// wrote to in the last week, someone who asked us to wait or turned us down, and someone no channel reaches yet.
//
// Whether a reply is owed, the score and who is held or resting come from artifact/follow-rank.js, the same rules the
// dashboard's lists use, so the people at the top of those lists are the people a message is written for.
import { createRequire } from 'node:module';
import { ctDay } from '../integration/common.mjs';

const F = createRequire(import.meta.url)('../artifact/follow-rank.js');
const DAY = 864e5; const H = 36e5;
const str = (v) => (v == null ? '' : String(v));

export const SET = {
  aDay: 200, /* messages a run */
  soon: 7, /* a meeting this close */
  after: 10, /* a meeting this recent, with nothing from us since */
  rest: 7, /* we wrote this recently and nothing came back that asks for anything */
  promise: 30, /* something we said we would do, this recent */
};
export const TURNS = ['reply', 'meeting', 'promise', 'due'];
export const SAID = { reply: 'a reply we owe', meeting: 'a meeting this week or just held', promise: 'something we said we would do', due: 'due a follow-up' };

/* Every message on record, in the shape the dashboard's own reading takes. `h` is the job's history: { at, ch, who: 'us' |
   'them' | ..., text, exact, mark }. A message known only by its day keeps the order it was written down in. */
export function talkOf(p) {
  const h = (p.h || []).filter((x) => x && (x.who === 'us' || x.who === 'them')).map((x) => ({ x, t: Date.parse(x.at) })).filter((r) => Number.isFinite(r.t));
  const ch = (c) => (c === 'Chat screenshot' ? 'Chat' : c === 'Conversation note' ? 'LinkedIn' : str(c));
  const dayed = (r) => r.x.exact === false && !r.x.mark;
  const ours = []; const theirs = [];
  for (const r of h) {
    const e = { t: r.t, ch: ch(r.x.ch), by: str(r.x.mate) };
    if (dayed(r)) {
      e.day = ctDay(r.t);
      const other = h.filter((o) => o !== r && dayed(o) && o.x.who !== r.x.who && ctDay(o.t) === e.day);
      if (r.x.who === 'us') { e.before = other.some((o) => o.t > r.t); e.after = !e.before && other.some((o) => o.t < r.t); }
    }
    if (r.x.mark) e.mark = true;
    if (r.x.who === 'us') ours.push(e); else theirs.push({ ...e, text: str(r.x.body || r.x.text) });
  }
  /* a LinkedIn conversation known from the review of an export: whether its last message wants an answer, and its dates */
  for (const r of p.reviews || []) {
    const inT = F.ms(r.last_in); const outT = F.ms(r.last_out); const only = (v) => (/^\d{4}-\d\d-\d\d$/.test(str(v)) ? { day: str(v) } : {});
    if (Number.isFinite(outT)) ours.push({ t: outT, ch: 'LinkedIn', by: str(r.by), ...only(r.last_out) });
    if (Number.isFinite(inT)) theirs.push({ t: inT, ch: 'LinkedIn', text: '', ...only(r.last_in), ...(r.status && r.status !== 'none' ? { need: r.need === true, upto: Math.min(inT + 36 * H, Number.isFinite(F.ms(r.as_of)) ? F.ms(r.as_of) + DAY : Infinity) } : {}) });
  }
  return { theirs, ours, settled: (p.held || []).map((t) => ({ t })), booked: { next: p.next, invited: NaN }, closed: p.closed || [] };
}

const newest = (list) => list.reduce((a, e) => Math.max(a, e.t), 0) || null;
/* The follow-up lists by Priority: clients we have work with stand beside Priority 1, and someone in no campaign after
   the campaign people of the same Priority. */
export function groupOf(p) {
  const by = { 1: 0, 99: 1, 3: 2, 5: 3 };
  const g = p.client ? 0 : (str(p.priority) in by ? by[str(p.priority)] : 4);
  return g + (p.core || p.client ? 0 : 0.5);
}

/* `p`: { h, reviews, held: [times of meetings and calls held], next (a meeting ahead), closed, promised (time of the newest
   open promise of ours with nothing from us since), priority, core, client, reachable, mood, waitUntil, waitAt, liStatus,
   biz, had }.
   Returns { k: one of TURNS or null, at, group, score, why, reply }: `why` says what keeps someone off today's list, `reply`
   is their message that waits on us ({ t, ch }), when one does. */
export function turnOf(p, now) {
  const talk = talkOf(p); const reply = F.waitingOn(talk, now);
  const lastOurs = newest(talk.ours); const lastTheirs = newest(talk.theirs); const lastMet = (p.held || []).filter((t) => t <= now).reduce((a, t) => Math.max(a, t), 0) || null;
  const s = F.scoreOne({ reply, lastOurs, lastTheirs, lastMeeting: lastMet, nextMeeting: p.next || null, mood: p.mood || null, waitUntil: p.waitUntil || null, waitAt: p.waitAt || null, liStatus: p.liStatus || null, biz: p.biz || {} }, now);
  const owed = reply.state === 'owed' && reply.msg && !s.reaction.hold && !s.reach.wait ? { t: reply.msg.t, ch: str(reply.msg.ch) } : null;
  const out = (k, at, why) => ({ k, at: at || 0, group: groupOf(p), score: s.score, why: why || '', reply: owed });
  if (s.reaction.hold) return out(null, 0, 'they turned us down or were unhappy');
  if (s.reach.wait) return out(null, 0, 'they asked us to come back later');
  if (owed) return out('reply', owed.t);
  if (Number.isFinite(p.next) && p.next > now && p.next - now <= SET.soon * DAY) return out('meeting', p.next);
  if (lastMet && now - lastMet <= SET.after * DAY && !(lastOurs > lastMet)) return out('meeting', lastMet);
  if (s.reach.resting) return out(null, 0, 'we wrote in the last day');
  if (Number.isFinite(p.next) && p.next > now) return out(null, 0, 'a meeting is booked');
  if (lastOurs && now - lastOurs < SET.rest * DAY) return out(null, 0, 'we wrote in the last week');
  if (p.reachable === false) return out(null, 0, 'not connected on LinkedIn, and no email on record');
  if (Number.isFinite(p.promised) && now - p.promised <= SET.promise * DAY) return out('promise', p.promised);
  return out('due', 0);
}

/* Today's order. `a` and `b` carry { turn, had, name }: among people due a follow-up in the same group, someone with no
   message written yet comes before someone whose message only has to be brought up to date. */
export function compare(a, b, now) {
  const x = a.turn; const y = b.turn; const i = TURNS.indexOf(x.k); const j = TURNS.indexOf(y.k);
  if (i !== j) return (i < 0 ? 9 : i) - (j < 0 ? 9 : j);
  if (x.k === 'reply' || x.k === 'promise') return y.at - x.at || x.group - y.group;
  if (x.k === 'meeting') return Math.abs(x.at - now) - Math.abs(y.at - now) || x.group - y.group;
  return x.group - y.group || Number(Boolean(a.had)) - Number(Boolean(b.had)) || y.score - x.score || str(a.name).localeCompare(str(b.name));
}
/* What the log and the run row say about the queue: how many of each kind. */
export function tally(list) {
  const out = Object.fromEntries(TURNS.map((k) => [k, 0]));
  for (const p of list) if (p.turn && p.turn.k) out[p.turn.k] += 1;
  return out;
}

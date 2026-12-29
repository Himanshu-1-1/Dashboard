// One list of every meeting, however many apps saw it (Hemang, Dec 29, 2026: "the dashboard uses a single point, like single
// type of data or single style of data").
//
// One meeting reaches us as an entry on up to four team calendars, a meeting in Zoho, a recording, a summary of that
// recording and a note. The page used to get them as twelve lists, and twelve places in the code each put one meeting
// together in their own way. Here every app's connector turns what it has into records of one style, and records of the same
// meeting become one row that keeps each app's own word beside the others:
//
//   { id, at, end, title, mode, place, internal, series, z: [Zoho ids of everyone on it], seen: [one entry an app] }
//   seen: { src, at, z: [for whom this app's word counts], also: [on it, not counted], ... }
//     a calendar   cals (whose), off (every copy cancelled)
//     Zoho         id, state, done (marked Completed), title, mode, place
//     a recording  mins, solo: [who did not come, by what is said on it], ff (Fireflies' own id), call (its record in the bot's history), title
//     a note       id, missed (it says the meeting was missed or moved)
//
// What counts as a meeting held is not decided here: a meeting booked for three o'clock is held at four, and a teammate can
// say it did not take place, so the page works that out from these rows (artifact/meetings.js), once, for every tab.
//
// A title goes out only when a Zoho Contact is on the meeting: the calendars also hold private events. A meeting nobody from
// Zoho is on goes out only around today (NEAR), with the names of who is on it and no title, for Meetings today and coming up.
//
// A connector that fails costs its own records and nothing else, and the log says so.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { DAY, ctDay, scrub, str } from './common.mjs';
import { titleKey } from './kinds/meeting.mjs';
import { lacks } from './kinds.mjs';
import { matchPeople } from './match.mjs';
import * as notes from './connectors/bot_notes.mjs';
import * as fireflies from './connectors/fireflies_calls.mjs';
import * as outlook from './connectors/outlook_calendar.mjs';
import * as zoho from './connectors/zoho_meetings.mjs';

const A = createRequire(import.meta.url)('../artifact/apps.js');
export const CONNECTORS = [outlook, zoho, fireflies, notes];
export const NEAR = { back: 3, ahead: 14 };
const CLOSE = 15 * 6e4; /* two apps' start times for one meeting are this near */
const PEOPLE = 8; /* named on a row; `n` says how many there were */

const iso = (t) => `${new Date(t).toISOString().slice(0, 19)}Z`;
const everyone = (r) => [...(r.who || []), ...(r.also || []), ...(r.fn || [])];
const keysOf = (r) => new Set([...everyone(r).map((z) => 'z:' + z), ...(r.people || []).filter((p) => !p.zid).map((p) => 'p:' + p.pid)]);

/* Whether two records are of one meeting, `a` starting first: the same person or the same title within a quarter of an hour,
   or a recording that starts while the calendar says the two of them are meeting. */
function same(a, b) {
  const gap = b.at - a.at; const met = () => [...b.keys].some((k) => a.keys.has(k));
  if (gap <= CLOSE) return met() || Boolean(a.t && a.t === b.t);
  return b.kind === 'call' && a.kind !== 'call' && a.end && b.at <= a.end + 5 * 6e4 && a.end - a.at <= DAY / 3 && met();
}

/* `raw`: what the connectors take, by name: history (the opened feed), b2b_cal, meetings, b2b_meetings, fn_events, ff_summaries,
   b2b_ff, fn_ff_meetings, fn_ff_links, contact_notes. `contacts`: every Zoho Contact. Returns { rows, brought }. */
export function allMeetings(raw, { contacts = [], match, nowMs = Date.now(), connectors = CONNECTORS, log = console.log } = {}) {
  const people = (raw.history && raw.history.people) || [];
  const names = new Map(contacts.map((c) => [str(c.id), str(c.Full_Name) || `${str(c.First_Name)} ${str(c.Last_Name)}`.trim()]));
  const ctx = { person: new Map(people.map((p) => [p.id, p])), match: match || matchPeople(raw.history || {}, contacts), nowMs, nameOf: (z) => names.get(z) || '', isCall: A.call };
  const brought = {}; const records = [];
  for (const c of connectors) {
    try {
      const got = c.read(raw, ctx); const good = got.filter((r) => !lacks({ ...r, who: r.who.length ? r.who : [...everyone(r), ...(r.people || [])] }, r.kind).length);
      brought[c.app] = { n: good.length, bad: got.length - good.length, newest: good.reduce((m, r) => (r.at <= nowMs && r.at > m ? r.at : m), 0) };
      for (const r of good) { r.keys = keysOf(r); r.t = titleKey(r.title); records.push(r); }
    } catch (err) { brought[c.app] = { n: 0, bad: 0, newest: 0, failed: err.message }; log(`::warning::Meetings from ${A.name(c.app)} could not be read (${err.message}); the others go on without them.`); }
  }

  /* one group a meeting; a note waits, since it belongs to a day and not to an hour */
  const groups = []; const open = [];
  for (const r of records.filter((x) => x.kind !== 'note').sort((a, b) => a.at - b.at || (a.kind === 'call') - (b.kind === 'call'))) {
    while (open.length && r.at - open[0].until > DAY / 3) open.shift();
    let g = null;
    for (const x of open) if (x.parts.some((p) => same(p, r)) && (!g || Math.abs(r.at - x.at) < Math.abs(r.at - g.at))) g = x;
    if (!g) { g = { at: r.at, until: r.at, parts: [] }; groups.push(g); open.push(g); }
    g.parts.push(r); g.until = Math.max(g.until, r.at, r.end || 0);
  }
  const byDay = new Map(); /* somebody's meetings on one Central-time day, for the notes */
  for (const g of groups) for (const p of g.parts) for (const z of everyone(p)) { const k = `${z}|${ctDay(p.at)}`; if (!byDay.has(k)) byDay.set(k, new Set()); byDay.get(k).add(g); }
  for (const r of records) if (r.kind === 'note') for (const g of byDay.get(`${r.who[0]}|${r.day}`) || []) g.parts.push(r);

  const rows = [];
  for (const g of groups) {
    const first = (want) => g.parts.find(want); /* the word of the calendar stands first, then Zoho's, then the recording's */
    const cal = first((p) => A.held(p) === 'calendar' && !p.off) || first((p) => A.held(p) === 'calendar'); const log_ = first((p) => A.held(p) === 'log'); const rec = first((p) => A.held(p) === 'recording');
    const lead = cal || log_ || rec; const parts = g.parts.filter((p) => p.kind !== 'note');
    const z = [...new Set(parts.flatMap(everyone))];
    const near = lead.at >= nowMs - NEAR.back * DAY && lead.at <= nowMs + NEAR.ahead * DAY;
    if (!z.length && !near) continue;
    const said = [cal, log_, rec].filter(Boolean); const title = said.map((p) => scrub(p.title)).find(Boolean) || '';
    const mode = said.some((p) => p.mode === 'in_person') ? 'in_person' : (said.find((p) => p.mode) || {}).mode || null;
    const row = { id: createHash('sha1').update(`${lead.src}:${lead.id}`).digest('hex').slice(0, 12), at: iso(lead.at) };
    if (lead.end) row.end = iso(lead.end);
    if (z.length && title) row.title = title.slice(0, 80);
    if (mode) row.mode = mode;
    const place = mode === 'in_person' && (said.find((p) => p.mode === 'in_person' && p.place) || {}).place; if (place) row.place = place;
    if (cal && cal.internal) row.internal = true; if (cal && cal.series) row.series = true;
    row.z = z;
    if (near) { const all = [...new Map(parts.flatMap((p) => p.people || []).map((p) => [p.zid || p.pid, p])).values()]; if (all.length) { row.people = all.slice(0, PEOPLE); row.n = all.length; } }
    row.seen = g.parts.map((p) => {
      const s = { src: p.src, at: iso(p.at), z: p.who };
      if (p.kind === 'note') return { ...s, id: p.id, ...(p.missed ? { missed: true } : {}) };
      if (p.also && p.also.length) s.also = p.also; if (p.fn && p.fn.length) s.fn = p.fn;
      if (A.held(p) === 'calendar') { s.cals = p.cals.join(','); if (p.off) s.off = true; }
      if (A.held(p) === 'log') { s.id = p.id; if (p.state) s.state = p.state; if (p.done) s.done = true; }
      if (A.held(p) === 'recording') { if (p.mins != null) s.mins = p.mins; if (p.solo && p.solo.length) s.solo = p.solo; if (p.ff) s.ff = p.ff; if (p.call) s.call = p.call; }
      if (A.held(p) !== 'calendar' && p.title && z.length) s.title = scrub(p.title).slice(0, 120);
      if (p.mode) s.mode = p.mode; if (p.place) s.place = p.place;
      return s;
    });
    rows.push(row);
  }
  rows.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  return { rows, brought };
}

export const meetingsLine = ({ rows, brought }) => {
  const apps = (r) => new Set(r.seen.filter((s) => A.held(s)).map((s) => A.held(s))).size;
  return `Meetings: ${rows.length} from ${Object.entries(brought).map(([k, b]) => `${A.name(k)} ${b.failed ? 'not read' : b.n}${b.bad ? ` (${b.bad} left out)` : ''}`).join(', ')}; ${rows.filter((r) => apps(r) > 1).length} were seen by more than one of them.`;
};

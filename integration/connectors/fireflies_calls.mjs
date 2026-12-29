// Fireflies' recordings, as records. One recording reaches the build up to four times: in the bot's history with its
// transcript (`history.items`), in a daily list of Fireflies' own summaries (`ff_summaries`), in a list of who among the B2B
// partners was on a call (`b2b_ff`), and in a list of older calls imported by hand for the Founder Network (`fn_ff_meetings`,
// `fn_ff_links`). They are the same recording when they start within three minutes of each other, or within half an hour
// under one title.
//
// A recording's word is proof that people spoke, for the people it is held for (`who`): five minutes or more, and somebody
// from outside came. The lists find people in different ways. The two from Fireflies go by the email address on somebody's
// Zoho record, so a partner who joins from another address is missing there (Dec 17, 2026: a first meeting held, still under
// Ask for a first meeting); the history goes by the build's own match of people (integration/match.mjs). Any of them is
// enough, with one exception that has stood since then: where `b2b_ff` has a row for somebody that day, held or not, it
// decides over the history. Somebody who was on a recording it is not held for is under `also`, and somebody only the list
// imported by hand puts on one is under `fn` too: those have counted for everyone but the B2B partners.
//
// `solo` names the people it says did not come. The transcript is judged by the guests the history knows, and the lists can put
// somebody else on the same recording, a former colleague who was talking on it included, so each of them is checked against
// the voices by name.
import { ctDay, str } from '../common.mjs';
import { CALL_MIN_HELD, heardOn, readCall } from '../kinds/call.mjs';

export const app = 'fireflies';
export const takes = ['history.items', 'ff_summaries', 'b2b_ff', 'fn_ff_meetings', 'fn_ff_links'];

const NEAR = 3 * 6e4; const SAME_TITLE = 30 * 6e4;
const words = (v) => str(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const yes = (v) => v === true || v === 'true';
const long = (mins) => !(Number(mins) > 0 && Number(mins) < CALL_MIN_HELD); /* with no length known, a call Fireflies summarized counts */

export function read(raw, { person, match, isCall, nameOf }) {
  const out = [];
  const find = (t, title) => { const w = words(title); let best = null; for (const r of out) { const gap = Math.abs(r.at - t); if ((gap <= NEAR || (gap <= SAME_TITLE && w && words(r.title) === w)) && (!best || gap < Math.abs(best.at - t))) best = r; } return best; };
  const put = (r, z, held) => { if (!z) return; if (held) { if (!r.who.includes(z)) r.who.push(z); r.also = r.also.filter((x) => x !== z); } else if (!r.who.includes(z) && !r.also.includes(z)) r.also.push(z); };
  const make = (id, t, title, mins) => { const r = { id, src: app, kind: 'call', at: t, end: null, who: [], also: [], title: str(title), mins: Number(mins) > 0 ? Math.round(Number(mins)) : null }; out.push(r); return r; };

  const listed = new Set(); /* the days `b2b_ff` says something about somebody */
  for (const m of raw.b2b_ff || []) { const day = ctDay(m && m.at); if (day && m.Zoho_Id) listed.add(`${str(m.Zoho_Id)}|${day}`); }

  for (const it of (raw.history && raw.history.items) || []) {
    if (!isCall(it)) continue;
    const t = Date.parse(it.at); if (!Number.isFinite(t)) continue;
    const c = readCall(it, person); if (!c.guests.length) continue;
    const r = make(str(it.id), t, it.title, c.mins); r.call = r.id; if (c.solo) r.nobody = c.voices; if (it.src !== app) r.src = it.src;
    const day = ctDay(t);
    for (const pid of c.guests) { const m = match.get(pid); if (m) put(r, str(m.zid), c.held && !listed.has(`${m.zid}|${day}`)); }
  }
  for (const m of raw.ff_summaries || []) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t) || !m.zid) continue;
    const ff = str(m.ff); const r = (ff && out.find((x) => x.ff === ff)) || find(t, m.title) || make(`ff:${ff || str(m.key)}`, t, m.title, m.mins);
    if (ff && !r.ff) r.ff = ff; if (!r.title) r.title = str(m.title); if (r.mins == null && Number(m.mins) > 0) r.mins = Math.round(Number(m.mins));
    put(r, str(m.zid), long(m.mins));
  }
  for (const m of raw.b2b_ff || []) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t) || !m.Zoho_Id) continue;
    put(find(t, '') || make(`list:${str(m.at)}`, t, '', m.minutes), str(m.Zoho_Id), yes(m.held));
  }
  const older = new Map((raw.fn_ff_meetings || []).map((m) => [str(m.id), m]));
  for (const l of raw.fn_ff_links || []) {
    const m = older.get(str(l && l.meeting)); const t = Date.parse(m && m.date); const z = str(l && l.person);
    if (!m || !/^\d+$/.test(z) || !Number.isFinite(t)) continue;
    const r = out.find((x) => x.id === `fn:${str(m.id)}`) || find(t, m.title) || make(`fn:${str(m.id)}`, t, m.title, m.minutes);
    const counted = r.who.includes(z);
    put(r, z, counted);
    if (!counted && !(Number(m.minutes) < CALL_MIN_HELD)) (r.fn = r.fn || []).push(z);
  }
  for (const r of out) if (r.nobody) r.solo = [...r.who, ...r.also].filter((z) => !heardOn(r.nobody, nameOf(z)));
  return out;
}

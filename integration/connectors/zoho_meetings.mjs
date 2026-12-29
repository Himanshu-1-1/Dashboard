// Zoho's own meetings, as records. The hourly pull asks Zoho for them three times, each time for one tab (scripts/
// fetch_zoho.py): everyone's since Aug 17, 2026 (`meetings`), B2B partners' for the whole year (`b2b_meetings`) and the
// Founder Network's for the whole year (`fn_events`). On Dec 29, 2026 the three held 368 meetings between them and 70 were in
// all three. Here they are one list, each meeting once, with whatever any of the three says about it.
//
// Zoho's word is a log: it says a meeting took place only when somebody marked it Completed (`done`).
import { str } from '../common.mjs';

export const app = 'zoho';
export const takes = ['meetings', 'b2b_meetings', 'fn_events'];

const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : '');
export function read(raw) {
  const by = new Map();
  for (const rows of takes.map((k) => raw[k])) for (const m of rows || []) {
    const z = idOf(m && m.Who_Id) || str(m && m.Who_Id_id); const t = Date.parse(m && m.Start_DateTime);
    if (!z || !Number.isFinite(t)) continue; /* linked to nobody: it is no meeting with anyone we know */
    const id = str(m.id) || `${z}|${t}`; const had = by.get(id);
    const state = str(m.Meeting_Status); const end = Date.parse(m.End_DateTime);
    const one = {
      id, src: app, kind: 'meeting', at: t, end: Number.isFinite(end) ? end : null, who: [z], done: state === 'Completed',
      state: state && state !== '-None-' ? state : '', title: str(m.Event_Title), mode: m.Meet_Mode || null, place: str(m.Venue),
    };
    if (!had) by.set(id, one); else for (const [k, v] of Object.entries(one)) if (!had[k] && v) had[k] = v;
  }
  return [...by.values()];
}

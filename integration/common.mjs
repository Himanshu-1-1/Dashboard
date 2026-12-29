// What every part of the layer needs: a Central-time day, the rows of a fetched list, and words with no address, link or number
// in them. Pure functions, Node standard library only.
import { noContacts } from '../scripts/scrub_rules.mjs';

export const DAY = 864e5;
export const str = (v) => (v == null ? '' : String(v));
export const scrub = (t) => noContacts(t).replace(/\s+/g, ' ').trim();
const CT_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
/* The Central-time day of a moment, as YYYY-MM-DD; null when it is not a time. */
export const ctDay = (iso) => { const t = typeof iso === 'number' ? iso : Date.parse(iso); return Number.isFinite(t) ? CT_DAY.format(new Date(t)) : null; };

/* Rows out of a fetched Zoho dataset, whatever wrapping it arrived in. */
export function rowsOf(answer) {
  if (Array.isArray(answer)) return answer;
  let a = answer;
  for (let i = 0; i < 3 && a && !Array.isArray(a); i += 1) a = a.data;
  return Array.isArray(a) ? a : [];
}

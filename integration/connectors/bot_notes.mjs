// The conversation notes the Chief of Staff bot files in Zoho, read for what they say about a meeting: that it was missed or
// moved, and which note tells how it went. A note never makes a meeting of its own (Hemang, Dec 2, 2026: the bot marks a note
// as being about a meeting when one is set, confirmed, moved or held); it joins what a calendar, the CRM or a recording has
// with that person on that day. The words are read by the page's own engine (artifact/notes-engine.js).
import { createRequire } from 'node:module';
import { str } from '../common.mjs';

const NOTES = createRequire(import.meta.url)('../../artifact/notes-engine.js');
export const app = 'bot_note';
export const takes = ['contact_notes'];

const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
export function read(raw) {
  const out = [];
  for (const row of raw.contact_notes || []) {
    let n = null;
    try { const r = { ...row, Parent_Id_id: str(row.Parent_Id_id) || idOf(row.Parent_Id) }; if (NOTES.isBotNote(r)) n = NOTES.parseNote(r); } catch (err) { n = null; /* a note that cannot be read decides nothing */ }
    const z = str(n && n.contactId); if (!z) continue;
    const missed = NOTES.missedDays(n); const tells = n.on && (n.kind === 'meeting' || n.aboutMeeting) ? [n.on] : [];
    for (const day of new Set([...missed, ...tells])) {
      const at = Date.parse(`${day}T18:00:00Z`); if (!Number.isFinite(at)) continue;
      out.push({ id: str(n.id), src: app, kind: 'note', at, day, who: [z], missed: missed.includes(day) });
    }
  }
  return out;
}

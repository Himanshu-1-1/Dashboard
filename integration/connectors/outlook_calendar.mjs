// The team's Outlook calendars, as records. The Chief of Staff bot reads them on Hemang's laptop and its hourly feed carries
// every entry that has somebody from outside on it (`history.meetings`), beside a list of its own for the B2B partners
// (`b2b_cal`) that knows two things more: whether the invite names a place, and a partner whose name is only in the subject,
// since a booking can reach a second calendar with nobody on its guest list.
//
// A calendar's word: the meeting was on and nobody cancelled it. Copies of one meeting sit in several mailboxes and are one
// record here, off only when every copy is. An entry with more than MAX_GUESTS people from outside, or with somebody from an
// excluded company on it, is no meeting with each of them: they are named under `also`, except a B2B partner the bot's own
// list names, who has always counted.
import { DAY, str } from '../common.mjs';
import { OUR_REL, personRow } from '../match.mjs';
import { isExcluded } from '../kinds/call.mjs';
import { MAX_GUESTS, isOff, plainTitle, saysInPerson, saysInternal, titleKey } from '../kinds/meeting.mjs';

export const app = 'outlook';
export const takes = ['history.meetings', 'b2b_cal'];

const minute = (t) => Math.round(t / 6e4);
const yes = (v) => v === true || v === 'true';

export function read(raw, { person, match, nowMs, nameOf }) {
  const entries = (raw.history && raw.history.meetings) || [];
  /* a recurring call: the same title on three or more days within sixty days either side of now */
  const days = new Map();
  for (const m of entries) {
    const t = Date.parse(m && m.at); const k = titleKey(m && m.title); if (!k || !(Math.abs(t - nowMs) <= 60 * DAY)) continue;
    if (!days.has(k)) days.set(k, new Set());
    days.get(k).add(str(m.at).slice(0, 10));
  }
  const groups = new Map();
  for (const m of entries) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t)) continue;
    const k = `${titleKey(m.title)}|${minute(t)}`;
    let g = groups.get(k);
    if (!g) { g = { id: str(m.id), at: t, end: Date.parse(m.end) || null, title: plainTitle(m.title), key: titleKey(m.title), boxes: new Set(), off: true, pids: new Set() }; groups.set(k, g); }
    const box = str(m.box).split('@')[0].toLowerCase(); if (box) g.boxes.add(box);
    if (!isOff(m)) g.off = false;
    for (const x of m.p || []) { const pid = Array.isArray(x) ? x[0] : x; const p = person.get(pid); if (p && !OUR_REL.has(p.rel)) g.pids.add(pid); }
  }
  const out = []; const at = new Map();
  for (const g of groups.values()) {
    if (!g.pids.size) continue;
    /* the bot can hold one person twice: guests are counted by who they are */
    const seen = new Set(); const people = [];
    for (const pid of g.pids) { const r = personRow(person.get(pid), match.get(pid)); const key = r.zid ? 'z:' + r.zid : 'p:' + pid; if (!seen.has(key)) { seen.add(key); people.push(r); } }
    people.sort((a, b) => Number(Boolean(b.zid)) - Number(Boolean(a.zid)) || a.name.localeCompare(b.name));
    const known = people.filter((r) => r.zid).map((r) => r.zid);
    const each = people.length <= MAX_GUESTS && ![...g.pids].some((pid) => isExcluded(person.get(pid)));
    const r = {
      id: g.id, src: app, kind: 'meeting', at: g.at, end: g.end, who: each ? known : [], also: each ? [] : known, off: g.off, cals: [...g.boxes].sort(), title: g.title,
      mode: saysInPerson(g.title) ? 'in_person' : null, place: '', internal: saysInternal(g.title), series: Boolean(g.key && (days.get(g.key) || new Set()).size >= 3), people,
    };
    out.push(r); const k = minute(g.at); if (!at.has(k)) at.set(k, []); at.get(k).push(r);
  }
  /* the bot's list of B2B partners' meetings, onto the entry it is about */
  for (const m of raw.b2b_cal || []) {
    const t = Date.parse(m && m.at); const z = str(m && m.Zoho_Id); if (!z || !Number.isFinite(t)) continue; /* `at` is empty for a partner with nothing on any calendar */
    const cals = str(m.cals).split(',').filter(Boolean).sort(); const off = yes(m.cancelled); const mode = m.mode === 'online' || m.mode === 'in_person' ? m.mode : null; const place = mode === 'in_person' ? str(m.place) : '';
    const near = at.get(minute(t)) || [];
    const words = str(nameOf && nameOf(z)).toLowerCase().split(/[^\p{L}']+/u).filter((w) => w.length >= 3);
    /* the entry they are on, or the one whose subject names them; one cancelled on every calendar says nothing about a second
       booking for the same hour that stands, so that one gets a record of its own */
    const theirs = [(x) => x.who.includes(z) || x.also.includes(z), (x) => cals.every((c) => x.cals.includes(c)) && words.some((w) => x.title.toLowerCase().includes(w))];
    let r = theirs.map((is) => near.find((x) => (off || !x.off) && is(x))).find(Boolean);
    if (!r) { r = { id: `b2b:${z}:${minute(t)}`, src: app, kind: 'meeting', at: t, end: null, who: [], also: [], off, cals, title: '', mode: null, place: '', internal: false, series: false, people: [] }; out.push(r); if (!near.length) at.set(minute(t), near); near.push(r); }
    if (!r.who.includes(z)) { r.who = [...r.who, z]; r.also = r.also.filter((x) => x !== z); }
    r.cals = [...new Set([...r.cals, ...cals])].sort(); /* a copy with nobody on its guest list is in no entry above */
    if (!r.mode && mode) r.mode = mode; if (!r.place && place) r.place = place;
  }
  return out;
}

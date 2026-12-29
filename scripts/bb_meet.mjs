// Box Byte's meetings, worked out at every build from what the build already opens (Hemang, Dec 14, 2026): the team
// Outlook calendars and Fireflies calls in the Chief of Staff feed, Zoho Meetings and Fireflies summaries, matched to
// the people in Box Byte's outreach records (bb_track). One row per person per Central-time day. Never a title, a
// place, an address or a link: who, when, which sources and whether it took place.
//
// Matching, best first: the meeting's guest is a Zoho Contact (by the bot's link or an email address only that
// Contact carries) whose LinkedIn profile is the lead's, or whose first and last name only that one lead has; else the
// guest's own name is the lead's first and last name, only one lead having it. A meeting titled "BB: ..." is Box
// Byte's by its title (the team names every Box Byte booking that way): its guest is matched as above, else by the
// name after "with" in the title, else by an email address whose mailbox reads as the lead's last name; one that
// matches nobody is kept as an unmatched Box Byte meeting. Box Byte's own people (a Contact at the BoxByte Account,
// or Vivek) are never a lead.

import { createRequire } from 'node:module';
import { matchPeople, normName, OUR_REL } from '../integration/match.mjs';

const A = createRequire(import.meta.url)('../artifact/apps.js'); /* what each app brings, and what it is called */

const str = (v) => (v == null ? '' : String(v));
const CT = 'America/Chicago';
export const ctDay = (t) => { const d = new Date(t); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-CA', { timeZone: CT }) : ''; };
export const BB_TITLE = /^\s*(?:(?:canceled|cancelled)\s*:\s*)?bb\s*:/i;
const CANCEL_RE = /^\s*(?:canceled|cancelled)\s*:/i;
const VIVEK_ID = '6988700000008322020';
const BOXBYTE_CO = /^\s*box\s*byte\b/i;
const alnum = (v) => normName(v).replace(/[^a-z0-9]+/g, '');
const DROP = /^(dr|mr|mrs|ms|prof|md|mba|emba|exec|phd|jr|sr|ii|iii|iv|esq|rn|pa|cpa|dds|dmd|do|np|dnp|dc|pmp|cfa|msph)$/;
const CALS = new Set(['info', 'mack', 'hemang', 'shruti']);
export const BB_START = '2026-08-18';

/* first and last word of a person's name: everything after the first comma, credentials written in capitals
   ("DC", "LSSMBB"), degrees, honorifics and quoted or bracketed nicknames left out */
export const firstLast = (v) => {
  const raw = str(v).replace(/"[^"]*"|\([^)]*\)/g, ' ').split(',')[0];
  const mixed = /[a-z]/.test(raw);
  const kept = raw.split(/\s+/).filter((x) => x && !(mixed && /^[A-Z]{2,}[^a-z]*$/.test(x))).join(' ');
  const w = normName(kept).replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter((x) => x && !DROP.test(x.replace(/[.'-]/g, '')));
  return w.length >= 2 ? `${w[0]} ${w[w.length - 1]}` : null;
};
const slugOf = (u) => {
  const m = str(u).match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i);
  if (!m) return null;
  try { return decodeURIComponent(m[1]).toLowerCase().replace(/\/+$/, ''); } catch (e) { return m[1].toLowerCase(); }
};
const lookup = (v) => (v && typeof v === 'object' ? { id: str(v.id), name: str(v.name) } : { id: '', name: str(v) });
const titleName = (title) => {
  const m = str(title).replace(CANCEL_RE, '').match(/\bwith\s+(.+?)\s*$/i);
  return m ? m[1].replace(/\s*[(|\-–].*$/, '').trim() : '';
};

/* inputs: feed (the opened cos_feed), contacts (qa_contacts rows), zohoMeetings (raw Events rows: Who_Id, Start_DateTime,
   Meeting_Status), ffSummaries (rows with zid and at), bbTrack (bb_track rows), nowMs. */
export function bbMeetings({ feed, contacts, zohoMeetings, ffSummaries, bbTrack, nowMs }) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  /* the leads: everyone in Box Byte's records, one per LinkedIn profile */
  const leads = new Map();
  for (const r of bbTrack || []) {
    if (!r || (r.kind !== 'lead' && r.kind !== 'handoff') || !r.s) continue;
    if (!leads.has(r.s)) leads.set(r.s, { s: str(r.s), n: str(r.n).replace(/,\s*$/, '').trim(), touch: null });
    /* Box Byte's first touch: the earliest request or message from our side on any of its accounts */
    const l = leads.get(r.s);
    for (const d of [r.inv, r.fo]) { const day = !d ? '' : /^\d{4}-\d{2}-\d{2}$/.test(str(d)) ? str(d) : ctDay(d); if (day && (!l.touch || day < l.touch)) l.touch = day; }
  }
  const leadByName = new Map();
  const leadByFirst = new Map();
  const leadByLast = new Map();
  for (const l of leads.values()) {
    const k = firstLast(l.n); if (!k) continue;
    leadByName.set(k, leadByName.has(k) ? false : l);
    const [f, ...rest] = k.split(' '); const last = rest[rest.length - 1];
    leadByFirst.set(f, leadByFirst.has(f) ? false : l);
    if (last && last.length >= 5) leadByLast.set(alnum(last), leadByLast.has(alnum(last)) ? false : l);
  }
  /* Zoho Contacts: which lead each is, and Box Byte's own people */
  const own = new Set([VIVEK_ID]);
  const ownNames = new Set(['vivekanand kirubanandan']);
  const leadOfZid = new Map();
    for (const c of contacts || []) {
    const id = str(c && c.id); if (!id) continue;
    const acct = lookup(c.Account_Name).name;
    const name = str(c.Full_Name) || `${str(c.First_Name)} ${str(c.Last_Name)}`;
    if (BOXBYTE_CO.test(acct) || id === VIVEK_ID) { own.add(id); const k = firstLast(name); if (k) ownNames.add(k); continue; }
    const sl = slugOf(c.LinkedIn);
    let l = sl ? leads.get(sl) : null;
    if (!l) { const k = firstLast(name); const hit = k ? leadByName.get(k) : null; if (hit) l = hit; }
    if (l) leadOfZid.set(id, l);
  }
  const people = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const match = matchPeople(feed, contacts);
  const isOurs = (pid) => { const p = people.get(pid); return !p || OUR_REL.has(p.rel); };
  const leadOfPid = (pid) => {
    const m = match.get(pid);
    if (m && own.has(m.zid)) return { own: true };
    if (m && leadOfZid.has(m.zid)) return { l: leadOfZid.get(m.zid), zid: m.zid, by: 'contact' };
    const p = people.get(pid);
    const k = firstLast(p && p.name);
    const hit = k ? leadByName.get(k) : null;
    if (hit) return { l: hit, zid: m ? m.zid : null, by: 'name' };
    return { zid: m ? m.zid : null, p };
  };
  const emailsOf = (p) => ((p && p.ids) || []).filter((i) => Array.isArray(i) && i[0] === 'email').map((i) => str(i[1]).toLowerCase());

  /* one entry per person per Central-time day */
  const days = new Map();
  const put = (key, base, t) => {
    const day = ctDay(t); const k = key + '|' + day;
    let e = days.get(k);
    if (!e) { e = { ...base, day, at: new Date(t).toISOString(), src: new Set(), cals: new Set(), live: false, dead: false, rec: false, done: false, zoho: false, bb: false }; days.set(k, e); }
    if (new Date(t).toISOString() < e.at) e.at = new Date(t).toISOString();
    return e;
  };
  const keyOf = (hit) => (hit.l ? 's:' + hit.l.s : hit.zid ? 'z:' + hit.zid : null);
  const baseOf = (hit, nameIfNone) => (hit.l ? { s: hit.l.s, zid: hit.zid || null, name: hit.l.n } : { s: null, zid: hit.zid || null, name: nameIfNone });
  const unmatched = [];

  /* 1. the team Outlook calendars */
  for (const m of (feed && feed.meetings) || []) {
    const t = Date.parse(m && m.at); if (!Number.isFinite(t)) continue;
    const bb = BB_TITLE.test(str(m.title));
    const cancelled = m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title));
    const pids = [...new Set((m.p || []).map((x) => (Array.isArray(x) ? x[0] : x)))].filter((pid) => !isOurs(pid));
    if (!pids.length && !bb) continue;
    if (pids.length > 6) continue; /* a webinar is not a meeting with each guest */
    const hits = []; let ownOnly = pids.length > 0;
    for (const pid of pids) {
      const h = leadOfPid(pid);
      if (h.own) continue;
      ownOnly = false;
      if (h.l) { hits.push(h); continue; }
      if (bb) {
        /* a Box Byte booking: the name in its title, or a mailbox that reads as the lead's last name */
        const tn = titleName(m.title);
        const k = firstLast(tn);
        let l = k ? leadByName.get(k) : null;
        if (!l) {
          const found = new Set();
          for (const e of emailsOf(h.p)) { const local = alnum(e.split('@')[0]); for (const [last, cand] of leadByLast) if (cand && local.includes(last)) found.add(cand); }
          if (found.size === 1) l = [...found][0];
        }
        if (!l && tn && !tn.includes(' ')) { const f = leadByFirst.get(normName(tn)); if (f) l = f; }
        if (l) hits.push({ l, zid: h.zid, by: 'bb' });
      }
    }
    if (bb && !pids.length) {
      const k = firstLast(titleName(m.title)); const l = k ? leadByName.get(k) : null;
      if (l) hits.push({ l, zid: null, by: 'bb' });
    }
    if (ownOnly && pids.length) continue;
    if (!hits.length) {
      if (bb && !cancelled && !ownNames.has(firstLast(titleName(m.title)) || '')) unmatched.push({ t, name: titleName(m.title) || null, box: CALS.has(str(m.box).split('@')[0].toLowerCase()) ? str(m.box).split('@')[0].toLowerCase() : '' });
      continue;
    }
    for (const h of hits) {
      const e = put(keyOf(h), baseOf(h), t);
      e.src.add('outlook'); { const c = str(m.box).split('@')[0].toLowerCase(); if (CALS.has(c)) e.cals.add(c); }
      if (cancelled) e.dead = true; else e.live = true;
      if (bb) e.bb = true;
      if (h.by === 'bb') e.byTitle = true;
    }
  }
  /* 2. Fireflies calls in the feed */
  for (const it of (feed && feed.items) || []) {
    if (!it || !A.call(it)) continue;
    const t = Date.parse(it.at); if (!Number.isFinite(t) || t > now) continue;
    const pids = [...new Set((it.p || []).map((x) => (Array.isArray(x) ? x[0] : x)))].filter((pid) => !isOurs(pid));
    if (pids.length > 6) continue;
    const bb = BB_TITLE.test(str(it.title));
    let any = false;
    for (const pid of pids) {
      const h = leadOfPid(pid);
      if (!h.l) continue;
      any = true;
      const e = put(keyOf(h), baseOf(h), t); e.src.add('fireflies'); e.rec = true; if (bb) e.bb = true;
    }
    if (!any && bb) {
      const k = firstLast(titleName(it.title)); const l = k ? leadByName.get(k) : null;
      if (l) { const e = put('s:' + l.s, { s: l.s, zid: null, name: l.n }, t); e.src.add('fireflies'); e.rec = true; e.bb = true; }
    }
  }
  /* 3. Zoho Meetings and Fireflies summaries, by the Contact they sit on */
  for (const m of zohoMeetings || []) {
    const who = lookup(m && m.Who_Id); const t = Date.parse(m && m.Start_DateTime);
    if (!who.id || !Number.isFinite(t) || own.has(who.id)) continue;
    let l = leadOfZid.get(who.id);
    if (!l && BB_TITLE.test(str(m.Event_Title))) { const k = firstLast(titleName(m.Event_Title)) || firstLast(who.name); const hit = k ? leadByName.get(k) : null; if (hit) l = hit; }
    if (!l) continue;
    const e = put('s:' + l.s, { s: l.s, zid: who.id, name: l.n }, t);
    e.src.add('zoho'); e.zoho = true; if (!e.zid) e.zid = who.id;
    if (str(m.Meeting_Status) === 'Completed') e.done = true;
    if (BB_TITLE.test(str(m.Event_Title))) e.bb = true;
  }
  for (const r of ffSummaries || []) {
    const t = Date.parse(r && r.at); const l = leadOfZid.get(str(r && r.zid));
    if (!l || !Number.isFinite(t) || t > now) continue;
    const e = put('s:' + l.s, { s: l.s, zid: str(r.zid), name: l.n }, t); e.src.add('fireflies'); e.rec = true;
  }

  /* Box Byte's meetings start at its first touch. Someone we had already met before Box Byte wrote to them is an
     existing relationship, not Box Byte's lead: only a meeting titled "BB:" still counts for them, and they are
     listed apart as known before Box Byte. */
  const met = new Map();
  for (const e of days.values()) {
    if (!e.s) continue;
    const l = leads.get(e.s); const touch = (l && l.touch) || BB_START;
    const took = e.rec || e.done || (e.live && Date.parse(e.at) <= now);
    if (took && e.day < touch && !e.bb) { const o = met.get(e.s); if (!o || e.day < o) met.set(e.s, e.day); }
  }
  const rows = [];
  for (const [s, since] of met) {
    const l = leads.get(s);
    rows.push({ kind: 'known', s, zid: null, name: l ? l.n : null, day: since, at: since + 'T12:00:00.000Z', touch: (l && l.touch) || BB_START });
  }
  for (const e of days.values()) {
    if (e.s) {
      const l = leads.get(e.s); const touch = (l && l.touch) || BB_START;
      if (!e.bb && (met.has(e.s) || e.day < touch)) continue;
    }
    const t = Date.parse(e.at); const past = t <= now;
    /* held: a recording, Zoho marked Completed, or a past calendar copy that was not cancelled; booked: ahead and not
       cancelled; cancelled: only cancelled calendar copies; a past Zoho Meeting nothing else confirms is not counted */
    const state = e.rec || e.done ? 'held'
      : e.live ? (past ? 'held' : 'booked')
      : e.dead ? 'cancelled'
      : past ? 'unconfirmed' : 'booked';
    rows.push({ kind: 'meet', s: e.s, zid: e.zid, name: e.name, day: e.day, at: e.at, state, src: [...e.src].sort(), cals: [...e.cals].sort(), bb: e.bb });
  }
  const seenU = new Set();
  const matchedBB = new Set([...days.values()].filter((e) => e.bb).map((e) => e.day));
  for (const u of unmatched) {
    if (u.name && matchedBB.has(ctDay(u.t)) && [...days.values()].some((e) => e.bb && e.day === ctDay(u.t) && firstLast(e.name) === firstLast(u.name))) continue;
    const k = ctDay(u.t) + '|' + str(u.name).toLowerCase(); if (seenU.has(k)) continue; seenU.add(k);
    rows.push({ kind: 'unmatched', s: null, zid: null, name: u.name, day: ctDay(u.t), at: new Date(u.t).toISOString(), state: u.t <= now ? 'held' : 'booked', src: ['outlook'], cals: u.box ? [u.box] : [], bb: true });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at));
  return rows;
}

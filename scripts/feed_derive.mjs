// Small lists worked out from the Chief of Staff feed at build time (Hemang, Dec 10, 2026), so the page does not have
// to download the 24 MB feed to know who is on the team calendars or who wrote last:
//   matchPeople  which Zoho Contact each person in the feed is. The bot's own link first; where it has none, an exact
//                email address of theirs that exactly one Contact carries, else an exact full name at the same company.
//                (Dec 10, 2026: the bot held one partner twice, and the calendar invite sat on the record with no link,
//                so his meeting showed nowhere.)
//   calAll       every meeting on a team calendar with someone from outside, one row per meeting however many mailboxes
//                hold a copy, with who is on it, whether it is an internal or a recurring call, and no join link.
//   touchAll     per person: the last worded message from them, the last from our side, the last call or meeting held,
//                the next one booked, and what our side promised them that the bot still shows open.
// Pure functions, Node standard library only. Used by scripts/lock_site.mjs (the hourly build), scripts/meeting_briefs.mjs
// and scripts/missed_read.mjs; tests in tests/feed-derive.test.mjs on synthetic data.

export const OUR_REL = new Set(['internal', 'self']);
const DAY = 864e5;
const str = (v) => (v == null ? '' : String(v));
export const normName = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ').split(',')[0]
  .replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
export const normCo = (v) => normName(v).replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|technologies|technology|solutions|group|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
const EMAIL_RE = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
const isEmail = (v) => EMAIL_RE.test(str(v).trim());
export const scrub = (t) => str(t).replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]').replace(/\s+/g, ' ').trim();
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : str(v));

/* Rows out of a fetched Zoho dataset, whatever wrapping it arrived in. */
export function rowsOf(answer) {
  if (Array.isArray(answer)) return answer;
  let a = answer;
  for (let i = 0; i < 3 && a && !Array.isArray(a); i += 1) a = a.data;
  return Array.isArray(a) ? a : [];
}

const IN_PERSON_RE = /\bin[\s-]person\b/i;
const NOT_IN_PERSON_RE = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
export const saysInPerson = (title) => IN_PERSON_RE.test(str(title)) && !NOT_IN_PERSON_RE.test(str(title));
const CANCEL_RE = /^\s*cancell?ed:\s*/i;
const INTERNAL_RE = /^\s*internal\b|\b(?:stand-?up|team sync|internal (?:call|meeting|review|sync))\b/i;
const titleKey = (t) => str(t).replace(CANCEL_RE, '').replace(/^\s*(?:fw|fwd|re):\s*/i, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* A name to show for someone the bot knows only by an address: "sanket at iconflux.com", never the address itself. */
export function showName(p) {
  const n = str(p && p.name).trim();
  if (!isEmail(n)) return n || 'Someone';
  const [local, domain] = n.split('@');
  const first = local.split(/[._+-]/)[0];
  return `${first.charAt(0).toUpperCase()}${first.slice(1)} at ${domain}`;
}
const emailsOf = (p) => {
  const out = new Set();
  for (const i of (p && p.ids) || []) if (Array.isArray(i) && i[0] === 'email' && isEmail(i[1])) out.add(str(i[1]).trim().toLowerCase());
  if (isEmail(p && p.name)) out.add(str(p.name).trim().toLowerCase());
  return [...out];
};

/* The bot can hold one person twice: once under their name, tied to their Zoho Contact, and once under an address a
   booking or an invite used, tied to nothing (or to a Lead). The second copy is the same person when it sits on a
   meeting with the first, the address is at that Contact's company (one of the Contact's own email domains, or a domain
   that reads as the company's name), and its mailbox name reads as theirs (the last name, the first name, or the
   initial). Never across companies, never for a free mailbox, never without a shared meeting. */
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail)\./i;
const alnum = (v) => str(v).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');
export function sameAsContact(address, h) {
  if (!h || !isEmail(address)) return false;
  const [local, domain] = str(address).trim().toLowerCase().split('@');
  if (FREE_MAIL.test(domain)) return false;
  const core = alnum(domain.split('.').slice(0, -1).join('.'));
  const coOk = h.domains.has(domain) || (core.length >= 4 && h.co.length >= 4 && (h.co.includes(core) || core.includes(h.co)));
  if (!coOk) return false;
  const l = alnum(local);
  return Boolean(l) && ((h.last.length >= 3 && l.includes(h.last)) || (h.first.length >= 3 && l.startsWith(h.first)) || (h.first && (l === h.first[0] || (h.last && l === h.first[0] + h.last[0]))));
}

export function matchPeople(feed, contacts) {
  const byEmail = new Map(); const byName = new Map(); const known = new Set(); const hint = new Map();
  const add = (m, k, id) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  for (const c of contacts || []) {
    const id = str(c.id); if (!id) continue;
    known.add(id);
    for (const f of ['Email', 'Personal_Email', 'Secondary_Email']) if (isEmail(c[f])) add(byEmail, str(c[f]).trim().toLowerCase(), id);
    const name = normName(c.Full_Name || `${str(c.First_Name)} ${str(c.Last_Name)}`);
    if (name.split(' ').length >= 2) add(byName, name, { id, co: normCo(lookupName(c.Account_Name)) });
    const words = name.split(' ').filter(Boolean);
    hint.set(id, { first: alnum(words[0]), last: words.length > 1 ? alnum(words[words.length - 1]) : '', co: alnum(normCo(lookupName(c.Account_Name))),
      domains: new Set(['Email', 'Personal_Email', 'Secondary_Email'].map((f) => (isEmail(c[f]) ? str(c[f]).trim().toLowerCase().split('@')[1] : '')).filter((d) => d && !FREE_MAIL.test(d))) });
  }
  const out = new Map();
  for (const p of (feed && feed.people) || []) {
    if (OUR_REL.has(p.rel)) continue;
    if (p.zoho_id) { out.set(p.id, { zid: str(p.zoho_id), by: 'bot' }); continue; }
    const hits = new Set();
    for (const e of emailsOf(p)) for (const id of byEmail.get(e) || []) hits.add(id);
    if (hits.size === 1) { out.set(p.id, { zid: [...hits][0], by: 'email' }); continue; }
    if (hits.size > 1 || isEmail(p.name)) continue;
    const co = normCo(p.org);
    const named = [...(byName.get(normName(p.name)) || [])].filter((x) => co && x.co && (x.co === co || x.co.includes(co) || co.includes(x.co)));
    if (named.length === 1) out.set(p.id, { zid: named[0].id, by: 'name' });
  }
  /* the second copy of someone already matched, found on a meeting they share (see sameAsContact) */
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const alias = new Map();
  for (const m of (feed && feed.meetings) || []) {
    const pids = (m.p || []).map((x) => (Array.isArray(x) ? x[0] : x));
    const zs = [...new Set(pids.map((pid) => out.get(pid)).filter(Boolean).map((x) => x.zid))].filter((z) => known.has(z));
    if (!zs.length) continue;
    for (const pid of pids) {
      if (out.has(pid)) continue;
      const p = person.get(pid);
      if (!p || OUR_REL.has(p.rel) || !isEmail(p.name)) continue;
      const hits = zs.filter((z) => sameAsContact(p.name, hint.get(z)));
      if (hits.length !== 1) continue;
      if (!alias.has(pid)) alias.set(pid, hits[0]); else if (alias.get(pid) !== hits[0]) alias.set(pid, null); /* two different people: neither */
    }
  }
  for (const [pid, zid] of alias) if (zid) out.set(pid, { zid, by: 'alias' });
  return out;
}

const personRow = (p, m) => ({ zid: m ? m.zid : null, by: m ? m.by : null, pid: p.id, name: showName(p), org: str(p.org).slice(0, 80) || null, rel: str(p.rel) || 'unknown', lead: Boolean(p.zoho_lead) && !m });

export function calAll(feed, match, nowMs, opts = {}) {
  const back = (opts.back ?? 3) * DAY; const ahead = (opts.ahead ?? 14) * DAY; const cap = opts.maxPeople ?? 8;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const meetings = ((feed && feed.meetings) || []).filter((m) => m && Number.isFinite(Date.parse(m.at)));
  /* a recurring call: the same title on three or more days within sixty days either side of now */
  const days = new Map();
  for (const m of meetings) {
    const t = Date.parse(m.at); if (Math.abs(t - nowMs) > 60 * DAY) continue;
    const k = titleKey(m.title); if (!k) continue;
    if (!days.has(k)) days.set(k, new Set());
    days.get(k).add(str(m.at).slice(0, 10));
  }
  const groups = new Map();
  for (const m of meetings) {
    const t = Date.parse(m.at);
    if (t < nowMs - back || t > nowMs + ahead) continue;
    /* copies of one meeting sit in several mailboxes, and Outlook renames a cancelled copy "Canceled: ..." */
    const k = `${titleKey(m.title)}|${Math.round(t / 60000)}`;
    let g = groups.get(k);
    if (!g) { g = { id: str(m.id), t, end: Date.parse(m.end) || null, title: str(m.title).replace(CANCEL_RE, ''), boxes: new Set(), live: false, pids: new Set() }; groups.set(k, g); }
    const box = str(m.box).split('@')[0].toLowerCase(); if (box) g.boxes.add(box);
    if (!(m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title)))) g.live = true;
    for (const x of m.p || []) { const pid = Array.isArray(x) ? x[0] : x; const p = person.get(pid); if (p && !OUR_REL.has(p.rel)) g.pids.add(pid); }
  }
  const rows = [];
  for (const g of groups.values()) {
    if (!g.live || !g.pids.size) continue;
    const seen = new Set(); const people = [];
    for (const pid of g.pids) {
      const r = personRow(person.get(pid), match.get(pid));
      const key = r.zid ? 'z:' + r.zid : 'p:' + pid;
      if (seen.has(key)) continue; /* the bot can hold one person twice */
      seen.add(key); people.push(r);
    }
    people.sort((a, b) => Number(Boolean(b.zid)) - Number(Boolean(a.zid)) || a.name.localeCompare(b.name));
    const linked = people.some((r) => r.zid);
    const k = titleKey(g.title);
    rows.push({ k: g.id, at: new Date(g.t).toISOString(), end: g.end ? new Date(g.end).toISOString() : null, cals: [...g.boxes].sort(),
      internal: INTERNAL_RE.test(g.title), series: Boolean(k && (days.get(k) || new Set()).size >= 3), mode: saysInPerson(g.title) ? 'in_person' : null,
      /* a meeting with no Zoho Contact on it goes out without its title: the calendars also hold personal events */
      title: linked ? scrub(g.title).slice(0, 80) : null, n: people.length, people: people.slice(0, cap) });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at));
  return rows;
}

const CH = { m365_mail: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn' };

export function touchAll(feed, match, nowMs, opts = {}) {
  const keep = (opts.days ?? 120) * DAY; const fresh = (opts.freshDays ?? 45) * DAY;
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  const first = (pid) => str((person.get(pid) || {}).name).split(' ')[0];
  const S = new Map();
  const get = (pid) => {
    const p = person.get(pid); if (!p || OUR_REL.has(p.rel)) return null;
    const m = match.get(pid); const key = m ? 'z:' + m.zid : 'p:' + pid;
    let s = S.get(key);
    if (!s) { s = { key, ...personRow(p, m), in: null, out: null, call: null, held: null, next: null, promises: [] }; S.set(key, s); }
    return s;
  };
  const itemById = new Map();
  for (const it of (feed && feed.items) || []) {
    itemById.set(it.id, it);
    const t = Date.parse(it.at); if (!Number.isFinite(t)) continue;
    const parts = Array.isArray(it.p) ? it.p : [];
    if (it.src === 'fireflies') {
      if (t > nowMs) continue;
      for (const [pid] of parts) { const s = get(pid); if (s && (!s.call || it.at > s.call)) s.call = it.at; }
      continue;
    }
    const ch = CH[it.src]; if (!ch) continue;
    const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const outside = [...new Set(parts.filter(([pid]) => !ours(pid)).map((x) => x[0]))];
    if (outside.length > 3) continue; /* a group thread is not a message to each person on it */
    if (!ours(sender)) {
      const text = str(it.text).trim();
      if (!text) continue; /* an acceptance or an attachment with no words is contact, nothing to answer */
      const s = get(sender);
      if (s && (!s.in || it.at > s.in.at)) s.in = { at: it.at, ch, text: scrub(text).slice(0, 240) };
    } else {
      for (const pid of outside) { const s = get(pid); if (s && (!s.out || it.at > s.out.at)) s.out = { at: it.at, ch, by: first(sender) }; }
    }
  }
  for (const m of (feed && feed.meetings) || []) {
    const t = Date.parse(m.at); if (!Number.isFinite(t)) continue;
    if (m.cancelled === true || m.cancelled === 'true' || CANCEL_RE.test(str(m.title))) continue;
    const pids = [...new Set((m.p || []).map((x) => (Array.isArray(x) ? x[0] : x)).filter((pid) => person.has(pid) && !ours(pid)))];
    if (!pids.length || pids.length > 6) continue; /* a party or a webinar is not a meeting with each guest */
    for (const pid of pids) {
      const s = get(pid); if (!s) continue;
      if (t > nowMs) { if (!s.next || m.at < s.next) s.next = m.at; } else if (!s.held || m.at > s.held) s.held = m.at;
    }
  }
  for (const c of (feed && feed.commitments) || []) {
    if (str(c.status) !== 'open' || !ours(c.owner)) continue;
    const t = Date.parse(c.at); if (!Number.isFinite(t) || nowMs - t > fresh) continue;
    const it = itemById.get(c.iid);
    const to = it ? [...new Set((it.p || []).map((x) => x[0]).filter((pid) => person.has(pid) && !ours(pid)))] : [];
    if (!to.length || to.length > 3) continue; /* a promise in a team chat is a task, not a follow-up owed to someone */
    for (const pid of to) { const s = get(pid); if (s) s.promises.push({ id: str(c.id), at: c.at, text: scrub(c.text).slice(0, 200), by: first(c.owner) }); }
  }
  const rows = [];
  for (const s of S.values()) {
    const last = Math.max(Date.parse((s.in || {}).at) || 0, Date.parse((s.out || {}).at) || 0, Date.parse(s.call) || 0, Date.parse(s.held) || 0);
    const recent = Math.max(Date.parse((s.in || {}).at) || 0, Date.parse(s.call) || 0, Date.parse(s.held) || 0);
    if (s.zid ? (nowMs - last <= keep || s.next || s.promises.length) : (nowMs - recent <= fresh || s.promises.length)) rows.push(s);
  }
  rows.sort((a, b) => a.key.localeCompare(b.key));
  return rows;
}

/* Everything the build adds to the locked data from the feed. */
export function deriveAll(feed, contacts, nowMs) {
  const match = matchPeople(feed, contacts);
  return { cal_all: calAll(feed, match, nowMs), touch_all: touchAll(feed, match, nowMs), matched: [...match.values()].reduce((o, m) => { o[m.by] = (o[m.by] || 0) + 1; return o; }, {}) };
}

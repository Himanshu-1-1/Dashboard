/* Rules of the LinkedIn refresh (scripts/li_refresh.mjs; Hemang, Dec 23, 2026: update everything from the two new exports).

   One new pair of LinkedIn exports (Mack's and Shruti's) feeds eight lists that were each built by hand in a scratch folder
   until now, and what a person decided in them (grades, labels, research, notes) exists only inside the sealed files. So
   the refresh merges: what LinkedIn says is replaced, what a person decided stays, and only what changed carries a new
   decision, made while the pack was put together (scripts/li_pack.py).

   Pure functions, no files and no network. tests/li-refresh.test.mjs runs them on made-up people. */

const str = (v) => (v == null ? '' : String(v));
const sp = (v) => str(v).replace(/\s+/g, ' ').trim();
const plain = (v) => str(v).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const lookup = (v) => (v && typeof v === 'object' ? { id: str(v.id), name: sp(v.name) } : { id: '', name: '' });

/* A profile address in the lowercase form every list uses. */
export const slugOf = (url) => {
  const m = str(url).match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i);
  if (!m) return null;
  let s = m[1];
  try { s = decodeURIComponent(s); } catch { /* kept as typed */ }
  return s.toLowerCase();
};
/* A member-id address (/in/ACwAA..., what Sales Navigator gives) never appears in an export, so it cannot be compared. */
const readable = (s) => Boolean(s) && !/^ac[ow]aa/.test(s);
/* First and last name with no accents, credentials after a comma or bracketed nicknames. */
export const personKey = (first, last) => plain(`${sp(first)} ${sp(last).split(',')[0]}`).replace(/\([^)]*\)/g, ' ').replace(/[^\p{L} ]/gu, ' ').replace(/\s+/g, ' ').trim();
/* No word in common means a profile link pasted on the wrong record, not a person who goes by another name. */
export const sameName = (a, b) => { const x = a.split(' ').filter((w) => w.length > 1); const y = b.split(' ').filter((w) => w.length > 1); return !x.length || !y.length || x.some((w) => y.includes(w)); };
const LEGAL = /\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|plc|lp|llp|the|group|holdings)\b/g;
export const firmKey = (name) => plain(name).replace(/&/g, ' and ').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();
/* Company fields that name no company: never a match for a Zoho Account of the same name. */
const NO_FIRM = new Set(['', 'self employed', 'selfemployed', 'self', 'freelance', 'freelancer', 'independent', 'independent consultant', 'consultant', 'consulting', 'consultancy',
  'confidential', 'stealth', 'stealth startup', 'stealth mode', 'various', 'multiple companies', 'retired', 'none', 'na', 'n a', 'unemployed', 'seeking', 'open to work', 'owner', 'student', '1099']);
export const namesFirm = (name) => !NO_FIRM.has(firmKey(name));
const COMMON = new Set(['independent', 'self', 'global', 'american', 'national', 'first', 'united', 'north', 'south', 'east', 'west', 'digital', 'stealth', 'health', 'tech', 'technology',
  'consulting', 'freelance', 'data', 'cloud', 'smart', 'advanced', 'capital', 'business', 'strategic', 'international', 'premier', 'alliance', 'texas', 'dallas']);
/* The same employer written another way ("Acme" and "Acme Technology Solutions"), so a respelling is not a new job. */
export const sameFirm = (a, b) => {
  const x = firmKey(a); const y = firmKey(b);
  if (x === y) return true;
  if (!x || !y) return false;
  if (Math.min(x.length, y.length) >= 5 && (x.startsWith(y) || y.startsWith(x))) return true;
  const p = x.split(' ')[0]; const q = y.split(' ')[0];
  return p === q && p.length >= 4 && !COMMON.has(p);
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayWords = (iso) => `${MONTHS[Number(str(iso).slice(5, 7)) - 1]} ${Number(str(iso).slice(8, 10))}`;
const newest = (days) => days.filter(Boolean).reduce((a, d) => (d > a ? d : a), '');

export const TEXT = {
  moved: 'New job since graded; the title shows no referral reach',
  ungraded: 'Not graded yet',
  neverWrote: 'Only we have written; no answer yet',
  answered: (iso) => `We answered ${dayWords(iso)}; nothing back since`,
};

/* People whose profile address changed between two exports. Only someone connected before the old export was taken can be
   one: they were in it, so a new address means the same person under another name of the page. Matched on the day they
   connected, among the old rows whose address is gone: first the same name, then whoever of that day fits best (a married
   name, credentials added, a name cut to initials), and nobody when two fit equally. */
export function pairRenamed(oldRows, conns, oldDay) {
  const now = new Set(conns.map((c) => c.s).filter(Boolean));
  const known = new Set(oldRows.map((r) => slugOf(r.url)).filter(Boolean));
  const gone = new Map();
  oldRows.forEach((r) => { const s = slugOf(r.url); if (!sp(r.name) || !s || now.has(s)) return; (gone.get(r.connected) || gone.set(r.connected, []).get(r.connected)).push(r); });
  const waiting = conns.filter((c) => c.s && !known.has(c.s) && c.on && (!oldDay || c.on < oldDay));
  const out = new Map(); const used = new Set();
  const key = (x) => personKey(x.first, x.last);
  const take = (c, r) => { out.set(c.s, r); used.add(r); };
  waiting.forEach((c) => { const k = key(c); const hit = k && (gone.get(c.on) || []).filter((r) => !used.has(r) && key(r) === k); if (hit && hit.length === 1) take(c, hit[0]); });
  /* last name 2, first name 1, the same employer 1, and initials that fit when LinkedIn shows no more than those */
  const near = (c, r) => {
    const a = key(c).split(' '); const b = key(r).split(' '); const z = (x) => x[x.length - 1];
    const words = (a[0].length > 1 && a[0] === b[0] ? 1 : 0) + (a.length > 1 && b.length > 1 && z(a).length > 1 && z(a) === z(b) ? 2 : 0);
    const initials = !words && a.length > 1 && b.length > 1 && a[0][0] === b[0][0] && z(a)[0] === z(b)[0] ? 1 : 0;
    return words + initials + ((words || initials) && namesFirm(c.company) && sameFirm(c.company, r.company) ? 1 : 0);
  };
  waiting.filter((c) => !out.has(c.s)).forEach((c) => {
    const hits = (gone.get(c.on) || []).filter((r) => !used.has(r)).map((r) => [near(c, r), r]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]);
    if (hits.length && (hits.length === 1 || hits[0][0] > hits[1][0])) take(c, hits[0][1]);
  });
  return out;
}

/* Where a conversation stands. A label written for exactly this state of it wins. Otherwise the label on file stands while
   they have written nothing new; when only we wrote since, a reply that was owed is no longer owed. Someone who never
   wrote needs no reading. What is left has not been read, and says so. */
export function standing({ t, prev, label }) {
  if (label && label.last === t.last) return { status: label.status, reply_needed: label.reply_needed === true, met_on: label.met_on || null, note: sp(label.note) || null, respond: sp(label.respond), how: 'read' };
  if (prev && prev.status && prev.status !== 'none' && prev.theirs === t.theirs) {
    if (prev.ours === t.ours) return { ...prev.label, how: 'kept' };
    const owed = prev.label.reply_needed || prev.status === 'they_wrote';
    return { status: prev.status === 'they_wrote' ? 'talking' : prev.status, reply_needed: false, met_on: prev.label.met_on || null,
      note: owed && t.last_out ? TEXT.answered(t.last_out) : prev.label.note, respond: owed ? '' : prev.label.respond, how: 'rule' };
  }
  if (!t.theirs) return { status: 'no_reply', reply_needed: false, met_on: null, note: TEXT.neverWrote, respond: '', how: 'rule' };
  return { status: null, reply_needed: false, met_on: prev && prev.label ? prev.label.met_on || null : null, note: null, respond: '', how: 'unread' };
}

const GRADE = ['fit', 'type', 'client', 'why', 'refer'];
const RESEARCH = ['insider', 'calls', 'last_call', 'call_by', 'co_zoho', 'rel', 'brief', 'outlook'];
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const isShared = (r) => r.shared === true || r.shared === 'true';
const parsed = (v) => { if (!v) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return null; } };

/* One person's network list (mack_network, shruti_network): a row per connection in the export. */
export function mergeNetwork({ who, old, conns, grades = [], threads = [], labels = [], day, mack = null, companies = null }) {
  const mine = conns.filter((c) => c.w === who); const list = []; const seen = new Set();
  mine.forEach((c) => { if (c.s && !seen.has(c.s)) { seen.add(c.s); list.push(c); } });
  const oldDay = newest(old.map((r) => r.export_date));
  const bySlug = new Map(old.map((r) => [slugOf(r.url), r]).filter(([s]) => s));
  const renamed = pairRenamed(old, list, oldDay);
  const graded = new Map(grades.filter((g) => g.w === who).map((g) => [g.s, g]));
  const talk = new Map(threads.filter((t) => t.w === who).map((t) => [t.s, t]));
  const label = new Map(labels.filter((l) => l.w === who).map((l) => [l.s, l]));
  const mackBy = mack ? new Map(mack.map((r) => [slugOf(r.url), r]).filter(([s]) => s)) : null;
  const st = { rows: 0, added: 0, renamed: 0, moved: 0, regraded: 0, ungraded: 0, left: 0, kept_left: 0, shared: 0, read: 0, rule: 0, kept: 0, unread: 0 };
  const aliases = new Map(); const used = new Set(); const rows = [];
  let k = old.reduce((n, r) => Math.max(n, Number(r.k) || 0), -1);
  for (const c of list) {
    const prev = bySlug.get(c.s) || renamed.get(c.s) || null; const g = graded.get(c.s);
    const fresh = { first: sp(c.first), last: sp(c.last), url: c.url, company: sp(c.company), position: sp(c.position), connected: c.on, export_date: day };
    fresh.name = sp(`${fresh.first} ${fresh.last}`);
    const zohoCo = companies ? companies.get(firmKey(c.company)) || null : null;
    let row;
    if (prev) {
      used.add(prev);
      if (!bySlug.has(c.s)) { st.renamed += 1; aliases.set(slugOf(prev.url), c.s); }
      const moved = !sameFirm(prev.company, c.company);
      if (moved) st.moved += 1;
      row = { ...prev, ...fresh };
      if (g) { Object.assign(row, pick(g, GRADE)); st.regraded += 1; } else if (moved && (prev.fit === 'C' || prev.fit === 'X')) Object.assign(row, { why: TEXT.moved, refer: '' });
      if (moved && companies) row.co_zoho = zohoCo;
    } else {
      k += 1; st.added += 1;
      row = { k, ...fresh, ...(g ? pick(g, GRADE) : { fit: 'C', type: 'EMPLOYEE', client: false, why: TEXT.ungraded, refer: '' }),
        ties: null, insider: null, calls: 0, last_call: null, co_zoho: zohoCo, rel: null, call_by: null, brief: null, outlook: null };
      if (!g) st.ungraded += 1;
    }
    if (mackBy) {
      /* Someone both are connected with carries one grade and one set of research, Mack's. */
      const his = mackBy.get(c.s);
      row.shared = Boolean(his);
      if (his) {
        st.shared += 1; Object.assign(row, pick(his, GRADE));
        if (!prev) { Object.assign(row, pick(his, RESEARCH)); if (!g && his.why !== TEXT.ungraded) st.ungraded -= 1; } else if (!row.brief && his.brief) row.brief = his.brief;
      }
      const t = talk.get(c.s); const was = parsed(prev && prev.dm);
      if (t) {
        const s = standing({ t, label: label.get(c.s), prev: was && { status: was.status, ours: was.n_out, theirs: was.n_in, label: was } });
        st[s.how] += 1;
        const d = (v) => (v ? str(v).slice(0, 10) : null);
        row.dm = JSON.stringify({ n_in: t.theirs, n_out: t.ours, first: d(t.first), last: d(t.last), last_in: d(t.last_in), last_out: d(t.last_out),
          status: s.status, reply_needed: s.reply_needed, met_on: s.met_on, note: s.note || '', respond: s.respond || '' });
      } else row.dm = was ? (typeof prev.dm === 'string' ? prev.dm : JSON.stringify(prev.dm)) : null;
    }
    rows.push(row);
  }
  /* A closed account stays in LinkedIn's count with nothing but its day. Mack's list has always carried those rows, so its
     length is his number of connections; Shruti's never did. */
  if (!mackBy) {
    const shape = old.find((r) => !sp(r.name)) || { fit: 'X', type: 'EMPLOYEE', client: false, why: 'Empty profile; no name, title or company', refer: '', ties: null, insider: null, calls: 0, last_call: null, co_zoho: null, rel: null, call_by: null, brief: null, outlook: null };
    mine.filter((c) => !c.s).forEach((c) => { k += 1; rows.push({ ...shape, k, name: '', first: '', last: '', url: '', company: '', position: '', connected: c.on, export_date: day }); });
  }
  /* No longer a connection: off the list, except someone the team really knows, who keeps the row and its old date. */
  old.filter((r) => sp(r.name) && slugOf(r.url) && !used.has(r)).forEach((r) => { st.left += 1; if (r.rel) { st.kept_left += 1; rows.push(r); } });
  st.rows = rows.length;
  return { rows, aliases, stats: st };
}

const TAG_B2B = 'May 2026 - 100 B2B';
export const tagged = (tag, name) => (Array.isArray(tag) ? tag.map((t) => (t && typeof t === 'object' ? t.name : t)) : str(tag).split(',')).map((t) => sp(t)).includes(name);
const listOf = (v) => (Array.isArray(v) ? v : str(v).split(/[;,]/)).map((x) => sp(x)).filter(Boolean);
export const isB2B = (c) => tagged(c.Tag, TAG_B2B);
export const isFN = (c) => listOf(c.Relationship_Type).includes('Founder Network');

/* Their company's contacts in Zoho, for the network lists: how many, and which campaigns they are in. */
export function companyIndex(contacts) {
  const by = new Map();
  contacts.forEach((c) => {
    const a = lookup(c.Account_Name); const k = firmKey(a.name);
    if (!a.name || !namesFirm(a.name)) return;
    const x = by.get(k) || { name: a.name, n: 0, camps: new Set() };
    x.n += 1;
    x.camps.add(isFN(c) ? 'Founder Network' : isB2B(c) ? 'B2B campaign' : tagged(c.Tag, '2026ICP') ? 'ICP campaign' : listOf(c.Relationship_Type).concat(listOf(c.Contact_Types)).includes('Client') ? 'Client' : 'no campaign');
    by.set(k, x);
  });
  const get = by.get.bind(by);
  return { get: (k) => { const x = k ? get(k) : null; return x ? JSON.stringify({ name: x.name, n: x.n, camps: [...x.camps] }) : null; } };
}

/* li_dm: Mack's LinkedIn history with every contact in the B2B campaign or the Founder Network. Their profile link finds
   it, else the connection matchContacts tied to them. */
export function buildDm({ contacts, conns, threads, invites, labels = [], old, matches = [], aliases = new Map(), asOf }) {
  const mine = (rows) => new Map(rows.filter((r) => r.w === 'mack' && r.s).map((r) => [r.s, r]));
  const talk = mine(threads); const con = mine(conns); const inv = mine(invites); const label = mine(labels);
  const was = new Map(old.map((r) => [str(r.contact_id), r])); const tied = new Map(matches.map((m) => [m.id, m.conn.s]));
  const st = { rows: 0, read: 0, rule: 0, kept: 0, unread: 0, owed: 0, by_name: 0 }; const rows = []; const unread = [];
  const has = (s) => Boolean(s) && (talk.has(s) || con.has(s) || inv.has(s));
  contacts.filter((c) => isB2B(c) || isFN(c)).forEach((c) => {
    const link = slugOf(c.LinkedIn); let s = [link, aliases.get(link), tied.get(str(c.id))].find(has) || null;
    if (s && con.has(s) && !sameName(personKey(c.First_Name, c.Last_Name), personKey(con.get(s).first, con.get(s).last))) s = tied.get(str(c.id)) || null;
    const p = was.get(str(c.id)); const t = talk.get(s); const n = con.get(s); const i = inv.get(s);
    /* a request that was accepted, withdrawn or ran out leaves the export; the day it was sent is kept once known */
    const invited = i ? i.at : p ? p.invited_at || null : null;
    if (!t && !n && !invited) return;
    if (s && s === tied.get(str(c.id)) && s !== link && s !== aliases.get(link)) st.by_name += 1;
    const row = { contact_id: str(c.id), msgs: t ? t.msgs : 0, ours: t ? t.ours : 0, theirs: t ? t.theirs : 0, first: t ? t.first : null, last: t ? t.last : null,
      last_in: t ? t.last_in : null, last_out: t ? t.last_out : null, last_from: t ? t.last_from : null, invited_at: invited, invite_note: i ? i.note : p ? p.invite_note ?? null : null,
      connected_on: n ? n.on : null, actual: n ? 'connected' : i ? 'pending' : 'none' };
    if (t) {
      const x = standing({ t, label: label.get(s), prev: p && p.reviewed ? { status: p.status, ours: p.ours, theirs: p.theirs, label: p } : null });
      st[x.how] += 1; if (x.how === 'unread') unread.push(s);
      Object.assign(row, { status: x.status, reply_needed: x.reply_needed, met_on: x.met_on, note: x.note || null, reviewed: x.how !== 'unread' });
    } else Object.assign(row, { status: 'none', reply_needed: false, met_on: null, note: null, reviewed: false });
    if (row.reply_needed) st.owed += 1;
    rows.push({ ...row, as_of: asOf });
  });
  st.rows = rows.length;
  return { rows, stats: st, unread };
}

const NAME = { mack: 'Mack', shruti: 'Shruti' };
/* li_invites: the connection requests each account has out, by Zoho contact, with the day each was sent. LinkedIn's file
   keeps a request after it was accepted (a third of both accounts' on Dec 21, 2026), so it is pending only while that
   account is not connected with them; the day they accepted goes with the others. */
export function pendingInvites({ contacts, conns, invites, meta }) {
  const said = new Map(conns.filter((c) => c.s).map((c) => [`${c.w}/${c.s}`, c.on])); const ids = new Map(); const st = { pending: 0, accepted: 0, in_zoho: 0 };
  contacts.forEach((c) => { const s = slugOf(c.LinkedIn); if (s) ids.set(s, [...(ids.get(s) || []), str(c.id)]); });
  const rows = [];
  invites.forEach((i) => {
    const on = said.get(`${i.w}/${i.s}`); st[on ? 'accepted' : 'pending'] += 1; if (ids.has(i.s)) st.in_zoho += 1;
    (ids.get(i.s) || []).forEach((id) => rows.push({ kind: on ? 'accepted' : 'pending', contact_id: id, who: NAME[i.w], sent: i.at.slice(0, 10), ...(on ? { on } : {}) }));
  });
  return { rows: [...rows, ...meta.map((m) => ({ kind: 'export', who: NAME[m.w], as_of: m.day, connections: m.conns }))], stats: st };
}
/* li_twoway: who wrote to us and was written to, by profile address, for every list that asks whether a contact answered. */
export const twowayRows = ({ twoway, meta }) => [...twoway.map((t) => ({ kind: 'twoway', slug: t.s, who: t.w, n_in: t.n_in, n_out: t.n_out, last_in: t.last_in, last_out: t.last_out })),
  ...meta.map((m) => ({ kind: 'export', who: m.w, as_of: m.day }))];

/* li_outreach: requests by month. An export forgets requests that were withdrawn or ran out, so an old month only shrinks:
   the larger count stands. The standard first message is counted from the messages, which are all there. */
export function mergeMonths(old, now) {
  const by = new Map(old.map((r) => [r.month, { ...r }]));
  now.forEach((r) => {
    const p = by.get(r.month);
    by.set(r.month, p ? { month: r.month, ...Object.fromEntries(['sent', 'sent_note', 'accepted', 'accepted_note', 'opener_sent', 'opener_replied'].map((k) => [k, Math.max(Number(p[k]) || 0, Number(r[k]) || 0)])) } : { ...r });
  });
  return [...by.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/* Which Zoho contact each of Mack's connections is: by profile when the names agree at all, else by the exact first and
   last name when one contact and one connection carry it and both name the same employer. */
export function matchContacts({ contacts, conns, aliases = new Map() }) {
  const mine = conns.filter((c) => c.w === 'mack' && c.s); const bySlug = new Map(mine.map((c) => [c.s, c]));
  const once = (rows, key) => { const m = new Map(); rows.forEach((r) => { const k = key(r); if (k && k.includes(' ')) m.set(k, m.has(k) ? null : r); }); return m; };
  const connKey = (c) => personKey(c.first, c.last); const contactKey = (c) => personKey(c.First_Name, c.Last_Name);
  const byName = once(mine, connKey); const names = once(contacts, contactKey); const out = [];
  contacts.forEach((c) => {
    const s = slugOf(c.LinkedIn); const k = contactKey(c); let by = 'profile';
    let hit = readable(s) ? bySlug.get(s) || bySlug.get(aliases.get(s)) : null;
    if (hit && !sameName(k, connKey(hit))) hit = null;
    if (!hit) {
      const n = names.get(k) ? byName.get(k) : null; const co = lookup(c.Account_Name).name;
      if (n && namesFirm(co) && namesFirm(n.company) && sameFirm(co, n.company)) { hit = n; by = 'name'; }
    }
    if (hit) out.push({ id: str(c.id), conn: hit, by });
  });
  return out;
}

/* wi_mack: Mack's connections who work at a company we are trying to reach. */
export function warmRows({ contacts, accounts, conns, matches }) {
  const target = new Map();
  const add = (id, name) => { const k = firmKey(name); if (id && namesFirm(name) && !/tech transpire|techtranspire|true lean|akhani/.test(k) && !target.has(k)) target.set(k, { id, name: sp(name) }); };
  accounts.filter((a) => tagged(a.Tag, '2026ICP') || tagged(a.Tag, '2026MedicalCourier')).forEach((a) => add(str(a.id), a.Account_Name));
  contacts.filter(isB2B).forEach((c) => { const a = lookup(c.Account_Name); add(a.id, a.name); });
  const zid = new Map(matches.map((m) => [m.conn.s, m.id]));
  return conns.filter((c) => c.w === 'mack' && c.s && target.has(firmKey(c.company))).map((c) => {
    const a = target.get(firmKey(c.company));
    return { Account_Name_id: a.id, Account_Name: a.name, Full_Name: sp(`${c.first} ${c.last}`), Position: sp(c.position), LinkedIn: c.url, Connected_On: c.on, Zoho_Id: zid.get(c.s) || null };
  });
}

const SUPPLY = new Set(['Internal team', 'Advisor', 'Delivery partner', 'Platform provider / vendor']);
/* res_people: everyone either is connected with, for Find a resource. The capability map's facts, the employer's industry
   and the place stay with the person; a new employer takes the industry and place other people there already have. */
export function mergePeople({ old, conns, aliases = new Map(), grades = [], meta }) {
  const people = old.filter((r) => r.kind === 'person'); const bySlug = new Map(people.filter((p) => p.s).map((p) => [str(p.s).toLowerCase(), p]));
  const ci = new Map(); const hq = new Map(); const low = (v) => sp(v).toLowerCase();
  people.forEach((p) => { const k = low(p.c); if (p.ci && !ci.has(k)) ci.set(k, p.ci); if (p.lc && p.lw === 'hq' && k && !hq.has(k)) hq.set(k, [p.lc, p.ls || null]); });
  const back = new Map([...aliases].map(([a, b]) => [b, a])); const ind = new Map(grades.filter((g) => g.ind).map((g) => [g.s, g.ind]));
  const now = new Map();
  for (const w of ['mack', 'shruti']) conns.filter((c) => c.w === w && c.s && sp(`${c.first} ${c.last}`)).forEach((c) => {
    const p = now.get(c.s) || { kind: 'person', s: c.s, n: sp(`${c.first} ${c.last}`), p: sp(c.position), c: sp(c.company), m: null, h: null };
    if (w === 'mack') p.m = c.on || '0000-00-00'; else p.h = c.on || '0000-00-00';
    p.p = p.p || sp(c.position); p.c = p.c || sp(c.company);
    now.set(c.s, p);
  });
  const st = { people: 0, added: 0, moved: 0, left: 0, placed: 0, joined: 0 }; const used = new Set(); const rows = [];
  const place = (p) => {
    const k = low(p.c); const i = ci.get(k) || ind.get(p.s); if (i) p.ci = i;
    const l = hq.get(k); if (l) { p.lc = l[0]; if (l[1]) p.ls = l[1]; p.lw = 'hq'; }
    return p;
  };
  const gap = new Map(old.filter((r) => r.kind === 'unconnected').map((r) => [personKey(r.n, ''), r])); const nowOn = new Set();
  now.forEach((p) => {
    const prev = bySlug.get(p.s) || bySlug.get(back.get(p.s));
    if (prev) {
      used.add(prev); let row = { ...prev, ...p };
      if (!sameFirm(prev.c, row.c)) { st.moved += 1; const { ci: a, lc, ls, lw, ...rest } = row; row = place(rest); }
      rows.push(row);
    } else {
      st.added += 1; const row = place(p); const u = gap.get(personKey(p.n, ''));
      if (u) { st.joined += 1; nowOn.add(u); Object.assign(row, { grp: u.grp, org: u.org || null, caps: u.caps || null }); }
      if (row.ci) st.placed += 1;
      rows.push(row);
    }
  });
  const gone = [];
  people.filter((p) => !used.has(p)).forEach((p) => { if (p.own || !p.s) rows.push(p); else { st.left += 1; if (SUPPLY.has(p.grp)) gone.push({ kind: 'unconnected', n: p.n, org: p.org || p.c || null, grp: p.grp, caps: p.caps || null }); } });
  st.people = rows.length;
  const exp = meta.map((m) => ({ kind: 'export', who: m.w, as_of: m.day, n: conns.filter((c) => c.w === m.w && c.s).length }));
  return { rows: [...exp, ...old.filter((r) => r.kind === 'unconnected' && !nowOn.has(r)), ...gone, ...rows], stats: st };
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/; const PHONE = /(?<![\w-])\+?\(?\d[\d\s().-]{8,}\d(?![\w-])/; const DAY = /^\d{4}-\d\d-\d\d(?:T[\d:.]+Z)?$/;
const OPEN = new Set(['url', 'LinkedIn', 's', 'slug', 'contact_id', 'Zoho_Id', 'Account_Name_id', 'zid', 'brief', 'outlook', 'ties', 'co_zoho', 'dm']);
/* What stops a refresh before anything is pushed: a list that lost a tenth of its rows, or text that must never travel.
   Pending requests come and go in bulk (a round is accepted or withdrawn), so for them a shorter list says nothing. */
export function problems(before, after) {
  const out = [];
  Object.entries(after).forEach(([name, rows]) => {
    if (!Array.isArray(rows) || !rows.length) { out.push(`${name} is empty`); return; }
    const was = (before[name] || []).length;
    if (name !== 'li_invites' && rows.length < was * 0.9) out.push(`${name} went from ${was} rows to ${rows.length}`);
    let bad = 0;
    rows.forEach((r) => Object.entries(r).forEach(([k, v]) => { if (typeof v === 'string' && !OPEN.has(k) && !DAY.test(v) && (EMAIL.test(v) || PHONE.test(v))) bad += 1; }));
    if (bad) out.push(`${name} holds an email address or a phone number in ${bad} place${bad === 1 ? '' : 's'}`);
    if (name === 'li_dm' && rows.some((r) => !/^\d{6,25}$/.test(r.contact_id) || str(r.note).split(/\s+/).length > 15)) out.push('li_dm has a row with a bad contact id or a note over 15 words');
    if (name === 'li_invites' && rows.some((r) => !NAME[str(r.who).toLowerCase()] || !DAY.test(r.kind === 'export' ? r.as_of : r.sent) || (r.kind !== 'export' && !/^\d{6,25}$/.test(r.contact_id)))) out.push('li_invites has a row with no account, no day or a bad contact id');
    if (/_network$/.test(name) && rows.some((r) => !['A', 'B', 'C', 'X'].includes(r.fit) || !r.type)) out.push(`${name} has a row with no grade`);
  });
  return out;
}

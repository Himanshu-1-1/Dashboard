// One record per person in the Chief of Staff bot's history, before anything counts it or shows it (Dec 23, 2026). Pure
// functions, Node standard library; tests/one-person.test.mjs on made-up people. Two things split someone in two:
//
// 1. A merge in Zoho. It keeps one contact and deletes the other. Zoho moves the meetings and the notes across, but the bot
//    goes on tying its person to the contact that is gone, and lists kept by contact id go on naming it, so everything said
//    on that side shows on nobody. On Dec 23, 41 people of the feed with 1,807 messages were tied to a contact that no
//    longer existed, 18 of them people we had spoken with in the last 120 days. `survivors` finds the contact that was kept:
//    the merge itself where we know it (merged_contacts.json), else the one contact that carries their email address, their
//    phone number together with a word of their name, or their exact full name, never when both sides name a company and
//    the two have nothing in common. Checked against the bot's own copy of 149
//    deleted contacts: where exactly one living contact had the same full name (115), an address, a phone or a LinkedIn
//    profile agreed in 26, none disagreed, and 63 more sat at the same company. Nobody is guessed between two.
//
// 2. A second record. The bot can hold someone under their name and again under an address a booking used. The build ties
//    both to one contact (feed_derive.mjs, matchPeople), but the pages that open the history itself read one record per
//    contact, so half of it was missing from their brief. Everything a second record took part in moves to the first.
//
// A history that is right already comes back as the same object, so running this twice changes nothing.
import { readFileSync } from 'node:fs';
import { EMAIL_FIELDS, OUR_REL, emailsOf, isEmail, matchPeople, normName } from './feed_derive.mjs';

const str = (v) => (v == null ? '' : String(v));
const digits = (v) => { const d = str(v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const wordsOf = (v) => normName(v).split(/[ '-]+/).filter((w) => w.length >= 3);
const fullName = (c) => normName(c.Full_Name || `${str(c.First_Name)} ${str(c.Last_Name)}`);
const COMMON_FIRM = /^(?:the|and|for|inc|llc|ltd|llp|corp|company|group|consulting|consultants|solutions|services|technologies|technology|partners|global|systems|international|holdings|enterprises)$/;
const firmWords = (v) => normName(v && typeof v === 'object' ? v.name : v).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !COMMON_FIRM.test(w));
/* two companies known by name that have no word in common */
const otherFirm = (a, b) => a.length > 0 && b.length > 0 && !a.some((w) => b.includes(w));

/* Merges made through the connector, as [the contact that is gone, the contact that was kept]. Record ids only: this file is
   public. A pair waits quietly until its first contact is really gone. */
export const knownMerges = () => JSON.parse(readFileSync(new URL('./merged_contacts.json', import.meta.url), 'utf8')).pairs;

/* Which living contact each contact that is gone became: Map gone id -> { to, by }. `named` is any other list that holds the
   gone id beside a name. Without a list of contacts nothing can be called gone. */
export function survivors({ contacts, feed, pairs = [], named = [] }) {
  const out = new Map(); const living = new Set(); const byEmail = new Map(); const byPhone = new Map(); const byName = new Map(); const nameOf = new Map(); const firmOf = new Map();
  const add = (m, k, id) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  for (const c of contacts || []) {
    const id = str(c.id); if (!id) continue;
    living.add(id); nameOf.set(id, fullName(c)); firmOf.set(id, firmWords(c.Account_Name));
    for (const f of EMAIL_FIELDS) if (isEmail(c[f])) add(byEmail, str(c[f]).trim().toLowerCase(), id);
    for (const f of ['Phone', 'Mobile']) add(byPhone, digits(c[f]), id);
    if (nameOf.get(id).includes(' ')) add(byName, nameOf.get(id), id);
  }
  if (!living.size) return out;
  const kept = new Map(pairs.map(([gone, to]) => [str(gone), str(to)]));
  const follow = (id) => { let x = id; for (let i = 0; i < 10 && kept.has(x); i += 1) { x = kept.get(x); if (living.has(x)) return x; } return null; };
  const put = (id, to, by) => { if (id && to && !living.has(id) && !out.has(id)) out.set(id, { to, by }); };
  for (const id of kept.keys()) put(id, follow(id), 'merge');
  /* one contact, or the one of several that carries their exact name */
  const only = (ids, name) => { const a = [...ids]; if (a.length === 1) return a[0]; const same = a.filter((z) => nameOf.get(z) === name); return same.length === 1 ? same[0] : null; };
  const called = (name, firm) => {
    const ids = name.includes(' ') ? byName.get(name) : null; if (!ids || ids.size !== 1) return null;
    const [id] = ids; return otherFirm(firmWords(firm), firmOf.get(id)) ? null : id;
  };
  for (const p of (feed && feed.people) || []) {
    const id = str(p && p.zoho_id); if (!id || living.has(id) || out.has(id)) continue;
    const name = isEmail(p.name) ? '' : normName(p.name);
    const mails = new Set(emailsOf(p).flatMap((e) => [...(byEmail.get(e) || [])]));
    put(id, only(mails, name), 'email');
    const words = wordsOf(name);
    const phones = new Set((p.ids || []).filter((x) => Array.isArray(x) && /phone/i.test(str(x[0]))).flatMap((x) => [...(byPhone.get(digits(x[1])) || [])]).filter((z) => wordsOf(nameOf.get(z)).some((w) => words.includes(w))));
    if (!mails.size) put(id, only(phones, name), 'phone');
    if (!mails.size && !phones.size) put(id, called(name, p.org), 'name');
  }
  for (const r of named) { const id = str(r && r.id); if (id && !living.has(id) && !out.has(id)) put(id, called(normName(r.name), r.firm), 'name'); }
  return out;
}

const known = (v) => str(v) && str(v) !== 'unknown';
/* two records of one person as one: the first stands, the second fills what it lacks */
function together(a, b) {
  const ids = new Map([...(a.ids || []), ...(b.ids || [])].map((x) => [JSON.stringify(x), x]));
  const out = { ...b, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v != null && v !== '')), ids: [...ids.values()] };
  if (isEmail(a.name) && b.name && !isEmail(b.name)) out.name = b.name;
  if (!known(a.rel) && known(b.rel)) out.rel = b.rel;
  if (a.memory && b.memory && a.memory !== b.memory) out.memory = `${a.memory}\n\n${b.memory}`;
  return out;
}

/* The feed with one record per Zoho Contact, tied to a contact that exists. `gone` is what `survivors` found, for the lists
   kept outside the feed (`repoint`). */
export function onePerson(feed, contacts, opts = {}) {
  const none = { feed, gone: new Map(), joined: { relinked: 0, by: {}, copies: 0, tied: 0 } };
  if (!feed || !Array.isArray(feed.people)) return none;
  const gone = survivors({ contacts, feed, pairs: opts.pairs, named: opts.named });
  const own = new Set((contacts || []).map((c) => str(c.id)));
  if (!own.size) return none;
  const straight = new Set(feed.people.filter((p) => p && own.has(str(p.zoho_id))).map((p) => p.id));
  const by = {}; let relinked = 0;
  let people = feed.people.map((p) => {
    const g = p && p.zoho_id ? gone.get(str(p.zoho_id)) : null;
    if (!g) return p;
    relinked += 1; by[g.by] = (by[g.by] || 0) + 1;
    return { ...p, zoho_id: g.to };
  });
  const match = matchPeople({ ...feed, people }, contacts);
  const groups = new Map();
  for (const p of people) {
    const m = p && !OUR_REL.has(p.rel) ? match.get(p.id) : null;
    if (!m || !own.has(m.zid)) continue;
    if (!groups.has(m.zid)) groups.set(m.zid, []);
    groups.get(m.zid).push(p);
  }
  const moved = new Map(); const now = new Map(); const how = {}; let tied = 0;
  for (const [zid, list] of groups) {
    if (list.length < 2 && str(list[0].zoho_id) === zid) continue;
    /* the record the bot itself tied to this contact stands, then one with a name, then the first */
    const rank = (p) => (straight.has(p.id) ? 0 : 2) + (isEmail(p.name) ? 1 : 0);
    const [first, ...rest] = [...list].sort((a, b) => rank(a) - rank(b));
    if (!list.some((p) => str(p.zoho_id) === zid)) tied += 1;
    for (const p of list) if (str(p.zoho_id) !== zid) { const { by: b } = match.get(p.id); how[b] = (how[b] || 0) + 1; }
    /* `was`: the ids it was known by, for whoever knows someone by the bot's id (scripts/ops_team.json) */
    const was = [...(first.was || []), ...rest.flatMap((p) => [p.id, ...(p.was || [])])];
    now.set(first.id, { ...rest.reduce((a, b) => together(a, b), first), zoho_id: zid, ...(was.length ? { was } : {}) });
    for (const p of rest) moved.set(p.id, first.id);
  }
  if (!relinked && !now.size) return { ...none, gone };
  people = people.filter((p) => !p || !moved.has(p.id)).map((p) => (p && now.get(p.id)) || p);
  const to = (id) => moved.get(id) || id;
  const inIt = (p) => Array.isArray(p) && p.some((x) => moved.has(Array.isArray(x) ? x[0] : x));
  /* someone on one message under both records was there once, as its sender if either was */
  const parts = (p) => {
    const at = new Map(); const out = [];
    for (const x of p) {
      const pair = Array.isArray(x); const id = to(pair ? x[0] : x); const k = at.get(id);
      if (k === undefined) { at.set(id, out.length); out.push(pair ? [id, ...x.slice(1)] : id); } else if (pair && (x[1] === 'sender' || x[1] === 'from') && out[k][1] !== 'sender') out[k] = [id, ...x.slice(1)];
    }
    return out;
  };
  const move = (rows, ...fields) => (Array.isArray(rows) && moved.size ? rows.map((r) => {
    if (!r) return r;
    const p = inIt(r.p); const f = fields.filter((k) => moved.has(r[k]));
    return p || f.length ? { ...r, ...(p ? { p: parts(r.p) } : {}), ...Object.fromEntries(f.map((k) => [k, to(r[k])])) } : r;
  }) : rows);
  return {
    feed: { ...feed, people, items: move(feed.items, 'from'), commitments: move(feed.commitments, 'owner', 'who'), partner_notes: move(feed.partner_notes, 'pid'), meetings: move(feed.meetings) },
    gone, moved, joined: { relinked, by, copies: moved.size, tied, how },
  };
}
const BY = { merge: 'a merge we know of', email: 'their address', phone: 'their phone', name: 'their full name' };
export const onePersonLine = (j) => `One record per person: ${j.relinked} people were tied to a contact that is gone from Zoho and now stand on the one that was kept${j.relinked ? ` (${Object.entries(j.by).map(([k, n]) => `${n} by ${BY[k]}`).join(', ')})` : ''}; ${j.copies} second records joined to the first; ${j.tied} people the bot had not tied to any contact are on theirs${Object.keys(j.how || {}).length ? `; the records it had not tied were by ${Object.entries(j.how).map(([k, n]) => `${HOW[k] || k} ${n}`).join(', ')}` : ''}.`;
const HOW = { email: 'the address they used', name: 'their name at the same company', phone: 'their phone', address: 'their name with the same mailbox name at their firm', domain: 'their name at their own or their company\'s email domain', alias: 'a meeting they share' };

/* ---------- lists kept by contact id outside the feed ---------- */
const newest = (r) => Math.max(0, ...Object.entries((r && r.last) || {}).filter(([k]) => k !== 'zoho_activity').map(([, x]) => Date.parse(x && x.at) || 0));
function digests(a, b) {
  const last = { ...(a.last || {}) };
  for (const [src, x] of Object.entries(b.last || {})) if (!last[src] || (Date.parse(x.at) || 0) > (Date.parse(last[src].at) || 0)) last[src] = x;
  return { ...a, n: (Number(a.n) || 0) + (Number(b.n) || 0), open: (Number(a.open) || 0) + (Number(b.open) || 0), last, line: (newest(b) > newest(a) && b.line) || a.line || b.line || '' };
}
/* `one` says what there is only one of per contact; the kept contact's own row stands, unless `join` puts the two together. */
const LISTS = {
  cos_digest: { id: 'zoho_id', one: () => '', join: digests },
  ff_summaries: { id: 'zid', one: (r) => str(r.ff), key: (r) => `${str(r.ff)}|${str(r.zid)}` },
  fn_drafts: { id: 'zid', one: (r) => str(r.kind_row) },
  meet_briefs: { id: 'zid', one: (r) => str(r.kind) },
  missed_read: { id: 'key', pre: 'z:', one: (r) => str(r.kind_row) },
  deal_signals: { id: 'zid' },
  b2b_briefs: { id: 'zoho_id', one: () => '' },
  li_dm: { id: 'contact_id', one: () => '' },
  li_invites: { id: 'contact_id', one: (r) => `${str(r.kind)}|${str(r.who)}` },
  fn_tg_people: { id: 'zoho_id' },
  fn_tg_matches: { id: 'zid' },
  fn_outlook: { id: 'key', one: () => '' },
  fn_reach: { id: 'zoho_id', one: () => '' },
  res_people: { id: 'zid' },
  sheet_followups: { id: 'cid' },
  sheet_twoway: { id: 'cid' },
};
/* the contact a row is about; a row about someone who is no contact (missed_read's `p:`) is about none */
const idIn = (r, rule) => { const v = str(r && r[rule.id]); return !rule.pre ? v : v.startsWith(rule.pre) ? v.slice(rule.pre.length) : ''; };
/* rows of one list with every contact that is gone replaced by the one that was kept; the same array when none is named */
export function repointRows(rows, gone, rule) {
  if (!Array.isArray(rows) || !gone || !gone.size) return rows;
  const pre = rule.pre || ''; const idOf = (r) => idIn(r, rule);
  if (!rows.some((r) => gone.has(idOf(r)))) return rows;
  const slot = (id, r) => `${id}|${rule.one(r)}`;
  const at = new Map(); const out = [];
  if (rule.one) for (const r of rows) if (idOf(r) && !gone.has(idOf(r))) { at.set(slot(idOf(r), r), out.length); out.push(r); } else if (!gone.has(idOf(r))) out.push(r);
  for (const r of rows) {
    const g = gone.get(idOf(r));
    if (!g) { if (!rule.one) out.push(r); continue; }
    const next = { ...r, [rule.id]: pre + g.to };
    if (rule.key) next.key = rule.key(next);
    if (!rule.one) { out.push(next); continue; }
    const k = slot(g.to, next); const had = at.get(k);
    if (had === undefined) { at.set(k, out.length); out.push(next); } else if (rule.join) out[had] = rule.join(out[had], next);
  }
  return out;
}
/* Every list above that `lists` holds, corrected in place; says how many rows named a contact that is gone. `moved` is what
   `onePerson` did with the bot's own record ids, which its one-line digest carries too. */
export function repoint(lists, gone, moved = new Map()) {
  let rows = 0;
  if (lists && moved.size && Array.isArray(lists.cos_digest)) lists.cos_digest = lists.cos_digest.map((r) => (r && moved.has(r.pid) ? { ...r, pid: moved.get(r.pid) } : r));
  for (const [name, rule] of Object.entries(LISTS)) {
    const list = lists && lists[name]; if (!Array.isArray(list)) continue;
    const next = repointRows(list, gone, rule);
    if (next === list) continue;
    rows += list.filter((r) => gone.has(idIn(r, rule))).length;
    lists[name] = next;
  }
  return rows;
}
export const listRule = (name) => LISTS[name];
/* the lists that hold a gone contact's id beside a name, for `survivors` */
export const namedIn = (lists) => [
  ...((lists && lists.fn_tg_people) || []).map((r) => ({ id: r && r.zoho_id, name: r && r.name })),
  ...((lists && lists.res_people) || []).map((r) => ({ id: r && r.zid, name: r && r.n, firm: r && r.c })),
];

// Who somebody is: which Zoho Contact each person in the bot's history is (moved out of scripts/feed_derive.mjs, Dec 29, 2026,
// unchanged). The bot's own link first; where it has none, an exact email address that one Contact carries, a full name at the
// same company, their own phone with their first name, or their full name at their firm's address. A name alone never does.
// Every source that knows people only by an address goes through this, so all of them mean the same person.
// Pure functions, Node standard library only; tests in tests/feed-derive.test.mjs on made-up people.
import { createRequire } from 'node:module';

const { mailboxReads } = createRequire(import.meta.url)('../artifact/follow-rank.js');
export const OUR_REL = new Set(['internal', 'self']);
const str = (v) => (v == null ? '' : String(v));
export const normName = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ').split(',')[0]
  .replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
export const normCo = (v) => normName(v).replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|technologies|technology|solutions|group|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
const EMAIL_RE = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
export const isEmail = (v) => EMAIL_RE.test(str(v).trim());
const lookupName = (v) => (v && typeof v === 'object' ? str(v.name) : str(v));

/* A name to show for someone the bot knows only by an address: "Dana Toll at northquay.com", never the address itself. The
   whole of the mailbox name, since the last name is what tells two people with one first name apart. */
export function showName(p) {
  const n = str(p && p.name).trim();
  if (!isEmail(n)) return n || 'Someone';
  const [local, domain] = n.split('@');
  const words = local.split('+')[0].split(/[._-]+/).map((w) => w.replace(/\d+/g, '')).filter(Boolean).slice(0, 3);
  return `${(words.length ? words : [local]).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} at ${domain}`;
}
export const emailsOf = (p) => {
  const out = new Set();
  for (const i of (p && p.ids) || []) if (Array.isArray(i) && i[0] === 'email' && isEmail(i[1])) out.add(str(i[1]).trim().toLowerCase());
  if (isEmail(p && p.name)) out.add(str(p.name).trim().toLowerCase());
  return [...out];
};

/* The bot can hold one person twice: once under their name, tied to their Zoho Contact, and once under an address a
   booking or an invite used, tied to nothing (or to a Lead). The second copy is the same person when it sits on a
   meeting with the first, the address is at that Contact's company (one of the Contact's own email domains, or a domain
   that reads as the company's name), and its mailbox name reads as theirs (mailboxReads in artifact/follow-rank.js).
   Never across companies, never for a free mailbox, never without a shared meeting. */
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail)\./i;
const alnum = (v) => str(v).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');
/* an email domain that spells the company's name, or part of it */
const namesFirm = (domain, co) => { const core = alnum(domain.split('.').slice(0, -1).join('.')); return core.length >= 4 && co.length >= 4 && (co.includes(core) || core.includes(co)); };
export function sameAsContact(address, h) {
  if (!h || !isEmail(address)) return false;
  const [local, domain] = str(address).trim().toLowerCase().split('@');
  if (FREE_MAIL.test(domain)) return false;
  if (!h.domains.has(domain) && !namesFirm(domain, h.co)) return false;
  return mailboxReads(local, h.name);
}

/* The addresses a Zoho Contact carries. Additional Email 1 and 2 are the layout's fields for someone's other work
   address (Dec 17, 2026: a partner who had changed employer joined from the new address, which Zoho held nowhere);
   Secondary Email exists in Zoho but is on no layout, so nothing can be saved to it. */
export const EMAIL_FIELDS = ['Email', 'Personal_Email', 'Additional_Email_1', 'Additional_Email_2', 'Secondary_Email'];
const tenDigits = (v) => { const d = str(v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const nameWords = (v) => normName(v).split(/[ '-]+/).filter((w) => w.length >= 3);
/* the words before the @, when they are a person's own and not an office's */
const boxOf = (e) => { const l = str(e).trim().toLowerCase().split('@')[0]; return l.length >= 6 && !/^(?:info|admin|office|contact|sales|support|hello|billing|accounts?|careers?|recruit\w*|jobs|team|success|service\w*|noreply|no-reply)\b/.test(l) ? l : ''; };
const workDomains = (p) => emailsOf(p).map((e) => e.split('@')[1]).filter((d) => d && !FREE_MAIL.test(d));
/* two email domains of one firm: their own words begin alike (acme.com and acme-na.com, acme.co and acmegroup.com) */
const firmWord = (d) => { const l = d.split('.').slice(0, -1); if (l.length > 1 && /^(?:co|com|net|org|ac)$/.test(l[l.length - 1])) l.pop(); return (l.pop() || '').split('-')[0]; };
const oneFirm = (a, b) => { const x = firmWord(a); const y = firmWord(b); return Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)); };
const workBoxes = (list) => list.map((e) => [boxOf(e), str(e).trim().toLowerCase().split('@')[1]]).filter(([l, d]) => l && d && !FREE_MAIL.test(d));
export function matchPeople(feed, contacts) {
  const byEmail = new Map(); const byName = new Map(); const byPhone = new Map(); const boxes = new Map(); const known = new Set(); const hint = new Map();
  const add = (m, k, id) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  for (const c of contacts || []) {
    const id = str(c.id); if (!id) continue;
    known.add(id);
    for (const f of EMAIL_FIELDS) if (isEmail(c[f])) add(byEmail, str(c[f]).trim().toLowerCase(), id);
    const name = normName(c.Full_Name || `${str(c.First_Name)} ${str(c.Last_Name)}`);
    if (name.split(' ').length >= 2) add(byName, name, { id, co: normCo(lookupName(c.Account_Name)) });
    for (const f of ['Phone', 'Mobile']) add(byPhone, tenDigits(c[f]), id);
    boxes.set(id, workBoxes(EMAIL_FIELDS.map((f) => c[f]).filter(isEmail)));
    hint.set(id, { name, co: alnum(normCo(lookupName(c.Account_Name))),
      domains: new Set(EMAIL_FIELDS.map((f) => (isEmail(c[f]) ? str(c[f]).trim().toLowerCase().split('@')[1] : '')).filter((d) => d && !FREE_MAIL.test(d))) });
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
    if (named.length === 1) { out.set(p.id, { zid: named[0].id, by: 'name' }); continue; }
    /* The bot can hold someone twice, and the second record names no company (Dec 24, 2026: a message was written that said
       sorry for a silence to someone met the week before). Their own phone number with their first name says who it
       is, and so does their full name with the same words before the @ at another domain of the same firm. A name alone
       never does, nor a name with an address made of it: two people can both be first.last at two companies. */
    const rung = new Set((p.ids || []).filter((x) => Array.isArray(x) && /phone/i.test(str(x[0]))).flatMap((x) => [...(byPhone.get(tenDigits(x[1])) || [])])
      .filter((id) => { const [first] = nameWords((hint.get(id) || {}).name); return first && nameWords(p.name).includes(first); })); /* the first name: a family can share the last one and the phone */
    if (rung.size === 1) { out.set(p.id, { zid: [...rung][0], by: 'phone' }); continue; }
    const mine = workBoxes(emailsOf(p));
    const boxed = mine.length ? [...(byName.get(normName(p.name)) || [])].filter((x) => mine.some(([l, d]) => boxes.get(x.id).some(([k, at]) => k === l && oneFirm(at, d)))) : [];
    if (boxed.length === 1) out.set(p.id, { zid: boxed[0].id, by: 'address' });
  }
  /* and so does their full name at an email domain that is already theirs, on the contact or on a record tied above (one
     person can write from two mailboxes of one firm), or that spells the company Zoho has for them */
  const home = new Map([...hint].map(([id, h]) => [id, new Set(h.domains)]));
  for (const p of (feed && feed.people) || []) { const m = out.get(p.id); if (m && home.has(m.zid)) for (const d of workDomains(p)) home.get(m.zid).add(d); }
  for (const p of (feed && feed.people) || []) {
    if (out.has(p.id) || OUR_REL.has(p.rel) || isEmail(p.name)) continue;
    const at = workDomains(p);
    const homed = at.length ? [...(byName.get(normName(p.name)) || [])].filter((x) => at.some((d) => home.get(x.id).has(d) || namesFirm(d, hint.get(x.id).co))) : [];
    if (homed.length === 1) out.set(p.id, { zid: homed[0].id, by: 'domain' });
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

/* Who somebody is, for a list that may show people we have in no CRM: `m` is what matchPeople says about them. */
export const personRow = (p, m) => ({ zid: m ? m.zid : null, by: m ? m.by : null, pid: p.id, name: showName(p), org: str(p.org).slice(0, 80) || null, rel: str(p.rel) || 'unknown', lead: Boolean(p.zoho_lead) && !m });

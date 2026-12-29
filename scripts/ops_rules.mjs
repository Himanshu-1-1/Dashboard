// The rules of the hourly ops job (scripts/ops_scan.mjs; Round 2, Hemang, Dec 11, 2026), kept apart from its network
// and file work so they can be tested on synthetic data (tests/ops-rules.test.mjs).
//
//   tasks        a teammate's own work: their WhatsApp chats read for what was asked of them or what they said they
//                would do, the commitments the Chief of Staff bot found on their calls, and their Jira issues.
//   finance      automated finance and e-signature mail (the laptop feed's inbox branch): bills to pay, payments in
//                and out, tax notices; never employee or contractor pay.
//   legal        open legal items from that mail, from the team's email threads about agreements and from the legal
//                team's chat, each with a suggested priority.
//   finished     signed client deals whose client's recent messages read as if the work is done, so no invoice goes
//                out before the team confirms it; the accountant sees the conclusion only.
//
// Nothing here calls a model or the network. Node standard library only.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { personSlug } from '../backend/scope.js';
import { keepFacts, noLinks, noMarks, numberFor } from './scrub_rules.mjs';

const A = createRequire(import.meta.url)('../artifact/apps.js'); /* what each app brings, and what it is called */

export { personSlug };
const DAY = 864e5;
const TZ = 'America/Chicago';
const str = (v) => (v == null ? '' : String(v));
export const sha = (v, n = 16) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, n);
/* Text compared for a quote check: case, accents, quote marks and punctuation do not matter. */
export const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/* Links, addresses and long digit runs (phone and account numbers) out; dates, amounts and short numbers stay. */
export const scrubKeep = (t) => keepFacts(noLinks(noMarks(t)), (s) => s.replace(/\+?\(?\d(?:[\s().\-\u2010-\u2015\u2212]{0,2}\d){8,}/g, numberFor))
  .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const looksNumber = (s) => /^\+?[\d\s().-]{7,}$/.test(str(s).trim());
/* A WhatsApp chat is named by its group name; a direct chat may be named by a phone number, which never goes out. */
export const chatLabel = (name) => (!str(name).trim() || looksNumber(name) ? 'a direct chat' : scrubKeep(name).slice(0, 80));
export const quoteIn = (hay, quote) => { const q = norm(quote); return q.length >= 8 && norm(hay).includes(q); };
const ctStamp = (at) => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
export const ctDay = (at) => ctStamp(at).slice(0, 10);
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(str(s)) && !Number.isNaN(Date.parse(s + 'T12:00:00Z'));
/* A due date as the bot keeps it: a plain day stays that day; a time of exactly midnight UTC is a day kept without its
   time, so it is that day, never the evening before in Central time; any other time is its Central-time day. */
export const dueDay = (v) => {
  const s = str(v).trim();
  if (isDay(s)) return s;
  if (/^\d{4}-\d\d-\d\d[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?$/.test(s) && isDay(s.slice(0, 10))) return s.slice(0, 10);
  return ctDay(s);
};

/* ---------- the team ---------- */
/* scripts/ops_team.json keeps the bot's person ids and Jira account ids only as this hash, so the public repo carries
   no internal identifier; the feed's people are hashed once to find them. A value that is not a 16-hex hash is taken
   as a plain id (the tests use plain ids). */
export const idHash = (id) => sha('cc-ops-team|' + str(id), 16);
const HASHED = /^[0-9a-f]{16}$/;
export function teamOf(raw, feed) {
  const list = raw && Array.isArray(raw.people) ? raw.people : [];
  const byHash = new Map();
  /* a second record of someone is joined to their first when the feed is opened (integration/people.mjs), under `was` */
  for (const p of (feed && feed.people) || []) for (const id of [p.id, ...(p.was || [])]) byHash.set(idHash(id), String(p.id));
  return list.map((p) => {
    const logins = (Array.isArray(p.logins) ? p.logins : []).map(str).filter(Boolean);
    const show = str(p.show).trim() || logins[logins.length - 1] || '';
    const pids = new Set((p.bot || []).map(str).filter(Boolean).map((v) => (HASHED.test(v) ? byHash.get(v) : v)).filter(Boolean));
    return { show, logins, slugs: [...new Set(logins.map(personSlug).filter(Boolean))], pids, jira: new Set((p.jira || []).map(str).filter(Boolean)), names: new Set([show, ...logins].map(norm).filter(Boolean)) };
  }).filter((p) => p.slugs.length && p.show);
}

/* Who wrote a message, as the model is shown it: a teammate by their name, anyone else by the bot's name for them,
   never an address or a number. */
export function namer(feed, team) {
  const people = new Map((feed.people || []).map((p) => [p.id, p]));
  const teamName = new Map();
  team.forEach((t) => t.pids.forEach((pid) => teamName.set(pid, t.show)));
  return (pid) => {
    if (!pid) return 'Someone';
    if (teamName.has(pid)) return teamName.get(pid);
    const p = people.get(pid);
    const n = str(p && p.name).trim();
    if (!n || /@/.test(n) || looksNumber(n)) return 'Someone';
    return n.split(/\s+/).slice(0, 3).join(' ');
  };
}
const textOf = (it) => scrubKeep([str(it.text), ...((it.img || []).map((i) => str(i && i.text)))].filter((s) => s.trim()).join(' | '));

/* A chat as lines, oldest first, the newest kept when it is long. */
function chatText(items, nameOf, maxChars) {
  const lines = [];
  let size = 0; let cut = 0;
  for (const it of items) {
    const t = textOf(it);
    if (!t) continue;
    const line = `[${ctStamp(it.at)}] ${nameOf(it.from)}: ${t.slice(0, 1500)}`;
    if (size + line.length > maxChars) { cut += 1; continue; }
    lines.push(line); size += line.length + 1;
  }
  return { text: lines.reverse().join('\n'), n: lines.length, cut };
}
const windowed = (feed, src, nowMs, days) => {
  const from = nowMs - days * DAY;
  return (feed.items || []).filter((it) => it.src === src && it.ck && Date.parse(it.at) >= from && Date.parse(it.at) <= nowMs + DAY);
};

/* The WhatsApp chats a teammate took part in lately, or where someone on our side named them, each as text for the
   model. feed.items are newest first. */
export function chatChunks(feed, person, team, nowMs, { days = 30, maxChars = 14000 } = {}) {
  const nameOf = namer(feed, team);
  const rel = new Map((feed.people || []).map((p) => [p.id, p.rel]));
  const oursPid = (pid) => rel.get(pid) === 'internal' || rel.get(pid) === 'self' || team.some((t) => t.pids.has(pid));
  const first = norm(person.show).split(' ')[0];
  const named = first.length >= 3 ? new RegExp(`\\b${first}\\b`, 'i') : null;
  const byCk = new Map();
  const mine = new Set();
  for (const it of windowed(feed, 'whatsapp', nowMs, days)) {
    if (!byCk.has(it.ck)) byCk.set(it.ck, []);
    byCk.get(it.ck).push(it);
    if (person.pids.has(it.from) || (it.p || []).some(([pid]) => person.pids.has(pid))) mine.add(it.ck);
    else if (named && oursPid(it.from) && named.test(norm(it.text))) mine.add(it.ck);
  }
  const names = feed.chat_names || {};
  return [...mine].map((ck) => {
    const items = byCk.get(ck);
    const c = chatText(items, nameOf, maxChars);
    return { ck, chat: chatLabel(names[ck] || items[0].chat), text: c.text, n: c.n, cut: c.cut, last: items[0].at, hash: sha(c.text) };
  }).filter((c) => c.n).sort((a, b) => str(b.last).localeCompare(str(a.last)));
}

/* A chat by its name (the legal team's own group), whoever took part. */
export function namedChats(feed, team, nowMs, re, { days = 30, maxChars = 14000 } = {}) {
  const nameOf = namer(feed, team);
  const names = feed.chat_names || {};
  const byCk = new Map();
  for (const it of windowed(feed, 'whatsapp', nowMs, days)) {
    const name = str(names[it.ck] || it.chat);
    if (!re.test(name) || looksNumber(name)) continue;
    if (!byCk.has(it.ck)) byCk.set(it.ck, []);
    byCk.get(it.ck).push(it);
  }
  return [...byCk.entries()].map(([ck, items]) => {
    const c = chatText(items, nameOf, maxChars);
    return { ck, chat: chatLabel(names[ck] || items[0].chat), text: c.text, n: c.n, last: items[0].at, hash: sha(c.text) };
  }).filter((c) => c.n);
}

/* What the model said a teammate has to do in one chat, kept only where its quote is in the chat. */
export function tasksFromChat(out, chunk, slug, nowMs) {
  const list = out && Array.isArray(out.tasks) ? out.tasks : [];
  const seen = new Set();
  const rows = [];
  for (const t of list.slice(0, 20)) {
    const quote = str(t && t.quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 300);
    const title = scrubKeep(t && t.task).replace(/\s*[—–]\s*/g, ', ').slice(0, 160);
    if (!title || !quoteIn(chunk.text, quote)) continue;
    /* the chat's own key never goes into a task's key: it can hold a phone number, and the key is stored with a tick */
    const k = `${slug}|wa:${sha(str(chunk.ck), 10)}:${sha(norm(quote), 10)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const doneQ = str(t && t.done_quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 300);
    const done = t && t.status === 'done' && quoteIn(chunk.text, doneQ);
    const date = isDay(t && t.date) ? t.date : ctDay(chunk.last);
    rows.push({ owner: slug, key: k, src: 'whatsapp', chat: chunk.chat, title, quote: scrubKeep(quote), date, at: date, due: isDay(t && t.due) ? t.due : '', status: done ? 'done' : 'open', done_quote: done ? scrubKeep(doneQ) : undefined, stale: nowMs - Date.parse(date + 'T12:00:00Z') > 45 * DAY || undefined });
  }
  return rows;
}

/* The bot's own commitments for a teammate (it finds them in calls, Telegram and email). WhatsApp is read from the
   chats themselves above, so its WhatsApp commitments are left out here. */
export function commitmentTasks(feed, person, slug, nowMs, { doneDays = 14, staleDays = 45 } = {}) {
  const items = new Map((feed.items || []).map((it) => [it.id, it]));
  const nameOf = namer(feed, []);
  const out = [];
  for (const c of feed.commitments || []) {
    if (!c.owner || !person.pids.has(c.owner)) continue;
    const it = c.iid ? items.get(c.iid) : null;
    if (it && it.src === 'whatsapp') continue; /* those chats are read themselves (chatChunks) */
    const open = c.status === 'open';
    const doneAt = Date.parse(c.upd || c.at);
    if (!open && !(c.status === 'done' && nowMs - doneAt <= doneDays * DAY)) continue;
    const kind = A.call(it) ? 'call' : A.insideOnly(it) ? 'telegram' : A.email(it) ? 'email' : 'note'; /* `telegram` is the team's own chat, on the task lists */
    const at = str(c.at);
    out.push({
      /* the dashboard ticks a task by its key, which must stay within letters, digits and a few marks */
      owner: slug, key: `${slug}|cm:${/^[A-Za-z0-9_-]{1,60}$/.test(str(c.id)) ? str(c.id) : sha(str(c.id), 12)}`, src: kind, title: scrubKeep(c.text).slice(0, 200), quote: c.quote ? scrubKeep(c.quote).slice(0, 300) : undefined,
      about: it && it.title ? scrubKeep(it.title).slice(0, 120) : undefined, for: c.who ? nameOf(c.who) : undefined,
      date: ctDay(at), at, due: c.due ? dueDay(c.due) : '', status: open ? 'open' : 'done', stale: open && nowMs - Date.parse(at) > staleDays * DAY ? true : undefined,
    });
  }
  return out;
}

/* Jira issues assigned to the team, by account id, else by name. */
export function jiraTasks(issues, team, site) {
  const byName = new Map();
  team.forEach((t) => t.names.forEach((n) => byName.set(n, t)));
  const firsts = new Map();
  team.forEach((t) => { const f = norm(t.show).split(' ')[0]; firsts.set(f, firsts.has(f) ? null : t); });
  const out = [];
  for (const is of issues || []) {
    const f = (is && is.fields) || {};
    const a = f.assignee || {};
    const dn = norm(a.displayName);
    const acc = str(a.accountId);
    const person = (acc && team.find((t) => t.jira.has(acc) || t.jira.has(idHash(acc)))) || byName.get(dn) || firsts.get(dn.split(' ')[0]) || null;
    if (!person || !is.key) continue;
    const cat = str(f.status && f.status.statusCategory && f.status.statusCategory.key);
    for (const slug of person.slugs) {
      out.push({
        owner: slug, key: `${slug}|jira:${str(is.key)}`, src: 'jira', title: scrubKeep(f.summary).slice(0, 200), status: cat === 'done' ? 'done' : 'open', prog: cat === 'indeterminate' || undefined,
        jstatus: str(f.status && f.status.name) || undefined, due: isDay(f.duedate) ? f.duedate : '', prio: str(f.priority && f.priority.name) || undefined,
        date: ctDay(f.created), at: str(f.created), upd: str(f.updated) || undefined, done_at: f.resolutiondate ? str(f.resolutiondate) : undefined,
        url: site ? `https://${site}/browse/${encodeURIComponent(str(is.key))}` : undefined, project: str(f.project && f.project.key) || undefined,
      });
    }
  }
  return out;
}

/* ---------- finance and e-signature mail ---------- */
export const FIN_KINDS = ['bill_to_pay', 'payment_received', 'payment_sent', 'invoice_sent', 'tax_notice', 'receipt', 'other'];
export const LEGAL_KINDS = ['signature_requested', 'signed', 'declined', 'expired', 'redline', 'review_requested', 'notice', 'other'];
export const PRIOS = ['urgent', 'soon', 'later'];
const amountOf = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, '')); return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.round(n * 100) / 100 : null; };
/* The model's reading of one automated mail, cleaned into the two rows it can give: a finance item for the accountant
   and a legal item for the legal team. */
export function readInbox(out, mail) {
  const o = out && typeof out === 'object' ? out : {};
  const area = ['finance', 'legal', 'both', 'none'].includes(o.area) ? o.area : 'none';
  const res = { finance: null, legal: null, contract: o.contract === true, direction: ['to_us', 'from_us'].includes(o.direction) ? o.direction : 'unclear', party: scrubKeep(o.party).slice(0, 80) };
  const f = o.finance || {};
  if ((area === 'finance' || area === 'both') && FIN_KINDS.includes(f.kind) && f.pay !== true) {
    res.finance = {
      key: `fin:${sha(mail.id, 12)}`, at: str(mail.at), kind: f.kind, party: scrubKeep(f.party || o.party).slice(0, 80), amount: amountOf(f.amount), currency: /^[A-Z]{3}$/.test(str(f.currency)) ? f.currency : 'USD',
      due: isDay(f.due) ? f.due : '', action: scrubKeep(f.action).slice(0, 160), summary: scrubKeep(f.summary).slice(0, 200), subject: scrubKeep(mail.subject).slice(0, 160), box: str(mail.box).split('@')[0] || undefined,
    };
  }
  const l = o.legal || {};
  if ((area === 'legal' || area === 'both') && LEGAL_KINDS.includes(l.kind) && l.open !== false) {
    res.legal = {
      key: `legal:inbox:${sha(mail.id, 12)}`, src: 'esign', at: str(mail.at), kind: l.kind, document: scrubKeep(l.document).slice(0, 120), party: scrubKeep(l.party || o.party).slice(0, 80),
      action: scrubKeep(l.action).slice(0, 160), prio: PRIOS.includes(l.prio) ? l.prio : 'soon', why: scrubKeep(l.why).slice(0, 160), due: isDay(l.due) ? l.due : '',
    };
  }
  return res;
}

/* One open e-signature item per document and party: a request and its reminders are one thing to do. The newest
   notice stands, with the most pressing priority any of them carried and how many notices there were. */
export function mergeEsign(rows) {
  const out = []; const by = new Map();
  const rank = { urgent: 0, soon: 1, later: 2 };
  for (const r of rows) {
    if (r.src !== 'esign' || !norm(r.document)) { out.push(r); continue; }
    const k = `${norm(r.document)}|${norm(r.party)}`;
    const had = by.get(k);
    if (!had) { const c = { ...r, notices: 1 }; by.set(k, c); out.push(c); continue; }
    had.notices += 1;
    const prio = rank[r.prio] < rank[had.prio] ? r.prio : had.prio;
    if (str(r.at) > str(had.at)) Object.assign(had, { ...r, notices: had.notices });
    had.prio = prio;
  }
  return out;
}

/* ---------- legal items from the team's email threads and the legal chat ---------- */
export const LEGAL_RE = /\b(m?nda|non[- ]?disclosure|msa|master (?:services?|subscription) agreement|sow|statement of work|agreements?|contracts?|redlines?|red-?lined?|addend(?:um|a)|amendments?|terms and conditions|e-?sign(?:ature)?|docusign|zoho sign|signatures?|countersign\w*|indemni\w*|liabilit\w*|legal)\b/i;
const threadKey = (title) => str(title).replace(/^\s*((re|fw|fwd|aw|sv)\s*:\s*)+/i, '').toLowerCase().replace(/\s+/g, ' ').trim();
export function legalThreads(feed, team, nowMs, { days = 30, maxChars = 10000 } = {}) {
  const nameOf = namer(feed, team);
  const people = new Map((feed.people || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = people.get(pid); return Boolean(p && (p.rel === 'internal' || p.rel === 'self')) || team.some((t) => t.pids.has(pid)); };
  const from = nowMs - days * DAY;
  const by = new Map();
  for (const it of feed.items || []) {
    if (!A.email(it) || !(Date.parse(it.at) >= from)) continue;
    if (!LEGAL_RE.test(`${str(it.title)} ${str(it.text).slice(0, 4000)}`)) continue;
    const k = threadKey(it.title) || it.id;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(it);
  }
  return [...by.entries()].map(([k, items]) => {
    const lines = []; let size = 0;
    for (const it of items) {
      const block = `[${ctStamp(it.at)} · ${ours(it.from) ? 'from our side' : 'from outside'} · ${nameOf(it.from)}]\nSubject: ${scrubKeep(it.title).slice(0, 200)}\n${scrubKeep(it.text).slice(0, 2500)}`;
      if (size + block.length > maxChars) continue;
      lines.push(block); size += block.length;
    }
    const text = lines.reverse().join('\n\n');
    return { key: `mail:${sha(k, 12)}`, subject: scrubKeep(items[0].title).slice(0, 160), text, last: items[0].at, hash: sha(text) };
  }).filter((t) => t.text).sort((a, b) => str(b.last).localeCompare(str(a.last)));
}
export function legalFromText(out, chunk, src, nowMs) {
  const list = out && Array.isArray(out.items) ? out.items : [];
  const rows = [];
  for (const x of list.slice(0, 12)) {
    const quote = str(x && x.quote).replace(/^["“]|["”]$/g, '').trim().slice(0, 300);
    if (!quoteIn(chunk.text, quote)) continue;
    const kind = LEGAL_KINDS.includes(x.kind) ? x.kind : 'other';
    const date = isDay(x.date) ? x.date : ctDay(chunk.last);
    rows.push({
      key: `legal:${chunk.key || 'wa:' + sha(str(chunk.ck), 10)}:${sha(norm(quote), 10)}`, src, at: date, kind, document: scrubKeep(x.document).slice(0, 120), party: scrubKeep(x.party).slice(0, 80),
      action: scrubKeep(x.action).slice(0, 160), prio: PRIOS.includes(x.prio) ? x.prio : 'soon', why: scrubKeep(x.why).slice(0, 160), quote: scrubKeep(quote), where: chunk.chat || chunk.subject || undefined,
      due: isDay(x.due) ? x.due : '',
    });
  }
  return rows;
}

/* ---------- signed client deals that may be finished ---------- */
const CLOSED = new Set(['closed', 'negotiation/review']);
const OWN_CO = /^(akhani\s+llc|tech\s*transpire|true\s+lean\s+solutions)\b/i;
const NOT_CLIENT = /referral|platform provider/i;
const lookup = (v) => (v && typeof v === 'object' ? { id: str(v.id), name: str(v.name) } : { id: '', name: str(v) });
export function closedClientDeals(deals) {
  return (deals || []).filter((d) => CLOSED.has(str(d.Stage).trim().toLowerCase()) && !OWN_CO.test(lookup(d.Account_Name).name.trim())
    && ![].concat(d.Deal_Type || []).some((t) => NOT_CLIENT.test(str(t))) && lookup(d.Account_Name).id);
}
/* What the client side said and did lately: their messages, calls and the bot's notes on them, newest kept. */
export function dealRecords(feed, deal, contacts, notes, team, nowMs, { days = 60, maxChars = 12000 } = {}) {
  const acct = lookup(deal.Account_Name).id;
  const zids = new Set((contacts || []).filter((c) => lookup(c.Account_Name).id === acct).map((c) => str(c.id)));
  const lead = lookup(deal.Contact_Name).id;
  if (lead) zids.add(lead);
  const theirs = new Set((feed.people || []).filter((p) => (p.zoho_account && str(p.zoho_account) === acct) || (p.zoho_id && zids.has(str(p.zoho_id)))).map((p) => p.id));
  const nameOf = namer(feed, team);
  const from = nowMs - days * DAY;
  const recs = [];
  for (const it of feed.items || []) {
    if (!A.withThem(it) || !(Date.parse(it.at) >= from)) continue;
    const on = (it.p || []).some(([pid]) => theirs.has(pid)) || theirs.has(it.from);
    if (!on) continue;
    const call = A.call(it); const body = call ? (str(it.sum) ? 'Summary: ' + str(it.sum) : str(it.text).slice(0, 4000)) : str(it.text);
    const t = scrubKeep(body);
    if (!t) continue;
    const who = call ? 'call' : theirs.has(it.from) ? 'from the client' : 'from our side';
    recs.push({ at: it.at, line: `[${ctDay(it.at)} · ${A.say(it)} · ${who}${call ? '' : ' · ' + nameOf(it.from)}]${it.title ? ' ' + scrubKeep(it.title).slice(0, 160) : ''}\n${t.slice(0, 3000)}` });
  }
  for (const n of notes || []) {
    const pid = n.Parent_Id && typeof n.Parent_Id === 'object' ? str(n.Parent_Id.id) : str(n.Parent_Id);
    if (!zids.has(pid) || !/^Conversation note:/.test(str(n.Note_Title)) || !(Date.parse(n.Created_Time) >= from)) continue;
    recs.push({ at: n.Created_Time, line: `[${ctDay(n.Created_Time)} · Our assistant's note]\n${scrubKeep(n.Note_Content).slice(0, 2000)}` });
  }
  recs.sort((a, b) => str(b.at).localeCompare(str(a.at)));
  const out = []; let size = 0;
  for (const r of recs) { if (size + r.line.length > maxChars) continue; out.push(r.line); size += r.line.length; }
  return { text: out.join('\n\n'), last: recs.length ? recs[0].at : null, n: out.length, hash: sha(out.join('\n\n')) };
}
export function readFinished(out, deal, recs) {
  const o = out && typeof out === 'object' ? out : {};
  const quotes = (Array.isArray(o.quotes) ? o.quotes : []).map((q) => ({ date: isDay(q && q.date) ? q.date : '', text: str(q && q.text).replace(/^["“]|["”]$/g, '').trim().slice(0, 300) }))
    .filter((q) => quoteIn(recs.text, q.text)).slice(0, 4).map((q) => ({ ...q, text: scrubKeep(q.text) }));
  const finished = o.finished === 'yes' && ['high', 'medium'].includes(o.confidence) && quotes.length > 0;
  return {
    flag: finished ? {
      deal_id: str(deal.id), deal: scrubKeep(deal.Deal_Name).slice(0, 120), account: lookup(deal.Account_Name).name.slice(0, 120), account_id: lookup(deal.Account_Name).id,
      contact_id: lookup(deal.Contact_Name).id || undefined, amount: amountOf(deal.Amount), conf: o.confidence,
      /* the conclusion alone: what was said stays with the evidence, which only logins holding all the data receive */
      conclusion: scrubKeep(o.conclusion).replace(/["“”]/g, '').slice(0, 160), flag_at: recs.last ? new Date(Date.parse(recs.last)).toISOString() : null,
    } : null,
    evidence: finished ? { deal_id: str(deal.id), quotes } : null,
  };
}

/* ---------- reviews of incoming documents ---------- */
const CONTRACT_RE = /\b(agreement|contract|m?nda|non[- ]?disclosure|terms|statement of work|sow|msa|addendum|amendment|proposal|order form)\b/i;
/* Documents an e-signature service says were completed (Hemang, Dec 15, 2026: suggest the contract to link to each
   signed client deal). Read from the notice's subject alone, no model: Zoho Sign "Document <name> has been completed",
   DocuSign "Completed: <name>", Odoo Sign "<name> has been signed". Only the document's name, the day and the service leave; never the mail's text. */
const DONE_RE = [
  [/^document\s+(.+?)\s+has been completed\.?$/i, 'Zoho Sign'],
  [/^completed:\s*(?:please docusign:?\s*)?(.+)$/i, 'DocuSign'],
  [/^(?:document\s+)?(.+?)\s+has been signed\.?$/i, 'E-signature'],
];
export function signDone(inbox) {
  const by = new Map();
  for (const m of Array.isArray(inbox) ? inbox : []) {
    if (!m || m.kind !== 'esign') continue;
    const subj = str(m.subject).trim();
    for (const [re, svc] of DONE_RE) {
      const x = subj.match(re);
      if (!x) continue;
      const name = scrubKeep(x[1]).trim().slice(0, 200);
      if (!name) break;
      const key = `sign:${sha(norm(name) + '|' + svc, 16)}`;
      const at = str(m.at);
      const prev = by.get(key);
      if (!prev || at > prev.at) by.set(key, { key, name, at, day: ctDay(at), svc });
      break;
    }
  }
  return [...by.values()].sort((a, b) => b.at.localeCompare(a.at));
}

export const contractAttachments = (mail) => (mail.att || []).filter((a) => str(a.text).length >= 1500 && (CONTRACT_RE.test(str(a.name)) || CONTRACT_RE.test(str(a.text).slice(0, 3000))));
/* One stored review per document text, however many times it arrives (request, reminder, signed copy). */
export const docKey = (text) => `doc:${sha(norm(text), 20)}`;
export function reviewMeta(L, text) {
  const r = L.parseReview(text);
  const s = L.scoreOf(r.cats);
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  r.findings.forEach((f) => { counts[f.severity.toLowerCase()] += 1; });
  return { complete: r.complete, scored: s.scored, score: s.scored ? s.total : null, band: s.scored ? s.label : null, counts, doc: r.doc };
}

/* ---------- which run a task is shown in (the page groups them; kept here so both read the same) ---------- */
export function taskGroup(t, todayDay) {
  if (t.status === 'done') return 'done';
  if (t.due && t.due <= todayDay) return 'today';
  if (t.prog) return 'today';
  if (t.stale) return 'older';
  const d = t.date || ctDay(t.at);
  if (d && Date.parse(todayDay + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z') <= 2 * DAY) return 'today';
  return 'backlog';
}

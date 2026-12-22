/* People the team talks with on LinkedIn who have no Zoho Contact or Lead (Hemang, Dec 22, 2026). The Chief of Staff
   bot publishes them in its sealed feed as datasets.non_zoho_people = { v, max_messages, rows }. The site build splits
   that in two: a light list for the page's core data (who, why there is no match, counts, and each message's time,
   direction and inbox, which is all the follow-up counts need), and the words of the messages as a lazy part the
   page fetches only when someone opens a conversation.

   Hemang's decision that day: everything the bot sends is kept, personal and teammate rows and phone numbers
   included, for every login that holds all the data. Never for a role-limited login or the demo: this list is in
   the whole data only. Pure functions, Node standard library, tested in tests/nonzoho.test.mjs. */

const str = (v) => (v == null ? '' : String(v));
const cut = (v, n) => { const s = str(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim(); return s.length > n ? s.slice(0, n) : s; };
const KEY_RE = /^[0-9a-f]{16}$/;
const ZID_RE = /^[0-9]{6,24}$/;
const REASONS = new Set(['no_zoho_record', 'ambiguous_same_name', 'name_differs', 'company_page', 'not_in_zoho_when_seen']);
const CATEGORIES = new Set(['work', 'personal', 'teammate', 'unknown']);
const ACCOUNTS = new Set(['mack', 'shruti']);
const when = (v) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const count = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v)));
const list = (v, n, m) => (Array.isArray(v) ? v.map((x) => cut(x, m)).filter(Boolean).slice(0, n) : []);

/* One row of the bot's list as the page holds it. Returns null for a row with no usable key or name. */
export function cleanRow(r) {
  if (!r || typeof r !== 'object') return null;
  const key = str(r.key).toLowerCase();
  const name = cut(r.name, 120);
  if (!KEY_RE.test(key) || !name) return null;
  const msgs = (Array.isArray(r.messages) ? r.messages : []).map((m) => (m && typeof m === 'object' ? {
    at: when(m.at), dir: m.dir === 'in' || m.dir === 'out' ? m.dir : null, channel: cut(m.channel, 20) || 'linkedin',
    account: ACCOUNTS.has(str(m.account).toLowerCase()) ? str(m.account).toLowerCase() : null,
    subject: cut(m.subject, 200) || null, text: cut(m.text, 8000),
  } : null)).filter((m) => m && m.at && m.dir).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  const reason = REASONS.has(str(r.unmatched_reason)) ? str(r.unmatched_reason) : 'unknown';
  const row = {
    key, name,
    company: cut(r.company, 160) || null,
    profile_url: /^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|company)\/[^\s"<>]+$/i.test(str(r.profile_url).trim()) ? str(r.profile_url).trim().slice(0, 300) : null,
    category: CATEGORIES.has(str(r.category)) ? str(r.category) : 'unknown',
    relationship: cut(r.relationship, 40) || 'unknown',
    accounts: list(r.accounts, 2, 10).map((a) => a.toLowerCase()).filter((a) => ACCOUNTS.has(a)),
    channels: list(r.channels, 4, 20),
    last_in: when(r.last_in), last_out: when(r.last_out),
    last_in_channel: cut(r.last_in_channel, 20) || null, last_out_channel: cut(r.last_out_channel, 20) || null,
    n_in: count(r.n_in), n_out: count(r.n_out), n_total: count(r.n_total),
    emails: list(r.emails, 5, 200), email_domain: cut(r.email_domain, 120) || null, phones: list(r.phones, 5, 40),
    reason, detail: cut(r.unmatched_detail, 400) || null,
    candidates: list(r.zoho_candidates, 10, 24).filter((id) => ZID_RE.test(id)),
    capped: r.messages_capped === true,
    as_of: when(r.as_of),
    /* each message's time, direction and inbox, newest first: enough to count follow-ups without the words */
    m: msgs.map((x) => [x.at, x.dir, x.account]),
  };
  return { row, msgs };
}

/* The bot's dataset, an object or a bare list, into { rows, msgs, dropped }: msgs maps key -> messages with text. */
export function splitNonZoho(ds) {
  const src = Array.isArray(ds) ? ds : ds && typeof ds === 'object' && Array.isArray(ds.rows) ? ds.rows : null;
  if (!src) return null;
  const rows = []; const msgs = {}; let dropped = 0;
  const seen = new Set();
  src.forEach((r) => {
    const c = cleanRow(r);
    if (!c || seen.has(c.row.key)) { dropped += 1; return; }
    seen.add(c.row.key);
    rows.push(c.row);
    if (c.msgs.length) msgs[c.row.key] = c.msgs;
  });
  return { rows, msgs, dropped };
}

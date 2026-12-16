/* How big the made-up firm in the demo is (Hemang, Dec 16, 2026: keep the demo's people made up, but its numbers
   "have to be near the actual figure ... By numbers I DO NOT MEAN Amounts").

   The build holds the real data, so it counts it here and hands the made-up world (demo/world.js) those counts to
   size itself from: how many partners sit at each Priority and LinkedIn status, how many are met once or twice, how
   many meetings a week, how many follow-ups a day, how many deals at each stage, how many connections.

   What leaves this file is a flat object of whole numbers under the names in KEYS, and nothing else: never a name, an
   id, a date, a company, a message, or a dollar amount (no amount is even read). Each count is nudged a few percent,
   the same way on every build, so the demo shows numbers near the real ones and never the exact ones. Pure: no file,
   no network, no clock but the `now` it is given. */

import { rowsOf } from './data_parts.mjs';

const B2B_TAG = 'May 2026 - 100 B2B';
const ICP_TAG = '2026ICP';
const FN = 'Founder Network';
const TZ = 'America/Chicago';
const MAX = 60000;
const MIN_CONTACTS = 200;
const WINDOW_FROM = Date.parse('2026-11-01T06:00:00Z');

const str = (v) => (v == null ? '' : String(v));
const clean = (v) => { const s = str(v).trim(); return !s || s === '-None-' ? '' : s; };
const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const tagsOf = (r, field) => list(r && r[field || 'Tag']).map((t) => (t && typeof t === 'object' ? str(t.name) : str(t)));
const relOf = (r, field) => list(r && r[field || 'Relationship_Type']).flatMap((v) => str(v).split(';')).map((v) => v.trim()).filter(Boolean);
const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : '');
const ctFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const ctDay = (t) => ctFmt.format(new Date(t));
const when = (v) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? t : null; };
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isWeekday = (day) => { const k = new Date(day + 'T12:00:00Z').getUTCDay(); return k >= 1 && k <= 5; };

/* A count near `n`: moved by up to 6 percent, by an amount fixed by the count's own name, so it is the same on every
   build and the demo's numbers do not wobble from hour to hour. Small counts move by one at most. */
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
export const near = (n, key) => {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v < 8) return v;
  return Math.max(0, Math.min(MAX, v + Math.round(v * (hash('cc-demo-near|' + key) - 0.5) * 0.12)));
};

const PR = ['5', '3', '1', '99', '9', '11'];
const prKey = (r) => { const p = clean(r && r.Priority); return PR.includes(p) ? p : 'none'; };
const liKey = (r) => { const l = clean(r && r.LI_Connect).toLowerCase(); return l === 'connected' ? 'connected' : l === 'requested' ? 'requested' : l.startsWith('email') ? 'email' : 'none'; };
const ownKey = (r) => { const a = clean(r && r.Assigned).split(/\s+/)[0].toLowerCase(); return ['mack', 'shruti', 'hemang'].includes(a) ? a : 'none'; };
const ROLE = [['Client', 'client'], ['Referral Partner', 'partner'], ['Reseller', 'partner'], ['Platform Provider', 'platform'], ['Advisor', 'advisor'], ['Private Advisor', 'advisor'], ['Introducer', 'introducer'], ['Personal', 'personal'], ['Employee/Contractor', 'employee']];
const roleKey = (rel) => { const hit = ROLE.find(([name]) => rel.includes(name)); return hit ? hit[1] : 'norole'; };
const STAGE = [[/^identify$|^warm/i, 'identify'], [/^discovery$/i, 'discovery'], [/^proposal/i, 'proposals'], [/^hold$/i, 'hold'], [/^closed$|negotiation/i, 'closed'], [/^work completed$|^closed completed$/i, 'completed'], [/^amount settled$|^settled up$/i, 'settled'], [/^closed lost to competition$/i, 'lostcomp'], [/^closed lost$/i, 'lost']];
const stageKey = (s) => { const hit = STAGE.find(([re]) => re.test(clean(s))); return hit ? hit[1] : 'identify'; };

/* Every name the world may be handed. A count outside this list is never written. */
export const KEYS = (() => {
  const k = [];
  [...PR, 'none'].forEach((p) => ['connected', 'requested', 'email', 'none'].forEach((l) => k.push(`b2b_p${p}_${l}`)));
  k.push('b2b_accounts', 'b2b_added_month', 'own_mack', 'own_shruti', 'own_hemang', 'own_none');
  ['client', 'partner', 'platform', 'advisor', 'introducer', 'personal', 'employee', 'norole'].forEach((r) => k.push('fn_' + r));
  k.push('fn_b2b', 'fn_accounts', 'fn_met');
  [...PR, 'none'].forEach((p) => k.push('fn_pr_' + p));
  ['connected', 'requested', 'email', 'none'].forEach((l) => k.push('fn_li_' + l));
  ['mack', 'shruti', 'hemang', 'none'].forEach((o) => k.push('fn_own_' + o));
  k.push('icp_accounts', 'icp_contacts', 'icp_met');
  ['1', '3', '5', 'none'].forEach((p) => k.push('icp_acc_pr_' + p));
  ['1', '3', '5', '9', '11', 'none'].forEach((p) => k.push('icp_pr_' + p));
  ['connected', 'requested', 'email', 'none'].forEach((l) => k.push('icp_li_' + l));
  k.push('client_accounts', 'other_contacts', 'other_accounts');
  [0, 1, 2, 3, 4].forEach((n) => k.push('p1_met' + n));
  k.push('p3_met', 'mtg_week', 'mtg_today', 'mtg_ahead', 'mtg_unmarked', 'followups_day', 'replies_owed', 'open_tasks');
  ['identify', 'discovery', 'proposals', 'hold', 'closed', 'completed', 'settled', 'lost', 'lostcomp'].forEach((s) => k.push('deals_client_' + s));
  k.push('deals_noamount', 'deals_won_window', 'deals_ref_partner', 'deals_ref_fn', 'deals_ref_none', 'deals_type_fixed', 'deals_type_tm', 'deals_type_saas', 'deals_type_placement', 'deals_partner_open', 'deals_platform', 'sign_out');
  k.push('intro_people', 'intro_by', 'intro_top', 'net_mack', 'net_shruti', 'net_both', 'partner_firms');
  return k;
})();
const KEY_SET = new Set(KEYS);

/* The counts, from the build's own data: `dash` is the Zoho answers (__DASH_DATA__), `sealed` the other datasets. */
export function demoProfile(dash, sealed, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const today = ctDay(now);
  const ds = (dash && dash.datasets) || {};
  const sd = sealed || {};
  const rows = (id) => { try { return rowsOf(ds[id]) || []; } catch (err) { return []; } };
  const srows = (id) => (Array.isArray(sd[id]) ? sd[id] : []);
  const c = {};
  const add = (k, n) => { c[k] = (c[k] || 0) + (n == null ? 1 : n); };
  /* A group that was counted says 0 where it has nobody, so the world does not fall back to its own size there. Counts
     that rest on a dataset a build may not carry are left out when it is missing, and the world's own size stands. */
  const zero = (re) => KEYS.filter((k) => re.test(k)).forEach((k) => { if (!(k in c)) c[k] = 0; });

  /* ---- contacts, by campaign ---- */
  const seen = new Set();
  const contacts = [];
  ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].forEach((id) => rows(id).forEach((r) => { const k = str(r && r.id); if (!r || !k || seen.has(k)) return; seen.add(k); contacts.push(r); }));
  /* A build with only a handful of contacts (a failed fetch, a test) is nothing to size a firm from: the world keeps
     its own size. */
  if (contacts.length < MIN_CONTACTS) return {};
  zero(/^(b2b_|own_|fn_|icp_|client_|other_)/);
  const isB2B = (r) => tagsOf(r).includes(B2B_TAG);
  const isFN = (r) => relOf(r).includes(FN);
  const isICP = (r) => tagsOf(r).includes(ICP_TAG);
  const b2b = contacts.filter(isB2B);
  const fn = contacts.filter((r) => isFN(r) && !isB2B(r));
  const icp = contacts.filter((r) => isICP(r) && !isB2B(r) && !isFN(r));
  const client = contacts.filter((r) => !isB2B(r) && !isFN(r) && !isICP(r) && (relOf(r).includes('Client') || clean(r.Contact_Types) === 'Client'));
  const inCampaign = new Set([...b2b, ...fn, ...icp, ...client].map((r) => str(r.id)));
  const acctsOf = (arr) => new Set(arr.map((r) => idOf(r.Account_Name)).filter(Boolean));
  const met = (r) => Number(r.Total_Meetings_Created || 0) > 0;
  const month = today.slice(0, 7);

  b2b.forEach((r) => { add(`b2b_p${prKey(r)}_${liKey(r)}`); add('own_' + ownKey(r)); });
  add('b2b_accounts', acctsOf(b2b).size);
  add('b2b_added_month', b2b.filter((r) => { const t = when(r.Created_Time); return t != null && ctDay(t).slice(0, 7) === month; }).length);
  fn.forEach((r) => { add('fn_' + roleKey(relOf(r))); add('fn_pr_' + prKey(r)); add('fn_li_' + liKey(r)); add('fn_own_' + ownKey(r)); });
  add('fn_b2b', b2b.filter(isFN).length);
  add('fn_accounts', acctsOf(fn).size);
  add('fn_met', fn.filter(met).length);
  icp.forEach((r) => { add('icp_pr_' + (prKey(r) === '99' ? 'none' : prKey(r))); add('icp_li_' + liKey(r)); });
  add('icp_contacts', icp.length);
  add('icp_met', icp.filter(met).length);
  const accounts = rows('qa_accounts');
  const icpAccts = accounts.filter((a) => tagsOf(a).includes(ICP_TAG));
  icpAccts.forEach((a) => { const p = clean(a.Priority); add('icp_acc_pr_' + (['1', '3', '5'].includes(p) ? p : 'none')); });
  add('icp_accounts', icpAccts.length);
  add('client_accounts', acctsOf(client).size);
  const others = contacts.filter((r) => !inCampaign.has(str(r.id)));
  add('other_contacts', others.length);
  add('other_accounts', others.length ? Math.max(1, accounts.length - icpAccts.length - (c.b2b_accounts || 0) - (c.fn_accounts || 0) - (c.client_accounts || 0)) : 0);

  /* ---- meetings with partners: the days each one was met, from the CRM, the team calendars and the recordings ---- */
  const b2bById = new Map(b2b.map((r) => [str(r.id), r]));
  const held = new Map();
  const ahead = new Set();
  let todayN = 0;
  const todaySeen = new Set();
  const calDays = new Set();
  const note = (id, t, isHeld) => {
    if (!b2bById.has(id) || t == null) return;
    const day = ctDay(t);
    if (day === today && !todaySeen.has(id)) { todaySeen.add(id); todayN += 1; }
    if (t > now) { if (day > today && day <= addDays(today, 7)) ahead.add(id + '|' + day); return; }
    if (!isHeld) return;
    if (!held.has(id)) held.set(id, new Set());
    held.get(id).add(day);
  };
  srows('b2b_cal').forEach((r) => { if (!r || r.at == null || r.cancelled) return; const id = str(r.Zoho_Id); const t = when(r.at); if (t != null) calDays.add(id + '|' + ctDay(t)); note(id, t, true); });
  srows('b2b_ff').forEach((r) => { if (!r || !r.held) return; const id = str(r.Zoho_Id); const t = when(r.at); if (t != null) calDays.add(id + '|' + ctDay(t)); note(id, t, true); });
  let unmarked = 0;
  rows('b2b_meetings').forEach((r) => {
    const id = idOf(r && r.Who_Id); const t = when(r && r.Start_DateTime);
    const done = clean(r && r.Meeting_Status) === 'Completed';
    note(id, t, done);
    if (t != null && t < now && t > now - 30 * 864e5 && !done && b2bById.has(id) && !calDays.has(id + '|' + ctDay(t))) unmarked += 1;
  });
  const depth = (r) => Math.min(4, (held.get(str(r.id)) || new Set()).size);
  if (held.size || rows('b2b_meetings').length) {
    zero(/^(p1_met|p3_met$|mtg_)/);
    b2b.filter((r) => prKey(r) === '1' && r.DO_NOT_CONTACT !== true).forEach((r) => add('p1_met' + depth(r)));
    add('p3_met', b2b.filter((r) => prKey(r) === '3' && depth(r) > 0).length);
    const from28 = addDays(today, -28);
    let recent = 0;
    held.forEach((days, id) => { const p = prKey(b2bById.get(id)); if (p !== '1' && p !== '99') return; days.forEach((d) => { if (d >= from28 && d < today) recent += 1; }); });
    add('mtg_week', Math.round(recent / 4));
    add('mtg_today', Math.min(10, todayN));
    add('mtg_ahead', Math.min(60, ahead.size));
    add('mtg_unmarked', Math.min(20, unmarked));
  }

  /* ---- follow-ups: people with a conversation note on each of the last weekdays ---- */
  const byDay = new Map();
  rows('contact_notes').forEach((r) => { const t = when(r && r.Created_Time); const id = idOf(r && r.Parent_Id); if (t == null || !id) return; const d = ctDay(t); if (!byDay.has(d)) byDay.set(d, new Set()); byDay.get(d).add(id); });
  const days = [];
  for (let d = addDays(today, -1), n = 0; n < 15 && d > addDays(today, -40); d = addDays(d, -1)) { if (isWeekday(d) && byDay.has(d)) { days.push(byDay.get(d).size); n += 1; } }
  if (days.length) add('followups_day', Math.round(days.reduce((a, b) => a + b, 0) / days.length));
  const owed = srows('touch_all').filter((r) => r && r.in && r.in.at && when(r.in.at) > now - 30 * 864e5 && (!r.out || !r.out.at || when(r.in.at) > when(r.out.at))).length;
  if (srows('touch_all').length) add('replies_owed', Math.min(60, owed));
  if (rows('open_tasks').length) add('open_tasks', Math.min(400, rows('open_tasks').length));

  /* ---- deals: how many at each stage, and of each kind. No amount is read, only whether one is there. ---- */
  const clientDeals = rows('rb_deals');
  const clientIds = new Set(clientDeals.map((d) => str(d.id)));
  if (clientDeals.length) zero(/^deals_(client_|noamount$|won_window$|ref_|type_)/);
  if (rows('deals').length) zero(/^(deals_partner_open|deals_platform|sign_out)$/);
  clientDeals.forEach((d) => {
    add('deals_client_' + stageKey(d.Stage));
    if (d.Amount == null || Number(d.Amount) === 0) add('deals_noamount');
    const refRel = relOf(d, 'Referred_By_Contact.Relationship_Type');
    add(idOf(d.Referred_By_Contact) || idOf(d.Referred_By_Account) ? (refRel.includes(FN) ? 'deals_ref_fn' : 'deals_ref_partner') : 'deals_ref_none');
    const types = list(d.Deal_Type).map(str).join(';');
    add(/saas/i.test(types) ? 'deals_type_saas' : /time/i.test(types) ? 'deals_type_tm' : /placement/i.test(types) ? 'deals_type_placement' : 'deals_type_fixed');
  });
  const won = new Set();
  rows('deal_stage_history').forEach((h) => { const id = idOf(h && h.Potential_Name); const t = when(h && h.Modified_Time); if (clientIds.has(id) && /^closed$|negotiation/i.test(clean(h.Stage)) && t != null && t >= WINDOW_FROM) won.add(id); });
  if (clientDeals.length) add('deals_won_window', won.size);
  rows('deals').forEach((d) => {
    const types = list(d && d.Deal_Type).map(str).join(';');
    const open = ['identify', 'discovery', 'proposals', 'hold'].includes(stageKey(d && d.Stage));
    if (/referral partner/i.test(types) && open) add('deals_partner_open');
    if (/platform provider/i.test(types)) add('deals_platform');
  });
  if (rows('deals').length) add('sign_out', rows('sign_docs').filter((d) => /referral/i.test(str(d && d.Name)) && /out for/i.test(str(d && d.zohosign__Document_Status))).length);

  /* ---- introductions and the teammates' networks ---- */
  const intros = rows('introductions');
  const byIntro = new Map();
  intros.forEach((r) => { const id = idOf(r && r.Introduced_By_Contact); if (id) byIntro.set(id, (byIntro.get(id) || 0) + 1); });
  if (intros.length) { add('intro_people', intros.length); add('intro_by', byIntro.size); add('intro_top', Math.max(0, ...byIntro.values())); }
  if (srows('mack_network').length) add('net_mack', srows('mack_network').length);
  if (srows('shruti_network').length) { add('net_shruti', srows('shruti_network').length); add('net_both', srows('shruti_network').filter((r) => r && r.shared).length); }
  if (rows('account_caps').length) add('partner_firms', Math.min(400, rows('account_caps').length));

  /* ---- only whole numbers under known names leave, each nudged ---- */
  const out = {};
  KEYS.forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(c, k)) return;
    const v = near(c[k], k);
    if (Number.isInteger(v) && v >= 0 && v <= MAX) out[k] = v;
  });
  return out;
}

/* True when `p` is what this file may hand over: a flat object of whole numbers under the known names (plus the
   name seed the build adds). The build checks it before locking the demo, so nothing else can ride along. */
export const profileIsSafe = (p) => Boolean(p) && typeof p === 'object' && !Array.isArray(p)
  && Object.entries(p).every(([k, v]) => (KEY_SET.has(k) || k === 'name_seed') && Number.isInteger(v) && v >= 0 && v <= MAX);

/* The parts of the data a login limited by role can be given (Hemang, Dec 11, 2026; the rule is in backend/scope.js).

   The build (scripts/lock_site.mjs) still locks the whole bundle with the data key. It also writes each part below,
   locked with that part's own key (scripts/lock_kdf.mjs partKeyFor), holding only the rows that part needs, and lists
   in the lock header which datasets each part carries (`ds`), so the page knows what it was given and says
   "not part of your data" for the rest. Raw Zoho answers in, raw Zoho answers out: the page's own loaders shape them.

     accounting  client deals that are signed (Closed, Work completed, Amount settled), their stage history, and the
                 signed Zoho Sign documents that could be their contract: what the Accounting tab and an Accounting
                 person's My day draw. Partner and platform agreements, and work for our own company, are left out.
     legal       every Zoho Sign document, and client deals at Proposals or signed: what a Legal person's My day draws.
     deals       every deal, the referral links and every client deal with its stage history: what the Deals and
                 Pipeline tabs draw. No contact, meeting, email or message data.
     boxbyte     Box Byte's own leads, for the Box Byte tab and the login of Akash at Box Byte (Hemang, Dec 14, 2026):
                 Box Byte's outreach records (bb_track) and batch file, and the Zoho contacts that are Box Byte's
                 (tagged BoxByte, introduced by Vivekanand Kirubanandan, or on a LinkedIn profile Box Byte wrote to),
                 cut to name, title, company, LinkedIn, Priority, tags, owner and dates: no email address, phone
                 number, mailing address or relationship. With them, the deals on those contacts with no amounts,
                 their Introduced By links, and the day and status of their Zoho meetings, never a title or a place.
                 It is the one part that holds contact records, by Hemang's decision that Box Byte maintains its own.

   The names must match PARTS in backend/scope.js. Pure functions, Node standard library only. */

const str = (v) => (v == null ? '' : String(v));
const lc = (v) => str(v).trim().toLowerCase();
/* A lookup arrives as { name, id }; the page's loaders turn it into a name and an _id. */
const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
const nameOf = (v) => (v && typeof v === 'object' ? str(v.name) : str(v));
export const rowsOf = (answer) => {
  if (Array.isArray(answer)) return answer;
  let a = answer;
  for (let i = 0; i < 3 && a && !Array.isArray(a); i += 1) a = a.data;
  return Array.isArray(a) ? a : [];
};
const answerOf = (rows) => ({ status: 'success', data: { data: rows, info: { count: rows.length, more_records: false } } });

/* Signed means Closed or one of the later won stages, under either of their names (they were renamed Dec 8, 2026). */
const WON = new Set(['closed', 'work completed', 'amount settled', 'closed completed', 'settled up']);
const OWN_ACCOUNT = /^(akhani\s+llc|tech\s*transpire|true\s+lean\s+solutions)\b/i;
/* Never a client contract: the same test the Accounting view uses (artifact/accounting.js). */
const NOT_CONTRACT = /(^|[^a-z])(m?nda|non[-_ ]?disclosure|referral)([^a-z]|$)/i;
const clientDeal = (d) => !OWN_ACCOUNT.test(nameOf(d.Account_Name).trim());

/* What the hourly ops job worked out (scripts/ops_scan.mjs, sealed as ops.sealed.json), by part: the finance mail and
   the finished-project conclusions for Accounting, the open legal items for Legal. The quotes behind a finished-project
   flag (deal_finished_ev) and the tasks are never in a part: the tasks go to each person's own part (lock_site.mjs). */
export const PART_SEALED = {
  accounting: ['acct_inbox', 'deal_finished', 'sign_done', 'ops_run'],
  legal: ['legal_items', 'sign_done', 'ops_run'],
  deals: [],
  boxbyte: ['bb_track', 'bb_meet'],
};

export const PART_DATASETS = {
  accounting: ['rb_deals', 'deal_stage_history', 'deal_won_steps', 'sign_docs'],
  legal: ['rb_deals', 'sign_docs'],
  deals: ['deals', 'referral_links', 'rb_deals', 'deal_stage_history', 'deal_won_steps'],
  boxbyte: ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4', 'deals', 'referral_links', 'introductions', 'meetings', 'boxbyte_contacts', 'boxbyte_leads', 'boxbyte_messages', 'boxbyte_held'],
};
/* The Box Byte batch file's own datasets (site/boxbyte.js, window.__BOXBYTE__): passed through as they are. */
const BOXBYTE_FILE = ['boxbyte_leads', 'boxbyte_messages', 'boxbyte_held'];

/* Box Byte's leads (backend/boxbyte.js holds the same rules for changes). */
const BB_TAG = /^boxbyte$/i;
const VIVEK_ID = '6988700000008322020';
const VIVEK = /vivekanand\s+kirubanandan/i;
/* The LinkedIn profile's slug, decoded and lowercased: the same reading as the page's (artifact/qa.js liSlug). */
export const liSlug = (u) => { const m = str(u).match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i); if (!m) return null; try { return decodeURIComponent(m[1]).toLowerCase().replace(/\/+$/, ''); } catch (e) { return m[1].toLowerCase(); } };
const tagNames = (v) => (Array.isArray(v) ? v.map((t) => (t && typeof t === 'object' ? str(t.name) : str(t))) : str(v).split(',')).map((t) => t.trim()).filter(Boolean);
const CONTACT_KEEP = ['id', 'Full_Name', 'First_Name', 'Last_Name', 'Title', 'Account_Name', 'LinkedIn', 'Tag', 'Priority', 'LI_Connect', 'Assigned', 'DO_NOT_CONTACT', 'Total_Meetings_Created', 'Created_Time', 'Modified_Time'];
const pick = (row, keys) => Object.fromEntries(keys.filter((k) => Object.prototype.hasOwnProperty.call(row, k)).map((k) => [k, row[k]]));

const BUILD = {
  accounting(ds) {
    const deals = rowsOf(ds.rb_deals).filter((d) => WON.has(lc(d.Stage)) && clientDeal(d));
    const ids = new Set(deals.map((d) => str(d.id)));
    const accounts = new Set(deals.map((d) => idOf(d.Account_Name)).filter(Boolean));
    const contacts = new Set(deals.map((d) => idOf(d.Contact_Name)).filter(Boolean));
    const history = rowsOf(ds.deal_stage_history).filter((h) => ids.has(idOf(h.Potential_Name)));
    const docs = rowsOf(ds.sign_docs).filter((g) => {
      if (lc(g.zohosign__Document_Status) !== 'signed') return false;
      const deal = idOf(g.zohosign__Deal);
      if (deal) return ids.has(deal);
      return !NOT_CONTRACT.test(str(g.Name)) && (accounts.has(idOf(g.zohosign__Account)) || contacts.has(idOf(g.zohosign__Contact)));
    });
    return { rb_deals: deals, deal_stage_history: history, sign_docs: docs };
  },
  legal(ds) {
    const deals = rowsOf(ds.rb_deals).filter((d) => (lc(d.Stage) === 'proposals' || WON.has(lc(d.Stage))) && clientDeal(d));
    return { rb_deals: deals, sign_docs: rowsOf(ds.sign_docs) };
  },
  deals(ds) {
    return { deals: rowsOf(ds.deals), referral_links: rowsOf(ds.referral_links), rb_deals: rowsOf(ds.rb_deals), deal_stage_history: rowsOf(ds.deal_stage_history) };
  },
  boxbyte(ds, sealed) {
    const track = Array.isArray(sealed && sealed.bb_track) ? sealed.bb_track : [];
    const slugs = new Set(track.filter((r) => r && (r.kind === 'lead' || r.kind === 'handoff')).map((r) => lc(r.s)).filter(Boolean));
    const intros = rowsOf(ds.introductions);
    const vivek = new Set(intros.filter((r) => idOf(r.Introduced_By_Contact) === VIVEK_ID || VIVEK.test(nameOf(r.Introduced_By_Contact))).map((r) => str(r.id)));
    const seen = new Set();
    const contacts = [];
    ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].forEach((k) => rowsOf(ds[k]).forEach((r) => {
      const id = str(r.id);
      if (!id || seen.has(id)) return;
      const ours = tagNames(r.Tag).some((t) => BB_TAG.test(t)) || vivek.has(id) || slugs.has(liSlug(r.LinkedIn));
      if (!ours) return;
      seen.add(id);
      contacts.push(pick(r, CONTACT_KEEP));
    }));
    const deals = rowsOf(ds.deals).filter((d) => seen.has(idOf(d.Contact_Name)))
      .map((d) => { const o = pick(d, ['id', 'Deal_Name', 'Deal_Type', 'Stage', 'Account_Name', 'Contact_Name', 'Contact_Name.Priority', 'Contact_Name.Tag', 'Contact_Name.Relationship_Type', 'Created_Time', 'Modified_Time']); o.Amount = null; return o; });
    return {
      qa_contacts: contacts, qa_contacts_2: [], qa_contacts_3: [], qa_contacts_4: [],
      deals, referral_links: [],
      introductions: intros.filter((r) => seen.has(str(r.id))).map((r) => pick(r, ['id', 'Full_Name', 'Introduced_By_Contact', 'Created_Time'])),
      meetings: rowsOf(ds.meetings).filter((m) => seen.has(idOf(m.Who_Id))).map((m) => pick(m, ['id', 'Who_Id', 'Start_DateTime', 'Meeting_Status'])),
      boxbyte_contacts: rowsOf(ds.boxbyte_contacts),
    };
  },
};
export const PART_NAMES = Object.keys(BUILD);

/* One part's bundle, in the shape the page reads (window.__DASH_DATA__, and window.__SEALED__ for the ops job's
   lists), from the build's own data.js datasets and the opened sealed ones. A dataset missing from the build stays
   missing, so the page treats it as it would in the full data. */
export function buildPart(name, dashData, sealed, files) {
  if (!BUILD[name]) throw new Error('unknown part ' + name);
  const src = (dashData && dashData.datasets) || {};
  const picked = BUILD[name](src, sealed || {});
  const datasets = {};
  Object.entries(picked).forEach(([id, rows]) => { if (Object.prototype.hasOwnProperty.call(src, id)) datasets[id] = answerOf(rows); });
  /* The Box Byte batch file travels in its own shape. */
  const bf = files && files.boxbyte && files.boxbyte.datasets;
  if (name === 'boxbyte' && bf) BOXBYTE_FILE.forEach((id) => { if (Object.prototype.hasOwnProperty.call(bf, id)) datasets[id] = bf[id]; });
  const out = { __DASH_DATA__: { generated_at: dashData && dashData.generated_at ? str(dashData.generated_at) : null, datasets } };
  const extra = {};
  (PART_SEALED[name] || []).forEach((id) => { if (sealed && Array.isArray(sealed[id])) extra[id] = sealed[id]; });
  if (Object.keys(extra).length) out.__SEALED__ = { datasets: extra };
  return out;
}
/* What the page is told a part carries: its Zoho datasets and its ops lists. */
export const partDs = (name) => [...(PART_DATASETS[name] || []), ...(PART_SEALED[name] || [])];

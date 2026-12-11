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
  accounting: ['acct_inbox', 'deal_finished', 'ops_run'],
  legal: ['legal_items', 'ops_run'],
  deals: [],
};

export const PART_DATASETS = {
  accounting: ['rb_deals', 'deal_stage_history', 'deal_won_steps', 'sign_docs'],
  legal: ['rb_deals', 'sign_docs'],
  deals: ['deals', 'referral_links', 'rb_deals', 'deal_stage_history', 'deal_won_steps'],
};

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
};
export const PART_NAMES = Object.keys(BUILD);

/* One part's bundle, in the shape the page reads (window.__DASH_DATA__, and window.__SEALED__ for the ops job's
   lists), from the build's own data.js datasets and the opened sealed ones. A dataset missing from the build stays
   missing, so the page treats it as it would in the full data. */
export function buildPart(name, dashData, sealed) {
  if (!BUILD[name]) throw new Error('unknown part ' + name);
  const src = (dashData && dashData.datasets) || {};
  const picked = BUILD[name](src);
  const datasets = {};
  Object.entries(picked).forEach(([id, rows]) => { if (Object.prototype.hasOwnProperty.call(src, id)) datasets[id] = answerOf(rows); });
  const out = { __DASH_DATA__: { generated_at: dashData && dashData.generated_at ? str(dashData.generated_at) : null, datasets } };
  const extra = {};
  (PART_SEALED[name] || []).forEach((id) => { if (sealed && Array.isArray(sealed[id])) extra[id] = sealed[id]; });
  if (Object.keys(extra).length) out.__SEALED__ = { datasets: extra };
  return out;
}
/* What the page is told a part carries: its Zoho datasets and its ops lists. */
export const partDs = (name) => [...(PART_DATASETS[name] || []), ...(PART_SEALED[name] || [])];

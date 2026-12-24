/* What each Claude model costs, what a request cost, and how a refusal or a model this account cannot use looks.
   One copy, read by the backend (worker.js, legal.js) and by the daily jobs (scripts/claude_api.mjs).

   Prices are dollars per million tokens, which is also millionths of a dollar per token, from Anthropic's pricing page
   on Dec 23, 2026: in and out, what writing to the prompt cache costs (kept five minutes or an hour), and reading it
   back. A model that is not in the table is costed at the dearest price Anthropic lists, so a model set by hand can only
   make the monthly budget stop early, never late. Add a line here when a new model is used. */
export const PRICES = {
  'claude-opus-5-6': { in: 4, out: 20, w5: 5, w1h: 8, read: 0.2 },
  'claude-sonnet-5-5': { in: 2, out: 10, w5: 2.5, w1h: 4, read: 0.1 },
};
const DEAREST = { in: 15, out: 75, w5: 18.75, w1h: 30, read: 1.5 };
/* Web search is $10 for 1,000 searches, whatever the model. */
const SEARCH = 10000;
export const SONNET = 'claude-sonnet-5-5';
export const OPUS = 'claude-opus-5-6';

const str = (v) => (v == null ? '' : String(v));
const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
/* A dated copy of a model (claude-opus-5-6-20261115) costs what the model does. */
const baseOf = (model) => str(model).trim().toLowerCase().replace(/-\d{8}$/, '');
export const priceKnown = (model) => Object.prototype.hasOwnProperty.call(PRICES, baseOf(model));
export const priceOf = (model) => (priceKnown(model) ? PRICES[baseOf(model)] : DEAREST);

export const noUsage = () => ({ in: 0, w5: 0, w1h: 0, read: 0, out: 0, searches: 0 });
/* The API's `usage`, with the cached tokens kept apart because each is priced differently. */
export function usageOf(u) {
  const x = u && typeof u === 'object' ? u : {};
  const wrote = n(x.cache_creation_input_tokens);
  const hour = Math.min(wrote, n(x.cache_creation && x.cache_creation.ephemeral_1h_input_tokens));
  return { in: n(x.input_tokens), w5: wrote - hour, w1h: hour, read: n(x.cache_read_input_tokens), out: n(x.output_tokens), searches: n(x.server_tool_use && x.server_tool_use.web_search_requests) };
}
export const addUsage = (a, b) => { for (const k of ['in', 'w5', 'w1h', 'read', 'out', 'searches']) a[k] += n(b[k]); return a; };
/* Every token read, cached or not: what the log calls tokens in. */
export const tokensIn = (u) => n(u.in) + n(u.w5) + n(u.w1h) + n(u.read);
/* Millionths of a dollar. */
export function costOf(model, u) {
  const p = priceOf(model);
  return Math.round(n(u.in) * p.in + n(u.w5) * p.w5 + n(u.w1h) * p.w1h + n(u.read) * p.read + n(u.out) * p.out + n(u.searches) * SEARCH);
}

/* A refusal is an ordinary answer (HTTP 200) whose stop reason says Claude's safety rules stopped it; what was written
   before that is not a whole answer. `category` is what the API gives, when it gives one. */
export const refusalOf = (data) => (data && data.stop_reason === 'refusal' ? { category: str(data.stop_details && data.stop_details.category).replace(/[^a-z_ -]/gi, '').slice(0, 40) } : null);
export const refusedWords = (what, r) => `Claude declined to ${what}: its own safety rules stopped the answer${r && r.category ? ` (the reason it gives: ${r.category.replace(/_/g, ' ')})` : ''}. Nothing is wrong with the dashboard. Word it differently, or ask for a smaller part of it.`;

/* What to tell a person when the account will not pay for a request; '' when that is not what is wrong. Out of credit and
   at the monthly limit are put right in two places, so they are never named for each other. */
export const unpaid = (data) => {
  const t = JSON.stringify(data || {});
  if (/usage limits?/i.test(t)) return 'The Claude account has reached its spend limit for this month. Hemang can raise it in the Claude Console, under Spend limits.';
  return /credit|billing/i.test(t) ? 'Claude is out of API credit, so it cannot answer here for now. Hemang can add credit in the Claude Console, under Billing.' : '';
};

/* The account cannot use this model: it does not exist for the key, the key is not allowed it, or it needs a data
   retention setting the account does not have (Opus 5.6 asks for 30 days). Not a fault a retry can fix. */
export function cannotUse(status, data) {
  const t = str(typeof data === 'string' ? data : JSON.stringify(data || {})).toLowerCase();
  if (status === 404) return /model/.test(t);
  if (status === 403) return /\bmodel\b/.test(t) && !/api key/.test(t);
  if (status === 400) return /data retention|retention (?:policy|setting|period)|zero[- ]data/.test(t) || (/\bmodel\b/.test(t) && /not (?:available|found|supported|enabled|allowed)|does not exist|no access|not have access|invalid model/.test(t) && !/output_config|effort|thinking|tool/.test(t));
  return false;
}

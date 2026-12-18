/* Who could deliver work for our clients (Platform Providers, Hemang, Dec 18, 2026). Pure rules for the daily drafts job
   (scripts/fn_drafts.mjs), which reads each person's whole history once a day and, beside the draft, asks Claude whether
   they or their firm could deliver work for our clients and how good that work seems.

   The model's answer is held to the record here, the way every other line of the drafts job is: what they offer stands
   only with a sentence that is really in the history, a skill only when it is named there, a capability area only from
   Zoho's own picklist, and a judgment of quality only with the sentence it rests on. Everything that can be counted
   (how much we talk, who wrote last, meetings and calls, warmth) is counted here from the records, never asked of the
   model. */

export const AREAS = ['Tech Strategy & Advisory', 'Program & Project Mgmt', 'Lean, Process, Fractional', 'Custom Software', 'Integration & Automation', 'ERP & CRM Platforms', 'Enterprise AI', 'Data & Analytics', 'QA & Test Automation', 'Security & Compliance', 'IT Infrastructure/Network', 'Cloud & DevOps', 'Design & UX', 'Marketing & Content', 'Sales & Business Dev', 'Recruiting & Staffing', 'Accounting, Tax & Finance', 'Legal', 'Healthcare Domain', 'Insurance & Fin Services', 'Manufacturing Domain', 'Logistics Domain'];
const COULD = ['yes', 'maybe', 'no', 'unknown'];
const QUALITY = ['strong', 'good', 'mixed', 'unknown'];
const DAY = 864e5;
const str = (v) => (v == null ? '' : String(v));
const clean = (t, n) => str(t).replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
const unq = (t) => str(t).replace(/^["“]|["”]$/g, '').trim().slice(0, 300);

export const PROMPT = `Could they deliver work for our clients: "provider" judges whether this person, or the firm they run or work for, could deliver work for our clients as a platform provider, meaning a firm that builds, implements, staffs, runs or resells a service or product we could bring to a client or subcontract. "could" is "yes" when the history clearly shows they or their firm deliver such work, "maybe" when there are signs but it is not clear, "no" when they are a buyer, a job seeker, an introducer only or in another line of work, and "unknown" when the history does not say. "offers" says what they deliver in at most 25 plain words, and "offers_quote" is the one sentence from the history that shows it, copied exactly. "areas" lists the capability areas from this list that fit what they deliver, copied exactly: ${AREAS.join('; ')}. "skills" lists up to 12 tools, platforms or skills named in the history for their work, each written exactly as it appears there. "quality" is how good their work seems from what is said about it in the history, by them, by someone they worked for or by our team: "strong", "good", "mixed" or "unknown". Never judge quality from a title, a company name or a claim with nothing behind it; with no real sign, say "unknown". "quality_why" says why in at most 20 words, and "quality_quote" is the exact sentence it rests on (empty for "unknown").`;
export const JSON_KEYS = `"provider":{"could":"yes|maybe|no|unknown","offers":"","offers_quote":"","areas":[],"skills":[],"quality":"strong|good|mixed|unknown","quality_why":"","quality_quote":""}`;

/* The model's answer, held to the record. allText is the normalized history (any side); norm is the job's own normalizer. */
export function cleanProvider(raw, { allText, norm }) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const found = (q) => { const n = norm(q); return n.length >= 8 && allText.includes(n); };
  let could = COULD.includes(o.could) ? o.could : 'unknown';
  const offersQuote = unq(o.offers_quote);
  let offers = clean(o.offers, 200);
  /* a yes or maybe needs the sentence that shows it */
  if ((could === 'yes' || could === 'maybe') && !found(offersQuote)) { could = 'unknown'; offers = ''; }
  const fits = could === 'yes' || could === 'maybe';
  const areas = fits ? [...new Set((Array.isArray(o.areas) ? o.areas : []).map(str).filter((a) => AREAS.includes(a)))] : [];
  const skills = fits ? [...new Set((Array.isArray(o.skills) ? o.skills : []).map((x) => clean(x, 40)).filter((x) => x.length >= 2 && allText.includes(norm(x))))].slice(0, 12) : [];
  const qq = unq(o.quality_quote);
  let quality = QUALITY.includes(o.quality) ? o.quality : 'unknown';
  if (quality !== 'unknown' && !found(qq)) quality = 'unknown';
  return {
    could, offers: fits ? offers : '', offers_quote: fits ? offersQuote : '', areas, skills,
    quality, quality_why: quality === 'unknown' ? '' : clean(o.quality_why, 160), quality_quote: quality === 'unknown' ? '' : qq,
  };
}

/* What the records say about how we talk with them, counted. h: the job's history items { at, ch, who }. */
export function factsOf(h, nowMs) {
  const items = (Array.isArray(h) ? h : []).filter((x) => x && x.who !== 'auto' && Number.isFinite(Date.parse(x.at)));
  const t = (x) => Date.parse(x.at);
  const them = items.filter((x) => x.who === 'them');
  const us = items.filter((x) => x.who === 'us');
  const calls = items.filter((x) => x.who === 'call');
  const days = (xs) => new Set(xs.map((x) => new Date(t(x)).toISOString().slice(0, 10))).size;
  const newest = (xs) => (xs.length ? new Date(Math.max(...xs.map(t))).toISOString() : null);
  const oldest = (xs) => (xs.length ? new Date(Math.min(...xs.map(t))).toISOString() : null);
  const chans = [...new Set([...them, ...us].map((x) => str(x.ch)).filter(Boolean))];
  /* warmth, the same rule Founder Network Today uses: a meeting or call 30, an email from them 15, another message from
     them 10, anything from us 3, each halving every 90 days */
  /* a call is often on record twice (its summary and its transcript, or Zoho and the recorder): once a day */
  let warmth = 0;
  const callSeen = new Set();
  for (const x of items) {
    if (x.who === 'call') { const d = new Date(t(x)).toISOString().slice(0, 10); if (callSeen.has(d)) continue; callSeen.add(d); }
    const age = Math.max(0, (nowMs - t(x)) / DAY);
    const w = x.who === 'call' ? 30 : x.who === 'them' ? (x.ch === 'Email' ? 15 : 10) : x.who === 'us' ? 3 : 0;
    warmth += w * Math.pow(0.5, age / 90);
  }
  const lastThem = newest(them); const lastUs = newest(us);
  const twoWay90 = them.some((x) => nowMs - t(x) <= 90 * DAY) && us.some((x) => nowMs - t(x) <= 90 * DAY);
  return {
    n_them: them.length, n_us: us.length, call_days: days(calls), last_them: lastThem, last_us: lastUs, last_call: newest(calls),
    first: oldest(items), channels: chans, warmth: Math.round(warmth), two_way: them.length > 0 && us.length > 0, two_way_90: twoWay90,
    side: lastThem && (!lastUs || lastThem > lastUs) ? 'them' : lastUs ? 'us' : null,
  };
}

/* Who gets a provider read: people in the two campaigns who have actually talked with us, never someone we only wrote to. */
export const wantsRead = (p) => Boolean(p && p.core && (p.h || []).some((x) => x.who === 'them' || x.who === 'call'));

/* Whose firm a person's skills describe. A consultant's Zoho Account is often their day job, so what they deliver goes on
   that Account only when they run the firm (by their title) or the firm is very small (Zoho's No. Of employees). */
const RUNS_RE = /\b(?:co-?founder|founder|founding partner|owner|co-?owner|proprietor|principal|managing (?:partner|director|member)|sole member|ceo|chief executive|independent|freelance|self[- ]employed)\b/i;
const PRESIDENT_RE = /(?<!vice[ -])\bpresident\b/i;
export const SMALL_FIRM = 10;
export function sizeOf(v) {
  const m = /^\s*(\d[\d,]*)\s*(?:(\+)|-\s*(\d[\d,]*))?\s*$/.exec(str(v));
  if (!m) return null;
  const num = (x) => Number(x.replace(/,/g, ''));
  return m[3] ? num(m[3]) : num(m[1]);
}
export function runsFirm(title, size) {
  const t = str(title).trim();
  if (RUNS_RE.test(t) || PRESIDENT_RE.test(t) || /^partner$/i.test(t)) return 'title';
  const n = sizeOf(size);
  if (n != null && n <= SMALL_FIRM) return 'small';
  return null;
}

/* What goes to Zoho: one item per company, from everyone there who could deliver and runs that firm. */
export function capItems(rows, { ownCo, sizes } = {}) {
  const by = new Map(); const skipped = [];
  for (const r of rows) {
    const pv = r && r.provider; const id = str(r && r.account_id);
    if (!pv || !/^[0-9]{6,24}$/.test(id) || (pv.could !== 'yes' && pv.could !== 'maybe')) continue;
    if (ownCo && ownCo.test(str(r.company))) continue;
    if (!runsFirm(r.title, sizes && sizes.get ? sizes.get(id) : null)) { skipped.push(id); continue; }
    const it = by.get(id) || { account_id: id, areas: [], skills: [], notes: [] };
    it.areas.push(...pv.areas); it.skills.push(...pv.skills);
    if (pv.offers) it.notes.push(`${pv.offers} (from conversations with ${str(r.name) || 'their team'}${pv.could === 'maybe' ? '; not yet clear' : ''})`);
    by.set(id, it);
  }
  const items = [...by.values()].map((it) => ({ account_id: it.account_id, areas: [...new Set(it.areas)], skills: [...new Set(it.skills)].slice(0, 15), note: it.notes.join(' ').slice(0, 400) }))
    .filter((it) => it.areas.length || it.skills.length || it.note);
  items.skipped = [...new Set(skipped)].filter((id) => !by.has(id)).length;
  return items;
}

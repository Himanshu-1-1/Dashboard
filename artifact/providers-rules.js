/* Platform Providers: which people and firms to recommend (Hemang, Dec 18, 2026). Pure rules, shared by the tab
   (partners.js, window.CC_PROVIDERS) and the Node tests (tests/providers-rules.test.mjs).

   Hemang's brief: evaluate each person on our communication with them, our actual relationship and how deep it is, how
   warm they are, and the quality of work we expect from how we talk about them. Past delivery with us counts only once
   someone has delivered work for us; on Dec 18, 2026 nobody had, so it is shown and left out of the score.

   The inputs are already held to the record: the provider read and the counted facts come from the daily drafts job
   (scripts/provider_read.mjs), the relationship from Zoho. Mack's Partner Tier on the Account, once set, decides the
   order over any score: Premium, then Second tier, then Pursue; Not a platform provider leaves the recommendations. */
(function (root) {
  const DAY = 864e5;
  const TIERS = ['Premium', 'Second tier', 'Pursue', 'Not a platform provider'];
  const TIER_RANK = { Premium: 0, 'Second tier': 1, Pursue: 2 };
  const SET = { recommend: 45, warm: 60, cooling: 40, weights: { fit: 0.30, quality: 0.15, warmth: 0.15, depth: 0.15, relationship: 0.15, comm: 0.10 } };
  const FIT = { yes: 1, maybe: 0.5, no: 0, unknown: 0 };
  const QUALITY = { strong: 1, good: 0.75, mixed: 0.3, unknown: 0.4 };
  const QUALITY_WORD = { strong: 'Strong', good: 'Good', mixed: 'Mixed', unknown: 'Not known yet' };
  const str = (v) => (v == null ? '' : String(v));
  const roleList = (rel) => str(rel).split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  const dayF = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }) : ''; };

  /* c: { provider, pf, rel, b2b, signed, intros, clientDeal } ; now in ms */
  function factors(c, now) {
    const pv = c.provider || {}; const pf = c.pf || {};
    const out = {};
    /* Communication: how much we talk, both ways, and who wrote last */
    const comm = pf.two_way_90 ? 1 : pf.two_way ? 0.6 : pf.n_them ? 0.4 : 0.1;
    const lastBits = [pf.last_them ? `last from them ${dayF(pf.last_them)}` : 'nothing from them on record', pf.last_us ? `last from us ${dayF(pf.last_us)}` : null].filter(Boolean).join(', ');
    out.comm = { v: comm, word: pf.two_way_90 ? 'Two-way, recent' : pf.two_way ? 'Two-way, older' : pf.n_them ? 'They wrote, we did not answer' : 'Only we wrote',
      why: `${pf.n_them || 0} from them, ${pf.n_us || 0} from us${pf.channels && pf.channels.length ? ' on ' + pf.channels.join(', ') : ''}; ${lastBits}` };
    /* Our actual relationship: their roles in Zoho, a signed agreement, introductions, a client deal */
    const roles = roleList(c.rel);
    let rel = c.signed ? 1 : roles.some((r) => /Referral Partner|Platform Provider|Client/.test(r)) || c.clientDeal ? 0.7 : roles.includes('Founder Network') ? 0.5 : c.b2b ? 0.3 : 0.1;
    if (c.intros) rel = Math.min(1, rel + 0.2);
    out.relationship = { v: rel, word: c.signed ? 'Agreement signed' : roles.length ? roles.join(', ') : c.b2b ? 'B2B campaign' : 'No role in Zoho',
      why: [roles.length ? 'Relationship Type: ' + roles.join(', ') : null, c.b2b ? 'in the B2B campaign' : null, c.signed ? 'signed referral agreement' : null, c.intros ? `${c.intros} introduction${c.intros === 1 ? '' : 's'} made` : null, c.clientDeal ? 'a client deal on them or their company' : null].filter(Boolean).join('; ') || 'nothing beyond being in Zoho' };
    /* Depth: meetings and calls, and how long we have known them */
    const known = pf.first ? Math.max(0, (now - Date.parse(pf.first)) / DAY) : 0;
    const depth = Math.min((pf.call_days || 0) / 4, 1) * 0.7 + (known >= 365 ? 0.3 : known >= 90 ? 0.15 : 0);
    out.depth = { v: depth, word: pf.call_days ? `${pf.call_days} meeting or call day${pf.call_days === 1 ? '' : 's'}` : 'No meeting or call',
      why: pf.first ? `known since ${dayF(pf.first)}${pf.last_call ? ', last call ' + dayF(pf.last_call) : ''}` : 'no history on record' };
    /* Warmth: the Founder Network Today rule, recent contact counting most */
    const w = Number(pf.warmth) || 0;
    out.warmth = { v: Math.min(w, 100) / 100, word: w >= SET.warm ? 'Warm' : w >= SET.cooling ? 'Cooling' : 'Cold', why: `warmth ${w}: meetings and their messages count most, halving every 90 days` };
    /* Expected quality: Claude's read of what is said about their work, an inference */
    const q = QUALITY[pv.quality] != null ? pv.quality : 'unknown';
    out.quality = { v: QUALITY[q], word: QUALITY_WORD[q], inferred: true, why: q === 'unknown' ? 'nothing on record says how good their work is' : str(pv.quality_why), quote: str(pv.quality_quote) };
    out.fit = { v: FIT[pv.could] != null ? FIT[pv.could] : 0, word: pv.could === 'yes' ? 'Delivers work' : pv.could === 'maybe' ? 'Might deliver work' : pv.could === 'no' ? 'Not a provider' : 'Not known', why: str(pv.offers), quote: str(pv.offers_quote) };
    return out;
  }

  function scoreOf(c, now) {
    const f = factors(c, now);
    const W = SET.weights;
    const score = Math.round(100 * (W.fit * f.fit.v + W.quality * f.quality.v + W.warmth * f.warmth.v + W.depth * f.depth.v + W.relationship * f.relationship.v + W.comm * f.comm.v));
    const out = c.tier === 'Not a platform provider';
    return { score, factors: f, recommended: !out && f.fit.v > 0 && score >= SET.recommend };
  }

  /* Order of a company in the list: its tier first, then whether it is recommended, then the best score. */
  function rank(a, b) {
    const ta = TIER_RANK[a.tier] != null ? TIER_RANK[a.tier] : 9; const tb = TIER_RANK[b.tier] != null ? TIER_RANK[b.tier] : 9;
    if (ta !== tb) return ta - tb;
    if (Boolean(a.recommended) !== Boolean(b.recommended)) return a.recommended ? -1 : 1;
    return (b.score || 0) - (a.score || 0);
  }

  /* The default view: recommended, plus firms that deliver work, plus any firm Mack has tiered (never one he ruled out). */
  const inDefault = (x) => x.tier !== 'Not a platform provider' && (x.recommended || x.delivers || TIER_RANK[x.tier] != null);

  const api = { TIERS, SET, factors, scoreOf, rank, inDefault };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CC_PROVIDERS = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* The step for a week, beside each big target (Hemang, Dec 27, 2026: "Go ahead and do all 7", number 7 of the review:
   "1 of 300 meetings" said the same thing every day, and a line that never moves is a line nobody reads).

   The targets stay as they are. Next to one that is still far off stands what this week can do about it: one better than
   our own average over the last four full weeks. Doing it moves the average, so the step rises with us. It goes by working
   days, so a week with a holiday in it asks for less and one with none is passed over, and it never asks for more than
   the whole goal for a week where there is one.
   Where the page holds no dates for something (LinkedIn connections of ICP executives), it says nothing.

   `week_steps`: { campaign, step, now, avg, goal } for the rings on the Overview, ICP Prospecting, Medical Courier and
   Referrals (site/index.html, drawRings). The B2B meetings card, Path to target and the Founder Network scorecard ask
   `CC_WEEK_STEP.stepOf` with their own dates. Rules are pure (tests/week-step.test.mjs). Undo: drop the file; every
   place that asks for it works without. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_WEEK_STEP = api;
}(typeof window !== 'undefined' ? window : null, () => {
  const WEEKS = 4; const LOOK = 8; /* full weeks averaged, and how far back they are looked for */
  const shift = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const monday = (day) => { const d = new Date(day + 'T12:00:00Z'); return shift(day, -((d.getUTCDay() + 6) % 7)); };
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v == null ? '' : v));

  /* `days`: one Central-time day for each thing counted. `today`; `from` the Monday the step is for (this week's when it is
     not given); `goal` the whole goal for a week; `off` a Set of days nobody works. Null with fewer than two full weeks
     to go by. */
  function stepOf(days, { today, from, goal, off } = {}) {
    const at = from || monday(today); const list = (days || []).filter(isDay);
    const count = (a, b) => list.filter((d) => d >= a && d <= b).length;
    const work = (mon) => [0, 1, 2, 3, 4].filter((i) => !(off && off.has(shift(mon, i)))).length; /* working days in a week */
    const past = [];
    for (let i = 1; i <= LOOK && past.length < WEEKS; i += 1) { const mon = shift(at, -7 * i); if (work(mon)) past.push([count(mon, shift(mon, 6)), work(mon)]); }
    const days5 = work(at); if (past.length < 2 || !days5) return null;
    const sum = (k) => past.reduce((a, x) => a + x[k], 0);
    const avg = sum(0) / past.length; const pace = (sum(0) / sum(1)) * days5; /* what that average comes to in this week's working days */
    const next = Math.floor(pace + 1e-9) + 1; const full = goal > 0 ? goal : null;
    const step = full && next > full ? full : next;
    const end = shift(at, 6); const now = count(at, today < end ? today : end);
    return { from: at, now, avg: Math.round(avg * 10) / 10, step, left: Math.max(0, step - now), full, work: days5 };
  }
  /* "2 of 3 this week", and where the 3 comes from */
  const words = (s) => (s ? `${s.now} of ${s.step} this week` : '');
  const why = (s) => (s ? `A step for the week: ${s.full && s.step === s.full ? 'the whole goal' : `one better than our average of ${s.avg} over the last four full weeks${s.work && s.work < 5 ? `, for the ${s.work} working days of this one` : ''}`}. The target stays as it is.` : '');
  return { stepOf, words, why, monday, shift };
}));

(() => {
  if (typeof window === 'undefined' || !window.dash || typeof window.dash.calc !== 'function') return;
  const R = window.CC_WEEK_STEP; const CT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (v) => { if (!v) return null; if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v); const t = Date.parse(v); return Number.isFinite(t) ? CT.format(t) : null; };
  window.dash.calc('week_steps', {
    title: 'The step for this week',
    description: 'For each campaign target whose progress is dated: how many this week, our average over the last four full weeks, and the step (one better than that average, for the working days this week has).',
    inputs: ['met_days', 'qa_contact_rows', 'mc_people', 'deals_tagged', 'agreements', 'rb_rows'],
    fn: (met_days, qa_contact_rows, mc_people, deals_tagged, agreements, rb_rows) => {
      const today = CT.format(Date.now());
      const off = typeof CC_RULES === 'undefined' ? null : CC_RULES.daysOff; const excluded = typeof CC_RULES === 'undefined' ? () => false : CC_RULES.excluded; /* the page's own rules (site/index.html) */
      const who = new Map(qa_contact_rows.map((r) => [String(r.id), r])); const courier = new Set(mc_people.map((p) => String(p.contact_id)));
      const met = { fn: [], icp: [], mc: [], rp: [] };
      for (const m of met_days) {
        const r = who.get(String(m.id)); if (r && excluded(r.priority)) continue;
        const c = (r && r.camps) || [];
        ['fn', 'icp', 'rp'].forEach((k) => { if (c.includes(k)) met[k].push(...m.days); });
        if (courier.has(String(m.id))) met.mc.push(...m.days);
      }
      const made = (name) => deals_tagged.filter((d) => d.kind === 'Client' && d.campaign === name).map((d) => dayOf(d.created));
      const rows = [
        ['fn', 'meetings', met.fn], ['icp', 'meetings', met.icp],
        ['icp', 'deals', made('ICP Prospecting')], ['fn', 'opps', made('Founder Network')], ['mc', 'deals', made('Medical Courier')],
        ['rp', 'agreements', agreements.filter((a) => a.kind === 'Referral agreement').map((a) => dayOf(a.sent))],
        ['rp', 'referred', rb_rows.filter((d) => d.referred).map((d) => dayOf(d.created))],
      ];
      return rows.map(([campaign, step, days]) => { const s = R.stepOf(days, { today, off }); return s ? { campaign, step, now: s.now, avg: s.avg, goal: s.step, work: s.work } : null; }).filter(Boolean);
    },
  });
})();

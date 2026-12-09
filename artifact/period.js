/* The period control (Hemang, Dec 9, 2026; Mack pointed at QuickBooks' report period): one drop-down of presets
   (Yesterday, This week, Last week, This month, Last month, Custom range) with From and To dates beside it. Shared by
   "Who we spoke with recently" (spoke.js) and "P1 Daily Pipeline Movement" (p1move.js), each with its own choice.
   Public passcode-locked site only; loaded before both.

   Rules (pure, window.CC_PERIOD and module.exports; tests/period.test.mjs):
   - Days are plain Central-time days (YYYY-MM-DD). `today` is today's, `last` the latest day a section shows
     (yesterday for most: neither section shows a day still in progress).
   - Weeks run Monday to Sunday. This week and This month run from their first day through `last`, so on a Monday,
     or on the 1st, they have no finished day yet and come back `empty`.
   - Last week and Last month are whole.
   - A range is cut to the section's own first and last day (`fit`); a range wholly outside them is `empty`. */
(() => {
  const PRESETS = [['yesterday', 'Yesterday'], ['this_week', 'This week'], ['last_week', 'Last week'], ['this_month', 'This month'], ['last_month', 'Last month'], ['custom', 'Custom range']];
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const isDay = (s) => DAY_RE.test(String(s)) && Number.isFinite(dayMs(s)) && new Date(dayMs(s)).toISOString().slice(0, 10) === String(s);
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const dowMon = (s) => (new Date(dayMs(s)).getUTCDay() + 6) % 7;
  const monthStart = (s) => String(s).slice(0, 8) + '01';
  const monthEnd = (s) => { const [y, m] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10); };
  const weekStart = (s) => addDays(s, -dowMon(s));
  const daysIn = (r) => (r && r.from <= r.to ? Math.round((dayMs(r.to) - dayMs(r.from)) / 864e5) + 1 : 0);

  /* The range a preset names, before it is cut to what a section can show. from may fall after to. */
  const rangeOf = (key, today, last) => {
    if (key === 'yesterday') return { from: last, to: last };
    if (key === 'this_week') return { from: weekStart(today), to: last };
    if (key === 'last_week') { const from = addDays(weekStart(today), -7); return { from, to: addDays(from, 6) }; }
    if (key === 'this_month') return { from: monthStart(today), to: last };
    if (key === 'last_month') { const to = addDays(monthStart(today), -1); return { from: monthStart(to), to }; }
    return null;
  };
  /* Cut a range to [min, max]. empty: nothing of it can be shown. */
  const fit = (r, min, max) => {
    const from = min && r.from < min ? min : r.from;
    const to = max && r.to > max ? max : r.to;
    if (from > to) { const d = max && from > max ? max : from; return { from: d, to: d, empty: true }; }
    return { from, to, empty: false };
  };
  /* Which preset a range is, for the drop-down after the dates were stepped or typed. */
  const keyOf = (r, today, last) => {
    for (const [k] of PRESETS) {
      const p = rangeOf(k, today, last);
      if (p && p.from === r.from && p.to === r.to) return k;
    }
    return 'custom';
  };
  /* What kind of span a range is: a day, a week (Monday to Sunday, or to `last` in the running week), a month. */
  const shapeOf = (r, last) => {
    if (r.from === r.to) return 'day';
    if (dowMon(r.from) === 0 && (r.to === addDays(r.from, 6) || (r.to === last && r.to < addDays(r.from, 6)))) return 'week';
    if (r.from === monthStart(r.from) && r.to.slice(0, 7) === r.from.slice(0, 7) && (r.to === monthEnd(r.from) || r.to === last)) return 'month';
    return 'span';
  };
  /* The week or month before (dir -1) or after (dir 1) this one, never past `last` or before `min`; else null. */
  const step = (r, dir, last, min) => {
    const shape = shapeOf(r, last);
    let from = null; let to = null;
    if (shape === 'week') { from = addDays(r.from, 7 * dir); to = addDays(from, 6); }
    else if (shape === 'month') {
      const [y, m] = r.from.split('-').map(Number);
      from = new Date(Date.UTC(y, m - 1 + dir, 1, 12)).toISOString().slice(0, 10);
      to = monthEnd(from);
    } else return null;
    if (from > last || (min && to < min)) return null;
    return { from, to: to > last ? last : to };
  };

  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const wdy = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const label = (r) => {
    if (r.from === r.to) return wdy.format(new Date(dayMs(r.from)));
    const sameYear = r.from.slice(0, 4) === r.to.slice(0, 4);
    return (sameYear ? wd : wdy).format(new Date(dayMs(r.from))) + ' to ' + wdy.format(new Date(dayMs(r.to)));
  };

  const API = { PRESETS, isDay, addDays, dowMon, weekStart, monthStart, monthEnd, daysIn, rangeOf, fit, keyOf, shapeOf, step, label };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.CC_PERIOD) return;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  /* The control. o: {id, key, from, to, min, max, first (the first preset's wording), onPreset(key), onDates(from, to)}.
     The section redraws itself in both callbacks; focus then returns to the part that was used. */
  API.control = (o) => {
    const box = el('div', 'cc-period');
    box.dataset.periodId = o.id;
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Period');
    const refocus = (part) => { const n = document.querySelector(`.cc-period[data-period-id="${o.id}"] [data-part="${part}"]`); if (n) n.focus(); };
    const field = (text, node, part) => { const l = el('label', 'cc-period-field'); node.dataset.part = part; l.append(el('span', null, text), node); return l; };

    const sel = el('select');
    PRESETS.forEach(([k, t]) => { const op = el('option', null, k === 'yesterday' && o.first ? o.first : t); op.value = k; if (k === o.key) op.selected = true; sel.append(op); });
    sel.addEventListener('change', () => { o.onPreset(sel.value); refocus(sel.value === 'custom' ? 'from' : 'preset'); });

    const date = (value, part) => {
      const i = el('input'); i.type = 'date'; i.value = value;
      if (o.min) i.min = o.min;
      if (o.max) i.max = o.max;
      i.addEventListener('change', () => {
        let v = i.value;
        if (!isDay(v)) { i.value = value; return; }
        if (o.min && v < o.min) v = o.min;
        if (o.max && v > o.max) v = o.max;
        /* the other end follows when the two would cross */
        const from = part === 'from' ? v : (o.from > v ? v : o.from);
        const to = part === 'to' ? v : (o.to < v ? v : o.to);
        o.onDates(from, to);
        refocus(part);
      });
      return i;
    };
    box.append(field('Period', sel, 'preset'), field('From', date(o.from, 'from'), 'from'), field('To', date(o.to, 'to'), 'to'));
    return box;
  };
  window.CC_PERIOD = API;
})();

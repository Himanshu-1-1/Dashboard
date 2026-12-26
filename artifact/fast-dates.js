/* Dates, fast. `date.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })` builds a new formatter every time it is
   called (about 40 µs), and the page asks tens of thousands of times: working out the meetings alone took over a second.
   Here the browser's own formatter is kept for each language and set of options and used again, so the words are the
   same and only the building is saved. Anything unusual (an invalid date, a list of languages, an option that is not a
   plain value) goes to the browser's own function untouched. Undo: drop this file and its tag; nothing depends on it. */
(() => {
  'use strict';
  const P = Date.prototype;
  if (P.toLocaleDateString.ccFast || typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return;
  const DATE = ['weekday', 'year', 'month', 'day']; const TIME = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits'];
  const has = (o, keys) => keys.some((k) => o[k] !== undefined);
  /* what each function fills in when none of its own fields were asked for (ECMA-402, ToDateTimeOptions) */
  const FILL = {
    toLocaleDateString: (o) => (has(o, DATE) ? null : { year: 'numeric', month: 'numeric', day: 'numeric' }),
    toLocaleTimeString: (o) => (has(o, TIME) ? null : { hour: 'numeric', minute: 'numeric', second: 'numeric' }),
    toLocaleString: (o) => (has(o, DATE) || has(o, TIME) ? null : { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }),
  };
  const PLAIN = { string: 1, number: 1, boolean: 1 };
  const kept = new Map(); const MOST = 500;
  Object.keys(FILL).forEach((name) => {
    const own = P[name];
    const fast = function (lang, options) {
      const t = this instanceof Date ? this.getTime() : NaN;
      if (t !== t || (lang !== undefined && typeof lang !== 'string') || (options !== undefined && (options === null || typeof options !== 'object'))) return own.apply(this, arguments);
      let key = name + '|' + lang;
      if (options) for (const k in options) { const v = options[k]; if (v === undefined) continue; if (!PLAIN[typeof v]) return own.apply(this, arguments); key += '|' + k + '=' + v; }
      let f = kept.get(key);
      if (!f) {
        const o = { ...options };
        if (o.dateStyle !== undefined || o.timeStyle !== undefined) return own.apply(this, arguments);
        f = new Intl.DateTimeFormat(lang, { ...o, ...FILL[name](o) });
        if (kept.size >= MOST) kept.clear();
        kept.set(key, f);
      }
      return f.format(t);
    };
    Object.defineProperty(fast, 'ccFast', { value: true }); Object.defineProperty(fast, 'name', { value: name });
    Object.defineProperty(P, name, { value: fast, writable: true, configurable: true, enumerable: false });
  });
})();

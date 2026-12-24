/* Christmas and New Year wishes: which one is in season, and what Claude is asked to write.

   Asked for on the Sales Engine call of Dec 24, 2026: a suggestion on every person's page that writes a wish in the
   context of what was last said, so that nobody gets the same words, and that follows the day: ahead of it, on it, and
   for a few days after.

   Rules only, so the tests can run them. artifact/ask.js draws the buttons under “Ask Claude about …”. Undo: drop this file
   from refresh.yml and site/index.html, and the buttons are gone. */
(function (root, make) { const api = make(); if (typeof module === 'object' && module.exports) module.exports = api; else root.CC_WISH = api; }(typeof self !== 'undefined' ? self : this, () => {
  const TZ = 'America/Chicago'; /* a day here is a Central-time day, like everywhere on the dashboard */
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const RECORD = 24000; /* the newest part of the person's record: enough for one warm detail, at about 2 cents a wish */
  const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: TZ });
  const noon = (day) => Date.parse(`${day}T12:00:00Z`);
  const words = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;
  const ago = (n) => (n === 1 ? 'yesterday' : `${n} days ago`);

  /* before and after: how many days ahead of the day the button comes, and how many days after it the button stays */
  const FEASTS = [
    { key: 'christmas', label: 'Christmas wish', name: 'Christmas', md: '12-25', before: 5, after: 3,
      when: (n) => (n > 1 ? `Christmas is in ${n} days, so wish it ahead of time.` : n === 1 ? 'Today is Christmas Eve.' : n === 0 ? 'Today is Christmas Day.'
        : `Christmas Day was ${ago(-n)}: hope that they had a wonderful Christmas, and wish them well for the rest of the holidays.`),
      say: 'Say both merry Christmas and happy holidays.' },
    { key: 'new_year', label: 'New Year wish', name: 'New Year', md: '01-01', before: 6, after: 6,
      when: (n) => (n > 1 ? `New Year’s Day is in ${n} days, so wish it ahead of time.` : n === 1 ? 'Today is New Year’s Eve.' : n === 0 ? 'Today is New Year’s Day.'
        : `New Year’s Day was ${ago(-n)}: hope that their year has started well.`),
      say: 'Wish them a happy new year.' },
  ];
  /* the nearest one: in December the next New Year’s Day, in January the one just past */
  const dateOf = (f, day) => {
    const y = Number(day.slice(0, 4));
    return [y - 1, y, y + 1].map((v) => `${v}-${f.md}`).sort((a, b) => Math.abs(noon(a) - noon(day)) - Math.abs(noon(b) - noon(day)))[0];
  };
  /* The wishes in season on a day, the nearest day first: [{ key, label, days }], days being how far off it still is. */
  const due = (now) => {
    const day = dayOf(now);
    return FEASTS.map((f) => ({ f, days: Math.round((noon(dateOf(f, day)) - noon(day)) / 864e5) }))
      .filter(({ f, days }) => days <= f.before && days >= -f.after)
      .sort((a, b) => Math.abs(a.days) - Math.abs(b.days))
      .map(({ f, days }) => ({ key: f.key, label: f.label, days }));
  };
  /* What the button asks. The rules of a message (its channel, whose voice, the words we never use) are the backend's own. */
  const ask = (key, first, now) => {
    const f = FEASTS.find((x) => x.key === key); const w = due(now).find((x) => x.key === key);
    if (!f || !w) return '';
    return [
      `Write a short ${f.name} wish for ${first}, for me to send today, ${words(dayOf(now))}. ${f.when(w.days)} ${f.say}${w.days < 0 ? ' Never write “belated”, and do not say sorry for being late.' : ''}`,
      `Make it theirs: one warm detail from what we last talked about or from what they told us, so that nobody could think the same words went to everyone. If the records hold nothing that suits a wish, keep it simple and sincere, and make nothing up.`,
      `Do not guess from a name what someone celebrates. If they have told us that they celebrate something else, or the records show a loss or an illness, choose words that fit that instead.`,
      `It is only a wish. No question, no request, no link, no offer, and nothing about work that is open, late or being sold.`,
      `Two or three short sentences, for the channel that we last used with them. Name the channel in one line, then the message, and add nothing else.`,
    ].join('\n');
  };
  /* the buttons for one person's box, in the shape artifact/ask.js draws */
  const buttons = (first, now) => due(now).map((w) => ({ label: w.label, tip: 'Written from what you last talked about, for today', ask: ask(w.key, first, now), quick: RECORD }));

  return { due, ask, buttons, FEASTS, RECORD };
}));

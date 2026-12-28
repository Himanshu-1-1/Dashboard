/* Wishes: which occasion is near, who gets a wish for it, in what order, and what to say.

   Asked for on the Sales Engine call of Dec 24, 2026 and by Hemang that evening: “Give me one place under People for
   wishes … birthday, Holi, Diwali, Christmas, Thanksgiving, whatever it is, we get a list of people that we should send
   out these wishes to, and that is prioritized”, and “Send a Christmas wish” at the top of a contact card and of a draft.

   Rules only, so the tests and the daily job (scripts/wishes.mjs) run the same ones. artifact/wishes-tab.js draws the tab
   and the line at the top of a card; artifact/ask.js draws the wish buttons under “Ask Claude about …”.

   Nobody's background is ever read from their name. A wish that not everyone keeps goes only to people who have
   exchanged it with us before, people in a country where the day is a public holiday (Geography in Zoho, or the country
   code of their phone), and people a teammate added. To add an occasion: one entry in OCCASIONS. Holi, Diwali and Eid
   follow the moon, so their days are a table (MOON) that needs new years added; the tab says when one has run out. */
(function (root, make) { const api = make(); if (typeof module === 'object' && module.exports) module.exports = api; else root.CC_WISH = api; }(typeof self !== 'undefined' ? self : this, () => {
  const TZ = 'America/Chicago'; /* a day here is a Central-time day, like everywhere on the dashboard */
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const RECORD = 24000; /* the newest part of the person's record: enough for one warm detail, at about 2 cents a wish */
  const DAY = 864e5;
  const str = (v) => (v == null ? '' : String(v));
  const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: TZ });
  const noon = (day) => Date.parse(`${day}T12:00:00Z`);
  const shift = (day, n) => new Date(noon(day) + n * DAY).toISOString().slice(0, 10);
  const between = (a, b) => Math.round((noon(b) - noon(a)) / DAY); /* days from a to b */
  const words = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;
  const ago = (n) => (n === 1 ? 'yesterday' : `${n} days ago`);
  const two = (n) => String(n).padStart(2, '0');

  /* ---------- the days ---------- */
  /* Holi and Diwali by the New Delhi calendar, checked against the moon's own dates (Dec 24, 2026; India's government lists
     Holi 2027 a day later, inside the days the wish is offered). Eid al-Fitr is the expected day: the moon decides. */
  const MOON = {
    holi: { 2027: '03-22', 2028: '03-11', 2029: '03-01', 2030: '03-20', 2031: '03-09' },
    eid: { 2027: '03-10', 2028: '02-27' },
    diwali: { 2026: '11-08', 2027: '10-29', 2028: '10-17', 2029: '11-05', 2030: '10-26', 2031: '11-14' },
  };
  const easter = (y) => {
    const a = y % 19; const b = Math.floor(y / 100); const c = y % 100; const d = Math.floor(b / 4); const e = b % 4;
    const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
    const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return `${two(Math.floor(n / 31))}-${two((n % 31) + 1)}`;
  };
  const thanksgiving = (y) => { const first = new Date(Date.UTC(y, 10, 1)).getUTCDay(); return `11-${two(1 + ((4 - first + 7) % 7) + 21)}`; }; /* the fourth Thursday of November */
  const moon = (key) => (y) => (MOON[key][y] || null);
  const fixed = (md) => () => md;

  /* ---------- the occasions ----------
     md      the day in a year, or null when the table has none
     before  how many days ahead of the day the wish is offered, and after how many days past it
     since   how long before the day a wish already counts as this one (people say merry Christmas from early December)
     who     everyone (all the people we know), us (them, without those known to live elsewhere), or shared (see the top)
     land    where the day is a public holiday, for `shared`
     when    what a writer should know about the day; say: what the wish must hold
     ready   the wordings ready to send: v(first, n, y) with the name (may be empty), the days still to go and the year
             of the day; `known` only for someone we have talked with */
  const hi = (f, rest) => (f ? `Hi ${f}, ${rest}` : `Hi, ${rest}`);
  const to = (f) => (f ? `, ${f}` : '');
  const plain = (name) => (n) => (n > 1 ? `${name} is in ${n} days, so wish it ahead of time.` : n === 1 ? `${name} is tomorrow.` : n === 0 ? `Today is ${name}.` : `${name} was ${ago(-n)}: hope that they had a wonderful day.`);
  const OCCASIONS = [
    { key: 'christmas', name: 'Christmas', label: 'Christmas wish', a: 'a Christmas wish', md: fixed('12-25'), before: 5, after: 3, since: 20, who: 'everyone',
      when: (n) => (n > 1 ? `Christmas is in ${n} days, so wish it ahead of time.` : n === 1 ? 'Today is Christmas Eve.' : n === 0 ? 'Today is Christmas Day.'
        : `Christmas Day was ${ago(-n)}: hope that they had a wonderful Christmas, and wish them well for the rest of the holidays.`),
      say: 'Say both merry Christmas and happy holidays.',
      subject: (f, n) => (n >= 0 ? 'Merry Christmas and happy holidays' : 'I hope you had a wonderful Christmas'),
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'merry Christmas and happy holidays to you and your family! I hope you get some good time with the people you love.') : hi(f, 'I hope you and your family had a wonderful Christmas! Enjoy the rest of the holidays.')) },
        { id: 'season', label: 'For the whole season', v: (f, n, y) => (n >= 0 ? `Merry Christmas${to(f)}! Wishing you and your family a wonderful holiday season and a happy, healthy ${y + 1}.` : `I hope you had a merry Christmas${to(f)}! Wishing you and your family happy holidays and a healthy ${y + 1}.`) },
        { id: 'year', label: 'With the year ahead', v: (f, n, y) => (n >= 0 ? `Merry Christmas and happy holidays${to(f)}! Wishing you a good rest, and a great start to ${y + 1}.` : hi(f, `I hope Christmas was good to you and your family. Happy holidays, and a great start to ${y + 1}!`)) },
        { id: 'thanks', label: 'Glad to know them', known: true, v: (f, n) => (n >= 0 ? hi(f, 'merry Christmas and happy holidays! I am glad our paths crossed, and I wish you and your family all the best.') : hi(f, 'I hope you had a wonderful Christmas! I am glad our paths crossed, and I wish you and your family happy holidays.')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Merry Christmas and happy holidays${to(f)}! Enjoy the break.` : `I hope you had a great Christmas${to(f)}! Happy holidays to you and your family.`) },
      ] },
    { key: 'new_year', name: 'New Year', label: 'New Year wish', a: 'a New Year wish', md: fixed('01-01'), before: 6, after: 6, since: 6, who: 'everyone',
      when: (n) => (n > 1 ? `New Year’s Day is in ${n} days, so wish it ahead of time.` : n === 1 ? 'Today is New Year’s Eve.' : n === 0 ? 'Today is New Year’s Day.'
        : `New Year’s Day was ${ago(-n)}: hope that their year has started well.`),
      say: 'Wish them a happy new year.',
      subject: (f, n, y) => (n >= 0 ? `Happy new year${to(f)}` : `A good start to ${y}`),
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n, y) => (n >= 0 ? hi(f, `happy new year to you and your family! I hope ${y} brings you good health and a lot to be proud of.`) : hi(f, `happy new year! I hope ${y} has started well for you and your family.`)) },
        { id: 'year', label: 'For the year ahead', v: (f, n, y) => `Happy new year${n > 1 ? ' in advance' : ''}${to(f)}! Wishing you and your family a healthy, happy and successful ${y}.` },
        { id: 'news', label: 'A year of good news', v: (f, n, y) => hi(f, `happy new year! I hope ${y} is a year of good news for you and your family.`) },
        { id: 'thanks', label: 'Glad to know them', known: true, v: (f, n, y) => hi(f, `happy new year! I am glad our paths crossed, and I hope ${y} is a great year for you and your family.`) },
        { id: 'short', label: 'Short', v: (f, n, y) => `Happy new year${to(f)}! All the best for ${y}.` },
      ] },
    { key: 'eid', name: 'Eid al-Fitr', label: 'Eid wish', a: 'an Eid wish', md: moon('eid'), about: true, before: 1, after: 4, since: 3, who: 'shared',
      land: ['AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'JO', 'EG', 'PK', 'BD', 'ID', 'MY', 'TR', 'MA'],
      when: plain('Eid al-Fitr'), say: 'Say Eid Mubarak.', subject: () => 'Eid Mubarak',
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'Eid Mubarak to you and your family! I hope the day brings you joy, peace and good company.') : hi(f, 'Eid Mubarak! I hope you and your family had a wonderful celebration.')) },
        { id: 'short', label: 'Short', v: (f) => `Eid Mubarak${to(f)}! Warm wishes to you and your family.` },
      ] },
    { key: 'holi', name: 'Holi', label: 'Holi wish', a: 'a Holi wish', md: moon('holi'), before: 1, after: 3, since: 3, who: 'shared', land: ['IN', 'NP'],
      when: plain('Holi'), say: 'Say happy Holi.', subject: (f) => `Happy Holi${to(f)}`,
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'happy Holi to you and your family! I hope the day is full of color, music and good food.') : hi(f, 'happy Holi! I hope you and your family had a day full of color.')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Happy Holi${to(f)}! Have a colorful day.` : `Happy Holi${to(f)}! I hope it was a colorful one.`) },
      ] },
    { key: 'easter', name: 'Easter', label: 'Easter wish', a: 'an Easter wish', md: easter, before: 2, after: 2, since: 4, who: 'shared', land: [],
      when: plain('Easter'), say: 'Say happy Easter.', subject: (f) => `Happy Easter${to(f)}`,
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'happy Easter to you and your family! I hope you have a bright and restful weekend.') : hi(f, 'I hope you and your family had a wonderful Easter!')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Happy Easter${to(f)}! Enjoy the weekend.` : `I hope you had a happy Easter${to(f)}!`) },
      ] },
    { key: 'july4', name: 'Independence Day', label: 'Fourth of July wish', a: 'a Fourth of July wish', md: fixed('07-04'), before: 2, after: 1, since: 3, who: 'us',
      when: plain('the Fourth of July'), say: 'Say happy Fourth of July.', subject: () => 'Happy Fourth of July',
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'happy Fourth of July to you and your family! Enjoy the day.') : hi(f, 'I hope you and your family had a great Fourth of July!')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Happy Fourth of July${to(f)}! Enjoy the fireworks.` : `I hope you had a great Fourth of July${to(f)}!`) },
      ] },
    { key: 'diwali', name: 'Diwali', label: 'Diwali wish', a: 'a Diwali wish', md: moon('diwali'), before: 2, after: 4, since: 5, who: 'shared', land: ['IN', 'NP', 'SG', 'MY', 'MU', 'LK'],
      when: plain('Diwali'), say: 'Say happy Diwali.', subject: (f) => `Happy Diwali${to(f)}`,
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'happy Diwali to you and your family! I hope the festival fills your home with light, sweets and good company.') : hi(f, 'I hope you and your family had a wonderful Diwali, full of light and good company!')) },
        { id: 'year', label: 'For the year ahead', v: (f) => `Happy Diwali${to(f)}! May the year ahead bring you and your family health, happiness and success.` },
        { id: 'short', label: 'Short', v: (f) => `Happy Diwali${to(f)}! Wishing you and your family light and good health.` },
      ] },
    { key: 'thanksgiving', name: 'Thanksgiving', label: 'Thanksgiving wish', a: 'a Thanksgiving wish', md: thanksgiving, before: 3, after: 2, since: 6, who: 'us',
      when: plain('Thanksgiving'), say: 'Say happy Thanksgiving.', subject: (f) => `Happy Thanksgiving${to(f)}`,
      ready: [
        { id: 'family', label: 'To them and their family', v: (f, n) => (n >= 0 ? hi(f, 'happy Thanksgiving to you and your family! I hope you have a full table and good company.') : hi(f, 'I hope you and your family had a wonderful Thanksgiving!')) },
        { id: 'thanks', label: 'Thankful for them', known: true, v: (f, n) => (n >= 0 ? hi(f, 'happy Thanksgiving! I am thankful for the good people I have met through work, and you are one of them.') : hi(f, 'I hope you had a wonderful Thanksgiving! I am thankful for the good people I have met through work, and you are one of them.')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Happy Thanksgiving${to(f)}! Enjoy the day with your family.` : `I hope you had a great Thanksgiving${to(f)}!`) },
      ] },
    { key: 'birthday', name: 'Birthday', label: 'Birthday wish', a: 'a birthday wish', md: null, before: 0, after: 4, since: 2, who: 'birthday',
      when: (n) => (n > 0 ? 'Their birthday is coming up: write it to be sent on the day.' : n === 0 ? 'Today is their birthday.' : `Their birthday was ${ago(-n)}: hope that they had a wonderful day.`),
      say: 'Wish them a happy birthday, and never mention an age.', subject: (f, n) => (n >= 0 ? `Happy birthday${to(f)}` : `I hope you had a wonderful birthday${to(f)}`),
      ready: [
        { id: 'day', label: 'For the day', v: (f, n) => (n >= 0 ? `Happy birthday${to(f)}! I hope you have a wonderful day and a great year ahead.` : hi(f, 'I hope you had a wonderful birthday! Wishing you a great year ahead.')) },
        { id: 'health', label: 'Good health', v: (f, n) => (n >= 0 ? hi(f, 'happy birthday! Wishing you good health, happiness and a year to remember.') : hi(f, 'happy birthday! I hope the day was a good one, and that the year brings you health and happiness.')) },
        { id: 'short', label: 'Short', v: (f, n) => (n >= 0 ? `Happy birthday${to(f)}! Enjoy your day.` : `I hope you had a great birthday${to(f)}!`) },
      ] },
  ];
  const byKey = new Map(OCCASIONS.map((o) => [o.key, o]));
  const get = (key) => byKey.get(key) || null;

  /* ---------- when ---------- */
  /* The day of an occasion nearest to a day: in December the next New Year's Day, in January the one just past. A birthday
     (a month and a day) takes the person's own; Feb 29 is wished on Feb 28 in other years. */
  const mdDays = (md, y) => (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? `${y}-02-28` : `${y}-${md}`);
  const candidates = (o, day, bday) => {
    const y = Number(day.slice(0, 4));
    return [y - 1, y, y + 1].map((v) => { const md = o.who === 'birthday' ? bday : o.md(v); return md ? mdDays(md, v) : null; }).filter(Boolean);
  };
  const nearest = (o, day, bday) => candidates(o, day, bday).sort((a, b) => Math.abs(between(day, a)) - Math.abs(between(day, b)))[0] || null;
  /* the next one that is not over yet: { day, days } */
  const next = (o, day, bday) => { const d = candidates(o, day, bday).filter((x) => between(day, x) >= -o.after).sort()[0]; return d ? { day: d, days: between(day, d) } : null; };
  /* one occasion of one year: the name a sent mark and a written message carry */
  const tag = (key, day) => `${key}-${day.slice(0, 4)}`;
  const inSeason = (o, days) => days <= o.before && days >= -o.after;
  /* The wishes in season on a day for everyone or a country, the nearest day first: [{ key, label, days, day }]. Birthdays
     and the days that not everyone keeps depend on the person: `dueFor`. */
  const seasonal = (now, keep) => {
    const day = dayOf(now);
    return OCCASIONS.filter((o) => o.md && keep(o)).map((o) => { const d = nearest(o, day); return d ? { key: o.key, label: o.label, days: between(day, d), day: d } : null; })
      .filter((w) => w && inSeason(get(w.key), w.days)).sort((a, b) => Math.abs(a.days) - Math.abs(b.days));
  };
  const due = (now) => seasonal(now, (o) => o.who === 'everyone' || o.who === 'us');
  /* every occasion with its next day, soonest first; `days` null when the table has no day for it any more */
  const coming = (now) => {
    const day = dayOf(now);
    return OCCASIONS.filter((o) => o.md).map((o) => { const n = next(o, day); return { key: o.key, name: o.name, about: Boolean(o.about), day: n ? n.day : null, days: n ? n.days : null }; })
      .sort((a, b) => (a.days == null ? 1e6 : a.days) - (b.days == null ? 1e6 : b.days));
  };

  /* ---------- who ----------
     A person here is { id, first, priority, staff, dnc, talked, lastAt, land, bday, seen, on, off }:
       talked  there is a conversation with them on record, lastAt when the latest was
       land    the country they are in, as two letters, '' when nothing says
       bday    'MM-DD' or null
       seen    { <occasion>: { us: [days we wished them], them: [days they wished us] } }
       on/off  the occasions a teammate added them to or left them out of (Sets) */
  const OUT = new Set(['9', '11', '33']); /* left out of every campaign */
  const FIRST = ['1', '99', '3']; /* the order asked for on the call: Priority 1, then 99; then 3 */
  const known = (p) => !p.staff && !p.dnc && !/@|\btest\b/i.test(str(p.name)) /* a mailbox filed as a person, a record somebody made to try Zoho */ && !OUT.has(str(p.priority)) && (Boolean(p.talked) || FIRST.includes(str(p.priority)));
  const shared = (o, p) => { const s = (p.seen || {})[o.key]; return Boolean(s && ((s.us || []).length || (s.them || []).length)) || (o.land || []).includes(p.land); };
  /* can this wish be offered to this person at all (the line on their card) */
  const fits = (o, p) => {
    if (p.dnc || p.staff || (p.off && p.off.has(o.key))) return false;
    if (o.who === 'birthday') return Boolean(p.bday);
    if (p.on && p.on.has(o.key)) return true;
    if (o.who === 'us') return !p.land || p.land === 'US';
    return o.who === 'everyone' || shared(o, p);
  };
  /* are they on the list of people to send it to */
  const listed = (o, p) => fits(o, p) && (Boolean(p.on && p.on.has(o.key)) || (o.who === 'birthday' ? !OUT.has(str(p.priority)) : known(p)));
  /* What has been said between us this time: { ours, theirs }, days or null. */
  const said = (o, day, p) => {
    const s = (p.seen || {})[o.key] || {}; const from = shift(day, -o.since); const until = shift(day, 14);
    const last = (list) => (list || []).filter((d) => d >= from && d <= until).sort().pop() || null;
    return { ours: last(s.us), theirs: last(s.them) };
  };
  /* The group someone stands in: those who wished us first, then by Priority, then everyone else we have talked with. */
  const GROUPS = [{ k: 'answer', name: 'They wished you first' }, { k: '1', name: 'Priority 1' }, { k: '99', name: 'Priority 99' }, { k: '3', name: 'Priority 3' }, { k: 'rest', name: 'Others we have talked with' }];
  const groupOf = (p, theirs) => (theirs ? 'answer' : FIRST.includes(str(p.priority)) ? str(p.priority) : 'rest');
  const time = (p) => Date.parse(p.lastAt) || 0;
  /* within a group: people we have talked with, the latest first; then the rest by name */
  const order = (a, b) => Number(Boolean(b.talked)) - Number(Boolean(a.talked)) || time(b) - time(a) || str(a.name).localeCompare(str(b.name));
  /* the wishes in season for one person, the nearest day first */
  const dueFor = (p, now) => {
    const day = dayOf(now);
    return OCCASIONS.filter((o) => fits(o, p)).map((o) => { const d = nearest(o, day, p.bday); return d ? { key: o.key, label: o.label, days: between(day, d), day: d } : null; })
      .filter((w) => w && inSeason(get(w.key), w.days)).sort((a, b) => Math.abs(a.days) - Math.abs(b.days));
  };

  /* ---------- where to message someone, and on whose LinkedIn ----------
     Here a person also has { channel, phone, email, linkedin, linked, li, owner, net }:
       channel  where we last wrote to each other
       linked   LinkedIn would let one of us message them: they are a connection, or have written to us there. A request
                they have not accepted is no way to reach them, whatever was written with it.
       li       LI Connect in Zoho; owner, Assigned in Zoho
       net      { Mack, Shruti }: whose LinkedIn export they are in */
  const WAYS = { LinkedIn: (p) => Boolean(p.linkedin && p.linked), WhatsApp: (p) => Boolean(p.phone), Email: (p) => Boolean(p.email) };
  /* One place each, so two people can share a list out and nobody gets two: where we last wrote; with nobody we have
     written with, a LinkedIn connection before a phone number before an address; '' when there is no way yet. Nobody gets
     their first word from us on WhatsApp: a number in Zoho is a way only to someone we have talked with. */
  const placeOf = (p) => {
    if (p.channel === 'LinkedIn' ? p.linked : WAYS[p.channel]) return p.channel;
    return Object.keys(WAYS).find((k) => WAYS[k](p) && (k !== 'WhatsApp' || p.talked)) || '';
  };
  /* On LinkedIn a wish goes out from whoever they are assigned to (Hemang, Dec 25, 2026): Mack’s from Mack, Shruti’s from Shruti. */
  const LEADS = ['Mack', 'Shruti']; const NOBODY = '-';
  const ownerOf = (p) => str(p.owner).trim() || NOBODY;
  const owners = (list) => {
    const n = new Map(LEADS.map((k) => [k, 0])); list.forEach((p) => { const k = ownerOf(p); n.set(k, (n.get(k) || 0) + 1); });
    const rest = [...n.keys()].filter((k) => !LEADS.includes(k) && k !== NOBODY).sort((a, b) => n.get(b) - n.get(a) || a.localeCompare(b));
    return [...LEADS, ...rest, ...(n.has(NOBODY) ? [NOBODY] : [])].map((k) => ({ k, name: k === NOBODY ? 'Not assigned' : k, n: n.get(k) }));
  };
  /* Who a wish is written from: on LinkedIn the one they are assigned to; elsewhere whoever is in the conversation (`from`,
     the sender of their suggested message) before that one. `team` is who can be written from. */
  const senderOf = (p, team) => {
    const who = [p.from, ownerOf(p)]; if (p.channel === 'LinkedIn') who.reverse();
    return who.find((n) => team.includes(n)) || LEADS[0];
  };
  /* whose connection they are, when the one they are assigned to is not */
  const connection = (p) => {
    const who = LEADS.filter((k) => p.net && p.net[k]); const o = ownerOf(p);
    return !who.length || who.includes(o) ? '' : `Connected with ${who.join(' and ')} on LinkedIn${LEADS.includes(o) ? `, not with ${o}` : ''}`;
  };
  /* The messages for a list that one of us is sending: a wish says I, so one written from somebody else never opens first. */
  const from = (options, as) => { const other = (o) => Boolean(as && o.claude && o.claude.from && o.claude.from !== as); return [...options.filter((o) => !other(o)), ...options.filter(other)]; };

  /* ---------- where someone is, and their number on WhatsApp ---------- */
  const STATES = 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|district of columbia';
  const LANDS = [
    ['US', new RegExp(`\\b(?:united states|u\\.?s\\.?a?\\.?|${STATES})\\b\\.?\\s*$|\\bmetroplex\\b`, 'i')],
    ['IN', /\b(?:india|gujarat|maharashtra|karnataka|tamil nadu|telangana|delhi|mumbai|pune|bengaluru|bangalore|hyderabad|chennai|kolkata|ahmedabad|gurugram|noida)\b/i], ['AE', /\b(?:united arab emirates|uae|dubai|abu dhabi|sharjah)\b/i],
    ['CA', /\b(?:canada|ontario|toronto|vancouver|montreal|quebec|calgary|alberta|british columbia)\b/i], ['GB', /\b(?:united kingdom|uk|england|scotland|wales|london)\b/i], ['AU', /\b(?:australia|sydney|melbourne|brisbane)\b/i],
    ['SA', /\bsaudi arabia\b/i], ['QA', /\bqatar\b/i], ['KW', /\bkuwait\b/i], ['BH', /\bbahrain\b/i], ['OM', /\boman\b/i], ['JO', /\bjordan\b\s*$/i], ['EG', /\begypt\b/i], ['PK', /\bpakistan\b/i], ['BD', /\bbangladesh\b/i],
    ['NP', /\bnepal\b/i], ['LK', /\bsri lanka\b/i], ['SG', /\bsingapore\b/i], ['MY', /\bmalaysia\b/i], ['ID', /\bindonesia\b/i], ['MU', /\bmauritius\b/i], ['TR', /\bt(?:urkey|ürkiye|urkiye)\b/i], ['MA', /\bmorocco\b/i],
    ['XX', /\b(?:germany|france|spain|portugal|italy|netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|poland|ukraine|romania|ireland|israel|south africa|nigeria|kenya|ghana|brazil|mexico|argentina|colombia|chile|peru|costa rica|new zealand|philippines|vietnam|thailand|japan|china|hong kong|taiwan|korea|russia|serbia|greece|hungary|czechia|bulgaria|estonia|latvia|lithuania)\b/i],
  ];
  const DIAL = [['971', 'AE'], ['966', 'SA'], ['974', 'QA'], ['965', 'KW'], ['973', 'BH'], ['968', 'OM'], ['962', 'JO'], ['880', 'BD'], ['977', 'NP'], ['230', 'MU'], ['212', 'MA'], ['91', 'IN'], ['92', 'PK'], ['94', 'LK'], ['65', 'SG'], ['60', 'MY'], ['62', 'ID'], ['90', 'TR'], ['20', 'EG'], ['44', 'GB'], ['61', 'AU'], ['1', 'US']];
  /* A phone number as WhatsApp takes it: { digits, land }, or null when it is not a whole number. A US number written
     without its country code gets it: ten digits written the American way, or that cannot be an Indian mobile number,
     or of someone known to be in the US. Any other number without a code stays out rather than reach a stranger. */
  const American = (d) => /^[2-9]\d{2}[2-9]\d{6}$/.test(d);
  const phoneOf = (raw, land) => {
    const s = str(raw).trim().replace(/\s*(?:x|ext\.?|extension)\s*\d+$/i, ''); const d = s.replace(/\D/g, '');
    const code = (v) => (DIAL.find(([c]) => v.startsWith(c)) || [])[1] || 'XX';
    if (/^\+|^00/.test(s)) { const v = s.startsWith('00') ? d.slice(2) : d; if (v.startsWith('1') && !(v.length === 11 && American(v.slice(1)))) return null; return v.length >= 10 && v.length <= 15 ? { digits: v, land: code(v) } : null; }
    if (d.length === 11 && d[0] === '1' && American(d.slice(1))) return { digits: d, land: 'US' };
    if (d.length === 12 && /^91[6-9]/.test(d)) return { digits: d, land: 'IN' };
    if (d.length !== 10) return null;
    if (land === 'IN' && /^[6-9]/.test(d)) return { digits: '91' + d, land: 'IN' };
    if (!American(d) || (land && land !== 'US' && land !== 'CA')) return null;
    return land === 'US' || land === 'CA' || /^\(?\d{3}\)?[\s.-]+\d{3}[\s.-]+\d{4}$/.test(s) || /^[2-5]/.test(d) ? { digits: '1' + d, land: land || 'US' } : null;
  };
  const landOf = (place, ...phones) => {
    const g = str(place).trim(); const hit = g ? LANDS.find(([, re]) => re.test(g)) : null;
    if (hit) return hit[0];
    if (/\b(?:metropolitan area|metro(?: area)?|greater [a-z. ]+)\s*$/i.test(g)) return 'US'; /* how LinkedIn names an American city's area */
    for (const ph of phones) { const p = phoneOf(ph); if (p) return p.land; }
    return '';
  };

  /* ---------- what to say ---------- */
  const HONOR = /^(?:dr|mr|mrs|ms|miss|prof|professor|sir|er|engr|adv|rev|hon|lt|cdr|cmdr|capt|col|maj|gen|sgt)\.?$/i;
  /* The name to greet someone by, from their first name in Zoho: past a title and an initial, in ordinary capitals;
     '' when there is none (a mailbox filed as a person). */
  const firstName = (first, full) => {
    const list = (v) => str(v).replace(/\([^)]*\)/g, ' ').split(',')[0].split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter((w) => w && !HONOR.test(w));
    if (/@|\d/.test(str(first)) || (!str(first).trim() && /@|\d/.test(str(full)))) return '';
    const all = [...list(first), ...list(full)]; const w = all.find((x) => x.replace(/[^\p{L}]/gu, '').length > 1);
    if (!w) return '';
    return w === w.toLowerCase() || (w === w.toUpperCase() && (w.length > 3 || (w.length === 3 && /[AEIOUY]/.test(w)))) ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w;
  };
  const hash = (s) => { let h = 2166136261; for (const c of str(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0; };
  /* The wordings ready to send for one person, the one that opens first chosen by their record, so that people next to
     each other do not get the same words: [{ id, label, text }]. */
  const ready = (key, { id, first, talked, days, day }) => {
    const o = get(key); if (!o) return [];
    const list = o.ready.filter((r) => talked || !r.known).map((r) => ({ id: r.id, label: r.label, text: r.v(first, days, Number(day.slice(0, 4))) }));
    const at = list.length > 1 ? hash(id + key) % (list.length - 1) : 0; /* the short one, last, is there to pick */
    return [...list.slice(at, -1), ...list.slice(0, at), ...list.slice(-1)];
  };
  const subject = (key, first, days, day) => { const o = get(key); return o ? o.subject(first, days, Number(day.slice(0, 4))) : ''; };

  /* What the Ask Claude button asks. The rules of a message (its channel, whose voice, the words we never use) are the
     backend's own. */
  const ask = (key, first, now, bday) => {
    const f = get(key); const day = dayOf(now); const d = f ? nearest(f, day, bday) : null; const n = d ? between(day, d) : 1e6;
    if (!f || !inSeason(f, n)) return '';
    return [
      `Write a short ${f.name} wish for ${first}, for me to send today, ${words(day)}. ${f.when(n)} ${f.say}${n < 0 ? ' Never write “belated”, and do not say sorry for being late.' : ''}`,
      `Make it theirs: one warm detail from what we last talked about or from what they told us, so that nobody could think the same words went to everyone. If the records hold nothing that suits a wish, keep it simple and sincere, and make nothing up.`,
      `Say it plainly, the way people talk. Do not tell them their own job or how much we admire it, and do not say that we still think about something: say the thing itself.`,
      `Do not guess from a name what someone celebrates. If they have told us that they celebrate something else, or the records show a loss or an illness, choose words that fit that instead.`,
      `It is only a wish. No question, no request, no link, no offer, and nothing about work that is open, late or being sold.`,
      `Two or three short sentences, for the channel that we last used with them. Name the channel in one line, then the message, and add nothing else.`,
    ].join('\n');
  };
  /* the buttons for one person's box, in the shape artifact/ask.js draws; `list` is that person's own (dueFor) */
  const buttons = (first, now, list, bday) => (list || due(now)).map((w) => ({ label: w.label, tip: 'Written from what you last talked about, for today', ask: ask(w.key, first, now, bday), quick: RECORD })).filter((b) => b.ask);

  /* One person under two Zoho contacts gets one wish. An inbox import makes a second contact with nothing on it but a name,
     beside the one the team works with (Dec 28, 2026: a Priority 1 partner was on the New Year list twice). Such a bare
     copy stands for the one other contact of that name; two bare ones, or two that both say something, are left alone.
     `list`: { id, name, bare }. Returns Map(copy's id -> the id it stands for). */
  function copies(list) {
    const key = (v) => str(v).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L} ]+/gu, ' ').split(/\s+/).filter((w) => w.length > 1).join(' ');
    const by = new Map(); const out = new Map();
    (list || []).forEach((r) => { const k = key(r.name); if (!k.includes(' ')) return; if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
    by.forEach((rows) => { const real = rows.filter((r) => !r.bare); if (rows.length > 1 && real.length === 1) rows.forEach((r) => { if (r.bare) out.set(str(r.id), str(real[0].id)); }); });
    return out;
  }

  return { copies, OCCASIONS, GROUPS, FIRST, RECORD, get, dayOf, shift, between, nearest, next, tag, inSeason, due, dueFor, coming, known, fits, listed, said, groupOf, order, WAYS, placeOf, owners, ownerOf, senderOf, connection, from, landOf, phoneOf, firstName, ready, subject, ask, buttons };
}));

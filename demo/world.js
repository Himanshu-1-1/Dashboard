/* Campaign Command Center demo: one made-up sales team and everything the dashboard reads about it.
   Every name, company, message and number in here is invented. It runs in the visitor's browser before the page
   loads and writes window.__DASH_DATA__ (the Zoho-shaped answers) and window.__SEALED__ (the other sources) in the
   exact shapes the live dashboard reads, so the page itself runs unchanged.

   Dates roll: every date is worked out from "now" in Central time when the page opens, so the demo always looks
   current. The dashboard's own campaign windows end on Jan 31, 2027, so after Jan 29, 2027 the clock is held at that
   Friday (demo-pre.js shifts Date for the whole page; world.js reads window.__DEMO_NOW__). Bump HOLD_AT in
   demo-pre.js when the live dashboard's campaign windows move.

   The random numbers are seeded, so the same people, companies and stories appear on every visit. */
(function () {
  'use strict';
  /* ---------------------------------------------------------------- how big the made-up firm is
     On the live dashboard a demo login opens this world sized like the real one: the build counts the real records
     (scripts/demo_profile.mjs: how many partners at each Priority, how many meetings a week, and so on; whole
     numbers only, each nudged a few percent, never a name, an id or an amount) and hands the counts over as
     window.__DEMO_PROFILE__. Without it, or for any count it does not carry, the sizes written here stand. */
  const PROFILE = window.__DEMO_PROFILE__ && typeof window.__DEMO_PROFILE__ === 'object' ? window.__DEMO_PROFILE__ : {};
  const has = (k) => Number.isInteger(PROFILE[k]) && PROFILE[k] >= 0 && PROFILE[k] <= 60000;
  const sz = (k, d) => (has(k) ? PROFILE[k] : d);
  const SIZED = Object.keys(PROFILE).some((k) => k !== 'name_seed' && has(k));

  /* ---------------------------------------------------------------- seeded random numbers */
  let seed = 20261216;
  const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  /* A name is worked out from where a person sits (their group and their number in it), never from a running
     stream: the same people and companies appear whatever today's date does to the rest of the story, and they keep
     their names from day to day while the firm's counts move. name_seed: the build moves it on when a made-up name
     would match a real person or company (scripts/lock_site.mjs), which renames everyone at once. */
  const NSEED = 7311 + sz('name_seed', 0) * 7919;
  const h32 = (s) => { let h = (2166136261 ^ NSEED) >>> 0; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return h >>> 0; };
  const at = (a, key) => a[h32(key) % a.length];
  const nameN = {};
  const nextKey = (cat) => { nameN[cat] = (nameN[cat] || 0) + 1; return cat + '#' + nameN[cat]; };
  /* Names to stay clear of. When the build runs this file to make the demo for the live dashboard it knows the real
     people and companies, and passes two tests here; a name either test knows is skipped, so the made-up firm never
     shows a real one. The tests never leave the build: only the finished made-up data does. */
  const AVOID = window.__DEMO_AVOID__ && typeof window.__DEMO_AVOID__ === 'object' ? window.__DEMO_AVOID__ : null;
  const realPerson = (name) => Boolean(AVOID && typeof AVOID.person === 'function' && AVOID.person(name));
  const realCompany = (name) => Boolean(AVOID && typeof AVOID.company === 'function' && AVOID.company(name));
  /* What is drawn inside `fn` comes from the key alone: a person's title, firm, owner and the rest stay theirs from
     day to day, however many people the firm has before them. */
  const seeded = (key, fn) => { const keep = seed; seed = h32('r|' + key) | 0; try { return fn(); } finally { seed = keep; } };
  const chance = (p) => rnd() < p;
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  /* one of `keys` by weight: [[value, weight], ...]; null when every weight is 0 */
  const weighted = (pairs) => { const total = pairs.reduce((n, [, w]) => n + Math.max(0, w), 0); if (!total) return null; let x = rnd() * total; for (const [v, w] of pairs) { x -= Math.max(0, w); if (x < 0) return v; } return pairs[pairs.length - 1][0]; };
  const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

  /* ---------------------------------------------------------------- time, all in Central time */
  const NOW = window.__DEMO_NOW__ ? window.__DEMO_NOW__() : Date.now();
  const TZ = 'America/Chicago';
  const ctFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDay = (t) => ctFmt.format(new Date(t));
  const TODAY = ctDay(NOW);
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  const isWeekday = (d) => dow(d) >= 1 && dow(d) <= 5;
  const OFF = new Set(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-12-25', '2027-01-01', '2027-01-18']);
  const isWork = (d) => isWeekday(d) && !OFF.has(d);
  /* UTC instant for a Central-time wall clock: try the standard-time offset, then correct for daylight time. */
  const atCT = (day, hh, mm) => {
    const [y, m, d] = day.split('-').map(Number);
    let t = Date.UTC(y, m - 1, d, hh + 6, mm || 0);
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date(t)));
    if (h !== hh) t -= (h - hh) * 36e5;
    return t;
  };
  const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const zIso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, '+00:00');
  const daysAgo = (n, hh, mm) => atCT(addDays(TODAY, -n), hh == null ? 10 : hh, mm || 0);
  const workdaysBack = (n) => { const out = []; let d = TODAY; while (out.length < n) { d = addDays(d, -1); if (isWork(d)) out.push(d); } return out; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const longDay = (d) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}, ${d.slice(0, 4)}`;
  const shortDay = (d) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}`;
  const ctClock = (t) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(t));
  const clock = (hh, mm) => `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;

  /* ---------------------------------------------------------------- ids and lookups */
  let idn = 0;
  const nid = (block) => { idn += 1; return String(block) + String(1000000000 + idn); };
  /* a record number that belongs to a name, so a person keeps theirs from day to day */
  const usedIds = new Set();
  const sid = (block, key) => { for (let a = 0; ; a += 1) { const id = String(block) + String(1000000000 + (h32('id|' + key + '|' + a) % 899999999)); if (!usedIds.has(id)) { usedIds.add(id); return id; } } };
  const lk = (name, id) => (id ? { name, id } : null);
  const B2B = 'May 2026 - 100 B2B';
  const ICP = '2026ICP';
  const tag = (...names) => names.filter(Boolean).map((name, i) => ({ name, id: '9100000000000000' + i }));
  const data = (rows) => ({ data: rows });
  const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* ---------------------------------------------------------------- the team (first names the page's rules know;
     demo.js shows them as the fictional team) */
  const TEAM = {
    Mack: { first: 'Mack', full: 'Mack Akhani', role: 'Founder' },
    Shruti: { first: 'Shruti', full: 'Shruti', role: 'Sales' },
    Hemang: { first: 'Hemang', full: 'Hemang', role: 'Technical lead' },
    Himanshu: { first: 'Himanshu', full: 'Himanshu', role: 'Operations' },
  };

  /* ---------------------------------------------------------------- made-up people and companies */
  const FIRST = ['Adrian', 'Aisha', 'Alana', 'Alberto', 'Alicia', 'Amara', 'Andre', 'Anika', 'Ava', 'Benjamin', 'Bianca', 'Blake', 'Caleb', 'Camila', 'Carmen', 'Carter', 'Chloe', 'Colin', 'Dana', 'Daniela', 'Darius', 'Delia', 'Derek', 'Diego', 'Elena', 'Elliot', 'Emeka', 'Esther', 'Ethan', 'Fatima', 'Felix', 'Fiona', 'Gabriel', 'Grace', 'Graham', 'Hana', 'Harper', 'Hector', 'Imani', 'Ines', 'Isaac', 'Ivan', 'Jade', 'Jamal', 'Jenna', 'Joaquin', 'Jordan', 'Julia', 'Kara', 'Keisha', 'Kenji', 'Kofi', 'Laila', 'Lars', 'Leah', 'Lena', 'Liam', 'Lucia', 'Malik', 'Marco', 'Maya', 'Mila', 'Nadia', 'Naomi', 'Nathan', 'Nikhil', 'Noor', 'Olivia', 'Owen', 'Paloma', 'Petra', 'Quentin', 'Rafael', 'Rania', 'Reed', 'Renee', 'Rohan', 'Rosa', 'Ruben', 'Sabrina', 'Samir', 'Sana', 'Selena', 'Simon', 'Sofia', 'Tariq', 'Tessa', 'Theo', 'Tobias', 'Uma', 'Valeria', 'Victor', 'Wade', 'Willa', 'Xavier', 'Yara', 'Yusuf', 'Zara', 'Zoe', 'Ingrid', 'Mateo', 'Priyanka', 'Vikram', 'Anjali', 'Corinne', 'Dmitri', 'Eloise', 'Farid', 'Gideon', 'Helena', 'Ibrahim', 'Josephine', 'Kieran', 'Lorenzo', 'Marisol', 'Nolan', 'Odette', 'Pascal', 'Rosalind', 'Stellan', 'Thalia', 'Ulrich', 'Vivienne', 'Wendell'];
  const LAST = ['Ashford', 'Baptiste', 'Barros', 'Bellweather', 'Calloway', 'Castellan', 'Delacorte', 'Dunmore', 'Eastwick', 'Farrow', 'Fenwick', 'Galloway', 'Hargrove', 'Hollis', 'Ibarra', 'Ingleby', 'Jansen', 'Kowal', 'Lachance', 'Larkspur', 'Lindqvist', 'Lowell', 'Marchetti', 'Merriweather', 'Montrose', 'Nakashima', 'Navarro', 'Northcott', 'Okafor', 'Ondrejka', 'Pellegrino', 'Prescott', 'Quintero', 'Radcliffe', 'Ramsay', 'Rasmussen', 'Rowley', 'Salcedo', 'Sandoval', 'Severin', 'Stroud', 'Tamura', 'Thackeray', 'Underhill', 'Varga', 'Wexley', 'Whitcombe', 'Winslow', 'Yamada', 'Zelinski', 'Achterberg', 'Brightman', 'Corrigan', 'Dasgupta', 'Eckhart', 'Fairbanks', 'Goswami', 'Hadley', 'Iyengar', 'Kincaid', 'Lindgren', 'Mahony', 'Ostrander', 'Penhallow', 'Quarles', 'Redfern', 'Sorensen', 'Treadwell', 'Upchurch', 'Vandermeer', 'Wakefield', 'Abernathy', 'Blackwood', 'Carrington', 'Duquesne', 'Ellery', 'Fitzwilliam', 'Gallardo', 'Holloway', 'Ishikawa', 'Jovanovic', 'Kettering', 'Lockhart', 'Moravec', 'Nightingale', 'Oyelaran', 'Pemberton', 'Rutherford', 'Szabo', 'Tolliver', 'Urquhart', 'Valdivia', 'Weatherby', 'Ysidro', 'Zamora', 'Aldana', 'Bertrand', 'Cosgrove', 'Delgado-Reyes', 'Esposito', 'Feldmann'];
  const CO_A = ['Copperleaf', 'Harborline', 'Juniper Ridge', 'Lanternfield', 'Keystone Arc', 'Bluefin', 'Granite Bay', 'Meridian Oak', 'Pinewood', 'Quarrystone', 'Silverline', 'Tidewater', 'Northgate', 'Brightpath', 'Ironbark', 'Clearwater', 'Oakhollow', 'Redwing', 'Saltmarsh', 'Thornbury', 'Amberfield', 'Bramblewood', 'Cedarbrook', 'Driftstone', 'Elmcrest', 'Foxglove', 'Goldcrest', 'Hollowell', 'Larchmont', 'Maplecroft', 'Nettlefield', 'Orchard Lane', 'Prairiewind', 'Riverbend', 'Stonehaven', 'Tallgrass', 'Westfold', 'Wildrye', 'Ashgrove', 'Birchline', 'Coralbay', 'Dunewood', 'Emberline', 'Fernhill', 'Glenmoor', 'Heathfield', 'Kestrel', 'Lakemont', 'Mossbank', 'Oxbow'];
  const CO_B = ['Advisory', 'Logistics', 'Consulting Group', 'Partners', 'Systems', 'Health', 'Manufacturing', 'Capital', 'Solutions', 'Analytics', 'IT Services', 'Staffing', 'Labs', 'Distribution', 'Foods', 'Freight', 'CPA Group', 'Insurance Brokers', 'Engineering', 'Dental Group', 'Coaching', 'Ventures', 'Software', 'Energy'];
  /* More surnames and company names, so a firm the size of a real one never runs out of new ones. */
  ['Abernathy', 'Ackroyd', 'Alderidge', 'Amesbury', 'Appleyard', 'Arkwright', 'Ashcombe', 'Atherstone', 'Aylesworth', 'Babbage', 'Balfour', 'Barrowcliff', 'Beauchamp', 'Belmonte', 'Birkenshaw', 'Blackwood', 'Blythe', 'Bonaventure', 'Braithwaite', 'Brightwell', 'Brockhurst', 'Bromfield', 'Buckthorn', 'Cadwallader', 'Calderwood', 'Carmody', 'Cavanagh', 'Chadwell', 'Charlesworth', 'Claybourne', 'Coldwell', 'Colquhoun', 'Coppersmith', 'Cranleigh', 'Crosswell', 'Culpepper', 'Dalrymple', 'Davenhill', 'Deverell', 'Dunleavy', 'Eastlake', 'Eberhardt', 'Edgecombe', 'Ellingham', 'Elmsworth', 'Engstrom', 'Everleigh', 'Fairweather', 'Falkenrath', 'Farnsworth', 'Featherstone', 'Fernsby', 'Fitzwarren', 'Fontaine', 'Forsythe', 'Foxworth', 'Gainsborough', 'Garrowby', 'Gillingham', 'Glenister', 'Goodfellow', 'Greenhalgh', 'Grimshaw', 'Hadleigh', 'Halloran', 'Hammersley', 'Harkness', 'Hartigan', 'Hathersage', 'Haverford', 'Hawksworth', 'Heatherington', 'Hemsworth', 'Hillingdon', 'Holbrook', 'Hurstwood', 'Ingersoll', 'Ivarsson', 'Jellicoe', 'Kavanaugh', 'Kellaway', 'Kendrick', 'Kingswell', 'Kirkbride', 'Knightley', 'Lamberton', 'Langstrom', 'Lathrop', 'Leatherby', 'Ledbetter', 'Lindgren', 'Lockridge', 'Lovelace', 'Ludgate', 'Macallister', 'Maddox', 'Mainwaring', 'Marsden', 'Mayweather', 'Mellowes', 'Middlemiss', 'Montague', 'Moorcroft', 'Mortensen', 'Nethercott', 'Newcombe', 'Nightingale', 'Norwood', 'Oakhurst', 'Oldershaw', 'Orsini', 'Osterhaus', 'Pemberton', 'Penhaligon', 'Pettigrew', 'Pickering', 'Pomeroy', 'Postlethwaite', 'Quartermain', 'Quimby', 'Rainsford', 'Ravenscroft', 'Redfearn', 'Rothwell', 'Rutherglen', 'Satterthwaite', 'Scarborough', 'Sedgwick', 'Shackleford', 'Sherbourne', 'Silverthorne', 'Skeffington', 'Slingsby', 'Somerville', 'Stanhope', 'Sternberg', 'Stonebridge', 'Sutherby', 'Swinburne', 'Tattersall', 'Templeton', 'Thistlewood', 'Thornbury', 'Throckmorton', 'Tillinghast', 'Trevelyan', 'Underhill', 'Upchurch', 'Vandermeer', 'Ventimiglia', 'Wainwright', 'Wakefield', 'Wetherby', 'Whitcombe', 'Whitlock', 'Wickersham', 'Willoughby', 'Winterbourne', 'Wolstenholme', 'Woodruffe', 'Wyndham', 'Yarborough', 'Yellowlees', 'Zambrano', 'Zetterlund', 'Achterberg', 'Albrecht', 'Arvidsson', 'Bergqvist', 'Bjornstad', 'Castellanos', 'Cavalcanti', 'Dalgaard', 'Eriksen', 'Falconieri', 'Haugland', 'Ishikawa', 'Jorgensen', 'Kaczmarek', 'Kobayashi', 'Lombardi', 'Lundqvist', 'Matsumoto', 'Morgenstern', 'Nieminen', 'Okonkwo', 'Oyelaran', 'Papadakis', 'Petrakis', 'Rinaldi', 'Rosenqvist', 'Sorensen', 'Takahashi', 'Thorvaldsen', 'Valdivia', 'Vanterpool', 'Weissman', 'Yamaguchi', 'Zielinski', 'Adeyemi', 'Olawale', 'Brannigan', 'Castlewood', 'Dovecote', 'Elderfield', 'Fallowfield', 'Greystoke', 'Harrowgate', 'Inglewood', 'Kestrelway', 'Larkhill', 'Merrivale', 'Netherby', 'Oxenford', 'Pennington', 'Quillfeather', 'Ravensworth', 'Summerhayes', 'Thornycroft', 'Umberleigh', 'Verrall', 'Westerdale', 'Yewdale'].forEach((n) => { if (!LAST.includes(n)) LAST.push(n); });
  ['Amber', 'Birch', 'Cinder', 'Dover', 'Ember', 'Fallow', 'Garnet', 'Hazel', 'Indigo', 'Jasper', 'Kestrel', 'Linden', 'Marlow', 'Nimbus', 'Osprey', 'Pewter', 'Russet', 'Sable', 'Tamar', 'Umber', 'Vesper', 'Willow', 'Yarrow', 'Zephyr', 'Alder', 'Briar', 'Cobalt', 'Flint', 'Heron', 'Larch'].forEach((a) => ['field', 'brook', 'crest', 'gate', 'haven', 'mere', 'ridge', 'stone', 'vale', 'wick', 'wood', 'mont', 'ford', 'bury', 'well', 'mark'].forEach((b) => { const n = a + b; if (!CO_A.includes(n)) CO_A.push(n); }));
  ['Ash', 'Bell', 'Black', 'Bright', 'Brook', 'Cald', 'Clay', 'Cole', 'Crow', 'Dun', 'East', 'Elm', 'Fair', 'Fern', 'Glen', 'Gold', 'Gray', 'Green', 'Hale', 'Hart', 'Hawk', 'Hay', 'Holm', 'Kings', 'Lang', 'Lock', 'Marsh', 'Mill', 'North', 'Oak', 'Pen', 'Rad', 'Raven', 'Red', 'Rock', 'Rose', 'Sea', 'Sher', 'Stan', 'Stone', 'Swan', 'Thorn', 'Wald', 'West', 'Whit', 'Wil', 'Win', 'Wood', 'York'].forEach((a) => ['bourne', 'bridge', 'brook', 'bury', 'by', 'combe', 'cott', 'croft', 'dale', 'den', 'field', 'ford', 'gate', 'grove', 'ham', 'hurst', 'land', 'leigh', 'ley', 'low', 'man', 'mere', 'mont', 'more', 'ridge', 'shaw', 'stead', 'stock', 'thorpe', 'ton', 'wald', 'well', 'wick', 'wood', 'worth'].forEach((b) => { const n = a + (b.charAt(0) === a.charAt(a.length - 1).toLowerCase() ? b.slice(1) : b); if (n.length > 5 && !LAST.includes(n)) LAST.push(n); }));
  ['Anchor', 'Beacon', 'Canyon', 'Delta', 'Falcon', 'Harbor', 'Juniper', 'Lantern', 'Mesa', 'Orchard', 'Prairie', 'Summit', 'Timber', 'Vista', 'Cypress', 'Dune', 'Fjord', 'Grove', 'Isle', 'Knoll', 'Lark', 'Moss', 'Opal', 'Plume', 'Reed', 'Sage', 'Tern', 'Wren', 'Aster', 'Clover'].forEach((a) => ['field', 'brook', 'crest', 'gate', 'haven', 'mere', 'ridge', 'stone', 'vale', 'wick', 'wood', 'mont', 'ford', 'bury', 'well', 'mark', 'point', 'line', 'path', 'works'].forEach((b) => { const n = a + b; if (!CO_A.includes(n)) CO_A.push(n); }));
  const usedNames = new Set();
  const personName = (cat) => {
    const key = nextKey('p|' + (cat || 'x'));
    for (let a = 0; a < 60; a += 1) { const f = at(FIRST, key + '|f' + a); const l = at(LAST, key + '|l' + a); const k = f + ' ' + l; if (!usedNames.has(k) && !realPerson(k)) { usedNames.add(k); return [f, l]; } }
    for (let a = 0; ; a += 1) { const f = at(FIRST, key + '|F' + a); const l = at(LAST, key + '|L' + a) + '-' + at(LAST, key + '|M' + a); const k = f + ' ' + l; if (!usedNames.has(k) && !realPerson(k)) { usedNames.add(k); return [f, l]; } }
  };
  const usedCos = new Set();
  const coName = (b, cat) => {
    const key = nextKey('c|' + (cat || 'x'));
    for (let a = 0; a < 60; a += 1) { const n = at(CO_A, key + '|a' + a) + ' ' + (b || at(CO_B, key + '|b' + a)); if (!usedCos.has(n) && !realCompany(n)) { usedCos.add(n); return n; } }
    for (let a = 0; ; a += 1) { const n = at(CO_A, key + '|A' + a) + ' ' + at(CO_A, key + '|B' + a) + ' ' + (b || at(CO_B, key + '|C' + a)); if (!usedCos.has(n) && !realCompany(n)) { usedCos.add(n); return n; } }
  };

  const INDUSTRIES = ['Manufacturing', 'Healthcare', 'Logistics', 'Distribution', 'Financial Services', 'Professional Services', 'Construction', 'Retail', 'Technology', 'Energy', 'Food and Beverage', 'Insurance'];
  const STATES = ['Texas', 'Texas', 'Texas', 'Texas', 'Oklahoma', 'Colorado', 'Arizona', 'Georgia', 'Florida', 'Illinois', 'California', 'North Carolina'];
  const accounts = [];
  const accById = new Map();
  const mkAccount = (o) => {
    const a = Object.assign({ id: null, name: coName(o && o.kind, o && o.cat), industry: pick(INDUSTRIES), size: pick(['11-50', '51-200', '201-500', '1-10', '501-1000']), state: pick(STATES), tags: [], priority: null, created: daysAgo(int(30, 400)) }, o || {});
    a.id = sid(31, 'a|' + a.name);
    a.domain = slug(a.name) + '.example';
    accounts.push(a); accById.set(a.id, a);
    return a;
  };

  /* Titles by kind of person. Partners are people who meet business owners; prospects run operations. */
  const PARTNER_TITLES = [['Founder, Fractional CFO practice', 'FRACTIONAL'], ['Managing Partner', 'MGMT_CONSULT'], ['Business Coach', 'COACH'], ['Vistage-style Peer Group Chair', 'COACH'], ['Founder, IT Staffing', 'STAFFING'], ['Principal, ERP Consulting', 'ERP_CRM'], ['Director of Alliances', 'SALES_BD'], ['Owner, Managed IT Services', 'IT_SERVICES'], ['CPA and Advisory Partner', 'ADVISOR_FIN'], ['Founder, Digital Agency', 'AGENCY'], ['Fractional COO', 'FRACTIONAL'], ['Business Development Lead', 'SALES_BD'], ['Partner, M&A Advisory', 'ADVISOR_FIN'], ['Chamber of Commerce President', 'COACH'], ['EOS Implementer', 'COACH'], ['Account Executive, Software Vendor', 'VENDOR_ALLIANCE']];
  const BUYER_TITLES = ['VP of Operations', 'COO', 'CFO', 'Director of IT', 'Controller', 'Owner', 'President', 'Head of Supply Chain', 'Operations Manager', 'CEO'];
  const TOPICS = ['ERP migration', 'CRM cleanup', 'system integrations', 'a custom dispatch app', 'Power BI reporting', 'Salesforce support', 'a cloud cost review', 'back-office automation', 'inventory tracking', 'a customer portal', 'warehouse scanning', 'HIPAA-ready intake forms'];

  /* ---------------------------------------------------------------- contacts */
  const people = [];
  const byId = new Map();
  const mkPerson = (o) => {
    const [first, last] = o.name || personName(o.cat);
    const acct = o.acct === undefined ? mkAccount(Object.assign({ cat: o.cat }, o.acctOpts)) : o.acct;
    const p = Object.assign({
      id: sid(5, 'p|' + first + ' ' + last), first, last, full: first + ' ' + last, acct, title: o.title || pick(BUYER_TITLES), type: o.type || 'ENTERPRISE_EXEC',
      priority: null, li: null, assigned: null, b2b: false, icp: false, rel: [], dnc: false, meetings: 0,
      created: daysAgo(int(20, 300), 11), email: null, phone: null, linkedin: null, contactType: 'Management/ Owner', country: null, state: null,
    }, o);
    p.full = p.first + ' ' + p.last;
    p.email = p.email === false ? null : `${p.first.toLowerCase()}.${p.last.toLowerCase().replace(/[^a-z]/g, '')}@${acct ? acct.domain : 'mail.example'}`;
    if (p.linkedin === null) p.linkedin = `https://www.linkedin.com/in/${slug(p.full)}-${String(int(10, 99))}d`;
    p.state = p.state || (acct ? acct.state : 'Texas');
    p.country = 'United States';
    people.push(p); byId.set(p.id, p);
    return p;
  };

  /* B2B referral partners, by Priority: 5 backlog, 3 building the relationship, 1 talking, 99 signed, 9 and 11 out.
     Sized from the real counts, each Priority and LinkedIn status gets as many people as the real firm has there. */
  const PARTNER_KINDS = ['Advisory', 'Consulting Group', 'Partners', 'IT Services', 'Staffing', 'CPA Group', 'Coaching'];
  const OWNERS = [['Shruti', sz('own_shruti', 62)], ['Mack', sz('own_mack', 38)], ['Hemang', sz('own_hemang', 0)], [null, sz('own_none', 0)]];
  const ownerFor = (pr) => (SIZED ? weighted(OWNERS) : pr === '5' && chance(0.6) ? null : chance(0.62) ? 'Shruti' : 'Mack');
  /* People at the same firm share its account once the firm has as many accounts as the real one. */
  const sharedAcct = (list, cap) => (list.length >= cap && list.length ? pick(list) : null);
  const b2bAccts = [];
  const mkPartner = (pr, li) => {
    const [title, type] = pick(PARTNER_TITLES);
    const o = { cat: 'b2b|' + pr + '|' + (li || 'none'), title, type, priority: pr, li, b2b: true, assigned: ownerFor(pr), acctOpts: { kind: pick(PARTNER_KINDS), industry: 'Professional Services' }, created: daysAgo(pr === '5' ? int(1, 60) : int(40, 260), 11) };
    const again = sharedAcct(b2bAccts, sz('b2b_accounts', 60000));
    if (again) o.acct = again;
    const p = mkPerson(o);
    if (!again) b2bAccts.push(p.acct);
    return p;
  };
  const LI_KEYS = [['connected', 'Connected'], ['requested', 'Requested'], ['email', 'Email Required'], ['none', null]];
  const b2bCells = [];
  /* signed partners and the ones we talk to come first, so each has a firm of their own before firms are shared */
  ['99', '1', '3', '5', '9', '11', 'none'].forEach((pr) => LI_KEYS.forEach(([k, li]) => { const n = sz(`b2b_p${pr}_${k}`, 0); if (n) b2bCells.push([pr === 'none' ? null : pr, li, n]); }));
  if (b2bCells.length) b2bCells.forEach(([pr, li, n]) => { for (let i = 0; i < n; i += 1) seeded(`b2b|${pr}|${li}#${i}`, () => mkPartner(pr, li)); });
  else [['99', 9], ['1', 44], ['3', 58], ['5', 64], ['9', 8], ['11', 2]].forEach(([pr, n]) => {
    for (let i = 0; i < n; i += 1) seeded(`b2b|${pr}#${i}`, () => mkPartner(pr, pr === '5' ? pick([null, null, 'Requested', 'Connected']) : pr === '3' ? pick(['Connected', 'Connected', 'Connected', 'Requested', 'Requested', 'Email Required']) : 'Connected'));
  });
  const b2b = people.filter((p) => p.b2b);
  /* New partners added this month: as many as the real firm added, everyone else earlier. */
  if (has('b2b_added_month')) {
    const monthStart = atCT(TODAY.slice(0, 8) + '01', 0, 0);
    const dom = Number(TODAY.slice(8));
    const order = shuffle(b2b.filter((p) => p.priority === '5' || p.priority === null)).concat(shuffle(b2b.filter((p) => p.priority === '3')), shuffle(b2b.filter((p) => !['5', '3', null].includes(p.priority))));
    order.forEach((p, i) => {
      if (i < sz('b2b_added_month', 0)) p.created = Math.min(NOW - 36e5, Math.max(monthStart + 36e5, atCT(addDays(TODAY, -int(0, dom - 1)), 11, int(0, 59))));
      else if (p.created >= monthStart) p.created = monthStart - int(1, 60) * 864e5;
    });
  }

  /* Founder Network: people a teammate vouches for. A few also carry the B2B tag. Roles from Relationship Type. */
  const FN_ROLES = [['Client', sz('fn_client', 10)], ['Referral Partner', sz('fn_partner', 9)], ['Platform Provider', sz('fn_platform', 4)], ['Advisor', sz('fn_advisor', 4)], ['Introducer', sz('fn_introducer', 7)], ['Personal', sz('fn_personal', 5)], ['Employee/Contractor', sz('fn_employee', 3)], [null, sz('fn_norole', 46)]];
  const FN_PR = [['1', sz('fn_pr_1', 1)], ['3', sz('fn_pr_3', 3)], ['5', sz('fn_pr_5', 2)], ['99', sz('fn_pr_99', 0)], ['9', sz('fn_pr_9', 0)], ['11', sz('fn_pr_11', 0)], [null, sz('fn_pr_none', 1)]];
  const FN_LI = [['Connected', sz('fn_li_connected', 3)], ['Requested', sz('fn_li_requested', 0)], ['Email Required', sz('fn_li_email', 0)], [null, sz('fn_li_none', 1)]];
  const FN_OWN = [['Mack', sz('fn_own_mack', 80)], ['Hemang', sz('fn_own_hemang', 7)], ['Shruti', sz('fn_own_shruti', 7)], [null, sz('fn_own_none', 6)]];
  const fnAccts = [];
  FN_ROLES.forEach(([role, n]) => {
    for (let i = 0; i < n; i += 1) seeded(`fn|${role}#${i}`, () => {
      const [title, type] = role === 'Client' ? [pick(BUYER_TITLES), 'ENTERPRISE_EXEC'] : pick(PARTNER_TITLES);
      const o = { cat: 'fn|' + (role || 'none'), title, type, priority: weighted(FN_PR), li: weighted(FN_LI), rel: ['Founder Network'].concat(role ? [role] : []), assigned: weighted(FN_OWN), created: daysAgo(int(60, 500), 11) };
      const again = sharedAcct(fnAccts, sz('fn_accounts', 60000));
      if (again) o.acct = again;
      const p = mkPerson(o);
      if (!again) fnAccts.push(p.acct);
    });
  });
  /* Some of the B2B partners are also Founder Network (Mack vouches for them). */
  shuffle(b2b.filter((p) => ['1', '3', '99'].includes(p.priority))).concat(shuffle(b2b.filter((p) => p.priority === '5'))).slice(0, sz('fn_b2b', 18)).forEach((p) => { p.rel = ['Founder Network', 'Referral Partner']; });
  const fn = people.filter((p) => p.rel.includes('Founder Network'));

  /* ICP prospects: operating companies that could buy. */
  const icpAccts = [];
  const ICP_ACC_PR = [['1', sz('icp_acc_pr_1', 1)], ['3', sz('icp_acc_pr_3', 1)], ['5', sz('icp_acc_pr_5', 1)], [null, sz('icp_acc_pr_none', 1)]];
  const ICP_PR = [['1', sz('icp_pr_1', 1)], ['3', sz('icp_pr_3', 1)], ['5', sz('icp_pr_5', 2)], ['9', sz('icp_pr_9', 0)], ['11', sz('icp_pr_11', 0)], [null, sz('icp_pr_none', 1)]];
  const ICP_LI = [['Connected', sz('icp_li_connected', 1)], ['Requested', sz('icp_li_requested', 2)], ['Email Required', sz('icp_li_email', 1)], [null, sz('icp_li_none', 1)]];
  const nIcpAcc = Math.max(has('icp_contacts') && sz('icp_contacts', 0) ? 1 : 0, sz('icp_accounts', 34));
  for (let i = 0; i < nIcpAcc; i += 1) seeded('icpa#' + i, () => icpAccts.push(mkAccount({ cat: 'icp', kind: pick(['Logistics', 'Manufacturing', 'Distribution', 'Health', 'Foods', 'Freight', 'Dental Group', 'Engineering']), tags: [ICP], priority: weighted(ICP_ACC_PR) })));
  const mkIcp = (a) => mkPerson({ cat: 'icp', acct: a, icp: true, priority: weighted(ICP_PR), li: weighted(ICP_LI), assigned: pick(['Shruti', 'Mack', null]) });
  if (has('icp_contacts')) { for (let i = 0; i < sz('icp_contacts', 0); i += 1) seeded('icp#' + i, () => mkIcp(i < icpAccts.length ? icpAccts[i] : pick(icpAccts))); }
  else icpAccts.forEach((a, k) => { const n = seeded('icpn#' + k, () => int(1, 3)); for (let i = 0; i < n; i += 1) seeded(`icp#${k}|${i}`, () => mkIcp(a)); });
  /* Clients: accounts with signed work. */
  const clientAccts = [];
  for (let i = 0; i < Math.max(1, sz('client_accounts', 9)); i += 1) seeded('clienta#' + i, () => clientAccts.push(mkAccount({ cat: 'client', kind: pick(['Logistics', 'Manufacturing', 'Health', 'Distribution', 'Foods']) })));
  clientAccts.forEach((a, i) => seeded('client#' + i, () => mkPerson({ cat: 'client', acct: a, rel: ['Client'], contactType: 'Client', priority: '1', li: 'Connected', assigned: 'Mack' })));
  /* Everyone else in the CRM: people in no campaign, at companies with no tag. */
  const otherAccts = [];
  for (let i = 0; i < sz('other_accounts', 0); i += 1) seeded('othera#' + i, () => otherAccts.push(mkAccount({ cat: 'other' })));
  for (let i = 0; i < sz('other_contacts', 0); i += 1) seeded('other#' + i, () => {
    const o = { cat: 'other', priority: weighted([[null, 6], ['5', 2], ['3', 1], ['9', 1]]), li: weighted([[null, 5], ['Connected', 3], ['Requested', 2]]), assigned: null, created: daysAgo(int(30, 700), 11) };
    if (otherAccts.length) o.acct = i < otherAccts.length ? otherAccts[i] : pick(otherAccts);
    mkPerson(o);
  });
  /* A few duplicates and gaps for Quality Assurance to find. */
  const dupOf = (p, tweak) => mkPerson(Object.assign({ name: [p.first, p.last], acct: p.acct, title: p.title, b2b: p.b2b, priority: p.priority, li: p.li, assigned: null, created: daysAgo(int(2, 20), 15) }, tweak));
  const dupSrc = shuffle(b2b.filter((p) => p.priority === '3')).slice(0, 4);
  dupSrc.forEach((p, i) => { usedNames.delete(p.full); dupOf(p, i % 2 ? { linkedin: p.linkedin } : { email: false }); });
  people.filter((p) => p.b2b && p.priority === '5').slice(0, 9).forEach((p) => { p.linkedin = ''; });
  people.filter((p) => p.b2b && p.priority === '3').slice(5, 9).forEach((p) => { p.assigned = null; });

  /* ---------------------------------------------------------------- meetings (Zoho Events, team calendars, recordings) */
  const events = [];
  const ffSum = [];
  const VENUES = ['Coffee near Legacy West, Plano', 'Their office, Las Colinas', 'Lunch in Uptown Dallas', 'Their office, Fort Worth'];
  const mkMeeting = (p, t, o) => {
    o = o || {};
    const past = t < NOW;
    const inPerson = o.inPerson != null ? o.inPerson : chance(0.18);
    const status = o.status || (past ? (chance(0.86) ? 'Completed' : null) : 'Scheduled');
    const ev = { id: nid(61), p, t, title: o.title || `${pick(['Partner call', 'Intro call', 'Catch-up', 'Referral planning'])}: ${p.full}`, status, inPerson, venue: inPerson ? pick(VENUES) : null, mins: pick([30, 30, 45, 25, 60]), owner: o.owner || p.assigned || 'Mack' };
    ev.cal = p.b2b && ['1', '99', '3'].includes(p.priority); ev.off = Boolean(o.cancelled); /* on a team calendar */
    events.push(ev);
    if (past && !inPerson && status === 'Completed' && !o.cancelled) {
      ev.ff = 'DEMO' + String(events.length).padStart(5, '0') + 'FF';
    }
    p.meetings += past && status === 'Completed' ? 1 : 0;
    return ev;
  };
  /* Met history. Sized from the real counts, Priority 1 partners are never met, met once, twice, three times or
     more in the real proportions; otherwise 0 to 5 meetings each. Signed partners 3 to 6; some Founder Network
     people and clients too. */
  const p1Depth = [0, 1, 2, 3, 4].map((k) => sz('p1_met' + k, 0));
  const p1Sized = p1Depth.some(Boolean);
  const p1Bag = [];
  p1Depth.forEach((n, k) => { for (let i = 0; i < n; i += 1) p1Bag.push(k === 4 ? int(4, 6) : k); });
  const p1Plan = shuffle(p1Bag);
  const share = (key, list, dflt) => (has(key) && list.length ? Math.min(1, sz(key, 0) / list.length) : dflt);
  const fnMetP = share('fn_met', people.filter((p) => p.rel.includes('Founder Network') && !p.b2b), 4 / 7);
  const p3MetP = share('p3_met', b2b.filter((p) => p.priority === '3'), 0.15);
  const icpMetP = share('icp_met', people.filter((p) => p.icp), 0);
  let p1i = 0;
  const meetCountFor = (p) => {
    if (p.priority === '99') return int(3, 6);
    if (p.priority === '1' && p.b2b) { if (!p1Sized) return pick([0, 0, 1, 1, 1, 2, 2, 3, 4, 5]); const n = p1Plan[p1i % p1Plan.length]; p1i += 1; return n; }
    if (p.b2b && p.priority === '3') return chance(p3MetP) ? 1 : 0;
    if (p.b2b) return 0;
    if (p.rel.includes('Founder Network')) return SIZED ? (chance(fnMetP) ? pick([1, 1, 2, 3]) : 0) : pick([0, 0, 0, 1, 1, 2, 3]);
    if (p.rel.includes('Client')) return int(2, 6);
    if (p.icp && chance(icpMetP)) return 1;
    return 0;
  };
  const quota = new Map();
  people.forEach((p) => quota.set(p, meetCountFor(p)));
  /* The last weeks of partner meetings come out of those same counts, about as many a work day as the real team
     holds (two weeks of them at the firm's own size, four when sized from the real one), so the 3-a-weekday panel
     and the meeting depth both read like the real firm. */
  const perDay = () => (has('mtg_week') ? Math.max(0, Math.round(sz('mtg_week', 0) / 5 + (rnd() - 0.5) * 1.6)) : pick([1, 2, 2, 3, 3]));
  const preset = new Map();
  const recentPool = shuffle(b2b.filter((p) => (p.priority === '1' || p.priority === '99') && quota.get(p) >= 1));
  let ri = 0;
  workdaysBack(has('mtg_week') ? 20 : 9).forEach((d) => {
    const n = perDay();
    for (let i = 0; i < n && recentPool.length; i += 1) {
      let who = null;
      for (let tries = 0; tries < recentPool.length; tries += 1) { const c = recentPool[ri % recentPool.length]; ri += 1; const have = preset.get(c) || []; if (have.length < quota.get(c) && !have.some((x) => x[0] === d)) { who = c; break; } }
      if (!who) break;
      if (!preset.has(who)) preset.set(who, []);
      preset.get(who).push([d, [10, 13, 15, 11, 14, 9, 16][i % 7], pick([0, 30]), i % 2 ? 'Shruti' : 'Mack']);
    }
  });
  people.forEach((p) => {
    const n = quota.get(p);
    const days = new Set();
    (preset.get(p) || []).forEach(([d, hh, mm, owner]) => { days.add(d); mkMeeting(p, atCT(d, hh, mm), { owner }); });
    const from = p.b2b && (p.priority === '1' || p.priority === '99') ? 15 : 2;
    for (let i = days.size; i < n; i += 1) {
      let d; let guard = 0;
      do { d = addDays(TODAY, -int(from, 150)); guard += 1; } while ((!isWork(d) || days.has(d)) && guard < 40);
      days.add(d);
      mkMeeting(p, atCT(d, pick([9, 10, 11, 13, 14, 15, 16]), pick([0, 30])));
    }
  });
  /* This week's partner meetings: a full day today and bookings ahead, so My day and the meeting cards have work. */
  const metPartners = b2b.filter((p) => p.priority === '1' && p.li === 'Connected');
  const todaySlots = [[9, 30], [11, 0], [14, 0], [16, 0], [10, 0], [13, 0], [15, 0], [12, 0], [8, 30], [17, 0]];
  const upcoming = [];
  const futureDays = []; { let d = TODAY; while (futureDays.length < 6) { d = addDays(d, 1); if (isWork(d)) futureDays.push(d); } }
  shuffle(metPartners).slice(0, Math.min(todaySlots.length, sz('mtg_today', 4))).forEach((p, i) => { if (isWork(TODAY)) upcoming.push(mkMeeting(p, atCT(TODAY, todaySlots[i][0], todaySlots[i][1]), { inPerson: i === 2, owner: i % 2 ? 'Shruti' : 'Mack' })); });
  shuffle(b2b.filter((p) => ['1', '3'].includes(p.priority))).slice(0, sz('mtg_ahead', 9)).forEach((p, i) => upcoming.push(mkMeeting(p, atCT(futureDays[i % futureDays.length], pick([9, 10, 13, 15]), pick([0, 30])), { owner: i % 3 ? 'Shruti' : 'Mack' })));
  shuffle(fn.filter((p) => !p.b2b)).slice(0, sz('fn_mtg_ahead', 3)).forEach((p, i) => upcoming.push(mkMeeting(p, atCT(i === 0 && isWork(TODAY) ? TODAY : futureDays[i % futureDays.length], i === 0 ? 12 : 10, 0), { inPerson: i === 0, owner: 'Mack', title: i === 0 ? `In person: lunch with ${p.full}` : `Catch-up: ${p.full}` })));
  /* Two past meetings nobody marked Completed, and one cancelled booking, for the clean-up lists. */
  shuffle(metPartners).slice(0, sz('mtg_unmarked', 2)).forEach((p) => mkMeeting(p, daysAgo(int(3, 12), 14), { status: null }));
  /* Meeting minutes, as the call recorder summarized them. */
  events.filter((e) => e.ff).sort((a, b) => b.t - a.t).slice(0, 70).forEach((e) => {
    const p = e.p; const topic = pick(TOPICS); const ours = e.owner === 'Shruti' ? 'Shruti' : 'Mack';
    ffSum.push({ key: e.ff + '|' + p.id, zid: p.id, ff: e.ff, at: iso(e.t), title: e.title, mins: e.mins,
      summary: `${p.first} ${pick(['runs', 'leads', 'advises clients at'])} ${p.acct ? p.acct.name : 'their firm'} and sees ${topic} come up with ${pick(['three', 'several', 'two', 'a handful of'])} of their clients. ${ours} explained how referrals work: we scope first, the partner stays in the loop, and commission is paid on signed work. ${p.first} ${pick(['asked for the partner overview and a sample statement of work', 'wants to bring us into one client conversation this quarter', 'asked how we handle data migration risk', 'liked the fixed-scope discovery and asked for pricing ranges'])}. Next step agreed: ${pick(['a short follow-up call with a client present', 'send the referral agreement', 'share two case studies', 'a joint lunch with their client'])}.`,
      actions: `${ours}: send ${p.first} the partner overview and two case studies\n${p.first}: share one client scenario to start with\n${ours}: book the follow-up call` });
  });

  /* ---------------------------------------------------------------- conversation notes: who we wrote to each work day */
  const notes = [];
  const replies = [];
  const wroteLog = []; /* who wrote to whom on which day, for the week's count on My day */
  const OURS = [
    (p, t) => `Hi ${p.first}, following up on our chat about referral partnerships. Would a 20-minute call next week work to compare the kinds of clients we each serve?`,
    (p, t) => `Hi ${p.first}, thanks for connecting. We help mid-size firms with ${t}. Who in your network is wrestling with systems that don't talk to each other?`,
    (p) => `${p.first}, sharing the partner overview I mentioned. Happy to walk you through how referrals work on our side whenever suits you.`,
    (p, t) => `Hi ${p.first}, checking in. Are you still seeing demand for ${t} among your clients this quarter?`,
    (p, t) => `${p.first}, great speaking with you. As promised, here is a one-page summary of the ${t} work we did for a distributor in Fort Worth.`,
    (p) => `Hi ${p.first}, hope the week is going well. Any update on the client you mentioned? Glad to join a short call with them.`,
  ];
  const THEIRS = [
    (p, me) => [`Thanks ${me}, yes, let's talk. Tuesday or Wednesday afternoon works for me.`, `We owe ${p.first} two times for a call next week. ${p.first} is waiting on us.`],
    (p) => [`Appreciate it. Can you send the referral agreement so I can review it with my partner?`, `We owe ${p.first} the referral agreement.`],
    (p, me, t) => [`Sounds good. One of my clients is looking at ${t}; can we set up an intro?`, `We owe ${p.first} a time for the client intro.`],
    (p) => [`Not right now, maybe in Q1. Keep me posted.`, `Waiting on ${p.first} until next quarter.`],
    (p) => [`Thanks for the note. What does your typical engagement size look like?`, `We owe ${p.first} our typical engagement sizes and two examples.`],
    (p) => [`Happy to connect. Send over a couple of case studies and I will share them with my team.`, `We owe ${p.first} two case studies.`],
  ];
  const workDays = workdaysBack(62).reverse();
  const pool = people.filter((p) => (p.b2b && ['1', '3', '99'].includes(p.priority)) || (p.rel.includes('Founder Network') && !['9', '11'].includes(p.priority)));
  const lastNoteDay = new Map();
  /* which app the chats with somebody are on: LinkedIn for partners, some of the Founder Network on WhatsApp, a few by text.
     Told from the id and never from the dice, so nothing else in the firm moves. */
  const tail = (p) => Number(String(p.id).slice(-4)) || 0;
  const via = (p) => (p.b2b || !p.rel.includes('Founder Network') ? 'linkedin' : tail(p) % 3 === 0 ? 'whatsapp' : tail(p) % 10 === 1 ? 'chat' : 'linkedin');
  const loggedFrom = (p, me) => ({ whatsapp: 'a shared WhatsApp screenshot', chat: 'a shared screenshot' }[via(p)] || `${me}'s LinkedIn messages`);
  const APPS = { linkedin: 'LinkedIn', whatsapp: 'WhatsApp', chat: 'Chat screenshot' };
  const chats = []; /* every exchange in the notes: who, which day, how many each way, whose word was last */
  workDays.forEach((d, di) => {
    const recent = di >= workDays.length - 12;
    /* Mostly green, a few red days: the goal is 10 a day. */
    /* a reply answered the next day adds a note of its own, so the daily draw starts a little under the count */
    const perDayN = has('followups_day') ? Math.max(1, Math.round(sz('followups_day', 10) / 1.22)) : 10;
    const n = Math.min(pool.length, Math.max(has('followups_day') ? 1 : 3, Math.round(perDayN * (recent ? 1.1 : 0.9) + (rnd() - 0.5) * perDayN * 0.9)));
    shuffle(pool).slice(0, n).forEach((p, i) => {
      const me = p.assigned === 'Shruti' || (p.b2b && !p.rel.includes('Founder Network') && chance(0.7)) ? 'Shruti' : 'Mack';
      const topic = pick(TOPICS);
      const h = 9 + (i % 8); const m = (i * 7) % 60;
      const ourText = pick(OURS)(p, topic);
      const replyP = sz('reply_pct', 21) / 100;
      const reply = chance(recent ? replyP * 1.15 : replyP * 0.95);
      const r = reply ? pick(THEIRS)(p, me, topic) : null;
      const exact = d >= '2026-12-02' || recent;
      let body;
      if (exact) {
        const lines = [`${longDay(d)}: Exact messages:`, `${me} (${shortDay(d)}, ${clock(h, m)}): "${ourText}"`];
        if (r) lines.push(`${p.full} (${shortDay(d)}, ${clock(Math.min(h + 2, 18), (m + 23) % 60)}): "${r[0]}"`);
        lines.push(`Logged from ${loggedFrom(p, me)}. Next: ${r ? r[1] : `Waiting on ${p.first} to reply.`}`);
        body = lines.join('\n');
      } else {
        body = `${longDay(d)}: ${me} sent ${p.first} a follow-up message ${{ whatsapp: 'on WhatsApp', chat: 'by text' }[via(p)] || 'on LinkedIn'} about ${pick(['the referral partnership', 'a client intro', 'the partner overview', topic])}.${r ? ` ${p.first} replied the same day: ${r[0].replace(/^Thanks[^,]*, /, '')}` : ''} Next: ${r ? r[1] : `Waiting on ${p.first} to reply.`}`;
      }
      notes.push({ id: nid(71), Note_Title: 'Conversation note: ' + p.full, Note_Content: body, Parent_Id: { name: p.full, id: p.id, module: { api_name: 'Contacts' } }, Created_Time: zIso(atCT(d, 19, 30 + (i % 25))) });
      lastNoteDay.set(p.id, d); wroteLog.push({ id: p.id, d, me, back: Boolean(r) }); chats.push({ p, d, us: 1, them: r ? 1 : 0, note: exact ? '' : notes[notes.length - 1].id });
      if (r) replies.push({ p, d, text: r[0], next: r[1], me, at: atCT(d, Math.min(h + 2, 18), (m + 23) % 60) });
    });
  });
  /* Most replies were answered a day or two later; those answers supersede the step the reply left. */
  replies.slice().forEach((r) => {
    const idx = workDays.indexOf(r.d);
    if (idx < 0 || idx > workDays.length - 5 || !chance(0.65)) return;
    const d = workDays[idx + int(1, 2)];
    const t = r.p.first;
    notes.push({ id: nid(71), Note_Title: 'Conversation note: ' + r.p.full, Note_Content: [`${longDay(d)}: Exact messages:`, `${r.me} (${shortDay(d)}, ${clock(10, 20)}): "Thanks ${t}. ${pick(['Here are two times that work: Tuesday at 10 AM or Thursday at 2 PM Central.', 'Attached is the referral agreement; happy to walk through it.', 'Sending two short case studies now, and glad to set up the intro.', 'Our engagements usually run from a two-week discovery to a three-month build.'])}"`, `Logged from ${loggedFrom(r.p, r.me)}. Next: Waiting on ${t} to confirm.`].join('\n'), Parent_Id: { name: r.p.full, id: r.p.id, module: { api_name: 'Contacts' } }, Created_Time: zIso(atCT(d, 19, 10)) });
    if (!lastNoteDay.has(r.p.id) || lastNoteDay.get(r.p.id) < d) lastNoteDay.set(r.p.id, d);
    chats.push({ p: r.p, d, us: 1, them: 0, note: '' });
  });
  /* Replies that came in today and yesterday and still need an answer: the top of My day. */
  const owedN = sz('replies_owed', 6);
  shuffle(pool.filter((p) => p.b2b)).slice(0, owedN).forEach((p, i) => {
    const d = i < Math.ceil(owedN / 2) ? workDays[workDays.length - 1] : TODAY;
    if (!isWork(d) && d === TODAY) return;
    const t = i < Math.ceil(owedN / 2) ? atCT(d, 15, (10 + i * 9) % 60) : Math.min(NOW - 40 * 60000, atCT(d, 9, (5 + i * 7) % 60));
    const me = p.assigned === 'Mack' ? 'Mack' : 'Shruti';
    const [their, next] = pick(THEIRS.slice(0, 3))(p, me, pick(TOPICS));
    notes.push({ id: nid(71), Note_Title: 'Conversation note: ' + p.full, Note_Content: [`${longDay(d)}: Exact messages:`, `${me} (${shortDay(addDays(d, -2))}, 10:15 AM): "Hi ${p.first}, following up on the partner overview. Any questions I can answer?"`, `${p.full} (${shortDay(d)}, ${ctClock(t)}): "${their}"`, `Logged from ${loggedFrom(p, me)}. Next: ${next}`].join('\n'), Parent_Id: { name: p.full, id: p.id, module: { api_name: 'Contacts' } }, Created_Time: zIso(Math.min(NOW - 20 * 60000, t + 50 * 60000)) });
    replies.push({ p, d, text: their, next, me, at: t, owed: true }); chats.push({ p, d, us: 1, them: 1, note: '' });
  });

  /* ---------------------------------------------------------------- Priority history and LI Connect history */
  const hist = [];
  const baseAt = atCT('2026-10-28', 14, 52);
  b2b.forEach((p) => {
    const steps = [];
    if (p.priority === '1') steps.push(['3', p.created], ['1', daysAgo(chance(0.2) ? int(0, 6) : int(7, 50), 11)]);
    else if (p.priority === '99') steps.push(['3', p.created], ['1', daysAgo(int(60, 120), 11)], ['99', daysAgo(int(2, 55), 12)]);
    else if (p.priority === '3') steps.push(['5', p.created], ['3', daysAgo(chance(0.3) ? int(0, 6) : int(7, 70), 12)]);
    else steps.push([p.priority, p.created]);
    steps.forEach(([pr, t]) => hist.push({ id: nid(81), Full_Name: lk(p.full, p.id), Priority: pr, Moved_To__s: null, LI_Connect: p.li, Assigned: p.assigned, Modified_Time: zIso(Math.min(t, NOW - 36e5)) }));
  });
  const p3log = [];
  b2b.forEach((p) => p3log.push({ kind: 'base', contact_id: p.id, priority: p.created < baseAt ? (p.priority === '1' ? '3' : p.priority === '99' ? '1' : p.priority) : p.priority, li: p.li === 'Connected' && chance(0.3) ? 'Requested' : p.li, at: iso(Math.max(baseAt, p.created)) }));
  b2b.filter((p) => p.li === 'Connected' && ['1', '3'].includes(p.priority)).slice(0, 40).forEach((p) => p3log.push({ kind: 'li', contact_id: p.id, priority: p.priority, li: 'Connected', from: 'Requested', to: 'Connected', at: iso(daysAgo(int(0, 40), 9)) }));

  /* ---------------------------------------------------------------- deals */
  const deals = []; const rbDeals = []; const stageHist = []; const signDocs = [];
  const mkStageHist = (d, path) => { path.forEach(([stage, t], i) => stageHist.push({ id: nid(91), Potential_Name: lk(d.name, d.id), Stage: stage, Moved_To__s: path[i + 1] ? path[i + 1][0] : null, Modified_Time: zIso(t) })); };
  const mkDeal = (o) => {
    const d = Object.assign({ id: nid(41), type: ['Fixed Bid'], amount: null, created: daysAgo(int(10, 120), 10), modified: null, next: null, refBy: null, reason: null, commission: null, completion: null, proposal: null }, o);
    d.modified = d.modified || Math.min(NOW - 36e5, d.created + int(2, 40) * 864e5);
    deals.push(d);
    return d;
  };
  /* Referral partner agreements: one deal per partner, signed for Priority 99, in progress for some Priority 1. */
  b2b.filter((p) => p.priority === '99').forEach((p) => {
    const signed = daysAgo(int(3, 80), 15);
    const d = mkDeal({ name: `${p.acct.name}: Referral Partner Agreement`, type: ['Reseller/ Referral Partner'], stage: 'Closed', contact: p, account: p.acct, created: signed - 20 * 864e5, modified: signed });
    signDocs.push({ id: nid(51), Name: `Referral Partner Agreement - ${p.full}`, zohosign__Document_Status: 'Signed', zohosign__Date_Sent: day0(signed - 3 * 864e5), zohosign__Document_Deadline: day0(signed + 14 * 864e5), zohosign__Date_Completed: zIso(signed), zohosign__Contact: lk(p.full, p.id), zohosign__Account: lk(p.acct.name, p.acct.id), zohosign__Deal: lk(d.name, d.id), Created_Time: zIso(signed - 3 * 864e5) });
  });
  function day0(t) { return ctDay(t); }
  const nAgree = sz('deals_partner_open', 12);
  const nOut = Math.min(nAgree, sz('sign_out', 4));
  const nDisc = nOut + Math.ceil((nAgree - nOut) * 0.6);
  shuffle(b2b.filter((p) => p.priority === '1' && p.meetings >= 2)).concat(shuffle(b2b.filter((p) => p.priority === '1' && p.meetings === 1)), shuffle(b2b.filter((p) => p.priority === '3' && p.meetings >= 1))).slice(0, nAgree).forEach((p, i) => {
    const d = mkDeal({ name: `${p.acct.name}: Referral Partner Agreement`, type: ['Reseller/ Referral Partner'], stage: i < nOut ? 'Proposals' : i < nDisc ? 'Discovery' : 'Identify', contact: p, account: p.acct, next: i < nOut ? 'Chase the signature on the referral agreement' : 'Send the referral agreement' });
    if (i < nOut) signDocs.push({ id: nid(51), Name: `Referral Partner Agreement - ${p.full}`, zohosign__Document_Status: 'Out for Signature', zohosign__Date_Sent: day0(daysAgo(int(3, 15))), zohosign__Document_Deadline: day0(daysAgo(-int(2, 14))), zohosign__Date_Completed: null, zohosign__Contact: lk(p.full, p.id), zohosign__Account: lk(p.acct.name, p.acct.id), zohosign__Deal: lk(d.name, d.id), Created_Time: zIso(daysAgo(int(3, 15))) });
  });
  /* Client deals: some direct, some referred by partners or the Founder Network. Inside the 90-day window
     (Nov 1, 2026 to Jan 31, 2027) a few have closed. */
  const WIN_FROM = atCT('2026-11-01', 9, 0);
  const signedPartners = b2b.filter((p) => p.priority === '99');
  const fnIntroducers = fn.filter((p) => !p.b2b);
  const CLIENT_DEALS = [
    ['Warehouse scanning pilot', 'Closed', 18400, 'partner', ['Fixed Bid'], 25], ['Dispatch app, phase 1', 'Closed', 9600, 'fn', ['Fixed Bid'], 9], ['Monthly Salesforce support', 'Closed', 4200, 'direct', ['Time & Material'], 33],
    ['ERP readiness review', 'Proposals', 24000, 'partner', ['Fixed Bid'], null], ['Power BI operations dashboards', 'Proposals', 15500, 'fn', ['Fixed Bid'], null], ['Customer portal', 'Discovery', 38000, 'partner', ['Fixed Bid'], null],
    ['Inventory tracking for the second plant', 'Discovery', null, 'fn', ['Fixed Bid'], null], ['Back-office automation', 'Identify', null, 'direct', ['Time & Material'], null], ['CRM cleanup and migration', 'Discovery', 12000, 'partner', ['Fixed Bid'], null],
    ['Cloud cost review', 'Hold', 6000, 'direct', ['Fixed Bid'], null], ['HIPAA-ready intake forms', 'Identify', 22000, 'fn', ['Fixed Bid'], null], ['Integration support retainer', 'Proposals', 30000, 'direct', ['SaaS', 'Time & Material'], null],
    ['Data warehouse assessment', 'Closed Lost', 14000, 'partner', ['Fixed Bid'], null], ['Route planning app', 'Closed Lost to Competition', 21000, 'direct', ['Fixed Bid'], null], ['Quality management app', 'Work Completed', 11200, 'direct', ['Fixed Bid'], 70], ['Mobile inspections app', 'Amount Settled', 16800, 'partner', ['Fixed Bid'], 110],
    ['Dock scheduling', 'Discovery', 9000, 'fn', ['Fixed Bid'], null], ['ERP data migration', 'Identify', null, 'partner', ['Fixed Bid'], null],
  ];
  /* Sized from the real counts: as many client deals at each stage as the real firm has. Names, clients and amounts
     stay made up (amounts are never taken from the real data). */
  const DEAL_STAGES = [['identify', 'Identify'], ['discovery', 'Discovery'], ['proposals', 'Proposals'], ['hold', 'Hold'], ['closed', 'Closed'], ['completed', 'Work Completed'], ['settled', 'Amount Settled'], ['lost', 'Closed Lost'], ['lostcomp', 'Closed Lost to Competition']];
  if (DEAL_STAGES.some(([k]) => has('deals_client_' + k))) {
    const WHATS = CLIENT_DEALS.map((d) => d[0]);
    const winDays = Math.max(1, Math.round((NOW - WIN_FROM) / 864e5));
    const SRC = [['partner', sz('deals_ref_partner', 1)], ['fn', sz('deals_ref_fn', 1)], ['direct', sz('deals_ref_none', 2)]];
    const TYPES = [[['Fixed Bid'], sz('deals_type_fixed', 6)], [['Time & Material'], sz('deals_type_tm', 2)], [['SaaS'], sz('deals_type_saas', 1)], [['Placement Fee'], sz('deals_type_placement', 0)]];
    const total = DEAL_STAGES.reduce((n, [k]) => n + sz('deals_client_' + k, 0), 0);
    const noAmtP = total ? Math.min(1, sz('deals_noamount', Math.round(total * 0.2)) / total) : 0;
    let wonLeft = sz('deals_won_window', 2);
    const sized = [];
    DEAL_STAGES.forEach(([k, stage]) => {
      for (let i = 0; i < sz('deals_client_' + k, 0); i += 1) {
        let closedAgo = null;
        if (stage === 'Closed') { if (wonLeft > 0 && winDays > 2) { closedAgo = int(1, winDays - 1); wonLeft -= 1; } else closedAgo = winDays + int(5, 200); }
        else if (stage === 'Work Completed') closedAgo = int(50, 160);
        else if (stage === 'Amount Settled') closedAgo = int(80, 260);
        sized.push([WHATS[sized.length % WHATS.length], stage, chance(noAmtP) ? null : pick([4200, 6000, 9000, 9600, 11200, 12000, 14000, 15500, 16800, 18400, 21000, 22000, 24000, 30000, 38000]), weighted(SRC) || 'direct', weighted(TYPES) || ['Fixed Bid'], closedAgo]);
      }
    });
    CLIENT_DEALS.length = 0;
    sized.forEach((d) => CLIENT_DEALS.push(d));
  }
  const dealNames = new Set();
  CLIENT_DEALS.forEach(([what0, stage, amount, src, type, closedAgo], i) => {
    const acct = i < clientAccts.length ? clientAccts[i] : pick(icpAccts.length ? icpAccts : clientAccts);
    let what = what0; let phase = 2;
    while (dealNames.has(acct.name + ': ' + what)) { what = `${what0}, phase ${phase}`; phase += 1; }
    dealNames.add(acct.name + ': ' + what);
    const contact = people.find((p) => p.acct === acct) || mkPerson({ cat: 'client2', acct, rel: ['Client'], contactType: 'Client', priority: '1', li: 'Connected', assigned: 'Mack' });
    const ref = src === 'partner' ? pick(signedPartners) : src === 'fn' ? pick(fnIntroducers) : null;
    const created = closedAgo ? daysAgo(closedAgo + int(20, 50), 10) : daysAgo(int(5, 70), 10);
    const won = closedAgo ? daysAgo(closedAgo, 15) : null;
    const d = mkDeal({ name: `${acct.name}: ${what}`, type, stage, amount, contact, account: acct, refBy: ref, created, modified: won || Math.min(NOW - 36e5, created + int(1, 30) * 864e5), next: stage === 'Proposals' ? 'Walk the client through the proposal' : stage === 'Discovery' ? 'Book the discovery workshop' : stage === 'Identify' ? 'Confirm scope and budget owner' : null, reason: stage.startsWith('Closed Lost') ? pick(['Budget moved to next year', 'Chose a larger firm']) : null, commission: ref && src === 'partner' ? '10%' : ref ? '5% of first invoice' : null, proposal: ['Closed', 'Work Completed', 'Amount Settled'].includes(stage) && i % 2 ? `https://drive.example/contracts/${slug(acct.name)}` : null, completion: stage === 'Amount Settled' || stage === 'Work Completed' ? ctDay(daysAgo(closedAgo - 30)) : null });
    if (won) {
      const path = [['Identify', created], ['Discovery', created + 6 * 864e5], ['Proposals', created + 14 * 864e5], ['Closed', won]];
      if (stage === 'Work Completed' || stage === 'Amount Settled') path.push(['Work Completed', won + 40 * 864e5]);
      if (stage === 'Amount Settled') path.push(['Amount Settled', won + 70 * 864e5]);
      mkStageHist(d, path.filter(([, t]) => t < NOW));
    }
  });
  /* Platform provider agreements. */
  fn.filter((p) => p.rel.includes('Platform Provider')).slice(0, sz('deals_platform', 2)).forEach((p, i) => mkDeal({ name: `${p.acct.name}: Platform Provider Agreement`, type: ['Platform Provider Agreement'], stage: i ? 'Proposals' : 'Closed', contact: p, account: p.acct }));
  /* Client contracts signed through e-signature. */
  deals.filter((d) => d.stage === 'Closed' && d.type[0] !== 'Reseller/ Referral Partner' && d.contact).slice(0, 2).forEach((d) => signDocs.push({ id: nid(51), Name: `Services Agreement - ${d.account.name}`, zohosign__Document_Status: 'Signed', zohosign__Date_Sent: day0(d.modified - 5 * 864e5), zohosign__Document_Deadline: null, zohosign__Date_Completed: zIso(d.modified), zohosign__Contact: lk(d.contact.full, d.contact.id), zohosign__Account: lk(d.account.name, d.account.id), zohosign__Deal: lk(d.name, d.id), Created_Time: zIso(d.modified - 5 * 864e5) }));

  /* ---------------------------------------------------------------- tasks */
  const tasks = [];
  const TASKS = [(p) => `Send the referral agreement to ${p.first}`, (p) => `Mack: follow up with ${p.first} on the client intro`, (p) => `Shruti: share two case studies with ${p.first}`, (p) => `Prepare scope notes for ${p.acct ? p.acct.name : p.first}`, (p) => `Call ${p.first} about the pilot timeline`, (p) => `Reply to ${p.first} about engagement sizes`];
  shuffle(pool).slice(0, sz('open_tasks', 34)).forEach((p, i) => tasks.push({ id: nid(21), Subject: pick(TASKS)(p), Due_Date: ctDay(daysAgo(i < 6 ? int(1, 12) : i < 9 ? int(50, 70) : -int(0, 20))), Status: pick(['Not Started', 'In Progress', 'Not Started']), Priority: pick(['High', 'Normal']), Owner: lk('Sales Team', '5000000000000000999'), Created_Time: zIso(daysAgo(int(14, 40))), Modified_Time: zIso(daysAgo(int(0, 10))), Closed_Time: null, Who_Id: lk(p.full, p.id), What_Id: null, p }));

  /* ---------------------------------------------------------------- introductions (who brought us whom) */
  const introducers = shuffle(fn.filter((p) => p.rel.includes('Introducer') || p.rel.includes('Referral Partner'))).slice(0, Math.max(1, sz('intro_by', 5)));
  const introRows = [];
  /* Sized from the real counts: as many introductions, with one person behind most of them, as in the real firm. */
  const introN = sz('intro_people', -1);
  const chainN = introN < 0 ? 4 : introN >= 12 ? 4 : 0;
  const introTop = introN < 0 ? 9 : Math.max(0, Math.min(introN - chainN, sz('intro_top', Math.round(introN * 0.6))));
  const introRest = introN < 0 ? 0 : Math.max(0, introN - chainN - introTop);
  introducers.forEach((by, k) => {
    const others = Math.max(1, introducers.length - 1);
    const n = k === 0 ? introTop : introN < 0 ? int(2, 4) : Math.floor(introRest / others) + (k <= introRest % others ? 1 : 0);
    shuffle(people.filter((p) => p !== by && !p.dnc && !p.introBy && (p.b2b || p.icp))).slice(0, n).forEach((p) => { p.introBy = by; introRows.push(p); });
  });
  /* the first introducer's introductions introduced others in turn, so the web has a chain */
  const chainFrom = chainN ? introRows.filter((p) => p.introBy === introducers[0]).slice(0, 2) : [];
  chainFrom.forEach((by) => shuffle(people.filter((p) => !p.introBy && p.b2b && p !== by)).slice(0, 2).forEach((p) => { p.introBy = by; introRows.push(p); }));

  /* ---------------------------------------------------------------- Zoho-shaped rows */
  const accLk = (p) => (p.acct ? lk(p.acct.name, p.acct.id) : null);
  const tagsOf = (p) => { const t = []; if (p.b2b) t.push(B2B); if (p.icp) t.push(ICP); if (p.rel.includes('Founder Network')) t.push('Founder_Network'); return t.length ? tag(...t) : null; };
  const relOf = (p) => (p.rel.length ? p.rel.slice() : null);
  const active = (p) => !p.dnc && !['9', '11'].includes(p.priority);
  const isFN = (p) => p.rel.includes('Founder Network');
  const lastAct = (p) => zIso(lastNoteDay.has(p.id) ? atCT(lastNoteDay.get(p.id), 18, 0) : p.created);
  const contactRow = (p) => ({ id: p.id, Full_Name: p.full, First_Name: p.first, Last_Name: p.last, Email: p.email, Personal_Email: null, Phone: p.rel.includes('Client') ? '(214) 555-01' + String(int(10, 99)) : null, Title: p.title, Account_Name: accLk(p), 'Account_Name.Tag': p.acct && p.acct.tags.length ? tag(...p.acct.tags) : null, LinkedIn: p.linkedin || null, Tag: tagsOf(p), Relationship_Type: relOf(p), Priority: p.priority, LI_Connect: p.li, Contact_Types: p.contactType, Assigned: p.assigned, DO_NOT_CONTACT: p.dnc, Total_Meetings_Created: p.meetings || null, Mailing_Country: chance(0.3) ? p.country : null, Mailing_State: chance(0.3) ? p.state : null, Created_Time: zIso(p.created), Modified_Time: zIso(Math.max(p.created, daysAgo(int(0, 30), 12))) });
  const grouped = (list) => { const m = new Map(); list.forEach((p) => { const k = [p.li, p.priority, p.meetings || null].join('|'); m.set(k, (m.get(k) || 0) + 1); }); return [...m].map(([k, n]) => { const [li, pr, mt] = k.split('|'); return { 'COUNT(id)': n, LI_Connect: li || null, Priority: pr || null, Total_Meetings_Created: mt ? Number(mt) : null }; }); };
  const acctRow = (a) => ({ id: a.id, Account_Name: a.name, Website: 'https://' + a.domain, Phone: null, Industries: a.industry, Tag: a.tags.length ? tag(...a.tags) : null, Priority: a.priority, Count_of_associated_Contacts: people.filter((p) => p.acct === a).length, No_Of_employees: a.size, Created_Time: zIso(a.created), Modified_Time: zIso(a.created) });
  const evRow = (e) => ({ id: e.id, Event_Title: e.title, Venue: e.venue, Meet_Mode: e.inPerson ? 'in_person' : 'online', Start_DateTime: zIso(e.t), End_DateTime: zIso(e.t + e.mins * 60000), Meeting_Status: e.status, Who_Id: lk(e.p.full, e.p.id), 'Who_Id.Relationship_Type': relOf(e.p), 'Who_Id.Priority': e.p.priority, 'Who_Id.Tag': tagsOf(e.p), Owner: lk('Sales Team', '5000000000000000999'), Created_Time: zIso(e.t - 6 * 864e5) });
  const dealRow = (d) => ({ id: d.id, Deal_Name: d.name, Deal_Type: d.type, Stage: d.stage, Amount: d.amount, Lead_Source: d.refBy ? 'Referral' : 'Direct', Account_Name: lk(d.account.name, d.account.id), 'Account_Name.Priority': d.account.priority, 'Account_Name.Tag': d.account.tags.length ? tag(...d.account.tags) : null, Contact_Name: d.contact ? lk(d.contact.full, d.contact.id) : null, 'Contact_Name.Relationship_Type': d.contact ? relOf(d.contact) : null, 'Contact_Name.Priority': d.contact ? d.contact.priority : null, 'Contact_Name.Tag': d.contact ? tagsOf(d.contact) : null, Created_Time: zIso(d.created), Modified_Time: zIso(d.modified), Reason_For_Loss__s: d.reason, Next_Step: d.next, Priority: null, Last_Activity_Time: zIso(d.modified), Completion_Date: d.completion });
  const isClientDeal = (d) => !/Referral Partner|Platform Provider/.test(d.type.join(' '));
  const rbRow = (d) => ({ id: d.id, Deal_Name: d.name, Deal_Type: d.type, Stage: d.stage, Amount: d.amount, Account_Name: lk(d.account.name, d.account.id), Contact_Name: d.contact ? lk(d.contact.full, d.contact.id) : null, Referred_By_Contact: d.refBy ? lk(d.refBy.full, d.refBy.id) : null, 'Referred_By_Contact.Relationship_Type': d.refBy ? relOf(d.refBy) : null, Referred_By_Account: d.refBy && d.refBy.acct ? lk(d.refBy.acct.name, d.refBy.acct.id) : null, Commission_Details: d.commission, Next_Step: d.next, Closing_Date: null, Completion_Date: d.completion, Proposal_URL: d.proposal, Created_Time: zIso(d.created), Modified_Time: zIso(d.modified) });
  const backlogRow = (p) => ({ id: p.id, Full_Name: p.full, Title: p.title, Account_Name: accLk(p), Priority: p.priority, LI_Connect: p.li, Total_Meetings_Created: p.meetings || null, Last_Activity_Time: lastAct(p) });

  const D = {};
  const b2bLive = b2b.filter((p) => active(p) && !isFN(p));
  D.rp_contacts = data(grouped(b2bLive));
  D.fn_contacts = data(grouped(fn.filter(active)));
  D.icp_contacts = data(grouped(people.filter((p) => p.icp && active(p))));
  D.icp_accounts = data(['1', '3', '5', null].map((pr) => ({ 'COUNT(id)': icpAccts.filter((a) => a.priority === pr).length, Priority: pr })).filter((r) => r['COUNT(id)']));
  D.mc_accounts = data([]);
  D.mc_contacts = data([]);
  D.mc_account_list = data([]);
  D.deals = data(deals.map(dealRow));
  D.open_tasks = data(tasks.map((t) => ({ id: t.id, Subject: t.Subject, Due_Date: t.Due_Date, Status: t.Status, Owner: t.Owner, Created_Time: t.Created_Time, Who_Id: t.Who_Id, 'Who_Id.Relationship_Type': relOf(t.p), 'Who_Id.Tag': tagsOf(t.p), 'Who_Id.Priority': t.p.priority, What_Id: null })));
  D.fn_events = data(events.filter((e) => isFN(e.p)).map((e) => ({ id: e.id, Who_Id: lk(e.p.full, e.p.id), Event_Title: e.title, Start_DateTime: zIso(e.t), End_DateTime: zIso(e.t + e.mins * 60000), Meeting_Status: e.status, Owner: lk('Sales Team', '5000000000000000999'), Created_Time: zIso(e.t - 6 * 864e5) })));
  D.fn_tasks = data(tasks.filter((t) => isFN(t.p)).map((t) => ({ id: t.id, Who_Id: t.Who_Id, Subject: t.Subject, Due_Date: t.Due_Date, Status: t.Status, Priority: t.Priority, Owner: t.Owner, Created_Time: t.Created_Time, Closed_Time: null, Modified_Time: t.Modified_Time })));
  D.sign_docs = data(signDocs);
  D.icp_account_list = data(icpAccts.map((a) => ({ id: a.id, Account_Name: a.name, Priority: a.priority, Count_of_associated_Contacts: people.filter((p) => p.acct === a).length, Industries: a.industry, No_Of_employees: a.size })));
  D.rp_backlog_people = data(b2bLive.filter((p) => p.li === 'Connected' && (!p.meetings || !p.priority)).map(backlogRow));
  D.icp_backlog_people = data(people.filter((p) => p.icp && active(p) && (['Connected', 'Requested', 'Email Required'].includes(p.li) || (!p.li && ['1', '3'].includes(p.priority)))).map((p) => Object.assign(backlogRow(p), { 'Account_Name.Industries': p.acct.industry, 'Account_Name.No_Of_employees': p.acct.size })));
  D.fn_backlog_people = data(fn.filter((p) => active(p) && p.li === 'Connected' && !p.meetings).map(backlogRow));
  D.wi_icp_people = data(people.filter((p) => p.icp && active(p)).map((p) => ({ id: p.id, Full_Name: p.full, Title: p.title, Account_Name: accLk(p), LI_Connect: p.li, Total_Meetings_Created: p.meetings || null, Priority: p.priority })));
  D.wi_icp_people_2 = data([]);
  const allContacts = people.map(contactRow);
  D.qa_contacts = data(allContacts);
  D.qa_contacts_2 = data([]); D.qa_contacts_3 = data([]); D.qa_contacts_4 = data([]);
  D.qa_accounts = data(accounts.map(acctRow));
  D.wi_b2b_people = data(b2bLive.map((p) => ({ id: p.id, Full_Name: p.full, Title: p.title, Account_Name: accLk(p), 'Account_Name.Industries': p.acct.industry, 'Account_Name.No_Of_employees': p.acct.size, 'Account_Name.Priority': null, Priority: p.priority, LI_Connect: p.li, Total_Meetings_Created: p.meetings || null, Relationship_Type: relOf(p) })));
  D.b2b_all = data(b2b.map((p) => ({ id: p.id, Full_Name: p.full, Account_Name: accLk(p), Priority: p.priority, LI_Connect: p.li, Assigned: p.assigned, Created_Time: zIso(p.created) })));
  D.p3_hist = data(hist);
  D.other_links = data([]);
  D.rb_deals = data(deals.filter(isClientDeal).map(rbRow));
  D.deal_stage_history = data(stageHist);
  D.b2b_added = data(b2b.filter((p) => !p.dnc).map((p) => ({ id: p.id, First_Name: p.first, Last_Name: p.last, Full_Name: p.full, Account_Name: accLk(p), LinkedIn: p.linkedin || null, Assigned: p.assigned, Relationship_Type: relOf(p), Priority: p.priority, Created_Time: zIso(p.created) })));
  D.wi_introducers = data(people.filter((p) => p.rel.length && active(p)).map((p) => ({ id: p.id, Full_Name: p.full, Title: p.title, Account_Name: accLk(p), 'Account_Name.Industries': p.acct ? p.acct.industry : null, 'Account_Name.Billing_State': p.state, Industry: null, Relationship_Type: relOf(p), Tag: tagsOf(p), LI_Connect: p.li, Total_Meetings_Created: p.meetings || null, Last_Activity_Time: lastAct(p), DO_NOT_CONTACT: false, Priority: p.priority })));
  D.fn_people = data(fn.filter((p) => ['1', '3'].includes(p.priority)).map((p) => ({ id: p.id, Full_Name: p.full, Account_Name: accLk(p), Priority: p.priority, LI_Connect: p.li, Assigned: p.assigned, Total_Meetings_Created: p.meetings || null })));
  D.met_contacts = data(people.filter((p) => p.meetings).map((p) => ({ id: p.id, Full_Name: p.full, Account_Name: accLk(p), 'Account_Name.Priority': null, 'Account_Name.Tag': null, Relationship_Type: relOf(p), Tag: tagsOf(p), Priority: p.priority, LI_Connect: p.li, Assigned: p.assigned, Total_Meetings_Created: p.meetings })));
  D.referral_links = data(deals.filter((d) => isClientDeal(d) && d.refBy).map((d) => ({ id: d.id, Deal_Name: d.name, Stage: d.stage, Account_Name: d.account ? lk(d.account.name, d.account.id) : null, Referred_By_Contact: lk(d.refBy.full, d.refBy.id), Referred_By_Account: d.refBy.acct ? lk(d.refBy.acct.name, d.refBy.acct.id) : null })));
  D.partner_agreements = data(deals.filter((d) => /Referral Partner/.test(d.type.join(' '))).map((d) => ({ id: d.id, Deal_Name: d.name, Stage: d.stage, Contact_Name: lk(d.contact.full, d.contact.id), Account_Name: lk(d.account.name, d.account.id) })));
  D.boxbyte_contacts = data([]);
  D.meetings = data(events.filter((e) => e.t >= atCT('2026-08-17', 0, 0)).map(evRow));
  D.contact_notes = data(notes);
  D.introductions = data(introRows.map((p) => ({ id: p.id, Full_Name: p.full, Account_Name: accLk(p), Title: p.title, Email: p.email, Phone: null, LinkedIn: p.linkedin || null, Relationship_Type: relOf(p), Tag: tagsOf(p), Priority: p.priority, Introduced_By_Contact: lk(p.introBy.full, p.introBy.id), Created_Time: zIso(p.created) })));
  D.intro_links = data([]);
  D.account_caps = data([]);

  /* ---------------------------------------------------------------- the other sources (sealed in the live build) */
  const S = {};
  S.courier_sends = [];
  S.courier_file = [];
  S.ff_summaries = ffSum;
  S.wa_threads = [];
  /* email with partners: counts and dates only */
  S.b2b_mail = b2b.filter((p) => p.email && chance(0.7)).map((p) => {
    const nOut = int(1, 9); const nIn = chance(0.55) ? int(1, nOut + 2) : 0;
    const lastOut = daysAgo(int(0, 40), 11);
    const lastIn = nIn ? (chance(0.18) ? lastOut + int(1, 3) * 864e5 : lastOut - int(1, 10) * 864e5) : null;
    return { Zoho_Id: p.id, n_in: nIn, n_out: nOut, last_in: lastIn && lastIn < NOW ? iso(lastIn) : null, last_out: iso(lastOut), last_out_by: pick(['Shruti', 'Mack', 'info']), bounced: chance(0.03) };
  });
  S.b2b_mail_weeks = Array.from({ length: 16 }, (_, i) => { const t = NOW - (15 - i) * 7 * 864e5; return { week: ctDay(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5), sent: int(20, 55), received: int(8, 26), people_sent: int(14, 38), people_received: int(6, 20) }; });
  /* Mack's reviewed LinkedIn conversations */
  const LI_STATUS = ['talking', 'they_wrote', 'said_yes', 'declined', 'no_reply', 'pitching', 'pleasantries'];
  S.li_dm = b2b.filter((p) => p.li === 'Connected' && chance(0.55)).map((p) => {
    const st = p.priority === '1' ? pick(['talking', 'talking', 'said_yes', 'they_wrote']) : p.priority === '9' ? 'declined' : pick(LI_STATUS);
    const ours = int(1, 6); const theirs = st === 'no_reply' ? 0 : int(1, 5);
    const lastOut = daysAgo(int(1, 60), 10); const lastIn = theirs ? (st === 'they_wrote' ? lastOut + int(1, 4) * 864e5 : lastOut - int(1, 9) * 864e5) : null;
    return { contact_id: p.id, msgs: ours + theirs, ours, theirs, first: iso(daysAgo(int(60, 200), 10)), last: iso(Math.max(lastOut, lastIn || 0)), last_in: lastIn && lastIn < NOW ? iso(lastIn) : null, last_out: iso(lastOut), status: st, reply_needed: st === 'they_wrote' && chance(0.6), met_on: null, note: { talking: 'Comparing client profiles for referrals', they_wrote: 'Asked how commission is paid', said_yes: 'Agreed to a call, not booked yet', declined: 'Not taking on partners this year', no_reply: 'No answer to the intro note', pitching: 'Pitching their own services', pleasantries: 'Friendly hello, nothing to act on' }[st], actual: 'connected', invited_at: null, invite_note: false, connected_on: ctDay(daysAgo(int(30, 400))), as_of: ctDay(daysAgo(1)) };
  });
  S.li_outreach = Array.from({ length: 8 }, (_, i) => { const t = NOW - (7 - i) * 30 * 864e5; const sent = int(60, 140); return { month: ctDay(t).slice(0, 7), sent, sent_note: int(10, 40), accepted: Math.round(sent * (0.28 + rnd() * 0.15)), accepted_note: int(4, 18), opener_sent: 0, opener_replied: 0 }; });
  S.li_twoway = b2b.filter((p) => p.li === 'Connected' && p.linkedin && chance(0.3)).map((p) => ({ kind: 'twoway', slug: p.linkedin.replace(/.*\/in\//, '').replace(/\/$/, ''), who: pick(['mack', 'shruti']), n_in: int(1, 5), n_out: int(1, 6), last_in: iso(daysAgo(int(2, 50), 11)), last_out: iso(daysAgo(int(1, 45), 10)) })).concat([{ kind: 'export', who: 'mack', as_of: ctDay(daysAgo(3)) }, { kind: 'export', who: 'shruti', as_of: ctDay(daysAgo(3)) }]);
  S.li_invites = b2b.filter((p) => p.li === 'Requested' && p.linkedin).map((p) => ({ kind: 'pending', contact_id: p.id, who: pick(['mack', 'shruti']), sent: ctDay(daysAgo(int(5, 120))) })).concat([{ kind: 'export', who: 'mack', as_of: ctDay(daysAgo(3)) }, { kind: 'export', who: 'shruti', as_of: ctDay(daysAgo(3)) }]);
  S.p3_log = p3log;
  /* the Chief of Staff digest: latest message each way per channel */
  S.cos_digest = pool.filter((p) => lastNoteDay.has(p.id)).map((p) => ({ zoho_id: p.id, n: int(3, 40), line: `${p.first} ${pick(['asked for the partner overview', 'is checking with a client about an intro', 'agreed to a call next week', 'shared a client scenario on ' + pick(TOPICS)])}.`, last: { m365_mail: chance(0.6) ? { at: iso(daysAgo(int(1, 30), 11)), dir: pick(['inbound', 'outbound']) } : null } }));
  /* partner meeting briefs for partners we have met */
  S.b2b_briefs = b2b.filter((p) => p.meetings >= 1).slice(0, 30).map((p) => ({ zoho_id: p.id, p: p.full, calls: events.filter((e) => e.p === p && e.ff).length, last_call: (() => { const c = events.filter((e) => e.p === p && e.ff).map((e) => e.t); return c.length ? ctDay(Math.max(...c)) : null; })(), talked_about: [`How ${p.first}'s clients handle ${pick(TOPICS)}`, 'How referrals and commission work'], open_points: ['Which client to start with', 'Whether their partner joins the next call'], ask_next: [`Ask ${p.first} for one client scenario to scope together`], next_meeting: null }));
  /* how far the bot has read each source */
  S.b2b_coverage = [{ source: 'linkedin', account: 'mack', through: ctDay(daysAgo(0)) }, { source: 'linkedin', account: 'shruti', through: ctDay(daysAgo(1)) }, { source: 'email', account: 'team', through: TODAY }, { source: 'calendar', account: 'team', through: TODAY }];
  S.build_sources = [{ file: 'cos.sealed.json', sealed_at: iso(NOW - 50 * 60000), datasets: ['cos_digest'] }];

  /* AI suggested messages and how each person sounded (daily job) */
  const MOODS = [['happy', 'Happy to connect'], ['neutral', ''], ['happy', 'Sounds good'], ['neutral', '']];
  const draftFor = (p, kind) => {
    const me = p.assigned === 'Shruti' ? 'Shruti' : 'Mack';
    const [mood, q] = pick(MOODS);
    const msg = kind === 'reply' ? `Hi ${p.first}, thanks for getting back to me. Tuesday at 10 AM or Thursday at 2 PM Central both work on our side. Which suits you better?`
      : kind === 'reconnect' ? `${p.first}, it has been a while. How is the year closing out at ${p.acct ? p.acct.name : 'your firm'}? I would enjoy catching up over coffee in January.`
        : `Hi ${p.first}, following up on our last conversation. I put together two short examples of ${pick(TOPICS)} work for distributors. Want me to send them over?`;
    return { kind_row: 'draft', zid: p.id, name: p.full, kind: kind === 'reply' ? 'reply' : kind === 'reconnect' ? 'reconnect' : 'follow_up', channel: via(p) === 'whatsapp' ? 'WhatsApp' : p.li === 'Connected' ? 'LinkedIn' : 'Email', from: me, subject: via(p) === 'whatsapp' || p.li === 'Connected' ? null : 'Following up', message: msg, basis: kind === 'reply' ? 'Their latest message asking for times.' : kind === 'reconnect' ? 'No contact on record for some months.' : 'The last conversation note and the call summary.', caution: '', at: iso(NOW - 7 * 36e5), records: int(4, 20), words: int(25, 55), words_basis: 'their own messages run about that long', mood, mood_quote: q, mood_date: q ? shortDay(addDays(TODAY, -int(1, 9))) : '', open: [] };
  };
  const draftPeople = people.filter((p) => active(p) && (isFN(p) || (p.b2b && ['1', '3', '99'].includes(p.priority))));
  S.fn_drafts = [{ kind_row: 'run', at: iso(NOW - 7 * 36e5), pending: 0 }].concat(draftPeople.map((p) => draftFor(p, replies.some((r) => r.p === p && r.owed) ? 'reply' : lastNoteDay.has(p.id) ? 'follow' : 'reconnect')));
  /* buried asks and promises the daily read found */
  S.fn_drafts.filter((d) => d.kind_row === 'draft').slice(0, 14).forEach((d, i) => {
    const p = byId.get(d.zid);
    d.open = i % 2 ? [{ who: 'us', what: `Said we would send ${p.first} two case studies`, quote: 'I will send two case studies this week', date: addDays(TODAY, -int(6, 20)), k: 'demo-said-' + i }] : [{ who: 'them', what: 'Asked what a typical engagement costs', quote: 'What does your typical engagement size look like?', date: addDays(TODAY, -int(3, 14)), k: 'demo-ask-' + i }];
  });
  /* possible deals found in calls and messages */
  S.deal_signals = [{ kind: 'run', at: iso(NOW - 18 * 36e5), records: 412, people: 131, feed: true }].concat(shuffle(fn.concat(metPartners)).slice(0, 9).map((p, i) => ({ kind: 'need', zid: p.id, covered: i > 6, last: iso(daysAgo(int(2, 30), 11)), need: pick(['Inventory tracking for a second warehouse', 'A customer portal for order status', 'Cleaning up a CRM after an acquisition', 'Moving off spreadsheets for scheduling', 'Power BI reporting for the board', 'An integration between their ERP and e-commerce store']), implied: i % 3 === 2, conf: 'high', ev: [{ quote: pick(['we are drowning in spreadsheets for scheduling', 'the board keeps asking for numbers we cannot pull', 'our ERP and the store do not talk to each other', 'we need customers to see order status without calling us']), src: pick(['Call', 'Email', 'Conversation note']), at: iso(daysAgo(int(2, 30), 11)), speaker: p.first }], quotes: [] })));
  /* how many people each of us wrote to in this week and the last, and how many of them wrote back (weekTally in the live build) */
  const mondayOf = (d) => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
  S.week_done = [mondayOf(TODAY), addDays(mondayOf(TODAY), -7)].flatMap((week) => ['', 'Mack', 'Shruti'].map((by) => {
    const rowsW = wroteLog.filter((x) => mondayOf(x.d) === week && (!by || x.me === by));
    return { week, by, wrote: new Set(rowsW.map((x) => x.id)).size, back: new Set(rowsW.filter((x) => x.back).map((x) => x.id)).size };
  }));
  S.missed_read = [{ kind_row: 'run', at: iso(NOW - 6 * 36e5), read: 12, pending: 0 }];

  /* every meeting once, in the one style the live build writes (integration/meetings.mjs): what the team calendar, the CRM and
     the call recorder each say of it */
  const near = (t) => t >= NOW - 3 * 864e5 && t <= NOW + 14 * 864e5;
  S.all_meetings = events.slice().sort((a, b) => a.t - b.t).map((e) => {
    const at = iso(e.t); const z = [e.p.id]; const where = Object.assign({ mode: e.inPerson ? 'in_person' : 'online' }, e.venue ? { place: e.venue } : {});
    const seen = [];
    if (e.cal || near(e.t)) seen.push(Object.assign({ src: 'outlook', at, z, cals: e.owner === 'Shruti' ? 'shruti' : 'info,mack' }, e.off ? { off: true } : {}, where));
    seen.push(Object.assign({ src: 'zoho', at, z, id: e.id }, e.status ? { state: e.status } : {}, e.status === 'Completed' ? { done: true } : {}, { title: e.title }, where));
    if (e.ff) seen.push({ src: 'fireflies', at, z, mins: e.mins, ff: e.ff, title: e.title });
    return Object.assign({ id: 'm' + e.id.slice(-9), at, end: iso(e.t + e.mins * 60000), title: e.title }, where, { z },
      near(e.t) ? { people: [{ zid: e.p.id, by: 'email', pid: 'pz' + e.p.id.slice(-5), name: e.p.full, org: e.p.acct ? e.p.acct.name : '', rel: 'partner', lead: false }], n: 1 } : {}, { seen });
  });
  /* a weekly internal call with one outside guest, who is not in the CRM yet */
  const guestDay = isWork(TODAY) ? TODAY : futureDays[0];
  S.all_meetings.push({ id: 'mguest1', at: iso(atCT(guestDay, 15, 30)), end: iso(atCT(guestDay, 16, 0)), internal: true, series: true, z: [], people: [{ zid: null, by: null, pid: 'pguest1', name: 'Rosalie Fairbanks', org: 'Lanternfield Software', rel: 'partner', lead: false }], n: 1, seen: [{ src: 'outlook', at: iso(atCT(guestDay, 15, 30)), z: [], cals: 'hemang,mack' }] });
  /* what they wrote last, with the words: every reply still open, and the newest one of a Founder Network person nobody has
     written to since */
  const lastReply = new Map(); replies.forEach((r) => { if (!lastReply.has(r.p.id) || lastReply.get(r.p.id).at < r.at) lastReply.set(r.p.id, r); });
  const openWords = replies.filter((r) => r.owed || (isFN(r.p) && !r.p.b2b && lastReply.get(r.p.id) === r && lastNoteDay.get(r.p.id) === r.d && r.at > NOW - 30 * 864e5));
  S.touch_all = openWords.map((r) => ({ key: 'z:' + r.p.id, zid: r.p.id, by: 'bot', pid: null, name: r.p.full, org: r.p.acct ? r.p.acct.name : '', rel: 'partner', lead: false, in: { at: iso(r.at), ch: APPS[via(r.p)], text: r.text, to: [r.me] }, out: { at: iso(r.at - (r.owed ? 2 * 864e5 : 2 * 36e5)), ch: APPS[via(r.p)], by: r.me }, call: null, held: null, next: null, promises: [] }));
  people.filter((p) => !p.b2b && !isFN(p) && p.meetings && p.rel.includes('Client')).slice(0, 3).forEach((p) => S.touch_all.push({ key: 'z:' + p.id, zid: p.id, by: 'bot', pid: null, name: p.full, org: p.acct.name, rel: 'client', lead: false, in: null, out: { at: iso(daysAgo(35, 10)), ch: 'Email', by: 'Mack' }, call: null, held: iso(daysAgo(int(8, 20), 11)), next: null, promises: [{ id: 'demo-p-' + p.id.slice(-4), at: iso(daysAgo(9, 12)), text: `Send ${p.first} the change request estimate`, by: 'Hemang' }] }));
  S.touch_all.push({ key: 'p:pnew1', zid: null, by: null, pid: 'pnew1', name: 'Thalia Brightman', org: 'Ashgrove Freight', rel: 'prospect', lead: false, in: { at: iso(daysAgo(2, 16)), ch: 'Email', text: 'Do you build dispatch apps for small courier fleets? We need something before spring.' }, out: null, call: null, held: null, next: null, promises: [] });
  S.missed_read.push({ kind_row: 'read', key: 'p:pnew1', at: iso(NOW - 6 * 36e5), relevant: true, label: 'prospect', why: 'Asked whether we build dispatch apps for courier fleets.', open: [{ who: 'them', what: 'Asked for a rough timeline and price range', quote: 'We need something before spring', date: addDays(TODAY, -2), k: 'demo-q-new1' }] });

  /* ---------------------------------------------------------------- meeting briefs for everyone with a meeting booked */
  const briefFor = (e) => {
    const p = e.p; const topic = pick(TOPICS); const me = e.owner === 'Shruti' ? 'Shruti' : 'Mack';
    const held = events.filter((x) => x.p === p && x.t < NOW && x.status === 'Completed').map((x) => ({ day: ctDay(x.t), cal: ['Zoho'], rec: Boolean(x.ff), done: true }));
    const r = replies.filter((x) => x.p === p).slice(-1)[0];
    return {
      kind_row: 'brief', zid: p.id, stage: held.length ? `Met ${held.length} time${held.length > 1 ? 's' : ''}, ${p.priority === '1' ? 'agreement not signed yet' : 'warming up'}` : 'First meeting',
      who: `${p.full}, ${p.title} at ${p.acct ? p.acct.name : 'their firm'}. ${p.b2b ? 'A referral partner prospect who meets business owners every week.' : 'Someone Mack vouches for.'}`,
      last_told: held.length ? `We sent the partner overview and two examples of ${topic} work.` : 'We thanked them for booking and shared the partner overview.',
      why: { kind: r ? 'stated' : 'inferred', text: r ? `${p.first} said: "${r.text}"` : `Likely to explore whether their clients need ${topic}.`, ask: r ? '' : `Ask what made them book the call.`, src: r ? ['r1'] : [] },
      open: `${p.first}, thanks for making the time. How is the quarter closing out for your clients?`,
      lead: `Lead with one client story: a distributor that stopped re-keying orders after we connected their ERP and store.`,
      validate: `Which of their clients feel the pain of ${topic} most right now?`,
      ask: held.length ? 'Agree on one client to introduce, and send the referral agreement today.' : 'Agree on a second call with one of their clients present.',
      outcome: held.length ? 'A named client intro and a signed agreement within two weeks.' : 'A clear picture of the clients they serve and a follow-up booked.',
      attention: '',
      detail: { person: `${p.title}; ${pick(['direct and practical', 'warm and curious', 'busy, prefers short calls'])}.`, personal: [], company: `${p.acct ? p.acct.name : 'Their firm'} serves mid-size companies across North Texas.`, ecosystem: 'Works alongside CPAs, coaches and IT providers.', priority: 'Growing referrals into operating companies.', fit: `They hear about ${topic} before anyone else does.`, mutual: 'Shared clients in distribution and healthcare.', questions: ['How do they usually hand a client to a specialist?', 'Who else do they refer to today?'], proof: 'The warehouse scanning pilot that went live in six weeks.' },
      actions: [
        { text: `Send ${p.first} the partner overview`, owner: me, due: addDays(TODAY, -int(2, 6)), state: chance(0.5) ? 'done' : 'open', done_on: addDays(TODAY, -1), score: 8, v: 3, f: 3, i: 2, src: ['r1'] },
        { text: `Share two case studies on ${topic}`, owner: me, due: addDays(TODAY, int(1, 5)), state: 'open', score: 7, v: 3, f: 2, i: 2, src: [] },
        { text: 'Confirm who on their side joins the next call', owner: me, due: '', state: 'open', score: 5, v: 2, f: 2, i: 1, src: [] },
      ],
      gaps: ['Their typical client size is not on record.'],
      at: iso(NOW - 3 * 36e5), by: me, thin: false, records: int(4, 18), left: 0, n_rec: held.length, last_ff: null,
      last_out: { id: 'r0', day: lastNoteDay.get(p.id) || addDays(TODAY, -5), ch: 'LinkedIn' }, last_in: r ? { id: 'r1', day: r.d, ch: 'LinkedIn' } : null,
      written_for: { at: iso(e.t), day: ctDay(e.t) },
      src: { r0: { day: lastNoteDay.get(p.id) || addDays(TODAY, -5), ch: 'LinkedIn', who: 'us', mate: me }, r1: { day: r ? r.d : addDays(TODAY, -3), ch: 'LinkedIn', who: 'them', mate: me } },
      web: { state: 'ok', at: iso(NOW - 3 * 36e5), sources: [{ title: (p.acct ? p.acct.name : 'Company') + ' (company website)', url: 'https://' + (p.acct ? p.acct.domain : 'company.example') + '/' }] },
      stale: false,
      meeting: { at: iso(e.t), day: ctDay(e.t), title: e.title, mode: e.inPerson ? 'in_person' : 'online', place: e.venue || '', src: ['Zoho', 'Outlook'] },
      last_meeting: held.length ? { at: iso(atCT(held[held.length - 1].day, 11, 0)), day: held[held.length - 1].day } : null,
      held, used: [],
    };
  };
  S.meet_briefs = [{ kind_row: 'run', at: iso(NOW - 3 * 36e5), model: 'demo', window: { today: TODAY, from: addDays(TODAY, -2), to: addDays(TODAY, 7) }, ahead: 7, people: upcoming.length, briefs: upcoming.length, written: upcoming.length, kept: 0, thin: 0, waiting: 0, pending: 0, failed: 0, calls: 0, reasked: 0, researched: 0, searches: 0, web: 'on', feed: true, not_contacts: 0, left_out: 0 }].concat(upcoming.map(briefFor));

  /* ---------------------------------------------------------------- the LinkedIn networks and Find a resource */
  const SKILL_TITLES = [['Network Engineer', 'IT_SERVICES'], ['Senior Data Engineer', 'EMPLOYEE'], ['Salesforce Developer', 'EMPLOYEE'], ['Power BI Developer', 'EMPLOYEE'], ['ERP Consultant, NetSuite', 'ERP_CRM'], ['Dynamics 365 Finance Consultant', 'ERP_CRM'], ['Cloud Architect, AWS', 'IT_SERVICES'], ['Cybersecurity Analyst', 'IT_SERVICES'], ['Full Stack Developer', 'EMPLOYEE'], ['Flutter Developer', 'EMPLOYEE'], ['QA Automation Engineer', 'EMPLOYEE'], ['Project Manager, PMP', 'EMPLOYEE'], ['Business Analyst', 'EMPLOYEE'], ['DevOps Engineer', 'IT_SERVICES'], ['UX Designer', 'AGENCY'], ['Fractional CFO', 'FRACTIONAL'], ['IT Recruiter', 'STAFFING'], ['Supply Chain Consultant', 'MGMT_CONSULT'], ['Lean Six Sigma Black Belt', 'MGMT_CONSULT'], ['Founder & CEO', 'ENTERPRISE_EXEC'], ['Managing Director', 'MGMT_CONSULT'], ['Account Executive', 'SALES_BD'], ['HR Director', 'ENTERPRISE_EXEC'], ['Controller', 'ENTERPRISE_EXEC']];
  const PLACES = [['United States', 'Texas'], ['United States', 'Texas'], ['United States', 'Texas'], ['United States', 'Colorado'], ['United States', 'Georgia'], ['United States', 'California'], ['India', null], ['Mexico', null], ['Canada', null], ['United Kingdom', null]];
  const netPeople = [];
  people.filter((p) => p.li === 'Connected').forEach((p) => netPeople.push({ p, title: p.title, company: p.acct ? p.acct.name : '', type: p.type }));
  /* Sized from the real counts: as many connections in each teammate's network, and in both, as the real exports. */
  const connectedContacts = netPeople.length;
  const NET_SIZED = has('net_mack') || has('net_shruti');
  const netBoth = Math.min(sz('net_both', 0), sz('net_mack', 0), sz('net_shruti', 0));
  const netTotal = NET_SIZED ? Math.max(connectedContacts, sz('net_mack', 0) + sz('net_shruti', 0) - netBoth) : connectedContacts + 520;
  const netCos = [];
  for (let i = connectedContacts; i < netTotal; i += 1) {
    const [f, l] = personName('net'); const [title, type] = pick(SKILL_TITLES);
    let company;
    if (NET_SIZED && netCos.length > 40 && chance(0.8)) company = pick(netCos); else { company = coName(null, 'net'); netCos.push(company); }
    netPeople.push({ p: null, first: f, last: l, title, company, type, place: pick(PLACES) });
  }
  const member = netPeople.map((n, i) => (i % 8 === 0 ? 'both' : i % 4 === 0 || (n.p && n.p.assigned === 'Shruti') ? 'shruti' : 'mack'));
  if (NET_SIZED) {
    const hers = (i) => Number(Boolean(netPeople[i].p && netPeople[i].p.assigned === 'Shruti'));
    const order = shuffle(netPeople.map((_, i) => i)).sort((x, y) => hers(y) - hers(x));
    const sOnly = Math.max(0, sz('net_shruti', 0) - netBoth);
    order.forEach((idx, k) => { member[idx] = k < sOnly ? 'shruti' : k < sOnly + netBoth ? 'both' : 'mack'; });
  }
  const FIT_OF = (type) => (['COACH', 'FRACTIONAL', 'MGMT_CONSULT', 'ADVISOR_FIN', 'STAFFING'].includes(type) ? pick(['A', 'A', 'B', 'B', 'C']) : ['IT_SERVICES', 'ERP_CRM', 'SALES_BD', 'AGENCY'].includes(type) ? pick(['B', 'B', 'C', 'X']) : pick(['C', 'C', 'X']));
  const mackNet = []; const shrutiNet = []; const resPeople = [];
  netPeople.forEach((n, i) => {
    const first = n.p ? n.p.first : n.first; const last = n.p ? n.p.last : n.last;
    const url = n.p ? n.p.linkedin : `https://www.linkedin.com/in/${slug(first + ' ' + last)}-${int(10, 99)}n`;
    const fit = FIT_OF(n.type);
    /* Whoever came to a conversation had mostly been known for years, and more of them were endorsed: what the networks tab learns from. */
    const came = Boolean(n.p && (n.p.priority === '1' || n.p.priority === '99' || n.p.meetings));
    const connected = ctDay(daysAgo(chance(came ? 0.8 : n.p ? 0.25 : 0.5) ? int(800, 2400) : int(10, 340)));
    const tie = chance(came ? 0.4 : 0.06) ? pick(['Mack endorsed them', 'They endorsed Mack', 'They recommended Mack']) : null;
    const researched = !n.p && (fit === 'A' || fit === 'B') && chance(0.35);
    const brief = researched ? JSON.stringify({ current_role: n.title, company: n.company, location: pick(['Dallas, TX', 'Plano, TX', 'Fort Worth, TX', 'Austin, TX', 'Denver, CO']), fit_after_research: fit === 'A' ? pick(['High', 'High', 'Medium']) : pick(['Medium', 'Low', 'High']), why: `${n.company} works with owners of mid-size firms; ${pick(['their clients regularly outgrow spreadsheets', 'they advise on systems choices but do not build', 'they run a peer group of 14 CEOs'])}.`, risks: pick(['May already refer to a larger firm', 'Busy; prefers short calls', 'New in the role']), approach: 'Lead with one client story from their industry, then ask who in their network is stuck on systems.', opener: `${first}, I see you work with a lot of owner-led companies. We build the systems behind them when spreadsheets stop working. Worth comparing notes?`, sources: ['https://' + slug(n.company) + '.example/about'], check: 'confirmed', researched_on: ctDay(daysAgo(int(5, 40))) }) : null;
    const known = !n.p && !researched && chance(0.03);
    const row = { k: i + 1, name: `${first} ${last}`, first, last, url, title: n.title, position: n.title, company: n.company, connected, export_date: ctDay(daysAgo(3)), fit, type: n.type, why: fit === 'A' ? 'Meets owners of mid-size companies every week' : fit === 'B' ? 'Adjacent services; occasional referrals' : 'Few owners in their day-to-day', refer: fit === 'A' ? 'Clients who outgrow spreadsheets and need systems' : '', client: n.type === 'ENTERPRISE_EXEC', net: 'mack', calls: n.p && n.p.meetings ? n.p.meetings : known ? int(1, 3) : 0, last_call: known ? ctDay(daysAgo(int(10, 90))) : null, call_by: known ? 'Mack' : null, insider: null, rel: (n.p && n.p.meetings) || known ? 'talked' : null, ties: JSON.stringify(tie ? [tie] : []), co_zoho: null, outlook: null, brief, shared: false, dm: null };
    if (member[i] !== 'mack') {
      const s = Object.assign({}, row, { net: 'shruti', ties: '[]', shared: member[i] === 'both', dm: n.p && chance(0.4) ? JSON.stringify({ msgs: int(2, 8), ours: int(1, 4), theirs: int(1, 4), last: iso(daysAgo(int(2, 60))), status: pick(['talking', 'they_wrote', 'no_reply', 'pleasantries']), reply_needed: chance(0.2), note: 'Comparing client profiles', respond: 'Offer two times for a short call' }) : null });
      shrutiNet.push(s);
      if (member[i] === 'shruti') return;
    }
    mackNet.push(row);
  });
  mackNet.forEach((r) => {
    const pl = netPeople[r.k - 1].place || ['United States', 'Texas'];
    resPeople.push({ kind: 'person', n: r.first + ' ' + r.last, s: r.url.replace(/.*\/in\//, '').replace(/\/$/, ''), p: r.title, c: r.company, m: r.connected, h: null, lc: pl[0], ls: pl[1], lw: 'hq' });
  });
  shrutiNet.forEach((r) => { if (!r.shared) { const pl = netPeople[r.k - 1].place || ['United States', 'Texas']; resPeople.push({ kind: 'person', n: r.first + ' ' + r.last, s: r.url.replace(/.*\/in\//, '').replace(/\/$/, ''), p: r.title, c: r.company, m: null, h: r.connected, lc: pl[0], ls: pl[1], lw: 'hq' }); } });
  resPeople.push({ kind: 'export', who: 'mack', as_of: ctDay(daysAgo(3)), at: ctDay(daysAgo(3)) }, { kind: 'export', who: 'shruti', as_of: ctDay(daysAgo(3)), at: ctDay(daysAgo(3)) });
  S.mack_network = mackNet;
  S.shruti_network = shrutiNet;
  S.res_people = resPeople;
  S.res_candidates = [['Lorenzo Dasgupta', 'Senior .NET Developer', 9, 'Dallas', 'TX', ['C#', '.NET', 'Azure SQL', 'Blazor']], ['Marisol Achterberg', 'Salesforce Administrator', 6, 'Austin', 'TX', ['Salesforce', 'Flows', 'Service Cloud']], ['Kieran Okafor', 'Network Engineer, CCNP', 11, 'Monterrey', 'Mexico', ['Cisco', 'Fortinet', 'SD-WAN', 'CCNP']], ['Vivienne Sorensen', 'Power BI Developer', 5, 'Denver', 'CO', ['Power BI', 'DAX', 'SQL']], ['Farid Lockhart', 'Flutter Developer', 4, 'Pune', 'India', ['Flutter', 'Dart', 'Firebase']]].map(([n, role, yrs, city, st, skills], i) => ({ kind: 'cand', n, role, yrs, city, st, ct: st.length === 2 ? 'United States' : st, locsrc: 'resume', skills, sum: `${yrs} years as a ${role.toLowerCase()}; recent work on ${skills.slice(0, 2).join(' and ')}.`, mo: ctDay(daysAgo(int(10, 90))).slice(0, 7), mnda: i % 2 === 0, folder: 'https://drive.example/candidates/' + slug(n), resume: ['https://drive.example/candidates/' + slug(n) + '/resume.pdf'], flag: null, noresume: false }));
  S.res_firms = [];
  S.res_li = [];
  /* partner firms with what they told us */
  const firmRank = new Map();
  people.forEach((p) => { if (!p.acct || !p.b2b) return; const r = ['1', '99'].includes(p.priority) ? 2 : 1; if ((firmRank.get(p.acct) || 0) < r) firmRank.set(p.acct, r); });
  const partnerFirms = shuffle([...firmRank.keys()].filter((a) => firmRank.get(a) === 2)).concat(sz('partner_firms', 24) > 24 ? shuffle([...firmRank.keys()].filter((a) => firmRank.get(a) === 1)) : []).slice(0, sz('partner_firms', 24));
  const CAPS = [['IT Infrastructure', 'Network design; Fortinet; Meraki', 'CCNP'], ['ERP & Finance Systems', 'NetSuite; Dynamics 365 Business Central', 'NetSuite ERP Consultant'], ['Data & Analytics', 'Power BI; Azure Data Factory; SQL', 'PL-300'], ['Talent & Staffing', 'IT contractors; Offshore teams', ''], ['Strategy & Advisory', 'Fractional CFO; FP&A', 'CPA'], ['Cybersecurity', 'SOC 2 readiness; vCISO', 'CISSP'], ['Marketing & Growth', 'HubSpot; SEO; Paid search', 'HubSpot Solutions Partner']];
  D.account_caps = data(partnerFirms.map((a) => { const c = pick(CAPS); return { id: a.id, Account_Name: a.name, Billing_Country: 'United States', Billing_State: a.state, Website: 'https://' + a.domain, Company_LinkedIn: null, Description: `${a.name} works with mid-size companies in North Texas.`, Industries: a.industry, No_Of_employees: a.size, Account_Type_s: [c[0] === 'Talent & Staffing' || c[0] === 'IT Infrastructure' ? 'Vendor' : 'Referral Partner'], Priority: null, Tag: null, Capability_Areas: [c[0]], Skills_Tools: c[1], Certifications: c[2] || null, Rate_Commercial_Terms: chance(0.4) ? '$95 to $140 an hour' : null, Coverage: 'Dallas-Fort Worth; remote across the US', Jobs_Delivered_With_Us: chance(0.3) ? String(int(1, 4)) : null, Capabilities_Verified_On: chance(0.5) ? ctDay(daysAgo(int(10, 80))) : null, Capability_Notes: null, Capability_Confidence: pick(['Confirmed', 'Web research']), Sourcing_Model: c[0] === 'Talent & Staffing' ? 'Staffing vendor' : c[0] === 'IT Infrastructure' ? 'Partner-delivered' : 'Referral only', Availability: pick(['Available now', 'Limited', null]), Quality_Rating: null, Modified_Time: zIso(daysAgo(int(1, 40))) }; }));
  S.acct_intel = partnerFirms.slice(0, 14).flatMap((a) => [{ aid: a.id, kind: 'told', src: pick(['call', 'email', 'site']), text: `${a.name} ${pick(['has six network engineers on staff and covers on-site work across Texas', 'runs month-end close for about forty small businesses', 'places IT contractors within two weeks on average', 'has delivered three NetSuite go-lives this year'])}.`, who: '', at: ctDay(daysAgo(int(5, 60))), url: null }, { aid: a.id, kind: 'inferred', src: 'web', text: `Their clients are mostly ${pick(['distributors', 'clinics', 'manufacturers', 'logistics firms'])} with 50 to 300 staff.`, who: '', at: ctDay(daysAgo(int(5, 60))), url: 'https://' + a.domain + '/' }]);

  /* WhatsApp threads with a few partners */
  S.wa_threads = shuffle(metPartners).slice(0, 8).map((p, i) => {
    const d1 = i === 0 ? workDays[workDays.length - 1] : addDays(TODAY, -int(1, 12));
    const msgs = [{ at: iso(atCT(d1, 10, 5)), exact: true, side: 'ours', by: 'Mack', t: `Hi ${p.first}, good to see you last week. Did your client decide on the warehouse project?` }, { at: iso(atCT(d1, 11, 40)), exact: true, side: 'theirs', by: null, t: i % 3 ? 'They are deciding this week. I will connect you both on Monday.' : 'Thanks Mack, very helpful.' }];
    return { zid: p.id, mod: 'Contacts', thread: 'demo' + i, chat: p.full, first: addDays(d1, -40), last: d1, group: false, one: true, internal: false, cat: 'work', filed: iso(atCT(d1, 20, 0)), n: msgs.length, ours_n: 1, theirs_n: 1, other_n: 0, last_ours: msgs[0].at, last_ours_by: 'Mack', last_theirs: msgs[1].at, their_words: 12, msgs };
  });

  /* the full conversation history (the Chief of Staff feed), in its own shape: people, and items with who took part */
  const feedPeople = [{ id: 'tm-mack', name: 'Mack Akhani', rel: 'internal' }, { id: 'tm-shruti', name: 'Shruti', rel: 'internal' }, { id: 'tm-hemang', name: 'Hemang', rel: 'internal' }];
  const pidOf = new Map();
  const fpid = (p) => { if (!pidOf.has(p.id)) { const id = 'fp' + p.id.slice(-6); pidOf.set(p.id, id); feedPeople.push({ id, name: p.full, zoho_id: p.id, rel: p.b2b ? 'partner' : p.rel.includes('Client') ? 'client' : 'contact' }); } return pidOf.get(p.id); };
  const team = (me) => (me === 'Shruti' ? 'tm-shruti' : me === 'Hemang' ? 'tm-hemang' : 'tm-mack');
  const feedItems = [];
  notes.forEach((n) => {
    const p = byId.get(n.Parent_Id.id); if (!p || via(p) === 'chat') return; /* no source reads a phone text: it is only ever in a note */
    const m = /\n(Mack|Shruti) \(([A-Z][a-z]{2} \d{1,2}), (\d{1,2}):(\d{2}) (AM|PM)\): "([^"]+)"/.exec(n.Note_Content);
    if (!m) return;
    const day = ctDay(Date.parse(n.Created_Time));
    const hh = (Number(m[3]) % 12) + (m[5] === 'PM' ? 12 : 0);
    feedItems.push({ id: 'fi' + feedItems.length, at: iso(atCT(day, hh, Number(m[4]))), src: via(p), text: m[6], p: [[team(m[1]), 'sender'], [fpid(p), 'to']] });
  });
  replies.filter((r) => via(r.p) !== 'chat').forEach((r) => feedItems.push({ id: 'fi' + feedItems.length, at: iso(r.at), src: via(r.p), text: r.text, p: [[fpid(r.p), 'sender'], [team(r.me), 'to']] }));
  events.filter((e) => e.ff).forEach((e) => feedItems.push({ id: 'fi' + feedItems.length, at: iso(e.t), src: 'fireflies', text: e.title, p: [[team(e.owner), 'host'], [fpid(e.p), 'attendee']] }));
  S.b2b_mail.forEach((m) => { const p = byId.get(m.Zoho_Id); if (!p) return; feedItems.push({ id: 'fi' + feedItems.length, at: m.last_out, src: 'm365_mail', text: `Hi ${p.first}, following up on the partner overview.`, p: [[team(m.last_out_by === 'Shruti' ? 'Shruti' : 'Mack'), 'sender'], [fpid(p), 'to']] }); if (m.last_in) feedItems.push({ id: 'fi' + feedItems.length, at: m.last_in, src: 'm365_mail', text: 'Thanks, this is helpful. Let me check with my client and come back to you.', p: [[fpid(p), 'sender'], ['tm-mack', 'to']] }); });
  feedItems.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  window.__DEMO_FEED__ = { generated_at: iso(NOW - 50 * 60000), people: feedPeople, items: feedItems, meetings: [], commitments: [], partner_notes: [], chats: [] };

  window.__DASH_DATA__ = { generated_at: iso(NOW - 38 * 60000), datasets: D };
  /* where we talk with each person and how much, in the shape the live build counts it (scripts/talk_ways.mjs): the chats in
     the notes with what came before them, and the emails */
  const talk = new Map();
  const talked = (id, k, us, them, lastUs, lastThem, note) => {
    if (!talk.has(id)) talk.set(id, { ways: new Map(), notes: {} });
    const t = talk.get(id); const w = t.ways.get(k) || { us: 0, them: 0, lastUs: '', lastThem: '' }; t.ways.set(k, w);
    w.us += us; w.them += them; if (lastUs > w.lastUs) w.lastUs = lastUs; if (lastThem > w.lastThem) w.lastThem = lastThem;
    if (note) t.notes[note] = k === 'chat' ? 'text' : k;
  };
  chats.forEach((c) => talked(c.p.id, via(c.p), c.us, c.them, c.them ? addDays(c.d, -1) : c.d, c.them ? c.d : '', c.note));
  S.li_dm.forEach((r) => talked(r.contact_id, 'linkedin', r.ours, r.theirs, ctDay(Date.parse(r.last_out)), r.last_in ? ctDay(Date.parse(r.last_in)) : '', ''));
  S.b2b_mail.forEach((r) => talked(r.Zoho_Id, 'email', r.n_out, r.n_in, ctDay(Date.parse(r.last_out)), r.last_in ? ctDay(Date.parse(r.last_in)) : '', ''));
  S.wa_threads.forEach((r) => talked(r.zid, 'whatsapp', r.ours_n, r.theirs_n, ctDay(Date.parse(r.last_ours)), ctDay(Date.parse(r.last_theirs)), ''));
  new Set(chats.map((c) => c.p)).forEach((p) => {
    if (p.b2b) return; const t = tail(p); const on = lastNoteDay.get(p.id);
    if (via(p) === 'whatsapp') talked(p.id, 'whatsapp', 6 + (t % 41), 4 + (t % 29), addDays(on, -9), addDays(on, -9), '');
    if (t % 5 < 2) talked(p.id, 'email', 2 + (t % 9), 1 + (t % 5), addDays(on, -12 - (t % 40)), addDays(on, -14 - (t % 40)), '');
  });
  S.talk_ways = [...talk].map(([id, t]) => ({ id, ways: [...t.ways].map(([k, w]) => {
    const them = w.lastThem > w.lastUs; return { k, n: w.us + w.them, in: w.them, on: them ? w.lastThem : w.lastUs, by: them ? 'them' : 'us', ...(!them && w.lastThem ? { heard: w.lastThem } : {}) };
  }).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : b.n - a.n)), ...(Object.keys(t.notes).length ? { notes: t.notes } : {}) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  window.__SEALED__ = { datasets: S };
  /* what the demo chrome needs to know */
  window.__DEMO_WORLD__ = { today: TODAY, team: TEAM, sized: SIZED, people: people.length, accounts: accounts.length, deals: deals.length, notes: notes.length };
})();

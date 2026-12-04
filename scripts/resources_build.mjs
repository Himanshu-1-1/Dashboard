/* Builds dataset `res_people` for the Find a resource tab (Hemang, Dec 4, 2026): everyone Mack or Shruti is
   connected with on LinkedIn, from their latest data exports, plus the Akhani LLC Capability Map's curated facts
   for the people it covers, plus our own team from the map whether or not they are connections.

   Node standard library only. Inputs stay in a scratch folder; only the sealed output leaves it.

   node scripts/resources_build.mjs --mack <Mack's Connections.csv> --shruti <Shruti's Connections.csv> \
        --map <Capability Map exported as text> [--coind <scratch>/co_ind.json] [--loc <scratch>/loc.json] --out <scratch>/res_people.json

   --coind is a reviewed employer -> industry key map ({"verizon": "tech", ...}, lowercase names; keys as in
   resource-engine.js INDUSTRIES). It places people whose company name carries no industry word. It holds
   company names only, so it is kept in the scratch folder with the exports and travels only inside the seal.

   The map is the sheet as the Drive connector exports it: blocks headed "## Sheet name: <tab>" followed by CSV.
   Email addresses and phone numbers in the exports and the map are never read into the output. */
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const need = (k) => { const v = arg(k); if (!v) { console.error('missing --' + k); process.exit(2); } return v; };

const parseCsv = (t) => {
  const rows = []; let r = []; let f = ''; let q = false;
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i += 1; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { r.push(f); f = ''; }
    else if (ch === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (ch !== '\r') f += ch;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows;
};
const objects = (rows, headFirst) => {
  const i = rows.findIndex((r) => r[0] === headFirst);
  if (i < 0) throw new Error('header ' + headFirst + ' not found');
  const h = rows[i];
  return rows.slice(i + 1).filter((r) => r.some((x) => String(x).trim())).map((r) => Object.fromEntries(h.map((k, j) => [k, r[j] == null ? '' : r[j]])));
};
const slugOf = (u) => { const m = String(u || '').match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i); if (!m) return null; try { return decodeURIComponent(m[1]).toLowerCase(); } catch { return m[1].toLowerCase(); } };
const nameKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const scrub = (t) => String(t || '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email removed]').replace(/\+?\d[\d ()-]{8,}\d/g, '[phone removed]').replace(/\s+/g, ' ').trim();
const DATE = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const isoDay = (s) => { const m = String(s || '').match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/); return m ? `${m[3]}-${DATE[m[2]]}-${m[1].padStart(2, '0')}` : null; };

const connections = (path, who) => {
  const rows = objects(parseCsv(readFileSync(path, 'utf8')), 'First Name');
  return rows.map((r) => ({ who, slug: slugOf(r.URL), name: [r['First Name'], r['Last Name']].map((x) => x.trim()).filter(Boolean).join(' '), position: r.Position.trim(), company: r.Company.trim(), on: isoDay(r['Connected On']) }))
    .filter((r) => r.slug && r.name);
};

const mapTabs = (path) => {
  const t = readFileSync(path, 'utf8');
  const parts = t.split(/^## Sheet name: (.+)$/m);
  const out = {};
  for (let i = 1; i < parts.length; i += 2) out[parts[i].trim()] = parseCsv(parts[i + 1].replace(/^\n+/, ''));
  if (!out.Directory) throw new Error('no Directory tab in the map export');
  return out;
};

const mack = connections(need('mack'), 'mack');
const shruti = connections(need('shruti'), 'shruti');
const dir = objects(mapTabs(need('map')).Directory, 'Name');

const people = new Map();
[...mack, ...shruti].forEach((c) => {
  const p = people.get(c.slug) || { s: c.slug, n: c.name, p: c.position, c: c.company, m: null, h: null };
  if (c.who === 'mack') p.m = c.on || '0000-00-00'; else p.h = c.on || '0000-00-00';
  /* Shruti's export is the later one for a shared person only when it is; keep whichever title is filled. */
  if (!p.p && c.position) p.p = c.position;
  if (!p.c && c.company) p.c = c.company;
  people.set(c.slug, p);
});

/* Map rows join by LinkedIn profile, else by exact name when exactly one connection carries it. */
const byName = new Map();
people.forEach((p) => { const k = nameKey(p.n); byName.set(k, byName.has(k) ? null : p); });
const SUPPLY = new Set(['Internal team', 'Advisor', 'Delivery partner', 'Platform provider / vendor']);
let joinedSlug = 0; let joinedName = 0; let team = 0; let unjoined = 0;
dir.forEach((r) => {
  const slug = slugOf(r.LinkedIn);
  let p = slug ? people.get(slug) : null;
  if (p) joinedSlug += 1;
  else {
    const cand = byName.get(nameKey(String(r.Name).split(',')[0]));
    if (cand) { p = cand; joinedName += 1; }
  }
  if (!p && r.Group === 'Internal team') {
    p = { s: slug || null, n: r.Name, p: r['Role / title'] || '', c: r.Organization || '', m: null, h: null, own: true };
    people.set('team:' + r.Name, p);
    team += 1;
  }
  if (!p) { if (SUPPLY.has(r.Group)) unjoined += 1; return; }
  if (p.grp && SUPPLY.has(p.grp) && !SUPPLY.has(r.Group)) return;
  Object.assign(p, {
    grp: r.Group || null, conf: r.Confidence || null, caps: r['Capability areas'] || null,
    /* Notes can carry an address ("Email inferred from First.Last@…"): scrubbed before anything is kept. */
    detail: scrub([r['Skills, tools and domain detail'], r.Notes].filter(Boolean).join(' ')).slice(0, 400) || null,
    src: r['Sourcing for us'] || null, agr: Boolean(String(r.Agreement || '').trim()), zid: /^\d+$/.test(r['Zoho record ID'] || '') ? r['Zoho record ID'] : null,
    org: r.Organization || null,
  });
});
/* The suppliers the map lists who are neither connections nor our team, by name only, so the page can say who
   it left out rather than hiding them. */
const out = [...people.values()];
const coind = arg('coind') ? JSON.parse(readFileSync(arg('coind'), 'utf8')) : {};
out.forEach((p) => { const k = coind[(p.c || '').trim().toLowerCase()]; if (k) p.ci = k; });
/* --loc: profile slug -> [country, state or null, 'name' | 'hq'], built in the scratch folder from a place named in
   their company or title (a gazetteer of countries, US states and major cities) or else a reviewed employer ->
   headquarters map (Hemang, Dec 4, 2026). Written as lc / ls / lw on the person. */
const locMap = arg('loc') ? JSON.parse(readFileSync(arg('loc'), 'utf8')) : {};
out.forEach((p) => { const l = p.s && locMap[p.s]; if (l) { p.lc = l[0]; if (l[1]) p.ls = l[1]; p.lw = l[2]; } });
const notConnected = dir.filter((r) => SUPPLY.has(r.Group) && r.Group !== 'Internal team' && !out.some((p) => p.grp === r.Group && (p.n === r.Name || (slugOf(r.LinkedIn) && p.s === slugOf(r.LinkedIn)))))
  .map((r) => ({ kind: 'unconnected', n: r.Name, org: r.Organization || null, grp: r.Group, caps: r['Capability areas'] || null }));
const lastDay = (list) => list.reduce((a, c) => (c.on && c.on > a ? c.on : a), '');
const meta = [{ kind: 'export', who: 'mack', as_of: lastDay(mack), n: mack.length }, { kind: 'export', who: 'shruti', as_of: lastDay(shruti), n: shruti.length }];
const rows = [...meta, ...notConnected, ...out.map((p) => ({ kind: 'person', ...p }))];

const bad = rows.find((r) => /[\w.+-]+@[\w-]+\.[\w.]+/.test(JSON.stringify(r)) || /\+?\d[\d ()-]{8,}\d/.test([r.n, r.p, r.c, r.detail].filter(Boolean).join(' ')));
if (bad) { console.error('refusing: an email address or phone number would be published:', bad.n); process.exit(1); }
writeFileSync(need('out'), JSON.stringify(rows));
console.log(`people ${out.length} (Mack ${mack.length}, Shruti ${shruti.length}, both ${out.filter((p) => p.m && p.h).length}); map joined by profile ${joinedSlug}, by name ${joinedName}; team added ${team}; suppliers not connected ${notConnected.length}`);

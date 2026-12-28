#!/usr/bin/env node
// Brings every LinkedIn list up to a new pair of data exports, inside GitHub Actions (.github/workflows/li-refresh.yml,
// started by hand). The exports themselves never come here: what they say, and what a person decided while reading them,
// arrives sealed as liexport.sealed.json on the liexport-snapshot branch (scripts/li_pack.py). The current lists are
// opened with MAIL_KEY, merged by the rules in scripts/li_refresh_rules.mjs, checked, and written to --out for the
// workflow to seal back onto the branches they came from. Nothing is pushed when a check fails.
//
//   MAIL_KEY=... node scripts/li_refresh.mjs --zoho linkedin.json --in sealed/ --out out/
//
// --zoho: `python scripts/fetch_zoho.py --set linkedin` (li_people, li_accounts). --in: liexport, lidm, shruti, founder,
// resources, linkedin and invites .sealed.json, and linksync.js. Node standard library only. The log carries counts, never a name.
import { constants, createDecipheriv, createPrivateKey, privateDecrypt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDm, companyIndex, matchContacts, mergeMonths, mergeNetwork, mergePeople, pendingInvites, problems, twowayRows, warmRows } from './li_refresh_rules.mjs';

const fail = (msg) => { console.error('::error::' + msg); process.exit(1); };
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const zohoPath = arg('zoho'); const inDir = arg('in'); const outDir = arg('out');
if (!zohoPath || !inDir || !outDir) fail('usage: node scripts/li_refresh.mjs --zoho linkedin.json --in sealed/ --out out/');
let key;
try { key = createPrivateKey(process.env.MAIL_KEY || ''); } catch { fail('MAIL_KEY is missing or not a private key, so the sealed lists cannot be opened.'); }
const open = (name) => {
  const path = join(inDir, name + '.sealed.json');
  if (!existsSync(path)) fail(`${name}.sealed.json is missing.`);
  const box = JSON.parse(readFileSync(path, 'utf8'));
  if (box.v !== 1 || box.alg !== 'RSA-OAEP-256+A256GCM') fail(`${name}.sealed.json has an unknown format.`);
  const dataKey = privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(box.key, 'base64'));
  const raw = Buffer.from(box.data, 'base64'); const d = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8')).datasets;
};

const zoho = JSON.parse(readFileSync(zohoPath, 'utf8')).datasets || {};
const zrows = (name) => { const x = zoho[name]; const r = x && x.data && x.data.data; if (!Array.isArray(r) || !r.length) fail(`The Zoho data has no ${name}.`); return r; };
const contacts = zrows('li_people'); const accounts = zrows('li_accounts');
const pack = open('liexport'); const lidm = open('lidm'); const shruti = open('shruti'); const founder = open('founder'); const resources = open('resources'); const linkedin = open('linkedin'); const invites = open('invites');
const sync = JSON.parse(readFileSync(join(inDir, 'linksync.js'), 'utf8').replace(/^\s*window\.__LINKSYNC__\s*=\s*/, '').replace(/;\s*$/, ''));
for (const k of ['lix_meta', 'lix_conns', 'lix_threads', 'lix_invites', 'lix_months', 'lix_labels', 'lix_grades']) if (!Array.isArray(pack[k]) || !pack[k].length) fail(`The pack has no ${k}.`);
const meta = Object.fromEntries(pack.lix_meta.map((m) => [m.w, m]));
if (!meta.mack || !meta.shruti) fail('The pack does not name both exports.');
const on = (rows) => rows.reduce((a, r) => (r.export_date > a ? r.export_date : a), '');
for (const [who, rows] of [['mack', founder.mack_network], ['shruti', shruti.shruti_network]]) if (on(rows) > meta[who].day) fail(`The list on file for ${who} is from a newer export (${on(rows)}) than the pack (${meta[who].day}).`);
for (const r of [...(invites.li_invites || []), ...(invites.li_twoway || [])]) if (r.kind === 'export' && meta[String(r.who).toLowerCase()] && r.as_of > meta[String(r.who).toLowerCase()].day) fail(`The requests on file for ${r.who} are from a newer export (${r.as_of}) than the pack.`);

const shared = { conns: pack.lix_conns, grades: pack.lix_grades, threads: pack.lix_threads, labels: pack.lix_labels, companies: companyIndex(contacts) };
const mk = mergeNetwork({ who: 'mack', old: founder.mack_network, day: meta.mack.day, ...shared });
const sh = mergeNetwork({ who: 'shruti', old: shruti.shruti_network, day: meta.shruti.day, mack: mk.rows, ...shared });
const matches = matchContacts({ contacts, conns: pack.lix_conns, aliases: mk.aliases });
const dm = buildDm({ contacts, conns: pack.lix_conns, threads: pack.lix_threads, invites: pack.lix_invites, labels: pack.lix_labels, old: lidm.li_dm, matches, aliases: mk.aliases, asOf: meta.mack.as_of });
const warm = warmRows({ contacts, accounts, conns: pack.lix_conns, matches });
const people = mergePeople({ old: resources.res_people, conns: pack.lix_conns, aliases: new Map([...sh.aliases, ...mk.aliases]), grades: pack.lix_grades, meta: pack.lix_meta });
const pending = pendingInvites({ contacts, conns: pack.lix_conns, invites: pack.lix_invites, meta: pack.lix_meta });
/* a pack from before Dec 28, 2026 has no two-way rows, so those on file stand */
const twoway = Array.isArray(pack.lix_twoway) && pack.lix_twoway.length ? twowayRows({ twoway: pack.lix_twoway, meta: pack.lix_meta }) : invites.li_twoway;
const syncRows = matches.map((m) => ({ Zoho_Id: m.id, Connected_On: m.conn.on })).sort((a, b) => (a.Zoho_Id < b.Zoho_Id ? -1 : 1));

const before = { mack_network: founder.mack_network, shruti_network: shruti.shruti_network, li_dm: lidm.li_dm, li_outreach: lidm.li_outreach, res_people: resources.res_people, wi_mack: linkedin.wi_mack, li_sync: sync.datasets.li_sync, li_invites: invites.li_invites, li_twoway: invites.li_twoway };
const after = { mack_network: mk.rows, shruti_network: sh.rows, li_dm: dm.rows, li_outreach: mergeMonths(lidm.li_outreach, pack.lix_months), res_people: people.rows, wi_mack: warm, li_sync: syncRows, li_invites: pending.rows, li_twoway: twoway };
const line = (name, o) => console.log(`${name}: ${before[name].length} rows before, ${after[name].length} now${o ? ' (' + Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ') + ')' : ''}`);
line('mack_network', mk.stats); line('shruti_network', sh.stats); line('li_dm', dm.stats); line('li_outreach'); line('res_people', people.stats); line('wi_mack');
line('li_invites', pending.stats); line('li_twoway');
line('li_sync', { by_profile: matches.filter((m) => m.by === 'profile').length, by_name: matches.filter((m) => m.by === 'name').length });
const wrong = problems(before, after);
if (wrong.length) fail('Nothing was written: ' + wrong.join('; ') + '.');

mkdirSync(outDir, { recursive: true });
const put = (file, rows) => { mkdirSync(join(outDir, file.split('/')[0]), { recursive: true }); writeFileSync(join(outDir, file + '.json'), JSON.stringify(rows)); };
/* each branch's whole file is written, whatever else it held included */
const branch = (name, sets) => Object.entries(sets).forEach(([k, rows]) => put(`${name}/${k}`, rows));
branch('founder', { ...founder, mack_network: after.mack_network });
branch('shruti', { ...shruti, shruti_network: after.shruti_network });
branch('lidm', { ...lidm, li_dm: after.li_dm, li_outreach: after.li_outreach });
branch('resources', { ...resources, res_people: after.res_people });
branch('linkedin', { ...linkedin, wi_mack: after.wi_mack });
branch('invites', { ...invites, li_invites: after.li_invites, li_twoway: after.li_twoway });
writeFileSync(join(outDir, 'linksync.js'), 'window.__LINKSYNC__ = ' + JSON.stringify({ ...sync, generated_at: new Date().toISOString(), source: `Mack LinkedIn export, ${meta.mack.day}`, datasets: { ...sync.datasets, li_sync: after.li_sync } }) + ';\n');
console.log(`Written from the exports of ${meta.mack.day} (Mack) and ${meta.shruti.day} (Shruti).`);

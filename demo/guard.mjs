// Leak guard for the public demo: fails when any person, company or web domain in the demo matches one in the real
// CRM. Run where the real data is (the demo-guard workflow fetches it from Zoho), never anywhere public.
// It also reads every built file for a real person's name written out in the page's own code or markup.
// Usage: node demo/guard.mjs <demo build dir> <real site/data.js>
// Prints counts only. A match is named by kind and the first 10 hex of its SHA-256, so the Actions log, which is
// public, never carries a real name.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const [demoDir, realFile] = process.argv.slice(2);
if (!demoDir || !realFile) { console.error('usage: node demo/guard.mjs <demo dir> <real data.js>'); process.exit(2); }
const norm = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const coKey = (s) => norm(s).replace(/\b(llc|inc|ltd|corp|co|company|group|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);
const domainOf = (v) => { const m = /(?:@|https?:\/\/(?:www\.)?)([a-z0-9.-]+\.[a-z]{2,})/i.exec(String(v || '')); return m ? m[1].toLowerCase() : null; };

/* ---------- the real CRM: people, companies, domains ---------- */
const realSrc = readFileSync(resolve(realFile), 'utf8');
const realBox = { window: {} };
vm.runInNewContext(realSrc, realBox);
const real = realBox.window.__DASH_DATA__;
if (!real || !real.datasets) { console.error('guard: the real data file has no datasets'); process.exit(2); }
// fetch_zoho.py writes each dataset as Zoho answered it: {status, data: {data: [rows], info}}
const rows = (id) => { const d = real.datasets[id]; if (!d) return []; if (Array.isArray(d)) return d; if (Array.isArray(d.data)) return d.data; return d.data && Array.isArray(d.data.data) ? d.data.data : []; };
const realPeople = new Set(); const realCos = new Set(); const realDomains = new Set();
const realWritten = new Set(); // a real person's name as the CRM writes it, our own team left out
const OURS = /tech ?transpire|true ?lean|akhani/i;
const acctName = (r) => (r.Account_Name && typeof r.Account_Name === 'object' ? r.Account_Name.name : r.Account_Name) || r['Account_Name.Account_Name'] || '';
['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'].forEach((id) => rows(id).forEach((r) => {
  const n = norm([r.First_Name, r.Last_Name].filter(Boolean).join(' ') || r.Full_Name); if (n.split(' ').length >= 2) realPeople.add(n);
  const f = String(r.First_Name || '').trim(); const l = String(r.Last_Name || '').trim();
  if (f.length >= 3 && l.length >= 3 && !/\s/.test(f + l) && !OURS.test(acctName(r)) && !OURS.test(String(r.Email || ''))) realWritten.add(f + ' ' + l);
  [r.Email, r.Personal_Email].forEach((e) => { const d = domainOf(e); if (d) realDomains.add(d); });
}));
const realFirms = new Set(); // a real company's name as the CRM writes it, when it is two words or more
rows('qa_accounts').forEach((r) => {
  const k = coKey(r.Account_Name); if (k) realCos.add(k); const d = domainOf(r.Website); if (d) realDomains.add(d);
  const w = String(r.Account_Name || '').trim();
  if (w.length >= 8 && /\S\s+\S/.test(w) && !OURS.test(w)) realFirms.add(w);
});
const FREE = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'aol.com', 'live.com', 'msn.com', 'protonmail.com']);
FREE.forEach((d) => realDomains.delete(d));
if (realPeople.size < 100 || realCos.size < 50) { console.error(`guard: the real data looks incomplete (${realPeople.size} people, ${realCos.size} companies); refusing to pass`); process.exit(2); }

/* ---------- the demo: run its world in a sandbox and read every name it can show ---------- */
const box = { window: {}, Intl, Date, Math, JSON, String, Number, Object, Array, Map, Set, console };
// world.js is read from the source beside this file: the build ships it minified under another name.
vm.runInNewContext(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'world.js'), 'utf8'), box);
const W = box.window;
const demoPeople = new Set(); const demoCos = new Set(); const demoDomains = new Set();
const addP = (n) => { const k = norm(n); if (k.split(' ').length >= 2) demoPeople.add(k); };
const addC = (n) => { const k = coKey(n); if (k) demoCos.add(k); };
const addD = (v) => { const d = domainOf(v); if (d) demoDomains.add(d); };
const D = W.__DASH_DATA__.datasets; const S = W.__SEALED__.datasets;
const dl = (id) => (D[id] && D[id].data) || [];
dl('qa_contacts').forEach((r) => { addP(r.Full_Name); addD(r.Email); });
dl('qa_accounts').forEach((r) => { addC(r.Account_Name); addD(r.Website); });
(S.mack_network || []).concat(S.shruti_network || []).forEach((r) => { addP(r.first + ' ' + r.last); addC(r.company); });
(S.res_people || []).forEach((r) => { if (r.n) addP(r.n); if (r.c) addC(r.c); });
(S.res_candidates || []).forEach((r) => addP(r.n));
(S.all_meetings || []).forEach((m) => (m.people || []).forEach((p) => { addP(p.name); addC(p.org); }));
(S.touch_all || []).forEach((t) => { addP(t.name); addC(t.org); });
((W.__DEMO_FEED__ || {}).people || []).forEach((p) => addP(p.name));
// the team's own names are shown as the made-up team in the demo, and are not checked here
['mack akhani', 'shruti', 'hemang', 'himanshu'].forEach((n) => demoPeople.delete(n));

const hits = [];
demoPeople.forEach((n) => { if (realPeople.has(n)) hits.push(['person', n]); });
demoCos.forEach((n) => { if (realCos.has(n)) hits.push(['company', n]); });
demoDomains.forEach((d) => { if (realDomains.has(d)) hits.push(['domain', d]); });

/* ---------- the demo folder carries no data file and no real address ---------- */
const files = [];
const walk = (dir) => readdirSync(dir).forEach((f) => { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); });
walk(resolve(demoDir));
const bad = files.filter((f) => /(^|\/)(data\.js|data\.lock\.json)$|\.sealed\.json$|\.bin$|\.json\.gz$/.test(f));
const OUR_MAIL = /[\w.+-]+@(techtranspire|trueleansolutions|akhani)\.[a-z]+/i;
const texts = files.filter((f) => /\.(js|html|css)$/.test(f)).map((f) => [f, readFileSync(f, 'utf8')]);
const mail = texts.filter(([, t]) => OUR_MAIL.test(t)).map(([f]) => f);
// a real person's name written out in the page's code or markup (a string, a label, a note)
const all = texts.map(([, t]) => t).join('\n');
// Where a match sits (the built file and the character it starts at) is printed instead of the name, so it can be
// found in a local build without the name ever reaching the log.
const whereIs = (n) => { for (const [f, t] of texts) { const i = t.indexOf(n); if (i >= 0) return `${f.slice(resolve(demoDir).length + 1)} at ${i}`; } return '?'; };
const named = [...realWritten].filter((n) => all.includes(n));
const firms = [...realFirms].filter((n) => all.includes(n));
// no source file may ride along: every script and stylesheet is minified and named by its hash
const plain = files.filter((f) => /\.(js|css)$/.test(f) && !/(^|\/)[0-9a-f]{10}\.(js|css)$/.test(f));
const maps = files.filter((f) => /\.map$/.test(f));

console.log(`guard: real CRM ${realPeople.size} people, ${realCos.size} companies, ${realDomains.size} domains`);
console.log(`guard: demo ${demoPeople.size} people, ${demoCos.size} companies, ${demoDomains.size} domains, ${files.length} files`);
hits.forEach(([kind, v]) => console.log(`guard: MATCH ${kind} ${hash(v)}`));
bad.forEach((f) => console.log('guard: data file in the demo: ' + f.slice(resolve(demoDir).length + 1)));
mail.forEach((f) => console.log('guard: a team email address in ' + f.slice(resolve(demoDir).length + 1)));
named.forEach((n) => console.log(`guard: a real person is named in the page's code: ${hash(norm(n))} in ${whereIs(n)}`));
firms.forEach((n) => console.log(`guard: a real company is named in the page's code: ${hash(norm(n))} in ${whereIs(n)}`));
plain.concat(maps).forEach((f) => console.log('guard: a source file in the demo: ' + f.slice(resolve(demoDir).length + 1)));
const failed = hits.length + bad.length + mail.length + named.length + firms.length + plain.length + maps.length;
if (failed) { console.log(`guard: FAILED (${hits.length} matches, ${bad.length} data files, ${mail.length} files with a team address, ${named.length + firms.length} real names in the code, ${plain.length + maps.length} source files)`); process.exit(1); }
console.log('guard: passed');

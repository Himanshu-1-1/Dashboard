#!/usr/bin/env node
// Works out what the dashboard's backend needs, from the MAIL_KEY secret (see scripts/lock_kdf.mjs). Run by
// jobs/backend.yml; prints nothing secret.
//
//   MAIL_KEY=... ASK_ANTHROPIC_API_KEY=... [DASH_PASSCODE=...] node backend/derive.mjs secrets <out.json>
//       writes DATA_ROOT, ANTHROPIC_API_KEY and, while the shared passcode is set, TEAM_VHASH for
//       `wrangler secret bulk`, plus the ZOHO_WRITE_ secrets and REFRESH_GH_TOKEN when they are set, and BUILD (the
//       commit of the code, from BUILD_SHA) for the deploy check
//   MAIL_KEY=... [M365_TENANT_ID=... M365_CLIENT_ID=... M365_CLIENT_SECRET=...] node backend/derive.mjs free-demo <out.json>
//       writes what the free demo's own Worker needs (free-demo/worker): a key of its own, worked out one way from
//       MAIL_KEY so nothing can be worked back from it, and the Microsoft 365 app that sends its one email when it is set
//   MAIL_KEY=... node backend/derive.mjs deploy-auth
//       prints the value the deploy check signs in with
//   MAIL_KEY=... node backend/derive.mjs root-id
//       prints the short id /health reports for the key (not secret), so the deploy can check it
//   MAIL_KEY=... DASH_USERS=... [DASH_PASSCODE=...] node backend/derive.mjs seed-sql <out.sql>
//       writes the SQL that carries the logins in DASH_USERS over to the backend, once: it inserts nothing when the
//       backend already holds any login (Hemang, Dec 11, 2026: logins are managed on the dashboard from now on)
import { createHmac } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dataRootFrom, deployAuthOf, rootIdOf, verifierOf, vhashOf } from '../scripts/lock_kdf.mjs';

const fail = (m) => { console.error('::error::' + m); process.exit(1); };
const MIN = 16;
/* Which commit of the code a deploy carries. The jobs run in the public repository, whose own commit seldom changes, so they
   say the code's in BUILD_SHA (scripts/job_files.mjs). */
const BUILD = process.env.BUILD_SHA || process.env.GITHUB_SHA || '';
const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;
/* What each person may do when their login is carried over, by first name (Hemang, Dec 11, 2026). Anyone else looks
   only, and every login sees every tab, until a manager changes it on the Logins screen. */
const SEED = {
  hemang: ['zoho', 'legal', 'activity', 'manage'],
  mack: ['zoho', 'legal', 'activity', 'manage'],
  himanshu: ['zoho', 'legal', 'activity', 'manage'],
  shruti: ['zoho', 'legal'],
};

const rootOf = () => {
  const pem = process.env.MAIL_KEY || '';
  if (!pem) fail('MAIL_KEY is not set.');
  try { return dataRootFrom(pem); } catch (err) { return fail(`MAIL_KEY is not a valid private key: ${err.message}`); }
};
const teamPass = () => {
  const p = process.env.DASH_PASSCODE || '';
  if (!p) return null;
  if ([...p].length < MIN) fail(`DASH_PASSCODE must be at least ${MIN} characters.`);
  return p;
};
const sql = (v) => (v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'secrets') {
  if (!arg) fail('usage: derive.mjs secrets <out.json>');
  const api = process.env.ASK_ANTHROPIC_API_KEY || '';
  if (!api) fail('ASK_ANTHROPIC_API_KEY is not set.');
  const root = rootOf();
  const out = { DATA_ROOT: root.toString('base64'), ANTHROPIC_API_KEY: api };
  const team = teamPass();
  if (team) out.TEAM_VHASH = vhashOf(root, verifierOf(team));
  /* Optional: the Zoho write connection (all three or none) and the token that lets a change start a site rebuild. */
  const zoho = ['ZOHO_WRITE_CLIENT_ID', 'ZOHO_WRITE_CLIENT_SECRET', 'ZOHO_WRITE_REFRESH_TOKEN'];
  const have = zoho.filter((k) => process.env[k]);
  if (have.length && have.length < zoho.length) fail('Set all three ZOHO_WRITE_ secrets or none: missing ' + zoho.filter((k) => !process.env[k]).join(', ') + '.');
  for (const k of have) out[k] = process.env[k];
  if (process.env.REFRESH_GH_TOKEN) out.REFRESH_GH_TOKEN = process.env.REFRESH_GH_TOKEN;
  /* The commit being deployed, reported by /health so the deploy check waits until this version is the one answering.
     It goes in with the secrets because they are set last: the version that ends up live always carries it. */
  if (BUILD) out.BUILD = BUILD;
  writeFileSync(arg, JSON.stringify(out));
  console.log(`Wrote the backend secrets file. Shared passcode: ${team ? 'set' : 'not set'}. Zoho changes: ${have.length ? 'on' : 'off'}. Rebuild after a change: ${out.REFRESH_GH_TOKEN ? 'on' : 'off'}.`);
} else if (cmd === 'free-demo') {
  if (!arg) fail('usage: derive.mjs free-demo <out.json>');
  const out = { DEMO_KEY: createHmac('sha256', rootOf()).update('free-demo-key-v1').digest('hex') };
  const mail = ['M365_TENANT_ID', 'M365_CLIENT_ID', 'M365_CLIENT_SECRET'];
  const have = mail.filter((k) => (process.env[k] || '').trim());
  if (have.length && have.length < mail.length) fail('Set all three M365_ secrets or none: missing ' + mail.filter((k) => !have.includes(k)).join(', ') + '.');
  for (const k of have) out[k] = process.env[k].trim();
  if (BUILD) out.BUILD = BUILD;
  writeFileSync(arg, JSON.stringify(out));
  console.log(`Wrote the free demo's secrets file. Email: ${have.length ? 'on' : 'off, so sign-up stays closed'}.`);
} else if (cmd === 'deploy-auth') {
  process.stdout.write(deployAuthOf(rootOf()));
} else if (cmd === 'root-id') {
  process.stdout.write(rootIdOf(rootOf()));
} else if (cmd === 'seed-sql') {
  if (!arg) fail('usage: derive.mjs seed-sql <out.sql>');
  const root = rootOf();
  const raw = (process.env.DASH_USERS || '').trim();
  const rows = [];
  if (raw) {
    let parsed;
    try { parsed = JSON.parse(raw); } catch (err) { fail('DASH_USERS is not valid JSON. It must look like {"Mack":"<password>","Shruti":"<password>"}.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('DASH_USERS must be a JSON object of name -> password.');
    const team = teamPass();
    const names = new Set(); const pws = new Set();
    for (const [n, pw] of Object.entries(parsed)) {
      const name = String(n).replace(/\s+/g, ' ').trim();
      if (!NAME_RE.test(name)) fail('DASH_USERS has a name that is not letters and spaces (40 characters at most).');
      if (['team', 'deploy check'].includes(name.toLowerCase())) fail(`DASH_USERS cannot name a person ${name}: the dashboard keeps that name for itself.`);
      if (typeof pw !== 'string' || [...pw].length < MIN) fail(`The password for ${name} in DASH_USERS must be at least ${MIN} characters.`);
      if (names.has(name.toLowerCase())) fail(`DASH_USERS lists ${name} twice.`);
      if (pws.has(pw)) fail('Two people in DASH_USERS have the same password. Each person needs their own.');
      if (team && pw === team) fail(`The password for ${name} in DASH_USERS is the same as DASH_PASSCODE. It must be different.`);
      names.add(name.toLowerCase()); pws.add(pw);
      rows.push({ name, vhash: vhashOf(root, verifierOf(pw)), perms: SEED[name.split(' ')[0].toLowerCase()] || [] });
    }
  }
  const at = new Date().toISOString();
  const lines = ['-- Carries the logins in DASH_USERS over to the backend once: nothing is inserted when it already holds a login.'];
  if (rows.length) {
    lines.push(`INSERT INTO users (name, name_key, vhash, perms, tabs, created_at, created_by, pw_at, pw_by)
SELECT column1, column2, column3, column4, NULL, ${sql(at)}, 'Carried over', ${sql(at)}, 'Carried over'
FROM (VALUES ${rows.map((r) => `(${sql(r.name)}, ${sql(r.name.toLowerCase())}, ${sql(r.vhash)}, ${sql(JSON.stringify(r.perms))})`).join(', ')})
WHERE NOT EXISTS (SELECT 1 FROM users);`);
    lines.push(`INSERT INTO login_log (at, by, action, target, detail)
SELECT ${sql(at)}, 'Deploy', 'import', NULL, ${sql(`${rows.length} login${rows.length === 1 ? '' : 's'} carried over from the old sign-in`)}
WHERE NOT EXISTS (SELECT 1 FROM login_log WHERE action = 'import') AND EXISTS (SELECT 1 FROM users WHERE created_by = 'Carried over');`);
  }
  writeFileSync(arg, lines.join('\n') + '\n');
  console.log(`Wrote the carry-over for ${rows.length} login${rows.length === 1 ? '' : 's'}; it inserts nothing if the backend already holds any.`);
} else fail('usage: derive.mjs secrets <out.json> | free-demo <out.json> | deploy-auth | root-id | seed-sql <out.sql>');

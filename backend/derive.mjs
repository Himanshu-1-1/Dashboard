#!/usr/bin/env node
// Works out what the Ask Claude backend needs to recognize the dashboard's logins, from the same DASH_PASSCODE
// scripts/lock_site.mjs locks the data with. Run by .github/workflows/backend.yml; prints nothing secret.
//
//   DASH_PASSCODE=... ASK_ANTHROPIC_API_KEY=... node backend/derive.mjs secrets <out.json>
//       writes ASK_AUTH_KEY, ASK_TEAM_AUTH and ANTHROPIC_API_KEY for `wrangler secret bulk`
//   DASH_PASSCODE=... node backend/derive.mjs auth "<name>"
//       prints the auth value for one name (the deploy check signs in as "Deploy check")
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { KDF } from '../scripts/lock_kdf.mjs';

const fail = (m) => { console.error('::error::' + m); process.exit(1); };
const passcode = process.env.DASH_PASSCODE || '';
if ([...passcode].length < 16) fail('DASH_PASSCODE is missing or shorter than 16 characters.');
const authKey = createHmac('sha256', Buffer.from(passcode, 'utf8')).update('cc-ask-auth-v1').digest();
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'auth') {
  if (!arg) fail('usage: derive.mjs auth "<name>"');
  process.stdout.write(createHmac('sha256', authKey).update(arg).digest('base64'));
} else if (cmd === 'secrets') {
  if (!arg) fail('usage: derive.mjs secrets <out.json>');
  const api = process.env.ASK_ANTHROPIC_API_KEY || '';
  if (!api) fail('ASK_ANTHROPIC_API_KEY is not set.');
  const dataKey = pbkdf2Sync(Buffer.from(passcode, 'utf8'), Buffer.from(KDF.salt, 'utf8'), KDF.iterations, 32, 'sha256');
  writeFileSync(arg, JSON.stringify({
    ASK_AUTH_KEY: authKey.toString('base64'),
    ASK_TEAM_AUTH: createHmac('sha256', dataKey).update('cc-ask-team-v1').digest('base64'),
    ANTHROPIC_API_KEY: api,
  }));
  console.log('Wrote the backend secrets file.');
} else fail('usage: derive.mjs secrets <out.json> | auth "<name>"');

#!/usr/bin/env node
/* Prints the id of one of our Cloudflare D1 databases, by name, creating it the first time. Used by the deploy
   workflows, which write it into a wrangler.toml. Nothing here reads or changes what is in a database.

     CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/d1_id.mjs dash-ask */
const NAMES = ['dash-ask', 'dash-free-demo'];
const name = process.argv[2]; const token = process.env.CLOUDFLARE_API_TOKEN; const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const fail = (m) => { console.error('::error::' + m); process.exit(1); };
if (!NAMES.includes(name)) fail(`usage: node scripts/d1_id.mjs <${NAMES.join(' | ')}>`);
if (!token || !account) fail('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed.');
const call = async (path, init, soft) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
  const j = await res.json().catch(() => null);
  if (soft && !(j && j.success)) return null;
  if (!j || !j.success) fail(`Cloudflare did not answer as expected (${res.status}): ${JSON.stringify(j && j.errors)}`);
  return j.result;
};
const find = async () => (await call(`?name=${name}&per_page=50`)).find((d) => d.name === name);
let one = await find();
if (one) console.error(`The ${name} database already exists.`); else {
  /* two workflows can come here at the same moment the first time: the second finds what the first has just made */
  one = await call('', { method: 'POST', body: JSON.stringify({ name }) }, true);
  if (one) console.error(`Created the ${name} database.`); else { await new Promise((ok) => setTimeout(ok, 5000)); one = await find(); }
}
if (!/^[0-9a-f-]{36}$/i.test(one && one.uuid)) fail('No database id came back from Cloudflare.');
process.stdout.write(one.uuid);

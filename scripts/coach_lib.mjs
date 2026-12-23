// Shared by the two Sales process jobs (scripts/coach_research.mjs, scripts/call_scores.mjs): opening a sealed file with
// MAIL_KEY, and small helpers. Claude is called through scripts/claude_api.mjs. Node standard library only.
import { constants, createDecipheriv, createHash, createPrivateKey, privateDecrypt } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ENV = process.env;
export const fail = (msg) => { console.error('::error::' + msg); process.exit(1); };
export const warn = (msg) => console.log('::warning::' + msg);
export const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
export const str = (v) => (v == null ? '' : String(v));
export const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);

/* Every sealed file in a folder, opened. One that will not open is left out with a warning. */
export function openFolder(dir) {
  const pem = ENV.MAIL_KEY || '';
  if (!pem) fail('MAIL_KEY is not set, so the sealed sources cannot be opened.');
  let privateKey;
  try { privateKey = createPrivateKey(pem); } catch (err) { fail('MAIL_KEY is not a valid private key: ' + err.message); }
  const open = (path) => {
    const box = JSON.parse(readFileSync(path, 'utf8'));
    if (box.v !== 1 || box.alg !== 'RSA-OAEP-256+A256GCM') throw new Error('unknown sealed format');
    const dataKey = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(box.key, 'base64'));
    const raw = Buffer.from(box.data, 'base64');
    const d = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(box.iv, 'base64'));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8'));
  };
  const out = [];
  if (!dir || !existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sealed.json')).sort()) {
    try { out.push({ file: f, opened: open(join(dir, f)) }); } catch (err) { warn(`${f} could not be opened (${err.message}); it is left out.`); }
  }
  return out;
}

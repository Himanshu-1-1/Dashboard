// Shared by the two Sales process jobs (scripts/coach_research.mjs, scripts/call_scores.mjs): opening a sealed file with
// MAIL_KEY, and one way of calling the Anthropic API with retries. Node standard library only (Node 20+ for fetch).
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

/* post(body) → the API's answer. Retries a busy or failing API; stops the run on a key, workspace or credit problem,
   since no later call can succeed. A model that refuses the effort or thinking fields is asked the plain way. */
export function makeApi() {
  const apiKey = ENV.ANTHROPIC_API_KEY || '';
  if (!apiKey) fail('ANTHROPIC_API_KEY is not set.');
  const API = ENV.DEAL_SIGNALS_API || 'https://api.anthropic.com/v1/messages';
  const stats = { calls: 0 };
  async function post(body) {
    stats.calls += 1;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', ...(ENV.ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': ENV.ANTHROPIC_WORKSPACE_ID } : {}) }, body: JSON.stringify(body) })
        .catch((err) => ({ ok: false, status: 0, err }));
      if (res.ok) return res.json();
      const detail = res.status === 0 ? str(res.err && res.err.message) : (await res.text().catch(() => '')).slice(0, 500);
      if (res.status === 401 || res.status === 403 || /api key|workspace|credit balance|permission/i.test(detail)) { const e = new Error(`Anthropic API ${res.status}: ${detail}`); e.fatal = true; throw e; }
      if (!(res.status === 0 || res.status === 429 || res.status >= 500)) { const e = new Error(`Anthropic API ${res.status}: ${detail}`); e.status = res.status; e.detail = detail; throw e; }
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    }
    throw new Error('Anthropic API kept failing');
  }
  async function send(body) {
    try { return await post(body); } catch (err) {
      if (err.status === 400 && /effort|output_config|thinking/i.test(str(err.detail)) && (body.output_config || body.thinking)) { const { output_config: _o, thinking: _t, ...plain } = body; return post(plain); }
      throw err;
    }
  }
  return { send, stats };
}
export const textOf = (content) => (Array.isArray(content) ? content : []).filter((c) => c && c.type === 'text').map((c) => str(c.text)).join('');
export const jsonIn = (text) => { const a = text.indexOf('{'); const b = text.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('the model returned no JSON'); return JSON.parse(text.slice(a, b + 1)); };

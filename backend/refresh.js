/* The Update data button (Hemang, Dec 19, 2026): any named login may ask GitHub to rebuild the site now, so the page
   carries Zoho's and every other source's newest data without waiting for the hourly build. One press starts one
   build; for REFRESH_PRESS_GAP minutes (15) after a press, a further press starts nothing and is told when the last
   update started, who started it and when the next one may start. The shared passcode, a demo login (refused in
   worker.js before this is reached) and the deploy check may not press it. It needs REFRESH_GH_TOKEN, the same token
   the timer and a Zoho change use. Nothing here reads or writes a record. */

export class RefreshRefused extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra || null; }
}

const str = (v) => (v == null ? '' : String(v));
const KEY = 'manual_refresh';

export const gapMin = (env) => (Number(env.REFRESH_PRESS_GAP) > 0 ? Number(env.REFRESH_PRESS_GAP) : 15);
export const canRefresh = (who) => Boolean(who && !who.team && !who.deploy && !(who.scope && who.scope.demo));
const ready = (env) => Boolean(str(env.REFRESH_GH_TOKEN)) && /^[\w.-]+\/[\w.-]+$/.test(str(env.REFRESH_REPO));

async function lastPress(env) {
  const row = await env.DB.prepare('SELECT v, exp FROM kv WHERE k = ?1').bind(KEY).first();
  if (!row) return null;
  let by = '';
  try { by = str(JSON.parse(str(row.v)).by); } catch (err) { by = ''; }
  return { at: new Date(Number(row.exp)).toISOString(), by: by || null };
}

const view = (env, last) => ({
  gap_min: gapMin(env),
  last,
  next_at: last ? new Date(Date.parse(last.at) + gapMin(env) * 60000).toISOString() : null,
});

export async function refreshState(env, now, who) {
  return { ok: true, can: canRefresh(who) && ready(env), ready: ready(env), ...view(env, await lastPress(env)), now: now.toISOString() };
}

export async function pressRefresh(env, now, who) {
  if (!canRefresh(who)) throw new RefreshRefused(403, 'forbidden', 'Sign in with your own login to update the data.');
  if (!ready(env)) throw new RefreshRefused(503, 'off', 'Updating from here is not set up yet. The data still updates every hour.');
  const t = now.getTime();
  const gapMs = gapMin(env) * 60000;
  const prev = await env.DB.prepare('SELECT v, exp FROM kv WHERE k = ?1').bind(KEY).first();
  /* Claim the slot in one statement, so two people pressing at the same moment start one build, not two. */
  const claim = await env.DB.prepare(
    'INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp WHERE kv.exp <= ?4'
  ).bind(KEY, JSON.stringify({ by: who.name }), t, t - gapMs).run();
  if (!(claim.meta && Number(claim.meta.changes) > 0)) return { ok: true, state: 'wait', ...view(env, await lastPress(env)), now: now.toISOString() };
  let started = false;
  try {
    const res = await fetch(`https://api.github.com/repos/${env.REFRESH_REPO}/actions/workflows/${encodeURIComponent(str(env.REFRESH_WORKFLOW) || 'refresh.yml')}/dispatches`, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + str(env.REFRESH_GH_TOKEN), accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'dash-ask', 'x-github-api-version': '2022-11-28' },
      body: JSON.stringify({ ref: str(env.REFRESH_REF) || 'main' }),
    });
    started = res.status === 204;
  } catch (err) { started = false; }
  if (!started) {
    /* Give the slot back, so the next press can try again at once. */
    if (prev) await env.DB.prepare('UPDATE kv SET v = ?2, exp = ?3 WHERE k = ?1').bind(KEY, str(prev.v), Number(prev.exp)).run();
    else await env.DB.prepare('DELETE FROM kv WHERE k = ?1').bind(KEY).run();
    throw new RefreshRefused(502, 'github', 'GitHub did not start the update. Try again in a minute.');
  }
  /* A build is on its way, so a rebuild a Zoho change was waiting for is covered by it. */
  await env.DB.batch([
    env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('rebuild_at', '1', ?1) ON CONFLICT(k) DO UPDATE SET exp = excluded.exp").bind(t),
    env.DB.prepare("UPDATE kv SET v = '0' WHERE k = 'rebuild_due'"),
  ]);
  return { ok: true, state: 'started', ...view(env, { at: now.toISOString(), by: who.name }), now: now.toISOString() };
}

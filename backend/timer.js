/* The hourly timer (Hemang, Dec 15, 2026). GitHub starts scheduled workflows late or not at all (TimeStation never
   once ran on its own schedule; the ops scan ran on schedule once that day), so Cloudflare's timer, which fires on time,
   starts them through GitHub's API. GitHub's own schedules stay on as a backup: before starting a job the timer asks
   GitHub whether a run of it has already started in that slot, and if one has, it leaves it alone.

   Needs the REFRESH_GH_TOKEN secret (a GitHub token allowed to read and run Actions on REFRESH_REPO). Without it the
   timer does nothing and says so on /health. */

const str = (v) => (v == null ? '' : String(v));

/* What runs when, in UTC. `at` is the minute past the hour the timer fires (a few minutes after GitHub's own slot, so
   a backup run that started on time is seen and not repeated); `hours` limits a job to those UTC hours; `look` is how
   many minutes back a run already started (by GitHub's schedule, a teammate, the laptop feed or another job) counts as
   this slot's run. */
export const JOBS = [
  { wf: 'timestation.yml', label: 'TimeStation', at: 10, look: 10 },
  { wf: 'refresh.yml', label: 'Site rebuild', at: 25, look: 25 },
  { wf: 'ops-scan.yml', label: 'Hourly scan', at: 50, look: 10 },
  { wf: 'meeting-briefs.yml', label: 'Meeting briefs', at: 45, hours: [0, 11, 17], look: 10 },
  { wf: 'deal-signals.yml', label: 'Daily review', at: 45, hours: [10], look: 10 },
];

/* The jobs whose slot is the minute `when` falls in (UTC). */
export function jobsDue(when, jobs = JOBS) {
  const d = new Date(when);
  const m = d.getUTCMinutes(); const h = d.getUTCHours();
  return jobs.filter((j) => j.at === m && (!j.hours || j.hours.includes(h)));
}

/* The slot's own minute, so a late or repeated firing of the same slot is recognized. */
const slotOf = (when) => { const d = new Date(when); d.setUTCSeconds(0, 0); return d.getTime(); };

const gh = (env, path, init = {}) => fetch(`https://api.github.com/repos/${str(env.REFRESH_REPO)}/${path}`, {
  ...init,
  headers: { authorization: 'Bearer ' + str(env.REFRESH_GH_TOKEN), accept: 'application/vnd.github+json', 'user-agent': 'dash-ask', 'x-github-api-version': '2022-11-28', ...(init.headers || {}) },
});

/* Whether a run of the workflow was created since `since` (any trigger). null when GitHub could not be asked. */
async function startedSince(env, wf, since) {
  try {
    const res = await gh(env, `actions/workflows/${encodeURIComponent(wf)}/runs?per_page=1&created=${encodeURIComponent('>=' + new Date(since).toISOString())}`);
    if (!res.ok) return null;
    const body = await res.json();
    return Number(body.total_count) > 0;
  } catch { return null; }
}

async function dispatch(env, wf) {
  try {
    const res = await gh(env, `actions/workflows/${encodeURIComponent(wf)}/dispatches`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: str(env.REFRESH_REF) || 'main' }) });
    return res.status === 204 ? 'started' : `refused ${res.status}`;
  } catch { return 'unreachable'; }
}

const record = (env, wf, slot, result) => env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp")
  .bind('timer:' + wf, JSON.stringify({ at: new Date(slot).toISOString(), result }), slot).run();

/* One firing of Cloudflare's timer. Returns what it did per job, for the log and the tests. */
export async function runTimer(env, when) {
  const due = jobsDue(when);
  if (!due.length) return [];
  const slot = slotOf(when);
  const out = [];
  for (const j of due) {
    let result;
    const prev = await env.DB.prepare('SELECT exp FROM kv WHERE k = ?1').bind('timer:' + j.wf).first();
    if (prev && Number(prev.exp) === slot) { out.push({ wf: j.wf, result: 'already handled' }); continue; }
    if (!str(env.REFRESH_GH_TOKEN) || !/^[\w.-]+\/[\w.-]+$/.test(str(env.REFRESH_REPO))) result = 'off: no GitHub token';
    else {
      const ran = await startedSince(env, j.wf, slot - j.look * 60000);
      if (ran === true) result = 'already running or ran';
      else result = await dispatch(env, j.wf);
      if (ran === null && result === 'started') result = 'started (could not check for a run first)';
    }
    await record(env, j.wf, slot, result);
    out.push({ wf: j.wf, result });
  }
  return out;
}

/* What the timer last did for each job, for /health. */
export async function timerState(env) {
  const rows = await env.DB.prepare("SELECT k, v FROM kv WHERE k LIKE 'timer:%'").all();
  const by = Object.fromEntries((rows.results || []).map((r) => { try { return [r.k.slice(6), JSON.parse(r.v)]; } catch { return [r.k.slice(6), null]; } }));
  return JOBS.map((j) => ({ job: j.label, wf: j.wf, last: by[j.wf] || null }));
}

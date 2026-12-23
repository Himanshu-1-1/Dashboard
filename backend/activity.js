/* The activity log: who opened the dashboard and when, which sections they had on screen and for how long, which
   contact briefs and lists they opened. The page posts a small tally about once a minute while a person is active;
   only a login allowed the activity log (the Logins screen) can read it back, together with the changes and draft edits the other
   tables already hold. Kept ACTIVITY_KEEP_DAYS days. Never stored: the IP address, search text, Ask Claude
   questions, or anything a person typed. Place comes from Cloudflare's own lookup (country, region, city). */

import { isFull, isDemoRole } from './scope.js';

const str = (v) => (v == null ? '' : String(v));
const TZ = 'America/Chicago';
const VISIT_RE = /^[A-Za-z0-9-]{12,40}$/;
const TAB_RE = /^[a-z][a-z0-9-]{0,23}$/;
const ZID_RE = /^[0-9]{6,24}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX = { views: 60, opens: 40, rowSecs: 1800, postSecs: 3600, section: 80, label: 120, opensDay: 3000 };
const LIMIT = { visits: 3000, views: 20000, opens: 5000, changes: 2000, drafts: 2000 };

export class ActivityRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const keepDays = (env) => { const n = Number(env.ACTIVITY_KEEP_DAYS); return Number.isFinite(n) && n >= 1 ? Math.min(366, Math.round(n)) : 90; };
/* Only a login with all the data (backend/scope.js): the log names contacts from the page's own data. */
export const canViewActivity = (env, who) => Boolean(who && !who.team && !who.deploy && who.perms instanceof Set && who.perms.has('activity') && isFull(who));

const ctDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const realDay = (s) => { if (!DAY_RE.test(s)) return false; const d = new Date(s + 'T12:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* Text the page read off its own headings. Addresses and phone numbers never belong in it. */
const cleanText = (v, n) => str(v).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ').replace(/\+?\d[\d\s().-]{8,}\d/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const whole = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };

export const deviceOf = (ua) => {
  const s = str(ua);
  const os = /iPhone|iPod/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /CrOS/.test(s) ? 'Chromebook' : /Macintosh|Mac OS X/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : '';
  const tablet = /iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s));
  const phone = !tablet && /Mobi|iPhone|iPod|Android/.test(s);
  const device = !os ? 'Not known' : os === 'iPhone' || os === 'iPad' || os === 'Chromebook' ? os : os === 'Android' ? (tablet ? 'Android tablet' : 'Android phone') : `${os} ${tablet ? 'tablet' : phone ? 'phone' : 'computer'}`;
  const browser = /Edg(e|A|iOS)?\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Not known';
  return { device, browser };
};
const placeOf = (req) => {
  const cf = (req && req.cf) || {};
  const t = (v, n) => { const s = cleanText(v, n); return s || null; };
  return { country: /^[A-Za-z]{2}$/.test(str(cf.country)) ? str(cf.country).toUpperCase() : null, region: t(cf.region, 60), city: t(cf.city, 60) };
};

async function purge(env, now) {
  const t = now.getTime();
  const row = await env.DB.prepare("SELECT exp FROM kv WHERE k = 'activity_purge'").first();
  if (row && Number(row.exp) > t) return false;
  const cut = addDays(ctDay(now), -keepDays(env));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM act_views WHERE day < ?1').bind(cut),
    env.DB.prepare('DELETE FROM act_opens WHERE day < ?1').bind(cut),
    env.DB.prepare('DELETE FROM act_visits WHERE day < ?1 AND substr(last, 1, 10) < ?1').bind(cut),
    env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('activity_purge', ?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp").bind(cut, t + 24 * 3600 * 1000),
  ]);
  return true;
}

/* ---------- the page's tally ---------- */
export async function recordActivity(env, now, who, body, req) {
  const visit = str(body.visit);
  if (!VISIT_RE.test(visit)) throw new ActivityRefused(400, 'bad', 'The request was not readable.');
  const day = ctDay(now);
  const nowIso = now.toISOString();

  const demo = Boolean(who && who.scope && who.scope.demo);
  let left = MAX.postSecs;
  const seen = new Map();
  (Array.isArray(body.views) ? body.views : []).slice(0, MAX.views).forEach((v) => {
    if (!v || typeof v !== 'object') return;
    const tab = str(v.tab); const section = cleanText(v.section, MAX.section);
    const secs = Math.min(left, whole(v.secs, 0, MAX.rowSecs));
    if (!TAB_RE.test(tab) || !section || secs <= 0) return;
    left -= secs;
    const k = tab + '\n' + section;
    seen.set(k, { tab, section, secs: (seen.get(k) ? seen.get(k).secs : 0) + secs });
  });
  const views = [...seen.values()];
  const active = views.reduce((s, v) => s + v.secs, 0);

  const t = now.getTime();
  const opens = (Array.isArray(body.opens) ? body.opens : []).slice(0, MAX.opens).map((o) => {
    if (!o || typeof o !== 'object') return null;
    const kind = str(o.kind); const tab = str(o.tab);
    if ((kind !== 'brief' && kind !== 'list') || !TAB_RE.test(tab)) return null;
    const ref = ZID_RE.test(str(o.ref)) ? str(o.ref) : null;
    const label = cleanText(o.label, MAX.label) || null;
    if (kind === 'brief' ? !ref : !label) return null;
    const at = new Date(str(o.at));
    const when = !Number.isNaN(at.getTime()) && at.getTime() <= t + 60000 && at.getTime() >= t - 6 * 3600 * 1000 ? at : now;
    /* a brief's name comes from the reader's own data, so it is not kept; a demo login's briefs are of made-up
       people the reader's data does not hold, so their made-up names are */
    return { kind, tab, section: cleanText(o.section, MAX.section) || null, ref, label: kind === 'brief' && !demo ? null : label, at: when.toISOString(), day: ctDay(when) };
  }).filter(Boolean);

  const existing = await env.DB.prepare('SELECT user FROM act_visits WHERE id = ?1').bind(visit).first();
  if (existing && str(existing.user) !== who.name) throw new ActivityRefused(409, 'visit', 'Start again.');
  let room = opens.length;
  if (opens.length) {
    const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM act_opens WHERE user = ?1 AND day = ?2').bind(who.name, day).first();
    room = Math.max(0, MAX.opensDay - Number((used && used.n) || 0));
  }

  const stmts = [];
  if (!existing) {
    const d = deviceOf(req && req.headers ? req.headers.get('user-agent') : '');
    const p = placeOf(req);
    stmts.push(env.DB.prepare('INSERT INTO act_visits (id, user, day, started, last, secs, device, browser, country, region, city) VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8, ?9, ?10)')
      .bind(visit, who.name, day, nowIso, active, d.device, d.browser, p.country, p.region, p.city));
  } else {
    stmts.push(env.DB.prepare('UPDATE act_visits SET last = ?1, secs = secs + ?2 WHERE id = ?3').bind(nowIso, active, visit));
  }
  views.forEach((v) => {
    stmts.push(env.DB.prepare('INSERT INTO act_views (visit, user, day, tab, section, secs, last) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(visit, day, tab, section) DO UPDATE SET secs = secs + excluded.secs, last = excluded.last')
      .bind(visit, who.name, day, v.tab, v.section, v.secs, nowIso));
  });
  opens.slice(0, room).forEach((o) => {
    stmts.push(env.DB.prepare('INSERT INTO act_opens (visit, user, day, at, kind, tab, section, ref, label) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)')
      .bind(visit, who.name, o.day, o.at, o.kind, o.tab, o.section, o.ref, o.label));
  });
  await env.DB.batch(stmts);
  if (!existing) { try { await purge(env, now); } catch (err) { /* the next new visit tries again */ } }
  return { ok: true, viewer: canViewActivity(env, who) };
}

/* ---------- reading it back ---------- */
export async function readActivity(env, now, who, params) {
  if (!canViewActivity(env, who)) throw new ActivityRefused(404, 'bad', 'Not found.');
  const today = ctDay(now);
  const keep = keepDays(env);
  const floor = addDays(today, -(keep - 1));
  let to = str(params.get('to')); let from = str(params.get('from'));
  if (!realDay(to) || to > today) to = today;
  if (!realDay(from) || from > to) from = addDays(to, -6);
  if (from < floor) from = floor;
  if (to < floor) to = floor;

  const [visits, views, opens, changes, drafts, asks, roleRows] = await env.DB.batch([
    env.DB.prepare(`SELECT id, user, day, started, last, secs, device, browser, country, region, city FROM act_visits WHERE (day BETWEEN ?1 AND ?2) OR id IN (SELECT DISTINCT visit FROM act_views WHERE day BETWEEN ?1 AND ?2) ORDER BY started DESC LIMIT ${LIMIT.visits + 1}`).bind(from, to),
    env.DB.prepare(`SELECT visit, user, day, tab, section, secs, last FROM act_views WHERE day BETWEEN ?1 AND ?2 ORDER BY day DESC, last DESC LIMIT ${LIMIT.views + 1}`).bind(from, to),
    env.DB.prepare(`SELECT visit, user, day, at, kind, tab, section, ref, label FROM act_opens WHERE day BETWEEN ?1 AND ?2 ORDER BY at DESC LIMIT ${LIMIT.opens + 1}`).bind(from, to),
    env.DB.prepare(`SELECT id, at, day, user, kind, module, record, about, field, old, new, state, undo_of, undone_by FROM changes WHERE (day BETWEEN ?1 AND ?2) AND state != 'pending' ORDER BY at DESC LIMIT ${LIMIT.changes + 1}`).bind(from, to),
    env.DB.prepare(`SELECT zid, by, at, how FROM draft_log WHERE at >= ?1 AND at < ?2 ORDER BY at DESC LIMIT ${LIMIT.drafts + 1}`).bind(addDays(from, -1) + 'T00:00:00.000Z', addDays(to, 2) + 'T00:00:00.000Z'),
    env.DB.prepare("SELECT user, day, kind, COUNT(*) AS n FROM asks WHERE day BETWEEN ?1 AND ?2 AND kind != 'look' GROUP BY user, day, kind ORDER BY day DESC").bind(from, to),
    /* which logins are demo logins (a prospect each), removed ones included, so the log can set them apart */
    env.DB.prepare('SELECT u.name, r.roles FROM users u JOIN user_roles r ON r.user_id = u.id'),
  ]);
  const cut = {};
  const take = (name, res) => { const rows = res.results || []; if (rows.length > LIMIT[name]) { cut[name] = true; rows.length = LIMIT[name]; } return rows; };
  const parse = (v) => { if (v == null) return null; try { return JSON.parse(v); } catch (err) { return str(v); } };
  return {
    ok: true, from, to, today, keep_days: keep, now: now.toISOString(),
    visits: take('visits', visits).map((r) => ({ id: str(r.id), user: str(r.user), day: str(r.day), started: str(r.started), last: str(r.last), secs: Number(r.secs || 0), device: r.device, browser: r.browser, country: r.country, region: r.region, city: r.city })),
    views: take('views', views).map((r) => ({ visit: str(r.visit), user: str(r.user), day: str(r.day), tab: str(r.tab), section: str(r.section), secs: Number(r.secs || 0), last: str(r.last) })),
    opens: take('opens', opens).map((r) => ({ visit: str(r.visit), user: str(r.user), day: str(r.day), at: str(r.at), kind: str(r.kind), tab: str(r.tab), section: r.section, ref: r.ref, label: r.label })),
    changes: take('changes', changes).map((r) => ({ id: Number(r.id), at: str(r.at), day: str(r.day), user: str(r.user), kind: str(r.kind), module: str(r.module), record: str(r.record), about: r.about, field: str(r.field), old: parse(r.old), new: parse(r.new), state: str(r.state), undo_of: r.undo_of, undone_by: r.undone_by })),
    drafts: take('drafts', drafts).map((r) => ({ zid: str(r.zid), user: str(r.by), at: str(r.at), day: ctDay(new Date(str(r.at))), how: str(r.how) })).filter((r) => r.day >= from && r.day <= to),
    asks: (asks.results || []).map((r) => ({ user: str(r.user), day: str(r.day), kind: str(r.kind), n: Number(r.n || 0) })),
    demo: [...new Set((roleRows.results || []).filter((r) => isDemoRole(r.roles)).map((r) => str(r.name)))],
    cut,
  };
}

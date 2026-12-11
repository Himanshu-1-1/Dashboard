/* The month-end checklist on the Accounting tab and an Accounting person's My day (Hemang, Dec 11, 2026: "payroll and
   client invoices are due on the first of every month, but there should be something that says that you have to do
   this in 5 days, 4 days, 3 days, and so on").

   One tick per item per month: payroll, and client invoices, each done for the 1st of a month (period YYYY-MM). The
   countdown itself is worked out on the page (artifact/roleday.js); this keeps who ticked what, for everyone.

   Who: anyone whose data includes the accounting part (all the data, or the Accounting role) may read the ticks; a
   login with the Accounting role, or one that manages logins, may tick and untick. Never the shared login or the
   deploy check. Every tick and untick is logged with who did it. Nothing here touches Zoho. */
import { isFull } from './scope.js';

export const ACCT_ITEMS = ['payroll', 'invoices'];
const PERIOD_RE = /^(20\d\d)-(0[1-9]|1[0-2])$/;
const FIRST_PERIOD = '2026-12';
const str = (v) => (v == null ? '' : String(v));

export class AcctRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const hasPart = (who) => Boolean(who && !who.deploy && (isFull(who) || (who.scope && who.scope.parts.includes('accounting'))));
export const canSeeAcct = (who) => hasPart(who);
export const canTickAcct = (who) => {
  if (!hasPart(who) || who.team) return false;
  return (who.roles || []).includes('accounting') || (who.perms instanceof Set && who.perms.has('manage'));
};

/* A month that can be ticked: from the first one tracked through two months ahead (an early tick for next month). */
const monthOf = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit' }).format(now).slice(0, 7);
const addMonths = (period, n) => { const [y, m] = period.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const periodOk = (p, now) => PERIOD_RE.test(p) && p >= FIRST_PERIOD && p <= addMonths(monthOf(now), 2);

export async function listTicks(env, now, who) {
  if (!canSeeAcct(who)) throw new AcctRefused(403, 'forbidden', 'The month-end checklist is for logins with the accounting data.');
  const from = addMonths(monthOf(now), -3);
  const rows = await env.DB.prepare('SELECT period, item, by, at FROM acct_ticks WHERE period >= ?1 ORDER BY period, item').bind(from).all();
  return { ok: true, ticks: (rows.results || []).map((r) => ({ period: str(r.period), item: str(r.item), by: str(r.by), at: str(r.at) })), can_tick: canTickAcct(who), items: ACCT_ITEMS, now: now.toISOString() };
}

export async function setTick(env, now, who, body) {
  if (!canTickAcct(who)) throw new AcctRefused(403, 'forbidden', 'Only the Accounting role, or someone who manages logins, can tick the month-end checklist.');
  const period = str(body && body.period);
  const item = str(body && body.item);
  if (!ACCT_ITEMS.includes(item) || !periodOk(period, now)) throw new AcctRefused(400, 'bad', 'That is not an item on the month-end checklist.');
  const nowIso = now.toISOString();
  const done = Boolean(body && body.done);
  await env.DB.batch([
    done
      ? env.DB.prepare('INSERT INTO acct_ticks (period, item, by, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(period, item) DO UPDATE SET by = excluded.by, at = excluded.at').bind(period, item, who.name, nowIso)
      : env.DB.prepare('DELETE FROM acct_ticks WHERE period = ?1 AND item = ?2').bind(period, item),
    env.DB.prepare('INSERT INTO acct_tick_log (at, by, period, item, action) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, who.name, period, item, done ? 'done' : 'undone'),
  ]);
  return listTicks(env, now, who);
}

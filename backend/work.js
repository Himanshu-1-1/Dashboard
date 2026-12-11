/* The team's own to-do lists that Zoho has no place for (Hemang, Dec 11, 2026, Round 2).

   Ticks: a task, a finance item or a legal item marked done on the dashboard. The lists themselves are worked out by
   the hourly ops job (scripts/ops_scan.mjs) from Jira, WhatsApp, the bot's call notes and the finance and legal mail;
   a tick here is what a person says they did. A Jira task is never ticked here: its status comes from Jira.
     task   key "<owner>|<task key>": the owner (their login name in lower case, backend/scope.js personSlug) ticks
            their own, a manager anyone's.
     fin    a finance item on the Accounting tab: the Accounting role, or a manager, with the accounting data.
     legal  an open legal item: anyone allowed Legal review.

   Finished projects: the ops job flags a signed client deal whose client's messages read as if the work is done, so no
   invoice goes out before the team confirms. Devjet does not know which work is finished, so the answer is the team's:
   Finished, or Not finished with why. The Accounting role and anyone who manages logins may answer; the answer says who
   gave it. A later flag on the same deal (new messages) asks again. Setting the deal to Work Completed in Zoho is a
   separate, confirmed change (backend/zoho.js deal_stage) for a login that may change Zoho.

   Never the shared login or the deploy check. Every tick and answer is logged with who and when. Nothing here touches
   Zoho. */
import { isFull, personSlug } from './scope.js';

export const TICK_KINDS = ['task', 'fin', 'legal'];
export const VERDICTS = ['finished', 'not_finished'];
const KEY_RE = /^[A-Za-z0-9:_|.@-]{3,160}$/;
const ZID_RE = /^[0-9]{6,24}$/;
const REASON_MAX = 300;
const KEEP_DAYS = 400;
const str = (v) => (v == null ? '' : String(v));

export class WorkRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const named = (who) => Boolean(who && !who.team && !who.deploy);
const manages = (who) => Boolean(who && who.perms instanceof Set && who.perms.has('manage'));
const hasPart = (who, part) => Boolean(who && (isFull(who) || (who.scope && Array.isArray(who.scope.parts) && who.scope.parts.includes(part))));
const accounting = (who) => named(who) && hasPart(who, 'accounting') && ((who.roles || []).includes('accounting') || manages(who));
const legalPerm = (who) => named(who) && who.perms instanceof Set && who.perms.has('legal');

export const canSeeTicks = (who, kind) => {
  if (kind === 'task') return named(who);
  if (kind === 'fin') return named(who) && hasPart(who, 'accounting');
  if (kind === 'legal') return legalPerm(who);
  return false;
};
export const canTick = (who, kind, key) => {
  if (!named(who) || !TICK_KINDS.includes(kind)) return false;
  if (kind === 'task') return str(key).split('|')[0] === personSlug(who.name) || manages(who);
  if (kind === 'fin') return accounting(who);
  return legalPerm(who);
};
export const canSeeChecks = (who) => named(who) && hasPart(who, 'accounting');
export const canAnswerCheck = (who) => accounting(who) || (named(who) && manages(who) && isFull(who));

const tickOut = (r) => ({ kind: str(r.kind), key: str(r.key), by: str(r.by), at: str(r.at) });

export async function listWorkTicks(env, now, who, kind) {
  if (!TICK_KINDS.includes(kind)) throw new WorkRefused(400, 'bad', 'That is not a list on the dashboard.');
  if (!canSeeTicks(who, kind)) throw new WorkRefused(403, 'forbidden', 'That list is not part of what this login opens.');
  const floor = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString();
  /* A person sees their own task ticks; a manager sees everyone's, for the lists they look after. */
  const rows = kind === 'task' && !manages(who)
    ? await env.DB.prepare("SELECT kind, key, by, at FROM work_ticks WHERE kind = 'task' AND key LIKE ?1 AND at >= ?2 ORDER BY at DESC LIMIT 3000").bind(`${personSlug(who.name)}|%`, floor).all()
    : await env.DB.prepare('SELECT kind, key, by, at FROM work_ticks WHERE kind = ?1 AND at >= ?2 ORDER BY at DESC LIMIT 3000').bind(kind, floor).all();
  return { ok: true, kind, ticks: (rows.results || []).map(tickOut), me: personSlug(who.name), can_all: kind === 'task' ? manages(who) : canTick(who, kind, ''), now: now.toISOString() };
}

export async function setWorkTick(env, now, who, body) {
  const kind = str(body && body.kind);
  const key = str(body && body.key);
  if (!TICK_KINDS.includes(kind) || !KEY_RE.test(key)) throw new WorkRefused(400, 'bad', 'That item could not be read.');
  if (!canTick(who, kind, key)) throw new WorkRefused(403, 'forbidden', kind === 'task' ? 'Only the person the task is for, or a manager, can tick it.' : kind === 'fin' ? 'Only the Accounting role, or a manager, can tick the finance list.' : 'Only a login allowed Legal review can tick legal items.');
  const done = Boolean(body && body.done);
  const nowIso = now.toISOString();
  await env.DB.batch([
    done
      ? env.DB.prepare('INSERT INTO work_ticks (kind, key, by, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(kind, key) DO UPDATE SET by = excluded.by, at = excluded.at').bind(kind, key, who.name, nowIso)
      : env.DB.prepare('DELETE FROM work_ticks WHERE kind = ?1 AND key = ?2').bind(kind, key),
    env.DB.prepare('INSERT INTO work_tick_log (at, by, kind, key, action) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, who.name, kind, key, done ? 'done' : 'undone'),
  ]);
  return listWorkTicks(env, now, who, kind);
}

const checkOut = (r) => ({ deal_id: str(r.deal_id), verdict: str(r.verdict), reason: r.reason == null ? null : str(r.reason), flag_at: r.flag_at == null ? null : str(r.flag_at), by: str(r.by), at: str(r.at) });

export async function listDealChecks(env, now, who) {
  if (!canSeeChecks(who)) throw new WorkRefused(403, 'forbidden', 'The finished-project checks are for logins with the accounting data.');
  const rows = await env.DB.prepare('SELECT deal_id, verdict, reason, flag_at, by, at FROM deal_checks ORDER BY at DESC LIMIT 2000').all();
  return { ok: true, checks: (rows.results || []).map(checkOut), can_answer: canAnswerCheck(who), now: now.toISOString() };
}

export async function setDealCheck(env, now, who, body) {
  if (!canAnswerCheck(who)) throw new WorkRefused(403, 'forbidden', 'Only the Accounting role, or someone who manages logins, can answer this.');
  const deal = str(body && body.deal_id);
  if (!ZID_RE.test(deal)) throw new WorkRefused(400, 'bad', 'That deal could not be read.');
  const verdict = str(body && body.verdict);
  const nowIso = now.toISOString();
  if (verdict === 'clear') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM deal_checks WHERE deal_id = ?1').bind(deal),
      env.DB.prepare('INSERT INTO deal_check_log (at, by, deal_id, verdict, reason) VALUES (?1, ?2, ?3, ?4, NULL)').bind(nowIso, who.name, deal, 'cleared'),
    ]);
    return listDealChecks(env, now, who);
  }
  if (!VERDICTS.includes(verdict)) throw new WorkRefused(400, 'bad', 'Answer Finished or Not finished.');
  const reason = str(body && body.reason).replace(/\s+/g, ' ').trim();
  if (verdict === 'not_finished' && reason.length < 3) throw new WorkRefused(400, 'bad', 'Say why it is not finished.');
  if (reason.length > REASON_MAX) throw new WorkRefused(400, 'bad', `Keep the reason under ${REASON_MAX} characters.`);
  const flagAt = str(body && body.flag_at);
  const flag = flagAt && Number.isFinite(Date.parse(flagAt)) ? new Date(Date.parse(flagAt)).toISOString() : null;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO deal_checks (deal_id, verdict, reason, flag_at, by, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(deal_id) DO UPDATE SET verdict = excluded.verdict, reason = excluded.reason, flag_at = excluded.flag_at, by = excluded.by, at = excluded.at')
      .bind(deal, verdict, reason || null, flag, who.name, nowIso),
    env.DB.prepare('INSERT INTO deal_check_log (at, by, deal_id, verdict, reason) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, who.name, deal, verdict, reason || null),
  ]);
  return listDealChecks(env, now, who);
}

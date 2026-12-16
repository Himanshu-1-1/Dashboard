/* What data a login gets (Hemang, Dec 11, 2026: "If I do this Devjet shouldn't see the tabs hidden and their data as
   well: the data shouldn't be sent to his browser as well"). Until then a login's tabs only hid tab buttons; every
   signed-in device opened the same data.

   Each login now has one or more roles, set on the Logins screen: Sales, Accounting, Legal, Marketing, Box Byte
   (everyone starts as Sales).
   The rule, which Hemang accepted the same day:
   - The Sales role, or every tab, or any tab that is not listed below, gets all the data. The sales tabs read almost
     everything there is, so there is no smaller slice that would still draw them.
   - Anyone else gets only the parts their role and their tabs need. The build locks each part with its own key, worked
     out one way from the data key (scripts/lock_kdf.mjs), and the backend hands a limited login those keys and never
     the data key itself, so nothing else can be opened on that device, and nothing else is downloaded to it.
   Which rows each part holds is decided where the build writes them (scripts/data_parts.mjs); the part names here and
   there must match (tests/roles.test.mjs checks it). */

export const ROLES = ['sales', 'accounting', 'legal', 'marketing', 'boxbyte', 'demo'];
export const ROLE_LABEL = { sales: 'Sales', accounting: 'Accounting', legal: 'Legal', marketing: 'Marketing', boxbyte: 'Box Byte', demo: 'Demo' };
export const PARTS = ['accounting', 'legal', 'deals', 'boxbyte'];
/* A tab that needs only some of the data, and which parts it needs. A tab not listed needs all of it. Legal review
   draws nothing from the data (a document is pasted in), and My day draws the person's role parts. */
export const TAB_PARTS = { myday: [], acct: ['accounting'], deals: ['deals'], pipeline: ['deals'], legal: [], bb: ['boxbyte'] };
/* null: the role needs all the data. Marketing (Dec 11, 2026, for Bilal) draws only the person's own tasks. Box Byte
   (Dec 14, 2026, for Akash at Box Byte, an outside firm) draws only Box Byte's leads, and may create and maintain them
   in Zoho (backend/boxbyte.js). */
export const ROLE_PARTS = { sales: null, accounting: ['accounting'], legal: ['legal'], marketing: [], boxbyte: ['boxbyte'], demo: [] };

/* Demo (Hemang, Dec 16, 2026: a login for a prospect, one each, on the dashboard itself). A demo login never opens
   any of the real data: it is handed the key to one part, the demo (scripts/lock_site.mjs), which holds a made-up
   firm and the scripts that run it, and no other key, whatever its tabs. The role stands alone: it cannot be combined
   with another role or with anything a login may change. Its tabs say which tabs of the demo are open; the rest show
   as locked. */
export const DEMO_ROLE = 'demo';
export const DEMO_PART = 'demo';

/* Each person's tasks (Jira, WhatsApp, calls; scripts/ops_scan.mjs) travel as a part of their own, named from the
   whole login name ("Jo Example" is jo-example, "Devjet" is devjet), so two logins never share one: login names
   are unique on the Logins screen. Every signed-in person is handed the key to their own tasks part and nobody
   else's, whatever their role, so a limited login never receives a colleague's tasks. The build writes a part for
   each login name listed for a person in scripts/ops_team.json. */
export const personSlug = (name) => String(name == null ? '' : name).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const tasksPart = (name) => { const s = personSlug(name); return s ? `tasks-${s}` : null; };
export const TASKS_PART_RE = /^tasks-[a-z]+(?:-[a-z]+)*$/;

const str = (v) => (v == null ? '' : String(v));
const parse = (raw) => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.map(str) : null; } catch (err) { return null; } };

/* Roles as stored (a JSON list, or nothing at all for a login made before roles existed): always at least one. */
export const rolesOf = (raw) => {
  const list = Array.isArray(raw) ? raw.map(str) : raw == null ? null : parse(raw);
  const out = ROLES.filter((r) => (list || []).includes(r));
  if (out.includes(DEMO_ROLE)) return [DEMO_ROLE];
  return out.length ? out : ['sales'];
};
export const isDemoRole = (roles) => rolesOf(roles).includes(DEMO_ROLE);

/* { full: true } or { full: false, parts: [...] } from a login's roles and tabs (null tabs: every tab). */
export function scopeOf(roles, tabs) {
  const rs = rolesOf(roles);
  if (rs.includes(DEMO_ROLE)) return { full: false, parts: [], demo: true };
  if (!Array.isArray(tabs) || rs.some((r) => ROLE_PARTS[r] === null)) return { full: true, parts: [] };
  const parts = new Set();
  for (const t of tabs) {
    if (!Object.prototype.hasOwnProperty.call(TAB_PARTS, t)) return { full: true, parts: [] };
    TAB_PARTS[t].forEach((p) => parts.add(p));
  }
  rs.forEach((r) => (ROLE_PARTS[r] || []).forEach((p) => parts.add(p)));
  return { full: false, parts: PARTS.filter((p) => parts.has(p)) };
}

/* Payroll (Hemang, Dec 15, 2026: TimeStation hours and pay, and the accounting sheet's pay terms, for "everyone with
   access to accounting"). It travels as a part of its own, never inside the whole data, so a login with all the data
   still gets it only when it sees the Accounting tab: every tab, a tab list that holds Accounting, or the Accounting
   role. The shared passcode and the deploy check never get it. */
export const PAY_PART = 'pay';
export const PAY_TAB = 'acct';
export const payOf = (roles, tabs) => !isDemoRole(roles) && (rolesOf(roles).includes('accounting') || !Array.isArray(tabs) || tabs.includes(PAY_TAB));

/* True when `after` lets the person open less than `before` did: the data key then moves on at the next build, so
   whatever their devices kept stops opening anything new. */
export const narrowed = (before, after) => (before.demo ? false : before.full ? !after.full : !after.full && before.parts.some((p) => !after.parts.includes(p)));
export const isFull = (who) => Boolean(who && (!who.scope || who.scope.full));

/* The words the log and the Logins screen use. */
export const describeScope = (s) => (s.demo ? 'the made-up demo, none of the real data' : s.full ? 'all the data' : s.parts.length ? `only ${s.parts.join(' and ')} data` : 'only their own task list');

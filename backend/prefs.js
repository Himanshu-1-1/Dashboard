/* Settings a person keeps against their own login (Hemang, Dec 10, 2026: which tab the dashboard opens on is each
   person's choice, saved with the login and not in one browser).

   One row per person per key. Only a named login has settings: the shared passcode is one identity for everyone who
   uses it, so it keeps none. A value is checked against its key's own pattern and nothing else is stored; an empty
   value removes the setting.

   hidden_tabs (Hemang, Dec 24, 2026): the tabs a person has put away for themselves, for a login that may change which
   tabs it sees ("Can change which tabs they see" on the Logins screen, or one of the three who may change their own
   settings). It only takes buttons out of that person's tab row and puts them back: the tabs they were given, and the
   data that comes with them, stay as a manager set them. A login that loses the right gets every given tab back. */
import { canChooseTabs } from './logins.js';

const str = (v) => (v == null ? '' : String(v));
const KEYS = {
  /* a tab id of the page, as in the tab buttons: letters and digits, starting with a letter */
  start_tab: /^[a-z][a-z0-9]{1,15}$/,
  /* tab ids with commas between them */
  hidden_tabs: /^[a-z][a-z0-9]{1,15}(?:,[a-z][a-z0-9]{1,15}){0,39}$/,
};
const MAY = { hidden_tabs: canChooseTabs };

export class PrefRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export async function readPrefs(env, who) {
  if (!who || who.team) return {};
  const rows = await env.DB.prepare('SELECT key, value FROM prefs WHERE user = ?1').bind(who.name).all();
  const out = {};
  (rows.results || []).forEach((r) => { if (Object.prototype.hasOwnProperty.call(KEYS, r.key) && (!MAY[r.key] || MAY[r.key](env, who))) out[r.key] = r.value; });
  return out;
}

export async function setPref(env, now, who, body) {
  if (!who || who.team || who.deploy) throw new PrefRefused(403, 'forbidden', 'The shared login keeps no settings. Sign in with your own password to save one.');
  const key = str(body && body.key);
  const value = str(body && body.value).trim();
  if (!Object.prototype.hasOwnProperty.call(KEYS, key)) throw new PrefRefused(400, 'bad', 'That is not a setting the dashboard keeps.');
  if (MAY[key] && !MAY[key](env, who)) throw new PrefRefused(403, 'forbidden', 'Your login can’t change which tabs you see. Ask Hemang, Mack or Himanshu.');
  if (!value) {
    await env.DB.prepare('DELETE FROM prefs WHERE user = ?1 AND key = ?2').bind(who.name, key).run();
    return { ok: true, prefs: await readPrefs(env, who) };
  }
  if (!KEYS[key].test(value)) throw new PrefRefused(400, 'bad', 'That value cannot be saved for this setting.');
  await env.DB.prepare('INSERT INTO prefs (user, key, value, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (user, key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(who.name, key, value, now.toISOString()).run();
  return { ok: true, prefs: await readPrefs(env, who) };
}

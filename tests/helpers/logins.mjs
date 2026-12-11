/* Logins for the backend tests: a synthetic key root, a session token per name, and the rows that make each name a
   signed-in login with the permissions a test gives it (backend/logins.js). Tests only; nothing here is a real key. */
import { createHash } from 'node:crypto';
import { deployAuthOf, verifierOf, vhashOf } from '../../scripts/lock_kdf.mjs';

export const ROOT = Buffer.from('synthetic-data-root-for-tests-01'.padEnd(32, '!').slice(0, 32), 'utf8');
export const ROOT_B64 = ROOT.toString('base64');
export const TEAM_PASS = 'synthetic-team-passcode-0001';
let teamVhash = null;
/* The shared passcode's verifier takes 600,000 rounds, so it is worked out once. */
export const teamVhash0 = () => (teamVhash = teamVhash || vhashOf(ROOT, verifierOf(TEAM_PASS)));
export const verifierB64 = (password) => verifierOf(password).toString('base64');

const sha = (s) => createHash('sha256').update(s).digest();
/* A fixed token per name, so a test can sign in as anyone it seeded. The deploy check signs in with its own value. */
export const authFor = (name) => (name === 'Deploy check' ? deployAuthOf(ROOT) : sha('test-session|' + name).toString('base64url'));
export const loginEnv = (over = {}) => ({ DATA_ROOT: ROOT_B64, TEAM_VHASH: teamVhash0(), ...over });

/* people: { name: [perms] }. "Team" is the shared passcode's session. Every other name gets a login and a session. */
export function seedLogins(sqlite, people) {
  const at = '2026-12-01T12:00:00.000Z';
  for (const [name, perms] of Object.entries(people)) {
    let uid = 0;
    if (name !== 'Team') {
      sqlite.prepare('INSERT INTO users (name, name_key, vhash, perms, tabs, created_at, created_by, pw_at, pw_by) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)')
        .run(name, name.toLowerCase(), sha('test-vhash|' + name).toString('hex'), JSON.stringify(perms || []), at, 'Test', at, 'Test');
      uid = Number(sqlite.prepare('SELECT id FROM users WHERE name = ?').get(name).id);
    }
    sqlite.prepare('INSERT INTO sessions (id, user_id, name, created_at, last_seen, expires_at, device, revoked_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL)')
      .run(sha(authFor(name)).toString('hex'), uid, name, at, at);
  }
}

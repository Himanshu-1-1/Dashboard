-- Ask Claude backend (Cloudflare D1). Safe to run on every deploy.
-- asks: one row per ask, counts only (who, when, tokens, cost in millionths of a dollar); never what was asked.
CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  month TEXT NOT NULL,
  user TEXT NOT NULL,
  kind TEXT NOT NULL,
  model TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  micro_usd INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS asks_user_day ON asks (user, day);
CREATE INDEX IF NOT EXISTS asks_month ON asks (month);
-- drafts: the latest edited message per Zoho contact, shared by everyone who opens the dashboard.
CREATE TABLE IF NOT EXISTS drafts (
  zid TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  how TEXT NOT NULL,
  ask TEXT,
  base_at TEXT
);
-- draft_log: every save and discard, so who changed a draft and when is on record.
CREATE TABLE IF NOT EXISTS draft_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  zid TEXT NOT NULL,
  text TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  how TEXT NOT NULL,
  ask TEXT
);
CREATE INDEX IF NOT EXISTS draft_log_zid ON draft_log (zid, at);
-- draft_made: what a message written on the spot was written as (Hemang, Dec 24, 2026): its channel, who it is from and what
-- the sender has to settle before it goes. It stays beside the message in `drafts` while the team edits it.
CREATE TABLE IF NOT EXISTS draft_made (
  zid TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  sender TEXT NOT NULL,
  note TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);
-- changes: every change made to Zoho from the dashboard, written before the call to Zoho and closed after it.
-- Record ids and field values only; no names. old and new are JSON. state: pending | done | failed.
CREATE TABLE IF NOT EXISTS changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  user TEXT NOT NULL,
  kind TEXT NOT NULL,
  module TEXT NOT NULL,
  record TEXT NOT NULL,
  about TEXT,
  field TEXT NOT NULL,
  old TEXT,
  new TEXT,
  state TEXT NOT NULL,
  error TEXT,
  undo_of INTEGER,
  undone_by INTEGER
);
CREATE INDEX IF NOT EXISTS changes_at ON changes (at);
-- why a signed partner left Priority 99 (Hemang, Dec 21, 2026); one row per change that needed it
CREATE TABLE IF NOT EXISTS change_notes (
  change_id INTEGER PRIMARY KEY,
  note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS changes_user_day ON changes (user, day);
CREATE INDEX IF NOT EXISTS changes_record ON changes (record, at);
-- kv: the current Zoho access token (an hour's life) and when a site rebuild was last asked for.
CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  exp INTEGER NOT NULL
);
-- The activity log (backend/activity.js). Kept 90 days. No IP address, no search text, nothing a person typed.
-- act_visits: one row per visit (a page open, or a return after 30 quiet minutes): who, when, device, browser, place.
CREATE TABLE IF NOT EXISTS act_visits (
  id TEXT PRIMARY KEY,
  user TEXT NOT NULL,
  day TEXT NOT NULL,
  started TEXT NOT NULL,
  last TEXT NOT NULL,
  secs INTEGER NOT NULL DEFAULT 0,
  device TEXT,
  browser TEXT,
  country TEXT,
  region TEXT,
  city TEXT
);
CREATE INDEX IF NOT EXISTS act_visits_day ON act_visits (day);
-- act_views: active seconds per visit, Central-time day, tab and section.
CREATE TABLE IF NOT EXISTS act_views (
  visit TEXT NOT NULL,
  user TEXT NOT NULL,
  day TEXT NOT NULL,
  tab TEXT NOT NULL,
  section TEXT NOT NULL,
  secs INTEGER NOT NULL DEFAULT 0,
  last TEXT NOT NULL,
  PRIMARY KEY (visit, day, tab, section)
);
CREATE INDEX IF NOT EXISTS act_views_day ON act_views (day);
-- act_opens: a contact brief opened (ref = the Zoho contact id) or a list opened (label = its heading).
CREATE TABLE IF NOT EXISTS act_opens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit TEXT NOT NULL,
  user TEXT NOT NULL,
  day TEXT NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  tab TEXT NOT NULL,
  section TEXT,
  ref TEXT,
  label TEXT
);
CREATE INDEX IF NOT EXISTS act_opens_day ON act_opens (day);
CREATE INDEX IF NOT EXISTS act_opens_user_day ON act_opens (user, day);
-- marks: decisions made on the dashboard that Zoho has no field for (a meeting that did not take place, a person left
-- off the no-Account list). One row per mark; mark_log keeps every set and clear. Record ids, days and teammates' names.
CREATE TABLE IF NOT EXISTS marks (
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  note TEXT,
  PRIMARY KEY (kind, ref)
);
CREATE TABLE IF NOT EXISTS mark_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  what TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS mark_log_by_at ON mark_log (by, at);
-- prefs: settings a person keeps against their own login (which tab the dashboard opens on). One row per person per key.
CREATE TABLE IF NOT EXISTS prefs (
  user TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (user, key)
);
-- logins (backend/logins.js): the people who may open the dashboard, managed on the dashboard's Logins screen. vhash is
-- HMAC(pepper, verifier); a password never reaches the backend. perms is a JSON list (zoho, legal, activity, manage),
-- tabs a JSON list of tab ids or NULL for every tab. A removed person keeps their row, with vhash cleared.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  vhash TEXT,
  perms TEXT NOT NULL DEFAULT '[]',
  tabs TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  pw_at TEXT NOT NULL,
  pw_by TEXT NOT NULL,
  removed_at TEXT,
  removed_by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS users_active_name ON users (name_key) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_vhash ON users (vhash) WHERE vhash IS NOT NULL;
-- sessions: one row per signed-in device. id is SHA-256 of the token the device holds; user_id 0 is the shared
-- passcode (Team). expires_at is NULL for a device kept signed in.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  expires_at TEXT,
  device TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
-- login_state: the data key's epoch, whether the shared passcode is retired, and the count of recent wrong passwords.
CREATE TABLE IF NOT EXISTS login_state (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
-- login_log: every change made on the Logins screen, with who made it.
CREATE TABLE IF NOT EXISTS login_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT
);
-- user_roles: a login's roles (Sales, Accounting, Legal), set on the Logins screen (Dec 11, 2026). A login with no
-- row is Sales. Kept apart from users so the table needs no ALTER: this file runs on every deploy.
CREATE TABLE IF NOT EXISTS user_roles (
  user_id INTEGER PRIMARY KEY,
  roles TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL
);
-- acct_ticks: the month-end checklist on the Accounting tab (Dec 11, 2026). One row per item done for the 1st of a
-- month (period YYYY-MM, item payroll or invoices); acct_tick_log keeps every tick and untick with who did it.
CREATE TABLE IF NOT EXISTS acct_ticks (
  period TEXT NOT NULL,
  item TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (period, item)
);
CREATE TABLE IF NOT EXISTS acct_tick_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  period TEXT NOT NULL,
  item TEXT NOT NULL,
  action TEXT NOT NULL
);
-- work_ticks: items marked done on the dashboard that no other system tracks (Round 2, Dec 11, 2026): a person's own
-- tasks from WhatsApp and calls (kind task, key "<owner>|<task key>"), finance items on the Accounting tab (fin) and
-- open legal items (legal). Jira tasks are never ticked here. work_tick_log keeps every tick and untick with who.
CREATE TABLE IF NOT EXISTS work_ticks (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);
CREATE TABLE IF NOT EXISTS work_tick_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  action TEXT NOT NULL
);
-- deal_checks: the team's answer to "does this project look finished?" on a signed client deal (Finished, or Not
-- finished with why). flag_at is the time of the flag the answer was given to, so a newer flag asks again.
CREATE TABLE IF NOT EXISTS deal_checks (
  deal_id TEXT PRIMARY KEY,
  verdict TEXT NOT NULL,
  reason TEXT,
  flag_at TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deal_check_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  deal_id TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reason TEXT
);
-- legal_docs and legal_versions: the legal history (Dec 11, 2026). A document is a thread of versions; the name, the
-- sender, the text and the review are encrypted (meta, body) with a key only the backend holds. Nothing is deleted:
-- a document is archived and restored. src_key marks a document the hourly ops job reviewed on its own, once each.
CREATE TABLE IF NOT EXISTS legal_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  source TEXT NOT NULL,
  src_key TEXT UNIQUE,
  mode TEXT NOT NULL,
  meta TEXT NOT NULL,
  latest INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  received_at TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT,
  archived_at TEXT,
  archived_by TEXT
);
CREATE TABLE IF NOT EXISTS legal_versions (
  doc_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  source TEXT NOT NULL,
  score INTEGER,
  band TEXT,
  crit INTEGER NOT NULL DEFAULT 0,
  high INTEGER NOT NULL DEFAULT 0,
  med INTEGER NOT NULL DEFAULT 0,
  low INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  PRIMARY KEY (doc_id, n)
);
CREATE TABLE IF NOT EXISTS legal_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  action TEXT NOT NULL,
  doc_id INTEGER,
  n INTEGER
);
CREATE INDEX IF NOT EXISTS legal_log_by ON legal_log (by, at);

-- A demo login's own look (backend/brand.js, Dec 16, 2026): the prospect's company name, one accent color and their
-- logo as a PNG the manager's browser drew. One row per demo login; removed with the login.
CREATE TABLE IF NOT EXISTS brands (
  user_id INTEGER PRIMARY KEY,
  rev TEXT NOT NULL,
  name TEXT NOT NULL,
  site TEXT,
  accent TEXT,
  tone TEXT,
  logo TEXT,
  at TEXT NOT NULL,
  by TEXT NOT NULL
);

-- What the suggested messages learn from (backend/learn.js, Dec 17, 2026).
-- sent_words: what a teammate pasted when marking a message sent, one row per contact and day, tied to that sent mark
-- and removed with it. The words are encrypted (sealed); only their length, who gave them and when stay readable.
CREATE TABLE IF NOT EXISTS sent_words (
  zid TEXT NOT NULL,
  day TEXT NOT NULL,
  channel TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  len INTEGER NOT NULL,
  sealed TEXT NOT NULL,
  PRIMARY KEY (zid, day)
);
CREATE INDEX IF NOT EXISTS sent_words_at ON sent_words (at);
-- learn_switch: a learned rule, one person's notes or everything ("all") switched off; learn_log: every switch.
CREATE TABLE IF NOT EXISTS learn_switch (
  key TEXT PRIMARY KEY,
  off INTEGER NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learn_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  what TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);

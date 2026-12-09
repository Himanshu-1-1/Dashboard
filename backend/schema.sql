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

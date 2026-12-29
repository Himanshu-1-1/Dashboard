-- The free demo's own database (Cloudflare D1, "dash-free-demo"). Safe to run on every deploy. Nothing of the team's
-- dashboard is in it, and the free demo's backend holds no key to the team's database or data.
-- visitors: one row per person who asked for a demo, with what they set up in it. `how` is their steps in one line, for
-- the team's list; `setup` is everything the page needs to open it again; `logo` is a PNG their own browser drew. `zoho`
-- is the contact somebody on the team made of them, written by the team's own backend (backend/freedemo.js).
CREATE TABLE IF NOT EXISTS visitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  first_at TEXT NOT NULL,
  asked_at TEXT NOT NULL,
  asks INTEGER NOT NULL DEFAULT 1,
  opened_at TEXT,
  seen_at TEXT,
  visits INTEGER NOT NULL DEFAULT 0,
  secs INTEGER NOT NULL DEFAULT 0,
  changes INTEGER NOT NULL DEFAULT 0,
  books INTEGER NOT NULL DEFAULT 0,
  firm TEXT,
  site TEXT,
  how TEXT,
  typed TEXT,
  setup TEXT,
  logo TEXT,
  zoho TEXT,
  zoho_by TEXT
);
CREATE INDEX IF NOT EXISTS visitors_asked ON visitors (asked_at);
-- passes: one row per email sent, holding only keyed hashes of the link and the password in it. The newest three of a
-- person work; a link stops after 30 days, a password when it is no longer among the newest three.
CREATE TABLE IF NOT EXISTS passes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor INTEGER NOT NULL,
  link TEXT NOT NULL UNIQUE,
  pass TEXT NOT NULL,
  at TEXT NOT NULL,
  link_until INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS passes_visitor ON passes (visitor);
-- sessions: a signed-in device, by the hash of its token.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  visitor INTEGER NOT NULL,
  at TEXT NOT NULL,
  until INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_visitor ON sessions (visitor);
-- counts: how often something was done lately, so nobody can use the demo to send mail at other people or guess a
-- password. A network is counted under a keyed hash that changes every day, never under its address.
CREATE TABLE IF NOT EXISTS counts (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  until INTEGER NOT NULL
);

-- Flight Simulator Tajikistan 4.00 database (SQLite). Times are milliseconds since 1970, "day" is days since 1970 in the server's time zone.
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,   -- the permanent player number: FST-00000001
  username      TEXT NOT NULL,
  username_key  TEXT UNIQUE,                         -- lower case; NULL after deletion
  google_sub    TEXT UNIQUE,                         -- Google's permanent id of the person
  email         TEXT,                                -- only ever from a verified Google token
  pass_salt     TEXT,
  pass_hash     TEXT,                                -- scrypt; no password is stored
  recovery_hash TEXT,
  role          TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player','admin','super')),
  perms         TEXT NOT NULL DEFAULT '[]',
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','merged','deleted')),
  status_reason TEXT,
  country       TEXT,
  avatar        TEXT,                                -- small data: image
  company_id    INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  platform      TEXT,
  created       INTEGER NOT NULL,
  last_login    INTEGER NOT NULL,
  last_seen     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'game' CHECK (kind IN ('game','admin')),
  verified_at INTEGER,                               -- admin: when Google last confirmed the person
  created     INTEGER NOT NULL,
  last_used   INTEGER NOT NULL,
  expires     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);

CREATE TABLE IF NOT EXISTS saves (
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot       TEXT NOT NULL DEFAULT 'main',           -- 'main', 'previous', 'guest-backup'
  data       TEXT NOT NULL,
  version    INTEGER NOT NULL,                       -- grows by one on every upload: detects two devices overwriting each other
  updated    INTEGER NOT NULL,
  PRIMARY KEY (account_id, slot)
);

CREATE TABLE IF NOT EXISTS wallets (                  -- the server's own copy of money and property
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,
  imported   INTEGER NOT NULL DEFAULT 0,             -- 1: started from progress made on a device before the account
  seq        INTEGER NOT NULL DEFAULT 0,             -- last transaction number accepted from the game
  updated    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friends (
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  other_id   INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  state      TEXT NOT NULL CHECK (state IN ('friend','request')),  -- request: other_id asked account_id
  PRIMARY KEY (account_id, other_id)
);
CREATE TABLE IF NOT EXISTS blocks (
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  other_id   INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (account_id, other_id)
);

CREATE TABLE IF NOT EXISTS reports (                  -- player reports and feedback
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('player','feedback')),
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  target_id  INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  text       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
  code   TEXT NOT NULL,
  invite TEXT NOT NULL UNIQUE,
  owner  INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS routes (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL, to_id TEXT NOT NULL,
  by_id   INTEGER NOT NULL,
  PRIMARY KEY (company_id, from_id, to_id)
);

CREATE TABLE IF NOT EXISTS flights (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  from_id TEXT NOT NULL, to_id TEXT NOT NULL,
  aircraft TEXT,
  minutes REAL NOT NULL, km REAL NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,               -- 1: the server saw the positions of this flight
  platform TEXT,
  at INTEGER NOT NULL, day INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS flights_day ON flights(day);
CREATE INDEX IF NOT EXISTS flights_account ON flights(account_id);

CREATE TABLE IF NOT EXISTS activity (                 -- one row per player per day they played
  day INTEGER NOT NULL, account_id INTEGER NOT NULL, platform TEXT,
  PRIMARY KEY (day, account_id)
);
CREATE TABLE IF NOT EXISTS play_sessions (            -- one row per game connection
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL, platform TEXT,
  started INTEGER NOT NULL, ended INTEGER, day INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (                   -- activity feed
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL, account_id INTEGER, detail TEXT
);
CREATE TABLE IF NOT EXISTS audit (                    -- every administrative action
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, admin_id INTEGER NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT, ip TEXT
);
CREATE TABLE IF NOT EXISTS news (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('news','update','maintenance','event')),
  title TEXT NOT NULL, body TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, by_id INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS errors (                   -- crash and error reports, grouped
  fingerprint TEXT NOT NULL, version TEXT NOT NULL, platform TEXT NOT NULL,
  category TEXT NOT NULL, message TEXT NOT NULL, detail TEXT, severity TEXT NOT NULL,
  count INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL,
  PRIMARY KEY (fingerprint, version, platform)
);

CREATE TABLE IF NOT EXISTS catalog (                  -- what administrators add or change in the game
  kind      TEXT NOT NULL CHECK (kind IN ('aircraft','airline','airport','mission','pack')),
  id        TEXT NOT NULL,
  data      TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  updated   INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
);

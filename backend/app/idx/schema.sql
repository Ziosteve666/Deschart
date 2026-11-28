-- Initial schema for a new, private DESCHART IDX SQLite database.
PRAGMA application_id=0x44494458;
PRAGMA user_version=1;
CREATE TABLE IF NOT EXISTS dataset (
    id INTEGER PRIMARY KEY CHECK(id=1), identity TEXT NOT NULL, active INTEGER REFERENCES imports(id)
);
CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, revision TEXT NOT NULL,
    calendar TEXT, attempted TEXT NOT NULL, signature TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('staging','published'))
);
CREATE TABLE IF NOT EXISTS months (
    id TEXT PRIMARY KEY, candles TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS histories (
    id TEXT PRIMARY KEY, basis TEXT NOT NULL, blocks TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS coverage (
    import_id INTEGER NOT NULL REFERENCES imports(id), ticker TEXT NOT NULL,
    history TEXT REFERENCES histories(id), last_session TEXT, bars INTEGER NOT NULL,
    rejected INTEGER NOT NULL, reason TEXT, provider_revision TEXT, published_at TEXT, acquired_at TEXT,
    PRIMARY KEY(import_id,ticker)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS scans (
    id INTEGER PRIMARY KEY, import_id INTEGER NOT NULL REFERENCES imports(id),
    expected TEXT NOT NULL, period INTEGER NOT NULL, status TEXT NOT NULL,
    total INTEGER NOT NULL, processed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(import_id,expected,period)
);
CREATE TABLE IF NOT EXISTS results (
    scan_id INTEGER NOT NULL REFERENCES scans(id), ticker TEXT NOT NULL,
    freshness TEXT NOT NULL, ma20 REAL, ma50 REAL, rsi REAL, k REAL, d REAL,
    PRIMARY KEY(scan_id,ticker)
) WITHOUT ROWID;

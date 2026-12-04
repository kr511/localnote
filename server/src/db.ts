import Database from 'better-sqlite3';

export type DB = Database.Database;

/**
 * Forward-only migrations, tracked via PRAGMA user_version.
 * Never edit an existing entry, always append a new one.
 * (Kopfsache starts with its own database file, so v1 is a fresh schema, not LocalNote's.)
 */
const migrations: string[] = [
  // v1: Kopfsache
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Responses from Wikipedia, Wikidata, iTunes, Open Trivia DB. Old entries are kept as offline fallback.
  CREATE TABLE http_cache (
    key        TEXT PRIMARY KEY,
    body       TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );

  -- Articles the user opened, saved or finished reading.
  CREATE TABLE articles (
    title       TEXT PRIMARY KEY,
    description TEXT,
    thumbnail   TEXT,
    saved       INTEGER NOT NULL DEFAULT 0,
    read_at     TEXT,
    opened_at   TEXT NOT NULL
  );
  CREATE INDEX idx_articles_opened ON articles(opened_at);

  CREATE TABLE quiz_answers (
    id          INTEGER PRIMARY KEY,
    question_id TEXT NOT NULL,
    category    TEXT NOT NULL,
    question    TEXT NOT NULL,             -- full question as JSON, for "Fehler wiederholen"
    chosen      INTEGER NOT NULL,
    correct     INTEGER NOT NULL,
    answered_at TEXT NOT NULL
  );
  CREATE INDEX idx_quiz_answers_q ON quiz_answers(question_id, id);
  CREATE INDEX idx_quiz_answers_time ON quiz_answers(answered_at);

  CREATE TABLE podcasts (
    id           INTEGER PRIMARY KEY,
    feed_url     TEXT NOT NULL UNIQUE,
    title        TEXT NOT NULL,
    author       TEXT,
    description  TEXT,
    image        TEXT,
    link         TEXT,
    subscribed   INTEGER NOT NULL DEFAULT 0,
    subscribed_at TEXT,
    refreshed_at TEXT
  );

  CREATE TABLE episodes (
    id             INTEGER PRIMARY KEY,
    podcast_id     INTEGER NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
    guid           TEXT NOT NULL,
    title          TEXT NOT NULL,
    description    TEXT,
    audio_url      TEXT NOT NULL,
    image          TEXT,
    published_at   TEXT,
    duration       INTEGER,                -- seconds, from the feed
    position       REAL NOT NULL DEFAULT 0,
    played         INTEGER NOT NULL DEFAULT 0,
    last_played_at TEXT,
    UNIQUE (podcast_id, guid)
  );
  CREATE INDEX idx_episodes_podcast ON episodes(podcast_id, published_at);
  CREATE INDEX idx_episodes_played ON episodes(last_played_at);

  -- One row per local day and kind, for streak and statistics.
  CREATE TABLE activity (
    day    TEXT NOT NULL,                  -- 'YYYY-MM-DD', local time
    kind   TEXT NOT NULL,                  -- quiz | read | listen
    amount REAL NOT NULL DEFAULT 0,        -- answers | articles | seconds
    PRIMARY KEY (day, kind)
  );
  `,
];

export function migrate(db: DB): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

export function openDb(file: string): DB {
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // SQLite's LOWER()/LIKE only fold ASCII; this handles Ä/Ö/Ü etc.
  db.function('ulower', { deterministic: true }, (v: unknown) =>
    typeof v === 'string' ? v.toLocaleLowerCase('de') : v,
  );
  migrate(db);
  return db;
}

export function getSetting(db: DB, key: string): string | undefined {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
}

export function setSetting(db: DB, key: string, value: string | null) {
  if (value === null) db.prepare('DELETE FROM settings WHERE key = ?').run(key);
  else
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
      key,
      value,
    );
}

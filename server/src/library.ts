import type { DB } from './db.js';
import { addActivity } from './activity.js';

export interface LibraryItem {
  title: string;
  description?: string;
  thumbnail?: string;
  saved: boolean;
  readAt: string | null;
  openedAt: string;
}

interface Row {
  title: string;
  description: string | null;
  thumbnail: string | null;
  saved: number;
  read_at: string | null;
  opened_at: string;
}

const toItem = (r: Row): LibraryItem => ({
  title: r.title,
  description: r.description ?? undefined,
  thumbnail: r.thumbnail ?? undefined,
  saved: !!r.saved,
  readAt: r.read_at,
  openedAt: r.opened_at,
});

export function getLibraryItem(db: DB, title: string): LibraryItem | undefined {
  const row = db.prepare('SELECT * FROM articles WHERE title = ?').get(title) as Row | undefined;
  return row && toItem(row);
}

/** Remembers that an article was opened (for "Zuletzt gelesen"). */
export function touchArticle(
  db: DB,
  a: { title: string; description?: string; thumbnail?: string },
  now = new Date(),
): LibraryItem {
  db.prepare(
    `INSERT INTO articles (title, description, thumbnail, opened_at) VALUES (@title, @description, @thumbnail, @now)
     ON CONFLICT(title) DO UPDATE SET opened_at = excluded.opened_at,
       description = COALESCE(excluded.description, description), thumbnail = COALESCE(excluded.thumbnail, thumbnail)`,
  ).run({ title: a.title, description: a.description ?? null, thumbnail: a.thumbnail ?? null, now: now.toISOString() });
  return getLibraryItem(db, a.title)!;
}

export function updateLibrary(
  db: DB,
  title: string,
  patch: { saved?: boolean; read?: boolean; description?: string; thumbnail?: string },
  now = new Date(),
): LibraryItem {
  return db.transaction(() => {
    const before = getLibraryItem(db, title) ?? touchArticle(db, { title, ...patch }, now);
    if (patch.saved !== undefined) db.prepare('UPDATE articles SET saved = ? WHERE title = ?').run(patch.saved ? 1 : 0, title);
    if (patch.read === true && !before.readAt) {
      db.prepare('UPDATE articles SET read_at = ? WHERE title = ?').run(now.toISOString(), title);
      addActivity(db, 'read', 1, now);
    }
    if (patch.read === false) db.prepare('UPDATE articles SET read_at = NULL WHERE title = ?').run(title);
    return getLibraryItem(db, title)!;
  })();
}

export function listLibrary(db: DB) {
  const saved = (db.prepare('SELECT * FROM articles WHERE saved = 1 ORDER BY opened_at DESC').all() as Row[]).map(toItem);
  const history = (db.prepare('SELECT * FROM articles ORDER BY opened_at DESC LIMIT 30').all() as Row[]).map(toItem);
  return { saved, history };
}

export function readTitles(db: DB): Set<string> {
  return new Set((db.prepare('SELECT title FROM articles WHERE read_at IS NOT NULL').all() as { title: string }[]).map((r) => r.title));
}

export function savedTitles(db: DB): Set<string> {
  return new Set((db.prepare('SELECT title FROM articles WHERE saved = 1').all() as { title: string }[]).map((r) => r.title));
}

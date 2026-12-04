import type { DB } from './db.js';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

interface CacheRow {
  body: string;
  fetched_at: string;
}

export function readCache<T>(db: DB, key: string): { value: T; fetchedAt: Date } | undefined {
  const row = db.prepare('SELECT body, fetched_at FROM http_cache WHERE key = ?').get(key) as CacheRow | undefined;
  if (!row) return undefined;
  try {
    return { value: JSON.parse(row.body) as T, fetchedAt: new Date(row.fetched_at) };
  } catch {
    return undefined;
  }
}

export function writeCache(db: DB, key: string, value: unknown, now = new Date()) {
  db.prepare(
    `INSERT INTO http_cache (key, body, fetched_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
  ).run(key, JSON.stringify(value), now.toISOString());
}

// Concurrent requests for the same key share one upstream call.
const inflight = new WeakMap<DB, Map<string, Promise<unknown>>>();

/**
 * Returns the cached value if it is younger than `ttlMs`, otherwise loads it.
 * If loading fails and an older copy exists, the old copy is returned (offline fallback).
 */
export async function cached<T>(
  db: DB,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  opts: { force?: boolean } = {},
): Promise<T> {
  const hit = readCache<T>(db, key);
  if (hit && !opts.force && Date.now() - hit.fetchedAt.getTime() < ttlMs) return hit.value;

  let byKey = inflight.get(db);
  if (!byKey) inflight.set(db, (byKey = new Map()));
  const running = byKey.get(key);
  if (running) return running as Promise<T>;

  const p = (async () => {
    try {
      const value = await load();
      writeCache(db, key, value);
      return value;
    } catch (e) {
      if (hit) return hit.value;
      throw e;
    } finally {
      byKey.delete(key);
    }
  })();
  byKey.set(key, p);
  return p;
}

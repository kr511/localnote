import type { DB } from './db.js';
import { addDays, localDay } from './util.js';

export type ActivityKind = 'quiz' | 'read' | 'listen';

const LISTEN_MIN_SECONDS = 60;

export function addActivity(db: DB, kind: ActivityKind, amount: number, now = new Date()) {
  if (!(amount > 0)) return;
  db.prepare(
    `INSERT INTO activity (day, kind, amount) VALUES (?, ?, ?)
     ON CONFLICT(day, kind) DO UPDATE SET amount = amount + excluded.amount`,
  ).run(localDay(now), kind, amount);
}

/** A day counts once you answered, read or listened for at least a minute. */
const ACTIVE_DAYS = `SELECT DISTINCT day FROM activity WHERE (kind = 'listen' AND amount >= ${LISTEN_MIN_SECONDS}) OR (kind <> 'listen' AND amount > 0)`;

/** Consecutive active days, ending today (or yesterday if today is still empty). */
export function streak(db: DB, now = new Date()): number {
  const days = new Set((db.prepare(ACTIVE_DAYS).all() as { day: string }[]).map((r) => r.day));
  let cursor = days.has(localDay(now)) ? now : addDays(now, -1);
  let n = 0;
  while (days.has(localDay(cursor))) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export interface DayActivity {
  day: string;
  quiz: number;
  read: number;
  listenMinutes: number;
}

/** The last `count` days (oldest first), including empty days. */
export function recentDays(db: DB, count: number, now = new Date()): DayActivity[] {
  const from = localDay(addDays(now, -(count - 1)));
  const rows = db.prepare('SELECT day, kind, amount FROM activity WHERE day >= ?').all(from) as {
    day: string;
    kind: ActivityKind;
    amount: number;
  }[];
  const out: DayActivity[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const day = localDay(addDays(now, -i));
    const of = (k: ActivityKind) => rows.find((r) => r.day === day && r.kind === k)?.amount ?? 0;
    out.push({ day, quiz: of('quiz'), read: of('read'), listenMinutes: Math.floor(of('listen') / 60) });
  }
  return out;
}

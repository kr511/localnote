import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { cached, DAY } from '../cache.js';
import { fetchJson } from '../fetch.js';
import { pick, shortHash } from '../util.js';
import { collect, makeQuestion, type Question } from './types.js';
import { toSummary } from '../wiki.js';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export interface DayEvent {
  month: number;
  day: number;
  year: number;
  text: string;
  article?: string;
}

/** "Was geschah am ..." events of one calendar day from German Wikipedia. */
export function loadDayEvents(db: DB, src: Sources, month: number, day: number): Promise<DayEvent[]> {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return cached(db, `wiki:onthisday:${mm}-${dd}`, 30 * DAY, async () => {
    const data = await fetchJson<{ events?: { text?: string; year?: number; pages?: object[] }[] }>(
      `${src.wikipedia}/api/rest_v1/feed/onthisday/events/${mm}/${dd}`,
    );
    return (data.events ?? [])
      .filter((e) => typeof e.text === 'string' && Number.isInteger(e.year))
      .map((e) => ({
        month,
        day,
        year: e.year!,
        text: e.text!.trim(),
        article: e.pages?.map((p) => toSummary(p)).find((s) => s)?.title,
      }));
  });
}

/** Today plus two random days, so the questions change. */
export function quizDays(now = new Date()): { month: number; day: number }[] {
  const days = [{ month: now.getMonth() + 1, day: now.getDate() }];
  for (let i = 0; i < 2; i++) {
    const d = new Date(2024, 0, 1 + Math.floor(Math.random() * 366)); // leap year: includes 29 Feb
    days.push({ month: d.getMonth() + 1, day: d.getDate() });
  }
  return days;
}

export function yearOptions(year: number, maxYear: number): string[] {
  const spread = year >= 1900 ? 25 : year >= 1700 ? 60 : 150;
  const set = new Set<number>([year]);
  for (let i = 0; i < 200 && set.size < 4; i++) {
    const off = (1 + Math.floor(Math.random() * spread)) * (Math.random() < 0.5 ? -1 : 1);
    const y = year + off;
    if (y > 0 && y <= maxYear) set.add(y);
  }
  return [...set].map(String);
}

export function historyQuestions(events: DayEvent[], n: number, exclude: Set<string>, now = new Date()): Question[] {
  const maxYear = now.getFullYear();
  // The text must not give the year away; very old events are too hard to place.
  const usable = events.filter((e) => e.year >= 1000 && e.year <= maxYear && !e.text.includes(String(e.year)) && e.text.length >= 20);
  if (!usable.length) return [];
  return collect(n, exclude, () => {
    const e = pick(usable);
    const years = yearOptions(e.year, maxYear);
    return makeQuestion(
      {
        id: `otd:${e.month}-${e.day}:${e.year}:${shortHash(e.text)}`,
        category: 'geschichte',
        prompt: 'In welchem Jahr war das?',
        context: `${e.day}. ${MONTHS[e.month - 1]}: ${e.text}`,
        explanation: `Das war am ${e.day}. ${MONTHS[e.month - 1]} ${e.year}.`,
        learnMore: e.article,
        lang: 'de',
      },
      String(e.year),
      years.filter((y) => y !== String(e.year)),
      { sort: (a, b) => Number(a) - Number(b) },
    );
  });
}

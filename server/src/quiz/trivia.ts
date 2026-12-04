import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { cached, HOUR, readCache } from '../cache.js';
import { fetchJson, withQuery } from '../fetch.js';
import { HttpError } from '../http.js';
import { sample, shortHash } from '../util.js';
import { makeQuestion, type Question } from './types.js';

export interface TriviaItem {
  category: string;
  difficulty: string;
  question: string;
  correct: string;
  incorrect: string[];
}

interface OpenTdbResponse {
  response_code: number;
  results?: {
    category: string;
    difficulty: string;
    question: string;
    correct_answer: string;
    incorrect_answers: string[];
  }[];
}

const POOL_KEY = 'opentdb:pool';
const MAX_POOL = 1500;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** A growing pool of English questions. Open Trivia DB allows one request per 5 s, so we fetch 50 at a time. */
export function loadTrivia(db: DB, src: Sources): Promise<TriviaItem[]> {
  return cached(db, POOL_KEY, 12 * HOUR, async () => {
    const data = await fetchJson<OpenTdbResponse>(
      withQuery(`${src.opentdb}/api.php`, { amount: 50, type: 'multiple', encode: 'url3986' }),
    );
    if (data.response_code !== 0 || !data.results?.length) {
      throw new HttpError(502, 'Open Trivia DB hat gerade keine Fragen geliefert (evtl. zu viele Anfragen). Gleich nochmal.', 'upstream_error');
    }
    const fresh = data.results.map((r) => ({
      category: decode(r.category),
      difficulty: decode(r.difficulty),
      question: decode(r.question),
      correct: decode(r.correct_answer),
      incorrect: r.incorrect_answers.map(decode),
    }));
    const old = readCache<TriviaItem[]>(db, POOL_KEY)?.value ?? [];
    const seen = new Set(fresh.map((q) => q.question));
    return [...fresh, ...old.filter((q) => !seen.has(q.question))].slice(0, MAX_POOL);
  });
}

const DIFFICULTY: Record<string, string> = { easy: 'leicht', medium: 'mittel', hard: 'schwer' };

export function triviaQuestions(items: TriviaItem[], n: number, exclude: Set<string>): Question[] {
  const out: Question[] = [];
  for (const t of sample(items, items.length)) {
    if (out.length >= n) break;
    const id = `otdb:${shortHash(t.question)}`;
    if (exclude.has(id)) continue;
    const q = makeQuestion(
      {
        id,
        category: 'trivia',
        prompt: t.question,
        context: `${t.category} · ${DIFFICULTY[t.difficulty] ?? t.difficulty}`,
        lang: 'en',
      },
      t.correct,
      t.incorrect,
    );
    if (q) out.push(q);
  }
  return out;
}

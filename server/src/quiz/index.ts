import type { DB } from '../db.js';
import { getSetting } from '../db.js';
import type { Sources } from '../sources.js';
import { HttpError } from '../http.js';
import { addActivity } from '../activity.js';
import { topicSummaries } from '../wiki.js';
import { TOPICS } from '../topics.js';
import { addDays, shuffle } from '../util.js';
import { CATEGORY_IDS, isCategoryId, QUIZ_CATEGORIES, type CategoryId, type Question } from './types.js';
import { countryQuestions, elementQuestions, loadCountries, loadElements, loadWorks, workQuestions, type WorkKind } from './wikidata.js';
import { historyQuestions, loadDayEvents, quizDays } from './history.js';
import { termQuestions } from './terms.js';
import { loadTrivia, triviaQuestions } from './trivia.js';

/** Loads what a category needs and keeps whatever part of it is reachable. */
async function settled<T>(loaders: (() => Promise<T>)[]): Promise<T[]> {
  const results = await Promise.allSettled(loaders.map((l) => l()));
  const ok: T[] = [];
  for (const r of results) if (r.status === 'fulfilled') ok.push(r.value);
  if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
  return ok;
}

async function works(db: DB, src: Sources, kinds: WorkKind[]) {
  return settled(kinds.map((kind) => async () => ({ kind, works: await loadWorks(db, src, kind) })));
}

export async function questionsFor(
  db: DB,
  src: Sources,
  category: CategoryId,
  n: number,
  exclude: Set<string>,
): Promise<Question[]> {
  switch (category) {
    case 'laender':
      return countryQuestions(await loadCountries(db, src), n, exclude);
    case 'literatur':
      return workQuestions(await works(db, src, ['literatur']), 'literatur', n, exclude);
    case 'kunst':
      return workQuestions(await works(db, src, ['gemaelde', 'musik']), 'kunst', n, exclude);
    case 'wissenschaft':
      return elementQuestions(await loadElements(db, src), n, exclude);
    case 'geschichte': {
      const days = await settled(quizDays().map((d) => () => loadDayEvents(db, src, d.month, d.day)));
      return historyQuestions(days.flat(), n, exclude);
    }
    case 'begriffe': {
      const pools = await settled(TOPICS.map((t) => async () => ({ topic: t.id, articles: await topicSummaries(db, src, t.id) })));
      return termQuestions(pools, n, exclude);
    }
    case 'trivia':
      return triviaQuestions(await loadTrivia(db, src), n, exclude);
  }
}

/** Question ids answered correctly in the last week: skipped so the quiz doesn't repeat itself. */
function recentlyKnown(db: DB, now = new Date()): Set<string> {
  const since = addDays(now, -7).toISOString();
  return new Set(
    (
      db.prepare('SELECT DISTINCT question_id FROM quiz_answers WHERE correct = 1 AND answered_at >= ?').all(since) as {
        question_id: string;
      }[]
    ).map((r) => r.question_id),
  );
}

export function englishTriviaInMix(db: DB): boolean {
  return getSetting(db, 'english_trivia') === '1';
}

export async function buildQuiz(db: DB, src: Sources, category: CategoryId | 'mixed', count: number): Promise<Question[]> {
  const exclude = recentlyKnown(db);
  const categories =
    category === 'mixed' ? CATEGORY_IDS.filter((c) => c !== 'trivia' || englishTriviaInMix(db)) : [category];
  const per = category === 'mixed' ? Math.ceil(count / categories.length) + 1 : count;

  const run = async (ex: Set<string>) => {
    const results = await Promise.allSettled(categories.map((c) => questionsFor(db, src, c, per, ex)));
    const lists = results.map((r) => (r.status === 'fulfilled' ? shuffle(r.value) : []));
    const errors = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason);
    // round-robin so a mixed quiz really is mixed
    const out: Question[] = [];
    for (let i = 0; out.length < count && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && out.length < count) out.push(l[i]);
    }
    return { questions: category === 'mixed' ? shuffle(out) : out, errors };
  };

  let { questions, errors } = await run(exclude);
  // Everything known already? Then repeats are fine.
  if (questions.length < count && exclude.size) ({ questions, errors } = await run(new Set()));
  if (!questions.length) {
    if (errors[0] instanceof HttpError) throw errors[0];
    throw new HttpError(503, 'Gerade konnten keine Fragen geladen werden. Bist du online?', 'offline');
  }
  return questions;
}

// ---------------------------------------------------------------- answers, mistakes, stats

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const optStr = (v: unknown, max: number) => v === undefined || str(v, max);

/** Validates a question the client sends back with its answer. */
export function parseQuestion(v: unknown): Question {
  const q = v as Partial<Question> | null;
  const bad = (what: string) => new HttpError(400, `Ungültige Frage: ${what}`);
  if (!q || typeof q !== 'object') throw bad('fehlt');
  if (!str(q.id, 300)) throw bad('id');
  if (!isCategoryId(q.category)) throw bad('category');
  if (!str(q.prompt, 2000)) throw bad('prompt');
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6 || !q.options.every((o) => str(o, 500)))
    throw bad('options');
  if (!Number.isInteger(q.answer) || q.answer! < 0 || q.answer! >= q.options.length) throw bad('answer');
  if (!optStr(q.context, 3000) || !optStr(q.explanation, 2000) || !optStr(q.learnMore, 300)) throw bad('Text');
  if (q.lang !== 'de' && q.lang !== 'en') throw bad('lang');
  return {
    id: q.id,
    category: q.category,
    prompt: q.prompt,
    context: q.context,
    options: q.options,
    answer: q.answer!,
    explanation: q.explanation,
    learnMore: q.learnMore,
    lang: q.lang,
  };
}

const OPEN_MISTAKES = `
  SELECT qa.question FROM quiz_answers qa
  JOIN (SELECT question_id, MAX(id) AS last FROM quiz_answers GROUP BY question_id) l ON l.last = qa.id
  WHERE qa.correct = 0
  ORDER BY qa.id DESC`;

export function countMistakes(db: DB): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM (${OPEN_MISTAKES})`).get() as { n: number }).n;
}

/** Questions whose latest answer was wrong. Answering one correctly removes it. */
export function getMistakes(db: DB, limit = 20): Question[] {
  const rows = db.prepare(`${OPEN_MISTAKES} LIMIT ?`).all(limit) as { question: string }[];
  return rows.map((r) => {
    const q = JSON.parse(r.question) as Question;
    const correct = q.options[q.answer];
    const options = q.category === 'geschichte' ? q.options : shuffle(q.options);
    return { ...q, options, answer: options.indexOf(correct) };
  });
}

export function recordAnswer(db: DB, question: Question, chosen: number, now = new Date()) {
  if (!Number.isInteger(chosen) || chosen < 0 || chosen >= question.options.length) {
    throw new HttpError(400, 'chosen muss ein gültiger Index sein');
  }
  const correct = chosen === question.answer;
  db.transaction(() => {
    db.prepare(
      'INSERT INTO quiz_answers (question_id, category, question, chosen, correct, answered_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(question.id, question.category, JSON.stringify(question), chosen, correct ? 1 : 0, now.toISOString());
    addActivity(db, 'quiz', 1, now);
  })();
  return { correct, openMistakes: countMistakes(db) };
}

export function quizStats(db: DB) {
  const rows = db
    .prepare('SELECT category, COUNT(*) AS answered, SUM(correct) AS correct FROM quiz_answers GROUP BY category')
    .all() as { category: CategoryId; answered: number; correct: number }[];
  return QUIZ_CATEGORIES.map((c) => {
    const r = rows.find((x) => x.category === c.id);
    return { category: c.id, name: c.name, answered: r?.answered ?? 0, correct: r?.correct ?? 0 };
  });
}

import { Router } from 'express';
import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { h, HttpError } from '../http.js';
import { isCategoryId, QUIZ_CATEGORIES } from '../quiz/types.js';
import { buildQuiz, countMistakes, englishTriviaInMix, getMistakes, parseQuestion, quizStats, recordAnswer } from '../quiz/index.js';

export function quizRouter(db: DB, src: Sources): Router {
  const r = Router();

  r.get(
    '/quiz/categories',
    h((_req, res) => {
      const stats = quizStats(db);
      res.json({
        categories: QUIZ_CATEGORIES.map((c) => {
          const s = stats.find((x) => x.category === c.id)!;
          return { ...c, answered: s.answered, correct: s.correct };
        }),
        mistakes: countMistakes(db),
        englishTriviaInMix: englishTriviaInMix(db),
      });
    }),
  );

  r.get(
    '/quiz',
    h(async (req, res) => {
      const category = typeof req.query.category === 'string' ? req.query.category : 'mixed';
      if (category !== 'mixed' && !isCategoryId(category)) throw new HttpError(400, 'Unbekannte Kategorie');
      const count = req.query.count === undefined ? 10 : Number(req.query.count);
      if (!Number.isInteger(count) || count < 1 || count > 30) throw new HttpError(400, 'count muss 1 bis 30 sein');
      res.json({ questions: await buildQuiz(db, src, category, count) });
    }),
  );

  r.get('/quiz/mistakes', h((_req, res) => res.json({ questions: getMistakes(db) })));

  r.post(
    '/quiz/answer',
    h((req, res) => {
      const question = parseQuestion(req.body?.question);
      res.json(recordAnswer(db, question, Number(req.body?.chosen)));
    }),
  );

  return r;
}

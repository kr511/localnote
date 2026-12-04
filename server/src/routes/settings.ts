import { Router } from 'express';
import type { DB } from '../db.js';
import { setSetting } from '../db.js';
import { h, HttpError } from '../http.js';
import { englishTriviaInMix } from '../quiz/index.js';
import { recentDays, streak } from '../activity.js';
import { quizStats } from '../quiz/index.js';

export function settingsRouter(db: DB): Router {
  const r = Router();

  const view = () => ({
    englishTrivia: englishTriviaInMix(db),
    cacheEntries: (db.prepare('SELECT COUNT(*) AS n FROM http_cache').get() as { n: number }).n,
  });

  r.get('/settings', h((_req, res) => res.json(view())));

  r.put(
    '/settings',
    h((req, res) => {
      const { englishTrivia } = req.body ?? {};
      if (englishTrivia !== undefined) {
        if (typeof englishTrivia !== 'boolean') throw new HttpError(400, 'englishTrivia muss true/false sein');
        setSetting(db, 'english_trivia', englishTrivia ? '1' : null);
      }
      res.json(view());
    }),
  );

  /** Drops downloaded content (articles, quiz data, search results). Progress stays. */
  r.delete(
    '/cache',
    h((_req, res) => {
      db.prepare('DELETE FROM http_cache').run();
      res.json(view());
    }),
  );

  r.get(
    '/stats',
    h((_req, res) => {
      const days = recentDays(db, 14);
      const totals = db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM quiz_answers) AS answered,
             (SELECT COUNT(*) FROM quiz_answers WHERE correct = 1) AS correct,
             (SELECT COUNT(*) FROM articles WHERE read_at IS NOT NULL) AS articlesRead,
             (SELECT COALESCE(SUM(amount), 0) FROM activity WHERE kind = 'listen') AS listenSeconds`,
        )
        .get() as { answered: number; correct: number; articlesRead: number; listenSeconds: number };
      res.json({
        streak: streak(db),
        today: days[days.length - 1],
        days,
        totals: {
          answered: totals.answered,
          correct: totals.correct,
          articlesRead: totals.articlesRead,
          listenMinutes: Math.floor(totals.listenSeconds / 60),
        },
        quiz: quizStats(db),
      });
    }),
  );

  return r;
}

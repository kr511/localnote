import express from 'express';
import type { DB } from './db.js';
import { errorHandler } from './http.js';
import { DEFAULT_SOURCES, type Sources } from './sources.js';
import { readRouter } from './routes/read.js';
import { quizRouter } from './routes/quiz.js';
import { podcastsRouter } from './routes/podcasts.js';
import { settingsRouter } from './routes/settings.js';

export function createApp(db: DB, sources: Partial<Sources> = {}) {
  const src: Sources = { ...DEFAULT_SOURCES, ...sources };
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use(readRouter(db, src));
  api.use(quizRouter(db, src));
  api.use(podcastsRouter(db, src));
  api.use(settingsRouter(db));
  api.use((_req, res) => {
    res.status(404).json({ error: 'Unbekannter Endpunkt' });
  });

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}

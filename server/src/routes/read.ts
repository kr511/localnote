import { Router } from 'express';
import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { h, HttpError, notFound, requireString } from '../http.js';
import { cached, HOUR } from '../cache.js';
import { getArticle, getFeatured, randomTitle, searchWiki, topicSummaries } from '../wiki.js';
import { getTopic, TOPICS } from '../topics.js';
import { listLibrary, readTitles, savedTitles, touchArticle, updateLibrary } from '../library.js';
import { pick } from '../util.js';

export function readRouter(db: DB, src: Sources): Router {
  const r = Router();

  r.get(
    '/wiki/featured',
    h(async (_req, res) => {
      res.json(await getFeatured(db, src, new Date()));
    }),
  );

  r.get(
    '/wiki/article',
    h(async (req, res) => {
      const title = requireString(req.query.title, 'title', 300);
      const article = await getArticle(db, src, title);
      const state = touchArticle(db, { title: article.title, description: article.description, thumbnail: article.thumbnail });
      res.json({ ...article, saved: state.saved, readAt: state.readAt });
    }),
  );

  r.get(
    '/wiki/search',
    h(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.json([]);
        return;
      }
      if (q.length > 200) throw new HttpError(400, 'Suchbegriff ist zu lang');
      res.json(await cached(db, `wiki:search:${q.toLocaleLowerCase('de')}`, HOUR, () => searchWiki(src, q)));
    }),
  );

  /** Random article: from a topic (unread first) or from all of Wikipedia. */
  r.get(
    '/wiki/random',
    h(async (req, res) => {
      const topicId = typeof req.query.topic === 'string' ? req.query.topic : '';
      if (topicId) {
        const topic = getTopic(topicId);
        if (!topic) throw notFound('Thema');
        const read = readTitles(db);
        const unread = topic.titles.filter((t) => !read.has(t));
        res.json({ title: pick(unread.length ? unread : topic.titles) });
        return;
      }
      res.json({ title: await randomTitle(src) });
    }),
  );

  r.get(
    '/topics',
    h((_req, res) => {
      const read = readTitles(db);
      res.json(
        TOPICS.map((t) => ({
          id: t.id,
          name: t.name,
          tagline: t.tagline,
          count: t.titles.length,
          read: t.titles.filter((x) => read.has(x)).length,
        })),
      );
    }),
  );

  r.get(
    '/topics/:id',
    h(async (req, res) => {
      const topic = getTopic(String(req.params.id));
      if (!topic) throw notFound('Thema');
      const articles = await topicSummaries(db, src, topic.id);
      const read = readTitles(db);
      const saved = savedTitles(db);
      res.json({
        id: topic.id,
        name: topic.name,
        tagline: topic.tagline,
        articles: articles.map((a) => ({ ...a, read: read.has(a.title), saved: saved.has(a.title) })),
      });
    }),
  );

  r.get('/library', h((_req, res) => res.json(listLibrary(db))));

  r.put(
    '/library',
    h((req, res) => {
      const title = requireString(req.body?.title, 'title', 300);
      const { saved, read, description, thumbnail } = req.body ?? {};
      if (saved !== undefined && typeof saved !== 'boolean') throw new HttpError(400, 'saved muss true/false sein');
      if (read !== undefined && typeof read !== 'boolean') throw new HttpError(400, 'read muss true/false sein');
      const str = (v: unknown) => (typeof v === 'string' && v.length <= 2000 ? v : undefined);
      res.json(updateLibrary(db, title, { saved, read, description: str(description), thumbnail: str(thumbnail) }));
    }),
  );

  return r;
}

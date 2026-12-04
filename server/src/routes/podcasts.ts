import { Router } from 'express';
import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { h, HttpError, intParam, notFound } from '../http.js';
import { addActivity } from '../activity.js';
import { cached, DAY, MINUTE } from '../cache.js';
import {
  fetchFeed,
  getEpisode,
  getPodcastRow,
  listeningHome,
  podcastDetail,
  recommendedPodcasts,
  refreshPodcast,
  searchPodcasts,
  storeFeed,
  subscribedPodcasts,
  validFeedUrl,
} from '../podcasts.js';

export function podcastsRouter(db: DB, src: Sources): Router {
  const r = Router();

  r.get('/podcasts', h((_req, res) => res.json(subscribedPodcasts(db))));

  r.get(
    '/podcasts/recommended',
    h(async (_req, res) => {
      res.json(await cached(db, 'podcasts:recommended', 7 * DAY, () => recommendedPodcasts(db, src)));
    }),
  );

  r.get(
    '/podcasts/search',
    h(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.json([]);
        return;
      }
      if (q.length > 200) throw new HttpError(400, 'Suchbegriff ist zu lang');
      res.json(await searchPodcasts(db, src, q));
    }),
  );

  /** Opens a feed (from search, recommendations or a pasted URL) without subscribing yet. */
  r.post(
    '/podcasts',
    h(async (req, res) => {
      const feedUrl = validFeedUrl(req.body?.feedUrl);
      const existing = db.prepare('SELECT * FROM podcasts WHERE feed_url = ?').get(feedUrl) as
        | Parameters<typeof refreshPodcast>[1]
        | undefined;
      if (existing) {
        await refreshPodcast(db, existing, 30 * MINUTE);
        res.json(podcastDetail(db, existing.id));
        return;
      }
      const id = storeFeed(db, feedUrl, await fetchFeed(feedUrl));
      res.status(201).json(podcastDetail(db, id));
    }),
  );

  r.get(
    '/podcasts/home',
    h(async (_req, res) => {
      res.json(await listeningHome(db));
    }),
  );

  r.get(
    '/podcasts/:id',
    h(async (req, res) => {
      const row = getPodcastRow(db, intParam(req, 'id'));
      if (!row) throw notFound('Podcast');
      const refreshError = await refreshPodcast(db, row, req.query.refresh ? 0 : 30 * MINUTE);
      res.json({ ...podcastDetail(db, row.id), refreshError });
    }),
  );

  r.put(
    '/podcasts/:id/subscription',
    h((req, res) => {
      const id = intParam(req, 'id');
      if (!getPodcastRow(db, id)) throw notFound('Podcast');
      const subscribed = req.body?.subscribed;
      if (typeof subscribed !== 'boolean') throw new HttpError(400, 'subscribed muss true/false sein');
      db.prepare('UPDATE podcasts SET subscribed = ?, subscribed_at = ? WHERE id = ?').run(
        subscribed ? 1 : 0,
        subscribed ? new Date().toISOString() : null,
        id,
      );
      res.json(podcastDetail(db, id));
    }),
  );

  r.get(
    '/episodes/:id',
    h((req, res) => {
      const ep = getEpisode(db, intParam(req, 'id'));
      if (!ep) throw notFound('Folge');
      res.json(ep);
    }),
  );

  /** The player reports its position every few seconds; `listened` = seconds actually heard since the last report. */
  r.put(
    '/episodes/:id/progress',
    h((req, res) => {
      const id = intParam(req, 'id');
      if (!getEpisode(db, id)) throw notFound('Folge');
      const { position, played, listened, duration } = req.body ?? {};
      if (typeof position !== 'number' || !Number.isFinite(position) || position < 0 || position > 86_400) {
        throw new HttpError(400, 'position ungültig');
      }
      if (played !== undefined && typeof played !== 'boolean') throw new HttpError(400, 'played muss true/false sein');
      const now = new Date();
      db.prepare(
        `UPDATE episodes SET position = ?, last_played_at = ?,
           played = COALESCE(?, played), duration = COALESCE(duration, ?) WHERE id = ?`,
      ).run(
        position,
        now.toISOString(),
        played === undefined ? null : played ? 1 : 0,
        typeof duration === 'number' && duration > 0 && duration < 86_400 ? Math.round(duration) : null,
        id,
      );
      if (typeof listened === 'number' && Number.isFinite(listened)) addActivity(db, 'listen', Math.min(Math.max(listened, 0), 300), now);
      res.json(getEpisode(db, id));
    }),
  );

  return r;
}

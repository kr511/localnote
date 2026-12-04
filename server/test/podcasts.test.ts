import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rss, startFakeUpstream, type FakeUpstream } from './fake-upstream.js';
import { setup } from './helpers.js';
import { parseDuration, parseFeed, RECOMMENDED } from '../src/podcasts.js';

let up: FakeUpstream;
beforeAll(async () => {
  up = await startFakeUpstream();
});
afterAll(() => up.close());
beforeEach(() => {
  up.down = false;
  up.requests = [];
});

describe('RSS', () => {
  it('parseDuration', () => {
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('45:30')).toBe(2730);
    expect(parseDuration('1800')).toBe(1800);
    expect(parseDuration('1800.6')).toBe(1801);
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration('lang')).toBeUndefined();
  });

  it('parseFeed: metadata, newest first, HTML stripped, items without audio skipped', () => {
    const feed = parseFeed(rss('http://x'));
    expect(feed).toMatchObject({
      title: 'Test-Podcast',
      author: 'Radio Beispiel',
      description: 'Ein Podcast über Wissen & mehr.',
      image: 'http://x/img/cover.jpg',
      link: 'https://example.org/podcast',
    });
    expect(feed.episodes.map((e) => e.title)).toEqual(['Folge 3: Ganz neu', 'Folge 2: Mitte', 'Folge 1: Der Anfang']);
    const [e3, e2, e1] = feed.episodes;
    expect(e3).toMatchObject({ guid: 'https://example.org/ep-3', duration: 2730, description: 'Mit Link\nZweiter Absatz' });
    expect(e2).toMatchObject({ guid: 'http://x/audio/2.mp3', duration: 1800 });
    expect(e1).toMatchObject({ guid: 'ep-1', duration: 3723, description: 'Erste Folge' });
    expect(e1.publishedAt).toBe('2025-12-01T05:00:00.000Z');
  });

  it('parseFeed rejects non-feeds', () => {
    expect(() => parseFeed('<html><body>nope</body></html>')).toThrow(/kein RSS/);
  });
});

describe('Podcasts API', () => {
  it('recommended: resolved via search, only matching names', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/podcasts/recommended').expect(200);
    expect(res.body).toHaveLength(RECOMMENDED.length);
    expect(res.body[0]).toMatchObject({ title: 'Terra X History - Der Podcast', topic: 'Geschichte' });
    expect(res.body.every((p: { title: string }) => p.title !== 'Ganz anderer Podcast')).toBe(true);
  });

  it('search skips results without feed', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/podcasts/search').query({ q: 'Weltall' }).expect(200);
    expect(res.body.map((p: { title: string }) => p.title)).toEqual(['Ganz anderer Podcast', 'Weltall - Der Podcast']);
    expect((await api.get('/api/podcasts/search').query({ q: ' ' })).body).toEqual([]);
  });

  it('open, subscribe, list, unsubscribe', async () => {
    const { api } = setup(up);
    const feedUrl = `${up.url}/feeds/wissen.xml`;
    const opened = await api.post('/api/podcasts').send({ feedUrl }).expect(201);
    expect(opened.body).toMatchObject({ title: 'Feed wissen', subscribed: false });
    expect(opened.body.episodes).toHaveLength(3);
    expect(opened.body.episodes[0]).toMatchObject({ title: 'Folge 3: Ganz neu', position: 0, played: false, podcastTitle: 'Feed wissen' });

    // same feed again: no duplicate, no new download within 30 minutes
    const before = up.requests.length;
    const again = await api.post('/api/podcasts').send({ feedUrl }).expect(200);
    expect(again.body.id).toBe(opened.body.id);
    expect(up.requests.length).toBe(before);

    expect((await api.get('/api/podcasts')).body).toEqual([]);
    await api.put(`/api/podcasts/${opened.body.id}/subscription`).send({ subscribed: true }).expect(200);
    const subs = await api.get('/api/podcasts').expect(200);
    expect(subs.body).toHaveLength(1);
    expect(subs.body[0]).toMatchObject({ title: 'Feed wissen', subscribed: true, unplayed: 3 });

    await api.put(`/api/podcasts/${opened.body.id}/subscription`).send({ subscribed: false }).expect(200);
    expect((await api.get('/api/podcasts')).body).toEqual([]);
    await api.put(`/api/podcasts/${opened.body.id}/subscription`).send({ subscribed: 'ja' }).expect(400);
    await api.put('/api/podcasts/999/subscription').send({ subscribed: true }).expect(404);
  });

  it('progress: position, listening time, played, continue listening', async () => {
    const { api } = setup(up);
    const { body: pod } = await api.post('/api/podcasts').send({ feedUrl: `${up.url}/feeds/geschichte.xml` }).expect(201);
    await api.put(`/api/podcasts/${pod.id}/subscription`).send({ subscribed: true }).expect(200);
    const ep = pod.episodes[1];

    const p = await api.put(`/api/episodes/${ep.id}/progress`).send({ position: 300, listened: 290 }).expect(200);
    expect(p.body).toMatchObject({ position: 300, played: false });
    await api.put(`/api/episodes/${ep.id}/progress`).send({ position: 400, listened: 100000 }).expect(200);

    const home = await api.get('/api/podcasts/home').expect(200);
    expect(home.body.inProgress.map((e: { id: number }) => e.id)).toEqual([ep.id]);
    expect(home.body.latest).toHaveLength(3);

    await api.put(`/api/episodes/${ep.id}/progress`).send({ position: 1800, played: true }).expect(200);
    const after = await api.get('/api/podcasts/home').expect(200);
    expect(after.body.inProgress).toEqual([]);
    expect(after.body.latest).toHaveLength(2);

    const stats = await api.get('/api/stats').expect(200);
    expect(stats.body.today.listenMinutes).toBe(9); // 290 + max. 300 seconds per report = 590 s

    await api.put(`/api/episodes/${ep.id}/progress`).send({ position: -1 }).expect(400);
    await api.put(`/api/episodes/${ep.id}/progress`).send({ position: 10, played: 'ja' }).expect(400);
    await api.put('/api/episodes/9999/progress').send({ position: 10 }).expect(404);
  });

  it('refresh keeps progress when the feed is read again', async () => {
    const { api } = setup(up);
    const { body: pod } = await api.post('/api/podcasts').send({ feedUrl: `${up.url}/feeds/refresh.xml` }).expect(201);
    const ep = pod.episodes[0];
    await api.put(`/api/episodes/${ep.id}/progress`).send({ position: 42 }).expect(200);
    const refreshed = await api.get(`/api/podcasts/${pod.id}`).query({ refresh: 1 }).expect(200);
    expect(refreshed.body.refreshError).toBeUndefined();
    expect(refreshed.body.episodes).toHaveLength(3);
    expect(refreshed.body.episodes.find((e: { id: number }) => e.id === ep.id).position).toBe(42);

    up.down = true;
    const offline = await api.get(`/api/podcasts/${pod.id}`).query({ refresh: 1 }).expect(200);
    expect(offline.body.refreshError).toMatch(/Verbindung/);
    expect(offline.body.episodes).toHaveLength(3);
  });

  it('bad input', async () => {
    const { api } = setup(up);
    await api.post('/api/podcasts').send({}).expect(400);
    await api.post('/api/podcasts').send({ feedUrl: 'ftp://x/feed' }).expect(400);
    await api.post('/api/podcasts').send({ feedUrl: 'kein link' }).expect(400);
    const res = await api.post('/api/podcasts').send({ feedUrl: `${up.url}/feeds/broken.xml` }).expect(422);
    expect(res.body.code).toBe('bad_feed');
    await api.post('/api/podcasts').send({ feedUrl: `${up.url}/gibtsnicht` }).expect(502);
    await api.get('/api/podcasts/abc').expect(400);
    await api.get('/api/podcasts/77').expect(404);
  });
});

describe('Einstellungen', () => {
  it('toggle English trivia and clear the cache', async () => {
    const { api } = setup(up);
    expect((await api.get('/api/settings')).body).toEqual({ englishTrivia: false, cacheEntries: 0 });
    await api.get('/api/wiki/featured').expect(200);
    expect((await api.put('/api/settings').send({ englishTrivia: true })).body).toEqual({ englishTrivia: true, cacheEntries: 1 });
    expect((await api.delete('/api/cache').expect(200)).body).toEqual({ englishTrivia: true, cacheEntries: 0 });
    await api.put('/api/settings').send({ englishTrivia: 1 }).expect(400);
  });
});

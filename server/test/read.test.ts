import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFakeUpstream, type FakeUpstream } from './fake-upstream.js';
import { setup } from './helpers.js';
import { parseExtract } from '../src/wiki.js';
import { TOPICS } from '../src/topics.js';
import { addActivity, streak } from '../src/activity.js';

let up: FakeUpstream;
beforeAll(async () => {
  up = await startFakeUpstream();
});
afterAll(() => up.close());
beforeEach(() => {
  up.down = false;
  up.requests = [];
});

describe('parseExtract', () => {
  it('splits lead and sections, drops references, math and empty headings', () => {
    const { lead, sections } = parseExtract(
      [
        'Lead eins.',
        '',
        'Lead zwei .',
        '== A ==',
        'Formel {\\displaystyle x^{2}+{\\frac {1}{2}}} fertig.',
        '== B ==',
        '=== B1 ===',
        'Unterpunkt.',
        '== Leer ==',
        '== Einzelnachweise ==',
        'Quelle 1',
        '=== Unter Einzelnachweise ===',
        'Quelle 2',
        '== Danach ==',
        'Wieder da.',
      ].join('\n'),
    );
    expect(lead).toEqual(['Lead eins.', 'Lead zwei.']);
    expect(sections.map((s) => [s.heading, s.level])).toEqual([
      ['A', 2],
      ['B', 2],
      ['B1', 3],
      ['Danach', 2],
    ]);
    expect(sections[0].paragraphs).toEqual(['Formel fertig.']);
  });
});

describe('Wikipedia', () => {
  it('health', async () => {
    const { api } = setup(up);
    expect((await api.get('/api/health')).body).toEqual({ ok: true });
  });

  it('featured: Artikel des Tages, meistgelesen ohne Hauptseite, Ereignisse, Bild des Tages', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/wiki/featured').expect(200);
    expect(res.body.article.title).toBe('Artikel des Tages');
    expect(res.body.mostRead.map((a: { title: string }) => a.title)).toEqual(['Beliebt', 'Auch beliebt']);
    expect(res.body.onThisDay.map((e: { year: number }) => e.year)).toEqual([2001, 1800]);
    expect(res.body.picture).toMatchObject({ title: 'Schöner Berg', artist: 'Max Muster', description: 'Ein Berg im Nebel' });

    // second call comes from the cache
    const before = up.requests.length;
    await api.get('/api/wiki/featured').expect(200);
    expect(up.requests.length).toBe(before);
  });

  it('article: parsed, reading time, recorded in history', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/wiki/article').query({ title: 'Mond' }).expect(200);
    expect(res.body.title).toBe('Mond');
    expect(res.body.lead).toHaveLength(2);
    expect(res.body.sections.map((s: { heading: string }) => s.heading)).toEqual(['Entstehung', 'Bahn', 'Umlaufzeit']);
    expect(res.body.sections[0].paragraphs[0]).not.toContain('displaystyle');
    expect(res.body.sections[2].paragraphs[0]).toBe('Ein Umlauf dauert rund 27,3 Tage.');
    expect(res.body.readingMinutes).toBe(1);
    expect(res.body.image).toContain('original.jpg');
    expect(res.body).toMatchObject({ saved: false, readAt: null });

    const lib = await api.get('/api/library').expect(200);
    expect(lib.body.history.map((h: { title: string }) => h.title)).toEqual(['Mond']);
  });

  it('article: 404 for missing, 400 without title', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/wiki/article').query({ title: 'Gibtsnicht' }).expect(404);
    expect(res.body.code).toBe('not_found');
    await api.get('/api/wiki/article').expect(400);
  });

  it('offline: friendly 503, but cached articles still open', async () => {
    const { api } = setup(up);
    await api.get('/api/wiki/article').query({ title: 'Mond' }).expect(200);
    up.down = true;
    await api.get('/api/wiki/article').query({ title: 'Mond' }).expect(200);
    const res = await api.get('/api/wiki/article').query({ title: 'Sonne' }).expect(503);
    expect(res.body.code).toBe('offline');
    expect(res.body.error).toMatch(/online/);
  });

  it('search keeps the ranking order, random gives a title', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/wiki/search').query({ q: 'Vulkan' }).expect(200);
    expect(res.body.map((r: { title: string }) => r.title)).toEqual(['Vulkan', 'Vulkangeschichte', 'Vulkan (Begriffsklärung)']);
    expect(res.body[0].thumbnail).toContain('/img/1.jpg');
    expect((await api.get('/api/wiki/search').query({ q: '' })).body).toEqual([]);

    expect((await api.get('/api/wiki/random').expect(200)).body.title).toBe('Zufallsartikel');
    const fromTopic = await api.get('/api/wiki/random').query({ topic: 'geschichte' }).expect(200);
    expect(TOPICS[0].titles).toContain(fromTopic.body.title);
    await api.get('/api/wiki/random').query({ topic: 'quatsch' }).expect(404);
  });
});

describe('Themen & Bibliothek', () => {
  it('lists topics with progress', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/topics').expect(200);
    expect(res.body).toHaveLength(TOPICS.length);
    expect(res.body[0]).toMatchObject({ id: 'geschichte', read: 0 });
    expect(res.body[0].count).toBeGreaterThan(10);
  });

  it('topic detail maps redirects, drops missing articles, shows read/saved', async () => {
    const { api } = setup(up);
    await api.put('/api/library').send({ title: 'Mond', read: true }).expect(200);
    await api.put('/api/library').send({ title: 'Urknall', saved: true }).expect(200);

    const res = await api.get('/api/topics/wissenschaft').expect(200);
    const titles = res.body.articles.map((a: { title: string }) => a.title);
    expect(titles).toContain('Licht (Physik)');
    expect(titles).not.toContain('Licht');
    expect(res.body.articles.find((a: { title: string }) => a.title === 'Mond')).toMatchObject({ read: true, saved: false });
    expect(res.body.articles.find((a: { title: string }) => a.title === 'Urknall')).toMatchObject({ read: false, saved: true });

    const tech = await api.get('/api/topics/technik').expect(200);
    expect(tech.body.articles.map((a: { title: string }) => a.title)).not.toContain('Rad');
    // more than 20 titles: two batches
    expect(up.requests.filter((r) => r.includes('exintro')).length).toBeGreaterThanOrEqual(3);

    await api.get('/api/topics/quatsch').expect(404);
  });

  it('streak: consecutive active days, a few seconds of listening do not count', () => {
    const { db } = setup(up);
    const now = new Date(2026, 11, 4, 12);
    const daysAgo = (n: number) => new Date(2026, 11, 4 - n, 12);
    expect(streak(db, now)).toBe(0);
    addActivity(db, 'quiz', 3, daysAgo(1));
    addActivity(db, 'read', 1, daysAgo(2));
    expect(streak(db, now)).toBe(2); // today still open, yesterday keeps it alive
    addActivity(db, 'listen', 20, now);
    expect(streak(db, now)).toBe(2);
    addActivity(db, 'listen', 45, now);
    expect(streak(db, now)).toBe(3);
    addActivity(db, 'quiz', 1, daysAgo(4)); // gap on day 3
    expect(streak(db, now)).toBe(3);
  });

  it('library: save, read once counts as activity, unread again', async () => {
    const { api } = setup(up);
    const a = await api.put('/api/library').send({ title: 'Nil', saved: true, description: 'Fluss' }).expect(200);
    expect(a.body).toMatchObject({ title: 'Nil', saved: true, readAt: null, description: 'Fluss' });
    await api.put('/api/library').send({ title: 'Nil', read: true }).expect(200);
    await api.put('/api/library').send({ title: 'Nil', read: true }).expect(200);
    const stats = await api.get('/api/stats').expect(200);
    expect(stats.body.today.read).toBe(1);
    expect(stats.body.streak).toBe(1);
    expect(stats.body.totals.articlesRead).toBe(1);

    const b = await api.put('/api/library').send({ title: 'Nil', read: false }).expect(200);
    expect(b.body.readAt).toBeNull();
    const lib = await api.get('/api/library').expect(200);
    expect(lib.body.saved.map((x: { title: string }) => x.title)).toEqual(['Nil']);

    await api.put('/api/library').send({ title: 'Nil', saved: 'ja' }).expect(400);
    await api.put('/api/library').send({}).expect(400);
  });
});

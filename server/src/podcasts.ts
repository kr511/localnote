import { XMLParser } from 'fast-xml-parser';
import type { DB } from './db.js';
import type { Sources } from './sources.js';
import { cached, DAY, HOUR } from './cache.js';
import { fetchJson, fetchText, withQuery } from './fetch.js';
import { HttpError } from './http.js';
import { clampText, htmlToText } from './util.js';

// ---------------------------------------------------------------- iTunes search

export interface PodcastHit {
  title: string;
  author?: string;
  image?: string;
  feedUrl: string;
  genre?: string;
  episodes?: number;
}

interface ItunesResponse {
  results?: {
    collectionName?: string;
    artistName?: string;
    feedUrl?: string;
    artworkUrl600?: string;
    artworkUrl100?: string;
    primaryGenreName?: string;
    trackCount?: number;
  }[];
}

export async function searchPodcasts(db: DB, src: Sources, term: string, limit = 25): Promise<PodcastHit[]> {
  const key = `itunes:search:${term.toLocaleLowerCase('de')}`;
  return cached(db, key, DAY, async () => {
    const data = await fetchJson<ItunesResponse>(
      withQuery(`${src.itunes}/search`, { media: 'podcast', entity: 'podcast', country: 'DE', limit, term }),
    );
    return (data.results ?? [])
      .filter((r) => r.feedUrl && r.collectionName)
      .map((r) => ({
        title: r.collectionName!,
        author: r.artistName,
        image: r.artworkUrl600 ?? r.artworkUrl100,
        feedUrl: r.feedUrl!,
        genre: r.primaryGenreName,
        episodes: r.trackCount,
      }));
  });
}

/** Hand-picked German knowledge podcasts. Resolved via the iTunes search, so feed URLs stay current. */
export const RECOMMENDED: { name: string; topic: string }[] = [
  { name: 'Terra X History', topic: 'Geschichte' },
  { name: 'Geschichten aus der Geschichte', topic: 'Geschichte' },
  { name: 'Eine Stunde History', topic: 'Geschichte' },
  { name: 'Alles Geschichte', topic: 'Geschichte' },
  { name: 'Zeitzeichen', topic: 'Geschichte' },
  { name: 'Quarks Daily', topic: 'Wissenschaft' },
  { name: 'Methodisch inkorrekt', topic: 'Wissenschaft' },
  { name: 'IQ - Wissenschaft und Forschung', topic: 'Wissenschaft' },
  { name: 'Wissenschaft im Brennpunkt', topic: 'Wissenschaft' },
  { name: 'Sternengeschichten', topic: 'Weltall' },
  { name: 'Aha! Zehn Minuten Alltags-Wissen', topic: 'Alltagswissen' },
  { name: 'Hörsaal', topic: 'Wissen' },
  { name: 'SWR2 Wissen', topic: 'Wissen' },
  { name: 'radioWissen', topic: 'Wissen' },
];

const norm = (s: string) => s.toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]/gu, '');

export async function recommendedPodcasts(db: DB, src: Sources): Promise<(PodcastHit & { topic: string })[]> {
  const out: (PodcastHit & { topic: string })[] = [];
  const errors: unknown[] = [];
  // a few at a time: Apple throttles bursts
  for (let i = 0; i < RECOMMENDED.length; i += 4) {
    const batch = RECOMMENDED.slice(i, i + 4);
    const results = await Promise.allSettled(batch.map((r) => searchPodcasts(db, src, r.name, 5)));
    results.forEach((res, j) => {
      if (res.status === 'rejected') {
        errors.push(res.reason);
        return;
      }
      const hit = res.value.find((h) => norm(h.title).includes(norm(batch[j].name)));
      if (hit && !out.some((o) => o.feedUrl === hit.feedUrl)) out.push({ ...hit, topic: batch[j].topic });
    });
  }
  if (!out.length && errors.length) throw errors[0];
  return out;
}

// ---------------------------------------------------------------- RSS

export interface ParsedEpisode {
  guid: string;
  title: string;
  description?: string;
  audioUrl: string;
  image?: string;
  publishedAt?: string;
  duration?: number;
}

export interface ParsedFeed {
  title: string;
  author?: string;
  description?: string;
  image?: string;
  link?: string;
  episodes: ParsedEpisode[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => name === 'item' || name === 'enclosure',
});

/** Text content of a parsed node: "x", {"#text": "x"} or [first, ...]. */
function text(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object' && '#text' in (v as object)) return text((v as Record<string, unknown>)['#text']);
  return '';
}

function attr(v: unknown, name: string): string {
  const node = Array.isArray(v) ? v[0] : v;
  if (node && typeof node === 'object') {
    const a = (node as Record<string, unknown>)[`@_${name}`];
    if (typeof a === 'string') return a.trim();
  }
  return '';
}

/** "1:02:03", "62:03", "3723" -> seconds */
export function parseDuration(s: string): number | undefined {
  if (!s) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  const parts = s.split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isFinite(p))) return undefined;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function isoDate(s: string): string | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

const isHttp = (u: string) => /^https?:\/\//i.test(u);

export function parseFeed(xml: string): ParsedFeed {
  let doc: Record<string, any>;
  try {
    doc = parser.parse(xml);
  } catch {
    throw new HttpError(422, 'Das ist kein gültiger Podcast-Feed (XML fehlerhaft).', 'bad_feed');
  }
  const channel = doc?.rss?.channel;
  if (!channel || typeof channel !== 'object') {
    throw new HttpError(422, 'Das ist kein RSS-Podcast-Feed.', 'bad_feed');
  }

  const episodes: ParsedEpisode[] = [];
  for (const item of (channel.item ?? []) as Record<string, unknown>[]) {
    const enclosures = (item.enclosure ?? []) as unknown[];
    const enc =
      enclosures.find((e) => /^audio\//i.test(attr(e, 'type'))) ??
      enclosures.find((e) => /\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(attr(e, 'url'))) ??
      enclosures[0];
    const audioUrl = attr(enc, 'url');
    const title = htmlToText(text(item.title));
    if (!audioUrl || !isHttp(audioUrl) || !title) continue;
    const rawDesc = text(item['content:encoded']) || text(item.description) || text(item['itunes:summary']);
    const image = attr(item['itunes:image'], 'href');
    episodes.push({
      guid: clampText(text(item.guid) || audioUrl, 500),
      title: clampText(title, 300),
      description: rawDesc ? clampText(htmlToText(rawDesc), 4000) : undefined,
      audioUrl,
      image: image && isHttp(image) ? image : undefined,
      publishedAt: isoDate(text(item.pubDate)),
      duration: parseDuration(text(item['itunes:duration'])),
    });
  }
  episodes.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

  const image = attr(channel['itunes:image'], 'href') || text(channel.image?.url);
  const desc = text(channel.description) || text(channel['itunes:summary']);
  const title = htmlToText(text(channel.title));
  if (!title) throw new HttpError(422, 'Der Feed hat keinen Titel.', 'bad_feed');
  return {
    title: clampText(title, 300),
    author: text(channel['itunes:author']) || undefined,
    description: desc ? clampText(htmlToText(desc), 3000) : undefined,
    image: image && isHttp(image) ? image : undefined,
    link: isHttp(text(channel.link)) ? text(channel.link) : undefined,
    episodes: episodes.slice(0, 300),
  };
}

// ---------------------------------------------------------------- storage

export interface PodcastRow {
  id: number;
  feed_url: string;
  title: string;
  author: string | null;
  description: string | null;
  image: string | null;
  link: string | null;
  subscribed: number;
  subscribed_at: string | null;
  refreshed_at: string | null;
}

interface EpisodeRow {
  id: number;
  podcast_id: number;
  guid: string;
  title: string;
  description: string | null;
  audio_url: string;
  image: string | null;
  published_at: string | null;
  duration: number | null;
  position: number;
  played: number;
  last_played_at: string | null;
  podcast_title?: string;
  podcast_image?: string | null;
}

export function toPodcast(r: PodcastRow) {
  return {
    id: r.id,
    feedUrl: r.feed_url,
    title: r.title,
    author: r.author ?? undefined,
    description: r.description ?? undefined,
    image: r.image ?? undefined,
    link: r.link ?? undefined,
    subscribed: !!r.subscribed,
    refreshedAt: r.refreshed_at,
  };
}

export function toEpisode(r: EpisodeRow) {
  return {
    id: r.id,
    podcastId: r.podcast_id,
    podcastTitle: r.podcast_title,
    podcastImage: r.podcast_image ?? undefined,
    title: r.title,
    description: r.description ?? undefined,
    audioUrl: r.audio_url,
    image: r.image ?? undefined,
    publishedAt: r.published_at,
    duration: r.duration,
    position: r.position,
    played: !!r.played,
  };
}

export function validFeedUrl(v: unknown): string {
  if (typeof v !== 'string' || !v.trim() || v.length > 2000) throw new HttpError(400, 'feedUrl fehlt');
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    throw new HttpError(400, 'Das ist keine gültige Adresse.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, 'Feed-Adresse muss mit http:// oder https:// beginnen.');
  return u.toString();
}

export function storeFeed(db: DB, feedUrl: string, feed: ParsedFeed, now = new Date()): number {
  return db.transaction(() => {
    db.prepare(
      `INSERT INTO podcasts (feed_url, title, author, description, image, link, refreshed_at)
       VALUES (@feedUrl, @title, @author, @description, @image, @link, @now)
       ON CONFLICT(feed_url) DO UPDATE SET title = excluded.title, author = excluded.author,
         description = excluded.description, image = excluded.image, link = excluded.link, refreshed_at = excluded.refreshed_at`,
    ).run({
      feedUrl,
      title: feed.title,
      author: feed.author ?? null,
      description: feed.description ?? null,
      image: feed.image ?? null,
      link: feed.link ?? null,
      now: now.toISOString(),
    });
    const id = (db.prepare('SELECT id FROM podcasts WHERE feed_url = ?').get(feedUrl) as { id: number }).id;
    const upsert = db.prepare(
      `INSERT INTO episodes (podcast_id, guid, title, description, audio_url, image, published_at, duration)
       VALUES (@podcastId, @guid, @title, @description, @audioUrl, @image, @publishedAt, @duration)
       ON CONFLICT(podcast_id, guid) DO UPDATE SET title = excluded.title, description = excluded.description,
         audio_url = excluded.audio_url, image = excluded.image, published_at = excluded.published_at,
         duration = COALESCE(excluded.duration, duration)`,
    );
    for (const e of feed.episodes) {
      upsert.run({
        podcastId: id,
        guid: e.guid,
        title: e.title,
        description: e.description ?? null,
        audioUrl: e.audioUrl,
        image: e.image ?? null,
        publishedAt: e.publishedAt ?? null,
        duration: e.duration ?? null,
      });
    }
    return id;
  })();
}

export async function fetchFeed(feedUrl: string): Promise<ParsedFeed> {
  const xml = await fetchText(feedUrl, { timeoutMs: 25_000, headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*' } });
  return parseFeed(xml);
}

export function getPodcastRow(db: DB, id: number): PodcastRow | undefined {
  return db.prepare('SELECT * FROM podcasts WHERE id = ?').get(id) as PodcastRow | undefined;
}

/** Re-reads the feed if it is older than `maxAgeMs`. Errors are reported, the stored copy stays usable. */
export async function refreshPodcast(db: DB, row: PodcastRow, maxAgeMs: number): Promise<string | undefined> {
  const age = row.refreshed_at ? Date.now() - new Date(row.refreshed_at).getTime() : Infinity;
  if (age < maxAgeMs) return undefined;
  try {
    storeFeed(db, row.feed_url, await fetchFeed(row.feed_url));
    return undefined;
  } catch (e) {
    return (e as Error).message;
  }
}

const EPISODE_SELECT = `
  SELECT e.*, p.title AS podcast_title, p.image AS podcast_image
  FROM episodes e JOIN podcasts p ON p.id = e.podcast_id`;

export function podcastDetail(db: DB, id: number) {
  const row = getPodcastRow(db, id);
  if (!row) throw new HttpError(404, 'Podcast nicht gefunden');
  const episodes = db
    .prepare(`${EPISODE_SELECT} WHERE e.podcast_id = ? ORDER BY e.published_at DESC, e.id LIMIT 300`)
    .all(id) as EpisodeRow[];
  return { ...toPodcast(row), episodes: episodes.map(toEpisode) };
}

export function getEpisode(db: DB, id: number) {
  const row = db.prepare(`${EPISODE_SELECT} WHERE e.id = ?`).get(id) as EpisodeRow | undefined;
  return row && toEpisode(row);
}

export function subscribedPodcasts(db: DB) {
  const rows = db
    .prepare(
      `SELECT p.*, MAX(e.published_at) AS latest,
         SUM(CASE WHEN e.played = 0 AND e.position = 0 THEN 1 ELSE 0 END) AS unplayed
       FROM podcasts p LEFT JOIN episodes e ON e.podcast_id = p.id
       WHERE p.subscribed = 1 GROUP BY p.id ORDER BY latest DESC`,
    )
    .all() as (PodcastRow & { latest: string | null; unplayed: number })[];
  return rows.map((r) => ({ ...toPodcast(r), latestEpisodeAt: r.latest, unplayed: r.unplayed ?? 0 }));
}

export async function listeningHome(db: DB) {
  const subs = db.prepare('SELECT * FROM podcasts WHERE subscribed = 1').all() as PodcastRow[];
  await Promise.allSettled(subs.map((p) => refreshPodcast(db, p, 2 * HOUR)));
  const inProgress = db
    .prepare(`${EPISODE_SELECT} WHERE e.position > 5 AND e.played = 0 ORDER BY e.last_played_at DESC LIMIT 6`)
    .all() as EpisodeRow[];
  const latest = db
    .prepare(`${EPISODE_SELECT} WHERE p.subscribed = 1 AND e.played = 0 ORDER BY e.published_at DESC LIMIT 12`)
    .all() as EpisodeRow[];
  return { inProgress: inProgress.map(toEpisode), latest: latest.map(toEpisode) };
}

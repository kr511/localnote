import type { DB } from './db.js';
import type { Sources } from './sources.js';
import { cached, DAY, HOUR } from './cache.js';
import { fetchJson, withQuery } from './fetch.js';
import { HttpError } from './http.js';
import { clampText, htmlToText } from './util.js';
import { getTopic } from './topics.js';

export interface ArticleSummary {
  title: string;
  description?: string;
  extract?: string;
  thumbnail?: string;
}

export interface OnThisDayEvent {
  year: number;
  text: string;
  pages: ArticleSummary[];
}

export interface PictureOfTheDay {
  title: string;
  thumbnail: string;
  description?: string;
  artist?: string;
  filePage?: string;
}

export interface Featured {
  date: string;
  article?: ArticleSummary;
  mostRead: (ArticleSummary & { views?: number })[];
  onThisDay: OnThisDayEvent[];
  picture?: PictureOfTheDay;
}

export interface ArticleSection {
  heading: string;
  level: number;
  paragraphs: string[];
}

export interface Article {
  title: string;
  description?: string;
  thumbnail?: string;
  image?: string;
  url: string;
  lead: string[];
  sections: ArticleSection[];
  words: number;
  readingMinutes: number;
}

// ---------------------------------------------------------------- REST summaries

interface RestSummary {
  title?: string;
  normalizedtitle?: string;
  titles?: { normalized?: string };
  description?: string;
  extract?: string;
  thumbnail?: { source?: string };
  views?: number;
}

export function toSummary(p: RestSummary): ArticleSummary | null {
  const title = p.titles?.normalized ?? p.normalizedtitle ?? p.title?.replace(/_/g, ' ');
  if (!title) return null;
  return {
    title,
    description: p.description || undefined,
    extract: p.extract ? clampText(p.extract, 600) : undefined,
    thumbnail: p.thumbnail?.source,
  };
}

interface RestFeatured {
  tfa?: RestSummary;
  mostread?: { articles?: RestSummary[] };
  onthisday?: { text?: string; year?: number; pages?: RestSummary[] }[];
  image?: {
    title?: string;
    thumbnail?: { source?: string };
    description?: { text?: string; html?: string };
    artist?: { text?: string; html?: string };
    file_page?: string;
  };
}

const BORING = /^(Hauptseite|Spezial:|Datei:|Wikipedia:|Liste )/;

/** Artikel des Tages, meistgelesen, "Was geschah am", Bild des Tages. Cached for 3 hours. */
export function getFeatured(db: DB, src: Sources, date: Date): Promise<Featured> {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return cached(db, `wiki:featured:${y}-${m}-${d}`, 3 * HOUR, async () => {
    const raw = await fetchJson<RestFeatured>(`${src.wikipedia}/api/rest_v1/feed/featured/${y}/${m}/${d}`);
    const mostRead: (ArticleSummary & { views?: number })[] = [];
    for (const a of raw.mostread?.articles ?? []) {
      const s = toSummary(a);
      if (s && !BORING.test(s.title) && mostRead.length < 10) mostRead.push({ ...s, views: a.views });
    }
    const onThisDay = (raw.onthisday ?? [])
      .filter((e) => typeof e.text === 'string' && Number.isInteger(e.year))
      .map((e) => ({
        year: e.year!,
        text: e.text!.trim(),
        pages: (e.pages ?? []).map(toSummary).filter((p): p is ArticleSummary => !!p).slice(0, 3),
      }))
      .sort((a, b) => b.year - a.year);
    const img = raw.image;
    const picture =
      img?.thumbnail?.source && img.title
        ? {
            title: img.title.replace(/^(Datei|File):/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
            thumbnail: img.thumbnail.source,
            description: img.description?.text ?? (img.description?.html ? htmlToText(img.description.html) : undefined),
            artist: img.artist?.text ?? (img.artist?.html ? htmlToText(img.artist.html) : undefined),
            filePage: img.file_page,
          }
        : undefined;
    return {
      date: `${y}-${m}-${d}`,
      article: raw.tfa ? toSummary(raw.tfa) ?? undefined : undefined,
      mostRead,
      onThisDay,
      picture,
    };
  });
}

// ---------------------------------------------------------------- full article

const SKIP_SECTIONS = new Set([
  'literatur',
  'weblinks',
  'einzelnachweise',
  'anmerkungen',
  'siehe auch',
  'quellen',
  'fußnoten',
  'belege',
  'referenzen',
  'weiterführende literatur',
  'filmografie',
  'diskografie',
  'auszeichnungen',
]);

/** Removes TeX remnants like "{\displaystyle x^{2}}" that TextExtracts leaves in plain text. */
function stripMath(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const start = s.indexOf('{\\displaystyle', i);
    if (start === -1) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, start);
    let depth = 0;
    let j = start;
    for (; j < s.length; j++) {
      if (s[j] === '{') depth++;
      else if (s[j] === '}' && --depth === 0) break;
    }
    i = j + 1;
  }
  return out;
}

function cleanParagraph(line: string): string {
  return stripMath(line).replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

/** Splits a TextExtracts plain-text extract ("== Heading ==" markers) into lead + sections. */
export function parseExtract(text: string): { lead: string[]; sections: ArticleSection[] } {
  const lead: string[] = [];
  const raw: ArticleSection[] = [];
  let current: string[] | null = lead;
  let skipLevel = 0;

  for (const line of text.split('\n')) {
    const m = /^(={2,6})\s*(.*?)\s*=+$/.exec(line.trim());
    if (m) {
      const level = m[1].length;
      if (skipLevel && level > skipLevel) continue;
      skipLevel = 0;
      const heading = cleanParagraph(m[2]);
      if (SKIP_SECTIONS.has(heading.toLowerCase())) {
        skipLevel = level;
        current = null;
        continue;
      }
      const section: ArticleSection = { heading, level, paragraphs: [] };
      raw.push(section);
      current = section.paragraphs;
      continue;
    }
    if (!current) continue;
    const p = cleanParagraph(line);
    if (p) current.push(p);
  }

  // Drop headings without text, unless a deeper subsection with text follows.
  const kept: ArticleSection[] = [];
  for (let i = raw.length - 1; i >= 0; i--) {
    const s = raw[i];
    const next = kept[0];
    if (s.paragraphs.length || (next && next.level > s.level)) kept.unshift(s);
  }
  return { lead, sections: kept };
}

interface ActionPage {
  title: string;
  missing?: boolean;
  invalid?: boolean;
  extract?: string;
  description?: string;
  thumbnail?: { source: string };
  original?: { source: string };
  fullurl?: string;
  index?: number;
}

interface ActionQuery {
  query?: {
    pages?: ActionPage[];
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    random?: { title: string }[];
  };
}

function apiUrl(src: Sources, params: Record<string, string | number | undefined>) {
  return withQuery(`${src.wikipedia}/w/api.php`, { action: 'query', format: 'json', formatversion: 2, ...params });
}

export function articleUrl(src: Sources, title: string) {
  return `${src.wikipedia}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

export function getArticle(db: DB, src: Sources, title: string): Promise<Article> {
  return cached(db, `wiki:article:${title}`, 7 * DAY, async () => {
    const data = await fetchJson<ActionQuery>(
      apiUrl(src, {
        redirects: 1,
        prop: 'extracts|pageimages|description|info',
        explaintext: 1,
        exsectionformat: 'wiki',
        piprop: 'thumbnail|original',
        pithumbsize: 1200,
        inprop: 'url',
        titles: title,
      }),
      { timeoutMs: 30_000 },
    );
    const page = data.query?.pages?.[0];
    if (!page || page.missing || page.invalid || !page.extract?.trim()) {
      throw new HttpError(404, `Zu "${title}" gibt es keinen Wikipedia-Artikel.`, 'not_found');
    }
    const { lead, sections } = parseExtract(page.extract);
    const words = [...lead, ...sections.flatMap((s) => s.paragraphs)].join(' ').split(/\s+/).filter(Boolean).length;
    return {
      title: page.title,
      description: page.description || undefined,
      thumbnail: page.thumbnail?.source,
      image: page.original?.source ?? page.thumbnail?.source,
      url: page.fullurl ?? articleUrl(src, page.title),
      lead,
      sections,
      words,
      readingMinutes: Math.max(1, Math.round(words / 200)),
    };
  });
}

// ---------------------------------------------------------------- batches, search, random

/** Short info (description, first sentences, thumbnail) for many titles, in the given order. */
export async function getSummaries(src: Sources, titles: string[]): Promise<ArticleSummary[]> {
  const out = new Map<string, ArticleSummary>();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const data = await fetchJson<ActionQuery>(
      apiUrl(src, {
        redirects: 1,
        prop: 'extracts|pageimages|description',
        exintro: 1,
        explaintext: 1,
        exsentences: 3,
        exlimit: 20,
        piprop: 'thumbnail',
        pithumbsize: 480,
        pilimit: 20,
        titles: batch.join('|'),
      }),
    );
    const q = data.query ?? {};
    const resolve = (t: string) => {
      let r = q.normalized?.find((n) => n.from === t)?.to ?? t;
      r = q.redirects?.find((n) => n.from === r)?.to ?? r;
      return r;
    };
    for (const t of batch) {
      const page = q.pages?.find((p) => p.title === resolve(t));
      if (!page || page.missing || page.invalid) continue;
      out.set(t, {
        title: page.title,
        description: page.description || undefined,
        extract: page.extract ? clampText(page.extract.trim(), 600) : undefined,
        thumbnail: page.thumbnail?.source,
      });
    }
  }
  return titles.map((t) => out.get(t)).filter((s): s is ArticleSummary => !!s);
}

export async function searchWiki(src: Sources, q: string): Promise<ArticleSummary[]> {
  const data = await fetchJson<ActionQuery>(
    apiUrl(src, {
      generator: 'search',
      gsrsearch: q,
      gsrlimit: 15,
      gsrnamespace: 0,
      prop: 'pageimages|description',
      piprop: 'thumbnail',
      pithumbsize: 240,
      pilimit: 15,
    }),
  );
  return (data.query?.pages ?? [])
    .filter((p) => !p.missing)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({ title: p.title, description: p.description || undefined, thumbnail: p.thumbnail?.source }));
}

export async function randomTitle(src: Sources): Promise<string> {
  const data = await fetchJson<ActionQuery>(apiUrl(src, { list: 'random', rnnamespace: 0, rnlimit: 1 }));
  const title = data.query?.random?.[0]?.title;
  if (!title) throw new HttpError(502, 'Wikipedia hat keinen Zufallsartikel geliefert.', 'upstream_error');
  return title;
}

/** Summaries of a curated topic's articles. Cached for a week. */
export function topicSummaries(db: DB, src: Sources, topicId: string): Promise<ArticleSummary[]> {
  const topic = getTopic(topicId);
  if (!topic) throw new HttpError(404, 'Thema nicht gefunden');
  return cached(db, `wiki:topic:${topicId}`, 7 * DAY, () => getSummaries(src, topic.titles));
}

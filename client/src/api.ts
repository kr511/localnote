import type {
  Article,
  ArticleSummary,
  Episode,
  Featured,
  LibraryItem,
  PodcastDetail,
  PodcastHit,
  Podcast,
  Question,
  QuizCategory,
  Settings,
  Stats,
  TopicDetail,
  TopicSummary,
  CategoryId,
} from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...init,
    });
  } catch {
    throw new ApiError(0, 'Die App-Oberfläche erreicht ihren Server nicht. Starte Kopfsache neu.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Fehler ${res.status}`, data.code);
  return data as T;
}

const q = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
};

export const api = {
  featured: () => req<Featured>('GET', '/wiki/featured'),
  article: (title: string) => req<Article>('GET', `/wiki/article${q({ title })}`),
  searchWiki: (query: string) => req<ArticleSummary[]>('GET', `/wiki/search${q({ q: query })}`),
  randomArticle: (topic?: string) => req<{ title: string }>('GET', `/wiki/random${q({ topic })}`),
  topics: () => req<TopicSummary[]>('GET', '/topics'),
  topic: (id: string) => req<TopicDetail>('GET', `/topics/${id}`),
  library: () => req<{ saved: LibraryItem[]; history: LibraryItem[] }>('GET', '/library'),
  updateLibrary: (title: string, patch: { saved?: boolean; read?: boolean; description?: string; thumbnail?: string }) =>
    req<LibraryItem>('PUT', '/library', { title, ...patch }),

  quizCategories: () =>
    req<{ categories: QuizCategory[]; mistakes: number; englishTriviaInMix: boolean }>('GET', '/quiz/categories'),
  quiz: (category: CategoryId | 'mixed', count = 10) => req<{ questions: Question[] }>('GET', `/quiz${q({ category, count })}`),
  mistakes: () => req<{ questions: Question[] }>('GET', '/quiz/mistakes'),
  answer: (question: Question, chosen: number) =>
    req<{ correct: boolean; openMistakes: number }>('POST', '/quiz/answer', { question, chosen }),

  podcasts: () => req<(Podcast & { latestEpisodeAt: string | null; unplayed: number })[]>('GET', '/podcasts'),
  recommendedPodcasts: () => req<PodcastHit[]>('GET', '/podcasts/recommended'),
  searchPodcasts: (query: string) => req<PodcastHit[]>('GET', `/podcasts/search${q({ q: query })}`),
  openPodcast: (feedUrl: string) => req<PodcastDetail>('POST', '/podcasts', { feedUrl }),
  podcast: (id: number, refresh = false) => req<PodcastDetail>('GET', `/podcasts/${id}${refresh ? '?refresh=1' : ''}`),
  subscribe: (id: number, subscribed: boolean) => req<PodcastDetail>('PUT', `/podcasts/${id}/subscription`, { subscribed }),
  listeningHome: () => req<{ inProgress: Episode[]; latest: Episode[] }>('GET', '/podcasts/home'),
  progress: (id: number, body: { position: number; duration?: number; listened?: number; played?: boolean }, keepalive = false) =>
    req<Episode>('PUT', `/episodes/${id}/progress`, body, { keepalive }),

  stats: () => req<Stats>('GET', '/stats'),
  settings: () => req<Settings>('GET', '/settings'),
  saveSettings: (s: { englishTrivia?: boolean }) => req<Settings>('PUT', '/settings', s),
  clearCache: () => req<Settings>('DELETE', '/cache'),
};

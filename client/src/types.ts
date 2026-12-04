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

export interface Featured {
  date: string;
  article?: ArticleSummary;
  mostRead: (ArticleSummary & { views?: number })[];
  onThisDay: OnThisDayEvent[];
  picture?: { title: string; thumbnail: string; description?: string; artist?: string; filePage?: string };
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
  saved: boolean;
  readAt: string | null;
}

export interface TopicSummary {
  id: string;
  name: string;
  tagline: string;
  count: number;
  read: number;
}

export interface TopicDetail {
  id: string;
  name: string;
  tagline: string;
  articles: (ArticleSummary & { read: boolean; saved: boolean })[];
}

export interface LibraryItem {
  title: string;
  description?: string;
  thumbnail?: string;
  saved: boolean;
  readAt: string | null;
  openedAt: string;
}

export type CategoryId = 'laender' | 'geschichte' | 'literatur' | 'kunst' | 'wissenschaft' | 'begriffe' | 'trivia';

export interface Question {
  id: string;
  category: CategoryId;
  prompt: string;
  context?: string;
  options: string[];
  answer: number;
  explanation?: string;
  learnMore?: string;
  lang: 'de' | 'en';
}

export interface QuizCategory {
  id: CategoryId;
  name: string;
  description: string;
  source: string;
  lang: 'de' | 'en';
  answered: number;
  correct: number;
}

export interface PodcastHit {
  title: string;
  author?: string;
  image?: string;
  feedUrl: string;
  genre?: string;
  episodes?: number;
  topic?: string;
}

export interface Podcast {
  id: number;
  feedUrl: string;
  title: string;
  author?: string;
  description?: string;
  image?: string;
  link?: string;
  subscribed: boolean;
  refreshedAt: string | null;
}

export interface Episode {
  id: number;
  podcastId: number;
  podcastTitle?: string;
  podcastImage?: string;
  title: string;
  description?: string;
  audioUrl: string;
  image?: string;
  publishedAt: string | null;
  duration: number | null;
  position: number;
  played: boolean;
}

export interface PodcastDetail extends Podcast {
  episodes: Episode[];
  refreshError?: string;
}

export interface DayActivity {
  day: string;
  quiz: number;
  read: number;
  listenMinutes: number;
}

export interface Stats {
  streak: number;
  today: DayActivity;
  days: DayActivity[];
  totals: { answered: number; correct: number; articlesRead: number; listenMinutes: number };
  quiz: { category: CategoryId; name: string; answered: number; correct: number }[];
}

export interface Settings {
  englishTrivia: boolean;
  cacheEntries: number;
}

export type View =
  | { type: 'home' }
  | { type: 'read' }
  | { type: 'topic'; id: string }
  | { type: 'article'; title: string }
  | { type: 'quiz' }
  | { type: 'quiz-run'; category: CategoryId | 'mixed' | 'mistakes' }
  | { type: 'podcasts' }
  | { type: 'podcast'; id: number }
  | { type: 'stats' }
  | { type: 'settings' };

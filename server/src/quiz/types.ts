import { shuffle } from '../util.js';

export type CategoryId = 'laender' | 'geschichte' | 'literatur' | 'kunst' | 'wissenschaft' | 'begriffe' | 'trivia';

export interface Question {
  /** Stable id (source + key), used to avoid repeats and to track mistakes */
  id: string;
  category: CategoryId;
  prompt: string;
  /** Extra text shown above the options (event text, masked description, ...) */
  context?: string;
  options: string[];
  /** Index of the correct option */
  answer: number;
  /** Shown after answering */
  explanation?: string;
  /** German Wikipedia title for "Mehr dazu lesen" */
  learnMore?: string;
  lang: 'de' | 'en';
}

export interface QuizCategory {
  id: CategoryId;
  name: string;
  description: string;
  source: string;
  lang: 'de' | 'en';
}

export const QUIZ_CATEGORIES: QuizCategory[] = [
  { id: 'laender', name: 'Länder & Hauptstädte', description: 'Hauptstädte, Kontinente, Einwohnerzahlen', source: 'Wikidata', lang: 'de' },
  { id: 'geschichte', name: 'Geschichte', description: 'Was geschah wann? Jahreszahlen raten', source: 'Wikipedia', lang: 'de' },
  { id: 'literatur', name: 'Literatur', description: 'Wer hat dieses Werk geschrieben?', source: 'Wikidata', lang: 'de' },
  { id: 'kunst', name: 'Kunst & Musik', description: 'Berühmte Gemälde und Kompositionen', source: 'Wikidata', lang: 'de' },
  { id: 'wissenschaft', name: 'Chemie', description: 'Elemente, Symbole, Ordnungszahlen', source: 'Wikidata', lang: 'de' },
  { id: 'begriffe', name: 'Begriffe raten', description: 'Wer oder was wird hier beschrieben?', source: 'Wikipedia', lang: 'de' },
  { id: 'trivia', name: 'Trivia (Englisch)', description: 'Bunt gemischte Quizfragen auf Englisch', source: 'Open Trivia DB', lang: 'en' },
];

export const CATEGORY_IDS = QUIZ_CATEGORIES.map((c) => c.id);

export function isCategoryId(v: unknown): v is CategoryId {
  return typeof v === 'string' && (CATEGORY_IDS as string[]).includes(v);
}

/** Builds a question from a correct answer and distractors; options are shuffled. */
export function makeQuestion(
  base: Omit<Question, 'options' | 'answer'>,
  correct: string,
  distractors: string[],
  opts: { sort?: (a: string, b: string) => number } = {},
): Question | null {
  const unique = [...new Set(distractors.filter((d) => d && d !== correct))];
  if (unique.length < 3) return null;
  const options = shuffle([correct, ...shuffle(unique).slice(0, 3)]);
  if (opts.sort) options.sort(opts.sort);
  return { ...base, options, answer: options.indexOf(correct) };
}

/** Calls `factory` until `n` new questions exist (no duplicate ids, nothing from `exclude`). */
export function collect(n: number, exclude: Set<string>, factory: () => Question | null, attempts = n * 15): Question[] {
  const out = new Map<string, Question>();
  for (let i = 0; i < attempts && out.size < n; i++) {
    const q = factory();
    if (q && !exclude.has(q.id) && !out.has(q.id)) out.set(q.id, q);
  }
  return [...out.values()];
}

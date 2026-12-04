import type { ArticleSummary } from '../wiki.js';
import { pick, sample } from '../util.js';
import { collect, makeQuestion, type Question } from './types.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Zelle (Biologie)" -> "Zelle" */
export const baseTitle = (t: string) => t.replace(/\s*\([^)]*\)\s*$/, '').trim();

/** Removes parentheses (incl. nested), e.g. pronunciation and dates after the term. */
function dropParentheses(s: string): string {
  let prev = '';
  while (prev !== s) {
    prev = s;
    s = s.replace(/\s*\([^()]*\)/g, '');
  }
  return s;
}

/**
 * Turns the start of an article into a riddle: the term (and its inflections) become "___".
 * Returns null if nothing useful is left.
 */
export function maskTerm(extract: string, title: string): string | null {
  const sentences = dropParentheses(extract)
    .replace(/\s+/g, ' ')
    .trim()
    .match(/[^.!?]+[.!?]+(\s|$)/g);
  let text = (sentences ?? [extract]).slice(0, 2).join('').trim();
  if (text.length > 360) text = `${text.slice(0, 357).trimEnd()}…`;

  const base = baseTitle(title);
  // the full term first ("Hip-Hop", "The Beatles"), then its longer parts and their inflections
  text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(base)}[\\p{L}\\p{N}]*`, 'giu'), '___');
  const parts = base.split(/[\s-]+/).filter(Boolean);
  const long = parts.filter((w) => w.length >= 4);
  const words = long.length ? long : parts;
  for (const w of words) {
    // A short stem also catches inflections: Demokratie -> Demokrat(isch), Evolution -> Evoluti(onär)
    const stem = w.length >= 7 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w;
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(stem)}[\\p{L}\\p{N}]*`, 'giu'), '___');
  }
  text = text.replace(/___(?:[\s-]+___)+/g, '___');
  return text.replace(/[_\s.,;:]/g, '').length >= 40 ? text : null;
}

export interface TermPool {
  topic: string;
  articles: ArticleSummary[];
}

export function termQuestions(pools: TermPool[], n: number, exclude: Set<string>): Question[] {
  const usable = pools.filter((p) => p.articles.length >= 4);
  if (!usable.length) return [];
  return collect(n, exclude, () => {
    const { articles } = pick(usable);
    const a = pick(articles);
    if (!a.extract) return null;
    const riddle = maskTerm(a.extract, a.title);
    if (!riddle) return null;
    return makeQuestion(
      {
        id: `term:${a.title}`,
        category: 'begriffe',
        prompt: 'Wer oder was ist gemeint?',
        context: riddle,
        explanation: a.description ? `${baseTitle(a.title)}: ${a.description}` : undefined,
        learnMore: a.title,
        lang: 'de',
      },
      baseTitle(a.title),
      sample(articles, 8).map((x) => baseTitle(x.title)),
    );
  });
}

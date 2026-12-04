import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { cached, DAY } from '../cache.js';
import { fetchJson, withQuery } from '../fetch.js';
import { pick, sample } from '../util.js';
import { collect, makeQuestion, type Question } from './types.js';

// Wikidata changes slowly; two weeks of caching keeps the quiz fast and works offline afterwards.
const TTL = 14 * DAY;

interface SparqlResult {
  results?: { bindings?: Record<string, { value: string } | undefined>[] };
}

export async function sparql(src: Sources, query: string) {
  const data = await fetchJson<SparqlResult>(withQuery(src.wikidata, { query, format: 'json' }), {
    timeoutMs: 60_000,
    headers: { Accept: 'application/sparql-results+json' },
  });
  return (data.results?.bindings ?? []).map((b) => {
    const row: Record<string, string> = {};
    for (const [k, v] of Object.entries(b)) if (v) row[k] = v.value;
    return row;
  });
}

const qid = (uri: string | undefined) => uri?.split('/').pop() ?? '';
/** Label service falls back to the Q-id when there is no German label. */
const isLabel = (s: string | undefined): s is string => !!s && !/^Q\d+$/.test(s) && !s.startsWith('http');
/** https://de.wikipedia.org/wiki/Faust_I -> "Faust I" */
export function articleTitle(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const path = new URL(url).pathname;
    if (!path.startsWith('/wiki/')) return undefined;
    return decodeURIComponent(path.slice(6)).replace(/_/g, ' ');
  } catch {
    return undefined;
  }
}

const DE_ARTICLE = '?article schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> .';
const LABELS = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "de". }';

// ---------------------------------------------------------------- countries

export interface Country {
  id: string;
  name: string;
  capital?: string;
  continent?: string;
  population?: number;
  article?: string;
}

export const COUNTRIES_QUERY = `
SELECT ?item ?itemLabel ?capitalLabel ?continentLabel ?population ?article WHERE {
  ?item wdt:P31 wd:Q3624078 .
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q3024240 . }
  OPTIONAL { ?item wdt:P36 ?capital . }
  OPTIONAL { ?item wdt:P30 ?continent . }
  OPTIONAL { ?item wdt:P1082 ?population . }
  OPTIONAL { ${DE_ARTICLE} }
  ${LABELS}
}`;

export function loadCountries(db: DB, src: Sources): Promise<Country[]> {
  return cached(db, 'wd:countries', TTL, async () => {
    const rows = await sparql(src, COUNTRIES_QUERY);
    const byId = new Map<string, { name: string; capitals: Set<string>; continents: Set<string>; population: number; article?: string }>();
    for (const r of rows) {
      if (!isLabel(r.itemLabel)) continue;
      const id = qid(r.item);
      let c = byId.get(id);
      if (!c) byId.set(id, (c = { name: r.itemLabel, capitals: new Set(), continents: new Set(), population: 0 }));
      if (isLabel(r.capitalLabel)) c.capitals.add(r.capitalLabel);
      if (isLabel(r.continentLabel)) c.continents.add(r.continentLabel);
      const pop = Number(r.population);
      if (Number.isFinite(pop) && pop > c.population) c.population = pop;
      c.article ??= articleTitle(r.article);
    }
    return [...byId.entries()].map(([id, c]) => ({
      id,
      name: c.name,
      // countries with several capitals or continents make ambiguous questions
      capital: c.capitals.size === 1 ? [...c.capitals][0] : undefined,
      continent: c.continents.size === 1 ? [...c.continents][0] : undefined,
      population: c.population || undefined,
      article: c.article,
    }));
  });
}

const OCEANIA = new Set(['Australien', 'Ozeanien', 'Australien und Ozeanien']);

function formatPeople(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2).replace('.', ',')} Mrd.`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} Mio.`;
  return n.toLocaleString('de-DE');
}

export function countryQuestions(countries: Country[], n: number, exclude: Set<string>): Question[] {
  const withCapital = countries.filter((c) => c.capital && c.capital !== c.name);
  const withContinent = countries.filter((c) => c.continent);
  const continents = [...new Set(withContinent.map((c) => c.continent!))];
  const withPop = countries.filter((c) => c.population);

  const capital = (): Question | null => {
    if (withCapital.length < 4) return null;
    const c = pick(withCapital);
    return makeQuestion(
      {
        id: `cap:${c.id}`,
        category: 'laender',
        prompt: `Was ist die Hauptstadt von ${c.name}?`,
        explanation: `${c.capital} ist die Hauptstadt von ${c.name}.`,
        learnMore: c.article,
        lang: 'de',
      },
      c.capital!,
      sample(withCapital, 8).map((x) => x.capital!),
    );
  };

  const continent = (): Question | null => {
    if (continents.length < 4) return null;
    const c = pick(withContinent);
    const others = continents.filter((x) => !(OCEANIA.has(c.continent!) && OCEANIA.has(x)));
    return makeQuestion(
      {
        id: `cont:${c.id}`,
        category: 'laender',
        prompt: `Auf welchem Kontinent liegt ${c.name}?`,
        learnMore: c.article,
        lang: 'de',
      },
      c.continent!,
      others,
    );
  };

  const population = (): Question | null => {
    if (withPop.length < 4) return null;
    const four = sample(withPop, 4).sort((a, b) => b.population! - a.population!);
    if (four[0].population! < four[1].population! * 1.3) return null;
    const top = four[0];
    return makeQuestion(
      {
        id: `pop:${four.map((c) => c.id).sort().join('-')}`,
        category: 'laender',
        prompt: 'Welches dieser Länder hat die meisten Einwohner?',
        explanation: four.map((c) => `${c.name}: ${formatPeople(c.population!)}`).join(' · '),
        learnMore: top.article,
        lang: 'de',
      },
      top.name,
      four.slice(1).map((c) => c.name),
    );
  };

  return collect(n, exclude, () => {
    const r = Math.random();
    return r < 0.55 ? capital() : r < 0.8 ? continent() : population();
  });
}

// ---------------------------------------------------------------- works (books, paintings, music)

export interface Work {
  id: string;
  title: string;
  creator: string;
  article?: string;
}

export type WorkKind = 'literatur' | 'gemaelde' | 'musik';

export const WORK_QUERIES: Record<WorkKind, string> = {
  literatur: `
SELECT ?item ?itemLabel ?creatorLabel ?article WHERE {
  VALUES ?type { wd:Q7725634 wd:Q8261 wd:Q25379 wd:Q5185279 wd:Q49084 }
  ?item wdt:P31 ?type ; wdt:P50 ?creator ; wikibase:sitelinks ?links .
  FILTER(?links >= 30)
  ${DE_ARTICLE}
  ${LABELS}
} LIMIT 1500`,
  gemaelde: `
SELECT ?item ?itemLabel ?creatorLabel ?article WHERE {
  ?item wdt:P31 wd:Q3305213 ; wdt:P170 ?creator ; wikibase:sitelinks ?links .
  FILTER(?links >= 20)
  ${DE_ARTICLE}
  ${LABELS}
} LIMIT 1500`,
  musik: `
SELECT ?item ?itemLabel ?creatorLabel ?article WHERE {
  VALUES ?type { wd:Q1344 wd:Q9734 wd:Q207628 wd:Q105543609 wd:Q2743 }
  ?item wdt:P31 ?type ; wdt:P86 ?creator ; wikibase:sitelinks ?links .
  FILTER(?links >= 25)
  ${DE_ARTICLE}
  ${LABELS}
} LIMIT 1500`,
};

const UNKNOWN_CREATOR = /^(anonym|unbekannt|unknown)/i;

export function loadWorks(db: DB, src: Sources, kind: WorkKind): Promise<Work[]> {
  return cached(db, `wd:works:${kind}`, TTL, async () => {
    const rows = await sparql(src, WORK_QUERIES[kind]);
    const byId = new Map<string, { title: string; creators: Set<string>; article?: string }>();
    for (const r of rows) {
      if (!isLabel(r.itemLabel) || !isLabel(r.creatorLabel) || UNKNOWN_CREATOR.test(r.creatorLabel)) continue;
      const id = qid(r.item);
      let w = byId.get(id);
      if (!w) byId.set(id, (w = { title: r.itemLabel, creators: new Set() }));
      w.creators.add(r.creatorLabel);
      w.article ??= articleTitle(r.article);
    }
    const out: Work[] = [];
    for (const [id, w] of byId) {
      if (w.creators.size !== 1) continue; // co-authored works make ambiguous questions
      const creator = [...w.creators][0];
      // "Goethes Faust"-style titles would give the answer away
      const surnames = creator.split(/\s+/).filter((p) => p.length >= 4);
      if (surnames.some((s) => w.title.toLocaleLowerCase('de').includes(s.toLocaleLowerCase('de')))) continue;
      out.push({ id, title: w.title, creator, article: w.article });
    }
    return out;
  });
}

const VERB: Record<WorkKind, string> = { literatur: 'schrieb', gemaelde: 'malte', musik: 'komponierte' };

export function workQuestions(
  pools: { kind: WorkKind; works: Work[] }[],
  category: 'literatur' | 'kunst',
  n: number,
  exclude: Set<string>,
): Question[] {
  const usable = pools.filter((p) => new Set(p.works.map((w) => w.creator)).size >= 4);
  if (!usable.length) return [];
  return collect(n, exclude, () => {
    const { kind, works } = pick(usable);
    const w = pick(works);
    return makeQuestion(
      {
        id: `${kind}:${w.id}`,
        category,
        prompt: `Wer ${VERB[kind]} „${w.title}“?`,
        explanation: `„${w.title}“ stammt von ${w.creator}.`,
        learnMore: w.article,
        lang: 'de',
      },
      w.creator,
      sample(works, 12).map((x) => x.creator),
    );
  });
}

// ---------------------------------------------------------------- chemical elements

export interface Element {
  id: string;
  name: string;
  symbol: string;
  number: number;
  article?: string;
}

export const ELEMENTS_QUERY = `
SELECT ?item ?itemLabel ?symbol ?number ?article WHERE {
  ?item wdt:P31 wd:Q11344 ; wdt:P246 ?symbol ; wdt:P1086 ?number .
  FILTER(?number <= 92)
  OPTIONAL { ${DE_ARTICLE} }
  ${LABELS}
}`;

export function loadElements(db: DB, src: Sources): Promise<Element[]> {
  return cached(db, 'wd:elements', TTL, async () => {
    const rows = await sparql(src, ELEMENTS_QUERY);
    const byNumber = new Map<number, Element>();
    for (const r of rows) {
      const number = Number(r.number);
      if (!isLabel(r.itemLabel) || !r.symbol || !Number.isInteger(number) || byNumber.has(number)) continue;
      byNumber.set(number, { id: qid(r.item), name: r.itemLabel, symbol: r.symbol, number, article: articleTitle(r.article) });
    }
    return [...byNumber.values()].sort((a, b) => a.number - b.number);
  });
}

export function elementQuestions(elements: Element[], n: number, exclude: Set<string>): Question[] {
  if (elements.length < 10) return [];
  const light = elements.filter((e) => e.number <= 30);
  return collect(n, exclude, () => {
    const r = Math.random();
    if (r < 0.4) {
      const e = pick(elements);
      return makeQuestion(
        {
          id: `el-name:${e.id}`,
          category: 'wissenschaft',
          prompt: `Welches chemische Element hat das Symbol „${e.symbol}“?`,
          explanation: `${e.symbol} steht für ${e.name} (Ordnungszahl ${e.number}).`,
          learnMore: e.article,
          lang: 'de',
        },
        e.name,
        sample(elements, 8).map((x) => x.name),
      );
    }
    if (r < 0.8) {
      const e = pick(elements);
      return makeQuestion(
        {
          id: `el-sym:${e.id}`,
          category: 'wissenschaft',
          prompt: `Welches Symbol hat das Element ${e.name}?`,
          explanation: `${e.name}: ${e.symbol}, Ordnungszahl ${e.number}.`,
          learnMore: e.article,
          lang: 'de',
        },
        e.symbol,
        sample(elements, 8).map((x) => x.symbol),
      );
    }
    if (light.length < 4) return null;
    const e = pick(light.filter((x) => x.number <= 20));
    if (!e) return null;
    return makeQuestion(
      {
        id: `el-num:${e.id}`,
        category: 'wissenschaft',
        prompt: `Welches Element hat die Ordnungszahl ${e.number}?`,
        explanation: `Ordnungszahl ${e.number} heißt: ${e.number} Protonen im Kern. Das ist ${e.name}.`,
        learnMore: e.article,
        lang: 'de',
      },
      e.name,
      sample(light, 8).map((x) => x.name),
    );
  });
}

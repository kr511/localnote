import type { DB } from '../db.js';
import type { Sources } from '../sources.js';
import { readCache } from '../cache.js';
import { loadCountries, loadElements, loadWorks } from './wikidata.js';

/**
 * Loads the Wikidata pools one after another (the query service dislikes parallel bursts).
 * Only fills what is missing; regular refreshes happen when a quiz needs them.
 */
export async function warmUp(db: DB, src: Sources): Promise<void> {
  const steps: [string, () => Promise<unknown>][] = [
    ['wd:countries', () => loadCountries(db, src)],
    ['wd:elements', () => loadElements(db, src)],
    ['wd:works:literatur', () => loadWorks(db, src, 'literatur')],
    ['wd:works:gemaelde', () => loadWorks(db, src, 'gemaelde')],
    ['wd:works:musik', () => loadWorks(db, src, 'musik')],
  ];
  for (const [key, load] of steps) {
    if (readCache(db, key)) continue;
    try {
      await load();
    } catch {
      return; // offline or service down: try again on the next start
    }
  }
}

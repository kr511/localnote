/** Base URLs of the online sources. Tests swap them for a local fake server. */
export interface Sources {
  /** German Wikipedia (action API under /w/api.php, REST under /api/rest_v1) */
  wikipedia: string;
  /** Wikidata SPARQL endpoint */
  wikidata: string;
  /** Open Trivia DB (English questions) */
  opentdb: string;
  /** Apple's public iTunes Search API, used to find podcasts */
  itunes: string;
}

export const DEFAULT_SOURCES: Sources = {
  wikipedia: 'https://de.wikipedia.org',
  wikidata: 'https://query.wikidata.org/sparql',
  opentdb: 'https://opentdb.com',
  itunes: 'https://itunes.apple.com',
};

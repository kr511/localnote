import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Sources } from '../src/sources.js';

/**
 * One local HTTP server that imitates every online source Kopfsache uses:
 * Wikipedia (action API + REST feeds), Wikidata SPARQL, Open Trivia DB, iTunes Search and RSS feeds.
 * Shapes follow the real APIs, data is made up.
 */
export interface FakeUpstream {
  url: string;
  sources: Sources;
  requests: string[];
  /** true: every request is cut off (simulates being offline) */
  down: boolean;
  /** Open Trivia DB response_code (5 = rate limited) */
  triviaCode: number;
  close: () => Promise<void>;
}

const sparqlRow = (o: Record<string, string | number | undefined>) =>
  Object.fromEntries(
    Object.entries(o)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, { type: 'literal', value: String(v) }]),
  );
const wd = (id: string) => `http://www.wikidata.org/entity/${id}`;
const dewiki = (t: string) => `https://de.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`;

export const COUNTRIES = [
  ['Q183', 'Deutschland', 'Berlin', 'Europa', 83_000_000],
  ['Q142', 'Frankreich', 'Paris', 'Europa', 68_000_000],
  ['Q38', 'Italien', 'Rom', 'Europa', 59_000_000],
  ['Q17', 'Japan', 'Tokio', 'Asien', 125_000_000],
  ['Q148', 'Volksrepublik China', 'Peking', 'Asien', 1_410_000_000],
  ['Q668', 'Indien', 'Neu-Delhi', 'Asien', 1_420_000_000],
  ['Q155', 'Brasilien', 'Brasília', 'Südamerika', 203_000_000],
  ['Q414', 'Argentinien', 'Buenos Aires', 'Südamerika', 46_000_000],
  ['Q16', 'Kanada', 'Ottawa', 'Nordamerika', 40_000_000],
  ['Q96', 'Mexiko', 'Mexiko-Stadt', 'Nordamerika', 129_000_000],
  ['Q115', 'Äthiopien', 'Addis Abeba', 'Afrika', 126_000_000],
  ['Q114', 'Kenia', 'Nairobi', 'Afrika', 55_000_000],
  ['Q408', 'Australien', 'Canberra', 'Australien', 26_000_000],
  ['Q664', 'Neuseeland', 'Wellington', 'Ozeanien', 5_000_000],
] as const;

function countryRows() {
  const rows: object[] = [];
  for (const [id, name, capital, continent, pop] of COUNTRIES) {
    rows.push(sparqlRow({ item: wd(id), itemLabel: name, capitalLabel: capital, continentLabel: continent, population: pop, article: dewiki(name) }));
  }
  // two capitals and two continents: must never become a question
  rows.push(sparqlRow({ item: wd('Q258'), itemLabel: 'Südafrika', capitalLabel: 'Pretoria', continentLabel: 'Afrika', population: 60_000_000 }));
  rows.push(sparqlRow({ item: wd('Q258'), itemLabel: 'Südafrika', capitalLabel: 'Kapstadt', continentLabel: 'Afrika', population: 59_000_000 }));
  rows.push(sparqlRow({ item: wd('Q159'), itemLabel: 'Russland', capitalLabel: 'Moskau', continentLabel: 'Europa', population: 146_000_000 }));
  rows.push(sparqlRow({ item: wd('Q159'), itemLabel: 'Russland', capitalLabel: 'Moskau', continentLabel: 'Asien', population: 146_000_000 }));
  // no German label: skipped
  rows.push(sparqlRow({ item: wd('Q999999'), itemLabel: 'Q999999', capitalLabel: 'Irgendwo' }));
  return rows;
}

const BOOKS = [
  ['Q1', 'Faust. Eine Tragödie', 'Johann Wolfgang von Goethe'],
  ['Q2', 'Der Prozess', 'Franz Kafka'],
  ['Q3', 'Die Räuber', 'Friedrich Schiller'],
  ['Q4', 'Hamlet', 'William Shakespeare'],
  ['Q5', '1984', 'George Orwell'],
  ['Q6', 'Krieg und Frieden', 'Lew Tolstoi'],
  ['Q7', 'Don Quijote', 'Miguel de Cervantes'],
  ['Q8', 'Der Steppenwolf', 'Hermann Hesse'],
];
const PAINTINGS = [
  ['P1', 'Mona Lisa', 'Leonardo da Vinci'],
  ['P2', 'Die Sternennacht', 'Vincent van Gogh'],
  ['P3', 'Guernica', 'Pablo Picasso'],
  ['P4', 'Das Mädchen mit dem Perlenohrring', 'Jan Vermeer'],
  ['P5', 'Der Schrei', 'Edvard Munch'],
  ['P6', 'Die Nachtwache', 'Rembrandt van Rijn'],
];
const MUSIC = [
  ['M1', 'Die Zauberflöte', 'Wolfgang Amadeus Mozart'],
  ['M2', '9. Sinfonie', 'Ludwig van Beethoven'],
  ['M3', 'Die vier Jahreszeiten', 'Antonio Vivaldi'],
  ['M4', 'Carmen', 'Georges Bizet'],
  ['M5', 'Der Ring des Nibelungen', 'Richard Wagner'],
];

function workRows(list: string[][]) {
  return list.map(([id, title, creator]) => sparqlRow({ item: wd(id), itemLabel: title, creatorLabel: creator, article: dewiki(title) }));
}

function bookRows() {
  return [
    ...workRows(BOOKS),
    // co-authored: skipped
    sparqlRow({ item: wd('Q50'), itemLabel: 'Das Kommunistische Manifest', creatorLabel: 'Karl Marx', article: dewiki('Manifest') }),
    sparqlRow({ item: wd('Q50'), itemLabel: 'Das Kommunistische Manifest', creatorLabel: 'Friedrich Engels', article: dewiki('Manifest') }),
    // author's name in the title: skipped
    sparqlRow({ item: wd('Q51'), itemLabel: 'Buddenbrooks von Thomas Mann', creatorLabel: 'Thomas Mann' }),
  ];
}

const ELEMENTS = [
  'H Wasserstoff', 'He Helium', 'Li Lithium', 'Be Beryllium', 'B Bor', 'C Kohlenstoff', 'N Stickstoff', 'O Sauerstoff',
  'F Fluor', 'Ne Neon', 'Na Natrium', 'Mg Magnesium', 'Al Aluminium', 'Si Silicium', 'P Phosphor', 'S Schwefel',
  'Cl Chlor', 'Ar Argon', 'K Kalium', 'Ca Calcium', 'Fe Eisen', 'Au Gold',
];
function elementRows() {
  return ELEMENTS.map((e, i) => {
    const [symbol, name] = e.split(' ');
    const number = symbol === 'Fe' ? 26 : symbol === 'Au' ? 79 : i + 1;
    return sparqlRow({ item: wd(`E${number}`), itemLabel: name, symbol, number, article: dewiki(name) });
  });
}

export const MOON_EXTRACT = [
  'Der Mond ist der einzige natürliche Satellit der Erde.',
  'Sein Durchmesser beträgt etwa ein Viertel des Erddurchmessers.',
  '',
  '',
  '== Entstehung ==',
  'Der Mond entstand vermutlich durch eine Kollision {\\displaystyle E=mc^{2}} vor 4,5 Milliarden Jahren.',
  '',
  '== Bahn ==',
  '',
  '=== Umlaufzeit ===',
  'Ein Umlauf dauert rund 27,3 Tage .',
  '',
  '== Leere Überschrift ==',
  '',
  '== Literatur ==',
  'Max Mustermann: Der Mond. 2020.',
  '=== Fachliteratur ===',
  'Noch ein Buch.',
  '',
  '== Weblinks ==',
  'Mond bei der NASA',
].join('\n');

function actionApi(params: URLSearchParams, base: string) {
  if (params.get('list') === 'random') return { query: { random: [{ id: 1, ns: 0, title: 'Zufallsartikel' }] } };

  if (params.get('generator') === 'search') {
    const q = params.get('gsrsearch') ?? '';
    return {
      query: {
        pages: [
          { pageid: 3, title: `${q} (Begriffsklärung)`, index: 3 },
          { pageid: 1, title: q, index: 1, description: `Treffer zu ${q}`, thumbnail: { source: `${base}/img/1.jpg` } },
          { pageid: 2, title: `${q}geschichte`, index: 2 },
        ],
      },
    };
  }

  const titles = (params.get('titles') ?? '').split('|').filter(Boolean);
  if (params.get('exintro')) {
    // batch of summaries; "Licht" is a redirect, "Rad" does not exist
    const redirects = titles.includes('Licht') ? [{ from: 'Licht', to: 'Licht (Physik)' }] : undefined;
    const pages = titles.map((t) => {
      if (t === 'Rad') return { title: t, missing: true };
      const title = t === 'Licht' ? 'Licht (Physik)' : t;
      return {
        pageid: title.length,
        title,
        description: `Beschreibung von ${title}`,
        extract: `${title} (lateinisch Testum) ist ein wichtiger Begriff, über den es sehr viel Wissenswertes zu erzählen gibt. Das Thema ${title} beschäftigt Menschen seit Jahrhunderten. Ein dritter Satz.`,
        thumbnail: { source: `${base}/img/${encodeURIComponent(title)}.jpg` },
      };
    });
    return { query: { redirects, pages } };
  }

  const title = titles[0];
  if (title === 'Gibtsnicht') return { query: { pages: [{ title, missing: true }] } };
  return {
    query: {
      pages: [
        {
          pageid: 42,
          title,
          extract: title === 'Mond' ? MOON_EXTRACT : `${title} ist ein Artikel.\n\n== Abschnitt ==\nText über ${title}.`,
          description: `Beschreibung von ${title}`,
          thumbnail: { source: `${base}/img/thumb.jpg` },
          original: { source: `${base}/img/original.jpg` },
          fullurl: dewiki(title),
        },
      ],
    },
  };
}

function featured(base: string) {
  const summary = (t: string, extra: object = {}) => ({
    type: 'standard',
    title: t.replace(/ /g, '_'),
    titles: { canonical: t.replace(/ /g, '_'), normalized: t, display: `<i>${t}</i>` },
    description: `Beschreibung ${t}`,
    extract: `${t} ist interessant.`,
    thumbnail: { source: `${base}/img/${encodeURIComponent(t)}.jpg` },
    ...extra,
  });
  return {
    tfa: summary('Artikel des Tages'),
    mostread: {
      date: '2026-12-03Z',
      articles: [summary('Hauptseite', { views: 999999 }), summary('Beliebt', { views: 5000 }), summary('Auch beliebt', { views: 4000 })],
    },
    image: {
      title: 'Datei:Schöner_Berg.jpg',
      thumbnail: { source: `${base}/img/berg.jpg` },
      description: { text: 'Ein Berg im Nebel' },
      artist: { html: '<a href="x">Max Muster</a>' },
      file_page: 'https://commons.wikimedia.org/wiki/File:Berg.jpg',
    },
    onthisday: [
      { text: 'Etwas Altes passiert.', year: 1800, pages: [summary('Altes Ereignis')] },
      { text: 'Etwas Neues passiert.', year: 2001, pages: [summary('Neues Ereignis')] },
    ],
  };
}

function onThisDay(mm: string, dd: string) {
  return {
    events: [
      { text: `Am ${dd}.${mm}. wird die Berliner Mauer geöffnet und viele Menschen feiern.`, year: 1989, pages: [{ title: 'Berliner_Mauer', titles: { normalized: 'Berliner Mauer' } }] },
      { text: 'Die erste Mondlandung gelingt mit Apollo 11 und zwei Astronauten.', year: 1969, pages: [{ title: 'Apollo_11', titles: { normalized: 'Apollo 11' } }] },
      { text: 'Im Jahr 1492 erreicht Kolumbus Amerika, schreibt die Chronik.', year: 1492, pages: [] },
      { text: 'Ein sehr altes Ereignis, über das wenig bekannt ist.', year: 800, pages: [] },
      { text: 'Die Französische Nationalversammlung tagt zum ersten Mal.', year: 1789, pages: [] },
    ],
  };
}

const enc = encodeURIComponent;
function trivia(code: number) {
  if (code !== 0) return { response_code: code, results: [] };
  const results = Array.from({ length: 6 }, (_, i) => ({
    type: 'multiple',
    difficulty: 'easy',
    category: enc('General Knowledge'),
    question: enc(`What is question number ${i} & why?`),
    correct_answer: enc(`Right ${i}`),
    incorrect_answers: [enc(`Wrong A${i}`), enc(`Wrong B${i}`), enc(`Wrong C${i}`)],
  }));
  return { response_code: 0, results };
}

function itunes(term: string, base: string) {
  const slug = term.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    resultCount: 3,
    results: [
      { collectionName: `Ganz anderer Podcast`, artistName: 'Jemand', feedUrl: `${base}/feeds/other.xml`, artworkUrl600: `${base}/img/o.jpg` },
      { collectionName: `${term} - Der Podcast`, artistName: 'Sender', feedUrl: `${base}/feeds/${slug}.xml`, artworkUrl600: `${base}/img/${slug}.jpg`, primaryGenreName: 'Wissenschaft', trackCount: 120 },
      { collectionName: `${term} ohne Feed` },
    ],
  };
}

export function rss(base: string, title = 'Test-Podcast') {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>${title}</title>
  <link>https://example.org/podcast</link>
  <description><![CDATA[<p>Ein <b>Podcast</b> über Wissen &amp; mehr.</p>]]></description>
  <itunes:author>Radio Beispiel</itunes:author>
  <itunes:image href="${base}/img/cover.jpg"/>
  <item>
    <title>Folge 1: Der Anfang</title>
    <guid isPermaLink="false">ep-1</guid>
    <pubDate>Mon, 01 Dec 2025 06:00:00 +0100</pubDate>
    <enclosure url="${base}/audio/1.mp3" type="audio/mpeg" length="1000"/>
    <itunes:duration>1:02:03</itunes:duration>
    <description>Erste &lt;b&gt;Folge&lt;/b&gt;</description>
  </item>
  <item>
    <title>Folge 3: Ganz neu</title>
    <guid>https://example.org/ep-3</guid>
    <pubDate>Wed, 03 Dec 2025 06:00:00 +0100</pubDate>
    <enclosure url="${base}/audio/3.m4a" type="audio/x-m4a" length="1000"/>
    <itunes:duration>45:30</itunes:duration>
    <content:encoded><![CDATA[<p>Mit <a href="https://x">Link</a></p><p>Zweiter Absatz</p>]]></content:encoded>
  </item>
  <item>
    <title>Folge 2: Mitte</title>
    <pubDate>Tue, 02 Dec 2025 06:00:00 +0100</pubDate>
    <enclosure url="${base}/audio/2.mp3" type="audio/mpeg" length="1000"/>
    <itunes:duration>1800</itunes:duration>
  </item>
  <item>
    <title>Ohne Audio</title>
    <guid>no-audio</guid>
  </item>
</channel>
</rss>`;
}

export async function startFakeUpstream(): Promise<FakeUpstream> {
  const state: FakeUpstream = {
    url: '',
    sources: { wikipedia: '', wikidata: '', opentdb: '', itunes: '' },
    requests: [],
    down: false,
    triviaCode: 0,
    close: async () => {},
  };

  const server = http.createServer((req, res) => {
    const u = new URL(req.url ?? '/', state.url);
    state.requests.push(`${u.pathname}${u.search}`);
    if (state.down) {
      req.socket.destroy();
      return;
    }
    const json = (body: unknown) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    const p = u.pathname;
    let m: RegExpExecArray | null;

    if (p === '/w/api.php') return json(actionApi(u.searchParams, state.url));
    if (/^\/api\/rest_v1\/feed\/featured\/\d{4}\/\d\d\/\d\d$/.test(p)) return json(featured(state.url));
    if ((m = /^\/api\/rest_v1\/feed\/onthisday\/events\/(\d\d)\/(\d\d)$/.exec(p))) return json(onThisDay(m[1], m[2]));
    if (p === '/sparql') {
      const q = u.searchParams.get('query') ?? '';
      let bindings: object[] = [];
      if (q.includes('Q3624078')) bindings = countryRows();
      else if (q.includes('P50')) bindings = bookRows();
      else if (q.includes('Q3305213')) bindings = workRows(PAINTINGS);
      else if (q.includes('P86')) bindings = workRows(MUSIC);
      else if (q.includes('Q11344')) bindings = elementRows();
      return json({ head: { vars: [] }, results: { bindings } });
    }
    if (p === '/api.php') return json(trivia(state.triviaCode));
    if (p === '/search') return json(itunes(u.searchParams.get('term') ?? '', state.url));
    if (p === '/feeds/broken.xml') {
      res.setHeader('Content-Type', 'text/html');
      res.end('<html><body>Kein Feed</body></html>');
      return;
    }
    if ((m = /^\/feeds\/(.+)\.xml$/.exec(p))) {
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.end(rss(state.url, `Feed ${m[1]}`));
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });

  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.sources = { wikipedia: state.url, wikidata: `${state.url}/sparql`, opentdb: state.url, itunes: state.url };
  state.close = () =>
    new Promise((r) => {
      server.closeAllConnections();
      server.close(() => r());
    });
  return state;
}

# Kopfsache

Desktop-App (Windows-.exe) für Allgemeinwissen: Quizfragen aus Wikidata/Wikipedia (+ optional englische Open Trivia DB), Wikipedia-Artikel zum Lesen und echte Wissens-Podcasts per RSS. Helles, ruhiges Design. Kein Login; der Fortschritt liegt lokal in einer SQLite-Datei (`kopfsache.db`), Inhalte kommen online und werden zwischengespeichert.

Das Repo hieß früher LocalNote (Notizen + Karteikarten + FSRS). Diese App wurde komplett ersetzt; der alte Stand liegt in der Git-Historie. Technik und .exe-Pipeline sind geblieben.

## Startbefehle

```bash
npm install          # einmalig, installiert Server + Client (npm workspaces)
npm run dev          # startet API (Port 3001) + Vite (Port 5173) parallel, App: http://localhost:5173
npm start            # Produktion: baut den Client und startet nur den Server, App: http://localhost:3001
npm test             # Server-Tests (Vitest + Supertest, In-Memory-DB, Fake-Upstream)
npm run typecheck    # TypeScript-Check für Server und Client
npm run build        # Client-Build nach client/dist
npm run desktop      # Desktop-App (Electron) starten
npm run dist:win     # Windows-.exe bauen (Setup + portable) nach desktop/release/
```

Umgebungsvariablen (alle optional):

| Variable | Default | Zweck |
| --- | --- | --- |
| `PORT` | `3001` | Port des API-Servers |
| `KOPFSACHE_DB` | `./kopfsache.db` (Repo-Root), in der App `%APPDATA%\Kopfsache\kopfsache.db` | Pfad zur SQLite-Datei |

## Architektur

```
Browser / Electron-Fenster (React + Vite + Tailwind)
   │  fetch /api/*   (Vite-Proxy im Dev, gleicher Origin in Prod/Desktop)
   ▼
Express-Server (TypeScript, tsx)  ──►  Wikipedia, Wikidata, Open Trivia DB, iTunes-Suche, RSS-Feeds
   │  better-sqlite3 (synchron, eine Verbindung, WAL)
   ▼
kopfsache.db  (Fortschritt + http_cache)
```

- **Monorepo mit npm workspaces**: `server/` und `client/`. Root-`package.json` hat nur Orchestrierung (`concurrently`).
- **Nur localhost**: Der Server bindet an `127.0.0.1`, weil es keine Authentifizierung gibt.
- **Alle Online-Zugriffe laufen über den Server**, nie direkt aus dem Client (Ausnahme: Bilder von `upload.wikimedia.org`/Podcast-Covern und das Audio-Streaming im `<audio>`-Element).
- **Quellen austauschbar**: `server/src/sources.ts` (`Sources` mit Basis-URLs). `createApp(db, sources)` nimmt Overrides, die Tests zeigen alles auf einen Fake-Server.
- **Fetch** (`fetch.ts`): `fetchText`/`fetchJson` mit Timeout (Default 20 s, Wikidata 60 s), Größenlimit (15 MB), generischem User-Agent (keine persönlichen Daten) und freundlichen Fehlern: `503 offline`, `504 timeout`, `502 upstream_error` jeweils mit `code`.
- **Cache** (`cache.ts`): `cached(db, key, ttl, load)` speichert Antworten in `http_cache`. Ist der Eintrag abgelaufen und der Abruf scheitert, kommt die alte Kopie (offline-tauglich). Gleiche gleichzeitige Abrufe werden zusammengelegt. TTLs: Artikel 7 Tage, Featured 3 h, Themen 7 Tage, Wikidata-Datensätze 14 Tage, „Was geschah“ 30 Tage, Trivia-Pool 12 h, Podcast-Suche 1 Tag.
- **Warm-up**: `startServer()` lädt nach 3 s im Hintergrund die Wikidata-Datensätze vor (`quiz/warmup.ts`), damit das erste Quiz schnell ist. Abschaltbar mit `warmUp: false`.
- **Aktivität** (`activity.ts`): Tabelle `activity` pro Tag und Art (quiz/read/listen). Ein Tag zählt für die Serie, wenn eine Frage beantwortet, ein Artikel gelesen oder mindestens 60 s gehört wurde.

### Quiz

- Kategorien (`quiz/types.ts`): `laender`, `geschichte`, `literatur`, `kunst`, `wissenschaft` (Chemie), `begriffe`, `trivia` (Englisch, `lang: 'en'`).
- Generatoren:
  - `quiz/wikidata.ts`: SPARQL gegen Wikidata. Länder (Hauptstadt, Kontinent, Einwohnervergleich mit ≥ 1,3× Abstand), Werke (Literatur P50, Gemälde P170, Musik P86), chemische Elemente. Mehrdeutiges fliegt raus (mehrere Hauptstädte/Kontinente, mehrere Urheber, Urheber-Name im Werktitel, „anonym“).
  - `quiz/history.ts`: Wikipedia-Feed „Was geschah am …“ (heute + 2 Zufallstage), Jahr ≥ 1000, Antwortoptionen sortiert.
  - `quiz/terms.ts`: „Begriffe raten“. `maskTerm()` schwärzt den Titel (ganzer Begriff zuerst, dann Wortteile + Flexionen) im Wikipedia-Anfang der kuratierten Themenartikel. Der Regressionstest prüft das über alle kuratierten Titel.
  - `quiz/trivia.ts`: Open Trivia DB, Pool wächst bis 1500 Fragen.
- `buildQuiz()` mischt round-robin über die Kategorien („Bunt gemischt“, Trivia nur mit Einstellung `english_trivia = '1'`), schließt Fragen aus, die in den letzten 7 Tagen richtig beantwortet wurden, und füllt notfalls ohne Ausschluss auf.
- Antworten speichert `quiz_answers` inkl. kompletter Frage als JSON. **Fehler** = Fragen, deren letzte Antwort falsch war; `getMistakes()` mischt die Optionen neu (außer Geschichte, die bleibt sortiert).
- Der Server prüft beim Speichern die Frage (`parseQuestion`), vertraut dem Client aber bei `correct` nicht: richtig ist `chosen === question.answer`.

### Lesen

- `wiki.ts`: Artikel über die Action-API (TextExtracts als Klartext mit `== Abschnitt ==`), zerlegt in Einleitung + Abschnitte; Literatur, Weblinks, Einzelnachweise usw. werden ausgelassen, Formel-Reste entfernt. Featured-Feed (Artikel des Tages, Meistgelesen, Heute vor … Jahren, Bild des Tages), Suche, Zufallsartikel.
- `topics.ts`: sechs Themenwelten mit kuratierten Titeln (deutsche Wikipedia).
- `library.ts`: geöffnete/gemerkte/gelesene Artikel. „Gelesen“ zählt einmal pro Artikel als Aktivität.

### Podcasts

- `podcasts.ts`: Suche über die iTunes Search API (`country=DE`, nur Treffer mit `feedUrl`), Empfehlungsliste deutscher Wissens-Podcasts (per Namensabgleich aufgelöst), RSS-Parsing mit `fast-xml-parser` (Audio-Enclosure, max. 300 Folgen, neueste zuerst).
- Feeds werden upserted; Position und „gehört“ bleiben beim Aktualisieren erhalten. Die Podcast-Seite lädt den Feed neu, wenn er älter als 30 Min ist (`?refresh=1` erzwingt es); `/podcasts/home` aktualisiert Abos, die älter als 2 h sind.
- Der Client meldet alle 10 s die Position (`PUT /episodes/:id/progress`) plus die tatsächlich gehörten Sekunden (`listened`, max. 300 pro Meldung) für die Statistik.

### Client

- Kein Router: `App.tsx` hält einen View-Stack (`nav.go/back`), Hauptbereiche setzen ihn zurück. Zurück mit `Alt+←` oder Maus-Zurück.
- `lib/player.tsx`: globaler Player (ein `<audio>`), Tempo in `localStorage`, Media Session (Tasten am Keyboard/Headset). Leertaste = Pause/Weiter, außer in Textfeldern und im Quiz (`[data-quiz-active]`).
- `lib/useAsync.ts`: kleiner Lade-Hook (`data/error/loading/reload/setData`).
- `components/ui.tsx`: gemeinsame Bausteine (Karten, Buttons, Skeletons, `ErrorNote` mit Offline-Hinweis, `Thumb` mit Fallback, Toasts).

## Desktop-App (Windows-.exe)

- `desktop/` ist **kein** npm-Workspace, sondern ein eigenständiges Paket mit eigener `package-lock.json` (Electron, electron-builder, esbuild, better-sqlite3).
- `desktop/src/main.ts` startet über `startServer()` aus `server/src/server.ts` denselben Express-Server auf `127.0.0.1` mit freiem Port und lädt ihn in ein `BrowserWindow`. Kein IPC, kein Preload: die UI spricht wie im Browser per `fetch('/api')`.
- `desktop/build.mjs` bündelt Main-Prozess + Server mit esbuild nach `desktop/dist/main.cjs` (extern: `electron`, `better-sqlite3`) und kopiert `client/dist` nach `desktop/dist/client`. Server-Code darf deshalb kein `import.meta` nutzen (nur `server/src/index.ts`, das nicht mitgebündelt wird).
- DB-Pfad in der App: `app.getPath('userData')/kopfsache.db` (Windows: `%APPDATA%\Kopfsache`), überschreibbar mit `KOPFSACHE_DB`. Eigene `appId` (`app.kopfsache.desktop`), installiert sich also neben einer alten LocalNote-App, ohne deren Daten anzufassen.
- better-sqlite3 (ab v13) bringt N-API-Prebuilds für alle Plattformen mit. Deshalb `npmRebuild: false` in der electron-builder-Config, und die Prebuilds werden aus dem asar entpackt (`asarUnpack`).
- Single-Instance-Lock: ein zweiter Start fokussiert das vorhandene Fenster. Externe Links (Wikipedia-Original, Quellen) öffnen im System-Browser.
- Icon: `desktop/build/icon.png` (512 px), gleiche Bildmarke wie Favicon und Sidebar-Logo (dunkles abgerundetes Quadrat, oranger Punkt).
- Release: `.github/workflows/desktop.yml` baut auf `windows-latest` bei jedem PR (Artefakt `Kopfsache-Windows`, inkl. Smoke-Test, ob die gepackte App ihre DB anlegt); bei Push auf `main` legt er das Release `v<version aus desktop/package.json>` an, falls es noch nicht existiert (auch bei Tags `v*` und per Hand). Dateien: `Kopfsache-Setup-x.y.z.exe` und `Kopfsache-x.y.z-portable.exe`. Die .exe ist nicht code-signiert, SmartScreen warnt beim ersten Start.

## Ordnerstruktur

```
localnote/                      # Repo-Name ist historisch
├── CLAUDE.md
├── README.md
├── package.json                # workspaces + dev/start/test-Skripte
├── server/
│   ├── src/
│   │   ├── index.ts            # CLI-Einstieg (npm run dev / npm start)
│   │   ├── server.ts           # startServer(): DB öffnen, App starten, client/dist ausliefern, Warm-up
│   │   ├── app.ts              # createApp(db, sources): Express-App mit allen Routen (testbar)
│   │   ├── db.ts               # openDb(), Schema + Migrationen, Settings-Helfer
│   │   ├── http.ts             # HttpError, Validierungshelfer, Error-Middleware
│   │   ├── sources.ts          # Basis-URLs der Online-Quellen
│   │   ├── fetch.ts            # fetchText/fetchJson mit Timeout, Limit, freundlichen Fehlern
│   │   ├── cache.ts            # cached(): http_cache mit TTL + Offline-Fallback
│   │   ├── util.ts             # Datum, Hash, Mischen, HTML -> Text
│   │   ├── activity.ts         # Aktivität pro Tag, Serie, letzte Tage
│   │   ├── wiki.ts             # Wikipedia: Featured, Artikel, Suche, Zufall, Zusammenfassungen
│   │   ├── topics.ts           # Themenwelten mit kuratierten Artikeln
│   │   ├── library.ts          # Leseliste, Verlauf, gelesen
│   │   ├── podcasts.ts         # iTunes-Suche, Empfehlungen, RSS, Folgen, Fortschritt
│   │   ├── quiz/
│   │   │   ├── types.ts        # Question, Kategorien, makeQuestion/collect
│   │   │   ├── index.ts        # buildQuiz, Fehler, Antworten, Statistik
│   │   │   ├── wikidata.ts     # Länder, Werke, Elemente (SPARQL)
│   │   │   ├── history.ts      # „Was geschah am …“ -> Jahreszahl-Fragen
│   │   │   ├── terms.ts        # Begriffe raten (maskTerm)
│   │   │   ├── trivia.ts       # Open Trivia DB (Englisch)
│   │   │   └── warmup.ts       # Wikidata-Datensätze vorladen
│   │   └── routes/
│   │       ├── read.ts         # /wiki/*, /topics, /library
│   │       ├── quiz.ts         # /quiz/*
│   │       ├── podcasts.ts     # /podcasts/*, /episodes/*
│   │       └── settings.ts     # /settings, /cache, /stats
│   └── test/
│       ├── fake-upstream.ts    # ein HTTP-Server, der alle Quellen imitiert (inkl. kaputter Feeds, offline)
│       ├── helpers.ts          # setup(): In-Memory-DB + App + Supertest
│       └── *.test.ts
├── client/
│   ├── vite.config.ts          # Proxy /api -> :3001, Tailwind-Plugin
│   ├── index.html
│   └── src/
│       ├── main.tsx            # Schriften (Fontsource) + App
│       ├── index.css           # Tailwind-Theme: Farben, Schriften, Schatten, Animationen
│       ├── App.tsx             # Layout, View-Stack, Provider (Toast, Player)
│       ├── api.ts              # typisierte fetch-Wrapper
│       ├── types.ts            # geteilte Typen + View
│       ├── lib/                # format, useAsync, style (Farbtöne je Kategorie), player
│       └── components/
│           ├── ui.tsx          # Bausteine
│           ├── Sidebar.tsx     # Navigation + Serie
│           ├── Home.tsx        # „Heute“
│           ├── ReadView.tsx, TopicView.tsx, ArticleView.tsx
│           ├── QuizHub.tsx, QuizRun.tsx
│           ├── PodcastsView.tsx, PodcastView.tsx, PlayerBar.tsx
│           ├── StatsView.tsx   # Fortschritt
│           └── SettingsView.tsx
├── desktop/                    # Electron-Hülle, eigenständiges Paket (kein Workspace)
│   ├── src/main.ts
│   ├── build.mjs
│   └── build/icon.png
└── .github/workflows/desktop.yml
```

## Datenbank-Schema (Migration v1)

Kopfsache startet mit einer eigenen Datei (`kopfsache.db`), deshalb ist v1 ein frisches Schema und keine Fortsetzung von LocalNote.

```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);   -- z. B. english_trivia = '1'

CREATE TABLE http_cache (                  -- Antworten der Online-Quellen, alte Einträge = Offline-Fallback
  key        TEXT PRIMARY KEY,
  body       TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE articles (                    -- geöffnet, gemerkt, gelesen
  title       TEXT PRIMARY KEY,
  description TEXT,
  thumbnail   TEXT,
  saved       INTEGER NOT NULL DEFAULT 0,
  read_at     TEXT,
  opened_at   TEXT NOT NULL
);

CREATE TABLE quiz_answers (
  id          INTEGER PRIMARY KEY,
  question_id TEXT NOT NULL,               -- stabile ID aus Kategorie + Inhalt
  category    TEXT NOT NULL,
  question    TEXT NOT NULL,               -- komplette Frage als JSON (für "Fehler wiederholen")
  chosen      INTEGER NOT NULL,
  correct     INTEGER NOT NULL,
  answered_at TEXT NOT NULL
);

CREATE TABLE podcasts (
  id            INTEGER PRIMARY KEY,
  feed_url      TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  author        TEXT,
  description   TEXT,
  image         TEXT,
  link          TEXT,
  subscribed    INTEGER NOT NULL DEFAULT 0,
  subscribed_at TEXT,
  refreshed_at  TEXT
);

CREATE TABLE episodes (
  id             INTEGER PRIMARY KEY,
  podcast_id     INTEGER NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  guid           TEXT NOT NULL,
  title          TEXT NOT NULL,
  description    TEXT,
  audio_url      TEXT NOT NULL,
  image          TEXT,
  published_at   TEXT,
  duration       INTEGER,                  -- Sekunden laut Feed
  position       REAL NOT NULL DEFAULT 0,
  played         INTEGER NOT NULL DEFAULT 0,
  last_played_at TEXT,
  UNIQUE (podcast_id, guid)
);

CREATE TABLE activity (                    -- ein Eintrag pro lokalem Tag und Art
  day    TEXT NOT NULL,                    -- 'YYYY-MM-DD'
  kind   TEXT NOT NULL,                    -- quiz | read | listen
  amount REAL NOT NULL DEFAULT 0,          -- Antworten | Artikel | Sekunden
  PRIMARY KEY (day, kind)
);
```

Indizes: `articles(opened_at)`, `quiz_answers(question_id, id)`, `quiz_answers(answered_at)`, `episodes(podcast_id, published_at)`, `episodes(last_played_at)`.
Migrationen laufen über `PRAGMA user_version` in `db.ts` (jede Version ein SQL-Block, nur vorwärts).

## API (alles JSON unter `/api`)

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/health` | `{ok: true}` |
| GET | `/wiki/featured` | Artikel des Tages, Meistgelesen, Heute vor … Jahren, Bild des Tages |
| GET | `/wiki/article?title=` | Artikel mit Abschnitten (404 `not_found`) |
| GET | `/wiki/search?q=` | Wikipedia-Suche |
| GET | `/wiki/random?topic=` | Zufallsartikel (optional aus einer Themenwelt) |
| GET | `/topics` | Themenwelten inkl. Lesefortschritt |
| GET | `/topics/:id` | Themenwelt mit Artikel-Zusammenfassungen |
| GET | `/library` | `{saved, history}` |
| PUT | `/library` | `{title, saved?, read?, description?, thumbnail?}` |
| GET | `/quiz/categories` | Kategorien inkl. Trefferquote, Anzahl offener Fehler |
| GET | `/quiz?category=&count=` | `category`: Kategorie-ID oder `mixed`, `count` 1..30 (Default 10) |
| GET | `/quiz/mistakes` | offene Fehler als neue Runde |
| POST | `/quiz/answer` | `{question, chosen}` -> `{correct, openMistakes}` |
| GET | `/podcasts` | Abos inkl. ungehörter Folgen |
| GET | `/podcasts/recommended` | Empfehlungen |
| GET | `/podcasts/search?q=` | iTunes-Suche |
| POST | `/podcasts` | `{feedUrl}` -> Feed laden/anlegen (201 neu, 200 vorhanden) |
| GET | `/podcasts/home` | `{inProgress, latest}` für „Heute“ und Podcasts |
| GET | `/podcasts/:id?refresh=1` | Podcast + Folgen (optional Feed neu laden) |
| PUT | `/podcasts/:id/subscription` | `{subscribed}` |
| GET | `/episodes/:id` | eine Folge |
| PUT | `/episodes/:id/progress` | `{position, played?, listened?, duration?}` |
| GET | `/settings` | `{englishTrivia, cacheEntries}` |
| PUT | `/settings` | `{englishTrivia}` |
| DELETE | `/cache` | Zwischenspeicher leeren (Fortschritt bleibt) |
| GET | `/stats` | Serie, heute, letzte 14 Tage, Summen, Trefferquote je Kategorie |

Fehler kommen immer als `{error, code?}` mit passendem Status; Netzprobleme als `503/504/502` mit `code` `offline`/`timeout`/`upstream_error`, die der Client freundlich anzeigt (`ErrorNote`).

## Konventionen

- Sprache der UI: Deutsch (Trivia-Fragen sind Englisch und tragen `lang="en"`). Code und Bezeichner: Englisch.
- Server: keine ORMs, nur Prepared Statements. Jede Route validiert Eingaben selbst und antwortet bei Fehlern mit `{error}` und passendem Status.
- Keine persönlichen Daten an Online-Quellen schicken; der User-Agent bleibt generisch.
- Tests gehen nie ins echte Internet: neue Quellen bekommen einen Endpunkt in `server/test/fake-upstream.ts`.
- Client: kein State-Management-Framework, kein Router; React-State + kleine Hooks. Icons nur aus `lucide-react`.
- Design: hell. Papier `#f7f5f0` als Fläche, Tinte `#17161a` für Text und dunkle Akzentflächen, Orange (`accent-*`) als Akzent, `stone` für Grautöne. Schriften: Inter (UI), Fraunces (Überschriften, `font-display`), Source Serif 4 (Lesetext, `font-serif`). Weiche Schatten statt Rahmen.
- Neue Tabellen/Spalten immer als neue Migration in `db.ts` anhängen, nie bestehende Migrationen ändern.
- Nach Änderungen: `npm test` und `npm run typecheck` müssen grün sein.

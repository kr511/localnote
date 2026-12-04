# Kopfsache

Allgemeinwissen für zwischendurch, als Windows-App. Quizfragen aus echten Daten, Wikipedia-Artikel zum Lesen und Wissens-Podcasts zum Hören, alles in einer ruhigen, hellen Oberfläche.

- **Quiz**: Länder und Hauptstädte, Geschichte (Jahreszahlen), Literatur, Kunst und Musik, Chemie, Begriffe raten. Die Fragen werden automatisch aus Wikidata und Wikipedia gebaut. Dazu optional englische Trivia aus der Open Trivia DB. Falsch beantwortete Fragen kommen unter **Fehler wiederholen** wieder, bis sie sitzen.
- **Lesen**: Artikel des Tages, „Heute vor … Jahren“, sechs Themenwelten mit ausgewählten Artikeln, Wikipedia-Suche, Leseliste. Angenehme Leseschrift, Schriftgröße einstellbar.
- **Podcasts**: echte Podcasts suchen (Apple-Verzeichnis) oder eine RSS-Adresse einfügen, abonnieren, streamen. Die Position pro Folge wird gemerkt, Tempo 0,8× bis 2×.
- **Fortschritt**: Serie (Tage am Stück), Fragen pro Tag, Trefferquote pro Kategorie, gelesene Artikel, Hörminuten.

Kein Konto, keine Cloud für deine Daten. Dein Fortschritt liegt in einer einzigen SQLite-Datei auf deinem Rechner. Für **neue** Inhalte braucht Kopfsache Internet; was einmal geladen wurde, geht auch offline.

## Windows-App (.exe), ohne Terminal

1. Auf GitHub unter **Releases** die neueste Version öffnen und `Kopfsache-Setup-x.y.z.exe` herunterladen.
2. Doppelklick. Kopfsache installiert sich in deinen Benutzerordner (kein Admin nötig), legt eine Verknüpfung auf den Desktop und startet.
3. Windows zeigt beim ersten Mal evtl. **„Der Computer wurde durch Windows geschützt“**, weil die App nicht kostenpflichtig signiert ist. Dann auf **Weitere Informationen → Trotzdem ausführen** klicken.

Alternativ `Kopfsache-x.y.z-portable.exe`: läuft ohne Installation, startet aber jedes Mal ein paar Sekunden langsamer.

Deine Daten liegen in `%APPDATA%\Kopfsache\kopfsache.db` und bleiben bei Updates und Deinstallation erhalten. Updates: einfach die neue Setup-Datei ausführen.

> Kopfsache ist aus dem Projekt „LocalNote“ entstanden und ersetzt es. Die alte LocalNote-App und ihre Daten (`%APPDATA%\LocalNote`) werden nicht angefasst; wer sie nicht mehr braucht, deinstalliert sie normal über die Windows-Einstellungen. Der alte Stand liegt in der Git-Historie.

## Aus dem Quellcode starten

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer (empfohlen: aktuelle LTS).

```bash
npm install      # nur beim ersten Mal
npm run dev      # startet alles, dann http://localhost:5173 öffnen
```

Alternativ ohne Dev-Server (ein Port):

```bash
npm start        # baut die Oberfläche und startet http://localhost:3001
```

Weitere Befehle:

```bash
npm test             # Server-Tests (laufen gegen einen nachgebauten Upstream, kein Internet nötig)
npm run typecheck    # TypeScript für Server und Oberfläche
npm run desktop      # Desktop-App (Electron) lokal starten
npm run dist:win     # Windows-.exe bauen (Setup + portable) nach desktop/release/
```

| Variable | Standard | Zweck |
| --- | --- | --- |
| `PORT` | `3001` | Port des Servers |
| `KOPFSACHE_DB` | `./kopfsache.db` (bzw. `%APPDATA%\Kopfsache\kopfsache.db` in der App) | Pfad zur Datenbank |

## Tastatur

| Wo | Taste | Was |
| --- | --- | --- |
| Quiz | `1` bis `4` | Antwort wählen |
| Quiz | `Enter` | weiter |
| überall (außer in Textfeldern und im Quiz) | `Leertaste` | Podcast Pause/Weiter |
| überall | `Alt + ←` oder Maus-Zurück | zurück |

## Wie gut sind die Quizfragen?

Ehrlich: Sie werden automatisch erzeugt, nicht von einer Redaktion geschrieben. Das heißt:

- Die **Fakten** stammen aus Wikidata und Wikipedia und stimmen fast immer. Wo Daten mehrdeutig sind (Länder mit mehreren Hauptstädten, Werke mit mehreren Urhebern), lässt Kopfsache die Frage lieber weg.
- Die **Formulierung** ist schablonenhaft („Wer malte …?“, „In welchem Jahr war das?“). Bei „Begriffe raten“ wird der gesuchte Begriff im Wikipedia-Anfang geschwärzt; da rutscht selten ein Hinweis durch.
- Beim allerersten Quiz lädt Kopfsache die Datensätze von Wikidata. Das kann ein paar Sekunden dauern, danach liegen sie zwei Wochen im Zwischenspeicher.

## Woher die Inhalte kommen

| Quelle | Wofür | Lizenz |
| --- | --- | --- |
| [Wikipedia (de)](https://de.wikipedia.org) | Artikel, Artikel des Tages, „Was geschah am …“, Begriffe-Quiz | CC BY-SA 4.0, jeder Artikel verlinkt auf Original und Versionsgeschichte |
| [Wikidata](https://www.wikidata.org) | Länder-, Literatur-, Kunst-, Musik- und Chemie-Fragen | CC0 |
| [Open Trivia DB](https://opentdb.com) | englische Trivia (optional) | CC BY-SA 4.0 |
| Apple Podcasts-Verzeichnis | Podcast-Suche und Empfehlungen | Nur die Suche; Folgen kommen direkt von den Anbietern |

Kopfsache schickt keine persönlichen Daten an diese Dienste, nur die jeweilige Anfrage (z. B. den Suchbegriff).

## Technik in Kürze

- **Server**: Node.js, Express 5, TypeScript, better-sqlite3. Holt Inhalte online, speichert Antworten im Zwischenspeicher (`http_cache`) und liefert bei Netzproblemen die letzte Kopie.
- **Oberfläche**: React 19, Vite, Tailwind CSS 4, Icons von lucide-react, Schriften Inter, Fraunces und Source Serif 4 (mitgeliefert, kein Google-Fonts-Abruf).
- **Desktop**: Electron startet denselben Server auf `127.0.0.1` und zeigt die Oberfläche im Fenster. Gebaut wird per GitHub Actions auf Windows.

Mehr Details für Entwickler stehen in [`CLAUDE.md`](CLAUDE.md).

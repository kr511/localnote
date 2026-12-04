import { useState } from 'react';
import { Database, Languages, Trash2 } from 'lucide-react';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { card, ErrorNote, Page, PageHeader, SectionTitle, Button, useToast } from './ui';

export default function SettingsView() {
  const settings = useAsync(() => api.settings(), []);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const s = settings.data;

  const run = async (fn: () => Promise<{ englishTrivia: boolean; cacheEntries: number }>, msg: string) => {
    setBusy(true);
    try {
      const next = await fn();
      settings.setData(() => next);
      toast(msg);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page width="max-w-3xl">
      <PageHeader title="Einstellungen" />
      {settings.error && <ErrorNote error={settings.error} onRetry={settings.reload} />}

      {s && (
        <div className={`${card} divide-y divide-stone-100`}>
          <label className="flex cursor-pointer items-start gap-4 p-5">
            <div className="rounded-xl bg-stone-100 p-2.5 text-stone-700">
              <Languages size={20} />
            </div>
            <div className="flex-1">
              <div className="font-semibold text-ink">Englische Trivia im gemischten Quiz</div>
              <p className="mt-0.5 text-sm text-stone-500">
                Mischt Fragen aus der Open Trivia DB ins „Bunt gemischt“-Quiz. Die sind auf Englisch. Als eigene Kategorie kannst du sie immer spielen.
              </p>
            </div>
            <input
              type="checkbox"
              className="peer sr-only"
              checked={s.englishTrivia}
              disabled={busy}
              onChange={(e) =>
                run(() => api.saveSettings({ englishTrivia: e.target.checked }), e.target.checked ? 'Englische Fragen sind jetzt dabei' : 'Nur noch deutsche Fragen')
              }
            />
            <span className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-stone-300 transition peer-checked:bg-accent-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
          </label>

          <div className="flex items-start gap-4 p-5">
            <div className="rounded-xl bg-stone-100 p-2.5 text-stone-700">
              <Database size={20} />
            </div>
            <div className="flex-1">
              <div className="font-semibold text-ink">Zwischenspeicher</div>
              <p className="mt-0.5 text-sm text-stone-500">
                {s.cacheEntries} gespeicherte Antworten von Wikipedia, Wikidata und Co. Damit startet das Quiz schneller und Gelesenes geht auch offline. Leeren
                löscht nur diese Kopien, nicht deinen Fortschritt.
              </p>
            </div>
            <Button size="sm" icon={Trash2} disabled={busy || !s.cacheEntries} onClick={() => run(() => api.clearCache(), 'Zwischenspeicher geleert')}>
              Leeren
            </Button>
          </div>
        </div>
      )}

      <SectionTitle title="Woher das Wissen kommt" />
      <div className={`${card} space-y-3 p-6 text-[14px] leading-relaxed text-stone-600`}>
        <p>
          <b className="text-ink">Texte</b> stammen aus der deutschsprachigen{' '}
          <a className="underline underline-offset-2 hover:text-ink" href="https://de.wikipedia.org" target="_blank" rel="noreferrer">
            Wikipedia
          </a>{' '}
          (Lizenz CC BY-SA 4.0). Jeder Artikel verlinkt auf sein Original und die Autorinnen und Autoren.
        </p>
        <p>
          <b className="text-ink">Quizfragen</b> baut Kopfsache automatisch aus{' '}
          <a className="underline underline-offset-2 hover:text-ink" href="https://www.wikidata.org" target="_blank" rel="noreferrer">
            Wikidata
          </a>{' '}
          (CC0) und dem Wikipedia-Kalender „Was geschah am …“. Englische Fragen kommen von der{' '}
          <a className="underline underline-offset-2 hover:text-ink" href="https://opentdb.com" target="_blank" rel="noreferrer">
            Open Trivia DB
          </a>{' '}
          (CC BY-SA 4.0). Automatisch erzeugte Fragen sind meistens richtig, aber nicht immer perfekt formuliert.
        </p>
        <p>
          <b className="text-ink">Podcasts</b> werden über das öffentliche Podcast-Verzeichnis von Apple gefunden und direkt von den Anbietern gestreamt. Rechte liegen bei
          den jeweiligen Macherinnen und Machern.
        </p>
        <p>
          Dein Fortschritt bleibt auf deinem Rechner, es gibt kein Konto. Für neue Inhalte braucht Kopfsache Internet. Schon Geladenes funktioniert auch offline.
        </p>
      </div>
    </Page>
  );
}

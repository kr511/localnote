import { Play, RotateCcw, Shuffle } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import { useAsync } from '../lib/useAsync';
import { percent } from '../lib/format';
import { QUIZ_TONES } from '../lib/style';
import { Button, card, cardHover, ErrorNote, Page, PageHeader, SectionTitle, Skeleton } from './ui';

export default function QuizHub({ nav }: { nav: Nav }) {
  const cats = useAsync(() => api.quizCategories(), []);
  const d = cats.data;

  return (
    <Page>
      <PageHeader title="Quiz" subtitle="Fragen aus echten Daten von Wikipedia und Wikidata. Falsche Antworten kommen später nochmal, bis sie sitzen." />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="relative overflow-hidden rounded-2xl bg-ink p-7 text-white shadow-lift">
          <div className="pointer-events-none absolute -bottom-16 -right-10 h-56 w-56 rounded-full bg-accent-500" />
          <div className="pointer-events-none absolute bottom-10 right-40 h-10 w-10 rounded-full bg-accent-200" />
          <Shuffle size={26} className="relative" />
          <h2 className="relative mt-8 font-display text-[34px] font-semibold leading-tight">Bunt gemischt</h2>
          <p className="relative mt-1 max-w-sm text-stone-300">10 Fragen aus allen Kategorien. Der schnellste Weg zu mehr Allgemeinwissen.</p>
          <div className="relative mt-6 flex flex-wrap gap-2">
            <Button variant="accent" size="lg" icon={Play} onClick={() => nav.go({ type: 'quiz-run', category: 'mixed' })}>
              Quiz starten
            </Button>
          </div>
        </div>

        <div className={`flex flex-col p-6 ${card}`}>
          <div className="inline-flex self-start rounded-xl bg-accent-100 p-2.5 text-accent-700">
            <RotateCcw size={22} />
          </div>
          <h2 className="mt-6 font-display text-2xl font-semibold text-ink">Fehler wiederholen</h2>
          {d ? (
            <p className="mt-1 text-sm text-stone-500">
              {d.mistakes
                ? `${d.mistakes} ${d.mistakes === 1 ? 'Frage wartet' : 'Fragen warten'} auf eine zweite Chance. Richtig beantwortet, verschwinden sie.`
                : 'Gerade nichts offen. Was du falsch beantwortest, landet hier.'}
            </p>
          ) : (
            <Skeleton className="mt-2 h-10" />
          )}
          <Button
            variant="primary"
            className="mt-auto self-start"
            disabled={!d?.mistakes}
            onClick={() => nav.go({ type: 'quiz-run', category: 'mistakes' })}
          >
            {d?.mistakes ? `${d.mistakes} wiederholen` : 'Alles erledigt'}
          </Button>
        </div>
      </div>

      <SectionTitle title="Kategorien" />
      {cats.error && <ErrorNote error={cats.error} onRetry={cats.reload} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {!d && cats.loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40" />)}
        {d?.categories.map((c) => {
          const tone = QUIZ_TONES[c.id];
          const Icon = tone.icon;
          return (
            <button
              key={c.id}
              onClick={() => nav.go({ type: 'quiz-run', category: c.id })}
              className={`group flex flex-col p-5 text-left ${card} ${cardHover}`}
            >
              <div className="flex items-start justify-between">
                <div className={`rounded-xl p-2.5 ${tone.tint} ${tone.text}`}>
                  <Icon size={22} />
                </div>
                {c.lang === 'en' && <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-stone-600">EN</span>}
              </div>
              <div className="mt-5 font-display text-xl font-semibold text-ink">{c.name}</div>
              <div className="text-sm text-stone-500">{c.description}</div>
              <div className="mt-4 text-[12px] text-stone-400">
                {c.answered ? `${percent(c.correct, c.answered)} % richtig · ${c.answered} beantwortet` : `Neu · Quelle: ${c.source}`}
              </div>
            </button>
          );
        })}
      </div>
      {d && !d.englishTriviaInMix && (
        <p className="mt-4 text-[13px] text-stone-500">
          Die englischen Trivia-Fragen sind im gemischten Quiz aus. Einschalten kannst du sie in den{' '}
          <button className="underline underline-offset-2 hover:text-ink" onClick={() => nav.go({ type: 'settings' })}>
            Einstellungen
          </button>
          .
        </p>
      )}
    </Page>
  );
}

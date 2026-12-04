import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BookOpenText, Bookmark, Check, CircleCheck, CircleX, RotateCcw, Trophy, X } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { CategoryId, Question } from '../types';
import { useAsync } from '../lib/useAsync';
import { CATEGORY_NAMES, QUIZ_TONES } from '../lib/style';
import { Button, card, Empty, ErrorNote, Page, Spinner, useToast } from './ui';

type Category = CategoryId | 'mixed' | 'mistakes';

function verdict(score: number, total: number): string {
  const r = total ? score / total : 0;
  if (r === 1) return 'Perfekt! Du bist ein wandelndes Lexikon.';
  if (r >= 0.8) return 'Richtig stark!';
  if (r >= 0.6) return 'Gut gemacht!';
  if (r >= 0.4) return 'Solide. Da geht noch was.';
  return 'Kopf hoch, genau dafür ist das Quiz da.';
}

export default function QuizRun({ category, nav, onActivity }: { category: Category; nav: Nav; onActivity: () => void }) {
  const [round, setRound] = useState(0);
  const quiz = useAsync(() => (category === 'mistakes' ? api.mistakes() : api.quiz(category)), [category, round]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const toast = useToast();

  const questions = quiz.data?.questions ?? [];
  const q: Question | undefined = questions[index];
  const chosen = answers[index] ?? null;
  const done = questions.length > 0 && index >= questions.length;
  const score = answers.filter((a, i) => a !== null && questions[i] && a === questions[i].answer).length;

  useEffect(() => {
    setIndex(0);
    setAnswers([]);
  }, [quiz.data]);

  const choose = useCallback(
    (i: number) => {
      if (!q || chosen !== null) return;
      setAnswers((a) => {
        const n = [...a];
        n[index] = i;
        return n;
      });
      api.answer(q, i).catch((e) => toast((e as Error).message));
    },
    [q, chosen, index, toast],
  );

  const next = useCallback(() => {
    if (chosen === null) return;
    setIndex((i) => i + 1);
    if (index + 1 >= questions.length) onActivity();
  }, [chosen, index, questions.length, onActivity]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      const n = Number(e.key);
      if (q && chosen === null && n >= 1 && n <= q.options.length) {
        e.preventDefault();
        choose(n - 1);
      } else if (chosen !== null && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, chosen, choose, next]);

  const saveForLater = async (title: string) => {
    try {
      await api.updateLibrary(title, { saved: true });
      toast(`„${title}“ ist auf deiner Leseliste`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const header = (
    <div className="mb-8 flex items-center justify-between gap-4">
      <div className="text-sm font-semibold text-stone-500">{CATEGORY_NAMES[category]}</div>
      <button onClick={() => nav.go({ type: 'quiz' })} title="Quiz beenden" className="rounded-full p-2 text-stone-400 hover:bg-stone-900/5 hover:text-ink">
        <X size={20} />
      </button>
    </div>
  );

  if (quiz.loading && !quiz.data) {
    return (
      <Page width="max-w-3xl">
        {header}
        <div className={`${card} flex flex-col items-center px-6 py-16`}>
          <Spinner label="Fragen werden zusammengestellt…" />
          <p className="mt-2 max-w-sm text-center text-[13px] text-stone-400">Beim allerersten Mal lädt Kopfsache Daten von Wikidata. Das kann kurz dauern, danach geht's schnell.</p>
        </div>
      </Page>
    );
  }

  if (quiz.error) {
    return (
      <Page width="max-w-3xl">
        {header}
        <ErrorNote error={quiz.error} onRetry={quiz.reload} />
      </Page>
    );
  }

  if (!questions.length) {
    return (
      <Page width="max-w-3xl">
        {header}
        <Empty icon={CircleCheck} title="Keine Fragen offen">
          {category === 'mistakes' ? 'Du hast alle Fehler ausgebügelt.' : 'Gerade gibt es hier keine Fragen.'}
        </Empty>
      </Page>
    );
  }

  if (done) {
    return (
      <Page width="max-w-3xl">
        {header}
        <div className={`${card} animate-pop overflow-hidden`}>
          <div className="relative bg-ink px-8 py-10 text-center text-white">
            <div className="pointer-events-none absolute -left-8 -top-8 h-32 w-32 rounded-full bg-accent-500/90" />
            <Trophy size={34} className="relative mx-auto text-accent-200" />
            <div className="relative mt-3 font-display text-6xl font-semibold tabular-nums">
              {score}
              <span className="text-stone-500">/{questions.length}</span>
            </div>
            <p className="relative mt-2 text-lg text-stone-200">{verdict(score, questions.length)}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 p-5">
            <Button variant="accent" icon={RotateCcw} onClick={() => setRound((r) => r + 1)}>
              {category === 'mistakes' ? 'Restliche Fehler' : 'Neue Runde'}
            </Button>
            <Button onClick={() => nav.go({ type: 'quiz' })}>Zur Übersicht</Button>
          </div>
        </div>

        <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Deine Antworten</h2>
        <div className={`${card} divide-y divide-stone-100`}>
          {questions.map((x, i) => {
            const ok = answers[i] === x.answer;
            return (
              <div key={x.id} className="flex items-start gap-3 px-5 py-4">
                {ok ? <CircleCheck size={20} className="mt-0.5 shrink-0 text-emerald-600" /> : <CircleX size={20} className="mt-0.5 shrink-0 text-rose-500" />}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-stone-600">{x.prompt}</div>
                  <div className="font-semibold text-ink">{x.options[x.answer]}</div>
                </div>
                {x.learnMore && (
                  <Button size="sm" variant="ghost" icon={BookOpenText} onClick={() => nav.go({ type: 'article', title: x.learnMore! })}>
                    Lesen
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Page>
    );
  }

  const tone = QUIZ_TONES[q!.category];
  const Icon = tone.icon;
  const answered = chosen !== null;
  const right = answered && chosen === q!.answer;

  return (
    <Page width="max-w-3xl">
      <div data-quiz-active>
        {header}

        <div className="mb-8 flex gap-1.5">
          {questions.map((x, i) => (
            <div
              key={x.id}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                answers[i] == null ? (i === index ? 'bg-stone-400' : 'bg-stone-200') : answers[i] === x.answer ? 'bg-emerald-500' : 'bg-rose-400'
              }`}
            />
          ))}
        </div>

        <div key={q!.id} className="animate-fade-up">
          <div className="mb-4 flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${tone.tint} ${tone.text}`}>
              <Icon size={13} /> {CATEGORY_NAMES[q!.category]}
            </span>
            <span className="text-[13px] tabular-nums text-stone-400">
              Frage {index + 1} von {questions.length}
            </span>
          </div>

          {q!.context && (
            <blockquote className="mb-5 rounded-2xl bg-white px-6 py-5 font-serif text-[18px] leading-relaxed text-stone-700 shadow-card ring-1 ring-stone-900/[0.06]">
              {q!.context}
            </blockquote>
          )}
          <h1 lang={q!.lang} className="font-display text-[32px] font-semibold leading-tight text-ink">
            {q!.prompt}
          </h1>

          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            {q!.options.map((o, i) => {
              const isAnswer = i === q!.answer;
              const isChosen = i === chosen;
              let cls = 'bg-white ring-stone-900/[0.08] hover:ring-ink hover:-translate-y-0.5 shadow-card';
              if (answered) {
                if (isAnswer) cls = 'bg-emerald-50 ring-emerald-500 ring-2 animate-pop';
                else if (isChosen) cls = 'bg-rose-50 ring-rose-400 ring-2';
                else cls = 'bg-white ring-stone-900/[0.05] opacity-50';
              }
              return (
                <button
                  key={o}
                  lang={q!.lang}
                  disabled={answered}
                  onClick={() => choose(i)}
                  className={`flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 text-left text-[16px] font-medium text-ink ring-1 transition ${cls}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold ${
                      answered && isAnswer ? 'bg-emerald-500 text-white' : answered && isChosen ? 'bg-rose-400 text-white' : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {answered && isAnswer ? <Check size={15} strokeWidth={3} /> : answered && isChosen ? <X size={15} strokeWidth={3} /> : i + 1}
                  </span>
                  {o}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className={`mt-6 animate-fade-up rounded-2xl p-5 ${right ? 'bg-emerald-50' : 'bg-rose-50'}`}>
              <div className={`font-display text-xl font-semibold ${right ? 'text-emerald-800' : 'text-rose-800'}`}>
                {right ? 'Richtig!' : `Leider nicht. Richtig ist: ${q!.options[q!.answer]}`}
              </div>
              {q!.explanation && <p className="mt-1 text-[15px] text-stone-700">{q!.explanation}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="primary" onClick={next} icon={ArrowRight}>
                  {index + 1 < questions.length ? 'Weiter' : 'Ergebnis'}
                </Button>
                {q!.learnMore && (
                  <Button variant="ghost" icon={Bookmark} onClick={() => saveForLater(q!.learnMore!)}>
                    Artikel merken
                  </Button>
                )}
                <span className="ml-auto hidden text-[12px] text-stone-500 sm:inline">
                  <kbd>Enter</kbd> weiter
                </span>
              </div>
            </div>
          )}
          {!answered && (
            <p className="mt-6 text-center text-[12px] text-stone-400">
              Tasten <kbd>1</kbd> bis <kbd>{q!.options.length}</kbd> wählen eine Antwort
            </p>
          )}
        </div>
      </div>
    </Page>
  );
}

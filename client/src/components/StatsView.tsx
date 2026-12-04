import { useState } from 'react';
import { BookOpenText, Brain, Flame, Headphones, Target } from 'lucide-react';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { percent } from '../lib/format';
import { QUIZ_TONES } from '../lib/style';
import type { DayActivity } from '../types';
import { card, ErrorNote, Page, PageHeader, SectionTitle, Skeleton } from './ui';

const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

export default function StatsView() {
  const stats = useAsync(() => api.stats(), []);
  const s = stats.data;

  return (
    <Page width="max-w-5xl">
      <PageHeader title="Fortschritt" subtitle="Was du schon alles in deinen Kopf gekriegt hast." />
      {stats.error && <ErrorNote error={stats.error} onRetry={stats.reload} />}
      {!s && stats.loading && <Skeleton className="h-40" />}

      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile icon={Flame} label="Tage am Stück" value={s.streak} accent />
            <Tile icon={Brain} label="Fragen beantwortet" value={s.totals.answered} />
            <Tile icon={Target} label="Trefferquote" value={`${percent(s.totals.correct, s.totals.answered)} %`} />
            <Tile icon={BookOpenText} label="Artikel gelesen" value={s.totals.articlesRead} />
          </div>
          <div className="mt-4 flex items-center gap-2 text-sm text-stone-500">
            <Headphones size={16} /> {s.totals.listenMinutes.toLocaleString('de-DE')} Minuten Podcasts gehört
          </div>

          <SectionTitle title="Quizfragen pro Tag" />
          <DayBars days={s.days} />

          <SectionTitle title="Trefferquote nach Kategorie" />
          <div className={`${card} divide-y divide-stone-100`}>
            {s.quiz.map((c) => {
              const tone = QUIZ_TONES[c.category];
              const Icon = tone.icon;
              const pct = percent(c.correct, c.answered);
              return (
                <div key={c.category} className="flex items-center gap-4 px-5 py-3.5">
                  <div className={`rounded-lg p-1.5 ${tone.tint} ${tone.text}`}>
                    <Icon size={16} />
                  </div>
                  <div className="w-44 shrink-0 text-[14px] font-medium text-ink">{c.name}</div>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={c.name}>
                    {c.answered > 0 && <div className="h-full rounded-full bg-accent-600" style={{ width: `${pct}%` }} />}
                  </div>
                  <div className="w-32 text-right text-[13px] tabular-nums text-stone-600">
                    {c.answered ? (
                      <>
                        <span className="font-semibold text-ink">{pct} %</span> von {c.answered}
                      </>
                    ) : (
                      'noch nichts'
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Page>
  );
}

function Tile({ icon: Icon, label, value, accent }: { icon: typeof Flame; label: string; value: number | string; accent?: boolean }) {
  return (
    <div className={`${card} p-5`}>
      <Icon size={18} className={accent ? 'text-accent-600' : 'text-stone-400'} />
      <div className="mt-4 font-display text-4xl font-semibold tabular-nums text-ink">{typeof value === 'number' ? value.toLocaleString('de-DE') : value}</div>
      <div className="mt-1 text-[13px] text-stone-500">{label}</div>
    </div>
  );
}

/** Single series: answered questions per day. Hover shows the whole day. */
function DayBars({ days }: { days: DayActivity[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // even maximum so the middle gridline lands on a whole number
  const peak = Math.max(4, ...days.map((d) => d.quiz));
  const max = peak % 2 ? peak + 1 : peak;
  const ticks = [max, max / 2, 0];
  const h = hover !== null ? days[hover] : null;

  return (
    <div className={`${card} p-5`}>
      <div className="mb-3 h-10 text-[13px] text-stone-600">
        {h ? (
          <>
            <div className="font-semibold text-ink">{dayLabel(h.day)}</div>
            <div>
              {h.quiz} Fragen · {h.read} Artikel · {h.listenMinutes} Min gehört
            </div>
          </>
        ) : (
          <div className="pt-2 text-stone-400">Fahr über einen Balken für Details.</div>
        )}
      </div>
      <div className="flex gap-3">
        <div className="relative h-40 w-7 shrink-0 text-right text-[11px] tabular-nums text-stone-400">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / max) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          <div className="relative flex h-40 items-end gap-[2px] border-b border-stone-300">
            {ticks.slice(0, -1).map((t) => (
              <div
                key={t}
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-stone-200"
                style={{ top: `${100 - (t / max) * 100}%` }}
              />
            ))}
            {days.map((d, i) => (
              <div
                key={d.day}
                className="flex h-full flex-1 cursor-default items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <div
                  className={`relative w-full max-w-7 rounded-t-[4px] transition-colors ${hover === i ? 'bg-accent-700' : 'bg-accent-600'}`}
                  style={{ height: `${(d.quiz / max) * 100}%`, minHeight: d.quiz ? 3 : 0 }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-[2px]">
            {days.map((d, i) => (
              <div key={d.day} className={`flex-1 text-center text-[11px] ${i === days.length - 1 ? 'font-semibold text-ink' : 'text-stone-400'}`}>
                {i === days.length - 1 ? 'heute' : weekday(d.day)}
              </div>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>Aktivität der letzten 14 Tage</caption>
        <thead>
          <tr>
            <th>Tag</th>
            <th>Fragen</th>
            <th>Artikel</th>
            <th>Minuten gehört</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{dayLabel(d.day)}</td>
              <td>{d.quiz}</td>
              <td>{d.read}</td>
              <td>{d.listenMinutes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

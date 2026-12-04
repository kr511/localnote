import { ArrowRight, Brain, CalendarDays, Dices, Headphones, Image as ImageIcon, Newspaper, Play, TrendingUp } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { Episode } from '../types';
import { useAsync } from '../lib/useAsync';
import { durationLabel, greeting, longDate, plural, shortDate } from '../lib/format';
import { usePlayer } from '../lib/player';
import { Button, card, cardHover, ErrorNote, Page, ProgressBar, SectionTitle, Skeleton, Thumb } from './ui';

export default function Home({ nav }: { nav: Nav }) {
  const featured = useAsync(() => api.featured(), []);
  const listening = useAsync(() => api.listeningHome(), []);
  const stats = useAsync(() => api.stats(), []);
  const today = stats.data?.today;

  const openRandom = async () => {
    try {
      const { title } = await api.randomArticle();
      nav.go({ type: 'article', title });
    } catch {
      /* the article view shows errors anyway */
    }
  };

  const todayLine = today
    ? [
        today.quiz ? plural(today.quiz, 'Frage', 'Fragen') : null,
        today.read ? plural(today.read, 'Artikel', 'Artikel') : null,
        today.listenMinutes ? `${today.listenMinutes} Min gehört` : null,
      ].filter(Boolean)
    : [];

  const f = featured.data;
  const tfa = f?.article;

  return (
    <Page>
      <header className="mb-10">
        <div className="mb-2 text-[13px] font-medium capitalize text-stone-500">{longDate()}</div>
        <h1 className="font-display text-[44px] font-semibold leading-[1.05] text-ink">
          {greeting()}! <span className="text-stone-400">Was willst du heute wissen?</span>
        </h1>
        <p className="mt-3 text-[15px] text-stone-600">
          {todayLine.length ? `Heute schon: ${todayLine.join(' · ')}. Stark.` : 'Ein Artikel, ein Quiz oder eine Folge. Fang einfach irgendwo an.'}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        {/* Artikel des Tages */}
        {featured.loading && !f ? (
          <Skeleton className="h-[380px]" />
        ) : tfa ? (
          <button
            onClick={() => nav.go({ type: 'article', title: tfa.title })}
            className={`group flex flex-col overflow-hidden text-left ${card} ${cardHover}`}
          >
            <Thumb src={tfa.thumbnail} className="h-56 w-full" />
            <div className="flex flex-1 flex-col p-6">
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-accent-700">
                <Newspaper size={14} /> Artikel des Tages
              </div>
              <h2 className="font-display text-3xl font-semibold leading-tight text-ink">{tfa.title}</h2>
              {tfa.extract && <p className="mt-2 line-clamp-3 font-serif text-[17px] leading-relaxed text-stone-600">{tfa.extract}</p>}
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                Jetzt lesen <ArrowRight size={16} className="transition group-hover:translate-x-1" />
              </span>
            </div>
          </button>
        ) : featured.error ? (
          <ErrorNote error={featured.error} onRetry={featured.reload} />
        ) : (
          <div className={`${card} p-6 text-stone-500`}>Heute gibt es keinen Artikel des Tages.</div>
        )}

        <div className="flex flex-col gap-5">
          {/* Quiz des Tages */}
          <div className="relative flex flex-1 flex-col overflow-hidden rounded-2xl bg-ink p-6 text-white shadow-lift">
            <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-accent-500" />
            <div className="pointer-events-none absolute -right-2 top-20 h-16 w-16 rounded-full border-[6px] border-accent-200/80" />
            <Brain size={26} className="relative text-white" />
            <h2 className="relative mt-auto pt-10 font-display text-3xl font-semibold leading-tight">Quiz des Tages</h2>
            <p className="relative mt-1 text-sm text-stone-300">10 Fragen quer durch Geschichte, Länder, Kunst und mehr.</p>
            <Button variant="accent" size="lg" className="relative mt-5 self-start" icon={Play} onClick={() => nav.go({ type: 'quiz-run', category: 'mixed' })}>
              Los geht's
            </Button>
          </div>
          <button onClick={openRandom} className={`flex items-center gap-4 p-5 text-left ${card} ${cardHover}`}>
            <div className="rounded-xl bg-accent-100 p-3 text-accent-700">
              <Dices size={22} />
            </div>
            <div>
              <div className="font-semibold text-ink">Überrasch mich</div>
              <div className="text-sm text-stone-500">Ein zufälliger Artikel aus der ganzen Wikipedia</div>
            </div>
          </button>
        </div>
      </div>

      {/* Weiterhören / neue Folgen */}
      <Listening data={listening.data} nav={nav} />

      {/* Was geschah heute */}
      {f && f.onThisDay.length > 0 && (
        <>
          <SectionTitle title="Heute vor … Jahren" icon={CalendarDays} />
          <div className={`${card} divide-y divide-stone-100`}>
            {f.onThisDay.slice(0, 6).map((e) => {
              const page = e.pages[0];
              return (
                <button
                  key={`${e.year}-${e.text}`}
                  disabled={!page}
                  onClick={() => page && nav.go({ type: 'article', title: page.title })}
                  className="flex w-full items-start gap-5 px-6 py-4 text-left transition enabled:hover:bg-stone-50"
                >
                  <div className="w-16 shrink-0 font-display text-2xl font-semibold tabular-nums text-accent-600">{e.year}</div>
                  <div className="flex-1 pt-1 text-[15px] leading-relaxed text-stone-700">{e.text}</div>
                  {page && <ArrowRight size={16} className="mt-2 shrink-0 text-stone-300" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Meistgelesen */}
      {f && f.mostRead.length > 0 && (
        <>
          <SectionTitle title="Gerade viel gelesen" icon={TrendingUp} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {f.mostRead.slice(0, 6).map((a, i) => (
              <button
                key={a.title}
                onClick={() => nav.go({ type: 'article', title: a.title })}
                className={`flex items-center gap-4 p-3 text-left ${card} ${cardHover}`}
              >
                <span className="w-6 text-center font-display text-xl font-semibold text-stone-300">{i + 1}</span>
                <Thumb src={a.thumbnail} className="h-14 w-14 shrink-0 rounded-xl" />
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink">{a.title}</div>
                  {a.description && <div className="line-clamp-2 text-[13px] text-stone-500">{a.description}</div>}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* Bild des Tages */}
      {f?.picture && (
        <>
          <SectionTitle title="Bild des Tages" icon={ImageIcon} />
          <figure className={`overflow-hidden ${card}`}>
            <img src={f.picture.thumbnail} alt={f.picture.title} className="max-h-[520px] w-full bg-stone-100 object-cover" loading="lazy" />
            <figcaption className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-4 text-sm">
              <span className="text-stone-700">{f.picture.description ?? f.picture.title}</span>
              <span className="text-stone-500">
                {f.picture.artist && <>Foto: {f.picture.artist} · </>}
                {f.picture.filePage ? (
                  <a href={f.picture.filePage} target="_blank" rel="noreferrer" className="underline decoration-stone-300 underline-offset-2 hover:text-ink">
                    Wikimedia Commons
                  </a>
                ) : (
                  'Wikimedia Commons'
                )}
              </span>
            </figcaption>
          </figure>
        </>
      )}
    </Page>
  );
}

function Listening({ data, nav }: { data?: { inProgress: Episode[]; latest: Episode[] }; nav: Nav }) {
  const player = usePlayer();
  if (!data) return null;
  const { inProgress, latest } = data;
  if (!inProgress.length && !latest.length) {
    return (
      <>
        <SectionTitle title="Zum Hören" icon={Headphones} />
        <button onClick={() => nav.go({ type: 'podcasts' })} className={`flex w-full items-center gap-4 p-5 text-left ${card} ${cardHover}`}>
          <div className="rounded-xl bg-violet-100 p-3 text-violet-800">
            <Headphones size={22} />
          </div>
          <div className="flex-1">
            <div className="font-semibold text-ink">Wissens-Podcasts entdecken</div>
            <div className="text-sm text-stone-500">Terra X, Quarks, Geschichten aus der Geschichte und mehr. Abonnier ein paar, dann landen neue Folgen hier.</div>
          </div>
          <ArrowRight size={18} className="text-stone-400" />
        </button>
      </>
    );
  }
  const list = [...inProgress, ...latest.filter((l) => !inProgress.some((i) => i.id === l.id))].slice(0, 6);
  return (
    <>
      <SectionTitle
        title={inProgress.length ? 'Weiterhören' : 'Neue Folgen'}
        icon={Headphones}
        action={
          <button onClick={() => nav.go({ type: 'podcasts' })} className="text-sm font-medium text-stone-500 hover:text-ink">
            Alle Podcasts
          </button>
        }
      />
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((e) => {
          const pct = e.duration && e.position ? (e.position / e.duration) * 100 : 0;
          return (
            <div key={e.id} className={`flex items-center gap-4 p-3 ${card}`}>
              <Thumb src={e.image || e.podcastImage} className="h-16 w-16 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-stone-500">{e.podcastTitle}</div>
                <div className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{e.title}</div>
                {pct > 0 ? (
                  <ProgressBar value={pct} className="mt-2" />
                ) : (
                  <div className="mt-1 text-[12px] text-stone-500">
                    {[shortDate(e.publishedAt), durationLabel(e.duration)].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
              <button
                title="Abspielen"
                onClick={() => player.play(e)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-white transition hover:scale-105"
              >
                <Play size={16} fill="currentColor" className="translate-x-px" />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

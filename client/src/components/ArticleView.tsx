import { useEffect, useState } from 'react';
import { AArrowDown, AArrowUp, Bookmark, BookmarkCheck, CircleCheck, Clock, ExternalLink, Brain } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { Article } from '../types';
import { useAsync } from '../lib/useAsync';
import { BackButton, Button, ErrorNote, Page, Skeleton, useToast } from './ui';

const SIZES = [16, 17, 18, 19, 20, 22];

function useReadingProgress() {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    const onScroll = () => {
      const max = main.scrollHeight - main.clientHeight;
      setPct(max > 0 ? Math.min(100, (main.scrollTop / max) * 100) : 0);
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => main.removeEventListener('scroll', onScroll);
  }, []);
  return pct;
}

const slug = (s: string) => `sec-${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`;

export default function ArticleView({ title, nav, onActivity }: { title: string; nav: Nav; onActivity: () => void }) {
  const article = useAsync(() => api.article(title), [title]);
  const [size, setSize] = useState(() => Number(localStorage.getItem('kopfsache.fontSize')) || 19);
  const progress = useReadingProgress();
  const toast = useToast();
  const a = article.data;

  const changeSize = (dir: 1 | -1) => {
    const i = Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(size) + dir));
    const next = SIZES[i] ?? 19;
    setSize(next);
    localStorage.setItem('kopfsache.fontSize', String(next));
  };

  const update = async (patch: { saved?: boolean; read?: boolean }) => {
    if (!a) return;
    try {
      const item = await api.updateLibrary(a.title, { ...patch, description: a.description, thumbnail: a.thumbnail });
      article.setData((prev) => prev && ({ ...prev, saved: item.saved, readAt: item.readAt } as Article));
      if (patch.saved !== undefined) toast(patch.saved ? 'Auf deiner Leseliste' : 'Von der Leseliste entfernt');
      if (patch.read) {
        toast('Stark, Artikel geschafft!');
        onActivity();
      }
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const toc = a?.sections.filter((s) => s.level === 2) ?? [];

  return (
    <>
      <div className="sticky top-0 z-20 h-0.5 bg-transparent">
        <div className="h-full bg-accent-500 transition-[width] duration-150" style={{ width: `${progress}%` }} />
      </div>
      <Page width="max-w-6xl">
        <div className="flex items-center justify-between">
          <BackButton onClick={nav.back} />
          {a && (
            <div className="-mt-6 flex items-center gap-1">
              <button title="Schrift kleiner" onClick={() => changeSize(-1)} className="rounded-full p-2 text-stone-500 hover:bg-stone-900/5 hover:text-ink">
                <AArrowDown size={18} />
              </button>
              <button title="Schrift größer" onClick={() => changeSize(1)} className="rounded-full p-2 text-stone-500 hover:bg-stone-900/5 hover:text-ink">
                <AArrowUp size={18} />
              </button>
              <Button size="sm" variant={a.saved ? 'primary' : 'secondary'} icon={a.saved ? BookmarkCheck : Bookmark} onClick={() => update({ saved: !a.saved })}>
                {a.saved ? 'Gemerkt' : 'Merken'}
              </Button>
              <a href={a.url} target="_blank" rel="noreferrer" title="Auf Wikipedia öffnen" className="rounded-full p-2 text-stone-500 hover:bg-stone-900/5 hover:text-ink">
                <ExternalLink size={17} />
              </a>
            </div>
          )}
        </div>

        {article.error && (
          <div className="mx-auto max-w-2xl">
            <ErrorNote error={article.error} onRetry={article.reload} />
          </div>
        )}

        {article.loading && !a && (
          <div className="mx-auto max-w-[68ch] space-y-4">
            <Skeleton className="h-72" />
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        )}

        {a && (
          <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_220px]">
            <article className="mx-auto w-full max-w-[68ch]">
              {a.image && (
                <img src={a.image} alt={a.title} className="mb-8 max-h-[420px] w-full rounded-2xl bg-stone-100 object-cover shadow-card" />
              )}
              <h1 className="font-display text-[44px] font-semibold leading-[1.08] text-ink lg:text-[52px]">{a.title}</h1>
              {a.description && <p className="mt-3 text-lg text-stone-500">{a.description}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-stone-500">
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={14} /> {a.readingMinutes} Min Lesezeit
                </span>
                {a.readAt && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <CircleCheck size={14} /> gelesen
                  </span>
                )}
                <span>Quelle: Wikipedia</span>
              </div>

              <div className="mt-8 font-serif text-ink/90" style={{ fontSize: size, lineHeight: 1.7 }}>
                {a.lead.map((p, i) => (
                  <p key={i} className={`mb-5 ${i === 0 ? 'text-[1.08em] text-ink' : ''}`}>
                    {p}
                  </p>
                ))}
                {a.sections.map((s) => {
                  const H = s.level === 2 ? 'h2' : 'h3';
                  return (
                    <section key={`${s.level}-${s.heading}`} id={s.level === 2 ? slug(s.heading) : undefined} className="scroll-mt-6">
                      <H
                        className={
                          s.level === 2
                            ? 'mb-3 mt-12 font-display text-[1.6em] font-semibold leading-tight text-ink'
                            : 'mb-2 mt-8 font-sans text-[1.05em] font-semibold text-ink'
                        }
                      >
                        {s.heading}
                      </H>
                      {s.paragraphs.map((p, i) => (
                        <p key={i} className="mb-5">
                          {p}
                        </p>
                      ))}
                    </section>
                  );
                })}
              </div>

              <div className="mt-12 rounded-2xl bg-white p-6 text-center shadow-card ring-1 ring-stone-900/[0.06]">
                {a.readAt ? (
                  <>
                    <CircleCheck size={28} className="mx-auto text-emerald-600" />
                    <p className="mt-2 font-display text-xl font-semibold">Gelesen. Nice.</p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <Button icon={Brain} variant="primary" onClick={() => nav.go({ type: 'quiz-run', category: 'mixed' })}>
                        Wissen testen
                      </Button>
                      <Button variant="ghost" onClick={() => update({ read: false })}>
                        Doch nicht gelesen
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-display text-xl font-semibold">Durch?</p>
                    <p className="mt-1 text-sm text-stone-500">Markier den Artikel als gelesen, das zählt für deine Serie.</p>
                    <Button variant="accent" size="lg" icon={CircleCheck} className="mt-4" onClick={() => update({ read: true })}>
                      Als gelesen markieren
                    </Button>
                  </>
                )}
              </div>

              <p className="mt-8 text-[12px] leading-relaxed text-stone-500">
                Text aus dem Artikel{' '}
                <a href={a.url} target="_blank" rel="noreferrer" className="underline decoration-stone-300 underline-offset-2 hover:text-ink">
                  „{a.title}“
                </a>{' '}
                der Wikipedia, Die freie Enzyklopädie. Lizenz:{' '}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/deed.de"
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-stone-300 underline-offset-2 hover:text-ink"
                >
                  CC BY-SA 4.0
                </a>
                . Die Autorinnen und Autoren stehen in der{' '}
                <a
                  href={`${a.url}${a.url.includes('?') ? '&' : '?'}action=history`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-stone-300 underline-offset-2 hover:text-ink"
                >
                  Versionsgeschichte
                </a>
                . Tabellen, Bilder und Formeln sind hier ausgelassen.
              </p>
            </article>

            {toc.length > 2 && (
              <aside className="hidden xl:block">
                <div className="sticky top-8">
                  <div className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-stone-400">Inhalt</div>
                  <nav className="space-y-1 border-l border-stone-200">
                    {toc.map((s) => (
                      <button
                        key={s.heading}
                        onClick={() => document.getElementById(slug(s.heading))?.scrollIntoView({ behavior: 'smooth' })}
                        className="-ml-px block border-l-2 border-transparent py-1 pl-3 text-left text-[13px] text-stone-500 hover:border-accent-500 hover:text-ink"
                      >
                        {s.heading}
                      </button>
                    ))}
                  </nav>
                </div>
              </aside>
            )}
          </div>
        )}
      </Page>
    </>
  );
}

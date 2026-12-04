import { useEffect, useState } from 'react';
import { Check, CircleCheck, Pause, Play, Plus, RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { Episode } from '../types';
import { useAsync } from '../lib/useAsync';
import { usePlayer } from '../lib/player';
import { durationLabel, shortDate } from '../lib/format';
import { BackButton, Button, card, ErrorNote, Page, ProgressBar, Skeleton, Thumb, useToast } from './ui';

export default function PodcastView({ id, nav }: { id: number; nav: Nav }) {
  const [refresh, setRefresh] = useState(0);
  const pod = useAsync(() => api.podcast(id, refresh > 0), [id, refresh]);
  const player = usePlayer();
  const toast = useToast();
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [descOpen, setDescOpen] = useState(false);
  const p = pod.data;

  // keep positions in sync with what the player reports
  useEffect(() => {
    const u = player.lastUpdate;
    if (!u || u.podcastId !== id) return;
    pod.setData((prev) => prev && { ...prev, episodes: prev.episodes.map((e) => (e.id === u.id ? { ...e, position: u.position, played: u.played } : e)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.lastUpdate, id]);

  const toggleSub = async () => {
    if (!p) return;
    try {
      const next = await api.subscribe(p.id, !p.subscribed);
      pod.setData(() => ({ ...next, refreshError: p.refreshError }));
      toast(next.subscribed ? 'Abonniert. Neue Folgen findest du unter „Heute“.' : 'Abo beendet');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const markPlayed = async (e: Episode) => {
    try {
      const u = await api.progress(e.id, { position: 0, played: !e.played });
      pod.setData((prev) => prev && { ...prev, episodes: prev.episodes.map((x) => (x.id === u.id ? u : x)) });
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const episodes = p ? (showAll ? p.episodes : p.episodes.slice(0, 30)) : [];

  return (
    <Page width="max-w-5xl">
      <BackButton onClick={nav.back} />
      {pod.error && <ErrorNote error={pod.error} onRetry={pod.reload} />}
      {pod.loading && !p && (
        <div className="flex gap-8">
          <Skeleton className="h-52 w-52" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-20" />
          </div>
        </div>
      )}

      {p && (
        <>
          <header className="flex flex-col gap-8 sm:flex-row">
            <Thumb src={p.image} className="aspect-square w-52 shrink-0 rounded-3xl shadow-lift" />
            <div className="min-w-0 flex-1">
              {p.author && <div className="mb-1 text-sm font-medium text-stone-500">{p.author}</div>}
              <h1 className="font-display text-4xl font-semibold leading-tight text-ink">{p.title}</h1>
              {p.description && (
                <p
                  onClick={() => setDescOpen((o) => !o)}
                  className={`mt-3 cursor-pointer whitespace-pre-line text-[15px] leading-relaxed text-stone-600 ${descOpen ? '' : 'line-clamp-3'}`}
                >
                  {p.description}
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button variant={p.subscribed ? 'secondary' : 'accent'} icon={p.subscribed ? Check : Plus} onClick={toggleSub}>
                  {p.subscribed ? 'Abonniert' : 'Abonnieren'}
                </Button>
                {p.episodes[0] && (
                  <Button variant="primary" icon={Play} onClick={() => player.play(p.episodes[0])}>
                    Neueste Folge
                  </Button>
                )}
                <Button variant="ghost" icon={RefreshCw} onClick={() => setRefresh((r) => r + 1)} disabled={pod.loading}>
                  Aktualisieren
                </Button>
              </div>
              {p.refreshError && <p className="mt-3 text-[13px] text-amber-700">Konnte nicht aktualisieren: {p.refreshError}</p>}
            </div>
          </header>

          <h2 className="mb-4 mt-12 font-display text-2xl font-semibold">
            Folgen <span className="text-stone-400">{p.episodes.length}</span>
          </h2>
          <div className={`${card} divide-y divide-stone-100`}>
            {episodes.map((e) => {
              const current = player.episode?.id === e.id;
              const pct = !e.played && e.duration && e.position ? (e.position / e.duration) * 100 : 0;
              return (
                <div key={e.id} className={`px-5 py-4 ${current ? 'bg-accent-50/60' : ''}`}>
                  <div className="flex items-start gap-4">
                    <button
                      title={current && player.playing ? 'Pause' : 'Abspielen'}
                      onClick={() => (current ? player.toggle() : player.play(e))}
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:scale-105 ${
                        current ? 'bg-accent-600 text-white' : 'bg-ink text-white'
                      }`}
                    >
                      {current && player.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="translate-x-px" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <button className="text-left" onClick={() => setExpanded((x) => (x === e.id ? null : e.id))}>
                        <div className={`font-semibold leading-snug ${e.played ? 'text-stone-400' : 'text-ink'}`}>{e.title}</div>
                      </button>
                      <div className="mt-0.5 flex items-center gap-2 text-[12px] text-stone-500">
                        {[shortDate(e.publishedAt), durationLabel(e.duration)].filter(Boolean).join(' · ')}
                        {e.played && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CircleCheck size={12} /> gehört
                          </span>
                        )}
                      </div>
                      {pct > 0 && <ProgressBar value={pct} className="mt-2 max-w-xs" />}
                      {expanded === e.id && (
                        <div className="mt-3 animate-fade-up">
                          {e.description && <p className="whitespace-pre-line text-[14px] leading-relaxed text-stone-600">{e.description}</p>}
                          <button onClick={() => markPlayed(e)} className="mt-2 text-[13px] font-medium text-stone-500 underline underline-offset-2 hover:text-ink">
                            {e.played ? 'Als ungehört markieren' : 'Als gehört markieren'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {!showAll && p.episodes.length > 30 && (
            <div className="mt-4 text-center">
              <Button onClick={() => setShowAll(true)}>Alle {p.episodes.length} Folgen zeigen</Button>
            </div>
          )}
        </>
      )}
    </Page>
  );
}

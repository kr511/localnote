import { useEffect, useState } from 'react';
import { Headphones, LoaderCircle, Play, Rss, Search, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { PodcastHit } from '../types';
import { useAsync } from '../lib/useAsync';
import { usePlayer } from '../lib/player';
import { durationLabel, shortDate } from '../lib/format';
import { card, cardHover, ErrorNote, Page, PageHeader, ProgressBar, SectionTitle, Skeleton, Spinner, Thumb, useToast } from './ui';

const looksLikeUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

export default function PodcastsView({ nav }: { nav: Nav }) {
  const subs = useAsync(() => api.podcasts(), []);
  const home = useAsync(() => api.listeningHome(), []);
  const recommended = useAsync(() => api.recommendedPodcasts(), []);
  const player = usePlayer();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PodcastHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<Error | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q || looksLikeUrl(q)) {
      setHits(null);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      api
        .searchPodcasts(q)
        .then((r) => alive && (setHits(r), setSearchError(null)))
        .catch((e) => alive && setSearchError(e))
        .finally(() => alive && setSearching(false));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  const open = async (feedUrl: string) => {
    setOpening(feedUrl);
    try {
      const p = await api.openPodcast(feedUrl);
      nav.go({ type: 'podcast', id: p.id });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setOpening(null);
    }
  };

  const continueList = home.data?.inProgress ?? [];
  const latest = home.data?.latest ?? [];

  return (
    <Page>
      <PageHeader title="Podcasts" subtitle="Echte Wissens-Podcasts zum Nebenbei-Schlauwerden. Gestreamt, deine Position merkt sich Kopfsache." />

      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault();
          if (looksLikeUrl(query)) open(query.trim());
        }}
      >
        <Search size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Podcast suchen oder RSS-Adresse einfügen"
          className="h-14 w-full rounded-2xl bg-white pl-14 pr-12 text-[16px] text-ink shadow-card outline-none ring-1 ring-stone-900/[0.08] placeholder:text-stone-400 focus:ring-2 focus:ring-accent-500"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:text-ink">
            <X size={18} />
          </button>
        )}
      </form>

      {looksLikeUrl(query) && (
        <button onClick={() => open(query.trim())} className={`mt-3 flex w-full items-center gap-3 p-4 text-left ${card} ${cardHover}`}>
          <Rss size={18} className="text-accent-600" />
          <span className="flex-1 truncate text-sm">
            Feed öffnen: <span className="text-stone-500">{query.trim()}</span>
          </span>
          {opening && <LoaderCircle size={16} className="animate-spin" />}
        </button>
      )}

      {query.trim() && !looksLikeUrl(query) && (
        <div className="mt-4">
          {searching && !hits && <Spinner label="Suche…" />}
          {searchError && <ErrorNote error={searchError} compact />}
          {hits && hits.length === 0 && !searching && <p className="text-sm text-stone-500">Kein Podcast gefunden.</p>}
          {hits && hits.length > 0 && <HitGrid hits={hits} onOpen={open} opening={opening} />}
        </div>
      )}

      {continueList.length > 0 && (
        <>
          <SectionTitle title="Weiterhören" icon={Headphones} />
          <div className="grid gap-3 md:grid-cols-2">
            {continueList.map((e) => (
              <div key={e.id} className={`flex items-center gap-4 p-3 ${card}`}>
                <Thumb src={e.image || e.podcastImage} className="h-16 w-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-stone-500">{e.podcastTitle}</div>
                  <div className="line-clamp-2 text-[14px] font-semibold text-ink">{e.title}</div>
                  <ProgressBar value={e.duration ? (e.position / e.duration) * 100 : 0} className="mt-2" />
                </div>
                <PlayButton onClick={() => player.play(e)} />
              </div>
            ))}
          </div>
        </>
      )}

      <SectionTitle title="Deine Abos" />
      {subs.data && subs.data.length === 0 && (
        <p className="rounded-2xl border border-dashed border-stone-300 px-6 py-6 text-sm text-stone-500">
          Noch keine Abos. Such oben nach einem Podcast oder nimm einen aus den Empfehlungen. Auf der Podcast-Seite dann <b>Abonnieren</b> klicken.
        </p>
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {subs.data?.map((p) => (
          <button key={p.id} onClick={() => nav.go({ type: 'podcast', id: p.id })} className="group text-left">
            <div className="relative">
              <Thumb src={p.image} className={`aspect-square w-full rounded-2xl shadow-card transition group-hover:-translate-y-0.5 group-hover:shadow-lift`} />
              {p.unplayed > 0 && (
                <span className="absolute right-2 top-2 rounded-full bg-accent-600 px-2 py-0.5 text-[11px] font-bold text-white shadow">{p.unplayed}</span>
              )}
            </div>
            <div className="mt-2 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{p.title}</div>
            {p.latestEpisodeAt && <div className="text-[12px] text-stone-500">Neu: {shortDate(p.latestEpisodeAt)}</div>}
          </button>
        ))}
      </div>

      {latest.length > 0 && (
        <>
          <SectionTitle title="Neue Folgen" />
          <div className={`${card} divide-y divide-stone-100`}>
            {latest.slice(0, 8).map((e) => (
              <div key={e.id} className="flex items-center gap-4 px-4 py-3">
                <Thumb src={e.image || e.podcastImage} className="h-12 w-12 shrink-0 rounded-lg" />
                <button className="min-w-0 flex-1 text-left" onClick={() => nav.go({ type: 'podcast', id: e.podcastId })}>
                  <div className="truncate text-[14px] font-semibold text-ink">{e.title}</div>
                  <div className="truncate text-[12px] text-stone-500">
                    {[e.podcastTitle, shortDate(e.publishedAt), durationLabel(e.duration)].filter(Boolean).join(' · ')}
                  </div>
                </button>
                <PlayButton onClick={() => player.play(e)} />
              </div>
            ))}
          </div>
        </>
      )}

      <SectionTitle title="Empfohlen" icon={Sparkles} />
      {recommended.error && <ErrorNote error={recommended.error} onRetry={recommended.reload} />}
      {recommended.loading && !recommended.data && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      )}
      {recommended.data && <HitGrid hits={recommended.data} onOpen={open} opening={opening} />}
      <p className="mt-6 text-[12px] text-stone-400">
        Suche und Empfehlungen über das öffentliche Podcast-Verzeichnis von Apple. Die Folgen kommen direkt von den Anbietern.
      </p>
    </Page>
  );
}

function PlayButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      title="Abspielen"
      onClick={onClick}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-white transition hover:scale-105"
    >
      <Play size={16} fill="currentColor" className="translate-x-px" />
    </button>
  );
}

function HitGrid({ hits, onOpen, opening }: { hits: PodcastHit[]; onOpen: (url: string) => void; opening: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {hits.map((h) => (
        <button key={h.feedUrl} onClick={() => onOpen(h.feedUrl)} disabled={!!opening} className="group text-left disabled:cursor-wait">
          <div className="relative">
            <Thumb src={h.image} className="aspect-square w-full rounded-2xl shadow-card transition group-hover:-translate-y-0.5 group-hover:shadow-lift" />
            {opening === h.feedUrl && (
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/70">
                <LoaderCircle className="animate-spin text-ink" />
              </div>
            )}
          </div>
          <div className="mt-2 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{h.title}</div>
          <div className="truncate text-[12px] text-stone-500">{h.topic ?? h.author}</div>
        </button>
      ))}
    </div>
  );
}

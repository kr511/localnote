import { useEffect, useState } from 'react';
import { Bookmark, CircleCheck, Clock, Dices, Search, X } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import type { ArticleSummary, LibraryItem } from '../types';
import { useAsync } from '../lib/useAsync';
import { TOPIC_TONES, FALLBACK_TONE } from '../lib/style';
import { Button, card, cardHover, Empty, ErrorNote, Page, PageHeader, ProgressBar, SectionTitle, Skeleton, Spinner, Thumb } from './ui';

export default function ReadView({ nav }: { nav: Nav }) {
  const topics = useAsync(() => api.topics(), []);
  const library = useAsync(() => api.library(), []);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ArticleSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<Error | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearchError(null);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      api
        .searchWiki(q)
        .then((r) => alive && (setResults(r), setSearchError(null)))
        .catch((e) => alive && setSearchError(e))
        .finally(() => alive && setSearching(false));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  const random = async (topic?: string) => {
    try {
      const { title } = await api.randomArticle(topic);
      nav.go({ type: 'article', title });
    } catch {
      /* shown in article view */
    }
  };

  return (
    <Page>
      <PageHeader
        title="Lesen"
        subtitle="Handverlesene Wikipedia-Artikel zu den großen Themen. Oder such dir einfach selbst was aus."
        actions={
          <Button icon={Dices} onClick={() => random()}>
            Zufallsartikel
          </Button>
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (results?.[0]) nav.go({ type: 'article', title: results[0].title });
          else if (query.trim()) nav.go({ type: 'article', title: query.trim() });
        }}
        className="relative"
      >
        <Search size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Wikipedia durchsuchen, z. B. Schwarzes Loch, Kleopatra, Bauhaus …"
          className="h-14 w-full rounded-2xl bg-white pl-14 pr-12 text-[16px] text-ink shadow-card outline-none ring-1 ring-stone-900/[0.08] placeholder:text-stone-400 focus:ring-2 focus:ring-accent-500"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:text-ink">
            <X size={18} />
          </button>
        )}
      </form>

      {query.trim() && (
        <div className="mt-4">
          {searching && !results && <Spinner label="Suche…" />}
          {searchError && <ErrorNote error={searchError} compact />}
          {results && results.length === 0 && !searching && <p className="text-sm text-stone-500">Nichts gefunden. Anders formulieren?</p>}
          {results && results.length > 0 && (
            <div className={`${card} divide-y divide-stone-100 overflow-hidden`}>
              {results.map((r) => (
                <button key={r.title} onClick={() => nav.go({ type: 'article', title: r.title })} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-stone-50">
                  <Thumb src={r.thumbnail} className="h-12 w-12 shrink-0 rounded-lg" />
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{r.title}</div>
                    {r.description && <div className="truncate text-sm text-stone-500">{r.description}</div>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <SectionTitle title="Themen" />
      {topics.error && <ErrorNote error={topics.error} onRetry={topics.reload} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {topics.loading && !topics.data && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-44" />)}
        {topics.data?.map((t) => {
          const tone = TOPIC_TONES[t.id] ?? FALLBACK_TONE;
          const Icon = tone.icon;
          return (
            <button key={t.id} onClick={() => nav.go({ type: 'topic', id: t.id })} className={`group flex flex-col p-5 text-left ${card} ${cardHover}`}>
              <div className={`mb-6 inline-flex self-start rounded-xl p-2.5 ${tone.tint} ${tone.text}`}>
                <Icon size={22} strokeWidth={2} />
              </div>
              <div className="font-display text-xl font-semibold text-ink">{t.name}</div>
              <div className="text-sm text-stone-500">{t.tagline}</div>
              <div className="mt-5 flex items-center gap-3 text-[12px] text-stone-500">
                <ProgressBar value={(t.read / t.count) * 100} tone={tone.solid} className="flex-1" />
                <span className="tabular-nums">
                  {t.read}/{t.count}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <SectionTitle title="Deine Leseliste" icon={Bookmark} />
      {library.data && library.data.saved.length === 0 && (
        <Empty icon={Bookmark} title="Noch nichts gemerkt">
          Tipp im Artikel oben auf <b>Merken</b>, dann landet er hier.
        </Empty>
      )}
      <ArticleList items={library.data?.saved ?? []} nav={nav} />

      {library.data && library.data.history.length > 0 && (
        <>
          <SectionTitle title="Zuletzt geöffnet" icon={Clock} />
          <ArticleList items={library.data.history.slice(0, 9)} nav={nav} />
        </>
      )}
    </Page>
  );
}

function ArticleList({ items, nav }: { items: LibraryItem[]; nav: Nav }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((a) => (
        <button key={a.title} onClick={() => nav.go({ type: 'article', title: a.title })} className={`flex items-center gap-3 p-3 text-left ${card} ${cardHover}`}>
          <Thumb src={a.thumbnail} className="h-14 w-14 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-semibold text-ink">{a.title}</span>
              {a.readAt && <CircleCheck size={14} className="shrink-0 text-emerald-600" aria-label="gelesen" />}
            </div>
            {a.description && <div className="line-clamp-2 text-[13px] text-stone-500">{a.description}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}

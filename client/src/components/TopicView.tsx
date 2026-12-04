import { Bookmark, CircleCheck, Dices } from 'lucide-react';
import { api } from '../api';
import type { Nav } from '../App';
import { useAsync } from '../lib/useAsync';
import { FALLBACK_TONE, TOPIC_TONES } from '../lib/style';
import { BackButton, Button, card, cardHover, ErrorNote, Page, PageHeader, ProgressBar, Skeleton, Thumb } from './ui';

export default function TopicView({ id, nav }: { id: string; nav: Nav }) {
  const topic = useAsync(() => api.topic(id), [id]);
  const tone = TOPIC_TONES[id] ?? FALLBACK_TONE;
  const Icon = tone.icon;
  const t = topic.data;
  const read = t?.articles.filter((a) => a.read).length ?? 0;

  const next = () => {
    if (!t?.articles.length) return;
    const unread = t.articles.filter((a) => !a.read);
    const pool = unread.length ? unread : t.articles;
    nav.go({ type: 'article', title: pool[Math.floor(Math.random() * pool.length)].title });
  };

  return (
    <Page>
      <BackButton onClick={nav.back} />
      <PageHeader
        eyebrow={
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${tone.tint} ${tone.text}`}>
            <Icon size={14} /> Thema
          </span>
        }
        title={t?.name ?? ' '}
        subtitle={t ? `${t.tagline}. ${read} von ${t.articles.length} gelesen.` : undefined}
        actions={
          t && (
            <Button variant="primary" icon={Dices} onClick={next}>
              Nächster Artikel
            </Button>
          )
        }
      />
      {t && <ProgressBar value={(read / Math.max(1, t.articles.length)) * 100} tone={tone.solid} className="-mt-4 mb-8 max-w-sm" />}

      {topic.error && <ErrorNote error={topic.error} onRetry={topic.reload} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {topic.loading && !t && Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-64" />)}
        {t?.articles.map((a) => (
          <button
            key={a.title}
            onClick={() => nav.go({ type: 'article', title: a.title })}
            className={`group flex flex-col overflow-hidden text-left ${card} ${cardHover} ${a.read ? 'opacity-80' : ''}`}
          >
            <Thumb src={a.thumbnail} tone={tone} className="h-36 w-full" />
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-lg font-semibold leading-snug text-ink">{a.title}</h3>
                {a.read ? (
                  <CircleCheck size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-label="gelesen" />
                ) : a.saved ? (
                  <Bookmark size={16} className="mt-1 shrink-0 text-accent-600" aria-label="gemerkt" />
                ) : null}
              </div>
              {a.description && <p className="mt-1 line-clamp-2 text-[13px] text-stone-500">{a.description}</p>}
            </div>
          </button>
        ))}
      </div>
    </Page>
  );
}

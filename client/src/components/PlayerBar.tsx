import { useEffect, useRef } from 'react';
import { LoaderCircle, Pause, Play, RotateCcw, RotateCw, X } from 'lucide-react';
import { RATES, usePlayer } from '../lib/player';
import { clock } from '../lib/format';
import type { Nav } from '../App';
import { Thumb } from './ui';

export default function PlayerBar({ nav, onListened }: { nav: Nav; onListened: () => void }) {
  const p = usePlayer();
  const wasPlaying = useRef(false);

  // streak may change after listening
  useEffect(() => {
    if (wasPlaying.current && !p.playing) onListened();
    wasPlaying.current = p.playing;
  }, [p.playing, onListened]);

  // Space toggles playback unless you're typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || !p.episode || t.closest('input, textarea, button, [contenteditable]')) return;
      if (document.querySelector('[data-quiz-active]')) return;
      e.preventDefault();
      p.toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p]);

  if (!p.episode) return null;
  const ep = p.episode;
  const dur = p.duration || ep.duration || 0;
  const pct = dur ? (p.position / dur) * 100 : 0;
  const nextRate = RATES[(RATES.indexOf(p.rate) + 1) % RATES.length] ?? 1;

  return (
    <div className="border-t border-stone-900/[0.06] bg-white/90 px-5 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => nav.go({ type: 'podcast', id: ep.podcastId })}>
          <Thumb src={ep.image || ep.podcastImage} className="h-11 w-11 shrink-0 rounded-lg" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-ink">{ep.title}</div>
            <div className="truncate text-xs text-stone-500">{p.error ?? ep.podcastTitle}</div>
          </div>
        </button>

        <div className="flex w-[46%] max-w-xl flex-col items-center gap-1.5">
          <div className="flex items-center gap-2">
            <button title="15 Sekunden zurück" onClick={() => p.skip(-15)} className="rounded-full p-2 text-stone-500 hover:bg-stone-100 hover:text-ink">
              <RotateCcw size={18} />
            </button>
            <button
              title={p.playing ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)'}
              onClick={p.toggle}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-white shadow-sm transition hover:scale-105"
            >
              {p.loading && p.playing ? (
                <LoaderCircle size={18} className="animate-spin" />
              ) : p.playing ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" className="translate-x-px" />
              )}
            </button>
            <button title="30 Sekunden vor" onClick={() => p.skip(30)} className="rounded-full p-2 text-stone-500 hover:bg-stone-100 hover:text-ink">
              <RotateCw size={18} />
            </button>
          </div>
          <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-stone-500">
            <span className="w-12 text-right">{clock(p.position)}</span>
            <input
              type="range"
              className="seek"
              min={0}
              max={dur || 1}
              step={1}
              value={Math.min(p.position, dur || 1)}
              style={{ ['--seek' as string]: `${pct}%` }}
              onChange={(e) => p.seek(Number(e.target.value))}
              aria-label="Position"
            />
            <span className="w-12">{dur ? clock(dur) : '--:--'}</span>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-end gap-1">
          <button
            title="Geschwindigkeit"
            onClick={() => p.setRate(nextRate)}
            className="min-w-[52px] rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums text-stone-600 ring-1 ring-stone-900/10 hover:bg-stone-50"
          >
            {p.rate.toLocaleString('de-DE')}×
          </button>
          <button title="Player schließen" onClick={p.close} className="rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-ink">
            <X size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

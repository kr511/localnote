import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import type { Episode } from '../types';

export const RATES = [0.8, 1, 1.25, 1.5, 1.75, 2];
const REPORT_EVERY_MS = 10_000;

interface PlayerApi {
  episode: Episode | null;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  rate: number;
  error: string | null;
  play: (e: Episode) => void;
  toggle: () => void;
  seek: (sec: number) => void;
  skip: (delta: number) => void;
  setRate: (r: number) => void;
  close: () => void;
  /** episode updates from the server (position, played) so lists stay in sync */
  lastUpdate: Episode | null;
}

const Ctx = createContext<PlayerApi | null>(null);

export function usePlayer(): PlayerApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('PlayerProvider fehlt');
  return c;
}

/** One <audio> for the whole app, so playback continues while you browse. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  if (!audioRef.current && typeof Audio !== 'undefined') {
    audioRef.current = new Audio();
    audioRef.current.preload = 'metadata';
  }
  const audio = audioRef.current!;

  const [episode, setEpisode] = useState<Episode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRateState] = useState(() => Number(localStorage.getItem('kopfsache.rate')) || 1);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Episode | null>(null);

  const episodeRef = useRef<Episode | null>(null);
  const listenedSince = useRef<number | null>(null); // wall clock while playing
  const listened = useRef(0);
  /** set when we pause ourselves (switching/closing) and already reported */
  const quietPause = useRef(false);

  /** Sends position + seconds heard since the last report. */
  const report = useCallback(
    (opts: { played?: boolean; keepalive?: boolean } = {}) => {
      const ep = episodeRef.current;
      if (!ep) return;
      if (listenedSince.current !== null) {
        listened.current += (Date.now() - listenedSince.current) / 1000;
        listenedSince.current = audio.paused ? null : Date.now();
      }
      const heard = Math.round(listened.current);
      listened.current = 0;
      const dur = Number.isFinite(audio.duration) ? audio.duration : undefined;
      api
        .progress(ep.id, { position: opts.played ? 0 : audio.currentTime, duration: dur, listened: heard, played: opts.played }, opts.keepalive)
        .then((e) => setLastUpdate(e))
        .catch(() => {});
    },
    [audio],
  );

  useEffect(() => {
    const on = (type: string, fn: () => void) => {
      audio.addEventListener(type, fn);
      return () => audio.removeEventListener(type, fn);
    };
    const offs = [
      on('timeupdate', () => setPosition(audio.currentTime)),
      on('durationchange', () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)),
      on('play', () => {
        setPlaying(true);
        listenedSince.current = Date.now();
      }),
      on('playing', () => setLoading(false)),
      on('waiting', () => setLoading(true)),
      on('pause', () => {
        setPlaying(false);
        if (quietPause.current) {
          quietPause.current = false;
          return;
        }
        report();
        listenedSince.current = null;
      }),
      on('ended', () => {
        setPlaying(false);
        report({ played: true });
        listenedSince.current = null;
      }),
      on('error', () => {
        setLoading(false);
        setPlaying(false);
        if (audio.src) setError('Die Folge lässt sich gerade nicht abspielen. Bist du online?');
      }),
    ];
    const timer = setInterval(() => {
      if (!audio.paused) report();
    }, REPORT_EVERY_MS);
    const unload = () => report({ keepalive: true });
    window.addEventListener('beforeunload', unload);
    return () => {
      offs.forEach((off) => off());
      clearInterval(timer);
      window.removeEventListener('beforeunload', unload);
    };
  }, [audio, report]);

  /** Final report for the current episode, then pause without a second report. */
  const stopCurrent = useCallback(() => {
    if (!episodeRef.current) return;
    report();
    listenedSince.current = null;
    if (!audio.paused) {
      quietPause.current = true;
      audio.pause();
    }
  }, [audio, report]);

  const play = useCallback(
    (e: Episode) => {
      if (episodeRef.current?.id === e.id) {
        if (audio.paused) audio.play().catch(() => {});
        return;
      }
      stopCurrent();
      episodeRef.current = e;
      setEpisode(e);
      setError(null);
      setLoading(true);
      setPosition(e.played ? 0 : e.position);
      setDuration(e.duration ?? 0);
      audio.src = e.audioUrl;
      audio.playbackRate = rate;
      const start = e.played ? 0 : e.position;
      const begin = () => {
        if (start > 0 && (!audio.duration || start < audio.duration - 5)) audio.currentTime = start;
        audio.play().catch(() => setLoading(false));
      };
      audio.addEventListener('loadedmetadata', begin, { once: true });
      audio.load();
    },
    [audio, rate, stopCurrent],
  );

  const toggle = useCallback(() => {
    if (!episodeRef.current) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  }, [audio]);

  const seek = useCallback(
    (sec: number) => {
      const max = Number.isFinite(audio.duration) ? audio.duration : sec;
      audio.currentTime = Math.max(0, Math.min(sec, max));
      setPosition(audio.currentTime);
    },
    [audio],
  );

  const skip = useCallback((delta: number) => seek(audio.currentTime + delta), [audio, seek]);

  const setRate = useCallback(
    (r: number) => {
      audio.playbackRate = r;
      setRateState(r);
      localStorage.setItem('kopfsache.rate', String(r));
    },
    [audio],
  );

  const close = useCallback(() => {
    stopCurrent();
    episodeRef.current = null;
    audio.removeAttribute('src');
    audio.load();
    setEpisode(null);
    setPlaying(false);
  }, [audio, stopCurrent]);

  // Media keys and the Windows media overlay
  useEffect(() => {
    if (!('mediaSession' in navigator) || !episode) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: episode.title,
      artist: episode.podcastTitle ?? '',
      album: 'Kopfsache',
      artwork: episode.image || episode.podcastImage ? [{ src: (episode.image || episode.podcastImage)!, sizes: '512x512' }] : [],
    });
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => audio.play());
    ms.setActionHandler('pause', () => audio.pause());
    ms.setActionHandler('seekbackward', () => skip(-15));
    ms.setActionHandler('seekforward', () => skip(30));
  }, [episode, audio, skip]);

  const value = useMemo(
    () => ({ episode, playing, loading, position, duration, rate, error, play, toggle, seek, skip, setRate, close, lastUpdate }),
    [episode, playing, loading, position, duration, rate, error, play, toggle, seek, skip, setRate, close, lastUpdate],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

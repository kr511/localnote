import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { View } from './types';
import { PlayerProvider } from './lib/player';
import { ToastProvider } from './components/ui';
import Sidebar from './components/Sidebar';
import PlayerBar from './components/PlayerBar';
import Home from './components/Home';
import ReadView from './components/ReadView';
import TopicView from './components/TopicView';
import ArticleView from './components/ArticleView';
import QuizHub from './components/QuizHub';
import QuizRun from './components/QuizRun';
import PodcastsView from './components/PodcastsView';
import PodcastView from './components/PodcastView';
import StatsView from './components/StatsView';
import SettingsView from './components/SettingsView';

export interface Nav {
  go: (v: View) => void;
  back: () => void;
  canGoBack: boolean;
}

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

export default function App() {
  const [stack, setStack] = useState<View[]>([{ type: 'home' }]);
  const [streak, setStreak] = useState({ days: 0, doneToday: false });
  const mainRef = useRef<HTMLElement>(null);
  const view = stack[stack.length - 1];

  const refreshStreak = useCallback(() => {
    api
      .stats()
      .then((s) => setStreak({ days: s.streak, doneToday: s.today.quiz + s.today.read + s.today.listenMinutes > 0 }))
      .catch(() => {});
  }, []);
  useEffect(refreshStreak, [refreshStreak]);

  const go = useCallback((v: View) => {
    setStack((s) => {
      if (sameView(s[s.length - 1], v)) return s;
      // top-level sections start a fresh history
      const top = ['home', 'read', 'quiz', 'podcasts', 'stats', 'settings'].includes(v.type);
      return top ? [v] : [...s, v].slice(-30);
    });
  }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : [{ type: 'home' }])), []);
  const nav: Nav = { go, back, canGoBack: stack.length > 1 };

  // new view: start at the top
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [view]);

  // mouse "back" button and Alt+Left
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowLeft') back();
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) back();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, [back]);

  return (
    <ToastProvider>
      <PlayerProvider>
        <div className="flex h-full">
          <Sidebar view={view} streak={streak.days} doneToday={streak.doneToday} onNavigate={go} />
          <div className="flex min-w-0 flex-1 flex-col">
            <main id="main" ref={mainRef} className="relative min-h-0 flex-1 overflow-y-auto">
              {view.type === 'home' && <Home nav={nav} />}
              {view.type === 'read' && <ReadView nav={nav} />}
              {view.type === 'topic' && <TopicView key={view.id} id={view.id} nav={nav} />}
              {view.type === 'article' && <ArticleView key={view.title} title={view.title} nav={nav} onActivity={refreshStreak} />}
              {view.type === 'quiz' && <QuizHub nav={nav} />}
              {view.type === 'quiz-run' && (
                <QuizRun key={`${view.category}-${stack.length}`} category={view.category} nav={nav} onActivity={refreshStreak} />
              )}
              {view.type === 'podcasts' && <PodcastsView nav={nav} />}
              {view.type === 'podcast' && <PodcastView key={view.id} id={view.id} nav={nav} />}
              {view.type === 'stats' && <StatsView />}
              {view.type === 'settings' && <SettingsView />}
            </main>
            <PlayerBar nav={nav} onListened={refreshStreak} />
          </div>
        </div>
      </PlayerProvider>
    </ToastProvider>
  );
}

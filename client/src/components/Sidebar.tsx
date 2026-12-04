import { BookOpenText, Brain, ChartColumn, Flame, Headphones, House, Settings, type LucideIcon } from 'lucide-react';
import type { View } from '../types';

const SECTIONS: { type: View['type']; label: string; icon: LucideIcon; children?: View['type'][] }[] = [
  { type: 'home', label: 'Heute', icon: House },
  { type: 'read', label: 'Lesen', icon: BookOpenText, children: ['topic', 'article'] },
  { type: 'quiz', label: 'Quiz', icon: Brain, children: ['quiz-run'] },
  { type: 'podcasts', label: 'Podcasts', icon: Headphones, children: ['podcast'] },
  { type: 'stats', label: 'Fortschritt', icon: ChartColumn },
];

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-[10px] bg-ink">
        <div className="h-3.5 w-3.5 rounded-full bg-accent-500" />
      </div>
      <span className="font-display text-[22px] font-semibold tracking-tight text-ink">Kopfsache</span>
    </div>
  );
}

export default function Sidebar({
  view,
  streak,
  doneToday,
  onNavigate,
}: {
  view: View;
  streak: number;
  doneToday: boolean;
  onNavigate: (v: View) => void;
}) {
  const item = (active: boolean) =>
    `group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition ${
      active ? 'bg-white text-ink shadow-card ring-1 ring-stone-900/[0.06]' : 'text-stone-500 hover:bg-stone-900/[0.04] hover:text-ink'
    }`;

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-stone-900/[0.06] px-4 pb-4 pt-6">
      <button className="mb-8 px-2 text-left" onClick={() => onNavigate({ type: 'home' })}>
        <Logo />
      </button>

      <nav className="space-y-1">
        {SECTIONS.map(({ type, label, icon: Icon, children }) => {
          const active = view.type === type || !!children?.includes(view.type);
          return (
            <button key={type} className={item(active)} onClick={() => onNavigate({ type } as View)}>
              <Icon size={18} strokeWidth={active ? 2.25 : 2} className={active ? 'text-accent-600' : ''} />
              {label}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3">
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-stone-900/[0.06]">
          <div className="flex items-center gap-2">
            <div className={`rounded-full p-1.5 ${streak ? 'bg-accent-100 text-accent-600' : 'bg-stone-100 text-stone-400'}`}>
              <Flame size={16} strokeWidth={2.25} />
            </div>
            <div className="font-display text-2xl font-semibold leading-none text-ink">{streak}</div>
            <div className="text-[13px] leading-tight text-stone-500">{streak === 1 ? 'Tag am Stück' : 'Tage am Stück'}</div>
          </div>
          <p className="mt-2 text-[12px] leading-snug text-stone-500">
            {doneToday
              ? 'Heute schon was gelernt. Morgen geht’s weiter.'
              : streak
                ? 'Mach heute was, damit die Serie hält.'
                : 'Eine Quizfrage, ein Artikel oder eine Folge startet deine Serie.'}
          </p>
        </div>
        <button className={item(view.type === 'settings')} onClick={() => onNavigate({ type: 'settings' })}>
          <Settings size={18} />
          Einstellungen
        </button>
      </div>
    </aside>
  );
}

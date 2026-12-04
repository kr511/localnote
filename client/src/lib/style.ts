import {
  Atom,
  BookOpen,
  Cpu,
  FlaskConical,
  Globe,
  Hourglass,
  Landmark,
  Languages,
  Lightbulb,
  Mountain,
  Palette,
  Scale,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryId } from '../types';

export interface Tone {
  icon: LucideIcon;
  /** soft background */
  tint: string;
  /** readable text on the tint */
  text: string;
  /** small solid accent (dots, bars) */
  solid: string;
}

const tone = (icon: LucideIcon, tint: string, text: string, solid: string): Tone => ({ icon, tint, text, solid });

export const TOPIC_TONES: Record<string, Tone> = {
  geschichte: tone(Landmark, 'bg-amber-100', 'text-amber-900', 'bg-amber-500'),
  wissenschaft: tone(Atom, 'bg-emerald-100', 'text-emerald-900', 'bg-emerald-500'),
  geografie: tone(Mountain, 'bg-sky-100', 'text-sky-900', 'bg-sky-500'),
  kultur: tone(Palette, 'bg-rose-100', 'text-rose-900', 'bg-rose-500'),
  technik: tone(Cpu, 'bg-violet-100', 'text-violet-900', 'bg-violet-500'),
  gesellschaft: tone(Scale, 'bg-indigo-100', 'text-indigo-900', 'bg-indigo-500'),
};

export const QUIZ_TONES: Record<CategoryId, Tone> = {
  laender: tone(Globe, 'bg-sky-100', 'text-sky-900', 'bg-sky-500'),
  geschichte: tone(Hourglass, 'bg-amber-100', 'text-amber-900', 'bg-amber-500'),
  literatur: tone(BookOpen, 'bg-rose-100', 'text-rose-900', 'bg-rose-500'),
  kunst: tone(Palette, 'bg-fuchsia-100', 'text-fuchsia-900', 'bg-fuchsia-500'),
  wissenschaft: tone(FlaskConical, 'bg-emerald-100', 'text-emerald-900', 'bg-emerald-500'),
  begriffe: tone(Lightbulb, 'bg-violet-100', 'text-violet-900', 'bg-violet-500'),
  trivia: tone(Languages, 'bg-stone-200', 'text-stone-800', 'bg-stone-500'),
};

export const FALLBACK_TONE = tone(Lightbulb, 'bg-stone-100', 'text-stone-800', 'bg-stone-400');

export const CATEGORY_NAMES: Record<CategoryId | 'mixed' | 'mistakes', string> = {
  mixed: 'Bunt gemischt',
  mistakes: 'Fehler wiederholen',
  laender: 'Länder & Hauptstädte',
  geschichte: 'Geschichte',
  literatur: 'Literatur',
  kunst: 'Kunst & Musik',
  wissenschaft: 'Chemie',
  begriffe: 'Begriffe raten',
  trivia: 'Trivia (Englisch)',
};

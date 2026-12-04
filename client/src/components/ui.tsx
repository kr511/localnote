import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, LoaderCircle, RefreshCw, WifiOff, type LucideIcon } from 'lucide-react';
import { ApiError } from '../api';
import { FALLBACK_TONE, type Tone } from '../lib/style';

export const card = 'rounded-2xl bg-white shadow-card ring-1 ring-stone-900/[0.06]';
export const cardHover = 'transition duration-200 hover:-translate-y-0.5 hover:shadow-lift';

export function Page({ children, width = 'max-w-6xl' }: { children: ReactNode; width?: string }) {
  return <div className={`mx-auto w-full ${width} animate-fade-up px-6 pb-28 pt-8 lg:px-10 lg:pt-10`}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-2 text-[13px] font-medium text-stone-500">{eyebrow}</div>}
        <h1 className="font-display text-4xl font-semibold text-ink lg:text-[44px] lg:leading-[1.05]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] text-stone-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ title, action, icon: Icon }: { title: ReactNode; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-4 mt-12 flex items-center justify-between gap-4 first:mt-0">
      <h2 className="flex items-center gap-2 font-display text-2xl font-semibold text-ink">
        {Icon && <Icon size={20} className="text-accent-600" strokeWidth={2.25} />}
        {title}
      </h2>
      {action}
    </div>
  );
}

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:bg-stone-800 shadow-sm',
  accent: 'bg-accent-600 text-white hover:bg-accent-700 shadow-sm',
  secondary: 'bg-white text-ink ring-1 ring-stone-900/10 hover:bg-stone-50 shadow-sm',
  ghost: 'text-stone-600 hover:bg-stone-900/5 hover:text-ink',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  children,
  className = '',
  ...rest
}: {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  icon?: LucideIcon;
  children?: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-[15px] gap-2' };
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${sizes[size]} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 14 : 16} strokeWidth={2.25} />}
      {children}
    </button>
  );
}

export function BackButton({ onClick, label = 'Zurück' }: { onClick: () => void; label?: string }) {
  return (
    <button onClick={onClick} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-stone-500 transition hover:text-ink">
      <ArrowLeft size={16} /> {label}
    </button>
  );
}

export function Spinner({ label, className = '' }: { label?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 text-sm text-stone-500 ${className}`}>
      <LoaderCircle size={16} className="animate-spin text-accent-600" />
      {label}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-stone-200/70 ${className}`} />;
}

export function ErrorNote({ error, onRetry, compact }: { error: Error; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && (error.code === 'offline' || error.code === 'timeout');
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl bg-white text-sm ring-1 ring-stone-900/[0.06] ${compact ? 'p-3' : 'p-5'}`}
      role="alert"
    >
      <div className="mt-0.5 rounded-full bg-accent-50 p-1.5 text-accent-700">
        <WifiOff size={15} />
      </div>
      <div className="flex-1">
        <p className="font-medium text-ink">{offline ? 'Gerade keine Verbindung' : 'Das hat nicht geklappt'}</p>
        <p className="mt-0.5 text-stone-600">{error.message}</p>
      </div>
      {onRetry && (
        <Button size="sm" icon={RefreshCw} onClick={onRetry}>
          Nochmal
        </Button>
      )}
    </div>
  );
}

export function Thumb({
  src,
  alt = '',
  className = '',
  tone = FALLBACK_TONE,
}: {
  src?: string;
  alt?: string;
  className?: string;
  tone?: Tone;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    const Icon = tone.icon;
    return (
      <div className={`flex items-center justify-center ${tone.tint} ${tone.text} ${className}`} aria-hidden>
        <Icon size={28} strokeWidth={1.75} className="opacity-60" />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 px-6 py-10 text-center">
      <div className="mb-3 rounded-full bg-white p-3 text-stone-400 shadow-card">
        <Icon size={22} />
      </div>
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-stone-500">{children}</div>}
    </div>
  );
}

export function ProgressBar({ value, className = '', tone = 'bg-accent-500' }: { value: number; className?: string; tone?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-stone-200/80 ${className}`}>
      <div className={`h-full rounded-full ${tone} transition-[width] duration-500`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------- toast

const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null);
  const show = useCallback((text: string) => setMsg({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div
          key={msg.id}
          className="pointer-events-none fixed bottom-28 left-1/2 z-50 -translate-x-1/2 animate-fade-up rounded-full bg-ink px-4 py-2 text-sm font-medium text-white shadow-lift"
        >
          {msg.text}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

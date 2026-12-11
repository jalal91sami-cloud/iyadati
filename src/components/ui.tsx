import type { ReactNode } from 'react';
import { useSyncState } from '../sync/state';
import { setTheme, useTheme } from '../hooks/useUi';
import type { Visit } from '../lib/types';
import { statusLabel, visitTypeLabel } from '../lib/format';

const logoUrl = './icons/icon-192.png';

export function Logo({ size = 40, withText = true, sub }: { size?: number; withText?: boolean; sub?: string }) {
  return (
    <div className="flex items-center gap-3">
      <img src={logoUrl} alt="عيادتي" width={size} height={size} className="rounded-xl bg-white p-0.5" />
      {withText && (
        <div className="leading-tight">
          <div className="text-xl font-bold brand-text">عيادتي</div>
          <div className="text-[11px] tracking-wide text-slate-500 dark:text-slate-400">{sub ?? 'IYADATI · Clinic & Queue'}</div>
        </div>
      )}
    </div>
  );
}

/** مؤشر حالة الاتصال: متصل / أوفلاين / جاري المزامنة / وضع التجربة */
export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const s = useSyncState();
  let color = 'bg-ok';
  let text = 'متصل';
  let pulse = false;
  if (s.memoryOnly) {
    color = 'bg-wait';
    text = 'تخزين مؤقت: المتصفح يمنع الحفظ المحلي';
  } else if (!s.online) {
    color = 'bg-slate-400';
    text = s.mode === 'cloud' && s.pending ? `وضع أوفلاين · ${s.pending} بانتظار المزامنة` : 'وضع أوفلاين';
  } else if (s.mode === 'cloud' && s.syncing) {
    color = 'bg-brand-500';
    text = 'جاري المزامنة…';
    pulse = true;
  } else if (s.mode === 'cloud' && s.error) {
    color = 'bg-wait';
    text = 'تعذرت المزامنة، سيعاد المحاولة';
  } else if (s.mode === 'demo') {
    color = 'bg-gold';
    text = 'متصل · وضع التجربة';
  } else if (s.mode === 'local') {
    text = 'متصل · محلي';
  } else if (s.pending) {
    color = 'bg-brand-500';
    text = `جاري المزامنة (${s.pending})`;
    pulse = true;
  }
  return (
    <div
      title={text}
      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 backdrop-blur dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200"
    >
      <span className="relative flex h-2.5 w-2.5">
        {pulse && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${color} opacity-60`} />}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${color}`} />
      </span>
      {!compact && text}
    </div>
  );
}

export function ThemeToggle() {
  const t = useTheme();
  return (
    <button
      className="btn-ghost !px-3"
      onClick={() => setTheme(t === 'dark' ? 'light' : 'dark')}
      title={t === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
      aria-label="تبديل الوضع"
    >
      {t === 'dark' ? <Icon.Sun /> : <Icon.Moon />}
    </button>
  );
}

export function StatusChip({ v }: { v: Visit }) {
  const map: Record<string, string> = {
    waiting: 'bg-wait/15 text-amber-700 dark:text-amber-300',
    called: 'bg-ok/15 text-emerald-700 dark:text-emerald-300',
    done: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    skipped: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    cancelled: 'bg-danger/15 text-red-700 dark:text-red-300',
  };
  return <span className={`chip ${map[v.status]}`}>{statusLabel[v.status]}</span>;
}

export function TypeChip({ v }: { v: Visit }) {
  if (v.visitType === 'emergency' || v.priority === 1)
    return <span className="chip bg-danger text-white">طارئ</span>;
  return (
    <span className={`chip ${v.visitType === 'new' ? 'bg-brand-100 text-brand-700 dark:bg-brand-600/20 dark:text-sky-300' : 'bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300'}`}>
      {visitTypeLabel[v.visitType]}
    </span>
  );
}

export function Stat({ label, value, tone = 'brand', icon }: { label: string; value: ReactNode; tone?: 'brand' | 'ok' | 'wait' | 'danger' | 'gold'; icon?: ReactNode }) {
  const tones = {
    brand: 'text-brand-600 bg-brand-600/10',
    ok: 'text-emerald-600 bg-ok/10',
    wait: 'text-amber-600 bg-wait/15',
    danger: 'text-red-600 bg-danger/10',
    gold: 'text-gold bg-gold/10',
  } as const;
  return (
    <div className="card flex items-center gap-3 p-3">
      <div className={`grid h-11 w-11 place-items-center rounded-xl ${tones[tone]}`}>{icon}</div>
      <div>
        <div className="text-2xl font-bold tabular leading-none">{value}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{label}</div>
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="card max-h-[90vh] w-full max-w-lg overflow-auto p-5 animate-pop" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">{title}</h3>
          <button className="btn-ghost !p-2" onClick={onClose} aria-label="إغلاق">
            <Icon.X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- أيقونات SVG خفيفة (بدون مكتبات خارجية) ----------
const S = ({ d, className = '' }: { d: string; className?: string }) => (
  <svg
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
    className={/(^|\s)h-/.test(className) ? className : `h-5 w-5 shrink-0 ${className}`}
  >
    <path d={d} />
  </svg>
);
type P = { className?: string };
export const Icon = {
  Sun: (p: P) => <S {...p} d="M12 3v2M12 19v2M5 5l1.5 1.5M17.5 17.5 19 19M3 12h2M19 12h2M5 19l1.5-1.5M17.5 6.5 19 5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />,
  Moon: (p: P) => <S {...p} d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  Lock: (p: P) => <S {...p} d="M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" />,
  X: (p: P) => <S {...p} d="M6 6l12 12M18 6 6 18" />,
  Plus: (p: P) => <S {...p} d="M12 5v14M5 12h14" />,
  Users: (p: P) => <S {...p} d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />,
  Clock: (p: P) => <S {...p} d="M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z" />,
  Check: (p: P) => <S {...p} d="M20 6 9 17l-5-5" />,
  Alert: (p: P) => <S {...p} d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />,
  Bell: (p: P) => <S {...p} d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />,
  Search: (p: P) => <S {...p} d="M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z" />,
  Megaphone: (p: P) => <S {...p} d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />,
  Next: (p: P) => <S {...p} d="M15 18l-6-6 6-6" />,
  Repeat: (p: P) => <S {...p} d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />,
  Settings: (p: P) => <S {...p} d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />,
  Tv: (p: P) => <S {...p} d="M2 7h20v12H2zM17 2l-5 5-5-5" />,
  Stethoscope: (p: P) => <S {...p} d="M5 3v6a5 5 0 0 0 10 0V3M10 14v2a5 5 0 0 0 10 0v-3M20 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />,
  Desk: (p: P) => <S {...p} d="M3 7h18v4H3zM5 11v9M19 11v9M9 15h6" />,
  Expand: (p: P) => <S {...p} d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />,
  Pause: (p: P) => <S {...p} d="M10 15V9M14 15V9M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z" />,
  Undo: (p: P) => <S {...p} d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4" />,
  Arrow: (p: P) => <S {...p} d="M19 12H5M12 19l-7-7 7-7" />,
  Volume: (p: P) => <S {...p} d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />,
  Home: (p: P) => <S {...p} d="M3 10.5 12 3l9 7.5V21H3zM9 21v-6h6v6" />,
};

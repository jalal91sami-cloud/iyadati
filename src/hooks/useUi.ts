import { useEffect, useState, useSyncExternalStore } from 'react';

// ---------- الوضع النهاري/الليلي ----------
export type Theme = 'light' | 'dark';
const themeSubs = new Set<() => void>();
function readTheme(): Theme {
  const saved = localStorage.getItem('iyadati.theme') as Theme | null;
  if (saved) return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
let theme: Theme = readTheme();
export function applyTheme(t: Theme = theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0B1220' : '#0284C7');
}
export function setTheme(t: Theme) {
  theme = t;
  localStorage.setItem('iyadati.theme', t);
  applyTheme(t);
  themeSubs.forEach((s) => s());
}
window.addEventListener('storage', (e) => {
  if (e.key === 'iyadati.theme' && e.newValue) {
    theme = e.newValue as Theme;
    applyTheme(theme);
    themeSubs.forEach((s) => s());
  }
});
export const useTheme = () =>
  useSyncExternalStore(
    (cb) => {
      themeSubs.add(cb);
      return () => themeSubs.delete(cb);
    },
    () => theme,
  );

// ---------- التوجيه (Hash Router بسيط يعمل أوفلاين وعلى أي استضافة) ----------
const getRoute = () => window.location.hash.replace(/^#\/?/, '').split('?')[0] || '';
/** يعيد المسار الحالي، ويعيد الرسم أيضاً عند الدخول/القفل (حدث iyadati-session) */
export function useRoute() {
  const [state, setState] = useState(() => ({ route: getRoute(), tick: 0 }));
  useEffect(() => {
    const h = () => setState((s) => ({ route: getRoute(), tick: s.tick + 1 }));
    window.addEventListener('hashchange', h);
    window.addEventListener('iyadati-session', h);
    return () => {
      window.removeEventListener('hashchange', h);
      window.removeEventListener('iyadati-session', h);
    };
  }, []);
  return state.route;
}
export const navigate = (r: string) => {
  window.location.hash = `#/${r}`;
};

// ---------- الساعة ----------
export function useClock(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// ---------- ملء الشاشة ----------
export async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    /* ignore */
  }
}

// ---------- منع إطفاء الشاشة (للتلفاز) ----------
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const req = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* ignore */
      }
    };
    void req();
    const vis = () => document.visibilityState === 'visible' && req();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      void lock?.release();
    };
  }, [active]);
}

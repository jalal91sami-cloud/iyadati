/**
 * ناقل الأحداث المحلي بين التبويبات/النوافذ على نفس الجهاز (BroadcastChannel)
 * مع بديل عبر حدث storage للمتصفحات القديمة (بعض شاشات التلفاز الذكية).
 * Dexie نفسه يُحدّث liveQuery عبر التبويبات، وهذا الناقل للأحداث اللحظية العابرة
 * (نداء، تنبيه، "تحديث الآن").
 */
export type BusMessage =
  | { type: 'changed'; table: string }
  | { type: 'call'; visitId: string; at: number }
  | { type: 'alert'; alertId: string }
  | { type: 'reset' };

type Handler = (m: BusMessage) => void;

const CHANNEL = 'iyadati-bus';
const LS_KEY = 'iyadati.bus';

class LocalBus {
  private ch: BroadcastChannel | null = null;
  private handlers = new Set<Handler>();

  constructor() {
    try {
      this.ch = new BroadcastChannel(CHANNEL);
      this.ch.onmessage = (e) => this.emit(e.data as BusMessage);
    } catch {
      this.ch = null;
    }
    if (!this.ch && typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === LS_KEY && e.newValue) {
          try {
            this.emit(JSON.parse(e.newValue).m);
          } catch {
            /* ignore */
          }
        }
      });
    }
  }

  /** يرسل للتبويبات الأخرى ويُبلغ المستمعين في التبويب الحالي أيضاً */
  post(m: BusMessage) {
    queueMicrotask(() => this.emit(m));
    if (this.ch) this.ch.postMessage(m);
    else {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify({ m, t: Date.now(), r: Math.random() }));
      } catch {
        /* ignore */
      }
    }
  }

  on(h: Handler) {
    this.handlers.add(h);
    return () => {
      this.handlers.delete(h);
    };
  }

  private emit(m: BusMessage) {
    this.handlers.forEach((h) => h(m));
  }
}

export const bus = new LocalBus();

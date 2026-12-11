import { ConnectionBadge, Icon, Logo, ThemeToggle } from '../components/ui';
import { navigate } from '../hooks/useUi';
import { seedDemo } from '../lib/demo';

/**
 * عرض تقديمي: الشاشات الثلاث في صفحة واحدة (إطارات منفصلة من نفس التطبيق).
 * كل إطار يعمل كجهاز مستقل، والتحديث بينها لحظي عبر IndexedDB + BroadcastChannel —
 * تماماً كما سيحدث بين حاسوب الاستقبال وجهاز الطبيب وتلفاز الصالة.
 */
export function Showcase() {
  const src = (r: string) => `${location.pathname}#/${r}?auto=1`;
  return (
    <div className="flex h-full min-h-screen flex-col bg-slate-100 dark:bg-[#050a14]">
      <div className="flex flex-wrap items-center gap-3 px-4 py-2">
        <button onClick={() => navigate('')}>
          <Logo size={34} sub="عرض تجريبي للشاشات الثلاث" />
        </button>
        <p className="hidden text-sm text-slate-500 lg:block">جرّب: أضف مراجعاً من الاستقبال، ثم اضغط «استدعاء المراجع التالي» عند الطبيب، وشاهد شاشة الانتظار.</p>
        <div className="ms-auto flex items-center gap-2">
          <ConnectionBadge />
          <button className="btn-ghost !py-1.5 text-sm" onClick={() => seedDemo().then(() => location.reload())}>
            <Icon.Undo className="h-4 w-4" /> إعادة البيانات
          </button>
          <ThemeToggle />
        </div>
      </div>
      <div className="grid flex-1 gap-3 p-3 pt-0 xl:grid-cols-2 xl:grid-rows-[1fr_1fr]">
        <Frame title="الاستقبال (السكرتير)" src={src('reception')} className="min-h-[640px] xl:row-span-2 xl:min-h-0" />
        <Frame title="شاشة الانتظار (التلفاز)" src={src('tv')} className="aspect-video xl:aspect-auto" />
        <Frame title="غرفة الطبيب" src={src('doctor')} className="min-h-[560px] xl:min-h-0" />
      </div>
    </div>
  );
}

function Frame({ title, src, className = '' }: { title: string; src: string; className?: string }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:border-slate-800">
        <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-wait/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
        <span className="ms-2">{title}</span>
      </div>
      <iframe title={title} src={src} className="h-full w-full flex-1 border-0" allow="autoplay; fullscreen; screen-wake-lock" />
    </div>
  );
}

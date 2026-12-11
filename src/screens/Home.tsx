import { useState, type ReactNode } from 'react';
import { ConnectionBadge, Icon, ThemeToggle } from '../components/ui';
import { PinPad } from '../components/PinPad';
import { getClinicId, startSession, verifyPin } from '../lib/clinic';
import { DEMO_PINS, seedDemo } from '../lib/demo';
import { navigate } from '../hooks/useUi';
import { adminSignOut } from '../lib/admin';
import { useSyncState } from '../sync/state';
import { useClinic } from '../hooks/useData';
import type { Role } from '../lib/types';

const ROLES: { role: Role; title: string; desc: string; icon: ReactNode; color: string }[] = [
  { role: 'reception', title: 'الاستقبال (السكرتير)', desc: 'إضافة المراجعين وإدارة الطابور', icon: <Icon.Desk className="h-8 w-8" />, color: 'from-sky-600 to-sky-500' },
  { role: 'doctor', title: 'غرفة الطبيب', desc: 'استدعاء التالي وإنهاء الكشف', icon: <Icon.Stethoscope className="h-8 w-8" />, color: 'from-teal-700 to-teal-500' },
  { role: 'tv', title: 'شاشة الانتظار', desc: 'عرض بملء الشاشة للتلفاز', icon: <Icon.Tv className="h-8 w-8" />, color: 'from-amber-600 to-amber-500' },
];

export function Home({ presetRole }: { presetRole?: Role }) {
  const [role, setRole] = useState<Role | null>(presetRole ?? null);
  const [remember, setRemember] = useState(false);
  const [err, setErr] = useState('');
  const sync = useSyncState();
  const clinicId = getClinicId();
  const clinic = useClinic(clinicId);
  const demo = sync.mode === 'demo';

  const login = async (pin: string) => {
    if (!role) return false;
    const ok = await verifyPin(clinicId, role, pin);
    if (!ok) {
      setErr('رمز PIN غير صحيح');
      return false;
    }
    startSession(role, clinicId, remember || role === 'tv');
    navigate(role);
    return true;
  };

  const quickLink = (r: Role) => `${location.pathname}#/${r}?auto=1`;

  return (
    <div className="min-h-full bg-gradient-to-b from-sky-50 to-canvas dark:from-[#0b1220] dark:to-[#0b1220]">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-5">
        <ConnectionBadge />
        <div className="flex items-center gap-2">
          <button className="btn-ghost !px-3 text-sm" onClick={adminSignOut} title="تسجيل خروج المدير">
            <Icon.Lock /> خروج المدير
          </button>
          <ThemeToggle />
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-5 pb-12 pt-6">
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="./icons/icon-192.png" alt="" className="mb-3 h-24 w-24 rounded-3xl bg-white p-1 shadow-xl shadow-sky-900/10" />
          <h1 className="text-4xl font-bold brand-text">عيادتي</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">نظام إدارة العيادات والانتظار</p>
          {clinic && <p className="mt-3 rounded-full bg-white px-4 py-1 text-sm font-semibold shadow-sm dark:bg-slate-900">{clinic.name}</p>}
        </div>

        {!role ? (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {ROLES.map((r) => (
                <button key={r.role} onClick={() => { setErr(''); setRole(r.role); }} className="card group p-5 text-start transition hover:-translate-y-0.5 hover:shadow-lg">
                  <div className={`mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br ${r.color} text-white shadow`}>{r.icon}</div>
                  <div className="text-lg font-bold">{r.title}</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400">{r.desc}</div>
                </button>
              ))}
            </div>

            {demo && (
              <div className="card mt-6 border-gold/40 bg-amber-50/60 p-5 dark:bg-amber-500/5">
                <div className="mb-2 flex items-center gap-2 font-bold text-gold">
                  <Icon.Alert /> وضع التجربة (Demo Mode)
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  بيانات افتراضية جاهزة لعرض النظام. رموز الدخول: الاستقبال <b className="tabular">{DEMO_PINS.reception}</b> · الطبيب{' '}
                  <b className="tabular">{DEMO_PINS.doctor}</b> · شاشة الانتظار <b className="tabular">{DEMO_PINS.tv}</b>
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  افتح الشاشات الثلاث في نوافذ منفصلة على نفس الجهاز وسترى التحديث اللحظي بينها.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className="btn-primary" onClick={() => navigate('showcase')}>
                    <Icon.Expand /> عرض الشاشات الثلاث معاً
                  </button>
                  <a className="btn-ghost" href={quickLink('reception')} target="iyadati-reception">
                    <Icon.Desk /> الاستقبال في نافذة
                  </a>
                  <a className="btn-ghost" href={quickLink('doctor')} target="iyadati-doctor">
                    <Icon.Stethoscope /> الطبيب في نافذة
                  </a>
                  <a className="btn-ghost" href={quickLink('tv')} target="iyadati-tv">
                    <Icon.Tv /> الشاشة في نافذة
                  </a>
                  <button className="btn-ghost" onClick={() => seedDemo()}>
                    <Icon.Undo /> إعادة بيانات التجربة
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="card mx-auto max-w-sm p-6">
            <button className="mb-4 text-sm text-brand-600" onClick={() => setRole(null)}>
              ← تغيير الدور
            </button>
            <h2 className="mb-1 text-center text-xl font-bold">{ROLES.find((r) => r.role === role)?.title}</h2>
            <p className="mb-5 text-center text-sm text-slate-500">أدخل رمز PIN</p>
            <PinPad onSubmit={login} error={err} />
            <label className="mt-5 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-sky-600" />
              تذكر هذا الجهاز
            </label>
            {demo && <p className="mt-3 text-center text-xs text-gold">وضع التجربة: الرمز {DEMO_PINS[role]}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

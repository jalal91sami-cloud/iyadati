import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Header } from '../components/Header';
import { Icon, Modal, TypeChip } from '../components/ui';
import { useClinic, useOpenAlerts, useToday } from '../hooks/useData';
import { useClock } from '../hooks/useUi';
import { db } from '../lib/db';
import { minutesSince, paymentLabel, timeFmt, visitTypeLabel } from '../lib/format';
import { callNext, finish, recall, sendAlert } from '../lib/queue';
import type { AlertKind } from '../lib/types';

const PRESETS: { kind: AlertKind; text: string; tone: string }[] = [
  { kind: 'prepare', text: 'تحضير المريض التالي', tone: 'btn-primary' },
  { kind: 'break5', text: 'استراحة 5 دقائق', tone: 'btn-wait' },
  { kind: 'assist', text: 'أحتاج مساعدة في الغرفة', tone: 'btn-danger' },
  { kind: 'nurse', text: 'إرسال الممرض/ة', tone: 'btn-ghost' },
];

export function Doctor({ clinicId }: { clinicId: string }) {
  const clinic = useClinic(clinicId);
  const today = useToday(clinicId);
  const alerts = useOpenAlerts(clinicId);
  const [alertOpen, setAlertOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  useClock(30000); // تحديث "منذ كم دقيقة"

  const current = today?.current;
  const history = useLiveQuery(async () => {
    if (!current) return 0;
    return (await db.visits.where('patientId').equals(current.patientId).toArray()).filter((v) => v.status === 'done').length;
  }, [current?.patientId]);

  // اختصارات لوحة المفاتيح: مسافة = التالي، R = إعادة النداء، F = إنهاء
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        void doNext();
      } else if (e.key.toLowerCase() === 'r' && current) void recall(current);
      else if (e.key.toLowerCase() === 'f' && current) void finish(current);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const doNext = async () => {
    if (busy) return;
    setBusy(true);
    await callNext(clinicId);
    setTimeout(() => setBusy(false), 600);
  };

  const alert = async (kind: AlertKind, text: string) => {
    await sendAlert(clinicId, kind, text, 'doctor');
    setAlertOpen(false);
    setCustom('');
    setSent(text);
    setTimeout(() => setSent(''), 3000);
  };

  if (!today) return null;
  const myAlerts = (alerts ?? []).filter((a) => a.from === 'doctor').slice(0, 5);

  return (
    <div className="min-h-full">
      <Header role="doctor" clinic={clinic} title={`غرفة الطبيب${clinic?.doctorName ? ` · ${clinic.doctorName}` : ''}`} />
      <main className="mx-auto grid max-w-[1400px] gap-4 p-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {/* المراجع الحالي */}
          <section className={`card overflow-hidden ${current ? 'border-ok/60' : ''}`}>
            <div className={`flex items-center justify-between px-5 py-3 text-white ${current ? 'bg-ok' : 'bg-slate-400 dark:bg-slate-700'}`}>
              <span className="font-semibold">المراجع الحالي</span>
              {current && <span className="text-sm">في الغرفة منذ {minutesSince(current.startedAt)} دقيقة</span>}
            </div>
            {current ? (
              <div className="flex flex-wrap gap-6 p-6">
                <div className="grid h-32 w-32 place-items-center rounded-3xl bg-ok/10 text-6xl font-bold tabular text-emerald-600">{current.ticketNo}</div>
                <div className="min-w-[240px] flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-3xl font-bold">{current.name}</h2>
                    <TypeChip v={current} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                    <Info k="العمر" v={current.age ? `${current.age} سنة` : '—'} />
                    <Info k="الهاتف" v={current.phone ?? '—'} ltr />
                    <Info k="نوع الزيارة" v={visitTypeLabel[current.visitType]} />
                    <Info k="الدفع" v={paymentLabel[current.payment]} />
                    <Info k="الزيارات السابقة" v={String(history ?? 0)} />
                    <Info k="وصل الساعة" v={timeFmt(current.createdAt)} />
                    <Info k="عدد النداءات" v={String(current.callCount)} />
                  </dl>
                  <div className="rounded-xl border-s-4 border-gold bg-amber-50 p-3 dark:bg-amber-500/10">
                    <div className="text-xs font-semibold text-gold">ملاحظة السكرتير</div>
                    <div className="mt-0.5">{current.note || 'لا توجد ملاحظات'}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-10 text-center text-slate-400">لا يوجد مراجع في الغرفة. اضغط «استدعاء المراجع التالي».</div>
            )}
          </section>

          {/* أزرار التحكم */}
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <button className="btn-primary h-28 flex-col !text-xl sm:col-span-2" onClick={doNext} disabled={busy || (!today.queue.length && !current)}>
              <Icon.Next className="h-8 w-8" />
              استدعاء المراجع التالي
              <span className="text-xs font-normal opacity-80">{today.queue[0] ? `رقم ${today.queue[0].ticketNo} · ${today.queue[0].name}` : 'لا يوجد منتظرون'}</span>
            </button>
            <button className="btn-wait h-28 flex-col !text-lg" onClick={() => current && recall(current)} disabled={!current}>
              <Icon.Repeat className="h-7 w-7" /> إعادة النداء
            </button>
            <button className="btn-ok h-28 flex-col !text-lg" onClick={() => current && finish(current)} disabled={!current}>
              <Icon.Check className="h-7 w-7" /> إنهاء الكشف
            </button>
          </section>
          <p className="text-center text-xs text-slate-400">
            اختصارات: <kbd>مسافة</kbd> التالي · <kbd>R</kbd> إعادة النداء · <kbd>F</kbd> إنهاء
          </p>
        </div>

        {/* العمود الجانبي */}
        <aside className="space-y-4">
          <div className="card grid grid-cols-2 divide-x divide-x-reverse divide-slate-200 text-center dark:divide-slate-800">
            <div className="p-4">
              <div className="text-4xl font-bold tabular text-amber-500">{today.stats.waiting}</div>
              <div className="text-sm text-slate-500">في الصالة</div>
            </div>
            <div className="p-4">
              <div className="text-4xl font-bold tabular text-emerald-500">{today.stats.done}</div>
              <div className="text-sm text-slate-500">مكتمل اليوم</div>
            </div>
          </div>

          <button className="btn-ghost w-full !py-4 !text-base" onClick={() => setAlertOpen(true)}>
            <Icon.Bell className="text-gold" /> إرسال تنبيه سريع للسكرتير
          </button>
          {sent && <div className="rounded-xl bg-ok/15 p-2 text-center text-sm font-semibold text-emerald-700 animate-pop dark:text-emerald-300">أُرسل: {sent}</div>}

          <div className="card">
            <div className="border-b border-slate-200 px-4 py-3 font-bold dark:border-slate-800">القادمون</div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {today.queue.slice(0, 8).map((v) => (
                <li key={v.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className={`grid h-9 w-9 place-items-center rounded-lg font-bold tabular ${v.priority ? 'bg-danger text-white' : 'bg-wait/20 text-amber-800 dark:text-amber-300'}`}>{v.ticketNo}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{v.name}</div>
                    <div className="truncate text-xs text-slate-500">{v.note || visitTypeLabel[v.visitType]}</div>
                  </div>
                  <TypeChip v={v} />
                </li>
              ))}
              {today.queue.length === 0 && <li className="p-6 text-center text-slate-400">الصالة فارغة</li>}
            </ul>
          </div>

          {myAlerts.length > 0 && (
            <div className="card p-4 text-sm">
              <div className="mb-2 font-bold">آخر التنبيهات</div>
              {myAlerts.map((a) => (
                <div key={a.id} className="flex justify-between py-1">
                  <span>{a.text}</span>
                  <span className={a.ackAt ? 'text-emerald-600' : 'text-slate-400'}>{a.ackAt ? '✓ استُلم' : 'بانتظار السكرتير'}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </main>

      <Modal open={alertOpen} onClose={() => setAlertOpen(false)} title="تنبيه سريع للسكرتير">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button key={p.kind} className={`${p.tone} h-20`} onClick={() => alert(p.kind, p.text)}>
              {p.text}
            </button>
          ))}
        </div>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (custom.trim()) void alert('custom', custom.trim());
          }}
        >
          <input className="input" placeholder="رسالة مخصصة…" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button className="btn-primary">إرسال</button>
        </form>
      </Modal>
    </div>
  );
}

function Info({ k, v, ltr }: { k: string; v: string; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{k}</dt>
      <dd className="font-semibold tabular" dir={ltr ? 'ltr' : undefined} style={ltr ? { textAlign: 'right' } : undefined}>
        {v}
      </dd>
    </div>
  );
}

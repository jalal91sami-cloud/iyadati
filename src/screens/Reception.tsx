import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Header } from '../components/Header';
import { Icon, Modal, Stat, StatusChip, TypeChip } from '../components/ui';
import { useClinic, useOpenAlerts, useToday } from '../hooks/useData';
import { navigate } from '../hooks/useUi';
import { db } from '../lib/db';
import { paymentLabel, timeFmt, minutesSince } from '../lib/format';
import {
  ackAlert, addVisit, callSpecific, cancel, makeEmergency, postpone, reinsert, removeEmergency, skip, updateDetails,
} from '../lib/queue';
import type { PaymentStatus, Patient, Visit, VisitType } from '../lib/types';
import { bus } from '../sync/bus';
import { playPing, unlockAudio } from '../lib/sound';

type Tab = 'queue' | 'skipped' | 'done' | 'all';

export function Reception({ clinicId }: { clinicId: string }) {
  const clinic = useClinic(clinicId);
  const today = useToday(clinicId);
  const alerts = useOpenAlerts(clinicId);
  const [tab, setTab] = useState<Tab>('queue');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<Visit | null>(null);

  const openAlerts = (alerts ?? []).filter((a) => !a.ackAt && a.from === 'doctor');

  // صوت عند وصول تنبيه من الطبيب
  useEffect(() => bus.on((m) => m.type === 'alert' && playPing()), []);
  useEffect(() => {
    const u = () => unlockAudio();
    window.addEventListener('pointerdown', u, { once: true });
    return () => window.removeEventListener('pointerdown', u);
  }, []);

  const list = useMemo(() => {
    if (!today) return [];
    const src = tab === 'queue' ? today.queue : tab === 'skipped' ? today.skipped : tab === 'done' ? today.done : today.all;
    const f = filter.trim();
    if (!f) return src;
    return src.filter((v) => v.name.includes(f) || v.phone?.includes(f) || String(v.ticketNo) === f);
  }, [today, tab, filter]);

  if (!today) return null;
  const { stats, current } = today;

  return (
    <div className="min-h-full">
      <Header role="reception" clinic={clinic} title="لوحة الاستقبال">
        <button className="btn-ghost !px-3" onClick={() => navigate('settings')} title="الإعدادات">
          <Icon.Settings />
        </button>
      </Header>

      {openAlerts.length > 0 && (
        <div className="mx-auto max-w-[1600px] space-y-2 px-4 pt-3">
          {openAlerts.map((a) => (
            <div key={a.id} className="flex items-center gap-3 rounded-2xl border-2 border-gold bg-amber-50 p-3 animate-pop dark:bg-amber-500/10">
              <Icon.Bell className="h-6 w-6 animate-bounce text-gold" />
              <div className="flex-1">
                <div className="font-bold">تنبيه من الطبيب: {a.text}</div>
                <div className="text-xs text-slate-500">{timeFmt(a.createdAt)}</div>
              </div>
              <button className="btn-wait" onClick={() => ackAlert(a)}>
                <Icon.Check /> تم
              </button>
            </div>
          ))}
        </div>
      )}

      <main className="mx-auto grid max-w-[1600px] gap-4 p-4 lg:grid-cols-[380px_1fr]">
        {/* ---------- عمود الإضافة ---------- */}
        <div className="space-y-4">
          <AddVisitForm clinicId={clinicId} />
          <div className="grid grid-cols-2 gap-3">
            <Stat label="إجمالي اليوم" value={stats.total} icon={<Icon.Users />} />
            <Stat label="بالانتظار" value={stats.waiting} tone="wait" icon={<Icon.Clock />} />
            <Stat label="مكتمل" value={stats.done} tone="ok" icon={<Icon.Check />} />
            <Stat label="طارئ بالانتظار" value={stats.emergency} tone="danger" icon={<Icon.Alert />} />
          </div>
          <div className="card p-3 text-sm text-slate-600 dark:text-slate-400">
            متوسط مدة الكشف: <b className="tabular text-ink dark:text-white">{stats.avgMinutes || '—'}</b> دقيقة · الانتظار المتوقع للأخير:{' '}
            <b className="tabular text-ink dark:text-white">{stats.avgMinutes * stats.waiting || '—'}</b> دقيقة
          </div>
        </div>

        {/* ---------- الطابور ---------- */}
        <div className="space-y-4">
          <div className={`card flex flex-wrap items-center gap-4 p-4 ${current ? 'border-ok/50 bg-emerald-50/60 dark:bg-emerald-500/5' : ''}`}>
            <div className={`grid h-16 w-16 place-items-center rounded-2xl text-3xl font-bold tabular text-white ${current ? 'bg-ok' : 'bg-slate-300 dark:bg-slate-700'}`}>
              {current?.ticketNo ?? '—'}
            </div>
            <div className="flex-1">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">عند الطبيب الآن</div>
              <div className="text-xl font-bold">{current?.name ?? 'لا يوجد مراجع في الغرفة'}</div>
              {current && (
                <div className="text-sm text-slate-500">
                  دخل {timeFmt(current.startedAt)} · منذ {minutesSince(current.startedAt)} د
                </div>
              )}
            </div>
            {today.queue[0] && (
              <div className="rounded-xl bg-wait/15 px-4 py-2 text-center">
                <div className="text-xs text-amber-700 dark:text-amber-300">التالي</div>
                <div className="text-2xl font-bold tabular">{today.queue[0].ticketNo}</div>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
              {(
                [
                  ['queue', `الطابور (${today.queue.length})`],
                  ['skipped', `المؤجلون (${today.skipped.length})`],
                  ['done', `المكتملون (${today.done.length})`],
                  ['all', `الكل (${today.all.length})`],
                ] as [Tab, string][]
              ).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                >
                  {l}
                </button>
              ))}
              <div className="relative ms-auto w-full sm:w-64">
                <Icon.Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className="input !py-1.5 ps-9 text-sm" placeholder="بحث بالاسم أو الهاتف أو الرقم" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
            </div>

            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.length === 0 && <li className="p-8 text-center text-slate-400">لا يوجد مراجعون هنا</li>}
              {list.map((v, i) => (
                <QueueRow key={v.id} v={v} pos={tab === 'queue' ? i + 1 : undefined} clinicId={clinicId} onEdit={() => setEditing(v)} />
              ))}
            </ul>
          </div>
        </div>
      </main>

      <EditModal visit={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function QueueRow({ v, pos, clinicId, onEdit }: { v: Visit; pos?: number; clinicId: string; onEdit: () => void }) {
  const emergency = v.priority === 1;
  return (
    <li className={`flex flex-wrap items-center gap-3 p-3 transition ${emergency && v.status === 'waiting' ? 'bg-red-50/70 dark:bg-red-500/5' : ''}`}>
      <div
        className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-xl font-bold tabular ${
          v.status === 'called' ? 'bg-ok text-white' : emergency ? 'bg-danger text-white' : v.status === 'waiting' ? 'bg-wait/20 text-amber-800 dark:text-amber-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
        }`}
      >
        {v.ticketNo}
      </div>
      <button className="min-w-0 flex-1 text-start" onClick={onEdit}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold">{v.name}</span>
          <TypeChip v={v} />
          <StatusChip v={v} />
          <span className={`chip ${v.payment === 'unpaid' ? 'bg-danger/10 text-red-600' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{paymentLabel[v.payment]}</span>
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-500">
          {pos ? `الترتيب ${pos} · ` : ''}
          وصل {timeFmt(v.createdAt)}
          {v.age ? ` · ${v.age} سنة` : ''}
          {v.phone ? ` · ${v.phone}` : ''}
          {v.note ? ` · ${v.note}` : ''}
        </div>
      </button>
      <div className="flex flex-wrap gap-1.5">
        {v.status === 'waiting' && (
          <>
            <button className="btn-ok !px-3 !py-1.5 text-sm" onClick={() => callSpecific(clinicId, v)} title="استدعاء الآن">
              <Icon.Megaphone className="h-4 w-4" /> استدعاء
            </button>
            {emergency ? (
              <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => removeEmergency(v)}>إلغاء الطارئ</button>
            ) : (
              <button className="btn-danger !px-3 !py-1.5 text-sm" onClick={() => makeEmergency(v)} title="تقديم كحالة مستعجلة">
                <Icon.Alert className="h-4 w-4" /> طارئ
              </button>
            )}
            <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => postpone(clinicId, v)} title="إرجاعه دورين">تأجيل</button>
            <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => skip(v)} title="إخراجه مؤقتاً من الطابور">تخطي</button>
          </>
        )}
        {(v.status === 'skipped' || v.status === 'cancelled' || v.status === 'done') && (
          <button className="btn-wait !px-3 !py-1.5 text-sm" onClick={() => reinsert(clinicId, v)}>
            <Icon.Undo className="h-4 w-4" /> إعادة إدراج
          </button>
        )}
        {(v.status === 'waiting' || v.status === 'skipped') && (
          <button className="btn-ghost !px-2 !py-1.5 text-sm text-danger" onClick={() => cancel(v)} title="إلغاء">
            <Icon.X className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  );
}

function AddVisitForm({ clinicId }: { clinicId: string }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('');
  const [note, setNote] = useState('');
  const [type, setType] = useState<VisitType>('new');
  const [payment, setPayment] = useState<PaymentStatus>('paid');
  const [patientId, setPatientId] = useState<string | undefined>();
  const [flash, setFlash] = useState<string>('');
  const nameRef = useRef<HTMLInputElement>(null);

  const q = name.trim();
  const suggestions = useLiveQuery(async () => {
    if (q.length < 2 || patientId) return [] as Patient[];
    const all = await db.patients.where('clinicId').equals(clinicId).toArray();
    return all.filter((p) => p.name.includes(q) || p.phone?.includes(q)).slice(0, 5);
  }, [q, clinicId, patientId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        nameRef.current?.focus();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pick = (p: Patient) => {
    setName(p.name);
    setPhone(p.phone ?? '');
    setAge(p.age ? String(p.age) : '');
    setPatientId(p.id);
    setType('followup');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q) return nameRef.current?.focus();
    const v = await addVisit(clinicId, { name: q, phone, age: age ? Number(age) : undefined, note, visitType: type, payment, patientId });
    setFlash(`تمت الإضافة · رقم الدور ${v.ticketNo}`);
    setTimeout(() => setFlash(''), 3000);
    setName('');
    setPhone('');
    setAge('');
    setNote('');
    setType('new');
    setPayment('paid');
    setPatientId(undefined);
    nameRef.current?.focus();
  };

  const types: [VisitType, string, string][] = [
    ['new', 'كشف جديد', 'peer-checked:bg-brand-600 peer-checked:text-white'],
    ['followup', 'مراجعة', 'peer-checked:bg-teal-brand peer-checked:text-white'],
    ['emergency', 'طارئ', 'peer-checked:bg-danger peer-checked:text-white'],
  ];

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">إضافة مراجع</h2>
        <kbd className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500 dark:bg-slate-800">F2</kbd>
      </div>
      <div className="relative">
        <label className="label">الاسم *</label>
        <input
          ref={nameRef}
          autoFocus
          className="input text-lg"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setPatientId(undefined);
          }}
          placeholder="اسم المراجع أو ابحث عن مراجع سابق"
          autoComplete="off"
        />
        {suggestions && suggestions.length > 0 && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="px-3 pt-2 text-[11px] text-slate-400">مراجعون سابقون</div>
            {suggestions.map((p) => (
              <button type="button" key={p.id} onClick={() => pick(p)} className="flex w-full items-center justify-between px-3 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-slate-500 tabular">{p.phone} · {p.visits} زيارة</span>
              </button>
            ))}
          </div>
        )}
        {patientId && <div className="mt-1 text-xs text-teal-brand">✓ مراجع سابق — سيُسجَّل كمراجعة</div>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">الهاتف</label>
          <input className="input tabular" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07xx xxx xxxx" />
        </div>
        <div>
          <label className="label">العمر</label>
          <input className="input tabular" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </div>
      </div>
      <div>
        <label className="label">نوع الزيارة</label>
        <div className="grid grid-cols-3 gap-2">
          {types.map(([k, l, cls]) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="vt" className="peer sr-only" checked={type === k} onChange={() => setType(k)} />
              <span className={`block rounded-xl border border-slate-200 py-2 text-center text-sm font-semibold transition dark:border-slate-700 ${cls}`}>{l}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label">الدفع</label>
        <div className="grid grid-cols-3 gap-2">
          {(['paid', 'unpaid', 'free'] as PaymentStatus[]).map((p) => (
            <label key={p} className="cursor-pointer">
              <input type="radio" name="pay" className="peer sr-only" checked={payment === p} onChange={() => setPayment(p)} />
              <span className="block rounded-xl border border-slate-200 py-2 text-center text-sm font-semibold transition peer-checked:border-gold peer-checked:bg-gold/10 peer-checked:text-gold dark:border-slate-700">
                {paymentLabel[p]}
              </span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label">ملاحظة مختصرة</label>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: تحاليل جاهزة" />
      </div>
      <button className={`w-full !py-3 text-lg ${type === 'emergency' ? 'btn-danger' : 'btn-primary'}`}>
        <Icon.Plus /> {type === 'emergency' ? 'إضافة كحالة طارئة' : 'إضافة للطابور'}
      </button>
      {flash && <div className="rounded-xl bg-ok/15 p-2 text-center font-semibold text-emerald-700 animate-pop dark:text-emerald-300">{flash}</div>}
    </form>
  );
}

function EditModal({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const [form, setForm] = useState<Partial<Visit>>({});
  useEffect(() => setForm(visit ? { name: visit.name, phone: visit.phone, age: visit.age, note: visit.note, payment: visit.payment } : {}), [visit]);
  if (!visit) return null;
  return (
    <Modal open title={`تعديل المراجع رقم ${visit.ticketNo}`} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="label">الاسم</label>
          <input className="input" value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">الهاتف</label>
            <input className="input" dir="ltr" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className="label">العمر</label>
            <input className="input" value={form.age ?? ''} onChange={(e) => setForm({ ...form, age: Number(e.target.value) || undefined })} />
          </div>
        </div>
        <div>
          <label className="label">الملاحظة</label>
          <input className="input" value={form.note ?? ''} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <div>
          <label className="label">الدفع</label>
          <select className="input" value={form.payment} onChange={(e) => setForm({ ...form, payment: e.target.value as PaymentStatus })}>
            {Object.entries(paymentLabel).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </div>
        <div className="flex gap-2 pt-2">
          <button
            className="btn-primary flex-1"
            onClick={async () => {
              await updateDetails(visit, form);
              onClose();
            }}
          >
            حفظ
          </button>
          <button className="btn-ghost" onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
}

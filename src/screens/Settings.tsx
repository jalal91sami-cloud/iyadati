import { useEffect, useState } from 'react';
import { Header } from '../components/Header';
import { Icon } from '../components/ui';
import { useClinic } from '../hooks/useData';
import { navigate } from '../hooks/useUi';
import { writeRows, db } from '../lib/db';
import { makeClinic, setClinicId, startSession, updatePin, getSession } from '../lib/clinic';
import { privacyLabel } from '../lib/format';
import { seedDemo } from '../lib/demo';
import { uuid } from '../lib/device';
import type { Clinic, PrivacyMode, Role } from '../lib/types';
import { setMode, useSyncState } from '../sync/state';
import { cloudConfigured, startCloudSync, stopCloudSync, supabase } from '../sync/cloud';

// زر تثبيت التطبيق (PWA)
type BIP = Event & { prompt: () => Promise<void> };
let deferred: BIP | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BIP;
});

export function Settings({ clinicId }: { clinicId: string }) {
  const clinic = useClinic(clinicId);
  const sync = useSyncState();
  const [form, setForm] = useState<Clinic | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (clinic && !form) setForm(clinic);
  }, [clinic, form]);
  if (!form || !clinic) return null;

  const save = async () => {
    await writeRows('clinics', [{ ...clinic, ...form, pins: clinic.pins }]);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="min-h-full">
      <Header clinic={clinic} title="الإعدادات">
        <button className="btn-ghost" onClick={() => navigate(getSession('reception') ? 'reception' : 'doctor')}>
          <Icon.Arrow className="h-4 w-4 rotate-180" /> رجوع
        </button>
      </Header>
      <main className="mx-auto grid max-w-5xl gap-4 p-4 md:grid-cols-2">
        <section className="card space-y-3 p-5">
          <h2 className="font-bold">بيانات العيادة</h2>
          <Field label="اسم العيادة" value={form.name} onChange={(name) => setForm({ ...form, name })} />
          <Field label="اسم الطبيب" value={form.doctorName} onChange={(doctorName) => setForm({ ...form, doctorName })} />
          <Field label="الاختصاص" value={form.specialty} onChange={(specialty) => setForm({ ...form, specialty })} />
          <div>
            <label className="label">رسائل شاشة الانتظار (سطر لكل رسالة)</label>
            <textarea
              className="input min-h-28"
              value={form.tvMessages.join('\n')}
              onChange={(e) => setForm({ ...form, tvMessages: e.target.value.split('\n') })}
            />
          </div>
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-bold">شاشة الانتظار والخصوصية</h2>
          <div className="space-y-2">
            {(Object.keys(privacyLabel) as PrivacyMode[]).map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <input type="radio" className="h-4 w-4 accent-sky-600" checked={form.privacy === p} onChange={() => setForm({ ...form, privacy: p })} />
                {privacyLabel[p]}
              </label>
            ))}
          </div>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={form.voiceAnnounce} onChange={(e) => setForm({ ...form, voiceAnnounce: e.target.checked })} />
            نداء صوتي بالعربية بعد النغمة (حسب توفر الصوت في الجهاز)
          </label>
          <button className="btn-primary w-full" onClick={save}>
            {saved ? '✓ تم الحفظ' : 'حفظ الإعدادات'}
          </button>
        </section>

        <PinSection clinic={clinic} />
        <ModeSection clinicId={clinicId} mode={sync.mode} />

        <section className="card space-y-3 p-5 md:col-span-2">
          <h2 className="font-bold">التطبيق والبيانات</h2>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary"
              onClick={async () => {
                if (deferred) await deferred.prompt();
                else alertInstall();
              }}
            >
              تثبيت التطبيق على هذا الجهاز
            </button>
            <button className="btn-ghost" onClick={() => exportBackup(clinicId)}>
              تصدير نسخة احتياطية (JSON)
            </button>
          </div>
          <p className="text-xs text-slate-500">
            على الآيفون: من Safari اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية». على التلفاز الذكي: افتح الرابط في المتصفح واضغط زر ملء الشاشة.
          </p>
        </section>
      </main>
    </div>
  );
}

function alertInstall() {
  const el = document.createElement('div');
  el.className = 'fixed bottom-4 inset-x-4 z-50 card p-4 text-center';
  el.textContent = 'من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

async function exportBackup(clinicId: string) {
  const data = {
    exportedAt: new Date().toISOString(),
    clinic: await db.clinics.get(clinicId),
    patients: await db.patients.where('clinicId').equals(clinicId).toArray(),
    visits: (await db.visits.toArray()).filter((v) => v.clinicId === clinicId),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `iyadati-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function PinSection({ clinic }: { clinic: Clinic }) {
  const [role, setRole] = useState<Role>('reception');
  const [pin, setPin] = useState('');
  const [ok, setOk] = useState(false);
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-bold">رموز الدخول (PIN)</h2>
      <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
        <option value="reception">الاستقبال</option>
        <option value="doctor">الطبيب</option>
        <option value="tv">شاشة الانتظار</option>
      </select>
      <input className="input tabular" inputMode="numeric" placeholder="رمز جديد من 4 أرقام" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
      <button
        className="btn-primary w-full"
        disabled={pin.length !== 4}
        onClick={async () => {
          await updatePin(clinic, role, pin);
          setPin('');
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        }}
      >
        {ok ? '✓ تم التغيير' : 'تغيير الرمز'}
      </button>
    </section>
  );
}

function ModeSection({ clinicId, mode }: { clinicId: string; mode: string }) {
  const [step, setStep] = useState<'' | 'local' | 'cloud'>('');
  const [name, setName] = useState('');
  const [doctor, setDoctor] = useState('');
  const [pins, setPins] = useState({ reception: '', doctor: '', tv: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cloudClinic, setCloudClinic] = useState('');
  const [msg, setMsg] = useState('');

  const createLocal = async () => {
    const id = uuid();
    await makeClinic(id, { name, doctorName: doctor }, pins);
    setClinicId(id);
    setMode('local');
    stopCloudSync();
    startSession('reception', id);
    location.hash = '#/reception';
    location.reload();
  };

  const connectCloud = async () => {
    if (!supabase) return;
    setMsg('جاري تسجيل الدخول…');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return setMsg(`فشل الدخول: ${error.message}`);
    const id = cloudClinic.trim() || clinicId;
    // عيادة جديدة → يصبح هذا الحساب مالكها. عيادة موجودة → يجب أن يكون المالك قد أضافه (add_member)
    const { data: allowed, error: e2 } = await supabase.rpc('create_clinic', { p_clinic_id: id });
    if (e2 || !allowed) return setMsg('هذا الحساب ليس عضواً في العيادة. اطلب من مالك العيادة إضافتك.');
    setClinicId(id);
    setMode('cloud');
    startCloudSync(id);
    setMsg('✓ تم الربط بالسحابة. ستتم مزامنة البيانات تلقائياً.');
  };

  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-bold">وضع التشغيل</h2>
      <p className="text-sm text-slate-500">
        الوضع الحالي:{' '}
        <b className="text-ink dark:text-white">{mode === 'demo' ? 'وضع التجربة' : mode === 'local' ? 'محلي (على هذا الجهاز)' : 'سحابي مع مزامنة'}</b>
        <span className="block text-xs">معرف العيادة: {clinicId}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={() => seedDemo().then(() => location.reload())}>
          تشغيل/إعادة وضع التجربة
        </button>
        <button className="btn-ghost" onClick={() => setStep('local')}>
          إنشاء عيادتي الحقيقية
        </button>
        <button className="btn-ghost" disabled={!cloudConfigured} onClick={() => setStep('cloud')} title={cloudConfigured ? '' : 'أضف مفاتيح Supabase في ملف ‎.env'}>
          ربط بالسحابة
        </button>
      </div>
      {step === 'local' && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <input className="input" placeholder="اسم العيادة" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="اسم الطبيب" value={doctor} onChange={(e) => setDoctor(e.target.value)} />
          <div className="grid grid-cols-3 gap-2">
            {(['reception', 'doctor', 'tv'] as Role[]).map((r) => (
              <input
                key={r}
                className="input tabular"
                inputMode="numeric"
                placeholder={r === 'reception' ? 'PIN الاستقبال' : r === 'doctor' ? 'PIN الطبيب' : 'PIN الشاشة'}
                value={pins[r]}
                onChange={(e) => setPins({ ...pins, [r]: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              />
            ))}
          </div>
          <button className="btn-primary w-full" disabled={!name || Object.values(pins).some((p) => p.length !== 4)} onClick={createLocal}>
            إنشاء والبدء
          </button>
        </div>
      )}
      {step === 'cloud' && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <input className="input" dir="ltr" placeholder="email@clinic.iq" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" dir="ltr" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
          <input className="input" dir="ltr" placeholder="Clinic ID (اختياري)" value={cloudClinic} onChange={(e) => setCloudClinic(e.target.value)} />
          <button className="btn-primary w-full" onClick={connectCloud}>
            تسجيل الدخول والمزامنة
          </button>
          {msg && <p className="text-sm">{msg}</p>}
        </div>
      )}
    </section>
  );
}

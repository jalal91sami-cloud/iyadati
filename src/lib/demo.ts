/**
 * وضع التجربة (Demo Mode): عيادة افتراضية ببيانات جاهزة لعرض النظام فوراً أمام الأطباء.
 * رموز PIN التجريبية: الاستقبال 1111 · الطبيب 2222 · شاشة الانتظار 3333
 */
import { db, writeRows } from './db';
import { hlcNow } from './hlc';
import { getDeviceId, uuid } from './device';
import { todayKey } from './format';
import { DEMO_CLINIC_ID, makeClinic, setClinicId } from './clinic';
import type { Patient, PaymentStatus, Visit, VisitStatus, VisitType } from './types';
import { bus } from '../sync/bus';
import { setMode } from '../sync/state';

export const DEMO_PINS = { reception: '1111', doctor: '2222', tv: '3333' } as const;

const NAMES = [
  'علي حسين الجبوري', 'زينب كاظم العبيدي', 'محمد عبد الله الدليمي', 'فاطمة جاسم الساعدي', 'حسن رحيم الموسوي',
  'مريم عادل الخفاجي', 'عمر فاضل التميمي', 'نور الهدى سعد الزبيدي', 'مصطفى كريم الشمري', 'سارة ماجد الحسيني',
  'أحمد ستار البياتي', 'رقية حيدر الكعبي', 'يوسف نبيل العزاوي', 'هدى صباح اللامي', 'كرار مهدي الربيعي',
  'آية قاسم الجنابي', 'حيدر علاء المالكي', 'دعاء ناظم السامرائي',
];

const NOTES = ['ضغط مرتفع', 'تحاليل دم جاهزة', 'متابعة سكري', 'ألم بطن منذ يومين', 'يحتاج تخطيط قلب', '', '', ''];

export async function seedDemo() {
  setMode('demo');
  setClinicId(DEMO_CLINIC_ID);
  await db.transaction('rw', [db.visits, db.patients, db.alerts, db.clinics, db.outbox, db.meta], async () => {
    await Promise.all([db.visits.clear(), db.patients.clear(), db.alerts.clear(), db.clinics.clear(), db.outbox.clear()]);
  });

  await makeClinic(
    DEMO_CLINIC_ID,
    {
      name: 'عيادة الدكتور أحمد الربيعي',
      doctorName: 'د. أحمد الربيعي',
      specialty: 'استشاري الأمراض الباطنية والقلبية',
      tvMessages: [
        'أهلاً وسهلاً بكم في عيادتنا، نتمنى لكم الشفاء العاجل',
        'يرجى تجهيز التحاليل والأشعة السابقة قبل الدخول',
        'يرجى وضع الهاتف على الوضع الصامت',
        'أوقات الدوام: من الساعة ٤ عصراً حتى ٩ مساءً',
      ],
      privacy: 'first_initial',
      voiceAnnounce: true,
    },
    { ...DEMO_PINS },
  );

  const day = todayKey();
  const now = Date.now();
  const dev = getDeviceId();
  const patients: Patient[] = [];
  const visits: Visit[] = [];
  const plan: { status: VisitStatus; type: VisitType; pay: PaymentStatus }[] = [
    { status: 'done', type: 'new', pay: 'paid' },
    { status: 'done', type: 'followup', pay: 'free' },
    { status: 'done', type: 'new', pay: 'paid' },
    { status: 'done', type: 'new', pay: 'paid' },
    { status: 'called', type: 'followup', pay: 'paid' },
    { status: 'waiting', type: 'new', pay: 'paid' },
    { status: 'waiting', type: 'followup', pay: 'free' },
    { status: 'skipped', type: 'new', pay: 'unpaid' },
    { status: 'waiting', type: 'new', pay: 'unpaid' },
    { status: 'waiting', type: 'emergency', pay: 'unpaid' },
    { status: 'waiting', type: 'new', pay: 'paid' },
    { status: 'waiting', type: 'followup', pay: 'free' },
    { status: 'waiting', type: 'new', pay: 'paid' },
  ];

  NAMES.forEach((name, i) => {
    const h = hlcNow();
    patients.push({
      id: uuid(), clinicId: DEMO_CLINIC_ID, hlc: h, deviceId: dev, name,
      phone: `07${(7 + (i % 3)).toString()}0${String(1234567 + i * 7919).slice(0, 7)}`,
      age: 18 + ((i * 7) % 55), visits: 1 + (i % 4), lastVisitDay: day,
    });
  });

  plan.forEach((p, i) => {
    const pt = patients[i];
    const created = now - (plan.length - i) * 9 * 60000;
    const h = hlcNow();
    const ticketNo = i + 1;
    visits.push({
      id: uuid(), clinicId: DEMO_CLINIC_ID, hlc: h, deviceId: dev, day, ticketNo,
      patientId: pt.id, name: pt.name, phone: pt.phone, age: pt.age,
      visitType: p.type, note: NOTES[i % NOTES.length] || undefined, payment: p.pay,
      status: p.status,
      priority: p.type === 'emergency' ? 1 : 0,
      sortKey: p.type === 'emergency' ? -created : ticketNo,
      calledAt: p.status === 'done' || p.status === 'called' ? created + 15 * 60000 : undefined,
      startedAt: p.status === 'done' || p.status === 'called' ? created + 15 * 60000 : undefined,
      finishedAt: p.status === 'done' ? created + 25 * 60000 : undefined,
      callCount: p.status === 'done' || p.status === 'called' ? 1 : 0,
      qRev: 1, qHlc: h, dHlc: h, createdAt: created, createdBy: dev,
    });
  });
  // آخر نداء = الآن، كي تظهر شاشة الانتظار بحالة "مدعو"
  const current = visits.find((v) => v.status === 'called')!;
  current.calledAt = now - 60000;

  await writeRows('patients', patients);
  await writeRows('visits', visits);
  await db.outbox.clear(); // بيانات التجربة لا تُرفع للسحابة
  bus.post({ type: 'reset' });
}

export async function ensureDemoData() {
  const clinic = await db.clinics.get(DEMO_CLINIC_ID);
  if (!clinic) return seedDemo();
  // يوم جديد؟ نعيد توليد طابور اليوم
  const count = await db.visits.where('[clinicId+day]').equals([DEMO_CLINIC_ID, todayKey()]).count();
  if (count === 0) return seedDemo();
}

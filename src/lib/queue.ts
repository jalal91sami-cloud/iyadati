/**
 * منطق الطابور — كل الإجراءات تكتب محلياً أولاً (Offline-First) ثم تُزامن.
 */
import { db, writeRows } from './db';
import { hlcNow } from './hlc';
import { getDeviceId, uuid } from './device';
import { todayKey } from './format';
import type { AlertKind, PaymentStatus, Patient, Role, StaffAlert, Visit, VisitType } from './types';
import { bus } from '../sync/bus';

export function sortQueue(visits: Visit[]): Visit[] {
  return visits
    .filter((v) => v.status === 'waiting' && !v.deleted)
    .sort((a, b) => b.priority - a.priority || a.sortKey - b.sortKey);
}

export async function todayVisits(clinicId: string, day = todayKey()) {
  const all = await db.visits.where('[clinicId+day]').equals([clinicId, day]).toArray();
  return all.filter((v) => !v.deleted);
}

/** تغيير في مجموعة حقول الطابور → يزيد qRev */
function q(v: Visit, patch: Partial<Visit>): Visit {
  return { ...v, ...patch, qRev: v.qRev + 1, qHlc: hlcNow() };
}

export interface NewVisitInput {
  name: string;
  phone?: string;
  age?: number;
  visitType: VisitType;
  note?: string;
  payment: PaymentStatus;
  patientId?: string;
}

export async function addVisit(clinicId: string, input: NewVisitInput): Promise<Visit> {
  const day = todayKey();
  const visits = await db.visits.where('[clinicId+day]').equals([clinicId, day]).toArray();
  const ticketNo = visits.reduce((m, v) => Math.max(m, v.ticketNo), 0) + 1;
  const now = Date.now();
  const h = hlcNow();

  // سجل المريض الدائم (للبحث لاحقاً)
  let patient: Patient | undefined = input.patientId ? await db.patients.get(input.patientId) : undefined;
  if (!patient && input.phone) patient = await db.patients.where('phone').equals(input.phone).first();
  const patientRow: Patient = patient
    ? { ...patient, name: input.name, phone: input.phone || patient.phone, age: input.age ?? patient.age, visits: patient.visits + 1, lastVisitDay: day }
    : { id: uuid(), clinicId, hlc: h, deviceId: getDeviceId(), name: input.name, phone: input.phone, age: input.age, visits: 1, lastVisitDay: day };
  await writeRows('patients', [patientRow]);

  const emergency = input.visitType === 'emergency';
  const visit: Visit = {
    id: uuid(),
    clinicId,
    hlc: h,
    deviceId: getDeviceId(),
    day,
    ticketNo,
    patientId: patientRow.id,
    name: input.name.trim(),
    phone: input.phone?.trim() || undefined,
    age: input.age,
    visitType: input.visitType,
    note: input.note?.trim() || undefined,
    payment: input.payment,
    status: 'waiting',
    priority: emergency ? 1 : 0,
    sortKey: emergency ? -now : ticketNo,
    callCount: 0,
    qRev: 1,
    qHlc: h,
    dHlc: h,
    createdAt: now,
    createdBy: getDeviceId(),
  };
  const [saved] = await writeRows('visits', [visit]);
  return saved;
}

export async function updateDetails(v: Visit, patch: Partial<Pick<Visit, 'name' | 'phone' | 'age' | 'note' | 'payment' | 'visitType'>>) {
  await writeRows('visits', [{ ...v, ...patch, dHlc: hlcNow() }]);
}

/** الطبيب: إنهاء الحالي (إن وجد) واستدعاء التالي */
export async function callNext(clinicId: string): Promise<Visit | null> {
  const visits = await todayVisits(clinicId);
  const now = Date.now();
  const changes: Visit[] = visits.filter((v) => v.status === 'called').map((v) => q(v, { status: 'done', finishedAt: now }));
  const next = sortQueue(visits)[0];
  if (next) changes.push(q(next, { status: 'called', calledAt: now, startedAt: now, callCount: next.callCount + 1 }));
  if (changes.length) await writeRows('visits', changes);
  if (next) bus.post({ type: 'call', visitId: next.id, at: now });
  return next ?? null;
}

/** استدعاء مريض محدد (من الاستقبال) */
export async function callSpecific(clinicId: string, v: Visit) {
  const visits = await todayVisits(clinicId);
  const now = Date.now();
  const changes = visits.filter((x) => x.status === 'called' && x.id !== v.id).map((x) => q(x, { status: 'done', finishedAt: now }));
  changes.push(q(v, { status: 'called', calledAt: now, startedAt: now, callCount: v.callCount + 1 }));
  await writeRows('visits', changes);
  bus.post({ type: 'call', visitId: v.id, at: now });
}

export async function recall(v: Visit) {
  const now = Date.now();
  await writeRows('visits', [q(v, { calledAt: now, callCount: v.callCount + 1 })]);
  bus.post({ type: 'call', visitId: v.id, at: now });
}

export async function finish(v: Visit) {
  await writeRows('visits', [q(v, { status: 'done', finishedAt: Date.now() })]);
}

export async function makeEmergency(v: Visit) {
  await writeRows('visits', [q(v, { priority: 1, sortKey: -Date.now(), visitType: 'emergency' })]);
}

export async function removeEmergency(v: Visit) {
  await writeRows('visits', [q(v, { priority: 0, sortKey: v.ticketNo })]);
}

/** تأجيل: إرجاعه خطوتين في الطابور */
export async function postpone(clinicId: string, v: Visit, steps = 2) {
  const queue = sortQueue(await todayVisits(clinicId)).filter((x) => x.priority === v.priority);
  const idx = queue.findIndex((x) => x.id === v.id);
  const target = idx + steps;
  let sortKey: number;
  if (target >= queue.length - 1) sortKey = (queue[queue.length - 1]?.sortKey ?? v.sortKey) + 1;
  else sortKey = (queue[target].sortKey + queue[target + 1].sortKey) / 2;
  await writeRows('visits', [q(v, { sortKey })]);
}

/** تخطي: إخراجه من الطابور مؤقتاً (مثلاً خرج من العيادة) */
export async function skip(v: Visit) {
  await writeRows('visits', [q(v, { status: 'skipped' })]);
}

/** إعادة إدراج: بعد المريض التالي مباشرة */
export async function reinsert(clinicId: string, v: Visit) {
  const queue = sortQueue(await todayVisits(clinicId)).filter((x) => x.priority === 0);
  let sortKey: number;
  if (queue.length === 0) sortKey = v.ticketNo;
  else if (queue.length === 1) sortKey = queue[0].sortKey + 1;
  else sortKey = (queue[0].sortKey + queue[1].sortKey) / 2;
  await writeRows('visits', [q(v, { status: 'waiting', priority: v.visitType === 'emergency' ? 1 : 0, sortKey })]);
}

export async function cancel(v: Visit) {
  await writeRows('visits', [q(v, { status: 'cancelled' })]);
}

export async function sendAlert(clinicId: string, kind: AlertKind, text: string, from: Role) {
  const a: StaffAlert = { id: uuid(), clinicId, hlc: hlcNow(), deviceId: getDeviceId(), kind, text, from, createdAt: Date.now() };
  const [saved] = await writeRows('alerts', [a]);
  bus.post({ type: 'alert', alertId: saved.id });
}

export async function ackAlert(a: StaffAlert) {
  await writeRows('alerts', [{ ...a, ackAt: Date.now() }]);
}

/**
 * حل تكرار أرقام الدور (جهازا استقبال أضافا مراجعين أوفلاين بنفس الرقم):
 * الأقدم إنشاءً يحتفظ بالرقم، والسجلات الأحدث يعيد ترقيمها **الجهاز الذي أنشأها فقط**.
 */
export async function resolveTicketCollisions(clinicId: string, day: string) {
  const visits = await db.visits.where('[clinicId+day]').equals([clinicId, day]).toArray();
  const byNo = new Map<number, Visit[]>();
  visits.forEach((v) => byNo.set(v.ticketNo, [...(byNo.get(v.ticketNo) ?? []), v]));
  let max = visits.reduce((m, v) => Math.max(m, v.ticketNo), 0);
  const me = getDeviceId();
  const fixes: Visit[] = [];
  for (const group of byNo.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    for (const v of group.slice(1)) {
      if (v.createdBy !== me) continue;
      max += 1;
      fixes.push({ ...v, ticketNo: max, sortKey: v.priority ? v.sortKey : max, dHlc: hlcNow() });
    }
  }
  if (fixes.length) await writeRows('visits', fixes);
}

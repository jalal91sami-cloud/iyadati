/**
 * حل تعارض المزامنة (Conflict Resolution)
 * ------------------------------------------------
 * 1) سجل الزيارة مقسوم لمجموعتي حقول، تُدمج كل مجموعة بشكل مستقل (Field-Group LWW):
 *    - "الطابور"  (status, priority, sortKey, calledAt, callCount, startedAt, finishedAt)
 *       يفوز الأعلى qRev (عدد تغييرات الطابور)، وعند التساوي الأحدث qHlc.
 *       qRev يزيد بمقدار 1 مع كل إجراء ← الجهاز الذي "رأى" تاريخاً أطول يفوز، وهذا يمنع
 *       رجوع مريض أنهى كشفه إلى "بالانتظار" بسبب جهاز كان أوفلاين بنسخة قديمة.
 *    - "البيانات" (name, phone, age, visitType, note, payment)  يفوز الأحدث dHlc.
 *    هكذا يمكن للسكرتير تعديل الملاحظة أوفلاين بينما الطبيب ينهي الكشف دون أن يلغي أحدهما الآخر.
 * 2) الحذف ناعم (deleted=1) ويفوز دائماً (Tombstone wins).
 * 3) التنبيهات: ackAt = الأقدم غير الفارغ (بمجرد قراءته يبقى مقروءاً).
 * 4) تكرار رقم الدور بين جهازي استقبال أوفلاين: يُحل بـ resolveTicketCollisions —
 *    الأقدم إنشاءً يحتفظ بالرقم، والجهاز صاحب السجل الأحدث فقط يعيد ترقيمه (حتمي، بلا سباق).
 */
import type { Clinic, Patient, StaffAlert, Visit } from '../lib/types';
import { hlcMax } from '../lib/hlc';

const QUEUE_FIELDS = ['status', 'priority', 'sortKey', 'calledAt', 'callCount', 'startedAt', 'finishedAt', 'qRev', 'qHlc'] as const;
const DATA_FIELDS = ['name', 'phone', 'age', 'visitType', 'note', 'payment', 'patientId', 'dHlc'] as const;

function pick<T extends object>(src: T, keys: readonly string[]): Partial<T> {
  const o: Record<string, unknown> = {};
  for (const k of keys) o[k] = (src as Record<string, unknown>)[k];
  return o as Partial<T>;
}

export function queueWins(a: Visit, b: Visit): boolean {
  if (a.qRev !== b.qRev) return a.qRev > b.qRev;
  return a.qHlc >= b.qHlc;
}

export function mergeVisit(local: Visit | undefined, remote: Visit): Visit {
  if (!local) return remote;
  const q = queueWins(local, remote) ? local : remote;
  const d = local.dHlc >= remote.dHlc ? local : remote;
  const newest = local.hlc >= remote.hlc ? local : remote;
  return {
    ...newest,
    ...pick(d, DATA_FIELDS),
    ...pick(q, QUEUE_FIELDS),
    ticketNo: newest.ticketNo,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    hlc: hlcMax(local.hlc, remote.hlc),
    deleted: local.deleted || remote.deleted ? 1 : 0,
  } as Visit;
}

export function mergeAlert(local: StaffAlert | undefined, remote: StaffAlert): StaffAlert {
  if (!local) return remote;
  const base = local.hlc >= remote.hlc ? local : remote;
  const acks = [local.ackAt, remote.ackAt].filter(Boolean) as number[];
  return { ...base, ackAt: acks.length ? Math.min(...acks) : undefined, deleted: local.deleted || remote.deleted ? 1 : 0 };
}

export function mergePatient(local: Patient | undefined, remote: Patient): Patient {
  if (!local) return remote;
  const base = local.hlc >= remote.hlc ? local : remote;
  return { ...base, visits: Math.max(local.visits, remote.visits) };
}

export function mergeClinic(local: Clinic | undefined, remote: Clinic): Clinic {
  if (!local) return remote;
  return local.hlc >= remote.hlc ? local : remote;
}

/** هل النسخة المدموجة تختلف عن البعيدة؟ (لنعيد رفعها للسحابة) */
export const differs = (a: object, b: object) => JSON.stringify(a) !== JSON.stringify(b);

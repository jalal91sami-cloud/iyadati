export type Role = 'reception' | 'doctor' | 'tv';

export type VisitType = 'new' | 'followup' | 'emergency';
export type PaymentStatus = 'paid' | 'unpaid' | 'free';
/** waiting: في الصالة · called: مدعو/داخل غرفة الطبيب · done: اكتمل · skipped: مؤجل خارج الطابور · cancelled: ملغى */
export type VisitStatus = 'waiting' | 'called' | 'done' | 'skipped' | 'cancelled';
export type PrivacyMode = 'full' | 'first_initial' | 'number';

/** كل سجل قابل للمزامنة يحمل هذه الحقول */
export interface SyncMeta {
  id: string;
  clinicId: string;
  /** Hybrid Logical Clock لآخر تعديل على السجل (قابل للمقارنة نصياً) */
  hlc: string;
  /** الجهاز الذي أجرى آخر تعديل */
  deviceId: string;
  /** حذف ناعم (Tombstone) حتى ينتشر الحذف لكل الأجهزة */
  deleted?: 0 | 1;
}

export interface Visit extends SyncMeta {
  day: string; // YYYY-MM-DD بالتوقيت المحلي
  ticketNo: number;
  patientId: string;
  name: string;
  phone?: string;
  age?: number;
  visitType: VisitType;
  note?: string;
  payment: PaymentStatus;
  // ---- مجموعة حقول "الطابور" (تُدمج بـ qRev) ----
  status: VisitStatus;
  priority: 0 | 1;
  sortKey: number;
  calledAt?: number;
  callCount: number;
  startedAt?: number;
  finishedAt?: number;
  /** عدّاد مراجعة الطابور: يزيد مع كل تغيير حالة/ترتيب — أساس حل التعارض */
  qRev: number;
  qHlc: string;
  // ---- مجموعة حقول "البيانات" ----
  dHlc: string;
  createdAt: number;
  createdBy: string;
}

export interface Patient extends SyncMeta {
  name: string;
  phone?: string;
  age?: number;
  visits: number;
  lastVisitDay?: string;
}

export type AlertKind = 'prepare' | 'break5' | 'assist' | 'custom' | 'nurse';

export interface StaffAlert extends SyncMeta {
  kind: AlertKind;
  text: string;
  from: Role;
  createdAt: number;
  ackAt?: number;
}

export interface Clinic extends SyncMeta {
  name: string;
  doctorName: string;
  specialty: string;
  tvMessages: string[];
  privacy: PrivacyMode;
  voiceAnnounce: boolean;
  /** SHA-256 لرمز PIN لكل دور */
  pins: Record<Role, string>;
}

export interface OutboxItem {
  seq?: number;
  table: SyncTable;
  rowId: string;
  createdAt: number;
  attempts: number;
}

export type SyncTable = 'visits' | 'patients' | 'alerts' | 'clinics';

export interface MetaKV {
  key: string;
  value: unknown;
}

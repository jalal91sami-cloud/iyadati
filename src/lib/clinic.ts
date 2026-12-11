import { db, writeRows } from './db';
import { hlcNow } from './hlc';
import { getDeviceId } from './device';
import type { Clinic, Role } from './types';

export const DEMO_CLINIC_ID = 'demo-clinic';

export function getClinicId(): string {
  return localStorage.getItem('iyadati.clinicId') || DEMO_CLINIC_ID;
}
export function setClinicId(id: string) {
  localStorage.setItem('iyadati.clinicId', id);
}

export async function sha256(text: string): Promise<string> {
  const salted = `iyadati:${text}`;
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // بديل للبيئات غير الآمنة (http على شبكة محلية): تجزئة بسيطة
  let h = 5381;
  for (const c of salted) h = (h * 33) ^ c.charCodeAt(0);
  return `djb2-${(h >>> 0).toString(16)}`;
}

export async function makeClinic(id: string, partial: Partial<Clinic>, pins: Record<Role, string>): Promise<Clinic> {
  const clinic: Clinic = {
    id,
    clinicId: id,
    hlc: hlcNow(),
    deviceId: getDeviceId(),
    name: 'عيادتي',
    doctorName: '',
    specialty: '',
    tvMessages: ['نتمنى لكم الشفاء العاجل', 'يرجى إغلاق الهاتف أو وضعه على الصامت'],
    privacy: 'first_initial',
    voiceAnnounce: true,
    pins: {
      reception: await sha256(pins.reception),
      doctor: await sha256(pins.doctor),
      tv: await sha256(pins.tv),
    },
    ...partial,
  };
  await writeRows('clinics', [clinic]);
  return clinic;
}

export async function verifyPin(clinicId: string, role: Role, pin: string): Promise<boolean> {
  const clinic = await db.clinics.get(clinicId);
  if (!clinic) return false;
  return clinic.pins[role] === (await sha256(pin));
}

export async function updatePin(clinic: Clinic, role: Role, pin: string) {
  await writeRows('clinics', [{ ...clinic, pins: { ...clinic.pins, [role]: await sha256(pin) } }]);
}

// ---- جلسات الأدوار ----
// تُحفظ لكل دور على حدة داخل التبويب (sessionStorage)، فيمكن فتح شاشة الطبيب والتلفاز
// في إطارات/تبويبات مختلفة دون أن تتداخل. "تذكر هذا الجهاز" يحفظها في localStorage.
const SESSION_KEY = 'iyadati.sessions';
export interface RoleSession {
  role: Role;
  clinicId: string;
  at: number;
}
type Sessions = Partial<Record<Role, RoleSession>>;
function read(store: Storage): Sessions {
  try {
    return JSON.parse(store.getItem(SESSION_KEY) || '{}') as Sessions;
  } catch {
    return {};
  }
}
export function getSession(role: Role): RoleSession | null {
  return read(sessionStorage)[role] ?? read(localStorage)[role] ?? null;
}
export function hasStaffSession(clinicId: string) {
  return (['reception', 'doctor'] as Role[]).some((r) => getSession(r)?.clinicId === clinicId);
}
export function startSession(role: Role, clinicId: string, remember = false) {
  const s: RoleSession = { role, clinicId, at: Date.now() };
  for (const store of remember ? [sessionStorage, localStorage] : [sessionStorage]) {
    store.setItem(SESSION_KEY, JSON.stringify({ ...read(store), [role]: s }));
  }
  window.dispatchEvent(new Event('iyadati-session'));
}
/** قفل الشاشة: إنهاء جلسة هذا الدور (أو كل الأدوار) */
export function lockSession(role?: Role) {
  for (const store of [sessionStorage, localStorage]) {
    if (!role) store.removeItem(SESSION_KEY);
    else {
      const all = read(store);
      delete all[role];
      store.setItem(SESSION_KEY, JSON.stringify(all));
    }
  }
  window.dispatchEvent(new Event('iyadati-session'));
}

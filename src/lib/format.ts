import type { PrivacyMode, VisitType, PaymentStatus, VisitStatus } from './types';

export const todayKey = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const visitTypeLabel: Record<VisitType, string> = {
  new: 'كشف جديد',
  followup: 'مراجعة',
  emergency: 'طارئ',
};

export const paymentLabel: Record<PaymentStatus, string> = {
  paid: 'مدفوع',
  unpaid: 'غير مدفوع',
  free: 'مجاني',
};

export const statusLabel: Record<VisitStatus, string> = {
  waiting: 'بالانتظار',
  called: 'عند الطبيب',
  done: 'مكتمل',
  skipped: 'مؤجل',
  cancelled: 'ملغى',
};

export const privacyLabel: Record<PrivacyMode, string> = {
  full: 'الاسم الكامل',
  first_initial: 'الاسم الأول + الحرف الأول من اللقب',
  number: 'رقم الدور فقط',
};

export function displayName(name: string, mode: PrivacyMode): string {
  if (mode === 'number') return '';
  if (mode === 'full') return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1].replace(/^ال/, '');
  return `${parts[0]} ${last.charAt(0)}.`;
}

export const timeFmt = (ms?: number) =>
  ms ? new Date(ms).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }) : '—';

export const minutesSince = (ms?: number) => (ms ? Math.max(0, Math.round((Date.now() - ms) / 60000)) : 0);

/** أرقام عربية-هندية للشاشات الكبيرة (اختياري) */
export const arDigits = (n: number | string) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

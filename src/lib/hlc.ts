/**
 * Hybrid Logical Clock — يضمن ترتيباً سببياً للتعديلات حتى لو كانت ساعات الأجهزة غير متطابقة.
 * الصيغة: <13 رقم ملي ثانية>-<4 أرقام عداد>-<معرف الجهاز>  → تُقارن كنص مباشرة.
 */
import { getDeviceId } from './device';

let lastPhysical = 0;
let counter = 0;

const pad = (n: number, w: number) => n.toString().padStart(w, '0');

export function hlcNow(): string {
  const now = Date.now();
  if (now > lastPhysical) {
    lastPhysical = now;
    counter = 0;
  } else {
    counter++;
  }
  return `${pad(lastPhysical, 13)}-${pad(counter, 4)}-${getDeviceId()}`;
}

/** عند استلام تعديل بعيد: نقدّم ساعتنا لتبقى أكبر من أي ساعة رأيناها */
export function hlcReceive(remote: string) {
  const [ms, c] = remote.split('-');
  const rms = Number(ms);
  const rc = Number(c);
  if (rms > lastPhysical) {
    lastPhysical = rms;
    counter = rc + 1;
  } else if (rms === lastPhysical) {
    counter = Math.max(counter, rc) + 1;
  }
}

export const hlcMax = (a: string, b: string) => (a > b ? a : b);

/**
 * بوابة دخول المدير: أول شاشة تظهر لأي شخص يفتح رابط التطبيق.
 * ⚠️ الموقع ثابت (GitHub Pages)، لذا هذه حماية على مستوى الواجهة فقط وليست أماناً حقيقياً للبيانات.
 * الحماية الحقيقية تكون عبر Supabase Auth + RLS عند تفعيل السحابة.
 *
 * لتغيير كلمة المرور: احسب sha256("iyadati-admin:<username>:<password>")
 * وضعه في متغير البناء VITE_ADMIN_HASH (أو Secret باسم ADMIN_HASH في GitHub Actions).
 */
import { sha256Hex } from './sha256';

const DEFAULT_HASH = '2a06f857b719798394cab613b0fe531fbd418913d240fcba8c007a2b80746d1c';
export const ADMIN_HASH = (import.meta.env.VITE_ADMIN_HASH as string | undefined)?.trim() || DEFAULT_HASH;

const KEY = 'iyadati.admin';
const TTL = 30 * 24 * 60 * 60 * 1000; // 30 يوماً

export async function checkAdmin(username: string, password: string): Promise<boolean> {
  return (await sha256Hex(`iyadati-admin:${username.trim().toLowerCase()}:${password}`)) === ADMIN_HASH;
}

export function isAdminSignedIn(): boolean {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as { at: number; h: string } | null;
    return !!s && s.h === ADMIN_HASH.slice(0, 12) && Date.now() - s.at < TTL;
  } catch {
    return false;
  }
}

export function adminSignIn() {
  localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), h: ADMIN_HASH.slice(0, 12) }));
  window.dispatchEvent(new Event('iyadati-session'));
}

export function adminSignOut() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('iyadati-session'));
}

const KEY = 'iyadati.deviceId';

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

let cached: string | null = null;
/** معرف قصير ثابت لكل متصفح/جهاز */
export function getDeviceId(): string {
  if (cached) return cached;
  try {
    cached = localStorage.getItem(KEY);
    if (!cached) {
      cached = uuid().slice(0, 8);
      localStorage.setItem(KEY, cached);
    }
  } catch {
    cached = uuid().slice(0, 8);
  }
  return cached;
}

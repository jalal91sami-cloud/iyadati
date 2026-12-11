import Dexie, { type EntityTable } from 'dexie';
import type { Clinic, MetaKV, OutboxItem, Patient, StaffAlert, SyncTable, Visit } from './types';
import { hlcNow } from './hlc';
import { getDeviceId } from './device';
import { bus } from '../sync/bus';

/**
 * قاعدة البيانات المحلية (IndexedDB عبر Dexie) — هي "مصدر الحقيقة" للواجهة دائماً.
 * الواجهة تقرأ منها فقط (liveQuery)، والمزامنة السحابية تعمل في الخلفية.
 */
export class IyadatiDB extends Dexie {
  visits!: EntityTable<Visit, 'id'>;
  patients!: EntityTable<Patient, 'id'>;
  alerts!: EntityTable<StaffAlert, 'id'>;
  clinics!: EntityTable<Clinic, 'id'>;
  outbox!: EntityTable<OutboxItem, 'seq'>;
  meta!: EntityTable<MetaKV, 'key'>;

  constructor(opts?: ConstructorParameters<typeof Dexie>[1]) {
    super('iyadati', opts);
    this.version(1).stores({
      visits: 'id, [clinicId+day], [clinicId+day+status], patientId, hlc',
      patients: 'id, clinicId, name, phone, hlc',
      alerts: 'id, [clinicId+createdAt], hlc',
      clinics: 'id, hlc',
      outbox: '++seq, [table+rowId]',
      meta: 'key',
    });
  }
}

export let db = new IyadatiDB();

/**
 * فتح قاعدة البيانات. إن منع المتصفح IndexedDB (تصفح خاص قديم أو إطار معزول)
 * نعمل بقاعدة في الذاكرة حتى لا يتوقف العرض، مع تنبيه أن البيانات لن تُحفظ.
 */
export async function openDb(): Promise<'idb' | 'memory'> {
  try {
    await db.open();
    return 'idb';
  } catch {
    const { indexedDB, IDBKeyRange } = await import('fake-indexeddb');
    db = new IyadatiDB({ indexedDB, IDBKeyRange });
    await db.open();
    return 'memory';
  }
}

type Row = Visit | Patient | StaffAlert | Clinic;

/**
 * كل كتابة محلية تمر من هنا: تختم السجل بـ HLC + معرّف الجهاز، وتضيفه لصندوق الإرسال (Outbox)
 * داخل نفس المعاملة (Transaction) فلا يضيع أي تعديل حتى لو أُغلق المتصفح فجأة.
 */
export async function writeRows<T extends Row>(table: SyncTable, rows: T[]): Promise<T[]> {
  const deviceId = getDeviceId();
  const stamped = rows.map((r) => ({ ...r, hlc: hlcNow(), deviceId }));
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    await db.table(table).bulkPut(stamped);
    const now = Date.now();
    for (const r of stamped) {
      // نحتفظ بإدخال واحد لكل سجل في الـ outbox (آخر نسخة تُرسل عند المزامنة)
      const existing = await db.outbox.where('[table+rowId]').equals([table, r.id]).first();
      if (!existing) await db.outbox.add({ table, rowId: r.id, createdAt: now, attempts: 0 });
    }
  });
  bus.post({ type: 'changed', table });
  return stamped;
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return (row?.value as T) ?? fallback;
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

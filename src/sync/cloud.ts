/**
 * محرك المزامنة السحابية (Supabase / PostgreSQL + Realtime) — اختياري.
 * يعمل فقط إذا وُضعت VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY واختار المستخدم الوضع السحابي.
 *
 * الدورة:  Push (outbox → rpc sync_push)  ثم  Pull (records بعد آخر server_seq)  + Realtime.
 * - كل جدول محلي يُخزّن في السحابة كسجل JSONB داخل جدول عام `records` (kind = اسم الجدول).
 * - دالة sync_push في PostgreSQL تطبّق نفس قواعد الدمج الموجودة في merge.ts (انظر supabase/schema.sql)
 *   فيصبح الخادم والعميل متفقين على النتيجة مهما كان ترتيب وصول التعديلات.
 */
import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { db, getMeta, setMeta } from '../lib/db';
import { hlcReceive } from '../lib/hlc';
import { getDeviceId } from '../lib/device';
import type { Clinic, Patient, StaffAlert, SyncTable, Visit } from '../lib/types';
import { differs, mergeAlert, mergeClinic, mergePatient, mergeVisit } from './merge';
import { syncStore } from './state';
import { bus } from './bus';
import { resolveTicketCollisions } from '../lib/queue';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudConfigured = Boolean(URL && KEY);
export const supabase: SupabaseClient | null = cloudConfigured ? createClient(URL!, KEY!) : null;

interface RemoteRecord {
  id: string;
  clinic_id: string;
  kind: SyncTable;
  hlc: string;
  data: Record<string, unknown>;
  server_seq: number;
}

const mergers = {
  visits: (l: unknown, r: unknown) => mergeVisit(l as Visit | undefined, r as Visit),
  patients: (l: unknown, r: unknown) => mergePatient(l as Patient | undefined, r as Patient),
  alerts: (l: unknown, r: unknown) => mergeAlert(l as StaffAlert | undefined, r as StaffAlert),
  clinics: (l: unknown, r: unknown) => mergeClinic(l as Clinic | undefined, r as Clinic),
} satisfies Record<SyncTable, (l: unknown, r: unknown) => unknown>;

/** تطبيق سجلات واردة من السحابة على IndexedDB مع الدمج */
async function applyRemote(records: RemoteRecord[]) {
  if (!records.length) return;
  const touched = new Set<string>();
  await db.transaction('rw', [db.visits, db.patients, db.alerts, db.clinics, db.outbox], async () => {
    for (const rec of records) {
      const remote = { ...rec.data, id: rec.id, clinicId: rec.clinic_id, hlc: rec.hlc } as never;
      hlcReceive(rec.hlc);
      const table = db.table(rec.kind);
      const local = await table.get(rec.id);
      const merged = mergers[rec.kind](local, remote) as { id: string };
      await table.put(merged);
      // إذا كانت نسختنا المحلية تحمل تعديلات أحدث، نعيد رفع الناتج المدموج
      if (local && differs(merged, remote)) {
        const exists = await db.outbox.where('[table+rowId]').equals([rec.kind, rec.id]).first();
        if (!exists) await db.outbox.add({ table: rec.kind, rowId: rec.id, createdAt: Date.now(), attempts: 0 });
      }
      if (rec.kind === 'visits') touched.add(`${rec.clinic_id}|${(rec.data as { day?: string }).day}`);
    }
  });
  for (const key of touched) {
    const [clinicId, day] = key.split('|');
    await resolveTicketCollisions(clinicId, day);
  }
  bus.post({ type: 'changed', table: 'remote' });
}

async function push(clinicId: string) {
  if (!supabase) return;
  const batch = await db.outbox.orderBy('seq').limit(200).toArray();
  if (!batch.length) return;
  const rows: Omit<RemoteRecord, 'server_seq'>[] = [];
  for (const item of batch) {
    const row = (await db.table(item.table).get(item.rowId)) as (Record<string, unknown> & { hlc: string }) | undefined;
    if (!row) continue;
    const { id, clinicId: cid, hlc, ...data } = row;
    rows.push({ id: id as string, clinic_id: (cid as string) || clinicId, kind: item.table, hlc, data: { ...data, hlc } });
  }
  const { error } = await supabase.rpc('sync_push', { p_rows: rows, p_device: getDeviceId() });
  if (error) {
    await db.outbox.bulkUpdate(batch.map((b) => ({ key: b.seq!, changes: { attempts: b.attempts + 1 } })));
    throw error;
  }
  await db.outbox.bulkDelete(batch.map((b) => b.seq!));
}

async function pull(clinicId: string) {
  if (!supabase) return;
  let since = await getMeta<number>(`pull.${clinicId}`, 0);
  for (;;) {
    const { data, error } = await supabase
      .from('records')
      .select('id, clinic_id, kind, hlc, data, server_seq')
      .eq('clinic_id', clinicId)
      .gt('server_seq', since)
      .order('server_seq')
      .limit(500);
    if (error) throw error;
    const recs = (data ?? []) as RemoteRecord[];
    await applyRemote(recs);
    if (recs.length) since = recs[recs.length - 1].server_seq;
    await setMeta(`pull.${clinicId}`, since);
    if (recs.length < 500) break;
  }
}

let running = false;
let again = false;
export async function syncNow(clinicId: string) {
  if (!supabase || syncStore.get().mode !== 'cloud') return;
  if (!navigator.onLine) return refreshPending();
  if (running) {
    again = true;
    return;
  }
  running = true;
  syncStore.set({ syncing: true, error: undefined });
  try {
    do {
      again = false;
      await push(clinicId);
      await pull(clinicId);
    } while (again);
    syncStore.set({ lastSyncAt: Date.now() });
  } catch (e) {
    syncStore.set({ error: (e as Error).message });
  } finally {
    running = false;
    syncStore.set({ syncing: false });
    await refreshPending();
  }
}

export async function refreshPending() {
  syncStore.set({ pending: await db.outbox.count() });
}

let channel: RealtimeChannel | null = null;
let timer: number | undefined;

/** يبدأ المزامنة: عند عودة الاتصال، عند أي تعديل محلي، كل 20 ثانية، ولحظياً عبر Realtime */
export function startCloudSync(clinicId: string) {
  stopCloudSync();
  if (!supabase) return;
  const kick = () => void syncNow(clinicId);
  channel = supabase
    .channel(`clinic:${clinicId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `clinic_id=eq.${clinicId}` }, (p) =>
      applyRemote([p.new as RemoteRecord]),
    )
    .subscribe((status) => status === 'SUBSCRIBED' && kick());
  const offBus = bus.on((m) => m.type === 'changed' && m.table !== 'remote' && kick());
  window.addEventListener('online', kick);
  timer = window.setInterval(kick, 20000);
  kick();
  cleanup = () => {
    offBus();
    window.removeEventListener('online', kick);
  };
}

let cleanup: (() => void) | null = null;
export function stopCloudSync() {
  if (channel && supabase) supabase.removeChannel(channel);
  channel = null;
  if (timer) clearInterval(timer);
  cleanup?.();
  cleanup = null;
}

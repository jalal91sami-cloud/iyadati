import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { todayKey } from '../lib/format';
import { sortQueue } from '../lib/queue';
import type { Visit } from '../lib/types';

export function useClinic(clinicId: string) {
  return useLiveQuery(() => db.clinics.get(clinicId), [clinicId]);
}

export interface TodayData {
  all: Visit[];
  queue: Visit[];
  current?: Visit;
  done: Visit[];
  skipped: Visit[];
  cancelled: Visit[];
  stats: { total: number; waiting: number; done: number; emergency: number; avgMinutes: number };
}

export function useToday(clinicId: string): TodayData | undefined {
  return useLiveQuery(async () => {
    const all = (await db.visits.where('[clinicId+day]').equals([clinicId, todayKey()]).toArray()).filter((v) => !v.deleted);
    all.sort((a, b) => a.ticketNo - b.ticketNo);
    const queue = sortQueue(all);
    const called = all.filter((v) => v.status === 'called').sort((a, b) => (b.calledAt ?? 0) - (a.calledAt ?? 0));
    const done = all.filter((v) => v.status === 'done').sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
    const durations = done.filter((v) => v.startedAt && v.finishedAt).map((v) => (v.finishedAt! - v.startedAt!) / 60000);
    return {
      all,
      queue,
      current: called[0],
      done,
      skipped: all.filter((v) => v.status === 'skipped'),
      cancelled: all.filter((v) => v.status === 'cancelled'),
      stats: {
        total: all.filter((v) => v.status !== 'cancelled').length,
        waiting: queue.length,
        done: done.length,
        emergency: queue.filter((v) => v.priority === 1).length,
        avgMinutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
      },
    };
  }, [clinicId]);
}

export function useOpenAlerts(clinicId: string) {
  return useLiveQuery(
    async () =>
      (await db.alerts.where('[clinicId+createdAt]').between([clinicId, 0], [clinicId, Infinity]).reverse().limit(30).toArray()).filter(
        (a) => !a.deleted,
      ),
    [clinicId],
  );
}

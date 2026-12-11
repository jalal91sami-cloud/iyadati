import { useSyncExternalStore } from 'react';

export type AppMode = 'demo' | 'local' | 'cloud';

export interface SyncState {
  mode: AppMode;
  online: boolean;
  syncing: boolean;
  pending: number;
  lastSyncAt?: number;
  error?: string;
  /** IndexedDB غير متاح: البيانات في الذاكرة فقط */
  memoryOnly?: boolean;
}

let state: SyncState = {
  mode: (localStorage.getItem('iyadati.mode') as AppMode) || 'demo',
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  pending: 0,
};
const subs = new Set<() => void>();

export const syncStore = {
  get: () => state,
  set(patch: Partial<SyncState>) {
    state = { ...state, ...patch };
    subs.forEach((s) => s());
  },
  subscribe(cb: () => void) {
    subs.add(cb);
    return () => subs.delete(cb);
  },
};

export const useSyncState = () => useSyncExternalStore(syncStore.subscribe, syncStore.get);

export function setMode(mode: AppMode) {
  localStorage.setItem('iyadati.mode', mode);
  syncStore.set({ mode });
}

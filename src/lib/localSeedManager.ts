/**
 * Local Browser Seed Data Manager
 *
 * Manages browser-local preview/seed datasets stored in localStorage without
 * touching user preferences (theme, balance masking, device fingerprint).
 *
 * One-command clear (browser DevTools console):
 *   window.ORBI_CLEAR_SEED_DATA()
 *
 * One-command restore (browser DevTools console):
 *   window.ORBI_RESTORE_SEED_DATA()
 *
 * Inspect status:
 *   window.ORBI_SEED_STATUS()
 */
import { useEffect, useState } from 'react';

export const SEED_CLEARED_FLAG_KEY = 'orbi_seed_cleared_v1';

export const LOCAL_SEED_STORAGE_KEYS = [
  'orbi_banking_control_store_v2',
  'orbi_portal_compliance_workflows_v1',
  'orbi_login_announcements_v1',
  'orbi_branch_departments_store_v1',
  'orbi_talk_store_v1',
] as const;

export interface LocalSeedStoreAdapter {
  id: string;
  storageKey: string;
  label: string;
  countRecords: () => number;
  clearInMemory: () => void;
  restoreSeed: () => void;
}

export interface LocalSeedStoreSummary {
  id: string;
  storageKey: string;
  label: string;
  records: number;
  bytes: number;
  presentInStorage: boolean;
}

export interface LocalSeedStatus {
  seedCleared: boolean;
  totalBytes: number;
  totalRecords: number;
  stores: LocalSeedStoreSummary[];
  lastActionAt: string | null;
}

const adapters = new Map<string, LocalSeedStoreAdapter>();
const listeners = new Set<(status: LocalSeedStatus) => void>();
let lastActionAt: string | null = null;

function safeStorageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // ignore quota / privacy errors
  }
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(key);
  } catch {
    // ignore privacy errors
  }
}

export function isLocalSeedDisabled(): boolean {
  return safeStorageGet(SEED_CLEARED_FLAG_KEY) === '1';
}

export function registerLocalSeedStore(adapter: LocalSeedStoreAdapter): void {
  adapters.set(adapter.id, adapter);
}

export function getLocalSeedStatus(): LocalSeedStatus {
  const stores: LocalSeedStoreSummary[] = [];
  let totalBytes = 0;
  let totalRecords = 0;

  if (adapters.size > 0) {
    adapters.forEach((adapter) => {
      const raw = safeStorageGet(adapter.storageKey);
      const bytes = raw ? new Blob([raw]).size : 0;
      const records = adapter.countRecords();
      totalBytes += bytes;
      totalRecords += records;
      stores.push({
        id: adapter.id,
        storageKey: adapter.storageKey,
        label: adapter.label,
        records,
        bytes,
        presentInStorage: raw !== null,
      });
    });
  } else {
    for (const storageKey of LOCAL_SEED_STORAGE_KEYS) {
      const raw = safeStorageGet(storageKey);
      const bytes = raw ? new Blob([raw]).size : 0;
      totalBytes += bytes;
      stores.push({
        id: storageKey,
        storageKey,
        label: storageKey,
        records: 0,
        bytes,
        presentInStorage: raw !== null,
      });
    }
  }

  return {
    seedCleared: isLocalSeedDisabled(),
    totalBytes,
    totalRecords,
    stores,
    lastActionAt,
  };
}

function notify() {
  const status = getLocalSeedStatus();
  listeners.forEach((fn) => fn(status));
}

/**
 * Deletes all local browser seed datasets and sets the cleared flag so reloads
 * stay clean (live Core mode only) until explicitly restored.
 */
export function clearAllLocalSeedData(): LocalSeedStatus {
  for (const key of LOCAL_SEED_STORAGE_KEYS) {
    safeStorageRemove(key);
  }
  adapters.forEach((adapter) => {
    safeStorageRemove(adapter.storageKey);
  });
  safeStorageSet(SEED_CLEARED_FLAG_KEY, '1');
  lastActionAt = new Date().toISOString();

  adapters.forEach((adapter) => adapter.clearInMemory());

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('orbi:seed-data-cleared', { detail: { at: lastActionAt } }));
  }

  const next = getLocalSeedStatus();
  notify();
  return next;
}

/**
 * Removes the cleared flag and regenerates local browser seed datasets so
 * preview/sandbox workflows work offline again.
 */
export function restoreLocalSeedData(): LocalSeedStatus {
  safeStorageRemove(SEED_CLEARED_FLAG_KEY);
  for (const key of LOCAL_SEED_STORAGE_KEYS) {
    safeStorageRemove(key);
  }
  adapters.forEach((adapter) => {
    safeStorageRemove(adapter.storageKey);
  });
  lastActionAt = new Date().toISOString();

  adapters.forEach((adapter) => adapter.restoreSeed());

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('orbi:seed-data-restored', { detail: { at: lastActionAt } }));
  }

  const next = getLocalSeedStatus();
  notify();
  return next;
}

export function useLocalSeedStatus(): LocalSeedStatus {
  const [status, setStatus] = useState<LocalSeedStatus>(() => getLocalSeedStatus());

  useEffect(() => {
    const listener = (next: LocalSeedStatus) => setStatus(next);
    listeners.add(listener);
    // Sync once adapters finish mounting
    setStatus(getLocalSeedStatus());

    const onStorage = (e: StorageEvent) => {
      if (
        e.key === SEED_CLEARED_FLAG_KEY ||
        (e.key && (LOCAL_SEED_STORAGE_KEYS as readonly string[]).includes(e.key))
      ) {
        setStatus(getLocalSeedStatus());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return status;
}

declare global {
  interface Window {
    ORBI_CLEAR_SEED_DATA?: () => LocalSeedStatus;
    ORBI_RESTORE_SEED_DATA?: () => LocalSeedStatus;
    ORBI_SEED_STATUS?: () => LocalSeedStatus;
  }
}

export function installLocalSeedConsoleCommands(): void {
  if (typeof window === 'undefined') return;
  window.ORBI_CLEAR_SEED_DATA = () => {
    const status = clearAllLocalSeedData();
    console.info('[ORBI] Local browser seed data cleared. Reload stays clean until ORBI_RESTORE_SEED_DATA() is called.', status);
    return status;
  };
  window.ORBI_RESTORE_SEED_DATA = () => {
    const status = restoreLocalSeedData();
    console.info('[ORBI] Local browser seed data restored.', status);
    return status;
  };
  window.ORBI_SEED_STATUS = () => getLocalSeedStatus();
}

// Auto-install browser console commands when module is imported
installLocalSeedConsoleCommands();

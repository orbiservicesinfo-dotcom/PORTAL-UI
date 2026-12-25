import { useSyncExternalStore } from 'react';

const MASK_KEY = 'orbi_mask_balances_v1';

function readMask(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MASK_KEY) === '1';
  } catch {
    return false;
  }
}

let maskBalances = readMask();
const listeners = new Set<() => void>();

function emitMask(next: boolean) {
  maskBalances = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MASK_KEY, next ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  listeners.forEach((fn) => fn());
}

function subscribeMask(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === MASK_KEY) {
      maskBalances = readMask();
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function useMaskBalances(): boolean {
  return useSyncExternalStore(subscribeMask, () => maskBalances, () => false);
}

export function toggleMaskBalances(): void {
  emitMask(!maskBalances);
}

import { useEffect, useState } from 'react';
import { api } from './api';

export type CoreConnectionMode = 'live' | 'standby' | 'checking';

export interface CoreBridgeStatus {
  mode: CoreConnectionMode;
  endpoint: string;
  checkedAt: string;
  latencyMs: number | null;
}

const DEFAULT_STATUS: CoreBridgeStatus = {
  mode: 'checking',
  endpoint: typeof window !== 'undefined' ? window.location.origin : '',
  checkedAt: new Date().toISOString(),
  latencyMs: null,
};

let cachedStatus: CoreBridgeStatus = DEFAULT_STATUS;
const listeners = new Set<(status: CoreBridgeStatus) => void>();
let probePromise: Promise<CoreBridgeStatus> | null = null;

export function getCoreBridgeMode(): CoreConnectionMode {
  return cachedStatus.mode;
}

function notify(next: CoreBridgeStatus) {
  cachedStatus = next;
  listeners.forEach((fn) => fn(next));
}

/**
 * Probes the same-origin ORBI Core BFF (`/health`) backed by `server/portal-bff.ts`
 * and `/Orbi Core`. When the live BFF/database is reachable, views can issue real
 * `/v1/admin/*` requests via `api`; when running inside an isolated preview sandbox
 * without BFF env vars, the unified `bankingStore` keeps every control functional.
 */
export async function probeOrbiCore(): Promise<CoreBridgeStatus> {
  if (probePromise) return probePromise;
  const started = performance.now();
  probePromise = api.health
    .primary()
    .then((res: any) => {
      const ok = Boolean(res && (res.status === 'healthy' || res.success === true));
      const next: CoreBridgeStatus = {
        mode: ok ? 'live' : 'standby',
        endpoint: window.location.origin,
        checkedAt: new Date().toISOString(),
        latencyMs: Math.round(performance.now() - started),
      };
      notify(next);
      return next;
    })
    .catch(() => {
      const next: CoreBridgeStatus = {
        mode: 'standby',
        endpoint: window.location.origin,
        checkedAt: new Date().toISOString(),
        latencyMs: null,
      };
      notify(next);
      return next;
    })
    .finally(() => {
      probePromise = null;
    });
  return probePromise;
}

export function useCoreBridgeStatus(): CoreBridgeStatus {
  const [status, setStatus] = useState<CoreBridgeStatus>(cachedStatus);

  useEffect(() => {
    listeners.add(setStatus);
    if (cachedStatus.mode === 'checking') {
      void probeOrbiCore();
    }
    return () => {
      listeners.delete(setStatus);
    };
  }, []);

  return status;
}

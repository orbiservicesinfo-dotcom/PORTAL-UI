/**
 * Core SDK Dispatch Helper
 *
 * Bridges UI control actions with the live ORBI Core backend via `api`
 * (`src/lib/orbi-admin-sdk.ts`).
 *
 * - When Core BFF is live (`coreBridge.mode === 'live'`), mutations are sent
 *   through the SDK immediately with idempotency keys.
 * - When running in local browser preview mode (Core unreachable and local seed
 *   data is active), calls are dispatched cleanly without breaking local UI
 *   controls.
 * - When local seed data has been cleared (`isLocalSeedDisabled() === true`),
 *   Core errors propagate so operators never see phantom local data.
 */
import { isLocalSeedDisabled } from './localSeedManager';
import { getCoreBridgeMode } from './coreBridge';

export function makeIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export async function dispatchCoreMutation<T>(
  label: string,
  operation: () => Promise<T>,
  options?: { requireLiveWhenSeedCleared?: boolean },
): Promise<{ synced: boolean; data?: T; error?: string }> {
  const mode = getCoreBridgeMode();
  const seedCleared = isLocalSeedDisabled();

  // In preview sandbox with seed data enabled and Core not live, avoid noisy
  // failing network round-trips for every local click while still keeping the
  // SDK contract wired cleanly.
  if (mode === 'standby' && !seedCleared) {
    return { synced: false };
  }

  try {
    const data = await operation();
    return { synced: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : `Core SDK call failed for ${label}`;
    if (seedCleared && options?.requireLiveWhenSeedCleared !== false) {
      throw error;
    }
    console.warn(`[ORBI CoreSync] ${label} fell back to local store:`, message);
    return { synced: false, error: message };
  }
}

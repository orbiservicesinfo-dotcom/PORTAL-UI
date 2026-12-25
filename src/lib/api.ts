import { OrbiAdminSdk } from './orbi-admin-sdk';
import { isLocalSeedDisabled } from './localSeedManager';
import {
  getRuntimeBranchId,
  getRuntimeDepartmentId,
  getRuntimeRole,
  getRuntimeToken,
} from './sessionRuntime';

const envNumber = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

const getOrCreateDeviceId = () => {
  const key = 'orbi_node_control_device_fingerprint';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const value =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `device_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  localStorage.setItem(key, value);
  return value;
};

export const api = new OrbiAdminSdk({
  // Every browser call remains same-origin. The BFF owns OIDC tokens and proxies
  // authorised Core requests; no staff bearer token is exposed to JavaScript.
  apiBaseUrl: window.location.origin,
  gatewayBaseUrl: window.location.origin,
  appId: import.meta.env.VITE_ORBI_APP_ID || 'ORBI_NODE_PORTAL_V2026',
  appOrigin: import.meta.env.VITE_ORBI_APP_ORIGIN || 'ORBI-NODE-PORTAL-V2026',
  deviceHeaderName: 'x-orbi-device-id',
  // Cross-host read fallback can silently move an operator to a different
  // control plane. A staff portal fails visibly and lets operations decide.
  enableSafeReadFallback: false,
  preferFallbackHost: false,
  // Respects the one-command local seed clear switch: when cleared, Core errors
  // surface explicitly instead of silently serving browser mock data.
  allowSeedFallback: () => !isLocalSeedDisabled(),
  timeoutMs: envNumber(import.meta.env.VITE_ORBI_API_TIMEOUT_MS, 5000),
  primaryRetryCount: envNumber(import.meta.env.VITE_ORBI_PRIMARY_RETRY_COUNT, 2),
  getToken: getRuntimeToken,
  getDeviceId: getOrCreateDeviceId,
  getRole: getRuntimeRole,
  getBranchId: getRuntimeBranchId,
  getDepartmentId: getRuntimeDepartmentId,
});

/**
 * ORBI Financial OS Admin Frontend SDK
 *
 * Copy this file into the admin frontend app as src/lib/orbi-admin-sdk.ts.
 * It intentionally uses only fetch and TypeScript so it can work in React,
 * Vite, Next.js, or an internal backend-for-frontend service.
 *
 * Security rules:
 * - Do not store provider secrets, monitor keys, or admin tokens in localStorage.
 * - Normal browser UI should not call monitor endpoints directly with ORBI_MONITOR_API_KEY.
 * - Commit mutations must be previewed and explicitly confirmed by the operator.
 *
 * Inline Route Annotation Legend (all 526 SDK methods: 298 LIVE_CORE, 228 PROPOSED_CORE):
 *   [LIVE_CORE]     Verified endpoint in Orbi Core (includes `src:` route file path).
 *   [PROPOSED_CORE] Proposed backend contract matching portal controls (see docs/FRONTEND_SDK.md).
 *   View:           Admin Portal ViewState (all 38 views + auth/global chrome).
 *   Control:        UI control / card / modal + exact store action name (all 170+ actions).
 *   Flags:          Step-Up MFA | Idempotent | BFF monitor key only | Gateway edge host.
 */
import { getMockResponse } from './mockFallback';

export type OrbiRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'IT'
  | 'AUDIT'
  | 'ACCOUNTANT'
  | 'CUSTOMER_CARE'
  | 'HUMAN_RESOURCE'
  | 'FRAUD'
  | 'RISK_OFFICER'
  | 'MARKETING'
  | 'STAFF'
  | 'CONSUMER'
  | 'USER'
  | 'MERCHANT'
  | 'AGENT'
  | 'SYSTEM';

export type OrbiApiResult<T> = {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
  [key: string]: unknown;
};

export type OrbiSdkConfig = {
  apiBaseUrl?: string;
  fallbackApiBaseUrl?: string;
  gatewayBaseUrl?: string;
  appId: string;
  appOrigin: string;
  deviceHeaderName?: 'x-orbi-device-id' | 'x-orbi-fingerprint';
  getToken?: () => string | null | Promise<string | null>;
  getDeviceId?: () => string | null | Promise<string | null>;
  getRole?: () => OrbiRole | string | null | Promise<OrbiRole | string | null>;
  getBranchId?: () => string | null | Promise<string | null>;
  getDepartmentId?: () => string | null | Promise<string | null>;
  getMonitorKey?: () => string | null | Promise<string | null>;
  getStepUpToken?: () => string | null | Promise<string | null>;
  getCsrfToken?: () => string | null | Promise<string | null>;
  allowSeedFallback?: () => boolean;
  enableSafeReadFallback?: boolean;
  preferFallbackHost?: boolean;
  timeoutMs?: number;
  primaryRetryCount?: number;
  credentials?: RequestCredentials;
};

export type RequestOptions = {
  query?: Record<string, unknown>;
  body?: unknown;
  idempotencyKey?: string;
  monitor?: boolean;
  gateway?: boolean;
  fallbackSafeRead?: boolean;
  headers?: Record<string, string>;
};

export type AdminConfigBootstrapPayload = {
  mode: 'preview' | 'commit';
  fx?: {
    rates?: Record<string, number>;
    fee?: Record<string, unknown>;
  };
  providers?: Array<Record<string, unknown>>;
  partnerBanks?: Array<Record<string, unknown>>;
};

export type PaymentIntentPayload = Record<string, unknown>;
export type TransactionIssuePayload = { reason: string };
export type TransactionAuditPayload = { passed: boolean; notes?: string };
export type IdentityCaseDecisionPayload = {
  decision: 'REJECTED' | 'CANCELLED';
  reasonCode: string;
  reason: string;
};
export type SupportTicketCreatePayload = {
  title: string;
  body: string;
  category?: string;
  priority?: string;
  customerId?: string;
  customerQuery?: string;
  relatedUserId?: string;
  relatedTransactionId?: string;
  assignedTo?: string | null;
  tags?: string[];
};
export type SupportTicketUpdatePayload = {
  status?: 'open' | 'in_progress' | 'resolved' | 'closed';
  assignedTo?: string | null;
  resolution?: string;
  internalNote?: string;
};

const DEFAULT_API_BASE_URL = 'https://api.orbifinancial.com';
const DEFAULT_FALLBACK_API_BASE_URL = 'https://go-api.orbifinancial.com';
const DEFAULT_GATEWAY_BASE_URL = 'https://gateway.orbifinancial.com';

const makeTraceId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `trace_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

const cleanPath = (path: string) => path.startsWith('/') ? path : `/${path}`;

const buildUrl = (baseUrl: string, path: string, query?: Record<string, unknown>) => {
  const url = new URL(cleanPath(path), baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, String(item));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
};

const resultArrayLength = (payload: unknown) => {
  if (Array.isArray(payload)) return payload.length;
  if (!payload || typeof payload !== 'object') return 0;
  const root = payload as Record<string, any>;
  const data = root.data ?? root.result ?? root.items ?? root.rows;
  if (Array.isArray(data)) return data.length;
  if (!data || typeof data !== 'object') return 0;
  for (const key of ['data', 'items', 'rows', 'results', 'templates']) {
    if (Array.isArray((data as Record<string, any>)[key])) return (data as Record<string, any>)[key].length;
  }
  return 0;
};

const identityErrorCodes = new Set([
  'AUTH_REQUIRED',
  'AUTH_EXPIRED',
]);

export class OrbiApiError extends Error {
  status: number;
  code?: string;
  payload?: unknown;

  constructor(status: number, code: string | undefined, message: string, payload?: unknown) {
    super(message);
    this.name = 'OrbiApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

class OrbiTransportError extends Error {
  cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'OrbiTransportError';
    this.cause = cause;
  }
}

export class OrbiAdminSdk {
  private config: Required<Pick<OrbiSdkConfig, 'appId' | 'appOrigin' | 'enableSafeReadFallback' | 'preferFallbackHost' | 'timeoutMs' | 'primaryRetryCount'>> & OrbiSdkConfig;
  private activeBaseUrl: string;
  private activeHostLabel: 'primary' | 'fallback' | 'gateway' = 'primary';

  constructor(config: OrbiSdkConfig) {
    this.config = {
      apiBaseUrl: DEFAULT_API_BASE_URL,
      fallbackApiBaseUrl: DEFAULT_FALLBACK_API_BASE_URL,
      gatewayBaseUrl: DEFAULT_GATEWAY_BASE_URL,
      deviceHeaderName: 'x-orbi-fingerprint',
      enableSafeReadFallback: false,
      preferFallbackHost: false,
      timeoutMs: 5000,
      primaryRetryCount: 2,
      credentials: 'same-origin',
      ...config,
    };
    this.activeBaseUrl = this.preferredCoreBaseUrl();
  }

  getActiveBaseUrl() {
    return this.activeBaseUrl;
  }

  getActiveHostLabel() {
    return this.activeHostLabel;
  }

  getConfiguredUrls() {
    return {
      primary: this.config.apiBaseUrl,
      fallback: this.config.fallbackApiBaseUrl,
      gateway: this.config.gatewayBaseUrl,
    };
  }

  private canUseSeedFallback(): boolean {
    if (typeof this.config.allowSeedFallback === 'function') {
      return this.config.allowSeedFallback();
    }
    return true;
  }

  private async headers(options: RequestOptions = {}) {
    const token = await this.config.getToken?.();
    const deviceId = await this.config.getDeviceId?.();
    const role = await this.config.getRole?.();
    const branchId = await this.config.getBranchId?.();
    const departmentId = await this.config.getDepartmentId?.();
    const monitorKey = options.monitor ? await this.config.getMonitorKey?.() : null;
    const stepUpToken = await this.config.getStepUpToken?.();
    const csrfToken = await this.config.getCsrfToken?.();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-orbi-app-id': this.config.appId,
      'x-orbi-app-origin': this.config.appOrigin,
      'x-orbi-trace': makeTraceId(),
      ...options.headers,
    };

    if (token) headers.Authorization = `Bearer ${token}`;
    if (deviceId) headers[this.config.deviceHeaderName || 'x-orbi-fingerprint'] = deviceId;
    if (role) headers['x-orbi-user-role'] = String(role).toUpperCase();
    if (branchId && branchId !== 'ALL') headers['x-orbi-branch-id'] = String(branchId);
    if (departmentId && departmentId !== 'ALL') headers['x-orbi-department-id'] = String(departmentId);
    if (monitorKey) headers['x-orbi-monitor-key'] = monitorKey;
    if (stepUpToken) headers['x-orbi-step-up-token'] = stepUpToken;
    if (csrfToken) headers['x-csrf-token'] = csrfToken;
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    return headers;
  }

  private async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const baseUrl = options.gateway ? this.config.gatewayBaseUrl! : this.preferredCoreBaseUrl();
    const baseLabel = !options.gateway && this.shouldPreferFallback() ? 'fallback' : 'primary';
    const alternateUrl = !options.gateway && baseLabel === 'fallback' ? this.config.apiBaseUrl : this.config.fallbackApiBaseUrl;
    const alternateLabel = baseLabel === 'fallback' ? 'primary' : 'fallback';
    let lastTransportError: unknown = null;

    for (let attempt = 0; attempt <= this.config.primaryRetryCount; attempt += 1) {
      try {
        return await this.requestAgainstBase<T>(baseUrl, method, path, options, baseLabel);
      } catch (error) {
        if (!(error instanceof OrbiTransportError)) throw error;
        lastTransportError = error;
        if (attempt >= this.config.primaryRetryCount) break;
      }
    }

    const canFallback =
      this.config.enableSafeReadFallback &&
      options.fallbackSafeRead !== false &&
      !options.gateway &&
      Boolean(alternateUrl);

    if (!canFallback) {
      if (this.canUseSeedFallback()) {
        console.warn(`[ORBI SDK] Core unreachable for ${method} ${path}. Using local browser seed fallback.`);
        return getMockResponse(path, method, options.body) as T;
      }
      throw new OrbiApiError(503, 'CORE_UNREACHABLE', `ORBI Core unreachable for ${method} ${path} (local seed data is cleared).`, lastTransportError);
    }

    try {
      return await this.requestAgainstBase<T>(alternateUrl!, method, path, options, alternateLabel);
    } catch (altError) {
      if (this.canUseSeedFallback()) {
        console.warn(`[ORBI SDK] Alternate Core unreachable for ${method} ${path}. Using local browser seed fallback.`);
        return getMockResponse(path, method, options.body) as T;
      }
      throw altError instanceof OrbiApiError
        ? altError
        : new OrbiApiError(503, 'CORE_UNREACHABLE', `ORBI Core and fallback unreachable for ${method} ${path}.`, altError);
    }
  }

  private shouldPreferFallback() {
    return Boolean(
      this.config.preferFallbackHost &&
      this.config.fallbackApiBaseUrl &&
      this.config.fallbackApiBaseUrl !== this.config.apiBaseUrl,
    );
  }

  private preferredCoreBaseUrl() {
    return this.shouldPreferFallback()
      ? this.config.fallbackApiBaseUrl || this.config.apiBaseUrl || DEFAULT_FALLBACK_API_BASE_URL
      : this.config.apiBaseUrl || DEFAULT_API_BASE_URL;
  }

  private async requestAgainstBase<T>(
    baseUrl: string,
    method: string,
    path: string,
    options: RequestOptions,
    label: 'primary' | 'fallback' = 'primary',
  ): Promise<T> {
    const url = buildUrl(baseUrl, path, options.query);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers: await this.headers(options),
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
        credentials: this.config.credentials,
      });
      const text = await response.text();
      const payload = text ? JSON.parse(text) : {};
      if (!response.ok || payload?.success === false) {
        if ((response.status === 502 || response.status === 503 || response.status === 404) && this.canUseSeedFallback()) {
          console.warn(`[ORBI SDK] Upstream Core returned ${response.status} for ${method} ${path}. Using local browser seed fallback.`);
          return getMockResponse(path, method, options.body) as T;
        }
        const code = payload?.error || payload?.code;
        // The BFF is the only authority that can decide whether the browser
        // session has ended. A Core 401 can also mean an incomplete staff
        // identity, a policy denial, or a transient upstream fault; treating
        // each of those as logout loses the operator's context and creates a
        // sign-in loop. Only explicit BFF session codes clear local state.
        if (identityErrorCodes.has(String(code || ''))) {
          window.dispatchEvent(new CustomEvent('orbi-auth-invalid', {
            detail: { code, message: payload?.message || payload?.error },
          }));
        }
        throw new OrbiApiError(
          response.status,
          code,
          payload?.message || payload?.error || `ORBI ${label} request failed: ${response.status}`,
          payload,
        );
      }
      this.activeBaseUrl = baseUrl;
      this.activeHostLabel = options.gateway ? 'gateway' : label;
      return payload as T;
    } catch (error) {
      if (error instanceof OrbiApiError) throw error;
      const message = error instanceof DOMException && error.name === 'AbortError'
        ? `ORBI ${label} request timed out after ${this.config.timeoutMs}ms`
        : `ORBI ${label} transport failed`;
      throw new OrbiTransportError(message, error);
    } finally {
      clearTimeout(timer);
    }
  }

  get<T>(path: string, query?: Record<string, unknown>, options?: RequestOptions) {
    return this.request<T>('GET', path, { ...options, query });
  }

  async getWithEmptyFallback<T>(path: string, query?: Record<string, unknown>, options?: RequestOptions) {
    const primaryPayload = await this.get<T>(path, query, options);
    const fallbackUrl = this.config.fallbackApiBaseUrl;
    const shouldTryFallback =
      this.config.enableSafeReadFallback &&
      options?.fallbackSafeRead !== false &&
      fallbackUrl &&
      fallbackUrl !== this.config.apiBaseUrl &&
      resultArrayLength(primaryPayload) === 0;

    if (!shouldTryFallback) return primaryPayload;

    try {
      const fallbackPayload = await this.requestAgainstBase<T>(
        fallbackUrl,
        'GET',
        path,
        { ...options, query },
        'fallback',
      );
      return resultArrayLength(fallbackPayload) > 0 ? fallbackPayload : primaryPayload;
    } catch {
      return primaryPayload;
    }
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions) {
    return this.request<T>('POST', path, { ...options, body });
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions) {
    return this.request<T>('PATCH', path, { ...options, body });
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions) {
    return this.request<T>('PUT', path, { ...options, body });
  }

  delete<T>(path: string, options?: RequestOptions) {
    return this.request<T>('DELETE', path, options);
  }

  health = {
    /** [LIVE_CORE] View: devops | Control: Primary Core Health | GET /health | src: src/routes/public/index.ts */
    primary: () => this.get<Record<string, unknown>>('/health', undefined, { fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Readiness Probe | GET /ready | src: src/routes/public/index.ts */
    ready: () => this.get<Record<string, unknown>>('/ready', undefined, { fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Deep Diagnostics | GET /health/deep | src: src/routes/public/index.ts */
    deep: () => this.get<Record<string, unknown>>('/health/deep', undefined, { fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Gateway Edge Health | GET /health | src: src/routes/public/index.ts | Gateway edge host */
    gateway: () => this.get<Record<string, unknown>>('/health', undefined, { gateway: true, fallbackSafeRead: false }),
  };

  auth = {
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Login | POST /v1/auth/login | src: src/routes/public/authUser.ts */
    login: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/login', body),
    /** [LIVE_CORE] View: auth | Control: Session Bootstrap | GET /v1/auth/session | src: src/routes/public/authUser.ts */
    session: () => this.get<OrbiApiResult<unknown>>('/v1/auth/session'),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Refresh | POST /v1/auth/refresh | src: src/routes/public/authUser.ts */
    refresh: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/refresh', body),
    /** [LIVE_CORE] View: auth | Control: Sign Out | POST /v1/auth/logout | src: src/routes/public/authUser.ts */
    logout: () => this.post<OrbiApiResult<unknown>>('/v1/auth/logout'),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Bootstrap State | GET /v1/auth/bootstrap-state | src: src/routes/public/authUser.ts */
    bootstrapState: () => this.get<OrbiApiResult<unknown>>('/v1/auth/bootstrap-state'),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Bootstrap Admin | POST /v1/auth/bootstrap-admin | src: src/routes/public/authUser.ts */
    bootstrapAdmin: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/bootstrap-admin', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Account Confirmation Initiate | POST /v1/auth/account/confirmation/initiate | src: src/routes/public/authUser.ts */
    accountConfirmationInitiate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/account/confirmation/initiate', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Account Confirmation Complete | POST /v1/auth/account/confirmation/complete | src: src/routes/public/authUser.ts */
    accountConfirmationComplete: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/account/confirmation/complete', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Otp Initiate | POST /v1/auth/otp/initiate | src: src/routes/public/authUser.ts */
    otpInitiate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/otp/initiate', body),
    /** [LIVE_CORE] View: auth | Control: Sensitive Action Verify | POST /v1/auth/verify | src: src/routes/public/authUser.ts */
    verifySensitiveAction: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/verify', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Passkey Register Start | POST /v1/auth/passkey/register/start | src: src/routes/public/authUser.ts */
    passkeyRegisterStart: (body?: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/register/start', body || {}),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Passkey Register Finish | POST /v1/auth/passkey/register/finish | src: src/routes/public/authUser.ts */
    passkeyRegisterFinish: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/register/finish', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Passkey Login Start | POST /v1/auth/passkey/login/start | src: src/routes/public/authUser.ts */
    passkeyLoginStart: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/login/start', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Passkey Login Finish | POST /v1/auth/passkey/login/finish | src: src/routes/public/authUser.ts */
    passkeyLoginFinish: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/login/finish', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Pin Enroll | POST /v1/auth/pin/enroll | src: src/routes/public/authUser.ts */
    pinEnroll: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin/enroll', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Pin Update | POST /v1/auth/pin/update | src: src/routes/public/authUser.ts */
    pinUpdate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin/update', body),
    /** [LIVE_CORE] View: auth | Control: Authentication & Credentials — Pin Login | POST /v1/auth/pin-login | src: src/routes/public/authUser.ts */
    pinLogin: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin-login', body),
  };

  admin = {
    transactions: {
      /** [LIVE_CORE] View: transactions | Control: Transactions — List | GET /v1/admin/transactions | src: src/routes/public/adminOps.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/transactions', query),
      /** [LIVE_CORE] View: transactions | Control: Transactions — Summary | GET /v1/admin/transactions/summary | src: src/routes/public/adminOps.ts */
      summary: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/transactions/summary', query),
      /** [LIVE_CORE] View: transactions | Control: Transactions — Ledger | GET /v1/admin/transactions/:id/ledger | src: src/routes/public/adminOps.ts */
      ledger: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/admin/transactions/${id}/ledger`),
      /** [LIVE_CORE] View: transactions | Control: Hold / Reverse / Update Status (action: updateTransactionStatus) | POST /v1/admin/transactions/:id/lock | src: src/routes/public/adminOps.ts | Step-Up MFA | Idempotent */
      lock: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/lock`, body),
      /** [LIVE_CORE] View: transactions | Control: Transactions — Audit | POST /v1/admin/transactions/:id/audit | src: src/routes/public/adminOps.ts */
      audit: (id: string, body: TransactionAuditPayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/audit`, body),
      /** [LIVE_CORE] View: transactions | Control: Transactions — Approve | POST /v1/admin/transactions/:id/approve | src: src/routes/public/adminOps.ts */
      approve: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/approve`, body),
      /** [LIVE_CORE] View: transactions | Control: Transactions — Approve Audited | POST /v1/admin/transactions/approve-audited | src: src/routes/public/adminOps.ts */
      approveAudited: (body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>('/v1/admin/transactions/approve-audited', body),
      /** [LIVE_CORE] View: transactions | Control: Hold / Reverse / Update Status (action: updateTransactionStatus) | POST /v1/admin/transactions/:id/reverse | src: src/routes/public/adminOps.ts | Step-Up MFA | Idempotent */
      reverse: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/reverse`, body),
    },
    users: {
      /** [LIVE_CORE] View: users | Control: Users & Permissions — Search | GET /v1/admin/users/search | src: src/routes/public/adminOps.ts */
      search: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/users/search', query),
      /** [LIVE_CORE] View: users | Control: Users & Permissions — Incomplete Registrations | GET /v1/admin/users/incomplete-registrations | src: src/routes/public/adminOps.ts */
      incompleteRegistrations: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/users/incomplete-registrations', query),
      /** [LIVE_CORE] View: users | Control: Search / Register Managed User (action: registerManagedUser) | POST /v1/admin/users/register | src: src/routes/public/adminOps.ts */
      registerManaged: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/users/register', body),
      /** [LIVE_CORE] View: users | Control: Freeze / Restore User Status (action: updateUserStatus) | PATCH /v1/admin/users/:id/status | src: src/routes/public/adminOps.ts | Step-Up MFA */
      updateStatus: (id: string, body: { status: string; reason: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/status`, body),
      /** [LIVE_CORE] View: users | Control: Users & Permissions — Update Profile | PATCH /v1/admin/users/:id/profile | src: src/routes/public/adminOps.ts */
      updateProfile: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/profile`, body),
      /** [LIVE_CORE] View: users | Control: Users & Permissions — Permissions Preview | GET /v1/admin/permissions/preview | src: src/routes/public/adminOps.ts */
      permissionsPreview: (query: { role: string; status?: string }) => this.get<OrbiApiResult<unknown>>('/v1/admin/permissions/preview', query),
    },
    staff: {
      /** [LIVE_CORE] View: staff | Control: Staff Directory — List | GET /v1/admin/staff | src: src/routes/public/adminOps.ts */
      list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/staff'),
      /** [LIVE_CORE] View: staff | Control: Direct Staff Creation (action: createStaffMemberDirect) | POST /v1/admin/staff | src: src/routes/public/adminOps.ts | Step-Up MFA */
      create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/staff', body),
      /** [LIVE_CORE] View: staff | Control: Update Staff Member (action: updateStaffMember) | PATCH /v1/admin/staff/:id | src: src/routes/public/adminOps.ts | Step-Up MFA */
      update: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}`, body),
      /** [LIVE_CORE] View: staff | Control: Staff Directory — Reset Password | POST /v1/admin/staff/:id/reset-password | src: src/routes/public/adminOps.ts */
      resetPassword: (id: string, body: { password: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/reset-password`, body),
      /** [LIVE_CORE] View: staff | Control: Staff Directory — Activity | GET /v1/admin/staff/:id/activity | src: src/routes/public/adminOps.ts */
      activity: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/admin/staff/${id}/activity`),
    },
    kyc: {
      /** [LIVE_CORE] View: identity-cases | Control: KYC Review — Requests | GET /v1/admin/kyc/requests | src: src/routes/public/supportOps.ts */
      requests: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/kyc/requests', query),
      /** [LIVE_CORE] View: identity-cases | Control: KYC Review — Review | POST /v1/admin/kyc/review | src: src/routes/public/supportOps.ts */
      review: (body: { requestId: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kyc/review', body),
    },
    identityCases: {
      /** [LIVE_CORE] View: identity-cases | Control: Identity Cases — List | GET /v1/admin/identity/cases | src: src/routes/public/identityOperations.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/identity/cases', query),
      /** [LIVE_CORE] View: identity-cases | Control: Identity Cases Review (action: reviewIdentityCase) | POST /v1/admin/identity/cases/:caseId/decision | src: src/routes/public/identityOperations.ts | Idempotent */
      decide: (caseId: string, body: IdentityCaseDecisionPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>(
        `/v1/admin/identity/cases/${caseId}/decision`, body, { idempotencyKey },
      ),
    },
    wealth: {
      /** [LIVE_CORE] View: wealth | Control: Wealth Operations Overview | GET /v1/admin/wealth/operations | src: src/routes/public/adminOps.ts */
      operations: () => this.get<OrbiApiResult<unknown>>('/v1/admin/wealth/operations'),
    },
    documents: {
      /** [LIVE_CORE] View: documents | Control: KYC/KYB Documents — List | GET /v1/admin/documents | src: src/routes/public/supportOps.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/documents', query),
      /** [LIVE_CORE] View: documents | Control: Verify KYC/KYB Document (action: reviewDocument) | PATCH /v1/admin/documents/:id/verify | src: src/routes/public/supportOps.ts */
      verify: (id: string, body: { status: string; rejection_reason?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/documents/${id}/verify`, body),
    },
    devices: {
      /** [LIVE_CORE] View: users | Control: Trusted Devices — List | GET /v1/admin/devices | src: src/routes/public/supportOps.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/devices', query),
      /** [LIVE_CORE] View: users | Control: Trusted Devices — Update Status | PATCH /v1/admin/devices/:id/status | src: src/routes/public/supportOps.ts */
      updateStatus: (id: string, body: { is_trusted?: boolean; status?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/devices/${id}/status`, body),
    },
    serviceAccess: {
      /** [LIVE_CORE] View: service-actors | Control: Service Access Onboarding — Requests | GET /v1/admin/service-access/requests | src: src/routes/public/adminOps.ts */
      requests: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/service-access/requests', query),
      /** [LIVE_CORE] View: service-actors | Control: Service Actors Alias & Onboarding Review (action: reviewServiceAccessRequest) | POST /v1/admin/service-access/requests/:id/review | src: src/routes/public/adminOps.ts */
      review: (id: string, body: { decision: 'APPROVED' | 'REJECTED'; review_note?: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/service-access/requests/${id}/review`, body),
      /** [LIVE_CORE] View: service-actors | Control: Service Access Onboarding — Links | GET /v1/admin/service-links | src: src/routes/public/adminOps.ts */
      links: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/service-links', query),
      /** [LIVE_CORE] View: service-actors | Control: Service Access Onboarding — Commissions | GET /v1/admin/service-commissions | src: src/routes/public/adminOps.ts */
      commissions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/service-commissions', query),
    },
    b2b: {
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Risk Dashboard | GET /v1/admin/b2b/risk-dashboard | src: src/routes/public/adminOps.ts */
      riskDashboard: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/b2b/risk-dashboard', query),
      /** [LIVE_CORE] View: merchants | Control: Merchant Settlement Reports (B2B) | GET /v1/admin/b2b/merchant-settlement-reports | src: src/routes/public/adminOps.ts */
      merchantSettlementReports: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/merchant-settlement-reports', query),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Generate Merchant Settlement Report | POST /v1/admin/b2b/merchant-settlement-reports/generate | src: src/routes/public/adminOps.ts */
      generateMerchantSettlementReport: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/merchant-settlement-reports/generate', body),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Agent Float Controls | GET /v1/admin/b2b/agent-float-controls | src: src/routes/public/adminOps.ts */
      agentFloatControls: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/agent-float-controls', query),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Save Agent Float Control | POST /v1/admin/b2b/agent-float-controls | src: src/routes/public/adminOps.ts */
      saveAgentFloatControl: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/agent-float-controls', body),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Agent Float Dashboard | GET /v1/admin/b2b/agent-float-dashboard | src: src/routes/public/adminOps.ts */
      agentFloatDashboard: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/agent-float-dashboard', query),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Commission Disputes | GET /v1/admin/b2b/commission-disputes | src: src/routes/public/adminOps.ts */
      commissionDisputes: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/commission-disputes', query),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Open Commission Dispute | POST /v1/admin/b2b/commission-disputes | src: src/routes/public/adminOps.ts */
      openCommissionDispute: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/commission-disputes', body),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Resolve Commission Dispute | PATCH /v1/admin/b2b/commission-disputes/:id | src: src/routes/public/adminOps.ts */
      resolveCommissionDispute: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/b2b/commission-disputes/${id}`, body),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Organization Limits | GET /v1/admin/b2b/organization-limits | src: src/routes/public/adminOps.ts */
      organizationLimits: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/organization-limits', query),
      /** [LIVE_CORE] View: merchants/agents | Control: B2B Risk & Float — Save Organization Limit | POST /v1/admin/b2b/organization-limits | src: src/routes/public/adminOps.ts */
      saveOrganizationLimit: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/organization-limits', body),
    },
    audit: {
      /** [LIVE_CORE] View: logs | Control: Query Audit Trail | GET /v1/admin/audit-trail | src: src/routes/public/adminOps.ts */
      trail: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/audit-trail', query),
      /** [LIVE_CORE] View: logs/risk | Control: Audit & Geo Risk — Risk Alerts | GET /v1/admin/risk/alerts | src: src/routes/public/adminOps.ts */
      riskAlerts: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/risk/alerts', query),
      /** [LIVE_CORE] View: logs/risk | Control: Audit & Geo Risk — Geo Heatmap | GET /v1/admin/risk/geo-heatmap | src: src/routes/public/adminOps.ts */
      geoHeatmap: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/geo-heatmap', query),
      /** [LIVE_CORE] View: logs/risk | Control: Audit & Geo Risk — Live Geo | GET /v1/admin/risk/live-geo | src: src/routes/public/adminOps.ts */
      liveGeo: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/live-geo', query),
      /** [LIVE_CORE] View: logs/risk | Control: Audit & Geo Risk — Compliance Node Risk Density | GET /v1/admin/compliance/node-zones/risk-density | src: src/routes/public/adminOps.ts */
      complianceNodeRiskDensity: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/compliance/node-zones/risk-density', query),
    },
    risk: {
      /** [LIVE_CORE] View: risk | Control: Risk Alerts Config — Broker Notifications | GET /v1/admin/risk/broker-notifications | src: src/routes/public/adminOps.ts */
      brokerNotifications: () => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/broker-notifications'),
      /** [LIVE_CORE] View: risk | Control: Risk Alerts Config — Save Broker Notifications | POST /v1/admin/risk/broker-notifications | src: src/routes/public/adminOps.ts */
      saveBrokerNotifications: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/risk/broker-notifications', body),
    },
    operatorAlerts: {
      /** [LIVE_CORE] View: global | Control: Operator Alert Bell (List) | GET /v1/admin/operator-alerts | src: src/routes/public/operations.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/operator-alerts', query),
      /** [LIVE_CORE] View: global | Control: Operator Alert Bell (Mark Read) | PATCH /v1/admin/operator-alerts/:id/read | src: src/routes/public/operations.ts */
      markRead: (id: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-alerts/${id}/read`, {}),
      /** [LIVE_CORE] View: global | Control: Operator Alert Bell (Resolve) | PATCH /v1/admin/operator-alerts/:id/resolve | src: src/routes/public/operations.ts */
      resolve: (id: string, body: { reason?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-alerts/${id}/resolve`, body),
    },
    apiGatewaySecurity: {
      /** [LIVE_CORE] View: gateway | Control: API Gateway Security Locks — Locks | GET /v1/admin/api-gateway/security/locks | src: src/routes/public/operations.ts */
      locks: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/api-gateway/security/locks', query, { fallbackSafeRead: false }),
      /** [LIVE_CORE] View: gateway | Control: API Gateway Security Locks — Release Lock | POST /v1/admin/api-gateway/security/locks/:id/release | src: src/routes/public/operations.ts */
      releaseLock: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/api-gateway/security/locks/${id}/release`, body, { fallbackSafeRead: false }),
    },
    compliance: {
      /** [LIVE_CORE] View: risk | Control: Compliance Zones — Zones | GET /v1/admin/compliance/zones | src: src/routes/public/adminOps.ts */
      zones: (query?: Record<string, unknown>) => this.get<OrbiApiResult<any[]>>('/v1/admin/compliance/zones', query),
    },
    support: {
      /** [LIVE_CORE] View: support | Control: Support Tickets & Staff Messages — Tickets | GET /v1/admin/support-tickets | src: src/routes/public/adminOps.ts */
      tickets: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/support-tickets', query),
      /** [LIVE_CORE] View: support | Control: List / Create Support Case (action: createSupportCase) | POST /v1/admin/support-tickets | src: src/routes/public/adminOps.ts */
      createTicket: (body: SupportTicketCreatePayload) => this.post<OrbiApiResult<unknown>>('/v1/admin/support-tickets', body),
      /** [LIVE_CORE] View: support | Control: Update Case Status (action: updateSupportCaseStatus) | PATCH /v1/admin/support-tickets/:id | src: src/routes/public/adminOps.ts */
      updateTicket: (id: string, body: SupportTicketUpdatePayload) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/support-tickets/${id}`, body),
      /** [LIVE_CORE] View: support | Control: Support Tickets & Staff Messages — Staff Messages | GET /v1/admin/staff-messages | src: src/routes/public/adminOps.ts */
      staffMessages: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/staff-messages'),
      /** [LIVE_CORE] View: support | Control: Support Tickets & Staff Messages — Send Staff Message | POST /v1/admin/staff-messages | src: src/routes/public/adminOps.ts */
      sendStaffMessage: (body: { recipientId?: string; targetRole?: string; content: string; [key: string]: unknown }) => this.post<OrbiApiResult<unknown>>('/v1/admin/staff-messages', body),
      /** [LIVE_CORE] View: support | Control: Support Tickets & Staff Messages — Flag Staff Message | PATCH /v1/admin/staff-messages/:id/flag | src: src/routes/public/adminOps.ts */
      flagStaffMessage: (id: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/staff-messages/${id}/flag`, {}),
    },
    messaging: {
      /** [LIVE_CORE] View: messaging | Control: Messaging & Broadcasts — Templates | GET /v1/admin/messaging/templates | src: src/routes/public/adminOps.ts */
      templates: (query?: Record<string, unknown>) => this.getWithEmptyFallback<OrbiApiResult<unknown[]>>('/v1/admin/messaging/templates', query),
      /** [LIVE_CORE] View: messaging | Control: Messaging & Broadcasts — Preview Template | POST /v1/admin/messaging/templates/preview | src: src/routes/public/adminOps.ts */
      previewTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/templates/preview', body),
      /** [LIVE_CORE] View: messaging | Control: Messaging & Broadcasts — Preview Audience | POST /v1/admin/messaging/audience/preview | src: src/routes/public/adminOps.ts */
      previewAudience: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/audience/preview', body),
      /** [LIVE_CORE] View: messaging | Control: Messaging & Broadcasts — Send Template | POST /v1/admin/messaging/send-template | src: src/routes/public/adminOps.ts */
      sendTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/send-template', body),
      /** [LIVE_CORE] View: messaging | Control: Messaging & Broadcasts — Send System Sms | POST /v1/admin/messaging/send-system-sms | src: src/routes/public/adminOps.ts */
      sendSystemSms: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/send-system-sms', body),
    },
    reconciliation: {
      /** [LIVE_CORE] View: autopilot | Control: Reconciliation Engine — Run | POST /v1/admin/reconciliation/run | src: src/routes/public/operations.ts */
      run: (body: { reason: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/reconciliation/run', body),
      /** [LIVE_CORE] View: autopilot | Control: Reconciliation Engine — Reports | GET /v1/admin/reconciliation/reports | src: src/routes/public/operations.ts */
      reports: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/reconciliation/reports', query),
    },
    config: {
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Ledger | GET /v1/admin/config/ledger | src: src/routes/public/operations.ts */
      ledger: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/ledger'),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Save Ledger | POST /v1/admin/config/ledger | src: src/routes/public/operations.ts */
      saveLedger: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/ledger', body),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Commissions | GET /v1/admin/config/commissions | src: src/routes/public/operations.ts */
      commissions: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/commissions'),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Save Commissions | POST /v1/admin/config/commissions | src: src/routes/public/operations.ts */
      saveCommissions: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/commissions', body),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Fx Rates | GET /v1/admin/config/fx-rates | src: src/routes/public/operations.ts */
      fxRates: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/fx-rates'),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Save Fx Rates | POST /v1/admin/config/fx-rates | src: src/routes/public/operations.ts */
      saveFxRates: (body: Record<string, number>) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/fx-rates', body),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Bootstrap Preview | POST /api/admin/config/bootstrap | src: src/routes/admin/index.ts */
      bootstrapPreview: (body: Omit<AdminConfigBootstrapPayload, 'mode'>) => this.post<OrbiApiResult<unknown>>('/api/admin/config/bootstrap', { ...body, mode: 'preview' }),
      /** [LIVE_CORE] View: config-studio | Control: Platform Configuration — Bootstrap Commit | POST /api/admin/config/bootstrap | src: src/routes/admin/index.ts */
      bootstrapCommit: (body: Omit<AdminConfigBootstrapPayload, 'mode'>) => this.post<OrbiApiResult<unknown>>('/api/admin/config/bootstrap', { ...body, mode: 'commit' }),
    },
    providers: {
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Partners | GET /api/admin/partners | src: src/routes/admin/index.ts */
      partners: () => this.get<OrbiApiResult<unknown[]>>('/api/admin/partners'),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Create Partner | POST /api/admin/partners | src: src/routes/admin/index.ts */
      createPartner: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/partners', body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Update Partner | PUT /api/admin/partners/:id | src: src/routes/admin/index.ts */
      updatePartner: (id: string, body: unknown) => this.put<OrbiApiResult<unknown>>(`/api/admin/partners/${id}`, body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Delete Partner | DELETE /api/admin/partners/:id | src: src/routes/admin/index.ts */
      deletePartner: (id: string) => this.delete<OrbiApiResult<unknown>>(`/api/admin/partners/${id}`),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Routing Rules | GET /api/admin/provider-routing-rules | src: src/routes/admin/index.ts */
      routingRules: () => this.get<OrbiApiResult<unknown[]>>('/api/admin/provider-routing-rules'),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Create Routing Rule | POST /api/admin/provider-routing-rules | src: src/routes/admin/index.ts */
      createRoutingRule: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/provider-routing-rules', body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Update Routing Rule | PATCH /api/admin/provider-routing-rules/:id | src: src/routes/admin/index.ts */
      updateRoutingRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/provider-routing-rules/${id}`, body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Delete Routing Rule | DELETE /api/admin/provider-routing-rules/:id | src: src/routes/admin/index.ts */
      deleteRoutingRule: (id: string) => this.delete<OrbiApiResult<unknown>>(`/api/admin/provider-routing-rules/${id}`),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Platform Fees | GET /api/admin/platform-fees | src: src/routes/admin/index.ts */
      platformFees: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/platform-fees', query),
      /** [LIVE_CORE] View: fees | Control: Create Fee Rule (action: createFeeRule) | POST /api/admin/platform-fees | src: src/routes/admin/index.ts */
      createPlatformFee: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/platform-fees', body),
      /** [LIVE_CORE] View: fees | Control: Update Fee Rule (action: updateFeeRule) | PATCH /api/admin/platform-fees/:id | src: src/routes/admin/index.ts */
      updatePlatformFee: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/platform-fees/${id}`, body),
      /** [LIVE_CORE] View: treasury | Control: Institutional Bank Accounts | GET /api/admin/institutional-payment-accounts | src: src/routes/admin/index.ts */
      institutionalAccounts: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/institutional-payment-accounts', query),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Create Institutional Account | POST /api/admin/institutional-payment-accounts | src: src/routes/admin/index.ts */
      createInstitutionalAccount: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/institutional-payment-accounts', body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Update Institutional Account | PATCH /api/admin/institutional-payment-accounts/:id | src: src/routes/admin/index.ts */
      updateInstitutionalAccount: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/institutional-payment-accounts/${id}`, body),
      /** [LIVE_CORE] View: providers | Control: Partners, Routing & Fees — Discover Obp Payment Capabilities | GET /api/admin/payment-gateway/obp/payment-capabilities | src: src/routes/admin/index.ts */
      discoverObpPaymentCapabilities: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/api/admin/payment-gateway/obp/payment-capabilities', query),
    },
    kms: {
      /** [LIVE_CORE] View: ops-runbooks | Control: KMS Key Management — Health | GET /v1/admin/kms/health | src: src/routes/public/operations.ts */
      health: () => this.get<OrbiApiResult<unknown>>('/v1/admin/kms/health'),
      /** [LIVE_CORE] View: ops-runbooks | Control: KMS Key Management — Diagnose | POST /v1/admin/kms/diagnose | src: src/routes/public/operations.ts */
      diagnose: (body: { masterKey?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kms/diagnose', body),
      /** [LIVE_CORE] View: ops-runbooks | Control: KMS Key Management — Rewrap | POST /v1/admin/kms/rewrap | src: src/routes/public/operations.ts */
      rewrap: (body: { confirm: 'REWRAP_KEYS'; newMasterKey?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kms/rewrap', body),
    },
    // ── Live Orbi Core Admin Endpoints (src/routes/admin/index.ts) ────────────
    /** [LIVE_CORE] View: dashboard | Control: Executive Balances Card | GET /api/admin/balances | src: src/routes/admin/index.ts */
    balances: () => this.get<OrbiApiResult<unknown>>('/api/admin/balances'),
    /** [LIVE_CORE] View: global | Control: Admin — Fees | GET /api/admin/fees */
    fees: () => this.get<OrbiApiResult<unknown>>('/api/admin/fees'),
    /** [LIVE_CORE] View: dashboard | Control: Daily Movement Chart | GET /api/admin/metrics/daily-movements | src: src/routes/admin/index.ts */
    dailyMovements: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/api/admin/metrics/daily-movements', query),
    /** [LIVE_CORE] View: gateway | Control: Gateway Readiness & Orders | GET /api/admin/payment-gateway/readiness | src: src/routes/admin/index.ts */
    paymentGatewayReadiness: () => this.get<OrbiApiResult<unknown>>('/api/admin/payment-gateway/readiness'),
    financialApprovals: {
      /** [LIVE_CORE] View: approvals | Control: List Approvals Queue | GET /api/admin/financial-approvals | src: src/routes/admin/index.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/financial-approvals', query),
      /** [LIVE_CORE] View: approvals | Control: Request Dual-Control Action (action: requestDualControlAction) | POST /api/admin/financial-approvals | src: src/routes/admin/index.ts | Idempotent */
      create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/api/admin/financial-approvals', body, { idempotencyKey }),
      /** [LIVE_CORE] View: approvals | Control: Approve / Reject Request (action: resolveApproval) | POST /api/admin/financial-approvals/:id/approve | src: src/routes/admin/index.ts | Step-Up MFA | Idempotent */
      approve: (id: string, body: { reason?: string; notes?: string }, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/api/admin/financial-approvals/${id}/approve`, body, { idempotencyKey }),
      /** [LIVE_CORE] View: approvals | Control: Approve / Reject Request (action: resolveApproval) | POST /api/admin/financial-approvals/:id/reject | src: src/routes/admin/index.ts | Step-Up MFA | Idempotent */
      reject: (id: string, body: { reason: string }, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/api/admin/financial-approvals/${id}/reject`, body, { idempotencyKey }),
    },
    operationalAccounts: {
      /** [LIVE_CORE] View: treasury | Control: List Operational Accounts | GET /api/admin/platform-operational-accounts | src: src/routes/admin/index.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/platform-operational-accounts', query),
      /** [LIVE_CORE] View: treasury | Control: Operational & Safeguarding Accounts — Create | POST /api/admin/platform-operational-accounts | src: src/routes/admin/index.ts */
      create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/platform-operational-accounts', body),
      /** [LIVE_CORE] View: treasury | Control: Operational & Safeguarding Accounts — Update | PATCH /api/admin/platform-operational-accounts/:id | src: src/routes/admin/index.ts */
      update: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/platform-operational-accounts/${id}`, body),
      /** [LIVE_CORE] View: treasury | Control: Operational & Safeguarding Accounts — Ledger | GET /api/admin/platform-operational-accounts/:id/ledger | src: src/routes/admin/index.ts */
      ledger: (id: string, query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>(`/api/admin/platform-operational-accounts/${id}/ledger`, query),
      /** [LIVE_CORE] View: treasury | Control: Record Account Movement (Fund/Payout/Refund) (action: recordAccountMovement) | POST /api/admin/platform-operational-accounts/:id/fund | src: src/routes/admin/index.ts | Step-Up MFA | Idempotent */
      fund: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/api/admin/platform-operational-accounts/${id}/fund`, body, { idempotencyKey }),
      /** [LIVE_CORE] View: treasury | Control: Record Account Movement (Fund/Payout/Refund) (action: recordAccountMovement) | POST /api/admin/platform-operational-accounts/:id/payout | src: src/routes/admin/index.ts | Step-Up MFA | Idempotent */
      payout: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/api/admin/platform-operational-accounts/${id}/payout`, body, { idempotencyKey }),
      /** [LIVE_CORE] View: treasury | Control: Record Account Movement (Fund/Payout/Refund) (action: recordAccountMovement) | POST /api/admin/platform-operational-accounts/:id/refund | src: src/routes/admin/index.ts | Step-Up MFA | Idempotent */
      refund: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/api/admin/platform-operational-accounts/${id}/refund`, body, { idempotencyKey }),
    },
    // ── Live Orbi Core Admin Ops (src/routes/public/adminOps.ts) ──────────────
    financialExceptions: {
      /** [LIVE_CORE] View: approvals | Control: Financial Exceptions Queue | GET /v1/admin/financial-exceptions | src: src/routes/public/adminOps.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/financial-exceptions', query),
      /** [LIVE_CORE] View: approvals | Control: Financial Exceptions Queue — Assign | POST /v1/admin/financial-exceptions/:id/assign | src: src/routes/public/adminOps.ts */
      assign: (id: string, body: { assigneeId: string; reason?: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/financial-exceptions/${id}/assign`, body),
      /** [LIVE_CORE] View: approvals | Control: Financial Exceptions Queue — Request Resolution | POST /v1/admin/financial-exceptions/:id/resolution-requests | src: src/routes/public/adminOps.ts */
      requestResolution: (id: string, body: unknown) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/financial-exceptions/${id}/resolution-requests`, body),
      /** [LIVE_CORE] View: approvals | Control: Financial Exceptions Queue — Respond Resolution | POST /v1/admin/financial-exception-resolutions/:id/respond | src: src/routes/public/adminOps.ts */
      respondResolution: (id: string, body: { decision: 'APPROVE' | 'REJECT'; reason: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/financial-exception-resolutions/${id}/respond`, body),
    },
    auditExports: {
      /** [LIVE_CORE] View: audit-exports | Control: Regulatory Audit Exports — List | GET /v1/admin/audit-exports | src: src/routes/public/adminOps.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/audit-exports', query),
      /** [LIVE_CORE] View: audit-exports | Control: Create / Respond / Download Export (action: createAuditExport) | POST /v1/admin/audit-exports | src: src/routes/public/adminOps.ts | Step-Up MFA | Idempotent */
      create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/audit-exports', body, { idempotencyKey }),
      /** [LIVE_CORE] View: audit-exports | Control: Regulatory Audit Exports — Respond | POST /v1/admin/audit-exports/:id/respond | src: src/routes/public/adminOps.ts */
      respond: (id: string, body: { decision: 'APPROVE' | 'REJECT'; reason?: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/audit-exports/${id}/respond`, body),
      /** [LIVE_CORE] View: audit-exports | Control: Regulatory Audit Exports — Download | POST /v1/admin/audit-export-packages/:id/download | src: src/routes/public/adminOps.ts */
      download: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/audit-export-packages/${id}/download`, body || {}),
    },
    // ── Live Orbi Core FX Desk, Escrow, Enterprise & Ops Console ──────────────
    fxDesk: {
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Corridors | GET /v1/admin/config/fx/corridors | src: src/routes/public/operations.ts */
      corridors: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/config/fx/corridors'),
      /** [LIVE_CORE] View: fx-desk | Control: FX Rates & Corridors (action: updateFxCorridor) | PUT /v1/admin/config/fx/corridors | src: src/routes/public/operations.ts */
      saveCorridors: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/admin/config/fx/corridors', body),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Margins | GET /v1/admin/config/fx/margins | src: src/routes/public/operations.ts */
      margins: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/config/fx/margins'),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Save Margins | PUT /v1/admin/config/fx/margins | src: src/routes/public/operations.ts */
      saveMargins: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/admin/config/fx/margins', body),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Exposure | GET /v1/admin/config/fx/exposure | src: src/routes/public/operations.ts */
      exposure: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/fx/exposure'),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Save Exposure Limits | PUT /v1/admin/config/fx/exposure-limits | src: src/routes/public/operations.ts */
      saveExposureLimits: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/admin/config/fx/exposure-limits', body),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Providers Health | GET /v1/admin/config/fx/providers/health | src: src/routes/public/operations.ts */
      providersHealth: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/fx/providers/health'),
      /** [LIVE_CORE] View: fx-desk | Control: FX Desk & Exposure — Reconciliation | GET /v1/admin/config/fx/reconciliation | src: src/routes/public/operations.ts */
      reconciliation: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/config/fx/reconciliation', query),
    },
    escrow: {
      /** [LIVE_CORE] View: escrow | Control: Escrow Contracts — List | GET /v1/escrow | src: src/routes/public/operations.ts */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/escrow', query),
      /** [LIVE_CORE] View: escrow | Control: Escrow Contracts — Get | GET /v1/escrow/:id | src: src/routes/public/operations.ts */
      get: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/escrow/${id}`),
      /** [LIVE_CORE] View: escrow | Control: Create Escrow (action: createEscrow) | POST /v1/escrow/create | src: src/routes/public/operations.ts | Idempotent */
      create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/escrow/create', body, { idempotencyKey }),
      /** [LIVE_CORE] View: escrow | Control: Transition Escrow (Accept/Release/Refund/Dispute) (action: transitionEscrow) | POST /v1/escrow/accept | src: src/routes/public/operations.ts | Step-Up MFA | Idempotent */
      accept: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/escrow/accept', body),
      /** [LIVE_CORE] View: escrow | Control: Transition Escrow (Accept/Release/Refund/Dispute) (action: transitionEscrow) | POST /v1/escrow/release | src: src/routes/public/operations.ts | Step-Up MFA | Idempotent */
      release: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/escrow/release', body, { idempotencyKey }),
      /** [LIVE_CORE] View: escrow | Control: Transition Escrow (Accept/Release/Refund/Dispute) (action: transitionEscrow) | POST /v1/escrow/refund | src: src/routes/public/operations.ts | Step-Up MFA | Idempotent */
      refund: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/escrow/refund', body, { idempotencyKey }),
      /** [LIVE_CORE] View: escrow | Control: Transition Escrow (Accept/Release/Refund/Dispute) (action: transitionEscrow) | POST /v1/escrow/dispute | src: src/routes/public/operations.ts | Step-Up MFA | Idempotent */
      dispute: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/escrow/dispute', body),
    },
    enterprise: {
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Organizations | GET /v1/enterprise/organizations | src: src/routes/public/operations.ts */
      organizations: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/enterprise/organizations', query),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Get Organization | GET /v1/enterprise/organizations/:id | src: src/routes/public/operations.ts */
      getOrganization: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}`),
      /** [LIVE_CORE] View: enterprise | Control: Register Organization (action: registerOrganization) | POST /v1/enterprise/organizations | src: src/routes/public/operations.ts */
      createOrganization: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/organizations', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Save Roles | POST /v1/enterprise/organizations/:id/roles | src: src/routes/public/operations.ts */
      saveRoles: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/roles`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Request Member Change | POST /v1/enterprise/organizations/:id/member-changes | src: src/routes/public/operations.ts */
      requestMemberChange: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/member-changes`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Member Change | POST /v1/enterprise/member-changes/:id/respond | src: src/routes/public/operations.ts */
      respondMemberChange: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/member-changes/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Request Admin Change | POST /v1/enterprise/organizations/:id/admin-change-requests | src: src/routes/public/operations.ts */
      requestAdminChange: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/admin-change-requests`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Admin Change | POST /v1/enterprise/admin-change-requests/:id/respond | src: src/routes/public/operations.ts */
      respondAdminChange: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/admin-change-requests/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Add Recovery Contact | POST /v1/enterprise/organizations/:id/recovery-contacts | src: src/routes/public/operations.ts */
      addRecoveryContact: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/recovery-contacts`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Recovery Contact | POST /v1/enterprise/organization-recovery-contacts/:id/respond | src: src/routes/public/operations.ts */
      respondRecoveryContact: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organization-recovery-contacts/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Revoke Recovery Contact | POST /v1/enterprise/organization-recovery-contacts/:id/revoke | src: src/routes/public/operations.ts */
      revokeRecoveryContact: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organization-recovery-contacts/${id}/revoke`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Open Recovery Case | POST /v1/enterprise/organizations/:id/recovery-cases | src: src/routes/public/operations.ts */
      openRecoveryCase: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/recovery-cases`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Recovery Case | POST /v1/enterprise/organization-recovery-cases/:id/respond | src: src/routes/public/operations.ts */
      respondRecoveryCase: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organization-recovery-cases/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Open Reactivation Case | POST /v1/enterprise/organizations/:id/reactivation-cases | src: src/routes/public/operations.ts */
      openReactivationCase: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/reactivation-cases`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Reactivation Case | POST /v1/enterprise/organization-reactivation-cases/:id/respond | src: src/routes/public/operations.ts */
      respondReactivationCase: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organization-reactivation-cases/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Statements | GET /v1/enterprise/organizations/:id/statements | src: src/routes/public/operations.ts */
      statements: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/enterprise/organizations/${id}/statements`),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Generate Statement | POST /v1/enterprise/organizations/:id/statements | src: src/routes/public/operations.ts */
      generateStatement: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/organizations/${id}/statements`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Get Statement | GET /v1/enterprise/organization-statements/:statementId | src: src/routes/public/operations.ts */
      getStatement: (statementId: string) => this.get<OrbiApiResult<unknown>>(`/v1/enterprise/organization-statements/${statementId}`),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Treasury Policy | GET /v1/enterprise/treasury/policy | src: src/routes/public/operations.ts */
      treasuryPolicy: () => this.get<OrbiApiResult<unknown>>('/v1/enterprise/treasury/policy'),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Save Treasury Policy | PUT /v1/enterprise/treasury/policy | src: src/routes/public/operations.ts */
      saveTreasuryPolicy: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/enterprise/treasury/policy', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Treasury Approvals | GET /v1/enterprise/treasury/approvals | src: src/routes/public/operations.ts */
      treasuryApprovals: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/enterprise/treasury/approvals', query),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Request Approver Change | POST /v1/enterprise/treasury/approver-changes | src: src/routes/public/operations.ts */
      requestApproverChange: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/treasury/approver-changes', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Approver Change | POST /v1/enterprise/treasury/approver-changes/:id/respond | src: src/routes/public/operations.ts */
      respondApproverChange: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/treasury/approver-changes/${id}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Configure Autosweep | POST /v1/enterprise/treasury/autosweep | src: src/routes/public/operations.ts */
      configureAutosweep: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/treasury/autosweep', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Respond Autosweep | POST /v1/enterprise/treasury/autosweep-requests/:requestId/respond | src: src/routes/public/operations.ts */
      respondAutosweep: (requestId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/enterprise/treasury/autosweep-requests/${requestId}/respond`, body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Request Withdraw | POST /v1/enterprise/treasury/withdraw/request | src: src/routes/public/operations.ts */
      requestWithdraw: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/treasury/withdraw/request', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Approve Withdraw | POST /v1/enterprise/treasury/withdraw/approve | src: src/routes/public/operations.ts */
      approveWithdraw: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/treasury/withdraw/approve', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Budget Alerts | GET /v1/enterprise/budgets/alerts | src: src/routes/public/operations.ts */
      budgetAlerts: () => this.get<OrbiApiResult<unknown[]>>('/v1/enterprise/budgets/alerts'),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Invite User | POST /v1/enterprise/users/invite | src: src/routes/public/operations.ts */
      inviteUser: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/users/invite', body),
      /** [LIVE_CORE] View: enterprise | Control: Enterprise Organizations & Treasury — Link User | POST /v1/enterprise/users/link | src: src/routes/public/operations.ts */
      linkUser: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/enterprise/users/link', body),
    },
    opsConsole: {
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Overview | GET /api/admin/ops/overview | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      overview: () => this.get<OrbiApiResult<unknown>>('/api/admin/ops/overview', undefined, { monitor: true, fallbackSafeRead: false }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Deployment Plan | GET /api/admin/ops/deployment-plan | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      deploymentPlan: () => this.get<OrbiApiResult<unknown>>('/api/admin/ops/deployment-plan', undefined, { monitor: true, fallbackSafeRead: false }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Backup Plan | GET /api/admin/ops/backup-plan | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      backupPlan: () => this.get<OrbiApiResult<unknown>>('/api/admin/ops/backup-plan', undefined, { monitor: true, fallbackSafeRead: false }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Restore Drill Plan | GET /api/admin/ops/restore-drill-plan | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      restoreDrillPlan: () => this.get<OrbiApiResult<unknown>>('/api/admin/ops/restore-drill-plan', undefined, { monitor: true, fallbackSafeRead: false }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Actions | GET /api/admin/ops/actions | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      actions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/ops/actions', query, { monitor: true, fallbackSafeRead: false }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Create Ops Runbook Action (action: createOpsRunbook) | POST /api/admin/ops/actions | src: src/routes/public/opsConsole.ts | Step-Up MFA | BFF monitor key only */
      createAction: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/ops/actions', body, { monitor: true }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Approve Action | POST /api/admin/ops/actions/:id/approve | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      approveAction: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/api/admin/ops/actions/${id}/approve`, body, { monitor: true }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Cancel Action | POST /api/admin/ops/actions/:id/cancel | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      cancelAction: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/api/admin/ops/actions/${id}/cancel`, body, { monitor: true }),
      /** [LIVE_CORE] View: ops-runbooks | Control: Ops Runbooks & DR Console — Execute Action | POST /api/admin/ops/actions/:id/execute | src: src/routes/public/opsConsole.ts | BFF monitor key only */
      executeAction: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/api/admin/ops/actions/${id}/execute`, body, { monitor: true }),
    },
    system: {
      /** [LIVE_CORE] View: devops | Control: System Bootstrap | GET /v1/sys/bootstrap | src: src/routes/public/operations.ts */
      bootstrap: () => this.get<OrbiApiResult<unknown>>('/v1/sys/bootstrap'),
      /** [LIVE_CORE] View: devops | Control: System Runtime Metrics | GET /v1/sys/metrics | src: src/routes/public/operations.ts */
      metrics: () => this.get<OrbiApiResult<unknown>>('/v1/sys/metrics'),
      /** [LIVE_CORE] View: devops | Control: Transaction Secure Sign | POST /v1/transactions/secure-sign | src: src/routes/public/operations.ts | Step-Up MFA */
      secureSign: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/transactions/secure-sign', body),
    },
    // ── Proposed Backend Core Contracts (see docs/FRONTEND_SDK.md) ────────────
    financialControls: {
      /** [PROPOSED_CORE] View: financial-controls | Control: Read Global Emergency Lock | GET /v1/admin/controls/global-lock */
      getGlobalLock: () => this.get<OrbiApiResult<unknown>>('/v1/admin/controls/global-lock'),
      /** [PROPOSED_CORE] View: financial-controls | Control: Trigger Global Emergency Lock (action: triggerGlobalEmergencyLock) | POST /v1/admin/controls/global-lock/trigger | Step-Up MFA | Idempotent */
      triggerGlobalLock: (body: { reason: string; affectedScopes: string[]; incidentRef?: string }, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/controls/global-lock/trigger', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: financial-controls | Control: Unlock Global Emergency Lock (action: unlockGlobalEmergencyLock) | POST /v1/admin/controls/global-lock/unlock | Step-Up MFA | Idempotent */
      unlockGlobalLock: (body: { reason: string; incidentRef?: string }, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/controls/global-lock/unlock', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: financial-controls | Control: List Rail Circuit Breakers | GET /v1/admin/controls/circuit-breakers */
      listRailCircuitBreakers: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/controls/circuit-breakers'),
      /** [PROPOSED_CORE] View: financial-controls | Control: Update Rail Circuit Breaker (action: updateRailCircuitBreaker) | PATCH /v1/admin/controls/circuit-breakers/:id | Step-Up MFA */
      updateRailCircuitBreaker: (id: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/controls/circuit-breakers/${id}`, body),
      /** [PROPOSED_CORE] View: financial-controls | Control: List Velocity Limits | GET /v1/admin/controls/velocity-limits */
      listVelocityLimits: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/controls/velocity-limits'),
      /** [PROPOSED_CORE] View: financial-controls | Control: Update Velocity Limit (action: updateVelocityLimitRule) | PATCH /v1/admin/controls/velocity-limits/:id | Step-Up MFA */
      updateVelocityLimit: (id: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/controls/velocity-limits/${id}`, body),
      /** [PROPOSED_CORE] View: financial-controls | Control: List Reserve Policies | GET /v1/admin/controls/reserve-policies */
      listReservePolicies: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/controls/reserve-policies'),
      /** [PROPOSED_CORE] View: financial-controls | Control: Update Reserve Policy (action: updateReservePolicy) | PATCH /v1/admin/controls/reserve-policies/:id | Step-Up MFA */
      updateReservePolicy: (id: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/controls/reserve-policies/${id}`, body),
      /** [PROPOSED_CORE] View: financial-controls | Control: Redemption Stress Test Chart | GET /v1/admin/controls/stress-test */
      getStressTest: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/controls/stress-test', query),
      /** [PROPOSED_CORE] View: financial-controls | Control: Control Enforcement Events Tab | GET /v1/admin/controls/events */
      listControlEvents: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/controls/events', query),
    },
    complianceWorkflows: {
      sarCases: {
        /** [PROPOSED_CORE] View: risk | Control: SAR / Sanctions / GDPR Workflows — List | GET /v1/admin/compliance/sar-cases */
        list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/compliance/sar-cases', query),
        /** [PROPOSED_CORE] View: risk | Control: SAR/STR — Create Case (action: createSarCase) | POST /v1/admin/compliance/sar-cases | Idempotent */
        create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/compliance/sar-cases', body, { idempotencyKey }),
        /** [PROPOSED_CORE] View: risk | Control: SAR/STR — Transition / File / Dismiss (action: transitionSarCase) | POST /v1/admin/compliance/sar-cases/:id/transition | Step-Up MFA | Idempotent */
        transition: (id: string, body: { nextStatus: string; note?: string; filingRef?: string }, idempotencyKey?: string) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/compliance/sar-cases/${id}/transition`, body, { idempotencyKey }),
      },
      sanctions: {
        /** [PROPOSED_CORE] View: risk | Control: SAR / Sanctions / GDPR Workflows — List | GET /v1/admin/compliance/sanctions */
        list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/compliance/sanctions', query),
        /** [PROPOSED_CORE] View: risk | Control: Sanctions — Run Screening (action: runSanctionsScreening) | POST /v1/admin/compliance/sanctions/screen */
        runScreen: (body: { subjectId: string; subjectName: string; lists?: string[] }) =>
          this.post<OrbiApiResult<unknown>>('/v1/admin/compliance/sanctions/screen', body),
        /** [PROPOSED_CORE] View: risk | Control: Sanctions — Dispose Match (action: disposeSanctionsMatch) | POST /v1/admin/compliance/sanctions/:id/review */
        review: (id: string, body: { disposition: string; reviewNote: string; linkSarId?: string }) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/compliance/sanctions/${id}/review`, body),
      },
      gdpr: {
        /** [PROPOSED_CORE] View: risk | Control: SAR / Sanctions / GDPR Workflows — List | GET /v1/admin/compliance/gdpr-requests */
        list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/compliance/gdpr-requests', query),
        /** [PROPOSED_CORE] View: risk | Control: GDPR — Create Request (action: createGdprRequest) | POST /v1/admin/compliance/gdpr-requests */
        create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/compliance/gdpr-requests', body),
        /** [PROPOSED_CORE] View: risk | Control: GDPR — Resolve Request (action: resolveGdprRequest) | POST /v1/admin/compliance/gdpr-requests/:id/transition | Step-Up MFA */
        transition: (id: string, body: { nextStatus: string; note: string }) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/compliance/gdpr-requests/${id}/transition`, body),
      },
    },
    accounting: {
      chartOfAccounts: {
        /** [PROPOSED_CORE] View: accounting | Control: List Chart of Accounts | GET /v1/admin/accounting/accounts */
        list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/accounts'),
        /** [PROPOSED_CORE] View: accounting | Control: Add GL Account (action: addGlAccount) | POST /v1/admin/accounting/accounts */
        create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/accounts', body),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Update | PATCH /v1/admin/accounting/accounts/:code */
        update: (code: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/accounting/accounts/${code}`, body),
      },
      journals: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List | GET /v1/admin/accounting/journals */
        list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/journals', query),
        /** [PROPOSED_CORE] View: accounting | Control: Post Journal Entry (action: postJournalEntry) | POST /v1/admin/accounting/journals | Step-Up MFA | Idempotent */
        create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/journals', body, { idempotencyKey }),
        /** [PROPOSED_CORE] View: accounting | Control: Reverse Journal Entry (action: reverseJournalEntry) | POST /v1/admin/accounting/journals/:id/reverse | Step-Up MFA | Idempotent */
        reverse: (id: string, body: { reason: string }, idempotencyKey?: string) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/journals/${id}/reverse`, body, { idempotencyKey }),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Trial Balance | GET /v1/admin/accounting/trial-balance */
        trialBalance: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/trial-balance', query),
      },
      statements: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Balance Sheet | GET /v1/admin/accounting/statements/balance-sheet */
        balanceSheet: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/statements/balance-sheet', query),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Income Statement | GET /v1/admin/accounting/statements/income-statement */
        incomeStatement: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/statements/income-statement', query),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Cash Flow | GET /v1/admin/accounting/statements/cash-flow */
        cashFlow: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/statements/cash-flow', query),
      },
      ap: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List Bills | GET /v1/admin/accounting/ap/bills */
        listBills: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/ap/bills', query),
        /** [PROPOSED_CORE] View: accounting | Control: AP — Record Vendor Bill (action: recordVendorBill) | POST /v1/admin/accounting/ap/bills */
        createBill: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/ap/bills', body),
        /** [PROPOSED_CORE] View: accounting | Control: AP — Approve Vendor Bill (action: approveVendorBill) | POST /v1/admin/accounting/ap/bills/:id/approve */
        approveBill: (id: string, body: { reason?: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/ap/bills/${id}/approve`, body),
        /** [PROPOSED_CORE] View: accounting | Control: AP — Pay Vendor Bill (action: payVendorBill) | POST /v1/admin/accounting/ap/bills/:id/pay | Step-Up MFA | Idempotent */
        payBill: (id: string, body: unknown, idempotencyKey?: string) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/ap/bills/${id}/pay`, body, { idempotencyKey }),
      },
      ar: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List Invoices | GET /v1/admin/accounting/ar/invoices */
        listInvoices: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/ar/invoices', query),
        /** [PROPOSED_CORE] View: accounting | Control: AR — Create Invoice (action: createCustomerInvoice) | POST /v1/admin/accounting/ar/invoices */
        createInvoice: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/ar/invoices', body),
        /** [PROPOSED_CORE] View: accounting | Control: AR — Record Payment Receipt (action: recordInvoicePayment) | POST /v1/admin/accounting/ar/invoices/:id/receipts | Idempotent */
        recordReceipt: (id: string, body: unknown, idempotencyKey?: string) =>
          this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/ar/invoices/${id}/receipts`, body, { idempotencyKey }),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Void Invoice | POST /v1/admin/accounting/ar/invoices/:id/void */
        voidInvoice: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/ar/invoices/${id}/void`, body),
      },
      reconciliation: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List Statement Lines | GET /v1/admin/accounting/reconciliation/statements */
        listStatementLines: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/reconciliation/statements', query),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Import Statements | POST /v1/admin/accounting/reconciliation/statements/import */
        importStatements: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/reconciliation/statements/import', body),
        /** [PROPOSED_CORE] View: reconciliation | Control: Recon — Auto-Match Lines (action: autoMatchBankLines) | POST /v1/admin/accounting/reconciliation/auto-match */
        autoMatch: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/reconciliation/auto-match', body),
        /** [PROPOSED_CORE] View: reconciliation | Control: Recon — Match Statement Line (action: matchBankStatementLine) | POST /v1/admin/accounting/reconciliation/statements/:id/match */
        manualMatch: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/reconciliation/statements/${id}/match`, body),
        /** [PROPOSED_CORE] View: reconciliation | Control: Recon — Complete Sign-Off (action: completeAccountReconciliation) | POST /v1/admin/accounting/reconciliation/sign-off | Step-Up MFA */
        signOff: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/reconciliation/sign-off', body),
      },
      fixedAssets: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List | GET /v1/admin/accounting/fixed-assets */
        list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/fixed-assets'),
        /** [PROPOSED_CORE] View: accounting | Control: Assets — Register Fixed Asset (action: registerFixedAsset) | POST /v1/admin/accounting/fixed-assets */
        create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/fixed-assets', body),
        /** [PROPOSED_CORE] View: accounting | Control: Assets — Run Depreciation (action: runMonthlyDepreciation) | POST /v1/admin/accounting/fixed-assets/depreciate | Idempotent */
        runDepreciation: (body: { period: string }, idempotencyKey?: string) =>
          this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/fixed-assets/depreciate', body, { idempotencyKey }),
        /** [PROPOSED_CORE] View: accounting | Control: Assets — Dispose Fixed Asset (action: disposeFixedAsset) | POST /v1/admin/accounting/fixed-assets/:id/dispose | Step-Up MFA */
        dispose: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/fixed-assets/${id}/dispose`, body),
      },
      budgets: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List | GET /v1/admin/accounting/budgets */
        list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/budgets', query),
        /** [PROPOSED_CORE] View: accounting | Control: Budgets — Save Line (action: saveBudgetLine) | PUT /v1/admin/accounting/budgets */
        upsert: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/admin/accounting/budgets', body),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Variance | GET /v1/admin/accounting/budgets/variance */
        variance: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/budgets/variance', query),
      },
      tax: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List Rates | GET /v1/admin/accounting/tax/rates */
        listRates: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/tax/rates'),
        /** [PROPOSED_CORE] View: accounting | Control: Tax — Save Rate Config (action: saveTaxRateConfig) | PUT /v1/admin/accounting/tax/rates */
        upsertRate: (body: unknown) => this.put<OrbiApiResult<unknown>>('/v1/admin/accounting/tax/rates', body),
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — Summary | GET /v1/admin/accounting/tax/summary */
        summary: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/accounting/tax/summary', query),
      },
      fiscalPeriods: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List | GET /v1/admin/accounting/fiscal-periods */
        list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/fiscal-periods'),
        /** [PROPOSED_CORE] View: accounting | Control: Periods — Toggle Checklist Item (action: toggleFiscalChecklistItem) | PATCH /v1/admin/accounting/fiscal-periods/:id/checklist */
        updateChecklist: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/accounting/fiscal-periods/${id}/checklist`, body),
        /** [PROPOSED_CORE] View: accounting | Control: Periods — Close / Reopen Period (action: updateFiscalPeriodStatus) | POST /v1/admin/accounting/fiscal-periods/:id/close | Step-Up MFA */
        close: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/fiscal-periods/${id}/close`, body),
        /** [PROPOSED_CORE] View: accounting | Control: Periods — Close / Reopen Period (action: updateFiscalPeriodStatus) | POST /v1/admin/accounting/fiscal-periods/:id/reopen | Step-Up MFA */
        reopen: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/fiscal-periods/${id}/reopen`, body),
      },
      recurringJournals: {
        /** [PROPOSED_CORE] View: accounting | Control: General Ledger & Accounting — List | GET /v1/admin/accounting/recurring-journals */
        list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/accounting/recurring-journals'),
        /** [PROPOSED_CORE] View: accounting | Control: Recurring — Save Template (action: saveRecurringJournal) | POST /v1/admin/accounting/recurring-journals */
        create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/recurring-journals', body),
        /** [PROPOSED_CORE] View: accounting | Control: Recurring — Toggle Active (action: toggleRecurringJournalStatus) | PATCH /v1/admin/accounting/recurring-journals/:id */
        toggle: (id: string, body: { active: boolean }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/accounting/recurring-journals/${id}`, body),
        /** [PROPOSED_CORE] View: accounting | Control: Recurring — Run Now (action: runRecurringJournalNow) | POST /v1/admin/accounting/recurring-journals/:id/run | Idempotent */
        runNow: (id: string, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/recurring-journals/${id}/run`, {}, { idempotencyKey }),
      },
    },
    analytics: {
      /** [PROPOSED_CORE] View: analytics | Control: Analytics Overview KPIs | GET /v1/admin/analytics/overview */
      overview: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/analytics/overview', query),
      /** [PROPOSED_CORE] View: analytics | Control: P&L & Margin Chart | GET /v1/admin/analytics/pnl-series */
      pnlSeries: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/analytics/pnl-series', query),
      /** [PROPOSED_CORE] View: analytics | Control: Unit Economics Tab | GET /v1/admin/analytics/unit-economics */
      unitEconomics: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/analytics/unit-economics', query),
      /** [PROPOSED_CORE] View: analytics | Control: Revenue Attribution Mix | GET /v1/admin/analytics/revenue-attribution */
      revenueAttribution: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/analytics/revenue-attribution', query),
      /** [PROPOSED_CORE] View: analytics | Control: Stress Testing Tab | GET /v1/admin/analytics/stress-test */
      stressTest: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/analytics/stress-test', query),
      /** [PROPOSED_CORE] View: analytics | Control: Health Ratios Tab | GET /v1/admin/analytics/ratios */
      ratios: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/analytics/ratios'),
    },
    platformWealth: {
      /** [PROPOSED_CORE] View: platform-wealth | Control: Wealth Summary Card | GET /v1/admin/platform-wealth/summary */
      summary: () => this.get<OrbiApiResult<unknown>>('/v1/admin/platform-wealth/summary'),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Revenue Sources List | GET /v1/admin/platform-wealth/revenue-entries */
      revenueEntries: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/platform-wealth/revenue-entries', query),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Record Revenue Entry (action: recordPlatformWealthEntry) | POST /v1/admin/platform-wealth/revenue-entries | Idempotent */
      recordEntry: (body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/platform-wealth/revenue-entries', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Sweep Profit to Reserves (action: sweepProfitToReserves) | POST /v1/admin/platform-wealth/sweep-to-reserves | Step-Up MFA | Idempotent */
      sweepProfitToReserves: (body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/platform-wealth/sweep-to-reserves', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Pass-Through Obligations List | GET /v1/admin/platform-wealth/obligations */
      obligations: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/platform-wealth/obligations', query),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Record Pass-Through Collection (action: recordPassThroughCollection) | POST /v1/admin/platform-wealth/obligations/collect | Idempotent */
      recordPassThroughCollection: (body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/platform-wealth/obligations/collect', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: platform-wealth | Control: Remit Pass-Through Obligation (action: remitPassThroughObligation) | POST /v1/admin/platform-wealth/obligations/:id/settle | Step-Up MFA | Idempotent */
      settleObligation: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/platform-wealth/obligations/${id}/settle`, body, { idempotencyKey }),
    },
    portalConfig: {
      /** [PROPOSED_CORE] View: config-studio/global | Control: Portal Announcements & Profile — List Announcements | GET /v1/admin/portal/announcements */
      listAnnouncements: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/portal/announcements'),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Save (action: announcement.create) | POST /v1/admin/portal/announcements */
      saveAnnouncement: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/portal/announcements', body),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Update (action: announcement.update) | PATCH /v1/admin/portal/announcements/:id */
      updateAnnouncement: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/portal/announcements/${id}`, body),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Toggle Status (action: announcement.toggleStatus) | PATCH /v1/admin/portal/announcements/:id/status */
      toggleAnnouncementStatus: (id: string, body: { status: 'ACTIVE' | 'PAUSED' }) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/portal/announcements/${id}/status`, body),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Delete (action: announcement.remove) | DELETE /v1/admin/portal/announcements/:id */
      deleteAnnouncement: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/admin/portal/announcements/${id}`),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Reorder (action: announcement.move) | PUT /v1/admin/portal/announcements/reorder */
      reorderAnnouncements: (orderedIds: string[]) => this.put<OrbiApiResult<unknown>>('/v1/admin/portal/announcements/reorder', { orderedIds }),
      /** [PROPOSED_CORE] View: config-studio | Control: Login Announcements — Reset Defaults (action: announcement.resetDefaults) | POST /v1/admin/portal/announcements/reset-defaults */
      resetAnnouncements: () => this.post<OrbiApiResult<unknown>>('/v1/admin/portal/announcements/reset-defaults', {}),
      /** [PROPOSED_CORE] View: global | Control: Profile Modal — Update Profile | PATCH /v1/admin/me/profile */
      updateMyProfile: (body: unknown) => this.patch<OrbiApiResult<unknown>>('/v1/admin/me/profile', body),
      /** [PROPOSED_CORE] View: global | Control: Profile Modal — Change Password | POST /v1/admin/me/password | Step-Up MFA */
      changeMyPassword: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/me/password', body),
      /** [PROPOSED_CORE] View: global | Control: Profile Modal — Active Sessions | GET /v1/admin/me/sessions */
      listMySessions: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/me/sessions'),
      /** [PROPOSED_CORE] View: global | Control: Profile Modal — Revoke Other Sessions | POST /v1/admin/me/sessions/revoke-others | Step-Up MFA */
      revokeOtherSessions: () => this.post<OrbiApiResult<unknown>>('/v1/admin/me/sessions/revoke-others', {}),
    },
    featureOperations: {
      /** [PROPOSED_CORE] View: feature-operations | Control: Control Map Registry | GET /v1/admin/feature-operations/map */
      getControlMap: () => this.get<OrbiApiResult<unknown>>('/v1/admin/feature-operations/map'),
    },
    autopilot: {
      /** [PROPOSED_CORE] View: autopilot | Control: Autopilot Operations — List Rules | GET /v1/admin/autopilot/rules */
      listRules: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/autopilot/rules'),
      /** [PROPOSED_CORE] View: autopilot | Control: Update Autopilot Rule (action: updateAutopilotRule) | PATCH /v1/admin/autopilot/rules/:id */
      updateRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/autopilot/rules/${id}`, body),
      /** [PROPOSED_CORE] View: autopilot | Control: Autopilot Operations — Run Scan | POST /v1/admin/autopilot/scan */
      runScan: () => this.post<OrbiApiResult<unknown>>('/v1/admin/autopilot/scan', {}),
      /** [PROPOSED_CORE] View: autopilot | Control: Autopilot Operations — List Stale Transactions | GET /v1/admin/autopilot/stale-transactions */
      listStaleTransactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/autopilot/stale-transactions', query),
    },
    offlineGateway: {
      /** [PROPOSED_CORE] View: offline-gateway | Control: Offline Rails Requests | GET /v1/admin/offline-gateway/requests */
      listRequests: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/offline-gateway/requests', query),
      /** [PROPOSED_CORE] View: offline-gateway | Control: Confirm / Reject / Expire Offline Request (action: resolveOfflineRequest) | POST /v1/admin/offline-gateway/requests/:id/confirm | Step-Up MFA | Idempotent */
      confirm: (id: string, body: { reason: string; reference?: string }, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/offline-gateway/requests/${id}/confirm`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: offline-gateway | Control: Confirm / Reject / Expire Offline Request (action: resolveOfflineRequest) | POST /v1/admin/offline-gateway/requests/:id/reject | Step-Up MFA | Idempotent */
      reject: (id: string, body: { reason: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/offline-gateway/requests/${id}/reject`, body),
      /** [PROPOSED_CORE] View: offline-gateway | Control: Confirm / Reject / Expire Offline Request (action: resolveOfflineRequest) | POST /v1/admin/offline-gateway/requests/:id/expire | Step-Up MFA | Idempotent */
      expire: (id: string, body: { reason: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/offline-gateway/requests/${id}/expire`, body),
    },
    security: {
      /** [PROPOSED_CORE] View: logs/audit-exports | Control: Security, Audit Chain & Step-Up MFA — List Anomalies | GET /v1/admin/security/anomalies */
      listAnomalies: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/security/anomalies', query),
      /** [PROPOSED_CORE] View: audit-exports | Control: Resolve Security Anomaly (action: resolveAnomaly) | POST /v1/admin/security/anomalies/:id/resolve */
      resolveAnomaly: (id: string, body: { resolution: string; reason: string }) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/security/anomalies/${id}/resolve`, body),
      /** [PROPOSED_CORE] View: logs | Control: Record Security Audit Event (action: recordSecurityAudit) | POST /v1/admin/security/audit-events */
      recordAuditEvent: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/security/audit-events', body),
      /** [PROPOSED_CORE] View: logs | Control: Verify Audit Chain Integrity | GET /v1/admin/security/audit-chain/verify */
      verifyAuditChain: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/security/audit-chain/verify', query),
      /** [PROPOSED_CORE] View: auth | Control: Step-Up MFA Challenge | POST /v1/auth/step-up/challenge */
      requestStepUpChallenge: (body: { action: string; targetId?: string }) =>
        this.post<OrbiApiResult<unknown>>('/v1/auth/step-up/challenge', body),
      /** [PROPOSED_CORE] View: auth | Control: Step-Up MFA Verify | POST /v1/auth/step-up/verify */
      verifyStepUpChallenge: (body: { challengeId: string; code?: string; assertion?: unknown }) =>
        this.post<OrbiApiResult<unknown>>('/v1/auth/step-up/verify', body),
      /** [PROPOSED_CORE] View: users | Control: Audited PII Reveal | POST /v1/admin/security/pii-reveal | Step-Up MFA */
      revealPii: (body: { subjectId: string; fields: string[]; ticketId?: string; reason: string }) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/security/pii-reveal', body),
    },
    // ── Complete 1:1 Granular Action Endpoints (Full Portal Parity) ───────────
    accountingExtras: {
      /** [PROPOSED_CORE] View: accounting | Control: Approve Pending Journal (action: approvePendingJournal) | POST /v1/admin/accounting/journals/:id/approve | Step-Up MFA | Idempotent */
      approveJournal: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/journals/${id}/approve`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: accounting | Control: AR — Send Invoice (action: sendCustomerInvoice) | POST /v1/admin/accounting/ar/invoices/:id/send */
      sendInvoice: (id: string, body?: unknown) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/ar/invoices/${id}/send`, body || {}),
      /** [PROPOSED_CORE] View: reconciliation | Control: Recon — Add Bank Statement Line (action: addBankStatementLine) | POST /v1/admin/accounting/reconciliation/statements/lines */
      addStatementLine: (body: unknown) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/accounting/reconciliation/statements/lines', body),
      /** [PROPOSED_CORE] View: accounting | Control: Budgets — Delete Line (action: deleteBudgetLine) | DELETE /v1/admin/accounting/budgets/:id */
      deleteBudgetLine: (id: string) =>
        this.delete<OrbiApiResult<unknown>>(`/v1/admin/accounting/budgets/${id}`),
      /** [PROPOSED_CORE] View: accounting | Control: Tax — Toggle Rate Status (action: toggleTaxRateStatus) | PATCH /v1/admin/accounting/tax/rates/:id/status */
      toggleTaxRateStatus: (id: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/accounting/tax/rates/${id}/status`, body),
      /** [PROPOSED_CORE] View: accounting | Control: Periods — Run Closing Entry (action: runPeriodClosingEntry) | POST /v1/admin/accounting/fiscal-periods/:id/closing-entry | Step-Up MFA | Idempotent */
      runPeriodClosingEntry: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/accounting/fiscal-periods/${id}/closing-entry`, body, { idempotencyKey }),
    },
    staffOps: {
      /** [PROPOSED_CORE] View: staff | Control: Invite Staff Member (action: inviteStaffMember) | POST /v1/admin/staff/invites | Step-Up MFA */
      invite: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/staff/invites', body),
      /** [PROPOSED_CORE] View: staff | Control: Resend Staff Invite (action: resendStaffInvite) | POST /v1/admin/staff/:id/invite/resend */
      resendInvite: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/invite/resend`, body || {}),
      /** [PROPOSED_CORE] View: staff | Control: Activate Invited Staff (action: activateInvitedStaff) | POST /v1/admin/staff/:id/invite/activate */
      activateInvite: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/invite/activate`, body || {}),
      /** [PROPOSED_CORE] View: staff | Control: Revoke Staff Invite (action: revokeStaffInvite) | POST /v1/admin/staff/:id/invite/revoke */
      revokeInvite: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/invite/revoke`, body || {}),
      /** [PROPOSED_CORE] View: staff | Control: Update Access Grants Modal (action: updateStaffAccessGrants) | PUT /v1/admin/staff/:id/access-grants | Step-Up MFA */
      updateAccessGrants: (id: string, body: unknown) => this.put<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/access-grants`, body),
      /** [PROPOSED_CORE] View: staff | Control: Update Staff Profile (action: updateStaffProfile) | PATCH /v1/admin/staff/:id/profile */
      updateProfile: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/profile`, body),
      /** [PROPOSED_CORE] View: staff | Control: Request Password Reset (action: requestPasswordReset) | POST /v1/admin/staff/:id/password-reset-request */
      requestPasswordReset: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/password-reset-request`, body || {}),
    },
    userOps: {
      /** [PROPOSED_CORE] View: users | Control: Update User KYC Tier (action: updateUserKyc) | PATCH /v1/admin/users/:id/kyc */
      updateKyc: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/kyc`, body),
      /** [PROPOSED_CORE] View: users | Control: Update User Limit (action: updateUserLimit) | PATCH /v1/admin/users/:id/limits */
      updateLimit: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/limits`, body),
      /** [PROPOSED_CORE] View: users | Control: User Wallet — Adjust Balance (action: adjustUserWallet) | POST /v1/admin/users/:userId/wallets/:walletId/adjust | Step-Up MFA | Idempotent */
      adjustWallet: (userId: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/wallets/${walletId}/adjust`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: users | Control: User Wallet — Hold Funds (action: holdUserWalletFunds) | POST /v1/admin/users/:userId/wallets/:walletId/holds | Idempotent */
      holdWalletFunds: (userId: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/wallets/${walletId}/holds`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: users | Control: User Wallet — Lock/Freeze Status (action: updateUserWalletStatus) | PATCH /v1/admin/users/:userId/wallets/:walletId/status */
      updateWalletStatus: (userId: string, walletId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/wallets/${walletId}/status`, body),
      /** [PROPOSED_CORE] View: users | Control: Revoke User Device (action: revokeUserDevice) | POST /v1/admin/users/:userId/devices/:deviceId/revoke */
      revokeDevice: (userId: string, deviceId: string, body?: unknown) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/devices/${deviceId}/revoke`, body || {}),
      /** [PROPOSED_CORE] View: users | Control: Add Support Note (action: addUserNote) | POST /v1/admin/users/:userId/notes */
      addNote: (userId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/notes`, body),
      /** [PROPOSED_CORE] View: users | Control: Escalate User to Risk (action: escalateUserToRisk) | POST /v1/admin/users/:userId/escalate-risk */
      escalateToRisk: (userId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/users/${userId}/escalate-risk`, body),
    },
    transactionsOps: {
      /** [PROPOSED_CORE] View: transactions | Control: Create Manual Transaction (action: createPortalTransaction) | POST /v1/admin/transactions | Step-Up MFA | Idempotent */
      createManual: (body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>('/v1/admin/transactions', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: transactions | Control: Hold / Reverse / Update Status (action: updateTransactionStatus) | PATCH /v1/admin/transactions/:id/status | Step-Up MFA | Idempotent */
      updateStatus: (id: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/status`, body),
      /** [PROPOSED_CORE] View: transactions | Control: Request Transaction Approval (action: requestTransactionApproval) | POST /v1/admin/transactions/:id/request-approval */
      requestApproval: (id: string, body: unknown) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/request-approval`, body),
    },
    merchantsOps: {
      /** [PROPOSED_CORE] View: merchants | Control: Register Merchant (action: registerMerchant) | POST /v1/admin/merchants */
      register: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/merchants', body),
      /** [PROPOSED_CORE] View: merchants | Control: Update Merchant Status (action: updateMerchantStatus) | PATCH /v1/admin/merchants/:id/status | Step-Up MFA */
      updateStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/status`, body),
      /** [PROPOSED_CORE] View: merchants | Control: Update Merchant Fee Rate (action: updateMerchantFeeRate) | PATCH /v1/admin/merchants/:id/fee-rate */
      updateFeeRate: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/fee-rate`, body),
      /** [PROPOSED_CORE] View: merchants | Control: Merchant Wallet Adjust / Hold / Status (action: adjustMerchantWallet) | POST /v1/admin/merchants/:id/wallets/:walletId/adjust | Step-Up MFA | Idempotent */
      adjustWallet: (id: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/wallets/${walletId}/adjust`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: merchants | Control: Merchant Wallet Hold Funds (action: holdMerchantWalletFunds) | POST /v1/admin/merchants/:id/wallets/:walletId/holds | Idempotent */
      holdWalletFunds: (id: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/wallets/${walletId}/holds`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: merchants | Control: Merchant Wallet Status (action: updateMerchantWalletStatus) | PATCH /v1/admin/merchants/:id/wallets/:walletId/status */
      updateWalletStatus: (id: string, walletId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/wallets/${walletId}/status`, body),
      /** [PROPOSED_CORE] View: merchants | Control: Settle Merchant Batch (action: settleMerchantBatch) | POST /v1/admin/merchants/:id/settlements/batch | Step-Up MFA | Idempotent */
      settleBatch: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/merchants/${id}/settlements/batch`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: merchants | Control: Update Settlement Status (action: updateSettlementStatus) | PATCH /v1/admin/merchants/settlements/:settlementId/status */
      updateSettlementStatus: (settlementId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/merchants/settlements/${settlementId}/status`, body),
    },
    agentsOps: {
      /** [PROPOSED_CORE] View: agents | Control: Register Agent (action: registerAgent) | POST /v1/admin/agents */
      register: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/agents', body),
      /** [PROPOSED_CORE] View: agents | Control: Update Agent Status (action: updateAgentStatus) | PATCH /v1/admin/agents/:id/status | Step-Up MFA */
      updateStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/status`, body),
      /** [PROPOSED_CORE] View: agents | Control: Update Agent Float Policy (action: updateAgentFloatPolicy) | PATCH /v1/admin/agents/:id/float-policy */
      updateFloatPolicy: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/float-policy`, body),
      /** [PROPOSED_CORE] View: agents | Control: Adjust Agent Float (action: adjustAgentFloat) | POST /v1/admin/agents/:id/float/adjust | Step-Up MFA | Idempotent */
      adjustFloat: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/float/adjust`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: agents | Control: Create Agent Wallet (action: createAgentWallet) | POST /v1/admin/agents/:id/wallets */
      createWallet: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/wallets`, body),
      /** [PROPOSED_CORE] View: agents | Control: Adjust Agent Wallet (action: adjustAgentWallet) | POST /v1/admin/agents/:id/wallets/:walletId/adjust | Step-Up MFA | Idempotent */
      adjustWallet: (id: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/wallets/${walletId}/adjust`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: agents | Control: Update Agent Wallet Status (action: updateAgentWalletStatus) | PATCH /v1/admin/agents/:id/wallets/:walletId/status */
      updateWalletStatus: (id: string, walletId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/wallets/${walletId}/status`, body),
      /** [PROPOSED_CORE] View: agents | Control: Transfer Between Agent Wallets (action: transferAgentWallet) | POST /v1/admin/agents/:id/wallets/transfer | Idempotent */
      transferWallet: (id: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/agents/${id}/wallets/transfer`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: agents | Control: Update Agent Activity Status (action: updateAgentActivityStatus) | PATCH /v1/admin/agents/activities/:activityId/status */
      updateActivityStatus: (activityId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/agents/activities/${activityId}/status`, body),
      /** [PROPOSED_CORE] View: agents | Control: Update Commission Status (action: updateCommissionStatus) | PATCH /v1/admin/commissions/:commissionId/status */
      updateCommissionStatus: (commissionId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/commissions/${commissionId}/status`, body),
    },
    enterpriseOps: {
      /** [PROPOSED_CORE] View: enterprise | Control: Resolve Org Lifecycle Case (action: resolveOrgCase) | POST /v1/admin/enterprise/cases/:caseId/resolve */
      resolveCase: (caseId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/enterprise/cases/${caseId}/resolve`, body),
      /** [PROPOSED_CORE] View: enterprise | Control: Update Org Limits (action: updateOrgLimits) | PATCH /v1/admin/enterprise/organizations/:orgId/limits */
      updateLimits: (orgId: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/enterprise/organizations/${orgId}/limits`, body),
      /** [PROPOSED_CORE] View: enterprise | Control: Update Org Status (action: updateOrganizationStatus) | PATCH /v1/admin/enterprise/organizations/:orgId/status | Step-Up MFA */
      updateStatus: (orgId: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/enterprise/organizations/${orgId}/status`, body),
      /** [PROPOSED_CORE] View: enterprise | Control: Adjust Org Wallet (action: adjustOrgWallet) | POST /v1/admin/enterprise/organizations/:orgId/wallets/:walletId/adjust | Step-Up MFA | Idempotent */
      adjustWallet: (orgId: string, walletId: string, body: unknown, idempotencyKey?: string) =>
        this.post<OrbiApiResult<unknown>>(`/v1/admin/enterprise/organizations/${orgId}/wallets/${walletId}/adjust`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: enterprise | Control: Add Org Member (action: addOrgMember) | POST /v1/admin/enterprise/organizations/:orgId/members */
      addMember: (orgId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/enterprise/organizations/${orgId}/members`, body),
      /** [PROPOSED_CORE] View: enterprise | Control: Update Org Member (action: updateOrgMember) | PATCH /v1/admin/enterprise/organizations/:orgId/members/:memberId */
      updateMember: (orgId: string, memberId: string, body: unknown) =>
        this.patch<OrbiApiResult<unknown>>(`/v1/admin/enterprise/organizations/${orgId}/members/${memberId}`, body),
    },
    messagingOps: {
      /** [PROPOSED_CORE] View: messaging | Control: Create Operator Thread (action: createOperatorThread) | POST /v1/admin/operator-threads */
      createThread: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/operator-threads', body),
      /** [PROPOSED_CORE] View: messaging | Control: Send Thread Message (action: sendThreadMessage) | POST /v1/admin/operator-threads/:threadId/messages */
      sendMessage: (threadId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}/messages`, body),
      /** [PROPOSED_CORE] View: messaging | Control: Mark Thread Read / Unread / All (action: markThreadRead) | PATCH /v1/admin/operator-threads/:threadId/read */
      markRead: (threadId: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}/read`, {}),
      /** [PROPOSED_CORE] View: messaging | Control: Mark Thread Unread (action: markThreadUnread) | PATCH /v1/admin/operator-threads/:threadId/unread */
      markUnread: (threadId: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}/unread`, {}),
      /** [PROPOSED_CORE] View: messaging | Control: Mark All Threads Read (action: markAllThreadsRead) | POST /v1/admin/operator-threads/mark-all-read */
      markAllRead: () => this.post<OrbiApiResult<unknown>>('/v1/admin/operator-threads/mark-all-read', {}),
      /** [PROPOSED_CORE] View: messaging | Control: Update Thread Priority (action: updateThreadPriority) | PATCH /v1/admin/operator-threads/:threadId/priority */
      updatePriority: (threadId: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}/priority`, body),
      /** [PROPOSED_CORE] View: messaging | Control: Add Thread Participant (action: addThreadParticipant) | POST /v1/admin/operator-threads/:threadId/participants */
      addParticipant: (threadId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}/participants`, body),
      /** [PROPOSED_CORE] View: messaging | Control: Thread Priority / Participants / Delete (action: deleteOperatorThread) | DELETE /v1/admin/operator-threads/:threadId */
      deleteThread: (threadId: string) => this.delete<OrbiApiResult<unknown>>(`/v1/admin/operator-threads/${threadId}`),
      /** [PROPOSED_CORE] View: messaging | Control: Create / Update / Toggle Template (action: createNotificationTemplate) | POST /v1/admin/messaging/templates */
      createTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/templates', body),
      /** [PROPOSED_CORE] View: messaging | Control: Update Notification Template (action: updateNotificationTemplate) | PATCH /v1/admin/messaging/templates/:id */
      updateTemplate: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/messaging/templates/${id}`, body),
      /** [PROPOSED_CORE] View: messaging | Control: Toggle Template Status (action: toggleTemplateStatus) | PATCH /v1/admin/messaging/templates/:id/status */
      toggleTemplateStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/messaging/templates/${id}/status`, body),
    },
    supportOps: {
      /** [PROPOSED_CORE] View: support | Control: Reply Support Case (action: replySupportCase) | POST /v1/admin/support-tickets/:id/replies */
      replyCase: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/support-tickets/${id}/replies`, body),
      /** [PROPOSED_CORE] View: support | Control: Assign Support Case (action: assignSupportCase) | PATCH /v1/admin/support-tickets/:id/assign */
      assignCase: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/support-tickets/${id}/assign`, body),
      /** [PROPOSED_CORE] View: support | Control: Update Case Priority (action: updateSupportCasePriority) | PATCH /v1/admin/support-tickets/:id/priority */
      updatePriority: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/support-tickets/${id}/priority`, body),
    },
    infraOps: {
      /** [PROPOSED_CORE] View: providers | Control: Update Provider Health/Config (action: updateProvider) | PATCH /v1/admin/providers/:id */
      updateProvider: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/providers/${id}`, body),
      /** [PROPOSED_CORE] View: providers | Control: Toggle Routing Rule (action: toggleRoutingRule) | PATCH /v1/admin/provider-routing-rules/:id/toggle */
      toggleRoutingRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/provider-routing-rules/${id}/toggle`, body),
      /** [PROPOSED_CORE] View: gateway | Control: Update Gateway Endpoint (action: updateGatewayEndpoint) | PATCH /v1/admin/gateway/endpoints/:id */
      updateGatewayEndpoint: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/gateway/endpoints/${id}`, body),
      /** [PROPOSED_CORE] View: config-studio | Control: Update Platform Config Entry (action: updatePlatformConfig) | PATCH /v1/admin/config/entries/:key | Step-Up MFA */
      updatePlatformConfig: (key: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/config/entries/${key}`, body),
      /** [PROPOSED_CORE] View: wealth | Control: Update Wealth Product (action: updateWealthProduct) | PATCH /v1/admin/wealth/products/:id */
      updateWealthProduct: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/wealth/products/${id}`, body),
      /** [PROPOSED_CORE] View: wealth | Control: Update Wealth Position Status (action: updateWealthPositionStatus) | PATCH /v1/admin/wealth/positions/:id/status */
      updateWealthPositionStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/wealth/positions/${id}/status`, body),
      /** [PROPOSED_CORE] View: risk | Control: Update Geo Risk Alert (action: updateGeoRiskAlert) | PATCH /v1/admin/risk/alerts/:id */
      updateGeoRiskAlert: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/risk/alerts/${id}`, body),
      /** [PROPOSED_CORE] View: ops-runbooks | Control: Transition Ops Runbook (action: transitionOpsRunbook) | POST /v1/admin/ops/runbooks/:id/transition | Step-Up MFA */
      transitionRunbook: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/ops/runbooks/${id}/transition`, body),
    },
    branches: {
      /** [PROPOSED_CORE] View: branches | Control: List Branches (Country / Region / Name) | GET /v1/admin/branches */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches', query),
      /** [PROPOSED_CORE] View: branches | Control: Register New Branch (action: branch.registerBranch) | POST /v1/admin/branches | Step-Up MFA | Idempotent */
      create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/branches', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: branches | Control: Update Branch Details (action: branch.updateBranch) | PATCH /v1/admin/branches/:id */
      update: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}`, body),
      /** [PROPOSED_CORE] View: branches | Control: Suspend / Activate Branch (action: branch.updateBranchStatus) | PATCH /v1/admin/branches/:id/status | Step-Up MFA */
      updateStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/status`, body),
      /** [PROPOSED_CORE] View: branches | Control: Register / Assign Branch Manager (action: branch.assignBranchManager) | POST /v1/admin/branches/:id/manager | Step-Up MFA */
      assignManager: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/manager`, body),
      /** [PROPOSED_CORE] View: branches | Control: Update Branch Governance Policy (action: branch.updateBranchPolicy) | PATCH /v1/admin/branches/:id/policy | Step-Up MFA */
      updatePolicy: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/policy`, body),
      /** [PROPOSED_CORE] View: branches | Control: List Departments | GET /v1/admin/departments */
      listDepartments: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/departments', query),
      /** [PROPOSED_CORE] View: branches | Control: Create Department (action: branch.createDepartment) | POST /v1/admin/departments */
      createDepartment: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/departments', body),
      /** [PROPOSED_CORE] View: branches | Control: Update Department (action: branch.updateDepartment) | PATCH /v1/admin/departments/:id */
      updateDepartment: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/departments/${id}`, body),
      /** [PROPOSED_CORE] View: branches | Control: List Worker Branch Assignments | GET /v1/admin/branches/assignments/workers */
      listWorkerAssignments: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches/assignments/workers', query),
      /** [PROPOSED_CORE] View: branches | Control: Assign Worker to Branch & Department (action: branch.assignWorkerToBranch) | PUT /v1/admin/branches/assignments/workers/:staffId */
      assignWorker: (staffId: string, body: unknown) => this.put<OrbiApiResult<unknown>>(`/v1/admin/branches/assignments/workers/${staffId}`, body),
      /** [PROPOSED_CORE] View: branches | Control: Assign Client Home Branch (action: branch.assignClientHomeBranch) | PUT /v1/admin/branches/assignments/clients/:userId */
      assignClientHomeBranch: (userId: string, body: unknown) => this.put<OrbiApiResult<unknown>>(`/v1/admin/branches/assignments/clients/${userId}`, body),
      /** [PROPOSED_CORE] View: branches | Control: List Cross-Branch Service Activities | GET /v1/admin/branches/cross-branch/activities */
      listCrossBranchActivities: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches/cross-branch/activities', query),
      /** [PROPOSED_CORE] View: branches | Control: Log Cross-Branch Client Service (action: branch.logCrossBranchService) | POST /v1/admin/branches/cross-branch/services | Idempotent */
      logCrossBranchService: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/branches/cross-branch/services', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: branches | Control: List HQ Escalation Requests | GET /v1/admin/branches/hq-escalations */
      listHqEscalations: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches/hq-escalations', query),
      /** [PROPOSED_CORE] View: branches | Control: Submit HQ Escalation Request (action: branch.requestHqEscalation) | POST /v1/admin/branches/hq-escalations */
      createHqEscalation: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/branches/hq-escalations', body),
      /** [PROPOSED_CORE] View: branches | Control: Approve / Reject HQ Escalation (action: branch.resolveHqEscalation) | POST /v1/admin/branches/hq-escalations/:id/resolve | Step-Up MFA | Idempotent */
      resolveHqEscalation: (id: string, body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branches/hq-escalations/${id}/resolve`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: branches | Control: Set Active Branch Scope | GET /v1/admin/branches/:id/overview */
      getBranchOverview: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/overview`),
      /** [PROPOSED_CORE] View: branches | Control: Archive / Delete Branch (action: branch.deleteBranch) | DELETE /v1/admin/branches/:id | Step-Up MFA */
      remove: (id: string, body?: unknown) => this.delete<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}`, body !== undefined ? { body } : undefined),
      /** [PROPOSED_CORE] View: branches | Control: Freeze / Unfreeze Branch Vault (action: branch.toggleBranchVaultFreeze) | PATCH /v1/admin/branches/:id/vault/freeze | Step-Up MFA */
      toggleVaultFreeze: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/vault/freeze`, body),
      /** [PROPOSED_CORE] View: branches | Control: Update Branch Vault Balance (action: branch.updateBranchVaultBalance) | PATCH /v1/admin/branches/:id/vault/balance | Step-Up MFA */
      updateVaultBalance: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/vault/balance`, body),
      /** [PROPOSED_CORE] View: branches | Control: Grant Branch Admin Scope to Branch Manager (action: branch.grantBranchAdminScope) | POST /v1/admin/branches/:id/manager/admin-scope | Step-Up MFA */
      grantManagerAdminScope: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branches/${id}/manager/admin-scope`, body),
      /** [PROPOSED_CORE] View: branches | Control: Toggle Department Active Status (action: branch.updateDepartmentStatus) | PATCH /v1/admin/departments/:id/status */
      updateDepartmentStatus: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/departments/${id}/status`, body),
      /** [PROPOSED_CORE] View: branches | Control: Delete Department (action: branch.deleteDepartment) | DELETE /v1/admin/departments/:id */
      deleteDepartment: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/admin/departments/${id}`),
      /** [PROPOSED_CORE] View: branches | Control: Link / Unlink Department to Branch (action: branch.toggleDepartmentBranch) | PATCH /v1/admin/departments/:id/branches */
      toggleDepartmentBranch: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/departments/${id}/branches`, body),
      /** [PROPOSED_CORE] View: branches | Control: List Position Templates (Role Groups) | GET /v1/admin/branches/positions */
      listPositions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches/positions', query),
      /** [PROPOSED_CORE] View: branches | Control: Create Position Template (action: branch.createPosition) | POST /v1/admin/branches/positions | Step-Up MFA */
      createPosition: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/branches/positions', body),
      /** [PROPOSED_CORE] View: branches | Control: Update Position Template & Role Bundle (action: branch.updatePosition) | PATCH /v1/admin/branches/positions/:id | Step-Up MFA */
      updatePosition: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/branches/positions/${id}`, body),
      /** [PROPOSED_CORE] View: branches | Control: Delete Position Template (action: branch.deletePosition) | DELETE /v1/admin/branches/positions/:id | Step-Up MFA */
      deletePosition: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/admin/branches/positions/${id}`),
      /** [PROPOSED_CORE] View: branches | Control: List Staff Promotion History & Pending Queue | GET /v1/admin/branches/promotions */
      listPromotions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branches/promotions', query),
      /** [PROPOSED_CORE] View: branches | Control: Promote / Transfer Staff to Position Role Group (action: branch.promoteStaff) | POST /v1/admin/branches/promotions | Step-Up MFA | Idempotent */
      promoteStaff: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/branches/promotions', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: branches | Control: Approve / Reject Staff Promotion (action: branch.resolvePromotion) | POST /v1/admin/branches/promotions/:id/resolve | Step-Up MFA | Idempotent */
      resolvePromotion: (id: string, body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branches/promotions/${id}/resolve`, body, { idempotencyKey }),
    },
    orbiTalk: {
      /** [PROPOSED_CORE] View: orbi-talk | Control: List Promo & Broadcast Campaigns | GET /v1/admin/orbi-talk/campaigns */
      listCampaigns: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/orbi-talk/campaigns', query),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Create / Schedule Promo Broadcast Campaign | POST /v1/admin/orbi-talk/campaigns | Idempotent */
      createCampaign: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/orbi-talk/campaigns', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Cancel Scheduled Campaign (action: orbiTalk.cancelCampaign) | POST /v1/admin/orbi-talk/campaigns/:id/cancel */
      cancelCampaign: (id: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/orbi-talk/campaigns/${id}/cancel`, {}),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Duplicate Campaign Draft (action: orbiTalk.duplicateCampaign) | POST /v1/admin/orbi-talk/campaigns/:id/duplicate */
      duplicateCampaign: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/orbi-talk/campaigns/${id}/duplicate`, body || {}),
      /** [PROPOSED_CORE] View: orbi-talk | Control: List Delivery Logs & Statuses | GET /v1/admin/orbi-talk/dispatches */
      listDispatches: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/orbi-talk/dispatches', query),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Retry Failed Delivery (action: orbiTalk.retryDelivery) | POST /v1/admin/orbi-talk/dispatches/:id/retry | Idempotent */
      retryDispatch: (id: string, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/orbi-talk/dispatches/${id}/retry`, {}, { idempotencyKey }),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Create Outreach Template (action: orbiTalk.createCustomTemplate) | POST /v1/admin/orbi-talk/templates */
      createCustomTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/orbi-talk/templates', body),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Update Outreach Template (action: orbiTalk.updateCustomTemplate) | PATCH /v1/admin/orbi-talk/templates/:id */
      updateCustomTemplate: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/orbi-talk/templates/${id}`, body),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Toggle Template Active State (action: orbiTalk.toggleTemplateStatus) | PATCH /v1/admin/orbi-talk/templates/:id/status */
      toggleTemplateStatus: (id: string, body?: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/orbi-talk/templates/${id}/status`, body || {}),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Import Template Catalog JSON ("name" contract) (action: orbiTalk.importTemplatesJson) | POST /v1/admin/orbi-talk/templates/import | Step-Up MFA */
      importTemplatesJson: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/orbi-talk/templates/import', body),
      /** [PROPOSED_CORE] View: orbi-talk | Control: Re-Sync Official Core Catalog (action: orbiTalk.resetOfficialTemplateCatalog) | POST /v1/admin/orbi-talk/templates/sync | Step-Up MFA */
      resetOfficialCatalog: () => this.post<OrbiApiResult<unknown>>('/v1/admin/orbi-talk/templates/sync', {}),
    },
    /**
     * Branch Handoffs & Escalations (UI ViewState: `staging-protocol`, local key: `orbi_staging_protocol_v1`).
     * Supports both routine branch submissions (INFO_BRIEF, DOCUMENT_SUBMISSION, NORMAL priority)
     * and urgent escalations (HIGH/URGENT, isEscalated=true, ESCALATION_REQUEST, ESCALATED_TO_HQ,
     * or SLA overdue) across Local Branch -> Regional Hub -> HQ with live SLA rules (24h/8h/2h).
     */
    branchHandoffs: {
      /** [PROPOSED_CORE] View: staging-protocol | Control: List Branch Handoffs & Escalations (supports queueFilter: ALL|ESCALATIONS|ROUTINE|OVERDUE, statusFilter, type, priority, branchId, q) | GET /v1/admin/branch-handoffs */
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/branch-handoffs', query),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Get Branch Handoff Detail, Timeline & Documents | GET /v1/admin/branch-handoffs/:id */
      get: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}`),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Create Branch Handoff or Escalation (action: staging.createPacket) | POST /v1/admin/branch-handoffs | Idempotent */
      create: (body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>('/v1/admin/branch-handoffs', body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Dispatch Draft Handoff (action: staging.dispatchDraft) | POST /v1/admin/branch-handoffs/:id/dispatch */
      dispatchDraft: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/dispatch`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Post Reply in Handoff Thread (action: staging.addReply) | POST /v1/admin/branch-handoffs/:id/replies */
      addReply: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/replies`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Upload Supporting Documents (action: staging.addDocuments) | POST /v1/admin/branch-handoffs/:id/documents */
      addDocuments: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/documents`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Request More Info from Branch (action: staging.requestMoreInfo) | POST /v1/admin/branch-handoffs/:id/request-info */
      requestMoreInfo: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/request-info`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Route / Escalate Upward to Regional Hub or HQ (action: staging.escalatePacket) | POST /v1/admin/branch-handoffs/:id/escalate | Idempotent */
      routeUpward: (id: string, body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/escalate`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Raise Priority / Accelerate SLA (NORMAL 24h -> HIGH 8h -> URGENT 2h, sets isEscalated=true) (action: staging.acceleratePacket) | POST /v1/admin/branch-handoffs/:id/accelerate | Idempotent */
      accelerate: (id: string, body?: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/accelerate`, body || {}, { idempotencyKey }),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Link Support Case Ticket (action: staging.linkSupportTicket) | POST /v1/admin/branch-handoffs/:id/link-ticket */
      linkTicket: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/link-ticket`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Mark Branch Handoff Resolved (action: staging.resolvePacket) | POST /v1/admin/branch-handoffs/:id/resolve | Idempotent */
      resolve: (id: string, body: unknown, idempotencyKey?: string) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/resolve`, body, { idempotencyKey }),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Reopen Resolved Handoff (action: staging.reopenPacket) | POST /v1/admin/branch-handoffs/:id/reopen */
      reopen: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/reopen`, body),
      /** [PROPOSED_CORE] View: staging-protocol | Control: Acknowledge & Close Handoff Cycle (action: staging.closePacket) | POST /v1/admin/branch-handoffs/:id/close */
      close: (id: string, body?: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/admin/branch-handoffs/${id}/close`, body || {}),
    },
  };

  monitor = {
    /** [LIVE_CORE] View: devops | Control: Monitor (BFF Key Only) — Operational Health | GET /api/admin/monitor/operational-health | src: src/routes/public/index.ts | BFF monitor key only */
    operationalHealth: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/operational-health', undefined, { monitor: true, fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Monitor (BFF Key Only) — Operational Metrics | GET /api/admin/monitor/operational-metrics | src: src/routes/public/index.ts | BFF monitor key only */
    operationalMetrics: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/operational-metrics', undefined, { monitor: true, fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Monitor (BFF Key Only) — Prometheus Metrics | GET /api/admin/monitor/operational-metrics/prometheus | src: src/routes/public/index.ts | BFF monitor key only */
    prometheusMetrics: () => this.get<string>('/api/admin/monitor/operational-metrics/prometheus', undefined, { monitor: true, fallbackSafeRead: false }),
    /** [LIVE_CORE] View: devops | Control: Monitor (BFF Key Only) — Snapshot Metrics | POST /api/admin/monitor/operational-metrics/snapshot | src: src/routes/public/index.ts | BFF monitor key only */
    snapshotMetrics: () => this.post<OrbiApiResult<unknown>>('/api/admin/monitor/operational-metrics/snapshot', {}, { monitor: true }),
    /** [LIVE_CORE] View: devops | Control: Monitor (BFF Key Only) — Ledger Health | GET /api/admin/monitor/ledger-health | src: src/routes/public/index.ts | BFF monitor key only */
    ledgerHealth: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/ledger-health', undefined, { monitor: true, fallbackSafeRead: false }),
    /** [LIVE_CORE] View: wallets | Control: Wallet Forensics | GET /api/admin/monitor/wallet-forensics/:walletId | src: src/routes/public/index.ts | BFF monitor key only */
    walletForensics: (walletId: string) => this.get<OrbiApiResult<unknown>>(`/api/admin/monitor/wallet-forensics/${walletId}`, undefined, { monitor: true, fallbackSafeRead: false }),
  };

  finance = {
    /** [LIVE_CORE] View: dashboard | Control: Overview Summary | GET /v1/dashboard | src: src/routes/public/coreFinance.ts */
    dashboard: () => this.get<OrbiApiResult<unknown>>('/v1/dashboard'),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — User Dashboard | GET /v1/user/dashboard | src: src/routes/public/coreFinance.ts */
    userDashboard: () => this.get<OrbiApiResult<unknown>>('/v1/user/dashboard'),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Wallets | GET /v1/wallets | src: src/routes/public/coreFinance.ts */
    wallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets'),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Create Wallet | POST /v1/wallets | src: src/routes/public/coreFinance.ts */
    createWallet: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wallets', body),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Delete Wallet | DELETE /v1/wallets/:id | src: src/routes/public/coreFinance.ts */
    deleteWallet: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/wallets/${id}`),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Lock Wallet | POST /v1/wallets/:id/lock | src: src/routes/public/coreFinance.ts */
    lockWallet: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wallets/${id}/lock`, body),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Unlock Wallet | POST /v1/wallets/:id/unlock | src: src/routes/public/coreFinance.ts */
    unlockWallet: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wallets/${id}/unlock`, body),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Linked Wallets | GET /v1/wallets/linked | src: src/routes/public/coreFinance.ts */
    linkedWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets/linked'),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Sovereign Wallets | GET /v1/wallets/sovereign | src: src/routes/public/coreFinance.ts */
    sovereignWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets/sovereign'),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Payment Methods | GET /v1/payment-methods | src: src/routes/public/coreFinance.ts */
    paymentMethods: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/payment-methods', query),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Preview Transaction | POST /v1/transactions/preview | src: src/routes/public/coreFinance.ts */
    previewTransaction: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/transactions/preview', body),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Settle Transaction | POST /v1/transactions/settle | src: src/routes/public/coreFinance.ts | Idempotent */
    settleTransaction: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/transactions/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Transactions | GET /v1/transactions | src: src/routes/public/coreFinance.ts */
    transactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/transactions', query),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Receipt | GET /v1/transactions/:id/receipt | src: src/routes/public/coreFinance.ts */
    receipt: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/transactions/${id}/receipt`),
    /** [LIVE_CORE] View: wallets | Control: Core Finance — Fx Quote | GET /v1/fx/quote | src: src/routes/public/coreFinance.ts */
    fxQuote: (query: { from: string; to: string; amount: number | string }) => this.get<OrbiApiResult<unknown>>('/v1/fx/quote', query),
  };

  commerce = {
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Categories | GET /v1/merchants/categories | src: src/routes/public/commerce.ts */
    merchantCategories: () => this.get<OrbiApiResult<unknown[]>>('/v1/merchants/categories'),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchants | GET /v1/merchants | src: src/routes/public/commerce.ts */
    merchants: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchants', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Create Merchant Account | POST /v1/merchants/accounts | src: src/routes/public/commerce.ts */
    createMerchantAccount: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/merchants/accounts', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — My Merchant Account | GET /v1/merchants/accounts/my | src: src/routes/public/commerce.ts */
    myMerchantAccount: () => this.get<OrbiApiResult<unknown>>('/v1/merchants/accounts/my'),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Account | GET /v1/merchants/accounts/:id | src: src/routes/public/commerce.ts */
    merchantAccount: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/merchants/accounts/${id}`),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Update Merchant Settlement | PATCH /v1/merchants/accounts/:id/settlement | src: src/routes/public/commerce.ts */
    updateMerchantSettlement: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/merchants/accounts/${id}/settlement`, body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Transactions | GET /v1/merchant/transactions | src: src/routes/public/commerce.ts */
    merchantTransactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/transactions', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Wallets | GET /v1/merchant/wallets | src: src/routes/public/commerce.ts */
    merchantWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/wallets'),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Register Merchant Customer | POST /v1/merchant/customers/register | src: src/routes/public/commerce.ts */
    registerMerchantCustomer: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/merchant/customers/register', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Customers | GET /v1/merchant/customers | src: src/routes/public/commerce.ts */
    merchantCustomers: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/customers', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Payment Preview | POST /v1/merchant/payments/preview | src: src/routes/public/commerce.ts */
    merchantPaymentPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/merchant/payments/preview', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Merchant Payment Settle | POST /v1/merchant/payments/settle | src: src/routes/public/commerce.ts | Idempotent */
    merchantPaymentSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/merchant/payments/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Orbi Pay Preview | POST /v1/payments/orbi-pay/preview | src: src/routes/public/commerce.ts */
    orbiPayPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/payments/orbi-pay/preview', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Orbi Pay Settle | POST /v1/payments/orbi-pay/settle | src: src/routes/public/commerce.ts | Idempotent */
    orbiPaySettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/payments/orbi-pay/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Bill Providers | GET /v1/payments/bills/providers | src: src/routes/public/commerce.ts */
    billProviders: () => this.get<OrbiApiResult<unknown[]>>('/v1/payments/bills/providers'),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Bill Preview | POST /v1/payments/bills/preview | src: src/routes/public/commerce.ts */
    billPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/payments/bills/preview', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Bill Settle | POST /v1/payments/bills/settle | src: src/routes/public/commerce.ts | Idempotent */
    billSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/payments/bills/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Transactions | GET /v1/agent/transactions | src: src/routes/public/commerce.ts */
    agentTransactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/transactions', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Wallets | GET /v1/agent/wallets | src: src/routes/public/commerce.ts */
    agentWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/agent/wallets'),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Lookup | GET /v1/agent/lookup | src: src/routes/public/commerce.ts */
    agentLookup: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/agent/lookup', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Register Agent Customer | POST /v1/agent/customers/register | src: src/routes/public/commerce.ts */
    registerAgentCustomer: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/agent/customers/register', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Customers | GET /v1/agent/customers | src: src/routes/public/commerce.ts */
    agentCustomers: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/customers', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Commissions | GET /v1/agent/commissions | src: src/routes/public/commerce.ts */
    agentCommissions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/commissions', query),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Cash Deposit Preview | POST /v1/agent/cash/deposit/preview | src: src/routes/public/commerce.ts */
    agentCashDepositPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/deposit/preview', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Cash Deposit Settle | POST /v1/agent/cash/deposit/settle | src: src/routes/public/commerce.ts | Idempotent */
    agentCashDepositSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/deposit/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Cash Withdraw Preview | POST /v1/agent/cash/withdraw/preview | src: src/routes/public/commerce.ts */
    agentCashWithdrawPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/withdraw/preview', body),
    /** [LIVE_CORE] View: merchants/agents | Control: Commerce & Cash Ops — Agent Cash Withdraw Settle | POST /v1/agent/cash/withdraw/settle | src: src/routes/public/commerce.ts | Idempotent */
    agentCashWithdrawSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/withdraw/settle', body, { idempotencyKey }),
  };

  externalFunds = {
    /** [LIVE_CORE] View: treasury | Control: External Funds Settlement — Preview | POST /v1/external-funds/preview | src: src/routes/public/coreFinance.ts */
    preview: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/preview', body),
    /** [LIVE_CORE] View: treasury | Control: External Funds Settlement — Create Deposit Intent | POST /v1/external-funds/deposit-intents | src: src/routes/public/coreFinance.ts | Idempotent */
    createDepositIntent: (body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/deposit-intents', body, { idempotencyKey }),
    /** [LIVE_CORE] View: treasury | Control: External Funds Settlement — Settle | POST /v1/external-funds/settle | src: src/routes/public/coreFinance.ts | Idempotent */
    settle: (body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/settle', body, { idempotencyKey }),
    /** [LIVE_CORE] View: treasury | Control: External Funds Settlement — Movements | GET /v1/external-funds/movements | src: src/routes/public/coreFinance.ts */
    movements: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/external-funds/movements', query),
    /** [LIVE_CORE] View: treasury | Control: External Funds Settlement — Movement | GET /v1/external-funds/movements/:id | src: src/routes/public/coreFinance.ts */
    movement: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/external-funds/movements/${id}`),
  };

  gateway = {
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Providers | GET /v1/gateway/providers | src: src/routes/public/operations.ts */
    providers: () => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/providers'),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Initiate Payment | POST /v1/gateway/payment/initiate | src: src/routes/public/operations.ts */
    initiatePayment: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/gateway/payment/initiate', body),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Settle Payment | POST /v1/gateway/payment/:orderId/settle | src: src/routes/public/operations.ts */
    settlePayment: (orderId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/payment/${orderId}/settle`, body),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Refund Payment | POST /v1/gateway/payment/:orderId/refund | src: src/routes/public/operations.ts */
    refundPayment: (orderId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/payment/${orderId}/refund`, body),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Orders | GET /v1/gateway/orders | src: src/routes/public/operations.ts */
    orders: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/orders', query),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Order | GET /v1/gateway/order/:orderId | src: src/routes/public/operations.ts */
    order: (orderId: string) => this.get<OrbiApiResult<unknown>>(`/v1/gateway/order/${orderId}`),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Settlement Status | GET /v1/gateway/settlement/:settlementId/status | src: src/routes/public/operations.ts */
    settlementStatus: (settlementId: string) => this.get<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/status`),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Confirm Settlement | POST /v1/gateway/settlement/:settlementId/confirm | src: src/routes/public/operations.ts */
    confirmSettlement: (settlementId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/confirm`, body),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Dispute Settlement | POST /v1/gateway/settlement/:settlementId/dispute | src: src/routes/public/operations.ts */
    disputeSettlement: (settlementId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/dispute`, body),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Settlements | GET /v1/gateway/settlements | src: src/routes/public/operations.ts */
    settlements: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/settlements', query),
    /** [LIVE_CORE] View: gateway | Control: Payment Gateway Edge — Scheduler Health | GET /v1/gateway/scheduler/health | src: src/routes/public/operations.ts */
    schedulerHealth: () => this.get<OrbiApiResult<unknown>>('/v1/gateway/scheduler/health'),
  };

  wealth = {
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Summary | GET /v1/wealth/summary | src: src/routes/public/wealth.ts */
    summary: () => this.get<OrbiApiResult<unknown>>('/v1/wealth/summary'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Goals | GET /v1/goals | src: src/routes/public/wealth.ts */
    goals: () => this.get<OrbiApiResult<unknown[]>>('/v1/goals'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Create Goal | POST /v1/goals | src: src/routes/public/wealth.ts */
    createGoal: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/goals', body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Update Goal | PATCH /v1/goals/:id | src: src/routes/public/wealth.ts */
    updateGoal: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/goals/${id}`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Delete Goal | DELETE /v1/goals/:id | src: src/routes/public/wealth.ts */
    deleteGoal: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/goals/${id}`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Allocate Goal | POST /v1/goals/:id/allocate | src: src/routes/public/wealth.ts */
    allocateGoal: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/goals/${id}/allocate`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Withdraw Goal | POST /v1/goals/:id/withdraw | src: src/routes/public/wealth.ts */
    withdrawGoal: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/goals/${id}/withdraw`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Bill Reserves | GET /v1/wealth/bill-reserves | src: src/routes/public/wealth.ts */
    billReserves: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/bill-reserves'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Create Bill Reserve | POST /v1/wealth/bill-reserves | src: src/routes/public/wealth.ts */
    createBillReserve: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/bill-reserves', body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Update Bill Reserve | PATCH /v1/wealth/bill-reserves/:id | src: src/routes/public/wealth.ts */
    updateBillReserve: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/bill-reserves/${id}`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Delete Bill Reserve | DELETE /v1/wealth/bill-reserves/:id | src: src/routes/public/wealth.ts */
    deleteBillReserve: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/wealth/bill-reserves/${id}`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Pots | GET /v1/wealth/shared-pots | src: src/routes/public/wealth.ts */
    sharedPots: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-pots'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Create Shared Pot | POST /v1/wealth/shared-pots | src: src/routes/public/wealth.ts */
    createSharedPot: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/shared-pots', body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Update Shared Pot | PATCH /v1/wealth/shared-pots/:id | src: src/routes/public/wealth.ts */
    updateSharedPot: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Pot Members | GET /v1/wealth/shared-pots/:id/members | src: src/routes/public/wealth.ts */
    sharedPotMembers: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-pots/${id}/members`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Pot Invitations | GET /v1/wealth/shared-pots/:id/invitations | src: src/routes/public/wealth.ts */
    sharedPotInvitations: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-pots/${id}/invitations`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — My Shared Pot Invitations | GET /v1/wealth/shared-pot-invitations | src: src/routes/public/wealth.ts */
    mySharedPotInvitations: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-pot-invitations'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Invite Shared Pot | POST /v1/wealth/shared-pots/:id/invitations | src: src/routes/public/wealth.ts */
    inviteSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/invitations`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Respond Shared Pot Invitation | POST /v1/wealth/shared-pot-invitations/:id/respond | src: src/routes/public/wealth.ts */
    respondSharedPotInvitation: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pot-invitations/${id}/respond`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Contribute Shared Pot | POST /v1/wealth/shared-pots/:id/contribute | src: src/routes/public/wealth.ts */
    contributeSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/contribute`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Withdraw Shared Pot | POST /v1/wealth/shared-pots/:id/withdraw | src: src/routes/public/wealth.ts */
    withdrawSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/withdraw`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budgets | GET /v1/wealth/shared-budgets | src: src/routes/public/wealth.ts */
    sharedBudgets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-budgets'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Create Shared Budget | POST /v1/wealth/shared-budgets | src: src/routes/public/wealth.ts */
    createSharedBudget: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/shared-budgets', body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Update Shared Budget | PATCH /v1/wealth/shared-budgets/:id | src: src/routes/public/wealth.ts */
    updateSharedBudget: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Members | GET /v1/wealth/shared-budgets/:id/members | src: src/routes/public/wealth.ts */
    sharedBudgetMembers: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/members`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Transactions | GET /v1/wealth/shared-budgets/:id/transactions | src: src/routes/public/wealth.ts */
    sharedBudgetTransactions: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/transactions`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Invitations | GET /v1/wealth/shared-budgets/:id/invitations | src: src/routes/public/wealth.ts */
    sharedBudgetInvitations: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/invitations`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — My Shared Budget Invitations | GET /v1/wealth/shared-budget-invitations | src: src/routes/public/wealth.ts */
    mySharedBudgetInvitations: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-budget-invitations'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Invite Shared Budget | POST /v1/wealth/shared-budgets/:id/invitations | src: src/routes/public/wealth.ts */
    inviteSharedBudget: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/invitations`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Respond Shared Budget Invitation | POST /v1/wealth/shared-budget-invitations/:id/respond | src: src/routes/public/wealth.ts */
    respondSharedBudgetInvitation: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budget-invitations/${id}/respond`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Approvals | GET /v1/wealth/shared-budgets/:id/approvals | src: src/routes/public/wealth.ts */
    sharedBudgetApprovals: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/approvals`),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Respond Shared Budget Approval | POST /v1/wealth/shared-budget-approvals/:id/respond | src: src/routes/public/wealth.ts */
    respondSharedBudgetApproval: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budget-approvals/${id}/respond`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Spend Preview | POST /v1/wealth/shared-budgets/:id/spend/preview | src: src/routes/public/wealth.ts */
    sharedBudgetSpendPreview: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/spend/preview`, body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Shared Budget Spend Settle | POST /v1/wealth/shared-budgets/:id/spend/settle | src: src/routes/public/wealth.ts | Idempotent */
    sharedBudgetSpendSettle: (id: string, body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/spend/settle`, body, { idempotencyKey }),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Allocation Rules | GET /v1/wealth/allocation-rules | src: src/routes/public/wealth.ts */
    allocationRules: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/allocation-rules'),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Create Allocation Rule | POST /v1/wealth/allocation-rules | src: src/routes/public/wealth.ts */
    createAllocationRule: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/allocation-rules', body),
    /** [LIVE_CORE] View: wealth | Control: Customer Wealth — Update Allocation Rule | PATCH /v1/wealth/allocation-rules/:id | src: src/routes/public/wealth.ts */
    updateAllocationRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/allocation-rules/${id}`, body),
  };
}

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
 */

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
  getMonitorKey?: () => string | null | Promise<string | null>;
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

  private async headers(options: RequestOptions = {}) {
    const token = await this.config.getToken?.();
    const deviceId = await this.config.getDeviceId?.();
    const role = await this.config.getRole?.();
    const monitorKey = options.monitor ? await this.config.getMonitorKey?.() : null;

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
    if (monitorKey) headers['x-orbi-monitor-key'] = monitorKey;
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

    if (!canFallback) throw lastTransportError;

    try {
      return await this.requestAgainstBase<T>(alternateUrl!, method, path, options, alternateLabel);
    } catch (fallbackError) {
      if (fallbackError instanceof OrbiTransportError && lastTransportError instanceof Error) {
        throw new OrbiTransportError(
          `ORBI ${baseLabel} and ${alternateLabel} APIs are unreachable. ${baseLabel}: ${lastTransportError.message}. ${alternateLabel}: ${fallbackError.message}`,
          fallbackError,
        );
      }
      throw fallbackError;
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
    primary: () => this.get<Record<string, unknown>>('/health', undefined, { fallbackSafeRead: false }),
    ready: () => this.get<Record<string, unknown>>('/ready', undefined, { fallbackSafeRead: false }),
    deep: () => this.get<Record<string, unknown>>('/health/deep', undefined, { fallbackSafeRead: false }),
    gateway: () => this.get<Record<string, unknown>>('/health', undefined, { gateway: true, fallbackSafeRead: false }),
  };

  auth = {
    login: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/login', body),
    session: () => this.get<OrbiApiResult<unknown>>('/v1/auth/session'),
    refresh: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/refresh', body),
    logout: () => this.post<OrbiApiResult<unknown>>('/v1/auth/logout'),
    bootstrapState: () => this.get<OrbiApiResult<unknown>>('/v1/auth/bootstrap-state'),
    bootstrapAdmin: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/bootstrap-admin', body),
    accountConfirmationInitiate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/account/confirmation/initiate', body),
    accountConfirmationComplete: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/account/confirmation/complete', body),
    otpInitiate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/otp/initiate', body),
    verifySensitiveAction: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/verify', body),
    passkeyRegisterStart: (body?: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/register/start', body || {}),
    passkeyRegisterFinish: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/register/finish', body),
    passkeyLoginStart: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/login/start', body),
    passkeyLoginFinish: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/passkey/login/finish', body),
    pinEnroll: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin/enroll', body),
    pinUpdate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin/update', body),
    pinLogin: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/auth/pin-login', body),
  };

  admin = {
    transactions: {
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/transactions', query),
      summary: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/transactions/summary', query),
      ledger: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/admin/transactions/${id}/ledger`),
      lock: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/lock`, body),
      audit: (id: string, body: TransactionAuditPayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/audit`, body),
      approve: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/approve`, body),
      approveAudited: (body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>('/v1/admin/transactions/approve-audited', body),
      reverse: (id: string, body: TransactionIssuePayload) => this.post<OrbiApiResult<unknown>>(`/v1/admin/transactions/${id}/reverse`, body),
    },
    users: {
      search: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/users/search', query),
      incompleteRegistrations: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/users/incomplete-registrations', query),
      registerManaged: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/users/register', body),
      updateStatus: (id: string, body: { status: string; reason: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/status`, body),
      updateProfile: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/users/${id}/profile`, body),
      permissionsPreview: (query: { role: string; status?: string }) => this.get<OrbiApiResult<unknown>>('/v1/admin/permissions/preview', query),
    },
    staff: {
      list: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/staff'),
      create: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/staff', body),
      update: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}`, body),
      resetPassword: (id: string, body: { password: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/staff/${id}/reset-password`, body),
      activity: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/admin/staff/${id}/activity`),
    },
    kyc: {
      requests: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/kyc/requests', query),
      review: (body: { requestId: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kyc/review', body),
    },
    identityCases: {
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/identity/cases', query),
      decide: (caseId: string, body: IdentityCaseDecisionPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>(
        `/v1/admin/identity/cases/${caseId}/decision`, body, { idempotencyKey },
      ),
    },
    wealth: {
      operations: () => this.get<OrbiApiResult<unknown>>('/v1/admin/wealth/operations'),
    },
    documents: {
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/documents', query),
      verify: (id: string, body: { status: string; rejection_reason?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/documents/${id}/verify`, body),
    },
    devices: {
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/devices', query),
      updateStatus: (id: string, body: { is_trusted?: boolean; status?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/devices/${id}/status`, body),
    },
    serviceAccess: {
      requests: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/service-access/requests', query),
      review: (id: string, body: { decision: 'APPROVED' | 'REJECTED'; review_note?: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/service-access/requests/${id}/review`, body),
      links: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/service-links', query),
      commissions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/service-commissions', query),
    },
    b2b: {
      riskDashboard: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/b2b/risk-dashboard', query),
      merchantSettlementReports: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/merchant-settlement-reports', query),
      generateMerchantSettlementReport: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/merchant-settlement-reports/generate', body),
      agentFloatControls: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/agent-float-controls', query),
      saveAgentFloatControl: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/agent-float-controls', body),
      agentFloatDashboard: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/agent-float-dashboard', query),
      commissionDisputes: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/commission-disputes', query),
      openCommissionDispute: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/commission-disputes', body),
      resolveCommissionDispute: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/b2b/commission-disputes/${id}`, body),
      organizationLimits: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/b2b/organization-limits', query),
      saveOrganizationLimit: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/b2b/organization-limits', body),
    },
    audit: {
      trail: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/audit-trail', query),
      riskAlerts: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/risk/alerts', query),
      geoHeatmap: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/geo-heatmap', query),
      liveGeo: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/live-geo', query),
      complianceNodeRiskDensity: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/compliance/node-zones/risk-density', query),
    },
    risk: {
      brokerNotifications: () => this.get<OrbiApiResult<unknown>>('/v1/admin/risk/broker-notifications'),
      saveBrokerNotifications: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/risk/broker-notifications', body),
    },
    operatorAlerts: {
      list: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/operator-alerts', query),
      markRead: (id: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-alerts/${id}/read`, {}),
      resolve: (id: string, body: { reason?: string }) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/operator-alerts/${id}/resolve`, body),
    },
    apiGatewaySecurity: {
      locks: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/admin/api-gateway/security/locks', query, { fallbackSafeRead: false }),
      releaseLock: (id: string, body: { reason: string }) => this.post<OrbiApiResult<unknown>>(`/v1/admin/api-gateway/security/locks/${id}/release`, body, { fallbackSafeRead: false }),
    },
    compliance: {
      zones: (query?: Record<string, unknown>) => this.get<OrbiApiResult<any[]>>('/v1/admin/compliance/zones', query),
    },
    support: {
      tickets: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/support-tickets', query),
      createTicket: (body: SupportTicketCreatePayload) => this.post<OrbiApiResult<unknown>>('/v1/admin/support-tickets', body),
      updateTicket: (id: string, body: SupportTicketUpdatePayload) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/support-tickets/${id}`, body),
      staffMessages: () => this.get<OrbiApiResult<unknown[]>>('/v1/admin/staff-messages'),
      sendStaffMessage: (body: { recipientId?: string; targetRole?: string; content: string; [key: string]: unknown }) => this.post<OrbiApiResult<unknown>>('/v1/admin/staff-messages', body),
      flagStaffMessage: (id: string) => this.patch<OrbiApiResult<unknown>>(`/v1/admin/staff-messages/${id}/flag`, {}),
    },
    messaging: {
      templates: (query?: Record<string, unknown>) => this.getWithEmptyFallback<OrbiApiResult<unknown[]>>('/v1/admin/messaging/templates', query),
      previewTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/templates/preview', body),
      previewAudience: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/audience/preview', body),
      sendTemplate: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/send-template', body),
      sendSystemSms: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/messaging/send-system-sms', body),
    },
    reconciliation: {
      run: (body: { reason: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/reconciliation/run', body),
      reports: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/admin/reconciliation/reports', query),
    },
    config: {
      ledger: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/ledger'),
      saveLedger: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/ledger', body),
      commissions: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/commissions'),
      saveCommissions: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/commissions', body),
      fxRates: () => this.get<OrbiApiResult<unknown>>('/v1/admin/config/fx-rates'),
      saveFxRates: (body: Record<string, number>) => this.post<OrbiApiResult<unknown>>('/v1/admin/config/fx-rates', body),
      bootstrapPreview: (body: Omit<AdminConfigBootstrapPayload, 'mode'>) => this.post<OrbiApiResult<unknown>>('/api/admin/config/bootstrap', { ...body, mode: 'preview' }),
      bootstrapCommit: (body: Omit<AdminConfigBootstrapPayload, 'mode'>) => this.post<OrbiApiResult<unknown>>('/api/admin/config/bootstrap', { ...body, mode: 'commit' }),
    },
    providers: {
      partners: () => this.get<OrbiApiResult<unknown[]>>('/api/admin/partners'),
      createPartner: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/partners', body),
      updatePartner: (id: string, body: unknown) => this.put<OrbiApiResult<unknown>>(`/api/admin/partners/${id}`, body),
      deletePartner: (id: string) => this.delete<OrbiApiResult<unknown>>(`/api/admin/partners/${id}`),
      routingRules: () => this.get<OrbiApiResult<unknown[]>>('/api/admin/provider-routing-rules'),
      createRoutingRule: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/provider-routing-rules', body),
      updateRoutingRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/provider-routing-rules/${id}`, body),
      deleteRoutingRule: (id: string) => this.delete<OrbiApiResult<unknown>>(`/api/admin/provider-routing-rules/${id}`),
      platformFees: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/platform-fees', query),
      createPlatformFee: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/platform-fees', body),
      updatePlatformFee: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/platform-fees/${id}`, body),
      institutionalAccounts: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/api/admin/institutional-payment-accounts', query),
      createInstitutionalAccount: (body: unknown) => this.post<OrbiApiResult<unknown>>('/api/admin/institutional-payment-accounts', body),
      updateInstitutionalAccount: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/api/admin/institutional-payment-accounts/${id}`, body),
      discoverObpPaymentCapabilities: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/api/admin/payment-gateway/obp/payment-capabilities', query),
    },
    kms: {
      health: () => this.get<OrbiApiResult<unknown>>('/v1/admin/kms/health'),
      diagnose: (body: { masterKey?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kms/diagnose', body),
      rewrap: (body: { confirm: 'REWRAP_KEYS'; newMasterKey?: string }) => this.post<OrbiApiResult<unknown>>('/v1/admin/kms/rewrap', body),
    },
  };

  monitor = {
    operationalHealth: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/operational-health', undefined, { monitor: true, fallbackSafeRead: false }),
    operationalMetrics: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/operational-metrics', undefined, { monitor: true, fallbackSafeRead: false }),
    prometheusMetrics: () => this.get<string>('/api/admin/monitor/operational-metrics/prometheus', undefined, { monitor: true, fallbackSafeRead: false }),
    snapshotMetrics: () => this.post<OrbiApiResult<unknown>>('/api/admin/monitor/operational-metrics/snapshot', {}, { monitor: true }),
    ledgerHealth: () => this.get<OrbiApiResult<unknown>>('/api/admin/monitor/ledger-health', undefined, { monitor: true, fallbackSafeRead: false }),
    walletForensics: (walletId: string) => this.get<OrbiApiResult<unknown>>(`/api/admin/monitor/wallet-forensics/${walletId}`, undefined, { monitor: true, fallbackSafeRead: false }),
  };

  finance = {
    dashboard: () => this.get<OrbiApiResult<unknown>>('/v1/dashboard'),
    userDashboard: () => this.get<OrbiApiResult<unknown>>('/v1/user/dashboard'),
    wallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets'),
    createWallet: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wallets', body),
    deleteWallet: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/wallets/${id}`),
    lockWallet: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wallets/${id}/lock`, body),
    unlockWallet: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wallets/${id}/unlock`, body),
    linkedWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets/linked'),
    sovereignWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wallets/sovereign'),
    paymentMethods: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/payment-methods', query),
    previewTransaction: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/transactions/preview', body),
    settleTransaction: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/transactions/settle', body, { idempotencyKey }),
    transactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/transactions', query),
    receipt: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/transactions/${id}/receipt`),
    fxQuote: (query: { from: string; to: string; amount: number | string }) => this.get<OrbiApiResult<unknown>>('/v1/fx/quote', query),
  };

  commerce = {
    merchantCategories: () => this.get<OrbiApiResult<unknown[]>>('/v1/merchants/categories'),
    merchants: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchants', query),
    createMerchantAccount: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/merchants/accounts', body),
    myMerchantAccount: () => this.get<OrbiApiResult<unknown>>('/v1/merchants/accounts/my'),
    merchantAccount: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/merchants/accounts/${id}`),
    updateMerchantSettlement: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/merchants/accounts/${id}/settlement`, body),
    merchantTransactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/transactions', query),
    merchantWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/wallets'),
    registerMerchantCustomer: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/merchant/customers/register', body),
    merchantCustomers: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/merchant/customers', query),
    merchantPaymentPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/merchant/payments/preview', body),
    merchantPaymentSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/merchant/payments/settle', body, { idempotencyKey }),
    orbiPayPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/payments/orbi-pay/preview', body),
    orbiPaySettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/payments/orbi-pay/settle', body, { idempotencyKey }),
    billProviders: () => this.get<OrbiApiResult<unknown[]>>('/v1/payments/bills/providers'),
    billPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/payments/bills/preview', body),
    billSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/payments/bills/settle', body, { idempotencyKey }),
    agentTransactions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/transactions', query),
    agentWallets: () => this.get<OrbiApiResult<unknown[]>>('/v1/agent/wallets'),
    agentLookup: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown>>('/v1/agent/lookup', query),
    registerAgentCustomer: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/agent/customers/register', body),
    agentCustomers: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/customers', query),
    agentCommissions: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/agent/commissions', query),
    agentCashDepositPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/deposit/preview', body),
    agentCashDepositSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/deposit/settle', body, { idempotencyKey }),
    agentCashWithdrawPreview: (body: PaymentIntentPayload) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/withdraw/preview', body),
    agentCashWithdrawSettle: (body: PaymentIntentPayload, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/agent/cash/withdraw/settle', body, { idempotencyKey }),
  };

  externalFunds = {
    preview: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/preview', body),
    createDepositIntent: (body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/deposit-intents', body, { idempotencyKey }),
    settle: (body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>('/v1/external-funds/settle', body, { idempotencyKey }),
    movements: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/external-funds/movements', query),
    movement: (id: string) => this.get<OrbiApiResult<unknown>>(`/v1/external-funds/movements/${id}`),
  };

  gateway = {
    providers: () => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/providers'),
    initiatePayment: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/gateway/payment/initiate', body),
    settlePayment: (orderId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/payment/${orderId}/settle`, body),
    refundPayment: (orderId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/payment/${orderId}/refund`, body),
    orders: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/orders', query),
    order: (orderId: string) => this.get<OrbiApiResult<unknown>>(`/v1/gateway/order/${orderId}`),
    settlementStatus: (settlementId: string) => this.get<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/status`),
    confirmSettlement: (settlementId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/confirm`, body),
    disputeSettlement: (settlementId: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/gateway/settlement/${settlementId}/dispute`, body),
    settlements: (query?: Record<string, unknown>) => this.get<OrbiApiResult<unknown[]>>('/v1/gateway/settlements', query),
    schedulerHealth: () => this.get<OrbiApiResult<unknown>>('/v1/gateway/scheduler/health'),
  };

  wealth = {
    summary: () => this.get<OrbiApiResult<unknown>>('/v1/wealth/summary'),
    goals: () => this.get<OrbiApiResult<unknown[]>>('/v1/goals'),
    createGoal: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/goals', body),
    updateGoal: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/goals/${id}`, body),
    deleteGoal: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/goals/${id}`),
    allocateGoal: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/goals/${id}/allocate`, body),
    withdrawGoal: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/goals/${id}/withdraw`, body),
    billReserves: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/bill-reserves'),
    createBillReserve: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/bill-reserves', body),
    updateBillReserve: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/bill-reserves/${id}`, body),
    deleteBillReserve: (id: string) => this.delete<OrbiApiResult<unknown>>(`/v1/wealth/bill-reserves/${id}`),
    sharedPots: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-pots'),
    createSharedPot: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/shared-pots', body),
    updateSharedPot: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}`, body),
    sharedPotMembers: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-pots/${id}/members`),
    sharedPotInvitations: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-pots/${id}/invitations`),
    mySharedPotInvitations: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-pot-invitations'),
    inviteSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/invitations`, body),
    respondSharedPotInvitation: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pot-invitations/${id}/respond`, body),
    contributeSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/contribute`, body),
    withdrawSharedPot: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-pots/${id}/withdraw`, body),
    sharedBudgets: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-budgets'),
    createSharedBudget: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/shared-budgets', body),
    updateSharedBudget: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}`, body),
    sharedBudgetMembers: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/members`),
    sharedBudgetTransactions: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/transactions`),
    sharedBudgetInvitations: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/invitations`),
    mySharedBudgetInvitations: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/shared-budget-invitations'),
    inviteSharedBudget: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/invitations`, body),
    respondSharedBudgetInvitation: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budget-invitations/${id}/respond`, body),
    sharedBudgetApprovals: (id: string) => this.get<OrbiApiResult<unknown[]>>(`/v1/wealth/shared-budgets/${id}/approvals`),
    respondSharedBudgetApproval: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budget-approvals/${id}/respond`, body),
    sharedBudgetSpendPreview: (id: string, body: unknown) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/spend/preview`, body),
    sharedBudgetSpendSettle: (id: string, body: unknown, idempotencyKey: string) => this.post<OrbiApiResult<unknown>>(`/v1/wealth/shared-budgets/${id}/spend/settle`, body, { idempotencyKey }),
    allocationRules: () => this.get<OrbiApiResult<unknown[]>>('/v1/wealth/allocation-rules'),
    createAllocationRule: (body: unknown) => this.post<OrbiApiResult<unknown>>('/v1/wealth/allocation-rules', body),
    updateAllocationRule: (id: string, body: unknown) => this.patch<OrbiApiResult<unknown>>(`/v1/wealth/allocation-rules/${id}`, body),
  };
}

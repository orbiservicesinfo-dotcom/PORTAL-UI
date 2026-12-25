import { Provider, Transaction, User, SystemHealth } from '../types';

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? value as Record<string, any> : {};

export const unwrapData = <T = unknown>(payload: unknown): T => {
  const root = asRecord(payload);
  const data = root.data ?? root.result ?? root.items ?? root.rows ?? payload;
  return data as T;
};

export const toArray = <T = unknown>(payload: unknown): T[] => {
  const data = unwrapData<unknown>(payload);
  if (Array.isArray(data)) return data as T[];
  const record = asRecord(data);
  for (const key of ['data', 'items', 'rows', 'results', 'transactions', 'users', 'wallets', 'providers']) {
    if (Array.isArray(record[key])) return record[key] as T[];
  }
  return [];
};

const normalizeStatus = (status: unknown, fallback = 'pending') =>
  String(status || fallback).toLowerCase();

const normalizeTxStatus = (status: unknown): Transaction['status'] => {
  const value = normalizeStatus(status, 'pending');
  if (['settled', 'verified', 'failed', 'reversed', 'pending'].includes(value)) return value as Transaction['status'];
  if (['completed', 'success', 'posted'].includes(value)) return 'settled';
  if (['processing', 'created', 'initialized'].includes(value)) return 'pending';
  return 'failed';
};

const normalizeTxType = (value: unknown): Transaction['type'] => {
  const type = normalizeStatus(value, 'transfer');
  if (['deposit', 'withdrawal', 'transfer', 'fee', 'fx'].includes(type)) return type as Transaction['type'];
  if (type.includes('deposit') || type.includes('collection')) return 'deposit';
  if (type.includes('withdraw') || type.includes('payout') || type.includes('disbursement')) return 'withdrawal';
  if (type.includes('fee')) return 'fee';
  if (type.includes('fx') || type.includes('conversion')) return 'fx';
  return 'transfer';
};

export const normalizeTransaction = (input: unknown): Transaction => {
  const row = asRecord(input);
  const metadata = asRecord(row.metadata);
  return {
    id: String(row.id ?? row.transaction_id ?? row.transactionId ?? row.reference ?? 'tx-unknown'),
    sourceWalletId: String(row.sourceWalletId ?? row.source_wallet_id ?? row.source_wallet ?? row.from_wallet_id ?? metadata.sourceWalletId ?? 'SYS-IN'),
    targetWalletId: String(row.targetWalletId ?? row.target_wallet_id ?? row.target_wallet ?? row.to_wallet_id ?? metadata.targetWalletId ?? 'SYS-OUT'),
    type: normalizeTxType(row.type ?? row.transaction_type ?? row.flow_code ?? row.operation_type),
    amount: Number(row.amount ?? row.total_amount ?? row.value ?? row.gross_amount ?? 0),
    currency: String(row.currency ?? row.source_currency ?? row.settlement_currency ?? 'USD').toUpperCase(),
    status: normalizeTxStatus(row.status ?? row.transaction_status ?? row.state),
    timestamp: String(row.timestamp ?? row.created_at ?? row.createdAt ?? row.updated_at ?? new Date().toISOString()),
  };
};

export const normalizeUser = (input: unknown): User => {
  const row = asRecord(input);
  const profile = asRecord(row.profile);
  const firstName = row.first_name ?? row.firstName ?? profile.first_name ?? '';
  const lastName = row.last_name ?? row.lastName ?? profile.last_name ?? '';
  const fullName = row.name ?? row.full_name ?? row.fullName ?? [firstName, lastName].filter(Boolean).join(' ');
  const status = normalizeStatus(row.status ?? row.account_status ?? row.kyc_status, 'pending');
  return {
    id: String(row.id ?? row.user_id ?? row.customer_id ?? row.actor_id ?? 'user-unknown'),
    name: String(fullName || row.email || row.phone || 'Unknown User'),
    email: String(row.email ?? profile.email ?? row.phone ?? 'no-email@orbifinancial.com'),
    status: status === 'active' || status === 'approved' ? 'active' : status === 'blocked' || status === 'frozen' || status === 'suspended' ? 'suspended' : 'pending',
    statusReason: row.status_reason ? String(row.status_reason) : undefined,
    statusReasonCode: row.status_reason_code ? String(row.status_reason_code) : undefined,
    statusChangedAt: row.status_changed_at ? String(row.status_changed_at) : undefined,
    statusChangedBy: row.status_changed_by ? String(row.status_changed_by) : undefined,
    joinedAt: String(row.joinedAt ?? row.created_at ?? row.createdAt ?? new Date().toISOString()),
    lastLogin: String(row.lastLogin ?? row.last_login_at ?? row.updated_at ?? new Date().toISOString()),
  };
};

export const normalizeProvider = (input: unknown): Provider => {
  const row = asRecord(input);
  const meta = asRecord(row.providerMetadata ?? row.provider_metadata ?? row.metadata);
  const status = String(row.status ?? 'INACTIVE').toUpperCase();
  const type = String(row.type ?? row.provider_type ?? meta.rail ?? 'mobile_money').toLowerCase();
  return {
    providerCode: String(row.providerCode ?? row.provider_code ?? row.code ?? row.id ?? 'PROVIDER'),
    name: String(row.name ?? row.provider_name ?? row.display_name ?? row.providerCode ?? 'Provider'),
    type: type.includes('card') ? 'card_gateway' : type.includes('bank') ? 'bank' : type.includes('crypto') ? 'crypto' : type.includes('wallet') ? 'wallet' : 'mobile_money',
    status: status === 'ACTIVE' ? 'ACTIVE' : status === 'DEGRADED' || status === 'MAINTENANCE' ? 'DEGRADED' : 'INACTIVE',
    logicType: String(row.logicType ?? row.logic_type ?? 'GENERIC_REST').toUpperCase() as Provider['logicType'],
    apiBaseUrl: String(row.apiBaseUrl ?? row.api_base_url ?? meta.apiBaseUrl ?? meta.service_root ?? 'Configured in backend vault'),
    supportedCurrencies: Array.isArray(row.supportedCurrencies)
      ? row.supportedCurrencies.map(String)
      : Array.isArray(row.supported_currencies)
        ? row.supported_currencies.map(String)
        : Array.isArray(meta.currencies)
          ? meta.currencies.map(String)
          : [],
  };
};

export const normalizeWallet = (input: unknown) => {
  const row = asRecord(input);
  const meta = asRecord(row.metadata);
  const owner = row.ownerId ?? row.owner_id ?? row.user_id ?? row.customer_id ?? row.actor_id ?? row.registry_id ?? 'UNKNOWN';
  const type = String(row.type ?? row.wallet_type ?? row.classification ?? 'CONSUMER').toUpperCase();
  return {
    id: String(row.id ?? row.wallet_id ?? row.walletId ?? 'wallet-unknown'),
    ownerId: String(owner),
    entity: String(row.entity ?? row.owner_name ?? row.name ?? row.label ?? owner),
    type,
    status: String(row.status ?? row.wallet_status ?? (row.is_locked ? 'LOCKED' : 'ACTIVE')).toUpperCase(),
    isLocked: Boolean(row.isLocked ?? row.is_locked ?? row.locked ?? false),
    lockReason: row.lockReason ?? row.lock_reason ?? meta.lockReason ?? meta.lock_reason,
    lockedAt: row.lockedAt ?? row.locked_at ?? meta.lockedAt ?? meta.locked_at,
    balance: Number(row.balance ?? row.available_balance ?? row.ledger_balance ?? row.current_balance ?? 0),
    currency: String(row.currency ?? row.currency_code ?? 'USD').toUpperCase(),
  };
};

export const normalizeHealth = (input: unknown): SystemHealth => {
  const row = asRecord(unwrapData(input));
  const online = String(row.status ?? '').toUpperCase() === 'ONLINE' || row.ok === true;
  return {
    status: online ? 'healthy' : row.status ? 'degraded' : 'down',
    uptime: Number(row.uptime ?? 0),
    activeNodes: online ? 1 : 0,
    lastDeployed: String(row.ts ? new Date(Number(row.ts)).toISOString() : row.lastDeployed ?? new Date().toISOString()),
    version: String(row.version ?? 'unknown'),
    activeCloud: 'Primary',
  };
};

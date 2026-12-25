import { SystemHealth, Transaction, User, AuditLog, Provider, Role, Permission } from './types';

export const mockHealth: SystemHealth = {
  status: 'healthy',
  uptime: 99.998,
  activeNodes: 142,
  lastDeployed: '2026-12-20T18:00:00Z',
  version: 'v4.12.0-rc2',
  activeCloud: 'Primary',
};

export const chartData = [
  { time: '00:00', volume: 1.2, risk: 2 },
  { time: '04:00', volume: 1.5, risk: 1 },
  { time: '08:00', volume: 4.8, risk: 5 },
  { time: '12:00', volume: 8.2, risk: 4 },
  { time: '16:00', volume: 6.1, risk: 8 },
  { time: '20:00', volume: 3.4, risk: 3 },
  { time: '24:00', volume: 2.1, risk: 2 },
];

export const mockTransactions: Transaction[] = [
  {
    id: 'TXN-984210',
    sourceWalletId: 'WLT-INST-882',
    targetWalletId: 'WLT-CORP-441',
    type: 'transfer',
    amount: 245000,
    currency: 'USD',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 4).toISOString(),
  },
  {
    id: 'TXN-984209',
    sourceWalletId: 'WLT-CORP-441',
    targetWalletId: 'WLT-MERCH-109',
    type: 'transfer',
    amount: 18500,
    currency: 'USD',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'TXN-984208',
    sourceWalletId: 'WLT-RETAIL-554',
    targetWalletId: 'SYS-OUT',
    type: 'withdrawal',
    amount: 3200,
    currency: 'EUR',
    status: 'verified',
    timestamp: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
  },
  {
    id: 'TXN-984207',
    sourceWalletId: 'WLT-GLOBAL-012',
    targetWalletId: 'WLT-TREASURY-01',
    type: 'fx',
    amount: 50000,
    currency: 'GBP',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
  },
  {
    id: 'TXN-984206',
    sourceWalletId: 'WLT-SUSP-991',
    targetWalletId: 'WLT-INST-882',
    type: 'transfer',
    amount: 142000,
    currency: 'USD',
    status: 'failed',
    timestamp: new Date(Date.now() - 1000 * 60 * 55).toISOString(),
  },
  {
    id: 'TXN-984205',
    sourceWalletId: 'SYS-IN',
    targetWalletId: 'WLT-RETAIL-302',
    type: 'deposit',
    amount: 9800,
    currency: 'USD',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 75).toISOString(),
  },
  {
    id: 'TXN-984204',
    sourceWalletId: 'WLT-MERCH-880',
    targetWalletId: 'SYS-OUT',
    type: 'withdrawal',
    amount: 67400,
    currency: 'USD',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
  },
  {
    id: 'TXN-984203',
    sourceWalletId: 'WLT-CORP-441',
    targetWalletId: 'WLT-ESCROW-09',
    type: 'transfer',
    amount: 120000,
    currency: 'USD',
    status: 'verified',
    timestamp: new Date(Date.now() - 1000 * 60 * 115).toISOString(),
  },
  {
    id: 'TXN-984202',
    sourceWalletId: 'WLT-RETAIL-901',
    targetWalletId: 'WLT-CORP-441',
    type: 'transfer',
    amount: 450,
    currency: 'USD',
    status: 'settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 140).toISOString(),
  },
  {
    id: 'TXN-984201',
    sourceWalletId: 'WLT-TEST-004',
    targetWalletId: 'WLT-MERCH-109',
    type: 'transfer',
    amount: 15000,
    currency: 'USD',
    status: 'reversed',
    timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
];

export const mockUsers: User[] = [
  {
    id: 'USR-8910',
    name: 'Alexander Wright',
    email: 'a.wright@apexholdings.org',
    status: 'active',
    joinedAt: '2025-01-14T10:00:00Z',
    lastLogin: '2026-12-20T21:40:00Z',
  },
  {
    id: 'USR-8911',
    name: 'Elena Rostova',
    email: 'elena.rostova@orbi-network.eu',
    status: 'active',
    joinedAt: '2025-03-22T08:15:00Z',
    lastLogin: '2026-12-20T20:12:00Z',
  },
  {
    id: 'USR-8912',
    name: 'Marcus Chen',
    email: 'marcus.chen@pacifictreasury.sg',
    status: 'active',
    joinedAt: '2025-06-11T14:30:00Z',
    lastLogin: '2026-12-20T19:55:00Z',
  },
  {
    id: 'USR-8913',
    name: 'Sarah Al-Mansoor',
    email: 's.mansoor@gulfsettlements.ae',
    status: 'active',
    joinedAt: '2025-08-05T09:00:00Z',
    lastLogin: '2026-12-20T18:20:00Z',
  },
  {
    id: 'USR-8914',
    name: 'David K. Ochieng',
    email: 'david.o@nairobiliquidity.ke',
    status: 'pending',
    joinedAt: '2026-12-19T11:45:00Z',
    lastLogin: '2026-12-19T11:45:00Z',
  },
  {
    id: 'USR-8915',
    name: 'Cipher Trace Inc',
    email: 'security@ciphertrace-flagged.io',
    status: 'suspended',
    statusReason: 'Sanctions and velocity anomaly threshold breached',
    joinedAt: '2025-11-01T16:20:00Z',
    lastLogin: '2026-12-15T04:10:00Z',
  },
];

export const mockWallets = [
  { id: 'WLT-INST-882', userId: 'USR-8910', currency: 'USD', balance: 4850000.5, status: 'active', type: 'INSTITUTIONAL' },
  { id: 'WLT-CORP-441', userId: 'USR-8911', currency: 'USD', balance: 1240320.0, status: 'active', type: 'CORPORATE' },
  { id: 'WLT-RETAIL-554', userId: 'USR-8912', currency: 'EUR', balance: 89200.75, status: 'active', type: 'RESERVE' },
  { id: 'WLT-GLOBAL-012', userId: 'USR-8913', currency: 'GBP', balance: 640000.0, status: 'active', type: 'CLEARING' },
  { id: 'WLT-MERCH-109', userId: 'USR-8914', currency: 'USD', balance: 412000.25, status: 'active', type: 'MERCHANT' },
  { id: 'WLT-SUSP-991', userId: 'USR-8915', currency: 'USD', balance: 142000.0, status: 'frozen', type: 'RESTRICTED' },
];

export const mockStaff = [
  { id: 'STF-001', name: 'Devin Vance', email: 'vance@orbi.finance', role: 'SUPER_ADMIN', status: 'ACTIVE', lastActive: 'Just now' },
  { id: 'STF-002', name: 'Sophia Thorne', email: 'thorne.risk@orbi.finance', role: 'RISK_OFFICER', status: 'ACTIVE', lastActive: '5m ago' },
  { id: 'STF-003', name: 'Carlos Mendez', email: 'mendez.audit@orbi.finance', role: 'AUDIT', status: 'ACTIVE', lastActive: '18m ago' },
  { id: 'STF-004', name: 'Hannah Schmidt', email: 'schmidt.ops@orbi.finance', role: 'IT', status: 'ACTIVE', lastActive: '1h ago' },
  { id: 'STF-005', name: 'Liam Gallagher', email: 'liam.ledger@orbi.finance', role: 'ACCOUNTANT', status: 'ACTIVE', lastActive: '3h ago' },
];

export const mockAuditLogs: AuditLog[] = [
  {
    id: 'LOG-55102',
    timestamp: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
    eventType: 'security',
    action: 'POLICY_RELOAD_SUCCESS',
    actorId: 'STF-001',
    actorRole: 'SUPER_ADMIN',
    targetId: 'KMS_CLUSTER_US_EAST',
    status: 'SUCCESS',
    riskSensitivity: 'LOW',
    traceId: 'trc_sec_881920',
  },
  {
    id: 'LOG-55101',
    timestamp: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    eventType: 'money_movement',
    action: 'SETTLEMENT_BATCH_COMPLETED',
    actorId: 'SYS_AUTOMATION',
    actorRole: 'SYSTEM',
    targetId: 'BATCH_20261220_08',
    status: 'SUCCESS',
    riskSensitivity: 'MEDIUM',
    traceId: 'trc_stl_441209',
  },
  {
    id: 'LOG-55100',
    timestamp: new Date(Date.now() - 1000 * 60 * 32).toISOString(),
    eventType: 'governance',
    action: 'OPERATOR_PERMISSION_ASSIGNED',
    actorId: 'STF-001',
    actorRole: 'SUPER_ADMIN',
    targetId: 'STF-002',
    status: 'SUCCESS',
    riskSensitivity: 'HIGH',
    traceId: 'trc_gov_991822',
  },
  {
    id: 'LOG-55099',
    timestamp: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
    eventType: 'auth',
    action: 'STAFF_PKCE_SIGNIN',
    actorId: 'STF-002',
    actorRole: 'RISK_OFFICER',
    status: 'SUCCESS',
    riskSensitivity: 'LOW',
    traceId: 'trc_auth_220914',
  },
];

export const mockDevices = [
  { id: 'DEV-001', name: 'SecOps Workstation 01', ip: '10.240.10.12', fingerprint: 'fp_sha256_88ef01bc', is_trusted: true, status: 'ACTIVE', lastUsed: 'Just now' },
  { id: 'DEV-002', name: 'Treasury Mac Studio', ip: '10.240.10.15', fingerprint: 'fp_sha256_44ab92d1', is_trusted: true, status: 'ACTIVE', lastUsed: '12m ago' },
  { id: 'DEV-003', name: 'Mobile Sentinel Node', ip: '198.51.100.82', fingerprint: 'fp_sha256_10cb88ef', is_trusted: false, status: 'PENDING_REVIEW', lastUsed: '45m ago' },
];

export const mockProviders: Provider[] = [
  { providerCode: 'PRV-FEDNOW', name: 'Federal Reserve FedNow', type: 'bank', status: 'ACTIVE', logicType: 'GENERIC_REST', apiBaseUrl: 'https://api.fednow.example.org', supportedCurrencies: ['USD'] },
  { providerCode: 'PRV-SEPA-INST', name: 'EBA Clearing RT1 / SEPA Instant', type: 'bank', status: 'ACTIVE', logicType: 'GENERIC_REST', apiBaseUrl: 'https://rt1.ebaclearing.eu', supportedCurrencies: ['EUR'] },
  { providerCode: 'PRV-SWIFT-GPI', name: 'SWIFT gpi Institutional Cross-Border', type: 'bank', status: 'ACTIVE', logicType: 'CUSTOM', apiBaseUrl: 'https://api.swift.com/gpi/v2', supportedCurrencies: ['USD', 'EUR', 'GBP'] },
  { providerCode: 'PRV-CHAPS', name: 'Bank of England RTGS / CHAPS', type: 'bank', status: 'ACTIVE', logicType: 'GENERIC_REST', apiBaseUrl: 'https://rtgs.bankofengland.co.uk', supportedCurrencies: ['GBP'] },
];

export const mockSupportTickets = [
  { id: 'TCK-2026-081', userEmail: 'treasury@apexholdings.org', subject: 'Inbound RTGS Wire Confirmation #88910', priority: 'HIGH', status: 'OPEN', createdAt: '2026-12-20T19:30:00Z' },
  { id: 'TCK-2026-080', userEmail: 'compliance@orbi-network.eu', subject: 'Corporate Tier-3 KYC Corporate Structure Upload', priority: 'MEDIUM', status: 'IN_REVIEW', createdAt: '2026-12-20T17:15:00Z' },
  { id: 'TCK-2026-079', userEmail: 'finance@pacifictreasury.sg', subject: 'Cross-Currency Margin Settlement Window Query', priority: 'LOW', status: 'RESOLVED', createdAt: '2026-12-20T14:00:00Z' },
];

export const mockIdentityCases = [
  { id: 'IDC-991', userId: 'USR-8914', name: 'David K. Ochieng', tier: 'TIER_3_INSTITUTIONAL', status: 'PENDING_DOCUMENT_VERIFICATION', riskScore: 12, submittedAt: '2026-12-19T11:45:00Z' },
  { id: 'IDC-990', userId: 'USR-8911', name: 'Elena Rostova', tier: 'TIER_3_INSTITUTIONAL', status: 'VERIFIED', riskScore: 4, submittedAt: '2025-03-22T08:15:00Z' },
  { id: 'IDC-989', userId: 'USR-8915', name: 'Cipher Trace Inc', tier: 'TIER_1_BASIC', status: 'REJECTED_AML_MATCH', riskScore: 92, submittedAt: '2025-11-01T16:20:00Z' },
];

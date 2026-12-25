import type {
  AccessGrants,
  BranchAccessLevel,
  BranchRecord,
  DepartmentRecord,
  Permission,
  Role,
  ViewState,
  WorkerBranchAssignment,
} from '../types';

export type MoneyDomain = 'CUSTOMER_OPS' | 'PLATFORM_FINANCE' | 'PLATFORM_GOV' | 'SHARED';

export const MONEY_DOMAIN_META: Record<
  MoneyDomain,
  { label: string; shortLabel: string; description: string }
> = {
  CUSTOMER_OPS: {
    label: 'Customer & User Services',
    shortLabel: 'Customer Ops',
    description: 'Safeguarded customer profiles, wallets, support, KYC, risk holds, and disputes.',
  },
  PLATFORM_FINANCE: {
    label: 'Platform Finance & Treasury',
    shortLabel: 'Platform Finance',
    description: 'ORBI-owned capital, General Ledger, AP/AR, bank reconciliation, FX, fees, and corporate wealth.',
  },
  PLATFORM_GOV: {
    label: 'Governance & Infrastructure',
    shortLabel: 'Governance & Ops',
    description: 'Staff lifecycle, provider routing, gateways, security controls, and audit exports.',
  },
  SHARED: {
    label: 'Shared Workspace',
    shortLabel: 'Workspace',
    description: 'Role-scoped landing overview.',
  },
};

export interface RoleMeta {
  role: Role;
  label: string;
  shortLabel: string;
  ownerName: string;
  description: string;
  clearance: string;
  primaryDomain: MoneyDomain;
  scopeLabel: string;
}

export const ROLE_META: Record<Role, RoleMeta> = {
  SUPER_ADMIN: {
    role: 'SUPER_ADMIN',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    ownerName: 'Elena Vance',
    description: 'Platform management, finance, and access control',
    clearance: 'Super Admin',
    primaryDomain: 'PLATFORM_FINANCE',
    scopeLabel: 'Super Admin',
  },
  ADMIN: {
    role: 'ADMIN',
    label: 'Platform Admin',
    shortLabel: 'Admin',
    ownerName: 'David Park',
    description: 'Daily operations, approvals, and staff oversight',
    clearance: 'Platform Admin',
    primaryDomain: 'PLATFORM_FINANCE',
    scopeLabel: 'Operations',
  },
  ACCOUNTANT: {
    role: 'ACCOUNTANT',
    label: 'Treasury & Accounting',
    shortLabel: 'Treasury',
    ownerName: 'Marcus Chen',
    description: 'Ledger, reconciliation, statements, FX & fees',
    clearance: 'Finance',
    primaryDomain: 'PLATFORM_FINANCE',
    scopeLabel: 'Finance',
  },
  RISK_OFFICER: {
    role: 'RISK_OFFICER',
    label: 'Risk & Compliance',
    shortLabel: 'Risk',
    ownerName: 'Sophia Thorne',
    description: 'Holds, KYC verification, disputes & reviews',
    clearance: 'Risk',
    primaryDomain: 'CUSTOMER_OPS',
    scopeLabel: 'Risk',
  },
  CUSTOMER_CARE: {
    role: 'CUSTOMER_CARE',
    label: 'Customer Care',
    shortLabel: 'Care',
    ownerName: 'Amira Hassan',
    description: 'Customer profiles, support cases & KYC checks',
    clearance: 'Support',
    primaryDomain: 'CUSTOMER_OPS',
    scopeLabel: 'Support',
  },
  IT: {
    role: 'IT',
    label: 'Infrastructure & Ops',
    shortLabel: 'Infra',
    ownerName: 'Hannah Schmidt',
    description: 'Provider routing, runbooks & system health',
    clearance: 'Technical',
    primaryDomain: 'PLATFORM_GOV',
    scopeLabel: 'Infrastructure',
  },
  AUDIT: {
    role: 'AUDIT',
    label: 'Internal Audit',
    shortLabel: 'Audit',
    ownerName: 'Claire Moreau',
    description: 'Read-only review of ledgers, activity & exports',
    clearance: 'Audit',
    primaryDomain: 'PLATFORM_GOV',
    scopeLabel: 'Audit',
  },
  FRAUD: {
    role: 'FRAUD',
    label: 'Fraud Operations',
    shortLabel: 'Fraud',
    ownerName: 'Victor Okafor',
    description: 'Holds, freezes, device trust & fraud triage',
    clearance: 'Security',
    primaryDomain: 'CUSTOMER_OPS',
    scopeLabel: 'Fraud Ops',
  },
  HUMAN_RESOURCE: {
    role: 'HUMAN_RESOURCE',
    label: 'People & Access',
    shortLabel: 'HR',
    ownerName: 'Nadia Patel',
    description: 'Staff onboarding and team access',
    clearance: 'People',
    primaryDomain: 'PLATFORM_GOV',
    scopeLabel: 'People',
  },
  MARKETING: {
    role: 'MARKETING',
    label: 'Communications',
    shortLabel: 'Comms',
    ownerName: 'Lucas Rivera',
    description: 'Messaging templates & announcements',
    clearance: 'Comms',
    primaryDomain: 'CUSTOMER_OPS',
    scopeLabel: 'Comms',
  },
};

const ALL_PERMISSIONS: Permission[] = [
  'auth.login', 'auth.logout', 'auth.refresh', 'auth.pwd_reset',
  'user.read', 'user.update', 'user.freeze',
  'wallet.read', 'wallet.create', 'wallet.update', 'wallet.delete', 'wallet.credit', 'wallet.debit', 'wallet.freeze',
  'transaction.create', 'transaction.view', 'transaction.verify', 'transaction.reverse', 'transaction.delete',
  'ledger.read', 'ledger.write',
  'admin.approve', 'admin.freeze', 'admin.audit.read', 'admin.user.manage',
  'staff.read', 'staff.write',
  'provider.read', 'provider.write',
  'institutional_account.read', 'institutional_account.write',
  'provider_routing.read', 'provider_routing.write',
  'config.ledger.read', 'config.ledger.write', 'config.fx.read', 'config.fx.write', 'config.commissions.read', 'config.commissions.write',
  'reconciliation.read', 'reconciliation.run',
  'device.read', 'device.trust.manage',
  'kyc.review', 'document.review', 'service_access.review',
  'system.wallet.credit', 'system.wallet.debit',
  'merchant.read', 'merchant.create', 'merchant.update', 'merchant.settlement',
  'agent.cash.deposit', 'agent.cash.withdraw', 'agent.float.manage',
  'goal.read', 'goal.create', 'goal.update', 'goal.delete',
  'category.read', 'category.create', 'category.update', 'category.delete',
  'task.read', 'task.create', 'task.update', 'task.delete',
  'portal.announcements.read', 'portal.announcements.write',
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'user.update', 'user.freeze',
    'wallet.read', 'wallet.update', 'wallet.credit', 'wallet.debit', 'wallet.freeze',
    'transaction.view', 'transaction.verify', 'transaction.reverse',
    'ledger.read', 'ledger.write',
    'admin.approve', 'admin.freeze', 'admin.audit.read', 'admin.user.manage',
    'staff.read', 'staff.write',
    'provider.read', 'provider.write',
    'institutional_account.read', 'institutional_account.write',
    'provider_routing.read', 'provider_routing.write',
    'config.ledger.read', 'config.ledger.write',
    'config.fx.read', 'config.fx.write',
    'config.commissions.read', 'config.commissions.write',
    'reconciliation.read', 'reconciliation.run',
    'device.read', 'device.trust.manage',
    'kyc.review', 'document.review', 'service_access.review',
    'merchant.read', 'merchant.create', 'merchant.update', 'merchant.settlement',
    'agent.float.manage',
    'task.read', 'task.create', 'task.update',
    'portal.announcements.read', 'portal.announcements.write',
  ],
  ACCOUNTANT: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read',
    'wallet.read',
    'transaction.view', 'transaction.verify',
    'ledger.read', 'ledger.write',
    'admin.audit.read',
    'institutional_account.read',
    'config.ledger.read', 'config.fx.read', 'config.fx.write', 'config.commissions.read',
    'reconciliation.read', 'reconciliation.run',
    'merchant.read', 'merchant.settlement',
  ],
  RISK_OFFICER: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'user.freeze',
    'wallet.read', 'wallet.freeze',
    'transaction.view', 'transaction.verify',
    'admin.approve', 'admin.freeze', 'admin.audit.read',
    'device.read', 'device.trust.manage',
    'kyc.review', 'document.review', 'service_access.review',
    'merchant.read',
  ],
  CUSTOMER_CARE: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'user.update',
    'wallet.read',
    'transaction.view',
    'device.read',
    'kyc.review', 'document.review', 'service_access.review',
    'merchant.read',
    'task.read', 'task.create',
  ],
  IT: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read',
    'wallet.read',
    'transaction.view',
    'admin.audit.read',
    'provider.read', 'provider.write',
    'institutional_account.read',
    'provider_routing.read', 'provider_routing.write',
    'config.ledger.read', 'config.fx.read',
    'reconciliation.read',
    'device.read',
  ],
  AUDIT: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'wallet.read', 'transaction.view',
    'ledger.read', 'admin.audit.read',
    'institutional_account.read', 'reconciliation.read',
    'config.ledger.read', 'config.fx.read', 'config.commissions.read',
    'merchant.read', 'staff.read',
    'portal.announcements.read',
  ],
  FRAUD: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'user.freeze',
    'wallet.read', 'wallet.freeze',
    'transaction.view',
    'admin.freeze', 'admin.audit.read',
    'device.read', 'device.trust.manage',
    'kyc.review',
  ],
  HUMAN_RESOURCE: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'wallet.read', 'staff.read', 'staff.write',
    'admin.user.manage',
    'service_access.review',
  ],
  MARKETING: [
    'auth.login', 'auth.logout', 'auth.refresh',
    'user.read', 'wallet.read', 'category.read',
    'portal.announcements.read', 'portal.announcements.write',
  ],
};

// Official Orbi Core role groups (aligned with Orbi Core backend route guards)
export const ORBI_ROLE_GROUPS = {
  ADMIN_ONLY_ROLES: ['SUPER_ADMIN', 'ADMIN', 'IT'] as Role[],
  SUPER_ADMIN_AND_ADMIN_ROLES: ['SUPER_ADMIN', 'ADMIN'] as Role[],
  PLATFORM_MONEY_VIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'] as Role[],
  OPERATIONAL_ACCOUNT_MUTATE_ROLES: ['SUPER_ADMIN', 'ADMIN'] as Role[], // PLATFORM_OPERATIONAL_ACCOUNTS.md
  OPERATIONAL_ACCOUNT_VIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'IT', 'ACCOUNTANT', 'AUDIT'] as Role[],
  TRANSACTION_OVERVIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'CUSTOMER_CARE', 'ACCOUNTANT', 'RISK_OFFICER', 'FRAUD', 'IT'] as Role[],
  DOCUMENT_VERIFICATION_ROLES: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'AUDIT'] as Role[],
  STAFF_ADMIN_ROLES: ['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE'] as Role[],
  STAFF_AUDIT_ROLES: ['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE', 'AUDIT'] as Role[],
  SERVICE_ACCESS_READ_ROLES: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'AUDIT', 'HUMAN_RESOURCE', 'ACCOUNTANT'] as Role[],
  RISK_REVIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'IT', 'RISK_OFFICER', 'FRAUD'] as Role[],
  SUPPORT_TICKET_VIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'AUDIT', 'HUMAN_RESOURCE'] as Role[],
  RECONCILIATION_REPORT_ROLES: ['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'ACCOUNTANT'] as Role[],
  CONFIG_FX_VIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'IT', 'AUDIT'] as Role[],
  CONFIG_COMMISSION_VIEW_ROLES: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'] as Role[],
  MARKETING_MESSAGE_ROLES: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'MARKETING', 'IT', 'HUMAN_RESOURCE', 'AUDIT'] as Role[],
  // Enterprise banking roles allowed to read INTERNAL_TRANSFER (PaySafe) vaults and pass-through ledger legs.
  // Aligns with TRANSACTION_OVERVIEW_ROLES (excludes non-transactional HR & Marketing by default).
  INTERNAL_VAULT_VIEW_ROLES: [
    'SUPER_ADMIN',
    'ADMIN',
    'AUDIT',
    'ACCOUNTANT',
    'CUSTOMER_CARE',
    'RISK_OFFICER',
    'FRAUD',
    'IT',
  ] as Role[],
};

export interface ViewAccessPolicy {
  domain: MoneyDomain;
  allowedRoles: Role[];
  writeRoles: Role[];
  label: string;
  rationale: string;
}

const ALL_STAFF_ROLES: Role[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'ACCOUNTANT',
  'RISK_OFFICER',
  'CUSTOMER_CARE',
  'IT',
  'AUDIT',
  'FRAUD',
  'HUMAN_RESOURCE',
  'MARKETING',
];

export const VIEW_ACCESS_POLICY: Record<ViewState, ViewAccessPolicy> = {
  // Shared Overview (content scoped internally by domain)
  dashboard: {
    domain: 'SHARED',
    allowedRoles: ALL_STAFF_ROLES,
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'Overview',
    rationale: 'Scoped operational dashboard for every authenticated staff role.',
  },

  // ---------- PLATFORM FINANCE & TREASURY (ORBI-Owned Money) ----------
  'platform-wealth': {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN'],
    label: 'Platform Wealth',
    rationale: 'Separates ORBI equity and earned income from safeguarded customer funds.',
  },
  analytics: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'Financial Analysis',
    rationale: 'Platform P&L ratios, FX stress tests, and corporate rail cost efficiency.',
  },
  approvals: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER'],
    label: 'Approvals',
    rationale: 'Dual-control maker–checker inbox for sensitive balance and policy changes.',
  },
  accounting: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'General Ledger & Accounting',
    rationale: 'Double-entry corporate ledger, AP/AR sub-ledgers, fixed assets, tax, and fiscal close.',
  },
  reconciliation: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'Reconciliation',
    rationale: 'Bank statement feed matching and GL control sign-off.',
  },
  treasury: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN'], // Strictly enforced per PLATFORM_OPERATIONAL_ACCOUNTS.md
    label: 'Treasury & Operational Accounts',
    rationale: 'Funding, payouts, and refunds from platform operational accounts are restricted to Admin and Super Admin.',
  },
  'fx-desk': {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'FX Desk',
    rationale: 'Corporate FX corridors, buy/sell spreads, and exposure limits.',
  },
  fees: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN'],
    label: 'Fees & Pricing',
    rationale: 'Platform fee schedules and commission revenue rules.',
  },
  autopilot: {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'IT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN'],
    label: 'Autopilot',
    rationale: 'Automated treasury sweeps and settlement reconciliation workflows.',
  },
  'financial-controls': {
    domain: 'PLATFORM_FINANCE',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'FRAUD', 'AUDIT', 'IT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER'],
    label: 'Financial Controls',
    rationale: 'Global emergency lock, rail circuit breakers, velocity caps, and reserve floors.',
  },

  // ---------- CUSTOMER & USER SERVICES (Safeguarded Customer Scope) ----------
  users: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ALL_STAFF_ROLES,
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'FRAUD'],
    label: 'Users & Profiles',
    rationale: 'Customer profile lookup and account status management.',
  },
  wallets: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ALL_STAFF_ROLES,
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD'],
    label: 'Wallets',
    rationale: 'Any staff member can inspect user wallets in read-only mode; adjustments, holds, freezes, and reversals require a specialized role or admin-registry assignment.',
  },
  transactions: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'FRAUD', 'CUSTOMER_CARE', 'AUDIT', 'IT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD'],
    label: 'Transactions',
    rationale: 'Customer payment monitoring, verification, and controlled holds.',
  },
  escrow: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'FRAUD', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER'],
    label: 'Escrow',
    rationale: 'Safeguarded customer escrow holds and dispute resolution.',
  },
  wealth: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
    label: 'Wealth & Pots',
    rationale: 'Customer savings vaults and goal positions (distinct from platform equity).',
  },
  enterprise: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER'],
    label: 'Org Accounts',
    rationale: 'Business customer organizations, signatories, and limits.',
  },
  merchants: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'CUSTOMER_CARE', 'AUDIT', 'HUMAN_RESOURCE'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'HUMAN_RESOURCE'],
    label: 'Merchants',
    rationale: 'Commercial merchant accounts, settlements, fees, and onboarding reviews.',
  },
  agents: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'CUSTOMER_CARE', 'AUDIT', 'HUMAN_RESOURCE'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'HUMAN_RESOURCE'],
    label: 'Agents',
    rationale: 'Field cash-in/out agents, float liquidity, withdrawals, and commission payouts.',
  },
  'service-actors': {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'CUSTOMER_CARE', 'AUDIT', 'HUMAN_RESOURCE'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'HUMAN_RESOURCE'],
    label: 'Merchants & Agents',
    rationale: 'Legacy combined route redirected to dedicated Merchants or Agents views.',
  },
  support: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER', 'AUDIT', 'HUMAN_RESOURCE'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'HUMAN_RESOURCE'],
    label: 'Support Cases',
    rationale: 'Customer service desk and ticket resolution workflows.',
  },
  'staging-protocol': {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ALL_STAFF_ROLES,
    writeRoles: ALL_STAFF_ROLES,
    label: 'Branch Handoffs',
    rationale: 'Route escalations, info briefs, and file uploads from branches to regional hubs and HQ.',
  },
  messaging: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'MARKETING', 'IT', 'HUMAN_RESOURCE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'MARKETING', 'IT', 'HUMAN_RESOURCE'],
    label: 'Messaging',
    rationale: 'Internal operator threads and quick operational alerts.',
  },
  'orbi-talk': {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MARKETING', 'CUSTOMER_CARE', 'RISK_OFFICER', 'FRAUD', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'MARKETING', 'CUSTOMER_CARE', 'IT', 'RISK_OFFICER'],
    label: 'Orbi Talk',
    rationale: 'Dedicated platform-to-customer messaging, promotional broadcasts, official Orbi Talk Gateway templates, and audited system SMS bypass.',
  },
  risk: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD', 'AUDIT', 'IT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD'],
    label: 'Risk Intelligence',
    rationale: 'AML, velocity spikes, and customer risk triage.',
  },
  'identity-cases': {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'CUSTOMER_CARE'],
    label: 'Identity Cases',
    rationale: 'Customer KYC/KYB verification queue.',
  },
  documents: {
    domain: 'CUSTOMER_OPS',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER'],
    label: 'Documents',
    rationale: 'Customer verification document reviews.',
  },

  // ---------- GOVERNANCE & INFRASTRUCTURE ----------
  staff: {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE'],
    label: 'Staff & Roles',
    rationale: 'Staff lifecycle, role separation, and permission controls.',
  },
  branches: {
    domain: 'PLATFORM_GOV',
    allowedRoles: [
      'SUPER_ADMIN',
      'ADMIN',
      'HUMAN_RESOURCE',
      'ACCOUNTANT',
      'RISK_OFFICER',
      'CUSTOMER_CARE',
      'FRAUD',
      'IT',
      'AUDIT',
    ],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE'],
    label: 'Branches & Departments',
    rationale:
      'Multi-branch registry (Country, Region, Branch Name), departments, worker/manager assignments, cross-branch servicing, and HQ Super Admin escalations.',
  },
  'config-studio': {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'Config Studio',
    rationale: 'System limits, feature flags, and ledger configuration.',
  },
  'feature-operations': {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN'],
    label: 'Control Map',
    rationale: 'Cross-module operational architecture and controls.',
  },
  providers: {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'ACCOUNTANT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'Routing',
    rationale: 'External payment partner routing and failover policies.',
  },
  gateway: {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'Gateway Ops',
    rationale: 'REST/Webhook/ISO 20022 endpoints and circuit breakers.',
  },
  'offline-gateway': {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'ACCOUNTANT', 'CUSTOMER_CARE', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'Offline Rails',
    rationale: 'USSD, bank slip, and voucher payment confirmation queues.',
  },
  'ops-runbooks': {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'DR Runbooks',
    rationale: 'Disaster recovery drills, backups, and KMS key rotations.',
  },
  devops: {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'IT'],
    label: 'System Health',
    rationale: 'Node availability, service health, and runtime status.',
  },
  'audit-exports': {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'RISK_OFFICER', 'ACCOUNTANT'],
    writeRoles: ['SUPER_ADMIN', 'ADMIN', 'AUDIT'],
    label: 'Audit Exports',
    rationale: 'Signed regulatory evidence packages and anomaly reviews.',
  },
  logs: {
    domain: 'PLATFORM_GOV',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'RISK_OFFICER', 'FRAUD', 'IT', 'ACCOUNTANT', 'HUMAN_RESOURCE'],
    writeRoles: [],
    label: 'Audit Trail',
    rationale: 'Immutable operator activity log (strictly append-only).',
  },
};

// Runtime pointers to the active operator's admin-assigned access grants and HQ/branch scope (synced by AuthProvider).
let activeAccessGrants: AccessGrants | null = null;
let activeAccessScope: OperatorAccessScope | null = null;

export type OperationalAccessTier = 'HQ_FULL' | 'REGIONAL_MULTI' | 'BRANCH_LOCAL';

/**
 * Platform-wide operational views that require HQ_GLOBAL full operational access
 * to mutate. Regional (MULTI_BRANCH) and Branch Local (BRANCH_LOCAL) operators
 * remain read-only on these views even if their base role holds write templates.
 */
export const HQ_ONLY_OPERATIONAL_VIEWS: ReadonlySet<ViewState> = new Set<ViewState>([
  'platform-wealth',
  'treasury',
  'fees',
  'fx-desk',
  'autopilot',
  'financial-controls',
  'config-studio',
  'feature-operations',
  'providers',
  'gateway',
  'ops-runbooks',
  'devops',
  'accounting',
  'reconciliation',
  'analytics',
  'audit-exports',
]);

export function isHqOperationalView(view: ViewState): boolean {
  return HQ_ONLY_OPERATIONAL_VIEWS.has(view);
}

export function getOperationalTierLabel(scope: OperatorAccessScope | null | undefined): string {
  if (!scope) return 'Unauthenticated';
  if (scope.operationalTier === 'HQ_FULL') return 'HQ Full Access';
  if (scope.operationalTier === 'REGIONAL_MULTI') return 'Multi-Branch Ops';
  return 'Branch Local Ops';
}

export const SUPER_ADMIN_ONLY_PERMISSIONS: Permission[] = [
  'system.wallet.credit',
  'system.wallet.debit',
  'wallet.delete',
  'transaction.delete',
];

export function setActiveAccessGrants(grants: AccessGrants | null | undefined) {
  activeAccessGrants = grants ?? null;
}

export function getActiveAccessGrants(): AccessGrants | null {
  return activeAccessGrants;
}

export function setActiveAccessScope(scope: OperatorAccessScope | null | undefined) {
  activeAccessScope = scope ?? null;
}

export function getActiveAccessScope(): OperatorAccessScope | null {
  return activeAccessScope;
}

export function buildAccessGrantsFromRole(role: Role): AccessGrants {
  const allViews = Object.keys(VIEW_ACCESS_POLICY) as ViewState[];
  return {
    permissions: [...(ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.CUSTOMER_CARE)],
    allowedViews:
      role === 'SUPER_ADMIN'
        ? allViews
        : allViews.filter((v) => VIEW_ACCESS_POLICY[v].allowedRoles.includes(role)),
    writeViews:
      role === 'SUPER_ADMIN'
        ? allViews.filter((v) => v !== 'logs')
        : allViews.filter((v) => VIEW_ACCESS_POLICY[v].writeRoles.includes(role)),
    bypassApprovals: role === 'SUPER_ADMIN',
  };
}

export function buildAccessGrantsFromRoleGroup(
  roleBundle: Role[],
  primaryRole: Role,
  options?: { bypassApprovals?: boolean; updatedBy?: string }
): AccessGrants {
  const uniqueRoles = Array.from(new Set([primaryRole, ...roleBundle]));
  const allViews = Object.keys(VIEW_ACCESS_POLICY) as ViewState[];
  const permissions = new Set<Permission>();
  const allowedViews = new Set<ViewState>();
  const writeViews = new Set<ViewState>();

  for (const r of uniqueRoles) {
    for (const p of ROLE_PERMISSIONS[r] || []) permissions.add(p);
    for (const v of allViews) {
      if (r === 'SUPER_ADMIN' || VIEW_ACCESS_POLICY[v].allowedRoles.includes(r)) {
        allowedViews.add(v);
      }
      if (r === 'SUPER_ADMIN' || VIEW_ACCESS_POLICY[v].writeRoles.includes(r)) {
        writeViews.add(v);
      }
    }
  }

  return {
    permissions: Array.from(permissions),
    allowedViews: Array.from(allowedViews),
    writeViews: Array.from(writeViews),
    bypassApprovals: Boolean(options?.bypassApprovals || uniqueRoles.includes('SUPER_ADMIN')),
    updatedBy: options?.updatedBy,
    updatedAt: new Date().toISOString(),
  };
}

export function resolveStaffAccess(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): {
  permissions: Permission[];
  allowedViews: ViewState[];
  writeViews: ViewState[];
  bypassApprovals: boolean;
  isCustom: boolean;
} {
  if (!role) {
    return { permissions: [], allowedViews: [], writeViews: [], bypassApprovals: false, isCustom: false };
  }
  if (grants) {
    return {
      permissions: grants.permissions,
      allowedViews: grants.allowedViews,
      writeViews: grants.writeViews,
      bypassApprovals: Boolean(grants.bypassApprovals),
      isCustom: true,
    };
  }
  const template = buildAccessGrantsFromRole(role);
  return {
    permissions: template.permissions,
    allowedViews: template.allowedViews,
    writeViews: template.writeViews,
    bypassApprovals: Boolean(template.bypassApprovals),
    isCustom: false,
  };
}

export function getPermissionsForRole(role: Role): Permission[] {
  return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.CUSTOMER_CARE;
}

export function canAccessView(
  role: Role | undefined | null,
  view: ViewState,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return effective.allowedViews.includes(view);
  }
  if (role === 'SUPER_ADMIN') return true;
  const policy = VIEW_ACCESS_POLICY[view];
  return policy ? policy.allowedRoles.includes(role) : false;
}

export function canWriteView(
  role: Role | undefined | null,
  view: ViewState,
  grants?: AccessGrants | null,
  scope?: OperatorAccessScope | null
): boolean {
  if (!role) return false;
  if (view === 'logs') return false;
  const effectiveScope = scope !== undefined ? scope : activeAccessScope;
  // HQ has full operational access level; branch-scoped operators cannot mutate HQ-level operational views.
  if (role !== 'SUPER_ADMIN' && effectiveScope && !effectiveScope.isHqFullAccess && HQ_ONLY_OPERATIONAL_VIEWS.has(view)) {
    return false;
  }
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return effective.writeViews.includes(view);
  }
  if (role === 'SUPER_ADMIN') return true;
  const policy = VIEW_ACCESS_POLICY[view];
  return policy ? policy.writeRoles.includes(role) : false;
}

export function getViewDomain(view: ViewState): MoneyDomain {
  return VIEW_ACCESS_POLICY[view]?.domain || 'SHARED';
}

export function canViewPlatformMoney(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return (
      effective.permissions.includes('institutional_account.read') ||
      effective.allowedViews.includes('treasury') ||
      effective.allowedViews.includes('platform-wealth')
    );
  }
  return ORBI_ROLE_GROUPS.PLATFORM_MONEY_VIEW_ROLES.includes(role);
}

/**
 * Returns true if the operator can read INTERNAL_TRANSFER (PaySafe) vaults and
 * PaySafe pass-through ledger legs in read-only mode. Defaults to enterprise
 * banking / transaction-handling roles (SUPER_ADMIN, ADMIN, AUDIT, ACCOUNTANT,
 * CUSTOMER_CARE, RISK_OFFICER, FRAUD, IT) and masks them for non-transactional
 * roles (HUMAN_RESOURCE, MARKETING) unless granted 'ledger.read' or
 * 'transaction.view' via the admin registry.
 */
export function canViewInternalVaults(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return (
      effective.permissions.includes('ledger.read') ||
      effective.permissions.includes('transaction.view')
    );
  }
  return ORBI_ROLE_GROUPS.INTERNAL_VAULT_VIEW_ROLES.includes(role);
}

export function canMutateOperationalAccount(
  role: Role | undefined | null,
  grants?: AccessGrants | null,
  scope?: OperatorAccessScope | null
): boolean {
  if (!role) return false;
  const effectiveScope = scope !== undefined ? scope : activeAccessScope;
  if (role !== 'SUPER_ADMIN' && effectiveScope && !effectiveScope.canMutatePlatformFinance) {
    return false;
  }
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return (
      effective.permissions.includes('institutional_account.write') ||
      effective.writeViews.includes('treasury')
    );
  }
  return ORBI_ROLE_GROUPS.OPERATIONAL_ACCOUNT_MUTATE_ROLES.includes(role);
}

export function isSuperAdmin(role: Role | undefined | null): boolean {
  return role === 'SUPER_ADMIN';
}

export function canBypassApprovals(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective && typeof effective.bypassApprovals === 'boolean') {
    return effective.bypassApprovals;
  }
  return role === 'SUPER_ADMIN';
}

/** Default roles permitted to export CSV/statement data. HR and Marketing are blocked unless granted explicitly. */
export const DATA_EXPORT_ROLES: Role[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'ACCOUNTANT',
  'AUDIT',
  'RISK_OFFICER',
  'FRAUD',
  'CUSTOMER_CARE',
  'IT',
];

export function canExportData(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective) {
    return (
      effective.permissions.includes('admin.audit.read') ||
      effective.permissions.includes('reconciliation.read') ||
      effective.permissions.includes('ledger.read') ||
      effective.permissions.includes('transaction.view')
    );
  }
  return DATA_EXPORT_ROLES.includes(role);
}

/** Roles allowed to see unmasked PII by default without an audited click-to-reveal click. */
export const RAW_PII_DEFAULT_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER', 'FRAUD'];

export function canViewRawPiiByDefault(
  role: Role | undefined | null,
  grants?: AccessGrants | null
): boolean {
  if (!role) return false;
  const effective = grants !== undefined ? grants : activeAccessGrants;
  if (effective && effective.permissions.includes('kyc.review') && RAW_PII_DEFAULT_ROLES.includes(role)) {
    return true;
  }
  return RAW_PII_DEFAULT_ROLES.includes(role);
}

/** Customer Care must provide a Support Ticket ID before inspecting INTERNAL_TRANSFER (PaySafe) vaults. */
export function isTicketRequiredForInternalVault(role: Role | undefined | null): boolean {
  return role === 'CUSTOMER_CARE';
}

/** Restricted MLRO/compliance roles allowed to view confidential SAR/STR filings (anti-tipping-off). */
export const SAR_ACCESS_ROLES: Role[] = ['SUPER_ADMIN', 'RISK_OFFICER', 'AUDIT', 'FRAUD'];

export function canViewSarCases(role: Role | undefined | null): boolean {
  if (!role) return false;
  return SAR_ACCESS_ROLES.includes(role);
}

/** Only compliance officers / risk / super admin may file or dismiss SAR/STR cases (Audit is read-only). */
export function canFileOrDismissSar(role: Role | undefined | null): boolean {
  if (!role) return false;
  return role === 'SUPER_ADMIN' || role === 'RISK_OFFICER' || role === 'FRAUD';
}


export function isReadOnlyRole(role: Role | undefined | null): boolean {
  return role === 'AUDIT';
}

export function getAccessibleViews(role: Role, grants?: AccessGrants | null): ViewState[] {
  return (Object.keys(VIEW_ACCESS_POLICY) as ViewState[]).filter((v) => canAccessView(role, v, grants));
}

export function getDefaultLandingView(role: Role | undefined | null, grants?: AccessGrants | null): ViewState {
  if (!role) return 'dashboard';
  if (canAccessView(role, 'dashboard', grants)) return 'dashboard';
  const views = getAccessibleViews(role, grants);
  return views[0] || 'dashboard';
}

// ── Role normalization (guards against unknown/legacy backend role strings) ─
const VALID_PORTAL_ROLES: ReadonlySet<Role> = new Set<Role>([
  'SUPER_ADMIN',
  'ADMIN',
  'IT',
  'AUDIT',
  'ACCOUNTANT',
  'CUSTOMER_CARE',
  'HUMAN_RESOURCE',
  'FRAUD',
  'RISK_OFFICER',
  'MARKETING',
]);

export function normalizePortalRole(rawRole: unknown): Role | null {
  const upper = String(rawRole || '').trim().toUpperCase();
  if (!upper) return null;
  if (VALID_PORTAL_ROLES.has(upper as Role)) return upper as Role;
  // Map legacy Core STAFF alias conservatively to least-privilege support role
  if (upper === 'STAFF') return 'CUSTOMER_CARE';
  return null;
}

// ── Role, Department & Branch Access-Level Scope Resolution ─────────────────
/** Roles that hold HQ Global visibility across all branches & departments by default */
export const HQ_GLOBAL_DEFAULT_ROLES: Role[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'AUDIT',
  'IT',
  'ACCOUNTANT',
  'RISK_OFFICER',
  'FRAUD',
  'HUMAN_RESOURCE',
];

export interface OperatorAccessScope {
  level: BranchAccessLevel;
  operationalTier: OperationalAccessTier;
  isHqFullAccess: boolean;
  canSwitchAllBranches: boolean;
  homeBranchId: string | null;
  allowedBranchIds: string[];
  homeDepartmentId: string | null;
  allowedDepartmentIds: string[];
  isBranchAdmin: boolean;
  branchAdminBranchIds: string[];
  effectiveRoleBundle: Role[];
  canCrossBranchService: boolean;
  /** True for SUPER_ADMIN or HQ_GLOBAL ADMIN — never true for branch-scoped ADMIN */
  canAdminAllBranches: boolean;
  canRegisterBranches: boolean;
  canAssignBranchManagers: boolean;
  canManageHqPolicies: boolean;
  canManagePositionsAndTemplates: boolean;
  canApproveHqEscalations: boolean;
  canMutatePlatformFinance: boolean;
  source: 'SUPER_ADMIN' | 'GRANTS' | 'ASSIGNMENT' | 'ROLE_DEFAULT' | 'UNAUTHENTICATED';
}

function buildOperationalFlags(params: {
  role: Role;
  level: BranchAccessLevel;
  canSwitchAllBranches: boolean;
}) {
  const { role, level, canSwitchAllBranches } = params;
  const isHqFullAccess = level === 'HQ_GLOBAL' && canSwitchAllBranches;
  const operationalTier: OperationalAccessTier = isHqFullAccess
    ? 'HQ_FULL'
    : level === 'MULTI_BRANCH'
    ? 'REGIONAL_MULTI'
    : 'BRANCH_LOCAL';
  const isSuper = role === 'SUPER_ADMIN';
  const canAdminAllBranches = isSuper || (isHqFullAccess && role === 'ADMIN');
  return {
    operationalTier,
    isHqFullAccess,
    canAdminAllBranches,
    canRegisterBranches: canAdminAllBranches,
    canAssignBranchManagers: canAdminAllBranches,
    canManageHqPolicies: isSuper || (isHqFullAccess && (role === 'ADMIN' || role === 'IT')),
    canManagePositionsAndTemplates: isSuper || (isHqFullAccess && (role === 'ADMIN' || role === 'HUMAN_RESOURCE')),
    canApproveHqEscalations: isSuper,
    canMutatePlatformFinance: isSuper || (isHqFullAccess && (role === 'ADMIN' || role === 'ACCOUNTANT')),
  };
}

export function resolveOperatorAccessScope(params: {
  role: Role | undefined | null;
  grants?: AccessGrants | null;
  assignment?: WorkerBranchAssignment | null;
  sessionBranchId?: string | null;
  sessionDepartmentId?: string | null;
  sessionBranchScope?: BranchAccessLevel | null;
  sessionAllowedBranchIds?: string[] | null;
  sessionAllowedDepartmentIds?: string[] | null;
  branches: BranchRecord[];
  departments: DepartmentRecord[];
}): OperatorAccessScope {
  const {
    role,
    grants,
    assignment,
    sessionBranchId,
    sessionDepartmentId,
    sessionBranchScope,
    sessionAllowedBranchIds,
    sessionAllowedDepartmentIds,
    branches,
    departments,
  } = params;

  const allBranchIds = branches.map((b) => b.id);
  const allDepartmentIds = departments.map((d) => d.id);

  if (!role) {
    return {
      level: 'BRANCH_LOCAL',
      operationalTier: 'BRANCH_LOCAL',
      isHqFullAccess: false,
      canSwitchAllBranches: false,
      homeBranchId: null,
      allowedBranchIds: [],
      homeDepartmentId: null,
      allowedDepartmentIds: [],
      isBranchAdmin: false,
      branchAdminBranchIds: [],
      effectiveRoleBundle: [],
      canCrossBranchService: false,
      canAdminAllBranches: false,
      canRegisterBranches: false,
      canAssignBranchManagers: false,
      canManageHqPolicies: false,
      canManagePositionsAndTemplates: false,
      canApproveHqEscalations: false,
      canMutatePlatformFinance: false,
      source: 'UNAUTHENTICATED',
    };
  }

  const effectiveRoleBundle = Array.from(
    new Set<Role>([
      role,
      ...(grants?.roleBundle || []),
      ...(assignment?.roleBundle || []),
    ])
  );

  // HQ Super Admin always retains unrestricted global HQ operational authority
  if (role === 'SUPER_ADMIN') {
    return {
      level: 'HQ_GLOBAL',
      ...buildOperationalFlags({ role, level: 'HQ_GLOBAL', canSwitchAllBranches: true }),
      canSwitchAllBranches: true,
      homeBranchId: assignment?.branchId || sessionBranchId || branches.find((b) => b.isHq)?.id || allBranchIds[0] || null,
      allowedBranchIds: allBranchIds,
      homeDepartmentId: assignment?.departmentId || sessionDepartmentId || null,
      allowedDepartmentIds: allDepartmentIds,
      isBranchAdmin: true,
      branchAdminBranchIds: allBranchIds,
      effectiveRoleBundle,
      canCrossBranchService: true,
      source: 'SUPER_ADMIN',
    };
  }

  const localAdminBranchIds = (assignedOrHomeBranches: string[]) =>
    assignment?.isBranchManager
      ? Array.from(
          new Set([
            assignment.branchId,
            ...branches.filter((b) => b.managerStaffId === assignment.staffId).map((b) => b.id),
          ])
        ).filter((id) => allBranchIds.includes(id))
      : role === 'ADMIN'
      ? assignedOrHomeBranches.filter((id) => allBranchIds.includes(id))
      : [];

  const homeBranchId = grants?.homeBranchId || assignment?.branchId || sessionBranchId || null;
  const homeDepartmentId = grants?.homeDepartmentId || assignment?.departmentId || sessionDepartmentId || null;
  const assignedDept = homeDepartmentId ? departments.find((d) => d.id === homeDepartmentId) : null;

  // 1) Explicit admin-assigned grant scope takes highest precedence for non-SUPER_ADMIN
  const explicitLevel = grants?.branchScope || sessionBranchScope || null;
  if (explicitLevel) {
    const rawAllowedBranches = grants?.allowedBranchIds ?? sessionAllowedBranchIds ?? [];
    const allowedBranchIds =
      explicitLevel === 'HQ_GLOBAL'
        ? allBranchIds
        : explicitLevel === 'MULTI_BRANCH'
        ? Array.from(
            new Set([
              ...(homeBranchId ? [homeBranchId] : []),
              ...rawAllowedBranches.filter((id) => allBranchIds.includes(id)),
            ])
          )
        : homeBranchId && allBranchIds.includes(homeBranchId)
        ? [homeBranchId]
        : rawAllowedBranches.filter((id) => allBranchIds.includes(id)).slice(0, 1);

    const rawAllowedDepts = grants?.allowedDepartmentIds ?? sessionAllowedDepartmentIds ?? [];
    const allowedDepartmentIds =
      explicitLevel === 'HQ_GLOBAL' && rawAllowedDepts.length === 0
        ? allDepartmentIds
        : rawAllowedDepts.length > 0
        ? Array.from(
            new Set([
              ...(homeDepartmentId ? [homeDepartmentId] : []),
              ...rawAllowedDepts.filter((id) => allDepartmentIds.includes(id)),
            ])
          )
        : assignedDept?.scope === 'HQ_GLOBAL'
        ? allDepartmentIds
        : homeDepartmentId
        ? [homeDepartmentId]
        : allDepartmentIds;

    const flags = buildOperationalFlags({
      role,
      level: explicitLevel,
      canSwitchAllBranches: explicitLevel === 'HQ_GLOBAL',
    });
    const scopedBranchAdminIds = flags.canAdminAllBranches
      ? allBranchIds
      : localAdminBranchIds(allowedBranchIds);

    return {
      level: explicitLevel,
      ...flags,
      canSwitchAllBranches: explicitLevel === 'HQ_GLOBAL',
      homeBranchId,
      allowedBranchIds: allowedBranchIds.length > 0 ? allowedBranchIds : explicitLevel === 'HQ_GLOBAL' ? allBranchIds : [],
      homeDepartmentId,
      allowedDepartmentIds,
      isBranchAdmin: flags.canAdminAllBranches || scopedBranchAdminIds.length > 0,
      branchAdminBranchIds: scopedBranchAdminIds,
      effectiveRoleBundle,
      canCrossBranchService:
        explicitLevel !== 'BRANCH_LOCAL' || Boolean(assignment?.canServiceCrossBranch),
      source: 'GRANTS',
    };
  }

  // 2) Derive scope from the operator's assigned department & branch manager record
  if (assignment) {
    const isGlobalRole = HQ_GLOBAL_DEFAULT_ROLES.includes(role);
    const deptScope = assignedDept?.scope;

    // A non-HQ role or a branch-local department restricts visibility & operational tier to assigned branch/department
    if (deptScope === 'BRANCH_LOCAL' || (!isGlobalRole && !assignment.canServiceCrossBranch)) {
      const allowedBranchIds = allBranchIds.includes(assignment.branchId) ? [assignment.branchId] : [];
      const flags = buildOperationalFlags({ role, level: 'BRANCH_LOCAL', canSwitchAllBranches: false });
      const scopedBranchAdminIds = localAdminBranchIds(allowedBranchIds);
      return {
        level: 'BRANCH_LOCAL',
        ...flags,
        canSwitchAllBranches: false,
        homeBranchId: assignment.branchId,
        allowedBranchIds,
        homeDepartmentId: assignment.departmentId,
        allowedDepartmentIds:
          assignedDept?.scope === 'HQ_GLOBAL' || (role === 'ADMIN' && deptScope !== 'BRANCH_LOCAL')
            ? allDepartmentIds
            : allDepartmentIds.includes(assignment.departmentId)
            ? [assignment.departmentId]
            : allDepartmentIds,
        isBranchAdmin: scopedBranchAdminIds.length > 0,
        branchAdminBranchIds: scopedBranchAdminIds,
        effectiveRoleBundle,
        canCrossBranchService: Boolean(assignment.canServiceCrossBranch),
        source: 'ASSIGNMENT',
      };
    }

    if (deptScope === 'MULTI_BRANCH' && !(role === 'ADMIN' && branches.find((b) => b.id === assignment.branchId)?.isHq)) {
      const deptBranches = assignedDept?.branchIds.filter((id) => allBranchIds.includes(id)) || [];
      const mergedBranches = Array.from(new Set([assignment.branchId, ...deptBranches])).filter((id) =>
        allBranchIds.includes(id)
      );
      const flags = buildOperationalFlags({ role, level: 'MULTI_BRANCH', canSwitchAllBranches: false });
      const scopedBranchAdminIds = localAdminBranchIds(mergedBranches);
      return {
        level: 'MULTI_BRANCH',
        ...flags,
        canSwitchAllBranches: false,
        homeBranchId: assignment.branchId,
        allowedBranchIds: mergedBranches,
        homeDepartmentId: assignment.departmentId,
        allowedDepartmentIds:
          role === 'AUDIT' || role === 'HUMAN_RESOURCE'
            ? allDepartmentIds
            : allDepartmentIds.includes(assignment.departmentId)
            ? [assignment.departmentId]
            : allDepartmentIds,
        isBranchAdmin: scopedBranchAdminIds.length > 0,
        branchAdminBranchIds: scopedBranchAdminIds,
        effectiveRoleBundle,
        canCrossBranchService: true,
        source: 'ASSIGNMENT',
      };
    }

    if (isGlobalRole || deptScope === 'HQ_GLOBAL') {
      const flags = buildOperationalFlags({ role, level: 'HQ_GLOBAL', canSwitchAllBranches: true });
      const scopedBranchAdminIds = flags.canAdminAllBranches
        ? allBranchIds
        : localAdminBranchIds(allBranchIds);
      return {
        level: 'HQ_GLOBAL',
        ...flags,
        canSwitchAllBranches: true,
        homeBranchId: assignment.branchId,
        allowedBranchIds: allBranchIds,
        homeDepartmentId: assignment.departmentId,
        allowedDepartmentIds: allDepartmentIds,
        isBranchAdmin: flags.canAdminAllBranches || scopedBranchAdminIds.length > 0,
        branchAdminBranchIds: scopedBranchAdminIds,
        effectiveRoleBundle,
        canCrossBranchService: true,
        source: 'ASSIGNMENT',
      };
    }
  }

  // 3) Role-level default fallback when no branch assignment exists
  const isDefaultGlobal = HQ_GLOBAL_DEFAULT_ROLES.includes(role);
  const defaultLevel: BranchAccessLevel = isDefaultGlobal ? 'HQ_GLOBAL' : 'MULTI_BRANCH';
  const flags = buildOperationalFlags({ role, level: defaultLevel, canSwitchAllBranches: isDefaultGlobal });
  const allowedBranchIds = isDefaultGlobal
    ? allBranchIds
    : homeBranchId && allBranchIds.includes(homeBranchId)
    ? [homeBranchId]
    : allBranchIds.slice(0, 1);
  const scopedBranchAdminIds = flags.canAdminAllBranches ? allBranchIds : localAdminBranchIds(allowedBranchIds);

  return {
    level: defaultLevel,
    ...flags,
    canSwitchAllBranches: isDefaultGlobal,
    homeBranchId,
    allowedBranchIds,
    homeDepartmentId,
    allowedDepartmentIds: allDepartmentIds,
    isBranchAdmin: flags.canAdminAllBranches || scopedBranchAdminIds.length > 0,
    branchAdminBranchIds: scopedBranchAdminIds,
    effectiveRoleBundle,
    canCrossBranchService: isDefaultGlobal,
    source: 'ROLE_DEFAULT',
  };
}

export function canAccessBranch(scope: OperatorAccessScope | null | undefined, branchId: string | undefined | null): boolean {
  if (!scope) return false;
  if (!branchId || branchId === 'ALL') return scope.canSwitchAllBranches;
  if (scope.canSwitchAllBranches) return true;
  return scope.allowedBranchIds.includes(branchId);
}

export function canAccessDepartment(
  scope: OperatorAccessScope | null | undefined,
  departmentId: string | undefined | null
): boolean {
  if (!scope) return false;
  if (!departmentId || departmentId === 'ALL') return true;
  if (scope.canSwitchAllBranches && scope.allowedDepartmentIds.length === 0) return true;
  return scope.allowedDepartmentIds.includes(departmentId);
}

export function filterAccessibleBranches<T extends { id: string }>(
  branches: T[],
  scope: OperatorAccessScope | null | undefined
): T[] {
  if (!scope) return [];
  if (scope.canSwitchAllBranches) return branches;
  const allowed = new Set(scope.allowedBranchIds);
  return branches.filter((b) => allowed.has(b.id));
}

export function filterAccessibleDepartments<T extends { id: string; scope?: string; branchIds?: string[] }>(
  departments: T[],
  scope: OperatorAccessScope | null | undefined
): T[] {
  if (!scope) return [];
  const allowedDepts = new Set(scope.allowedDepartmentIds);
  const allowedBranches = new Set(scope.allowedBranchIds);
  return departments.filter((d) => {
    if (allowedDepts.size > 0 && !allowedDepts.has(d.id)) return false;
    if (scope.canSwitchAllBranches) return true;
    if (d.scope === 'HQ_GLOBAL') return true;
    if (d.branchIds && d.branchIds.some((id) => allowedBranches.has(id))) return true;
    return scope.homeDepartmentId === d.id;
  });
}

/**
 * Multi-Branch & Department Governance Store
 *
 * Manages:
 * - Branch Registry (required: country, countryCode, region, branch name)
 * - Departments (HQ Global / Multi-Branch / Branch Local)
 * - Branch Manager & Worker Assignments (synced with Staff & Roles)
 * - Client Home-Branch Attribution & Cross-Branch Servicing Activity
 * - HQ Super Admin Escalation Queue & Branch Policy Guardrails
 * - Active Branch Scope selector (HQ All Branches or single branch)
 */
import { useEffect, useState } from 'react';
import type {
  BranchPolicyConfig,
  BranchRecord,
  BranchStatus,
  BranchType,
  ClientBranchAttribution,
  CrossBranchActivity,
  CrossBranchServiceType,
  DepartmentRecord,
  DepartmentScope,
  HqEscalationRequest,
  HqOnlyActionType,
  PositionTemplate,
  PromotionRecord,
  PromotionStatus,
  Role,
  WorkerBranchAssignment,
} from '../types';
import { isLocalSeedDisabled, registerLocalSeedStore } from './localSeedManager';
import { wrapStoreActionsWithSdk } from './actionSdkBridge';

const STORAGE_KEY = 'orbi_branch_departments_store_v1';

export interface CountryPreset {
  country: string;
  countryCode: string;
  currency: string;
  timezone: string;
  regions: string[];
}

export const COUNTRY_REGIONS_PRESET: CountryPreset[] = [
  {
    country: 'Tanzania',
    countryCode: 'TZ',
    currency: 'TZS',
    timezone: 'Africa/Dar_es_Salaam',
    regions: [
      'Dar es Salaam Region',
      'Mwanza Region',
      'Arusha Region',
      'Dodoma Region',
      'Mbeya Region',
      'Tanga Region',
      'Zanzibar Urban/West',
    ],
  },
  {
    country: 'Rwanda',
    countryCode: 'RW',
    currency: 'RWF',
    timezone: 'Africa/Kigali',
    regions: ['Kigali City', 'Northern Province', 'Southern Province', 'Eastern Province', 'Western Province'],
  },
  {
    country: 'Kenya',
    countryCode: 'KE',
    currency: 'KES',
    timezone: 'Africa/Nairobi',
    regions: ['Nairobi County', 'Mombasa County', 'Kisumu County', 'Nakuru County', 'Uasin Gishu County'],
  },
  {
    country: 'Uganda',
    countryCode: 'UG',
    currency: 'UGX',
    timezone: 'Africa/Kampala',
    regions: ['Central Region', 'Western Region', 'Eastern Region', 'Northern Region'],
  },
  {
    country: 'United Kingdom',
    countryCode: 'GB',
    currency: 'GBP',
    timezone: 'Europe/London',
    regions: ['Greater London', 'Greater Manchester', 'West Midlands'],
  },
  {
    country: 'United States',
    countryCode: 'US',
    currency: 'USD',
    timezone: 'America/New_York',
    regions: ['New York', 'California', 'Texas', 'Delaware'],
  },
];

export const HQ_ACTION_META: Record<
  HqOnlyActionType,
  { label: string; description: string; risk: 'HIGH' | 'CRITICAL' }
> = {
  REGISTER_BRANCH: {
    label: 'Register New Branch',
    description: 'Opening a new legal operating branch or regional hub requires HQ approval.',
    risk: 'CRITICAL',
  },
  SUSPEND_BRANCH: {
    label: 'Suspend / Reopen Branch',
    description: 'Halting or restoring branch operations requires Super Admin sign-off.',
    risk: 'CRITICAL',
  },
  ASSIGN_BRANCH_MANAGER: {
    label: 'Assign / Replace Branch Manager',
    description: 'Appointing branch management authority is controlled centrally by HQ.',
    risk: 'HIGH',
  },
  LIMIT_OVERRIDE: {
    label: 'Exceed Branch Cash / Override Limit',
    description: 'Single transactions above branch threshold route to HQ Super Admin.',
    risk: 'HIGH',
  },
  LIQUIDITY_REBALANCE: {
    label: 'Cross-Branch Vault Rebalance',
    description: 'Inter-branch treasury sweeps between hubs require HQ approval.',
    risk: 'CRITICAL',
  },
  CROSS_BORDER_EXCEPTION: {
    label: 'Cross-Border Servicing Exception',
    description: 'High-value cross-country client servicing above corridor caps.',
    risk: 'HIGH',
  },
  ACCOUNT_CLOSURE: {
    label: 'Permanent Account Closure',
    description: 'Final account termination cannot be executed at branch level alone.',
    risk: 'HIGH',
  },
  FEE_FX_CHANGE: {
    label: 'Fee Schedule / FX Margin Override',
    description: 'Pricing and FX corridor margins are governed strictly at HQ.',
    risk: 'CRITICAL',
  },
  EMERGENCY_LOCK: {
    label: 'Global Emergency Lock / Unlock',
    description: 'System-wide halt or release is strictly reserved for HQ Super Admin.',
    risk: 'CRITICAL',
  },
};

export const SERVICE_TYPE_LABELS: Record<CrossBranchServiceType, string> = {
  CASH_DEPOSIT: 'Cash Deposit',
  CASH_WITHDRAWAL: 'Cash Withdrawal',
  KYC_REFRESH: 'KYC / ID Refresh',
  WALLET_UNLOCK: 'Wallet Unlock Assistance',
  FX_SETTLEMENT: 'Cross-Border FX Settlement',
  CARD_REPLACEMENT: 'Card / Device Replacement',
  DISPUTE_INTAKE: 'Dispute Intake & Evidence',
  LIMIT_OVERRIDE: 'Temporary Limit Override',
};

const DEFAULT_HQ_REQUIRED_ACTIONS: HqOnlyActionType[] = [
  'REGISTER_BRANCH',
  'SUSPEND_BRANCH',
  'ASSIGN_BRANCH_MANAGER',
  'LIMIT_OVERRIDE',
  'LIQUIDITY_REBALANCE',
  'CROSS_BORDER_EXCEPTION',
  'ACCOUNT_CLOSURE',
  'FEE_FX_CHANGE',
  'EMERGENCY_LOCK',
];

export interface BranchState {
  activeBranchId: string; // 'ALL' = HQ Global view
  branches: BranchRecord[];
  departments: DepartmentRecord[];
  positions: PositionTemplate[];
  promotions: PromotionRecord[];
  workerAssignments: WorkerBranchAssignment[];
  clientAttributions: ClientBranchAttribution[];
  activities: CrossBranchActivity[];
  escalations: HqEscalationRequest[];
}

function hrsAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function minsAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function buildEmptyState(): BranchState {
  return {
    activeBranchId: 'ALL',
    branches: [],
    departments: [],
    positions: [],
    promotions: [],
    workerAssignments: [],
    clientAttributions: [],
    activities: [],
    escalations: [],
  };
}

function buildSeedState(): BranchState {
  const branches: BranchRecord[] = [
    {
      id: 'BR-DSM-HQ',
      code: 'ORBI-DSM-01',
      country: 'Tanzania',
      countryCode: 'TZ',
      region: 'Dar es Salaam Region',
      name: 'Dar es Salaam HQ — Posta Flagship',
      type: 'HQ',
      status: 'ACTIVE',
      isHq: true,
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
      address: 'Ohio Street, Posta CBD, Dar es Salaam',
      phone: '+255 22 211 4020',
      managerStaffId: 'STF-05',
      managerName: 'Amira Hassan',
      managerEmail: 'amira.hassan@orbifinancial.com',
      managerAdminScope: 'BRANCH_ADMIN',
      vaultFrozen: false,
      clientCount: 4820,
      dailyVolumeUsd: 412800,
      vaultBalanceUsd: 1850000,
      policy: {
        dailyCashLimitUsd: 500000,
        crossBranchServiceLimitUsd: 150000,
        maxSingleOverrideUsd: 50000,
        hqApprovalAboveUsd: 25000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-01-12',
      updatedAt: hrsAgo(3),
    },
    {
      id: 'BR-MWZ-01',
      code: 'ORBI-MWZ-01',
      country: 'Tanzania',
      countryCode: 'TZ',
      region: 'Mwanza Region',
      name: 'Mwanza — Rock City Branch',
      type: 'BRANCH',
      status: 'ACTIVE',
      isHq: false,
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
      address: 'Kenyatta Road, Nyamagana, Mwanza',
      phone: '+255 28 250 1890',
      managerStaffId: 'STF-04',
      managerName: 'David Park',
      managerEmail: 'david.park@orbifinancial.com',
      managerAdminScope: 'BRANCH_ADMIN',
      vaultFrozen: false,
      clientCount: 1640,
      dailyVolumeUsd: 128400,
      vaultBalanceUsd: 420000,
      policy: {
        dailyCashLimitUsd: 120000,
        crossBranchServiceLimitUsd: 30000,
        maxSingleOverrideUsd: 10000,
        hqApprovalAboveUsd: 10000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-04-20',
      updatedAt: hrsAgo(8),
    },
    {
      id: 'BR-ARS-01',
      code: 'ORBI-ARS-01',
      country: 'Tanzania',
      countryCode: 'TZ',
      region: 'Arusha Region',
      name: 'Arusha — Clock Tower Branch',
      type: 'BRANCH',
      status: 'ACTIVE',
      isHq: false,
      currency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
      address: 'Sokoine Road, Clock Tower, Arusha',
      phone: '+255 27 254 8812',
      managerStaffId: undefined,
      managerName: undefined,
      managerEmail: undefined,
      clientCount: 980,
      dailyVolumeUsd: 74200,
      vaultBalanceUsd: 265000,
      policy: {
        dailyCashLimitUsd: 90000,
        crossBranchServiceLimitUsd: 20000,
        maxSingleOverrideUsd: 7500,
        hqApprovalAboveUsd: 7500,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-07-08',
      updatedAt: hrsAgo(19),
    },
    {
      id: 'BR-KGL-01',
      code: 'ORBI-KGL-01',
      country: 'Rwanda',
      countryCode: 'RW',
      region: 'Kigali City',
      name: 'Kigali — Nyarugenge Regional Hub',
      type: 'REGIONAL_HUB',
      status: 'ACTIVE',
      isHq: false,
      currency: 'RWF',
      timezone: 'Africa/Kigali',
      address: 'KN 3 Ave, Nyarugenge, Kigali',
      phone: '+250 788 441 090',
      managerStaffId: 'STF-03',
      managerName: 'Sophia Thorne',
      managerEmail: 'sophia.thorne@orbifinancial.com',
      managerAdminScope: 'BRANCH_ADMIN',
      vaultFrozen: false,
      clientCount: 2150,
      dailyVolumeUsd: 216900,
      vaultBalanceUsd: 780000,
      policy: {
        dailyCashLimitUsd: 220000,
        crossBranchServiceLimitUsd: 60000,
        maxSingleOverrideUsd: 20000,
        hqApprovalAboveUsd: 15000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-05-14',
      updatedAt: hrsAgo(2),
    },
    {
      id: 'BR-NBO-01',
      code: 'ORBI-NBO-01',
      country: 'Kenya',
      countryCode: 'KE',
      region: 'Nairobi County',
      name: 'Nairobi — Westlands Regional Hub',
      type: 'REGIONAL_HUB',
      status: 'ACTIVE',
      isHq: false,
      currency: 'KES',
      timezone: 'Africa/Nairobi',
      address: 'Waiyaki Way, Westlands, Nairobi',
      phone: '+254 20 514 7720',
      managerStaffId: 'STF-07',
      managerName: 'Victor Okafor',
      managerEmail: 'victor.okafor@orbifinancial.com',
      managerAdminScope: 'BRANCH_ADMIN',
      vaultFrozen: false,
      clientCount: 3410,
      dailyVolumeUsd: 358500,
      vaultBalanceUsd: 1290000,
      policy: {
        dailyCashLimitUsd: 350000,
        crossBranchServiceLimitUsd: 80000,
        maxSingleOverrideUsd: 25000,
        hqApprovalAboveUsd: 20000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-03-01',
      updatedAt: hrsAgo(1),
    },
    {
      id: 'BR-KLA-01',
      code: 'ORBI-KLA-01',
      country: 'Uganda',
      countryCode: 'UG',
      region: 'Central Region',
      name: 'Kampala — Nakasero Branch',
      type: 'BRANCH',
      status: 'RESTRICTED',
      isHq: false,
      currency: 'UGX',
      timezone: 'Africa/Kampala',
      address: 'Lumumba Avenue, Nakasero, Kampala',
      phone: '+256 41 425 9011',
      managerStaffId: 'STF-02',
      managerName: 'Marcus Chen',
      managerEmail: 'marcus.chen@orbifinancial.com',
      managerAdminScope: 'BRANCH_ADMIN',
      vaultFrozen: true,
      operationalNote: 'Local cash disbursement frozen pending Q4 vault reconciliation sign-off.',
      clientCount: 740,
      dailyVolumeUsd: 42100,
      vaultBalanceUsd: 190000,
      policy: {
        dailyCashLimitUsd: 60000,
        crossBranchServiceLimitUsd: 15000,
        maxSingleOverrideUsd: 5000,
        hqApprovalAboveUsd: 5000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: false,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2024-09-18',
      updatedAt: hrsAgo(12),
    },
    {
      id: 'BR-LDN-01',
      code: 'ORBI-LDN-01',
      country: 'United Kingdom',
      countryCode: 'GB',
      region: 'Greater London',
      name: 'London — Canary Wharf Treasury Desk',
      type: 'REGIONAL_HUB',
      status: 'ACTIVE',
      isHq: true,
      currency: 'GBP',
      timezone: 'Europe/London',
      address: 'One Canada Square, Canary Wharf, London',
      phone: '+44 20 7946 0199',
      managerStaffId: 'STF-01',
      managerName: 'Elena Vance',
      managerEmail: 'elena.vance@orbifinancial.com',
      managerAdminScope: 'HQ_SUPER_ADMIN',
      vaultFrozen: false,
      clientCount: 1290,
      dailyVolumeUsd: 892000,
      vaultBalanceUsd: 4600000,
      policy: {
        dailyCashLimitUsd: 1000000,
        crossBranchServiceLimitUsd: 250000,
        maxSingleOverrideUsd: 100000,
        hqApprovalAboveUsd: 50000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: '2023-11-02',
      updatedAt: hrsAgo(1),
    },
  ];

  const departments: DepartmentRecord[] = [
    {
      id: 'DEP-EXEC',
      code: 'EXEC',
      name: 'Executive Control & HQ',
      description: 'Global governance, branch chartering, emergency lock control, and Super Admin approvals.',
      scope: 'HQ_GLOBAL',
      headStaffId: 'STF-01',
      headName: 'Elena Vance',
      branchIds: [],
      requiresHqApproval: true,
      defaultRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
      createdAt: '2023-11-02',
    },
    {
      id: 'DEP-OPS',
      code: 'OPS',
      name: 'Branch & Retail Operations',
      description: 'Daily teller flows, walk-in onboarding, cash vault balancing, and cross-branch service desks.',
      scope: 'MULTI_BRANCH',
      headStaffId: 'STF-04',
      headName: 'David Park',
      branchIds: ['BR-DSM-HQ', 'BR-MWZ-01', 'BR-ARS-01', 'BR-KGL-01', 'BR-NBO-01', 'BR-KLA-01'],
      requiresHqApproval: false,
      defaultRole: 'ADMIN',
      status: 'ACTIVE',
      createdAt: '2024-01-12',
    },
    {
      id: 'DEP-TREAS',
      code: 'FIN',
      name: 'Treasury & General Ledger',
      description: 'Liquidity management, safeguarding reserves, inter-branch settlement, and FX exposure.',
      scope: 'HQ_GLOBAL',
      headStaffId: 'STF-02',
      headName: 'Marcus Chen',
      branchIds: [],
      requiresHqApproval: true,
      defaultRole: 'ACCOUNTANT',
      status: 'ACTIVE',
      createdAt: '2024-01-12',
    },
    {
      id: 'DEP-RISK',
      code: 'RSK',
      name: 'Risk & Compliance',
      description: 'AML monitoring, KYC/KYB verification, sanctions screening, and cross-border limits.',
      scope: 'MULTI_BRANCH',
      headStaffId: 'STF-03',
      headName: 'Sophia Thorne',
      branchIds: ['BR-DSM-HQ', 'BR-KGL-01', 'BR-NBO-01', 'BR-LDN-01'],
      requiresHqApproval: true,
      defaultRole: 'RISK_OFFICER',
      status: 'ACTIVE',
      createdAt: '2024-01-15',
    },
    {
      id: 'DEP-CARE',
      code: 'CS',
      name: 'Customer Care & Service Desk',
      description: 'Walk-in and remote client servicing across all ORBI branches with unified profile lookup.',
      scope: 'MULTI_BRANCH',
      headStaffId: 'STF-05',
      headName: 'Amira Hassan',
      branchIds: ['BR-DSM-HQ', 'BR-MWZ-01', 'BR-ARS-01', 'BR-KGL-01', 'BR-NBO-01', 'BR-KLA-01'],
      requiresHqApproval: false,
      defaultRole: 'CUSTOMER_CARE',
      status: 'ACTIVE',
      createdAt: '2024-02-01',
    },
    {
      id: 'DEP-FRAUD',
      code: 'FRD',
      name: 'Fraud Operations',
      description: 'Real-time velocity holds, device revocation, and cross-border travel anomaly response.',
      scope: 'HQ_GLOBAL',
      headStaffId: 'STF-07',
      headName: 'Victor Okafor',
      branchIds: [],
      requiresHqApproval: false,
      defaultRole: 'FRAUD',
      status: 'ACTIVE',
      createdAt: '2024-03-01',
    },
    {
      id: 'DEP-IT',
      code: 'INF',
      name: 'Infrastructure & IT Support',
      description: 'Branch network connectivity, POS terminals, gateway failover, and offline rail resilience.',
      scope: 'MULTI_BRANCH',
      headStaffId: 'STF-06',
      headName: 'Hannah Schmidt',
      branchIds: ['BR-LDN-01', 'BR-DSM-HQ', 'BR-NBO-01', 'BR-KGL-01'],
      requiresHqApproval: true,
      defaultRole: 'IT',
      status: 'ACTIVE',
      createdAt: '2024-01-20',
    },
    {
      id: 'DEP-AUD',
      code: 'AUD',
      name: 'Internal Audit',
      description: 'Independent read-only review of branch cash counts, cross-branch ledger entries, and escalations.',
      scope: 'HQ_GLOBAL',
      headStaffId: 'STF-08',
      headName: 'Claire Moreau',
      branchIds: [],
      requiresHqApproval: false,
      defaultRole: 'AUDIT',
      status: 'ACTIVE',
      createdAt: '2024-01-20',
    },
  ];

  const positions: PositionTemplate[] = buildDefaultPositions();

  const workerAssignments: WorkerBranchAssignment[] = [
    {
      staffId: 'STF-01',
      staffName: 'Elena Vance',
      staffEmail: 'elena.vance@orbifinancial.com',
      staffRole: 'SUPER_ADMIN',
      branchId: 'BR-LDN-01',
      departmentId: 'DEP-EXEC',
      positionId: 'POS-HQ-EXEC',
      positionTitle: 'HQ Executive Director',
      positionLevel: 6,
      roleBundle: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'AUDIT'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2023-11-02',
      assignedBy: 'System Bootstrap',
    },
    {
      staffId: 'STF-02',
      staffName: 'Marcus Chen',
      staffEmail: 'marcus.chen@orbifinancial.com',
      staffRole: 'ACCOUNTANT',
      branchId: 'BR-KLA-01',
      departmentId: 'DEP-TREAS',
      positionId: 'POS-BR-MGR',
      positionTitle: 'Branch Manager (Branch Admin)',
      positionLevel: 4,
      roleBundle: ['ADMIN', 'ACCOUNTANT', 'CUSTOMER_CARE'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2024-09-18',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-03',
      staffName: 'Sophia Thorne',
      staffEmail: 'sophia.thorne@orbifinancial.com',
      staffRole: 'RISK_OFFICER',
      branchId: 'BR-KGL-01',
      departmentId: 'DEP-RISK',
      positionId: 'POS-BR-MGR',
      positionTitle: 'Branch Manager (Branch Admin)',
      positionLevel: 4,
      roleBundle: ['ADMIN', 'RISK_OFFICER', 'FRAUD', 'CUSTOMER_CARE'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2024-05-14',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-04',
      staffName: 'David Park',
      staffEmail: 'david.park@orbifinancial.com',
      staffRole: 'ADMIN',
      branchId: 'BR-MWZ-01',
      departmentId: 'DEP-OPS',
      positionId: 'POS-REG-DIR',
      positionTitle: 'Regional Operations Director',
      positionLevel: 5,
      roleBundle: ['ADMIN', 'HUMAN_RESOURCE', 'ACCOUNTANT', 'RISK_OFFICER'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2024-04-20',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-05',
      staffName: 'Amira Hassan',
      staffEmail: 'amira.hassan@orbifinancial.com',
      staffRole: 'CUSTOMER_CARE',
      branchId: 'BR-DSM-HQ',
      departmentId: 'DEP-CARE',
      positionId: 'POS-BR-MGR',
      positionTitle: 'Branch Manager (Branch Admin)',
      positionLevel: 4,
      roleBundle: ['ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2024-01-12',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-06',
      staffName: 'Hannah Schmidt',
      staffEmail: 'hannah.schmidt@orbifinancial.com',
      staffRole: 'IT',
      branchId: 'BR-DSM-HQ',
      departmentId: 'DEP-IT',
      positionId: 'POS-OPS-LEAD',
      positionTitle: 'Branch Operations Lead',
      positionLevel: 3,
      roleBundle: ['IT', 'CUSTOMER_CARE'],
      isBranchManager: false,
      isBranchAdminScoped: false,
      canServiceCrossBranch: true,
      assignedAt: '2024-02-10',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-07',
      staffName: 'Victor Okafor',
      staffEmail: 'victor.okafor@orbifinancial.com',
      staffRole: 'FRAUD',
      branchId: 'BR-NBO-01',
      departmentId: 'DEP-FRAUD',
      positionId: 'POS-BR-MGR',
      positionTitle: 'Branch Manager (Branch Admin)',
      positionLevel: 4,
      roleBundle: ['ADMIN', 'FRAUD', 'RISK_OFFICER'],
      isBranchManager: true,
      isBranchAdminScoped: true,
      canServiceCrossBranch: true,
      assignedAt: '2024-03-01',
      assignedBy: 'Elena Vance',
    },
    {
      staffId: 'STF-08',
      staffName: 'Claire Moreau',
      staffEmail: 'claire.moreau@orbifinancial.com',
      staffRole: 'AUDIT',
      branchId: 'BR-LDN-01',
      departmentId: 'DEP-AUD',
      positionId: 'POS-SR-AUD',
      positionTitle: 'Senior Internal Auditor',
      positionLevel: 4,
      roleBundle: ['AUDIT', 'RISK_OFFICER'],
      isBranchManager: false,
      isBranchAdminScoped: false,
      canServiceCrossBranch: true,
      assignedAt: '2024-02-01',
      assignedBy: 'Elena Vance',
    },
  ];

  const promotions: PromotionRecord[] = [
    {
      id: 'PRM-3012',
      staffId: 'STF-05',
      staffName: 'Amira Hassan',
      staffEmail: 'amira.hassan@orbifinancial.com',
      changeType: 'PROMOTION',
      fromPositionId: 'POS-SR-OFFICER',
      fromPositionTitle: 'Senior Service Officer',
      fromLevel: 2,
      fromPrimaryRole: 'CUSTOMER_CARE',
      fromRoleBundle: ['CUSTOMER_CARE'],
      fromBranchId: 'BR-DSM-HQ',
      fromBranchLabel: 'Tanzania · Dar es Salaam Region · Dar es Salaam HQ — Posta Flagship',
      fromApprovalLimitUsd: 5000,
      toPositionId: 'POS-BR-MGR',
      toPositionTitle: 'Branch Manager (Branch Admin)',
      toLevel: 4,
      toPrimaryRole: 'ADMIN',
      toRoleBundle: ['ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER'],
      toBranchId: 'BR-DSM-HQ',
      toBranchLabel: 'Tanzania · Dar es Salaam Region · Dar es Salaam HQ — Posta Flagship',
      toDepartmentId: 'DEP-CARE',
      toDepartmentName: 'Customer Care & Service Desk',
      toApprovalLimitUsd: 25000,
      grantsBranchAdmin: true,
      applyRoleBundle: true,
      effectiveDate: '2025-11-01',
      reason: 'Elevated to Dar es Salaam Flagship Branch Manager with local Branch Admin authority.',
      requestedBy: 'Elena Vance',
      requestedByRole: 'SUPER_ADMIN',
      requestedAt: hrsAgo(72),
      status: 'APPLIED',
      decidedBy: 'Elena Vance',
      decidedAt: hrsAgo(70),
      decisionNote: 'Approved with full Branch Admin role bundle (Admin + Care + Risk).',
    },
    {
      id: 'PRM-3011',
      staffId: 'STF-06',
      staffName: 'Hannah Schmidt',
      staffEmail: 'hannah.schmidt@orbifinancial.com',
      changeType: 'PROMOTION',
      fromPositionId: 'POS-OPS-LEAD',
      fromPositionTitle: 'Branch Operations Lead',
      fromLevel: 3,
      fromPrimaryRole: 'IT',
      fromRoleBundle: ['IT', 'CUSTOMER_CARE'],
      fromBranchId: 'BR-DSM-HQ',
      fromBranchLabel: 'Tanzania · Dar es Salaam Region · Dar es Salaam HQ — Posta Flagship',
      fromApprovalLimitUsd: 10000,
      toPositionId: 'POS-BR-MGR',
      toPositionTitle: 'Branch Manager (Branch Admin)',
      toLevel: 4,
      toPrimaryRole: 'ADMIN',
      toRoleBundle: ['ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER'],
      toBranchId: 'BR-ARS-01',
      toBranchLabel: 'Tanzania · Arusha Region · Arusha — Clock Tower Branch',
      toDepartmentId: 'DEP-OPS',
      toDepartmentName: 'Branch & Retail Operations',
      toApprovalLimitUsd: 25000,
      grantsBranchAdmin: true,
      applyRoleBundle: true,
      effectiveDate: '2026-01-05',
      reason: 'Candidate to assume Arusha Branch Manager seat with full Branch Admin permissions.',
      requestedBy: 'David Park',
      requestedByRole: 'ADMIN',
      requestedAt: hrsAgo(5),
      status: 'PENDING_HQ_APPROVAL',
    },
  ];

  const clientAttributions: ClientBranchAttribution[] = [
    {
      userId: 'USR-40155',
      userName: 'Juma Mwamburi',
      userEmail: 'juma.mwamburi@kilimani.tz',
      homeBranchId: 'BR-DSM-HQ',
      homeCountry: 'Tanzania',
      homeRegion: 'Dar es Salaam Region',
      homeBranchName: 'Dar es Salaam HQ — Posta Flagship',
      lastServicedBranchId: 'BR-KGL-01',
      lastServicedAt: minsAgo(38),
      assignedAt: '2024-02-15',
    },
    {
      userId: 'USR-40182',
      userName: 'Nadia Al-Mansoor',
      userEmail: 'nadia.almansoor@meridian.co.uk',
      homeBranchId: 'BR-LDN-01',
      homeCountry: 'United Kingdom',
      homeRegion: 'Greater London',
      homeBranchName: 'London — Canary Wharf Treasury Desk',
      lastServicedBranchId: 'BR-NBO-01',
      lastServicedAt: hrsAgo(5),
      assignedAt: '2023-12-04',
    },
    {
      userId: 'USR-40179',
      userName: 'Kwame Mensah',
      userEmail: 'kwame.mensah@accrapay.gh',
      homeBranchId: 'BR-NBO-01',
      homeCountry: 'Kenya',
      homeRegion: 'Nairobi County',
      homeBranchName: 'Nairobi — Westlands Regional Hub',
      lastServicedBranchId: 'BR-DSM-HQ',
      lastServicedAt: hrsAgo(11),
      assignedAt: '2024-03-19',
    },
    {
      userId: 'USR-40168',
      userName: 'Clara Lindqvist',
      userEmail: 'clara@nordicbridge.se',
      homeBranchId: 'BR-KGL-01',
      homeCountry: 'Rwanda',
      homeRegion: 'Kigali City',
      homeBranchName: 'Kigali — Nyarugenge Regional Hub',
      lastServicedBranchId: 'BR-MWZ-01',
      lastServicedAt: hrsAgo(16),
      assignedAt: '2024-06-08',
    },
  ];

  const escalations: HqEscalationRequest[] = [
    {
      id: 'HQE-2041',
      actionType: 'CROSS_BORDER_EXCEPTION',
      title: 'Cross-border settlement override for Dar es Salaam client in Kigali',
      description:
        'Client Juma Mwamburi (Home: Dar es Salaam HQ, TZ) requested USD 68,500 RWF FX settlement at Kigali Hub — above local cross-branch limit ($60,000).',
      branchId: 'BR-KGL-01',
      branchName: 'Kigali — Nyarugenge Regional Hub',
      country: 'Rwanda',
      region: 'Kigali City',
      departmentName: 'Risk & Compliance',
      requestedBy: 'Sophia Thorne',
      requestedByRole: 'RISK_OFFICER',
      requestedAt: minsAgo(34),
      amountUsd: 68500,
      targetRef: 'XBR-90841',
      status: 'PENDING',
    },
    {
      id: 'HQE-2040',
      actionType: 'ASSIGN_BRANCH_MANAGER',
      title: 'Appoint Branch Manager for Arusha — Clock Tower Branch',
      description:
        'Request to designate a permanent Branch Manager for Arusha Region to clear dual-control backlog and restore full onboarding autonomy.',
      branchId: 'BR-ARS-01',
      branchName: 'Arusha — Clock Tower Branch',
      country: 'Tanzania',
      region: 'Arusha Region',
      departmentName: 'Branch & Retail Operations',
      requestedBy: 'David Park',
      requestedByRole: 'ADMIN',
      requestedAt: hrsAgo(6),
      targetRef: 'BR-ARS-01',
      status: 'PENDING',
    },
    {
      id: 'HQE-2039',
      actionType: 'LIQUIDITY_REBALANCE',
      title: 'Inter-branch vault rebalance: Dar es Salaam HQ → Mwanza',
      description:
        'Sweep USD 85,000 equivalent in TZS to Mwanza — Rock City Branch to cover seasonal harvest cash-out volume.',
      branchId: 'BR-MWZ-01',
      branchName: 'Mwanza — Rock City Branch',
      country: 'Tanzania',
      region: 'Mwanza Region',
      departmentName: 'Treasury & General Ledger',
      requestedBy: 'Marcus Chen',
      requestedByRole: 'ACCOUNTANT',
      requestedAt: hrsAgo(22),
      amountUsd: 85000,
      targetRef: 'VLT-MWZ-REBAL',
      status: 'APPROVED',
      decidedBy: 'Elena Vance',
      decidedAt: hrsAgo(20),
      decisionNote: 'Approved against Q4 safeguarding liquidity ratio (108.4%).',
    },
  ];

  const activities: CrossBranchActivity[] = [
    {
      id: 'XBR-90841',
      reference: 'ORBI-XB-90841',
      timestamp: minsAgo(38),
      actorId: 'STF-03',
      actorName: 'Sophia Thorne',
      actorRole: 'RISK_OFFICER',
      clientUserId: 'USR-40155',
      clientName: 'Juma Mwamburi',
      homeBranchId: 'BR-DSM-HQ',
      homeCountry: 'Tanzania',
      homeRegion: 'Dar es Salaam Region',
      homeBranchName: 'Dar es Salaam HQ — Posta Flagship',
      servicingBranchId: 'BR-KGL-01',
      servicingCountry: 'Rwanda',
      servicingRegion: 'Kigali City',
      servicingBranchName: 'Kigali — Nyarugenge Regional Hub',
      departmentId: 'DEP-RISK',
      departmentName: 'Risk & Compliance',
      serviceType: 'FX_SETTLEMENT',
      amount: 92475000,
      currency: 'RWF',
      usdEquivalent: 68500,
      fxCorridor: 'TZS → RWF',
      isCrossBranch: true,
      isCrossBorder: true,
      status: 'PENDING_HQ_APPROVAL',
      hqEscalationId: 'HQE-2041',
      note: 'Client travelling in Kigali; routed to HQ Super Admin because USD 68.5k exceeds Kigali cross-branch threshold ($60k).',
    },
    {
      id: 'XBR-90838',
      reference: 'ORBI-XB-90838',
      timestamp: hrsAgo(2),
      actorId: 'STF-04',
      actorName: 'David Park',
      actorRole: 'ADMIN',
      clientUserId: 'USR-40155',
      clientName: 'Juma Mwamburi',
      homeBranchId: 'BR-DSM-HQ',
      homeCountry: 'Tanzania',
      homeRegion: 'Dar es Salaam Region',
      homeBranchName: 'Dar es Salaam HQ — Posta Flagship',
      servicingBranchId: 'BR-MWZ-01',
      servicingCountry: 'Tanzania',
      servicingRegion: 'Mwanza Region',
      servicingBranchName: 'Mwanza — Rock City Branch',
      departmentId: 'DEP-OPS',
      departmentName: 'Branch & Retail Operations',
      serviceType: 'CASH_WITHDRAWAL',
      amount: 14500000,
      currency: 'TZS',
      usdEquivalent: 5600,
      isCrossBranch: true,
      isCrossBorder: false,
      status: 'COMPLETED',
      note: 'Domestic cross-branch withdrawal authenticated with biometric & OTP; ledger attributed to Dar es Salaam HQ.',
    },
    {
      id: 'XBR-90835',
      reference: 'ORBI-XB-90835',
      timestamp: hrsAgo(4),
      actorId: 'STF-07',
      actorName: 'Victor Okafor',
      actorRole: 'FRAUD',
      clientUserId: 'USR-40155',
      clientName: 'Juma Mwamburi',
      homeBranchId: 'BR-DSM-HQ',
      homeCountry: 'Tanzania',
      homeRegion: 'Dar es Salaam Region',
      homeBranchName: 'Dar es Salaam HQ — Posta Flagship',
      servicingBranchId: 'BR-NBO-01',
      servicingCountry: 'Kenya',
      servicingRegion: 'Nairobi County',
      servicingBranchName: 'Nairobi — Westlands Regional Hub',
      departmentId: 'DEP-CARE',
      departmentName: 'Customer Care & Service Desk',
      serviceType: 'KYC_REFRESH',
      amount: 0,
      currency: 'KES',
      usdEquivalent: 0,
      fxCorridor: 'TZS → KES',
      isCrossBranch: true,
      isCrossBorder: true,
      status: 'COMPLETED',
      note: 'Cross-border passport & SIM re-verification completed at Nairobi Hub; synced to home Dar es Salaam profile.',
    },
    {
      id: 'XBR-90829',
      reference: 'ORBI-XB-90829',
      timestamp: hrsAgo(11),
      actorId: 'STF-05',
      actorName: 'Amira Hassan',
      actorRole: 'CUSTOMER_CARE',
      clientUserId: 'USR-40179',
      clientName: 'Kwame Mensah',
      homeBranchId: 'BR-NBO-01',
      homeCountry: 'Kenya',
      homeRegion: 'Nairobi County',
      homeBranchName: 'Nairobi — Westlands Regional Hub',
      servicingBranchId: 'BR-DSM-HQ',
      servicingCountry: 'Tanzania',
      servicingRegion: 'Dar es Salaam Region',
      servicingBranchName: 'Dar es Salaam HQ — Posta Flagship',
      departmentId: 'DEP-CARE',
      departmentName: 'Customer Care & Service Desk',
      serviceType: 'CARD_REPLACEMENT',
      amount: 15,
      currency: 'USD',
      usdEquivalent: 15,
      fxCorridor: 'KES → TZS',
      isCrossBranch: true,
      isCrossBorder: true,
      status: 'COMPLETED',
      note: 'Replacement corporate debit card issued on-site at Posta Flagship.',
    },
  ];

  return {
    activeBranchId: 'ALL',
    branches,
    departments,
    positions,
    promotions,
    workerAssignments,
    clientAttributions,
    activities,
    escalations,
  };
}

function buildDefaultPositions(): PositionTemplate[] {
  const createdAt = '2024-01-10';
  return [
    {
      id: 'POS-TELLER',
      code: 'L1-TEL',
      title: 'Service Representative / Teller',
      level: 1,
      description: 'Front-desk walk-in assistance, client lookup, ticket intake, and low-value cross-branch service.',
      primaryRole: 'CUSTOMER_CARE',
      roleBundle: ['CUSTOMER_CARE'],
      scope: 'BRANCH_LOCAL',
      defaultDepartmentId: 'DEP-CARE',
      approvalLimitUsd: 1500,
      isBranchAdmin: false,
      canServiceCrossBranch: true,
      requiresHqApproval: false,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-SR-OFFICER',
      code: 'L2-SR',
      title: 'Senior Service Officer',
      level: 2,
      description: 'Handles KYC refreshes, card replacements, dispute intake, and elevated local client support.',
      primaryRole: 'CUSTOMER_CARE',
      roleBundle: ['CUSTOMER_CARE', 'RISK_OFFICER'],
      scope: 'BRANCH_LOCAL',
      defaultDepartmentId: 'DEP-CARE',
      approvalLimitUsd: 5000,
      isBranchAdmin: false,
      canServiceCrossBranch: true,
      requiresHqApproval: false,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-OPS-LEAD',
      code: 'L3-OPS',
      title: 'Branch Operations Lead',
      level: 3,
      description: 'Coordinates shift tellers, cash drawer counts, POS/network health, and cross-branch queues.',
      primaryRole: 'ACCOUNTANT',
      roleBundle: ['ACCOUNTANT', 'CUSTOMER_CARE', 'IT'],
      scope: 'MULTI_BRANCH',
      defaultDepartmentId: 'DEP-OPS',
      approvalLimitUsd: 12000,
      isBranchAdmin: false,
      canServiceCrossBranch: true,
      requiresHqApproval: false,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-BR-MGR',
      code: 'L4-BM',
      title: 'Branch Manager (Branch Admin)',
      level: 4,
      description: 'Acts as Branch Admin for the assigned branch — manages local staff, departments, vaults, and client servicing within branch caps.',
      primaryRole: 'ADMIN',
      roleBundle: ['ADMIN', 'CUSTOMER_CARE', 'RISK_OFFICER'],
      scope: 'BRANCH_LOCAL',
      defaultDepartmentId: 'DEP-OPS',
      approvalLimitUsd: 25000,
      isBranchAdmin: true,
      canServiceCrossBranch: true,
      requiresHqApproval: true,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-SR-AUD',
      code: 'L4-AUD',
      title: 'Senior Internal Auditor',
      level: 4,
      description: 'Read-only cross-branch audit authority with full access to compliance reviews and ledgers.',
      primaryRole: 'AUDIT',
      roleBundle: ['AUDIT', 'RISK_OFFICER'],
      scope: 'HQ_GLOBAL',
      defaultDepartmentId: 'DEP-AUD',
      approvalLimitUsd: 0,
      isBranchAdmin: false,
      canServiceCrossBranch: true,
      requiresHqApproval: true,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-REG-DIR',
      code: 'L5-REG',
      title: 'Regional Operations Director',
      level: 5,
      description: 'Oversees multiple branches across a region or country with multi-branch HR, treasury, and risk oversight.',
      primaryRole: 'ADMIN',
      roleBundle: ['ADMIN', 'HUMAN_RESOURCE', 'ACCOUNTANT', 'RISK_OFFICER'],
      scope: 'MULTI_BRANCH',
      defaultDepartmentId: 'DEP-OPS',
      approvalLimitUsd: 75000,
      isBranchAdmin: true,
      canServiceCrossBranch: true,
      requiresHqApproval: true,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'POS-HQ-EXEC',
      code: 'L6-HQ',
      title: 'HQ Executive Director',
      level: 6,
      description: 'Global Super Admin control across all countries, branches, emergency locks, fees, and HQ escalations.',
      primaryRole: 'SUPER_ADMIN',
      roleBundle: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'RISK_OFFICER', 'AUDIT'],
      scope: 'HQ_GLOBAL',
      defaultDepartmentId: 'DEP-EXEC',
      approvalLimitUsd: 500000,
      isBranchAdmin: true,
      canServiceCrossBranch: true,
      requiresHqApproval: true,
      status: 'ACTIVE',
      createdAt,
      updatedAt: createdAt,
    },
  ];
}

function loadState(): BranchState {
  if (isLocalSeedDisabled()) return buildEmptyState();
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BranchState>;
      if (Array.isArray(parsed.branches) && Array.isArray(parsed.departments)) {
        const defaultPositions = buildDefaultPositions();
        return {
          activeBranchId: parsed.activeBranchId || 'ALL',
          branches: parsed.branches.map((b) => ({
            ...b,
            managerAdminScope:
              b.managerAdminScope || (b.managerStaffId === 'STF-01' ? 'HQ_SUPER_ADMIN' : b.managerStaffId ? 'BRANCH_ADMIN' : undefined),
            vaultFrozen: Boolean(b.vaultFrozen),
          })),
          departments: parsed.departments,
          positions: Array.isArray(parsed.positions) && parsed.positions.length > 0 ? parsed.positions : defaultPositions,
          promotions: Array.isArray(parsed.promotions) ? parsed.promotions : [],
          workerAssignments: parsed.workerAssignments || [],
          clientAttributions: parsed.clientAttributions || [],
          activities: parsed.activities || [],
          escalations: parsed.escalations || [],
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  const seeded = buildSeedState();
  persistState(seeded);
  return seeded;
}

function persistState(next: BranchState) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
}

let state: BranchState = loadState();
const listeners = new Set<() => void>();

function emit(next: BranchState) {
  state = next;
  persistState(next);
  listeners.forEach((fn) => fn());
}

function uid(prefix: string): string {
  return `${prefix}-${Math.floor(1000 + Math.random() * 8999)}`;
}

function findCountryCode(country: string, fallback = 'XX'): string {
  const match = COUNTRY_REGIONS_PRESET.find(
    (c) => c.country.toLowerCase() === country.trim().toLowerCase()
  );
  return match?.countryCode || fallback.toUpperCase().slice(0, 2);
}

const rawBranchActions = {
  setActiveBranchScope(branchId: string) {
    emit({ ...state, activeBranchId: branchId || 'ALL' });
  },

  registerBranch(input: {
    country: string;
    countryCode?: string;
    region: string;
    name: string;
    code?: string;
    type: BranchType;
    currency: string;
    timezone: string;
    address: string;
    phone: string;
    dailyCashLimitUsd: number;
    crossBranchServiceLimitUsd: number;
    hqApprovalAboveUsd: number;
    isHq?: boolean;
    managerStaffId?: string;
    managerName?: string;
    managerEmail?: string;
    actor: string;
    actorRole: string;
  }): BranchRecord {
    const cc = (input.countryCode || findCountryCode(input.country)).toUpperCase().slice(0, 2);
    const regionTag = input.region.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'REG';
    const seq = String(state.branches.length + 1).padStart(2, '0');
    const now = new Date().toISOString();
    const record: BranchRecord = {
      id: `BR-${cc}-${regionTag}-${Math.floor(10 + Math.random() * 89)}`,
      code: input.code?.trim().toUpperCase() || `ORBI-${cc}-${regionTag}-${seq}`,
      country: input.country.trim(),
      countryCode: cc,
      region: input.region.trim(),
      name: input.name.trim(),
      type: input.type,
      status: 'ACTIVE',
      isHq: Boolean(input.isHq || input.type === 'HQ'),
      currency: input.currency.trim().toUpperCase() || 'USD',
      timezone: input.timezone.trim() || 'UTC',
      address: input.address.trim(),
      phone: input.phone.trim(),
      managerStaffId: input.managerStaffId,
      managerName: input.managerName,
      managerEmail: input.managerEmail,
      clientCount: 0,
      dailyVolumeUsd: 0,
      vaultBalanceUsd: 0,
      policy: {
        dailyCashLimitUsd: Number(input.dailyCashLimitUsd) || 100000,
        crossBranchServiceLimitUsd: Number(input.crossBranchServiceLimitUsd) || 25000,
        maxSingleOverrideUsd: Math.round((Number(input.hqApprovalAboveUsd) || 10000) * 1.2),
        hqApprovalAboveUsd: Number(input.hqApprovalAboveUsd) || 10000,
        allowCrossBranchServicing: true,
        allowWalkInOnboarding: true,
        hqRequiredActions: [...DEFAULT_HQ_REQUIRED_ACTIONS],
      },
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };

    const nextAssignments = [...state.workerAssignments];
    if (record.managerStaffId && record.managerName) {
      const idx = nextAssignments.findIndex((a) => a.staffId === record.managerStaffId);
      const updatedEntry: WorkerBranchAssignment = {
        staffId: record.managerStaffId,
        staffName: record.managerName,
        staffEmail: record.managerEmail || '',
        staffRole: idx >= 0 ? nextAssignments[idx].staffRole : 'ADMIN',
        branchId: record.id,
        departmentId: idx >= 0 ? nextAssignments[idx].departmentId : 'DEP-OPS',
        isBranchManager: true,
        canServiceCrossBranch: true,
        assignedAt: now.slice(0, 10),
        assignedBy: input.actor,
      };
      if (idx >= 0) nextAssignments[idx] = updatedEntry;
      else nextAssignments.push(updatedEntry);
    }

    emit({
      ...state,
      branches: [record, ...state.branches],
      workerAssignments: nextAssignments,
    });
    return record;
  },

  updateBranch(input: {
    id: string;
    country: string;
    countryCode?: string;
    region: string;
    name: string;
    type: BranchType;
    currency: string;
    timezone: string;
    address: string;
    phone: string;
    policy?: Partial<BranchPolicyConfig>;
  }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.id
        ? {
            ...b,
            country: input.country.trim(),
            countryCode: (input.countryCode || findCountryCode(input.country, b.countryCode)).toUpperCase().slice(0, 2),
            region: input.region.trim(),
            name: input.name.trim(),
            type: input.type,
            isHq: input.type === 'HQ' ? true : b.isHq,
            currency: input.currency.trim().toUpperCase(),
            timezone: input.timezone.trim(),
            address: input.address.trim(),
            phone: input.phone.trim(),
            policy: input.policy ? { ...b.policy, ...input.policy } : b.policy,
            updatedAt: now,
          }
        : b
    );
    emit({ ...state, branches });
  },

  updateBranchStatus(input: { id: string; status: BranchStatus; reason: string }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.id ? { ...b, status: input.status, updatedAt: now } : b
    );
    emit({ ...state, branches });
  },

  assignBranchManager(input: {
    branchId: string;
    staffId: string;
    staffName: string;
    staffEmail: string;
    staffRole: Role;
    departmentId?: string;
    actor: string;
  }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.branchId
        ? {
            ...b,
            managerStaffId: input.staffId,
            managerName: input.staffName,
            managerEmail: input.staffEmail,
            managerAdminScope: input.staffRole === 'SUPER_ADMIN' ? ('HQ_SUPER_ADMIN' as const) : ('BRANCH_ADMIN' as const),
            updatedAt: now,
          }
        : b
    );

    const assignments = state.workerAssignments.map((a) =>
      a.branchId === input.branchId ? { ...a, isBranchManager: false } : a
    );
    const existingIdx = assignments.findIndex((a) => a.staffId === input.staffId);
    const entry: WorkerBranchAssignment = {
      staffId: input.staffId,
      staffName: input.staffName,
      staffEmail: input.staffEmail,
      staffRole: input.staffRole,
      branchId: input.branchId,
      departmentId: input.departmentId || (existingIdx >= 0 ? assignments[existingIdx].departmentId : 'DEP-OPS'),
      isBranchManager: true,
      canServiceCrossBranch: true,
      assignedAt: now.slice(0, 10),
      assignedBy: input.actor,
    };
    if (existingIdx >= 0) assignments[existingIdx] = entry;
    else assignments.push(entry);

    emit({ ...state, branches, workerAssignments: assignments });
  },

  deleteBranch(input: { id: string; reason?: string }) {
    const remaining = state.branches.filter((b) => b.id !== input.id);
    const fallbackId = remaining[0]?.id || '';
    const nextActive = state.activeBranchId === input.id ? 'ALL' : state.activeBranchId;
    const workerAssignments = fallbackId
      ? state.workerAssignments.map((w) => (w.branchId === input.id ? { ...w, branchId: fallbackId, isBranchManager: false, isBranchAdminScoped: false } : w))
      : state.workerAssignments.filter((w) => w.branchId !== input.id);
    const departments = state.departments.map((d) => ({
      ...d,
      branchIds: d.branchIds.filter((bid) => bid !== input.id),
    }));
    emit({ ...state, activeBranchId: nextActive, branches: remaining, workerAssignments, departments });
  },

  toggleBranchVaultFreeze(input: { branchId: string; frozen: boolean; reason: string }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.branchId
        ? {
            ...b,
            vaultFrozen: input.frozen,
            operationalNote: input.reason.trim() || b.operationalNote,
            updatedAt: now,
          }
        : b
    );
    emit({ ...state, branches });
  },

  updateBranchVaultBalance(input: { branchId: string; vaultBalanceUsd: number; note?: string }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.branchId
        ? {
            ...b,
            vaultBalanceUsd: Math.max(0, Number(input.vaultBalanceUsd) || 0),
            operationalNote: input.note?.trim() || b.operationalNote,
            updatedAt: now,
          }
        : b
    );
    emit({ ...state, branches });
  },

  grantBranchAdminScope(input: {
    branchId: string;
    staffId: string;
    scope: 'BRANCH_ADMIN' | 'HQ_SUPER_ADMIN';
    actor: string;
  }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.branchId ? { ...b, managerAdminScope: input.scope, updatedAt: now } : b
    );
    const workerAssignments = state.workerAssignments.map((w) =>
      w.staffId === input.staffId && w.branchId === input.branchId
        ? { ...w, isBranchManager: true, isBranchAdminScoped: true, assignedBy: input.actor }
        : w
    );
    emit({ ...state, branches, workerAssignments });
  },

  updateDepartmentStatus(input: { id: string; status: 'ACTIVE' | 'INACTIVE' }) {
    const departments = state.departments.map((d) =>
      d.id === input.id ? { ...d, status: input.status } : d
    );
    emit({ ...state, departments });
  },

  deleteDepartment(input: { id: string }) {
    const departments = state.departments.filter((d) => d.id !== input.id);
    emit({ ...state, departments });
  },

  toggleDepartmentBranch(input: { departmentId: string; branchId: string; enabled: boolean }) {
    const departments = state.departments.map((d) => {
      if (d.id !== input.departmentId || d.scope === 'HQ_GLOBAL') return d;
      const set = new Set(d.branchIds);
      if (input.enabled) set.add(input.branchId);
      else set.delete(input.branchId);
      return { ...d, branchIds: Array.from(set) };
    });
    emit({ ...state, departments });
  },

  createPosition(input: {
    code: string;
    title: string;
    level: number;
    description: string;
    primaryRole: Role;
    roleBundle: Role[];
    scope: DepartmentScope;
    defaultDepartmentId?: string;
    approvalLimitUsd: number;
    isBranchAdmin: boolean;
    canServiceCrossBranch: boolean;
    requiresHqApproval: boolean;
  }): PositionTemplate {
    const now = new Date().toISOString().slice(0, 10);
    const bundle = Array.from(new Set([input.primaryRole, ...(input.roleBundle || [])]));
    const pos: PositionTemplate = {
      id: `POS-${input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || uid('P')}`,
      code: input.code.trim().toUpperCase(),
      title: input.title.trim(),
      level: Math.min(6, Math.max(1, Number(input.level) || 1)),
      description: input.description.trim(),
      primaryRole: input.primaryRole,
      roleBundle: bundle,
      scope: input.scope,
      defaultDepartmentId: input.defaultDepartmentId,
      approvalLimitUsd: Math.max(0, Number(input.approvalLimitUsd) || 0),
      isBranchAdmin: Boolean(input.isBranchAdmin),
      canServiceCrossBranch: Boolean(input.canServiceCrossBranch),
      requiresHqApproval: Boolean(input.requiresHqApproval),
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    emit({ ...state, positions: [pos, ...state.positions] });
    return pos;
  },

  updatePosition(input: {
    id: string;
    title: string;
    level: number;
    description: string;
    primaryRole: Role;
    roleBundle: Role[];
    scope: DepartmentScope;
    defaultDepartmentId?: string;
    approvalLimitUsd: number;
    isBranchAdmin: boolean;
    canServiceCrossBranch: boolean;
    requiresHqApproval: boolean;
    status: 'ACTIVE' | 'INACTIVE';
  }) {
    const now = new Date().toISOString().slice(0, 10);
    const bundle = Array.from(new Set([input.primaryRole, ...(input.roleBundle || [])]));
    const positions = state.positions.map((p) =>
      p.id === input.id
        ? {
            ...p,
            title: input.title.trim(),
            level: Math.min(6, Math.max(1, Number(input.level) || p.level)),
            description: input.description.trim(),
            primaryRole: input.primaryRole,
            roleBundle: bundle,
            scope: input.scope,
            defaultDepartmentId: input.defaultDepartmentId,
            approvalLimitUsd: Math.max(0, Number(input.approvalLimitUsd) || 0),
            isBranchAdmin: Boolean(input.isBranchAdmin),
            canServiceCrossBranch: Boolean(input.canServiceCrossBranch),
            requiresHqApproval: Boolean(input.requiresHqApproval),
            status: input.status,
            updatedAt: now,
          }
        : p
    );
    emit({ ...state, positions });
  },

  deletePosition(input: { id: string }) {
    const positions = state.positions.filter((p) => p.id !== input.id);
    emit({ ...state, positions });
  },

  promoteStaff(input: {
    staffId: string;
    staffName: string;
    staffEmail: string;
    currentRole: Role;
    currentApprovalLimitUsd: number;
    targetPositionId: string;
    targetBranchId: string;
    targetDepartmentId: string;
    applyRoleBundle: boolean;
    effectiveDate: string;
    reason: string;
    requestedBy: string;
    requestedByRole: string;
  }): PromotionRecord | null {
    const targetPos = state.positions.find((p) => p.id === input.targetPositionId);
    const targetBranch = state.branches.find((b) => b.id === input.targetBranchId);
    const targetDept = state.departments.find((d) => d.id === input.targetDepartmentId);
    if (!targetPos || !targetBranch) return null;

    const existingAssign = state.workerAssignments.find((w) => w.staffId === input.staffId);
    const fromPos = existingAssign?.positionId
      ? state.positions.find((p) => p.id === existingAssign.positionId)
      : undefined;
    const fromBranch = existingAssign
      ? state.branches.find((b) => b.id === existingAssign.branchId)
      : undefined;

    const fromLevel = existingAssign?.positionLevel ?? fromPos?.level ?? 1;
    const changeType: PromotionRecord['changeType'] =
      targetPos.level > fromLevel
        ? 'PROMOTION'
        : targetPos.level < fromLevel
          ? 'DEMOTION'
          : 'LATERAL_TRANSFER';

    const needsHq =
      input.requestedByRole !== 'SUPER_ADMIN' &&
      (targetPos.requiresHqApproval || targetPos.primaryRole === 'SUPER_ADMIN' || targetPos.scope === 'HQ_GLOBAL');

    const now = new Date().toISOString();
    const record: PromotionRecord = {
      id: uid('PRM'),
      staffId: input.staffId,
      staffName: input.staffName,
      staffEmail: input.staffEmail,
      changeType,
      fromPositionId: existingAssign?.positionId || fromPos?.id,
      fromPositionTitle: existingAssign?.positionTitle || fromPos?.title || 'Unassigned Position',
      fromLevel,
      fromPrimaryRole: existingAssign?.staffRole || input.currentRole,
      fromRoleBundle: existingAssign?.roleBundle || [input.currentRole],
      fromBranchId: existingAssign?.branchId || targetBranch.id,
      fromBranchLabel: fromBranch ? getBranchLabel(fromBranch) : getBranchLabel(targetBranch),
      fromApprovalLimitUsd: input.currentApprovalLimitUsd,
      toPositionId: targetPos.id,
      toPositionTitle: targetPos.title,
      toLevel: targetPos.level,
      toPrimaryRole: targetPos.primaryRole,
      toRoleBundle: [...targetPos.roleBundle],
      toBranchId: targetBranch.id,
      toBranchLabel: getBranchLabel(targetBranch),
      toDepartmentId: targetDept?.id || existingAssign?.departmentId || 'DEP-OPS',
      toDepartmentName: targetDept?.name || 'Branch & Retail Operations',
      toApprovalLimitUsd: targetPos.approvalLimitUsd,
      grantsBranchAdmin: targetPos.isBranchAdmin,
      applyRoleBundle: input.applyRoleBundle,
      effectiveDate: input.effectiveDate || now.slice(0, 10),
      reason: input.reason.trim(),
      requestedBy: input.requestedBy,
      requestedByRole: input.requestedByRole,
      requestedAt: now,
      status: needsHq ? 'PENDING_HQ_APPROVAL' : 'APPLIED',
      decidedBy: needsHq ? undefined : input.requestedBy,
      decidedAt: needsHq ? undefined : now,
      decisionNote: needsHq ? undefined : 'Applied immediately under authorized admin control.',
    };

    if (needsHq) {
      emit({ ...state, promotions: [record, ...state.promotions] });
      return record;
    }

    const { branches, workerAssignments } = applyPromotionToState(state, record);
    emit({
      ...state,
      branches,
      workerAssignments,
      promotions: [record, ...state.promotions],
    });
    return record;
  },

  resolvePromotion(input: {
    id: string;
    decision: 'APPLIED' | 'REJECTED';
    decisionNote: string;
    decidedBy: string;
  }): PromotionRecord | null {
    const target = state.promotions.find((p) => p.id === input.id);
    if (!target || target.status !== 'PENDING_HQ_APPROVAL') return null;
    const now = new Date().toISOString();
    const updated: PromotionRecord = {
      ...target,
      status: input.decision as PromotionStatus,
      decidedBy: input.decidedBy,
      decidedAt: now,
      decisionNote: input.decisionNote.trim(),
    };
    const promotions = state.promotions.map((p) => (p.id === input.id ? updated : p));
    if (input.decision === 'APPLIED') {
      const { branches, workerAssignments } = applyPromotionToState(state, updated);
      emit({ ...state, branches, workerAssignments, promotions });
    } else {
      emit({ ...state, promotions });
    }
    return updated;
  },

  updateBranchPolicy(input: { branchId: string; policy: Partial<BranchPolicyConfig> }) {
    const now = new Date().toISOString();
    const branches = state.branches.map((b) =>
      b.id === input.branchId ? { ...b, policy: { ...b.policy, ...input.policy }, updatedAt: now } : b
    );
    emit({ ...state, branches });
  },

  createDepartment(input: {
    code: string;
    name: string;
    description: string;
    scope: DepartmentScope;
    headStaffId?: string;
    headName?: string;
    branchIds: string[];
    requiresHqApproval: boolean;
    defaultRole: Role;
  }): DepartmentRecord {
    const dept: DepartmentRecord = {
      id: `DEP-${input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || uid('D')}`,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      description: input.description.trim(),
      scope: input.scope,
      headStaffId: input.headStaffId,
      headName: input.headName,
      branchIds: input.scope === 'HQ_GLOBAL' ? [] : input.branchIds,
      requiresHqApproval: input.requiresHqApproval,
      defaultRole: input.defaultRole,
      status: 'ACTIVE',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    emit({ ...state, departments: [dept, ...state.departments] });
    return dept;
  },

  updateDepartment(input: {
    id: string;
    name: string;
    description: string;
    scope: DepartmentScope;
    headStaffId?: string;
    headName?: string;
    branchIds: string[];
    requiresHqApproval: boolean;
    defaultRole: Role;
    status: 'ACTIVE' | 'INACTIVE';
  }) {
    const departments = state.departments.map((d) =>
      d.id === input.id
        ? {
            ...d,
            name: input.name.trim(),
            description: input.description.trim(),
            scope: input.scope,
            headStaffId: input.headStaffId,
            headName: input.headName,
            branchIds: input.scope === 'HQ_GLOBAL' ? [] : input.branchIds,
            requiresHqApproval: input.requiresHqApproval,
            defaultRole: input.defaultRole,
            status: input.status,
          }
        : d
    );
    emit({ ...state, departments });
  },

  assignWorkerToBranch(input: {
    staffId: string;
    staffName: string;
    staffEmail: string;
    staffRole: Role;
    branchId: string;
    departmentId: string;
    positionId?: string;
    positionTitle?: string;
    positionLevel?: number;
    roleBundle?: Role[];
    isBranchManager: boolean;
    canServiceCrossBranch: boolean;
    actor: string;
  }) {
    const now = new Date().toISOString().slice(0, 10);
    const nextAssignments = [...state.workerAssignments];
    const idx = nextAssignments.findIndex((a) => a.staffId === input.staffId);
    const prevEntry = idx >= 0 ? nextAssignments[idx] : undefined;
    const record: WorkerBranchAssignment = {
      staffId: input.staffId,
      staffName: input.staffName,
      staffEmail: input.staffEmail,
      staffRole: input.staffRole,
      branchId: input.branchId,
      departmentId: input.departmentId,
      positionId: input.positionId ?? prevEntry?.positionId,
      positionTitle: input.positionTitle ?? prevEntry?.positionTitle,
      positionLevel: input.positionLevel ?? prevEntry?.positionLevel,
      roleBundle: input.roleBundle ?? prevEntry?.roleBundle ?? [input.staffRole],
      isBranchManager: input.isBranchManager,
      isBranchAdminScoped: input.isBranchManager,
      canServiceCrossBranch: input.canServiceCrossBranch,
      assignedAt: now,
      assignedBy: input.actor,
    };
    if (idx >= 0) nextAssignments[idx] = record;
    else nextAssignments.push(record);

    const branches = input.isBranchManager
      ? state.branches.map((b) =>
          b.id === input.branchId
            ? {
                ...b,
                managerStaffId: input.staffId,
                managerName: input.staffName,
                managerEmail: input.staffEmail,
                managerAdminScope: input.staffRole === 'SUPER_ADMIN' ? ('HQ_SUPER_ADMIN' as const) : ('BRANCH_ADMIN' as const),
                updatedAt: new Date().toISOString(),
              }
            : b
        )
      : state.branches;

    const departments = state.departments.map((d) =>
      d.id === input.departmentId && d.scope !== 'HQ_GLOBAL' && !d.branchIds.includes(input.branchId)
        ? { ...d, branchIds: [...d.branchIds, input.branchId] }
        : d
    );

    emit({ ...state, branches, departments, workerAssignments: nextAssignments });
  },

  assignClientHomeBranch(input: {
    userId: string;
    userName: string;
    userEmail: string;
    homeBranchId: string;
  }) {
    const branch = state.branches.find((b) => b.id === input.homeBranchId);
    if (!branch) return;
    const now = new Date().toISOString();
    const next = [...state.clientAttributions];
    const idx = next.findIndex((c) => c.userId === input.userId);
    const entry: ClientBranchAttribution = {
      userId: input.userId,
      userName: input.userName,
      userEmail: input.userEmail,
      homeBranchId: branch.id,
      homeCountry: branch.country,
      homeRegion: branch.region,
      homeBranchName: branch.name,
      lastServicedBranchId: idx >= 0 ? next[idx].lastServicedBranchId : branch.id,
      lastServicedAt: idx >= 0 ? next[idx].lastServicedAt : now,
      assignedAt: idx >= 0 ? next[idx].assignedAt : now.slice(0, 10),
    };
    if (idx >= 0) next[idx] = entry;
    else next.push(entry);
    emit({ ...state, clientAttributions: next });
  },

  logCrossBranchService(input: {
    clientUserId: string;
    clientName: string;
    clientEmail?: string;
    homeBranchId: string;
    servicingBranchId: string;
    departmentId: string;
    serviceType: CrossBranchServiceType;
    amount: number;
    currency: string;
    usdEquivalent: number;
    note: string;
    actorId: string;
    actorName: string;
    actorRole: string;
  }): { activity: CrossBranchActivity; escalation?: HqEscalationRequest } {
    const home = state.branches.find((b) => b.id === input.homeBranchId) || state.branches[0];
    const svc = state.branches.find((b) => b.id === input.servicingBranchId) || home;
    const dept = state.departments.find((d) => d.id === input.departmentId) || state.departments[0];
    const isCrossBranch = home.id !== svc.id;
    const isCrossBorder = home.countryCode !== svc.countryCode;
    const fxCorridor =
      home.currency !== svc.currency ? `${home.currency} → ${svc.currency}` : undefined;

    const overThreshold =
      svc.status !== 'ACTIVE' ||
      (isCrossBranch && !svc.policy.allowCrossBranchServicing) ||
      (isCrossBranch && input.usdEquivalent > svc.policy.crossBranchServiceLimitUsd) ||
      (!isCrossBranch && input.usdEquivalent > svc.policy.hqApprovalAboveUsd) ||
      input.serviceType === 'LIMIT_OVERRIDE';

    const requiresHq = overThreshold && input.actorRole !== 'SUPER_ADMIN';
    const actId = uid('XBR');
    const now = new Date().toISOString();

    let escalation: HqEscalationRequest | undefined;
    if (requiresHq) {
      escalation = {
        id: uid('HQE'),
        actionType: isCrossBorder ? 'CROSS_BORDER_EXCEPTION' : 'LIMIT_OVERRIDE',
        title: `${SERVICE_TYPE_LABELS[input.serviceType]} requires HQ approval (${svc.country} · ${svc.region})`,
        description: `${input.clientName} (Home: ${home.country} · ${home.region} · ${home.name}) serviced at ${svc.name} for $${input.usdEquivalent.toLocaleString()}. Exceeds branch autonomous threshold.`,
        branchId: svc.id,
        branchName: svc.name,
        country: svc.country,
        region: svc.region,
        departmentName: dept?.name || 'Operations',
        requestedBy: input.actorName,
        requestedByRole: input.actorRole,
        requestedAt: now,
        amountUsd: input.usdEquivalent,
        targetRef: actId,
        status: 'PENDING',
      };
    }

    const activity: CrossBranchActivity = {
      id: actId,
      reference: `ORBI-XB-${actId.split('-')[1]}`,
      timestamp: now,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      clientUserId: input.clientUserId,
      clientName: input.clientName,
      homeBranchId: home.id,
      homeCountry: home.country,
      homeRegion: home.region,
      homeBranchName: home.name,
      servicingBranchId: svc.id,
      servicingCountry: svc.country,
      servicingRegion: svc.region,
      servicingBranchName: svc.name,
      departmentId: dept?.id || 'DEP-CARE',
      departmentName: dept?.name || 'Customer Care & Service Desk',
      serviceType: input.serviceType,
      amount: input.amount,
      currency: input.currency,
      usdEquivalent: input.usdEquivalent,
      fxCorridor,
      isCrossBranch,
      isCrossBorder,
      status: requiresHq ? 'PENDING_HQ_APPROVAL' : 'COMPLETED',
      hqEscalationId: escalation?.id,
      note: input.note.trim() || `${SERVICE_TYPE_LABELS[input.serviceType]} processed at ${svc.name}.`,
    };

    const nextAttributions = [...state.clientAttributions];
    const cIdx = nextAttributions.findIndex((c) => c.userId === input.clientUserId);
    const attrRecord: ClientBranchAttribution = {
      userId: input.clientUserId,
      userName: input.clientName,
      userEmail: input.clientEmail || (cIdx >= 0 ? nextAttributions[cIdx].userEmail : ''),
      homeBranchId: home.id,
      homeCountry: home.country,
      homeRegion: home.region,
      homeBranchName: home.name,
      lastServicedBranchId: svc.id,
      lastServicedAt: now,
      assignedAt: cIdx >= 0 ? nextAttributions[cIdx].assignedAt : now.slice(0, 10),
    };
    if (cIdx >= 0) nextAttributions[cIdx] = attrRecord;
    else nextAttributions.push(attrRecord);

    const nextBranches = state.branches.map((b) =>
      b.id === svc.id && !requiresHq
        ? { ...b, dailyVolumeUsd: b.dailyVolumeUsd + input.usdEquivalent, updatedAt: now }
        : b
    );

    emit({
      ...state,
      branches: nextBranches,
      clientAttributions: nextAttributions,
      activities: [activity, ...state.activities],
      escalations: escalation ? [escalation, ...state.escalations] : state.escalations,
    });

    return { activity, escalation };
  },

  requestHqEscalation(input: {
    actionType: HqOnlyActionType;
    title: string;
    description: string;
    branchId: string;
    departmentName: string;
    amountUsd?: number;
    targetRef?: string;
    requestedBy: string;
    requestedByRole: string;
  }): HqEscalationRequest {
    const branch = state.branches.find((b) => b.id === input.branchId);
    const req: HqEscalationRequest = {
      id: uid('HQE'),
      actionType: input.actionType,
      title: input.title.trim(),
      description: input.description.trim(),
      branchId: branch?.id || input.branchId,
      branchName: branch?.name || 'All Branches',
      country: branch?.country || 'Global',
      region: branch?.region || 'HQ',
      departmentName: input.departmentName || 'Branch Operations',
      requestedBy: input.requestedBy,
      requestedByRole: input.requestedByRole,
      requestedAt: new Date().toISOString(),
      amountUsd: input.amountUsd,
      targetRef: input.targetRef,
      status: 'PENDING',
    };
    emit({ ...state, escalations: [req, ...state.escalations] });
    return req;
  },

  resolveHqEscalation(input: {
    id: string;
    decision: 'APPROVED' | 'REJECTED';
    decisionNote: string;
    decidedBy: string;
  }) {
    const now = new Date().toISOString();
    const target = state.escalations.find((e) => e.id === input.id);
    const escalations = state.escalations.map((e) =>
      e.id === input.id
        ? {
            ...e,
            status: input.decision,
            decidedBy: input.decidedBy,
            decidedAt: now,
            decisionNote: input.decisionNote.trim(),
          }
        : e
    );
    const activities = target?.targetRef
      ? state.activities.map((a) =>
          a.id === target.targetRef && a.status === 'PENDING_HQ_APPROVAL'
            ? { ...a, status: (input.decision === 'APPROVED' ? 'COMPLETED' : 'BLOCKED') as CrossBranchActivity['status'] }
            : a
        )
      : state.activities;

    emit({ ...state, escalations, activities });
  },
};

function applyPromotionToState(current: BranchState, promo: PromotionRecord) {
  const now = new Date().toISOString();
  const nextAssignments = current.workerAssignments.map((a) =>
    promo.grantsBranchAdmin && a.branchId === promo.toBranchId && a.staffId !== promo.staffId
      ? { ...a, isBranchManager: false, isBranchAdminScoped: false }
      : a
  );
  const idx = nextAssignments.findIndex((a) => a.staffId === promo.staffId);
  const entry: WorkerBranchAssignment = {
    staffId: promo.staffId,
    staffName: promo.staffName,
    staffEmail: promo.staffEmail,
    staffRole: promo.toPrimaryRole,
    branchId: promo.toBranchId,
    departmentId: promo.toDepartmentId,
    positionId: promo.toPositionId,
    positionTitle: promo.toPositionTitle,
    positionLevel: promo.toLevel,
    roleBundle: [...promo.toRoleBundle],
    isBranchManager: promo.grantsBranchAdmin,
    isBranchAdminScoped: promo.grantsBranchAdmin,
    canServiceCrossBranch: true,
    assignedAt: promo.effectiveDate || now.slice(0, 10),
    assignedBy: promo.decidedBy || promo.requestedBy,
  };
  if (idx >= 0) nextAssignments[idx] = entry;
  else nextAssignments.push(entry);

  const branches = promo.grantsBranchAdmin
    ? current.branches.map((b) =>
        b.id === promo.toBranchId
          ? {
              ...b,
              managerStaffId: promo.staffId,
              managerName: promo.staffName,
              managerEmail: promo.staffEmail,
              managerAdminScope:
                promo.toPrimaryRole === 'SUPER_ADMIN' ? ('HQ_SUPER_ADMIN' as const) : ('BRANCH_ADMIN' as const),
              updatedAt: now,
            }
          : b
      )
    : current.branches;

  return { branches, workerAssignments: nextAssignments };
}

export const branchActions = wrapStoreActionsWithSdk(rawBranchActions, { prefix: 'branch' });

export function useBranchStore(): BranchState {
  const [snap, setSnap] = useState<BranchState>(state);
  useEffect(() => {
    const fn = () => setSnap(state);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snap;
}

export function getBranchLabel(branch?: BranchRecord | null): string {
  if (!branch) return 'HQ · All Branches';
  return `${branch.country} · ${branch.region} · ${branch.name}`;
}

export function getBranchShortLabel(branch?: BranchRecord | null): string {
  if (!branch) return 'HQ · All Branches';
  return `${branch.countryCode} · ${branch.region.replace(/ (Region|County|Province)$/i, '')}`;
}

registerLocalSeedStore({
  id: 'branches-departments',
  storageKey: STORAGE_KEY,
  label: 'Branches, Departments, Positions & Promotions',
  countRecords: () =>
    state.branches.length +
    state.departments.length +
    state.positions.length +
    state.promotions.length +
    state.workerAssignments.length +
    state.activities.length +
    state.escalations.length,
  clearInMemory: () => {
    emit(buildEmptyState());
  },
  restoreSeed: () => {
    emit(buildSeedState());
  },
});

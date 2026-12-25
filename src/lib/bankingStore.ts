import { useEffect, useState } from 'react';
import type {
  ActorActivityEntry,
  AgentProfile,
  ApprovalItem,
  AuditExportPackage,
  AuditLog,
  AutopilotRule,
  BankStatementLine,
  BudgetLine,
  CommissionEntry,
  CustomerInvoice,
  DocumentReviewItem,
  EmergencyLockScope,
  EnterpriseOrg,
  EscrowContract,
  FeeRule,
  FiscalPeriod,
  FiscalPeriodChecklist,
  FixedAsset,
  FxCorridor,
  GatewayEndpoint,
  GeoRiskAlert,
  GLAccount,
  GlobalLockState,
  IdentityCase,
  JournalEntry,
  JournalLine,
  ManagedUserProfile,
  MerchantProfile,
  MerchantSettlement,
  NotificationTemplate,
  OfflineRequest,
  OperationalAccount,
  OperationalAccountMovement,
  OperatorThread,
  OpsRunbookAction,
  OrgAccountWallet,
  OrgLifecycleCase,
  OrgMember,
  PassThroughObligation,
  PaymentProvider,
  PlatformConfigEntry,
  PlatformRevenueEntry,
  PortalTransaction,
  RailCircuitBreaker,
  RecurringJournalTemplate,
  ReservePolicy,
  Role,
  RoutingRule,
  SecurityAnomaly,
  ServiceAccessRequest,
  StaffMember,
  SupportCase,
  TaxRateConfig,
  VelocityLimitRule,
  VendorBill,
  WealthPosition,
  WealthProduct,
} from '../types';
import { buildSeedTransactions, buildSeedUsers } from './seedProfiles';
import { ensureUserVaultTopology, hydrateTransaction } from './doubleEntry';
import {
  buildSeedActorActivities,
  buildSeedAgents,
  buildSeedCommissions,
  buildSeedMerchantSettlements,
  buildSeedMerchants,
  buildSeedOrgMembers,
  buildSeedOrgWallets,
  buildSeedServiceAccessRequests,
} from './seedActors';
import {
  buildSeedAutopilotRules,
  buildSeedFeeRules,
  buildSeedGatewayEndpoints,
  buildSeedGeoRiskAlerts,
  buildSeedIdentityCases,
  buildSeedNotificationTemplates,
  buildSeedOperatorThreads,
  buildSeedPassThroughObligations,
  buildSeedPlatformConfigs,
  buildSeedPlatformRevenueEntries,
  buildSeedProviders,
  buildSeedRoutingRules,
  buildSeedStaffMembers,
  buildSeedSupportCases,
  buildSeedWealthPositions,
  buildSeedWealthProducts,
} from './seedOperations';
import {
  buildAdditionalAccountingGlAccounts,
  buildSeedBankStatementLines,
  buildSeedBudgets,
  buildSeedCustomerInvoices,
  buildSeedFiscalPeriods,
  buildSeedFixedAssets,
  buildSeedRecurringJournals,
  buildSeedTaxRates,
  buildSeedVendorBills,
} from './seedAccounting';
import {
  buildSeedGlobalLock,
  buildSeedRailCircuitBreakers,
  buildSeedReservePolicies,
  buildSeedVelocityLimits,
} from './seedControls';
import { isLocalSeedDisabled, registerLocalSeedStore } from './localSeedManager';
import { wrapStoreActionsWithSdk } from './actionSdkBridge';

export function ensureAgentWallets(a: AgentProfile): AgentProfile {
  const existing = Array.isArray(a.wallets) ? a.wallets : [];
  if (existing.length > 0) return a;
  return {
    ...a,
    wallets: [
      {
        id: `AW-${a.id.slice(-4)}-FLT`,
        label: 'Service Float Wallet',
        currency: a.currency,
        availableBalance: a.serviceFloat,
        heldBalance: 0,
        status: a.status === 'FROZEN' ? 'FROZEN' : 'ACTIVE',
        accountRef: `ORBI-${a.id}-FLT`,
      },
      {
        id: `AW-${a.id.slice(-4)}-COM`,
        label: 'Commission Wallet',
        currency: a.currency,
        availableBalance: a.accruedCommission,
        heldBalance: 0,
        status: a.status === 'FROZEN' ? 'FROZEN' : 'ACTIVE',
        accountRef: `ORBI-${a.id}-COM`,
      },
    ],
  };
}

export interface BankingState {
  glAccounts: GLAccount[];
  journals: JournalEntry[];
  approvals: ApprovalItem[];
  operationalAccounts: OperationalAccount[];
  accountMovements: OperationalAccountMovement[];
  fxCorridors: FxCorridor[];
  escrows: EscrowContract[];
  organizations: EnterpriseOrg[];
  orgCases: OrgLifecycleCase[];
  auditExports: AuditExportPackage[];
  securityAnomalies: SecurityAnomaly[];
  offlineRequests: OfflineRequest[];
  documents: DocumentReviewItem[];
  opsRunbooks: OpsRunbookAction[];
  auditEvents: AuditLog[];
  auditChainAnchor?: string;
  portalTransactions: PortalTransaction[];
  managedUsers: ManagedUserProfile[];
  merchants: MerchantProfile[];
  merchantSettlements: MerchantSettlement[];
  agents: AgentProfile[];
  commissions: CommissionEntry[];
  serviceAccessRequests: ServiceAccessRequest[];
  actorActivities: ActorActivityEntry[];
  orgMembers: OrgMember[];
  orgWallets: OrgAccountWallet[];
  feeRules: FeeRule[];
  providers: PaymentProvider[];
  routingRules: RoutingRule[];
  gatewayEndpoints: GatewayEndpoint[];
  platformConfigs: PlatformConfigEntry[];
  wealthProducts: WealthProduct[];
  wealthPositions: WealthPosition[];
  geoRiskAlerts: GeoRiskAlert[];
  identityCases: IdentityCase[];
  supportCases: SupportCase[];
  staffMembers: StaffMember[];
  operatorThreads: OperatorThread[];
  notificationTemplates: NotificationTemplate[];
  autopilotRules: AutopilotRule[];
  platformRevenueEntries: PlatformRevenueEntry[];
  passThroughObligations: PassThroughObligation[];
  vendorBills: VendorBill[];
  customerInvoices: CustomerInvoice[];
  bankStatementLines: BankStatementLine[];
  fixedAssets: FixedAsset[];
  budgets: BudgetLine[];
  taxRates: TaxRateConfig[];
  fiscalPeriods: FiscalPeriod[];
  recurringJournals: RecurringJournalTemplate[];
  globalLock: GlobalLockState;
  railCircuitBreakers: RailCircuitBreaker[];
  velocityLimits: VelocityLimitRule[];
  reservePolicies: ReservePolicy[];
}

const STORAGE_KEY = 'orbi_banking_control_store_v2';

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const ahead = (mins: number) => new Date(Date.now() + mins * 60_000).toISOString();

function buildInitialState(): BankingState {
  const glAccounts: GLAccount[] = [
    { code: '1010', name: 'Safeguarding Cash — FedNow / Treasury', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 14_820_450.00, debitTotal: 22_450_000.00, creditTotal: 7_629_550.00, isControlAccount: true, reconciledAt: ago(12) },
    { code: '1020', name: 'Safeguarding Cash — SEPA RT1 Clearing', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 6_340_120.00, debitTotal: 9_120_120.00, creditTotal: 2_780_000.00, isControlAccount: true, reconciledAt: ago(18) },
    { code: '1030', name: 'Paysafe / Acquirer Settlement Float', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 2_915_800.00, debitTotal: 4_815_800.00, creditTotal: 1_900_000.00, reconciledAt: ago(25) },
    { code: '1040', name: 'FX Liquidity Nostro Accounts', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 4_180_000.00, debitTotal: 6_500_000.00, creditTotal: 2_320_000.00, reconciledAt: ago(9) },
    { code: '1150', name: 'Partner Bank Receivables', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 743_630.00, debitTotal: 1_243_630.00, creditTotal: 500_000.00, reconciledAt: ago(41) },
    { code: '1050', name: 'Ring-Fenced Tax & Partner Clearing Pool', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 294_000.00, debitTotal: 548_500.00, creditTotal: 254_500.00, isControlAccount: true, reconciledAt: ago(14) },

    { code: '2010', name: 'Customer Wallet Liability Pool', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 18_420_000.00, debitTotal: 3_100_000.00, creditTotal: 21_520_000.00, isControlAccount: true, reconciledAt: ago(12) },
    { code: '2020', name: 'Merchant Settlement Payables', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 3_145_200.00, debitTotal: 890_000.00, creditTotal: 4_035_200.00, isControlAccount: true, reconciledAt: ago(15) },
    { code: '2030', name: 'Escrow & Safeguarding Holds', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 1_284_500.00, debitTotal: 420_000.00, creditTotal: 1_704_500.00, reconciledAt: ago(22) },
    { code: '2040', name: 'Agent Float Obligations', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 960_300.00, debitTotal: 210_000.00, creditTotal: 1_170_300.00, reconciledAt: ago(30) },

    { code: '2050', name: 'Government Tax & Duty Payables', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 118_500.00, debitTotal: 94_500.00, creditTotal: 213_000.00, isControlAccount: true, reconciledAt: ago(18) },
    { code: '2060', name: 'Third-Party & Partner Commission Payables', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 144_400.00, debitTotal: 142_000.00, creditTotal: 286_400.00, isControlAccount: true, reconciledAt: ago(16) },
    { code: '2070', name: 'Statutory & Regulatory Levies Payable', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 31_100.00, debitTotal: 18_000.00, creditTotal: 49_100.00, isControlAccount: true, reconciledAt: ago(35) },

    { code: '3010', name: 'Paid-in Institutional Capital', accountClass: 'EQUITY', normalSide: 'CREDIT', currency: 'USD', balance: 4_000_000.00, debitTotal: 0, creditTotal: 4_000_000.00, reconciledAt: ago(1440) },
    { code: '3020', name: 'Retained Operational Reserves', accountClass: 'EQUITY', normalSide: 'CREDIT', currency: 'USD', balance: 500_000.00, debitTotal: 0, creditTotal: 500_000.00, reconciledAt: ago(1440) },

    { code: '4010', name: 'Payment Rail & Transfer Fee Revenue', accountClass: 'REVENUE', normalSide: 'CREDIT', currency: 'USD', balance: 618_400.00, debitTotal: 12_000.00, creditTotal: 630_400.00, reconciledAt: ago(60) },
    { code: '4020', name: 'FX Spread & Conversion Margin', accountClass: 'REVENUE', normalSide: 'CREDIT', currency: 'USD', balance: 482_100.00, debitTotal: 8_500.00, creditTotal: 490_600.00, reconciledAt: ago(60) },
    { code: '4030', name: 'Escrow & Treasury Service Fees', accountClass: 'REVENUE', normalSide: 'CREDIT', currency: 'USD', balance: 124_500.00, debitTotal: 0, creditTotal: 124_500.00, reconciledAt: ago(120) },

    { code: '5010', name: 'Clearing & Network Rail Expenses', accountClass: 'EXPENSE', normalSide: 'DEBIT', currency: 'USD', balance: 312_000.00, debitTotal: 312_000.00, creditTotal: 0, reconciledAt: ago(60) },
    { code: '5020', name: 'Partner Bank Sponsorship Fees', accountClass: 'EXPENSE', normalSide: 'DEBIT', currency: 'USD', balance: 148_000.00, debitTotal: 148_000.00, creditTotal: 0, reconciledAt: ago(120) },
    { code: '5030', name: 'Chargeback & Exception Provisions', accountClass: 'EXPENSE', normalSide: 'DEBIT', currency: 'USD', balance: 75_000.00, debitTotal: 75_000.00, creditTotal: 0, reconciledAt: ago(180) },
    ...buildAdditionalAccountingGlAccounts(),
  ];

  // Ensure exact initial trial balance equality (sum debitTotals === sum creditTotals)
  const journals: JournalEntry[] = [
    {
      id: 'JRN-2026-1042',
      reference: 'STL-BATCH-0891',
      date: ago(14).slice(0, 10),
      postedAt: ago(14),
      postedBy: 'Settlement Engine',
      approvedBy: 'Liam Gallagher',
      description: 'Daily FedNow merchant clearing batch & fee capture',
      currency: 'USD',
      status: 'POSTED',
      source: 'SETTLEMENT',
      lines: [
        { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: 425_000.00, credit: 0, memo: 'Inbound FedNow batch' },
        { accountCode: '2020', accountName: 'Merchant Settlement Payables', debit: 0, credit: 418_625.00, memo: 'Net merchant payable' },
        { accountCode: '4010', accountName: 'Payment Rail & Transfer Fee Revenue', debit: 0, credit: 6_375.00, memo: '1.50% clearing fee' },
      ],
    },
    {
      id: 'JRN-2026-1041',
      reference: 'FX-SWEEP-442',
      date: ago(78).slice(0, 10),
      postedAt: ago(78),
      postedBy: 'Treasury Desk',
      approvedBy: 'Devin Vance',
      description: 'USD/TZS liquidity corridor rebalance and spread recognition',
      currency: 'USD',
      status: 'POSTED',
      source: 'FX_CONVERSION',
      lines: [
        { accountCode: '1040', accountName: 'FX Liquidity Nostro Accounts', debit: 184_200.00, credit: 0, memo: 'Corridor refill' },
        { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: 0, credit: 182_000.00, memo: 'Treasury source leg' },
        { accountCode: '4020', accountName: 'FX Spread & Conversion Margin', debit: 0, credit: 2_200.00, memo: 'Realized spread (120 bps)' },
      ],
    },
    {
      id: 'JRN-2026-1040',
      reference: 'ESC-HOLD-774',
      date: ago(195).slice(0, 10),
      postedAt: ago(195),
      postedBy: 'Escrow Service',
      description: 'Institutional escrow lock for Apex Supply Chain shipment',
      currency: 'USD',
      status: 'POSTED',
      source: 'ESCROW',
      lines: [
        { accountCode: '2010', accountName: 'Customer Wallet Liability Pool', debit: 250_000.00, credit: 0, memo: 'Debit buyer wallet' },
        { accountCode: '2030', accountName: 'Escrow & Safeguarding Holds', debit: 0, credit: 248_750.00, memo: 'Ring-fenced hold' },
        { accountCode: '4030', accountName: 'Escrow & Treasury Service Fees', debit: 0, credit: 1_250.00, memo: '0.50% escrow fee' },
      ],
    },
    {
      id: 'JRN-2026-1039',
      reference: 'PROV-EXP-118',
      date: ago(420).slice(0, 10),
      postedAt: ago(420),
      postedBy: 'Liam Gallagher',
      description: 'Monthly clearing network sponsorship accrual',
      currency: 'USD',
      status: 'PENDING_APPROVAL',
      source: 'MANUAL',
      lines: [
        { accountCode: '5020', accountName: 'Partner Bank Sponsorship Fees', debit: 24_500.00, credit: 0, memo: 'Q4 rail sponsorship' },
        { accountCode: '2020', accountName: 'Merchant Settlement Payables', debit: 0, credit: 24_500.00, memo: 'Accrued bank payable' },
      ],
    },
  ];

  const approvals: ApprovalItem[] = [
    {
      id: 'APR-9041',
      category: 'TREASURY_WITHDRAW',
      title: 'Treasury withdrawal to NMB Settlement Nostro',
      subtitle: 'ORG-EASTAFRICA-01 · Dual-control mandate above $100,000',
      requestedBy: 'Marcus Chen',
      requestedRole: 'ACCOUNTANT',
      requestedAt: ago(22),
      slaDeadline: ahead(98),
      severity: 'CRITICAL',
      amount: 185_000,
      currency: 'USD',
      status: 'PENDING',
      checkerRequired: 2,
      checkerCount: 1,
      checkerSignatures: [
        {
          actorId: 'david park',
          actorName: 'David Park',
          role: 'ADMIN',
          note: 'Verified partner Nostro cutoff schedule and daily limit headroom.',
          signedAt: ago(14),
        },
      ],
      beforeSnapshot: { 'Available Balance': '$14,820,450.00', 'Daily Limit Used': '$410,000.00', 'Approvers': '1 / 2' },
      afterSnapshot: { 'Available Balance': '$14,635,450.00', 'Daily Limit Used': '$595,000.00', 'Approvers': '2 / 2' },
      reason: 'Scheduled East Africa clearing liquidity top-up prior to market cutoff.',
    },
    {
      id: 'APR-9040',
      category: 'FINANCIAL_EXCEPTION',
      title: 'Reconciliation break resolution — Paysafe batch #PS-8821',
      subtitle: 'Delta of $4,820.00 between Acquirer report and Core ledger',
      requestedBy: 'Sophia Thorne',
      requestedRole: 'RISK_OFFICER',
      requestedAt: ago(65),
      slaDeadline: ahead(175),
      severity: 'ELEVATED',
      amount: 4_820,
      currency: 'USD',
      status: 'PENDING',
      checkerRequired: 1,
      checkerCount: 0,
      beforeSnapshot: { 'Exception State': 'UNMATCHED_DRIFT', 'Ledger Amount': '$912,400.00', 'Provider Report': '$917,220.00' },
      afterSnapshot: { 'Exception State': 'ADJUSTED_MATCHED', 'Variance Account': '5030 Chargeback Prov.', 'Net Delta': '$0.00' },
      reason: 'Two delayed Visa chargeback reversals posted after cutoff; posting adjustment journal.',
    },
    {
      id: 'APR-9039',
      category: 'AUTOSWEEP',
      title: 'Enable automated end-of-day treasury autosweep',
      subtitle: 'Apex Holdings Global · Target threshold $250,000.00',
      requestedBy: 'Elena Rostova',
      requestedRole: 'ADMIN',
      requestedAt: ago(140),
      slaDeadline: ahead(320),
      severity: 'STANDARD',
      amount: 250_000,
      currency: 'USD',
      status: 'PENDING',
      checkerRequired: 1,
      checkerCount: 0,
      beforeSnapshot: { 'Autosweep': 'DISABLED', 'Target Floor': 'N/A', 'Destination': 'Unconfigured' },
      afterSnapshot: { 'Autosweep': 'ENABLED (18:00 UTC)', 'Target Floor': '$250,000.00', 'Destination': 'Reserve Account #4401' },
      reason: 'Corporate treasury policy signed by authorized CFO delegate.',
    },
    {
      id: 'APR-9038',
      category: 'ORG_ADMIN_CHANGE',
      title: 'Replace primary org admin — Pacific Treasury SG',
      subtitle: 'Handover from A. Tan to M. Chen · Recovery controls verified',
      requestedBy: 'Carlos Mendez',
      requestedRole: 'AUDIT',
      requestedAt: ago(210),
      slaDeadline: ahead(60),
      severity: 'ELEVATED',
      status: 'PENDING',
      checkerRequired: 2,
      checkerCount: 1,
      beforeSnapshot: { 'Primary Admin': 'A. Tan (a.tan@pacific.sg)', 'MFA Hardware Key': 'Bound' },
      afterSnapshot: { 'Primary Admin': 'M. Chen (m.chen@pacific.sg)', 'MFA Hardware Key': 'Bound & Tested' },
      reason: 'Signed board resolution attached under governance ticket #GOV-442.',
    },
    {
      id: 'APR-9037',
      category: 'OPS_ACTION',
      title: 'Scheduled KMS envelope key rewrap (Production)',
      subtitle: 'DR_RUNBOOK · Zero-downtime rolling re-encryption',
      requestedBy: 'Hannah Schmidt',
      requestedRole: 'IT',
      requestedAt: ago(380),
      slaDeadline: ahead(720),
      severity: 'CRITICAL',
      status: 'PENDING',
      checkerRequired: 2,
      checkerCount: 0,
      beforeSnapshot: { 'Active KEK Version': 'v2026-Q3-01', 'Rewrap Window': 'Idle' },
      afterSnapshot: { 'Active KEK Version': 'v2026-Q4-02', 'Rewrap Window': 'Rolling (60s)' },
      reason: 'Quarterly cryptographic key rotation per PCI-DSS and SOC2 controls.',
    },
  ];

  const operationalAccounts: OperationalAccount[] = [
    { id: 'OPA-001', code: 'OPS-FEDNOW-USD', name: 'FedNow Primary Settlement', bankPartner: 'Federal Reserve / Sponsor Bank', rail: 'FedNow / Fedwire', currency: 'USD', accountType: 'SETTLEMENT', ledgerBalance: 14_820_450, availableBalance: 14_390_000, pendingIn: 615_000, pendingOut: 430_450, lowThreshold: 2_500_000, status: 'ACTIVE', ibanMasked: '•••• 4812', lastSyncedAt: ago(3) },
    { id: 'OPA-002', code: 'OPS-SEPA-EUR', name: 'SEPA RT1 Euro Clearing', bankPartner: 'EBA Clearing Partner', rail: 'SEPA Instant', currency: 'EUR', accountType: 'SETTLEMENT', ledgerBalance: 5_812_900, availableBalance: 5_640_000, pendingIn: 245_000, pendingOut: 172_900, lowThreshold: 1_500_000, status: 'ACTIVE', ibanMasked: 'DE•• •••• 9904', lastSyncedAt: ago(6) },
    { id: 'OPA-003', code: 'OPS-PAYSAFE-USD', name: 'Paysafe Merchant Acquiring Float', bankPartner: 'Paysafe Financial Services', rail: 'Card Acquiring', currency: 'USD', accountType: 'PAYSAFE_FLOAT', ledgerBalance: 2_915_800, availableBalance: 2_710_000, pendingIn: 318_400, pendingOut: 205_800, lowThreshold: 1_000_000, status: 'RECONCILING', ibanMasked: 'PS•• •••• 2219', lastSyncedAt: ago(11) },
    { id: 'OPA-004', code: 'OPS-FX-NOSTRO', name: 'East Africa FX Liquidity Pool', bankPartner: 'NMB Bank PLC (TIPS)', rail: 'TIPS / ISO 20022', currency: 'USD', accountType: 'FX_LIQUIDITY', ledgerBalance: 4_180_000, availableBalance: 4_180_000, pendingIn: 0, pendingOut: 0, lowThreshold: 1_500_000, status: 'ACTIVE', ibanMasked: 'TZ•• •••• 6103', lastSyncedAt: ago(4) },
    { id: 'OPA-005', code: 'OPS-SAFEGUARD-GBP', name: 'UK Safeguarding Client Money', bankPartner: 'Barclays Institutional', rail: 'CHAPS / FPS', currency: 'GBP', accountType: 'SAFEGUARDING', ledgerBalance: 3_420_000, availableBalance: 3_420_000, pendingIn: 92_000, pendingOut: 0, lowThreshold: 1_000_000, status: 'ACTIVE', ibanMasked: 'GB•• •••• 7731', lastSyncedAt: ago(8) },
    { id: 'OPA-006', code: 'OPS-REV-USD', name: 'Platform Fee Revenue Account', bankPartner: 'Internal Core Treasury', rail: 'Internal Ledger', currency: 'USD', accountType: 'FEE_REVENUE', ledgerBalance: 1_225_000, availableBalance: 1_225_000, pendingIn: 14_200, pendingOut: 0, lowThreshold: 250_000, status: 'ACTIVE', ibanMasked: 'ORBI •••• 0001', lastSyncedAt: ago(2) },
  ];

  const accountMovements: OperationalAccountMovement[] = [
    { id: 'MOV-301', accountId: 'OPA-001', type: 'FUND', amount: 425_000, currency: 'USD', counterparty: 'FedNow Clearing Batch #0891', reference: 'FNW-2026-891', reason: 'Morning clearing inflow settlement', actor: 'Settlement Engine', timestamp: ago(14), status: 'SETTLED' },
    { id: 'MOV-302', accountId: 'OPA-004', type: 'SWEEP', amount: 184_200, currency: 'USD', counterparty: 'OPS-FEDNOW-USD', reference: 'FX-SWEEP-442', reason: 'Rebalance USD/TZS corridor liquidity', actor: 'Devin Vance', timestamp: ago(78), status: 'SETTLED' },
    { id: 'MOV-303', accountId: 'OPA-003', type: 'PAYOUT', amount: 205_800, currency: 'USD', counterparty: 'Merchant Payout Batch #44', reference: 'PS-OUT-044', reason: 'T+1 merchant settlement release', actor: 'Payout Scheduler', timestamp: ago(124), status: 'PENDING' },
    { id: 'MOV-304', accountId: 'OPA-006', type: 'FEE_POST', amount: 6_375, currency: 'USD', counterparty: 'Fee Engine Collector', reference: 'FEE-891', reason: 'Clearing fee capture from batch #0891', actor: 'Fee Engine', timestamp: ago(14), status: 'SETTLED' },
  ];

  const fxCorridors: FxCorridor[] = [
    { id: 'FX-01', pair: 'USD/TZS', base: 'USD', quote: 'TZS', midRate: 2685.40, buyMarginBps: 85, sellMarginBps: 95, dailyVolume: 1_840_000, exposure: 1_620_000, exposureLimit: 2_000_000, provider: 'NMB TIPS FX', providerHealth: 'HEALTHY', status: 'ACTIVE', lastUpdated: ago(1) },
    { id: 'FX-02', pair: 'USD/KES', base: 'USD', quote: 'KES', midRate: 129.15, buyMarginBps: 75, sellMarginBps: 80, dailyVolume: 1_420_000, exposure: 1_380_000, exposureLimit: 1_500_000, provider: 'Stanbic Liquidity', providerHealth: 'HEALTHY', status: 'HEDGE_ALERT', lastUpdated: ago(1) },
    { id: 'FX-03', pair: 'EUR/USD', base: 'EUR', quote: 'USD', midRate: 1.0842, buyMarginBps: 25, sellMarginBps: 25, dailyVolume: 3_250_000, exposure: 980_000, exposureLimit: 3_500_000, provider: 'EBA Clearing FX', providerHealth: 'HEALTHY', status: 'ACTIVE', lastUpdated: ago(1) },
    { id: 'FX-04', pair: 'GBP/USD', base: 'GBP', quote: 'USD', midRate: 1.2695, buyMarginBps: 30, sellMarginBps: 30, dailyVolume: 2_190_000, exposure: 640_000, exposureLimit: 2_500_000, provider: 'Barclays Prime', providerHealth: 'HEALTHY', status: 'ACTIVE', lastUpdated: ago(2) },
    { id: 'FX-05', pair: 'USD/UGX', base: 'USD', quote: 'UGX', midRate: 3718.00, buyMarginBps: 110, sellMarginBps: 125, dailyVolume: 510_000, exposure: 410_000, exposureLimit: 800_000, provider: 'Regional Partner B', providerHealth: 'DEGRADED', status: 'ACTIVE', lastUpdated: ago(7) },
    { id: 'FX-06', pair: 'EUR/TZS', base: 'EUR', quote: 'TZS', midRate: 2911.50, buyMarginBps: 105, sellMarginBps: 115, dailyVolume: 390_000, exposure: 120_000, exposureLimit: 750_000, provider: 'NMB TIPS FX', providerHealth: 'HEALTHY', status: 'PAUSED', lastUpdated: ago(38) },
  ];

  const escrows: EscrowContract[] = [
    { id: 'ESC-8812', title: 'Apex Supply Chain — Industrial Equipment Lot #4', buyerName: 'Apex Holdings Global', sellerName: 'Nordic Freight Systems', amount: 250_000, currency: 'USD', feeAmount: 1_250, status: 'FUNDED', createdAt: ago(195), updatedAt: ago(190), releaseCondition: 'Signed bill of lading + customs clearance receipt' },
    { id: 'ESC-8811', title: 'Cross-Border Grain Export Tranche B', buyerName: 'Gulf Settlements LLC', sellerName: 'Kilimanjaro Agro Ltd', amount: 142_000, currency: 'USD', feeAmount: 710, status: 'ACCEPTED', createdAt: ago(1420), updatedAt: ago(280), releaseCondition: 'Dual inspection certificate verified by buyer agent' },
    { id: 'ESC-8810', title: 'Enterprise SaaS Annual Hardware Escrow', buyerName: 'Pacific Treasury SG', sellerName: 'Vertex Systems Inc', amount: 68_500, currency: 'USD', feeAmount: 342.5, status: 'DISPUTED', createdAt: ago(4200), updatedAt: ago(95), releaseCondition: 'Delivery confirmation within 14 business days', disputeReason: 'Buyer claims 3 of 10 hardware modules arrived damaged in transit.' },
    { id: 'ESC-8809', title: 'Merchant Reserve Release — Holiday Season', buyerName: 'ORBI Risk Hold', sellerName: 'Kibo Retail Group', amount: 94_000, currency: 'USD', feeAmount: 470, status: 'RELEASED', createdAt: ago(7200), updatedAt: ago(610), releaseCondition: 'Zero chargebacks over 30-day rolling window' },
    { id: 'ESC-8808', title: 'Real Estate Earnest Deposit #RE-221', buyerName: 'M. Al-Mansoor', sellerName: 'Coastal Properties TZ', amount: 45_000, currency: 'USD', feeAmount: 225, status: 'REFUNDED', createdAt: ago(9800), updatedAt: ago(1900), releaseCondition: 'Title deed transfer approval' },
  ];

  const organizations: EnterpriseOrg[] = [
    { id: 'ORG-101', name: 'Apex Holdings Global', registrationNumber: 'REG-US-8810492', country: 'US', tier: 'INSTITUTIONAL', status: 'ACTIVE', memberCount: 48, monthlyVolume: 8_420_000, currency: 'USD', singleTxLimit: 500_000, dailyLimit: 2_500_000, treasuryPolicy: '2-of-3 Dual Control above $50k', primaryAdmin: 'Alexander Wright', budgetAlertCount: 1, pendingChanges: 1 },
    { id: 'ORG-102', name: 'Pacific Treasury SG', registrationNumber: 'UEN-201944201K', country: 'SG', tier: 'ENTERPRISE', status: 'ACTIVE', memberCount: 22, monthlyVolume: 4_190_000, currency: 'USD', singleTxLimit: 250_000, dailyLimit: 1_200_000, treasuryPolicy: '2-of-2 above $25k', primaryAdmin: 'Marcus Chen', budgetAlertCount: 0, pendingChanges: 1 },
    { id: 'ORG-103', name: 'Kilimanjaro Agro Ltd', registrationNumber: 'BRELA-102984', country: 'TZ', tier: 'ENTERPRISE', status: 'RECOVERY_REVIEW', memberCount: 14, monthlyVolume: 920_000, currency: 'USD', singleTxLimit: 100_000, dailyLimit: 400_000, treasuryPolicy: '1-of-2 Standard Control', primaryAdmin: 'David Ochieng', budgetAlertCount: 2, pendingChanges: 1 },
    { id: 'ORG-104', name: 'Gulf Settlements LLC', registrationNumber: 'DED-9902184', country: 'AE', tier: 'INSTITUTIONAL', status: 'ACTIVE', memberCount: 31, monthlyVolume: 6_310_000, currency: 'USD', singleTxLimit: 750_000, dailyLimit: 3_000_000, treasuryPolicy: '3-of-5 Board Quorum above $250k', primaryAdmin: 'Sarah Al-Mansoor', budgetAlertCount: 0, pendingChanges: 0 },
    { id: 'ORG-105', name: 'Nordic Freight Systems', registrationNumber: 'SE-559102-8841', country: 'SE', tier: 'GROWTH', status: 'REACTIVATION_PENDING', memberCount: 9, monthlyVolume: 340_000, currency: 'EUR', singleTxLimit: 50_000, dailyLimit: 150_000, treasuryPolicy: '1-of-1 Standard', primaryAdmin: 'Erik Lindqvist', budgetAlertCount: 0, pendingChanges: 1 },
  ];

  const orgCases: OrgLifecycleCase[] = [
    { id: 'OGC-401', orgId: 'ORG-102', orgName: 'Pacific Treasury SG', caseType: 'ADMIN_CHANGE', summary: 'Promote M. Chen to Primary Organization Administrator', requestedBy: 'Carlos Mendez', createdAt: ago(210), status: 'PENDING' },
    { id: 'OGC-402', orgId: 'ORG-103', orgName: 'Kilimanjaro Agro Ltd', caseType: 'RECOVERY', summary: 'Lost hardware key recovery request with 2 trusted recovery contacts signed', requestedBy: 'Support Desk', createdAt: ago(310), status: 'PENDING' },
    { id: 'OGC-403', orgId: 'ORG-105', orgName: 'Nordic Freight Systems', caseType: 'REACTIVATION', summary: 'Dormancy reactivation after updated beneficial ownership filing', requestedBy: 'Sophia Thorne', createdAt: ago(510), status: 'PENDING' },
    { id: 'OGC-404', orgId: 'ORG-101', orgName: 'Apex Holdings Global', caseType: 'BUDGET_ALERT', summary: 'Shared procurement budget crossed 90% monthly threshold ($450k / $500k)', requestedBy: 'Budget Monitor', createdAt: ago(85), status: 'PENDING' },
  ];

  const auditExports: AuditExportPackage[] = [
    { id: 'EXP-2026-19', title: 'Q4 General Ledger & Trial Balance Pack', scope: 'GL Accounts, Journals, Reconciliations', dateRange: 'Oct 1 – Dec 20, 2026', format: 'PDF_ATTESTED', requestedBy: 'Carlos Mendez', requestedAt: ago(45), status: 'READY', sizeLabel: '4.8 MB', sha256Preview: '9f86d081884c7d659a2feaa0c55ad015' },
    { id: 'EXP-2026-18', title: 'December AML & Sanctions Audit Log Export', scope: 'Risk Alerts, Identity Cases, Freezes', dateRange: 'Dec 1 – Dec 20, 2026', format: 'JSON_SIGNED', requestedBy: 'Sophia Thorne', requestedAt: ago(180), status: 'READY', sizeLabel: '12.4 MB', sha256Preview: '4b227777d4dd1fc61c6f884f48641d02' },
    { id: 'EXP-2026-17', title: 'Full Staff Privileged Action Trail', scope: 'Auth, Approvals, Config Changes', dateRange: 'Nov 1 – Nov 30, 2026', format: 'CSV_BUNDLE', requestedBy: 'Devin Vance', requestedAt: ago(1440), status: 'READY', sizeLabel: '7.1 MB', sha256Preview: 'e3b0c44298fc1c149afbf4c8996fb924' },
  ];

  const securityAnomalies: SecurityAnomaly[] = [
    { id: 'ANM-701', detectedAt: ago(19), category: 'VELOCITY', severity: 'HIGH', title: 'Burst payout attempts from newly bound API key', actor: 'merchant_api_8842', status: 'OPEN', signalDetail: '142 payout calls within 90 seconds (baseline: 12/min). Automatic throttling active.' },
    { id: 'ANM-702', detectedAt: ago(68), category: 'RECON_DRIFT', severity: 'MEDIUM', title: 'Paysafe settlement file variance exceeded $2,500', actor: 'OPS-PAYSAFE-USD', status: 'OPEN', signalDetail: 'Unmatched delta of $4,820.00 linked to exception APR-9040.' },
    { id: 'ANM-703', detectedAt: ago(240), category: 'GEO_IMPOSSIBLE', severity: 'HIGH', title: 'Concurrent session login from London and Nairobi (11m gap)', actor: 'usr_agent_509', status: 'CONTAINED', signalDetail: 'Refresh token revoked and forced step-up authentication required.' },
    { id: 'ANM-704', detectedAt: ago(790), category: 'API_ABUSE', severity: 'LOW', title: 'Repeated malformed webhook signature retries', actor: 'webhook_src_198.51.100.4', status: 'DISMISSED', signalDetail: 'Confirmed staging client rotation test with partner team.' },
  ];

  const offlineRequests: OfflineRequest[] = [
    { id: 'OFF-502', channel: 'BANK_SLIP', payerName: 'Serengeti Logistics Ltd', payeeName: 'ORBI Safeguarding Pool', amount: 42_500, currency: 'USD', reference: 'SLIP-2026-88192', status: 'AWAITING_CONFIRMATION', createdAt: ago(28), expiresAt: ahead(400), receiptNote: 'NMB teller stamp #418 verified pending settlement feed' },
    { id: 'OFF-501', channel: 'AGENT_CODE', payerName: 'Grace M. Mwangi', payeeName: 'Kibo Retail Merchant', amount: 1_850, currency: 'USD', reference: 'AGT-773190', status: 'AWAITING_CONFIRMATION', createdAt: ago(46), expiresAt: ahead(190), receiptNote: 'Agent cash-in slip pending supervisor confirmation' },
    { id: 'OFF-500', channel: 'USSD', payerName: 'Hassan Juma', payeeName: 'City Water Utility', amount: 120, currency: 'USD', reference: 'USSD-994022', status: 'CONFIRMED', createdAt: ago(210), expiresAt: ago(90) },
    { id: 'OFF-499', channel: 'OFFLINE_VOUCHER', payerName: 'Field Agent #19', payeeName: 'Cross-Border Cash Out', amount: 640, currency: 'USD', reference: 'VCH-330182', status: 'EXPIRED', createdAt: ago(1600), expiresAt: ago(900) },
  ];

  const documents: DocumentReviewItem[] = [
    { id: 'DOC-881', applicantName: 'Kilimanjaro Agro Ltd', entityType: 'ORGANIZATION', documentType: 'CERTIFICATE_OF_INCORPORATION', country: 'TZ', submittedAt: ago(120), expiryDate: '2030-01-01', confidenceLabel: 'OCR Match: High', status: 'PENDING', referenceCode: 'BRELA-102984' },
    { id: 'DOC-882', applicantName: 'David K. Ochieng', entityType: 'INDIVIDUAL', documentType: 'PASSPORT', country: 'KE', submittedAt: ago(185), expiryDate: '2031-08-14', confidenceLabel: 'OCR Match: High', status: 'PENDING', referenceCode: 'BK-9920144' },
    { id: 'DOC-883', applicantName: 'Nordic Freight Systems', entityType: 'ORGANIZATION', documentType: 'TAX_CLEARANCE', country: 'SE', submittedAt: ago(340), expiryDate: '2027-06-30', confidenceLabel: 'OCR Match: Medium', status: 'PENDING', referenceCode: 'SKV-2026-8841' },
    { id: 'DOC-884', applicantName: 'Elena Rostova', entityType: 'INDIVIDUAL', documentType: 'PROOF_OF_ADDRESS', country: 'DE', submittedAt: ago(1200), expiryDate: '2027-03-01', confidenceLabel: 'OCR Match: High', status: 'VERIFIED', referenceCode: 'ADDR-88102' },
  ];

  const opsRunbooks: OpsRunbookAction[] = [
    { id: 'OPS-204', kind: 'KEY_ROTATION', title: 'Production KMS envelope key rewrap', environment: 'PRODUCTION', requestedBy: 'Hannah Schmidt', status: 'PENDING_APPROVAL', scheduledFor: ahead(180), rtoTarget: '0s downtime', checklistCount: 6, notes: 'Rolling rewrap across primary and DR vaults; dual approval mandatory.' },
    { id: 'OPS-203', kind: 'RESTORE_DRILL', title: 'Q4 Postgres point-in-time recovery drill', environment: 'DR_STANDBY', requestedBy: 'Hannah Schmidt', status: 'APPROVED', scheduledFor: ahead(1440), rtoTarget: '15m RTO / 5m RPO', checklistCount: 9, notes: 'Verify double-entry checksum invariants post-restore.' },
    { id: 'OPS-202', kind: 'BACKUP', title: 'Immutable ledger snapshot to cold vault', environment: 'PRODUCTION', requestedBy: 'Automated Cron', status: 'EXECUTED', scheduledFor: ago(360), rtoTarget: '30m RTO', checklistCount: 4, notes: 'Snapshot verified with SHA-256 chain manifest.' },
    { id: 'OPS-201', kind: 'DEPLOYMENT', title: 'ORBI Core v28.1 hotfix — ISO 20022 pacs.008', environment: 'STAGING', requestedBy: 'Devin Vance', status: 'DRAFT', scheduledFor: ahead(2880), rtoTarget: '2m rollback', checklistCount: 7, notes: 'Awaiting partner sandbox smoke test sign-off.' },
  ];

  const auditEvents: AuditLog[] = [
    { id: 'AUD-55104', timestamp: ago(14), eventType: 'money_movement', action: 'SETTLEMENT_BATCH_POSTED', actorId: 'SYS_SETTLEMENT', actorRole: 'SYSTEM', targetId: 'JRN-2026-1042', status: 'SUCCESS', riskSensitivity: 'MEDIUM', traceId: 'trc_stl_891', summary: 'Posted FedNow batch $425,000.00 across 3 balanced GL lines.' },
    { id: 'AUD-55103', timestamp: ago(22), eventType: 'governance', action: 'TREASURY_WITHDRAWAL_REQUESTED', actorId: 'marcus.chen', actorRole: 'ACCOUNTANT', targetId: 'APR-9041', status: 'SUCCESS', riskSensitivity: 'CRITICAL', traceId: 'trc_trw_9041', summary: 'Dual-control withdrawal of $185,000.00 queued for second checker.' },
    { id: 'AUD-55102', timestamp: ago(68), eventType: 'security', action: 'ANOMALY_RECON_DRIFT_RAISED', actorId: 'SENTINEL_RECON', actorRole: 'SYSTEM', targetId: 'ANM-702', status: 'BLOCKED', riskSensitivity: 'HIGH', traceId: 'trc_rcn_702', summary: 'Flagged $4,820.00 Paysafe variance pending adjustment journal.' },
    { id: 'AUD-55101', timestamp: ago(78), eventType: 'fee', action: 'FX_CORRIDOR_REBALANCE', actorId: 'devin.vance', actorRole: 'SUPER_ADMIN', targetId: 'FX-01', status: 'SUCCESS', riskSensitivity: 'MEDIUM', traceId: 'trc_fx_442', summary: 'Rebalanced USD/TZS liquidity pool with 120 bps realized spread.' },
    { id: 'AUD-55100', timestamp: ago(195), eventType: 'wallet', action: 'ESCROW_CONTRACT_FUNDED', actorId: 'escrow.service', actorRole: 'SYSTEM', targetId: 'ESC-8812', status: 'SUCCESS', riskSensitivity: 'MEDIUM', traceId: 'trc_esc_8812', summary: 'Locked $250,000.00 into ring-fenced escrow liability account 2030.' },
  ];

  return {
    glAccounts,
    journals,
    approvals,
    operationalAccounts,
    accountMovements,
    fxCorridors,
    escrows,
    organizations,
    orgCases,
    auditExports,
    securityAnomalies,
    offlineRequests,
    documents,
    opsRunbooks,
    auditEvents,
    portalTransactions: (() => {
      const users = buildSeedUsers().map(ensureUserVaultTopology);
      const userMap = new Map(users.map((u) => [u.id, u.wallets]));
      return buildSeedTransactions().map((tx) => hydrateTransaction(tx, userMap.get(tx.userId)));
    })(),
    managedUsers: buildSeedUsers().map(ensureUserVaultTopology),
    merchants: buildSeedMerchants(),
    merchantSettlements: buildSeedMerchantSettlements(),
    agents: buildSeedAgents().map(ensureAgentWallets),
    commissions: buildSeedCommissions(),
    serviceAccessRequests: buildSeedServiceAccessRequests(),
    actorActivities: buildSeedActorActivities(),
    orgMembers: buildSeedOrgMembers(),
    orgWallets: buildSeedOrgWallets(),
    feeRules: buildSeedFeeRules(),
    providers: buildSeedProviders(),
    routingRules: buildSeedRoutingRules(),
    gatewayEndpoints: buildSeedGatewayEndpoints(),
    platformConfigs: buildSeedPlatformConfigs(),
    wealthProducts: buildSeedWealthProducts(),
    wealthPositions: buildSeedWealthPositions(),
    geoRiskAlerts: buildSeedGeoRiskAlerts(),
    identityCases: buildSeedIdentityCases(),
    supportCases: buildSeedSupportCases(),
    staffMembers: buildSeedStaffMembers(),
    operatorThreads: buildSeedOperatorThreads(),
    notificationTemplates: buildSeedNotificationTemplates(),
    autopilotRules: buildSeedAutopilotRules(),
    platformRevenueEntries: buildSeedPlatformRevenueEntries(),
    passThroughObligations: buildSeedPassThroughObligations(),
    vendorBills: buildSeedVendorBills(),
    customerInvoices: buildSeedCustomerInvoices(),
    bankStatementLines: buildSeedBankStatementLines(),
    fixedAssets: buildSeedFixedAssets(),
    budgets: buildSeedBudgets(),
    taxRates: buildSeedTaxRates(),
    fiscalPeriods: buildSeedFiscalPeriods(),
    recurringJournals: buildSeedRecurringJournals(),
    globalLock: buildSeedGlobalLock(),
    railCircuitBreakers: buildSeedRailCircuitBreakers(),
    velocityLimits: buildSeedVelocityLimits(),
    reservePolicies: buildSeedReservePolicies(),
  };
}

let stateCache: BankingState | null = null;
const listeners = new Set<() => void>();

function buildEmptyState(): BankingState {
  return {
    glAccounts: [],
    journals: [],
    approvals: [],
    operationalAccounts: [],
    accountMovements: [],
    fxCorridors: [],
    escrows: [],
    organizations: [],
    orgCases: [],
    auditExports: [],
    securityAnomalies: [],
    offlineRequests: [],
    documents: [],
    opsRunbooks: [],
    auditEvents: [],
    portalTransactions: [],
    managedUsers: [],
    merchants: [],
    merchantSettlements: [],
    agents: [],
    commissions: [],
    serviceAccessRequests: [],
    actorActivities: [],
    orgMembers: [],
    orgWallets: [],
    feeRules: [],
    providers: [],
    routingRules: [],
    gatewayEndpoints: [],
    platformConfigs: [],
    wealthProducts: [],
    wealthPositions: [],
    geoRiskAlerts: [],
    identityCases: [],
    supportCases: [],
    staffMembers: [],
    operatorThreads: [],
    notificationTemplates: [],
    autopilotRules: [],
    platformRevenueEntries: [],
    passThroughObligations: [],
    vendorBills: [],
    customerInvoices: [],
    bankStatementLines: [],
    fixedAssets: [],
    budgets: [],
    taxRates: [],
    fiscalPeriods: [],
    recurringJournals: [],
    globalLock: {
      active: false,
      affectedScopes: [],
    },
    railCircuitBreakers: [],
    velocityLimits: [],
    reservePolicies: [],
  };
}

function loadState(): BankingState {
  if (stateCache) return stateCache;
  if (isLocalSeedDisabled()) {
    stateCache = buildEmptyState();
    return stateCache;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BankingState>;
      if (parsed && Array.isArray(parsed.glAccounts) && Array.isArray(parsed.approvals)) {
        const migratedUsers = (
          Array.isArray(parsed.managedUsers) && parsed.managedUsers.length > 0
            ? parsed.managedUsers
            : buildSeedUsers()
        ).map(ensureUserVaultTopology);
        const migratedUserWallets = new Map(migratedUsers.map((u) => [u.id, u.wallets]));
        const migratedTransactions = (
          Array.isArray(parsed.portalTransactions) && parsed.portalTransactions.length > 0
            ? parsed.portalTransactions
            : buildSeedTransactions()
        ).map((tx) => hydrateTransaction(tx, migratedUserWallets.get(tx.userId)));
        stateCache = {
          ...(parsed as BankingState),
          portalTransactions: migratedTransactions,
          managedUsers: migratedUsers,
          merchants: Array.isArray(parsed.merchants) && parsed.merchants.length > 0
            ? parsed.merchants
            : buildSeedMerchants(),
          merchantSettlements: Array.isArray(parsed.merchantSettlements) && parsed.merchantSettlements.length > 0
            ? parsed.merchantSettlements
            : buildSeedMerchantSettlements(),
          agents: Array.isArray(parsed.agents) && parsed.agents.length > 0
            ? parsed.agents.map(ensureAgentWallets)
            : buildSeedAgents().map(ensureAgentWallets),
          commissions: Array.isArray(parsed.commissions) && parsed.commissions.length > 0
            ? parsed.commissions
            : buildSeedCommissions(),
          serviceAccessRequests: Array.isArray(parsed.serviceAccessRequests) && parsed.serviceAccessRequests.length > 0
            ? parsed.serviceAccessRequests
            : buildSeedServiceAccessRequests(),
          actorActivities: Array.isArray(parsed.actorActivities) && parsed.actorActivities.length > 0
            ? parsed.actorActivities
            : buildSeedActorActivities(),
          orgMembers: Array.isArray(parsed.orgMembers) && parsed.orgMembers.length > 0
            ? parsed.orgMembers
            : buildSeedOrgMembers(),
          orgWallets: Array.isArray(parsed.orgWallets) && parsed.orgWallets.length > 0
            ? parsed.orgWallets
            : buildSeedOrgWallets(),
          feeRules: Array.isArray(parsed.feeRules) && parsed.feeRules.length > 0
            ? parsed.feeRules
            : buildSeedFeeRules(),
          providers: Array.isArray(parsed.providers) && parsed.providers.length > 0
            ? parsed.providers
            : buildSeedProviders(),
          routingRules: Array.isArray(parsed.routingRules) && parsed.routingRules.length > 0
            ? parsed.routingRules
            : buildSeedRoutingRules(),
          gatewayEndpoints: Array.isArray(parsed.gatewayEndpoints) && parsed.gatewayEndpoints.length > 0
            ? parsed.gatewayEndpoints
            : buildSeedGatewayEndpoints(),
          platformConfigs: Array.isArray(parsed.platformConfigs) && parsed.platformConfigs.length > 0
            ? parsed.platformConfigs
            : buildSeedPlatformConfigs(),
          wealthProducts: Array.isArray(parsed.wealthProducts) && parsed.wealthProducts.length > 0
            ? parsed.wealthProducts
            : buildSeedWealthProducts(),
          wealthPositions: Array.isArray(parsed.wealthPositions) && parsed.wealthPositions.length > 0
            ? parsed.wealthPositions
            : buildSeedWealthPositions(),
          geoRiskAlerts: Array.isArray(parsed.geoRiskAlerts) && parsed.geoRiskAlerts.length > 0
            ? parsed.geoRiskAlerts
            : buildSeedGeoRiskAlerts(),
          identityCases: Array.isArray(parsed.identityCases) && parsed.identityCases.length > 0
            ? parsed.identityCases
            : buildSeedIdentityCases(),
          supportCases: Array.isArray(parsed.supportCases) && parsed.supportCases.length > 0
            ? parsed.supportCases
            : buildSeedSupportCases(),
          staffMembers: Array.isArray(parsed.staffMembers) && parsed.staffMembers.length > 0
            ? parsed.staffMembers
            : buildSeedStaffMembers(),
          operatorThreads: Array.isArray(parsed.operatorThreads) && parsed.operatorThreads.length > 0
            ? parsed.operatorThreads
            : buildSeedOperatorThreads(),
          notificationTemplates: Array.isArray(parsed.notificationTemplates) && parsed.notificationTemplates.length > 0
            ? parsed.notificationTemplates
            : buildSeedNotificationTemplates(),
          autopilotRules: Array.isArray(parsed.autopilotRules) && parsed.autopilotRules.length > 0
            ? parsed.autopilotRules
            : buildSeedAutopilotRules(),
          platformRevenueEntries: Array.isArray(parsed.platformRevenueEntries) && parsed.platformRevenueEntries.length > 0
            ? parsed.platformRevenueEntries
            : buildSeedPlatformRevenueEntries(),
          passThroughObligations: Array.isArray(parsed.passThroughObligations) && parsed.passThroughObligations.length > 0
            ? parsed.passThroughObligations
            : buildSeedPassThroughObligations(),
          vendorBills: Array.isArray(parsed.vendorBills) && parsed.vendorBills.length > 0
            ? parsed.vendorBills
            : buildSeedVendorBills(),
          customerInvoices: Array.isArray(parsed.customerInvoices) && parsed.customerInvoices.length > 0
            ? parsed.customerInvoices
            : buildSeedCustomerInvoices(),
          bankStatementLines: Array.isArray(parsed.bankStatementLines) && parsed.bankStatementLines.length > 0
            ? parsed.bankStatementLines
            : buildSeedBankStatementLines(),
          fixedAssets: Array.isArray(parsed.fixedAssets) && parsed.fixedAssets.length > 0
            ? parsed.fixedAssets
            : buildSeedFixedAssets(),
          budgets: Array.isArray(parsed.budgets) && parsed.budgets.length > 0
            ? parsed.budgets
            : buildSeedBudgets(),
          taxRates: Array.isArray(parsed.taxRates) && parsed.taxRates.length > 0
            ? parsed.taxRates
            : buildSeedTaxRates(),
          fiscalPeriods: Array.isArray(parsed.fiscalPeriods) && parsed.fiscalPeriods.length > 0
            ? parsed.fiscalPeriods
            : buildSeedFiscalPeriods(),
          recurringJournals: Array.isArray(parsed.recurringJournals) && parsed.recurringJournals.length > 0
            ? parsed.recurringJournals
            : buildSeedRecurringJournals(),
          globalLock:
            parsed.globalLock && typeof parsed.globalLock.active === 'boolean'
              ? {
                  ...buildSeedGlobalLock(),
                  ...parsed.globalLock,
                  affectedScopes: Array.isArray(parsed.globalLock.affectedScopes)
                    ? parsed.globalLock.affectedScopes
                    : buildSeedGlobalLock().affectedScopes,
                }
              : buildSeedGlobalLock(),
          railCircuitBreakers:
            Array.isArray(parsed.railCircuitBreakers) && parsed.railCircuitBreakers.length > 0
              ? parsed.railCircuitBreakers
              : buildSeedRailCircuitBreakers(),
          velocityLimits:
            Array.isArray(parsed.velocityLimits) && parsed.velocityLimits.length > 0
              ? parsed.velocityLimits
              : buildSeedVelocityLimits(),
          reservePolicies:
            Array.isArray(parsed.reservePolicies) && parsed.reservePolicies.length > 0
              ? parsed.reservePolicies
              : buildSeedReservePolicies(),
          glAccounts: (() => {
            const existing: GLAccount[] = parsed.glAccounts;
            const required: GLAccount[] = [
              { code: '1050', name: 'Ring-Fenced Tax & Partner Clearing Pool', accountClass: 'ASSET', normalSide: 'DEBIT', currency: 'USD', balance: 294_000.00, debitTotal: 548_500.00, creditTotal: 254_500.00, isControlAccount: true, reconciledAt: ago(14) },
              { code: '2050', name: 'Government Tax & Duty Payables', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 118_500.00, debitTotal: 94_500.00, creditTotal: 213_000.00, isControlAccount: true, reconciledAt: ago(18) },
              { code: '2060', name: 'Third-Party & Partner Commission Payables', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 144_400.00, debitTotal: 142_000.00, creditTotal: 286_400.00, isControlAccount: true, reconciledAt: ago(16) },
              { code: '2070', name: 'Statutory & Regulatory Levies Payable', accountClass: 'LIABILITY', normalSide: 'CREDIT', currency: 'USD', balance: 31_100.00, debitTotal: 18_000.00, creditTotal: 49_100.00, isControlAccount: true, reconciledAt: ago(35) },
              ...buildAdditionalAccountingGlAccounts(),
            ];
            const codes = new Set(existing.map((a) => a.code));
            const missing = required.filter((r) => !codes.has(r.code));
            return missing.length > 0 ? [...existing, ...missing] : existing;
          })(),
        };
        return stateCache;
      }
    }
  } catch {
    // ignore corrupted local cache
  }
  stateCache = buildInitialState();
  return stateCache;
}

function commit(updater: (prev: BankingState) => BankingState) {
  stateCache = updater(loadState());
  if (!isLocalSeedDisabled()) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateCache));
    } catch {
      // ignore storage quota errors
    }
  }
  listeners.forEach((fn) => fn());
}

registerLocalSeedStore({
  id: 'banking-control',
  storageKey: STORAGE_KEY,
  label: 'Banking Core & Financial Controls',
  countRecords: () => {
    const s = loadState();
    return (
      s.glAccounts.length +
      s.journals.length +
      s.approvals.length +
      s.operationalAccounts.length +
      s.portalTransactions.length +
      s.managedUsers.length +
      s.merchants.length +
      s.agents.length +
      s.railCircuitBreakers.length +
      s.velocityLimits.length +
      s.reservePolicies.length +
      s.auditEvents.length
    );
  },
  clearInMemory: () => {
    stateCache = buildEmptyState();
    listeners.forEach((fn) => fn());
  },
  restoreSeed: () => {
    stateCache = buildInitialState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateCache));
    } catch {
      // ignore storage quota errors
    }
    listeners.forEach((fn) => fn());
  },
});

function computeAuditHash(payload: string): string {
  // Deterministic chained integrity digest (FNV-1a 32-bit x2 hex; mirror with HMAC-SHA256 in Orbi Core BFF)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

let idCounter = 0;
function makeRef(prefix: string): string {
  idCounter = (idCounter + 1) % 10000;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${idCounter.toString(36).toUpperCase().padStart(2, '0')}`;
}

const AUDIT_EVENT_CAP = 500;
let lastAuditAnchor: string | undefined;

function appendAudit(
  prev: BankingState,
  event: Omit<AuditLog, 'id' | 'timestamp' | 'traceId'>
): AuditLog[] {
  const id = makeRef('AUD');
  const timestamp = new Date().toISOString();
  const traceId = `trc_${Date.now().toString(36)}_${idCounter}`;
  const prevHash =
    prev.auditEvents[0]?.integrityHash || prev.auditChainAnchor || lastAuditAnchor || 'GENESIS-00000000';
  const integrityHash = computeAuditHash(
    `${prevHash}|${id}|${timestamp}|${event.action}|${event.actorId}|${event.actorRole}|${event.targetId || ''}|${event.status}|${event.summary || ''}`
  );
  const newItem: AuditLog = {
    ...event,
    id,
    timestamp,
    traceId,
    prevHash,
    integrityHash,
  };
  const next = [newItem, ...prev.auditEvents];
  if (next.length > AUDIT_EVENT_CAP) {
    const evicted = next[AUDIT_EVENT_CAP];
    if (evicted?.integrityHash) {
      lastAuditAnchor = evicted.integrityHash;
    }
    return next.slice(0, AUDIT_EVENT_CAP);
  }
  return next;
}

const NON_BYPASSABLE_FINANCIAL_CATEGORIES = new Set<ApprovalItem['category']>([
  'WALLET_CREDIT',
  'TREASURY_WITHDRAW',
  'TREASURY_REFUND',
  'JOURNAL_REVERSAL',
  'FINANCIAL_EXCEPTION',
  'AUTOSWEEP',
]);

function applyLinesToGl(accounts: GLAccount[], lines: JournalLine[]): GLAccount[] {
  const now = new Date().toISOString();
  return accounts.map((acc) => {
    const matching = lines.filter((l) => l.accountCode === acc.code);
    if (matching.length === 0) return acc;
    const addDebit = matching.reduce((s, l) => s + l.debit, 0);
    const addCredit = matching.reduce((s, l) => s + l.credit, 0);
    const netDelta = acc.normalSide === 'DEBIT' ? addDebit - addCredit : addCredit - addDebit;
    return {
      ...acc,
      debitTotal: Number((acc.debitTotal + addDebit).toFixed(2)),
      creditTotal: Number((acc.creditTotal + addCredit).toFixed(2)),
      balance: Number((acc.balance + netDelta).toFixed(2)),
      reconciledAt: now,
    };
  });
}

const rawBankingActions = {
  postJournalEntry(input: {
    reference: string;
    description: string;
    currency: string;
    source: JournalEntry['source'];
    lines: JournalLine[];
    actor: string;
    role: string;
    date?: string;
    stageAsPending?: boolean;
  }) {
    const normalizedCurrency = (input.currency || 'USD').toUpperCase();
    const hasMixedCurrency = input.lines.some(
      (l) => l.currency && l.currency.toUpperCase() !== normalizedCurrency
    );
    if (hasMixedCurrency) {
      throw new Error(`MIXED_CURRENCY_REJECTED: All journal lines must use ${normalizedCurrency}.`);
    }
    const totalDebit = input.lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = input.lines.reduce((s, l) => s + l.credit, 0);
    if (Math.abs(totalDebit - totalCredit) > 0.005 || totalDebit <= 0) {
      throw new Error('Journal entry must balance exactly (Total Debits must equal Total Credits and exceed 0).');
    }
    const hasNegativeLine = input.lines.some((l) => l.debit < 0 || l.credit < 0);
    if (hasNegativeLine) {
      throw new Error('NEGATIVE_JOURNAL_LINE: Debit and credit amounts must be non-negative.');
    }
    const entryDate = input.date || new Date().toISOString().slice(0, 10);
    const isPending = !!input.stageAsPending;
    const ageMs = Date.now() - Date.parse(`${entryDate}T00:00:00Z`);
    if (!isPending && Number.isFinite(ageMs) && ageMs > 30 * 86_400_000) {
      throw new Error('CLOSED_PERIOD_LOCKED: Entries older than 30 days require staging for dual-control approval.');
    }
    const snapshot = loadState();
    const resolvedRef = (input.reference || '').trim() || makeRef('MAN');
    if (snapshot.journals.some((j) => j.reference.toLowerCase() === resolvedRef.toLowerCase() && j.status !== 'REVERSED')) {
      throw new Error(`DUPLICATE_JOURNAL_REFERENCE: Reference "${resolvedRef}" has already been posted.`);
    }
    const entry: JournalEntry = {
      id: makeRef(`JRN-${new Date().getFullYear()}`),
      reference: resolvedRef,
      date: entryDate,
      postedAt: new Date().toISOString(),
      postedBy: input.actor,
      approvedBy: isPending ? undefined : input.actor,
      description: input.description,
      currency: normalizedCurrency,
      status: isPending ? 'PENDING_APPROVAL' : 'POSTED',
      source: input.source,
      lines: input.lines,
    };
    commit((prev) => ({
      ...prev,
      glAccounts: isPending ? prev.glAccounts : applyLinesToGl(prev.glAccounts, input.lines),
      journals: [entry, ...prev.journals],
      auditChainAnchor: lastAuditAnchor ?? prev.auditChainAnchor,
      auditEvents: appendAudit(prev, {
        eventType: 'money_movement',
        action: isPending ? 'JOURNAL_ENTRY_STAGED' : 'JOURNAL_ENTRY_POSTED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: entry.id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `${entry.description} (${normalizedCurrency} ${totalDebit.toLocaleString('en-US', { minimumFractionDigits: 2 })})`,
      }),
    }));
    return entry;
  },

  reverseJournalEntry(id: string, reason: string, actor: string, role: string): JournalEntry | null {
    let createdReversal: JournalEntry | null = null;
    commit((prev) => {
      const target = prev.journals.find((j) => j.id === id);
      if (!target || target.status !== 'POSTED') return prev;
      const now = new Date().toISOString();
      const reversalLines: JournalLine[] = target.lines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        debit: l.credit,
        credit: l.debit,
        memo: `Reversal of ${target.id}${reason ? ` — ${reason}` : ''}`,
      }));
      const reversal: JournalEntry = {
        id: `JRN-REV-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: `REV-${target.reference}`,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Reversal of ${target.id}: ${target.description}`,
        currency: target.currency,
        status: 'POSTED',
        source: 'REVERSAL',
        lines: reversalLines,
      };
      createdReversal = reversal;
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, reversalLines),
        journals: [
          reversal,
          ...prev.journals.map((j) => (j.id === id ? { ...j, status: 'REVERSED' as const } : j)),
        ],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'JOURNAL_ENTRY_REVERSED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Reversed journal ${id} via ${reversal.id}${reason ? `: ${reason}` : ''}`,
        }),
      };
    });
    return createdReversal;
  },

  approvePendingJournal(id: string, actor: string, role: string) {
    const normalizedActor = actor.trim().toLowerCase();
    const stateSnapshot = loadState();
    const actorRecord = stateSnapshot.staffMembers.find(
      (s) => s.name.trim().toLowerCase() === normalizedActor || s.email.trim().toLowerCase() === normalizedActor
    );
    const isOverride =
      actorRecord?.accessGrants && typeof actorRecord.accessGrants.bypassApprovals === 'boolean'
        ? actorRecord.accessGrants.bypassApprovals
        : role === 'SUPER_ADMIN';
    const target = stateSnapshot.journals.find((j) => j.id === id);
    if (!target || target.status !== 'PENDING_APPROVAL') return;
    if (!isOverride && target.postedBy.trim().toLowerCase() === normalizedActor) {
      commit((prev) => ({
        ...prev,
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'JOURNAL_SELF_APPROVAL_BLOCKED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'FAILED',
          riskSensitivity: 'CRITICAL',
          summary: `Blocked self-approval attempt by maker ${actor} on pending journal ${id}`,
        }),
      }));
      throw new Error('SELF_APPROVAL_NOT_ALLOWED: The maker who staged this journal cannot approve and post it.');
    }
    const selfOverride = isOverride && target.postedBy.trim().toLowerCase() === normalizedActor;
    commit((prev) => {
      const current = prev.journals.find((j) => j.id === id);
      if (!current || current.status !== 'PENDING_APPROVAL') return prev;
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, current.lines),
        journals: prev.journals.map((j) =>
          j.id === id ? { ...j, status: 'POSTED', approvedBy: actor, postedAt: new Date().toISOString() } : j
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: selfOverride ? 'SUPER_ADMIN_DIRECT_OVERRIDE' : 'JOURNAL_ENTRY_APPROVED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: selfOverride ? 'CRITICAL' : 'HIGH',
          summary: selfOverride
            ? `Super Admin direct override posted journal ${current.reference} without second-checker wait.`
            : `Approved and posted pending journal ${current.reference}`,
        }),
      };
    });
  },

  requestDualControlAction(input: {
    category: ApprovalItem['category'];
    title: string;
    subtitle: string;
    severity?: ApprovalItem['severity'];
    amount?: number;
    currency?: string;
    checkerRequired?: number;
    reason: string;
    actor: string;
    actorId?: string;
    role: string;
    beforeSnapshot?: Record<string, string | number>;
    afterSnapshot?: Record<string, string | number>;
    executionPayload?: Record<string, any>;
  }): ApprovalItem {
    const now = new Date();
    const required = Math.max(2, input.checkerRequired ?? 2);
    const id = makeRef('APR');
    const approval: ApprovalItem = {
      id,
      category: input.category,
      title: input.title,
      subtitle: input.subtitle,
      requestedBy: input.actor,
      requestedById: input.actorId,
      requestedRole: input.role,
      requestedAt: now.toISOString(),
      slaDeadline: new Date(now.getTime() + 4 * 3600_000).toISOString(),
      severity: input.severity || 'CRITICAL',
      amount: input.amount,
      currency: input.currency,
      status: 'PENDING',
      checkerRequired: required,
      checkerCount: 0,
      checkerSignatures: [],
      executionPayload: input.executionPayload,
      beforeSnapshot: input.beforeSnapshot,
      afterSnapshot: input.afterSnapshot,
      reason: input.reason,
    };
    commit((prev) => ({
      ...prev,
      approvals: [approval, ...prev.approvals],
      auditChainAnchor: lastAuditAnchor ?? prev.auditChainAnchor,
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'DUAL_CONTROL_REQUESTED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: approval.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        summary: `Queued ${input.category} (${required}-checker quorum): ${input.title}`,
      }),
    }));
    return approval;
  },

  resolveApproval(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    note: string,
    actor: string,
    role: string,
    options?: { superAdminOverride?: boolean; actorId?: string }
  ): { status: 'PENDING' | 'APPROVED' | 'REJECTED'; checkerCount: number; checkerRequired: number; executedRef?: string; overridden?: boolean } {
    const normalizedActor = actor.trim().toLowerCase();
    const normalizedActorId = (options?.actorId || '').trim().toLowerCase();
    const stateSnapshot = loadState();
    const actorRecord = stateSnapshot.staffMembers.find(
      (s) =>
        (normalizedActorId && s.id.toLowerCase() === normalizedActorId) ||
        s.name.trim().toLowerCase() === normalizedActor ||
        s.email.trim().toLowerCase() === normalizedActor
    );
    const hasBypassGrant =
      actorRecord?.accessGrants && typeof actorRecord.accessGrants.bypassApprovals === 'boolean'
        ? actorRecord.accessGrants.bypassApprovals
        : role === 'SUPER_ADMIN';
    const existing = stateSnapshot.approvals.find((a) => a.id === id);
    if (!existing || existing.status !== 'PENDING') {
      throw new Error('Approval request is no longer pending.');
    }

    const isFinancialCategory = NON_BYPASSABLE_FINANCIAL_CATEGORIES.has(existing.category);
    const isDirectOverride = Boolean(
      options?.superAdminOverride && hasBypassGrant && decision === 'APPROVED' && !isFinancialCategory
    );

    const priorSignatures = existing.checkerSignatures || [];

    if (decision === 'APPROVED') {
      const lock = stateSnapshot.globalLock;
      const lockedScopeForCategory: EmergencyLockScope | null =
        existing.category === 'TREASURY_WITHDRAW' || existing.category === 'TREASURY_REFUND' || existing.category === 'AUTOSWEEP'
          ? 'TREASURY_PAYOUTS'
          : existing.category === 'WALLET_CREDIT'
          ? 'WALLET_ADJUSTMENTS'
          : null;
      if (lock?.active && lockedScopeForCategory && lock.affectedScopes.includes(lockedScopeForCategory)) {
        commit((prev) => ({
          ...prev,
          auditEvents: appendAudit(prev, {
            eventType: 'security',
            action: 'EMERGENCY_LOCK_BLOCKED',
            actorId: actor,
            actorRole: role,
            targetId: id,
            status: 'BLOCKED',
            riskSensitivity: 'CRITICAL',
            summary: `Blocked approval execution for ${id} (${existing.category}) while Global Emergency Lock ${lock.incidentRef || ''} is active.`,
          }),
        }));
        throw new Error(`GLOBAL_EMERGENCY_LOCK_ACTIVE: Execution halted under incident ${lock.incidentRef || 'LOCK'}. Authorized admin must unlock first.`);
      }
      if (options?.superAdminOverride && isFinancialCategory) {
        commit((prev) => ({
          ...prev,
          auditEvents: appendAudit(prev, {
            eventType: 'security',
            action: 'FINANCIAL_OVERRIDE_BLOCKED',
            actorId: actor,
            actorRole: role,
            targetId: id,
            status: 'FAILED',
            riskSensitivity: 'CRITICAL',
            summary: `Blocked single-operator override on financial category ${existing.category} (${id})`,
          }),
        }));
        throw new Error('FINANCIAL_OVERRIDE_PROHIBITED: Financial approvals require independent dual-control quorum.');
      }

      const isSameMaker =
        (existing.requestedById && normalizedActorId && existing.requestedById.toLowerCase() === normalizedActorId) ||
        existing.requestedBy.trim().toLowerCase() === normalizedActor;

      if (!isDirectOverride && isSameMaker) {
        commit((prev) => ({
          ...prev,
          auditEvents: appendAudit(prev, {
            eventType: 'security',
            action: 'DUAL_CONTROL_SELF_APPROVAL_BLOCKED',
            actorId: actor,
            actorRole: role,
            targetId: id,
            status: 'FAILED',
            riskSensitivity: 'CRITICAL',
            summary: `Blocked self-approval attempt by maker ${actor} on ${id}`,
          }),
        }));
        throw new Error('SELF_APPROVAL_NOT_ALLOWED: The maker who requested this action cannot approve it.');
      }
      if (
        !isDirectOverride &&
        priorSignatures.some(
          (s) =>
            (normalizedActorId && s.actorUserId && s.actorUserId.toLowerCase() === normalizedActorId) ||
            s.actorId === normalizedActor
        )
      ) {
        throw new Error('OPERATOR_ALREADY_APPROVED: You have already signed this request. A second distinct checker is required.');
      }

      // Pre-validate non-negative wallet balance before mutating state
      if (existing.category === 'WALLET_CREDIT' && existing.executionPayload?.direction === 'DEBIT' && existing.amount) {
        const p = existing.executionPayload;
        const targetWallet =
          p.scope === 'USER'
            ? stateSnapshot.managedUsers.find((u) => u.id === p.ownerId)?.wallets.find((w) => w.id === p.walletId)
            : p.scope === 'MERCHANT'
              ? stateSnapshot.merchants.find((m) => m.id === p.ownerId)?.wallets.find((w) => w.id === p.walletId)
              : stateSnapshot.orgWallets.find((w) => w.id === p.walletId);
        if (targetWallet && targetWallet.availableBalance < existing.amount) {
          throw new Error(
            `INSUFFICIENT_FUNDS: Available balance (${targetWallet.availableBalance.toFixed(2)} ${targetWallet.currency}) is less than debit (${existing.amount.toFixed(2)}).`
          );
        }
      }
    }

    let outcome: { status: 'PENDING' | 'APPROVED' | 'REJECTED'; checkerCount: number; checkerRequired: number; executedRef?: string; overridden?: boolean } = {
      status: existing.status,
      checkerCount: priorSignatures.length,
      checkerRequired: Math.max(1, existing.checkerRequired),
    };

    commit((prev) => {
      const item = prev.approvals.find((a) => a.id === id);
      if (!item || item.status !== 'PENDING') return prev;
      const now = new Date().toISOString();
      const signatures = item.checkerSignatures || [];

      if (decision === 'REJECTED') {
        outcome = { status: 'REJECTED', checkerCount: signatures.length, checkerRequired: item.checkerRequired };
        return {
          ...prev,
          approvals: prev.approvals.map((a) =>
            a.id === id
              ? {
                  ...a,
                  status: 'REJECTED' as const,
                  resolutionNote: note,
                  resolvedBy: actor,
                  resolvedAt: now,
                }
              : a
          ),
          auditChainAnchor: lastAuditAnchor ?? prev.auditChainAnchor,
          auditEvents: appendAudit(prev, {
            eventType: 'governance',
            action: 'DUAL_CONTROL_REJECTED',
            actorId: actor,
            actorRole: role,
            targetId: id,
            status: 'SUCCESS',
            riskSensitivity: item.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
            summary: `Rejected ${item.id} (${item.title}) — ${note}`,
          }),
        };
      }

      const nextSignatures = [
        ...signatures,
        {
          actorId: normalizedActor,
          actorUserId: options?.actorId,
          actorName: actor,
          role,
          note: isDirectOverride ? `[Super Admin Direct Override] ${note}` : note,
          signedAt: now,
        },
      ];
      const quorumMet = isDirectOverride || nextSignatures.length >= Math.max(1, item.checkerRequired);
      const nextStatus: 'PENDING' | 'APPROVED' = quorumMet ? 'APPROVED' : 'PENDING';
      outcome = {
        status: nextStatus,
        checkerCount: nextSignatures.length,
        checkerRequired: Math.max(1, item.checkerRequired),
        overridden: isDirectOverride,
      };

      const updatedApprovals = prev.approvals.map((a) =>
        a.id === id
          ? {
              ...a,
              status: nextStatus,
              checkerCount: nextSignatures.length,
              checkerSignatures: nextSignatures,
              ...(quorumMet
                ? {
                    resolutionNote: isDirectOverride ? `[Super Admin Direct Override] ${note}` : note,
                    resolvedBy: nextSignatures.map((s) => s.actorName).join(', '),
                    resolvedAt: now,
                  }
                : {}),
            }
          : a
      );

      let updatedOps = prev.opsRunbooks;
      let updatedAccounts = prev.operationalAccounts;
      let updatedMovements = prev.accountMovements;
      let updatedGl = prev.glAccounts;
      let updatedJournals = prev.journals;
      let updatedUsers = prev.managedUsers;
      let updatedMerchants = prev.merchants;
      let updatedOrgWallets = prev.orgWallets;
      let executedRef: string | undefined;

      if (quorumMet) {
        const payload = item.executionPayload || {};

        if (item.category === 'OPS_ACTION') {
          updatedOps = prev.opsRunbooks.map((op) =>
            op.status === 'PENDING_APPROVAL' ? { ...op, status: 'APPROVED' } : op
          );
        }

        if ((item.category === 'TREASURY_WITHDRAW' || item.category === 'TREASURY_REFUND') && item.amount) {
          const targetAccountId = String(payload.accountId || 'OPA-001');
          const movType = (payload.type || (item.category === 'TREASURY_REFUND' ? 'REFUND' : 'PAYOUT')) as OperationalAccountMovement['type'];
          const isInflow = movType === 'FUND' || movType === 'FEE_POST' || movType === 'REFUND';
          const delta = isInflow ? item.amount : -item.amount;
          const origRef = payload.originalTransactionId ? `[Orig Tx: ${payload.originalTransactionId}] ` : '';
          executedRef = `MOV-${Math.floor(400 + Math.random() * 599)}`;

          updatedAccounts = prev.operationalAccounts.map((acc) =>
            acc.id === targetAccountId
              ? {
                  ...acc,
                  ledgerBalance: Number((acc.ledgerBalance + delta).toFixed(2)),
                  availableBalance: Number((acc.availableBalance + delta).toFixed(2)),
                  lastSyncedAt: now,
                }
              : acc
          );
          updatedMovements = [
            {
              id: executedRef,
              accountId: targetAccountId,
              type: movType,
              amount: item.amount,
              currency: item.currency || 'USD',
              counterparty: String(payload.counterparty || 'Authorized Treasury Counterparty'),
              reference: item.id,
              reason: `${origRef}${item.reason} | Approved by ${nextSignatures.map((s) => s.actorName).join(' & ')}`,
              actor: nextSignatures.map((s) => s.actorName).join(', '),
              timestamp: now,
              status: 'SETTLED',
            },
            ...prev.accountMovements,
          ];
        }

        if (item.category === 'JOURNAL_REVERSAL' && payload.journalId) {
          const target = prev.journals.find((j) => j.id === payload.journalId);
          if (target && target.status === 'POSTED') {
            const reversalLines: JournalLine[] = target.lines.map((l) => ({
              accountCode: l.accountCode,
              accountName: l.accountName,
              debit: l.credit,
              credit: l.debit,
              memo: `Reversal of ${target.id} (${item.id})`,
            }));
            executedRef = `JRN-REV-${Math.floor(1000 + Math.random() * 8999)}`;
            const reversal: JournalEntry = {
              id: executedRef,
              reference: `REV-${target.reference}`,
              date: now.slice(0, 10),
              postedAt: now,
              postedBy: item.requestedBy,
              approvedBy: nextSignatures.map((s) => s.actorName).join(', '),
              description: `Dual-control reversal of ${target.id}: ${target.description}`,
              currency: target.currency,
              status: 'POSTED',
              source: 'REVERSAL',
              lines: reversalLines,
            };
            updatedGl = applyLinesToGl(prev.glAccounts, reversalLines);
            updatedJournals = [
              reversal,
              ...prev.journals.map((j) => (j.id === target.id ? { ...j, status: 'REVERSED' as const } : j)),
            ];
          }
        }

        if (item.category === 'WALLET_CREDIT' && payload.walletId && item.amount) {
          const isDebit = payload.direction === 'DEBIT';
          const delta = isDebit ? -item.amount : item.amount;
          executedRef = makeRef('ADJ');
          if (payload.scope === 'USER') {
            updatedUsers = prev.managedUsers.map((u) =>
              u.id === payload.ownerId
                ? {
                    ...u,
                    wallets: u.wallets.map((w) =>
                      w.id === payload.walletId
                        ? { ...w, availableBalance: Number((w.availableBalance + delta).toFixed(2)) }
                        : w
                    ),
                  }
                : u
            );
          } else if (payload.scope === 'MERCHANT') {
            updatedMerchants = prev.merchants.map((m) =>
              m.id === payload.ownerId
                ? {
                    ...m,
                    wallets: m.wallets.map((w) =>
                      w.id === payload.walletId
                        ? { ...w, availableBalance: Number((w.availableBalance + delta).toFixed(2)) }
                        : w
                    ),
                  }
                : m
            );
          } else if (payload.scope === 'ORGANIZATION') {
            updatedOrgWallets = prev.orgWallets.map((w) =>
              w.id === payload.walletId
                ? { ...w, availableBalance: Number((w.availableBalance + delta).toFixed(2)) }
                : w
            );
          }
          // Post balanced double-entry GL journal for approved wallet adjustments
          const liabilityCode = payload.scope === 'MERCHANT' ? '2020' : '2010';
          const liabilityName =
            payload.scope === 'MERCHANT' ? 'Merchant Settlement Payables' : 'Customer Wallet Liability Pool';
          const glLines: JournalLine[] = isDebit
            ? [
                { accountCode: liabilityCode, accountName: liabilityName, debit: item.amount, credit: 0, memo: `${executedRef} approved debit` },
                { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: 0, credit: item.amount, memo: `${executedRef} approved debit` },
              ]
            : [
                { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: item.amount, credit: 0, memo: `${executedRef} approved credit` },
                { accountCode: liabilityCode, accountName: liabilityName, debit: 0, credit: item.amount, memo: `${executedRef} approved credit` },
              ];
          updatedGl = applyLinesToGl(updatedGl, glLines);
          updatedJournals = [
            {
              id: makeRef(`JRN-${new Date().getFullYear()}`),
              reference: executedRef,
              date: now.slice(0, 10),
              postedAt: now,
              postedBy: item.requestedBy,
              approvedBy: nextSignatures.map((s) => s.actorName).join(', '),
              description: `Dual-control wallet ${isDebit ? 'debit' : 'credit'} on ${payload.walletId} (${item.id})`,
              currency: item.currency || 'USD',
              status: 'POSTED',
              source: 'MANUAL',
              lines: glLines,
            },
            ...updatedJournals,
          ];
        }
        outcome.executedRef = executedRef;
      }

      return {
        ...prev,
        approvals: updatedApprovals,
        operationalAccounts: updatedAccounts,
        accountMovements: updatedMovements,
        opsRunbooks: updatedOps,
        glAccounts: updatedGl,
        journals: updatedJournals,
        managedUsers: updatedUsers,
        merchants: updatedMerchants,
        orgWallets: updatedOrgWallets,
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: isDirectOverride
            ? 'SUPER_ADMIN_DIRECT_OVERRIDE_EXECUTED'
            : quorumMet
            ? 'DUAL_CONTROL_APPROVED_AND_EXECUTED'
            : 'DUAL_CONTROL_CHECKER_SIGNED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: item.severity === 'CRITICAL' || isDirectOverride ? 'CRITICAL' : 'HIGH',
          summary: isDirectOverride
            ? `Super Admin direct override executed ${item.title}${executedRef ? ` [${executedRef}]` : ''} bypassing approval queue — ${note}`
            : quorumMet
            ? `Quorum met (${nextSignatures.length}/${item.checkerRequired}) and executed ${item.title}${executedRef ? ` [${executedRef}]` : ''} — ${note}`
            : `Signed ${item.id} (${nextSignatures.length}/${item.checkerRequired} checkers). Awaiting independent co-signer.`,
        }),
      };
    });

    return outcome;
  },

  recordAccountMovement(input: {
    accountId: string;
    type: OperationalAccountMovement['type'];
    amount: number;
    counterparty: string;
    reason: string;
    actor: string;
    role: string;
  }) {
    const snap = loadState();
    if (
      snap.globalLock?.active &&
      snap.globalLock.affectedScopes.includes('TREASURY_PAYOUTS') &&
      (input.type === 'PAYOUT' || input.type === 'REFUND' || input.type === 'SWEEP')
    ) {
      commit((prev) => ({
        ...prev,
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'EMERGENCY_LOCK_BLOCKED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: input.accountId,
          status: 'BLOCKED',
          riskSensitivity: 'CRITICAL',
          summary: `Blocked treasury ${input.type} (${input.amount}) while Global Emergency Lock ${snap.globalLock.incidentRef || ''} is active.`,
        }),
      }));
      throw new Error(`GLOBAL_EMERGENCY_LOCK_ACTIVE: Treasury ${input.type.toLowerCase()} halted under incident ${snap.globalLock.incidentRef || 'LOCK'}.`);
    }
    commit((prev) => {
      const account = prev.operationalAccounts.find((a) => a.id === input.accountId);
      if (!account) return prev;
      const isInflow = input.type === 'FUND' || input.type === 'FEE_POST' || input.type === 'REFUND';
      const delta = isInflow ? input.amount : -input.amount;
      const now = new Date().toISOString();
      const movement: OperationalAccountMovement = {
        id: `MOV-${Math.floor(400 + Math.random() * 599)}`,
        accountId: account.id,
        type: input.type,
        amount: input.amount,
        currency: account.currency,
        counterparty: input.counterparty,
        reference: `OPA-${Date.now().toString().slice(-5)}`,
        reason: input.reason,
        actor: input.actor,
        timestamp: now,
        status: 'SETTLED',
      };
      return {
        ...prev,
        operationalAccounts: prev.operationalAccounts.map((a) =>
          a.id === account.id
            ? {
                ...a,
                ledgerBalance: a.ledgerBalance + delta,
                availableBalance: a.availableBalance + delta,
                lastSyncedAt: now,
              }
            : a
        ),
        accountMovements: [movement, ...prev.accountMovements],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `OPERATIONAL_ACCOUNT_${input.type}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: account.code,
          status: 'SUCCESS',
          riskSensitivity: input.amount >= 100_000 ? 'HIGH' : 'MEDIUM',
          summary: `${input.type} ${account.currency} ${input.amount.toLocaleString()} (${input.counterparty})`,
        }),
      };
    });
  },

  updateFxCorridor(
    id: string,
    patch: Partial<Pick<FxCorridor, 'buyMarginBps' | 'sellMarginBps' | 'exposureLimit' | 'status'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const corridor = prev.fxCorridors.find((c) => c.id === id);
      if (!corridor) return prev;
      return {
        ...prev,
        fxCorridors: prev.fxCorridors.map((c) =>
          c.id === id ? { ...c, ...patch, lastUpdated: new Date().toISOString() } : c
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: 'FX_CORRIDOR_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: corridor.pair,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Updated ${corridor.pair}: ${reason}`,
        }),
      };
    });
  },

  transitionEscrow(
    id: string,
    nextStatus: EscrowContract['status'],
    note: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const contract = prev.escrows.find((e) => e.id === id);
      if (!contract) return prev;
      return {
        ...prev,
        escrows: prev.escrows.map((e) =>
          e.id === id
            ? {
                ...e,
                status: nextStatus,
                disputeReason: nextStatus === 'DISPUTED' ? note : e.disputeReason,
                updatedAt: new Date().toISOString(),
              }
            : e
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `ESCROW_${nextStatus}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: nextStatus === 'RELEASED' || nextStatus === 'REFUNDED' ? 'HIGH' : 'MEDIUM',
          summary: `${contract.title} moved to ${nextStatus} — ${note}`,
        }),
      };
    });
  },

  createEscrow(input: {
    title: string;
    buyerName: string;
    sellerName: string;
    amount: number;
    currency: string;
    releaseCondition: string;
    actor: string;
    role: string;
  }) {
    const id = `ESC-${Math.floor(8820 + Math.random() * 999)}`;
    const contract: EscrowContract = {
      id,
      title: input.title,
      buyerName: input.buyerName,
      sellerName: input.sellerName,
      amount: input.amount,
      currency: input.currency,
      feeAmount: Number((input.amount * 0.005).toFixed(2)),
      status: 'FUNDED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      releaseCondition: input.releaseCondition,
    };
    commit((prev) => ({
      ...prev,
      escrows: [contract, ...prev.escrows],
      auditEvents: appendAudit(prev, {
        eventType: 'money_movement',
        action: 'ESCROW_CREATED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Created escrow ${id} for ${input.currency} ${input.amount.toLocaleString()}`,
      }),
    }));
  },

  resolveOrgCase(id: string, decision: 'APPROVED' | 'REJECTED', note: string, actor: string, role: string) {
    commit((prev) => {
      const target = prev.orgCases.find((c) => c.id === id);
      if (!target) return prev;
      return {
        ...prev,
        orgCases: prev.orgCases.map((c) => (c.id === id ? { ...c, status: decision } : c)),
        organizations: prev.organizations.map((o) =>
          o.id === target.orgId
            ? {
                ...o,
                pendingChanges: Math.max(0, o.pendingChanges - 1),
                status:
                  decision === 'APPROVED' && (target.caseType === 'RECOVERY' || target.caseType === 'REACTIVATION')
                    ? 'ACTIVE'
                    : o.status,
              }
            : o
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: `ORG_CASE_${decision}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${target.orgName}: ${target.summary} — ${note}`,
        }),
      };
    });
  },

  updateOrgLimits(id: string, singleTxLimit: number, dailyLimit: number, reason: string, actor: string, role: string) {
    commit((prev) => {
      const org = prev.organizations.find((o) => o.id === id);
      if (!org) return prev;
      return {
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === id ? { ...o, singleTxLimit, dailyLimit } : o
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'ORG_LIMITS_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${org.name}: single=$${singleTxLimit.toLocaleString()}, daily=$${dailyLimit.toLocaleString()} (${reason})`,
        }),
      };
    });
  },

  createAuditExport(input: {
    title: string;
    scope: string;
    dateRange: string;
    format: AuditExportPackage['format'];
    actor: string;
    role: string;
  }) {
    const id = `EXP-2026-${Math.floor(20 + Math.random() * 80)}`;
    const hash = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const pkg: AuditExportPackage = {
      id,
      title: input.title,
      scope: input.scope,
      dateRange: input.dateRange,
      format: input.format,
      requestedBy: input.actor,
      requestedAt: new Date().toISOString(),
      status: 'READY',
      sizeLabel: `${(1.8 + Math.random() * 9.5).toFixed(1)} MB`,
      sha256Preview: hash,
    };
    commit((prev) => ({
      ...prev,
      auditExports: [pkg, ...prev.auditExports],
      auditEvents: appendAudit(prev, {
        eventType: 'security',
        action: 'AUDIT_EXPORT_GENERATED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Generated ${input.format} package: ${input.title}`,
      }),
    }));
  },

  resolveAnomaly(id: string, nextStatus: 'CONTAINED' | 'DISMISSED', note: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      securityAnomalies: prev.securityAnomalies.map((a) =>
        a.id === id ? { ...a, status: nextStatus, signalDetail: `${a.signalDetail} | Resolution: ${note}` } : a
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'security',
        action: `ANOMALY_${nextStatus}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: note,
      }),
    }));
  },

  resolveOfflineRequest(id: string, nextStatus: 'CONFIRMED' | 'REJECTED', note: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      offlineRequests: prev.offlineRequests.map((r) =>
        r.id === id ? { ...r, status: nextStatus, receiptNote: note } : r
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'money_movement',
        action: `OFFLINE_VOUCHER_${nextStatus}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: note,
      }),
    }));
  },

  reviewDocument(id: string, nextStatus: DocumentReviewItem['status'], note: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === id ? { ...d, status: nextStatus, notes: note } : d
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `DOCUMENT_${nextStatus}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: note,
      }),
    }));
  },

  transitionOpsRunbook(id: string, nextStatus: OpsRunbookAction['status'], note: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      opsRunbooks: prev.opsRunbooks.map((o) =>
        o.id === id ? { ...o, status: nextStatus, notes: note || o.notes } : o
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'infrastructure',
        action: `OPS_RUNBOOK_${nextStatus}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'CRITICAL',
        summary: `${id} moved to ${nextStatus}: ${note}`,
      }),
    }));
  },

  createOpsRunbook(input: {
    kind: OpsRunbookAction['kind'];
    title: string;
    environment: OpsRunbookAction['environment'];
    rtoTarget: string;
    notes: string;
    actor: string;
    role: string;
  }) {
    const id = `OPS-${Math.floor(210 + Math.random() * 780)}`;
    const item: OpsRunbookAction = {
      id,
      kind: input.kind,
      title: input.title,
      environment: input.environment,
      requestedBy: input.actor,
      status: 'PENDING_APPROVAL',
      scheduledFor: ahead(360),
      rtoTarget: input.rtoTarget,
      checklistCount: 6,
      notes: input.notes,
    };
    commit((prev) => ({
      ...prev,
      opsRunbooks: [item, ...prev.opsRunbooks],
      auditEvents: appendAudit(prev, {
        eventType: 'infrastructure',
        action: 'OPS_RUNBOOK_CREATED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: `Created ${input.kind} runbook for ${input.environment}`,
      }),
    }));
  },

  updateTransactionStatus(input: {
    id: string;
    nextStatus: PortalTransaction['status'];
    actionLabel: string;
    note: string;
    actor: string;
    role: string;
    holdReason?: string;
    riskSensitivity?: AuditLog['riskSensitivity'];
    fallbackTx?: PortalTransaction;
  }) {
    commit((prev) => {
      const now = new Date().toISOString();
      const existing = prev.portalTransactions.find((t) => t.id === input.id);
      const target = existing || input.fallbackTx;
      if (!target) return prev;
      const updatedTx: PortalTransaction = {
        ...target,
        status: input.nextStatus,
        holdReason: input.nextStatus === 'on_hold' ? (input.holdReason || input.note) : undefined,
        events: [
          {
            id: `EV-${Date.now().toString(36)}`,
            at: now,
            actor: input.actor,
            role: input.role,
            action: input.actionLabel,
            note: input.note,
          },
          ...target.events,
        ],
      };
      return {
        ...prev,
        portalTransactions: existing
          ? prev.portalTransactions.map((tx) => (tx.id === input.id ? updatedTx : tx))
          : [updatedTx, ...prev.portalTransactions],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `TX_${input.actionLabel}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: input.id,
          status: 'SUCCESS',
          riskSensitivity: input.riskSensitivity || 'HIGH',
          summary: `${input.actionLabel} on ${input.id} (${target.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${target.currency}): ${input.note}`,
        }),
      };
    });
  },

  requestTransactionApproval(input: {
    tx: PortalTransaction;
    operation: 'REVERSE' | 'REFUND' | 'HOLD';
    reason: string;
    actor: string;
    role: string;
  }) {
    const id = `APR-${Math.floor(9100 + Math.random() * 899)}`;
    const approval: ApprovalItem = {
      id,
      category: 'FINANCIAL_EXCEPTION',
      title: `${input.operation} transaction ${input.tx.id}`,
      subtitle: `${input.tx.userName} · ${input.tx.rail} · ${input.tx.reference}`,
      requestedBy: input.actor,
      requestedRole: input.role,
      requestedAt: new Date().toISOString(),
      slaDeadline: ahead(180),
      severity: input.operation === 'REVERSE' ? 'CRITICAL' : 'ELEVATED',
      status: 'PENDING',
      amount: input.tx.amount,
      currency: input.tx.currency,
      checkerCount: 0,
      checkerRequired: 2,
      reason: input.reason,
      beforeSnapshot: { txId: input.tx.id, status: input.tx.status, amount: `${input.tx.amount.toFixed(2)} ${input.tx.currency}` },
      afterSnapshot: {
        txId: input.tx.id,
        status: input.operation === 'REVERSE' ? 'reversed' : input.operation === 'REFUND' ? 'refunded' : 'on_hold',
        requestedByRole: input.role,
      },
    };
    commit((prev) => ({
      ...prev,
      approvals: [approval, ...prev.approvals],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `TX_${input.operation}_APPROVAL_REQUESTED`,
        actorId: input.actor,
        actorRole: input.role,
        targetId: input.tx.id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: `Escalated ${input.operation} for ${input.tx.id} into dual-control queue (${id})`,
      }),
    }));
    return approval;
  },

  createPortalTransaction(input: {
    userId: string;
    type: PortalTransaction['type'];
    rail: PortalTransaction['rail'];
    amount: number;
    currency: string;
    reference: string;
    sourceWalletId?: string;
    targetWalletId?: string;
    intermediateVaultId?: string;
    actor: string;
    role: string;
  }) {
    const id = `TXN-${Math.floor(910000 + Math.random() * 89000)}`;
    commit((prev) => {
      const user = prev.managedUsers.find((u) => u.id === input.userId) || prev.managedUsers[0];
      const fee = Number((input.amount * (input.rail === 'Internal Ledger' ? 0 : 0.004)).toFixed(2));
      const defaultOp = user.wallets.find((w) => w.vaultRole === 'OPERATING')?.id || user.wallets[0]?.id || `WLT-${user.id}-USD`;
      const defaultStaking = user.wallets.find((w) => w.vaultRole === 'STAKING_VAULT')?.id || `VLT-${user.id.replace('USR-', '')}-STK`;
      const defaultPaySafe = user.wallets.find((w) => w.vaultRole === 'INTERNAL_TRANSFER')?.id || `VLT-${user.id.replace('USR-', '')}-PSF`;
      const resolvedSource =
        input.sourceWalletId ||
        (input.type === 'deposit' ? `EXT-${input.rail.toUpperCase().replace(/\s+/g, '-')}` : defaultOp);
      const resolvedTarget =
        input.targetWalletId ||
        (input.type === 'deposit'
          ? defaultOp
          : input.type === 'staking'
            ? defaultStaking
            : `EXT-${input.rail.toUpperCase().replace(/\s+/g, '-')}`);
      const resolvedIntermediate =
        input.intermediateVaultId ||
        (input.type === 'transfer' && input.rail === 'Internal Ledger' ? defaultPaySafe : undefined);
      const tx: PortalTransaction = hydrateTransaction(
        {
          id,
          reference: input.reference || `MAN-${Date.now().toString().slice(-4)}`,
          userId: user.id,
          userName: user.name,
          sourceWalletId: resolvedSource,
          targetWalletId: resolvedTarget,
          intermediateVaultId: resolvedIntermediate,
          rail: input.rail,
          type: input.type,
          amount: input.amount,
          fee,
          currency: input.currency,
          status: input.amount >= 50000 ? 'pending' : 'verified',
          riskLevel: input.amount >= 50000 ? 'HIGH' : 'LOW',
          timestamp: new Date().toISOString(),
          events: [
            {
              id: `EV-${Date.now().toString(36)}`,
              at: new Date().toISOString(),
              actor: input.actor,
              role: input.role,
              action: 'INITIATED',
              note: `Manual ${input.type.replace('_', ' ')} submitted via ${input.rail}.`,
            },
          ],
        },
        user.wallets
      );
      return {
        ...prev,
        portalTransactions: [tx, ...prev.portalTransactions],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'TX_CREATED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: tx.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM',
          summary: `Created ${input.type} ${id} for ${user.name} (${input.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${input.currency})`,
        }),
      };
    });
    return id;
  },

  registerManagedUser(input: {
    name: string;
    email: string;
    phone: string;
    country: string;
    tier: ManagedUserProfile['tier'];
    dailyLimit: number;
    actor: string;
    role: string;
  }) {
    const id = `USR-${Math.floor(40200 + Math.random() * 8900)}`;
    const now = new Date().toISOString();
    const user: ManagedUserProfile = {
      id,
      name: input.name,
      email: input.email,
      phone: input.phone || 'Not provided',
      country: input.country.toUpperCase().slice(0, 2) || 'US',
      tier: input.tier,
      status: 'PENDING_KYC',
      kycStatus: 'IN_REVIEW',
      riskLevel: 'LOW',
      dailyLimit: input.dailyLimit || 25000,
      usedToday: 0,
      monthlyVolume: 0,
      joinedAt: now,
      lastActiveAt: now,
      wallets: [
        {
          id: `WLT-${id.slice(-5)}-USD`,
          name: 'Orbi Operating (USD)',
          currency: 'USD',
          availableBalance: 0,
          heldBalance: 0,
          status: 'ACTIVE',
          ibanOrRef: `US88 ORBI 0019 ${Math.floor(1000 + Math.random() * 8999)}`,
          vaultRole: 'OPERATING',
          sourceTable: 'platform_vaults',
          managementTier: 'sovereign',
          isPrimary: true,
          isMaskedFromUser: false,
        },
        {
          id: `VLT-${id.slice(-5)}-PSF`,
          name: 'PaySafe Escrow Vault',
          currency: 'USD',
          availableBalance: 0,
          heldBalance: 0,
          status: 'ACTIVE',
          ibanOrRef: `ESC-OBI-${id.slice(-5)}`,
          vaultRole: 'INTERNAL_TRANSFER',
          sourceTable: 'platform_vaults',
          managementTier: 'sovereign',
          isPrimary: false,
          isMaskedFromUser: true,
        },
      ],
      devices: [],
      notes: [
        {
          id: `NT-${Date.now().toString(36)}`,
          at: now,
          author: input.actor,
          role: input.role,
          text: `Registered managed ${input.tier.toLowerCase()} profile via ORBI Control.`,
        },
      ],
      volumeHistory: [
        { month: 'Jul', volume: 0 },
        { month: 'Aug', volume: 0 },
        { month: 'Sep', volume: 0 },
        { month: 'Oct', volume: 0 },
        { month: 'Nov', volume: 0 },
        { month: 'Dec', volume: 0 },
      ],
    };
    commit((prev) => ({
      ...prev,
      managedUsers: [user, ...prev.managedUsers],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'USER_REGISTERED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Registered ${input.name} (${input.tier})`,
      }),
    }));
    return user;
  },

  updateUserStatus(userId: string, status: ManagedUserProfile['status'], reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              status,
              wallets: u.wallets.map((w) => ({
                ...w,
                status: status === 'SUSPENDED' ? 'FROZEN' : status === 'ACTIVE' ? 'ACTIVE' : w.status,
              })),
              notes: [
                {
                  id: `NT-${Date.now().toString(36)}`,
                  at: new Date().toISOString(),
                  author: actor,
                  role,
                  text: `Account status changed to ${status}: ${reason}`,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `USER_STATUS_${status}`,
        actorId: actor,
        actorRole: role,
        targetId: userId,
        status: 'SUCCESS',
        riskSensitivity: status === 'SUSPENDED' ? 'CRITICAL' : 'HIGH',
        summary: reason,
      }),
    }));
  },

  updateUserKyc(userId: string, kycStatus: ManagedUserProfile['kycStatus'], reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              kycStatus,
              status: kycStatus === 'VERIFIED' && u.status === 'PENDING_KYC' ? 'ACTIVE' : u.status,
              notes: [
                {
                  id: `NT-${Date.now().toString(36)}`,
                  at: new Date().toISOString(),
                  author: actor,
                  role,
                  text: `KYC decision updated to ${kycStatus.replace(/_/g, ' ')}: ${reason}`,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `USER_KYC_${kycStatus}`,
        actorId: actor,
        actorRole: role,
        targetId: userId,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: reason,
      }),
    }));
  },

  updateUserLimit(userId: string, dailyLimit: number, reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              dailyLimit,
              notes: [
                {
                  id: `NT-${Date.now().toString(36)}`,
                  at: new Date().toISOString(),
                  author: actor,
                  role,
                  text: `Daily transaction limit set to $${dailyLimit.toLocaleString('en-US')}: ${reason}`,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'USER_LIMIT_UPDATED',
        actorId: actor,
        actorRole: role,
        targetId: userId,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Updated daily limit to $${dailyLimit.toLocaleString('en-US')}: ${reason}`,
      }),
    }));
  },

  adjustUserWallet(input: {
    userId: string;
    walletId: string;
    direction: 'CREDIT' | 'DEBIT';
    amount: number;
    reason: string;
    actor: string;
    role: string;
    idempotencyKey?: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('INVALID_AMOUNT: Adjustment amount must be a positive number.');
    }
    const snapshot = loadState();
    const userSnap = snapshot.managedUsers.find((u) => u.id === input.userId);
    const walletSnap = userSnap?.wallets.find((w) => w.id === input.walletId);
    if (!userSnap || !walletSnap) {
      throw new Error('WALLET_NOT_FOUND: Target user or wallet could not be located.');
    }
    if (input.direction === 'DEBIT' && walletSnap.availableBalance < input.amount) {
      throw new Error(
        `INSUFFICIENT_FUNDS: Available balance (${walletSnap.availableBalance.toFixed(2)} ${walletSnap.currency}) is insufficient for a debit of ${input.amount.toFixed(2)}.`
      );
    }
    if (
      input.idempotencyKey &&
      snapshot.portalTransactions.some((t) => t.reference === input.idempotencyKey)
    ) {
      throw new Error(`DUPLICATE_IDEMPOTENCY_KEY: Adjustment "${input.idempotencyKey}" has already been executed.`);
    }

    commit((prev) => {
      const user = prev.managedUsers.find((u) => u.id === input.userId);
      const wallet = user?.wallets.find((w) => w.id === input.walletId);
      if (!user || !wallet) return prev;
      if (input.direction === 'DEBIT' && wallet.availableBalance < input.amount) return prev;

      const delta = input.direction === 'CREDIT' ? input.amount : -input.amount;
      const txId = makeRef('TXN');
      const adjRef = input.idempotencyKey || makeRef('ADJ');
      const now = new Date().toISOString();

      const tx: PortalTransaction = hydrateTransaction(
        {
          id: txId,
          reference: adjRef,
          userId: user.id,
          userName: user.name,
          sourceWalletId: input.direction === 'CREDIT' ? 'SYS-TREASURY-1010' : wallet.id,
          targetWalletId: input.direction === 'CREDIT' ? wallet.id : 'SYS-TREASURY-1010',
          rail: 'Internal Ledger',
          type: input.direction === 'CREDIT' ? 'deposit' : 'withdrawal',
          amount: input.amount,
          fee: 0,
          currency: wallet.currency,
          status: 'settled',
          riskLevel: input.amount >= 25000 ? 'HIGH' : 'LOW',
          timestamp: now,
          events: [
            {
              id: makeRef('EV'),
              at: now,
              actor: input.actor,
              role: input.role,
              action: input.direction === 'CREDIT' ? 'MANUAL_CREDIT' : 'MANUAL_DEBIT',
              note: input.reason,
            },
          ],
        },
        user.wallets
      );

      // Post balanced double-entry offsetting GL journal (Treasury 1010 <-> Customer Wallet Liability 2010)
      const glLines: JournalLine[] =
        input.direction === 'CREDIT'
          ? [
              { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: input.amount, credit: 0, memo: `${adjRef} wallet credit` },
              { accountCode: '2010', accountName: 'Customer Wallet Liability Pool', debit: 0, credit: input.amount, memo: `${adjRef} wallet credit` },
            ]
          : [
              { accountCode: '2010', accountName: 'Customer Wallet Liability Pool', debit: input.amount, credit: 0, memo: `${adjRef} wallet debit` },
              { accountCode: '1010', accountName: 'Safeguarding Cash — FedNow / Treasury', debit: 0, credit: input.amount, memo: `${adjRef} wallet debit` },
            ];
      const glJournal: JournalEntry = {
        id: makeRef(`JRN-${new Date().getFullYear()}`),
        reference: adjRef,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: input.actor,
        approvedBy: input.actor,
        description: `Wallet manual ${input.direction.toLowerCase()} on ${wallet.id}: ${input.reason}`,
        currency: wallet.currency,
        status: 'POSTED',
        source: 'MANUAL',
        lines: glLines,
      };

      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, glLines),
        journals: [glJournal, ...prev.journals],
        managedUsers: prev.managedUsers.map((u) =>
          u.id === input.userId
            ? {
                ...u,
                wallets: u.wallets.map((w) =>
                  w.id === input.walletId
                    ? { ...w, availableBalance: Number((w.availableBalance + delta).toFixed(2)) }
                    : w
                ),
                notes: [
                  {
                    id: makeRef('NT'),
                    at: now,
                    author: input.actor,
                    role: input.role,
                    text: `Manual ${input.direction.toLowerCase()} of ${input.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${wallet.currency} on ${wallet.id} (GL ${glJournal.id}): ${input.reason}`,
                  },
                  ...u.notes,
                ],
              }
            : u
        ),
        portalTransactions: [tx, ...prev.portalTransactions],
        auditChainAnchor: lastAuditAnchor ?? prev.auditChainAnchor,
        auditEvents: appendAudit(prev, {
          eventType: 'wallet',
          action: `WALLET_MANUAL_${input.direction}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: input.walletId,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${input.direction} ${input.amount} ${wallet.currency} on ${wallet.id} (GL ${glJournal.id}): ${input.reason}`,
        }),
      };
    });
  },

  holdUserWalletFunds(input: {
    userId: string;
    walletId: string;
    action: 'HOLD' | 'RELEASE_HOLD';
    amount: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const user = prev.managedUsers.find((u) => u.id === input.userId);
      const wallet = user?.wallets.find((w) => w.id === input.walletId);
      if (!user || !wallet || input.amount <= 0) return prev;
      const effectiveAmount =
        input.action === 'HOLD'
          ? Math.min(wallet.availableBalance, input.amount)
          : Math.min(wallet.heldBalance, input.amount);
      if (effectiveAmount <= 0) return prev;
      const now = new Date().toISOString();
      const txId = `TXN-${Math.floor(920000 + Math.random() * 79000)}`;
      const tx: PortalTransaction = hydrateTransaction(
        {
          id: txId,
          reference: `${input.action === 'HOLD' ? 'HLD' : 'REL'}-${Date.now().toString().slice(-4)}`,
          userId: user.id,
          userName: user.name,
          sourceWalletId: input.action === 'HOLD' ? wallet.id : 'SYS-HOLD-2030',
          targetWalletId: input.action === 'HOLD' ? 'SYS-HOLD-2030' : wallet.id,
          rail: 'Internal Ledger',
          type: 'transfer',
          amount: effectiveAmount,
          fee: 0,
          currency: wallet.currency,
          status: input.action === 'HOLD' ? 'on_hold' : 'settled',
          holdReason: input.action === 'HOLD' ? input.reason : undefined,
          riskLevel: input.action === 'HOLD' ? 'HIGH' : 'LOW',
          timestamp: now,
          events: [
            {
              id: `EV-${Date.now().toString(36)}`,
              at: now,
              actor: input.actor,
              role: input.role,
              action: input.action === 'HOLD' ? 'FUNDS_PLACED_ON_HOLD' : 'HOLD_RELEASED',
              note: input.reason,
            },
          ],
        },
        user.wallets
      );

      return {
        ...prev,
        managedUsers: prev.managedUsers.map((u) =>
          u.id === input.userId
            ? {
                ...u,
                wallets: u.wallets.map((w) => {
                  if (w.id !== input.walletId) return w;
                  return input.action === 'HOLD'
                    ? {
                        ...w,
                        availableBalance: Math.max(0, Number((w.availableBalance - effectiveAmount).toFixed(2))),
                        heldBalance: Number((w.heldBalance + effectiveAmount).toFixed(2)),
                      }
                    : {
                        ...w,
                        heldBalance: Math.max(0, Number((w.heldBalance - effectiveAmount).toFixed(2))),
                        availableBalance: Number((w.availableBalance + effectiveAmount).toFixed(2)),
                      };
                }),
                notes: [
                  {
                    id: `NT-${Date.now().toString(36)}`,
                    at: now,
                    author: input.actor,
                    role: input.role,
                    text: `${input.action === 'HOLD' ? 'Placed hold' : 'Released hold'} of ${effectiveAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${wallet.currency} on ${wallet.id}: ${input.reason}`,
                  },
                  ...u.notes,
                ],
              }
            : u
        ),
        portalTransactions: [tx, ...prev.portalTransactions],
        auditEvents: appendAudit(prev, {
          eventType: 'wallet',
          action: input.action === 'HOLD' ? 'WALLET_FUNDS_HELD' : 'WALLET_HOLD_RELEASED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: wallet.id,
          status: 'SUCCESS',
          riskSensitivity: input.action === 'HOLD' ? 'HIGH' : 'MEDIUM',
          summary: `${input.action === 'HOLD' ? 'Held' : 'Released'} ${effectiveAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${wallet.currency} on ${wallet.id}: ${input.reason}`,
        }),
      };
    });
  },

  updateUserWalletStatus(input: {
    userId: string;
    walletId: string;
    status: 'ACTIVE' | 'FROZEN';
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const user = prev.managedUsers.find((u) => u.id === input.userId);
      const wallet = user?.wallets.find((w) => w.id === input.walletId);
      if (!user || !wallet) return prev;
      const now = new Date().toISOString();
      return {
        ...prev,
        managedUsers: prev.managedUsers.map((u) =>
          u.id === input.userId
            ? {
                ...u,
                wallets: u.wallets.map((w) => (w.id === input.walletId ? { ...w, status: input.status } : w)),
                notes: [
                  {
                    id: `NT-${Date.now().toString(36)}`,
                    at: now,
                    author: input.actor,
                    role: input.role,
                    text: `Wallet ${wallet.id} status changed to ${input.status}: ${input.reason}`,
                  },
                  ...u.notes,
                ],
              }
            : u
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'wallet',
          action: `WALLET_STATUS_${input.status}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: wallet.id,
          status: 'SUCCESS',
          riskSensitivity: input.status === 'FROZEN' ? 'CRITICAL' : 'HIGH',
          summary: `${user.name} wallet ${wallet.id} (${wallet.currency}) -> ${input.status}: ${input.reason}`,
        }),
      };
    });
  },

  revokeUserDevice(userId: string, deviceId: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              devices: u.devices.map((d) => (d.id === deviceId ? { ...d, trusted: false } : d)),
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'security',
        action: 'DEVICE_TRUST_REVOKED',
        actorId: actor,
        actorRole: role,
        targetId: `${userId}/${deviceId}`,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Revoked trusted session on device ${deviceId}`,
      }),
    }));
  },

  addUserNote(userId: string, text: string, author: string, role: string) {
    commit((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              notes: [
                {
                  id: `NT-${Date.now().toString(36)}`,
                  at: new Date().toISOString(),
                  author,
                  role,
                  text,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'USER_NOTE_ADDED',
        actorId: author,
        actorRole: role,
        targetId: userId,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: text.slice(0, 90),
      }),
    }));
  },

  // ---------- Merchant Operations ----------
  registerMerchant(input: {
    businessName: string;
    legalName: string;
    category: string;
    contactEmail: string;
    country: string;
    currency: string;
    feeRateBps: number;
    settlementSchedule: MerchantProfile['settlementSchedule'];
    actor: string;
    role: string;
  }) {
    const id = `MRC-${Math.floor(8810 + Math.random() * 1100)}`;
    const now = new Date().toISOString();
    const merchant: MerchantProfile = {
      id,
      businessName: input.businessName,
      legalName: input.legalName || input.businessName,
      category: input.category || 'General Commerce',
      contactEmail: input.contactEmail,
      country: input.country.toUpperCase().slice(0, 2) || 'US',
      status: 'ACTIVE',
      kybStatus: 'IN_REVIEW',
      riskLevel: 'LOW',
      feeRateBps: input.feeRateBps || 150,
      settlementSchedule: input.settlementSchedule,
      settlementAccount: `PENDING-${id.slice(-4)}`,
      pendingSettlement: 0,
      monthlyVolume: 0,
      chargebackRatePct: 0,
      currency: input.currency || 'USD',
      joinedAt: now,
      lastActivityAt: now,
      wallets: [
        {
          id: `MW-${id.slice(-4)}-${input.currency || 'USD'}`,
          label: 'Settlement Clearing',
          currency: input.currency || 'USD',
          availableBalance: 0,
          heldBalance: 0,
          status: 'ACTIVE',
          accountRef: `ORBI-${id}`,
        },
      ],
      volumeHistory: [
        { month: 'Jul', volume: 0 },
        { month: 'Aug', volume: 0 },
        { month: 'Sep', volume: 0 },
        { month: 'Oct', volume: 0 },
        { month: 'Nov', volume: 0 },
        { month: 'Dec', volume: 0 },
      ],
    };
    commit((prev) => ({
      ...prev,
      merchants: [merchant, ...prev.merchants],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'MERCHANT_REGISTERED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Onboarded merchant ${input.businessName} (${input.feeRateBps} bps)`,
      }),
    }));
    return merchant;
  },

  updateMerchantStatus(id: string, status: MerchantProfile['status'], reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      merchants: prev.merchants.map((m) =>
        m.id === id
          ? {
              ...m,
              status,
              lastActivityAt: new Date().toISOString(),
              wallets: m.wallets.map((w) => ({
                ...w,
                status: status === 'SUSPENDED' || status === 'RESTRICTED' ? 'FROZEN' : status === 'ACTIVE' ? 'ACTIVE' : w.status,
              })),
            }
          : m
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `MERCHANT_STATUS_${status}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: status === 'SUSPENDED' ? 'CRITICAL' : 'HIGH',
        summary: reason,
      }),
    }));
  },

  updateMerchantFeeRate(id: string, feeRateBps: number, reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      merchants: prev.merchants.map((m) =>
        m.id === id ? { ...m, feeRateBps, lastActivityAt: new Date().toISOString() } : m
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'fee',
        action: 'MERCHANT_FEE_UPDATED',
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Set fee schedule to ${feeRateBps} bps: ${reason}`,
      }),
    }));
  },

  adjustMerchantWallet(input: {
    merchantId: string;
    walletId: string;
    direction: 'CREDIT' | 'DEBIT';
    amount: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const m = prev.merchants.find((x) => x.id === input.merchantId);
      const w = m?.wallets.find((x) => x.id === input.walletId);
      if (!m || !w) return prev;
      const now = new Date().toISOString();
      const delta = input.direction === 'CREDIT' ? input.amount : -input.amount;
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'MERCHANT',
        actorId: m.id,
        actorName: m.businessName,
        kind: 'WALLET_ADJUST',
        direction: input.direction === 'CREDIT' ? 'IN' : 'OUT',
        amount: input.amount,
        fee: 0,
        currency: w.currency,
        counterparty: 'ORBI Treasury Adjustment',
        reference: `MADJ-${Date.now().toString().slice(-4)}`,
        status: 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: input.reason,
      };
      return {
        ...prev,
        merchants: prev.merchants.map((item) =>
          item.id === m.id
            ? {
                ...item,
                lastActivityAt: now,
                wallets: item.wallets.map((wal) =>
                  wal.id === w.id
                    ? { ...wal, availableBalance: Math.max(0, Number((wal.availableBalance + delta).toFixed(2))) }
                    : wal
                ),
              }
            : item
        ),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'wallet',
          action: `MERCHANT_WALLET_${input.direction}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: w.id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${input.direction} ${input.amount} ${w.currency} on ${m.businessName}: ${input.reason}`,
        }),
      };
    });
  },

  holdMerchantWalletFunds(input: {
    merchantId: string;
    walletId: string;
    action: 'HOLD' | 'RELEASE_HOLD';
    amount: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const m = prev.merchants.find((x) => x.id === input.merchantId);
      const w = m?.wallets.find((x) => x.id === input.walletId);
      if (!m || !w || input.amount <= 0) return prev;
      const now = new Date().toISOString();
      const effectiveAmount =
        input.action === 'HOLD'
          ? Math.min(w.availableBalance, input.amount)
          : Math.min(w.heldBalance, input.amount);
      if (effectiveAmount <= 0) return prev;
      const nextAvailable =
        input.action === 'HOLD'
          ? Math.max(0, Number((w.availableBalance - effectiveAmount).toFixed(2)))
          : Number((w.availableBalance + effectiveAmount).toFixed(2));
      const nextHeld =
        input.action === 'HOLD'
          ? Number((w.heldBalance + effectiveAmount).toFixed(2))
          : Math.max(0, Number((w.heldBalance - effectiveAmount).toFixed(2)));
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'MERCHANT',
        actorId: m.id,
        actorName: m.businessName,
        kind: input.action === 'HOLD' ? 'CHARGEBACK_HOLD' : 'WALLET_ADJUST',
        direction: input.action === 'HOLD' ? 'INTERNAL' : 'IN',
        amount: effectiveAmount,
        fee: 0,
        currency: w.currency,
        counterparty: `${w.label} (${w.id})`,
        reference: `MHLD-${Date.now().toString().slice(-4)}`,
        status: input.action === 'HOLD' ? 'ON_HOLD' : 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: `${input.action === 'HOLD' ? 'HOLD' : 'RELEASE HOLD'}: ${input.reason}`,
      };
      return {
        ...prev,
        merchants: prev.merchants.map((item) =>
          item.id === m.id
            ? {
                ...item,
                lastActivityAt: now,
                wallets: item.wallets.map((wal) =>
                  wal.id === w.id
                    ? { ...wal, availableBalance: nextAvailable, heldBalance: nextHeld }
                    : wal
                ),
              }
            : item
        ),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'wallet',
          action: `MERCHANT_WALLET_${input.action}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: w.id,
          status: 'SUCCESS',
          riskSensitivity: input.action === 'HOLD' ? 'HIGH' : 'MEDIUM',
          summary: `${input.action.replace('_', ' ')} ${effectiveAmount.toLocaleString()} ${w.currency} on ${m.businessName} (${w.label}): ${input.reason}`,
        }),
      };
    });
  },

  updateMerchantWalletStatus(input: {
    merchantId: string;
    walletId: string;
    status: 'ACTIVE' | 'FROZEN';
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const m = prev.merchants.find((x) => x.id === input.merchantId);
      const w = m?.wallets.find((x) => x.id === input.walletId);
      if (!m || !w) return prev;
      const now = new Date().toISOString();
      return {
        ...prev,
        merchants: prev.merchants.map((item) =>
          item.id === m.id
            ? {
                ...item,
                lastActivityAt: now,
                wallets: item.wallets.map((wal) =>
                  wal.id === w.id ? { ...wal, status: input.status } : wal
                ),
              }
            : item
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: `MERCHANT_WALLET_${input.status}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: w.id,
          status: 'SUCCESS',
          riskSensitivity: input.status === 'FROZEN' ? 'HIGH' : 'MEDIUM',
          summary: `${m.businessName} wallet "${w.label}" -> ${input.status}: ${input.reason}`,
        }),
      };
    });
  },

  settleMerchantBatch(settlementId: string, actor: string, role: string) {
    commit((prev) => {
      const stl = prev.merchantSettlements.find((s) => s.id === settlementId);
      if (!stl || (stl.status !== 'PENDING' && stl.status !== 'ON_HOLD')) return prev;
      const now = new Date().toISOString();
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'MERCHANT',
        actorId: stl.merchantId,
        actorName: stl.merchantName,
        kind: 'SETTLEMENT',
        direction: 'OUT',
        amount: stl.netAmount,
        fee: stl.feeAmount,
        currency: stl.currency,
        counterparty: `${stl.rail} Payout`,
        reference: stl.id,
        status: 'SETTLED',
        actor,
        actorRole: role,
        timestamp: now,
      };
      return {
        ...prev,
        merchantSettlements: prev.merchantSettlements.map((s) =>
          s.id === settlementId ? { ...s, status: 'SETTLED', settledAt: now } : s
        ),
        merchants: prev.merchants.map((m) =>
          m.id === stl.merchantId
            ? { ...m, pendingSettlement: Math.max(0, Number((m.pendingSettlement - stl.netAmount).toFixed(2))), lastActivityAt: now }
            : m
        ),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'MERCHANT_SETTLEMENT_RELEASED',
          actorId: actor,
          actorRole: role,
          targetId: settlementId,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Settled ${stl.netAmount.toLocaleString()} ${stl.currency} to ${stl.merchantName}`,
        }),
      };
    });
  },

  updateSettlementStatus(
    settlementId: string,
    nextStatus: 'ON_HOLD' | 'REVERSED' | 'PENDING',
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const stl = prev.merchantSettlements.find((s) => s.id === settlementId);
      if (!stl) return prev;
      const now = new Date().toISOString();
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'MERCHANT',
        actorId: stl.merchantId,
        actorName: stl.merchantName,
        kind: nextStatus === 'REVERSED' ? 'REFUND' : 'CHARGEBACK_HOLD',
        direction: 'INTERNAL',
        amount: stl.netAmount,
        fee: 0,
        currency: stl.currency,
        counterparty: `${stl.rail} Control`,
        reference: stl.id,
        status: nextStatus === 'REVERSED' ? 'REVERSED' : nextStatus === 'ON_HOLD' ? 'ON_HOLD' : 'PENDING',
        actor,
        actorRole: role,
        timestamp: now,
        note: reason,
      };
      return {
        ...prev,
        merchantSettlements: prev.merchantSettlements.map((s) =>
          s.id === settlementId ? { ...s, status: nextStatus, note: reason } : s
        ),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `SETTLEMENT_${nextStatus}`,
          actorId: actor,
          actorRole: role,
          targetId: settlementId,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: `${stl.merchantName} settlement ${settlementId} -> ${nextStatus}: ${reason}`,
        }),
      };
    });
  },

  // ---------- Agent Operations ----------
  registerAgent(input: {
    name: string;
    region: string;
    country: string;
    phone: string;
    tier: AgentProfile['tier'];
    currency: string;
    minFloat: number;
    maxFloat: number;
    dailyCashInLimit: number;
    dailyCashOutLimit: number;
    commissionRateBps: number;
    actor: string;
    role: string;
  }) {
    const id = `AGT-${Math.floor(1010 + Math.random() * 890)}`;
    const now = new Date().toISOString();
    const agent: AgentProfile = {
      id,
      name: input.name,
      agentCode: `${input.country.toUpperCase().slice(0, 2)}-${input.region.slice(0, 3).toUpperCase()}-${id.slice(-3)}`,
      region: input.region,
      country: input.country.toUpperCase().slice(0, 2) || 'TZ',
      phone: input.phone || 'Not provided',
      tier: input.tier,
      status: 'ACTIVE',
      riskLevel: 'LOW',
      currency: input.currency || 'USD',
      serviceFloat: 0,
      minFloat: input.minFloat || 10_000,
      maxFloat: input.maxFloat || 100_000,
      dailyCashInLimit: input.dailyCashInLimit || 50_000,
      dailyCashOutLimit: input.dailyCashOutLimit || 40_000,
      cashInUsedToday: 0,
      cashOutUsedToday: 0,
      commissionRateBps: input.commissionRateBps || 65,
      accruedCommission: 0,
      monthlyVolume: 0,
      lastActivityAt: now,
      joinedAt: now,
      wallets: [
        {
          id: `AW-${id.slice(-4)}-FLT`,
          label: 'Service Float Wallet',
          currency: input.currency || 'USD',
          availableBalance: 0,
          heldBalance: 0,
          status: 'ACTIVE',
          accountRef: `ORBI-${id}-FLT`,
        },
        {
          id: `AW-${id.slice(-4)}-COM`,
          label: 'Commission Wallet',
          currency: input.currency || 'USD',
          availableBalance: 0,
          heldBalance: 0,
          status: 'ACTIVE',
          accountRef: `ORBI-${id}-COM`,
        },
      ],
    };
    commit((prev) => ({
      ...prev,
      agents: [agent, ...prev.agents],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'AGENT_REGISTERED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Registered agent ${input.name} (${agent.agentCode})`,
      }),
    }));
    return agent;
  },

  updateAgentStatus(id: string, status: AgentProfile['status'], reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      agents: prev.agents.map((a) => (a.id === id ? { ...a, status, lastActivityAt: new Date().toISOString() } : a)),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `AGENT_STATUS_${status}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: status === 'FROZEN' ? 'CRITICAL' : 'HIGH',
        summary: reason,
      }),
    }));
  },

  updateAgentFloatPolicy(input: {
    id: string;
    minFloat: number;
    maxFloat: number;
    dailyCashInLimit: number;
    dailyCashOutLimit: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.id === input.id
          ? {
              ...a,
              minFloat: input.minFloat,
              maxFloat: input.maxFloat,
              dailyCashInLimit: input.dailyCashInLimit,
              dailyCashOutLimit: input.dailyCashOutLimit,
            }
          : a
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'AGENT_FLOAT_POLICY_UPDATED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: input.id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: input.reason,
      }),
    }));
  },

  adjustAgentFloat(input: {
    id: string;
    kind: 'FLOAT_TOPUP' | 'FLOAT_RECLAIM' | 'CASH_IN' | 'CASH_OUT';
    amount: number;
    counterparty: string;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const ag = prev.agents.find((a) => a.id === input.id);
      if (!ag) return prev;
      const now = new Date().toISOString();
      const addsFloat = input.kind === 'FLOAT_TOPUP' || input.kind === 'CASH_OUT';
      const delta = addsFloat ? input.amount : -input.amount;
      const commissionEarned =
        input.kind === 'CASH_IN' || input.kind === 'CASH_OUT'
          ? Number(((input.amount * ag.commissionRateBps) / 10_000).toFixed(2))
          : 0;
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'AGENT',
        actorId: ag.id,
        actorName: ag.name,
        kind: input.kind,
        direction: addsFloat ? 'IN' : 'OUT',
        amount: input.amount,
        fee: commissionEarned,
        currency: ag.currency,
        counterparty: input.counterparty,
        reference: `${input.kind.slice(0, 3)}-${Date.now().toString().slice(-4)}`,
        status: 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: input.reason,
      };
      return {
        ...prev,
        agents: prev.agents.map((raw) => {
          if (raw.id !== ag.id) return raw;
          const a = ensureAgentWallets(raw);
          const nextFloat = Math.max(0, Number((a.serviceFloat + delta).toFixed(2)));
          const nextCommission = Number((a.accruedCommission + commissionEarned).toFixed(2));
          const floatId = `AW-${a.id.slice(-4)}-FLT`;
          const commId = `AW-${a.id.slice(-4)}-COM`;
          return {
            ...a,
            serviceFloat: nextFloat,
            cashInUsedToday: input.kind === 'CASH_IN' ? a.cashInUsedToday + input.amount : a.cashInUsedToday,
            cashOutUsedToday: input.kind === 'CASH_OUT' ? a.cashOutUsedToday + input.amount : a.cashOutUsedToday,
            accruedCommission: nextCommission,
            monthlyVolume:
              input.kind === 'CASH_IN' || input.kind === 'CASH_OUT'
                ? a.monthlyVolume + input.amount
                : a.monthlyVolume,
            lastActivityAt: now,
            wallets: (a.wallets ?? []).map((w) => {
              if (w.id === floatId) return { ...w, availableBalance: nextFloat };
              if (w.id === commId && commissionEarned > 0) return { ...w, availableBalance: nextCommission };
              return w;
            }),
          };
        }),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `AGENT_${input.kind}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: ag.id,
          status: 'SUCCESS',
          riskSensitivity: input.amount >= 25_000 ? 'HIGH' : 'MEDIUM',
          summary: `${input.kind} ${input.amount.toLocaleString()} ${ag.currency} on ${ag.name}`,
        }),
      };
    });
  },

  createAgentWallet(input: {
    agentId: string;
    label: string;
    currency: string;
    initialBalance: number;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const raw = prev.agents.find((a) => a.id === input.agentId);
      if (!raw) return prev;
      const ag = ensureAgentWallets(raw);
      const now = new Date().toISOString();
      const currency = (input.currency || ag.currency).toUpperCase().slice(0, 4);
      const suffix = Math.floor(100 + Math.random() * 900);
      const walletId = `AW-${ag.id.slice(-4)}-${currency}-${suffix}`;
      const opening = Math.max(0, Number((input.initialBalance || 0).toFixed(2)));
      const newWallet = {
        id: walletId,
        label: input.label.trim() || `${currency} Collection Wallet`,
        currency,
        availableBalance: opening,
        heldBalance: 0,
        status: 'ACTIVE' as const,
        accountRef: `ORBI-${ag.id}-${currency}-${suffix}`,
      };
      const activities =
        opening > 0
          ? [
              {
                id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
                actorType: 'AGENT' as const,
                actorId: ag.id,
                actorName: ag.name,
                kind: 'WALLET_ADJUST' as const,
                direction: 'IN' as const,
                amount: opening,
                fee: 0,
                currency,
                counterparty: `${newWallet.label} (${walletId})`,
                reference: `WLT-${Date.now().toString().slice(-4)}`,
                status: 'SETTLED' as const,
                actor: input.actor,
                actorRole: input.role,
                timestamp: now,
                note: `Opening balance for new wallet ${newWallet.label}`,
              },
              ...prev.actorActivities,
            ]
          : prev.actorActivities;
      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === ag.id
            ? {
                ...ensureAgentWallets(a),
                wallets: [...(ensureAgentWallets(a).wallets ?? []), newWallet],
                lastActivityAt: now,
              }
            : a
        ),
        actorActivities: activities,
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'AGENT_WALLET_CREATED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: walletId,
          status: 'SUCCESS',
          riskSensitivity: opening >= 10_000 ? 'HIGH' : 'MEDIUM',
          summary: `Created ${currency} wallet "${newWallet.label}" for ${ag.name} (opening ${opening.toLocaleString()} ${currency})`,
        }),
      };
    });
  },

  adjustAgentWallet(input: {
    agentId: string;
    walletId: string;
    direction: 'CREDIT' | 'DEBIT' | 'HOLD' | 'RELEASE_HOLD';
    amount: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const raw = prev.agents.find((a) => a.id === input.agentId);
      if (!raw || input.amount <= 0) return prev;
      const ag = ensureAgentWallets(raw);
      const wallet = (ag.wallets ?? []).find((w) => w.id === input.walletId);
      if (!wallet) return prev;
      const now = new Date().toISOString();
      const floatId = `AW-${ag.id.slice(-4)}-FLT`;
      const commId = `AW-${ag.id.slice(-4)}-COM`;
      let nextAvailable = wallet.availableBalance;
      let nextHeld = wallet.heldBalance;
      let effectiveAmount = input.amount;

      if (input.direction === 'CREDIT') {
        nextAvailable = Number((wallet.availableBalance + input.amount).toFixed(2));
      } else if (input.direction === 'DEBIT') {
        effectiveAmount = Math.min(wallet.availableBalance, input.amount);
        nextAvailable = Math.max(0, Number((wallet.availableBalance - effectiveAmount).toFixed(2)));
      } else if (input.direction === 'HOLD') {
        effectiveAmount = Math.min(wallet.availableBalance, input.amount);
        nextAvailable = Math.max(0, Number((wallet.availableBalance - effectiveAmount).toFixed(2)));
        nextHeld = Number((wallet.heldBalance + effectiveAmount).toFixed(2));
      } else {
        effectiveAmount = Math.min(wallet.heldBalance, input.amount);
        nextHeld = Math.max(0, Number((wallet.heldBalance - effectiveAmount).toFixed(2)));
        nextAvailable = Number((wallet.availableBalance + effectiveAmount).toFixed(2));
      }

      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'AGENT',
        actorId: ag.id,
        actorName: ag.name,
        kind: 'WALLET_ADJUST',
        direction:
          input.direction === 'CREDIT' || input.direction === 'RELEASE_HOLD'
            ? 'IN'
            : input.direction === 'DEBIT'
            ? 'OUT'
            : 'INTERNAL',
        amount: effectiveAmount,
        fee: 0,
        currency: wallet.currency,
        counterparty: `${wallet.label} (${wallet.id})`,
        reference: `WLT-${Date.now().toString().slice(-4)}`,
        status: input.direction === 'HOLD' ? 'ON_HOLD' : 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: `${input.direction.replace('_', ' ')}: ${input.reason}`,
      };

      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== ag.id) return a;
          const hydrated = ensureAgentWallets(a);
          return {
            ...hydrated,
            serviceFloat: wallet.id === floatId ? nextAvailable : hydrated.serviceFloat,
            accruedCommission: wallet.id === commId ? nextAvailable : hydrated.accruedCommission,
            lastActivityAt: now,
            wallets: (hydrated.wallets ?? []).map((w) =>
              w.id === wallet.id ? { ...w, availableBalance: nextAvailable, heldBalance: nextHeld } : w
            ),
          };
        }),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `AGENT_WALLET_${input.direction}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: wallet.id,
          status: 'SUCCESS',
          riskSensitivity: effectiveAmount >= 10_000 || input.direction === 'HOLD' ? 'HIGH' : 'MEDIUM',
          summary: `${input.direction.replace('_', ' ')} ${effectiveAmount.toLocaleString()} ${wallet.currency} on ${ag.name} (${wallet.label}): ${input.reason}`,
        }),
      };
    });
  },

  updateAgentWalletStatus(input: {
    agentId: string;
    walletId: string;
    status: 'ACTIVE' | 'FROZEN';
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const raw = prev.agents.find((a) => a.id === input.agentId);
      if (!raw) return prev;
      const ag = ensureAgentWallets(raw);
      const wallet = (ag.wallets ?? []).find((w) => w.id === input.walletId);
      if (!wallet) return prev;
      const now = new Date().toISOString();
      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== ag.id) return a;
          const hydrated = ensureAgentWallets(a);
          return {
            ...hydrated,
            lastActivityAt: now,
            wallets: (hydrated.wallets ?? []).map((w) =>
              w.id === wallet.id ? { ...w, status: input.status } : w
            ),
          };
        }),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: `AGENT_WALLET_${input.status}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: wallet.id,
          status: 'SUCCESS',
          riskSensitivity: input.status === 'FROZEN' ? 'HIGH' : 'MEDIUM',
          summary: `${ag.name} wallet "${wallet.label}" -> ${input.status}: ${input.reason}`,
        }),
      };
    });
  },

  transferAgentWallet(input: {
    agentId: string;
    fromWalletId: string;
    toWalletId: string;
    amount: number;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const raw = prev.agents.find((a) => a.id === input.agentId);
      if (!raw || input.fromWalletId === input.toWalletId || input.amount <= 0) return prev;
      const ag = ensureAgentWallets(raw);
      const wallets = ag.wallets ?? [];
      const fromW = wallets.find((w) => w.id === input.fromWalletId);
      const toW = wallets.find((w) => w.id === input.toWalletId);
      if (!fromW || !toW) return prev;
      const effectiveAmount = Math.min(fromW.availableBalance, input.amount);
      if (effectiveAmount <= 0) return prev;
      const now = new Date().toISOString();
      const floatId = `AW-${ag.id.slice(-4)}-FLT`;
      const commId = `AW-${ag.id.slice(-4)}-COM`;
      const nextFromBal = Math.max(0, Number((fromW.availableBalance - effectiveAmount).toFixed(2)));
      const nextToBal = Number((toW.availableBalance + effectiveAmount).toFixed(2));
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'AGENT',
        actorId: ag.id,
        actorName: ag.name,
        kind: 'WALLET_ADJUST',
        direction: 'INTERNAL',
        amount: effectiveAmount,
        fee: 0,
        currency: fromW.currency,
        counterparty: `${fromW.label} → ${toW.label}`,
        reference: `SWP-${Date.now().toString().slice(-4)}`,
        status: 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: `Internal wallet transfer: ${input.reason}`,
      };
      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== ag.id) return a;
          const hydrated = ensureAgentWallets(a);
          const updatedWallets = (hydrated.wallets ?? []).map((w) => {
            if (w.id === fromW.id) return { ...w, availableBalance: nextFromBal };
            if (w.id === toW.id) return { ...w, availableBalance: nextToBal };
            return w;
          });
          const nextFloat = updatedWallets.find((w) => w.id === floatId)?.availableBalance ?? hydrated.serviceFloat;
          const nextComm = updatedWallets.find((w) => w.id === commId)?.availableBalance ?? hydrated.accruedCommission;
          return {
            ...hydrated,
            serviceFloat: nextFloat,
            accruedCommission: nextComm,
            lastActivityAt: now,
            wallets: updatedWallets,
          };
        }),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'AGENT_WALLET_TRANSFER',
          actorId: input.actor,
          actorRole: input.role,
          targetId: ag.id,
          status: 'SUCCESS',
          riskSensitivity: effectiveAmount >= 10_000 ? 'HIGH' : 'MEDIUM',
          summary: `Transferred ${effectiveAmount.toLocaleString()} ${fromW.currency} from ${fromW.label} to ${toW.label} on ${ag.name}`,
        }),
      };
    });
  },

  updateAgentActivityStatus(input: {
    activityId: string;
    status: 'SETTLED' | 'ON_HOLD' | 'REVERSED';
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const entry = prev.actorActivities.find((x) => x.id === input.activityId);
      if (!entry || entry.actorType !== 'AGENT' || entry.status === input.status) return prev;
      const now = new Date().toISOString();
      const shouldReverseImpact = input.status === 'REVERSED' && entry.status !== 'REVERSED';

      return {
        ...prev,
        actorActivities: prev.actorActivities.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                status: input.status,
                note: `${item.note ? `${item.note} · ` : ''}[${input.status}] ${input.reason}`,
              }
            : item
        ),
        agents: shouldReverseImpact
          ? prev.agents.map((raw) => {
              if (raw.id !== entry.actorId) return raw;
              const a = ensureAgentWallets(raw);
              const floatId = `AW-${a.id.slice(-4)}-FLT`;
              const commId = `AW-${a.id.slice(-4)}-COM`;
              const affectsFloat =
                entry.kind === 'FLOAT_TOPUP' ||
                entry.kind === 'FLOAT_RECLAIM' ||
                entry.kind === 'CASH_IN' ||
                entry.kind === 'CASH_OUT';
              const floatDelta = affectsFloat
                ? entry.direction === 'IN'
                  ? -entry.amount
                  : entry.amount
                : 0;
              const nextFloat = Math.max(0, Number((a.serviceFloat + floatDelta).toFixed(2)));
              const nextCommission = Math.max(0, Number((a.accruedCommission - (entry.fee || 0)).toFixed(2)));
              return {
                ...a,
                serviceFloat: affectsFloat ? nextFloat : a.serviceFloat,
                accruedCommission: entry.fee > 0 ? nextCommission : a.accruedCommission,
                cashInUsedToday:
                  entry.kind === 'CASH_IN' ? Math.max(0, a.cashInUsedToday - entry.amount) : a.cashInUsedToday,
                cashOutUsedToday:
                  entry.kind === 'CASH_OUT' ? Math.max(0, a.cashOutUsedToday - entry.amount) : a.cashOutUsedToday,
                lastActivityAt: now,
                wallets: (a.wallets ?? []).map((w) => {
                  if (w.id === floatId && affectsFloat) return { ...w, availableBalance: nextFloat };
                  if (w.id === commId && entry.fee > 0) return { ...w, availableBalance: nextCommission };
                  return w;
                }),
              };
            })
          : prev.agents,
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `AGENT_TX_${input.status}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: entry.id,
          status: 'SUCCESS',
          riskSensitivity: input.status === 'REVERSED' ? 'CRITICAL' : input.status === 'ON_HOLD' ? 'HIGH' : 'MEDIUM',
          summary: `${entry.actorName} ${entry.kind} (${entry.amount.toLocaleString()} ${entry.currency}) -> ${input.status}: ${input.reason}`,
        }),
      };
    });
  },

  // ---------- Commissions ----------
  updateCommissionStatus(
    id: string,
    status: CommissionEntry['status'],
    note: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const c = prev.commissions.find((x) => x.id === id);
      if (!c) return prev;
      const now = new Date().toISOString();
      const activities =
        status === 'PAID'
          ? [
              {
                id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
                actorType: c.actorType,
                actorId: c.actorId,
                actorName: c.actorName,
                kind: 'COMMISSION_PAYOUT' as const,
                direction: 'OUT' as const,
                amount: c.amount,
                fee: 0,
                currency: c.currency,
                counterparty: `${c.actorName} Float/Wallet`,
                reference: c.id,
                status: 'SETTLED' as const,
                actor,
                actorRole: role,
                timestamp: now,
                note,
              },
              ...prev.actorActivities,
            ]
          : prev.actorActivities;

      return {
        ...prev,
        commissions: prev.commissions.map((item) =>
          item.id === id ? { ...item, status, disputeReason: status === 'DISPUTED' || status === 'HELD' ? note : item.disputeReason } : item
        ),
        agents:
          status === 'PAID' && c.actorType === 'AGENT'
            ? prev.agents.map((raw) => {
                if (raw.id !== c.actorId) return raw;
                const a = ensureAgentWallets(raw);
                const nextComm = Math.max(0, Number((a.accruedCommission - c.amount).toFixed(2)));
                const commId = `AW-${a.id.slice(-4)}-COM`;
                return {
                  ...a,
                  accruedCommission: nextComm,
                  wallets: (a.wallets ?? []).map((w) =>
                    w.id === commId ? { ...w, availableBalance: nextComm } : w
                  ),
                };
              })
            : prev.agents,
        actorActivities: activities,
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: `COMMISSION_${status}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: status === 'PAID' ? 'HIGH' : 'MEDIUM',
          summary: `${c.actorName} commission ${c.amount} ${c.currency} -> ${status}: ${note}`,
        }),
      };
    });
  },

  // ---------- Service Access Onboarding ----------
  reviewServiceAccessRequest(id: string, decision: 'APPROVED' | 'REJECTED', note: string, actor: string, role: string) {
    commit((prev) => {
      const req = prev.serviceAccessRequests.find((r) => r.id === id);
      if (!req || req.status !== 'PENDING') return prev;
      const now = new Date().toISOString();
      let nextMerchants = prev.merchants;
      let nextAgents = prev.agents;

      if (decision === 'APPROVED' && req.requestedRole === 'MERCHANT') {
        const newId = `MRC-${Math.floor(8820 + Math.random() * 900)}`;
        nextMerchants = [
          {
            id: newId,
            businessName: req.applicantName,
            legalName: req.applicantName,
            category: req.categoryOrRegion,
            contactEmail: req.email,
            country: req.country,
            status: 'ACTIVE',
            kybStatus: 'VERIFIED',
            riskLevel: 'LOW',
            feeRateBps: 150,
            settlementSchedule: 'T+1 Next Day',
            settlementAccount: `PENDING-${newId.slice(-4)}`,
            pendingSettlement: 0,
            monthlyVolume: 0,
            chargebackRatePct: 0,
            currency: req.currency,
            joinedAt: now,
            lastActivityAt: now,
            wallets: [
              { id: `MW-${newId.slice(-4)}-${req.currency}`, label: 'Settlement Clearing', currency: req.currency, availableBalance: 0, heldBalance: 0, status: 'ACTIVE', accountRef: `ORBI-${newId}` },
            ],
            volumeHistory: [{ month: 'Dec', volume: 0 }],
          },
          ...prev.merchants,
        ];
      } else if (decision === 'APPROVED' && req.requestedRole === 'AGENT') {
        const newId = `AGT-${Math.floor(1020 + Math.random() * 800)}`;
        nextAgents = [
          {
            id: newId,
            name: req.applicantName,
            agentCode: `${req.country}-${newId.slice(-3)}`,
            region: req.categoryOrRegion,
            country: req.country,
            phone: req.email,
            tier: 'STANDARD',
            status: 'ACTIVE',
            riskLevel: 'LOW',
            currency: req.currency,
            serviceFloat: 0,
            minFloat: 10_000,
            maxFloat: 100_000,
            dailyCashInLimit: 40_000,
            dailyCashOutLimit: 30_000,
            cashInUsedToday: 0,
            cashOutUsedToday: 0,
            commissionRateBps: 65,
            accruedCommission: 0,
            monthlyVolume: 0,
            lastActivityAt: now,
            joinedAt: now,
            wallets: [
              {
                id: `AW-${newId.slice(-4)}-FLT`,
                label: 'Service Float Wallet',
                currency: req.currency,
                availableBalance: 0,
                heldBalance: 0,
                status: 'ACTIVE',
                accountRef: `ORBI-${newId}-FLT`,
              },
              {
                id: `AW-${newId.slice(-4)}-COM`,
                label: 'Commission Wallet',
                currency: req.currency,
                availableBalance: 0,
                heldBalance: 0,
                status: 'ACTIVE',
                accountRef: `ORBI-${newId}-COM`,
              },
            ],
          },
          ...prev.agents,
        ];
      }

      return {
        ...prev,
        merchants: nextMerchants,
        agents: nextAgents,
        serviceAccessRequests: prev.serviceAccessRequests.map((r) =>
          r.id === id ? { ...r, status: decision, reviewNote: note, reviewedBy: actor } : r
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: `SERVICE_ACCESS_${decision}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${req.requestedRole} application for ${req.applicantName}: ${note}`,
        }),
      };
    });
  },

  // ---------- Organization Account Operations ----------
  registerOrganization(input: {
    name: string;
    registrationNumber: string;
    country: string;
    tier: EnterpriseOrg['tier'];
    currency: string;
    singleTxLimit: number;
    dailyLimit: number;
    primaryAdminName: string;
    primaryAdminEmail: string;
    treasuryPolicy: string;
    actor: string;
    role: string;
  }) {
    const id = `ORG-${Math.floor(110 + Math.random() * 880)}`;
    const now = new Date().toISOString();
    const org: EnterpriseOrg = {
      id,
      name: input.name,
      registrationNumber: input.registrationNumber,
      country: input.country.toUpperCase().slice(0, 2) || 'US',
      tier: input.tier,
      status: 'ACTIVE',
      memberCount: 1,
      monthlyVolume: 0,
      currency: input.currency || 'USD',
      singleTxLimit: input.singleTxLimit || 100_000,
      dailyLimit: input.dailyLimit || 500_000,
      treasuryPolicy: input.treasuryPolicy || '2-of-2 Dual Control above $50k',
      primaryAdmin: input.primaryAdminName,
      budgetAlertCount: 0,
      pendingChanges: 0,
    };
    const wallet: OrgAccountWallet = {
      id: `OW-${id.slice(-3)}-OP`,
      orgId: id,
      name: 'Primary Operating Account',
      accountType: 'OPERATING',
      currency: org.currency,
      availableBalance: 0,
      heldBalance: 0,
      monthlyBudget: org.dailyLimit,
      budgetSpent: 0,
      status: 'ACTIVE',
      ibanOrRef: `${org.country}90 ORBI ${id.slice(-3)} 0001`,
    };
    const member: OrgMember = {
      id: `MBR-${Math.floor(600 + Math.random() * 399)}`,
      orgId: id,
      name: input.primaryAdminName,
      email: input.primaryAdminEmail,
      role: 'PRIMARY_ADMIN',
      status: 'ACTIVE',
      mfaBound: false,
      approvalCap: org.singleTxLimit,
      lastActiveAt: now,
    };
    commit((prev) => ({
      ...prev,
      organizations: [org, ...prev.organizations],
      orgWallets: [wallet, ...prev.orgWallets],
      orgMembers: [member, ...prev.orgMembers],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'ORG_REGISTERED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: `Onboarded organization account ${org.name} (${org.tier})`,
      }),
    }));
    return org;
  },

  updateOrganizationStatus(id: string, status: EnterpriseOrg['status'], reason: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      organizations: prev.organizations.map((o) => (o.id === id ? { ...o, status } : o)),
      orgWallets: prev.orgWallets.map((w) =>
        w.orgId === id
          ? { ...w, status: status === 'RESTRICTED' ? 'FROZEN' : status === 'ACTIVE' ? 'ACTIVE' : w.status }
          : w
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `ORG_STATUS_${status}`,
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: status === 'RESTRICTED' ? 'CRITICAL' : 'HIGH',
        summary: reason,
      }),
    }));
  },

  adjustOrgWallet(input: {
    orgId: string;
    walletId: string;
    direction: 'FUND' | 'DEBIT' | 'PAYOUT';
    amount: number;
    counterparty: string;
    reason: string;
    actor: string;
    role: string;
  }) {
    commit((prev) => {
      const org = prev.organizations.find((o) => o.id === input.orgId);
      const wallet = prev.orgWallets.find((w) => w.id === input.walletId);
      if (!org || !wallet) return prev;
      const now = new Date().toISOString();
      const isIn = input.direction === 'FUND';
      const delta = isIn ? input.amount : -input.amount;
      const activity: ActorActivityEntry = {
        id: `ACT-${Math.floor(9100 + Math.random() * 8900)}`,
        actorType: 'ORGANIZATION',
        actorId: org.id,
        actorName: org.name,
        kind: isIn ? 'ORG_FUNDING' : 'ORG_PAYOUT',
        direction: isIn ? 'IN' : 'OUT',
        amount: input.amount,
        fee: input.direction === 'PAYOUT' ? 25 : 0,
        currency: wallet.currency,
        counterparty: input.counterparty,
        reference: `ORG-${Date.now().toString().slice(-4)}`,
        status: 'SETTLED',
        actor: input.actor,
        actorRole: input.role,
        timestamp: now,
        note: input.reason,
      };
      return {
        ...prev,
        orgWallets: prev.orgWallets.map((w) =>
          w.id === wallet.id
            ? {
                ...w,
                availableBalance: Math.max(0, Number((w.availableBalance + delta).toFixed(2))),
                budgetSpent: !isIn ? w.budgetSpent + input.amount : w.budgetSpent,
              }
            : w
        ),
        organizations: prev.organizations.map((o) =>
          o.id === org.id ? { ...o, monthlyVolume: o.monthlyVolume + input.amount } : o
        ),
        actorActivities: [activity, ...prev.actorActivities],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: `ORG_WALLET_${input.direction}`,
          actorId: input.actor,
          actorRole: input.role,
          targetId: wallet.id,
          status: 'SUCCESS',
          riskSensitivity: input.amount >= 100_000 ? 'CRITICAL' : 'HIGH',
          summary: `${input.direction} ${input.amount.toLocaleString()} ${wallet.currency} on ${org.name} (${input.counterparty})`,
        }),
      };
    });
  },

  addOrgMember(input: {
    orgId: string;
    name: string;
    email: string;
    memberRole: OrgMember['role'];
    approvalCap: number;
    actor: string;
    role: string;
  }) {
    const member: OrgMember = {
      id: `MBR-${Math.floor(600 + Math.random() * 399)}`,
      orgId: input.orgId,
      name: input.name,
      email: input.email,
      role: input.memberRole,
      status: 'ACTIVE',
      mfaBound: false,
      approvalCap: input.approvalCap,
      lastActiveAt: new Date().toISOString(),
    };
    commit((prev) => ({
      ...prev,
      orgMembers: [member, ...prev.orgMembers],
      organizations: prev.organizations.map((o) =>
        o.id === input.orgId
          ? {
              ...o,
              memberCount: o.memberCount + 1,
              primaryAdmin: input.memberRole === 'PRIMARY_ADMIN' ? input.name : o.primaryAdmin,
            }
          : o
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'ORG_MEMBER_ADDED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: input.orgId,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Added ${input.name} as ${input.memberRole} on ${input.orgId}`,
      }),
    }));
  },

  updateOrgMember(
    memberId: string,
    patch: Partial<Pick<OrgMember, 'role' | 'status' | 'approvalCap'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.orgMembers.find((m) => m.id === memberId);
      if (!target) return prev;
      return {
        ...prev,
        orgMembers: prev.orgMembers.map((m) => (m.id === memberId ? { ...m, ...patch } : m)),
        organizations: prev.organizations.map((o) =>
          o.id === target.orgId && patch.role === 'PRIMARY_ADMIN'
            ? { ...o, primaryAdmin: target.name }
            : o
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'ORG_MEMBER_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: `${target.orgId}/${memberId}`,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Updated ${target.name}: ${reason}`,
        }),
      };
    });
  },

  // ---------- Unified Operations Actions ----------

  createFeeRule(
    payload: Omit<FeeRule, 'id' | 'monthlyRevenueUsd' | 'effectiveFrom' | 'updatedBy'>,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const rule: FeeRule = {
        ...payload,
        id: `FEE-${Math.floor(200 + Math.random() * 799)}`,
        monthlyRevenueUsd: 0,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        updatedBy: actor,
      };
      return {
        ...prev,
        feeRules: [rule, ...prev.feeRules],
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: 'FEE_RULE_CREATED',
          actorId: actor,
          actorRole: role,
          targetId: rule.id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Created fee rule ${rule.name} (${rule.bps} bps + $${rule.flatFee.toFixed(2)})`,
        }),
      };
    });
  },

  updateFeeRule(
    id: string,
    patch: Partial<Pick<FeeRule, 'bps' | 'flatFee' | 'minFee' | 'maxFee' | 'status' | 'description'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.feeRules.find((r) => r.id === id);
      if (!target) return prev;
      return {
        ...prev,
        feeRules: prev.feeRules.map((r) =>
          r.id === id ? { ...r, ...patch, updatedBy: actor } : r
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: 'FEE_RULE_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Updated ${target.name}: ${reason}`,
        }),
      };
    });
  },

  updateProvider(
    id: string,
    patch: Partial<Pick<PaymentProvider, 'status' | 'priority' | 'trafficSharePct' | 'dailyCapUsd'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.providers.find((p) => p.id === id);
      if (!target) return prev;
      return {
        ...prev,
        providers: prev.providers.map((p) =>
          p.id === id ? { ...p, ...patch, lastCheckedAt: new Date().toISOString() } : p
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'PROVIDER_ROUTING_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: patch.status === 'CIRCUIT_OPEN' ? 'CRITICAL' : 'HIGH',
          summary: `Updated provider ${target.name}: ${reason}`,
        }),
      };
    });
  },

  toggleRoutingRule(id: string, reason: string, actor: string, role: string) {
    commit((prev) => {
      const target = prev.routingRules.find((r) => r.id === id);
      if (!target) return prev;
      const nextStatus: RoutingRule['status'] = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
      return {
        ...prev,
        routingRules: prev.routingRules.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'ROUTING_RULE_TOGGLED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${nextStatus === 'ACTIVE' ? 'Enabled' : 'Disabled'} ${target.name}: ${reason}`,
        }),
      };
    });
  },

  updateGatewayEndpoint(
    id: string,
    patch: Partial<Pick<GatewayEndpoint, 'status' | 'rateLimitPerMin' | 'keyRotatedAt' | 'webhookRetryCount'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.gatewayEndpoints.find((g) => g.id === id);
      if (!target) return prev;
      return {
        ...prev,
        gatewayEndpoints: prev.gatewayEndpoints.map((g) =>
          g.id === id ? { ...g, ...patch, lastHeartbeatAt: new Date().toISOString() } : g
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'GATEWAY_CONTROL_EXECUTED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${target.name}: ${reason}`,
        }),
      };
    });
  },

  updatePlatformConfig(
    id: string,
    newValue: string,
    publishImmediately: boolean,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.platformConfigs.find((c) => c.id === id);
      if (!target) return prev;
      const nextStatus: PlatformConfigEntry['status'] = publishImmediately
        ? 'PUBLISHED'
        : target.requiresDualControl
        ? 'PENDING_APPROVAL'
        : 'DRAFT';
      const now = new Date().toISOString();
      const approvals: ApprovalItem[] =
        nextStatus === 'PENDING_APPROVAL'
          ? [
              {
                id: `APR-${Math.floor(9100 + Math.random() * 899)}`,
                category: 'OPS_ACTION',
                title: `Config change: ${target.label}`,
                subtitle: `${target.key} · v${target.version} → v${target.version + 1}`,
                requestedBy: actor,
                requestedRole: role,
                requestedAt: now,
                slaDeadline: ahead(240),
                severity: 'ELEVATED',
                status: 'PENDING',
                checkerRequired: 1,
                checkerCount: 0,
                beforeSnapshot: { [target.key]: target.value },
                afterSnapshot: { [target.key]: newValue },
                reason: reason || `Update ${target.label} from ${target.value} to ${newValue}`,
              },
              ...prev.approvals,
            ]
          : prev.approvals;

      return {
        ...prev,
        approvals,
        platformConfigs: prev.platformConfigs.map((c) =>
          c.id === id
            ? {
                ...c,
                value: newValue,
                status: nextStatus,
                version: c.version + 1,
                updatedAt: now,
                updatedBy: actor,
              }
            : c
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: publishImmediately ? 'CONFIG_PUBLISHED' : 'CONFIG_STAGED',
          actorId: actor,
          actorRole: role,
          targetId: target.key,
          status: 'SUCCESS',
          riskSensitivity: target.requiresDualControl ? 'CRITICAL' : 'MEDIUM',
          summary: `${target.label} set to ${newValue} (${nextStatus}): ${reason}`,
        }),
      };
    });
  },

  updateWealthProduct(
    id: string,
    patch: Partial<Pick<WealthProduct, 'apyPct' | 'status' | 'liquidityBufferPct'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.wealthProducts.find((p) => p.id === id);
      if (!target) return prev;
      return {
        ...prev,
        wealthProducts: prev.wealthProducts.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'WEALTH_PRODUCT_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Updated ${target.name}: ${reason}`,
        }),
      };
    });
  },

  updateWealthPositionStatus(
    id: string,
    status: WealthPosition['status'],
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.wealthPositions.find((p) => p.id === id);
      if (!target) return prev;
      return {
        ...prev,
        wealthPositions: prev.wealthPositions.map((p) => (p.id === id ? { ...p, status } : p)),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'WEALTH_POSITION_STATUS',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${target.holderName} position set to ${status}: ${reason}`,
        }),
      };
    });
  },

  updateGeoRiskAlert(
    id: string,
    status: GeoRiskAlert['status'],
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.geoRiskAlerts.find((a) => a.id === id);
      if (!target) return prev;
      return {
        ...prev,
        geoRiskAlerts: prev.geoRiskAlerts.map((a) => (a.id === id ? { ...a, status } : a)),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: `RISK_ALERT_${status}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: target.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
          summary: `${target.title} (${target.countryName}) → ${status}: ${reason}`,
        }),
      };
    });
  },

  reviewIdentityCase(
    id: string,
    decision: IdentityCase['status'],
    notes: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.identityCases.find((c) => c.id === id);
      if (!target) return prev;
      const mappedKyc: ManagedUserProfile['kycStatus'] | null =
        decision === 'APPROVED'
          ? 'VERIFIED'
          : decision === 'RESUBMIT_REQUESTED'
          ? 'RESUBMIT_REQUIRED'
          : decision === 'IN_REVIEW'
          ? 'IN_REVIEW'
          : decision === 'REJECTED'
          ? 'UNVERIFIED'
          : null;
      return {
        ...prev,
        identityCases: prev.identityCases.map((c) =>
          c.id === id ? { ...c, status: decision, notes: notes || c.notes, assignedTo: actor } : c
        ),
        managedUsers: mappedKyc
          ? prev.managedUsers.map((u) =>
              u.id === target.userId
                ? {
                    ...u,
                    kycStatus: mappedKyc,
                    status: decision === 'APPROVED' ? 'ACTIVE' : decision === 'REJECTED' ? 'RESTRICTED' : u.status,
                  }
                : u
            )
          : prev.managedUsers,
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: `IDENTITY_CASE_${decision}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: decision === 'REJECTED' ? 'BLOCKED' : 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `KYC review for ${target.applicantName} marked ${decision}: ${notes}`,
        }),
      };
    });
  },

  replySupportCase(
    id: string,
    body: string,
    isInternalNote: boolean,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.supportCases.find((s) => s.id === id);
      if (!target) return prev;
      const now = new Date().toISOString();
      return {
        ...prev,
        supportCases: prev.supportCases.map((s) =>
          s.id === id
            ? {
                ...s,
                updatedAt: now,
                status: isInternalNote ? s.status : s.status === 'OPEN' ? 'IN_PROGRESS' : s.status,
                messages: [
                  ...s.messages,
                  {
                    id: `sm_${Date.now().toString(36)}`,
                    sender: actor,
                    senderRole: isInternalNote ? 'INTERNAL_NOTE' : 'STAFF',
                    body,
                    sentAt: now,
                  },
                ],
              }
            : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: isInternalNote ? 'SUPPORT_NOTE_ADDED' : 'SUPPORT_REPLY_SENT',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `${isInternalNote ? 'Internal note on' : 'Replied to'} ${target.subject}`,
        }),
      };
    });
  },

  updateSupportCaseStatus(
    id: string,
    status: SupportCase['status'],
    reason: string,
    actor: string,
    role: string
  ) {
    commit((prev) => {
      const target = prev.supportCases.find((s) => s.id === id);
      if (!target) return prev;
      return {
        ...prev,
        supportCases: prev.supportCases.map((s) =>
          s.id === id ? { ...s, status, updatedAt: new Date().toISOString() } : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: `SUPPORT_CASE_${status}`,
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: status === 'ESCALATED' ? 'HIGH' : 'LOW',
          summary: `${target.id} set to ${status}: ${reason}`,
        }),
      };
    });
  },

  assignSupportCase(id: string, assignedTo: string, actor: string, role: string) {
    commit((prev) => {
      const target = prev.supportCases.find((s) => s.id === id);
      if (!target || target.assignedTo === assignedTo) return prev;
      return {
        ...prev,
        supportCases: prev.supportCases.map((s) =>
          s.id === id ? { ...s, assignedTo, updatedAt: new Date().toISOString() } : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'SUPPORT_CASE_ASSIGNED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `${target.id} assigned to ${assignedTo}`,
        }),
      };
    });
  },

  updateSupportCasePriority(id: string, priority: SupportCase['priority'], actor: string, role: string) {
    commit((prev) => {
      const target = prev.supportCases.find((s) => s.id === id);
      if (!target || target.priority === priority) return prev;
      const slaHours = priority === 'URGENT' ? 2 : priority === 'HIGH' ? 8 : priority === 'MEDIUM' ? 24 : 48;
      const slaDueAt =
        target.status === 'RESOLVED'
          ? target.slaDueAt
          : new Date(Date.now() + slaHours * 3600_000).toISOString();
      return {
        ...prev,
        supportCases: prev.supportCases.map((s) =>
          s.id === id ? { ...s, priority, slaDueAt, updatedAt: new Date().toISOString() } : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'SUPPORT_CASE_PRIORITY_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: priority === 'URGENT' ? 'HIGH' : 'LOW',
          summary: `${target.id} priority changed to ${priority}`,
        }),
      };
    });
  },

  createSupportCase(
    input: {
      customerId: string;
      customerName: string;
      customerEmail: string;
      subject: string;
      category: SupportCase['category'];
      priority: SupportCase['priority'];
      channel: SupportCase['channel'];
      relatedTransactionRef?: string;
      initialMessage: string;
    },
    actor: string,
    role: string
  ): SupportCase {
    const now = new Date().toISOString();
    const slaHours = input.priority === 'URGENT' ? 2 : input.priority === 'HIGH' ? 8 : input.priority === 'MEDIUM' ? 24 : 48;
    const slaDueAt = new Date(Date.now() + slaHours * 3600_000).toISOString();
    const newCase: SupportCase = {
      id: `SUP-${Math.floor(4200 + Math.random() * 5700)}`,
      subject: input.subject.trim(),
      customerId: input.customerId,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      channel: input.channel,
      priority: input.priority,
      category: input.category,
      status: 'OPEN',
      assignedTo: actor,
      relatedTransactionRef: input.relatedTransactionRef?.trim() || undefined,
      slaDueAt,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: `MSG-${Date.now()}`,
          sender: actor,
          senderRole: 'STAFF',
          body: input.initialMessage.trim(),
          sentAt: now,
        },
      ],
    };
    commit((prev) => ({
      ...prev,
      supportCases: [newCase, ...prev.supportCases],
      managedUsers: prev.managedUsers.map((u) =>
        u.id === input.customerId
          ? {
              ...u,
              notes: [
                {
                  id: `NOTE-${Date.now()}`,
                  at: now,
                  author: actor,
                  role,
                  text: `Opened support case ${newCase.id} (${input.priority} · ${input.category.replace(/_/g, ' ')}): ${input.subject}`,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'SUPPORT_CASE_CREATED',
        actorId: actor,
        actorRole: role,
        targetId: input.customerId,
        status: 'SUCCESS',
        riskSensitivity: input.priority === 'URGENT' ? 'HIGH' : 'LOW',
        summary: `Created ${newCase.id} for ${input.customerName}: ${newCase.subject}`,
      }),
    }));
    return newCase;
  },

  escalateUserToRisk(
    input: {
      userId: string;
      userName: string;
      country: string;
      category: GeoRiskAlert['category'];
      severity: GeoRiskAlert['severity'];
      amountAtRiskUsd: number;
      description: string;
    },
    actor: string,
    role: string
  ): GeoRiskAlert {
    const now = new Date().toISOString();
    const alert: GeoRiskAlert = {
      id: `RSK-${Math.floor(7100 + Math.random() * 2800)}`,
      title: `Staff Escalation · ${input.category.replace(/_/g, ' ')}`,
      region: input.country === 'TZ' || input.country === 'KE' || input.country === 'UG' ? 'East Africa' : 'Global',
      countryCode: input.country.slice(0, 2).toUpperCase() || 'US',
      countryName: input.country || 'United States',
      lat: 0,
      lng: 0,
      severity: input.severity,
      category: input.category,
      amountAtRiskUsd: Math.max(0, input.amountAtRiskUsd),
      affectedUserId: input.userId,
      affectedName: input.userName,
      status: 'OPEN',
      createdAt: now,
      assignedTo: 'Risk & Compliance Queue',
      description: input.description.trim(),
    };
    commit((prev) => ({
      ...prev,
      geoRiskAlerts: [alert, ...prev.geoRiskAlerts],
      managedUsers: prev.managedUsers.map((u) =>
        u.id === input.userId
          ? {
              ...u,
              notes: [
                {
                  id: `NOTE-${Date.now()}`,
                  at: now,
                  author: actor,
                  role,
                  text: `Escalated to Risk (${alert.id} · ${input.severity}): ${input.description}`,
                },
                ...u.notes,
              ],
            }
          : u
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'security',
        action: 'USER_ESCALATED_TO_RISK',
        actorId: actor,
        actorRole: role,
        targetId: input.userId,
        status: 'SUCCESS',
        riskSensitivity: input.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        summary: `Escalated ${input.userName} (${alert.id}): ${input.description}`,
      }),
    }));
    return alert;
  },

  requestPasswordReset(
    userId: string,
    revokeDevices: boolean,
    reason: string,
    actor: string,
    role: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.managedUsers.find((u) => u.id === userId);
      if (!target) return prev;
      return {
        ...prev,
        managedUsers: prev.managedUsers.map((u) =>
          u.id === userId
            ? {
                ...u,
                devices: revokeDevices ? u.devices.map((d) => ({ ...d, trusted: false })) : u.devices,
                notes: [
                  {
                    id: `NOTE-${Date.now()}`,
                    at: now,
                    author: actor,
                    role,
                    text: `Password reset link dispatched${revokeDevices ? ' & all trusted devices revoked' : ''}: ${reason}`,
                  },
                  ...u.notes,
                ],
              }
            : u
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: revokeDevices ? 'PWD_RESET_AND_LOGOUT' : 'PWD_RESET_DISPATCHED',
          actorId: actor,
          actorRole: role,
          targetId: userId,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `${target.name}: ${reason}`,
        }),
      };
    });
  },

  inviteStaffMember(
    payload: { name: string; email: string; role: Role; department: string; location: string; approvalLimitUsd: number; phone?: string },
    actor: string,
    actorRole: string
  ): StaffMember {
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const tokenBytes =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    const member: StaffMember = {
      id: `STF-${Math.floor(100 + Math.random() * 899)}`,
      ...payload,
      status: 'INVITED',
      mfaEnabled: false,
      activeSessions: 0,
      lastActiveAt: now.toISOString(),
      joinedAt: now.toISOString().slice(0, 10),
      onboardingMode: 'INVITE',
      invitedBy: actor,
      invitedAt: now.toISOString(),
      inviteExpiresAt: expires.toISOString(),
      inviteToken: `inv_${tokenBytes.slice(0, 20)}`,
    };
    commit((prev) => ({
      ...prev,
      staffMembers: [member, ...prev.staffMembers],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'STAFF_INVITED',
        actorId: actor,
        actorRole,
        targetId: member.id,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: `Invited ${member.name} (${member.role}) to ${member.department} · expires ${expires.toISOString().slice(0, 10)}`,
      }),
    }));
    return member;
  },

  createStaffMemberDirect(
    payload: {
      id?: string;
      name: string;
      email: string;
      role: Role;
      department: string;
      location: string;
      approvalLimitUsd: number;
      phone?: string;
      mustChangePassword?: boolean;
      provisionedViaCore?: boolean;
    },
    actor: string,
    actorRole: string
  ): StaffMember {
    const now = new Date();
    const member: StaffMember = {
      id: payload.id || `STF-${Math.floor(100 + Math.random() * 899)}`,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      department: payload.department,
      location: payload.location,
      phone: payload.phone,
      approvalLimitUsd: payload.approvalLimitUsd,
      status: 'ACTIVE',
      mfaEnabled: false,
      activeSessions: 0,
      lastActiveAt: now.toISOString(),
      joinedAt: now.toISOString().slice(0, 10),
      onboardingMode: 'DIRECT',
      invitedBy: actor,
      mustChangePassword: payload.mustChangePassword ?? true,
    };
    commit((prev) => ({
      ...prev,
      staffMembers: [member, ...prev.staffMembers],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: payload.provisionedViaCore ? 'STAFF_CREATED_CORE' : 'STAFF_CREATED_LOCAL',
        actorId: actor,
        actorRole,
        targetId: member.id,
        status: 'SUCCESS',
        riskSensitivity: 'CRITICAL',
        summary: `Directly provisioned ${member.name} (${member.role}) in ${member.department}${member.mustChangePassword ? ' · password reset required on first sign-in' : ''}`,
      }),
    }));
    return member;
  },

  resendStaffInvite(id: string, actor: string, actorRole: string): StaffMember | null {
    let updated: StaffMember | null = null;
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const tokenBytes =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    commit((prev) => {
      const target = prev.staffMembers.find((s) => s.id === id);
      if (!target || target.status !== 'INVITED') return prev;
      updated = {
        ...target,
        invitedBy: actor,
        invitedAt: now.toISOString(),
        inviteExpiresAt: expires.toISOString(),
        inviteToken: `inv_${tokenBytes.slice(0, 20)}`,
        lastActiveAt: now.toISOString(),
      };
      return {
        ...prev,
        staffMembers: prev.staffMembers.map((s) => (s.id === id ? updated! : s)),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'STAFF_INVITE_RESENT',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Reissued 7-day onboarding invite for ${target.name} (${target.email})`,
        }),
      };
    });
    return updated;
  },

  activateInvitedStaff(id: string, reason: string, actor: string, actorRole: string) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.staffMembers.find((s) => s.id === id);
      if (!target || target.status !== 'INVITED') return prev;
      return {
        ...prev,
        staffMembers: prev.staffMembers.map((s) =>
          s.id === id
            ? {
                ...s,
                status: 'ACTIVE',
                inviteToken: undefined,
                inviteExpiresAt: undefined,
                mustChangePassword: true,
                lastActiveAt: now,
              }
            : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'STAFF_INVITE_ACTIVATED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Activated invited operator ${target.name}: ${reason}`,
        }),
      };
    });
  },

  revokeStaffInvite(id: string, reason: string, actor: string, actorRole: string) {
    commit((prev) => {
      const target = prev.staffMembers.find((s) => s.id === id);
      if (!target || target.status !== 'INVITED') return prev;
      return {
        ...prev,
        staffMembers: prev.staffMembers.filter((s) => s.id !== id),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'STAFF_INVITE_REVOKED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Revoked pending invite for ${target.name} (${target.email}): ${reason}`,
        }),
      };
    });
  },

  updateStaffMember(
    id: string,
    patch: Partial<Pick<StaffMember, 'role' | 'status' | 'mfaEnabled' | 'activeSessions' | 'approvalLimitUsd' | 'accessGrants'>>,
    reason: string,
    actor: string,
    actorRole: string
  ) {
    commit((prev) => {
      const target = prev.staffMembers.find((s) => s.id === id);
      if (!target) return prev;
      return {
        ...prev,
        staffMembers: prev.staffMembers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'STAFF_ACCESS_UPDATED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: `Updated ${target.name}: ${reason}`,
        }),
      };
    });
  },

  updateStaffAccessGrants(
    id: string,
    accessGrants: StaffMember['accessGrants'],
    reason: string,
    actor: string,
    actorRole: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.staffMembers.find((s) => s.id === id);
      if (!target) return prev;
      const stamped = accessGrants
        ? { ...accessGrants, updatedBy: actor, updatedAt: now }
        : undefined;
      return {
        ...prev,
        staffMembers: prev.staffMembers.map((s) =>
          s.id === id ? { ...s, accessGrants: stamped } : s
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: stamped ? 'STAFF_ACCESS_GRANTS_UPDATED' : 'STAFF_ACCESS_RESET_TO_TEMPLATE',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: stamped
            ? `Assigned custom access to ${target.name} (${stamped.allowedViews.length} views, ${stamped.permissions.length} permissions, direct override: ${stamped.bypassApprovals ? 'ON' : 'OFF'}) — ${reason}`
            : `Reset ${target.name} access back to ${target.role} role template — ${reason}`,
        }),
      };
    });
  },

  updateStaffProfile(
    identity: { id?: string; email?: string },
    patch: Partial<Pick<StaffMember, 'name' | 'avatarUrl' | 'phone' | 'jobTitle' | 'department' | 'location' | 'mfaEnabled' | 'activeSessions'>>,
    actor: string,
    actorRole: string,
    action = 'PROFILE_UPDATED'
  ) {
    commit((prev) => {
      const emailNorm = identity.email?.trim().toLowerCase();
      const target = prev.staffMembers.find(
        (s) => (identity.id && s.id === identity.id) || (emailNorm && s.email.toLowerCase() === emailNorm)
      );
      const nextStaff = target
        ? prev.staffMembers.map((s) => (s.id === target.id ? { ...s, ...patch } : s))
        : prev.staffMembers;
      return {
        ...prev,
        staffMembers: nextStaff,
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action,
          actorId: actor,
          actorRole,
          targetId: target?.id || identity.id || identity.email || actor,
          status: 'SUCCESS',
          riskSensitivity: action.includes('PASSWORD') || action.includes('MFA') ? 'HIGH' : 'LOW',
          summary: `${actor} updated profile (${action.toLowerCase().replace(/_/g, ' ')})`,
        }),
      };
    });
  },

  sendThreadMessage(threadId: string, body: string, actor: string, actorRole: string) {
    commit((prev) => {
      const now = new Date().toISOString();
      return {
        ...prev,
        operatorThreads: prev.operatorThreads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                updatedAt: now,
                unreadCount: 0,
                messages: [
                  ...t.messages,
                  {
                    id: `tm_${Date.now().toString(36)}`,
                    sender: actor,
                    senderRole: actorRole,
                    isSelf: true,
                    body,
                    sentAt: now,
                  },
                ],
              }
            : t
        ),
      };
    });
  },

  markThreadRead(threadId: string) {
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.map((t) =>
        t.id === threadId ? { ...t, unreadCount: 0 } : t
      ),
    }));
  },

  markThreadUnread(threadId: string) {
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.map((t) =>
        t.id === threadId ? { ...t, unreadCount: Math.max(1, t.unreadCount) } : t
      ),
    }));
  },

  markAllThreadsRead() {
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.map((t) =>
        t.unreadCount > 0 ? { ...t, unreadCount: 0 } : t
      ),
    }));
  },

  updateThreadPriority(threadId: string, priority: OperatorThread['priority']) {
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.map((t) =>
        t.id === threadId ? { ...t, priority, updatedAt: new Date().toISOString() } : t
      ),
    }));
  },

  addThreadParticipant(threadId: string, participant: string) {
    const clean = participant.trim();
    if (!clean) return;
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.map((t) =>
        t.id === threadId && !t.participants.includes(clean)
          ? { ...t, participants: [...t.participants, clean] }
          : t
      ),
    }));
  },

  deleteOperatorThread(threadId: string) {
    commit((prev) => ({
      ...prev,
      operatorThreads: prev.operatorThreads.filter((t) => t.id !== threadId),
    }));
  },

  createOperatorThread(
    payload: {
      title: string;
      channelType: OperatorThread['channelType'];
      priority: OperatorThread['priority'];
      relatedRef?: string;
      participants?: string[];
      firstMessage: string;
    },
    actor: string,
    actorRole: string
  ): OperatorThread {
    const now = new Date().toISOString();
    const initialParticipants = Array.from(
      new Set([actor, ...(payload.participants && payload.participants.length > 0 ? payload.participants : ['Operations Desk'])])
    );
    const thread: OperatorThread = {
      id: `THR-${Math.floor(100 + Math.random() * 899)}`,
      title: payload.title,
      channelType: payload.channelType,
      participants: initialParticipants,
      unreadCount: 0,
      relatedRef: payload.relatedRef,
      priority: payload.priority,
      updatedAt: now,
      messages: [
        {
          id: `tm_${Date.now().toString(36)}`,
          sender: actor,
          senderRole: actorRole,
          isSelf: true,
          body: payload.firstMessage,
          sentAt: now,
        },
      ],
    };
    commit((prev) => ({
      ...prev,
      operatorThreads: [thread, ...prev.operatorThreads],
    }));
    return thread;
  },

  toggleTemplateStatus(id: string, actor: string, actorRole: string) {
    commit((prev) => {
      const target = prev.notificationTemplates.find((t) => t.id === id);
      if (!target) return prev;
      const next: NotificationTemplate['status'] = target.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE';
      return {
        ...prev,
        notificationTemplates: prev.notificationTemplates.map((t) =>
          t.id === id ? { ...t, status: next, updatedAt: new Date().toISOString() } : t
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'TEMPLATE_STATUS_CHANGED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `${target.name} switched to ${next}`,
        }),
      };
    });
  },

  createNotificationTemplate(
    payload: Pick<NotificationTemplate, 'name' | 'channel' | 'triggerEvent' | 'subject' | 'bodyPreview'>,
    actor: string,
    actorRole: string
  ) {
    const now = new Date().toISOString();
    const tpl: NotificationTemplate = {
      id: `TPL-${Math.floor(10 + Math.random() * 89)}`,
      name: payload.name.trim(),
      channel: payload.channel,
      triggerEvent: payload.triggerEvent.trim(),
      subject: payload.subject.trim(),
      bodyPreview: payload.bodyPreview.trim(),
      status: 'DRAFT',
      sentCount30d: 0,
      updatedAt: now,
    };
    commit((prev) => ({
      ...prev,
      notificationTemplates: [tpl, ...prev.notificationTemplates],
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'TEMPLATE_CREATED',
        actorId: actor,
        actorRole,
        targetId: tpl.id,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Created notification template ${tpl.name}`,
      }),
    }));
  },

  updateNotificationTemplate(
    id: string,
    patch: Partial<Pick<NotificationTemplate, 'name' | 'channel' | 'triggerEvent' | 'subject' | 'bodyPreview'>>,
    actor: string,
    actorRole: string
  ) {
    commit((prev) => {
      const target = prev.notificationTemplates.find((t) => t.id === id);
      if (!target) return prev;
      return {
        ...prev,
        notificationTemplates: prev.notificationTemplates.map((t) =>
          t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'TEMPLATE_UPDATED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `Updated notification template ${patch.name || target.name}`,
        }),
      };
    });
  },

  updateAutopilotRule(
    id: string,
    patch: Partial<Pick<AutopilotRule, 'status' | 'autoApproveLimitUsd' | 'lastRunAt' | 'nextRunAt' | 'runsToday' | 'lastOutcome'>>,
    reason: string,
    actor: string,
    actorRole: string
  ) {
    commit((prev) => {
      const target = prev.autopilotRules.find((r) => r.id === id);
      if (!target) return prev;
      return {
        ...prev,
        autopilotRules: prev.autopilotRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'AUTOPILOT_RULE_UPDATED',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `${target.name}: ${reason}`,
        }),
      };
    });
  },

  recordPlatformWealthEntry(input: {
    entryKind: 'INCOME' | 'EXPENSE';
    source: PlatformRevenueEntry['source'];
    glAccountCode: '4010' | '4020' | '4030' | '5010' | '5020' | '5030';
    title: string;
    actorName: string;
    grossVolumeUsd: number;
    amountUsd: number;
    directCostUsd?: number;
    referenceId: string;
    note: string;
    actor: string;
    actorRole: string;
  }) {
    commit((prev) => {
      const now = new Date().toISOString();
      const amount = Math.max(0.01, Number(input.amountUsd) || 0);
      const glTarget = prev.glAccounts.find((a) => a.code === input.glAccountCode);
      const cashGl = prev.glAccounts.find((a) => a.code === '1010');
      const journalId = `JRN-2026-${Math.floor(1100 + Math.random() * 8800)}`;

      const lines: JournalLine[] =
        input.entryKind === 'INCOME'
          ? [
              { accountCode: '1010', accountName: cashGl?.name || 'Safeguarding Cash — FedNow / Treasury', debit: amount, credit: 0, memo: input.title },
              { accountCode: input.glAccountCode, accountName: glTarget?.name || `Revenue ${input.glAccountCode}`, debit: 0, credit: amount, memo: input.note },
            ]
          : [
              { accountCode: input.glAccountCode, accountName: glTarget?.name || `Expense ${input.glAccountCode}`, debit: amount, credit: 0, memo: input.note },
              { accountCode: '1010', accountName: cashGl?.name || 'Safeguarding Cash — FedNow / Treasury', debit: 0, credit: amount, memo: input.title },
            ];

      const newJournal: JournalEntry = {
        id: journalId,
        reference: input.referenceId || journalId,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: input.actor,
        approvedBy: input.actor,
        description: `${input.entryKind === 'INCOME' ? 'Platform Income' : 'Platform Expense'}: ${input.title}`,
        currency: 'USD',
        status: 'POSTED',
        source: input.entryKind === 'INCOME' ? 'FEE_ENGINE' : 'MANUAL',
        lines,
      };

      const sourceViewMap: Record<PlatformRevenueEntry['source'], PlatformRevenueEntry['sourceView']> = {
        TRANSFER_FEES: 'transactions',
        FX_SPREAD: 'fx-desk',
        ESCROW_FEES: 'escrow',
        MERCHANT_ACQUIRING: 'merchants',
        AGENT_SPREAD: 'agents',
        WEALTH_MGMT_FEE: 'wealth',
      };

      const nextRevEntries =
        input.entryKind === 'INCOME'
          ? [
              {
                id: `REV-${Math.floor(8200 + Math.random() * 1700)}`,
                source: input.source,
                glAccountCode: (['4010', '4020', '4030'].includes(input.glAccountCode)
                  ? input.glAccountCode
                  : '4010') as '4010' | '4020' | '4030',
                title: input.title,
                sourceView: sourceViewMap[input.source],
                sourceRefId: input.referenceId || journalId,
                ruleOrContractId: `MANUAL-${input.glAccountCode}`,
                actorName: input.actorName || 'Treasury Desk',
                actorType: 'ORGANIZATION' as const,
                grossVolumeUsd: Math.max(amount, input.grossVolumeUsd || amount),
                rateBps:
                  input.grossVolumeUsd > 0
                    ? Math.round((amount / input.grossVolumeUsd) * 10000)
                    : 100,
                revenueUsd: amount,
                directCostUsd: Math.max(0, input.directCostUsd || 0),
                netMarginUsd: amount - Math.max(0, input.directCostUsd || 0),
                currency: 'USD',
                status: 'RECOGNIZED' as const,
                recordedAt: now,
                note: input.note,
              },
              ...prev.platformRevenueEntries,
            ]
          : prev.platformRevenueEntries;

      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [newJournal, ...prev.journals],
        platformRevenueEntries: nextRevEntries,
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: input.entryKind === 'INCOME' ? 'PLATFORM_INCOME_RECORDED' : 'PLATFORM_EXPENSE_RECORDED',
          actorId: input.actor,
          actorRole: input.actorRole,
          targetId: journalId,
          status: 'SUCCESS',
          riskSensitivity: amount >= 25000 ? 'HIGH' : 'MEDIUM',
          summary: `${input.title} · $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} posted to GL ${input.glAccountCode}`,
        }),
      };
    });
  },

  sweepProfitToReserves(amountUsd: number, reason: string, actor: string, actorRole: string) {
    commit((prev) => {
      const amount = Math.max(0.01, Number(amountUsd) || 0);
      const now = new Date().toISOString();
      const journalId = `JRN-SWP-${Math.floor(1000 + Math.random() * 8999)}`;
      const lines: JournalLine[] = [
        { accountCode: '4010', accountName: 'Payment Rail & Transfer Fee Revenue', debit: amount, credit: 0, memo: 'Close undistributed earnings to reserves' },
        { accountCode: '3020', accountName: 'Retained Operational Reserves', debit: 0, credit: amount, memo: reason },
      ];
      const sweepJournal: JournalEntry = {
        id: journalId,
        reference: `SWEEP-${now.slice(0, 10)}`,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Platform reserve allocation: ${reason}`,
        currency: 'USD',
        status: 'POSTED',
        source: 'MANUAL',
        lines,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [sweepJournal, ...prev.journals],
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'RESERVE_SWEEP_EXECUTED',
          actorId: actor,
          actorRole,
          targetId: journalId,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Allocated $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} to Retained Operational Reserves (GL 3020): ${reason}`,
        }),
      };
    });
  },

  recordPassThroughCollection(input: {
    category: PassThroughObligation['category'];
    subType: PassThroughObligation['subType'];
    counterpartyName: string;
    jurisdictionOrRail: string;
    rateLabel: string;
    taxBaseUsd: number;
    amountUsd: number;
    periodLabel: string;
    dueDate: string;
    referenceCode: string;
    linkedRevenueSource: PlatformRevenueEntry['source'];
    note: string;
    actor: string;
    actorRole: string;
  }) {
    commit((prev) => {
      const amount = Math.max(0.01, Number(input.amountUsd) || 0);
      const glAccountCode: '2050' | '2060' | '2070' =
        input.category === 'GOVERNMENT_TAX'
          ? '2050'
          : input.category === 'STATUTORY_LEVY'
          ? '2070'
          : '2060';
      const now = new Date().toISOString();
      const targetGl = prev.glAccounts.find((a) => a.code === glAccountCode);
      const poolGl = prev.glAccounts.find((a) => a.code === '1050');
      const journalId = `JRN-PTX-${Math.floor(1000 + Math.random() * 8999)}`;
      const lines: JournalLine[] = [
        { accountCode: '1050', accountName: poolGl?.name || 'Ring-Fenced Tax & Partner Clearing Pool', debit: amount, credit: 0, memo: input.referenceCode },
        { accountCode: glAccountCode, accountName: targetGl?.name || `Liability ${glAccountCode}`, debit: 0, credit: amount, memo: input.counterpartyName },
      ];
      const newJournal: JournalEntry = {
        id: journalId,
        reference: input.referenceCode || journalId,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: input.actor,
        approvedBy: input.actor,
        description: `Ring-fenced pass-through collection: ${input.counterpartyName} (${input.rateLabel})`,
        currency: 'USD',
        status: 'POSTED',
        source: 'FEE_ENGINE',
        lines,
      };
      const newItem: PassThroughObligation = {
        id: input.category === 'GOVERNMENT_TAX' ? `TAX-${Math.floor(910 + Math.random() * 85)}` : input.category === 'STATUTORY_LEVY' ? `LEV-${Math.floor(710 + Math.random() * 85)}` : `COM-3P-${Math.floor(10 + Math.random() * 85)}`,
        category: input.category,
        subType: input.subType,
        glAccountCode,
        counterpartyName: input.counterpartyName,
        jurisdictionOrRail: input.jurisdictionOrRail,
        rateLabel: input.rateLabel,
        taxBaseUsd: Math.max(amount, Number(input.taxBaseUsd) || amount),
        collectedUsd: amount,
        remittedUsd: 0,
        payableUsd: amount,
        currency: 'USD',
        periodLabel: input.periodLabel,
        dueDate: input.dueDate,
        status: 'ACCRUED',
        referenceCode: input.referenceCode,
        linkedRevenueSource: input.linkedRevenueSource,
        lastUpdatedAt: now,
        note: input.note,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [newJournal, ...prev.journals],
        passThroughObligations: [newItem, ...prev.passThroughObligations],
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: input.category === 'GOVERNMENT_TAX' ? 'TAX_ACCRUAL_COLLECTED' : 'PARTNER_COMMISSION_ACCRUED',
          actorId: input.actor,
          actorRole: input.actorRole,
          targetId: newItem.id,
          status: 'SUCCESS',
          riskSensitivity: amount >= 25000 ? 'HIGH' : 'MEDIUM',
          summary: `Ring-fenced $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} for ${input.counterpartyName} in GL 1050 / ${glAccountCode}.`,
        }),
      };
    });
  },

  remitPassThroughObligation(
    id: string,
    amountUsd: number,
    paymentRef: string,
    note: string,
    actor: string,
    actorRole: string
  ) {
    commit((prev) => {
      const target = prev.passThroughObligations.find((o) => o.id === id);
      if (!target) return prev;
      const amount = Math.min(target.payableUsd, Math.max(0.01, Number(amountUsd) || 0));
      const now = new Date().toISOString();
      const journalId = `JRN-REM-${Math.floor(1000 + Math.random() * 8999)}`;
      const liabGl = prev.glAccounts.find((a) => a.code === target.glAccountCode);
      const poolGl = prev.glAccounts.find((a) => a.code === '1050');
      const lines: JournalLine[] = [
        { accountCode: target.glAccountCode, accountName: liabGl?.name || `Liability ${target.glAccountCode}`, debit: amount, credit: 0, memo: paymentRef },
        { accountCode: '1050', accountName: poolGl?.name || 'Ring-Fenced Tax & Partner Clearing Pool', debit: 0, credit: amount, memo: target.counterpartyName },
      ];
      const remitJournal: JournalEntry = {
        id: journalId,
        reference: paymentRef || journalId,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Remittance / payout to ${target.counterpartyName} (${target.referenceCode})`,
        currency: 'USD',
        status: 'POSTED',
        source: 'SETTLEMENT',
        lines,
      };
      const updated = prev.passThroughObligations.map((item) => {
        if (item.id !== id) return item;
        const nextRemitted = Number((item.remittedUsd + amount).toFixed(2));
        const nextPayable = Math.max(0, Number((item.payableUsd - amount).toFixed(2)));
        return {
          ...item,
          remittedUsd: nextRemitted,
          payableUsd: nextPayable,
          status: nextPayable <= 0.01 ? ('REMITTED' as const) : ('SCHEDULED' as const),
          lastUpdatedAt: now,
          note: note ? `${item.note} · Remittance ref ${paymentRef}: ${note}` : item.note,
        };
      });
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [remitJournal, ...prev.journals],
        passThroughObligations: updated,
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: target.category === 'GOVERNMENT_TAX' ? 'TAX_REMITTANCE_SENT' : 'PARTNER_COMMISSION_PAID',
          actorId: actor,
          actorRole,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: amount >= 20000 ? 'HIGH' : 'MEDIUM',
          summary: `Remitted $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} to ${target.counterpartyName} from ring-fenced GL 1050 (ref ${paymentRef}).`,
        }),
      };
    });
  },

  // ---------- Full Accounting Suite Actions ----------

  addGlAccount(
    input: Omit<GLAccount, 'balance' | 'debitTotal' | 'creditTotal' | 'reconciledAt'>,
    actor: string,
    role: string
  ) {
    const code = input.code.trim();
    if (!code) throw new Error('Account code is required.');
    const existing = loadState().glAccounts.find((a) => a.code === code);
    if (existing) throw new Error(`GL account ${code} already exists.`);
    const newAccount: GLAccount = {
      ...input,
      code,
      balance: 0,
      debitTotal: 0,
      creditTotal: 0,
      reconciledAt: new Date().toISOString(),
    };
    commit((prev) => ({
      ...prev,
      glAccounts: [...prev.glAccounts, newAccount].sort((a, b) => a.code.localeCompare(b.code)),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'GL_ACCOUNT_CREATED',
        actorId: actor,
        actorRole: role,
        targetId: code,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Added GL account ${code} — ${newAccount.name} (${newAccount.accountClass}).`,
      }),
    }));
    return newAccount;
  },

  recordVendorBill(
    input: {
      billNumber: string;
      vendorName: string;
      vendorEmail?: string;
      category: string;
      glExpenseCode: string;
      issueDate: string;
      dueDate: string;
      amount: number;
      currency: string;
      reference?: string;
      memo: string;
      autoApprove?: boolean;
    },
    actor: string,
    role: string
  ) {
    const amount = Math.max(0.01, Number(input.amount) || 0);
    const id = `BILL-${new Date().getFullYear()}-${Math.floor(500 + Math.random() * 499)}`;
    const now = new Date().toISOString();
    let postedJournal: JournalEntry | undefined;
    commit((prev) => {
      const expGl = prev.glAccounts.find((a) => a.code === input.glExpenseCode);
      const apGl = prev.glAccounts.find((a) => a.code === '2080');
      const lines: JournalLine[] = [
        { accountCode: input.glExpenseCode, accountName: expGl?.name || input.glExpenseCode, debit: amount, credit: 0, memo: input.billNumber },
        { accountCode: '2080', accountName: apGl?.name || 'Accounts Payable — Trade Vendors', debit: 0, credit: amount, memo: input.vendorName },
      ];
      postedJournal = {
        id: `JRN-AP-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: input.billNumber,
        date: input.issueDate,
        postedAt: now,
        postedBy: actor,
        approvedBy: input.autoApprove ? actor : undefined,
        description: `Vendor bill accrued: ${input.vendorName} (${input.billNumber})`,
        currency: input.currency || 'USD',
        status: input.autoApprove ? 'POSTED' : 'PENDING_APPROVAL',
        source: 'MANUAL',
        lines,
      };
      const newBill: VendorBill = {
        id,
        billNumber: input.billNumber,
        vendorName: input.vendorName,
        vendorEmail: input.vendorEmail,
        category: input.category,
        glExpenseCode: input.glExpenseCode,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        amount,
        paidAmount: 0,
        currency: input.currency || 'USD',
        status: input.autoApprove ? 'APPROVED' : 'PENDING_APPROVAL',
        reference: input.reference,
        memo: input.memo,
        journalId: postedJournal.id,
        approvedBy: input.autoApprove ? actor : undefined,
      };
      return {
        ...prev,
        glAccounts: input.autoApprove ? applyLinesToGl(prev.glAccounts, lines) : prev.glAccounts,
        journals: [postedJournal, ...prev.journals],
        vendorBills: [newBill, ...prev.vendorBills],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'VENDOR_BILL_RECORDED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: amount >= 25_000 ? 'HIGH' : 'MEDIUM',
          summary: `Recorded AP bill ${input.billNumber} from ${input.vendorName} for $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`,
        }),
      };
    });
  },

  approveVendorBill(billId: string, actor: string, role: string) {
    commit((prev) => {
      const target = prev.vendorBills.find((b) => b.id === billId);
      if (!target || (target.status !== 'PENDING_APPROVAL' && target.status !== 'DRAFT')) return prev;
      const now = new Date().toISOString();
      const linkedJournal = target.journalId
        ? prev.journals.find((j) => j.id === target.journalId && j.status === 'PENDING_APPROVAL')
        : undefined;
      let nextGl = prev.glAccounts;
      let nextJournals = prev.journals;
      if (linkedJournal) {
        nextGl = applyLinesToGl(prev.glAccounts, linkedJournal.lines);
        nextJournals = prev.journals.map((j) =>
          j.id === linkedJournal.id ? { ...j, status: 'POSTED' as const, approvedBy: actor, postedAt: now } : j
        );
      } else if (!target.journalId) {
        const expGl = prev.glAccounts.find((a) => a.code === target.glExpenseCode);
        const apGl = prev.glAccounts.find((a) => a.code === '2080');
        const lines: JournalLine[] = [
          { accountCode: target.glExpenseCode, accountName: expGl?.name || target.glExpenseCode, debit: target.amount, credit: 0, memo: target.billNumber },
          { accountCode: '2080', accountName: apGl?.name || 'Accounts Payable — Trade Vendors', debit: 0, credit: target.amount, memo: target.vendorName },
        ];
        nextGl = applyLinesToGl(prev.glAccounts, lines);
        nextJournals = [
          {
            id: `JRN-AP-${Math.floor(1000 + Math.random() * 8999)}`,
            reference: target.billNumber,
            date: now.slice(0, 10),
            postedAt: now,
            postedBy: actor,
            approvedBy: actor,
            description: `Approved AP bill: ${target.vendorName} (${target.billNumber})`,
            currency: target.currency,
            status: 'POSTED',
            source: 'MANUAL',
            lines,
          },
          ...prev.journals,
        ];
      }
      return {
        ...prev,
        glAccounts: nextGl,
        journals: nextJournals,
        vendorBills: prev.vendorBills.map((b) =>
          b.id === billId ? { ...b, status: 'APPROVED' as const, approvedBy: actor } : b
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'VENDOR_BILL_APPROVED',
          actorId: actor,
          actorRole: role,
          targetId: billId,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Approved vendor bill ${target.billNumber} (${target.vendorName}).`,
        }),
      };
    });
  },

  payVendorBill(billId: string, payAmount: number, cashGlCode: string, paymentRef: string, actor: string, role: string) {
    commit((prev) => {
      const target = prev.vendorBills.find((b) => b.id === billId);
      if (!target || target.status === 'PAID') return prev;
      const remaining = Math.max(0, target.amount - target.paidAmount);
      const amount = Math.min(remaining, Math.max(0.01, Number(payAmount) || 0));
      const now = new Date().toISOString();
      const apGl = prev.glAccounts.find((a) => a.code === '2080');
      const cashGl = prev.glAccounts.find((a) => a.code === cashGlCode);
      const lines: JournalLine[] = [
        { accountCode: '2080', accountName: apGl?.name || 'Accounts Payable — Trade Vendors', debit: amount, credit: 0, memo: paymentRef || target.billNumber },
        { accountCode: cashGlCode, accountName: cashGl?.name || cashGlCode, debit: 0, credit: amount, memo: `Paid ${target.vendorName}` },
      ];
      const journal: JournalEntry = {
        id: `JRN-PAY-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: paymentRef || target.billNumber,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `AP Bill payment to ${target.vendorName} (${target.billNumber})`,
        currency: target.currency,
        status: 'POSTED',
        source: 'SETTLEMENT',
        lines,
      };
      const newPaid = Number((target.paidAmount + amount).toFixed(2));
      const isFullyPaid = newPaid >= target.amount - 0.01;
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [journal, ...prev.journals],
        vendorBills: prev.vendorBills.map((b) =>
          b.id === billId
            ? {
                ...b,
                paidAmount: newPaid,
                status: isFullyPaid ? ('PAID' as const) : ('PARTIAL' as const),
                paidAt: now,
              }
            : b
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'VENDOR_BILL_PAID',
          actorId: actor,
          actorRole: role,
          targetId: billId,
          status: 'SUCCESS',
          riskSensitivity: amount >= 20_000 ? 'HIGH' : 'MEDIUM',
          summary: `Disbursed $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} for ${target.billNumber} from GL ${cashGlCode}.`,
        }),
      };
    });
  },

  createCustomerInvoice(
    input: {
      invoiceNumber: string;
      customerName: string;
      customerEmail: string;
      glRevenueCode: string;
      issueDate: string;
      dueDate: string;
      subtotal: number;
      taxRatePct: number;
      currency: string;
      memo: string;
      issueImmediately?: boolean;
    },
    actor: string,
    role: string
  ) {
    const subtotal = Math.max(0.01, Number(input.subtotal) || 0);
    const taxRatePct = Math.max(0, Number(input.taxRatePct) || 0);
    const taxAmount = Number(((subtotal * taxRatePct) / 100).toFixed(2));
    const total = Number((subtotal + taxAmount).toFixed(2));
    const id = `INV-${new Date().getFullYear()}-${Math.floor(910 + Math.random() * 89)}`;
    const now = new Date().toISOString();

    commit((prev) => {
      const arGl = prev.glAccounts.find((a) => a.code === '1200');
      const revGl = prev.glAccounts.find((a) => a.code === input.glRevenueCode);
      const taxGl = prev.glAccounts.find((a) => a.code === '2050');
      const lines: JournalLine[] = [
        { accountCode: '1200', accountName: arGl?.name || 'Accounts Receivable', debit: total, credit: 0, memo: input.invoiceNumber },
        { accountCode: input.glRevenueCode, accountName: revGl?.name || input.glRevenueCode, debit: 0, credit: subtotal, memo: input.customerName },
      ];
      if (taxAmount > 0) {
        lines.push({
          accountCode: '2050',
          accountName: taxGl?.name || 'Government Tax & Duty Payables',
          debit: 0,
          credit: taxAmount,
          memo: `${taxRatePct}% output tax`,
        });
      }
      const journal: JournalEntry = {
        id: `JRN-AR-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: input.invoiceNumber,
        date: input.issueDate,
        postedAt: now,
        postedBy: actor,
        approvedBy: input.issueImmediately ? actor : undefined,
        description: `Customer invoice issued: ${input.customerName} (${input.invoiceNumber})`,
        currency: input.currency || 'USD',
        status: input.issueImmediately ? 'POSTED' : 'PENDING_APPROVAL',
        source: 'MANUAL',
        lines,
      };
      const inv: CustomerInvoice = {
        id,
        invoiceNumber: input.invoiceNumber,
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        glRevenueCode: input.glRevenueCode,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        subtotal,
        taxRatePct,
        taxAmount,
        total,
        paidAmount: 0,
        currency: input.currency || 'USD',
        status: input.issueImmediately ? 'SENT' : 'DRAFT',
        memo: input.memo,
        journalId: journal.id,
        sentAt: input.issueImmediately ? now : undefined,
      };
      return {
        ...prev,
        glAccounts: input.issueImmediately ? applyLinesToGl(prev.glAccounts, lines) : prev.glAccounts,
        journals: [journal, ...prev.journals],
        customerInvoices: [inv, ...prev.customerInvoices],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'CUSTOMER_INVOICE_CREATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Created AR invoice ${input.invoiceNumber} for ${input.customerName} ($${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`,
        }),
      };
    });
  },

  sendCustomerInvoice(invoiceId: string, actor: string, role: string) {
    commit((prev) => {
      const inv = prev.customerInvoices.find((i) => i.id === invoiceId);
      if (!inv || inv.status !== 'DRAFT') return prev;
      const now = new Date().toISOString();
      const linked = inv.journalId ? prev.journals.find((j) => j.id === inv.journalId && j.status === 'PENDING_APPROVAL') : undefined;
      return {
        ...prev,
        glAccounts: linked ? applyLinesToGl(prev.glAccounts, linked.lines) : prev.glAccounts,
        journals: linked
          ? prev.journals.map((j) => (j.id === linked.id ? { ...j, status: 'POSTED' as const, approvedBy: actor, postedAt: now } : j))
          : prev.journals,
        customerInvoices: prev.customerInvoices.map((i) => (i.id === invoiceId ? { ...i, status: 'SENT' as const, sentAt: now } : i)),
        auditEvents: appendAudit(prev, {
          eventType: 'messaging',
          action: 'CUSTOMER_INVOICE_SENT',
          actorId: actor,
          actorRole: role,
          targetId: invoiceId,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `Dispatched invoice ${inv.invoiceNumber} to ${inv.customerEmail} and posted to GL 1200.`,
        }),
      };
    });
  },

  recordInvoicePayment(invoiceId: string, receiveAmount: number, cashGlCode: string, paymentRef: string, actor: string, role: string) {
    commit((prev) => {
      const inv = prev.customerInvoices.find((i) => i.id === invoiceId);
      if (!inv || inv.status === 'PAID') return prev;
      const remaining = Math.max(0, inv.total - inv.paidAmount);
      const amount = Math.min(remaining, Math.max(0.01, Number(receiveAmount) || 0));
      const now = new Date().toISOString();
      const cashGl = prev.glAccounts.find((a) => a.code === cashGlCode);
      const arGl = prev.glAccounts.find((a) => a.code === '1200');
      const lines: JournalLine[] = [
        { accountCode: cashGlCode, accountName: cashGl?.name || cashGlCode, debit: amount, credit: 0, memo: paymentRef || inv.invoiceNumber },
        { accountCode: '1200', accountName: arGl?.name || 'Accounts Receivable', debit: 0, credit: amount, memo: `Payment ${inv.customerName}` },
      ];
      const journal: JournalEntry = {
        id: `JRN-RCP-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: paymentRef || inv.invoiceNumber,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `AR receipt from ${inv.customerName} (${inv.invoiceNumber})`,
        currency: inv.currency,
        status: 'POSTED',
        source: 'SETTLEMENT',
        lines,
      };
      const nextPaid = Number((inv.paidAmount + amount).toFixed(2));
      const fullyPaid = nextPaid >= inv.total - 0.01;
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [journal, ...prev.journals],
        customerInvoices: prev.customerInvoices.map((i) =>
          i.id === invoiceId
            ? {
                ...i,
                paidAmount: nextPaid,
                status: fullyPaid ? ('PAID' as const) : ('PARTIAL' as const),
                paidAt: now,
              }
            : i
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'INVOICE_PAYMENT_RECORDED',
          actorId: actor,
          actorRole: role,
          targetId: invoiceId,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Collected $${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} for ${inv.invoiceNumber} into GL ${cashGlCode}.`,
        }),
      };
    });
  },

  addBankStatementLine(
    input: Omit<BankStatementLine, 'id' | 'status'>,
    actor: string,
    role: string
  ) {
    const newLine: BankStatementLine = {
      ...input,
      id: `BSL-${Math.floor(900 + Math.random() * 9000)}`,
      status: 'UNMATCHED',
    };
    commit((prev) => ({
      ...prev,
      bankStatementLines: [newLine, ...prev.bankStatementLines],
      auditEvents: appendAudit(prev, {
        eventType: 'money_movement',
        action: 'BANK_STATEMENT_IMPORTED',
        actorId: actor,
        actorRole: role,
        targetId: newLine.id,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Imported statement line ${newLine.reference} ($${newLine.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}).`,
      }),
    }));
  },

  matchBankStatementLine(lineId: string, status: BankStatementLine['status'], journalId: string | undefined, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      bankStatementLines: prev.bankStatementLines.map((l) =>
        l.id === lineId ? { ...l, status, matchedJournalId: journalId || l.matchedJournalId } : l
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: status === 'MATCHED' ? 'RECON_LINE_MATCHED' : 'RECON_LINE_UPDATED',
        actorId: actor,
        actorRole: role,
        targetId: lineId,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Marked statement line ${lineId} as ${status}${journalId ? ` (${journalId})` : ''}.`,
      }),
    }));
  },

  autoMatchBankLines(actor: string, role: string): number {
    let matchedCount = 0;
    commit((prev) => {
      const updated = prev.bankStatementLines.map((line) => {
        if (line.status === 'MATCHED') return line;
        const found = prev.journals.find((j) => {
          if (j.status !== 'POSTED') return false;
          const refMatch = j.reference && line.reference && j.reference.toLowerCase() === line.reference.toLowerCase();
          const lineMatch = j.lines.some(
            (jl) =>
              jl.accountCode === line.glAccountCode &&
              Math.abs((line.direction === 'DEBIT' ? jl.debit : jl.credit) - line.amount) < 0.01
          );
          return refMatch || lineMatch;
        });
        if (found) {
          matchedCount += 1;
          return { ...line, status: 'MATCHED' as const, matchedJournalId: found.id };
        }
        return line;
      });
      if (matchedCount === 0) return prev;
      return {
        ...prev,
        bankStatementLines: updated,
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'RECON_AUTO_MATCH_RUN',
          actorId: actor,
          actorRole: role,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `Auto-matched ${matchedCount} bank statement lines to posted GL journals.`,
        }),
      };
    });
    return matchedCount;
  },

  completeAccountReconciliation(glAccountCode: string, actor: string, role: string) {
    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      glAccounts: prev.glAccounts.map((a) => (a.code === glAccountCode ? { ...a, reconciledAt: now } : a)),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'GL_ACCOUNT_RECONCILED',
        actorId: actor,
        actorRole: role,
        targetId: glAccountCode,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Signed off reconciliation for GL account ${glAccountCode}.`,
      }),
    }));
  },

  registerFixedAsset(
    input: Omit<FixedAsset, 'id' | 'accumulatedDepreciation' | 'status'>,
    actor: string,
    role: string
  ) {
    const id = `AST-${Math.floor(100 + Math.random() * 899)}`;
    const now = new Date().toISOString();
    const newAsset: FixedAsset = {
      ...input,
      id,
      accumulatedDepreciation: 0,
      status: 'ACTIVE',
    };
    commit((prev) => {
      const assetGl = prev.glAccounts.find((a) => a.code === '1500');
      const cashGl = prev.glAccounts.find((a) => a.code === '1010');
      const lines: JournalLine[] = [
        { accountCode: '1500', accountName: assetGl?.name || 'Fixed Assets', debit: newAsset.cost, credit: 0, memo: newAsset.assetTag },
        { accountCode: '1010', accountName: cashGl?.name || 'Safeguarding Cash', debit: 0, credit: newAsset.cost, memo: `Purchase ${newAsset.name}` },
      ];
      const journal: JournalEntry = {
        id: `JRN-CAP-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: newAsset.assetTag,
        date: newAsset.purchaseDate,
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Capitalized fixed asset: ${newAsset.name}`,
        currency: newAsset.currency,
        status: 'POSTED',
        source: 'MANUAL',
        lines,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [journal, ...prev.journals],
        fixedAssets: [newAsset, ...prev.fixedAssets],
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'FIXED_ASSET_CAPITALIZED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Capitalized ${newAsset.assetTag} (${newAsset.name}) at $${newAsset.cost.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`,
        }),
      };
    });
  },

  runMonthlyDepreciation(periodKey: string, actor: string, role: string): number {
    let totalCharge = 0;
    commit((prev) => {
      const now = new Date().toISOString();
      const updatedAssets = prev.fixedAssets.map((asset) => {
        if (asset.status !== 'ACTIVE' || asset.lastDepreciatedPeriod === periodKey) return asset;
        const depreciableBase = Math.max(0, asset.cost - asset.salvageValue);
        const nbv = Math.max(0, asset.cost - asset.accumulatedDepreciation);
        const remainingDepreciable = Math.max(0, nbv - asset.salvageValue);
        if (remainingDepreciable <= 0.01) {
          return { ...asset, status: 'FULLY_DEPRECIATED' as const };
        }
        const monthly =
          asset.depreciationMethod === 'STRAIGHT_LINE'
            ? depreciableBase / Math.max(1, asset.usefulLifeMonths)
            : (nbv * 2) / Math.max(1, asset.usefulLifeMonths);
        const charge = Number(Math.min(remainingDepreciable, monthly).toFixed(2));
        totalCharge = Number((totalCharge + charge).toFixed(2));
        const nextAccum = Number((asset.accumulatedDepreciation + charge).toFixed(2));
        return {
          ...asset,
          accumulatedDepreciation: nextAccum,
          lastDepreciatedPeriod: periodKey,
          status: nextAccum >= depreciableBase - 0.01 ? ('FULLY_DEPRECIATED' as const) : ('ACTIVE' as const),
        };
      });
      if (totalCharge <= 0) return prev;
      const expGl = prev.glAccounts.find((a) => a.code === '5040');
      const accGl = prev.glAccounts.find((a) => a.code === '1510');
      const lines: JournalLine[] = [
        { accountCode: '5040', accountName: expGl?.name || 'Depreciation & Amortization Expense', debit: totalCharge, credit: 0, memo: `Depreciation ${periodKey}` },
        { accountCode: '1510', accountName: accGl?.name || 'Accumulated Depreciation', debit: 0, credit: totalCharge, memo: `Schedule ${periodKey}` },
      ];
      const journal: JournalEntry = {
        id: `JRN-DEP-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: `DEP-${periodKey}`,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Monthly fixed asset depreciation run (${periodKey})`,
        currency: 'USD',
        status: 'POSTED',
        source: 'MANUAL',
        lines,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [journal, ...prev.journals],
        fixedAssets: updatedAssets,
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'DEPRECIATION_POSTED',
          actorId: actor,
          actorRole: role,
          targetId: journal.id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Posted monthly depreciation of $${totalCharge.toLocaleString('en-US', { minimumFractionDigits: 2 })} for ${periodKey}.`,
        }),
      };
    });
    return totalCharge;
  },

  disposeFixedAsset(assetId: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      fixedAssets: prev.fixedAssets.map((a) => (a.id === assetId ? { ...a, status: 'DISPOSED' as const } : a)),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'FIXED_ASSET_DISPOSED',
        actorId: actor,
        actorRole: role,
        targetId: assetId,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Marked fixed asset ${assetId} as disposed in the asset register.`,
      }),
    }));
  },

  saveBudgetLine(input: Omit<BudgetLine, 'id'> & { id?: string }, actor: string, role: string) {
    const id = input.id || `BDG-${Math.floor(10 + Math.random() * 890)}`;
    const next: BudgetLine = { ...input, id };
    commit((prev) => {
      const exists = prev.budgets.some((b) => b.id === id);
      return {
        ...prev,
        budgets: exists ? prev.budgets.map((b) => (b.id === id ? next : b)) : [next, ...prev.budgets],
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: exists ? 'BUDGET_UPDATED' : 'BUDGET_CREATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `${exists ? 'Updated' : 'Created'} budget for ${next.department} (GL ${next.glAccountCode}): $${next.annualBudget.toLocaleString('en-US')}.`,
        }),
      };
    });
  },

  deleteBudgetLine(id: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      budgets: prev.budgets.filter((b) => b.id !== id),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'BUDGET_DELETED',
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Removed budget line ${id}.`,
      }),
    }));
  },

  saveTaxRateConfig(input: Omit<TaxRateConfig, 'id'> & { id?: string }, actor: string, role: string) {
    const id = input.id || `TAX-CFG-${Math.floor(10 + Math.random() * 890)}`;
    const next: TaxRateConfig = { ...input, id };
    commit((prev) => {
      const exists = prev.taxRates.some((t) => t.id === id);
      return {
        ...prev,
        taxRates: exists ? prev.taxRates.map((t) => (t.id === id ? next : t)) : [next, ...prev.taxRates],
        auditEvents: appendAudit(prev, {
          eventType: 'fee',
          action: exists ? 'TAX_RATE_UPDATED' : 'TAX_RATE_CREATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `${exists ? 'Updated' : 'Added'} tax code ${next.code} (${next.ratePct}% — ${next.jurisdiction}).`,
        }),
      };
    });
  },

  toggleTaxRateStatus(id: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      taxRates: prev.taxRates.map((t) =>
        t.id === id ? { ...t, status: t.status === 'ACTIVE' ? ('INACTIVE' as const) : ('ACTIVE' as const) } : t
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'fee',
        action: 'TAX_RATE_TOGGLED',
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: `Toggled active status for tax rate ${id}.`,
      }),
    }));
  },

  toggleFiscalChecklistItem(periodId: string, key: keyof FiscalPeriodChecklist) {
    commit((prev) => ({
      ...prev,
      fiscalPeriods: prev.fiscalPeriods.map((p) =>
        p.id === periodId
          ? { ...p, checklist: { ...p.checklist, [key]: !p.checklist[key] } }
          : p
      ),
    }));
  },

  updateFiscalPeriodStatus(
    periodId: string,
    status: FiscalPeriod['status'],
    note: string,
    actor: string,
    role: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      fiscalPeriods: prev.fiscalPeriods.map((p) =>
        p.id === periodId
          ? {
              ...p,
              status,
              closedBy: status === 'OPEN' ? undefined : actor,
              closedAt: status === 'OPEN' ? undefined : now,
              closingNote: note || p.closingNote,
            }
          : p
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: `FISCAL_PERIOD_${status}`,
        actorId: actor,
        actorRole: role,
        targetId: periodId,
        status: 'SUCCESS',
        riskSensitivity: 'HIGH',
        summary: `Set fiscal period ${periodId} status to ${status}${note ? `: ${note}` : ''}.`,
      }),
    }));
  },

  runPeriodClosingEntry(periodLabel: string, actor: string, role: string): number {
    let closedNet = 0;
    commit((prev) => {
      const revenues = prev.glAccounts.filter((a) => a.accountClass === 'REVENUE' && a.balance > 0);
      const expenses = prev.glAccounts.filter((a) => a.accountClass === 'EXPENSE' && a.balance > 0);
      const totalRev = revenues.reduce((s, a) => s + a.balance, 0);
      const totalExp = expenses.reduce((s, a) => s + a.balance, 0);
      const net = Number((totalRev - totalExp).toFixed(2));
      if (Math.abs(totalRev) < 0.01 && Math.abs(totalExp) < 0.01) return prev;
      closedNet = net;
      const lines: JournalLine[] = [
        ...revenues.map((a) => ({
          accountCode: a.code,
          accountName: a.name,
          debit: Number(a.balance.toFixed(2)),
          credit: 0,
          memo: `Close revenue — ${periodLabel}`,
        })),
        ...expenses.map((a) => ({
          accountCode: a.code,
          accountName: a.name,
          debit: 0,
          credit: Number(a.balance.toFixed(2)),
          memo: `Close expense — ${periodLabel}`,
        })),
        {
          accountCode: '3020',
          accountName: 'Retained Operational Reserves',
          debit: net < 0 ? Math.abs(net) : 0,
          credit: net >= 0 ? net : 0,
          memo: `Net income transfer — ${periodLabel}`,
        },
      ];
      const now = new Date().toISOString();
      const journal: JournalEntry = {
        id: `JRN-CLS-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: `CLOSE-${periodLabel.replace(/\s+/g, '-').toUpperCase()}`,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `Period-end closing entry (${periodLabel}) into Retained Reserves (GL 3020)`,
        currency: 'USD',
        status: 'POSTED',
        source: 'MANUAL',
        lines,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, lines),
        journals: [journal, ...prev.journals],
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'PERIOD_CLOSING_ENTRY_POSTED',
          actorId: actor,
          actorRole: role,
          targetId: journal.id,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: `Closed ${periodLabel} revenue & expenses; net $${net.toLocaleString('en-US', { minimumFractionDigits: 2 })} transferred to GL 3020.`,
        }),
      };
    });
    return closedNet;
  },

  saveRecurringJournal(input: Omit<RecurringJournalTemplate, 'id'> & { id?: string }, actor: string, role: string) {
    const id = input.id || `REC-${Math.floor(100 + Math.random() * 899)}`;
    const next: RecurringJournalTemplate = { ...input, id };
    commit((prev) => {
      const exists = prev.recurringJournals.some((r) => r.id === id);
      return {
        ...prev,
        recurringJournals: exists ? prev.recurringJournals.map((r) => (r.id === id ? next : r)) : [next, ...prev.recurringJournals],
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: exists ? 'RECURRING_JOURNAL_UPDATED' : 'RECURRING_JOURNAL_CREATED',
          actorId: actor,
          actorRole: role,
          targetId: id,
          status: 'SUCCESS',
          riskSensitivity: 'LOW',
          summary: `${exists ? 'Updated' : 'Created'} recurring template "${next.name}" (${next.frequency}).`,
        }),
      };
    });
  },

  toggleRecurringJournalStatus(id: string, actor: string, role: string) {
    commit((prev) => ({
      ...prev,
      recurringJournals: prev.recurringJournals.map((r) =>
        r.id === id ? { ...r, status: r.status === 'ACTIVE' ? ('PAUSED' as const) : ('ACTIVE' as const) } : r
      ),
      auditEvents: appendAudit(prev, {
        eventType: 'governance',
        action: 'RECURRING_JOURNAL_TOGGLED',
        actorId: actor,
        actorRole: role,
        targetId: id,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Toggled schedule status for recurring template ${id}.`,
      }),
    }));
  },

  runRecurringJournalNow(id: string, actor: string, role: string) {
    const advanceDate = (isoDate: string, freq: RecurringJournalTemplate['frequency']) => {
      const d = new Date(isoDate || Date.now());
      if (freq === 'WEEKLY') d.setDate(d.getDate() + 7);
      else if (freq === 'QUARTERLY') d.setMonth(d.getMonth() + 3);
      else d.setMonth(d.getMonth() + 1);
      return d.toISOString().slice(0, 10);
    };
    commit((prev) => {
      const tpl = prev.recurringJournals.find((r) => r.id === id);
      if (!tpl) return prev;
      const now = new Date().toISOString();
      const entry: JournalEntry = {
        id: `JRN-REC-${Math.floor(1000 + Math.random() * 8999)}`,
        reference: `${tpl.id}-${now.slice(0, 10)}`,
        date: now.slice(0, 10),
        postedAt: now,
        postedBy: actor,
        approvedBy: actor,
        description: `[Recurring] ${tpl.description}`,
        currency: tpl.currency,
        status: 'POSTED',
        source: tpl.source,
        lines: tpl.lines,
      };
      return {
        ...prev,
        glAccounts: applyLinesToGl(prev.glAccounts, tpl.lines),
        journals: [entry, ...prev.journals],
        recurringJournals: prev.recurringJournals.map((r) =>
          r.id === id ? { ...r, lastRunDate: now.slice(0, 10), nextRunDate: advanceDate(r.nextRunDate, r.frequency) } : r
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'money_movement',
          action: 'RECURRING_JOURNAL_EXECUTED',
          actorId: actor,
          actorRole: role,
          targetId: entry.id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: `Executed recurring journal "${tpl.name}" as ${entry.id}.`,
        }),
      };
    });
  },

  /** Append a tamper-evident read-access, PII reveal, export, step-up, or break-glass event. */
  recordSecurityAudit(event: Omit<AuditLog, 'id' | 'timestamp' | 'traceId' | 'prevHash' | 'integrityHash'>) {
    commit((prev) => ({
      ...prev,
      auditEvents: appendAudit(prev, event),
    }));
  },

  triggerGlobalEmergencyLock(input: {
    reason: string;
    scopes: EmergencyLockScope[];
    actor: string;
    role: string;
  }) {
    const incidentRef = makeRef('LOCK');
    const now = new Date().toISOString();
    commit((prev) => {
      const affectedScopes: EmergencyLockScope[] =
        input.scopes.length > 0 ? input.scopes : prev.globalLock.affectedScopes;
      const nextBreakers = affectedScopes.includes('OUTBOUND_RAILS')
        ? prev.railCircuitBreakers.map((cb) => ({
            ...cb,
            status: 'HALTED' as const,
            haltReason: `Global Emergency Lock ${incidentRef}: ${input.reason}`,
            lastUpdatedBy: input.actor,
            lastUpdatedAt: now,
          }))
        : prev.railCircuitBreakers;
      const anomaly: SecurityAnomaly = {
        id: makeRef('ANM'),
        detectedAt: now,
        category: 'API_ABUSE',
        severity: 'CRITICAL',
        title: `Global Emergency Lock Activated (${incidentRef})`,
        actor: input.actor,
        status: 'OPEN',
        signalDetail: `${affectedScopes.length} scope(s) halted: ${input.reason}`,
      };
      return {
        ...prev,
        globalLock: {
          ...prev.globalLock,
          active: true,
          incidentRef,
          reason: input.reason,
          triggeredBy: input.actor,
          triggeredRole: input.role,
          triggeredAt: now,
          affectedScopes,
        },
        railCircuitBreakers: nextBreakers,
        securityAnomalies: [anomaly, ...prev.securityAnomalies],
        auditEvents: appendAudit(prev, {
          eventType: 'security',
          action: 'GLOBAL_EMERGENCY_LOCK_TRIGGERED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: incidentRef,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: `Activated Global Emergency Lock across ${affectedScopes.join(', ')} — ${input.reason}`,
        }),
      };
    });
    return incidentRef;
  },

  unlockGlobalEmergencyLock(input: {
    reason: string;
    reopenRails: boolean;
    actor: string;
    role: string;
  }) {
    const now = new Date().toISOString();
    commit((prev) => {
      const incidentRef = prev.globalLock.incidentRef || 'LOCK';
      const nextBreakers = input.reopenRails
        ? prev.railCircuitBreakers.map((cb) =>
            cb.haltReason?.startsWith('Global Emergency Lock')
              ? {
                  ...cb,
                  status: 'OPEN' as const,
                  haltReason: undefined,
                  lastUpdatedBy: input.actor,
                  lastUpdatedAt: now,
                }
              : cb
          )
        : prev.railCircuitBreakers;
      return {
        ...prev,
        globalLock: {
          ...prev.globalLock,
          active: false,
          lastUnlockedBy: input.actor,
          lastUnlockedRole: input.role,
          lastUnlockedAt: now,
          lastUnlockReason: input.reason,
        },
        railCircuitBreakers: nextBreakers,
        securityAnomalies: prev.securityAnomalies.map((a) =>
          a.title.includes(incidentRef) && a.status === 'OPEN'
            ? { ...a, status: 'CONTAINED' as const }
            : a
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'GLOBAL_EMERGENCY_LOCK_RELEASED',
          actorId: input.actor,
          actorRole: input.role,
          targetId: incidentRef,
          status: 'SUCCESS',
          riskSensitivity: 'CRITICAL',
          summary: `Released Global Emergency Lock (${incidentRef})${input.reopenRails ? ' and restored locked rails' : ''} — ${input.reason}`,
        }),
      };
    });
  },

  updateRailCircuitBreaker(
    id: string,
    patch: Partial<Pick<RailCircuitBreaker, 'status' | 'perTxLimitUsd' | 'hourlyLimitUsd' | 'dailyLimitUsd' | 'velocityAlertPct' | 'autoHaltThresholdPct' | 'haltReason'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.railCircuitBreakers.find((cb) => cb.id === id);
      if (!target) return prev;
      const statusChanged = patch.status && patch.status !== target.status;
      return {
        ...prev,
        railCircuitBreakers: prev.railCircuitBreakers.map((cb) =>
          cb.id === id
            ? {
                ...cb,
                ...patch,
                haltReason: patch.status === 'OPEN' ? undefined : (patch.haltReason ?? (statusChanged ? reason : cb.haltReason)),
                lastUpdatedBy: actor,
                lastUpdatedAt: now,
              }
            : cb
        ),
        securityAnomalies:
          patch.status === 'HALTED' && target.status !== 'HALTED'
            ? [
                {
                  id: makeRef('ANM'),
                  detectedAt: now,
                  category: 'VELOCITY',
                  severity: 'HIGH',
                  title: `Circuit Breaker Halted: ${target.railName}`,
                  actor,
                  status: 'OPEN',
                  signalDetail: reason,
                },
                ...prev.securityAnomalies,
              ]
            : prev.securityAnomalies,
        auditEvents: appendAudit(prev, {
          eventType: statusChanged ? 'security' : 'governance',
          action: statusChanged ? `CIRCUIT_BREAKER_${patch.status}` : 'CIRCUIT_BREAKER_LIMITS_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: target.railCode,
          status: 'SUCCESS',
          riskSensitivity: patch.status === 'HALTED' ? 'CRITICAL' : 'HIGH',
          summary: `${target.railName}: ${statusChanged ? `${target.status} → ${patch.status}` : 'limits adjusted'} — ${reason}`,
        }),
      };
    });
  },

  updateVelocityLimitRule(
    id: string,
    patch: Partial<Pick<VelocityLimitRule, 'singleTxCap' | 'dailyOutflowCap' | 'monthlyVolumeCap' | 'dualControlThresholdUsd' | 'autoFlagPct' | 'enforceHardStop' | 'status'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.velocityLimits.find((v) => v.id === id);
      if (!target) return prev;
      return {
        ...prev,
        velocityLimits: prev.velocityLimits.map((v) =>
          v.id === id ? { ...v, ...patch, updatedBy: actor, updatedAt: now } : v
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'VELOCITY_LIMIT_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: target.id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Updated velocity policy "${target.name}" — ${reason}`,
        }),
      };
    });
  },

  updateReservePolicy(
    id: string,
    patch: Partial<Pick<ReservePolicy, 'targetValue' | 'warningThreshold' | 'hardFloor' | 'autoSweepEnabled' | 'enforceHardStop'>>,
    reason: string,
    actor: string,
    role: string
  ) {
    const now = new Date().toISOString();
    commit((prev) => {
      const target = prev.reservePolicies.find((r) => r.id === id);
      if (!target) return prev;
      return {
        ...prev,
        reservePolicies: prev.reservePolicies.map((r) =>
          r.id === id ? { ...r, ...patch, updatedAt: now } : r
        ),
        auditEvents: appendAudit(prev, {
          eventType: 'governance',
          action: 'RESERVE_POLICY_UPDATED',
          actorId: actor,
          actorRole: role,
          targetId: target.id,
          status: 'SUCCESS',
          riskSensitivity: 'HIGH',
          summary: `Updated reserve floor policy "${target.name}" — ${reason}`,
        }),
      };
    });
  },
};

export const bankingActions = wrapStoreActionsWithSdk(rawBankingActions, {
  // FinancialControlsView awaits these 5 endpoints directly before updating state.
  skip: [
    'triggerGlobalEmergencyLock',
    'unlockGlobalEmergencyLock',
    'updateRailCircuitBreaker',
    'updateVelocityLimitRule',
    'updateReservePolicy',
  ],
});

export function useBankingStore(): BankingState {
  const [state, setState] = useState<BankingState>(() => loadState());

  useEffect(() => {
    const listener = () => setState(loadState());
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return state;
}

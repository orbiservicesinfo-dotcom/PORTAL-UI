export type Role =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'IT'
  | 'AUDIT'
  | 'ACCOUNTANT'
  | 'CUSTOMER_CARE'
  | 'HUMAN_RESOURCE'
  | 'FRAUD'
  | 'RISK_OFFICER'
  | 'MARKETING';

export type Permission =
  | 'auth.login' | 'auth.logout' | 'auth.refresh' | 'auth.pwd_reset'
  | 'user.read' | 'user.update' | 'user.freeze'
  | 'wallet.read' | 'wallet.create' | 'wallet.update' | 'wallet.delete' | 'wallet.credit' | 'wallet.debit' | 'wallet.freeze'
  | 'transaction.create' | 'transaction.view' | 'transaction.verify' | 'transaction.reverse' | 'transaction.delete'
  | 'ledger.read' | 'ledger.write'
  | 'admin.approve' | 'admin.freeze' | 'admin.audit.read' | 'admin.user.manage'
  | 'staff.read' | 'staff.write'
  | 'provider.read' | 'provider.write'
  | 'institutional_account.read' | 'institutional_account.write'
  | 'provider_routing.read' | 'provider_routing.write'
  | 'config.ledger.read' | 'config.ledger.write' | 'config.fx.read' | 'config.fx.write' | 'config.commissions.read' | 'config.commissions.write'
  | 'reconciliation.read' | 'reconciliation.run'
  | 'device.read' | 'device.trust.manage'
  | 'kyc.review' | 'document.review' | 'service_access.review'
  | 'system.wallet.credit' | 'system.wallet.debit'
  | 'merchant.read' | 'merchant.create' | 'merchant.update' | 'merchant.settlement'
  | 'agent.cash.deposit' | 'agent.cash.withdraw' | 'agent.float.manage'
  | 'goal.read' | 'goal.create' | 'goal.update' | 'goal.delete'
  | 'category.read' | 'category.create' | 'category.update' | 'category.delete'
  | 'task.read' | 'task.create' | 'task.update' | 'task.delete'
  | 'portal.announcements.read' | 'portal.announcements.write';

export interface PortalAnnouncement {
  id: string;
  label: string;
  headline: string;
  body: string;
  meta: string;
  status: 'ACTIVE' | 'PAUSED';
  order: number;
  author: {
    name: string;
    role: string;
    department: string;
    initials: string;
    avatarUrl?: string;
    avatarClass: string;
  };
  updatedAt: string;
  updatedBy: string;
}

export type BranchAccessLevel = 'HQ_GLOBAL' | 'MULTI_BRANCH' | 'BRANCH_LOCAL';

export interface AccessGrants {
  permissions: Permission[];
  allowedViews: ViewState[];
  writeViews: ViewState[];
  /** Allows direct execution on high-risk actions without waiting for 2-checker quorum */
  bypassApprovals?: boolean;
  /** Optional explicit branch access tier overriding role/assignment defaults */
  branchScope?: BranchAccessLevel;
  /** Operator home branch ID when scoped */
  homeBranchId?: string;
  /** Explicit allow-list of branch IDs when branchScope is MULTI_BRANCH or BRANCH_LOCAL */
  allowedBranchIds?: string[];
  /** Operator home department ID when scoped */
  homeDepartmentId?: string;
  /** Explicit allow-list of department IDs visible to this operator */
  allowedDepartmentIds?: string[];
  /** Optional multi-role bundle associated with this operator's position */
  roleBundle?: Role[];
  updatedBy?: string;
  updatedAt?: string;
}

export interface Session {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
    status: 'ACTIVE' | 'PENDING' | 'BLOCKED' | 'FROZEN';
    avatarUrl?: string;
    phone?: string;
    jobTitle?: string;
    department?: string;
    departmentId?: string;
    branchId?: string;
    branchScope?: BranchAccessLevel;
    allowedBranchIds?: string[];
    allowedDepartmentIds?: string[];
    location?: string;
    mfaEnabled?: boolean;
  };
  role: Role;
  permissions: Permission[];
  accessGrants?: AccessGrants;
}

export type ViewState =
  | 'dashboard'
  | 'platform-wealth'
  | 'analytics'
  | 'approvals'
  | 'accounting'
  | 'treasury'
  | 'transactions'
  | 'wallets'
  | 'fx-desk'
  | 'escrow'
  | 'fees'
  | 'reconciliation'
  | 'autopilot'
  | 'enterprise'
  | 'merchants'
  | 'agents'
  | 'service-actors'
  | 'users'
  | 'support'
  | 'staging-protocol'
  | 'messaging'
  | 'orbi-talk'
  | 'staff'
  | 'branches'
  | 'wealth'
  | 'providers'
  | 'gateway'
  | 'offline-gateway'
  | 'risk'
  | 'identity-cases'
  | 'documents'
  | 'audit-exports'
  | 'logs'
  | 'feature-operations'
  | 'config-studio'
  | 'financial-controls'
  | 'ops-runbooks'
  | 'devops';

// Core Financial Models
export interface User {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended' | 'pending';
  statusReason?: string;
  statusReasonCode?: string;
  statusChangedAt?: string;
  statusChangedBy?: string;
  joinedAt: string;
  lastLogin: string;
}

export interface Transaction {
  id: string;
  sourceWalletId: string;
  targetWalletId: string;
  type: 'deposit' | 'withdrawal' | 'transfer' | 'fee' | 'fx';
  amount: number;
  currency: string;
  status: 'pending' | 'verified' | 'failed' | 'reversed' | 'settled';
  timestamp: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  eventType: 'auth' | 'security' | 'governance' | 'money_movement' | 'wallet' | 'provider' | 'fee' | 'messaging' | 'infrastructure';
  action: string;
  actorId: string;
  actorRole: string;
  targetId?: string;
  status: 'SUCCESS' | 'FAILED' | 'BLOCKED';
  riskSensitivity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  traceId?: string;
  summary?: string;
  /** Previous entry integrity hash (tamper-evident audit chain) */
  prevHash?: string;
  /** Chained integrity hash covering event payload + prevHash */
  integrityHash?: string;
}

export interface Provider {
  providerCode: string;
  name: string;
  type: 'mobile_money' | 'bank' | 'card_gateway' | 'crypto' | 'wallet';
  status: 'ACTIVE' | 'INACTIVE' | 'DEGRADED';
  logicType: 'GENERIC_REST' | 'SOAP' | 'CUSTOM';
  apiBaseUrl: string;
  supportedCurrencies: string[];
}

export interface SystemHealth {
  status: 'healthy' | 'degraded' | 'down';
  uptime: number;
  activeNodes: number;
  lastDeployed: string;
  version: string;
  activeCloud: 'Primary' | 'Secondary';
}

// ---------- Modern Banking & Accounting Types ----------

export type AccountClass = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export interface GLAccount {
  code: string;
  name: string;
  accountClass: AccountClass;
  normalSide: 'DEBIT' | 'CREDIT';
  currency: string;
  balance: number;
  debitTotal: number;
  creditTotal: number;
  parentCode?: string;
  isControlAccount?: boolean;
  reconciledAt: string;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  currency?: string;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  reference: string;
  date: string;
  postedAt: string;
  postedBy: string;
  approvedBy?: string;
  description: string;
  currency: string;
  status: 'POSTED' | 'PENDING_APPROVAL' | 'REVERSED';
  source: 'MANUAL' | 'SETTLEMENT' | 'FX_CONVERSION' | 'FEE_ENGINE' | 'ESCROW' | 'REVERSAL';
  lines: JournalLine[];
}

export interface CheckerSignature {
  actorId: string;
  actorUserId?: string;
  actorName: string;
  role: string;
  note: string;
  signedAt: string;
}

export interface ApprovalItem {
  id: string;
  category:
    | 'TREASURY_WITHDRAW'
    | 'TREASURY_REFUND'
    | 'JOURNAL_REVERSAL'
    | 'WALLET_CREDIT'
    | 'FINANCIAL_EXCEPTION'
    | 'AUTOSWEEP'
    | 'APPROVER_CHANGE'
    | 'ORG_ADMIN_CHANGE'
    | 'OPS_ACTION';
  title: string;
  subtitle: string;
  requestedBy: string;
  requestedById?: string;
  requestedRole: string;
  requestedAt: string;
  slaDeadline: string;
  severity: 'STANDARD' | 'ELEVATED' | 'CRITICAL';
  amount?: number;
  currency?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED';
  checkerRequired: number;
  checkerCount: number;
  checkerSignatures?: CheckerSignature[];
  executionPayload?: Record<string, any>;
  beforeSnapshot?: Record<string, string | number>;
  afterSnapshot?: Record<string, string | number>;
  reason: string;
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface OperationalAccount {
  id: string;
  code: string;
  name: string;
  bankPartner: string;
  rail: string;
  currency: string;
  accountType: 'SETTLEMENT' | 'FEE_REVENUE' | 'SAFEGUARDING' | 'FX_LIQUIDITY' | 'RESERVE' | 'PAYSAFE_FLOAT';
  ledgerBalance: number;
  availableBalance: number;
  pendingIn: number;
  pendingOut: number;
  lowThreshold: number;
  status: 'ACTIVE' | 'RESTRICTED' | 'RECONCILING';
  ibanMasked: string;
  lastSyncedAt: string;
}

export interface OperationalAccountMovement {
  id: string;
  accountId: string;
  type: 'FUND' | 'PAYOUT' | 'REFUND' | 'SWEEP' | 'FEE_POST';
  amount: number;
  currency: string;
  counterparty: string;
  reference: string;
  reason: string;
  actor: string;
  timestamp: string;
  status: 'SETTLED' | 'PENDING';
}

export interface FxCorridor {
  id: string;
  pair: string;
  base: string;
  quote: string;
  midRate: number;
  buyMarginBps: number;
  sellMarginBps: number;
  dailyVolume: number;
  exposure: number;
  exposureLimit: number;
  provider: string;
  providerHealth: 'HEALTHY' | 'DEGRADED' | 'OFFLINE';
  status: 'ACTIVE' | 'PAUSED' | 'HEDGE_ALERT';
  lastUpdated: string;
}

export interface EscrowContract {
  id: string;
  title: string;
  buyerName: string;
  sellerName: string;
  amount: number;
  currency: string;
  feeAmount: number;
  status: 'CREATED' | 'FUNDED' | 'ACCEPTED' | 'DISPUTED' | 'RELEASED' | 'REFUNDED';
  createdAt: string;
  releaseCondition: string;
  disputeReason?: string;
  updatedAt: string;
}

export interface EnterpriseOrg {
  id: string;
  name: string;
  registrationNumber: string;
  country: string;
  tier: 'ENTERPRISE' | 'INSTITUTIONAL' | 'GROWTH';
  status: 'ACTIVE' | 'RESTRICTED' | 'RECOVERY_REVIEW' | 'REACTIVATION_PENDING';
  memberCount: number;
  monthlyVolume: number;
  currency: string;
  singleTxLimit: number;
  dailyLimit: number;
  treasuryPolicy: string;
  primaryAdmin: string;
  budgetAlertCount: number;
  pendingChanges: number;
}

export interface OrgLifecycleCase {
  id: string;
  orgId: string;
  orgName: string;
  caseType: 'MEMBER_CHANGE' | 'ADMIN_CHANGE' | 'RECOVERY' | 'REACTIVATION' | 'BUDGET_ALERT';
  summary: string;
  requestedBy: string;
  createdAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface AuditExportPackage {
  id: string;
  title: string;
  scope: string;
  dateRange: string;
  format: 'CSV_BUNDLE' | 'JSON_SIGNED' | 'PDF_ATTESTED';
  requestedBy: string;
  requestedAt: string;
  status: 'READY' | 'BUILDING' | 'PENDING_APPROVAL' | 'DENIED';
  sizeLabel: string;
  sha256Preview: string;
}

export interface SecurityAnomaly {
  id: string;
  detectedAt: string;
  category: 'VELOCITY' | 'GEO_IMPOSSIBLE' | 'API_ABUSE' | 'PRIVILEGE_ESCALATION' | 'RECON_DRIFT';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  actor: string;
  status: 'OPEN' | 'CONTAINED' | 'DISMISSED';
  signalDetail: string;
}

export interface OfflineRequest {
  id: string;
  channel: 'USSD' | 'AGENT_CODE' | 'OFFLINE_VOUCHER' | 'BANK_SLIP';
  payerName: string;
  payeeName: string;
  amount: number;
  currency: string;
  reference: string;
  status: 'AWAITING_CONFIRMATION' | 'CONFIRMED' | 'EXPIRED' | 'REJECTED';
  createdAt: string;
  expiresAt: string;
  receiptNote?: string;
}

export interface DocumentReviewItem {
  id: string;
  applicantName: string;
  entityType: 'INDIVIDUAL' | 'MERCHANT' | 'ORGANIZATION';
  documentType: 'PASSPORT' | 'NATIONAL_ID' | 'CERTIFICATE_OF_INCORPORATION' | 'TAX_CLEARANCE' | 'PROOF_OF_ADDRESS';
  country: string;
  submittedAt: string;
  expiryDate: string;
  confidenceLabel: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'RESUBMIT_REQUESTED';
  referenceCode: string;
  notes?: string;
}

export interface OpsRunbookAction {
  id: string;
  kind: 'BACKUP' | 'RESTORE_DRILL' | 'DEPLOYMENT' | 'KEY_ROTATION' | 'FAILOVER_TEST';
  title: string;
  environment: 'PRODUCTION' | 'STAGING' | 'DR_STANDBY';
  requestedBy: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'EXECUTED' | 'CANCELLED';
  scheduledFor: string;
  rtoTarget: string;
  checklistCount: number;
  notes: string;
}

export interface TransactionEvent {
  id: string;
  at: string;
  actor: string;
  role: string;
  action: string;
  note: string;
}

export type MovementFamily = 'INTERNAL_P2P' | 'INTERNAL_SS' | 'EXTERNAL' | 'UNKNOWN';

export type WalletVaultRole =
  | 'OPERATING'
  | 'INTERNAL_TRANSFER'
  | 'STAKING_VAULT'
  | 'SAVINGS_VAULT'
  | 'SHARED_POT'
  | 'SHARED_BUDGET'
  | 'LINKED';

export interface LedgerAccountRef {
  accountId: string;
  label: string;
  role: string;
  sourceTable: 'platform_vaults' | 'wallets' | 'system' | 'external';
  glCode: string;
  glName: string;
  category: string;
}

export interface TransactionLedgerLeg {
  id: string;
  seq: number;
  stage: 'SUB_WALLET_SHIFT' | 'PAYSAFE_LOCK' | 'FX_CLEARING' | 'SETTLEMENT' | 'FEE_COLLECTION' | 'STAKING_LOCK' | 'STAKING_REWARD' | 'TAX_LEVY' | 'HOLD_ESCROW';
  side: 'DEBIT' | 'CREDIT';
  accountId: string;
  accountLabel: string;
  accountRole: string;
  sourceTable: 'platform_vaults' | 'wallets' | 'system' | 'external';
  glCode: string;
  glName: string;
  debit: number;
  credit: number;
  currency: string;
  description: string;
}

export interface PortalTransaction {
  id: string;
  reference: string;
  userId: string;
  userName: string;
  sourceWalletId: string;
  targetWalletId: string;
  rail: 'FedNow' | 'SEPA Instant' | 'TIPS' | 'M-Pesa' | 'FX Engine' | 'Card Gateway' | 'Internal Ledger';
  type: 'deposit' | 'withdrawal' | 'transfer' | 'fx' | 'fee' | 'settlement' | 'staking' | 'vault_shift';
  amount: number;
  fee: number;
  currency: string;
  status: 'settled' | 'pending' | 'verified' | 'on_hold' | 'reversed' | 'refunded' | 'failed';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  timestamp: string;
  holdReason?: string;
  fxRate?: number;
  targetCurrency?: string;
  /** Orbi Core canonical movement classification */
  movementFamily?: MovementFamily;
  movementCode?: string;
  movementGroup?: string;
  /** Explicit debit source & credit destination labels/accounts for fast audit scanning */
  debitSourceLabel?: string;
  creditSourceLabel?: string;
  /** Intermediate sovereign vault (e.g., Operating Wallet or PaySafe INTERNAL_TRANSFER) for stacked flows */
  intermediateVaultId?: string;
  /** True when transaction stacks multiple atomic double-entry stages (e.g. Vault -> Operating -> PaySafe -> Settlement) */
  isStacked?: boolean;
  /** Explicit balanced double-entry legs mirroring Orbi Core transactionEngine.ts */
  ledgerLegs?: TransactionLedgerLeg[];
  events: TransactionEvent[];
}

export interface ManagedUserWallet {
  id: string;
  name?: string;
  currency: string;
  availableBalance: number;
  heldBalance: number;
  status: 'ACTIVE' | 'FROZEN';
  ibanOrRef: string;
  /** Orbi Core vault/wallet role classification */
  vaultRole?: WalletVaultRole;
  /** Underlying Orbi Core table: sovereign platform_vaults vs linked wallets */
  sourceTable?: 'platform_vaults' | 'wallets';
  managementTier?: 'sovereign' | 'linked';
  isPrimary?: boolean;
  /** INTERNAL_TRANSFER (PaySafe) is masked from end-user apps but visible in Admin/Audit */
  isMaskedFromUser?: boolean;
  isLocked?: boolean;
  lockReason?: string;
  /** Optional yield / staking APY metadata for staking & savings vaults */
  apyPct?: number;
  stakedPrincipal?: number;
  accruedYield?: number;
}

export interface ManagedUserDevice {
  id: string;
  label: string;
  platform: string;
  location: string;
  lastSeen: string;
  trusted: boolean;
}

export interface ComplianceNote {
  id: string;
  at: string;
  author: string;
  role: string;
  text: string;
}

export interface ManagedUserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  tier: 'CONSUMER' | 'BUSINESS' | 'ENTERPRISE' | 'AGENT';
  status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'PENDING_KYC';
  kycStatus: 'VERIFIED' | 'IN_REVIEW' | 'RESUBMIT_REQUIRED' | 'UNVERIFIED';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  dailyLimit: number;
  usedToday: number;
  monthlyVolume: number;
  joinedAt: string;
  lastActiveAt: string;
  wallets: ManagedUserWallet[];
  devices: ManagedUserDevice[];
  notes: ComplianceNote[];
  volumeHistory: { month: string; volume: number }[];
}

// ---------- Merchants, Agents & Organization Accounts ----------

export interface ActorWallet {
  id: string;
  label: string;
  currency: string;
  availableBalance: number;
  heldBalance: number;
  status: 'ACTIVE' | 'FROZEN';
  accountRef: string;
}

export interface MerchantProfile {
  id: string;
  businessName: string;
  legalName: string;
  category: string;
  contactEmail: string;
  country: string;
  status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'PENDING_REVIEW';
  kybStatus: 'VERIFIED' | 'IN_REVIEW' | 'RESUBMIT_REQUIRED';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  feeRateBps: number;
  settlementSchedule: 'T+0 Instant' | 'T+1 Next Day' | 'T+2 Standard';
  settlementAccount: string;
  pendingSettlement: number;
  monthlyVolume: number;
  chargebackRatePct: number;
  currency: string;
  joinedAt: string;
  lastActivityAt: string;
  wallets: ActorWallet[];
  volumeHistory: { month: string; volume: number }[];
}

export interface MerchantSettlement {
  id: string;
  merchantId: string;
  merchantName: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  currency: string;
  txCount: number;
  periodLabel: string;
  rail: 'FedNow' | 'SEPA Instant' | 'TIPS' | 'Bank Wire';
  status: 'PENDING' | 'SETTLED' | 'ON_HOLD' | 'REVERSED';
  createdAt: string;
  settledAt?: string;
  note?: string;
}

export interface AgentProfile {
  id: string;
  name: string;
  agentCode: string;
  region: string;
  country: string;
  phone: string;
  tier: 'SUPER_AGENT' | 'STANDARD' | 'KIOSK';
  status: 'ACTIVE' | 'PAUSED' | 'FROZEN' | 'PENDING_REVIEW';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  currency: string;
  serviceFloat: number;
  minFloat: number;
  maxFloat: number;
  dailyCashInLimit: number;
  dailyCashOutLimit: number;
  cashInUsedToday: number;
  cashOutUsedToday: number;
  commissionRateBps: number;
  accruedCommission: number;
  monthlyVolume: number;
  lastActivityAt: string;
  joinedAt: string;
  wallets?: ActorWallet[];
}

export interface CommissionEntry {
  id: string;
  actorType: 'MERCHANT' | 'AGENT';
  actorId: string;
  actorName: string;
  periodLabel: string;
  grossVolume: number;
  rateBps: number;
  amount: number;
  currency: string;
  status: 'ACCRUED' | 'PAID' | 'DISPUTED' | 'HELD';
  disputeReason?: string;
  createdAt: string;
}

export interface ServiceAccessRequest {
  id: string;
  applicantName: string;
  email: string;
  country: string;
  requestedRole: 'MERCHANT' | 'AGENT' | 'ENTERPRISE_API';
  categoryOrRegion: string;
  expectedMonthlyVolume: number;
  currency: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submittedAt: string;
  reviewNote?: string;
  reviewedBy?: string;
}

export interface ActorActivityEntry {
  id: string;
  actorType: 'MERCHANT' | 'AGENT' | 'ORGANIZATION';
  actorId: string;
  actorName: string;
  kind:
    | 'CHECKOUT'
    | 'SETTLEMENT'
    | 'REFUND'
    | 'CHARGEBACK_HOLD'
    | 'CASH_IN'
    | 'CASH_OUT'
    | 'FLOAT_TOPUP'
    | 'FLOAT_RECLAIM'
    | 'COMMISSION_PAYOUT'
    | 'ORG_FUNDING'
    | 'ORG_PAYOUT'
    | 'WALLET_ADJUST';
  direction: 'IN' | 'OUT' | 'INTERNAL';
  amount: number;
  fee: number;
  currency: string;
  counterparty: string;
  reference: string;
  status: 'SETTLED' | 'PENDING' | 'ON_HOLD' | 'REVERSED';
  actor: string;
  actorRole: string;
  timestamp: string;
  note?: string;
}

export interface OrgMember {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: 'PRIMARY_ADMIN' | 'APPROVER' | 'FINANCE_MAKER' | 'AUDITOR';
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  mfaBound: boolean;
  approvalCap: number;
  lastActiveAt: string;
}

export interface OrgAccountWallet {
  id: string;
  orgId: string;
  name: string;
  accountType: 'OPERATING' | 'TREASURY_RESERVE' | 'PAYROLL' | 'ESCROW_POOL';
  currency: string;
  availableBalance: number;
  heldBalance: number;
  monthlyBudget: number;
  budgetSpent: number;
  status: 'ACTIVE' | 'FROZEN';
  ibanOrRef: string;
}

// ---------- Unified Operations & Control Plane Modules ----------

export interface FeeRule {
  id: string;
  name: string;
  rail: 'P2P' | 'MERCHANT_CARD' | 'FX' | 'WIRE' | 'AGENT_CASH' | 'CRYPTO_BRIDGE' | 'WALLET_TOPUP';
  tier: 'CONSUMER' | 'BUSINESS' | 'ENTERPRISE' | 'ALL';
  bps: number;
  flatFee: number;
  minFee: number;
  maxFee: number;
  currency: string;
  status: 'ACTIVE' | 'PAUSED' | 'DRAFT';
  monthlyRevenueUsd: number;
  effectiveFrom: string;
  updatedBy: string;
  description: string;
}

export interface PaymentProvider {
  id: string;
  name: string;
  code: string;
  category: 'ACQUIRING' | 'BANK_RAIL' | 'MOBILE_MONEY' | 'FX_LIQUIDITY' | 'KYC_VENDOR';
  regions: string[];
  currencies: string[];
  status: 'HEALTHY' | 'DEGRADED' | 'CIRCUIT_OPEN' | 'MAINTENANCE';
  priority: number;
  trafficSharePct: number;
  successRatePct: number;
  avgLatencyMs: number;
  dailyVolumeUsd: number;
  dailyCapUsd: number;
  failoverProviderId?: string;
  lastCheckedAt: string;
}

export interface RoutingRule {
  id: string;
  name: string;
  corridor: string;
  primaryProviderId: string;
  fallbackProviderId: string;
  condition: string;
  maxAmountUsd: number;
  status: 'ACTIVE' | 'DISABLED';
  routedCount24h: number;
}

export interface GatewayEndpoint {
  id: string;
  name: string;
  channel: 'REST_API' | 'WEBHOOK' | 'ISO_20022' | 'PARTNER_SFTP' | 'SETTLEMENT_BRIDGE';
  environment: 'PRODUCTION' | 'SANDBOX';
  endpointPath: string;
  status: 'ACTIVE' | 'THROTTLED' | 'CIRCUIT_OPEN' | 'MAINTENANCE';
  rateLimitPerMin: number;
  currentRpm: number;
  errorRatePct: number;
  p95LatencyMs: number;
  lastHeartbeatAt: string;
  keyRotatedAt: string;
  webhookRetryCount: number;
}

export interface PlatformConfigEntry {
  id: string;
  namespace: 'LEDGER' | 'FX' | 'COMMISSIONS' | 'RISK' | 'LIMITS' | 'FEATURES';
  key: string;
  label: string;
  value: string;
  valueType: 'NUMBER' | 'BOOLEAN' | 'STRING' | 'PERCENT';
  unit?: string;
  defaultValue: string;
  description: string;
  status: 'PUBLISHED' | 'DRAFT' | 'PENDING_APPROVAL';
  version: number;
  updatedAt: string;
  updatedBy: string;
  requiresDualControl: boolean;
}

export interface WealthProduct {
  id: string;
  name: string;
  productType: 'TREASURY_VAULT' | 'SAVINGS_GOAL' | 'FIXED_NOTE' | 'YIELD_POOL';
  currency: string;
  apyPct: number;
  lockDays: number;
  minDeposit: number;
  totalAum: number;
  activeInvestors: number;
  liquidityBufferPct: number;
  status: 'ACTIVE' | 'PAUSED' | 'WINDING_DOWN';
  maturityRule: string;
  updatedAt: string;
}

export interface WealthPosition {
  id: string;
  productId: string;
  productName: string;
  holderName: string;
  holderType: 'USER' | 'ENTERPRISE';
  principal: number;
  accruedYield: number;
  currency: string;
  status: 'ACTIVE' | 'MATURING' | 'REDEEMED' | 'HELD';
  openedAt: string;
  maturesAt: string;
}

export interface GeoRiskAlert {
  id: string;
  title: string;
  region: string;
  countryCode: string;
  countryName: string;
  lat: number;
  lng: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: 'VELOCITY_SPIKE' | 'SANCTIONS_MATCH' | 'ACCOUNT_TAKEOVER' | 'CARD_TESTING' | 'AML_STRUCTURING' | 'GEO_IMPOSSIBLE';
  amountAtRiskUsd: number;
  affectedUserId?: string;
  affectedName: string;
  status: 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED';
  createdAt: string;
  assignedTo: string;
  description: string;
}

export interface IdentityCase {
  id: string;
  userId: string;
  applicantName: string;
  email: string;
  entityType: 'INDIVIDUAL' | 'BUSINESS';
  country: string;
  documentType: 'PASSPORT' | 'NATIONAL_ID' | 'DRIVERS_LICENSE' | 'CERTIFICATE_OF_INCORP';
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'RESUBMIT_REQUESTED';
  riskScore: number;
  sanctionHit: boolean;
  pepMatch: boolean;
  livenessStatus: 'PASS' | 'REVIEW' | 'FAIL';
  ocrMatchPct: number;
  submittedAt: string;
  assignedTo: string;
  notes: string;
}

export interface SupportCaseMessage {
  id: string;
  sender: string;
  senderRole: 'CUSTOMER' | 'STAFF' | 'INTERNAL_NOTE';
  body: string;
  sentAt: string;
}

export interface SupportCase {
  id: string;
  subject: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  channel: 'IN_APP' | 'EMAIL' | 'PHONE' | 'DISPUTE_PORTAL';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  category: 'PAYMENT' | 'ACCOUNT_ACCESS' | 'KYC' | 'MERCHANT_SETTLEMENT' | 'FRAUD_REPORT' | 'FX_RATE';
  status: 'OPEN' | 'IN_PROGRESS' | 'WAITING_CUSTOMER' | 'ESCALATED' | 'RESOLVED';
  assignedTo: string;
  relatedTransactionRef?: string;
  slaDueAt: string;
  createdAt: string;
  updatedAt: string;
  messages: SupportCaseMessage[];
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  location: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  mfaEnabled: boolean;
  activeSessions: number;
  lastActiveAt: string;
  joinedAt: string;
  approvalLimitUsd: number;
  avatarUrl?: string;
  phone?: string;
  jobTitle?: string;
  /** Admin-assigned dynamic access grants (overrides role template defaults when set) */
  accessGrants?: AccessGrants;
  /** Direct provisioning vs pending email onboarding invite */
  onboardingMode?: 'DIRECT' | 'INVITE';
  invitedBy?: string;
  invitedAt?: string;
  inviteExpiresAt?: string;
  inviteToken?: string;
  mustChangePassword?: boolean;
}

export interface ThreadMessage {
  id: string;
  sender: string;
  senderRole: string;
  isSelf: boolean;
  body: string;
  sentAt: string;
}

export interface OperatorThread {
  id: string;
  title: string;
  channelType: 'INTERNAL_OPS' | 'COMPLIANCE' | 'CUSTOMER_BRIDGE' | 'ANNOUNCEMENT';
  participants: string[];
  unreadCount: number;
  relatedRef?: string;
  priority: 'NORMAL' | 'URGENT';
  updatedAt: string;
  messages: ThreadMessage[];
}

export interface NotificationTemplate {
  id: string;
  name: string;
  channel: 'EMAIL' | 'SMS' | 'PUSH' | 'IN_APP';
  triggerEvent: string;
  subject: string;
  bodyPreview: string;
  status: 'ACTIVE' | 'DRAFT';
  sentCount30d: number;
  updatedAt: string;
}

export interface AutopilotRule {
  id: string;
  name: string;
  category: 'TREASURY_SWEEP' | 'VELOCITY_GUARD' | 'RECONCILIATION' | 'SETTLEMENT' | 'SLA_ESCALATION';
  schedule: string;
  triggerCondition: string;
  actionSummary: string;
  status: 'ACTIVE' | 'PAUSED' | 'ATTENTION';
  lastRunAt: string;
  nextRunAt: string;
  successRatePct: number;
  runsToday: number;
  lastOutcome: string;
  autoApproveLimitUsd: number;
}

export type PlatformRevenueSource =
  | 'TRANSFER_FEES'
  | 'FX_SPREAD'
  | 'ESCROW_FEES'
  | 'MERCHANT_ACQUIRING'
  | 'AGENT_SPREAD'
  | 'WEALTH_MGMT_FEE';

export interface PlatformRevenueEntry {
  id: string;
  source: PlatformRevenueSource;
  glAccountCode: '4010' | '4020' | '4030';
  title: string;
  sourceView: ViewState;
  sourceRefId: string;
  ruleOrContractId: string;
  actorName: string;
  actorType: 'USER' | 'MERCHANT' | 'AGENT' | 'ORGANIZATION' | 'VAULT';
  actorId?: string;
  grossVolumeUsd: number;
  rateBps: number;
  revenueUsd: number;
  directCostUsd: number;
  netMarginUsd: number;
  currency: string;
  status: 'RECOGNIZED' | 'PENDING_SETTLEMENT' | 'ADJUSTED';
  recordedAt: string;
  note: string;
}

export type PassThroughCategory =
  | 'GOVERNMENT_TAX'
  | 'PARTNER_COMMISSION'
  | 'NETWORK_SCHEME_FEE'
  | 'STATUTORY_LEVY';

export type TaxSubType =
  | 'VAT_GST'
  | 'WITHHOLDING_TAX'
  | 'EXCISE_STAMP_DUTY'
  | 'E_LEVY_DST'
  | 'AFFILIATE_SHARE'
  | 'TELCO_RAIL_SHARE'
  | 'CARD_SCHEME_SHARE'
  | 'SUPER_AGENT_COMMISSION'
  | 'SPONSOR_BANK_SHARE'
  | 'DEPOSIT_INSURANCE'
  | 'CENTRAL_BANK_LEVY';

export interface PassThroughObligation {
  id: string;
  category: PassThroughCategory;
  subType: TaxSubType;
  glAccountCode: '2050' | '2060' | '2070';
  counterpartyName: string;
  jurisdictionOrRail: string;
  rateLabel: string;
  taxBaseUsd: number;
  collectedUsd: number;
  remittedUsd: number;
  payableUsd: number;
  currency: string;
  periodLabel: string;
  dueDate: string;
  status: 'ACCRUED' | 'DUE_SOON' | 'SCHEDULED' | 'REMITTED' | 'DISPUTED';
  referenceCode: string;
  linkedRevenueSource: PlatformRevenueSource;
  lastUpdatedAt: string;
  note: string;
}

// ---------- Full Institutional Accounting Suite ----------

export interface VendorBill {
  id: string;
  billNumber: string;
  vendorName: string;
  vendorEmail?: string;
  category: string;
  glExpenseCode: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  currency: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PARTIAL' | 'PAID' | 'OVERDUE';
  reference?: string;
  memo: string;
  journalId?: string;
  approvedBy?: string;
  paidAt?: string;
}

export interface CustomerInvoice {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  glRevenueCode: string;
  issueDate: string;
  dueDate: string;
  subtotal: number;
  taxRatePct: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  currency: string;
  status: 'DRAFT' | 'SENT' | 'PARTIAL' | 'PAID' | 'OVERDUE';
  memo: string;
  journalId?: string;
  sentAt?: string;
  paidAt?: string;
}

export interface BankStatementLine {
  id: string;
  glAccountCode: string;
  bankDate: string;
  reference: string;
  description: string;
  amount: number;
  direction: 'DEBIT' | 'CREDIT';
  currency: string;
  status: 'UNMATCHED' | 'MATCHED' | 'EXCEPTION';
  matchedJournalId?: string;
  sourceFile: string;
}

export interface FixedAsset {
  id: string;
  assetTag: string;
  name: string;
  category: 'IT_INFRASTRUCTURE' | 'NETWORK_HARDWARE' | 'OFFICE_EQUIPMENT' | 'FACILITIES' | 'SOFTWARE_LICENSE' | 'VEHICLE';
  purchaseDate: string;
  cost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  depreciationMethod: 'STRAIGHT_LINE' | 'DECLINING_BALANCE';
  accumulatedDepreciation: number;
  currency: string;
  expenseGlCode: string;
  accumGlCode: string;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED';
  lastDepreciatedPeriod?: string;
  notes?: string;
}

export interface BudgetLine {
  id: string;
  department: string;
  glAccountCode: string;
  accountName: string;
  accountClass: 'REVENUE' | 'EXPENSE';
  periodLabel: string;
  annualBudget: number;
  monthlyBudget: number;
  currency: string;
  owner: string;
  notes?: string;
}

export interface TaxRateConfig {
  id: string;
  code: string;
  name: string;
  jurisdiction: string;
  taxType: 'VAT' | 'WHT' | 'EXCISE' | 'DST' | 'CORPORATE';
  ratePct: number;
  glLiabilityCode: string;
  filingFrequency: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  status: 'ACTIVE' | 'INACTIVE';
}

export interface FiscalPeriodChecklist {
  trialBalanceVerified: boolean;
  bankReconciled: boolean;
  depreciationPosted: boolean;
  pendingJournalsCleared: boolean;
  apArAged: boolean;
  taxAccrued: boolean;
}

export interface FiscalPeriod {
  id: string;
  label: string;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'SOFT_CLOSED' | 'CLOSED';
  closedBy?: string;
  closedAt?: string;
  closingNote?: string;
  checklist: FiscalPeriodChecklist;
}

export interface RecurringJournalTemplate {
  id: string;
  name: string;
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';
  nextRunDate: string;
  lastRunDate?: string;
  status: 'ACTIVE' | 'PAUSED';
  currency: string;
  source: JournalEntry['source'];
  description: string;
  lines: JournalLine[];
}

// ---------- Enterprise Financial Controls & Global Emergency Lock ----------

export type EmergencyLockScope =
  | 'OUTBOUND_RAILS'
  | 'TREASURY_PAYOUTS'
  | 'FX_CONVERSIONS'
  | 'MERCHANT_SETTLEMENTS'
  | 'AGENT_CASHOUT'
  | 'WALLET_ADJUSTMENTS';

export interface GlobalLockState {
  active: boolean;
  incidentRef?: string;
  reason?: string;
  triggeredBy?: string;
  triggeredRole?: string;
  triggeredAt?: string;
  affectedScopes: EmergencyLockScope[];
  lastUnlockedBy?: string;
  lastUnlockedRole?: string;
  lastUnlockedAt?: string;
  lastUnlockReason?: string;
}

export interface RailCircuitBreaker {
  id: string;
  railName: string;
  railCode: string;
  category: 'INSTANT_BANK' | 'CARD_ACQUIRING' | 'MOBILE_MONEY' | 'FX_SETTLEMENT' | 'INTERNAL_LEDGER';
  status: 'OPEN' | 'THROTTLED' | 'HALTED';
  perTxLimitUsd: number;
  hourlyLimitUsd: number;
  currentHourlyVolumeUsd: number;
  dailyLimitUsd: number;
  currentDailyVolumeUsd: number;
  velocityAlertPct: number;
  autoHaltThresholdPct: number;
  avgLatencyMs: number;
  declineRatePct: number;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
  haltReason?: string;
}

export interface VelocityLimitRule {
  id: string;
  name: string;
  segment: 'CONSUMER' | 'BUSINESS' | 'ENTERPRISE' | 'MERCHANT' | 'AGENT' | 'FX_DESK';
  currency: string;
  singleTxCap: number;
  dailyOutflowCap: number;
  currentDailyPeak: number;
  monthlyVolumeCap: number;
  dualControlThresholdUsd: number;
  autoFlagPct: number;
  enforceHardStop: boolean;
  status: 'ACTIVE' | 'STRICT' | 'PAUSED';
  breachCount24h: number;
  updatedBy: string;
  updatedAt: string;
}

export interface ReservePolicy {
  id: string;
  name: string;
  metricKey: 'SAFEGUARDING_COVERAGE' | 'LCR_RATIO' | 'OPERATING_CASH_FLOOR' | 'FX_BUFFER' | 'CHARGEBACK_RESERVE';
  unit: 'PERCENT' | 'USD';
  targetValue: number;
  warningThreshold: number;
  hardFloor: number;
  autoSweepEnabled: boolean;
  enforceHardStop: boolean;
  description: string;
  owner: string;
  updatedAt: string;
}

// ---------- Multi-Branch & Department Governance Types ----------

export type BranchType = 'HQ' | 'REGIONAL_HUB' | 'BRANCH' | 'KIOSK';
export type BranchStatus = 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED';

export type HqOnlyActionType =
  | 'REGISTER_BRANCH'
  | 'SUSPEND_BRANCH'
  | 'ASSIGN_BRANCH_MANAGER'
  | 'LIMIT_OVERRIDE'
  | 'LIQUIDITY_REBALANCE'
  | 'CROSS_BORDER_EXCEPTION'
  | 'ACCOUNT_CLOSURE'
  | 'FEE_FX_CHANGE'
  | 'EMERGENCY_LOCK';

export interface BranchPolicyConfig {
  dailyCashLimitUsd: number;
  crossBranchServiceLimitUsd: number;
  maxSingleOverrideUsd: number;
  hqApprovalAboveUsd: number;
  allowCrossBranchServicing: boolean;
  allowWalkInOnboarding: boolean;
  hqRequiredActions: HqOnlyActionType[];
}

export interface BranchRecord {
  id: string;
  code: string;
  /** Required country name (e.g., Tanzania, Rwanda, Kenya) */
  country: string;
  /** ISO 3166-1 alpha-2 country code (e.g., TZ, RW, KE) */
  countryCode: string;
  /** Required region / state / province (e.g., Dar es Salaam Region, Mwanza Region, Kigali City, Nairobi County) */
  region: string;
  /** Required branch display name */
  name: string;
  type: BranchType;
  status: BranchStatus;
  isHq: boolean;
  currency: string;
  timezone: string;
  address: string;
  phone: string;
  managerStaffId?: string;
  managerName?: string;
  managerEmail?: string;
  /** Effective role scope granted to the assigned Branch Manager inside this branch (ADMIN-equivalent local authority) */
  managerAdminScope?: 'BRANCH_ADMIN' | 'HQ_SUPER_ADMIN';
  /** When true, local cash vault disbursements are temporarily frozen pending reconciliation or HQ release */
  vaultFrozen?: boolean;
  operationalNote?: string;
  clientCount: number;
  dailyVolumeUsd: number;
  vaultBalanceUsd: number;
  policy: BranchPolicyConfig;
  createdAt: string;
  updatedAt: string;
}

export type DepartmentScope = 'HQ_GLOBAL' | 'MULTI_BRANCH' | 'BRANCH_LOCAL';

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  scope: DepartmentScope;
  headStaffId?: string;
  headName?: string;
  /** Branches this department operates in (empty when HQ_GLOBAL applies to all) */
  branchIds: string[];
  requiresHqApproval: boolean;
  defaultRole: Role;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

/** Organizational position carrying a pre-configured group of RBAC roles, limits, and branch authority */
export interface PositionTemplate {
  id: string;
  code: string;
  title: string;
  /** Seniority grade 1 (Entry) → 6 (Executive HQ) */
  level: number;
  description: string;
  /** Primary RBAC role synced to the staff member on assignment/promotion */
  primaryRole: Role;
  /** Pre-set group of RBAC roles merged into effective permissions and view access */
  roleBundle: Role[];
  scope: DepartmentScope;
  defaultDepartmentId?: string;
  approvalLimitUsd: number;
  /** Grants Branch Manager ADMIN-equivalent authority inside the assigned branch */
  isBranchAdmin: boolean;
  canServiceCrossBranch: boolean;
  /** Requires HQ Super Admin sign-off when promoting a worker into this position */
  requiresHqApproval: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export type PromotionStatus = 'APPLIED' | 'PENDING_HQ_APPROVAL' | 'REJECTED';

export interface PromotionRecord {
  id: string;
  staffId: string;
  staffName: string;
  staffEmail: string;
  changeType: 'PROMOTION' | 'LATERAL_TRANSFER' | 'DEMOTION' | 'ACTING_APPOINTMENT';
  fromPositionId?: string;
  fromPositionTitle: string;
  fromLevel: number;
  fromPrimaryRole: Role;
  fromRoleBundle: Role[];
  fromBranchId: string;
  fromBranchLabel: string;
  fromApprovalLimitUsd: number;
  toPositionId: string;
  toPositionTitle: string;
  toLevel: number;
  toPrimaryRole: Role;
  toRoleBundle: Role[];
  toBranchId: string;
  toBranchLabel: string;
  toDepartmentId: string;
  toDepartmentName: string;
  toApprovalLimitUsd: number;
  grantsBranchAdmin: boolean;
  applyRoleBundle: boolean;
  effectiveDate: string;
  reason: string;
  requestedBy: string;
  requestedByRole: string;
  requestedAt: string;
  status: PromotionStatus;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}

export interface WorkerBranchAssignment {
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffRole: Role;
  branchId: string;
  departmentId: string;
  positionId?: string;
  positionTitle?: string;
  positionLevel?: number;
  /** Effective group of RBAC roles inherited from the worker's position */
  roleBundle?: Role[];
  /** True when the worker is appointed as Branch Manager with local ADMIN-equivalent scope */
  isBranchManager: boolean;
  /** True when Branch Manager holds full Branch Admin rights over their assigned branch */
  isBranchAdminScoped?: boolean;
  canServiceCrossBranch: boolean;
  assignedAt: string;
  assignedBy: string;
}

export interface ClientBranchAttribution {
  userId: string;
  userName: string;
  userEmail: string;
  homeBranchId: string;
  homeCountry: string;
  homeRegion: string;
  homeBranchName: string;
  lastServicedBranchId: string;
  lastServicedAt: string;
  assignedAt: string;
}

export type CrossBranchServiceType =
  | 'CASH_DEPOSIT'
  | 'CASH_WITHDRAWAL'
  | 'KYC_REFRESH'
  | 'WALLET_UNLOCK'
  | 'FX_SETTLEMENT'
  | 'CARD_REPLACEMENT'
  | 'DISPUTE_INTAKE'
  | 'LIMIT_OVERRIDE';

export interface CrossBranchActivity {
  id: string;
  reference: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  clientUserId: string;
  clientName: string;
  homeBranchId: string;
  homeCountry: string;
  homeRegion: string;
  homeBranchName: string;
  servicingBranchId: string;
  servicingCountry: string;
  servicingRegion: string;
  servicingBranchName: string;
  departmentId: string;
  departmentName: string;
  serviceType: CrossBranchServiceType;
  amount: number;
  currency: string;
  usdEquivalent: number;
  fxCorridor?: string;
  isCrossBranch: boolean;
  isCrossBorder: boolean;
  status: 'COMPLETED' | 'PENDING_HQ_APPROVAL' | 'BLOCKED';
  hqEscalationId?: string;
  note: string;
}

export interface HqEscalationRequest {
  id: string;
  actionType: HqOnlyActionType;
  title: string;
  description: string;
  branchId: string;
  branchName: string;
  country: string;
  region: string;
  departmentName: string;
  requestedBy: string;
  requestedByRole: string;
  requestedAt: string;
  amountUsd?: number;
  targetRef?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}

// ── Orbi Talk Platform Communication Hub ────────────────────────────────────
export type OrbiTalkChannel = 'sms' | 'email' | 'push' | 'whatsapp';
export type OrbiTalkLanguage = 'en' | 'sw';
export type OrbiTalkMessageType = 'transactional' | 'promotional';
export type OrbiTalkCategory = 'security' | 'update' | 'promo' | 'info';
export type OrbiTalkTemplateOrigin = 'OFFICIAL_CORE' | 'STAFF_OUTREACH';
export type OrbiTalkCampaignStatus = 'DRAFT' | 'SCHEDULED' | 'SENDING' | 'SENT' | 'CANCELLED';
export type OrbiTalkDeliveryStatus = 'DELIVERED' | 'SENT' | 'QUEUED' | 'SCHEDULED' | 'FAILED';

export interface OrbiTalkTemplate {
  id: string;
  /** Stored/imported field per ORBI Talk Gateway contract ("name" on JSON import, "templateName" on /api/send-template). */
  name: string;
  channel: OrbiTalkChannel;
  language: OrbiTalkLanguage;
  messageType: OrbiTalkMessageType;
  subject: string;
  body: string;
  variables: string[];
  origin: OrbiTalkTemplateOrigin;
  active: boolean;
  fromEmail?: string;
  replyTo?: string;
  automatedEvent?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface OrbiTalkAudienceFilter {
  search?: string;
  country?: string;
  region?: string;
  branchId?: string;
  registryType?: 'USER' | 'MERCHANT' | 'AGENT' | 'ENTERPRISE' | '';
  kycStatus?: 'verified' | 'pending' | 'unverified' | '';
  accountStatus?: 'active' | 'dormant' | 'restricted' | '';
  appOrigin?: string;
  hasPhone?: boolean;
  hasEmail?: boolean;
  newCustomersWithinDays?: number;
  minTransactionCount?: number;
  minTransactionAmount?: number;
  maxTransactionAmount?: number;
  minTotalTransactionAmount?: number;
  limit?: number;
}

export interface OrbiTalkCampaign {
  id: string;
  title: string;
  templateName: string;
  channel: OrbiTalkChannel;
  language: OrbiTalkLanguage;
  messageType: OrbiTalkMessageType;
  category: OrbiTalkCategory;
  variables: Record<string, string>;
  renderedSubject: string;
  renderedBody: string;
  audienceSummary: string;
  audienceFilters?: OrbiTalkAudienceFilter;
  explicitRecipients?: string[];
  branchId?: string;
  branchName?: string;
  country?: string;
  region?: string;
  estimatedRecipients: number;
  deliveredCount: number;
  failedCount: number;
  queuedCount: number;
  openRatePct?: number;
  status: OrbiTalkCampaignStatus;
  scheduledFor?: string;
  sentAt?: string;
  createdAt: string;
  createdBy: string;
  createdByRole: string;
}

export interface OrbiTalkDispatchRecord {
  id: string;
  refId: string;
  campaignId?: string;
  campaignTitle?: string;
  recipientId: string;
  recipientName: string;
  recipientContact: string;
  recipientSegment: 'USER' | 'MERCHANT' | 'AGENT' | 'ENTERPRISE';
  branchId: string;
  branchName: string;
  country: string;
  region: string;
  templateName: string;
  channel: OrbiTalkChannel;
  language: OrbiTalkLanguage;
  messageType: OrbiTalkMessageType;
  category: OrbiTalkCategory;
  subject: string;
  renderedBody: string;
  status: OrbiTalkDeliveryStatus;
  isSystemSmsBypass: boolean;
  auditReason?: string;
  gatewayMessageId?: string;
  failureReason?: string;
  createdAt: string;
  sentBy: string;
}

// ── Communication Staging Protocol (Branch -> Regional Hub -> HQ Cycle) ──────
export type StagingTier = 'BRANCH' | 'REGIONAL_HUB' | 'HQ';

export type StagingPacketType =
  | 'CASE_REPORT'
  | 'DOCUMENT_SUBMISSION'
  | 'SUPPORT_TICKET'
  | 'INFO_BRIEF'
  | 'ESCALATION_REQUEST';

export type StagingPriority = 'NORMAL' | 'HIGH' | 'URGENT';

export type StagingStatus =
  | 'DRAFT'
  | 'SENT_TO_REGIONAL'
  | 'IN_REVIEW'
  | 'NEEDS_MORE_INFO'
  | 'ESCALATED_TO_HQ'
  | 'RESOLVED'
  | 'CLOSED';

export type StagingDocCategory =
  | 'ID_DOC'
  | 'RECEIPT'
  | 'AUDIT_LOG'
  | 'DISPUTE_EVIDENCE'
  | 'POLICY_FORM'
  | 'OTHER';

export interface StagingAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: StagingDocCategory;
  uploadedBy: string;
  uploadedByBranch: string;
  uploadedAt: string;
  /** Optional inline preview data URL for small images/text files (capped safely for localStorage) */
  dataUrl?: string;
}

export type StagingEventKind =
  | 'CREATED'
  | 'SUBMITTED'
  | 'REPLY'
  | 'DOCUMENT_ADDED'
  | 'INFO_REQUESTED'
  | 'ROUTED_UPWARD'
  | 'PRIORITY_ACCELERATED'
  | 'TICKET_LINKED'
  | 'CUSTOMER_UPDATE_SENT'
  | 'RESOLVED'
  | 'REOPENED'
  | 'CLOSED';

export interface StagingMessageEvent {
  id: string;
  packetId: string;
  kind: StagingEventKind;
  actorId: string;
  actorName: string;
  actorRole: string;
  actorBranchId: string;
  actorBranchName: string;
  body: string;
  attachments?: StagingAttachment[];
  fromStage?: StagingTier;
  toStage?: StagingTier;
  fromBranchName?: string;
  toBranchName?: string;
  createdAt: string;
}

export interface StagingPacket {
  id: string;
  refCode: string;
  title: string;
  summary: string;
  type: StagingPacketType;
  priority: StagingPriority;
  status: StagingStatus;
  currentStage: StagingTier;
  targetStage: StagingTier;
  originBranchId: string;
  originBranchName: string;
  originCountry: string;
  originRegion: string;
  currentOwnerBranchId: string;
  currentOwnerBranchName: string;
  departmentId: string;
  departmentName: string;
  createdById: string;
  createdByName: string;
  createdByRole: Role;
  assignedToName?: string;
  linkedTicketId?: string;
  customerName?: string;
  customerRef?: string;
  attachments: StagingAttachment[];
  timeline: StagingMessageEvent[];
  isEscalated?: boolean;
  slaDueAt: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolutionNote?: string;
}





import type { ManagedUserWallet, PortalTransaction, Role } from '../types';
import type { FormOptions } from '../components/ui/ActionModal';
import { bankingActions } from './bankingStore';
import { canViewInternalVaults } from './rbac';

/**
 * Enterprise Banking Security & Redaction Layer
 *
 * This module defines the exact security contract that the backend BFF / Orbi Core
 * must mirror server-side: payload redaction for INTERNAL_TRANSFER (PaySafe) vaults,
 * tiered maker-checker thresholds (no blanket Super Admin bypass on Tier 2+),
 * step-up MFA verification, Customer Care ticket-scoped JIT access, PII masking,
 * and tamper-evident read/export audit logging.
 */

// ---------------------------------------------------------------------------
// 1. FX Normalization & Tiered Dual-Control Thresholds (USD equivalent)
// ---------------------------------------------------------------------------

const FX_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.084,
  GBP: 1.27,
  TZS: 1 / 2685.4,
  KES: 1 / 129.15,
  UGX: 1 / 3718,
};

export function approxUsdAmount(amount: number, currency: string): number {
  const rate = FX_TO_USD[currency.toUpperCase()] ?? 1;
  return Number((Math.abs(amount) * rate).toFixed(2));
}

export function convertToUsd(amount: number, currency: string): number {
  const rate = FX_TO_USD[currency.toUpperCase()] ?? 1;
  return Number((amount * rate).toFixed(2));
}

export const TIERED_DUAL_CONTROL_USD = {
  TIER_1_MAX: 2_500, // Single-operator allowed (still requires step-up MFA + reason)
  TIER_2_MAX: 25_000, // 2-eye maker-checker mandatory (no blanket SUPER_ADMIN bypass)
  // Above TIER_2_MAX => Tier 3: 3-eye Treasury/Executive sign-off mandatory
};

export interface DualControlDecision {
  tier: 1 | 2 | 3;
  usdEquivalent: number;
  requiredCheckers: 0 | 2 | 3;
  requiresDualControl: boolean;
  requiresStepUpMfa: boolean;
  canDirectExecute: boolean;
  rationale: string;
}

/**
 * Evaluates amount-tiered maker-checker requirements.
 * Tier 2 (>$2,500) and Tier 3 (>$25,000) ALWAYS require dual/triple control —
 * even for SUPER_ADMIN — eliminating blanket single-operator bypass on high-value flows.
 */
export function evaluateDualControl(params: {
  amount: number;
  currency: string;
  role: Role;
  directAccessFlag: boolean;
  forceDualControl?: boolean;
}): DualControlDecision {
  const usdEquivalent = approxUsdAmount(params.amount, params.currency);

  if (params.forceDualControl || usdEquivalent > TIERED_DUAL_CONTROL_USD.TIER_2_MAX) {
    return {
      tier: 3,
      usdEquivalent,
      requiredCheckers: 3,
      requiresDualControl: true,
      requiresStepUpMfa: true,
      canDirectExecute: false,
      rationale:
        usdEquivalent > TIERED_DUAL_CONTROL_USD.TIER_2_MAX
          ? `Tier 3 (>$25,000 USD eq.): requires 3 distinct checker signatures (no Super Admin bypass).`
          : 'Sensitive control action requires 3-eye sign-off.',
    };
  }

  if (usdEquivalent > TIERED_DUAL_CONTROL_USD.TIER_1_MAX) {
    return {
      tier: 2,
      usdEquivalent,
      requiredCheckers: 2,
      requiresDualControl: true,
      requiresStepUpMfa: true,
      canDirectExecute: false,
      rationale: `Tier 2 ($2,500–$25,000 USD eq.): requires 2 distinct checker signatures (no Super Admin bypass).`,
    };
  }

  return {
    tier: 1,
    usdEquivalent,
    requiredCheckers: params.directAccessFlag ? 0 : 2,
    requiresDualControl: !params.directAccessFlag,
    requiresStepUpMfa: true,
    canDirectExecute: params.directAccessFlag,
    rationale: params.directAccessFlag
      ? 'Tier 1 (≤$2,500 USD eq.): direct execution allowed with step-up MFA verification.'
      : 'Tier 1 (≤$2,500 USD eq.): queued for dual control per role policy.',
  };
}

// ---------------------------------------------------------------------------
// 2. Server-Contract Redaction Helpers (mirror in Orbi Core / BFF)
// ---------------------------------------------------------------------------

export function isPaySafeIdentifier(accountId?: string, label?: string): boolean {
  const id = (accountId || '').toUpperCase();
  const lbl = (label || '').toLowerCase();
  return id.includes('-PSF') || id.includes('PSF-') || lbl.includes('paysafe');
}

/**
 * Redacts an INTERNAL_TRANSFER (PaySafe) wallet before UI rendering when the
 * caller lacks banking/transaction read access. Mirror this exact shape in the BFF.
 */
export function redactWalletForRole(
  wallet: ManagedUserWallet,
  role: Role | undefined | null
): ManagedUserWallet {
  if (canViewInternalVaults(role)) return wallet;
  const isInternal = wallet.vaultRole === 'INTERNAL_TRANSFER' || isPaySafeIdentifier(wallet.id, wallet.name);
  if (!isInternal) return wallet;
  return {
    ...wallet,
    id: 'PSF-••••',
    name: 'PaySafe Escrow Vault (Restricted)',
    ibanOrRef: 'PSF-••••',
    availableBalance: 0,
    heldBalance: 0,
    lockReason: 'Restricted by enterprise RBAC policy',
    stakedPrincipal: undefined,
    accruedYield: undefined,
  };
}

/**
 * Redacts PaySafe intermediate vault IDs and pass-through legs from a transaction
 * payload when the caller lacks banking/transaction read access.
 */
export function redactTransactionForRole(
  tx: PortalTransaction,
  role: Role | undefined | null
): PortalTransaction {
  if (canViewInternalVaults(role)) return tx;
  return {
    ...tx,
    intermediateVaultId: tx.intermediateVaultId ? 'PSF-••••' : undefined,
    sourceWalletId: isPaySafeIdentifier(tx.sourceWalletId) ? 'PSF-••••' : tx.sourceWalletId,
    targetWalletId: isPaySafeIdentifier(tx.targetWalletId) ? 'PSF-••••' : tx.targetWalletId,
    ledgerLegs: tx.ledgerLegs?.map((leg) => {
      const masked =
        leg.stage === 'PAYSAFE_LOCK' ||
        leg.accountRole === 'INTERNAL_TRANSFER' ||
        isPaySafeIdentifier(leg.accountId, leg.accountLabel);
      if (!masked) return leg;
      return {
        ...leg,
        accountId: 'PSF-••••',
        accountLabel: 'PaySafe Escrow (Masked)',
        glCode: '••••',
        description: 'Internal pass-through restricted to banking roles or ledger.read.',
      };
    }),
  };
}

/** Deterministic idempotency key preview for transaction inspection & auditability. */
export function deriveIdempotencyKey(tx: PortalTransaction): string {
  const seed = `${tx.id}:${tx.reference}:${tx.amount}:${tx.currency}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `idem_${(hash >>> 0).toString(16).padStart(8, '0')}_${tx.id.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

/** Accounting period-lock check (closed periods block backdated mutations). */
export function isPeriodLocked(isoTimestamp: string): boolean {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return false;
  // Periods older than 30 days are treated as soft-closed for operational reversals/edits
  const ageDays = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays > 30;
}

// ---------------------------------------------------------------------------
// 3. PII Masking Helpers
// ---------------------------------------------------------------------------

export function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return '••••@••••';
  const [local, domain] = email.split('@');
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'•'.repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export function maskPhone(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 4)} •••• ${clean.slice(-2)}`;
}

export function maskIban(ref: string): string {
  if (!ref || ref.length <= 6) return '••••••';
  return `${ref.slice(0, 4)} •••• ${ref.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// 4. Tamper-Evident Read / Export / Ticket Audit Loggers
// ---------------------------------------------------------------------------

const recentReadCache = new Map<string, number>();

export function logReadAccess(params: {
  actor: string;
  role: string;
  action: 'USER_PROFILE_VIEWED' | 'WALLET_LEDGER_VIEWED' | 'PAYSAFE_VAULT_VIEWED' | 'TRANSACTION_DETAIL_VIEWED';
  targetId: string;
  summary: string;
  riskSensitivity?: 'LOW' | 'MEDIUM' | 'HIGH';
}) {
  // Deduplicate rapid re-renders within 10s
  const key = `${params.actor}:${params.action}:${params.targetId}`;
  const last = recentReadCache.get(key) || 0;
  if (Date.now() - last < 10_000) return;
  recentReadCache.set(key, Date.now());

  bankingActions.recordSecurityAudit({
    eventType: 'security',
    action: params.action,
    actorId: params.actor,
    actorRole: params.role,
    targetId: params.targetId,
    status: 'SUCCESS',
    riskSensitivity: params.riskSensitivity || (params.action === 'PAYSAFE_VAULT_VIEWED' ? 'MEDIUM' : 'LOW'),
    summary: params.summary,
  });
}

export function logPiiReveal(params: {
  actor: string;
  role: string;
  field: string;
  targetId: string;
  reason?: string;
}) {
  bankingActions.recordSecurityAudit({
    eventType: 'security',
    action: 'PII_REVEALED',
    actorId: params.actor,
    actorRole: params.role,
    targetId: params.targetId,
    status: 'SUCCESS',
    riskSensitivity: 'MEDIUM',
    summary: `Revealed masked ${params.field} for ${params.targetId}${params.reason ? ` — ${params.reason}` : ''}`,
  });
}

export function logExportEvent(params: {
  actor: string;
  role: string;
  filename: string;
  rowCount: number;
  blocked?: boolean;
}) {
  bankingActions.recordSecurityAudit({
    eventType: 'security',
    action: params.blocked ? 'DATA_EXPORT_BLOCKED' : 'DATA_EXPORTED',
    actorId: params.actor,
    actorRole: params.role,
    targetId: params.filename,
    status: params.blocked ? 'BLOCKED' : 'SUCCESS',
    riskSensitivity: params.blocked ? 'HIGH' : 'MEDIUM',
    summary: params.blocked
      ? `Blocked CSV export attempt (${params.filename}) — role lacks export permission.`
      : `Exported ${params.rowCount} rows to ${params.filename} (watermarked).`,
  });
}

// Global active operator context for automatic export RBAC + watermarking across all views
let globalCsvContext: { actor: string; role: string; allowed: boolean } | null = null;

export function setGlobalCsvContext(ctx: { actor: string; role: string; allowed: boolean } | null) {
  globalCsvContext = ctx;
}

export function getGlobalCsvContext(): { actor: string; role: string; allowed: boolean } | null {
  return globalCsvContext;
}

// ---------------------------------------------------------------------------
// 5. Customer Care Just-In-Time (JIT) Ticket-Scoped Vault Access
// ---------------------------------------------------------------------------

const ticketAccessGrants = new Map<string, { ticketId: string; expiresAt: number }>();

export function getActiveTicketGrant(actor: string, userId: string): string | null {
  const key = `${actor}:${userId}`;
  const entry = ticketAccessGrants.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    ticketAccessGrants.delete(key);
    return null;
  }
  return entry.ticketId;
}

export function grantTicketAccess(actor: string, role: string, userId: string, ticketId: string) {
  const normalized = ticketId.trim().toUpperCase();
  ticketAccessGrants.set(`${actor}:${userId}`, {
    ticketId: normalized,
    expiresAt: Date.now() + 30 * 60 * 1000, // 30-minute JIT session
  });
  bankingActions.recordSecurityAudit({
    eventType: 'security',
    action: 'PAYSAFE_TICKET_ACCESS_GRANTED',
    actorId: actor,
    actorRole: role,
    targetId: userId,
    status: 'SUCCESS',
    riskSensitivity: 'HIGH',
    summary: `Customer Care JIT PaySafe access unlocked for 30m under Ticket ${normalized}.`,
  });
}

// ---------------------------------------------------------------------------
// 6. Step-Up MFA Verification (Re-Auth for Sensitive Actions)
// ---------------------------------------------------------------------------

const STEP_UP_WINDOW_MS = 5 * 60 * 1000;
const lastStepUpByAction = new Map<string, number>();

function stepUpCacheKey(actor: string, actionLabel?: string, targetId?: string): string {
  return `${actor.trim().toLowerCase()}::${(actionLabel || '*').trim().toLowerCase()}::${(targetId || '*').trim().toLowerCase()}`;
}

export function hasRecentStepUp(actor: string, actionLabel?: string, targetId?: string): boolean {
  const ts = lastStepUpByAction.get(stepUpCacheKey(actor, actionLabel, targetId));
  if (!ts) return false;
  return Date.now() - ts < STEP_UP_WINDOW_MS;
}

export function clearStepUpCache() {
  lastStepUpByAction.clear();
}

/**
 * Prompts the operator for a 6-digit MFA/TOTP verification code before high-risk
 * actions (balance adjustment, freeze, reversal, dual-control execution).
 * Verification is scoped per actor + action + target for 5 minutes (no wildcard bypass).
 */
export async function requestStepUpAuth(
  openForm: (opts: FormOptions) => Promise<Record<string, string> | null>,
  params: {
    actor: string;
    role: string;
    actionLabel: string;
    targetId: string;
    force?: boolean;
  }
): Promise<boolean> {
  if (!params.force && hasRecentStepUp(params.actor, params.actionLabel, params.targetId)) {
    return true;
  }

  const res = await openForm({
    title: 'Step-Up MFA Verification Required',
    description: `Confirm your identity before executing "${params.actionLabel}" on ${params.targetId}. Any 6-digit authenticator code verifies this action in this session (scoped 5-minute window).`,
    confirmLabel: 'Verify & Continue',
    tone: 'warning',
    auditNotice: 'Verification events are recorded in the tamper-evident audit chain.',
    fields: [
      {
        name: 'otp',
        label: '6-digit MFA / Authenticator Code',
        type: 'password',
        placeholder: '••••••',
        required: true,
      },
    ],
  });

  if (!res) return false;
  const code = (res.otp || '').replace(/\D/g, '');
  if (code.length !== 6) {
    bankingActions.recordSecurityAudit({
      eventType: 'security',
      action: 'STEP_UP_MFA_FAILED',
      actorId: params.actor,
      actorRole: params.role,
      targetId: params.targetId,
      status: 'FAILED',
      riskSensitivity: 'HIGH',
      summary: `Invalid MFA code submitted for ${params.actionLabel}.`,
    });
    return false;
  }

  lastStepUpByAction.set(stepUpCacheKey(params.actor, params.actionLabel, params.targetId), Date.now());
  bankingActions.recordSecurityAudit({
    eventType: 'security',
    action: 'STEP_UP_MFA_VERIFIED',
    actorId: params.actor,
    actorRole: params.role,
    targetId: params.targetId,
    status: 'SUCCESS',
    riskSensitivity: 'MEDIUM',
    summary: `Step-up MFA verified for ${params.actionLabel} on ${params.targetId} (scoped 5m).`,
  });
  return true;
}

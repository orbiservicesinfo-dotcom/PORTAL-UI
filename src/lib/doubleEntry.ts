import type {
  ActorActivityEntry,
  CommissionEntry,
  LedgerAccountRef,
  ManagedUserProfile,
  ManagedUserWallet,
  MerchantSettlement,
  MovementFamily,
  OperationalAccount,
  OperationalAccountMovement,
  PortalTransaction,
  TransactionLedgerLeg,
  WalletVaultRole,
} from '../types';

export interface WalletRoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  sourceTable: 'platform_vaults' | 'wallets';
  tier: 'sovereign' | 'linked';
  badgeClass: string;
  accentBarClass: string;
}

export const WALLET_ROLE_META: Record<WalletVaultRole, WalletRoleMeta> = {
  OPERATING: {
    label: 'Operating Wallet (Orbi)',
    shortLabel: 'Operating',
    description: 'Primary spendable sovereign vault in platform_vaults',
    sourceTable: 'platform_vaults',
    tier: 'sovereign',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    accentBarClass: 'bg-emerald-500',
  },
  INTERNAL_TRANSFER: {
    label: 'PaySafe Escrow Vault',
    shortLabel: 'PaySafe Vault',
    description: 'Sovereign INTERNAL_TRANSFER escrow vault (masked from end user, visible to Admin)',
    sourceTable: 'platform_vaults',
    tier: 'sovereign',
    badgeClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    accentBarClass: 'bg-indigo-500',
  },
  STAKING_VAULT: {
    label: 'Staking / Yield Vault',
    shortLabel: 'Staking Vault',
    description: 'Locked yield-bearing vault stacking principal & rewards via Operating Wallet shifts',
    sourceTable: 'wallets',
    tier: 'linked',
    badgeClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
    accentBarClass: 'bg-violet-500',
  },
  SAVINGS_VAULT: {
    label: 'Savings Goal Vault',
    shortLabel: 'Savings Vault',
    description: 'Target-locked reserve sub-wallet shifting through Operating Wallet',
    sourceTable: 'wallets',
    tier: 'linked',
    badgeClass: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
    accentBarClass: 'bg-sky-500',
  },
  SHARED_POT: {
    label: 'Fungu (Shared Pot)',
    shortLabel: 'Fungu Pot',
    description: 'Group savings pot (SS_SHARED_POT_CONTRIBUTION / WITHDRAWAL)',
    sourceTable: 'wallets',
    tier: 'linked',
    badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
    accentBarClass: 'bg-teal-500',
  },
  SHARED_BUDGET: {
    label: 'Mezani (Shared Budget)',
    shortLabel: 'Mezani Budget',
    description: 'Collaborative budget envelope (SS_SHARED_BUDGET_MOVEMENT)',
    sourceTable: 'wallets',
    tier: 'linked',
    badgeClass: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300 border-cyan-500/25',
    accentBarClass: 'bg-cyan-500',
  },
  LINKED: {
    label: 'Linked Multi-Currency Wallet',
    shortLabel: 'Linked Wallet',
    description: 'Secondary currency or linked external account in wallets table',
    sourceTable: 'wallets',
    tier: 'linked',
    badgeClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
    accentBarClass: 'bg-slate-500',
  },
};

export function inferWalletRole(wallet: Partial<ManagedUserWallet>): WalletVaultRole {
  if (wallet.vaultRole) return wallet.vaultRole;
  const id = (wallet.id || '').toUpperCase();
  const name = (wallet.name || '').toUpperCase();
  if (id.includes('PSF') || id.includes('PAYSAFE') || name.includes('PAYSAFE')) return 'INTERNAL_TRANSFER';
  if (id.includes('STK') || name.includes('STAK')) return 'STAKING_VAULT';
  if (id.includes('SVG') || id.includes('GOAL') || name.includes('SAVING') || name.includes('GOAL')) return 'SAVINGS_VAULT';
  if (id.includes('POT') || id.includes('FNG') || name.includes('FUNGU')) return 'SHARED_POT';
  if (id.includes('BDG') || id.includes('MZN') || name.includes('MEZANI')) return 'SHARED_BUDGET';
  if (wallet.isPrimary || id.includes('OPR')) return 'OPERATING';
  return 'LINKED';
}

export function getWalletDisplayName(wallet: ManagedUserWallet): string {
  if (wallet.name) return wallet.name;
  const role = inferWalletRole(wallet);
  if (role === 'OPERATING') return `Orbi Operating (${wallet.currency})`;
  if (role === 'INTERNAL_TRANSFER') return `PaySafe Escrow (${wallet.currency})`;
  if (role === 'STAKING_VAULT') return `Staking Vault (${wallet.currency})`;
  if (role === 'SAVINGS_VAULT') return `Savings Goal (${wallet.currency})`;
  if (role === 'SHARED_POT') return `Fungu Shared Pot (${wallet.currency})`;
  if (role === 'SHARED_BUDGET') return `Mezani Budget (${wallet.currency})`;
  return `${wallet.currency} Wallet`;
}

export function isSovereignVault(wallet: Partial<ManagedUserWallet>): boolean {
  const role = inferWalletRole(wallet);
  return wallet.sourceTable === 'platform_vaults' || role === 'OPERATING' || role === 'INTERNAL_TRANSFER';
}

/**
 * Ensures every managed user profile exposes the Orbi Core sovereign vault topology:
 * - OPERATING wallet ("Orbi") in platform_vaults
 * - INTERNAL_TRANSFER escrow vault ("PaySafe") in platform_vaults (masked from end-user apps)
 * - Optional sub-wallets / staking vaults / Fungu pots in wallets table
 */
export function ensureUserVaultTopology(user: ManagedUserProfile): ManagedUserProfile {
  const existing = Array.isArray(user.wallets) ? [...user.wallets] : [];
  const shortId = user.id.replace('USR-', '');
  const primaryCcy = existing[0]?.currency || 'USD';

  // Tag primary currency wallet as OPERATING if none tagged yet
  const hasOperating = existing.some((w) => w.vaultRole === 'OPERATING');
  let hydrated: ManagedUserWallet[] = existing.map((w, idx) => {
    const inferredRole: WalletVaultRole =
      !hasOperating && idx === 0 ? 'OPERATING' : inferWalletRole(w);
    const meta = WALLET_ROLE_META[inferredRole];
    return {
      ...w,
      vaultRole: inferredRole,
      name: w.name || (inferredRole === 'OPERATING' ? `Orbi Operating (${w.currency})` : `${w.currency} Linked Wallet`),
      sourceTable: w.sourceTable || meta.sourceTable,
      managementTier: w.managementTier || meta.tier,
      isPrimary: w.isPrimary ?? inferredRole === 'OPERATING',
      isMaskedFromUser: w.isMaskedFromUser ?? inferredRole === 'INTERNAL_TRANSFER',
    };
  });

  // Always guarantee sovereign PaySafe INTERNAL_TRANSFER vault exists (mirrors ProvisioningService.ts)
  const hasPaySafe = hydrated.some((w) => w.vaultRole === 'INTERNAL_TRANSFER');
  if (!hasPaySafe) {
    const primaryWallet = hydrated.find((w) => w.vaultRole === 'OPERATING') || hydrated[0];
    const escrowBalance =
      primaryWallet && primaryWallet.heldBalance > 0
        ? Math.min(primaryWallet.heldBalance, Math.round(primaryWallet.heldBalance * 0.65 * 100) / 100)
        : 0;
    hydrated.push({
      id: `VLT-${shortId}-PSF`,
      name: `PaySafe Escrow Vault`,
      currency: primaryCcy,
      availableBalance: escrowBalance,
      heldBalance: escrowBalance > 0 ? escrowBalance : 0,
      status: user.status === 'SUSPENDED' ? 'FROZEN' : 'ACTIVE',
      ibanOrRef: `ESC-OBI-${shortId}`,
      vaultRole: 'INTERNAL_TRANSFER',
      sourceTable: 'platform_vaults',
      managementTier: 'sovereign',
      isPrimary: false,
      isMaskedFromUser: true,
      isLocked: escrowBalance > 0,
      lockReason: escrowBalance > 0 ? 'Active PaySafe internal transfer / escrow hold' : undefined,
    });
  }

  // Ensure a Staking / Reserve vault is visible on active business/enterprise/consumer/agent accounts for stacking traceability
  const hasStakingOrSavings = hydrated.some(
    (w) => w.vaultRole === 'STAKING_VAULT' || w.vaultRole === 'SAVINGS_VAULT'
  );
  if (!hasStakingOrSavings && user.status !== 'SUSPENDED') {
    const seedPrincipal =
      user.tier === 'ENTERPRISE'
        ? 45000
        : user.tier === 'BUSINESS'
          ? 18500
          : user.tier === 'AGENT'
            ? 8200
            : 1500;
    const accrued = Math.round(seedPrincipal * 0.048 * 0.25 * 100) / 100;
    hydrated.push({
      id: `VLT-${shortId}-STK`,
      name: user.tier === 'ENTERPRISE' ? 'Treasury Yield Staking Vault' : 'ORBI Yield Staking Vault',
      currency: primaryCcy,
      availableBalance: accrued,
      heldBalance: seedPrincipal,
      status: 'ACTIVE',
      ibanOrRef: `STK-OBI-${shortId}`,
      vaultRole: 'STAKING_VAULT',
      sourceTable: 'wallets',
      managementTier: 'linked',
      isPrimary: false,
      isMaskedFromUser: false,
      isLocked: true,
      lockReason: '90-day staking lock · Principal accrues yield into Operating Wallet',
      apyPct: user.tier === 'ENTERPRISE' ? 6.4 : user.tier === 'BUSINESS' ? 5.6 : 4.8,
      stakedPrincipal: seedPrincipal,
      accruedYield: accrued,
    });
  }

  return { ...user, wallets: hydrated };
}

/**
 * Resolves any wallet ID, platform vault ID, system account, or external rail ID
 * into a structured double-entry GL account reference.
 */
export function resolveLedgerAccount(
  accountId: string,
  context?: {
    rail?: string;
    userWallets?: ManagedUserWallet[];
    userId?: string;
  }
): LedgerAccountRef {
  const id = (accountId || '').trim();
  const upper = id.toUpperCase();
  const rail = context?.rail || 'Internal Ledger';

  // First check exact match in the user's known wallets/vaults
  const matchedWallet = context?.userWallets?.find((w) => w.id === id);
  if (matchedWallet) {
    const role = inferWalletRole(matchedWallet);
    const meta = WALLET_ROLE_META[role];
    return {
      accountId: id,
      label: getWalletDisplayName(matchedWallet),
      role,
      sourceTable: matchedWallet.sourceTable || meta.sourceTable,
      glCode:
        role === 'INTERNAL_TRANSFER'
          ? '2030'
          : role === 'STAKING_VAULT'
            ? '2015'
            : role === 'SAVINGS_VAULT' || role === 'SHARED_POT' || role === 'SHARED_BUDGET'
              ? '2012'
              : '2010',
      glName:
        role === 'INTERNAL_TRANSFER'
          ? 'PaySafe Escrow & Internal Transfer Liability'
          : role === 'STAKING_VAULT'
            ? 'Staking & Locked Yield Vault Liabilities'
            : role === 'SAVINGS_VAULT'
              ? 'Savings Goal Reserve Liabilities'
              : role === 'SHARED_POT'
                ? 'Fungu Shared Pot Liabilities'
                : role === 'SHARED_BUDGET'
                  ? 'Mezani Shared Budget Liabilities'
                  : 'Customer Operating Wallet Liability',
      category: meta.shortLabel,
    };
  }

  // Pattern match sovereign vaults
  if (upper.includes('-PSF') || upper.includes('PAYSAFE') || upper.includes('ESCROW-LOCK')) {
    return {
      accountId: id,
      label: 'PaySafe Escrow Vault',
      role: 'INTERNAL_TRANSFER',
      sourceTable: 'platform_vaults',
      glCode: '2030',
      glName: 'PaySafe Escrow & Internal Transfer Liability',
      category: 'PaySafe Vault',
    };
  }
  if (upper.includes('-STK') || upper.includes('STAK')) {
    return {
      accountId: id,
      label: 'ORBI Yield Staking Vault',
      role: 'STAKING_VAULT',
      sourceTable: 'wallets',
      glCode: '2015',
      glName: 'Staking & Locked Yield Vault Liabilities',
      category: 'Staking Vault',
    };
  }
  if (upper.includes('-SVG') || upper.includes('GOAL')) {
    return {
      accountId: id,
      label: 'Savings Goal Vault',
      role: 'SAVINGS_VAULT',
      sourceTable: 'wallets',
      glCode: '2012',
      glName: 'Savings Goal Reserve Liabilities',
      category: 'Savings Vault',
    };
  }
  if (upper.includes('-POT') || upper.includes('FUNGU') || upper.includes('-FNG')) {
    return {
      accountId: id,
      label: 'Fungu Shared Pot',
      role: 'SHARED_POT',
      sourceTable: 'wallets',
      glCode: '2012',
      glName: 'Fungu Shared Pot Liabilities',
      category: 'Fungu Pot',
    };
  }
  if (upper.includes('-BDG') || upper.includes('MEZANI') || upper.includes('-MZN')) {
    return {
      accountId: id,
      label: 'Mezani Shared Budget',
      role: 'SHARED_BUDGET',
      sourceTable: 'wallets',
      glCode: '2012',
      glName: 'Mezani Shared Budget Liabilities',
      category: 'Mezani Budget',
    };
  }

  // System / Platform settlement accounts
  if (upper.startsWith('SYS-TREASURY')) {
    return {
      accountId: id,
      label: 'ORBI Treasury Control Pool',
      role: 'PLATFORM_TREASURY',
      sourceTable: 'system',
      glCode: '1010',
      glName: 'Safeguarding Cash & Treasury Nostro',
      category: 'Treasury Pool',
    };
  }
  if (upper.startsWith('SYS-REVENUE') || upper.includes('SERVICE_REVENUE')) {
    return {
      accountId: id,
      label: rail === 'FX Engine' ? 'Platform FX Spread Revenue' : 'Platform Fee Revenue',
      role: 'SERVICE_REVENUE',
      sourceTable: 'system',
      glCode: rail === 'FX Engine' ? '4020' : '4010',
      glName: rail === 'FX Engine' ? 'FX Spread & Conversion Margin' : 'Payment Rail & Transfer Fee Revenue',
      category: 'Service Revenue',
    };
  }
  if (upper.startsWith('SYS-YIELD') || upper.includes('STAKING_POOL')) {
    return {
      accountId: id,
      label: 'Treasury Staking Yield Pool',
      role: 'STAKING_POOL',
      sourceTable: 'system',
      glCode: '1045',
      glName: 'Institutional Yield & Staking Custody',
      category: 'Staking Pool',
    };
  }
  if (upper.startsWith('SYS-FX')) {
    return {
      accountId: id,
      label: 'FX Clearing Settlement Account',
      role: 'FX_CLEARING',
      sourceTable: 'system',
      glCode: '1040',
      glName: 'FX Liquidity Nostro Accounts',
      category: 'FX Clearing',
    };
  }
  if (upper.startsWith('SYS-HOLD')) {
    return {
      accountId: id,
      label: 'Ring-Fenced Hold Reserve',
      role: 'HOLD_RESERVE',
      sourceTable: 'system',
      glCode: '2030',
      glName: 'Escrow & Safeguarding Holds',
      category: 'Hold Reserve',
    };
  }
  if (upper.startsWith('SYS-TAX')) {
    return {
      accountId: id,
      label: 'Statutory Tax & Levy Payable',
      role: 'TAX_CLEARING',
      sourceTable: 'system',
      glCode: '2050',
      glName: 'Government Tax & Duty Payables',
      category: 'Tax Clearing',
    };
  }

  // External clearing rails
  if (upper.startsWith('EXT-FEDNOW')) {
    return {
      accountId: id,
      label: 'FedNow Instant Clearing',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1010',
      glName: 'Safeguarding Cash — FedNow / Treasury',
      category: 'FedNow Rail',
    };
  }
  if (upper.startsWith('EXT-SEPA')) {
    return {
      accountId: id,
      label: 'SEPA RT1 Instant Clearing',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1020',
      glName: 'Safeguarding Cash — SEPA RT1 Clearing',
      category: 'SEPA Rail',
    };
  }
  if (upper.startsWith('EXT-TIPS')) {
    return {
      accountId: id,
      label: 'TIPS / NMB Clearing Bridge',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1040',
      glName: 'FX Liquidity Nostro / TIPS',
      category: 'TIPS Rail',
    };
  }
  if (upper.startsWith('EXT-MPESA')) {
    return {
      accountId: id,
      label: 'M-Pesa Mobile Money Float',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1028',
      glName: 'Mobile Money Clearing Float',
      category: 'M-Pesa Rail',
    };
  }
  if (upper.startsWith('EXT-CARD')) {
    return {
      accountId: id,
      label: 'Card Acquiring Gateway (Paysafe)',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1030',
      glName: 'Paysafe / Acquirer Settlement Float',
      category: 'Card Gateway',
    };
  }
  if (upper.startsWith('EXT-ACH')) {
    return {
      accountId: id,
      label: 'ACH Batch Settlement',
      role: 'EXTERNAL_RAIL',
      sourceTable: 'external',
      glCode: '1018',
      glName: 'ACH Clearing Receivable',
      category: 'ACH Rail',
    };
  }

  // Standard user operating / currency wallets
  if (upper.startsWith('WLT-') || upper.startsWith('VLT-')) {
    const isPeer = Boolean(context?.userId && !id.includes(context.userId.replace('USR-', '')));
    return {
      accountId: id,
      label: isPeer ? `Recipient Operating (${id})` : `Orbi Operating (${id})`,
      role: 'OPERATING',
      sourceTable: 'platform_vaults',
      glCode: '2010',
      glName: 'Customer Operating Wallet Liability',
      category: isPeer ? 'Peer Operating' : 'Operating Wallet',
    };
  }

  return {
    accountId: id,
    label: `${rail} Counterparty`,
    role: 'EXTERNAL_RAIL',
    sourceTable: 'external',
    glCode: '1015',
    glName: 'External Clearing Suspense',
    category: rail,
  };
}

export interface MovementClassification {
  movementFamily: MovementFamily;
  movementCode: string;
  movementGroup: string;
}

export function classifyTransactionMovement(tx: PortalTransaction): MovementClassification {
  if (tx.movementFamily && tx.movementCode && tx.movementGroup) {
    return {
      movementFamily: tx.movementFamily,
      movementCode: tx.movementCode,
      movementGroup: tx.movementGroup,
    };
  }
  const src = tx.sourceWalletId.toUpperCase();
  const dst = tx.targetWalletId.toUpperCase();

  if (tx.type === 'staking' || src.includes('-STK') || dst.includes('-STK')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: dst.includes('-STK') ? 'SS_STAKING_LOCK' : 'SS_STAKING_RELEASE',
      movementGroup: 'Staking & yield vault movement',
    };
  }
  if (tx.type === 'vault_shift' || src.includes('-SVG') || dst.includes('-SVG')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: 'SS_VAULT_SHIFT',
      movementGroup: 'Internal vault-to-operating shift',
    };
  }
  if (src.includes('-POT') || dst.includes('-POT') || src.includes('FUNGU') || dst.includes('FUNGU')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: dst.includes('-POT') || dst.includes('FUNGU') ? 'SS_SHARED_POT_CONTRIBUTION' : 'SS_SHARED_POT_WITHDRAWAL',
      movementGroup: 'Fungu shared pot movement',
    };
  }
  if (src.includes('-BDG') || dst.includes('-BDG') || src.includes('MEZANI') || dst.includes('MEZANI')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: 'SS_SHARED_BUDGET_MOVEMENT',
      movementGroup: 'Mezani shared budget movement',
    };
  }
  if (src.includes('SYS-HOLD') || dst.includes('SYS-HOLD') || src.includes('-PSF') || dst.includes('-PSF')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: tx.status === 'refunded' || tx.status === 'reversed' ? 'SS_PAYSAFE_REFUND' : dst.includes('-PSF') || dst.includes('SYS-HOLD') ? 'SS_PAYSAFE_ESCROW' : 'SS_PAYSAFE_RELEASE',
      movementGroup: 'PaySafe escrow movement',
    };
  }
  if (src.startsWith('WLT-') && dst.startsWith('WLT-')) {
    const srcOwner = src.split('-')[1];
    const dstOwner = dst.split('-')[1];
    if (srcOwner && dstOwner && srcOwner !== dstOwner) {
      return {
        movementFamily: 'INTERNAL_P2P',
        movementCode: 'P2P_TRANSFER',
        movementGroup: 'Internal P2P movement',
      };
    }
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: tx.type === 'fx' ? 'SS_FX_CONVERSION' : 'SS_INTERNAL_REALLOCATION',
      movementGroup: 'Internal self-service movement',
    };
  }
  if (tx.type === 'fee' || dst.startsWith('SYS-REVENUE')) {
    return {
      movementFamily: 'INTERNAL_SS',
      movementCode: 'SS_FEE_SETTLEMENT',
      movementGroup: 'Platform fee capture',
    };
  }
  if (src.startsWith('EXT-') || src.startsWith('SYS-TREASURY')) {
    return {
      movementFamily: 'EXTERNAL',
      movementCode: 'EXTERNAL_DEPOSIT',
      movementGroup: 'External money movement',
    };
  }
  return {
    movementFamily: 'EXTERNAL',
    movementCode: 'EXTERNAL_WITHDRAWAL',
    movementGroup: 'External money movement',
  };
}

/**
 * Generates mathematically balanced double-entry ledger legs (sum(debit) === sum(credit))
 * mirroring Orbi Core's `backend/ledger/transactionEngine.ts`.
 * Stacked transactions expose every intermediate stage:
 *   Sub-wallet/Vault Shift -> Operating Wallet -> PaySafe Escrow Lock -> FX Clearing -> Fee / Settlement.
 */
export function buildDoubleEntryLegs(
  tx: PortalTransaction,
  userWallets?: ManagedUserWallet[]
): TransactionLedgerLeg[] {
  if (tx.ledgerLegs && tx.ledgerLegs.length >= 2) {
    return tx.ledgerLegs;
  }

  const r = (n: number) => Math.round(n * 100) / 100;
  const amount = r(tx.amount);
  const fee = r(tx.fee || 0);
  const ccy = tx.currency;
  const legs: TransactionLedgerLeg[] = [];
  let seq = 1;

  const pushLeg = (
    stage: TransactionLedgerLeg['stage'],
    side: 'DEBIT' | 'CREDIT',
    ref: LedgerAccountRef,
    val: number,
    description: string,
    currency = ccy
  ) => {
    const clean = r(val);
    if (clean <= 0) return;
    legs.push({
      id: `${tx.id}-L${seq}`,
      seq,
      stage,
      side,
      accountId: ref.accountId,
      accountLabel: ref.label,
      accountRole: ref.role,
      sourceTable: ref.sourceTable,
      glCode: ref.glCode,
      glName: ref.glName,
      debit: side === 'DEBIT' ? clean : 0,
      credit: side === 'CREDIT' ? clean : 0,
      currency,
      description,
    });
    seq += 1;
  };

  const ctx = { rail: tx.rail, userWallets, userId: tx.userId };
  const srcRef = resolveLedgerAccount(tx.sourceWalletId, ctx);
  const dstRef = resolveLedgerAccount(tx.targetWalletId, ctx);
  const feeRef = resolveLedgerAccount('SYS-REVENUE-4010', { rail: tx.rail });
  const shortId = tx.userId.replace('USR-', '');
  const operatingId =
    userWallets?.find((w) => w.vaultRole === 'OPERATING' && w.currency === ccy)?.id ||
    userWallets?.find((w) => w.vaultRole === 'OPERATING')?.id ||
    `WLT-${shortId}-${ccy}`;
  const paySafeId =
    tx.intermediateVaultId ||
    userWallets?.find((w) => w.vaultRole === 'INTERNAL_TRANSFER')?.id ||
    `VLT-${shortId}-PSF`;

  const opRef = resolveLedgerAccount(operatingId, ctx);
  const psfRef = resolveLedgerAccount(paySafeId, ctx);
  const fxRef = resolveLedgerAccount('SYS-FX-1040', { rail: 'FX Engine' });

  const isSourceSubVault =
    srcRef.role === 'STAKING_VAULT' ||
    srcRef.role === 'SAVINGS_VAULT' ||
    srcRef.role === 'SHARED_POT' ||
    srcRef.role === 'SHARED_BUDGET';

  const isTargetSubVault =
    dstRef.role === 'STAKING_VAULT' ||
    dstRef.role === 'SAVINGS_VAULT' ||
    dstRef.role === 'SHARED_POT' ||
    dstRef.role === 'SHARED_BUDGET';

  const totalDebit = r(amount + fee);

  // CASE 1: Staking / Yield Vault lock or reward stacking
  if (tx.type === 'staking' || isTargetSubVault || isSourceSubVault) {
    if (isSourceSubVault && !isTargetSubVault && dstRef.accountId !== opRef.accountId) {
      // Stacked shift: Sub-Vault -> Operating Wallet -> PaySafe/Target
      pushLeg('SUB_WALLET_SHIFT', 'DEBIT', srcRef, totalDebit, `Shift out from ${srcRef.label}`);
      pushLeg('SUB_WALLET_SHIFT', 'CREDIT', opRef, totalDebit, `Intermediate Operating Wallet credit`);
      pushLeg('PAYSAFE_LOCK', 'DEBIT', opRef, totalDebit, `Operating debit for PaySafe / outbound settlement`);
      pushLeg('PAYSAFE_LOCK', 'CREDIT', psfRef, amount, `PaySafe escrow lock before final release`);
      pushLeg('SETTLEMENT', 'DEBIT', psfRef, amount, `Release from PaySafe escrow`);
      pushLeg('SETTLEMENT', 'CREDIT', dstRef, amount, `Final credit to ${dstRef.label}`);
      if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Service fee collected (${tx.rail})`);
      return legs;
    }

    if (isTargetSubVault && srcRef.accountId !== opRef.accountId) {
      // Stacked funding into Staking/Vault via Operating Wallet
      pushLeg('SETTLEMENT', 'DEBIT', srcRef, totalDebit, `Source funds debit (${srcRef.label})`);
      pushLeg('SETTLEMENT', 'CREDIT', opRef, totalDebit, `Credit Operating Wallet (intermediate)`);
      pushLeg('STAKING_LOCK', 'DEBIT', opRef, totalDebit, `Lock principal from Operating Wallet`);
      pushLeg('STAKING_LOCK', 'CREDIT', dstRef, amount, `Stack into ${dstRef.label}`);
      if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Vault / staking fee (${tx.rail})`);
      return legs;
    }

    // Direct Operating <-> Staking/Vault
    pushLeg(tx.type === 'staking' ? 'STAKING_LOCK' : 'SUB_WALLET_SHIFT', 'DEBIT', srcRef, totalDebit, `Debit ${srcRef.label}`);
    pushLeg(tx.type === 'staking' ? 'STAKING_LOCK' : 'SUB_WALLET_SHIFT', 'CREDIT', dstRef, amount, `Credit ${dstRef.label}`);
    if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Service fee (${tx.rail})`);
    return legs;
  }

  // CASE 2: Hold / PaySafe escrow move
  if (srcRef.accountId === 'SYS-HOLD-2030' || dstRef.accountId === 'SYS-HOLD-2030') {
    pushLeg('HOLD_ESCROW', 'DEBIT', srcRef, amount, tx.holdReason || `Escrow hold debit (${srcRef.label})`);
    pushLeg('HOLD_ESCROW', 'CREDIT', dstRef, amount, tx.holdReason || `Escrow hold credit (${dstRef.label})`);
    return legs;
  }

  // CASE 3: FX Conversion (stacked via FX Clearing + Spread/Fee)
  if (tx.type === 'fx' || tx.rail === 'FX Engine') {
    pushLeg('FX_CLEARING', 'DEBIT', srcRef, totalDebit, `FX source debit (${ccy})`);
    pushLeg('FX_CLEARING', 'CREDIT', fxRef, amount, `FX clearing pool leg (${ccy}${tx.targetCurrency ? ` → ${tx.targetCurrency}` : ''})`);
    if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `FX spread / service fee`);
    pushLeg('SETTLEMENT', 'DEBIT', fxRef, amount, `FX clearing release`);
    pushLeg('SETTLEMENT', 'CREDIT', dstRef, amount, `Converted leg to ${dstRef.label}`);
    return legs;
  }

  // CASE 4: Internal / P2P Transfer routed through PaySafe (INTERNAL_TRANSFER) vault — exact Orbi Core flow
  if (tx.type === 'transfer' && (tx.rail === 'Internal Ledger' || srcRef.sourceTable === 'platform_vaults' && dstRef.sourceTable === 'platform_vaults')) {
    if (srcRef.accountId !== psfRef.accountId && dstRef.accountId !== psfRef.accountId) {
      pushLeg('PAYSAFE_LOCK', 'DEBIT', srcRef, totalDebit, `PaySafe transfer lock from ${srcRef.label}`);
      pushLeg('PAYSAFE_LOCK', 'CREDIT', psfRef, amount, `Escrow held in PaySafe (${psfRef.accountId})`);
      if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Transfer fee collected`);
      pushLeg('SETTLEMENT', 'DEBIT', psfRef, amount, `PaySafe escrow release`);
      pushLeg('SETTLEMENT', 'CREDIT', dstRef, amount, `Settled into ${dstRef.label}`);
      return legs;
    }
  }

  // CASE 5: Standard balanced double-entry (DEBIT source = amount + fee, CREDIT destination = amount, CREDIT fee = fee)
  if (tx.type === 'deposit') {
    const netCredit = fee > 0 ? r(amount - fee) : amount;
    pushLeg('SETTLEMENT', 'DEBIT', srcRef, amount, `Inbound clearing debit (${srcRef.label})`);
    pushLeg('SETTLEMENT', 'CREDIT', dstRef, netCredit, `Operating credit (${dstRef.label})`);
    if (fee > 0) pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Rail / processing fee (${tx.rail})`);
    return legs;
  }

  pushLeg('SETTLEMENT', 'DEBIT', srcRef, totalDebit, `Debit source (${srcRef.label})`);
  pushLeg('SETTLEMENT', 'CREDIT', dstRef, amount, `Credit destination (${dstRef.label})`);
  if (fee > 0) {
    pushLeg('FEE_COLLECTION', 'CREDIT', feeRef, fee, `Rail / service fee (${tx.rail})`);
  }
  return legs;
}

export function getLegTotals(legs: TransactionLedgerLeg[]) {
  const totalDebit = Math.round(legs.reduce((s, l) => s + l.debit, 0) * 100) / 100;
  const totalCredit = Math.round(legs.reduce((s, l) => s + l.credit, 0) * 100) / 100;
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.02;
  const stages = Array.from(new Set(legs.map((l) => l.stage)));
  return { totalDebit, totalCredit, isBalanced, stages, isStacked: legs.length > 3 || stages.length > 2 };
}

export const STAGE_LABELS: Record<TransactionLedgerLeg['stage'], string> = {
  SUB_WALLET_SHIFT: 'Vault → Operating Shift',
  PAYSAFE_LOCK: 'PaySafe Escrow Lock',
  FX_CLEARING: 'FX Clearing',
  SETTLEMENT: 'Settlement',
  FEE_COLLECTION: 'Fee Collection',
  STAKING_LOCK: 'Staking Lock',
  STAKING_REWARD: 'Staking Yield',
  TAX_LEVY: 'Statutory Tax / Levy',
  HOLD_ESCROW: 'Hold Reserve',
};

export function hydrateTransaction(
  tx: PortalTransaction,
  userWallets?: ManagedUserWallet[]
): PortalTransaction {
  const ctx = { rail: tx.rail, userWallets, userId: tx.userId };
  const src = resolveLedgerAccount(tx.sourceWalletId, ctx);
  const dst = resolveLedgerAccount(tx.targetWalletId, ctx);
  const cls = classifyTransactionMovement(tx);
  const legs = buildDoubleEntryLegs(tx, userWallets);
  const { isStacked } = getLegTotals(legs);
  return {
    ...tx,
    movementFamily: cls.movementFamily,
    movementCode: cls.movementCode,
    movementGroup: cls.movementGroup,
    debitSourceLabel: tx.debitSourceLabel || `${src.label} (GL ${src.glCode})`,
    creditSourceLabel: tx.creditSourceLabel || `${dst.label} (GL ${dst.glCode})`,
    isStacked: tx.isStacked ?? isStacked,
    ledgerLegs: legs,
  };
}

export interface DoubleEntryRouteEndpoint {
  label: string;
  accountId: string;
  glCode: string;
}

export interface DoubleEntryRoute {
  debit: DoubleEntryRouteEndpoint;
  credit: DoubleEntryRouteEndpoint;
  via?: DoubleEntryRouteEndpoint;
}

function railToClearingId(label: string, prefix = 'EXT'): string {
  const slug = label
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);
  return `${prefix}-${slug || 'CLEARING'}`;
}

export function resolveTransactionRoute(
  tx: PortalTransaction,
  userWallets?: ManagedUserWallet[]
): DoubleEntryRoute {
  const ctx = { rail: tx.rail, userWallets, userId: tx.userId };
  const src = resolveLedgerAccount(tx.sourceWalletId, ctx);
  const dst = resolveLedgerAccount(tx.targetWalletId, ctx);
  const via = tx.intermediateVaultId
    ? resolveLedgerAccount(tx.intermediateVaultId, ctx)
    : undefined;
  return {
    debit: { label: src.label, accountId: src.accountId, glCode: src.glCode },
    credit: { label: dst.label, accountId: dst.accountId, glCode: dst.glCode },
    via: via ? { label: via.label, accountId: via.accountId, glCode: via.glCode } : undefined,
  };
}

export function resolveActorActivityRoute(item: ActorActivityEntry): DoubleEntryRoute {
  const cpLower = (item.counterparty || '').toLowerCase();
  const ccy = item.currency;
  const actorGl =
    item.actorType === 'MERCHANT' ? '2020' : item.actorType === 'AGENT' ? '2040' : '2015';
  const walletSuffix =
    item.kind === 'COMMISSION_PAYOUT'
      ? 'COM'
      : item.actorType === 'AGENT'
        ? 'FLT'
        : item.actorType === 'MERCHANT'
          ? 'CLR'
          : ccy;
  const actorWallet: DoubleEntryRouteEndpoint = {
    label:
      item.actorType === 'AGENT'
        ? `${item.actorName} (${ccy} ${item.kind === 'COMMISSION_PAYOUT' ? 'Comm.' : 'Float'})`
        : item.actorType === 'MERCHANT'
          ? `${item.actorName} (${ccy} Clearing)`
          : `${item.actorName} (${ccy} Treasury)`,
    accountId: `${item.actorId}-${walletSuffix}`,
    glCode: item.kind === 'COMMISSION_PAYOUT' ? '2060' : actorGl,
  };

  // Internal wallet-to-wallet sweeps formatted as "Source → Destination"
  if (item.direction === 'INTERNAL' && item.counterparty.includes('→')) {
    const [rawSrc, rawDst] = item.counterparty.split('→').map((s) => s.trim());
    return {
      debit: {
        label: rawSrc || actorWallet.label,
        accountId: `${item.actorId}-INT-SRC`,
        glCode: actorGl,
      },
      credit: {
        label: rawDst || actorWallet.label,
        accountId: `${item.actorId}-INT-DST`,
        glCode: actorGl,
      },
    };
  }

  switch (item.kind) {
    case 'CHARGEBACK_HOLD':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'Escrow & Hold Reserve',
          accountId: 'SYS-HOLD-2030',
          glCode: '2030',
        },
      };
    case 'COMMISSION_PAYOUT':
      return {
        debit: {
          label: 'Partner Commission Payable Pool',
          accountId: 'SYS-COMM-2060',
          glCode: '2060',
        },
        credit: actorWallet,
      };
    case 'FLOAT_TOPUP':
      return {
        debit: {
          label: item.counterparty || 'ORBI Treasury Float Control',
          accountId: 'SYS-TREASURY-1010',
          glCode: '1010',
        },
        credit: actorWallet,
      };
    case 'FLOAT_RECLAIM':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'ORBI Treasury Float Control',
          accountId: 'SYS-TREASURY-1010',
          glCode: '1010',
        },
      };
    case 'CHECKOUT':
      return {
        debit: {
          label: item.counterparty || 'Acquiring Checkout Pool',
          accountId: cpLower.includes('card') ? 'ACQ-PAYSAFE-1030' : railToClearingId(item.counterparty, 'ACQ'),
          glCode: '1030',
        },
        credit: actorWallet,
      };
    case 'SETTLEMENT':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'Settlement Payout Rail',
          accountId:
            cpLower.includes('sepa') || ccy === 'EUR' ? 'CLR-SEPA-1020' : 'CLR-FEDNOW-1010',
          glCode: cpLower.includes('sepa') || ccy === 'EUR' ? '1020' : '1010',
        },
      };
    case 'REFUND':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'Acquirer Refund Clearing',
          accountId: 'ACQ-REFUND-1030',
          glCode: '1030',
        },
      };
    case 'CASH_IN':
      return {
        debit: {
          label: item.counterparty || 'Customer Cash Deposit',
          accountId: 'SYS-CUST-2010',
          glCode: '2010',
        },
        credit: actorWallet,
      };
    case 'CASH_OUT':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'Customer Cash Withdrawal',
          accountId: 'SYS-CUST-2010',
          glCode: '2010',
        },
      };
    case 'ORG_FUNDING':
      return {
        debit: {
          label: item.counterparty || 'External Bank / Treasury Rail',
          accountId: railToClearingId(item.counterparty, 'EXT'),
          glCode: '1010',
        },
        credit: actorWallet,
      };
    case 'ORG_PAYOUT':
      return {
        debit: actorWallet,
        credit: {
          label: item.counterparty || 'Beneficiary / Payout Rail',
          accountId: railToClearingId(item.counterparty, 'EXT'),
          glCode: '1010',
        },
      };
    default: {
      const cpEndpoint: DoubleEntryRouteEndpoint = {
        label: item.counterparty || `ORBI Treasury Control (${ccy})`,
        accountId:
          item.status === 'ON_HOLD' || item.note?.toLowerCase().includes('release hold')
            ? 'SYS-HOLD-2030'
            : 'SYS-TREASURY-1010',
        glCode:
          item.status === 'ON_HOLD' || item.note?.toLowerCase().includes('release hold')
            ? '2030'
            : '1010',
      };
      return item.direction === 'IN'
        ? { debit: cpEndpoint, credit: actorWallet }
        : { debit: actorWallet, credit: cpEndpoint };
    }
  }
}

export function resolveTreasuryMovementRoute(
  mov: OperationalAccountMovement,
  account: Pick<OperationalAccount, 'name' | 'code' | 'currency' | 'accountType'>
): DoubleEntryRoute {
  const accountGl =
    account.accountType === 'FEE_REVENUE'
      ? '4010'
      : account.accountType === 'FX_LIQUIDITY'
        ? '1040'
        : account.accountType === 'PAYSAFE_FLOAT'
          ? '1030'
          : account.accountType === 'RESERVE'
            ? '2030'
            : '1010';
  const accountEndpoint: DoubleEntryRouteEndpoint = {
    label: `${account.name} (${account.currency})`,
    accountId: account.code,
    glCode: accountGl,
  };
  const cpEndpoint: DoubleEntryRouteEndpoint = {
    label: mov.counterparty || 'External Counterparty',
    accountId:
      mov.type === 'FEE_POST'
        ? 'SYS-REV-4010'
        : mov.type === 'SWEEP'
          ? 'SYS-TREASURY-1010'
          : railToClearingId(mov.counterparty, 'EXT'),
    glCode: mov.type === 'FEE_POST' ? '4010' : mov.type === 'SWEEP' ? '1010' : '1015',
  };
  const isInflow = mov.type === 'FUND' || mov.type === 'REFUND' || mov.type === 'FEE_POST';
  return isInflow
    ? { debit: cpEndpoint, credit: accountEndpoint }
    : { debit: accountEndpoint, credit: cpEndpoint };
}

export function resolveSettlementRoute(s: MerchantSettlement): DoubleEntryRoute {
  const isSepa = s.rail === 'SEPA Instant';
  return {
    debit: {
      label: `${s.merchantName} (${s.currency} Clearing)`,
      accountId: `${s.merchantId}-CLR`,
      glCode: '2020',
    },
    credit: {
      label: `${s.rail} Payout Rail`,
      accountId: railToClearingId(s.rail, 'CLR'),
      glCode: isSepa ? '1020' : '1010',
    },
  };
}

export function resolveCommissionRoute(c: CommissionEntry): DoubleEntryRoute {
  const isAgent = c.actorType === 'AGENT';
  return {
    debit: {
      label: 'Partner Commission Payable Pool',
      accountId: 'SYS-COMM-2060',
      glCode: '2060',
    },
    credit: {
      label: `${c.actorName} (${c.currency} ${isAgent ? 'Comm. Wallet' : 'Rebate Wallet'})`,
      accountId: `${c.actorId}-COM`,
      glCode: isAgent ? '2040' : '2020',
    },
  };
}


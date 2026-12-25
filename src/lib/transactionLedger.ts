import type { PortalTransaction } from '../types';
import { classifyTransactionMovement, resolveLedgerAccount } from './doubleEntry';

export const TOTAL_TRANSACTION_COUNT = 10_000;

const RAILS: PortalTransaction['rail'][] = [
  'FedNow',
  'SEPA Instant',
  'TIPS',
  'M-Pesa',
  'FX Engine',
  'Card Gateway',
  'Internal Ledger',
];

const TYPES: PortalTransaction['type'][] = [
  'transfer',
  'deposit',
  'withdrawal',
  'settlement',
  'fx',
  'fee',
  'staking',
  'vault_shift',
];

const CURRENCIES = ['USD', 'USD', 'USD', 'EUR', 'GBP', 'TZS', 'KES'];

const CUSTOMERS: { id: string; name: string }[] = [
  { id: 'USR-40182', name: 'Nadia Al-Mansoor' },
  { id: 'USR-40179', name: 'Kwame Mensah' },
  { id: 'USR-40174', name: 'Liam O’Connor' },
  { id: 'USR-40168', name: 'Amira Hassan' },
  { id: 'USR-40161', name: 'Mateo Silva' },
  { id: 'USR-40155', name: 'Hannah Berg' },
  { id: 'USR-40149', name: 'David Okafor' },
  { id: 'USR-40142', name: 'Priya Patel' },
  { id: 'USR-40138', name: 'Sofia Lindqvist' },
  { id: 'USR-40133', name: 'Yusuf Mwangi' },
  { id: 'USR-40127', name: 'Claire Moreau' },
  { id: 'USR-40121', name: 'Daniel Kim' },
  { id: 'USR-40118', name: 'Zainab Bello' },
  { id: 'USR-40112', name: 'Lucas Weber' },
  { id: 'USR-40108', name: 'Amina Juma' },
  { id: 'USR-40104', name: 'Kenji Takahashi' },
];

const HOLD_REASONS = [
  'Velocity threshold exceeded — awaiting invoice verification',
  'Beneficiary name mismatch flagged during screening',
  'Unusual cross-border corridor volume for account tier',
  'Pending source-of-funds confirmation from partner bank',
];

// Fast deterministic PRNG (Mulberry32) so pagination stays identical across renders/sorts
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedArchive: PortalTransaction[] | null = null;
let cachedArchiveBaseTime = 0;

function getArchiveBase(targetCount: number): PortalTransaction[] {
  if (cachedArchive && cachedArchive.length === targetCount) {
    return cachedArchive;
  }

  const rand = mulberry32(908421);
  const now = cachedArchiveBaseTime || Date.now();
  cachedArchiveBaseTime = now;

  const list: PortalTransaction[] = new Array(targetCount);
  const RAIL_PREFIX: Record<PortalTransaction['rail'], string> = {
    FedNow: 'FN',
    'SEPA Instant': 'SEPA',
    TIPS: 'TIPS',
    'M-Pesa': 'MPESA',
    'FX Engine': 'FX',
    'Card Gateway': 'CARD',
    'Internal Ledger': 'INT',
  };

  for (let i = 0; i < targetCount; i++) {
    const seq = 908400 - i;
    const customer = CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)];
    const peer = CUSTOMERS[(Math.floor(rand() * CUSTOMERS.length) + 1) % CUSTOMERS.length];
    let rail = RAILS[Math.floor(rand() * RAILS.length)];
    const type = TYPES[Math.floor(rand() * TYPES.length)];
    const currency = CURRENCIES[Math.floor(rand() * CURRENCIES.length)];
    const shortId = customer.id.slice(4);
    const peerShort = peer.id.slice(4);

    if (type === 'staking' || type === 'vault_shift') {
      rail = 'Internal Ledger';
    }

    // Weighted status distribution matching realistic banking clearing traffic
    const sRoll = rand();
    let status: PortalTransaction['status'] = 'settled';
    if (sRoll > 0.965) status = 'reversed';
    else if (sRoll > 0.94) status = 'refunded';
    else if (sRoll > 0.915) status = 'failed';
    else if (sRoll > 0.875) status = 'on_hold';
    else if (sRoll > 0.81) status = 'pending';
    else if (sRoll > 0.77) status = 'verified';

    // Weighted risk distribution
    const rRoll = rand();
    let riskLevel: PortalTransaction['riskLevel'] = 'LOW';
    if (rRoll > 0.975 || status === 'on_hold') riskLevel = rRoll > 0.985 ? 'CRITICAL' : 'HIGH';
    else if (rRoll > 0.86) riskLevel = 'MEDIUM';

    // Realistic amount curve by currency
    const baseAmt =
      type === 'fee'
        ? 4 + rand() * 85
        : Math.pow(rand(), 2.2) * 48_000 + 25;
    const scale = currency === 'TZS' ? 2500 : currency === 'KES' ? 130 : 1;
    const amount = Math.round(baseAmt * scale * 100) / 100;
    const feeRate = type === 'fee' ? 0 : rail === 'Internal Ledger' ? 0 : 0.004 + rand() * 0.008;
    const fee = Math.round(amount * feeRate * 100) / 100;

    // Timestamps spaced cleanly backwards over ~180 days
    const minutesBack = Math.floor(65 + i * 24 + rand() * 18);
    const tsIso = new Date(now - minutesBack * 60_000).toISOString();
    const initIso = new Date(now - (minutesBack + 2) * 60_000).toISOString();
    const prefix = RAIL_PREFIX[rail];

    const isFx = type === 'fx' || rail === 'FX Engine';
    const targetCurrency = isFx ? (currency === 'USD' ? 'EUR' : 'USD') : undefined;
    const fxRate = isFx ? (currency === 'USD' ? 0.9214 : currency === 'EUR' ? 1.0853 : 1.264) : undefined;
    const holdReason = status === 'on_hold' ? HOLD_REASONS[i % HOLD_REASONS.length] : undefined;

    let sourceWalletId = `WLT-${shortId}-${currency}`;
    let targetWalletId = `EXT-${prefix}-${100 + ((seq * 31) % 899)}`;
    let intermediateVaultId: string | undefined;

    if (type === 'deposit') {
      sourceWalletId = `EXT-${prefix}-${100 + ((seq * 31) % 899)}`;
      targetWalletId = `WLT-${shortId}-${currency}`;
    } else if (type === 'staking') {
      const lockIn = i % 3 !== 0;
      sourceWalletId = lockIn ? `WLT-${shortId}-${currency}` : `VLT-${shortId}-STK`;
      targetWalletId = lockIn ? `VLT-${shortId}-STK` : `WLT-${shortId}-${currency}`;
      if (!lockIn && i % 2 === 0) {
        targetWalletId = `EXT-${prefix}-${100 + ((seq * 31) % 899)}`;
        intermediateVaultId = `VLT-${shortId}-PSF`;
      }
    } else if (type === 'vault_shift') {
      const vaultSuffix = i % 3 === 0 ? 'POT' : i % 3 === 1 ? 'BDG' : 'SVG';
      sourceWalletId = i % 2 === 0 ? `VLT-${shortId}-${vaultSuffix}` : `WLT-${shortId}-${currency}`;
      targetWalletId = i % 2 === 0 ? `WLT-${shortId}-${currency}` : `VLT-${shortId}-${vaultSuffix}`;
    } else if (type === 'transfer' && rail === 'Internal Ledger') {
      sourceWalletId = `WLT-${shortId}-${currency}`;
      targetWalletId = `WLT-${peerShort}-${currency}`;
      intermediateVaultId = `VLT-${shortId}-PSF`;
    } else if (type === 'fx') {
      sourceWalletId = `WLT-${shortId}-${currency}`;
      targetWalletId = `WLT-${shortId}-${targetCurrency || 'EUR'}`;
    } else if (type === 'fee') {
      sourceWalletId = `WLT-${shortId}-${currency}`;
      targetWalletId = 'SYS-REVENUE-4010';
    }

    const baseTx: PortalTransaction = {
      id: `TXN-${String(seq).padStart(6, '0')}`,
      reference: `${prefix}-${1000 + ((seq * 7919) % 8999)}`,
      userId: customer.id,
      userName: customer.name,
      sourceWalletId,
      targetWalletId,
      intermediateVaultId,
      rail,
      type,
      amount,
      fee,
      currency,
      status,
      riskLevel,
      timestamp: tsIso,
      holdReason,
      fxRate,
      targetCurrency,
      events: [
        {
          id: `EV-${seq}-2`,
          at: tsIso,
          actor: status === 'on_hold' ? 'Risk Engine' : `${rail} Rail`,
          role: 'SYSTEM',
          action: status.toUpperCase(),
          note: holdReason || `Recorded ${type.replace('_', ' ')} via ${rail} clearing corridor.`,
        },
        {
          id: `EV-${seq}-1`,
          at: initIso,
          actor: customer.name,
          role: 'USER',
          action: 'INITIATED',
          note: `Initiated ${currency} ${type.replace('_', ' ')} (${prefix}).`,
        },
      ],
    };

    const cls = classifyTransactionMovement(baseTx);
    const srcRef = resolveLedgerAccount(sourceWalletId, { rail, userId: customer.id });
    const dstRef = resolveLedgerAccount(targetWalletId, { rail, userId: customer.id });
    const isStacked =
      Boolean(intermediateVaultId) ||
      isFx ||
      (type === 'transfer' && rail === 'Internal Ledger') ||
      (type === 'staking' && srcRef.role === 'STAKING_VAULT' && dstRef.role === 'EXTERNAL_RAIL');

    baseTx.movementFamily = cls.movementFamily;
    baseTx.movementCode = cls.movementCode;
    baseTx.movementGroup = cls.movementGroup;
    baseTx.debitSourceLabel = `${srcRef.label} (GL ${srcRef.glCode})`;
    baseTx.creditSourceLabel = `${dstRef.label} (GL ${dstRef.glCode})`;
    baseTx.isStacked = isStacked;

    list[i] = baseTx;
  }

  cachedArchive = list;
  return list;
}

/**
 * Combines live/mutated transactions from the store with a lazily cached deterministic
 * archive so the paginated transaction history exposes 10,000 rows without exhausting localStorage.
 */
export function mergeTransactionLedger(
  liveTransactions: PortalTransaction[],
  targetTotal = TOTAL_TRANSACTION_COUNT
): PortalTransaction[] {
  const liveById = new Map<string, PortalTransaction>();
  for (const tx of liveTransactions) {
    liveById.set(tx.id, tx);
  }

  const archiveNeeded = Math.max(0, targetTotal - liveTransactions.length);
  const archive = getArchiveBase(targetTotal);
  const merged: PortalTransaction[] = [...liveTransactions];

  for (let i = 0; i < archive.length && merged.length < liveTransactions.length + archiveNeeded; i++) {
    const candidate = archive[i];
    if (!liveById.has(candidate.id)) {
      merged.push(candidate);
    }
  }

  return merged;
}

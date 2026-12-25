import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { ManagedUserProfile, ManagedUserWallet, PortalTransaction, WalletVaultRole } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import {
  buildDoubleEntryLegs,
  getLegTotals,
  getWalletDisplayName,
  inferWalletRole,
  resolveLedgerAccount,
  resolveTransactionRoute,
  STAGE_LABELS,
  WALLET_ROLE_META,
} from '../lib/doubleEntry';
import { RouteFlowCell } from './ui/RouteFlowCell';
import { useAuth } from '../lib/auth';
import {
  canBypassApprovals,
  canExportData,
  canViewInternalVaults,
  isTicketRequiredForInternalVault,
} from '../lib/rbac';
import {
  evaluateDualControl,
  getActiveTicketGrant,
  grantTicketAccess,
  logReadAccess,
  requestStepUpAuth,
} from '../lib/securityControls';
import { useMaskBalances } from '../lib/displayPrefs';
import { useActionModal } from './ui/ActionModal';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import {
  CopyId,
  ExportButton,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';

interface UserWalletLedgerModalProps {
  userId: string | null;
  walletId: string | null;
  onClose: () => void;
  onOpenUserProfile?: (userId: string) => void;
  onOpenTransaction?: (txId: string) => void;
}

type WalletTab = 'ledger' | 'transactions' | 'holds';
type LedgerDirectionFilter = 'ALL' | 'CR' | 'DR' | 'FEE' | 'HOLD';

interface ResolvedSource {
  accountId: string;
  label: string;
  glCode: string;
  glName: string;
  category: string;
}

interface LedgerPosting {
  id: string;
  tx: PortalTransaction;
  timestamp: string;
  reference: string;
  direction: 'CR' | 'DR' | 'HOLD' | 'RELEASE';
  isFeeLeg: boolean;
  debitAmount: number;
  creditAmount: number;
  currency: string;
  runningBalance: number;
  source: ResolvedSource;
  destination: ResolvedSource;
  description: string;
  actor: string;
  status: PortalTransaction['status'];
}

const MASK = '••••••';

function resolveAccountSource(
  accountId: string,
  wallet: ManagedUserWallet,
  rail: string,
  allUserWallets?: ManagedUserWallet[],
  ownerUserId?: string
): ResolvedSource {
  const ref = resolveLedgerAccount(accountId, {
    rail,
    userWallets: allUserWallets || [wallet],
    userId: ownerUserId,
  });
  return {
    accountId: ref.accountId,
    label: ref.label,
    glCode: ref.glCode,
    glName: ref.glName,
    category: ref.category,
  };
}

export function UserWalletLedgerModal({
  userId,
  walletId,
  onClose,
  onOpenUserProfile,
  onOpenTransaction,
}: UserWalletLedgerModalProps) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const balancesHidden = useMaskBalances();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<WalletTab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerDirectionFilter>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<'ALL' | PortalTransaction['status']>('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | PortalTransaction['type']>('ALL');
  const [includeAllUserWallets, setIncludeAllUserWallets] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [ticketDraft, setTicketDraft] = useState('');
  const [ticketVersion, setTicketVersion] = useState(0);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'CUSTOMER_CARE';
  const directAccess = canBypassApprovals(session?.role);
  const canCredit = hasPermission('wallet.credit');
  const canDebit = hasPermission('wallet.debit');
  const canHold = hasPermission('wallet.freeze') || hasPermission('admin.freeze');
  const canFreeze = hasPermission('wallet.freeze') || hasPermission('user.freeze');
  const canSettle = hasPermission('transaction.verify') || hasPermission('admin.approve');
  const canReverse = hasPermission('transaction.reverse');
  const canSeeInternalVaults = canViewInternalVaults(session?.role);
  const canExport = canExportData(session?.role);
  const isReadOnlyWallet =
    !canCredit && !canDebit && !canHold && !canFreeze && !canSettle && !canReverse;

  const isOpen = Boolean(userId && walletId);

  const user: ManagedUserProfile | null = useMemo(
    () => (userId ? store.managedUsers.find((u) => u.id === userId) || null : null),
    [store.managedUsers, userId]
  );

  const wallet: ManagedUserWallet | null = useMemo(
    () => (user && walletId ? user.wallets.find((w) => w.id === walletId) || null : null),
    [user, walletId]
  );

  const isInternalVault = Boolean(wallet && inferWalletRole(wallet) === 'INTERNAL_TRANSFER');
  const isRestrictedInternalWallet = Boolean(isInternalVault && !canSeeInternalVaults);
  const activeTicketId = useMemo(
    () => (user ? getActiveTicketGrant(actor, user.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actor, user, ticketVersion]
  );
  const needsTicketUnlock = Boolean(
    isInternalVault && canSeeInternalVaults && isTicketRequiredForInternalVault(session?.role) && !activeTicketId
  );

  const isPaySafeAccount = (accountId?: string, label?: string) => {
    const id = (accountId || '').toUpperCase();
    const lbl = (label || '').toLowerCase();
    return id.includes('-PSF') || id.includes('PSF-') || lbl.includes('paysafe');
  };

  useEffect(() => {
    if (!isOpen) {
      setExpandedWorkspace(false);
      setExpandedRowId(null);
      return;
    }
    setActiveTab('ledger');
    setLedgerFilter('ALL');
    setTxStatusFilter('ALL');
    setTxTypeFilter('ALL');
    setIncludeAllUserWallets(false);
    setSearch('');
    setExpandedRowId(null);
    setTicketDraft('');
  }, [isOpen, walletId]);

  useEffect(() => {
    if (!isOpen || !user || !wallet || isRestrictedInternalWallet || needsTicketUnlock) return;
    logReadAccess({
      actor,
      role,
      action: isInternalVault ? 'PAYSAFE_VAULT_VIEWED' : 'WALLET_LEDGER_VIEWED',
      targetId: wallet.id,
      summary: `Opened ${isInternalVault ? 'PaySafe internal vault' : 'wallet ledger'} ${wallet.id} for ${user.name}${activeTicketId ? ` (Ticket ${activeTicketId})` : ''}.`,
    });
  }, [isOpen, user, wallet, isRestrictedInternalWallet, needsTicketUnlock, isInternalVault, actor, role, activeTicketId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, expandedWorkspace, onClose]);

  const maskMoney = (amount: number, currency: string, compact = false) =>
    balancesHidden ? MASK : formatMoney(amount, currency, compact);

  // Transactions strictly linked to this wallet (including stacked intermediate PaySafe hops)
  const walletTransactions = useMemo(() => {
    if (!user || !wallet) return [];
    return store.portalTransactions
      .filter((tx) => {
        if (includeAllUserWallets && tx.userId === user.id) return true;
        return (
          tx.sourceWalletId === wallet.id ||
          tx.targetWalletId === wallet.id ||
          tx.intermediateVaultId === wallet.id ||
          Boolean(tx.ledgerLegs?.some((l) => l.accountId === wallet.id))
        );
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [store.portalTransactions, user, wallet, includeAllUserWallets]);

  // Strict wallet-only transactions for accurate ledger & running balance calculation
  const strictWalletTx = useMemo(() => {
    if (!wallet) return [];
    return store.portalTransactions
      .filter(
        (tx) =>
          tx.sourceWalletId === wallet.id ||
          tx.targetWalletId === wallet.id ||
          tx.intermediateVaultId === wallet.id
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [store.portalTransactions, wallet]);

  // Build double-entry ledger postings with explicit debit/credit sources & running balance
  const ledgerPostings = useMemo<LedgerPosting[]>(() => {
    if (!wallet) return [];
    const currentTotal = Number((wallet.availableBalance + wallet.heldBalance).toFixed(2));
    const postings: LedgerPosting[] = [];
    let running = currentTotal;

    for (const tx of strictWalletTx) {
      const isHoldMove =
        tx.sourceWalletId === 'SYS-HOLD-2030' || tx.targetWalletId === 'SYS-HOLD-2030';
      const isCredit = tx.targetWalletId === wallet.id;
      const isDebit = tx.sourceWalletId === wallet.id;
      const isIntermediate = !isCredit && !isDebit && tx.intermediateVaultId === wallet.id;
      const txCurrency = tx.currency;
      const convertedAmount =
        isCredit && tx.fxRate && tx.targetCurrency === wallet.currency
          ? Number((tx.amount * tx.fxRate).toFixed(2))
          : tx.amount;

      const source = resolveAccountSource(tx.sourceWalletId, wallet, tx.rail, user?.wallets, user?.id);
      const destination = resolveAccountSource(tx.targetWalletId, wallet, tx.rail, user?.wallets, user?.id);
      const latestEvent = tx.events?.[0];
      const note = tx.holdReason || latestEvent?.note || `${tx.rail} ${tx.type}`;

      if (isIntermediate) {
        postings.push({
          id: `${tx.id}-PSF-REL`,
          tx,
          timestamp: tx.timestamp,
          reference: `${tx.reference}-REL`,
          direction: 'DR',
          isFeeLeg: false,
          debitAmount: convertedAmount,
          creditAmount: 0,
          currency: txCurrency,
          runningBalance: running,
          source: resolveAccountSource(wallet.id, wallet, tx.rail, user?.wallets, user?.id),
          destination,
          description: `PaySafe escrow release to ${destination.label} (${tx.id})`,
          actor: latestEvent?.actor || 'Settlement Engine',
          status: tx.status,
        });
        postings.push({
          id: `${tx.id}-PSF-LCK`,
          tx,
          timestamp: tx.timestamp,
          reference: `${tx.reference}-LCK`,
          direction: 'CR',
          isFeeLeg: false,
          debitAmount: 0,
          creditAmount: convertedAmount,
          currency: txCurrency,
          runningBalance: running,
          source,
          destination: resolveAccountSource(wallet.id, wallet, tx.rail, user?.wallets, user?.id),
          description: `PaySafe escrow lock from ${source.label} (${tx.id})`,
          actor: latestEvent?.actor || 'Settlement Engine',
          status: tx.status,
        });
        continue;
      }

      // Fee sub-posting (debit on source wallet if fee > 0 and not already a standalone fee tx)
      const hasFeeSubLeg = isDebit && !isHoldMove && tx.type !== 'fee' && tx.fee > 0;
      const affectsBalance = tx.status !== 'reversed' && tx.status !== 'failed';

      if (hasFeeSubLeg) {
        const feeBalanceAfter = running;
        postings.push({
          id: `${tx.id}-FEE`,
          tx,
          timestamp: tx.timestamp,
          reference: `${tx.reference}-F`,
          direction: 'DR',
          isFeeLeg: true,
          debitAmount: tx.fee,
          creditAmount: 0,
          currency: txCurrency,
          runningBalance: feeBalanceAfter,
          source: resolveAccountSource(wallet.id, wallet, tx.rail, user?.wallets, user?.id),
          destination: resolveAccountSource('SYS-REVENUE-4010', wallet, 'Internal Ledger', user?.wallets, user?.id),
          description: `Processing fee for ${tx.id} (${tx.rail})`,
          actor: latestEvent?.actor || 'Fee Engine',
          status: tx.status,
        });
        if (affectsBalance) {
          running = Number((running + tx.fee).toFixed(2));
        }
      }

      const direction: LedgerPosting['direction'] = isHoldMove
        ? isCredit
          ? 'RELEASE'
          : 'HOLD'
        : isCredit
        ? 'CR'
        : 'DR';

      postings.push({
        id: `${tx.id}-MAIN`,
        tx,
        timestamp: tx.timestamp,
        reference: tx.reference,
        direction,
        isFeeLeg: false,
        debitAmount: direction === 'DR' || direction === 'HOLD' ? convertedAmount : 0,
        creditAmount: direction === 'CR' || direction === 'RELEASE' ? convertedAmount : 0,
        currency: wallet.currency,
        runningBalance: running,
        source,
        destination,
        description: note,
        actor: latestEvent?.actor || tx.rail,
        status: tx.status,
      });

      if (affectsBalance && !isHoldMove) {
        if (direction === 'CR') {
          running = Number((running - convertedAmount).toFixed(2));
        } else if (direction === 'DR') {
          running = Number((running + convertedAmount).toFixed(2));
        }
      }
    }

    return postings;
  }, [strictWalletTx, wallet, user]);

  const ledgerStats = useMemo(() => {
    const totalCredits = ledgerPostings
      .filter((p) => p.direction === 'CR' && p.tx.status !== 'reversed' && p.tx.status !== 'failed')
      .reduce((s, p) => s + p.creditAmount, 0);
    const totalDebits = ledgerPostings
      .filter((p) => p.direction === 'DR' && p.tx.status !== 'reversed' && p.tx.status !== 'failed')
      .reduce((s, p) => s + p.debitAmount, 0);
    const totalFees = ledgerPostings
      .filter((p) => p.isFeeLeg || p.tx.type === 'fee')
      .reduce((s, p) => s + p.debitAmount, 0);
    const holdCount = strictWalletTx.filter((t) => t.status === 'on_hold').length;
    return { totalCredits, totalDebits, totalFees, holdCount };
  }, [ledgerPostings, strictWalletTx]);

  const q = search.trim().toLowerCase();

  const filteredLedger = useMemo(
    () =>
      ledgerPostings.filter((p) => {
        if (ledgerFilter === 'CR' && p.direction !== 'CR') return false;
        if (ledgerFilter === 'DR' && p.direction !== 'DR') return false;
        if (ledgerFilter === 'FEE' && !p.isFeeLeg && p.tx.type !== 'fee') return false;
        if (ledgerFilter === 'HOLD' && p.direction !== 'HOLD' && p.direction !== 'RELEASE' && p.tx.status !== 'on_hold') {
          return false;
        }
        if (!q) return true;
        return (
          p.tx.id.toLowerCase().includes(q) ||
          p.reference.toLowerCase().includes(q) ||
          p.source.accountId.toLowerCase().includes(q) ||
          p.source.label.toLowerCase().includes(q) ||
          p.source.glCode.toLowerCase().includes(q) ||
          p.destination.accountId.toLowerCase().includes(q) ||
          p.destination.label.toLowerCase().includes(q) ||
          p.destination.glCode.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.actor.toLowerCase().includes(q)
        );
      }),
    [ledgerPostings, ledgerFilter, q]
  );

  const filteredTransactions = useMemo(
    () =>
      walletTransactions.filter((tx) => {
        if (txStatusFilter !== 'ALL' && tx.status !== txStatusFilter) return false;
        if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;
        if (!q) return true;
        return (
          tx.id.toLowerCase().includes(q) ||
          tx.reference.toLowerCase().includes(q) ||
          tx.rail.toLowerCase().includes(q) ||
          tx.sourceWalletId.toLowerCase().includes(q) ||
          tx.targetWalletId.toLowerCase().includes(q) ||
          (tx.holdReason || '').toLowerCase().includes(q)
        );
      }),
    [walletTransactions, txStatusFilter, txTypeFilter, q]
  );

  const walletNotes = useMemo(() => {
    if (!user || !wallet) return [];
    const wId = wallet.id.toLowerCase();
    const cur = wallet.currency.toLowerCase();
    return user.notes.filter(
      (n) => n.text.toLowerCase().includes(wId) || n.text.toLowerCase().includes(` ${cur}`)
    );
  }, [user, wallet]);

  // ---------- Handlers ----------
  const handleAdjust = async (direction: 'CREDIT' | 'DEBIT') => {
    if (!user || !wallet) return;
    if (direction === 'CREDIT' ? !canCredit : !canDebit) {
      toast('Read-only access', 'warning', `Requires wallet.${direction.toLowerCase()} permission assigned by the admin registry.`);
      return;
    }
    const values = await openForm({
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${wallet.currency} Wallet`,
      description: `${user.name} · ${wallet.id} (Available ${formatMoney(wallet.availableBalance, wallet.currency)})`,
      confirmLabel: direction === 'CREDIT' ? 'Post Credit' : 'Post Debit',
      tone: direction === 'DEBIT' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${wallet.currency})`, type: 'number', placeholder: '1000.00', required: true },
        { name: 'reason', label: 'Audit Reason / Source Note', type: 'textarea', placeholder: 'Describe funding source, reversal ref, or compliance mandate…', required: true },
      ],
    });
    if (!values) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive adjustment amount.');
      return;
    }

    const dc = evaluateDualControl({
      amount,
      currency: wallet.currency,
      role,
      directAccessFlag: directAccess,
    });

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${formatMoney(amount, wallet.currency)}`,
      targetId: wallet.id,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Adjustment was not submitted.');
      return;
    }

    if (dc.canDirectExecute) {
      bankingActions.adjustUserWallet({
        userId: user.id,
        walletId: wallet.id,
        direction,
        amount,
        reason: `[Tier 1 Direct · MFA Verified] ${values.reason}`,
        actor,
        role,
      });
      toast(
        `${direction === 'CREDIT' ? 'Wallet credited' : 'Wallet debited'}`,
        'success',
        `${formatMoney(amount, wallet.currency)} posted to ${wallet.id}. ${dc.rationale}`
      );
      return;
    }

    const approval = bankingActions.requestDualControlAction({
      category: 'WALLET_CREDIT',
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${user.name} (${wallet.currency})`,
      subtitle: `USER · ${wallet.ibanOrRef} · Tier ${dc.tier}`,
      severity: 'CRITICAL',
      amount,
      currency: wallet.currency,
      checkerRequired: dc.requiredCheckers || 2,
      reason: `[Tier ${dc.tier} · $${dc.usdEquivalent.toLocaleString()} eq.] ${values.reason}`,
      actor,
      role,
      beforeSnapshot: {
        Owner: user.name,
        Wallet: wallet.id,
        Available: formatMoney(wallet.availableBalance, wallet.currency),
      },
      afterSnapshot: {
        Owner: user.name,
        Wallet: wallet.id,
        Available: formatMoney(wallet.availableBalance + (direction === 'CREDIT' ? amount : -amount), wallet.currency),
      },
      executionPayload: {
        scope: 'USER',
        ownerId: user.id,
        walletId: wallet.id,
        direction,
      },
    });
    toast(
      `${direction === 'CREDIT' ? 'Credit' : 'Debit'} queued (Tier ${dc.tier})`,
      'success',
      `${approval.id} awaiting ${dc.requiredCheckers || 2} checker signatures. ${dc.rationale}`
    );
  };

  const handleHoldAction = async (action: 'HOLD' | 'RELEASE_HOLD') => {
    if (!user || !wallet) return;
    if (!canHold) {
      toast('Read-only access', 'warning', 'Requires wallet.freeze or admin.freeze permission assigned by the admin registry.');
      return;
    }
    const maxAmt = action === 'HOLD' ? wallet.availableBalance : wallet.heldBalance;
    if (maxAmt <= 0) return;
    const values = await openForm({
      title: action === 'HOLD' ? `Place hold on ${wallet.currency} Wallet` : `Release hold on ${wallet.currency} Wallet`,
      description: `${user.name} · Available ${formatMoney(wallet.availableBalance, wallet.currency)} · Held ${formatMoney(wallet.heldBalance, wallet.currency)}`,
      confirmLabel: action === 'HOLD' ? 'Place Hold' : 'Release Hold',
      tone: action === 'HOLD' ? 'warning' : 'primary',
      fields: [
        {
          name: 'amount',
          label: `Amount (${wallet.currency})`,
          type: 'number',
          defaultValue: String(Math.min(maxAmt, action === 'RELEASE_HOLD' ? maxAmt : 500)),
          required: true,
        },
        {
          name: 'reason',
          label: 'Audit Reason',
          type: 'textarea',
          placeholder: action === 'HOLD' ? 'KYC review, chargeback reserve, or risk hold…' : 'Clearance ticket or compliance release…',
          required: true,
        },
      ],
    });
    if (!values) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive hold amount.');
      return;
    }
    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${action === 'HOLD' ? 'Place hold on' : 'Release hold on'} ${wallet.id}`,
      targetId: wallet.id,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Hold action was not executed.');
      return;
    }
    bankingActions.holdUserWalletFunds({
      userId: user.id,
      walletId: wallet.id,
      action,
      amount,
      reason: `[MFA Verified] ${values.reason}`,
      actor,
      role,
    });
    toast(
      action === 'HOLD' ? 'Funds placed on hold' : 'Hold released',
      action === 'HOLD' ? 'warning' : 'success',
      `${formatMoney(Math.min(amount, maxAmt), wallet.currency)} updated on ${wallet.id}.`
    );
  };

  const handleToggleWalletStatus = async () => {
    if (!user || !wallet) return;
    if (!canFreeze) {
      toast('Read-only access', 'warning', 'Requires wallet.freeze or user.freeze permission assigned by the admin registry.');
      return;
    }
    const next: 'ACTIVE' | 'FROZEN' = wallet.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    const res = await confirm({
      title: `${next === 'FROZEN' ? 'Freeze' : 'Unfreeze'} ${wallet.currency} Wallet (${wallet.id})`,
      description:
        next === 'FROZEN'
          ? `Immediately blocks outbound debits and transfers on ${user.name}'s ${wallet.currency} wallet.`
          : `Restores normal ledger activity on ${user.name}'s ${wallet.currency} wallet.`,
      confirmLabel: next === 'FROZEN' ? 'Freeze Wallet' : 'Unfreeze Wallet',
      tone: next === 'FROZEN' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${next === 'FROZEN' ? 'Freeze' : 'Unfreeze'} wallet ${wallet.id}`,
      targetId: wallet.id,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Wallet status unchanged.');
      return;
    }
    bankingActions.updateUserWalletStatus({
      userId: user.id,
      walletId: wallet.id,
      status: next,
      reason: `[MFA Verified] ${res.reason}`,
      actor,
      role,
    });
    toast(
      `Wallet ${next === 'FROZEN' ? 'frozen' : 'unfrozen'}`,
      next === 'FROZEN' ? 'warning' : 'success',
      `${wallet.id} (${wallet.currency})`
    );
  };

  const handleTxControl = async (
    tx: PortalTransaction,
    nextStatus: 'settled' | 'on_hold' | 'reversed' | 'refunded'
  ) => {
    if (nextStatus === 'settled' && !canSettle) {
      toast('Read-only access', 'warning', 'Requires transaction.verify or admin.approve permission assigned by the admin registry.');
      return;
    }
    if (nextStatus === 'on_hold' && !canHold) {
      toast('Read-only access', 'warning', 'Requires wallet.freeze or admin.freeze permission assigned by the admin registry.');
      return;
    }
    if ((nextStatus === 'reversed' || nextStatus === 'refunded') && !canReverse) {
      toast('Read-only access', 'warning', 'Requires transaction.reverse permission assigned by the admin registry.');
      return;
    }
    const labelMap = {
      settled: tx.status === 'on_hold' ? 'Release hold' : 'Settle transaction',
      on_hold: 'Hold transaction',
      reversed: 'Reverse transaction',
      refunded: 'Refund transaction',
    };
    const res = await confirm({
      title: `${labelMap[nextStatus]} — ${tx.id}`,
      description: `${tx.userName} · ${formatMoney(tx.amount, tx.currency)} via ${tx.rail}`,
      confirmLabel: labelMap[nextStatus],
      tone: nextStatus === 'reversed' ? 'danger' : nextStatus === 'on_hold' || nextStatus === 'refunded' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;

    const isRevRef = nextStatus === 'reversed' || nextStatus === 'refunded';
    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${labelMap[nextStatus]} (${tx.id})`,
      targetId: tx.id,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Transaction unchanged.');
      return;
    }

    if (isRevRef) {
      const dc = evaluateDualControl({
        amount: tx.amount,
        currency: tx.currency,
        role,
        directAccessFlag: directAccess,
      });
      if (!dc.canDirectExecute) {
        const apr = bankingActions.requestTransactionApproval({
          tx,
          operation: nextStatus === 'reversed' ? 'REVERSE' : 'REFUND',
          reason: `[Tier ${dc.tier} · $${dc.usdEquivalent.toLocaleString()} eq.] ${res.reason}`,
          actor,
          role,
        });
        toast(
          `Queued for dual control (Tier ${dc.tier})`,
          'info',
          `${apr.id} created for ${tx.id}. ${dc.rationale}`
        );
        return;
      }
    }

    bankingActions.updateTransactionStatus({
      id: tx.id,
      nextStatus,
      actionLabel: nextStatus === 'on_hold' ? 'HELD' : nextStatus === 'settled' ? (tx.status === 'on_hold' ? 'RELEASED' : 'SETTLED') : nextStatus.toUpperCase(),
      note: res.reason,
      actor,
      role,
      holdReason: nextStatus === 'on_hold' ? res.reason : undefined,
      riskSensitivity: nextStatus === 'reversed' ? 'CRITICAL' : nextStatus === 'on_hold' ? 'HIGH' : 'MEDIUM',
      fallbackTx: tx,
    });
    toast(`Transaction ${nextStatus.replace('_', ' ')}`, nextStatus === 'reversed' ? 'warning' : 'success', tx.id);
  };

  const handleExport = () => {
    if (!user || !wallet || isRestrictedInternalWallet || needsTicketUnlock) return;
    if (!canExport) {
      downloadCsv(`orbi-wallet-${wallet.id}.csv`, [], [], { actor, role, allowed: false });
      toast('Export blocked', 'warning', 'Your role does not have data export permission.');
      return;
    }
    if (activeTab === 'ledger') {
      downloadCsv(
        `orbi-wallet-ledger-${wallet.id}.csv`,
        ['PostingID', 'TxID', 'Reference', 'Timestamp', 'Direction', 'DebitSourceAccount', 'DebitGL', 'CreditDestAccount', 'CreditGL', 'Debit', 'Credit', 'Currency', 'RunningBalance', 'Status', 'Description', 'Actor'],
        filteredLedger.map((p) => {
          const maskSrc = !canSeeInternalVaults && isPaySafeAccount(p.source.accountId, p.source.label);
          const maskDst = !canSeeInternalVaults && isPaySafeAccount(p.destination.accountId, p.destination.label);
          return [
            p.id,
            p.tx.id,
            p.reference,
            p.timestamp,
            p.direction,
            maskSrc ? 'PSF-•••• (PaySafe Escrow Masked)' : `${p.source.accountId} (${p.source.label})`,
            maskSrc ? '••••' : p.source.glCode,
            maskDst ? 'PSF-•••• (PaySafe Escrow Masked)' : `${p.destination.accountId} (${p.destination.label})`,
            maskDst ? '••••' : p.destination.glCode,
            p.debitAmount || '',
            p.creditAmount || '',
            p.currency,
            p.runningBalance,
            p.status,
            p.description,
            p.actor,
          ];
        }),
        { actor, role, allowed: canExport }
      );
    } else {
      downloadCsv(
        `orbi-wallet-transactions-${wallet.id}.csv`,
        ['TxID', 'Reference', 'Type', 'Rail', 'SourceWallet', 'TargetWallet', 'Amount', 'Fee', 'Currency', 'Status', 'Risk', 'HoldReason', 'Timestamp'],
        filteredTransactions.map((tx) => [
          tx.id,
          tx.reference,
          tx.type,
          tx.rail,
          !canSeeInternalVaults && isPaySafeAccount(tx.sourceWalletId) ? 'PSF-••••' : tx.sourceWalletId,
          !canSeeInternalVaults && isPaySafeAccount(tx.targetWalletId) ? 'PSF-••••' : tx.targetWalletId,
          tx.amount,
          tx.fee,
          tx.currency,
          tx.status,
          tx.riskLevel,
          tx.holdReason || '',
          tx.timestamp,
        ]),
        { actor, role, allowed: canExport }
      );
    }
    toast('Statement exported', 'info', `Downloaded watermarked ${wallet.id} ${activeTab} CSV.`);
  };

  return (
    <AnimatePresence>
      {isOpen && user && wallet && (
        <div className={clsx('fixed inset-0 z-[92] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-5')}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-[4px]"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${user.name} ${wallet.currency} Wallet Ledger`}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={ORBI_SPRING}
            className={clsx(
              'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
              isRestrictedInternalWallet || needsTicketUnlock
                ? 'max-w-lg rounded-2xl border border-[var(--color-orbi-border)]'
                : expandedWorkspace
                  ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                  : 'max-w-6xl max-h-[92vh] rounded-2xl border border-[var(--color-orbi-border)]'
            )}
          >
            {isRestrictedInternalWallet ? (
              <div className="p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">
                    Restricted Internal Vault
                  </h2>
                  <p className="text-sm text-[var(--color-orbi-text-muted)] leading-relaxed">
                    PaySafe (<span className="font-mono">INTERNAL_TRANSFER</span>) escrow vaults are restricted to enterprise banking and transaction-handling roles (Super Admin, Admin, Audit, Accountant, Customer Care, Risk, Fraud, IT) or staff explicitly assigned <span className="font-mono">ledger.read</span> in the admin registry.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-sm font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                >
                  Close
                </button>
              </div>
            ) : needsTicketUnlock ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = ticketDraft.trim();
                  if (t.length < 4) {
                    toast('Enter a valid Support Ticket ID', 'warning', 'Example: SUP-1042');
                    return;
                  }
                  grantTicketAccess(actor, role, user.id, t);
                  setTicketVersion((v) => v + 1);
                  toast('JIT PaySafe access unlocked', 'info', `Logged under Ticket ${t.toUpperCase()} for 30 minutes.`);
                }}
                className="p-7 space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/12 border border-indigo-500/25 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">
                      Ticket-Scoped Justification Required
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)]">
                      Customer Care read access to PaySafe escrow vaults requires an active support ticket (30m JIT session, fully audited).
                    </p>
                  </div>
                </div>
                <input
                  type="text"
                  value={ticketDraft}
                  onChange={(e) => setTicketDraft(e.target.value)}
                  placeholder="Enter Support Ticket ID (e.g. SUP-1042)"
                  autoFocus
                  className="w-full rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3.5 py-2.5 text-sm font-mono text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30 focus:border-[var(--color-orbi-accent)]"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                  >
                    Unlock for 30m
                  </button>
                </div>
              </form>
            ) : (
            <>
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 px-6 py-5 text-white shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-13 h-13 rounded-2xl bg-white/12 border border-white/25 flex flex-col items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5 text-sky-300" />
                    <span className="text-[10px] font-mono font-bold tracking-wider mt-0.5">{wallet.currency}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold tracking-tight truncate">{user.name}</h2>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                        {getWalletDisplayName(wallet)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/20 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap">
                        {WALLET_ROLE_META[inferWalletRole(wallet)].shortLabel}
                      </span>
                      {wallet.isMaskedFromUser && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-500/30 border border-indigo-300/40 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap">
                          Admin-Only (Masked from User)
                        </span>
                      )}
                      <span
                        className={clsx(
                          'px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap',
                          wallet.status === 'ACTIVE'
                            ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200'
                            : 'bg-red-500/20 border-red-400/35 text-red-200'
                        )}
                      >
                        {wallet.status}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-blue-100/85">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        Wallet: {wallet.id}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        Table: {wallet.sourceTable || WALLET_ROLE_META[inferWalletRole(wallet)].sourceTable}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        Ref: {wallet.ibanOrRef}
                      </span>
                      {wallet.apyPct ? (
                        <span className="font-semibold text-violet-200">
                          {wallet.apyPct}% APY · Staked {maskMoney(wallet.stakedPrincipal || 0, wallet.currency)}
                        </span>
                      ) : null}
                      <span>
                        KYC {user.kycStatus.replace(/_/g, ' ')} · Risk {user.riskLevel}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3 shrink-0">
                  <div className="hidden md:block text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-200/75">Total Ledger Balance</div>
                    <div className="text-xl font-bold font-numeric tracking-tight">
                      {maskMoney(wallet.availableBalance + wallet.heldBalance, wallet.currency)}
                    </div>
                    <div className="text-[11px] text-blue-200/80 font-numeric">
                      Avail {maskMoney(wallet.availableBalance, wallet.currency)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedWorkspace((v) => !v)}
                      title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                      aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                      className={clsx(
                        'hidden sm:inline-flex p-2 rounded-xl transition-colors',
                        expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                      )}
                    >
                      {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close wallet ledger"
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Full Controls Bar */}
            <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {isReadOnlyWallet && (
                  <span
                    title="You can view all user vaults and 4-leg ledger entries in read-only mode. Actions require a specialized role or admin-registry assignment."
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-500/25 bg-slate-500/10 text-[11px] font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap"
                  >
                    <Lock className="w-3 h-3" /> Read-Only Access
                  </span>
                )}
                <button
                  type="button"
                  disabled={!canCredit || wallet.status === 'FROZEN'}
                  title={!canCredit ? 'Read-only: requires wallet.credit permission assigned by admin registry' : undefined}
                  onClick={() => handleAdjust('CREDIT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" /> Credit Wallet
                </button>
                <button
                  type="button"
                  disabled={!canDebit || wallet.status === 'FROZEN' || wallet.availableBalance <= 0}
                  title={!canDebit ? 'Read-only: requires wallet.debit permission assigned by admin registry' : undefined}
                  onClick={() => handleAdjust('DEBIT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-500" /> Debit Wallet
                </button>
                <button
                  type="button"
                  disabled={!canHold || wallet.availableBalance <= 0}
                  title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze permission assigned by admin registry' : undefined}
                  onClick={() => handleHoldAction('HOLD')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                >
                  <PauseCircle className="w-3.5 h-3.5" /> Place Hold
                </button>
                {wallet.heldBalance > 0 && (
                  <button
                    type="button"
                    disabled={!canHold}
                    title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze permission assigned by admin registry' : undefined}
                    onClick={() => handleHoldAction('RELEASE_HOLD')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-400 hover:bg-sky-500/15 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                  >
                    <PlayCircle className="w-3.5 h-3.5" /> Release Hold
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canFreeze}
                  title={!canFreeze ? 'Read-only: requires wallet.freeze or user.freeze permission assigned by admin registry' : undefined}
                  onClick={handleToggleWalletStatus}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                    wallet.status === 'ACTIVE'
                      ? 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  )}
                >
                  {wallet.status === 'ACTIVE' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {wallet.status === 'ACTIVE' ? 'Freeze Wallet' : 'Unfreeze Wallet'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                {onOpenUserProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUserProfile(user.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> User Profile
                  </button>
                )}
                <ExportButton
                  disabled={!canExport}
                  title={!canExport ? 'CSV export restricted for your role' : 'Downloads watermarked statement & logs audit event'}
                  onClick={handleExport}
                />
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* 4 KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Available Balance</div>
                  <div className="mt-1.5 font-numeric text-lg font-bold text-[var(--color-orbi-text)]">
                    {maskMoney(wallet.availableBalance, wallet.currency)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5 font-mono">{wallet.id}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Held / Ring-Fenced</div>
                  <div className={clsx('mt-1.5 font-numeric text-lg font-bold', wallet.heldBalance > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text)]')}>
                    {maskMoney(wallet.heldBalance, wallet.currency)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                    {ledgerStats.holdCount} active hold tx
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Total Credits (CR)</div>
                  <div className="mt-1.5 font-numeric text-lg font-bold text-[var(--color-orbi-success)]">
                    +{maskMoney(ledgerStats.totalCredits, wallet.currency)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                    {ledgerPostings.filter((p) => p.direction === 'CR').length} inbound postings
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Total Debits (DR)</div>
                  <div className="mt-1.5 font-numeric text-lg font-bold text-[var(--color-orbi-danger)]">
                    −{maskMoney(ledgerStats.totalDebits, wallet.currency)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                    Fees: {maskMoney(ledgerStats.totalFees, wallet.currency)}
                  </div>
                </div>
              </div>

              {/* Tabs + Search */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <SegmentedTabs
                  layoutId="userWalletLedgerTabs"
                  value={activeTab}
                  onChange={setActiveTab}
                  tabs={[
                    { value: 'ledger', label: 'Ledger & Sources', count: ledgerPostings.length },
                    { value: 'transactions', label: 'Account Transactions', count: walletTransactions.length },
                    { value: 'holds', label: 'Holds & Compliance', count: ledgerStats.holdCount + walletNotes.length },
                  ]}
                />
                <TableSearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Search source account, GL code, TXN ref…"
                />
              </div>

              {/* Tab Content */}
              <AnimatePresence mode="wait">
                {activeTab === 'ledger' && (
                  <motion.div
                    key="wallet-tab-ledger"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(
                          [
                            ['ALL', 'All Postings'],
                            ['CR', 'Credits (CR)'],
                            ['DR', 'Debits (DR)'],
                            ['FEE', 'Fee Entries'],
                            ['HOLD', 'Holds & Releases'],
                          ] as [LedgerDirectionFilter, string][]
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setLedgerFilter(key)}
                            className={clsx(
                              'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                              ledgerFilter === key
                                ? 'bg-[var(--color-orbi-accent)] text-white'
                                : 'bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] text-[var(--color-orbi-text-muted)] inline-flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        Running balance reconciled to live wallet ({maskMoney(wallet.availableBalance + wallet.heldBalance, wallet.currency)})
                      </span>
                    </div>

                    <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                              <th className="py-3 pl-4 pr-2 w-8" />
                              <th className="py-3 px-3">Date &amp; Ref</th>
                              <th className="py-3 px-3">Debit / Credit Source &amp; GL Mapping</th>
                              <th className="py-3 px-3 text-right">Debit (DR)</th>
                              <th className="py-3 px-3 text-right">Credit (CR)</th>
                              <th className="py-3 px-3 text-right">Running Bal.</th>
                              <th className="py-3 px-4 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                            {filteredLedger.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-12 text-center text-[var(--color-orbi-text-muted)]">
                                  No ledger postings recorded for this wallet matching the current filter.
                                </td>
                              </tr>
                            ) : (
                              filteredLedger.map((post) => {
                                const isExpanded = expandedRowId === post.id;
                                const isContraSource = post.direction === 'CR' || post.direction === 'RELEASE';
                                const contra = isContraSource ? post.source : post.destination;
                                return (
                                  <React.Fragment key={post.id}>
                                    <tr
                                      onClick={() => setExpandedRowId(isExpanded ? null : post.id)}
                                      className={clsx(
                                        'hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors',
                                        isExpanded && 'bg-[var(--color-orbi-surface-elevated)]/40'
                                      )}
                                    >
                                      <td className="py-3 pl-4 pr-2 text-[var(--color-orbi-text-muted)]">
                                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                      </td>
                                      <td className="py-3 px-3 whitespace-nowrap">
                                        <div className="font-numeric text-[var(--color-orbi-text)]">{formatDateTime(post.timestamp)}</div>
                                        <div className="mt-0.5 flex items-center gap-1.5">
                                          <CopyId value={post.tx.id} />
                                          <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">· {post.reference}</span>
                                        </div>
                                      </td>
                                      <td className="py-3 px-3 min-w-[270px]">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span
                                            className={clsx(
                                              'px-1.5 py-0.5 rounded text-[10px] font-semibold font-mono',
                                              post.direction === 'CR'
                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                : post.direction === 'DR'
                                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                            )}
                                          >
                                            {post.direction}
                                          </span>
                                          <span className="font-semibold text-[var(--color-orbi-text)]">
                                            {isContraSource ? 'From: ' : 'To: '}
                                            {contra.label}
                                          </span>
                                          <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                                            GL {contra.glCode}
                                          </span>
                                          {post.tx.isStacked && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] text-[9px] font-semibold">
                                              <Layers className="w-2.5 h-2.5" />
                                              {post.tx.ledgerLegs?.length ? `${post.tx.ledgerLegs.length}L` : 'Stacked'}
                                            </span>
                                          )}
                                        </div>
                                        <div className="mt-0.5 text-[11px] font-mono text-[var(--color-orbi-text-muted)] truncate max-w-[380px]">
                                          {!canSeeInternalVaults && isPaySafeAccount(post.source.accountId, post.source.label)
                                            ? 'PSF-••••'
                                            : post.source.accountId}{' '}
                                          →{' '}
                                          {!canSeeInternalVaults && isPaySafeAccount(post.destination.accountId, post.destination.label)
                                            ? 'PSF-••••'
                                            : post.destination.accountId}
                                        </div>
                                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[380px]">
                                          {post.description}
                                        </div>
                                      </td>
                                      <td className="py-3 px-3 text-right font-numeric font-semibold whitespace-nowrap text-[var(--color-orbi-danger)]">
                                        {post.debitAmount > 0 ? maskMoney(post.debitAmount, post.currency) : '—'}
                                      </td>
                                      <td className="py-3 px-3 text-right font-numeric font-semibold whitespace-nowrap text-[var(--color-orbi-success)]">
                                        {post.creditAmount > 0 ? maskMoney(post.creditAmount, post.currency) : '—'}
                                      </td>
                                      <td className="py-3 px-3 text-right font-numeric font-semibold whitespace-nowrap text-[var(--color-orbi-text)]">
                                        {maskMoney(post.runningBalance, wallet.currency)}
                                      </td>
                                      <td className="py-3 px-4 text-right whitespace-nowrap">
                                        <StatusText status={post.status} />
                                      </td>
                                    </tr>

                                    {/* Expanded Double-Entry Breakdown */}
                                    {isExpanded && (
                                      <tr className="bg-[var(--color-orbi-bg)]/60">
                                        <td colSpan={7} className="px-6 py-4">
                                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                            <div className="lg:col-span-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3.5 space-y-2.5">
                                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                <span>Balanced Double-Entry Posting</span>
                                                <span className="font-mono">Rail: {post.tx.rail}</span>
                                              </div>
                                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                                <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3">
                                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
                                                    Debit Source (DR)
                                                  </div>
                                                  {(() => {
                                                    const maskSrc = !canSeeInternalVaults && isPaySafeAccount(post.source.accountId, post.source.label);
                                                    return (
                                                      <>
                                                        <div className="font-semibold text-[var(--color-orbi-text)] mt-1">
                                                          {maskSrc ? 'PaySafe Escrow (Masked)' : post.source.label}
                                                        </div>
                                                        <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                                                          {maskSrc ? 'PSF-••••' : post.source.accountId}
                                                        </div>
                                                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                                          GL {maskSrc ? '••••' : post.source.glCode} · {maskSrc ? 'Restricted' : post.source.glName}
                                                        </div>
                                                      </>
                                                    );
                                                  })()}
                                                </div>
                                                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                                    Credit Destination (CR)
                                                  </div>
                                                  {(() => {
                                                    const maskDst = !canSeeInternalVaults && isPaySafeAccount(post.destination.accountId, post.destination.label);
                                                    return (
                                                      <>
                                                        <div className="font-semibold text-[var(--color-orbi-text)] mt-1">
                                                          {maskDst ? 'PaySafe Escrow (Masked)' : post.destination.label}
                                                        </div>
                                                        <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                                                          {maskDst ? 'PSF-••••' : post.destination.accountId}
                                                        </div>
                                                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                                          GL {maskDst ? '••••' : post.destination.glCode} · {maskDst ? 'Restricted' : post.destination.glName}
                                                        </div>
                                                      </>
                                                    );
                                                  })()}
                                                </div>
                                              </div>
                                              {(() => {
                                                const legs = buildDoubleEntryLegs(post.tx, user?.wallets);
                                                const totals = getLegTotals(legs);
                                                return (
                                                  <div className="pt-2 border-t border-[var(--color-orbi-border)] space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                      <span className="inline-flex items-center gap-1">
                                                        <Layers className="w-3 h-3 text-[var(--color-orbi-accent)]" />
                                                        Full Double-Entry Legs ({legs.length})
                                                      </span>
                                                      <span className={totals.isBalanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                                                        {totals.isBalanced ? 'Balanced DR = CR' : 'Variance'}
                                                      </span>
                                                    </div>
                                                    <div className="rounded-lg border border-[var(--color-orbi-border)] overflow-x-auto">
                                                      <table className="w-full text-[11px] tabular-nums">
                                                        <thead className="bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)]">
                                                          <tr>
                                                            <th className="py-1.5 px-2 text-left font-medium">Stage</th>
                                                            <th className="py-1.5 px-2 text-left font-medium">Account</th>
                                                            <th className="py-1.5 px-2 text-left font-medium">GL</th>
                                                            <th className="py-1.5 px-2 text-right font-medium">DR</th>
                                                            <th className="py-1.5 px-2 text-right font-medium">CR</th>
                                                          </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-[var(--color-orbi-border)]">
                                                          {legs.map((leg) => {
                                                            const maskLeg =
                                                              !canSeeInternalVaults &&
                                                              (leg.stage === 'PAYSAFE_LOCK' ||
                                                                leg.accountRole === 'INTERNAL_TRANSFER' ||
                                                                isPaySafeAccount(leg.accountId, leg.accountLabel));
                                                            return (
                                                              <tr key={leg.id}>
                                                                <td className="py-1.5 px-2 whitespace-nowrap text-[var(--color-orbi-text-secondary)]">
                                                                  {STAGE_LABELS[leg.stage] || leg.stage}
                                                                </td>
                                                                <td className="py-1.5 px-2">
                                                                  <span className="font-medium text-[var(--color-orbi-text)] inline-flex items-center gap-1">
                                                                    {maskLeg && <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                                                                    {maskLeg ? 'PaySafe Escrow (Masked)' : leg.accountLabel}
                                                                  </span>{' '}
                                                                  <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                                                                    ({maskLeg ? 'PSF-••••' : leg.accountId})
                                                                  </span>
                                                                  {WALLET_ROLE_META[leg.accountRole as WalletVaultRole] && (
                                                                    <span className="ml-1 text-[9px] text-[var(--color-orbi-text-muted)]">
                                                                      [{WALLET_ROLE_META[leg.accountRole as WalletVaultRole].shortLabel}]
                                                                    </span>
                                                                  )}
                                                                </td>
                                                                <td className="py-1.5 px-2 font-mono text-[var(--color-orbi-text-muted)]">
                                                                  {maskLeg ? '••••' : leg.glCode}
                                                                </td>
                                                                <td className="py-1.5 px-2 text-right text-amber-700 dark:text-amber-400">
                                                                  {leg.debit > 0 ? (maskLeg ? '••••' : maskMoney(leg.debit, leg.currency)) : '—'}
                                                                </td>
                                                                <td className="py-1.5 px-2 text-right text-emerald-700 dark:text-emerald-400">
                                                                  {leg.credit > 0 ? (maskLeg ? '••••' : maskMoney(leg.credit, leg.currency)) : '—'}
                                                                </td>
                                                              </tr>
                                                            );
                                                          })}
                                                        </tbody>
                                                      </table>
                                                    </div>
                                                  </div>
                                                );
                                              })()}
                                              {post.tx.events && post.tx.events.length > 0 && (
                                                <div className="pt-2 border-t border-[var(--color-orbi-border)] space-y-1">
                                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                    Audit Trail ({post.tx.events.length})
                                                  </div>
                                                  {post.tx.events.slice(0, 3).map((ev) => (
                                                    <div key={ev.id} className="text-[11px] text-[var(--color-orbi-text-secondary)] flex items-center justify-between gap-2">
                                                      <span className="truncate">
                                                        <span className="font-mono font-semibold text-[var(--color-orbi-text)]">{ev.action}</span> · {ev.note}
                                                      </span>
                                                      <span className="text-[var(--color-orbi-text-muted)] whitespace-nowrap shrink-0">
                                                        {ev.actor} · {formatRelativeTime(ev.at)}
                                                      </span>
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                            </div>

                                            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3.5 flex flex-col justify-between gap-3">
                                              <div className="space-y-1.5 text-xs">
                                                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                  Transaction Controls
                                                </div>
                                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                                  Actor: <span className="text-[var(--color-orbi-text)]">{post.actor}</span>
                                                </div>
                                                {post.tx.fxRate && (
                                                  <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                                                    FX Rate: <span className="text-[var(--color-orbi-text)]">{post.tx.fxRate}</span>
                                                  </div>
                                                )}
                                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                                  Risk: <StatusText status={post.tx.riskLevel} />
                                                </div>
                                              </div>
                                              <div className="flex flex-wrap gap-1.5">
                                                {(post.tx.status === 'pending' || post.tx.status === 'on_hold') && (
                                                  <button
                                                    type="button"
                                                    disabled={!canSettle}
                                                    title={!canSettle ? 'Read-only: requires transaction.verify or admin.approve' : undefined}
                                                    onClick={() => handleTxControl(post.tx, 'settled')}
                                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium"
                                                  >
                                                    {post.tx.status === 'on_hold' ? 'Release' : 'Settle'}
                                                  </button>
                                                )}
                                                {(post.tx.status === 'settled' || post.tx.status === 'pending') && (
                                                  <button
                                                    type="button"
                                                    disabled={!canHold}
                                                    title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze' : undefined}
                                                    onClick={() => handleTxControl(post.tx, 'on_hold')}
                                                    className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                                  >
                                                    Hold
                                                  </button>
                                                )}
                                                {post.tx.status === 'settled' && (
                                                  <button
                                                    type="button"
                                                    disabled={!canReverse}
                                                    title={!canReverse ? 'Read-only: requires transaction.reverse' : undefined}
                                                    onClick={() => handleTxControl(post.tx, 'refunded')}
                                                    className="px-2.5 py-1.5 rounded-lg border border-sky-500/30 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 disabled:opacity-40 text-[11px] font-medium"
                                                  >
                                                    Refund
                                                  </button>
                                                )}
                                                {post.tx.status !== 'reversed' && (
                                                  <button
                                                    type="button"
                                                    disabled={!canReverse}
                                                    title={!canReverse ? 'Read-only: requires transaction.reverse' : undefined}
                                                    onClick={() => handleTxControl(post.tx, 'reversed')}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[11px] font-medium"
                                                  >
                                                    <RotateCcw className="w-3 h-3" /> Reverse
                                                  </button>
                                                )}
                                                {onOpenTransaction && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      onClose();
                                                      onOpenTransaction(post.tx.id);
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] text-[11px] font-medium"
                                                  >
                                                    <ExternalLink className="w-3 h-3" /> Open TXN
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'transactions' && (
                  <motion.div
                    key="wallet-tab-tx"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          value={txTypeFilter}
                          onChange={(e) => setTxTypeFilter(e.target.value as 'ALL' | PortalTransaction['type'])}
                          aria-label="Filter transactions by type"
                          className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
                        >
                          <option value="ALL">All Types</option>
                          <option value="deposit">Deposits</option>
                          <option value="withdrawal">Withdrawals</option>
                          <option value="transfer">Transfers (PaySafe)</option>
                          <option value="staking">Staking / Yield</option>
                          <option value="vault_shift">Vault / Pot Shift</option>
                          <option value="fx">FX Conversions</option>
                          <option value="fee">Fees</option>
                          <option value="settlement">Settlements</option>
                        </select>
                        <select
                          value={txStatusFilter}
                          onChange={(e) => setTxStatusFilter(e.target.value as 'ALL' | PortalTransaction['status'])}
                          aria-label="Filter transactions by status"
                          className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
                        >
                          <option value="ALL">All Statuses</option>
                          <option value="settled">Settled</option>
                          <option value="pending">Pending</option>
                          <option value="verified">Verified</option>
                          <option value="on_hold">On Hold</option>
                          <option value="reversed">Reversed</option>
                          <option value="refunded">Refunded</option>
                          <option value="failed">Failed</option>
                        </select>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-[var(--color-orbi-text-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeAllUserWallets}
                          onChange={(e) => setIncludeAllUserWallets(e.target.checked)}
                          className="rounded border-[var(--color-orbi-border-strong)] accent-[var(--color-orbi-accent)]"
                        />
                        Include all wallets owned by {user.name}
                      </label>
                    </div>

                    <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                              <th className="py-3 px-4">Transaction</th>
                              <th className="py-3 px-3">Type &amp; Rail</th>
                              <th className="py-3 px-3">Source (DR) → Destination (CR)</th>
                              <th className="py-3 px-3 text-right">Amount &amp; Fee</th>
                              <th className="py-3 px-3">Status</th>
                              <th className="py-3 px-3 text-right">Date</th>
                              <th className="py-3 px-4 text-right">Controls</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                            {filteredTransactions.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-12 text-center text-[var(--color-orbi-text-muted)]">
                                  No account transactions match this filter.
                                </td>
                              </tr>
                            ) : (
                              filteredTransactions.map((tx) => {
                                const isIn = tx.targetWalletId === wallet.id;
                                return (
                                  <tr key={tx.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                                    <td className="py-3 px-4 whitespace-nowrap">
                                      <CopyId value={tx.id} />
                                      <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{tx.reference}</div>
                                    </td>
                                    <td className="py-3 px-3 whitespace-nowrap">
                                      <div className="font-semibold text-[var(--color-orbi-text)] capitalize">{tx.type}</div>
                                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{tx.rail}</div>
                                    </td>
                                    <td className="py-3 px-3">
                                      <RouteFlowCell
                                        route={resolveTransactionRoute(tx, user.wallets)}
                                        maskInternalVault={!canSeeInternalVaults}
                                      />
                                      {tx.isStacked && (
                                        <span className="mt-1 inline-flex items-center gap-1 rounded border border-indigo-500/25 bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                                          <Layers className="w-2.5 h-2.5" /> Stacked
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 text-right font-numeric whitespace-nowrap">
                                      <div className={clsx('font-semibold', isIn ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-text)]')}>
                                        {isIn ? '+' : '−'}
                                        {maskMoney(tx.amount, tx.currency)}
                                      </div>
                                      {tx.fee > 0 && (
                                        <div className="text-[10px] text-[var(--color-orbi-text-muted)]">
                                          Fee {maskMoney(tx.fee, tx.currency)}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 whitespace-nowrap">
                                      <StatusText status={tx.status} />
                                      {tx.holdReason && (
                                        <div className="text-[10px] text-[var(--color-orbi-warning)] max-w-[150px] truncate mt-0.5" title={tx.holdReason}>
                                          {tx.holdReason}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 text-right font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                                      <div>{formatRelativeTime(tx.timestamp)}</div>
                                    </td>
                                    <td className="py-3 px-4 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        {(tx.status === 'pending' || tx.status === 'on_hold') && (
                                          <button
                                            type="button"
                                            disabled={!canSettle}
                                            title={!canSettle ? 'Read-only: requires transaction.verify or admin.approve' : undefined}
                                            onClick={() => handleTxControl(tx, 'settled')}
                                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium"
                                          >
                                            {tx.status === 'on_hold' ? 'Release' : 'Settle'}
                                          </button>
                                        )}
                                        {(tx.status === 'settled' || tx.status === 'pending') && (
                                          <button
                                            type="button"
                                            disabled={!canHold}
                                            title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze' : undefined}
                                            onClick={() => handleTxControl(tx, 'on_hold')}
                                            className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                          >
                                            Hold
                                          </button>
                                        )}
                                        {tx.status !== 'reversed' && (
                                          <button
                                            type="button"
                                            disabled={!canReverse}
                                            title={!canReverse ? 'Read-only: requires transaction.reverse' : undefined}
                                            onClick={() => handleTxControl(tx, 'reversed')}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[11px] font-medium"
                                          >
                                            <RotateCcw className="w-3 h-3" /> Reverse
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'holds' && (
                  <motion.div
                    key="wallet-tab-holds"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                  >
                    <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4 text-[var(--color-orbi-warning)]" />
                          <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Active Fund Holds</h3>
                        </div>
                        <span className="font-numeric text-xs font-semibold text-[var(--color-orbi-warning)]">
                          {maskMoney(wallet.heldBalance, wallet.currency)} reserved
                        </span>
                      </div>
                      {strictWalletTx.filter((t) => t.status === 'on_hold').length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--color-orbi-border)] p-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                          No transaction-level holds currently flagged on this wallet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {strictWalletTx
                            .filter((t) => t.status === 'on_hold')
                            .map((tx) => (
                              <div
                                key={tx.id}
                                className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <CopyId value={tx.id} />
                                    <span className="font-numeric text-xs font-semibold text-[var(--color-orbi-text)]">
                                      {maskMoney(tx.amount, tx.currency)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1 truncate">
                                    {tx.holdReason || 'Compliance review hold'}
                                  </div>
                                  <RouteFlowCell
                                    route={resolveTransactionRoute(tx, user.wallets)}
                                    inline
                                    showCodes={false}
                                    maskInternalVault={!canSeeInternalVaults}
                                    className="mt-1"
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={!canSettle}
                                  title={!canSettle ? 'Read-only: requires transaction.verify or admin.approve' : undefined}
                                  onClick={() => handleTxControl(tx, 'settled')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium shrink-0"
                                >
                                  Release
                                </button>
                              </div>
                            ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2 pt-2 border-t border-[var(--color-orbi-border)]">
                        <button
                          type="button"
                          disabled={!canHold || wallet.availableBalance <= 0}
                          title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze' : undefined}
                          onClick={() => handleHoldAction('HOLD')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium"
                        >
                          <PauseCircle className="w-3.5 h-3.5" /> Place Hold
                        </button>
                        {wallet.heldBalance > 0 && (
                          <button
                            type="button"
                            disabled={!canHold}
                            title={!canHold ? 'Read-only: requires wallet.freeze or admin.freeze' : undefined}
                            onClick={() => handleHoldAction('RELEASE_HOLD')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-medium"
                          >
                            <PlayCircle className="w-3.5 h-3.5" /> Release Balance Hold
                          </button>
                        )}
                      </div>
                    </section>

                    <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
                      <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Wallet Compliance &amp; Audit Notes</h3>
                      {walletNotes.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--color-orbi-border)] p-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                          No wallet-specific compliance notes recorded yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                          {walletNotes.map((n) => (
                            <div key={n.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3 text-xs">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                                <span className="font-semibold text-[var(--color-orbi-text)]">{n.author}</span>
                                <span>{formatRelativeTime(n.at)}</span>
                              </div>
                              <p className="text-[var(--color-orbi-text-secondary)] mt-1 leading-relaxed">{n.text}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

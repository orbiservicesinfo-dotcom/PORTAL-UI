import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Store,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  ActorActivityEntry,
  ActorWallet,
  AgentProfile,
  MerchantProfile,
  MerchantSettlement,
} from '../types';
import { bankingActions, ensureAgentWallets, useBankingStore } from '../lib/bankingStore';
import { resolveActorActivityRoute, resolveSettlementRoute, type DoubleEntryRoute } from '../lib/doubleEntry';
import { downloadActorLedgerPdf, downloadAgentTransactionsPdf } from '../lib/pdfExport';
import { useAuth } from '../lib/auth';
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
import { resolveActivityVisual } from './ui/profileThemes';
import { RouteFlowCell } from './ui/RouteFlowCell';

export interface ActorWalletLedgerModalProps {
  actorType: 'AGENT' | 'MERCHANT' | null;
  actorId: string | null;
  walletId: string | null;
  onClose: () => void;
  onOpenProfile?: (actorId: string) => void;
}

type WorkspaceTab = 'ledger' | 'transactions' | 'holds';
type LedgerDirectionFilter = 'ALL' | 'CR' | 'DR' | 'FEE' | 'HOLD';

interface ResolvedAccount {
  accountId: string;
  label: string;
  glCode: string;
  glName: string;
  category: string;
}

interface UnifiedActivityRow {
  id: string;
  sourceType: 'ACTIVITY' | 'SETTLEMENT';
  kind: string;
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
  rawActivity?: ActorActivityEntry;
  rawSettlement?: MerchantSettlement;
}

interface ActorLedgerPosting {
  id: string;
  row: UnifiedActivityRow;
  timestamp: string;
  reference: string;
  direction: 'CR' | 'DR' | 'HOLD' | 'RELEASE';
  isFeeLeg: boolean;
  debitAmount: number;
  creditAmount: number;
  currency: string;
  runningBalance: number;
  source: ResolvedAccount;
  destination: ResolvedAccount;
  description: string;
  actor: string;
  status: UnifiedActivityRow['status'];
}

const MASK = '••••••';

function getWalletGl(actorType: 'AGENT' | 'MERCHANT', wallet: ActorWallet): ResolvedAccount {
  if (actorType === 'MERCHANT') {
    const isReserve = wallet.label.toLowerCase().includes('reserve') || wallet.label.toLowerCase().includes('hold');
    return {
      accountId: wallet.id,
      label: `${wallet.label} (${wallet.currency})`,
      glCode: isReserve ? '2030' : '2020',
      glName: isReserve ? 'Escrow & Safeguarding Holds' : 'Merchant Settlement Payables',
      category: isReserve ? 'Merchant Reserve' : 'Merchant Clearing Wallet',
    };
  }
  const isComm = wallet.id.endsWith('-COM') || wallet.label.toLowerCase().includes('commission');
  if (isComm) {
    return {
      accountId: wallet.id,
      label: `${wallet.label} (${wallet.currency})`,
      glCode: '2060',
      glName: 'Third-Party & Partner Commission Payables',
      category: 'Agent Commission Wallet',
    };
  }
  return {
    accountId: wallet.id,
    label: `${wallet.label} (${wallet.currency})`,
    glCode: '2040',
    glName: 'Agent Float Obligations',
    category: 'Agent Float / Collection Wallet',
  };
}

function resolveContraAccount(
  actorType: 'AGENT' | 'MERCHANT',
  row: UnifiedActivityRow,
  wallet: ActorWallet
): ResolvedAccount {
  const cpLower = row.counterparty.toLowerCase();

  if (row.kind === 'CHARGEBACK_HOLD' || (row.kind === 'WALLET_ADJUST' && row.status === 'ON_HOLD')) {
    return {
      accountId: 'SYS-HOLD-2030',
      label: 'Escrow & Ring-Fenced Hold Reserve',
      glCode: '2030',
      glName: 'Escrow & Safeguarding Holds',
      category: 'Compliance / Chargeback Hold',
    };
  }
  if (row.kind === 'CHECKOUT') {
    return {
      accountId: 'ACQ-PAYSAFE-1030',
      label: cpLower.includes('card') ? 'Card Acquiring Settlement Float' : 'Checkout Acquiring Pool',
      glCode: '1030',
      glName: 'Paysafe / Acquirer Settlement Float',
      category: 'Merchant Acquiring',
    };
  }
  if (row.kind === 'SETTLEMENT') {
    if (cpLower.includes('sepa') || row.currency === 'EUR') {
      return {
        accountId: 'CLR-SEPA-1020',
        label: 'SEPA RT1 Clearing Nostro',
        glCode: '1020',
        glName: 'Safeguarding Cash — SEPA RT1 Clearing',
        category: 'Settlement Payout Rail',
      };
    }
    return {
      accountId: 'CLR-FEDNOW-1010',
      label: 'FedNow / Treasury Settlement Cash',
      glCode: '1010',
      glName: 'Safeguarding Cash — FedNow / Treasury',
      category: 'Settlement Payout Rail',
    };
  }
  if (row.kind === 'REFUND') {
    return {
      accountId: 'ACQ-REFUND-1030',
      label: 'Acquirer Refund Clearing',
      glCode: '1030',
      glName: 'Paysafe / Acquirer Settlement Float',
      category: 'Customer Refund',
    };
  }
  if (row.kind === 'FLOAT_TOPUP' || row.kind === 'FLOAT_RECLAIM') {
    return {
      accountId: 'SYS-TREASURY-1010',
      label: 'ORBI Treasury Float Control Pool',
      glCode: '1010',
      glName: 'Safeguarding Cash — FedNow / Treasury',
      category: 'Treasury Float Rebalance',
    };
  }
  if (row.kind === 'CASH_IN' || row.kind === 'CASH_OUT') {
    return {
      accountId: 'SYS-CUST-2010',
      label: row.kind === 'CASH_IN' ? 'Customer Cash Deposit Clearing' : 'Customer Cash Withdrawal Clearing',
      glCode: '2010',
      glName: 'Customer Wallet Liability Pool',
      category: row.kind === 'CASH_IN' ? 'Field Cash-In' : 'Field Cash-Out',
    };
  }
  if (row.kind === 'COMMISSION_PAYOUT') {
    return {
      accountId: 'SYS-COMM-2060',
      label: 'Partner Commission Payable Pool',
      glCode: '2060',
      glName: 'Third-Party & Partner Commission Payables',
      category: 'Commission Settlement',
    };
  }
  if (row.direction === 'INTERNAL' && row.counterparty.includes('→')) {
    return {
      accountId: 'INT-SWEEP',
      label: row.counterparty,
      glCode: actorType === 'AGENT' ? '2040' : '2020',
      glName: actorType === 'AGENT' ? 'Agent Float Obligations' : 'Merchant Settlement Payables',
      category: 'Internal Wallet Sweep',
    };
  }
  if (row.note?.toLowerCase().includes('release hold')) {
    return {
      accountId: 'SYS-HOLD-2030',
      label: 'Escrow & Ring-Fenced Hold Reserve',
      glCode: '2030',
      glName: 'Escrow & Safeguarding Holds',
      category: 'Hold Release',
    };
  }
  return {
    accountId: 'SYS-TREASURY-1010',
    label: `ORBI Treasury Control (${wallet.currency})`,
    glCode: '1010',
    glName: 'Safeguarding Cash — FedNow / Treasury',
    category: 'Treasury Adjustment',
  };
}

function resolveFeeAccount(actorType: 'AGENT' | 'MERCHANT'): ResolvedAccount {
  if (actorType === 'MERCHANT') {
    return {
      accountId: 'SYS-REV-4010',
      label: 'Payment Rail & Transfer Fee Revenue',
      glCode: '4010',
      glName: 'Payment Rail & Transfer Fee Revenue',
      category: 'Acquiring Fee Revenue',
    };
  }
  return {
    accountId: 'SYS-EXP-5010',
    label: 'Agent Commission & Clearing Expense',
    glCode: '5010',
    glName: 'Clearing & Network Rail Expenses',
    category: 'Commission Accrual',
  };
}

function isRowLinkedToWallet(
  actorType: 'AGENT' | 'MERCHANT',
  row: UnifiedActivityRow,
  wallet: ActorWallet,
  ownerWallets: ActorWallet[]
): boolean {
  const wId = wallet.id.toLowerCase();
  const wLabel = wallet.label.toLowerCase();
  const cp = row.counterparty.toLowerCase();
  const note = (row.note || '').toLowerCase();

  if (cp.includes(wId) || note.includes(wId) || cp.includes(wLabel)) return true;

  if (actorType === 'AGENT') {
    const isFloat = wallet.id.endsWith('-FLT') || wLabel.includes('float');
    const isComm = wallet.id.endsWith('-COM') || wLabel.includes('commission');
    if (isComm && row.kind === 'COMMISSION_PAYOUT') return true;
    if (isFloat && (row.kind === 'FLOAT_TOPUP' || row.kind === 'FLOAT_RECLAIM' || row.kind === 'CASH_IN' || row.kind === 'CASH_OUT')) {
      return true;
    }
    if (row.currency === wallet.currency && ownerWallets.length === 1) return true;
    return false;
  }

  // Merchant: settlement/checkout/refund/chargeback default to primary clearing wallet matching currency
  const primaryForCurrency = ownerWallets.find((w) => w.currency === row.currency) || ownerWallets[0];
  if (row.kind === 'CHARGEBACK_HOLD') {
    const reserve = ownerWallets.find((w) => w.label.toLowerCase().includes('reserve'));
    if (reserve) return reserve.id === wallet.id;
  }
  return primaryForCurrency?.id === wallet.id;
}

export function ActorWalletLedgerModal({
  actorType,
  actorId,
  walletId,
  onClose,
  onOpenProfile,
}: ActorWalletLedgerModalProps) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const balancesHidden = useMaskBalances();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerDirectionFilter>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<'ALL' | UnifiedActivityRow['status']>('ALL');
  const [txKindFilter, setTxKindFilter] = useState<string>('ALL');
  const [includeAllOwnerRecords, setIncludeAllOwnerRecords] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);

  const operator = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'CUSTOMER_CARE';

  const canManageFloat = hasPermission('agent.float.manage');
  const canSettle = hasPermission('merchant.settlement');
  const canCredit =
    hasPermission('wallet.credit') ||
    hasPermission('institutional_account.write') ||
    (actorType === 'AGENT' && canManageFloat);
  const canDebit =
    hasPermission('wallet.debit') ||
    hasPermission('institutional_account.write') ||
    (actorType === 'AGENT' && canManageFloat);
  const canFreeze =
    hasPermission('wallet.freeze') ||
    hasPermission('user.freeze') ||
    (actorType === 'AGENT' && canManageFloat);
  const canReverse =
    hasPermission('transaction.reverse') || canFreeze || canManageFloat || canSettle;

  const isOpen = Boolean(actorType && actorId && walletId);

  const agentOwner: AgentProfile | null = useMemo(() => {
    if (actorType !== 'AGENT' || !actorId) return null;
    const found = store.agents.find((a) => a.id === actorId);
    return found ? ensureAgentWallets(found) : null;
  }, [actorType, actorId, store.agents]);

  const merchantOwner: MerchantProfile | null = useMemo(() => {
    if (actorType !== 'MERCHANT' || !actorId) return null;
    return store.merchants.find((m) => m.id === actorId) || null;
  }, [actorType, actorId, store.merchants]);

  const ownerWallets: ActorWallet[] = useMemo(() => {
    if (actorType === 'AGENT') return agentOwner?.wallets ?? [];
    if (actorType === 'MERCHANT') return merchantOwner?.wallets ?? [];
    return [];
  }, [actorType, agentOwner, merchantOwner]);

  const wallet: ActorWallet | null = useMemo(
    () => (walletId ? ownerWallets.find((w) => w.id === walletId) || null : null),
    [ownerWallets, walletId]
  );

  const ownerName = actorType === 'AGENT' ? agentOwner?.name || '' : merchantOwner?.businessName || '';
  const ownerCode = actorType === 'AGENT' ? agentOwner?.agentCode || actorId || '' : merchantOwner?.id || actorId || '';
  const ownerMeta =
    actorType === 'AGENT' && agentOwner
      ? `${agentOwner.tier.replace(/_/g, ' ')} · ${agentOwner.region}, ${agentOwner.country} · Risk ${agentOwner.riskLevel}`
      : merchantOwner
      ? `KYB ${merchantOwner.kybStatus.replace(/_/g, ' ')} · ${merchantOwner.settlementSchedule} · Risk ${merchantOwner.riskLevel}`
      : '';

  useEffect(() => {
    if (!isOpen) {
      setExpandedWorkspace(false);
      setExpandedRowId(null);
      return;
    }
    setActiveTab('ledger');
    setLedgerFilter('ALL');
    setTxStatusFilter('ALL');
    setTxKindFilter('ALL');
    setIncludeAllOwnerRecords(false);
    setSearch('');
    setExpandedRowId(null);
  }, [isOpen, walletId, actorId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, expandedWorkspace, onClose]);

  const maskMoney = (amount: number, currency: string, compact = false) =>
    balancesHidden ? MASK : formatMoney(amount, currency, compact);

  // Build unified records belonging to this Agent or Merchant
  const allOwnerRows = useMemo<UnifiedActivityRow[]>(() => {
    if (!actorType || !actorId) return [];
    const list: UnifiedActivityRow[] = [];

    for (const act of store.actorActivities) {
      if (act.actorType !== actorType || act.actorId !== actorId) continue;
      list.push({
        id: act.id,
        sourceType: 'ACTIVITY',
        kind: act.kind,
        direction: act.direction,
        amount: act.amount,
        fee: act.fee,
        currency: act.currency,
        counterparty: act.counterparty,
        reference: act.reference,
        status: act.status,
        actor: act.actor,
        actorRole: act.actorRole,
        timestamp: act.timestamp,
        note: act.note,
        rawActivity: act,
      });
    }

    if (actorType === 'MERCHANT') {
      for (const stl of store.merchantSettlements) {
        if (stl.merchantId !== actorId) continue;
        // Skip duplicate if an activity already references this settlement batch
        if (list.some((x) => x.reference === stl.id)) continue;
        list.push({
          id: stl.id,
          sourceType: 'SETTLEMENT',
          kind: 'SETTLEMENT',
          direction: 'OUT',
          amount: stl.netAmount,
          fee: stl.feeAmount,
          currency: stl.currency,
          counterparty: `${stl.rail} Settlement (${stl.periodLabel})`,
          reference: stl.id,
          status: stl.status,
          actor: 'Settlement Engine',
          actorRole: 'SYSTEM',
          timestamp: stl.settledAt || stl.createdAt,
          note: stl.note || `${stl.txCount} cleared transactions · Gross ${formatMoney(stl.grossAmount, stl.currency)}`,
          rawSettlement: stl,
        });
      }
    }

    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [actorType, actorId, store.actorActivities, store.merchantSettlements]);

  // Strict wallet-scoped rows for double-entry ledger & running balance reconciliation
  const strictWalletRows = useMemo(() => {
    if (!actorType || !wallet) return [];
    return allOwnerRows.filter((r) => isRowLinkedToWallet(actorType, r, wallet, ownerWallets));
  }, [actorType, wallet, allOwnerRows, ownerWallets]);

  const visibleTransactionRows = includeAllOwnerRecords ? allOwnerRows : strictWalletRows;

  // Build double-entry ledger postings with explicit debit/credit sources, GL codes, & reconciled running balance
  const ledgerPostings = useMemo<ActorLedgerPosting[]>(() => {
    if (!actorType || !wallet) return [];
    const walletGl = getWalletGl(actorType, wallet);
    const feeGl = resolveFeeAccount(actorType);
    const currentTotal = Number((wallet.availableBalance + wallet.heldBalance).toFixed(2));
    const postings: ActorLedgerPosting[] = [];
    let running = currentTotal;

    for (const row of strictWalletRows) {
      const contra = resolveContraAccount(actorType, row, wallet);
      const isHoldMove =
        row.kind === 'CHARGEBACK_HOLD' ||
        (row.kind === 'WALLET_ADJUST' && (row.status === 'ON_HOLD' || Boolean(row.note?.toLowerCase().includes('release hold'))));
      const affectsBalance = row.status !== 'REVERSED';

      const noteLower = (row.note || '').toLowerCase();
      const isCredit =
        row.direction === 'IN' ||
        (row.direction === 'INTERNAL' && row.counterparty.includes('→') && row.counterparty.toLowerCase().endsWith(wallet.label.toLowerCase())) ||
        noteLower.includes('release hold');

      const isHoldPlace = isHoldMove && !noteLower.includes('release hold');
      const isHoldRelease = isHoldMove && noteLower.includes('release hold');

      // Sub-posting for acquiring fee / agent commission accrual
      if (row.fee > 0 && affectsBalance) {
        const feeBal = running;
        postings.push({
          id: `${row.id}-FEE`,
          row,
          timestamp: row.timestamp,
          reference: `${row.reference}-F`,
          direction: actorType === 'MERCHANT' ? 'DR' : 'CR',
          isFeeLeg: true,
          debitAmount: actorType === 'MERCHANT' ? row.fee : 0,
          creditAmount: actorType === 'AGENT' ? row.fee : 0,
          currency: row.currency,
          runningBalance: feeBal,
          source: actorType === 'MERCHANT' ? walletGl : feeGl,
          destination: actorType === 'MERCHANT' ? feeGl : walletGl,
          description:
            actorType === 'MERCHANT'
              ? `Processing fee deducted on ${row.reference}`
              : `Commission accrued on ${row.reference} (${row.kind.replace(/_/g, ' ')})`,
          actor: actorType === 'MERCHANT' ? 'Fee Engine' : 'Commission Engine',
          status: row.status,
        });
        if (row.currency === wallet.currency) {
          running =
            actorType === 'MERCHANT'
              ? Number((running + row.fee).toFixed(2))
              : Number((running - row.fee).toFixed(2));
        }
      }

      const direction: ActorLedgerPosting['direction'] = isHoldPlace
        ? 'HOLD'
        : isHoldRelease
        ? 'RELEASE'
        : isCredit
        ? 'CR'
        : 'DR';

      const source = direction === 'CR' || direction === 'RELEASE' ? contra : walletGl;
      const destination = direction === 'CR' || direction === 'RELEASE' ? walletGl : contra;

      postings.push({
        id: `${row.id}-MAIN`,
        row,
        timestamp: row.timestamp,
        reference: row.reference,
        direction,
        isFeeLeg: false,
        debitAmount: direction === 'DR' || direction === 'HOLD' ? row.amount : 0,
        creditAmount: direction === 'CR' || direction === 'RELEASE' ? row.amount : 0,
        currency: wallet.currency,
        runningBalance: running,
        source,
        destination,
        description: row.note || `${row.kind.replace(/_/g, ' ')} · ${row.counterparty}`,
        actor: row.actor,
        status: row.status,
      });

      if (affectsBalance && !isHoldMove && row.currency === wallet.currency) {
        if (direction === 'CR') {
          running = Number((running - row.amount).toFixed(2));
        } else if (direction === 'DR') {
          running = Number((running + row.amount).toFixed(2));
        }
      }
    }

    return postings;
  }, [actorType, wallet, strictWalletRows]);

  const ledgerStats = useMemo(() => {
    const totalCredits = ledgerPostings
      .filter((p) => p.direction === 'CR' && p.status !== 'REVERSED')
      .reduce((s, p) => s + p.creditAmount, 0);
    const totalDebits = ledgerPostings
      .filter((p) => p.direction === 'DR' && p.status !== 'REVERSED')
      .reduce((s, p) => s + p.debitAmount, 0);
    const totalFees = ledgerPostings
      .filter((p) => p.isFeeLeg)
      .reduce((s, p) => s + (p.debitAmount || p.creditAmount), 0);
    const holdCount = strictWalletRows.filter((r) => r.status === 'ON_HOLD').length;
    return { totalCredits, totalDebits, totalFees, holdCount };
  }, [ledgerPostings, strictWalletRows]);

  const walletAuditEvents = useMemo(() => {
    if (!wallet || !actorId) return [];
    const wId = wallet.id.toLowerCase();
    const oId = actorId.toLowerCase();
    return store.auditEvents
      .filter((ev) => {
        const target = (ev.targetId || '').toLowerCase();
        const summary = (ev.summary || '').toLowerCase();
        return target === wId || target === oId || summary.includes(wId);
      })
      .slice(0, 30);
  }, [store.auditEvents, wallet, actorId]);

  const q = search.trim().toLowerCase();

  const filteredLedger = useMemo(
    () =>
      ledgerPostings.filter((p) => {
        if (ledgerFilter === 'CR' && p.direction !== 'CR') return false;
        if (ledgerFilter === 'DR' && p.direction !== 'DR') return false;
        if (ledgerFilter === 'FEE' && !p.isFeeLeg) return false;
        if (ledgerFilter === 'HOLD' && p.direction !== 'HOLD' && p.direction !== 'RELEASE' && p.status !== 'ON_HOLD') {
          return false;
        }
        if (!q) return true;
        return (
          p.reference.toLowerCase().includes(q) ||
          p.row.id.toLowerCase().includes(q) ||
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

  const uniqueKinds = useMemo(
    () => Array.from(new Set(visibleTransactionRows.map((r) => r.kind))),
    [visibleTransactionRows]
  );

  const filteredTransactions = useMemo(
    () =>
      visibleTransactionRows.filter((r) => {
        if (txStatusFilter !== 'ALL' && r.status !== txStatusFilter) return false;
        if (txKindFilter !== 'ALL' && r.kind !== txKindFilter) return false;
        if (!q) return true;
        return (
          r.id.toLowerCase().includes(q) ||
          r.reference.toLowerCase().includes(q) ||
          r.counterparty.toLowerCase().includes(q) ||
          r.kind.toLowerCase().includes(q) ||
          (r.note || '').toLowerCase().includes(q) ||
          r.actor.toLowerCase().includes(q)
        );
      }),
    [visibleTransactionRows, txStatusFilter, txKindFilter, q]
  );

  // ---------- Handlers ----------
  const handleAdjust = async (direction: 'CREDIT' | 'DEBIT') => {
    if (!actorType || !actorId || !wallet) return;
    const values = await openForm({
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${wallet.label}`,
      description: `${ownerName} · ${wallet.id} (Available ${formatMoney(wallet.availableBalance, wallet.currency)})`,
      confirmLabel: direction === 'CREDIT' ? 'Post Credit' : 'Post Debit',
      tone: direction === 'DEBIT' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${wallet.currency})`, type: 'number', placeholder: '1000.00', required: true },
        { name: 'reason', label: 'Audit Reason / Source Note', type: 'textarea', placeholder: 'Describe funding source, reconciliation ref, or mandate…', required: true },
      ],
    });
    if (!values) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive adjustment amount.');
      return;
    }
    if (actorType === 'AGENT') {
      bankingActions.adjustAgentWallet({
        agentId: actorId,
        walletId: wallet.id,
        direction,
        amount,
        reason: values.reason,
        actor: operator,
        role,
      });
    } else {
      bankingActions.adjustMerchantWallet({
        merchantId: actorId,
        walletId: wallet.id,
        direction,
        amount,
        reason: values.reason,
        actor: operator,
        role,
      });
    }
    toast(
      `Wallet ${direction === 'CREDIT' ? 'credited' : 'debited'}`,
      'success',
      `${formatMoney(amount, wallet.currency)} posted to ${wallet.label}.`
    );
  };

  const handleHoldAction = async (action: 'HOLD' | 'RELEASE_HOLD') => {
    if (!actorType || !actorId || !wallet) return;
    const maxAmt = action === 'HOLD' ? wallet.availableBalance : wallet.heldBalance;
    if (maxAmt <= 0) return;
    const values = await openForm({
      title: action === 'HOLD' ? `Place hold on ${wallet.label}` : `Release hold on ${wallet.label}`,
      description: `${ownerName} · Available ${formatMoney(wallet.availableBalance, wallet.currency)} · Held ${formatMoney(wallet.heldBalance, wallet.currency)}`,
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
          placeholder: action === 'HOLD' ? 'Chargeback reserve, reconciliation hold, or review…' : 'Clearance ticket or compliance release…',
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
    if (actorType === 'AGENT') {
      bankingActions.adjustAgentWallet({
        agentId: actorId,
        walletId: wallet.id,
        direction: action,
        amount,
        reason: values.reason,
        actor: operator,
        role,
      });
    } else {
      bankingActions.holdMerchantWalletFunds({
        merchantId: actorId,
        walletId: wallet.id,
        action,
        amount,
        reason: values.reason,
        actor: operator,
        role,
      });
    }
    toast(
      action === 'HOLD' ? 'Funds placed on hold' : 'Hold released',
      action === 'HOLD' ? 'warning' : 'success',
      `${formatMoney(Math.min(amount, maxAmt), wallet.currency)} updated on ${wallet.id}.`
    );
  };

  const handleToggleWalletStatus = async () => {
    if (!actorType || !actorId || !wallet) return;
    const next: 'ACTIVE' | 'FROZEN' = wallet.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    const res = await confirm({
      title: `${next === 'FROZEN' ? 'Freeze' : 'Unfreeze'} ${wallet.label} (${wallet.id})`,
      description:
        next === 'FROZEN'
          ? `Immediately blocks outbound debits and sweeps on ${ownerName}'s ${wallet.label}.`
          : `Restores normal ledger activity on ${ownerName}'s ${wallet.label}.`,
      confirmLabel: next === 'FROZEN' ? 'Freeze Wallet' : 'Unfreeze Wallet',
      tone: next === 'FROZEN' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    if (actorType === 'AGENT') {
      bankingActions.updateAgentWalletStatus({
        agentId: actorId,
        walletId: wallet.id,
        status: next,
        reason: res.reason,
        actor: operator,
        role,
      });
    } else {
      bankingActions.updateMerchantWalletStatus({
        merchantId: actorId,
        walletId: wallet.id,
        status: next,
        reason: res.reason,
        actor: operator,
        role,
      });
    }
    toast(`Wallet ${next === 'FROZEN' ? 'frozen' : 'unfrozen'}`, next === 'FROZEN' ? 'warning' : 'success', wallet.label);
  };

  const handleSweepTransfer = async () => {
    if (actorType !== 'AGENT' || !actorId || !wallet) return;
    const targets = ownerWallets.filter((w) => w.id !== wallet.id && w.status === 'ACTIVE');
    if (targets.length === 0) {
      toast('No active destination wallet', 'warning', 'Create or unfreeze another wallet on this agent first.');
      return;
    }
    const res = await openForm({
      title: `Transfer from ${wallet.label}`,
      description: `${ownerName} · Available ${formatMoney(wallet.availableBalance, wallet.currency)}. Same-agent internal sweep.`,
      confirmLabel: 'Execute Sweep',
      fields: [
        {
          name: 'toWalletId',
          label: 'Destination Wallet',
          type: 'select',
          options: targets.map((t) => ({
            label: `${t.label} (${t.currency} · ${formatMoney(t.availableBalance, t.currency)})`,
            value: t.id,
          })),
          required: true,
        },
        {
          name: 'amount',
          label: `Amount (${wallet.currency})`,
          type: 'number',
          placeholder: String(Math.min(wallet.availableBalance, 1000)),
          required: true,
        },
        {
          name: 'reason',
          label: 'Transfer Reason',
          type: 'textarea',
          placeholder: 'e.g. Sweep accrued commission into service float…',
          required: true,
        },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive transfer amount.');
      return;
    }
    bankingActions.transferAgentWallet({
      agentId: actorId,
      fromWalletId: wallet.id,
      toWalletId: res.toWalletId,
      amount,
      reason: res.reason,
      actor: operator,
      role,
    });
    toast('Wallet sweep completed', 'success', `${formatMoney(amount, wallet.currency)} transferred on ${ownerName}.`);
  };

  const handleRowControl = async (
    row: UnifiedActivityRow,
    nextStatus: 'SETTLED' | 'ON_HOLD' | 'REVERSED'
  ) => {
    const labelMap = {
      SETTLED: row.status === 'ON_HOLD' ? 'Release hold' : 'Settle entry',
      ON_HOLD: 'Place on hold',
      REVERSED: 'Reverse entry',
    };
    const res = await confirm({
      title: `${labelMap[nextStatus]} — ${row.reference}`,
      description: `${ownerName} · ${formatMoney(row.amount, row.currency)} (${row.kind.replace(/_/g, ' ')})`,
      confirmLabel: labelMap[nextStatus],
      tone: nextStatus === 'REVERSED' ? 'danger' : nextStatus === 'ON_HOLD' ? 'warning' : 'primary',
      requireReason: nextStatus !== 'SETTLED' || row.sourceType === 'ACTIVITY',
    });
    if (!res.confirmed) return;

    if (row.sourceType === 'ACTIVITY' && actorType === 'AGENT') {
      bankingActions.updateAgentActivityStatus({
        activityId: row.id,
        status: nextStatus,
        reason: res.reason,
        actor: operator,
        role,
      });
      toast(`Entry ${nextStatus.toLowerCase().replace('_', ' ')}`, nextStatus === 'REVERSED' ? 'warning' : 'success', row.reference);
      return;
    }

    if (row.sourceType === 'SETTLEMENT') {
      if (nextStatus === 'SETTLED') {
        bankingActions.settleMerchantBatch(row.id, operator, role);
      } else {
        bankingActions.updateSettlementStatus(row.id, nextStatus, res.reason, operator, role);
      }
      toast(`Settlement ${nextStatus.toLowerCase().replace('_', ' ')}`, nextStatus === 'REVERSED' ? 'warning' : 'success', row.reference);
    }
  };

  const handleExportCsv = () => {
    if (!wallet || !actorType) return;
    const safeActorType = actorType;
    if (activeTab === 'ledger') {
      downloadCsv(
        `orbi-${safeActorType.toLowerCase()}-wallet-ledger-${wallet.id}.csv`,
        ['PostingID', 'Reference', 'Timestamp', 'Direction', 'DebitSourceAccount', 'DebitGL', 'CreditDestAccount', 'CreditGL', 'Debit', 'Credit', 'Currency', 'RunningBalance', 'Status', 'Description', 'Actor'],
        filteredLedger.map((p) => [
          p.id,
          p.reference,
          p.timestamp,
          p.direction,
          `${p.source.accountId} (${p.source.label})`,
          p.source.glCode,
          `${p.destination.accountId} (${p.destination.label})`,
          p.destination.glCode,
          p.debitAmount || '',
          p.creditAmount || '',
          p.currency,
          p.runningBalance,
          p.status,
          p.description,
          p.actor,
        ])
      );
    } else {
      const resolveRowRoute = (r: UnifiedActivityRow): DoubleEntryRoute => {
        if (r.rawActivity) return resolveActorActivityRoute(r.rawActivity);
        if (r.rawSettlement) return resolveSettlementRoute(r.rawSettlement);
        const walletGl = getWalletGl(safeActorType, wallet);
        const contra = resolveContraAccount(safeActorType, r, wallet);
        const isCredit = r.direction === 'IN';
        return {
          debit: isCredit
            ? { label: contra.label, accountId: contra.accountId, glCode: contra.glCode }
            : { label: walletGl.label, accountId: walletGl.accountId, glCode: walletGl.glCode },
          credit: isCredit
            ? { label: walletGl.label, accountId: walletGl.accountId, glCode: walletGl.glCode }
            : { label: contra.label, accountId: contra.accountId, glCode: contra.glCode },
        };
      };
      downloadCsv(
        `orbi-${actorType?.toLowerCase()}-wallet-transactions-${wallet.id}.csv`,
        ['ID', 'Reference', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Actor', 'Timestamp', 'Note'],
        filteredTransactions.map((r) => {
          const route = resolveRowRoute(r);
          return [
            r.id,
            r.reference,
            r.kind,
            r.direction,
            `${route.debit.label} (${route.debit.accountId} · GL ${route.debit.glCode})`,
            `${route.credit.label} (${route.credit.accountId} · GL ${route.credit.glCode})`,
            r.counterparty,
            r.amount,
            r.fee,
            r.currency,
            r.status,
            r.actor,
            r.timestamp,
            r.note || '',
          ];
        })
      );
    }
    toast('CSV exported', 'info', `Downloaded ${wallet.id} ${activeTab} statement.`);
  };

  const handleExportPdf = () => {
    if (!wallet || !actorType) return;
    const isAgent = actorType === 'AGENT';
    if (activeTab === 'transactions' && isAgent) {
      downloadAgentTransactionsPdf({
        title: `${ownerName} — ${wallet.label}`,
        subtitle: `${ownerCode} · ${wallet.id} · Account Transactions (${filteredTransactions.length})`,
        filename: `orbi-agent-wallet-tx-${wallet.id}.pdf`,
        summaryItems: [
          { label: 'Available', value: formatMoney(wallet.availableBalance, wallet.currency) },
          { label: 'Held', value: formatMoney(wallet.heldBalance, wallet.currency) },
          { label: 'Total Credits', value: formatMoney(ledgerStats.totalCredits, wallet.currency) },
          { label: 'Total Debits', value: formatMoney(ledgerStats.totalDebits, wallet.currency) },
        ],
        entries: filteredTransactions
          .map((r) => r.rawActivity)
          .filter((a): a is ActorActivityEntry => Boolean(a)),
      });
    } else {
      downloadActorLedgerPdf({
        title: `${ownerName} — ${wallet.label} Ledger`,
        subtitle: `${actorType} · ${ownerCode} · Wallet ${wallet.id} · ${wallet.accountRef}`,
        filename: `orbi-${actorType.toLowerCase()}-ledger-${wallet.id}.pdf`,
        accentColor: isAgent ? [16, 185, 129] : [11, 87, 208],
        summaryItems: [
          { label: 'Available Balance', value: formatMoney(wallet.availableBalance, wallet.currency) },
          { label: 'Held / Reserve', value: formatMoney(wallet.heldBalance, wallet.currency) },
          { label: 'Total Credits (CR)', value: formatMoney(ledgerStats.totalCredits, wallet.currency) },
          { label: 'Total Debits (DR)', value: formatMoney(ledgerStats.totalDebits, wallet.currency) },
        ],
        postings: filteredLedger.map((p) => ({
          reference: p.reference,
          timestamp: p.timestamp,
          direction: p.direction,
          debitSourceLabel: `${p.source.label} (${p.source.accountId})`,
          debitSourceGl: `${p.source.glCode} ${p.source.glName}`,
          creditDestLabel: `${p.destination.label} (${p.destination.accountId})`,
          creditDestGl: `${p.destination.glCode} ${p.destination.glName}`,
          debitAmount: p.debitAmount,
          creditAmount: p.creditAmount,
          currency: p.currency,
          runningBalance: p.runningBalance,
          status: p.status,
          description: p.description,
        })),
      });
    }
    toast('PDF exported', 'success', `Downloaded ${wallet.id} ledger PDF statement.`);
  };

  const isAgent = actorType === 'AGENT';
  const walletGl = actorType && wallet ? getWalletGl(actorType, wallet) : null;
  const canSweep = isAgent && ownerWallets.length >= 2 && wallet?.status === 'ACTIVE' && (wallet?.availableBalance ?? 0) > 0;

  return (
    <AnimatePresence>
      {isOpen && wallet && actorType && (
        <div className={clsx('fixed inset-0 z-[95] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-5')}>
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
            aria-label={`${ownerName} ${wallet.label} Account Ledger`}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={ORBI_SPRING}
            className={clsx(
              'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
              expandedWorkspace
                ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                : 'max-w-6xl max-h-[92vh] rounded-2xl border border-[var(--color-orbi-border)]'
            )}
          >
            {/* Header Banner */}
            <div
              className={clsx(
                'px-6 py-5 text-white shrink-0 bg-gradient-to-r',
                isAgent
                  ? 'from-slate-900 via-emerald-950 to-slate-900'
                  : 'from-slate-900 via-blue-950 to-slate-900'
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-13 h-13 rounded-2xl bg-white/12 border border-white/25 flex flex-col items-center justify-center shrink-0">
                    {isAgent ? (
                      <Wallet className="w-5 h-5 text-emerald-300" />
                    ) : (
                      <Store className="w-5 h-5 text-sky-300" />
                    )}
                    <span className="text-[10px] font-mono font-bold tracking-wider mt-0.5">{wallet.currency}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold tracking-tight truncate">{ownerName}</h2>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                        {wallet.label}
                      </span>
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
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                      <span className="font-mono">Wallet: {wallet.id}</span>
                      <span className="font-mono">Ref: {wallet.accountRef}</span>
                      {walletGl && (
                        <span className="font-mono">GL {walletGl.glCode} · {walletGl.glName}</span>
                      )}
                    </div>
                    {ownerMeta && (
                      <div className="mt-0.5 text-[11px] text-white/65">{ownerMeta}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 shrink-0">
                  <div className="hidden md:block text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70">Total Ledger Balance</div>
                    <div className="text-xl font-bold font-numeric tracking-tight">
                      {maskMoney(wallet.availableBalance + wallet.heldBalance, wallet.currency)}
                    </div>
                    <div className="text-[11px] text-white/75 font-numeric">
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
                      aria-label="Close account ledger"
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
                <button
                  type="button"
                  disabled={!canCredit || wallet.status === 'FROZEN'}
                  onClick={() => handleAdjust('CREDIT')}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap',
                    isAgent ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)]'
                  )}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" /> Credit Wallet
                </button>
                <button
                  type="button"
                  disabled={!canDebit || wallet.status === 'FROZEN' || wallet.availableBalance <= 0}
                  onClick={() => handleAdjust('DEBIT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-500" /> Debit Wallet
                </button>
                <button
                  type="button"
                  disabled={!canFreeze || wallet.availableBalance <= 0}
                  onClick={() => handleHoldAction('HOLD')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                >
                  <PauseCircle className="w-3.5 h-3.5" /> Place Hold
                </button>
                {wallet.heldBalance > 0 && (
                  <button
                    type="button"
                    disabled={!canFreeze}
                    onClick={() => handleHoldAction('RELEASE_HOLD')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-400 hover:bg-sky-500/15 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                  >
                    <PlayCircle className="w-3.5 h-3.5" /> Release Hold
                  </button>
                )}
                {isAgent && ownerWallets.length >= 2 && (
                  <button
                    type="button"
                    disabled={!canSweep || (!canManageFloat && !canDebit)}
                    onClick={handleSweepTransfer}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" /> Sweep
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canFreeze}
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
                {onOpenProfile && actorId && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfile(actorId);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> {isAgent ? 'Agent Profile' : 'Merchant Profile'}
                  </button>
                )}
                <ExportButton onClick={handleExportCsv} />
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  PDF
                </button>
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
                    {ledgerStats.holdCount} active hold {ledgerStats.holdCount === 1 ? 'entry' : 'entries'}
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
                    {isAgent ? 'Comm.' : 'Fees'}: {maskMoney(ledgerStats.totalFees, wallet.currency)}
                  </div>
                </div>
              </div>

              {/* Tabs + Search */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <SegmentedTabs
                  layoutId="actorWalletLedgerTabs"
                  value={activeTab}
                  onChange={setActiveTab}
                  tabs={[
                    { value: 'ledger', label: 'Ledger & Sources', count: ledgerPostings.length },
                    { value: 'transactions', label: 'Account Transactions', count: visibleTransactionRows.length },
                    { value: 'holds', label: 'Holds & Compliance', count: ledgerStats.holdCount + walletAuditEvents.length },
                  ]}
                />
                <TableSearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Search source account, GL code, reference…"
                />
              </div>

              {/* Tab Content */}
              <AnimatePresence mode="wait">
                {activeTab === 'ledger' && (
                  <motion.div
                    key="actor-tab-ledger"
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
                            ['FEE', isAgent ? 'Commissions' : 'Fee Entries'],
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
                                ? isAgent
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--color-orbi-accent)] text-white'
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
                                          <CopyId value={post.row.id} />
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
                                        </div>
                                        <div className="mt-0.5 text-[11px] font-mono text-[var(--color-orbi-text-muted)] truncate max-w-[380px]">
                                          {post.source.accountId} → {post.destination.accountId}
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

                                    {/* Expanded Double-Entry Posting Breakdown */}
                                    {isExpanded && (
                                      <tr className="bg-[var(--color-orbi-bg)]/60">
                                        <td colSpan={7} className="px-6 py-4">
                                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                            <div className="lg:col-span-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3.5 space-y-2.5">
                                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                <span>Balanced Double-Entry Posting</span>
                                                <span className="font-mono">Type: {post.row.kind.replace(/_/g, ' ')}</span>
                                              </div>
                                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                                <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3">
                                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
                                                    Debit Source (DR)
                                                  </div>
                                                  <div className="font-semibold text-[var(--color-orbi-text)] mt-1">{post.source.label}</div>
                                                  <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">{post.source.accountId}</div>
                                                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                                    GL {post.source.glCode} · {post.source.glName}
                                                  </div>
                                                </div>
                                                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                                    Credit Destination (CR)
                                                  </div>
                                                  <div className="font-semibold text-[var(--color-orbi-text)] mt-1">{post.destination.label}</div>
                                                  <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">{post.destination.accountId}</div>
                                                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                                    GL {post.destination.glCode} · {post.destination.glName}
                                                  </div>
                                                </div>
                                              </div>
                                              <div className="pt-2 border-t border-[var(--color-orbi-border)] text-[11px] text-[var(--color-orbi-text-secondary)]">
                                                <span className="font-semibold text-[var(--color-orbi-text)]">Narrative: </span>
                                                {post.description}
                                              </div>
                                            </div>

                                            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3.5 flex flex-col justify-between gap-3">
                                              <div className="space-y-1.5 text-xs">
                                                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                                                  Posting Metadata &amp; Controls
                                                </div>
                                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                                  Actor: <span className="text-[var(--color-orbi-text)]">{post.actor} ({post.row.actorRole})</span>
                                                </div>
                                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                                  Counterparty: <span className="text-[var(--color-orbi-text)]">{post.row.counterparty}</span>
                                                </div>
                                                {post.row.fee > 0 && (
                                                  <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                                                    {isAgent ? 'Commission' : 'Fee'}: <span className="text-[var(--color-orbi-text)]">{maskMoney(post.row.fee, post.row.currency)}</span>
                                                  </div>
                                                )}
                                              </div>
                                              {(post.row.sourceType === 'SETTLEMENT' || isAgent) && post.row.status !== 'REVERSED' && (
                                                <div className="flex flex-wrap gap-1.5">
                                                  {(post.row.status === 'PENDING' || post.row.status === 'ON_HOLD') && (
                                                    <button
                                                      type="button"
                                                      onClick={() => handleRowControl(post.row, 'SETTLED')}
                                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium"
                                                    >
                                                      {post.row.status === 'ON_HOLD' ? 'Release' : 'Settle'}
                                                    </button>
                                                  )}
                                                  {(post.row.status === 'SETTLED' || post.row.status === 'PENDING') && (
                                                    <button
                                                      type="button"
                                                      disabled={!canFreeze}
                                                      onClick={() => handleRowControl(post.row, 'ON_HOLD')}
                                                      className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                                    >
                                                      Hold
                                                    </button>
                                                  )}
                                                  <button
                                                    type="button"
                                                    disabled={!canReverse}
                                                    onClick={() => handleRowControl(post.row, 'REVERSED')}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[11px] font-medium"
                                                  >
                                                    <RotateCcw className="w-3 h-3" /> Reverse
                                                  </button>
                                                </div>
                                              )}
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
                    key="actor-tab-tx"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          value={txKindFilter}
                          onChange={(e) => setTxKindFilter(e.target.value)}
                          aria-label="Filter transactions by operation"
                          className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
                        >
                          <option value="ALL">All Operations</option>
                          {uniqueKinds.map((k) => (
                            <option key={k} value={k}>
                              {k.replace(/_/g, ' ')}
                            </option>
                          ))}
                        </select>
                        <select
                          value={txStatusFilter}
                          onChange={(e) => setTxStatusFilter(e.target.value as 'ALL' | UnifiedActivityRow['status'])}
                          aria-label="Filter transactions by status"
                          className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
                        >
                          <option value="ALL">All Statuses</option>
                          <option value="SETTLED">Settled</option>
                          <option value="PENDING">Pending</option>
                          <option value="ON_HOLD">On Hold</option>
                          <option value="REVERSED">Reversed</option>
                        </select>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-[var(--color-orbi-text-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeAllOwnerRecords}
                          onChange={(e) => setIncludeAllOwnerRecords(e.target.checked)}
                          className="rounded border-[var(--color-orbi-border-strong)] accent-[var(--color-orbi-accent)]"
                        />
                        Include all wallets &amp; records owned by {ownerName}
                      </label>
                    </div>

                    <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                              <th className="py-3 px-4">Reference</th>
                              <th className="py-3 px-3">Operation</th>
                              <th className="py-3 px-3">Source (DR) → Destination (CR)</th>
                              <th className="py-3 px-3 text-right">Amount &amp; {isAgent ? 'Comm.' : 'Fee'}</th>
                              <th className="py-3 px-3">Status</th>
                              <th className="py-3 px-3 text-right">Recorded</th>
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
                              filteredTransactions.map((row) => {
                                const visual = resolveActivityVisual(row.kind, row.direction);
                                return (
                                  <tr key={row.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                                    <td className="py-3 px-4 whitespace-nowrap">
                                      <CopyId value={row.reference} />
                                      <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{row.id}</div>
                                    </td>
                                    <td className="py-3 px-3 whitespace-nowrap">
                                      <span className={clsx('inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap', visual.badgeClass)}>
                                        {visual.label}
                                      </span>
                                    </td>
                                    <td className="py-3 px-3">
                                      {(() => {
                                        const route: DoubleEntryRoute = row.rawActivity
                                          ? resolveActorActivityRoute(row.rawActivity)
                                          : row.rawSettlement
                                            ? resolveSettlementRoute(row.rawSettlement)
                                            : (() => {
                                                const wGl = getWalletGl(actorType, wallet);
                                                const contra = resolveContraAccount(actorType, row, wallet);
                                                const isCredit = row.direction === 'IN';
                                                return {
                                                  debit: isCredit
                                                    ? { label: contra.label, accountId: contra.accountId, glCode: contra.glCode }
                                                    : { label: wGl.label, accountId: wGl.accountId, glCode: wGl.glCode },
                                                  credit: isCredit
                                                    ? { label: wGl.label, accountId: wGl.accountId, glCode: wGl.glCode }
                                                    : { label: contra.label, accountId: contra.accountId, glCode: contra.glCode },
                                                };
                                              })();
                                        return <RouteFlowCell route={route} />;
                                      })()}
                                      {row.note && (
                                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[260px] mt-1">{row.note}</div>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 text-right font-numeric whitespace-nowrap">
                                      <div className={clsx('font-semibold', visual.amountClass)}>
                                        {row.direction === 'IN' ? '+' : row.direction === 'OUT' ? '−' : ''}
                                        {maskMoney(row.amount, row.currency)}
                                      </div>
                                      {row.fee > 0 && (
                                        <div className="text-[10px] text-[var(--color-orbi-text-muted)]">
                                          {isAgent ? 'Comm.' : 'Fee'} {maskMoney(row.fee, row.currency)}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 whitespace-nowrap">
                                      <StatusText status={row.status} />
                                    </td>
                                    <td className="py-3 px-3 text-right text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                                      <div>{row.actor}</div>
                                      <div className="text-[10px]">{formatRelativeTime(row.timestamp)}</div>
                                    </td>
                                    <td className="py-3 px-4 text-right whitespace-nowrap">
                                      {(row.sourceType === 'SETTLEMENT' || isAgent) && row.status !== 'REVERSED' ? (
                                        <div className="inline-flex items-center gap-1">
                                          {(row.status === 'PENDING' || row.status === 'ON_HOLD') && (
                                            <button
                                              type="button"
                                              onClick={() => handleRowControl(row, 'SETTLED')}
                                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium"
                                            >
                                              {row.status === 'ON_HOLD' ? 'Release' : 'Settle'}
                                            </button>
                                          )}
                                          {(row.status === 'SETTLED' || row.status === 'PENDING') && (
                                            <button
                                              type="button"
                                              disabled={!canFreeze}
                                              onClick={() => handleRowControl(row, 'ON_HOLD')}
                                              className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                            >
                                              Hold
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            disabled={!canReverse}
                                            onClick={() => handleRowControl(row, 'REVERSED')}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[11px] font-medium"
                                          >
                                            <RotateCcw className="w-3 h-3" /> Reverse
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                          {row.status === 'REVERSED' ? 'Reversed' : 'Posted'}
                                        </span>
                                      )}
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
                    key="actor-tab-holds"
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
                          <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Active Holds &amp; Reserves</h3>
                        </div>
                        <span className="font-numeric text-xs font-semibold text-[var(--color-orbi-warning)]">
                          {maskMoney(wallet.heldBalance, wallet.currency)} reserved
                        </span>
                      </div>
                      {strictWalletRows.filter((r) => r.status === 'ON_HOLD').length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--color-orbi-border)] p-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                          No transaction-level holds currently flagged on this wallet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {strictWalletRows
                            .filter((r) => r.status === 'ON_HOLD')
                            .map((row) => (
                              <div
                                key={row.id}
                                className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <CopyId value={row.reference} />
                                    <span className="font-numeric text-xs font-semibold text-[var(--color-orbi-text)]">
                                      {maskMoney(row.amount, row.currency)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1 truncate">
                                    {row.note || row.counterparty}
                                  </div>
                                </div>
                                {(row.sourceType === 'SETTLEMENT' || isAgent) && (
                                  <button
                                    type="button"
                                    disabled={!canFreeze}
                                    onClick={() => handleRowControl(row, 'SETTLED')}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium shrink-0"
                                  >
                                    Release
                                  </button>
                                )}
                              </div>
                            ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2 pt-2 border-t border-[var(--color-orbi-border)]">
                        <button
                          type="button"
                          disabled={!canFreeze || wallet.availableBalance <= 0}
                          onClick={() => handleHoldAction('HOLD')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium"
                        >
                          <PauseCircle className="w-3.5 h-3.5" /> Place Hold
                        </button>
                        {wallet.heldBalance > 0 && (
                          <button
                            type="button"
                            disabled={!canFreeze}
                            onClick={() => handleHoldAction('RELEASE_HOLD')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-medium"
                          >
                            <PlayCircle className="w-3.5 h-3.5" /> Release Balance Hold
                          </button>
                        )}
                      </div>
                    </section>

                    <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
                      <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Wallet &amp; Account Audit Trail</h3>
                      {walletAuditEvents.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--color-orbi-border)] p-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                          No audit events recorded for this wallet yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                          {walletAuditEvents.map((ev) => (
                            <div key={ev.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3 text-xs">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                                <span className="font-mono font-semibold text-[var(--color-orbi-text)]">{ev.action}</span>
                                <span>{formatRelativeTime(ev.timestamp)}</span>
                              </div>
                              <p className="text-[var(--color-orbi-text-secondary)] mt-1 leading-relaxed">{ev.summary}</p>
                              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1">
                                By {ev.actorId} ({ev.actorRole})
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

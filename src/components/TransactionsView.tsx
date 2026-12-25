import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Scale,
  ShieldAlert,
  Undo2,
  Unlock,
  UserRoundSearch,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { MovementFamily, PortalTransaction, WalletVaultRole } from '../types';
import { useAuth } from '../lib/auth';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { mergeTransactionLedger } from '../lib/transactionLedger';
import {
  buildDoubleEntryLegs,
  classifyTransactionMovement,
  getLegTotals,
  resolveLedgerAccount,
  STAGE_LABELS,
  WALLET_ROLE_META,
} from '../lib/doubleEntry';
import { canBypassApprovals, canExportData, canViewInternalVaults, ROLE_META } from '../lib/rbac';
import {
  deriveIdempotencyKey,
  evaluateDualControl,
  isPeriodLocked,
  logExportEvent,
  logReadAccess,
  redactTransactionForRole,
  requestStepUpAuth,
} from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import {
  DateRangeFilter,
  EMPTY_DATE_RANGE,
  matchesDateRange,
  type DateRangeValue,
} from './ui/DateRangeFilter';
import { AnimatedNumber, ORBI_EASE, ORBI_SPRING, StaggerGroup, StaggerItem } from './ui/Motion';
import { resolveActivityVisual } from './ui/profileThemes';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type StatusFilter = 'all' | 'settled' | 'pending' | 'on_hold' | 'reversed';
type SortField = 'timestamp' | 'amount' | 'status' | 'riskLevel';
type SortDir = 'asc' | 'desc';

const PAGE_SIZE_OPTIONS = [50, 100, 150, 200] as const;
const PAGE_SIZE_STORAGE_KEY = 'orbi_tx_page_size';

const RISK_RANK: Record<PortalTransaction['riskLevel'], number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

function readInitialPageSize(): number {
  try {
    const saved = Number(sessionStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (PAGE_SIZE_OPTIONS.includes(saved as any)) return saved;
  } catch {
    // ignore
  }
  return 50;
}

function buildPageWindow(current: number, total: number): (number | 'ellipsis-l' | 'ellipsis-r')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis-l' | 'ellipsis-r')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis-l');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis-r');
  pages.push(total);
  return pages;
}

export function TransactionsView({ initialSearch }: { initialSearch?: string }) {
  const { session, hasPermission } = useAuth();
  const store = useBankingStore();
  const { confirm, openForm, toast } = useActionModal();
  const tableTopRef = useRef<HTMLDivElement>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState(initialSearch || '');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [railFilter, setRailFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [movementFilter, setMovementFilter] = useState<'ALL' | MovementFamily>('ALL');
  const [stackedOnly, setStackedOnly] = useState<boolean>(false);
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [minAmount, setMinAmount] = useState<string>('');
  const [maxAmount, setMaxAmount] = useState<string>('');

  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [pageSize, setPageSize] = useState<number>(readInitialPageSize);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [jumpInput, setJumpInput] = useState<string>('');

  // Full 10,000-row ledger merging live store records with lazily cached archive
  const allTransactions = useMemo(
    () => mergeTransactionLedger(store.portalTransactions),
    [store.portalTransactions]
  );

  useEffect(() => {
    if (!initialSearch) return;
    setSearch(initialSearch);
    setCurrentPage(1);
    const exactMatch = allTransactions.find(
      (t) => t.id.toLowerCase() === initialSearch.trim().toLowerCase()
    );
    if (exactMatch) {
      setSelectedId(exactMatch.id);
    }
  }, [initialSearch, allTransactions]);

  // Reset to page 1 when filters or sorting change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, search, dateRange.from, dateRange.to, railFilter, typeFilter, movementFilter, stackedOnly, riskFilter, minAmount, maxAmount, sortField, sortDir, pageSize]);

  // Escape key & scroll lock for inspector modal
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedId]);

  const actor = session?.user.name || 'Operator';
  const role = session?.role || 'SUPER_ADMIN';

  const canView = hasPermission('transaction.view');
  const canVerify = hasPermission('transaction.verify');
  const canHold = hasPermission('transaction.verify') || hasPermission('admin.freeze');
  const canReverse = hasPermission('transaction.reverse');
  const canCreate = hasPermission('transaction.create') || hasPermission('admin.approve');
  const canSeeInternalVaults = canViewInternalVaults(session?.role);
  const canExport = canExportData(session?.role);
  const directAccess = canBypassApprovals(session?.role);

  const userWalletsById = useMemo(() => {
    const map = new Map<string, (typeof store.managedUsers)[number]['wallets']>();
    for (const u of store.managedUsers) map.set(u.id, u.wallets);
    return map;
  }, [store.managedUsers]);

  const selected = useMemo(
    () => (selectedId ? allTransactions.find((t) => t.id === selectedId) || null : null),
    [allTransactions, selectedId]
  );

  useEffect(() => {
    if (!selected) return;
    logReadAccess({
      actor,
      role,
      action: selected.intermediateVaultId ? 'PAYSAFE_VAULT_VIEWED' : 'TRANSACTION_DETAIL_VIEWED',
      targetId: selected.id,
      summary: `Inspected transaction ${selected.id} (${formatMoney(selected.amount, selected.currency)} · ${selected.rail}).`,
    });
  }, [selected, actor, role]);

  const selectedDetails = useMemo(() => {
    if (!selected) return null;
    const wallets = userWalletsById.get(selected.userId);
    const cls = classifyTransactionMovement(selected);
    const srcRef = resolveLedgerAccount(selected.sourceWalletId, {
      rail: selected.rail,
      userWallets: wallets,
      userId: selected.userId,
    });
    const dstRef = resolveLedgerAccount(selected.targetWalletId, {
      rail: selected.rail,
      userWallets: wallets,
      userId: selected.userId,
    });
    const legs = buildDoubleEntryLegs(selected, wallets);
    const totals = getLegTotals(legs);
    return { cls, srcRef, dstRef, legs, totals };
  }, [selected, userWalletsById]);

  const availableRails = useMemo(
    () => Array.from(new Set(allTransactions.map((t) => t.rail))).sort(),
    [allTransactions]
  );

  const availableTypes = useMemo(
    () => Array.from(new Set(allTransactions.map((t) => t.type))).sort(),
    [allTransactions]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = minAmount.trim() !== '' ? Number(minAmount) : null;
    const maxVal = maxAmount.trim() !== '' ? Number(maxAmount) : null;

    const matches = allTransactions.filter((tx) => {
      if (statusFilter === 'pending' && !['pending', 'verified'].includes(tx.status)) return false;
      if (statusFilter === 'reversed' && !['reversed', 'refunded', 'failed'].includes(tx.status)) return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'pending' &&
        statusFilter !== 'reversed' &&
        tx.status !== statusFilter
      ) {
        return false;
      }
      if ((dateRange.from || dateRange.to) && !matchesDateRange(tx.timestamp, dateRange)) return false;
      if (railFilter !== 'ALL' && tx.rail !== railFilter) return false;
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (movementFilter !== 'ALL') {
        const fam = tx.movementFamily || classifyTransactionMovement(tx).movementFamily;
        if (fam !== movementFilter) return false;
      }
      if (stackedOnly && !tx.isStacked) return false;
      if (riskFilter !== 'ALL' && tx.riskLevel !== riskFilter) return false;
      if (minVal !== null && Number.isFinite(minVal) && tx.amount < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && tx.amount > maxVal) return false;
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.reference.toLowerCase().includes(q) ||
        tx.userName.toLowerCase().includes(q) ||
        tx.userId.toLowerCase().includes(q) ||
        tx.rail.toLowerCase().includes(q) ||
        tx.sourceWalletId.toLowerCase().includes(q) ||
        tx.targetWalletId.toLowerCase().includes(q) ||
        (canSeeInternalVaults && (tx.intermediateVaultId || '').toLowerCase().includes(q)) ||
        (tx.debitSourceLabel || '').toLowerCase().includes(q) ||
        (tx.creditSourceLabel || '').toLowerCase().includes(q) ||
        (tx.movementCode || '').toLowerCase().includes(q) ||
        (tx.holdReason || '').toLowerCase().includes(q) ||
        Boolean(
          tx.ledgerLegs?.some((l) => {
            if (
              !canSeeInternalVaults &&
              (l.stage === 'PAYSAFE_LOCK' ||
                l.accountRole === 'INTERNAL_TRANSFER' ||
                l.accountId.toUpperCase().includes('-PSF'))
            ) {
              return false;
            }
            return l.accountId.toLowerCase().includes(q) || l.glCode.toLowerCase().includes(q);
          })
        )
      );
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    matches.sort((a, b) => {
      if (sortField === 'amount') return (a.amount - b.amount) * mult;
      if (sortField === 'status') return a.status.localeCompare(b.status) * mult;
      if (sortField === 'riskLevel') return (RISK_RANK[a.riskLevel] - RISK_RANK[b.riskLevel]) * mult;
      return (new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()) * mult;
    });

    return matches;
  }, [allTransactions, statusFilter, search, dateRange, railFilter, typeFilter, movementFilter, stackedOnly, riskFilter, minAmount, maxAmount, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = filtered.length === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(filtered.length, startIndex + pageSize);
  const pageRows = useMemo(
    () => filtered.slice(startIndex, endIndex),
    [filtered, startIndex, endIndex]
  );
  const pageWindow = useMemo(() => buildPageWindow(safePage, totalPages), [safePage, totalPages]);

  const stats = useMemo(() => {
    let volume = 0;
    let settled = 0;
    let onHold = 0;
    let reversed = 0;
    let pending = 0;
    let stacked = 0;
    for (const t of allTransactions) {
      // Normalize high-unit currencies approximately for macro USD KPI display
      const approxUsd = t.currency === 'TZS' ? t.amount / 2500 : t.currency === 'KES' ? t.amount / 130 : t.amount;
      volume += approxUsd;
      if (t.status === 'settled') settled += 1;
      else if (t.status === 'on_hold') onHold += 1;
      else if (t.status === 'reversed' || t.status === 'refunded' || t.status === 'failed') reversed += 1;
      else pending += 1;
      if (t.isStacked) stacked += 1;
    }
    return { volume, settled, onHold, reversed, pending, stacked };
  }, [allTransactions]);

  const filteredVolume = useMemo(() => {
    let sum = 0;
    for (const t of filtered) {
      sum += t.currency === 'TZS' ? t.amount / 2500 : t.currency === 'KES' ? t.amount / 130 : t.amount;
    }
    return sum;
  }, [filtered]);

  const hasFilters = Boolean(
    dateRange.from ||
      dateRange.to ||
      search.trim() ||
      railFilter !== 'ALL' ||
      typeFilter !== 'ALL' ||
      movementFilter !== 'ALL' ||
      stackedOnly ||
      riskFilter !== 'ALL' ||
      minAmount.trim() ||
      maxAmount.trim() ||
      statusFilter !== 'all'
  );

  const clearFilters = () => {
    setDateRange(EMPTY_DATE_RANGE);
    setSearch('');
    setRailFilter('ALL');
    setTypeFilter('ALL');
    setMovementFilter('ALL');
    setStackedOnly(false);
    setRiskFilter('ALL');
    setMinAmount('');
    setMaxAmount('');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  const goToPage = (next: number) => {
    const clamped = Math.min(Math.max(1, next), totalPages);
    setCurrentPage(clamped);
    tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    try {
      sessionStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(nextSize));
    } catch {
      // ignore
    }
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(jumpInput);
    if (!Number.isFinite(target)) return;
    goToPage(Math.floor(target));
    setJumpInput('');
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'timestamp' || field === 'amount' || field === 'riskLevel' ? 'desc' : 'asc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-[var(--color-orbi-accent)]" /> : <ArrowDown className="w-3 h-3 text-[var(--color-orbi-accent)]" />;
  };

  const handleOpenCustomer = (userId: string) => {
    setSelectedId(null);
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'users', params: { userId } } }));
  };

  const handleAction = async (
    tx: PortalTransaction,
    action: 'VERIFY' | 'HOLD' | 'RELEASE_HOLD' | 'REVERSE' | 'REFUND'
  ) => {
    const cfg = {
      VERIFY: {
        title: `Verify & settle ${tx.id}`,
        description: `Confirms compliance checks and marks ${formatMoney(tx.amount, tx.currency)} as settled.`,
        label: 'Verify & Settle',
        nextStatus: 'settled' as const,
        tone: 'primary' as const,
        risk: 'MEDIUM' as const,
      },
      HOLD: {
        title: `Place hold on ${tx.id}`,
        description: `Freezes clearing and settlement for ${tx.userName} (${formatMoney(tx.amount, tx.currency)}).`,
        label: 'Place Hold',
        nextStatus: 'on_hold' as const,
        tone: 'warning' as const,
        risk: 'HIGH' as const,
      },
      RELEASE_HOLD: {
        title: `Release hold on ${tx.id}`,
        description: `Clears the hold and returns ${tx.id} to verified processing.`,
        label: 'Release Hold',
        nextStatus: 'verified' as const,
        tone: 'primary' as const,
        risk: 'HIGH' as const,
      },
      REVERSE: {
        title: `Reverse transaction ${tx.id}`,
        description: `Returns ${formatMoney(tx.amount, tx.currency)} to ${tx.sourceWalletId}.`,
        label: 'Reverse Transaction',
        nextStatus: 'reversed' as const,
        tone: 'danger' as const,
        risk: 'CRITICAL' as const,
      },
      REFUND: {
        title: `Refund transaction ${tx.id}`,
        description: `Issues a customer refund of ${formatMoney(tx.amount, tx.currency)} back to the originating account.`,
        label: 'Issue Refund',
        nextStatus: 'refunded' as const,
        tone: 'danger' as const,
        risk: 'HIGH' as const,
      },
    }[action];

    const locked = isPeriodLocked(tx.timestamp);
    const res = await confirm({
      title: cfg.title,
      description: `${cfg.description}${locked ? ' Note: this posting is in a closed accounting period (>30 days old) and will require checker sign-off.' : ''}`,
      confirmLabel: cfg.label,
      tone: cfg.tone,
      requireReason: true,
      reasonPlaceholder: 'Enter audit reason or ticket reference…',
    });
    if (!res.confirmed) return;

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${action} transaction ${tx.id}`,
      targetId: tx.id,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Transaction unchanged.');
      return;
    }

    if (action === 'REVERSE' || action === 'REFUND' || locked) {
      const dc = evaluateDualControl({
        amount: tx.amount,
        currency: tx.currency,
        role,
        directAccessFlag: directAccess,
        forceDualControl: locked,
      });
      if (!dc.canDirectExecute) {
        const apr = bankingActions.requestTransactionApproval({
          tx,
          operation: action === 'REFUND' ? 'REFUND' : action === 'HOLD' ? 'HOLD' : 'REVERSE',
          reason: `[Tier ${dc.tier}${locked ? ' · Period-Locked' : ''}] ${res.reason}`,
          actor,
          role,
        });
        toast(
          `Queued for dual control (Tier ${dc.tier})`,
          'info',
          `${apr.id} created for ${tx.id}. ${locked ? 'Period-locked (>30d) requires checker sign-off.' : dc.rationale}`
        );
        return;
      }
    }

    bankingActions.updateTransactionStatus({
      id: tx.id,
      nextStatus: cfg.nextStatus,
      actionLabel: action,
      note: `[MFA Verified] ${res.reason}`,
      actor,
      role,
      holdReason: action === 'HOLD' ? res.reason : undefined,
      riskSensitivity: cfg.risk,
      fallbackTx: tx,
    });
    toast(`Transaction ${action.toLowerCase().replace('_', ' ')}`, 'success', `${tx.id} updated and logged.`);
  };

  const handleEscalate = async (tx: PortalTransaction, operation: 'REVERSE' | 'REFUND' | 'HOLD') => {
    const res = await confirm({
      title: `Request ${operation.toLowerCase()} approval for ${tx.id}`,
      description: `Submits a pending approval request for ${tx.id} (${formatMoney(tx.amount, tx.currency)}).`,
      confirmLabel: 'Submit request',
      tone: 'warning',
      requireReason: true,
      reasonPlaceholder: 'Provide justification…',
    });
    if (!res.confirmed) return;
    const apr = bankingActions.requestTransactionApproval({
      tx,
      operation,
      reason: res.reason,
      actor,
      role,
    });
    toast('Escalated to Approvals', 'info', `Created approval request ${apr.id}.`);
  };

  const handleNewTransfer = async () => {
    const values = await openForm({
      title: 'Initiate manual transfer',
      description: 'Creates a balanced double-entry movement entry with explicit DR/CR source accounts.',
      confirmLabel: 'Submit transfer',
      fields: [
        {
          name: 'userId',
          label: 'Customer account',
          type: 'select',
          options: store.managedUsers.map((u) => ({ label: `${u.name} (${u.id})`, value: u.id })),
        },
        {
          name: 'type',
          label: 'Operation type',
          type: 'select',
          defaultValue: 'transfer',
          options: [
            { label: 'Transfer (P2P / PaySafe)', value: 'transfer' },
            { label: 'Deposit', value: 'deposit' },
            { label: 'Withdrawal', value: 'withdrawal' },
            { label: 'Settlement', value: 'settlement' },
            { label: 'Staking Lock / Yield', value: 'staking' },
            { label: 'Vault / Pot Shift', value: 'vault_shift' },
          ],
        },
        {
          name: 'rail',
          label: 'Clearing rail',
          type: 'select',
          defaultValue: 'Internal Ledger',
          options: [
            { label: 'Internal Ledger', value: 'Internal Ledger' },
            { label: 'FedNow', value: 'FedNow' },
            { label: 'SEPA Instant', value: 'SEPA Instant' },
            { label: 'TIPS', value: 'TIPS' },
            { label: 'M-Pesa', value: 'M-Pesa' },
          ],
        },
        {
          name: 'sourceWalletId',
          label: 'Source of Debit (DR account ID, optional)',
          placeholder: 'Auto (Operating Wallet or External Rail)',
        },
        {
          name: 'targetWalletId',
          label: 'Source of Credit (CR account ID, optional)',
          placeholder: 'Auto (Operating, Staking Vault, or Rail)',
        },
        { name: 'amount', label: 'Amount', type: 'number', defaultValue: '5000', required: true },
        {
          name: 'currency',
          label: 'Currency',
          type: 'select',
          defaultValue: 'USD',
          options: [
            { label: 'USD', value: 'USD' },
            { label: 'EUR', value: 'EUR' },
            { label: 'GBP', value: 'GBP' },
          ],
        },
        { name: 'reference', label: 'Reference code', placeholder: 'e.g. MAN-OPS-204', required: true },
      ],
    });
    if (!values) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive transfer amount.');
      return;
    }
    const id = bankingActions.createPortalTransaction({
      userId: values.userId,
      type: values.type as PortalTransaction['type'],
      rail: values.rail as PortalTransaction['rail'],
      sourceWalletId: values.sourceWalletId?.trim() || undefined,
      targetWalletId: values.targetWalletId?.trim() || undefined,
      amount,
      currency: values.currency,
      reference: values.reference.trim(),
      actor,
      role,
    });
    setCurrentPage(1);
    setSelectedId(id);
    toast('Transfer created', 'success', `${id} recorded with balanced double-entry legs.`);
  };

  const handleExportReceipt = (tx: PortalTransaction) => {
    if (!canExport) {
      logExportEvent({ actor, role, filename: `${tx.id}-receipt.json`, rowCount: 0, blocked: true });
      toast('Export blocked', 'warning', 'Your role does not have data export permission.');
      return;
    }
    const safeTx = redactTransactionForRole(tx, session?.role);
    const blob = new Blob(
      [JSON.stringify({ ...safeTx, _exportWatermark: { actor, role, exportedAt: new Date().toISOString() } }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tx.id}-receipt.json`;
    a.click();
    URL.revokeObjectURL(url);
    logExportEvent({ actor, role, filename: `${tx.id}-receipt.json`, rowCount: 1 });
    toast('Receipt downloaded', 'info', `${tx.id}-receipt.json saved (audited).`);
  };

  const handleExportCsv = () => {
    if (!canExport) {
      downloadCsv('orbi-transactions.csv', [], [], { actor, role, allowed: false });
      toast('Export blocked', 'warning', 'Your role does not have data export permission.');
      return;
    }
    downloadCsv(
      'orbi-transactions.csv',
      [
        'ID',
        'Reference',
        'Customer',
        'Type',
        'Rail',
        'MovementFamily',
        'MovementCode',
        'DebitSource',
        'CreditSource',
        'IntermediateVault',
        'IsStacked',
        'Amount',
        'Currency',
        'Fee',
        'Status',
        'Risk',
        'Timestamp',
      ],
      filtered.map((t) => {
        const cls = classifyTransactionMovement(t);
        return [
          t.id,
          t.reference,
          t.userName,
          t.type,
          t.rail,
          t.movementFamily || cls.movementFamily,
          t.movementCode || cls.movementCode,
          t.debitSourceLabel || t.sourceWalletId,
          t.creditSourceLabel || t.targetWalletId,
          t.intermediateVaultId
            ? canSeeInternalVaults
              ? t.intermediateVaultId
              : 'PSF-•••• (Masked)'
            : '',
          t.isStacked ? 'YES' : 'NO',
          t.amount,
          t.currency,
          t.fee,
          t.status,
          t.riskLevel,
          t.timestamp,
        ];
      }),
      { actor, role, allowed: canExport }
    );
    toast('CSV exported', 'success', `${filtered.length.toLocaleString()} watermarked transactions downloaded.`);
  };

  if (!canView) {
    return (
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] py-20 px-6 text-center">
        <Lock className="w-8 h-8 text-[var(--color-orbi-text-muted)] mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Transaction Access Restricted</h2>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">
          Your account does not have permission to view transactions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Transactions"
        subtitle={`Paginated ledger across ${allTransactions.length.toLocaleString()} transactions with instant filtering, sorting, and controls.`}
        actions={
          <>
            <ExportButton
              disabled={!canExport}
              title={!canExport ? 'CSV export restricted for your role' : 'Downloads watermarked CSV & logs audit event'}
              onClick={handleExportCsv}
            />
            {canCreate && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={handleNewTransfer}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New transfer
              </motion.button>
            )}
          </>
        }
      />

      {/* KPI Row */}
      <StaggerGroup className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StaggerItem>
          <MetricTile
            label="Gross Volume"
            value={<AnimatedNumber value={stats.volume} format={(v) => formatMoney(v, 'USD', true)} />}
            meta={`${allTransactions.length.toLocaleString()} total records`}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Settled"
            value={<AnimatedNumber value={stats.settled} format={(v) => Math.round(v).toLocaleString()} />}
            meta="Final clearing confirmed"
            tone="success"
            onClick={() => setStatusFilter('settled')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="On Hold"
            value={<AnimatedNumber value={stats.onHold} format={(v) => Math.round(v).toLocaleString()} />}
            meta="Pending review"
            tone={stats.onHold > 0 ? 'warning' : 'default'}
            onClick={() => setStatusFilter('on_hold')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Reversed / Failed"
            value={<AnimatedNumber value={stats.reversed} format={(v) => Math.round(v).toLocaleString()} />}
            meta="Unwound & declined"
            tone={stats.reversed > 0 ? 'danger' : 'default'}
            onClick={() => setStatusFilter('reversed')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <SegmentedTabs
            layoutId="txStatusTabs"
            value={statusFilter}
            onChange={setStatusFilter}
            tabs={[
              { value: 'all', label: 'All', count: allTransactions.length },
              { value: 'settled', label: 'Settled', count: stats.settled },
              { value: 'pending', label: 'In Flight', count: stats.pending },
              { value: 'on_hold', label: 'On Hold', count: stats.onHold },
              { value: 'reversed', label: 'Reversed', count: stats.reversed },
            ]}
          />
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search ID, reference, customer, rail…" />
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-[var(--color-orbi-border)]">
          <DateRangeFilter value={dateRange} onChange={setDateRange} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by type"
              className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
            >
              <option value="ALL">All types</option>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
            <select
              value={movementFilter}
              onChange={(e) => setMovementFilter(e.target.value as 'ALL' | MovementFamily)}
              aria-label="Filter by movement family"
              className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
            >
              <option value="ALL">All movements</option>
              <option value="INTERNAL_P2P">Internal P2P</option>
              <option value="INTERNAL_SS">Internal Vault / SS</option>
              <option value="EXTERNAL">External Rails</option>
            </select>
            <button
              type="button"
              onClick={() => setStackedOnly((v) => !v)}
              className={clsx(
                'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors',
                stackedOnly
                  ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                  : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
              )}
            >
              <Layers className="w-3.5 h-3.5" />
              Stacked ({stats.stacked.toLocaleString()})
            </button>
            <select
              value={railFilter}
              onChange={(e) => setRailFilter(e.target.value)}
              aria-label="Filter by rail"
              className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
            >
              <option value="ALL">All rails</option>
              {availableRails.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              aria-label="Filter by risk"
              className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
            >
              <option value="ALL">All risks</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <div className="inline-flex items-center gap-1 h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2">
              <span className="text-[11px] text-[var(--color-orbi-text-muted)]">$</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder="Min"
                aria-label="Minimum amount"
                className="w-16 bg-transparent text-xs tabular-nums text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
              />
              <span className="text-[var(--color-orbi-text-muted)]">–</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                placeholder="Max"
                aria-label="Maximum amount"
                className="w-16 bg-transparent text-xs tabular-nums text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
              />
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Summary & Quick Page Size Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-orbi-text-muted)] pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span>
              {filtered.length === 0
                ? '0 transactions'
                : (
                  <>
                    Showing <strong className="text-[var(--color-orbi-text)]">{(startIndex + 1).toLocaleString()}–{endIndex.toLocaleString()}</strong> of{' '}
                    <strong className="text-[var(--color-orbi-text)]">{filtered.length.toLocaleString()}</strong>
                  </>
                )}
            </span>
            <span>·</span>
            <span>
              Page <strong className="text-[var(--color-orbi-text)]">{safePage.toLocaleString()}</strong> of{' '}
              <strong className="text-[var(--color-orbi-text)]">{totalPages.toLocaleString()}</strong>
            </span>
            <span>·</span>
            <span>
              Volume <strong className="text-[var(--color-orbi-text)]">{formatMoney(filteredVolume, 'USD', true)}</strong>
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Layers className="w-3 h-3 text-[var(--color-orbi-accent)]" />
              Stacked <strong className="text-[var(--color-orbi-text)]">{stats.stacked.toLocaleString()}</strong>
            </span>
          </div>

          <div className="inline-flex items-center gap-2">
            <label htmlFor="tx-page-size-top" className="text-[11px] text-[var(--color-orbi-text-muted)]">
              Per page
            </label>
            <select
              id="tx-page-size-top"
              value={pageSize}
              onChange={(e) => handlePageSizeChange(Number(e.target.value))}
              className="h-7 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2 text-xs font-medium tabular-nums text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Paginated Transactions Table */}
      <div
        ref={tableTopRef}
        className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
      >
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--color-orbi-surface-elevated)] shadow-[0_1px_0_0_var(--color-orbi-border)]">
              <tr className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-2.5 px-5 whitespace-nowrap">Transaction</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Customer</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Type / Rail</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Source (DR → CR)</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-[var(--color-orbi-text)] transition-colors"
                  >
                    Amount <SortIcon field="amount" />
                  </button>
                </th>
                <th className="py-2.5 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[var(--color-orbi-text)] transition-colors"
                  >
                    Status <SortIcon field="status" />
                  </button>
                </th>
                <th className="py-2.5 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('riskLevel')}
                    className="inline-flex items-center gap-1 hover:text-[var(--color-orbi-text)] transition-colors"
                  >
                    Risk <SortIcon field="riskLevel" />
                  </button>
                </th>
                <th className="py-2.5 px-5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('timestamp')}
                    className="inline-flex items-center gap-1 hover:text-[var(--color-orbi-text)] transition-colors"
                  >
                    Date & Time <SortIcon field="timestamp" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-[13px]">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-sm text-[var(--color-orbi-text-muted)]">
                    No transactions match your current filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((tx) => {
                  const visual = resolveActivityVisual(tx.type);
                  const cls = tx.movementFamily
                    ? { movementFamily: tx.movementFamily, movementCode: tx.movementCode || '' }
                    : classifyTransactionMovement(tx);
                  const legCount = tx.ledgerLegs?.length;
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedId(tx.id)}
                      className={clsx(
                        'hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors',
                        selectedId === tx.id && 'bg-[var(--color-orbi-accent-glow)]/50'
                      )}
                    >
                      <td className="py-2.5 px-5 whitespace-nowrap">
                        <CopyId value={tx.id} />
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono mt-0.5">
                          {tx.reference}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-[var(--color-orbi-text)]">{tx.userName}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono">{tx.userId}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[var(--color-orbi-text)]">{visual.label}</span>
                          {tx.isStacked && (
                            <span
                              title={legCount ? `Stacked multi-leg transaction (${legCount} legs)` : 'Stacked multi-leg transaction'}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] text-[10px] font-medium"
                            >
                              <Layers className="w-2.5 h-2.5" />
                              {legCount ? `${legCount}L` : 'Stack'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{tx.rail}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs max-w-[260px]">
                        <div className="flex items-center gap-1 text-[11px] font-mono text-[var(--color-orbi-text)] truncate">
                          <span className="text-amber-600 dark:text-amber-400 font-semibold shrink-0">DR</span>
                          <span className="truncate" title={tx.debitSourceLabel || tx.sourceWalletId}>
                            {tx.sourceWalletId}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[var(--color-orbi-text-muted)] shrink-0" />
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">CR</span>
                          <span className="truncate" title={tx.creditSourceLabel || tx.targetWalletId}>
                            {tx.targetWalletId}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                          <span className="font-mono">{cls.movementFamily}</span>
                          {cls.movementCode && ` · ${cls.movementCode}`}
                          {tx.intermediateVaultId &&
                            (canSeeInternalVaults
                              ? ` · via ${tx.intermediateVaultId}`
                              : ' · via PaySafe (Masked)')}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <div className={clsx('font-semibold', visual.amountClass)}>
                          {formatMoney(tx.amount, tx.currency)}
                        </div>
                        {tx.fee > 0 && (
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                            Fee {formatMoney(tx.fee, tx.currency)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <StatusText status={tx.status} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <StatusText status={tx.riskLevel} />
                      </td>
                      <td className="py-2.5 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap tabular-nums">
                        <div>{formatDateTime(tx.timestamp)}</div>
                        <div className="text-[11px] opacity-75">{formatRelativeTime(tx.timestamp)}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Full Pagination Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-orbi-text-muted)] tabular-nums">
            <span>
              {filtered.length === 0
                ? 'No rows'
                : `${(startIndex + 1).toLocaleString()}–${endIndex.toLocaleString()} of ${filtered.length.toLocaleString()}`}
            </span>
            <span className="text-[var(--color-orbi-border-strong)]">|</span>
            <div className="inline-flex items-center gap-1.5">
              <span>Show</span>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => handlePageSizeChange(size)}
                  className={clsx(
                    'px-2 py-1 rounded-md text-xs font-medium tabular-nums transition-colors',
                    pageSize === size
                      ? 'bg-[var(--color-orbi-accent)] text-white'
                      : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                  )}
                >
                  {size}
                </button>
              ))}
              <span>per page</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => goToPage(1)}
                aria-label="First page"
                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => goToPage(safePage - 1)}
                aria-label="Previous page"
                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {pageWindow.map((entry) =>
                typeof entry === 'number' ? (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => goToPage(entry)}
                    className={clsx(
                      'min-w-[30px] h-[30px] px-2 rounded-lg text-xs font-medium tabular-nums transition-colors',
                      entry === safePage
                        ? 'bg-[var(--color-orbi-accent)] text-white'
                        : 'border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                    )}
                  >
                    {entry}
                  </button>
                ) : (
                  <span key={entry} className="px-1 text-xs text-[var(--color-orbi-text-muted)]">
                    …
                  </span>
                )
              )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => goToPage(safePage + 1)}
                aria-label="Next page"
                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => goToPage(totalPages)}
                aria-label="Last page"
                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <form onSubmit={handleJumpSubmit} className="inline-flex items-center gap-1.5 pl-1">
              <input
                type="number"
                min={1}
                max={totalPages}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Page #"
                aria-label="Jump to page"
                className="w-16 h-[30px] rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2 text-xs tabular-nums text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
              <button
                type="submit"
                disabled={!jumpInput.trim()}
                className="h-[30px] px-2.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] disabled:opacity-40"
              >
                Go
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Portaled Transaction Inspector */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {selected && (
              <motion.div
                key="tx-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: ORBI_EASE }}
                className="fixed inset-0 z-[95] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-[4px] overflow-y-auto"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setSelectedId(null);
                }}
              >
                <motion.div
                  key={selected.id}
                  role="dialog"
                  aria-modal="true"
                  initial={{ opacity: 0, scale: 0.96, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: 8 }}
                  transition={ORBI_SPRING}
                  className="w-full max-w-4xl max-h-[88vh] my-auto rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
                >
                  <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                        <span className="font-mono">{selected.id}</span>
                        <span>·</span>
                        <span>{selected.rail}</span>
                        <span>·</span>
                        <StatusText status={selected.status} />
                      </div>
                      <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--color-orbi-text)]">
                        {formatMoney(selected.amount, selected.currency)}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                        <span>{selected.userName} ({selected.userId}) · Ref {selected.reference}</span>
                        <button
                          type="button"
                          onClick={() => handleOpenCustomer(selected.userId)}
                          className="inline-flex items-center gap-1 font-medium text-[var(--color-orbi-accent)] hover:underline"
                        >
                          <UserRoundSearch className="w-3.5 h-3.5" />
                          Customer profile
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                      aria-label="Close transaction inspector"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                    {selected.holdReason && (
                      <div className="rounded-xl border border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 px-4 py-3 text-xs text-[var(--color-orbi-warning)] flex items-start gap-2.5">
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">Hold Active</div>
                          <div className="mt-0.5 opacity-90">{selected.holdReason}</div>
                        </div>
                      </div>
                    )}

                    {selectedDetails && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                              Source of Debit (DR)
                            </span>
                            <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                              GL {selectedDetails.srcRef.glCode} · {selectedDetails.srcRef.sourceTable}
                            </span>
                          </div>
                          <div className="mt-1.5 font-semibold text-[var(--color-orbi-text)]">
                            {selectedDetails.srcRef.label}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                            <span className="font-mono">{selectedDetails.srcRef.accountId}</span>
                            <span>·</span>
                            <span>{selectedDetails.srcRef.category}</span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              Source of Credit (CR)
                            </span>
                            <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                              GL {selectedDetails.dstRef.glCode} · {selectedDetails.dstRef.sourceTable}
                            </span>
                          </div>
                          <div className="mt-1.5 font-semibold text-[var(--color-orbi-text)]">
                            {selectedDetails.dstRef.label}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                            <span className="font-mono">{selectedDetails.dstRef.accountId}</span>
                            <span>·</span>
                            <span>{selectedDetails.dstRef.category}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                      <div>
                        <div className="text-[var(--color-orbi-text-muted)]">Movement Family</div>
                        <div className="mt-1 font-mono text-[var(--color-orbi-text)]">
                          {selectedDetails?.cls.movementFamily || 'INTERNAL_SS'}
                        </div>
                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                          {selectedDetails?.cls.movementCode}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--color-orbi-text-muted)]">Intermediate Vault</div>
                        <div className="mt-1 font-mono text-[var(--color-orbi-text)] truncate">
                          {selected.intermediateVaultId
                            ? canSeeInternalVaults
                              ? selected.intermediateVaultId
                              : 'PaySafe Escrow (Masked)'
                            : selectedDetails?.totals.isStacked
                              ? canSeeInternalVaults
                                ? 'PaySafe / Operating'
                                : 'Escrow (Masked)'
                              : 'Direct'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--color-orbi-text-muted)]">Fee</div>
                        <div className="mt-1 tabular-nums text-[var(--color-orbi-text)]">{formatMoney(selected.fee, selected.currency)}</div>
                      </div>
                      <div>
                        <div className="text-[var(--color-orbi-text-muted)]">Timestamp</div>
                        <div className="mt-1 tabular-nums text-[var(--color-orbi-text)]">{formatDateTime(selected.timestamp)}</div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[var(--color-orbi-text-muted)]">Idempotency Key</div>
                        <div className="mt-1 font-mono text-[11px] text-[var(--color-orbi-text-secondary)] truncate">
                          {deriveIdempotencyKey(selected)}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[var(--color-orbi-text-muted)]">Accounting Period</div>
                        <div className="mt-1 text-[11px] font-medium">
                          {isPeriodLocked(selected.timestamp) ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <Lock className="w-3 h-3" /> Soft-Closed (&gt;30d — checker sign-off enforced)
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">Open Period</span>
                          )}
                        </div>
                      </div>
                      {selected.fxRate && (
                        <>
                          <div>
                            <div className="text-[var(--color-orbi-text-muted)]">FX Rate</div>
                            <div className="mt-1 tabular-nums text-[var(--color-orbi-text)]">
                              1 {selected.currency} = {selected.fxRate} {selected.targetCurrency}
                            </div>
                          </div>
                          <div>
                            <div className="text-[var(--color-orbi-text-muted)]">Converted</div>
                            <div className="mt-1 tabular-nums text-[var(--color-orbi-text)]">
                              {formatMoney(selected.amount * selected.fxRate, selected.targetCurrency)}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {selectedDetails && selectedDetails.totals.stages.length > 1 && (
                      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-orbi-text-secondary)] mb-2.5">
                          <Layers className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                          Stacked Multi-Leg Pipeline ({selectedDetails.totals.stages.length} stages · {selectedDetails.legs.length} atomic legs)
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedDetails.totals.stages.map((stage, idx) => (
                            <React.Fragment key={stage}>
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[11px] font-medium text-[var(--color-orbi-text)]">
                                <span className="w-4 h-4 rounded bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-[10px] font-semibold">
                                  {idx + 1}
                                </span>
                                {STAGE_LABELS[stage] || stage}
                              </span>
                              {idx < selectedDetails.totals.stages.length - 1 && (
                                <ArrowRight className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedDetails && (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <h3 className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] flex items-center gap-1.5">
                            <Scale className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                            Double-Entry Ledger Legs
                          </h3>
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border',
                              selectedDetails.totals.isBalanced
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                            )}
                          >
                            {selectedDetails.totals.isBalanced ? 'Balanced (DR = CR)' : 'Variance Detected'}
                          </span>
                        </div>
                        <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)]">
                                <th className="py-2 px-3 text-left font-medium w-8">#</th>
                                <th className="py-2 px-3 text-left font-medium whitespace-nowrap">Stage</th>
                                <th className="py-2 px-3 text-left font-medium">Account & Vault Role</th>
                                <th className="py-2 px-3 text-left font-medium whitespace-nowrap">Table</th>
                                <th className="py-2 px-3 text-left font-medium whitespace-nowrap">GL</th>
                                <th className="py-2 px-3 text-right font-medium whitespace-nowrap">Debit (DR)</th>
                                <th className="py-2 px-3 text-right font-medium whitespace-nowrap">Credit (CR)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--color-orbi-border)] tabular-nums">
                              {selectedDetails.legs.map((leg) => {
                                const roleMeta = WALLET_ROLE_META[leg.accountRole as WalletVaultRole];
                                const maskLeg =
                                  !canSeeInternalVaults &&
                                  (leg.stage === 'PAYSAFE_LOCK' ||
                                    leg.accountRole === 'INTERNAL_TRANSFER' ||
                                    leg.accountId.toUpperCase().includes('-PSF') ||
                                    leg.accountId.toUpperCase().includes('PSF-'));
                                return (
                                  <tr key={leg.id} className="hover:bg-[var(--color-orbi-surface-hover)]/60">
                                    <td className="py-2.5 px-3 text-[var(--color-orbi-text-muted)] font-mono">{leg.seq}</td>
                                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-medium text-[var(--color-orbi-text-secondary)]">
                                      {STAGE_LABELS[leg.stage] || leg.stage}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <div className="font-medium text-[var(--color-orbi-text)] inline-flex items-center gap-1.5">
                                        {maskLeg && <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />}
                                        <span>{maskLeg ? 'PaySafe Escrow (Masked)' : leg.accountLabel}</span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                        <span className="font-mono">{maskLeg ? 'PSF-••••' : leg.accountId}</span>
                                        {roleMeta && (
                                          <span className={clsx('px-1.5 py-0.2 rounded border text-[9px] font-medium', roleMeta.badgeClass)}>
                                            {roleMeta.shortLabel}
                                          </span>
                                        )}
                                      </div>
                                      {!maskLeg && leg.description && (
                                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{leg.description}</div>
                                      )}
                                      {maskLeg && (
                                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                          Internal pass-through details restricted to banking roles or ledger.read.
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-[10px] text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                                      {leg.sourceTable}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                                      {maskLeg ? '••••' : leg.glCode}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                                      {leg.debit > 0 ? (maskLeg ? '••••' : formatMoney(leg.debit, leg.currency)) : '—'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                      {leg.credit > 0 ? (maskLeg ? '••••' : formatMoney(leg.credit, leg.currency)) : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr className="border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] font-semibold tabular-nums">
                                <td colSpan={5} className="py-2 px-3 text-right text-[var(--color-orbi-text-secondary)]">
                                  Total ({selectedDetails.legs.length} legs)
                                </td>
                                <td className="py-2 px-3 text-right text-amber-700 dark:text-amber-400">
                                  {formatMoney(selectedDetails.totals.totalDebit, selected.currency)}
                                </td>
                                <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400">
                                  {formatMoney(selectedDetails.totals.totalCredit, selected.currency)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                        {!canSeeInternalVaults &&
                          selectedDetails.legs.some(
                            (l) =>
                              l.stage === 'PAYSAFE_LOCK' ||
                              l.accountRole === 'INTERNAL_TRANSFER' ||
                              l.accountId.toUpperCase().includes('-PSF') ||
                              l.accountId.toUpperCase().includes('PSF-')
                          ) && (
                            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)]">
                              <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                              PaySafe internal pass-through legs are masked for your role. Contact an admin for ledger.read if needed.
                            </p>
                          )}
                      </div>
                    )}

                    <div>
                      <h3 className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] mb-2.5">
                        Activity Timeline
                      </h3>
                      <div className="space-y-3 border-l border-[var(--color-orbi-border)] pl-4 ml-1.5">
                        {selected.events.map((ev) => (
                          <div key={ev.id} className="relative">
                            <span className="absolute -left-[21px] top-1.5 w-2 h-2 rounded-full bg-[var(--color-orbi-accent)]" />
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[var(--color-orbi-text)]">
                                {ev.action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
                              </span>
                              <span className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums">
                                {formatRelativeTime(ev.at)}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 leading-relaxed">
                              {ev.note}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                              {ev.actor} · {ev.role.replace(/_/g, ' ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex flex-wrap items-center gap-2">
                    {['pending', 'verified'].includes(selected.status) && (
                      <button
                        type="button"
                        disabled={!canVerify}
                        onClick={() => handleAction(selected, 'VERIFY')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors"
                      >
                        {canVerify ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        Verify & Settle
                      </button>
                    )}

                    {selected.status === 'on_hold' ? (
                      <button
                        type="button"
                        disabled={!canHold}
                        onClick={() => handleAction(selected, 'RELEASE_HOLD')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-success)] hover:opacity-90 disabled:opacity-40 text-xs font-medium text-white transition-colors"
                      >
                        {canHold ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        Release Hold
                      </button>
                    ) : !['reversed', 'refunded'].includes(selected.status) && (
                      canHold ? (
                        <button
                          type="button"
                          onClick={() => handleAction(selected, 'HOLD')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-warning)]/40 text-xs font-medium text-[var(--color-orbi-warning)] hover:bg-[var(--color-orbi-warning)]/10 transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Place Hold
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEscalate(selected, 'HOLD')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Request Hold
                        </button>
                      )
                    )}

                    {!['reversed', 'refunded'].includes(selected.status) && (
                      canReverse ? (
                        <button
                          type="button"
                          onClick={() => handleAction(selected, 'REVERSE')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reverse
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEscalate(selected, 'REVERSE')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Request Reversal
                        </button>
                      )
                    )}

                    {selected.status === 'settled' && (
                      canReverse ? (
                        <button
                          type="button"
                          onClick={() => handleAction(selected, 'REFUND')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          Refund
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEscalate(selected, 'REFUND')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Request Refund
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => handleExportReceipt(selected)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors ml-auto"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  HandCoins,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  MinusCircle,
  PauseCircle,
  Phone,
  PlusCircle,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { ActorActivityEntry, ActorWallet, AgentProfile, MerchantProfile, MerchantSettlement } from '../types';
import { resolveActorActivityRoute } from '../lib/doubleEntry';
import { downloadAgentTransactionsPdf } from '../lib/pdfExport';
import { useTheme } from '../lib/theme';
import { ActorWalletLedgerModal } from './ActorWalletLedgerModal';
import { RouteFlowCell } from './ui/RouteFlowCell';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import {
  CopyId,
  downloadCsv,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  StatusText,
} from './ui/Primitives';
import {
  resolveActivityVisual,
  resolveAgentTierTheme,
  resolveMerchantCategoryTheme,
  resolveStatusDotClass,
} from './ui/profileThemes';

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const MERCHANT_CAPABILITIES = [
  'Card Acquiring',
  'Instant Settlements',
  'Multi-Currency Wallets',
  'API & Webhooks',
  'Refunds & Reversals',
  'Escrow Holds',
  'Batch Payouts',
  'Dispute Shield',
];

const AGENT_CAPABILITIES = [
  'Cash-In Deposits',
  'Cash-Out Withdrawals',
  'Float Rebalancing',
  'Commission Payouts',
  'Offline Voucher Clearing',
  'KYC Assisted Onboarding',
  'Bill Pay Collections',
  'Cross-Border Remittance',
];

interface MerchantProfileModalProps {
  merchant: MerchantProfile | null;
  activities: ActorActivityEntry[];
  settlements: MerchantSettlement[];
  onClose: () => void;
  onWalletAdjust: (m: MerchantProfile, direction: 'CREDIT' | 'DEBIT') => void;
  onUpdateFee: (m: MerchantProfile) => void;
  onStatusChange: (m: MerchantProfile, next: MerchantProfile['status']) => void;
  onReleaseSettlement: (settlementId: string) => void;
  onContact: (label: string, channel: string, detail: string) => void;
  onOpenTransactions: (query: string) => void;
  onOpenWalletLedger?: (m: MerchantProfile, w: ActorWallet) => void;
  permissions: {
    canWalletCredit: boolean;
    canWalletDebit: boolean;
    canUpdateMerchant: boolean;
    canFreeze: boolean;
    canSettle: boolean;
  };
}

export function MerchantProfileModal({
  merchant,
  activities,
  settlements,
  onClose,
  onWalletAdjust,
  onUpdateFee,
  onStatusChange,
  onReleaseSettlement,
  onContact,
  onOpenTransactions,
  onOpenWalletLedger,
  permissions,
}: MerchantProfileModalProps) {
  const { theme } = useTheme();
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'SETTLED' | 'PENDING' | 'HOLD'>('ALL');
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [internalLedgerWalletId, setInternalLedgerWalletId] = useState<string | null>(null);

  useEffect(() => {
    if (!merchant) {
      setExpandedWorkspace(false);
      setInternalLedgerWalletId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (internalLedgerWalletId) return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [merchant, expandedWorkspace, internalLedgerWalletId, onClose]);

  const merchantActivities = useMemo(() => {
    if (!merchant) return [];
    return activities
      .filter((a) => a.actorId === merchant.id)
      .filter((a) => {
        if (historyFilter === 'ALL') return true;
        const st = a.status.toUpperCase();
        if (historyFilter === 'SETTLED') return st === 'SETTLED' || st === 'COMPLETED' || st === 'PAID';
        if (historyFilter === 'PENDING') return st === 'PENDING';
        return st === 'ON_HOLD' || st === 'REVERSED' || st === 'FLAGGED' || st === 'FAILED';
      });
  }, [activities, merchant, historyFilter]);

  const merchantSettlements = useMemo(() => {
    if (!merchant) return [];
    return settlements.filter((s) => s.merchantId === merchant.id);
  }, [settlements, merchant]);

  const pendingBatch = merchantSettlements.find((s) => s.status === 'PENDING' || s.status === 'ON_HOLD');

  const primaryBalance = merchant ? merchant.wallets.reduce((s, w) => s + w.availableBalance, 0) : 0;
  const totalHeld = merchant ? merchant.wallets.reduce((s, w) => s + w.heldBalance, 0) : 0;

  const isDark = theme === 'dark';
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : '#E5E8EE';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const strokeColor = isDark ? '#60A5FA' : '#0B57D0';

  const handleExportStatement = () => {
    if (!merchant) return;
    downloadCsv(
      `orbi-merchant-statement-${merchant.id}.csv`,
      ['Activity ID', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Reference', 'Timestamp'],
      merchantActivities.map((a) => {
        const route = resolveActorActivityRoute(a);
        return [
          a.id,
          a.kind,
          a.direction,
          `${route.debit.label} (${route.debit.accountId} · GL ${route.debit.glCode})`,
          `${route.credit.label} (${route.credit.accountId} · GL ${route.credit.glCode})`,
          a.counterparty,
          a.amount,
          a.fee,
          a.currency,
          a.status,
          a.reference,
          a.timestamp,
        ];
      })
    );
  };

  return (
    <AnimatePresence>
      {merchant && (() => {
        const merchantTheme = resolveMerchantCategoryTheme(merchant.category);
        return (
        <div className={clsx('fixed inset-0 z-[85] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-6')}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${merchant.businessName} Merchant Profile`}
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={ORBI_SPRING}
            className={clsx(
              'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
              expandedWorkspace
                ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                : 'max-w-5xl max-h-[90vh] rounded-2xl border border-[var(--color-orbi-border)]'
            )}
          >
            {/* Dynamic Category-Driven Profile Header Banner */}
            <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', merchantTheme.gradient)}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-bold tracking-tight shrink-0 shadow-inner">
                    {getInitials(merchant.businessName)}
                    <span
                      className={clsx(
                        'w-3.5 h-3.5 rounded-full border-2 border-white/80 absolute -bottom-0.5 -right-0.5',
                        resolveStatusDotClass(merchant.status)
                      )}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold tracking-tight truncate">{merchant.businessName}</h2>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                        {merchantTheme.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono whitespace-nowrap">
                        {merchant.id}
                      </span>
                    </div>
                    <div className={clsx('mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', merchantTheme.subText)}>
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 opacity-85" />
                        {merchant.contactEmail}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 opacity-85" />
                        {merchant.country} · {merchant.settlementSchedule}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 opacity-85" />
                        KYB {merchant.kybStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setExpandedWorkspace((v) => !v)}
                    title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                    aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                    className={clsx(
                      'hidden sm:inline-flex p-2 rounded-xl transition-colors shrink-0',
                      expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                    )}
                  >
                    {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close merchant profile"
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Dedicated Quick-Action Bar */}
            <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onContact(merchant.businessName, 'Email / Desk Message', merchant.contactEmail)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> Message Merchant
                </button>
                <button
                  type="button"
                  disabled={!permissions.canWalletCredit}
                  onClick={() => onWalletAdjust(merchant, 'CREDIT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Credit Wallet
                </button>
                <button
                  type="button"
                  disabled={!permissions.canWalletDebit}
                  onClick={() => onWalletAdjust(merchant, 'DEBIT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-amber-500/40 text-xs font-medium text-[var(--color-orbi-text)] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <MinusCircle className="w-3.5 h-3.5 text-amber-500" /> Debit Wallet
                </button>
                <button
                  type="button"
                  disabled={!permissions.canUpdateMerchant}
                  onClick={() => onUpdateFee(merchant)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 text-xs font-medium text-[var(--color-orbi-text)] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Fee ({merchant.feeRateBps} bps)
                </button>
                {pendingBatch && permissions.canSettle && (
                  <button
                    type="button"
                    onClick={() => onReleaseSettlement(pendingBatch.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Banknote className="w-3.5 h-3.5" /> Release {formatMoney(pendingBatch.netAmount, pendingBatch.currency, true)}
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={!permissions.canFreeze}
                onClick={() => onStatusChange(merchant, merchant.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
                className={clsx(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                  merchant.status === 'ACTIVE'
                    ? 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                )}
              >
                {merchant.status === 'ACTIVE' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {merchant.status === 'ACTIVE' ? 'Suspend Merchant' : 'Restore Account'}
              </button>
            </div>

            {/* Scrollable Profile Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* 5 Balanced Performance KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Available Balance</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-accent)]">
                    {formatMoney(primaryBalance, merchant.currency, true)}
                  </div>
                  {totalHeld > 0 && (
                    <div className="text-[10px] font-numeric text-[var(--color-orbi-warning)] mt-0.5">
                      Held {formatMoney(totalHeld, merchant.currency, true)}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Pending Payout</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-warning)]">
                    {formatMoney(merchant.pendingSettlement, merchant.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{merchant.settlementSchedule}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Monthly Volume</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-success)]">
                    {formatMoney(merchant.monthlyVolume, merchant.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Rolling 30d</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Acquiring Fee</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-indigo-600 dark:text-indigo-400">
                    {(merchant.feeRateBps / 100).toFixed(2)}%
                  </div>
                  <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{merchant.feeRateBps} bps</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5 col-span-2 sm:col-span-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Chargeback Rate</div>
                  <div className={clsx('mt-1.5 font-numeric text-base font-bold', merchant.chargebackRatePct >= 0.9 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                    {merchant.chargebackRatePct.toFixed(2)}%
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Risk: {merchant.riskLevel}</div>
                </div>
              </div>

              {/* Settlement & Entity Details Strip */}
              <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                  <span className="text-[var(--color-orbi-text-muted)]">Legal Entity:</span>
                  <span className="font-medium text-[var(--color-orbi-text)] truncate">{merchant.legalName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0" />
                  <span className="text-[var(--color-orbi-text-muted)]">Settlement Bank:</span>
                  <span className="font-mono text-[var(--color-orbi-text)]">{merchant.settlementAccount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0" />
                  <span className="text-[var(--color-orbi-text-muted)]">Onboarded:</span>
                  <span className="font-numeric text-[var(--color-orbi-text)]">{merchant.joinedAt.slice(0, 10)}</span>
                </div>
              </div>

              {/* Wallets + 6-Month Volume Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                    Connected Clearing Wallets ({merchant.wallets.length})
                  </h3>
                  <div className="space-y-2.5">
                    {merchant.wallets.map((w) => (
                      <div
                        key={w.id}
                        onClick={() =>
                          onOpenWalletLedger
                            ? onOpenWalletLedger(merchant, w)
                            : setInternalLedgerWalletId(w.id)
                        }
                        className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 hover:border-[var(--color-orbi-accent)]/60 p-3.5 cursor-pointer transition-colors group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">{w.label}</span>
                          <StatusText status={w.status} />
                        </div>
                        <div className="mt-1.5 flex items-baseline justify-between gap-2">
                          <span className="font-numeric text-lg font-bold text-[var(--color-orbi-text)]">
                            {formatMoney(w.availableBalance, w.currency)}
                          </span>
                          {w.heldBalance > 0 && (
                            <span className="text-[11px] font-numeric text-[var(--color-orbi-warning)]">
                              Held {formatMoney(w.heldBalance, w.currency)}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            {w.id} · {w.accountRef}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-orbi-accent)] whitespace-nowrap shrink-0">
                            <BookOpen className="w-3 h-3" /> Open Ledger
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 flex flex-col">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-2.5">
                    6-Month Processing Volume Trend
                  </h3>
                  <div className="flex-1 min-h-[190px] rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={merchant.volumeHistory} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="merchantProfileVol" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={strokeColor} stopOpacity={0.25} />
                            <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isDark ? '#0F1520' : '#FFFFFF',
                            borderColor: isDark ? 'rgba(148,163,184,0.22)' : '#E5E8EE',
                            borderRadius: '10px',
                            fontSize: '12px',
                          }}
                          formatter={(val: any) => [formatMoney(Number(val), merchant.currency), 'Volume']}
                        />
                        <Area type="monotone" dataKey="volume" stroke={strokeColor} strokeWidth={2.2} fill="url(#merchantProfileVol)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Enabled Rails & Acquiring Capabilities (Inspired by POS Permissions Grid) */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-2.5">
                  Enabled Payment Rails &amp; Account Capabilities
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MERCHANT_CAPABILITIES.map((cap) => (
                    <div
                      key={cap}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40 text-xs font-medium text-[var(--color-orbi-text)]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="truncate">{cap}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Filterable Transaction & Settlement Activity History */}
              <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text)]">
                      Financial Activity History ({merchantActivities.length})
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['ALL', 'SETTLED', 'PENDING', 'HOLD'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setHistoryFilter(f)}
                        className={clsx(
                          'px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors',
                          historyFilter === f
                            ? 'bg-[var(--color-orbi-accent)] text-white'
                            : 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                        )}
                      >
                        {f === 'ALL' ? 'All' : f === 'HOLD' ? 'Hold / Rev' : f.charAt(0) + f.slice(1).toLowerCase()}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleExportStatement}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] ml-1"
                    >
                      <Download className="w-3 h-3" /> CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/50">
                        <th className="py-2.5 px-4">Reference</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Operation &amp; Source (DR) → Destination (CR)</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-4 text-right">Trace</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                      {merchantActivities.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[var(--color-orbi-text-muted)]">
                            No merchant activities match this filter.
                          </td>
                        </tr>
                      ) : (
                        merchantActivities.slice(0, 12).map((act) => {
                          const visual = resolveActivityVisual(act.kind, act.direction);
                          return (
                            <tr key={act.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                              <td className="py-2.5 px-4 whitespace-nowrap"><CopyId value={act.reference} /></td>
                              <td className="py-2.5 px-3 text-[var(--color-orbi-text-muted)] whitespace-nowrap">{formatRelativeTime(act.timestamp)}</td>
                              <td className="py-2.5 px-3 min-w-[200px]">
                                <div className="flex items-center gap-2">
                                  <span className={clsx('inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap', visual.badgeClass)}>
                                    {act.direction === 'IN' ? (
                                      <ArrowDownLeft className="w-3 h-3 shrink-0" />
                                    ) : act.direction === 'OUT' ? (
                                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <RefreshCcw className="w-3 h-3 shrink-0" />
                                    )}
                                    {visual.label}
                                  </span>
                                </div>
                                <RouteFlowCell
                                  route={resolveActorActivityRoute(act)}
                                  inline
                                  showCodes={false}
                                  className="mt-1"
                                />
                              </td>
                              <td className={clsx('py-2.5 px-3 text-right font-numeric font-semibold whitespace-nowrap', visual.amountClass)}>
                                {act.direction === 'IN' ? '+' : act.direction === 'OUT' ? '−' : ''}
                                {formatMoney(act.amount, act.currency)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap"><StatusText status={act.status} /></td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onOpenTransactions(act.reference)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-orbi-accent)] hover:underline"
                                >
                                  Inspect <ExternalLink className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Sticky Clean Footer */}
            <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-[var(--color-orbi-text-muted)]">
                Last activity: <span className="text-[var(--color-orbi-text)]">{formatDateTime(merchant.lastActivityAt)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenTransactions(merchant.businessName)}
                  className="px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                >
                  Open in Transactions
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                >
                  Close Profile
                </button>
              </div>
            </div>
          </motion.div>
        </div>
        );
      })()}
      {!onOpenWalletLedger && merchant && (
        <ActorWalletLedgerModal
          actorType={internalLedgerWalletId ? 'MERCHANT' : null}
          actorId={internalLedgerWalletId ? merchant.id : null}
          walletId={internalLedgerWalletId}
          onClose={() => setInternalLedgerWalletId(null)}
        />
      )}
    </AnimatePresence>
  );
}

interface AgentProfileModalProps {
  agent: AgentProfile | null;
  activities: ActorActivityEntry[];
  onClose: () => void;
  onMoneyOp: (a: AgentProfile, kind: 'FLOAT_TOPUP' | 'FLOAT_RECLAIM' | 'CASH_IN' | 'CASH_OUT') => void;
  onPolicy: (a: AgentProfile) => void;
  onStatusChange: (a: AgentProfile, next: AgentProfile['status']) => void;
  onContact: (label: string, channel: string, detail: string) => void;
  onWalletCreate?: (a: AgentProfile) => void;
  onWalletAdjust?: (a: AgentProfile, w: ActorWallet, direction: 'CREDIT' | 'DEBIT' | 'HOLD' | 'RELEASE_HOLD') => void;
  onWalletStatus?: (a: AgentProfile, w: ActorWallet, next: 'ACTIVE' | 'FROZEN') => void;
  onWalletTransfer?: (a: AgentProfile, fromWallet: ActorWallet) => void;
  onActivityStatus?: (act: ActorActivityEntry, next: 'SETTLED' | 'ON_HOLD' | 'REVERSED') => void;
  onOpenWalletLedger?: (a: AgentProfile, w: ActorWallet) => void;
  permissions: {
    canManageFloat: boolean;
    canWalletCredit: boolean;
    canWalletDebit: boolean;
    canCashOp: boolean;
    canFreeze: boolean;
    canReverse?: boolean;
  };
}

export function AgentProfileModal({
  agent,
  activities,
  onClose,
  onMoneyOp,
  onPolicy,
  onStatusChange,
  onContact,
  onWalletCreate,
  onWalletAdjust,
  onWalletStatus,
  onWalletTransfer,
  onActivityStatus,
  onOpenWalletLedger,
  permissions,
}: AgentProfileModalProps) {
  const [activityFilter, setActivityFilter] = useState<'ALL' | 'FLOAT' | 'CASH_IN' | 'CASH_OUT' | 'WALLET'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ActorActivityEntry['status']>('ALL');
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [internalLedgerWalletId, setInternalLedgerWalletId] = useState<string | null>(null);

  useEffect(() => {
    if (!agent) {
      setExpandedWorkspace(false);
      setInternalLedgerWalletId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (internalLedgerWalletId) return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent, expandedWorkspace, internalLedgerWalletId, onClose]);

  const agentActivities = useMemo(() => {
    if (!agent) return [];
    return activities
      .filter((a) => a.actorId === agent.id)
      .filter((a) => (statusFilter === 'ALL' ? true : a.status === statusFilter))
      .filter((a) => {
        if (activityFilter === 'ALL') return true;
        if (activityFilter === 'FLOAT') return a.kind.includes('FLOAT');
        if (activityFilter === 'CASH_IN') return a.kind.includes('CASH_IN');
        if (activityFilter === 'WALLET') return a.kind === 'WALLET_ADJUST';
        return a.kind.includes('CASH_OUT');
      });
  }, [activities, agent, activityFilter, statusFilter]);

  const floatPct = agent ? Math.min(100, Math.max(3, Math.round((agent.serviceFloat / Math.max(1, agent.maxFloat)) * 100))) : 0;
  const lowFloat = agent ? agent.serviceFloat < agent.minFloat : false;
  const cashInPct = agent ? Math.min(100, Math.round((agent.cashInUsedToday / Math.max(1, agent.dailyCashInLimit)) * 100)) : 0;
  const cashOutPct = agent ? Math.min(100, Math.round((agent.cashOutUsedToday / Math.max(1, agent.dailyCashOutLimit)) * 100)) : 0;

  const handleExportAgentStatement = () => {
    if (!agent) return;
    downloadCsv(
      `orbi-agent-statement-${agent.agentCode}.csv`,
      ['Activity ID', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Reference', 'Actor', 'Timestamp', 'Note'],
      agentActivities.map((a) => {
        const route = resolveActorActivityRoute(a);
        return [
          a.id,
          a.kind,
          a.direction,
          `${route.debit.label} (${route.debit.accountId} · GL ${route.debit.glCode})`,
          `${route.credit.label} (${route.credit.accountId} · GL ${route.credit.glCode})`,
          a.counterparty,
          a.amount,
          a.fee,
          a.currency,
          a.status,
          a.reference,
          a.actor,
          a.timestamp,
          a.note || '',
        ];
      })
    );
  };

  const handleExportAgentStatementPdf = () => {
    if (!agent) return;
    downloadAgentTransactionsPdf({
      title: `Agent Ledger — ${agent.name} (${agent.agentCode})`,
      subtitle: `${agent.region}, ${agent.country} · Filter: ${activityFilter} · Status: ${statusFilter}`,
      filename: `orbi-agent-statement-${agent.agentCode}.pdf`,
      summaryItems: [
        { label: 'Service Float', value: formatMoney(agent.serviceFloat, agent.currency) },
        { label: 'Accrued Commission', value: formatMoney(agent.accruedCommission, agent.currency) },
        { label: 'Wallets Linked', value: String(agent.wallets?.length ?? 0) },
        { label: 'Ledger Entries', value: String(agentActivities.length) },
      ],
      entries: agentActivities,
    });
  };

  return (
    <AnimatePresence>
      {agent && (() => {
        const agentTheme = resolveAgentTierTheme(agent.tier);
        return (
        <div className={clsx('fixed inset-0 z-[85] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-6')}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${agent.name} Agent Profile`}
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={ORBI_SPRING}
            className={clsx(
              'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
              expandedWorkspace
                ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                : 'max-w-5xl max-h-[90vh] rounded-2xl border border-[var(--color-orbi-border)]'
            )}
          >
            {/* Dynamic Tier-Driven Agent Header Banner */}
            <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', agentTheme.gradient)}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-bold tracking-tight shrink-0 shadow-inner">
                    {getInitials(agent.name)}
                    <span
                      className={clsx(
                        'w-3.5 h-3.5 rounded-full border-2 border-white/80 absolute -bottom-0.5 -right-0.5',
                        resolveStatusDotClass(agent.status)
                      )}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold tracking-tight truncate">{agent.name}</h2>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                        {agentTheme.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono whitespace-nowrap">
                        {agent.agentCode}
                      </span>
                    </div>
                    <div className={clsx('mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', agentTheme.subText)}>
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 opacity-85" />
                        {agent.phone || 'No phone on file'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 opacity-85" />
                        {agent.region}, {agent.country}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        ID: {agent.id}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setExpandedWorkspace((v) => !v)}
                    title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                    aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                    className={clsx(
                      'hidden sm:inline-flex p-2 rounded-xl transition-colors shrink-0',
                      expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                    )}
                  >
                    {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close agent profile"
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Dedicated Agent Quick-Action Bar */}
            <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onContact(agent.name, 'Direct Call / SMS', agent.phone || agent.agentCode)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" /> Call Agent
                </button>
                <button
                  type="button"
                  disabled={!permissions.canManageFloat && !permissions.canWalletCredit}
                  onClick={() => onMoneyOp(agent, 'FLOAT_TOPUP')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Top-Up Float
                </button>
                <button
                  type="button"
                  disabled={!permissions.canManageFloat && !permissions.canWalletDebit}
                  onClick={() => onMoneyOp(agent, 'FLOAT_RECLAIM')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <MinusCircle className="w-3.5 h-3.5" /> Reclaim Float
                </button>
                <button
                  type="button"
                  disabled={!permissions.canCashOp && !permissions.canManageFloat}
                  onClick={() => onMoneyOp(agent, 'CASH_IN')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:border-emerald-500/40 disabled:opacity-40 whitespace-nowrap"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" /> Cash-In
                </button>
                <button
                  type="button"
                  disabled={!permissions.canCashOp && !permissions.canManageFloat}
                  onClick={() => onMoneyOp(agent, 'CASH_OUT')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:border-amber-500/40 disabled:opacity-40 whitespace-nowrap"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-500" /> Cash-Out
                </button>
                <button
                  type="button"
                  disabled={!permissions.canManageFloat}
                  onClick={() => onPolicy(agent)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Float Policy
                </button>
              </div>

              <div className="flex items-center gap-2">
                {agent.status === 'ACTIVE' && permissions.canFreeze && (
                  <button
                    type="button"
                    onClick={() => onStatusChange(agent, 'PAUSED')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-medium whitespace-nowrap"
                  >
                    <PauseCircle className="w-3.5 h-3.5" /> Pause
                  </button>
                )}
                <button
                  type="button"
                  disabled={!permissions.canFreeze}
                  onClick={() => onStatusChange(agent, agent.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE')}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                    agent.status === 'ACTIVE'
                      ? 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  )}
                >
                  {agent.status === 'ACTIVE' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {agent.status === 'ACTIVE' ? 'Freeze Agent' : 'Activate'}
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* 5 Balanced KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Service Float</div>
                  <div className={clsx('mt-1.5 font-numeric text-base font-bold', lowFloat ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-success)]')}>
                    {formatMoney(agent.serviceFloat, agent.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{lowFloat ? 'Below floor!' : `${floatPct}% of cap`}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Cash-In Today</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-accent)]">
                    {formatMoney(agent.cashInUsedToday, agent.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{cashInPct}% of daily cap</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Cash-Out Today</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-warning)]">
                    {formatMoney(agent.cashOutUsedToday, agent.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{cashOutPct}% of daily cap</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Accrued Comm.</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-indigo-600 dark:text-indigo-400">
                    {formatMoney(agent.accruedCommission, agent.currency, true)}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{agent.commissionRateBps} bps rate</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5 col-span-2 sm:col-span-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Monthly Volume</div>
                  <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-text)]">
                    {formatMoney(agent.monthlyVolume, agent.currency, true)}
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Risk: {agent.riskLevel}</div>
                </div>
              </div>

              {/* Float Health Gauge + Daily Velocity Bars */}
              <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-orbi-text)]">
                    <HandCoins className="w-4 h-4 text-emerald-500" />
                    Service Float Health &amp; Daily Cash Limits
                  </div>
                  <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                    Floor {formatMoney(agent.minFloat, agent.currency, true)} · Cap {formatMoney(agent.maxFloat, agent.currency, true)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.04, floatPct / 100) }}
                    transition={{ duration: 0.5, ease: ORBI_EASE }}
                    style={{ transformOrigin: 'left center' }}
                    className={clsx('h-full w-full rounded-full', lowFloat ? 'bg-red-500' : 'bg-emerald-500')}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--color-orbi-text-muted)]">Cash-In Utilization</span>
                      <span className="font-numeric font-medium text-[var(--color-orbi-text)]">
                        {formatMoney(agent.cashInUsedToday, agent.currency, true)} / {formatMoney(agent.dailyCashInLimit, agent.currency, true)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--color-orbi-accent)]" style={{ width: `${Math.max(3, cashInPct)}%` }} />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--color-orbi-text-muted)]">Cash-Out Utilization</span>
                      <span className="font-numeric font-medium text-[var(--color-orbi-text)]">
                        {formatMoney(agent.cashOutUsedToday, agent.currency, true)} / {formatMoney(agent.dailyCashOutLimit, agent.currency, true)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.max(3, cashOutPct)}%` }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Outlet Capabilities & Permissions Grid */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-2.5">
                  Authorized Outlet Services &amp; Permissions
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AGENT_CAPABILITIES.map((cap, idx) => {
                    const enabled = agent.tier === 'SUPER_AGENT' || idx < (agent.tier === 'STANDARD' ? 6 : 4);
                    return (
                      <div
                        key={cap}
                        className={clsx(
                          'flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium',
                          enabled
                            ? 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40 text-[var(--color-orbi-text)]'
                            : 'border-[var(--color-orbi-border)]/50 bg-[var(--color-orbi-bg)]/30 text-[var(--color-orbi-text-muted)] opacity-60'
                        )}
                      >
                        <CheckCircle2 className={clsx('w-3.5 h-3.5 shrink-0', enabled ? 'text-emerald-500' : 'text-[var(--color-orbi-text-muted)]')} />
                        <span className="truncate">{cap}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Connected Wallets & Treasury Controls */}
              {((agent.wallets && agent.wallets.length > 0) || onWalletCreate) && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" /> Connected Agent Wallets ({agent.wallets?.length ?? 0})
                    </h3>
                    {onWalletCreate && (
                      <button
                        type="button"
                        disabled={!permissions.canManageFloat && !permissions.canWalletCredit}
                        onClick={() => onWalletCreate(agent)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium transition-colors"
                      >
                        <PlusCircle className="w-3 h-3" /> New Wallet
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(agent.wallets ?? []).map((w) => {
                      const canTransfer = Boolean(onWalletTransfer && (agent.wallets?.length ?? 0) >= 2 && w.status === 'ACTIVE');
                      return (
                        <div
                          key={w.id}
                          onClick={() =>
                            onOpenWalletLedger
                              ? onOpenWalletLedger(agent, w)
                              : setInternalLedgerWalletId(w.id)
                          }
                          className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 hover:border-emerald-500/60 p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors group"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[var(--color-orbi-text)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors truncate">{w.label}</span>
                                <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">{w.currency}</span>
                              </div>
                              <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5 truncate">{w.accountRef}</div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <StatusText status={w.status} />
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                <BookOpen className="w-3 h-3" /> Open Ledger
                              </span>
                            </div>
                          </div>
                          <div className="flex items-end justify-between gap-3">
                            <div>
                              <div className="text-[10px] uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Available</div>
                              <div className="font-numeric text-base font-bold text-[var(--color-orbi-text)]">
                                {formatMoney(w.availableBalance, w.currency)}
                              </div>
                            </div>
                            {w.heldBalance > 0 && (
                              <div className="text-right">
                                <div className="text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-400">Held</div>
                                <div className="font-numeric text-xs font-semibold text-amber-600 dark:text-amber-400">
                                  {formatMoney(w.heldBalance, w.currency)}
                                </div>
                              </div>
                            )}
                          </div>
                          {(onWalletAdjust || onWalletTransfer || onWalletStatus) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--color-orbi-border)]/70" onClick={(e) => e.stopPropagation()}>
                              {onWalletAdjust && (
                                <>
                                  <button
                                    type="button"
                                    disabled={(!permissions.canWalletCredit && !permissions.canManageFloat) || w.status === 'FROZEN'}
                                    onClick={() => onWalletAdjust(agent, w, 'CREDIT')}
                                    className="px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25 disabled:opacity-40 text-[11px] font-medium"
                                  >
                                    + Credit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={(!permissions.canWalletDebit && !permissions.canManageFloat) || w.status === 'FROZEN' || w.availableBalance <= 0}
                                    onClick={() => onWalletAdjust(agent, w, 'DEBIT')}
                                    className="px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-[11px] font-medium"
                                  >
                                    − Debit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={(!permissions.canFreeze && !permissions.canManageFloat) || w.availableBalance <= 0}
                                    onClick={() => onWalletAdjust(agent, w, 'HOLD')}
                                    className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                  >
                                    Hold
                                  </button>
                                  {w.heldBalance > 0 && (
                                    <button
                                      type="button"
                                      disabled={!permissions.canFreeze && !permissions.canManageFloat}
                                      onClick={() => onWalletAdjust(agent, w, 'RELEASE_HOLD')}
                                      className="px-2 py-1 rounded-lg border border-sky-500/30 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 disabled:opacity-40 text-[11px] font-medium"
                                    >
                                      Release
                                    </button>
                                  )}
                                </>
                              )}
                              {canTransfer && onWalletTransfer && (
                                <button
                                  type="button"
                                  disabled={(!permissions.canManageFloat && !permissions.canWalletDebit) || w.availableBalance <= 0}
                                  onClick={() => onWalletTransfer(agent, w)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-[11px] font-medium"
                                >
                                  <ArrowLeftRight className="w-3 h-3" /> Sweep
                                </button>
                              )}
                              {onWalletStatus && (
                                <button
                                  type="button"
                                  disabled={!permissions.canFreeze && !permissions.canManageFloat}
                                  onClick={() => onWalletStatus(agent, w, w.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE')}
                                  className={clsx(
                                    'ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium disabled:opacity-40',
                                    w.status === 'ACTIVE'
                                      ? 'border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  )}
                                >
                                  {w.status === 'ACTIVE' ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                  {w.status === 'ACTIVE' ? 'Freeze' : 'Unfreeze'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Filterable Float & Cash Activity Log */}
              <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text)]">
                    Transactions &amp; Wallet Log ({agentActivities.length})
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {([
                      ['ALL', 'All'],
                      ['FLOAT', 'Float Ops'],
                      ['CASH_IN', 'Cash-In'],
                      ['CASH_OUT', 'Cash-Out'],
                      ['WALLET', 'Wallets'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActivityFilter(key)}
                        className={clsx(
                          'px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors',
                          activityFilter === key
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ActorActivityEntry['status'])}
                      aria-label="Filter transactions by status"
                      className="h-7 px-2 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[11px] font-medium text-[var(--color-orbi-text)] focus:outline-none ml-0.5"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="SETTLED">Settled</option>
                      <option value="PENDING">Pending</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="REVERSED">Reversed</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleExportAgentStatement}
                      title="Export filtered ledger as CSV"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] ml-0.5"
                    >
                      <Download className="w-3 h-3" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAgentStatementPdf}
                      title="Export filtered ledger as PDF statement"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                    >
                      <FileText className="w-3 h-3 text-red-500" /> PDF
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/50">
                        <th className="py-2.5 px-4">Reference</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Operation &amp; Source (DR) → Destination (CR)</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3 text-right">Status</th>
                        {onActivityStatus && <th className="py-2.5 px-4 text-right">Controls</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                      {agentActivities.length === 0 ? (
                        <tr>
                          <td colSpan={onActivityStatus ? 6 : 5} className="py-8 text-center text-[var(--color-orbi-text-muted)]">
                            No agent activity records match this filter.
                          </td>
                        </tr>
                      ) : (
                        agentActivities.slice(0, 20).map((act) => {
                          const visual = resolveActivityVisual(act.kind, act.direction);
                          const canReverseTx = permissions.canReverse ?? permissions.canFreeze;
                          return (
                            <tr key={act.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                              <td className="py-2.5 px-4 whitespace-nowrap"><CopyId value={act.reference} /></td>
                              <td className="py-2.5 px-3 text-[var(--color-orbi-text-muted)] whitespace-nowrap">{formatRelativeTime(act.timestamp)}</td>
                              <td className="py-2.5 px-3 min-w-[200px]">
                                <span className={clsx('inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap', visual.badgeClass)}>
                                  {act.direction === 'IN' ? (
                                    <ArrowDownLeft className="w-3 h-3 shrink-0" />
                                  ) : act.direction === 'OUT' ? (
                                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <RefreshCcw className="w-3 h-3 shrink-0" />
                                  )}
                                  {visual.label}
                                </span>
                                <RouteFlowCell
                                  route={resolveActorActivityRoute(act)}
                                  inline
                                  showCodes={false}
                                  className="mt-1"
                                />
                              </td>
                              <td className={clsx('py-2.5 px-3 text-right font-numeric font-semibold whitespace-nowrap', visual.amountClass)}>
                                {act.direction === 'IN' ? '+' : act.direction === 'OUT' ? '−' : ''}
                                {formatMoney(act.amount, act.currency)}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap"><StatusText status={act.status} /></td>
                              {onActivityStatus && (
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  {act.status === 'REVERSED' ? (
                                    <span className="text-[10px] text-[var(--color-orbi-text-muted)]">Reversed</span>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      {(act.status === 'PENDING' || act.status === 'ON_HOLD') && (
                                        <button
                                          type="button"
                                          disabled={!permissions.canManageFloat && !permissions.canWalletCredit}
                                          onClick={() => onActivityStatus(act, 'SETTLED')}
                                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[10px] font-medium"
                                        >
                                          {act.status === 'ON_HOLD' ? 'Release' : 'Settle'}
                                        </button>
                                      )}
                                      {(act.status === 'SETTLED' || act.status === 'PENDING') && (
                                        <button
                                          type="button"
                                          disabled={!permissions.canFreeze && !permissions.canManageFloat}
                                          onClick={() => onActivityStatus(act, 'ON_HOLD')}
                                          className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[10px] font-medium"
                                        >
                                          Hold
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={!canReverseTx}
                                        onClick={() => onActivityStatus(act, 'REVERSED')}
                                        title="Reverse transaction"
                                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[10px] font-medium"
                                      >
                                        <RotateCcw className="w-2.5 h-2.5" /> Reverse
                                      </button>
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Sticky Clean Footer */}
            <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-[var(--color-orbi-text-muted)]">
                Joined: <span className="font-numeric text-[var(--color-orbi-text)]">{agent.joinedAt.slice(0, 10)}</span> · Last active <span className="text-[var(--color-orbi-text)]">{formatRelativeTime(agent.lastActivityAt)}</span>
              </div>
              <div className="flex items-center gap-2">
                {permissions.canManageFloat && (
                  <button
                    type="button"
                    onClick={() => onPolicy(agent)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                  >
                    Edit Float Policy
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white transition-colors"
                >
                  Close Profile
                </button>
              </div>
            </div>
          </motion.div>
        </div>
        );
      })()}
      {!onOpenWalletLedger && agent && (
        <ActorWalletLedgerModal
          actorType={internalLedgerWalletId ? 'AGENT' : null}
          actorId={internalLedgerWalletId ? agent.id : null}
          walletId={internalLedgerWalletId}
          onClose={() => setInternalLedgerWalletId(null)}
        />
      )}
    </AnimatePresence>
  );
}

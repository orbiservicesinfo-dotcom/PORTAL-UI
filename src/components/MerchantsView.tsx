import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MessageSquare,
  PauseCircle,
  Plus,
  RefreshCcw,
  RotateCcw,
  SlidersHorizontal,
  Unlock,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type { ActorWallet, MerchantProfile, MerchantSettlement } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { resolveActorActivityRoute, resolveSettlementRoute } from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { useMaskBalances } from '../lib/displayPrefs';
import { useActionModal } from './ui/ActionModal';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import { getInitials, MerchantProfileModal } from './ActorProfileModals';
import { ActorWalletLedgerModal } from './ActorWalletLedgerModal';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  resolveActivityVisual,
  resolveMerchantCategoryTheme,
  resolveStatusDotClass,
} from './ui/profileThemes';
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

type MerchantTab = 'directory' | 'wallets' | 'settlements' | 'activity' | 'rebates' | 'onboarding';
type SettlementFilter = 'ALL' | MerchantSettlement['status'];
type ActivityKindFilter = 'ALL' | 'CHECKOUT' | 'SETTLEMENT' | 'REFUND' | 'CHARGEBACK_HOLD' | 'WALLET_ADJUST';

const MASK = '••••••';

export function MerchantsView({ initialTab }: { initialTab?: string }) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const balancesHidden = useMaskBalances();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<MerchantTab>(() => {
    if (
      initialTab === 'wallets' ||
      initialTab === 'settlements' ||
      initialTab === 'activity' ||
      initialTab === 'rebates' ||
      initialTab === 'onboarding'
    ) {
      return initialTab;
    }
    return 'directory';
  });
  const [layoutMode, setLayoutMode] = useState<'cards' | 'table'>('cards');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [walletStatusFilter, setWalletStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FROZEN'>('ALL');
  const [settlementFilter, setSettlementFilter] = useState<SettlementFilter>('ALL');
  const [activityKind, setActivityKind] = useState<ActivityKindFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedMerchantId, setSelectedMerchantId] = useState<string | null>(null);
  const [ledgerTarget, setLedgerTarget] = useState<{ actorId: string; walletId: string } | null>(null);

  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'CUSTOMER_CARE';

  const canRead =
    hasPermission('merchant.read') ||
    hasPermission('user.read') ||
    hasPermission('service_access.review');
  const canCreateMerchant = hasPermission('merchant.create');
  const canUpdateMerchant = hasPermission('merchant.update');
  const canSettle = hasPermission('merchant.settlement');
  const canWalletCredit = hasPermission('wallet.credit');
  const canWalletDebit = hasPermission('wallet.debit');
  const canFreeze = hasPermission('user.freeze') || hasPermission('wallet.freeze');
  const canReviewAccess =
    hasPermission('service_access.review') || hasPermission('admin.user.manage');
  const canReverse = hasPermission('transaction.reverse');

  const maskMoney = (amount: number, currency = 'USD', compact = false) =>
    balancesHidden ? MASK : formatMoney(amount, currency, compact);

  const selectedMerchant = selectedMerchantId
    ? store.merchants.find((m) => m.id === selectedMerchantId) || null
    : null;

  const merchantActivitiesAll = useMemo(
    () => store.actorActivities.filter((item) => item.actorType === 'MERCHANT'),
    [store.actorActivities]
  );

  const merchantCommissionsAll = useMemo(
    () => store.commissions.filter((c) => c.actorType === 'MERCHANT'),
    [store.commissions]
  );

  const merchantRequestsAll = useMemo(
    () =>
      store.serviceAccessRequests.filter(
        (r) => r.requestedRole === 'MERCHANT' || r.requestedRole === 'ENTERPRISE_API'
      ),
    [store.serviceAccessRequests]
  );

  const stats = useMemo(() => {
    const activeCount = store.merchants.filter((m) => m.status === 'ACTIVE').length;
    const verifiedKyb = store.merchants.filter((m) => m.kybStatus === 'VERIFIED').length;
    const monthlyVolume = store.merchants.reduce((s, m) => s + m.monthlyVolume, 0);
    const pendingSettlements = store.merchantSettlements.filter(
      (s) => s.status === 'PENDING' || s.status === 'ON_HOLD'
    );
    const pendingSettlementAmount = pendingSettlements.reduce((s, x) => s + x.netAmount, 0);
    const avgFeeBps =
      store.merchants.length > 0
        ? Math.round(store.merchants.reduce((s, m) => s + m.feeRateBps, 0) / store.merchants.length)
        : 0;
    const avgChargeback =
      store.merchants.length > 0
        ? store.merchants.reduce((s, m) => s + m.chargebackRatePct, 0) / store.merchants.length
        : 0;
    const pendingRequests = merchantRequestsAll.filter((r) => r.status === 'PENDING').length;
    return {
      activeCount,
      verifiedKyb,
      monthlyVolume,
      pendingSettlementCount: pendingSettlements.length,
      pendingSettlementAmount,
      avgFeeBps,
      avgChargeback,
      pendingRequests,
    };
  }, [store.merchants, store.merchantSettlements, merchantRequestsAll]);

  const q = search.trim().toLowerCase();

  const filteredMerchants = useMemo(
    () =>
      store.merchants.filter((m) => {
        if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
        if (!q) return true;
        return (
          m.businessName.toLowerCase().includes(q) ||
          m.legalName.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.contactEmail.toLowerCase().includes(q) ||
          m.country.toLowerCase().includes(q)
        );
      }),
    [store.merchants, q, statusFilter]
  );

  const allMerchantWallets = useMemo(
    () =>
      store.merchants.flatMap((merchant) =>
        merchant.wallets.map((wallet) => ({ merchant, wallet }))
      ),
    [store.merchants]
  );

  const filteredMerchantWallets = useMemo(
    () =>
      allMerchantWallets.filter(({ merchant, wallet }) => {
        if (walletStatusFilter !== 'ALL' && wallet.status !== walletStatusFilter) return false;
        if (!q) return true;
        return (
          merchant.businessName.toLowerCase().includes(q) ||
          merchant.id.toLowerCase().includes(q) ||
          wallet.label.toLowerCase().includes(q) ||
          wallet.id.toLowerCase().includes(q) ||
          wallet.accountRef.toLowerCase().includes(q) ||
          wallet.currency.toLowerCase().includes(q)
        );
      }),
    [allMerchantWallets, walletStatusFilter, q]
  );

  const filteredSettlements = useMemo(
    () =>
      store.merchantSettlements.filter((s) => {
        if (settlementFilter !== 'ALL' && s.status !== settlementFilter) return false;
        if (!q) return true;
        return (
          s.merchantName.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.rail.toLowerCase().includes(q) ||
          s.periodLabel.toLowerCase().includes(q)
        );
      }),
    [store.merchantSettlements, settlementFilter, q]
  );

  const filteredActivities = useMemo(
    () =>
      merchantActivitiesAll.filter((item) => {
        if (activityKind !== 'ALL' && item.kind !== activityKind) return false;
        if (!q) return true;
        return (
          item.actorName.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.reference.toLowerCase().includes(q) ||
          item.counterparty.toLowerCase().includes(q)
        );
      }),
    [merchantActivitiesAll, activityKind, q]
  );

  const filteredCommissions = useMemo(
    () =>
      merchantCommissionsAll.filter((c) => {
        if (!q) return true;
        return (
          c.actorName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.periodLabel.toLowerCase().includes(q)
        );
      }),
    [merchantCommissionsAll, q]
  );

  const filteredRequests = useMemo(
    () =>
      merchantRequestsAll.filter((r) => {
        if (!q) return true;
        return (
          r.applicantName.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.categoryOrRegion.toLowerCase().includes(q)
        );
      }),
    [merchantRequestsAll, q]
  );

  // ---------- Handlers ----------
  const handleRegisterMerchant = async () => {
    const res = await openForm({
      title: 'Onboard merchant account',
      description: 'Provisions a commercial merchant profile and default settlement clearing wallet.',
      confirmLabel: 'Create Merchant',
      fields: [
        { name: 'businessName', label: 'Trading / Business Name', placeholder: 'e.g. Coastline Imports Ltd', required: true },
        { name: 'legalName', label: 'Registered Legal Name', placeholder: 'Coastline Imports Holdings Ltd', required: true },
        { name: 'category', label: 'Category', placeholder: 'e.g. Retail & E-Commerce', required: true },
        { name: 'contactEmail', label: 'Treasury Email', placeholder: 'finance@coastline.com', required: true },
        { name: 'country', label: 'Country (ISO-2)', defaultValue: 'US', required: true },
        {
          name: 'currency',
          label: 'Settlement Currency',
          type: 'select',
          options: [
            { label: 'USD', value: 'USD' },
            { label: 'EUR', value: 'EUR' },
            { label: 'GBP', value: 'GBP' },
            { label: 'TZS', value: 'TZS' },
            { label: 'KES', value: 'KES' },
          ],
          required: true,
        },
        { name: 'feeRateBps', label: 'Fee Rate (bps)', type: 'number', defaultValue: '150', required: true },
        {
          name: 'settlementSchedule',
          label: 'Settlement Schedule',
          type: 'select',
          options: [
            { label: 'T+0 Instant', value: 'T+0 Instant' },
            { label: 'T+1 Next Day', value: 'T+1 Next Day' },
            { label: 'T+2 Standard', value: 'T+2 Standard' },
          ],
          required: true,
        },
      ],
    });
    if (!res) return;
    const created = bankingActions.registerMerchant({
      businessName: res.businessName,
      legalName: res.legalName,
      category: res.category,
      contactEmail: res.contactEmail,
      country: res.country,
      currency: res.currency,
      feeRateBps: Number(res.feeRateBps) || 150,
      settlementSchedule: (res.settlementSchedule as MerchantProfile['settlementSchedule']) || 'T+1 Next Day',
      actor,
      role,
    });
    toast('Merchant onboarded', 'success', `${created.businessName} (${created.id}) created.`);
    setSelectedMerchantId(created.id);
  };

  const handleMerchantWalletAdjust = async (m: MerchantProfile, direction: 'CREDIT' | 'DEBIT') => {
    const res = await openForm({
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} merchant wallet — ${m.businessName}`,
      description: 'Posts an immediate audited wallet adjustment and logs to merchant activity.',
      confirmLabel: direction === 'CREDIT' ? 'Post Credit' : 'Post Debit',
      tone: direction === 'DEBIT' ? 'danger' : 'primary',
      fields: [
        {
          name: 'walletId',
          label: 'Target Wallet',
          type: 'select',
          options: m.wallets.map((w) => ({
            label: `${w.label} (${w.currency} · ${formatMoney(w.availableBalance, w.currency)})`,
            value: w.id,
          })),
          required: true,
        },
        { name: 'amount', label: 'Amount', type: 'number', placeholder: '5000.00', required: true },
        {
          name: 'reason',
          label: 'Audit Reason',
          type: 'textarea',
          placeholder: 'Rebate, settlement correction, reserve release…',
          required: true,
        },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive adjustment amount.');
      return;
    }
    bankingActions.adjustMerchantWallet({
      merchantId: m.id,
      walletId: res.walletId,
      direction,
      amount,
      reason: res.reason,
      actor,
      role,
    });
    toast(
      `Wallet ${direction.toLowerCase()}ed`,
      'success',
      `${m.businessName} adjusted by ${amount.toLocaleString()}.`
    );
  };

  const handleMerchantSingleWalletAction = async (
    m: MerchantProfile,
    w: ActorWallet,
    direction: 'CREDIT' | 'DEBIT' | 'HOLD' | 'RELEASE_HOLD'
  ) => {
    const labelMap = {
      CREDIT: 'Credit wallet',
      DEBIT: 'Debit wallet',
      HOLD: 'Place hold',
      RELEASE_HOLD: 'Release hold',
    };
    const res = await openForm({
      title: `${labelMap[direction]} — ${w.label}`,
      description: `${m.businessName} · Available ${formatMoney(w.availableBalance, w.currency)} · Held ${formatMoney(w.heldBalance, w.currency)}`,
      confirmLabel: labelMap[direction],
      tone: direction === 'DEBIT' || direction === 'HOLD' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${w.currency})`, type: 'number', placeholder: '1000.00', required: true },
        { name: 'reason', label: 'Audit Reason', type: 'textarea', placeholder: 'Settlement correction, chargeback reserve, or release note…', required: true },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive amount.');
      return;
    }
    if (direction === 'CREDIT' || direction === 'DEBIT') {
      bankingActions.adjustMerchantWallet({
        merchantId: m.id,
        walletId: w.id,
        direction,
        amount,
        reason: res.reason,
        actor,
        role,
      });
    } else {
      bankingActions.holdMerchantWalletFunds({
        merchantId: m.id,
        walletId: w.id,
        action: direction,
        amount,
        reason: res.reason,
        actor,
        role,
      });
    }
    toast(labelMap[direction], 'success', `${formatMoney(amount, w.currency)} applied to ${w.label}.`);
  };

  const handleMerchantWalletStatus = async (m: MerchantProfile, w: ActorWallet, next: 'ACTIVE' | 'FROZEN') => {
    const res = await confirm({
      title: `${next === 'FROZEN' ? 'Freeze' : 'Unfreeze'} ${w.label}`,
      description: `${m.businessName} (${w.accountRef})`,
      confirmLabel: next === 'FROZEN' ? 'Freeze Wallet' : 'Unfreeze Wallet',
      tone: next === 'FROZEN' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateMerchantWalletStatus({
      merchantId: m.id,
      walletId: w.id,
      status: next,
      reason: res.reason,
      actor,
      role,
    });
    toast(`Wallet ${next === 'FROZEN' ? 'frozen' : 'unfrozen'}`, next === 'FROZEN' ? 'warning' : 'success', w.label);
  };

  const handleMerchantFee = async (m: MerchantProfile) => {
    const res = await openForm({
      title: `Update fee schedule — ${m.businessName}`,
      description: `Current fee rate: ${m.feeRateBps} bps (${(m.feeRateBps / 100).toFixed(2)}%).`,
      confirmLabel: 'Save Fee Rate',
      fields: [
        { name: 'feeRateBps', label: 'New Fee Rate (bps)', type: 'number', defaultValue: String(m.feeRateBps), required: true },
        { name: 'reason', label: 'Commercial / Audit Justification', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    const bps = Number(res.feeRateBps);
    if (!Number.isFinite(bps) || bps < 0) return;
    bankingActions.updateMerchantFeeRate(m.id, bps, res.reason, actor, role);
    toast('Fee rate updated', 'success', `${m.businessName} set to ${bps} bps.`);
  };

  const handleMerchantStatus = async (m: MerchantProfile, next: MerchantProfile['status']) => {
    const res = await confirm({
      title: `${next === 'ACTIVE' ? 'Restore' : next === 'SUSPENDED' ? 'Suspend' : 'Restrict'} ${m.businessName}`,
      description:
        next === 'ACTIVE'
          ? 'Unfreezes merchant clearing wallets and restores settlement processing.'
          : 'Freezes merchant settlement wallets and pauses outbound payouts.',
      confirmLabel: next === 'ACTIVE' ? 'Restore Merchant' : 'Apply Control',
      tone: next === 'ACTIVE' ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateMerchantStatus(m.id, next, res.reason, actor, role);
    toast(
      'Merchant status updated',
      next === 'ACTIVE' ? 'success' : 'warning',
      `${m.businessName} is now ${next.toLowerCase()}.`
    );
  };

  const handleSettlementAction = async (id: string, action: 'SETTLE' | 'HOLD' | 'REVERSE') => {
    const stl = store.merchantSettlements.find((s) => s.id === id);
    if (!stl) return;
    if (action === 'SETTLE') {
      const res = await confirm({
        title: `Release settlement ${stl.id}`,
        description: `Transfer ${formatMoney(stl.netAmount, stl.currency)} net proceeds to ${stl.merchantName} via ${stl.rail}.`,
        confirmLabel: 'Release Payout',
        tone: 'primary',
        requireReason: false,
      });
      if (!res.confirmed) return;
      bankingActions.settleMerchantBatch(stl.id, actor, role);
      toast('Settlement released', 'success', `${stl.merchantName} settled via ${stl.rail}.`);
      return;
    }
    const res = await confirm({
      title: action === 'REVERSE' ? `Reverse settlement ${stl.id}` : `Hold settlement ${stl.id}`,
      description: `${stl.merchantName} · ${formatMoney(stl.netAmount, stl.currency)}`,
      confirmLabel: action === 'REVERSE' ? 'Reverse Settlement' : 'Place Hold',
      tone: action === 'REVERSE' ? 'danger' : 'warning',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateSettlementStatus(
      stl.id,
      action === 'REVERSE' ? 'REVERSED' : 'ON_HOLD',
      res.reason,
      actor,
      role
    );
    toast(
      action === 'REVERSE' ? 'Settlement reversed' : 'Settlement placed on hold',
      'warning',
      stl.id
    );
  };

  const handleCommissionAction = async (id: string, next: 'PAID' | 'DISPUTED' | 'HELD') => {
    const c = store.commissions.find((x) => x.id === id);
    if (!c) return;
    const res = await confirm({
      title: `${next === 'PAID' ? 'Pay out' : next === 'DISPUTED' ? 'Dispute' : 'Hold'} rebate ${c.id}`,
      description: `${c.actorName} · ${formatMoney(c.amount, c.currency)} (${c.periodLabel})`,
      confirmLabel: next === 'PAID' ? 'Release Rebate' : 'Update Status',
      tone: next === 'PAID' ? 'primary' : 'warning',
      requireReason: next !== 'PAID',
    });
    if (!res.confirmed) return;
    bankingActions.updateCommissionStatus(
      id,
      next,
      res.reason || 'Released via scheduled merchant rebate run.',
      actor,
      role
    );
    toast(`Rebate ${next.toLowerCase()}`, next === 'PAID' ? 'success' : 'warning', c.actorName);
  };

  const handleReviewAccess = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const req = store.serviceAccessRequests.find((r) => r.id === id);
    if (!req) return;
    const res = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} ${req.requestedRole.replace(/_/g, ' ')} access`,
      description:
        decision === 'APPROVED'
          ? `Approving ${req.applicantName} automatically provisions their live merchant profile.`
          : `Record a rejection decision for ${req.applicantName}.`,
      confirmLabel: decision === 'APPROVED' ? 'Approve & Provision' : 'Reject Request',
      tone: decision === 'REJECTED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.reviewServiceAccessRequest(id, decision, res.reason, actor, role);
    toast(
      decision === 'APPROVED' ? 'Merchant provisioned' : 'Application rejected',
      decision === 'APPROVED' ? 'success' : 'warning',
      req.applicantName
    );
  };

  const handleExport = () => {
    if (activeTab === 'settlements') {
      downloadCsv(
        'orbi-merchant-settlements.csv',
        ['ID', 'Merchant', 'Period', 'Rail', 'TxCount', 'Gross', 'Fee', 'Net', 'Currency', 'Status'],
        filteredSettlements.map((s) => [
          s.id,
          s.merchantName,
          s.periodLabel,
          s.rail,
          s.txCount,
          s.grossAmount,
          s.feeAmount,
          s.netAmount,
          s.currency,
          s.status,
        ])
      );
    } else if (activeTab === 'activity') {
      downloadCsv(
        'orbi-merchant-activity.csv',
        ['ID', 'Merchant', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Reference', 'Timestamp'],
        filteredActivities.map((a) => {
          const route = resolveActorActivityRoute(a);
          return [
            a.id,
            a.actorName,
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
    } else if (activeTab === 'rebates') {
      downloadCsv(
        'orbi-merchant-rebates.csv',
        ['ID', 'Merchant', 'Period', 'GrossVolume', 'RateBps', 'Amount', 'Currency', 'Status'],
        filteredCommissions.map((c) => [c.id, c.actorName, c.periodLabel, c.grossVolume, c.rateBps, c.amount, c.currency, c.status])
      );
    } else {
      downloadCsv(
        'orbi-merchants.csv',
        ['ID', 'Business', 'LegalName', 'Category', 'Country', 'KYB', 'FeeBps', 'Schedule', 'PendingSettlement', 'MonthlyVolume', 'ChargebackPct', 'Status'],
        filteredMerchants.map((m) => [
          m.id,
          m.businessName,
          m.legalName,
          m.category,
          m.country,
          m.kybStatus,
          m.feeRateBps,
          m.settlementSchedule,
          m.pendingSettlement,
          m.monthlyVolume,
          m.chargebackRatePct,
          m.status,
        ])
      );
    }
    toast('CSV exported', 'info', 'Downloaded current merchant workspace records.');
  };

  const handleContact = (label: string, channel: string, detail: string) => {
    toast(`${channel} opened`, 'info', `Ready to reach ${label} (${detail}).`);
  };

  const handleOpenTransactions = (query: string) => {
    setSelectedMerchantId(null);
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: query } }));
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertTriangle className="w-12 h-12 text-[var(--color-orbi-danger)] opacity-60 mb-3" />
        <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Merchant Ops Clearance Required</h2>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">
          Your active role ({role.replace(/_/g, ' ')}) cannot access merchant operations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Merchants"
        subtitle="Manage commercial merchant accounts, clearing wallets, payout settlements, acquiring fees, chargeback holds, and onboarding approvals."
        actions={
          <>
            <ExportButton onClick={handleExport} />
            <button
              type="button"
              disabled={!canCreateMerchant}
              onClick={handleRegisterMerchant}
              title={!canCreateMerchant ? 'Requires merchant.create permission' : undefined}
              className={clsx(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                canCreateMerchant
                  ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                  : 'opacity-45 cursor-not-allowed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
              )}
            >
              <Plus className="w-3.5 h-3.5" />
              Onboard Merchant
            </button>
          </>
        }
      />

      {/* KPI Strip */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Active Merchants"
            value={<AnimatedNumber value={stats.activeCount} format={(v) => String(Math.round(v))} />}
            meta={`${store.merchants.length} total · ${stats.verifiedKyb} KYB verified`}
            onClick={() => setActiveTab('directory')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Monthly Volume"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.monthlyVolume} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta="Rolling 30d acquiring throughput"
            tone="accent"
            onClick={() => setActiveTab('activity')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Settlements"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.pendingSettlementAmount} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={`${stats.pendingSettlementCount} batch${stats.pendingSettlementCount === 1 ? '' : 'es'} awaiting release or on hold`}
            tone={stats.pendingSettlementAmount > 0 ? 'warning' : 'success'}
            onClick={() => setActiveTab('settlements')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Avg Fee & Chargebacks"
            value={`${(stats.avgFeeBps / 100).toFixed(2)}%`}
            meta={`${stats.avgChargeback.toFixed(2)}% avg chargeback · ${stats.pendingRequests} pending review`}
            tone={stats.avgChargeback >= 0.7 ? 'danger' : 'default'}
            onClick={() => setActiveTab('onboarding')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Tabs + Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="merchantsDedicatedTabs"
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setStatusFilter('ALL');
          }}
          tabs={[
            { value: 'directory', label: 'Directory', count: store.merchants.length },
            { value: 'wallets', label: 'Wallets', count: allMerchantWallets.length },
            { value: 'settlements', label: 'Settlements', count: stats.pendingSettlementCount },
            { value: 'activity', label: 'Activity Ledger', count: merchantActivitiesAll.length },
            { value: 'rebates', label: 'Rebates', count: merchantCommissionsAll.length },
            { value: 'onboarding', label: 'Onboarding', count: stats.pendingRequests },
          ]}
        />
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab === 'wallets' && (
            <select
              value={walletStatusFilter}
              onChange={(e) => setWalletStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'FROZEN')}
              aria-label="Filter wallets by status"
              className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="FROZEN">Frozen</option>
            </select>
          )}
          {activeTab === 'directory' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter merchants by status"
                className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="RESTRICTED">Restricted</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]">
                <button
                  type="button"
                  onClick={() => setLayoutMode('cards')}
                  aria-label="Card view"
                  className={clsx(
                    'p-1.5 rounded-lg transition-colors',
                    layoutMode === 'cards'
                      ? 'bg-[var(--color-orbi-accent)] text-white'
                      : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('table')}
                  aria-label="Table view"
                  className={clsx(
                    'p-1.5 rounded-lg transition-colors',
                    layoutMode === 'table'
                      ? 'bg-[var(--color-orbi-accent)] text-white'
                      : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search merchant, ID, rail, email…" />
        </div>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'directory' && (
          <motion.div
            key={`merchants-dir-${layoutMode}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
          >
            {filteredMerchants.length === 0 ? (
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-12 text-center">
                <Building2 className="w-8 h-8 mx-auto text-[var(--color-orbi-text-muted)] opacity-60 mb-2.5" />
                <div className="text-sm font-medium text-[var(--color-orbi-text)]">No merchants match your filter</div>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
                  Try clearing your search or switching status filters.
                </p>
              </div>
            ) : layoutMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredMerchants.map((m) => {
                  const primaryBal = m.wallets.reduce((s, w) => s + w.availableBalance, 0);
                  const heldBal = m.wallets.reduce((s, w) => s + w.heldBalance, 0);
                  const merchantTheme = resolveMerchantCategoryTheme(m.category);
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedMerchantId(m.id)}
                      className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/50 transition-colors cursor-pointer p-5 flex flex-col gap-4 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] truncate">
                          {merchantTheme.label} · {m.country} · {m.settlementSchedule}
                        </span>
                        <StatusText status={m.status} />
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold shrink-0', merchantTheme.avatarBg)}>
                          {getInitials(m.businessName)}
                          <span
                            className={clsx(
                              'w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5',
                              resolveStatusDotClass(m.status)
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] truncate group-hover:text-[var(--color-orbi-accent)] transition-colors">
                            {m.businessName}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{m.contactEmail}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                            {m.id} · KYB {m.kybStatus.replace(/_/g, ' ')}
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[var(--color-orbi-border)] space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Available Balance</span>
                          <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                            {maskMoney(primaryBal, m.currency)}
                          </span>
                        </div>
                        {heldBal > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--color-orbi-text-muted)]">Reserve / Held</span>
                            <span className="font-numeric text-[var(--color-orbi-warning)]">
                              {maskMoney(heldBal, m.currency)}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Monthly Volume</span>
                          <span className="font-numeric font-semibold text-[var(--color-orbi-success)]">
                            {maskMoney(m.monthlyVolume, m.currency, true)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Fee / Chargebacks</span>
                          <span className={clsx('font-numeric', m.chargebackRatePct >= 0.8 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-secondary)]')}>
                            {(m.feeRateBps / 100).toFixed(2)}% · {m.chargebackRatePct.toFixed(2)}%
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedMerchantId(m.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> Open Console
                        </button>
                        <button
                          type="button"
                          onClick={() => handleContact(m.businessName, 'Merchant Message', m.contactEmail)}
                          title="Message merchant"
                          aria-label={`Message ${m.businessName}`}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canUpdateMerchant}
                          onClick={() => handleMerchantFee(m)}
                          title="Edit acquiring fee"
                          aria-label={`Edit fee for ${m.businessName}`}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                        <th className="py-3 px-5">Merchant</th>
                        <th className="py-3 px-4">Contact</th>
                        <th className="py-3 px-4">Fee / Payout</th>
                        <th className="py-3 px-4 text-right">Available</th>
                        <th className="py-3 px-4 text-right">Monthly Vol</th>
                        <th className="py-3 px-4 text-right">Chargeback</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                      {filteredMerchants.map((m) => {
                        const primaryBal = m.wallets.reduce((s, w) => s + w.availableBalance, 0);
                        const merchantTheme = resolveMerchantCategoryTheme(m.category);
                        return (
                          <tr
                            key={m.id}
                            onClick={() => setSelectedMerchantId(m.id)}
                            className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                          >
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <div className="flex items-center gap-3">
                                <div className={clsx('w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0', merchantTheme.avatarBg)}>
                                  {getInitials(m.businessName)}
                                </div>
                                <div>
                                  <div className="text-xs font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">
                                    {m.businessName}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                                    {m.id} · {merchantTheme.label}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[var(--color-orbi-text-secondary)]">
                              <div className="truncate max-w-[180px]">{m.contactEmail}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.country} · {m.kybStatus.replace(/_/g, ' ')}</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="text-xs font-numeric font-medium text-[var(--color-orbi-text)]">
                                {(m.feeRateBps / 100).toFixed(2)}% ({m.feeRateBps} bps)
                              </div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.settlementSchedule}</div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                              {maskMoney(primaryBal, m.currency)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-success)] whitespace-nowrap">
                              {maskMoney(m.monthlyVolume, m.currency, true)}
                            </td>
                            <td className={clsx('py-3.5 px-4 text-right font-numeric text-xs whitespace-nowrap', m.chargebackRatePct >= 0.8 ? 'text-[var(--color-orbi-danger)] font-semibold' : 'text-[var(--color-orbi-text-secondary)]')}>
                              {m.chargebackRatePct.toFixed(2)}%
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={m.status} /></td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!canUpdateMerchant}
                                  onClick={() => handleMerchantFee(m)}
                                  title="Edit fee"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedMerchantId(m.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium"
                                >
                                  <Eye className="w-3 h-3" /> Open
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </motion.div>
        )}

        {activeTab === 'wallets' && (
          <motion.div
            key="merchants-wallets"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Wallet &amp; Account Ref</th>
                      <th className="py-3 px-4">Merchant</th>
                      <th className="py-3 px-4 text-right">Available</th>
                      <th className="py-3 px-4 text-right">Held / Reserve</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredMerchantWallets.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No merchant wallets match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredMerchantWallets.map(({ merchant, wallet }) => (
                        <tr
                          key={wallet.id}
                          onClick={() => setLedgerTarget({ actorId: merchant.id, walletId: wallet.id })}
                          className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer group"
                        >
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors flex items-center gap-2">
                              <span>{wallet.label}</span>
                              <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">{wallet.currency}</span>
                            </div>
                            <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5" onClick={(e) => e.stopPropagation()}>
                              <CopyId value={wallet.accountRef} />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setSelectedMerchantId(merchant.id)}
                              className="font-medium text-[var(--color-orbi-text)] hover:text-[var(--color-orbi-accent)]"
                            >
                              {merchant.businessName}
                            </button>
                            <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{merchant.id}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                            {maskMoney(wallet.availableBalance, wallet.currency)}
                          </td>
                          <td className={clsx('py-3.5 px-4 text-right font-numeric whitespace-nowrap', wallet.heldBalance > 0 ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-[var(--color-orbi-text-muted)]')}>
                            {wallet.heldBalance > 0 ? maskMoney(wallet.heldBalance, wallet.currency) : '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusText status={wallet.status} />
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setLedgerTarget({ actorId: merchant.id, walletId: wallet.id })}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-orbi-accent)]/35 bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent)]/20 text-[11px] font-medium"
                              >
                                <BookOpen className="w-3 h-3" /> Open Ledger
                              </button>
                              <button
                                type="button"
                                disabled={!canWalletCredit || wallet.status === 'FROZEN'}
                                onClick={() => handleMerchantSingleWalletAction(merchant, wallet, 'CREDIT')}
                                className="px-2 py-1 rounded-lg bg-[var(--color-orbi-accent)]/15 text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent)]/25 disabled:opacity-40 text-[11px] font-medium"
                              >
                                Credit
                              </button>
                              <button
                                type="button"
                                disabled={!canWalletDebit || wallet.status === 'FROZEN' || wallet.availableBalance <= 0}
                                onClick={() => handleMerchantSingleWalletAction(merchant, wallet, 'DEBIT')}
                                className="px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-[11px] font-medium"
                              >
                                Debit
                              </button>
                              <button
                                type="button"
                                disabled={!canFreeze}
                                onClick={() => handleMerchantWalletStatus(merchant, wallet, wallet.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE')}
                                className={clsx(
                                  'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium disabled:opacity-40',
                                  wallet.status === 'ACTIVE'
                                    ? 'border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                )}
                              >
                                {wallet.status === 'ACTIVE' ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                {wallet.status === 'ACTIVE' ? 'Freeze' : 'Unfreeze'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'settlements' && (
          <motion.div
            key="merchants-settlements"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'PENDING', 'ON_HOLD', 'SETTLED', 'REVERSED'] as SettlementFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSettlementFilter(st)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                    settlementFilter === st
                      ? 'bg-[var(--color-orbi-accent)] text-white'
                      : 'bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {st === 'ALL' ? 'All Batches' : st === 'ON_HOLD' ? 'On Hold' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Batch</th>
                      <th className="py-3 px-4">Merchant &amp; Rail</th>
                      <th className="py-3 px-4 text-right">Gross</th>
                      <th className="py-3 px-4 text-right">Fee</th>
                      <th className="py-3 px-4 text-right">Net Payout</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredSettlements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No settlement batches match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSettlements.map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <CopyId value={s.id} />
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{s.periodLabel}</div>
                          </td>
                          <td className="py-3.5 px-4 min-w-[200px]">
                            <button
                              type="button"
                              onClick={() => setSelectedMerchantId(s.merchantId)}
                              className="font-semibold text-[var(--color-orbi-text)] hover:text-[var(--color-orbi-accent)] text-left"
                            >
                              {s.merchantName}
                            </button>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                              {s.txCount} tx · {s.rail}
                              {s.note ? ` · ${s.note}` : ''}
                            </div>
                            <RouteFlowCell
                              route={resolveSettlementRoute(s)}
                              inline
                              showCodes={false}
                              className="mt-1"
                            />
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                            {maskMoney(s.grossAmount, s.currency)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                            {maskMoney(s.feeAmount, s.currency)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                            {maskMoney(s.netAmount, s.currency)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusText status={s.status} />
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            {s.status !== 'SETTLED' && s.status !== 'REVERSED' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!canSettle}
                                  onClick={() => handleSettlementAction(s.id, 'SETTLE')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white font-medium transition-colors"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Release
                                </button>
                                {s.status !== 'ON_HOLD' && (
                                  <button
                                    type="button"
                                    disabled={!canFreeze && !canSettle}
                                    onClick={() => handleSettlementAction(s.id, 'HOLD')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 font-medium transition-colors"
                                  >
                                    <PauseCircle className="w-3 h-3" /> Hold
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!canReverse}
                                  onClick={() => handleSettlementAction(s.id, 'REVERSE')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 font-medium transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" /> Reverse
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                {s.settledAt ? formatRelativeTime(s.settledAt) : 'Closed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'activity' && (
          <motion.div
            key="merchants-activity"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['ALL', 'All Activity'],
                  ['CHECKOUT', 'Checkouts'],
                  ['SETTLEMENT', 'Settlements'],
                  ['REFUND', 'Refunds'],
                  ['CHARGEBACK_HOLD', 'Chargeback Holds'],
                  ['WALLET_ADJUST', 'Wallet Adjustments'],
                ] as [ActivityKindFilter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setActivityKind(value)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                    activityKind === value
                      ? 'bg-[var(--color-orbi-accent)] text-white'
                      : 'bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Operation</th>
                      <th className="py-3 px-4">Merchant</th>
                      <th className="py-3 px-4">Source (DR) → Destination (CR)</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Executed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredActivities.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No merchant activity records match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredActivities.map((item) => {
                        const visual = resolveActivityVisual(item.kind, item.direction);
                        return (
                          <tr key={item.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <span className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', visual.iconBgClass)}>
                                  {item.direction === 'IN' ? (
                                    <ArrowDownLeft className="w-3.5 h-3.5" />
                                  ) : item.direction === 'OUT' ? (
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  ) : (
                                    <RefreshCcw className="w-3.5 h-3.5" />
                                  )}
                                </span>
                                <div>
                                  <div className="font-medium text-[var(--color-orbi-text)]">{visual.label}</div>
                                  <CopyId value={item.reference} />
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedMerchantId(item.actorId)}
                                className="font-medium text-[var(--color-orbi-text)] hover:text-[var(--color-orbi-accent)]"
                              >
                                {item.actorName}
                              </button>
                              <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{item.actorId}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <RouteFlowCell route={resolveActorActivityRoute(item)} />
                              {item.note && (
                                <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[260px] mt-1">{item.note}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric whitespace-nowrap">
                              <div className={clsx('font-semibold', visual.amountClass)}>
                                {item.direction === 'IN' ? '+' : item.direction === 'OUT' ? '−' : ''}
                                {maskMoney(item.amount, item.currency)}
                              </div>
                              {item.fee > 0 && (
                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                  Fee {maskMoney(item.fee, item.currency)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusText status={item.status} />
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap text-[var(--color-orbi-text-muted)]">
                              <div>{item.actor}</div>
                              <div className="text-[11px]">{formatRelativeTime(item.timestamp)}</div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'rebates' && (
          <motion.section
            key="merchants-rebates"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3 px-5">Rebate ID</th>
                    <th className="py-3 px-4">Merchant &amp; Period</th>
                    <th className="py-3 px-4 text-right">Qualifying Vol</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                    <th className="py-3 px-4 text-right">Payout</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                  {filteredCommissions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                        No merchant rebates or commission entries yet.
                      </td>
                    </tr>
                  ) : (
                    filteredCommissions.map((c) => (
                      <tr key={c.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5 whitespace-nowrap"><CopyId value={c.id} /></td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-semibold text-[var(--color-orbi-text)]">{c.actorName}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{c.periodLabel}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {maskMoney(c.grossVolume, c.currency, true)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {c.rateBps} bps
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                          {maskMoney(c.amount, c.currency)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={c.status} /></td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {c.status !== 'PAID' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canSettle && !canWalletCredit}
                                onClick={() => handleCommissionAction(c.id, 'PAID')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white font-medium"
                              >
                                <Banknote className="w-3 h-3" /> Pay
                              </button>
                              {c.status !== 'DISPUTED' && (
                                <button
                                  type="button"
                                  onClick={() => handleCommissionAction(c.id, 'DISPUTED')}
                                  className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-medium"
                                >
                                  Dispute
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Settled</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.section>
        )}

        {activeTab === 'onboarding' && (
          <motion.section
            key="merchants-onboarding"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-3"
          >
            {filteredRequests.length === 0 ? (
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                No merchant onboarding applications match this search.
              </div>
            ) : (
              filteredRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                      <CopyId value={req.id} />
                      <span>·</span>
                      <span className="font-medium text-[var(--color-orbi-accent)]">
                        {req.requestedRole.replace(/_/g, ' ')}
                      </span>
                      <span>·</span>
                      <StatusText status={req.status} />
                      <span>·</span>
                      <span>{formatDateTime(req.submittedAt)}</span>
                    </div>
                    <div className="text-base font-semibold text-[var(--color-orbi-text)]">{req.applicantName}</div>
                    <div className="text-xs text-[var(--color-orbi-text-secondary)]">
                      {req.categoryOrRegion} · {req.country} · {req.email} · Expected{' '}
                      {maskMoney(req.expectedMonthlyVolume, req.currency, true)}/mo
                    </div>
                    {req.reviewNote && (
                      <div className="text-xs text-[var(--color-orbi-text-muted)] pt-1">
                        Review ({req.reviewedBy}): {req.reviewNote}
                      </div>
                    )}
                  </div>
                  {req.status === 'PENDING' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!canReviewAccess}
                        onClick={() => handleReviewAccess(req.id, 'REJECTED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-xs font-medium transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={!canReviewAccess}
                        onClick={() => handleReviewAccess(req.id, 'APPROVED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Provision
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <MerchantProfileModal
        merchant={selectedMerchant}
        activities={store.actorActivities}
        settlements={store.merchantSettlements}
        onClose={() => setSelectedMerchantId(null)}
        onWalletAdjust={handleMerchantWalletAdjust}
        onUpdateFee={handleMerchantFee}
        onStatusChange={handleMerchantStatus}
        onReleaseSettlement={(id) => handleSettlementAction(id, 'SETTLE')}
        onContact={handleContact}
        onOpenTransactions={handleOpenTransactions}
        onOpenWalletLedger={(m, w) => setLedgerTarget({ actorId: m.id, walletId: w.id })}
        permissions={{ canWalletCredit, canWalletDebit, canUpdateMerchant, canFreeze, canSettle }}
      />

      <ActorWalletLedgerModal
        actorType={ledgerTarget ? 'MERCHANT' : null}
        actorId={ledgerTarget?.actorId || null}
        walletId={ledgerTarget?.walletId || null}
        onClose={() => setLedgerTarget(null)}
        onOpenProfile={(id) => setSelectedMerchantId(id)}
      />
    </div>
  );
}

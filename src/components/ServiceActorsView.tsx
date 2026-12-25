import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Eye,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  PauseCircle,
  Phone,
  Plus,
  PlusCircle,
  RefreshCcw,
  RotateCcw,
  SlidersHorizontal,
  Unlock,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type { AgentProfile, MerchantProfile } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import {
  resolveActorActivityRoute,
  resolveCommissionRoute,
  resolveSettlementRoute,
} from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import { AgentProfileModal, getInitials, MerchantProfileModal } from './ActorProfileModals';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  resolveActivityVisual,
  resolveAgentTierTheme,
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

type ActorTab = 'merchants' | 'agents' | 'activity' | 'settlements' | 'service-access';
type ActivityScope = 'ALL' | 'MERCHANT' | 'AGENT' | 'ORGANIZATION';

export function ServiceActorsView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<ActorTab>('merchants');
  const [activityScope, setActivityScope] = useState<ActivityScope>('ALL');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('cards');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedMerchantId, setSelectedMerchantId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'CUSTOMER_CARE';

  const canRead = hasPermission('merchant.read') || hasPermission('user.read') || hasPermission('service_access.review');
  const canCreateMerchant = hasPermission('merchant.create');
  const canUpdateMerchant = hasPermission('merchant.update');
  const canSettle = hasPermission('merchant.settlement');
  const canManageFloat = hasPermission('agent.float.manage');
  const canCashOp = hasPermission('agent.cash.deposit') || hasPermission('agent.cash.withdraw');
  const canWalletCredit = hasPermission('wallet.credit');
  const canWalletDebit = hasPermission('wallet.debit');
  const canFreeze = hasPermission('user.freeze') || hasPermission('wallet.freeze');
  const canReviewAccess = hasPermission('service_access.review') || hasPermission('admin.user.manage');
  const canReverse = hasPermission('transaction.reverse');

  const selectedMerchant = selectedMerchantId
    ? store.merchants.find((m) => m.id === selectedMerchantId) || null
    : null;
  const selectedAgent = selectedAgentId
    ? store.agents.find((a) => a.id === selectedAgentId) || null
    : null;

  const stats = useMemo(() => {
    const activeMerchants = store.merchants.filter((m) => m.status === 'ACTIVE').length;
    const totalPendingSettlements = store.merchantSettlements
      .filter((s) => s.status === 'PENDING' || s.status === 'ON_HOLD')
      .reduce((s, item) => s + item.netAmount, 0);
    const totalAgentFloat = store.agents.reduce((s, a) => s + a.serviceFloat, 0);
    const pendingRequests = store.serviceAccessRequests.filter((r) => r.status === 'PENDING').length;
    const disputedCommissions = store.commissions.filter((c) => c.status === 'DISPUTED').length;
    return { activeMerchants, totalPendingSettlements, totalAgentFloat, pendingRequests, disputedCommissions };
  }, [store]);

  const q = search.trim().toLowerCase();

  const filteredMerchants = useMemo(
    () =>
      store.merchants.filter((m) => {
        if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
        if (!q) return true;
        return (
          m.businessName.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.contactEmail.toLowerCase().includes(q) ||
          m.country.toLowerCase().includes(q)
        );
      }),
    [store.merchants, q, statusFilter]
  );

  const filteredAgents = useMemo(
    () =>
      store.agents.filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.agentCode.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.phone.toLowerCase().includes(q) ||
          a.region.toLowerCase().includes(q)
        );
      }),
    [store.agents, q, statusFilter]
  );

  const filteredActivities = useMemo(
    () =>
      store.actorActivities.filter((item) => {
        if (activityScope !== 'ALL' && item.actorType !== activityScope) return false;
        if (!q) return true;
        return (
          item.actorName.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.reference.toLowerCase().includes(q) ||
          item.counterparty.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q)
        );
      }),
    [store.actorActivities, activityScope, q]
  );

  // ---------- Merchant Handlers ----------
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
      description: 'Posts an immediate audited wallet adjustment and logs to financial activity.',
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
        { name: 'reason', label: 'Audit Reason', type: 'textarea', placeholder: 'Rebate, settlement correction, reserve release…', required: true },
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
    toast(`Wallet ${direction.toLowerCase()}ed`, 'success', `${m.businessName} adjusted by ${amount.toLocaleString()}.`);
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
    toast('Merchant status updated', next === 'ACTIVE' ? 'success' : 'warning', `${m.businessName} is now ${next.toLowerCase()}.`);
  };

  // ---------- Agent Handlers ----------
  const handleRegisterAgent = async () => {
    const res = await openForm({
      title: 'Register field agent',
      description: 'Creates a cash-in / cash-out agent outlet with float thresholds and commission rate.',
      confirmLabel: 'Register Agent',
      fields: [
        { name: 'name', label: 'Outlet / Agent Name', placeholder: 'e.g. Dodoma Express Cash', required: true },
        { name: 'region', label: 'City / Region', placeholder: 'Dodoma', required: true },
        { name: 'country', label: 'Country (ISO-2)', defaultValue: 'TZ', required: true },
        { name: 'phone', label: 'Contact Phone', placeholder: '+255 754 000 111' },
        {
          name: 'tier',
          label: 'Agent Tier',
          type: 'select',
          options: [
            { label: 'Super Agent', value: 'SUPER_AGENT' },
            { label: 'Standard', value: 'STANDARD' },
            { label: 'Kiosk', value: 'KIOSK' },
          ],
          required: true,
        },
        {
          name: 'currency',
          label: 'Float Currency',
          type: 'select',
          options: [
            { label: 'USD', value: 'USD' },
            { label: 'TZS', value: 'TZS' },
            { label: 'KES', value: 'KES' },
            { label: 'GBP', value: 'GBP' },
            { label: 'EUR', value: 'EUR' },
          ],
          required: true,
        },
        { name: 'minFloat', label: 'Minimum Float', type: 'number', defaultValue: '15000', required: true },
        { name: 'maxFloat', label: 'Maximum Float', type: 'number', defaultValue: '120000', required: true },
        { name: 'commissionRateBps', label: 'Commission (bps)', type: 'number', defaultValue: '65', required: true },
      ],
    });
    if (!res) return;
    const created = bankingActions.registerAgent({
      name: res.name,
      region: res.region,
      country: res.country,
      phone: res.phone || '',
      tier: (res.tier as AgentProfile['tier']) || 'STANDARD',
      currency: res.currency || 'USD',
      minFloat: Number(res.minFloat) || 15_000,
      maxFloat: Number(res.maxFloat) || 120_000,
      dailyCashInLimit: 60_000,
      dailyCashOutLimit: 45_000,
      commissionRateBps: Number(res.commissionRateBps) || 65,
      actor,
      role,
    });
    toast('Agent registered', 'success', `${created.name} (${created.agentCode}) added.`);
    setSelectedAgentId(created.id);
  };

  const handleAgentMoneyOp = async (
    a: AgentProfile,
    kind: 'FLOAT_TOPUP' | 'FLOAT_RECLAIM' | 'CASH_IN' | 'CASH_OUT'
  ) => {
    const labels = {
      FLOAT_TOPUP: 'Top-up service float',
      FLOAT_RECLAIM: 'Reclaim service float',
      CASH_IN: 'Record customer cash-in',
      CASH_OUT: 'Record customer cash-out',
    };
    const res = await openForm({
      title: `${labels[kind]} — ${a.name}`,
      description: `Current float: ${formatMoney(a.serviceFloat, a.currency)} (Range: ${formatMoney(a.minFloat, a.currency, true)} – ${formatMoney(a.maxFloat, a.currency, true)}).`,
      confirmLabel: 'Execute Operation',
      tone: kind === 'FLOAT_RECLAIM' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${a.currency})`, type: 'number', placeholder: '10000.00', required: true },
        {
          name: 'counterparty',
          label: 'Counterparty / Reference',
          defaultValue: kind.startsWith('FLOAT') ? 'ORBI Treasury Pool' : 'Customer Counter Batch',
          required: true,
        },
        { name: 'reason', label: 'Audit Reason', type: 'textarea', placeholder: 'Slip reference, batch ID, or rebalance mandate…', required: true },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Amount must exceed zero.');
      return;
    }
    bankingActions.adjustAgentFloat({
      id: a.id,
      kind,
      amount,
      counterparty: res.counterparty,
      reason: res.reason,
      actor,
      role,
    });
    toast(labels[kind], 'success', `${formatMoney(amount, a.currency)} recorded on ${a.name}.`);
  };

  const handleAgentPolicy = async (a: AgentProfile) => {
    const res = await openForm({
      title: `Float & velocity policy — ${a.name}`,
      confirmLabel: 'Save Policy',
      fields: [
        { name: 'minFloat', label: `Minimum Float (${a.currency})`, type: 'number', defaultValue: String(a.minFloat), required: true },
        { name: 'maxFloat', label: `Maximum Float (${a.currency})`, type: 'number', defaultValue: String(a.maxFloat), required: true },
        { name: 'dailyCashInLimit', label: `Daily Cash-In Cap (${a.currency})`, type: 'number', defaultValue: String(a.dailyCashInLimit), required: true },
        { name: 'dailyCashOutLimit', label: `Daily Cash-Out Cap (${a.currency})`, type: 'number', defaultValue: String(a.dailyCashOutLimit), required: true },
        { name: 'reason', label: 'Policy Justification', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateAgentFloatPolicy({
      id: a.id,
      minFloat: Number(res.minFloat) || a.minFloat,
      maxFloat: Number(res.maxFloat) || a.maxFloat,
      dailyCashInLimit: Number(res.dailyCashInLimit) || a.dailyCashInLimit,
      dailyCashOutLimit: Number(res.dailyCashOutLimit) || a.dailyCashOutLimit,
      reason: res.reason,
      actor,
      role,
    });
    toast('Float policy updated', 'success', a.name);
  };

  const handleAgentStatus = async (a: AgentProfile, next: AgentProfile['status']) => {
    const res = await confirm({
      title: `${next === 'ACTIVE' ? 'Activate' : next === 'PAUSED' ? 'Pause' : 'Freeze'} ${a.name}`,
      description: 'Applies immediately to cash-in, cash-out, and commission eligibility.',
      confirmLabel: next === 'ACTIVE' ? 'Activate Agent' : 'Confirm Status Change',
      tone: next === 'ACTIVE' ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateAgentStatus(a.id, next, res.reason, actor, role);
    toast('Agent status updated', next === 'ACTIVE' ? 'success' : 'warning', `${a.name} is now ${next.toLowerCase()}.`);
  };

  // ---------- Settlements, Commissions & Access ----------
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
    bankingActions.updateSettlementStatus(stl.id, action === 'REVERSE' ? 'REVERSED' : 'ON_HOLD', res.reason, actor, role);
    toast(action === 'REVERSE' ? 'Settlement reversed' : 'Settlement placed on hold', 'warning', stl.id);
  };

  const handleCommissionAction = async (id: string, next: 'PAID' | 'DISPUTED' | 'HELD') => {
    const c = store.commissions.find((x) => x.id === id);
    if (!c) return;
    const res = await confirm({
      title: `${next === 'PAID' ? 'Pay out' : next === 'DISPUTED' ? 'Dispute' : 'Hold'} commission ${c.id}`,
      description: `${c.actorName} · ${formatMoney(c.amount, c.currency)} (${c.periodLabel})`,
      confirmLabel: next === 'PAID' ? 'Release Commission' : 'Update Commission',
      tone: next === 'PAID' ? 'primary' : 'warning',
      requireReason: next !== 'PAID',
    });
    if (!res.confirmed) return;
    bankingActions.updateCommissionStatus(id, next, res.reason || 'Released via scheduled commission run.', actor, role);
    toast(`Commission ${next.toLowerCase()}`, next === 'PAID' ? 'success' : 'warning', c.actorName);
  };

  const handleReviewAccess = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const req = store.serviceAccessRequests.find((r) => r.id === id);
    if (!req) return;
    const res = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} ${req.requestedRole.replace(/_/g, ' ')} access`,
      description:
        decision === 'APPROVED'
          ? `Approving ${req.applicantName} automatically provisions their live actor profile.`
          : `Record a rejection decision for ${req.applicantName}.`,
      confirmLabel: decision === 'APPROVED' ? 'Approve & Provision' : 'Reject Request',
      tone: decision === 'REJECTED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.reviewServiceAccessRequest(id, decision, res.reason, actor, role);
    toast(
      decision === 'APPROVED' ? 'Actor provisioned' : 'Application rejected',
      decision === 'APPROVED' ? 'success' : 'warning',
      req.applicantName
    );
  };

  const handleExport = () => {
    if (activeTab === 'agents') {
      downloadCsv(
        'orbi-agents.csv',
        ['ID', 'Code', 'Name', 'Region', 'Tier', 'Float', 'Min', 'Max', 'CommissionBps', 'Status'],
        filteredAgents.map((a) => [a.id, a.agentCode, a.name, a.region, a.tier, a.serviceFloat, a.minFloat, a.maxFloat, a.commissionRateBps, a.status])
      );
    } else if (activeTab === 'activity') {
      downloadCsv(
        'orbi-actor-financial-activity.csv',
        ['ID', 'Type', 'Actor', 'Operation', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Reference', 'Timestamp'],
        filteredActivities.map((x) => {
          const route = resolveActorActivityRoute(x);
          return [
            x.id,
            x.actorType,
            x.actorName,
            x.kind,
            x.direction,
            `${route.debit.label} (${route.debit.accountId} · GL ${route.debit.glCode})`,
            `${route.credit.label} (${route.credit.accountId} · GL ${route.credit.glCode})`,
            x.counterparty,
            x.amount,
            x.fee,
            x.currency,
            x.status,
            x.reference,
            x.timestamp,
          ];
        })
      );
    } else {
      downloadCsv(
        'orbi-merchants.csv',
        ['ID', 'Business', 'Category', 'Country', 'FeeBps', 'PendingSettlement', 'MonthlyVolume', 'ChargebackPct', 'Status'],
        filteredMerchants.map((m) => [m.id, m.businessName, m.category, m.country, m.feeRateBps, m.pendingSettlement, m.monthlyVolume, m.chargebackRatePct, m.status])
      );
    }
    toast('CSV exported', 'info', 'Downloaded current workspace records.');
  };

  const handleContact = (label: string, channel: string, detail: string) => {
    toast(`${channel} opened`, 'info', `Ready to reach ${label} (${detail}).`);
  };

  const handleOpenTransactions = (query: string) => {
    setSelectedMerchantId(null);
    setSelectedAgentId(null);
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: query } }));
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertTriangle className="w-12 h-12 text-[var(--color-orbi-danger)] opacity-60 mb-3" />
        <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Service Actor Clearance Required</h2>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">
          Your active role ({role.replace(/_/g, ' ')}) cannot access merchant and agent operations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Merchants & Agents"
        subtitle="Control commercial merchants, field cash agents, float liquidity, settlements, commissions, and every underlying money activity."
        actions={
          <>
            <ExportButton onClick={handleExport} />
            {activeTab === 'agents' ? (
              <button
                type="button"
                disabled={!canManageFloat && !canCreateMerchant}
                onClick={handleRegisterAgent}
                className={clsx(
                  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap',
                  canManageFloat || canCreateMerchant
                    ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                    : 'opacity-45 cursor-not-allowed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
                )}
              >
                <Plus className="w-3.5 h-3.5" />
                Register Agent
              </button>
            ) : (
              <button
                type="button"
                disabled={!canCreateMerchant}
                onClick={handleRegisterMerchant}
                title={!canCreateMerchant ? 'Requires merchant.create permission' : undefined}
                className={clsx(
                  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap',
                  canCreateMerchant
                    ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                    : 'opacity-45 cursor-not-allowed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
                )}
              >
                <Plus className="w-3.5 h-3.5" />
                Onboard Merchant
              </button>
            )}
          </>
        }
      />

      {/* KPI Strip */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Active Merchants"
            value={<AnimatedNumber value={stats.activeMerchants} format={(v) => String(Math.round(v))} />}
            meta={`${store.merchants.length} total commercial accounts`}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Settlements"
            value={<AnimatedNumber value={stats.totalPendingSettlements} format={(v) => formatMoney(v, 'USD', true)} />}
            meta="Ready or on hold for payout"
            tone={stats.totalPendingSettlements > 0 ? 'warning' : 'success'}
            onClick={() => setActiveTab('settlements')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Total Agent Float"
            value={<AnimatedNumber value={stats.totalAgentFloat} format={(v) => formatMoney(v, 'USD', true)} />}
            meta={`${store.agents.length} active & managed outlets`}
            onClick={() => setActiveTab('agents')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Onboarding & Disputes"
            value={<AnimatedNumber value={stats.pendingRequests + stats.disputedCommissions} format={(v) => String(Math.round(v))} />}
            meta={`${stats.pendingRequests} access · ${stats.disputedCommissions} disputes`}
            tone={stats.pendingRequests + stats.disputedCommissions > 0 ? 'warning' : 'success'}
            onClick={() => setActiveTab('service-access')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Tabs + Filters + Card/Table Toggle */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="serviceActorsTabs"
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setStatusFilter('ALL');
          }}
          tabs={[
            { value: 'merchants', label: 'Merchants', count: store.merchants.length },
            { value: 'agents', label: 'Agents', count: store.agents.length },
            { value: 'activity', label: 'Financial Activity', count: store.actorActivities.length },
            { value: 'settlements', label: 'Settlements & Commissions', count: store.merchantSettlements.filter((s) => s.status !== 'SETTLED').length + stats.disputedCommissions },
            { value: 'service-access', label: 'Access Requests', count: stats.pendingRequests },
          ]}
        />
        <div className="flex items-center gap-2 flex-wrap">
          {(activeTab === 'merchants' || activeTab === 'agents') && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value={activeTab === 'merchants' ? 'RESTRICTED' : 'PAUSED'}>
                  {activeTab === 'merchants' ? 'Restricted' : 'Paused'}
                </option>
                <option value={activeTab === 'merchants' ? 'SUSPENDED' : 'FROZEN'}>
                  {activeTab === 'merchants' ? 'Suspended' : 'Frozen'}
                </option>
              </select>
              <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]">
                <button
                  type="button"
                  onClick={() => setLayoutMode('cards')}
                  title="Profile Cards View"
                  aria-label="Profile cards view"
                  className={clsx(
                    'p-1.5 rounded-lg transition-colors',
                    layoutMode === 'cards' ? 'bg-[var(--color-orbi-accent)] text-white' : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('table')}
                  title="Directory Table View"
                  aria-label="Directory table view"
                  className={clsx(
                    'p-1.5 rounded-lg transition-colors',
                    layoutMode === 'table' ? 'bg-[var(--color-orbi-accent)] text-white' : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search name, code, phone, email…" />
        </div>
      </div>

      {/* Main Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'merchants' && (
          <motion.div
            key={`tab-merchants-${layoutMode}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
          >
            {layoutMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredMerchants.map((m) => {
                  const primaryBal = m.wallets.reduce((s, w) => s + w.availableBalance, 0);
                  const merchantTheme = resolveMerchantCategoryTheme(m.category);
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedMerchantId(m.id)}
                      className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/50 transition-all cursor-pointer p-5 flex flex-col gap-4 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('px-2.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide truncate', merchantTheme.softBadge)}>
                          {merchantTheme.label}
                        </span>
                        <StatusText status={m.status} />
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold shrink-0 shadow-sm', merchantTheme.avatarBg)}>
                          {getInitials(m.businessName)}
                          <span
                            className={clsx(
                              'w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5',
                              resolveStatusDotClass(m.status)
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[var(--color-orbi-text)] truncate group-hover:text-[var(--color-orbi-accent)] transition-colors">
                            {m.businessName}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{m.contactEmail}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                            <span>{m.id}</span>
                            <span>·</span>
                            <span>{m.country}</span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Available Balance</span>
                          <span className="font-numeric font-bold text-[var(--color-orbi-text)]">{formatMoney(primaryBal, m.currency)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Monthly Volume</span>
                          <span className="font-numeric font-semibold text-[var(--color-orbi-success)]">{formatMoney(m.monthlyVolume, m.currency, true)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Fee / Payout</span>
                          <span className="font-numeric text-[var(--color-orbi-text-secondary)]">{(m.feeRateBps / 100).toFixed(2)}% · {m.settlementSchedule}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedMerchantId(m.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" /> View Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => handleContact(m.businessName, 'Merchant Message', m.contactEmail)}
                          title="Message merchant"
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canUpdateMerchant}
                          onClick={() => handleMerchantFee(m)}
                          title="Edit fee rate"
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
                        <th className="py-3 px-5">Merchant Profile</th>
                        <th className="py-3 px-4">Contact</th>
                        <th className="py-3 px-4">Fee / Schedule</th>
                        <th className="py-3 px-4 text-right">Available</th>
                        <th className="py-3 px-4 text-right">Monthly Vol</th>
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
                                <div className={clsx('relative w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0', merchantTheme.avatarBg)}>
                                  {getInitials(m.businessName)}
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">
                                    {m.businessName}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                                    {m.id} · <span className={clsx('font-sans font-medium', merchantTheme.accentText)}>{merchantTheme.label}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[var(--color-orbi-text-secondary)]">
                              <div className="truncate max-w-[180px]">{m.contactEmail}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.country}</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="text-xs font-numeric font-medium text-[var(--color-orbi-text)]">
                                {(m.feeRateBps / 100).toFixed(2)}% ({m.feeRateBps} bps)
                              </div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.settlementSchedule}</div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                              {formatMoney(primaryBal, m.currency)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-success)] whitespace-nowrap">
                              {formatMoney(m.monthlyVolume, m.currency, true)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusText status={m.status} />
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleContact(m.businessName, 'Merchant Message', m.contactEmail)}
                                  title="Message"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedMerchantId(m.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium"
                                >
                                  <Eye className="w-3 h-3" /> View Profile
                                </button>
                                <button
                                  type="button"
                                  disabled={!canUpdateMerchant}
                                  onClick={() => handleMerchantFee(m)}
                                  title="Edit fee"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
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

        {activeTab === 'agents' && (
          <motion.div
            key={`tab-agents-${layoutMode}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
          >
            {layoutMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredAgents.map((a) => {
                  const floatPct = a.maxFloat > 0 ? Math.min(100, Math.round((a.serviceFloat / a.maxFloat) * 100)) : 0;
                  const lowFloat = a.serviceFloat < a.minFloat;
                  const agentTheme = resolveAgentTierTheme(a.tier);
                  return (
                    <div
                      key={a.id}
                      onClick={() => setSelectedAgentId(a.id)}
                      className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-emerald-500/50 transition-all cursor-pointer p-5 flex flex-col gap-4 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('px-2.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', agentTheme.softBadge)}>
                          {agentTheme.label}
                        </span>
                        <StatusText status={a.status} />
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold shrink-0 shadow-sm', agentTheme.avatarBg)}>
                          {getInitials(a.name)}
                          <span
                            className={clsx(
                              'w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5',
                              resolveStatusDotClass(a.status)
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[var(--color-orbi-text)] truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                            {a.name}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{a.phone || 'No phone on file'}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{a.region}, {a.country} · {a.agentCode}</span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Service Float</span>
                          <span className={clsx('font-numeric font-bold', lowFloat ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                            {formatMoney(a.serviceFloat, a.currency)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div
                            className={clsx('h-full rounded-full', lowFloat ? 'bg-red-500' : 'bg-emerald-500')}
                            style={{ width: `${Math.max(4, floatPct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Today In / Out</span>
                          <span className="font-numeric text-[var(--color-orbi-text-secondary)]">
                            {formatMoney(a.cashInUsedToday, a.currency, true)} / {formatMoney(a.cashOutUsedToday, a.currency, true)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Commission</span>
                          <span className="font-numeric font-semibold text-indigo-600 dark:text-indigo-400">
                            {formatMoney(a.accruedCommission, a.currency)} ({a.commissionRateBps} bps)
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedAgentId(a.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" /> View Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => handleContact(a.name, 'Direct Call', a.phone || a.agentCode)}
                          title="Call agent"
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canManageFloat && !canWalletCredit}
                          onClick={() => handleAgentMoneyOp(a, 'FLOAT_TOPUP')}
                          title="Top-up float"
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-glow)] disabled:opacity-40 transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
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
                        <th className="py-3 px-5">Agent Profile</th>
                        <th className="py-3 px-4">Contact &amp; Region</th>
                        <th className="py-3 px-4 min-w-[180px]">Service Float Health</th>
                        <th className="py-3 px-4 text-right">Commission</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                      {filteredAgents.map((a) => {
                        const floatPct = a.maxFloat > 0 ? Math.min(100, Math.round((a.serviceFloat / a.maxFloat) * 100)) : 0;
                        const lowFloat = a.serviceFloat < a.minFloat;
                        const agentTheme = resolveAgentTierTheme(a.tier);
                        return (
                          <tr
                            key={a.id}
                            onClick={() => setSelectedAgentId(a.id)}
                            className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                          >
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <div className="flex items-center gap-3">
                                <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0', agentTheme.avatarBg)}>
                                  {getInitials(a.name)}
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                                    {a.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                                    {a.agentCode} · <span className={clsx('font-sans font-medium', agentTheme.accentText)}>{agentTheme.label}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[var(--color-orbi-text-secondary)]">
                              <div>{a.phone || '—'}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{a.region}, {a.country}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className={clsx('font-numeric font-semibold', lowFloat ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                                  {formatMoney(a.serviceFloat, a.currency)}
                                </span>
                                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">{lowFloat ? 'Low' : `${floatPct}%`}</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                                <div className={clsx('h-full rounded-full', lowFloat ? 'bg-red-500' : 'bg-emerald-500')} style={{ width: `${Math.max(4, floatPct)}%` }} />
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric text-xs whitespace-nowrap">
                              <div className="font-semibold text-[var(--color-orbi-text)]">{formatMoney(a.accruedCommission, a.currency)}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{a.commissionRateBps} bps</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={a.status} /></td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleContact(a.name, 'Direct Call', a.phone || a.agentCode)}
                                  title="Call agent"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedAgentId(a.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                                >
                                  <Eye className="w-3 h-3" /> View Profile
                                </button>
                                <button
                                  type="button"
                                  disabled={!canManageFloat && !canWalletCredit}
                                  onClick={() => handleAgentMoneyOp(a, 'FLOAT_TOPUP')}
                                  title="Top-up float"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-glow)] disabled:opacity-40"
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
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

        {activeTab === 'activity' && (
          <motion.div
            key="tab-activity"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            <SegmentedTabs
              layoutId="activityScopeTabs"
              value={activityScope}
              onChange={setActivityScope}
              tabs={[
                { value: 'ALL', label: 'All Actors', count: store.actorActivities.length },
                { value: 'MERCHANT', label: 'Merchants', count: store.actorActivities.filter((x) => x.actorType === 'MERCHANT').length },
                { value: 'AGENT', label: 'Agents', count: store.actorActivities.filter((x) => x.actorType === 'AGENT').length },
                { value: 'ORGANIZATION', label: 'Organizations', count: store.actorActivities.filter((x) => x.actorType === 'ORGANIZATION').length },
              ]}
            />
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Activity</th>
                      <th className="py-3 px-4">Actor & Class</th>
                      <th className="py-3 px-4">Source (DR) → Destination (CR)</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Executed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {filteredActivities.map((item) => {
                      const visual = resolveActivityVisual(item.kind, item.direction);
                      return (
                      <tr key={item.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', visual.iconBgClass)}>
                              {item.direction === 'IN' ? (
                                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                              ) : item.direction === 'OUT' ? (
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <RefreshCcw className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </span>
                            <div>
                              <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', visual.badgeClass)}>
                                {visual.label}
                              </span>
                              <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                                {item.reference}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-xs font-medium text-[var(--color-orbi-text)]">{item.actorName}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                            {item.actorType} · {item.actorId}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <RouteFlowCell route={resolveActorActivityRoute(item)} />
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric whitespace-nowrap">
                          <div className={clsx('text-xs font-semibold', visual.amountClass)}>
                            {item.direction === 'IN' ? '+' : item.direction === 'OUT' ? '−' : ''}
                            {formatMoney(item.amount, item.currency)}
                          </div>
                          {item.fee > 0 && (
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                              Fee {formatMoney(item.fee, item.currency)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusText status={item.status} />
                        </td>
                        <td className="py-3.5 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          <div>{item.actor}</div>
                          <div className="text-[11px]">{formatRelativeTime(item.timestamp)}</div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'settlements' && (
          <motion.div
            key="tab-settlements"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="grid grid-cols-1 xl:grid-cols-2 gap-5"
          >
            {/* Merchant Settlements */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Merchant Settlement Queue</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Release, hold, or reverse batched merchant payouts across clearing rails.
                </p>
              </div>
              <div className="space-y-3">
                {store.merchantSettlements.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{s.merchantName}</span>
                          <CopyId value={s.id} />
                        </div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                          {s.txCount} tx · {s.periodLabel} · {s.rail}
                        </div>
                        <RouteFlowCell
                          route={resolveSettlementRoute(s)}
                          inline
                          showCodes={false}
                          className="mt-1.5"
                        />
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold font-numeric text-[var(--color-orbi-text)]">
                          {formatMoney(s.netAmount, s.currency)}
                        </div>
                        <StatusText status={s.status} />
                      </div>
                    </div>
                    {s.note && (
                      <p className="text-xs text-[var(--color-orbi-warning)]">{s.note}</p>
                    )}
                    {s.status !== 'SETTLED' && s.status !== 'REVERSED' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!canSettle}
                          onClick={() => handleSettlementAction(s.id, 'SETTLE')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Release
                        </button>
                        {s.status !== 'ON_HOLD' && (
                          <button
                            type="button"
                            disabled={!canFreeze && !canSettle}
                            onClick={() => handleSettlementAction(s.id, 'HOLD')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-xs font-medium transition-colors"
                          >
                            <PauseCircle className="w-3.5 h-3.5" /> Hold
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canReverse}
                          onClick={() => handleSettlementAction(s.id, 'REVERSE')}
                          title={!canReverse ? 'Requires transaction.reverse permission' : undefined}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-xs font-medium transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reverse
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Commissions & Disputes */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Commissions & Disputes</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Review accrued agent/merchant commissions, open disputes, or trigger payouts.
                </p>
              </div>
              <div className="space-y-3">
                {store.commissions.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{c.actorName}</span>
                          <span className="text-[11px] text-[var(--color-orbi-text-muted)]">{c.actorType}</span>
                        </div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                          {c.periodLabel} · {formatMoney(c.grossVolume, c.currency, true)} vol @ {c.rateBps} bps
                        </div>
                        <RouteFlowCell
                          route={resolveCommissionRoute(c)}
                          inline
                          showCodes={false}
                          className="mt-1.5"
                        />
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold font-numeric text-[var(--color-orbi-text)]">
                          {formatMoney(c.amount, c.currency)}
                        </div>
                        <StatusText status={c.status} />
                      </div>
                    </div>
                    {c.disputeReason && (
                      <p className="text-xs text-[var(--color-orbi-danger)]">{c.disputeReason}</p>
                    )}
                    {c.status !== 'PAID' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!canSettle && !canWalletCredit}
                          onClick={() => handleCommissionAction(c.id, 'PAID')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors"
                        >
                          <Banknote className="w-3.5 h-3.5" /> Pay Commission
                        </button>
                        {c.status !== 'DISPUTED' && (
                          <button
                            type="button"
                            onClick={() => handleCommissionAction(c.id, 'DISPUTED')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-medium transition-colors"
                          >
                            Dispute
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'service-access' && (
          <motion.section
            key="tab-access"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-3"
          >
            {store.serviceAccessRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                    <CopyId value={req.id} />
                    <span>·</span>
                    <span className="font-medium text-[var(--color-orbi-accent)]">{req.requestedRole.replace(/_/g, ' ')}</span>
                    <span>·</span>
                    <StatusText status={req.status} />
                    <span>·</span>
                    <span>{formatDateTime(req.submittedAt)}</span>
                  </div>
                  <div className="text-base font-semibold text-[var(--color-orbi-text)]">{req.applicantName}</div>
                  <div className="text-xs text-[var(--color-orbi-text-secondary)]">
                    {req.categoryOrRegion} · {req.country} · {req.email} · Expected {formatMoney(req.expectedMonthlyVolume, req.currency, true)}/mo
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
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Provision
                    </button>
                  </div>
                )}
              </div>
            ))}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Centered Executive Profile Prompt Pages */}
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
        permissions={{ canWalletCredit, canWalletDebit, canUpdateMerchant, canFreeze, canSettle }}
      />

      <AgentProfileModal
        agent={selectedAgent}
        activities={store.actorActivities}
        onClose={() => setSelectedAgentId(null)}
        onMoneyOp={handleAgentMoneyOp}
        onPolicy={handleAgentPolicy}
        onStatusChange={handleAgentStatus}
        onContact={handleContact}
        permissions={{ canManageFloat, canWalletCredit, canWalletDebit, canCashOp, canFreeze }}
      />
    </div>
  );
}

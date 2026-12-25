import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  HandCoins,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  MinusCircle,
  PauseCircle,
  Phone,
  Plus,
  PlusCircle,
  RefreshCcw,
  RotateCcw,
  SlidersHorizontal,
  Unlock,
  Wallet,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type { ActorActivityEntry, ActorWallet, AgentProfile, CommissionEntry } from '../types';
import { bankingActions, ensureAgentWallets, useBankingStore } from '../lib/bankingStore';
import { resolveActorActivityRoute, resolveCommissionRoute } from '../lib/doubleEntry';
import { downloadAgentTransactionsPdf, downloadAgentWalletsPdf } from '../lib/pdfExport';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { useMaskBalances } from '../lib/displayPrefs';
import { useActionModal } from './ui/ActionModal';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import { AgentProfileModal, getInitials } from './ActorProfileModals';
import { ActorWalletLedgerModal } from './ActorWalletLedgerModal';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  resolveActivityVisual,
  resolveAgentTierTheme,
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

type AgentTab = 'outlets' | 'wallets' | 'floats' | 'withdrawals' | 'commissions' | 'onboarding';
type FloatHealthFilter = 'ALL' | 'LOW' | 'HEALTHY' | 'NEAR_CAP';
type CashActivityFilter = 'ALL' | 'CASH_OUT' | 'CASH_IN' | 'FLOAT_TOPUP' | 'FLOAT_RECLAIM' | 'COMMISSION_PAYOUT' | 'WALLET_ADJUST';
type TxStatusFilter = 'ALL' | ActorActivityEntry['status'];
type CommissionFilter = 'ALL' | CommissionEntry['status'];

const MASK = '••••••';

export function AgentsView({ initialTab }: { initialTab?: string }) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { theme } = useTheme();
  const balancesHidden = useMaskBalances();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<AgentTab>(() => {
    if (
      initialTab === 'wallets' ||
      initialTab === 'floats' ||
      initialTab === 'withdrawals' ||
      initialTab === 'commissions' ||
      initialTab === 'onboarding'
    ) {
      return initialTab;
    }
    return 'outlets';
  });
  const [layoutMode, setLayoutMode] = useState<'cards' | 'table'>('cards');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [floatFilter, setFloatFilter] = useState<FloatHealthFilter>('ALL');
  const [cashFilter, setCashFilter] = useState<CashActivityFilter>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<TxStatusFilter>('ALL');
  const [walletStatusFilter, setWalletStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FROZEN'>('ALL');
  const [walletAgentFilter, setWalletAgentFilter] = useState<string>('ALL');
  const [commissionFilter, setCommissionFilter] = useState<CommissionFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [ledgerTarget, setLedgerTarget] = useState<{ actorId: string; walletId: string } | null>(null);

  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'CUSTOMER_CARE';
  const isDark = theme === 'dark';

  const canRead =
    hasPermission('merchant.read') ||
    hasPermission('user.read') ||
    hasPermission('agent.float.manage') ||
    hasPermission('service_access.review');
  const canCreateAgent = hasPermission('agent.float.manage') || hasPermission('merchant.create');
  const canManageFloat = hasPermission('agent.float.manage');
  const canCashOp = hasPermission('agent.cash.deposit') || hasPermission('agent.cash.withdraw');
  const canWalletCredit = hasPermission('wallet.credit');
  const canWalletDebit = hasPermission('wallet.debit');
  const canSettle = hasPermission('merchant.settlement');
  const canFreeze = hasPermission('user.freeze') || hasPermission('wallet.freeze');
  const canReverse = hasPermission('transaction.reverse') || canFreeze || canManageFloat;
  const canReviewAccess =
    hasPermission('service_access.review') || hasPermission('admin.user.manage');

  const maskMoney = (amount: number, currency = 'USD', compact = false) =>
    balancesHidden ? MASK : formatMoney(amount, currency, compact);

  const hydratedAgents = useMemo(
    () => store.agents.map(ensureAgentWallets),
    [store.agents]
  );

  const selectedAgent = selectedAgentId
    ? hydratedAgents.find((a) => a.id === selectedAgentId) || null
    : null;

  const agentActivitiesAll = useMemo(
    () => store.actorActivities.filter((item) => item.actorType === 'AGENT'),
    [store.actorActivities]
  );

  const agentCommissionsAll = useMemo(
    () => store.commissions.filter((c) => c.actorType === 'AGENT'),
    [store.commissions]
  );

  const agentRequestsAll = useMemo(
    () => store.serviceAccessRequests.filter((r) => r.requestedRole === 'AGENT'),
    [store.serviceAccessRequests]
  );

  const stats = useMemo(() => {
    const activeAgents = store.agents.filter((a) => a.status === 'ACTIVE').length;
    const totalFloat = store.agents.reduce((s, a) => s + a.serviceFloat, 0);
    const totalMaxFloat = store.agents.reduce((s, a) => s + a.maxFloat, 0);
    const lowFloatCount = store.agents.filter((a) => a.serviceFloat < a.minFloat).length;
    const totalCashOutToday = store.agents.reduce((s, a) => s + a.cashOutUsedToday, 0);
    const totalCashOutLimit = store.agents.reduce((s, a) => s + a.dailyCashOutLimit, 0);
    const totalCashInToday = store.agents.reduce((s, a) => s + a.cashInUsedToday, 0);
    const totalCashInLimit = store.agents.reduce((s, a) => s + a.dailyCashInLimit, 0);
    const accruedCommissions = agentCommissionsAll
      .filter((c) => c.status === 'ACCRUED')
      .reduce((s, c) => s + c.amount, 0);
    const disputedCount = agentCommissionsAll.filter((c) => c.status === 'DISPUTED').length;
    const heldCount = agentCommissionsAll.filter((c) => c.status === 'HELD').length;
    const paidCommissions = agentCommissionsAll
      .filter((c) => c.status === 'PAID')
      .reduce((s, c) => s + c.amount, 0);
    const pendingRequests = agentRequestsAll.filter((r) => r.status === 'PENDING').length;

    return {
      activeAgents,
      totalFloat,
      totalMaxFloat,
      lowFloatCount,
      totalCashOutToday,
      totalCashOutLimit,
      totalCashInToday,
      totalCashInLimit,
      accruedCommissions,
      disputedCount,
      heldCount,
      paidCommissions,
      pendingRequests,
    };
  }, [store.agents, agentCommissionsAll, agentRequestsAll]);

  const q = search.trim().toLowerCase();

  const filteredAgents = useMemo(
    () =>
      store.agents.filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (tierFilter !== 'ALL' && a.tier !== tierFilter) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.agentCode.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.phone.toLowerCase().includes(q) ||
          a.region.toLowerCase().includes(q) ||
          a.country.toLowerCase().includes(q)
        );
      }),
    [store.agents, q, statusFilter, tierFilter]
  );

  const floatAgents = useMemo(
    () =>
      filteredAgents.filter((a) => {
        const pct = a.maxFloat > 0 ? a.serviceFloat / a.maxFloat : 0;
        if (floatFilter === 'LOW') return a.serviceFloat < a.minFloat;
        if (floatFilter === 'NEAR_CAP') return pct >= 0.8;
        if (floatFilter === 'HEALTHY') return a.serviceFloat >= a.minFloat && pct < 0.8;
        return true;
      }),
    [filteredAgents, floatFilter]
  );

  const floatChartData = useMemo(
    () =>
      store.agents.map((a) => {
        const pct = a.maxFloat > 0 ? Math.min(100, Math.round((a.serviceFloat / a.maxFloat) * 100)) : 0;
        return {
          name: a.agentCode,
          outlet: a.name,
          float: a.serviceFloat,
          cap: a.maxFloat,
          pct,
          low: a.serviceFloat < a.minFloat,
          currency: a.currency,
        };
      }),
    [store.agents]
  );

  const allAgentWallets = useMemo(
    () =>
      hydratedAgents.flatMap((agent) =>
        (agent.wallets ?? []).map((wallet) => ({
          agent,
          wallet,
        }))
      ),
    [hydratedAgents]
  );

  const walletStats = useMemo(() => {
    const total = allAgentWallets.length;
    const frozen = allAgentWallets.filter((x) => x.wallet.status === 'FROZEN').length;
    const withHolds = allAgentWallets.filter((x) => x.wallet.heldBalance > 0).length;
    const currencies = new Set(allAgentWallets.map((x) => x.wallet.currency)).size;
    return { total, frozen, withHolds, currencies };
  }, [allAgentWallets]);

  const filteredWallets = useMemo(
    () =>
      allAgentWallets.filter(({ agent, wallet }) => {
        if (walletStatusFilter !== 'ALL' && wallet.status !== walletStatusFilter) return false;
        if (walletAgentFilter !== 'ALL' && agent.id !== walletAgentFilter) return false;
        if (!q) return true;
        return (
          agent.name.toLowerCase().includes(q) ||
          agent.agentCode.toLowerCase().includes(q) ||
          wallet.label.toLowerCase().includes(q) ||
          wallet.id.toLowerCase().includes(q) ||
          wallet.accountRef.toLowerCase().includes(q) ||
          wallet.currency.toLowerCase().includes(q)
        );
      }),
    [allAgentWallets, walletStatusFilter, walletAgentFilter, q]
  );

  const filteredActivities = useMemo(
    () =>
      agentActivitiesAll.filter((item) => {
        if (cashFilter !== 'ALL' && item.kind !== cashFilter) return false;
        if (txStatusFilter !== 'ALL' && item.status !== txStatusFilter) return false;
        if (!q) return true;
        return (
          item.actorName.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.reference.toLowerCase().includes(q) ||
          item.counterparty.toLowerCase().includes(q) ||
          (item.note || '').toLowerCase().includes(q)
        );
      }),
    [agentActivitiesAll, cashFilter, txStatusFilter, q]
  );

  const filteredCommissions = useMemo(
    () =>
      agentCommissionsAll.filter((c) => {
        if (commissionFilter !== 'ALL' && c.status !== commissionFilter) return false;
        if (!q) return true;
        return (
          c.actorName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.periodLabel.toLowerCase().includes(q)
        );
      }),
    [agentCommissionsAll, commissionFilter, q]
  );

  const filteredRequests = useMemo(
    () =>
      agentRequestsAll.filter((r) => {
        if (!q) return true;
        return (
          r.applicantName.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.categoryOrRegion.toLowerCase().includes(q)
        );
      }),
    [agentRequestsAll, q]
  );

  // ---------- Handlers ----------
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
      CASH_OUT: 'Record withdrawal (cash-out)',
    };
    const res = await openForm({
      title: `${labels[kind]} — ${a.name}`,
      description: `Current float: ${formatMoney(a.serviceFloat, a.currency)} (Floor ${formatMoney(a.minFloat, a.currency, true)} – Cap ${formatMoney(a.maxFloat, a.currency, true)}). Commission rate: ${a.commissionRateBps} bps.`,
      confirmLabel: 'Execute Operation',
      tone: kind === 'FLOAT_RECLAIM' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${a.currency})`, type: 'number', placeholder: '10000.00', required: true },
        {
          name: 'counterparty',
          label: 'Counterparty / Batch Reference',
          defaultValue: kind.startsWith('FLOAT') ? 'ORBI Treasury Pool' : 'Customer Counter Batch',
          required: true,
        },
        {
          name: 'reason',
          label: 'Audit Reason',
          type: 'textarea',
          placeholder: 'Slip reference, batch ID, or rebalance mandate…',
          required: true,
        },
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

  const handleQuickWithdrawal = async () => {
    if (store.agents.length === 0) return;
    const res = await openForm({
      title: 'Record agent withdrawal (cash-out)',
      description: 'Logs a cash-out withdrawal against an outlet, updates float balance, and accrues agent commission.',
      confirmLabel: 'Record Withdrawal',
      fields: [
        {
          name: 'agentId',
          label: 'Agent Outlet',
          type: 'select',
          options: store.agents.map((a) => ({
            label: `${a.name} (${a.agentCode} · ${formatMoney(a.serviceFloat, a.currency, true)} float)`,
            value: a.id,
          })),
          required: true,
        },
        { name: 'amount', label: 'Withdrawal Amount', type: 'number', placeholder: '5000.00', required: true },
        { name: 'counterparty', label: 'Beneficiary / Counterparty', defaultValue: 'Customer Cash-Out Batch', required: true },
        { name: 'reason', label: 'Slip / Audit Reference', type: 'textarea', placeholder: 'Receipt batch or teller note…', required: true },
      ],
    });
    if (!res) return;
    const agent = store.agents.find((a) => a.id === res.agentId);
    const amount = Number(res.amount);
    if (!agent || !Number.isFinite(amount) || amount <= 0) {
      toast('Invalid withdrawal', 'error', 'Select an outlet and enter a positive amount.');
      return;
    }
    bankingActions.adjustAgentFloat({
      id: agent.id,
      kind: 'CASH_OUT',
      amount,
      counterparty: res.counterparty,
      reason: res.reason,
      actor,
      role,
    });
    toast('Withdrawal recorded', 'success', `${formatMoney(amount, agent.currency)} cash-out posted to ${agent.name}.`);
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
      description: 'Applies immediately to cash-in, cash-out withdrawals, and commission eligibility.',
      confirmLabel: next === 'ACTIVE' ? 'Activate Agent' : 'Confirm Status Change',
      tone: next === 'ACTIVE' ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateAgentStatus(a.id, next, res.reason, actor, role);
    toast(
      'Agent status updated',
      next === 'ACTIVE' ? 'success' : 'warning',
      `${a.name} is now ${next.toLowerCase()}.`
    );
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
    bankingActions.updateCommissionStatus(
      id,
      next,
      res.reason || 'Released via scheduled agent commission run.',
      actor,
      role
    );
    toast(`Commission ${next.toLowerCase()}`, next === 'PAID' ? 'success' : 'warning', c.actorName);
  };

  const handlePayAllAccrued = async () => {
    const accrued = agentCommissionsAll.filter((c) => c.status === 'ACCRUED');
    if (accrued.length === 0) return;
    const total = accrued.reduce((s, c) => s + c.amount, 0);
    const res = await confirm({
      title: `Release ${accrued.length} accrued commission payouts`,
      description: `Disburses ${formatMoney(total, 'USD')} across ${accrued.length} cleared agent period entries.`,
      confirmLabel: 'Pay All Accrued',
      tone: 'primary',
      requireReason: false,
    });
    if (!res.confirmed) return;
    accrued.forEach((c) => {
      bankingActions.updateCommissionStatus(
        c.id,
        'PAID',
        'Batch released from Agents Commission desk.',
        actor,
        role
      );
    });
    toast('Batch payout completed', 'success', `${accrued.length} agent commissions paid.`);
  };

  const handleReviewAccess = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const req = store.serviceAccessRequests.find((r) => r.id === id);
    if (!req) return;
    const res = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} agent application`,
      description:
        decision === 'APPROVED'
          ? `Approving ${req.applicantName} automatically provisions their live agent outlet.`
          : `Record a rejection decision for ${req.applicantName}.`,
      confirmLabel: decision === 'APPROVED' ? 'Approve & Provision' : 'Reject Request',
      tone: decision === 'REJECTED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.reviewServiceAccessRequest(id, decision, res.reason, actor, role);
    toast(
      decision === 'APPROVED' ? 'Agent provisioned' : 'Application rejected',
      decision === 'APPROVED' ? 'success' : 'warning',
      req.applicantName
    );
  };

  const handleCreateAgentWallet = async (presetAgent?: AgentProfile) => {
    if (hydratedAgents.length === 0) return;
    const res = await openForm({
      title: presetAgent ? `Create wallet — ${presetAgent.name}` : 'Create agent wallet',
      description: 'Provisions a dedicated currency or purpose wallet linked to the agent outlet.',
      confirmLabel: 'Create Wallet',
      fields: presetAgent
        ? [
            { name: 'label', label: 'Wallet Label', placeholder: 'e.g. TZS Collection Wallet', required: true },
            {
              name: 'currency',
              label: 'Currency',
              type: 'select',
              defaultValue: presetAgent.currency,
              options: [
                { label: 'USD', value: 'USD' },
                { label: 'TZS', value: 'TZS' },
                { label: 'KES', value: 'KES' },
                { label: 'UGX', value: 'UGX' },
                { label: 'GBP', value: 'GBP' },
                { label: 'EUR', value: 'EUR' },
              ],
              required: true,
            },
            { name: 'initialBalance', label: 'Opening Balance (optional)', type: 'number', defaultValue: '0' },
          ]
        : [
            {
              name: 'agentId',
              label: 'Agent Outlet',
              type: 'select',
              options: hydratedAgents.map((a) => ({ label: `${a.name} (${a.agentCode})`, value: a.id })),
              required: true,
            },
            { name: 'label', label: 'Wallet Label', placeholder: 'e.g. TZS Collection Wallet', required: true },
            {
              name: 'currency',
              label: 'Currency',
              type: 'select',
              options: [
                { label: 'USD', value: 'USD' },
                { label: 'TZS', value: 'TZS' },
                { label: 'KES', value: 'KES' },
                { label: 'UGX', value: 'UGX' },
                { label: 'GBP', value: 'GBP' },
                { label: 'EUR', value: 'EUR' },
              ],
              required: true,
            },
            { name: 'initialBalance', label: 'Opening Balance (optional)', type: 'number', defaultValue: '0' },
          ],
    });
    if (!res) return;
    const targetId = presetAgent ? presetAgent.id : res.agentId;
    const targetAgent = hydratedAgents.find((a) => a.id === targetId);
    if (!targetAgent) return;
    const opening = Math.max(0, Number(res.initialBalance) || 0);
    bankingActions.createAgentWallet({
      agentId: targetAgent.id,
      label: res.label,
      currency: res.currency || targetAgent.currency,
      initialBalance: opening,
      actor,
      role,
    });
    toast('Agent wallet created', 'success', `${res.label} (${res.currency}) added to ${targetAgent.name}.`);
  };

  const handleAgentWalletAdjust = async (
    a: AgentProfile,
    w: ActorWallet,
    direction: 'CREDIT' | 'DEBIT' | 'HOLD' | 'RELEASE_HOLD'
  ) => {
    const labelMap = {
      CREDIT: 'Credit wallet',
      DEBIT: 'Debit wallet',
      HOLD: 'Place fund hold',
      RELEASE_HOLD: 'Release fund hold',
    };
    const defaultMax = direction === 'RELEASE_HOLD' ? w.heldBalance : w.availableBalance;
    const res = await openForm({
      title: `${labelMap[direction]} — ${w.label}`,
      description: `${a.name} · Available ${formatMoney(w.availableBalance, w.currency)} · Held ${formatMoney(w.heldBalance, w.currency)}`,
      confirmLabel: labelMap[direction],
      tone: direction === 'HOLD' || direction === 'DEBIT' ? 'warning' : 'primary',
      fields: [
        {
          name: 'amount',
          label: `Amount (${w.currency})`,
          type: 'number',
          placeholder: direction === 'CREDIT' ? '5000.00' : String(Math.min(defaultMax, 1000)),
          required: true,
        },
        {
          name: 'reason',
          label: 'Audit Reason',
          type: 'textarea',
          placeholder: 'Adjustment ticket, reconciliation ref, or hold mandate…',
          required: true,
        },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Amount must exceed zero.');
      return;
    }
    bankingActions.adjustAgentWallet({
      agentId: a.id,
      walletId: w.id,
      direction,
      amount,
      reason: res.reason,
      actor,
      role,
    });
    toast(labelMap[direction], 'success', `${formatMoney(amount, w.currency)} applied to ${w.label}.`);
  };

  const handleAgentWalletStatus = async (a: AgentProfile, w: ActorWallet, next: 'ACTIVE' | 'FROZEN') => {
    const res = await confirm({
      title: `${next === 'FROZEN' ? 'Freeze' : 'Unfreeze'} ${w.label}`,
      description: `${a.name} (${w.accountRef}) · ${next === 'FROZEN' ? 'Blocks credits, debits, and internal sweeps on this wallet.' : 'Restores normal wallet operations.'}`,
      confirmLabel: next === 'FROZEN' ? 'Freeze Wallet' : 'Unfreeze Wallet',
      tone: next === 'FROZEN' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateAgentWalletStatus({
      agentId: a.id,
      walletId: w.id,
      status: next,
      reason: res.reason,
      actor,
      role,
    });
    toast(`Wallet ${next === 'FROZEN' ? 'frozen' : 'unfrozen'}`, next === 'FROZEN' ? 'warning' : 'success', w.label);
  };

  const handleAgentWalletTransfer = async (a: AgentProfile, fromWallet: ActorWallet) => {
    const hydrated = ensureAgentWallets(a);
    const targets = (hydrated.wallets ?? []).filter((x) => x.id !== fromWallet.id && x.status === 'ACTIVE');
    if (targets.length === 0) {
      toast('No active destination wallet', 'warning', 'Create or unfreeze another wallet on this agent first.');
      return;
    }
    const res = await openForm({
      title: `Transfer from ${fromWallet.label}`,
      description: `${a.name} · Available ${formatMoney(fromWallet.availableBalance, fromWallet.currency)}. Same-agent internal sweep.`,
      confirmLabel: 'Execute Transfer',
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
          label: `Amount (${fromWallet.currency})`,
          type: 'number',
          placeholder: String(Math.min(fromWallet.availableBalance, 1000)),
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
      agentId: a.id,
      fromWalletId: fromWallet.id,
      toWalletId: res.toWalletId,
      amount,
      reason: res.reason,
      actor,
      role,
    });
    toast('Wallet transfer completed', 'success', `${formatMoney(amount, fromWallet.currency)} moved on ${a.name}.`);
  };

  const handleAgentActivityStatus = async (
    act: ActorActivityEntry,
    next: 'SETTLED' | 'ON_HOLD' | 'REVERSED'
  ) => {
    const labelMap = {
      SETTLED: act.status === 'ON_HOLD' ? 'Release transaction hold' : 'Settle transaction',
      ON_HOLD: 'Place transaction on hold',
      REVERSED: 'Reverse transaction',
    };
    const res = await confirm({
      title: `${labelMap[next]} — ${act.reference}`,
      description:
        next === 'REVERSED'
          ? `Reverses ${formatMoney(act.amount, act.currency)} (${act.kind.replace(/_/g, ' ')}) on ${act.actorName}, restoring float/commission balances and daily limits where applicable.`
          : `${act.actorName} · ${formatMoney(act.amount, act.currency)} (${act.kind.replace(/_/g, ' ')})`,
      confirmLabel: next === 'REVERSED' ? 'Confirm Reversal' : next === 'ON_HOLD' ? 'Place Hold' : 'Confirm Settlement',
      tone: next === 'REVERSED' ? 'danger' : next === 'ON_HOLD' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateAgentActivityStatus({
      activityId: act.id,
      status: next,
      reason: res.reason,
      actor,
      role,
    });
    toast(
      `Transaction ${next === 'REVERSED' ? 'reversed' : next === 'ON_HOLD' ? 'held' : 'settled'}`,
      next === 'REVERSED' ? 'warning' : 'success',
      `${act.reference} on ${act.actorName}`
    );
  };

  const handleExportWalletsCsv = () => {
    downloadCsv(
      'orbi-agent-wallets.csv',
      ['WalletID', 'AgentID', 'AgentName', 'Label', 'Currency', 'AvailableBalance', 'HeldBalance', 'Status', 'AccountRef'],
      filteredWallets.map(({ agent, wallet }) => [
        wallet.id,
        agent.id,
        agent.name,
        wallet.label,
        wallet.currency,
        wallet.availableBalance,
        wallet.heldBalance,
        wallet.status,
        wallet.accountRef,
      ])
    );
    toast('CSV exported', 'info', `Downloaded ${filteredWallets.length} agent wallet records.`);
  };

  const handleExportWalletsPdf = () => {
    downloadAgentWalletsPdf({
      title: 'Agent Wallets Statement',
      subtitle: `Scope: ${walletAgentFilter === 'ALL' ? 'All Agents' : hydratedAgents.find((a) => a.id === walletAgentFilter)?.name || walletAgentFilter} · Status: ${walletStatusFilter}`,
      filename: 'orbi-agent-wallets.pdf',
      summaryItems: [
        { label: 'Wallets Exported', value: String(filteredWallets.length) },
        { label: 'Currencies', value: String(new Set(filteredWallets.map((x) => x.wallet.currency)).size) },
        { label: 'With Holds', value: String(filteredWallets.filter((x) => x.wallet.heldBalance > 0).length) },
        { label: 'Frozen Wallets', value: String(filteredWallets.filter((x) => x.wallet.status === 'FROZEN').length) },
      ],
      rows: filteredWallets,
    });
    toast('PDF exported', 'success', `Downloaded orbi-agent-wallets.pdf (${filteredWallets.length} wallets).`);
  };

  const handleExportTransactionsCsv = () => {
    downloadCsv(
      'orbi-agent-transactions.csv',
      ['ID', 'Agent', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Fee', 'Currency', 'Status', 'Reference', 'Actor', 'Timestamp', 'Note'],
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
          a.actor,
          a.timestamp,
          a.note || '',
        ];
      })
    );
    toast('CSV exported', 'info', `Downloaded ${filteredActivities.length} agent ledger entries.`);
  };

  const handleExportTransactionsPdf = () => {
    const activeEntries = filteredActivities.filter((e) => e.status !== 'REVERSED');
    const inflow = activeEntries.filter((e) => e.direction === 'IN').reduce((s, e) => s + e.amount, 0);
    const outflow = activeEntries.filter((e) => e.direction === 'OUT').reduce((s, e) => s + e.amount, 0);
    const totalFees = activeEntries.reduce((s, e) => s + (e.fee || 0), 0);

    downloadAgentTransactionsPdf({
      title: 'Agent Transactions & Ledger History',
      subtitle: `Filter: ${cashFilter.replace(/_/g, ' ')} · Status: ${txStatusFilter.replace(/_/g, ' ')}`,
      filename: 'orbi-agent-transactions-ledger.pdf',
      summaryItems: [
        { label: 'Entries Exported', value: String(filteredActivities.length) },
        { label: 'Total Inflows', value: formatMoney(inflow, 'USD') },
        { label: 'Total Outflows', value: formatMoney(outflow, 'USD') },
        { label: 'Commissions / Fees', value: formatMoney(totalFees, 'USD') },
      ],
      entries: filteredActivities,
    });
    toast('PDF exported', 'success', `Downloaded orbi-agent-transactions-ledger.pdf (${filteredActivities.length} entries).`);
  };

  const handleExport = () => {
    if (activeTab === 'wallets') {
      handleExportWalletsCsv();
      return;
    }
    if (activeTab === 'withdrawals') {
      handleExportTransactionsCsv();
      return;
    }
    if (activeTab === 'commissions') {
      downloadCsv(
        'orbi-agent-commissions.csv',
        ['ID', 'Agent', 'Period', 'GrossVolume', 'RateBps', 'Amount', 'Currency', 'Status', 'Note'],
        filteredCommissions.map((c) => [
          c.id,
          c.actorName,
          c.periodLabel,
          c.grossVolume,
          c.rateBps,
          c.amount,
          c.currency,
          c.status,
          c.disputeReason || '',
        ])
      );
    } else {
      downloadCsv(
        'orbi-agents.csv',
        ['ID', 'Code', 'Name', 'Region', 'Country', 'Tier', 'Float', 'MinFloat', 'MaxFloat', 'CashInToday', 'CashOutToday', 'CommissionBps', 'AccruedCommission', 'Status'],
        filteredAgents.map((a) => [
          a.id,
          a.agentCode,
          a.name,
          a.region,
          a.country,
          a.tier,
          a.serviceFloat,
          a.minFloat,
          a.maxFloat,
          a.cashInUsedToday,
          a.cashOutUsedToday,
          a.commissionRateBps,
          a.accruedCommission,
          a.status,
        ])
      );
    }
    toast('CSV exported', 'info', 'Downloaded current agent workspace records.');
  };

  const handleContact = (label: string, channel: string, detail: string) => {
    toast(`${channel} opened`, 'info', `Ready to reach ${label} (${detail}).`);
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertTriangle className="w-12 h-12 text-[var(--color-orbi-danger)] opacity-60 mb-3" />
        <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Agent Ops Clearance Required</h2>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">
          Your active role ({role.replace(/_/g, ' ')}) cannot access agent operations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Agents"
        subtitle="Manage field cash-in/cash-out outlets, service float liquidity, customer withdrawals, commission accruals and payouts, and agent onboarding."
        actions={
          <>
            <ExportButton onClick={handleExport} />
            {(activeTab === 'wallets' || activeTab === 'withdrawals') && (
              <button
                type="button"
                onClick={activeTab === 'wallets' ? handleExportWalletsPdf : handleExportTransactionsPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-red-500" />
                Export PDF
              </button>
            )}
            <button
              type="button"
              disabled={!canCashOp && !canManageFloat}
              onClick={handleQuickWithdrawal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Record Withdrawal
            </button>
            <button
              type="button"
              disabled={!canCreateAgent}
              onClick={handleRegisterAgent}
              className={clsx(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                canCreateAgent
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'opacity-45 cursor-not-allowed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
              )}
            >
              <Plus className="w-3.5 h-3.5" />
              Register Agent
            </button>
          </>
        }
      />

      {/* KPI Strip */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Total Service Float"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.totalFloat} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={
              stats.lowFloatCount > 0
                ? `${stats.lowFloatCount} outlet${stats.lowFloatCount === 1 ? '' : 's'} below floor · ${stats.activeAgents} active`
                : `${stats.activeAgents} active · all above floor`
            }
            tone={stats.lowFloatCount > 0 ? 'warning' : 'success'}
            onClick={() => {
              setActiveTab('floats');
              if (stats.lowFloatCount > 0) setFloatFilter('LOW');
            }}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Withdrawals Today"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.totalCashOutToday} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={`of ${maskMoney(stats.totalCashOutLimit, 'USD', true)} daily cash-out cap`}
            onClick={() => {
              setActiveTab('withdrawals');
              setCashFilter('CASH_OUT');
            }}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Cash-In Today"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.totalCashInToday} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={`of ${maskMoney(stats.totalCashInLimit, 'USD', true)} daily deposit cap`}
            tone="accent"
            onClick={() => {
              setActiveTab('withdrawals');
              setCashFilter('CASH_IN');
            }}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Accrued Commissions"
            value={
              balancesHidden ? (
                MASK
              ) : (
                <AnimatedNumber value={stats.accruedCommissions} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={`${stats.disputedCount} disputed · ${stats.heldCount} held · ${stats.pendingRequests} onboarding`}
            tone={stats.disputedCount > 0 ? 'warning' : 'default'}
            onClick={() => setActiveTab('commissions')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Tabs + Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="agentsDedicatedTabs"
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setStatusFilter('ALL');
          }}
          tabs={[
            { value: 'outlets', label: 'Outlets', count: store.agents.length },
            { value: 'wallets', label: 'Wallets', count: walletStats.total },
            { value: 'floats', label: 'Float & Liquidity', count: stats.lowFloatCount },
            { value: 'withdrawals', label: 'Transactions & Withdrawals', count: agentActivitiesAll.length },
            { value: 'commissions', label: 'Commissions', count: agentCommissionsAll.filter((c) => c.status !== 'PAID').length },
            { value: 'onboarding', label: 'Onboarding', count: stats.pendingRequests },
          ]}
        />
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab === 'wallets' && (
            <>
              <select
                value={walletAgentFilter}
                onChange={(e) => setWalletAgentFilter(e.target.value)}
                aria-label="Filter wallets by agent"
                className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
              >
                <option value="ALL">All Agents</option>
                {hydratedAgents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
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
            </>
          )}
          {activeTab === 'withdrawals' && (
            <select
              value={txStatusFilter}
              onChange={(e) => setTxStatusFilter(e.target.value as TxStatusFilter)}
              aria-label="Filter transactions by status"
              className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
            >
              <option value="ALL">All Tx Statuses</option>
              <option value="SETTLED">Settled</option>
              <option value="PENDING">Pending</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="REVERSED">Reversed</option>
            </select>
          )}
          {(activeTab === 'outlets' || activeTab === 'floats') && (
            <>
              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                aria-label="Filter agents by tier"
                className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
              >
                <option value="ALL">All Tiers</option>
                <option value="SUPER_AGENT">Super Agent</option>
                <option value="STANDARD">Standard</option>
                <option value="KIOSK">Kiosk</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter agents by status"
                className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="FROZEN">Frozen</option>
              </select>
            </>
          )}
          {activeTab === 'outlets' && (
            <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]">
              <button
                type="button"
                onClick={() => setLayoutMode('cards')}
                aria-label="Card view"
                className={clsx(
                  'p-1.5 rounded-lg transition-colors',
                  layoutMode === 'cards'
                    ? 'bg-emerald-600 text-white'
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
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search agent, code, region, ref…" />
        </div>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'outlets' && (
          <motion.div
            key={`agents-outlets-${layoutMode}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
          >
            {filteredAgents.length === 0 ? (
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-12 text-center">
                <HandCoins className="w-8 h-8 mx-auto text-[var(--color-orbi-text-muted)] opacity-60 mb-2.5" />
                <div className="text-sm font-medium text-[var(--color-orbi-text)]">No agent outlets match your filter</div>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
                  Adjust tier, status, or search keywords to view outlets.
                </p>
              </div>
            ) : layoutMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredAgents.map((a) => {
                  const floatPct = a.maxFloat > 0 ? Math.min(100, Math.round((a.serviceFloat / a.maxFloat) * 100)) : 0;
                  const lowFloat = a.serviceFloat < a.minFloat;
                  const agentTheme = resolveAgentTierTheme(a.tier);
                  return (
                    <div
                      key={a.id}
                      onClick={() => setSelectedAgentId(a.id)}
                      className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-emerald-500/50 transition-colors cursor-pointer p-5 flex flex-col gap-4 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] truncate">
                          {agentTheme.label} · {a.agentCode}
                        </span>
                        <StatusText status={a.status} />
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold shrink-0', agentTheme.avatarBg)}>
                          {getInitials(a.name)}
                          <span
                            className={clsx(
                              'w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5',
                              resolveStatusDotClass(a.status)
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                            {a.name}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{a.phone || 'No phone on file'}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{a.region}, {a.country}</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[var(--color-orbi-border)] space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">
                            Service Float{lowFloat ? ' (Below floor)' : ''}
                          </span>
                          <span className={clsx('font-numeric font-semibold', lowFloat ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                            {maskMoney(a.serviceFloat, a.currency)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div
                            className={clsx('h-full rounded-full transition-all', lowFloat ? 'bg-red-500' : 'bg-emerald-500')}
                            style={{ width: `${Math.max(4, floatPct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Cash-In / Withdrawals</span>
                          <span className="font-numeric text-[var(--color-orbi-text-secondary)]">
                            {maskMoney(a.cashInUsedToday, a.currency, true)} / {maskMoney(a.cashOutUsedToday, a.currency, true)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Accrued Commission</span>
                          <span className="font-numeric font-semibold text-indigo-600 dark:text-indigo-400">
                            {maskMoney(a.accruedCommission, a.currency)} · {a.commissionRateBps} bps
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedAgentId(a.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> Open Outlet
                        </button>
                        <button
                          type="button"
                          disabled={!canManageFloat && !canWalletCredit}
                          onClick={() => handleAgentMoneyOp(a, 'FLOAT_TOPUP')}
                          title="Top-up float"
                          aria-label={`Top-up float for ${a.name}`}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canCashOp && !canManageFloat}
                          onClick={() => handleAgentMoneyOp(a, 'CASH_OUT')}
                          title="Record withdrawal (cash-out)"
                          aria-label={`Record withdrawal for ${a.name}`}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 transition-colors"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleContact(a.name, 'Direct Call', a.phone || a.agentCode)}
                          title="Call agent"
                          aria-label={`Call ${a.name}`}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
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
                        <th className="py-3 px-5">Outlet</th>
                        <th className="py-3 px-4">Region / Phone</th>
                        <th className="py-3 px-4 min-w-[180px]">Float Health</th>
                        <th className="py-3 px-4 text-right">Today In / Out</th>
                        <th className="py-3 px-4 text-right">Commission</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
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
                                <div className={clsx('w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0', agentTheme.avatarBg)}>
                                  {getInitials(a.name)}
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                                    {a.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                                    {a.agentCode} · {agentTheme.label}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-[var(--color-orbi-text-secondary)]">
                              <div>{a.region}, {a.country}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{a.phone || '—'}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-between mb-1">
                                <span className={clsx('font-numeric font-semibold', lowFloat ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                                  {maskMoney(a.serviceFloat, a.currency)}
                                </span>
                                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                  {lowFloat ? 'Low' : `${floatPct}%`}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                                <div
                                  className={clsx('h-full rounded-full', lowFloat ? 'bg-red-500' : 'bg-emerald-500')}
                                  style={{ width: `${Math.max(4, floatPct)}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric whitespace-nowrap text-[var(--color-orbi-text-secondary)]">
                              {maskMoney(a.cashInUsedToday, a.currency, true)} / {maskMoney(a.cashOutUsedToday, a.currency, true)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-numeric whitespace-nowrap">
                              <div className="font-semibold text-[var(--color-orbi-text)]">
                                {maskMoney(a.accruedCommission, a.currency)}
                              </div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{a.commissionRateBps} bps</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={a.status} /></td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!canManageFloat && !canWalletCredit}
                                  onClick={() => handleAgentMoneyOp(a, 'FLOAT_TOPUP')}
                                  title="Top-up float"
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40"
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedAgentId(a.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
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
            key="agents-wallets"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            {/* Wallets Summary Bar */}
            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Total wallets:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">{walletStats.total}</span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Currencies:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">{walletStats.currencies}</span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">With holds:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-warning)]">{walletStats.withHolds}</span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Frozen:</span>{' '}
                  <span className={clsx('font-numeric font-semibold', walletStats.frozen > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                    {walletStats.frozen}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={handleExportWalletsCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportWalletsPdf}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  PDF
                </button>
                <button
                  type="button"
                  disabled={!canManageFloat && !canWalletCredit}
                  onClick={() => handleCreateAgentWallet()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  Create Wallet
                </button>
              </div>
            </div>

            {/* Agent Wallets Table */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Wallet &amp; Account Ref</th>
                      <th className="py-3 px-4">Agent Outlet</th>
                      <th className="py-3 px-4 text-right">Available</th>
                      <th className="py-3 px-4 text-right">Held</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredWallets.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No agent wallets match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredWallets.map(({ agent, wallet }) => {
                        const canTransfer = (agent.wallets?.length ?? 0) >= 2 && wallet.status === 'ACTIVE' && wallet.availableBalance > 0;
                        return (
                          <tr
                            key={wallet.id}
                            onClick={() => setLedgerTarget({ actorId: agent.id, walletId: wallet.id })}
                            className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer group"
                          >
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors flex items-center gap-2">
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
                                onClick={() => setSelectedAgentId(agent.id)}
                                className="font-medium text-[var(--color-orbi-text)] hover:text-emerald-600 dark:hover:text-emerald-400"
                              >
                                {agent.name}
                              </button>
                              <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{agent.agentCode}</div>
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
                                  onClick={() => setLedgerTarget({ actorId: agent.id, walletId: wallet.id })}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-medium"
                                >
                                  <BookOpen className="w-3 h-3" /> Open Ledger
                                </button>
                                <button
                                  type="button"
                                  disabled={(!canWalletCredit && !canManageFloat) || wallet.status === 'FROZEN'}
                                  onClick={() => handleAgentWalletAdjust(agent, wallet, 'CREDIT')}
                                  className="px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25 disabled:opacity-40 text-[11px] font-medium"
                                >
                                  Credit
                                </button>
                                <button
                                  type="button"
                                  disabled={(!canWalletDebit && !canManageFloat) || wallet.status === 'FROZEN' || wallet.availableBalance <= 0}
                                  onClick={() => handleAgentWalletAdjust(agent, wallet, 'DEBIT')}
                                  className="px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-[11px] font-medium"
                                >
                                  Debit
                                </button>
                                <button
                                  type="button"
                                  disabled={(!canFreeze && !canManageFloat) || wallet.availableBalance <= 0}
                                  onClick={() => handleAgentWalletAdjust(agent, wallet, 'HOLD')}
                                  className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                >
                                  Hold
                                </button>
                                {wallet.heldBalance > 0 && (
                                  <button
                                    type="button"
                                    disabled={!canFreeze && !canManageFloat}
                                    onClick={() => handleAgentWalletAdjust(agent, wallet, 'RELEASE_HOLD')}
                                    className="px-2 py-1 rounded-lg border border-sky-500/30 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 disabled:opacity-40 text-[11px] font-medium"
                                  >
                                    Release
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!canTransfer || (!canManageFloat && !canWalletDebit)}
                                  onClick={() => handleAgentWalletTransfer(agent, wallet)}
                                  title="Transfer to another wallet on this agent"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-[11px] font-medium"
                                >
                                  <ArrowLeftRight className="w-3 h-3" /> Sweep
                                </button>
                                <button
                                  type="button"
                                  disabled={!canFreeze && !canManageFloat}
                                  onClick={() => handleAgentWalletStatus(agent, wallet, wallet.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE')}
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
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {activeTab === 'floats' && (
          <motion.div
            key="agents-floats"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-5"
          >
            {/* Float Liquidity Overview Chart */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Float Allocation vs. Outlet Cap</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Outlets highlighted in red are currently below their configured minimum float floor.
                  </p>
                </div>
                <div className="text-xs font-numeric text-[var(--color-orbi-text-muted)]">
                  Combined capacity: {maskMoney(stats.totalFloat, 'USD', true)} / {maskMoney(stats.totalMaxFloat, 'USD', true)}
                </div>
              </div>
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={floatChartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={isDark ? 'rgba(148,163,184,0.12)' : '#E5E8EE'}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }}
                      tickFormatter={(v) => (balancesHidden ? '••' : `$${Math.round(v / 1000)}k`)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#0F1520' : '#FFFFFF',
                        borderColor: isDark ? 'rgba(148,163,184,0.22)' : '#E5E8EE',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(val: any, _name: any, item: any) => [
                        maskMoney(Number(val), item?.payload?.currency || 'USD'),
                        'Current Float',
                      ]}
                      labelFormatter={(label: any, payload: any) => payload?.[0]?.payload?.outlet || label}
                    />
                    <Bar dataKey="float" radius={[6, 6, 0, 0]} maxBarSize={52}>
                      {floatChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.low ? '#EF4444' : '#10B981'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Health Filters */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['ALL', 'All Outlets'],
                  ['LOW', 'Below Floor'],
                  ['HEALTHY', 'Healthy'],
                  ['NEAR_CAP', 'Near Cap (≥80%)'],
                ] as [FloatHealthFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFloatFilter(key)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                    floatFilter === key
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Float Control Rows */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
              {floatAgents.length === 0 ? (
                <div className="p-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                  No agent outlets match this float health filter.
                </div>
              ) : (
                floatAgents.map((a) => {
                  const pct = a.maxFloat > 0 ? Math.min(100, Math.round((a.serviceFloat / a.maxFloat) * 100)) : 0;
                  const floorPct = a.maxFloat > 0 ? Math.min(100, Math.round((a.minFloat / a.maxFloat) * 100)) : 0;
                  const low = a.serviceFloat < a.minFloat;
                  const shortfall = low ? a.minFloat - a.serviceFloat : 0;
                  return (
                    <div key={a.id} className="p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                      <div className="min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => setSelectedAgentId(a.id)}
                          className="text-sm font-semibold text-[var(--color-orbi-text)] hover:text-emerald-600 dark:hover:text-emerald-400 text-left"
                        >
                          {a.name}
                        </button>
                        <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                          {a.agentCode} · {a.region}, {a.country} · <StatusText status={a.status} className="font-sans" />
                        </div>
                      </div>

                      <div className="flex-1 min-w-[220px] space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className={clsx('font-numeric font-semibold', low ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                            {maskMoney(a.serviceFloat, a.currency)}
                          </span>
                          <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                            Floor {maskMoney(a.minFloat, a.currency, true)} · Cap {maskMoney(a.maxFloat, a.currency, true)} ({pct}%)
                          </span>
                        </div>
                        <div className="relative h-2 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div
                            className={clsx('h-full rounded-full transition-all', low ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500')}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-[var(--color-orbi-text)]/50"
                            style={{ left: `${floorPct}%` }}
                            title={`Minimum float floor: ${formatMoney(a.minFloat, a.currency)}`}
                          />
                        </div>
                        {low && (
                          <div className="text-[11px] text-[var(--color-orbi-danger)] font-numeric">
                            Shortfall to floor: {maskMoney(shortfall, a.currency)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <button
                          type="button"
                          disabled={!canManageFloat && !canWalletCredit}
                          onClick={() => handleAgentMoneyOp(a, 'FLOAT_TOPUP')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" /> Top-Up
                        </button>
                        <button
                          type="button"
                          disabled={!canManageFloat && !canWalletDebit}
                          onClick={() => handleAgentMoneyOp(a, 'FLOAT_RECLAIM')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium transition-colors"
                        >
                          <MinusCircle className="w-3.5 h-3.5" /> Reclaim
                        </button>
                        <button
                          type="button"
                          disabled={!canManageFloat}
                          onClick={() => handleAgentPolicy(a)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" /> Policy
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </motion.div>
        )}

        {activeTab === 'withdrawals' && (
          <motion.div
            key="agents-withdrawals"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-5"
          >
            {/* Daily Velocity Per Outlet */}
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredAgents.map((a) => {
                const outPct = a.dailyCashOutLimit > 0 ? Math.min(100, Math.round((a.cashOutUsedToday / a.dailyCashOutLimit) * 100)) : 0;
                const inPct = a.dailyCashInLimit > 0 ? Math.min(100, Math.round((a.cashInUsedToday / a.dailyCashInLimit) * 100)) : 0;
                return (
                  <div
                    key={a.id}
                    className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">{a.name}</div>
                        <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{a.agentCode} · {a.currency}</div>
                      </div>
                      <StatusText status={a.status} />
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Withdrawals (Cash-Out)</span>
                          <span className="font-numeric text-[var(--color-orbi-text)]">
                            {maskMoney(a.cashOutUsedToday, a.currency, true)} / {maskMoney(a.dailyCashOutLimit, a.currency, true)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div className={clsx('h-full rounded-full', outPct >= 85 ? 'bg-red-500' : 'bg-amber-500')} style={{ width: `${Math.max(3, outPct)}%` }} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-orbi-text-muted)]">Deposits (Cash-In)</span>
                          <span className="font-numeric text-[var(--color-orbi-text)]">
                            {maskMoney(a.cashInUsedToday, a.currency, true)} / {maskMoney(a.dailyCashInLimit, a.currency, true)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--color-orbi-accent)]" style={{ width: `${Math.max(3, inPct)}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!canCashOp && !canManageFloat}
                        onClick={() => handleAgentMoneyOp(a, 'CASH_OUT')}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" /> Cash-Out
                      </button>
                      <button
                        type="button"
                        disabled={!canCashOp && !canManageFloat}
                        onClick={() => handleAgentMoneyOp(a, 'CASH_IN')}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" /> Cash-In
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Activity Filter Chips + Export Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['ALL', 'All Transactions'],
                    ['CASH_OUT', 'Withdrawals (Cash-Out)'],
                    ['CASH_IN', 'Deposits (Cash-In)'],
                    ['FLOAT_TOPUP', 'Float Top-Ups'],
                    ['FLOAT_RECLAIM', 'Float Reclaims'],
                    ['COMMISSION_PAYOUT', 'Commission Payouts'],
                    ['WALLET_ADJUST', 'Wallet Adjustments'],
                  ] as [CashActivityFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCashFilter(key)}
                    className={clsx(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                      cashFilter === key
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleExportTransactionsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportTransactionsPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  Export PDF
                </button>
              </div>
            </div>

            {/* Cash & Withdrawal Ledger */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Operation</th>
                      <th className="py-3 px-4">Agent Outlet</th>
                      <th className="py-3 px-4">Source (DR) → Destination (CR)</th>
                      <th className="py-3 px-4 text-right">Amount &amp; Commission</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Recorded</th>
                      <th className="py-3 px-5 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredActivities.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No transactions or float activities match this filter.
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
                                onClick={() => setSelectedAgentId(item.actorId)}
                                className="font-medium text-[var(--color-orbi-text)] hover:text-emerald-600 dark:hover:text-emerald-400"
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
                                <div className="text-[11px] text-indigo-600 dark:text-indigo-400">
                                  Comm. {maskMoney(item.fee, item.currency)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={item.status} /></td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap text-[var(--color-orbi-text-muted)]">
                              <div>{item.actor}</div>
                              <div className="text-[11px]">{formatRelativeTime(item.timestamp)}</div>
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              {item.status === 'REVERSED' ? (
                                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Reversed</span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  {(item.status === 'PENDING' || item.status === 'ON_HOLD') && (
                                    <button
                                      type="button"
                                      disabled={!canManageFloat && !canWalletCredit}
                                      onClick={() => handleAgentActivityStatus(item, 'SETTLED')}
                                      className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-medium"
                                    >
                                      {item.status === 'ON_HOLD' ? 'Release' : 'Settle'}
                                    </button>
                                  )}
                                  {(item.status === 'SETTLED' || item.status === 'PENDING') && (
                                    <button
                                      type="button"
                                      disabled={!canFreeze && !canManageFloat}
                                      onClick={() => handleAgentActivityStatus(item, 'ON_HOLD')}
                                      className="px-2 py-1 rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 text-[11px] font-medium"
                                    >
                                      Hold
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={!canReverse}
                                    onClick={() => handleAgentActivityStatus(item, 'REVERSED')}
                                    title="Reverse transaction & reconcile balances"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 text-[11px] font-medium"
                                  >
                                    <RotateCcw className="w-3 h-3" /> Reverse
                                  </button>
                                </div>
                              )}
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

        {activeTab === 'commissions' && (
          <motion.div
            key="agents-commissions"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-4"
          >
            {/* Commission Summary Bar + Batch Action */}
            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Ready to pay:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {maskMoney(stats.accruedCommissions, 'USD')}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Paid this cycle:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-success)]">
                    {maskMoney(stats.paidCommissions, 'USD')}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Disputed / Held:</span>{' '}
                  <span className="font-numeric font-semibold text-[var(--color-orbi-warning)]">
                    {stats.disputedCount} disputed · {stats.heldCount} held
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={
                  (!canSettle && !canWalletCredit) ||
                  agentCommissionsAll.filter((c) => c.status === 'ACCRUED').length === 0
                }
                onClick={handlePayAllAccrued}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Banknote className="w-3.5 h-3.5" />
                Pay All Accrued
              </button>
            </div>

            {/* Commission Status Filters */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'ACCRUED', 'DISPUTED', 'HELD', 'PAID'] as CommissionFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCommissionFilter(st)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                    commissionFilter === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {st === 'ALL' ? 'All Entries' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Entry</th>
                      <th className="py-3 px-4">Agent &amp; Period</th>
                      <th className="py-3 px-4 text-right">Volume</th>
                      <th className="py-3 px-4 text-right">Rate</th>
                      <th className="py-3 px-4 text-right">Commission</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {filteredCommissions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No agent commission entries match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredCommissions.map((c) => (
                        <tr key={c.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <CopyId value={c.id} />
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                              {formatRelativeTime(c.createdAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 min-w-[220px]">
                            <button
                              type="button"
                              onClick={() => setSelectedAgentId(c.actorId)}
                              className="font-semibold text-[var(--color-orbi-text)] hover:text-emerald-600 dark:hover:text-emerald-400 text-left"
                            >
                              {c.actorName}
                            </button>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{c.periodLabel}</div>
                            <RouteFlowCell
                              route={resolveCommissionRoute(c)}
                              inline
                              showCodes={false}
                              className="mt-1"
                            />
                            {c.disputeReason && (
                              <div className="text-[11px] text-[var(--color-orbi-danger)] mt-0.5">{c.disputeReason}</div>
                            )}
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-medium"
                                >
                                  <Banknote className="w-3 h-3" /> Pay
                                </button>
                                {c.status !== 'HELD' && (
                                  <button
                                    type="button"
                                    onClick={() => handleCommissionAction(c.id, 'HELD')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] font-medium"
                                  >
                                    <PauseCircle className="w-3 h-3" /> Hold
                                  </button>
                                )}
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
                              <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Disbursed</span>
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

        {activeTab === 'onboarding' && (
          <motion.section
            key="agents-onboarding"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-3"
          >
            {filteredRequests.length === 0 ? (
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                No agent onboarding applications match this search.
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
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">Field Agent</span>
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-xs font-medium text-white transition-colors"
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

      <AgentProfileModal
        agent={selectedAgent}
        activities={store.actorActivities}
        onClose={() => setSelectedAgentId(null)}
        onMoneyOp={handleAgentMoneyOp}
        onPolicy={handleAgentPolicy}
        onStatusChange={handleAgentStatus}
        onContact={handleContact}
        onWalletCreate={handleCreateAgentWallet}
        onWalletAdjust={handleAgentWalletAdjust}
        onWalletStatus={handleAgentWalletStatus}
        onWalletTransfer={handleAgentWalletTransfer}
        onActivityStatus={handleAgentActivityStatus}
        onOpenWalletLedger={(a, w) => setLedgerTarget({ actorId: a.id, walletId: w.id })}
        permissions={{ canManageFloat, canWalletCredit, canWalletDebit, canCashOp, canFreeze, canReverse }}
      />

      <ActorWalletLedgerModal
        actorType={ledgerTarget ? 'AGENT' : null}
        actorId={ledgerTarget?.actorId || null}
        walletId={ledgerTarget?.walletId || null}
        onClose={() => setLedgerTarget(null)}
        onOpenProfile={(id) => setSelectedAgentId(id)}
      />
    </div>
  );
}

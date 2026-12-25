import React, { useMemo, useState } from 'react';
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
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  Download,
  Globe2,
  Headphones,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { PlatformRevenueSource, ViewState } from '../types';
import { useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import {
  canAccessView,
  canViewPlatformMoney,
  canWriteView,
  ROLE_META,
} from '../lib/rbac';
import { useTheme } from '../lib/theme';
import { useMaskBalances } from '../lib/displayPrefs';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  CopyId,
  downloadCsv,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
} from './ui/Primitives';

type TimeRange = '7d' | '30d' | '90d';
type ChartMetric = 'volume' | 'fees' | 'netFlow';

const SERIES_BY_RANGE: Record<TimeRange, { label: string; volume: number; fees: number; netFlow: number }[]> = {
  '7d': [
    { label: 'Mon', volume: 4.1, fees: 0.064, netFlow: 0.92 },
    { label: 'Tue', volume: 5.4, fees: 0.082, netFlow: 1.48 },
    { label: 'Wed', volume: 4.9, fees: 0.075, netFlow: 1.15 },
    { label: 'Thu', volume: 6.8, fees: 0.104, netFlow: 2.04 },
    { label: 'Fri', volume: 8.2, fees: 0.128, netFlow: 2.76 },
    { label: 'Sat', volume: 5.1, fees: 0.079, netFlow: 1.32 },
    { label: 'Sun', volume: 7.4, fees: 0.114, netFlow: 2.21 },
  ],
  '30d': [
    { label: 'Wk 1', volume: 28.4, fees: 0.42, netFlow: 6.1 },
    { label: 'Wk 2', volume: 33.7, fees: 0.51, netFlow: 7.9 },
    { label: 'Wk 3', volume: 31.2, fees: 0.47, netFlow: 7.2 },
    { label: 'Wk 4', volume: 41.9, fees: 0.65, netFlow: 11.4 },
  ],
  '90d': [
    { label: 'Oct', volume: 96.4, fees: 1.44, netFlow: 18.2 },
    { label: 'Nov', volume: 112.8, fees: 1.71, netFlow: 23.6 },
    { label: 'Dec', volume: 135.2, fees: 2.05, netFlow: 32.6 },
  ],
};

const METRIC_META: Record<ChartMetric, { label: string; colorLight: string; colorDark: string; caption: string }> = {
  volume: {
    label: 'Volume',
    colorLight: '#0B57D0',
    colorDark: '#3B82F6',
    caption: 'Settled volume across FedNow, SEPA Instant, and TIPS rails',
  },
  fees: {
    label: 'Fee Revenue',
    colorLight: '#047857',
    colorDark: '#34D399',
    caption: 'Captured interchange, FX margin, and clearing fees',
  },
  netFlow: {
    label: 'Net Flow',
    colorLight: '#4F46E5',
    colorDark: '#818CF8',
    caption: 'Net treasury inflow after outbound disbursements',
  },
};

const REVENUE_SOURCE_LABELS: Record<PlatformRevenueSource, { label: string; colorLight: string; colorDark: string }> = {
  MERCHANT_ACQUIRING: { label: 'Merchant Acquiring', colorLight: '#0B57D0', colorDark: '#3B82F6' },
  FX_SPREAD: { label: 'FX Spread', colorLight: '#047857', colorDark: '#34D399' },
  WEALTH_MGMT_FEE: { label: 'Wealth Mgmt Fees', colorLight: '#4F46E5', colorDark: '#818CF8' },
  TRANSFER_FEES: { label: 'Transfer Fees', colorLight: '#0284C7', colorDark: '#38BDF8' },
  AGENT_SPREAD: { label: 'Agent Spread', colorLight: '#B45309', colorDark: '#FBBF24' },
  ESCROW_FEES: { label: 'Escrow Fees', colorLight: '#475569', colorDark: '#94A3B8' },
};

export function DashboardView({
  onNavigate,
}: {
  onNavigate?: (view: ViewState, params?: Record<string, string>) => void;
}) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { theme } = useTheme();
  const balancesHidden = useMaskBalances();
  const maskMoney = (formatted: string) => (balancesHidden ? '••••••' : formatted);
  const role = session?.role;
  const showPlatformMoney = canViewPlatformMoney(role);
  const canPostJournal = canWriteView(role, 'accounting');
  const [range, setRange] = useState<TimeRange>('7d');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('volume');
  const [approvalFilter, setApprovalFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH'>('ALL');
  const [poolFilter, setPoolFilter] = useState<'ALL' | 'WATCH'>('ALL');

  const navigate = (view: ViewState, params?: Record<string, string>) => {
    if (onNavigate) {
      onNavigate(view, params);
    } else {
      window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view, params } }));
    }
  };

  const metrics = useMemo(() => {
    const totalAssets = store.glAccounts
      .filter((a) => a.accountClass === 'ASSET')
      .reduce((s, a) => s + a.balance, 0);
    const totalLiabilities = store.glAccounts
      .filter((a) => a.accountClass === 'LIABILITY')
      .reduce((s, a) => s + a.balance, 0);
    const totalEquity = store.glAccounts
      .filter((a) => a.accountClass === 'EQUITY')
      .reduce((s, a) => s + a.balance, 0);
    const totalRevenue = store.glAccounts
      .filter((a) => a.accountClass === 'REVENUE')
      .reduce((s, a) => s + a.balance, 0);
    const totalExpense = store.glAccounts
      .filter((a) => a.accountClass === 'EXPENSE')
      .reduce((s, a) => s + a.balance, 0);
    const netIncome = totalRevenue - totalExpense;
    const platformOwnWealth = totalEquity + netIncome;
    const customerLiabilities = store.glAccounts
      .filter((a) => ['2010', '2020', '2030', '2040'].includes(a.code))
      .reduce((s, a) => s + a.balance, 0);
    const govTaxesPayable = store.glAccounts.find((a) => a.code === '2050')?.balance || 0;
    const thirdPartyPayable = store.glAccounts.find((a) => a.code === '2060')?.balance || 0;
    const statutoryLevies = store.glAccounts.find((a) => a.code === '2070')?.balance || 0;
    const totalPendingApprovals = store.approvals.filter((a) => a.status === 'PENDING').length;
    const criticalApprovals = store.approvals.filter(
      (a) => a.status === 'PENDING' && a.severity === 'CRITICAL'
    ).length;
    const fxExposure = store.fxCorridors.reduce((s, c) => s + c.exposure, 0);
    const fxLimit = store.fxCorridors.reduce((s, c) => s + c.exposureLimit, 0);
    const fxUtilization = fxLimit > 0 ? Math.round((fxExposure / fxLimit) * 100) : 0;
    const trialBalanced =
      Math.abs(
        store.glAccounts.reduce((s, a) => s + a.debitTotal, 0) -
          store.glAccounts.reduce((s, a) => s + a.creditTotal, 0)
      ) < 0.01;

    const revMap = new Map<PlatformRevenueSource, number>();
    for (const entry of store.platformRevenueEntries || []) {
      revMap.set(entry.source, (revMap.get(entry.source) || 0) + entry.revenueUsd);
    }
    const revSum = Array.from(revMap.values()).reduce((s, v) => s + v, 0);
    const topSources = Array.from(revMap.entries())
      .map(([source, amount]) => ({
        source,
        label: REVENUE_SOURCE_LABELS[source].label,
        color: theme === 'dark' ? REVENUE_SOURCE_LABELS[source].colorDark : REVENUE_SOURCE_LABELS[source].colorLight,
        amount,
        sharePct: revSum > 0 ? (amount / revSum) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 4);

    return {
      totalAssets,
      totalLiabilities,
      customerLiabilities,
      govTaxesPayable,
      thirdPartyPayable,
      statutoryLevies,
      totalEquity,
      platformOwnWealth,
      netIncome,
      totalRevenue,
      revSum,
      topSources,
      totalPendingApprovals,
      criticalApprovals,
      fxExposure,
      fxLimit,
      fxUtilization,
      trialBalanced,
    };
  }, [store, theme]);

  const series = SERIES_BY_RANGE[range];
  const periodTotal = useMemo(
    () => series.reduce((sum, pt) => sum + pt[chartMetric], 0),
    [series, chartMetric]
  );
  const periodDeltaPct = useMemo(() => {
    const first = series[0]?.[chartMetric] ?? 0;
    const last = series[series.length - 1]?.[chartMetric] ?? 0;
    return first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
  }, [series, chartMetric]);

  const handleExportSeries = () => {
    downloadCsv(
      `orbi-${chartMetric}-${range}.csv`,
      ['Period', 'Volume ($M)', 'Fee Revenue ($M)', 'Net Flow ($M)'],
      series.map((pt) => [pt.label, pt.volume.toFixed(3), pt.fees.toFixed(3), pt.netFlow.toFixed(3)])
    );
  };

  const pendingApprovals = useMemo(() => {
    const allPending = store.approvals.filter((a) => a.status === 'PENDING');
    const filtered =
      approvalFilter === 'ALL' ? allPending : allPending.filter((a) => a.severity === approvalFilter);
    return filtered.slice(0, 5);
  }, [store.approvals, approvalFilter]);

  const liquiditySummary = useMemo(() => {
    const accounts = store.operationalAccounts;
    const totalAvail = accounts.reduce((s, a) => s + a.availableBalance, 0);
    const totalFloor = accounts.reduce((s, a) => s + a.lowThreshold, 0);
    const watchAccounts = accounts.filter((a) => a.availableBalance < a.lowThreshold * 1.5);
    const avgCoverage = totalFloor > 0 ? Math.round((totalAvail / totalFloor) * 100) : 100;
    return { watchAccounts, avgCoverage };
  }, [store.operationalAccounts]);

  const visiblePools = useMemo(() => {
    const source = poolFilter === 'WATCH' ? liquiditySummary.watchAccounts : store.operationalAccounts;
    return source.slice(0, 5);
  }, [poolFilter, liquiditySummary.watchAccounts, store.operationalAccounts]);
  const gridColor = theme === 'dark' ? 'rgba(148,163,184,0.1)' : '#E5E8EE';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const metricInfo = METRIC_META[chartMetric];
  const strokeColor = theme === 'dark' ? metricInfo.colorDark : metricInfo.colorLight;

  const quickActions = [
    {
      label: 'Platform wealth',
      view: 'platform-wealth' as ViewState,
      icon: TrendingUp,
      onClick: () => navigate('platform-wealth'),
    },
    {
      label: 'Financial analysis',
      view: 'analytics' as ViewState,
      icon: BarChart3,
      onClick: () => navigate('analytics'),
    },
    ...(canPostJournal
      ? [
          {
            label: 'Post journal entry',
            view: 'accounting' as ViewState,
            icon: BookOpenCheck,
            onClick: () => navigate('accounting', { tab: 'journals', action: 'new' }),
          },
        ]
      : []),
    {
      label: 'User profiles',
      view: 'users' as ViewState,
      icon: Users,
      onClick: () => navigate('users'),
    },
    {
      label: 'Review approvals',
      view: 'approvals' as ViewState,
      icon: ClipboardCheck,
      onClick: () => navigate('approvals'),
    },
    {
      label: 'FX treasury desk',
      view: 'fx-desk' as ViewState,
      icon: Globe2,
      onClick: () => navigate('fx-desk'),
    },
    {
      label: 'Financial controls',
      view: 'financial-controls' as ViewState,
      icon: Lock,
      onClick: () => navigate('financial-controls'),
    },
    {
      label: 'Audit exports',
      view: 'audit-exports' as ViewState,
      icon: ShieldCheck,
      onClick: () => navigate('audit-exports'),
    },
  ].filter((a) => canAccessView(role, a.view));

  // Domain-scoped view for Customer Care, Risk, Fraud, IT, HR, and Communications
  // These roles must not see overall platform equity, P&L, corporate treasury, or GL totals.
  if (!showPlatformMoney) {
    const activeUsers = store.managedUsers.filter((u) => u.status === 'ACTIVE').length;
    const openSupport = store.supportCases.filter((s) => s.status !== 'RESOLVED').length;
    const pendingKycCount = store.identityCases.filter(
      (c) => c.status === 'PENDING' || c.status === 'IN_REVIEW'
    ).length;
    const pendingDocsCount = store.documents.filter((d) => d.status === 'PENDING').length;
    const openRiskCount = store.geoRiskAlerts.filter(
      (a) => a.status === 'OPEN' || a.status === 'INVESTIGATING'
    ).length;
    const openDisputesCount = store.escrows.filter((e) => e.status === 'DISPUTED').length;

    const opsActions = [
      { label: 'Users & Profiles', view: 'users' as ViewState, icon: Users },
      { label: 'Support Cases', view: 'support' as ViewState, icon: Headphones },
      { label: 'Identity Cases', view: 'identity-cases' as ViewState, icon: ShieldCheck },
      { label: 'Risk Intelligence', view: 'risk' as ViewState, icon: ShieldAlert },
      { label: 'Documents', view: 'documents' as ViewState, icon: ClipboardCheck },
      { label: 'Transactions', view: 'transactions' as ViewState, icon: BarChart3 },
      { label: 'Wallets (Customer)', view: 'wallets' as ViewState, icon: TrendingUp },
      { label: 'Staff & Roles', view: 'staff' as ViewState, icon: Users },
      { label: 'Routing & Gateways', view: 'providers' as ViewState, icon: Globe2 },
    ].filter((item) => canAccessView(role, item.view));

    const recentCases = store.supportCases.slice(0, 5);

    return (
      <div className="space-y-6 pb-8">
        <PageHeader
          title="Operations Overview"
          subtitle="Active customer activity, open cases, and pending reviews."
        />

        <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StaggerItem>
            <MetricTile
              label="Active Customers"
              value={String(activeUsers)}
              meta={`${store.managedUsers.length} total user profiles`}
              onClick={canAccessView(role, 'users') ? () => navigate('users') : undefined}
            />
          </StaggerItem>
          <StaggerItem>
            <MetricTile
              label="Open Support Cases"
              value={String(openSupport)}
              meta="Customer service queue"
              tone={openSupport > 4 ? 'warning' : 'default'}
              onClick={canAccessView(role, 'support') ? () => navigate('support') : undefined}
            />
          </StaggerItem>
          <StaggerItem>
            <MetricTile
              label="Pending KYC & Docs"
              value={String(pendingKycCount + pendingDocsCount)}
              meta={`${pendingKycCount} identity · ${pendingDocsCount} documents`}
              tone={pendingKycCount + pendingDocsCount > 0 ? 'warning' : 'success'}
              onClick={
                canAccessView(role, 'identity-cases')
                  ? () => navigate('identity-cases')
                  : canAccessView(role, 'documents')
                  ? () => navigate('documents')
                  : undefined
              }
            />
          </StaggerItem>
          <StaggerItem>
            <MetricTile
              label="Open Risk & Disputes"
              value={String(openRiskCount + openDisputesCount)}
              meta={`${openRiskCount} risk alerts · ${openDisputesCount} escrow disputes`}
              tone={openRiskCount + openDisputesCount > 0 ? 'warning' : 'success'}
              onClick={
                canAccessView(role, 'risk')
                  ? () => navigate('risk')
                  : canAccessView(role, 'escrow')
                  ? () => navigate('escrow')
                  : undefined
              }
            />
          </StaggerItem>
        </StaggerGroup>

        <div className="flex flex-wrap items-center gap-2">
          {opsActions.map((action) => {
            const Icon = action.icon;
            return (
              <motion.button
                key={action.label}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate(action.view)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 hover:text-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5 opacity-80" />
                {action.label}
              </motion.button>
            );
          })}
        </div>

        {canAccessView(role, 'support') && (
          <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Active Support Queue</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Customer service cases inside your authorized operational boundary
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('support')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
              >
                Open Queue <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="divide-y divide-[var(--color-orbi-border)]">
              {recentCases.map((c) => (
                <div
                  key={c.id}
                  onClick={() => navigate('support')}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--color-orbi-text)] truncate">{c.subject}</div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                      {c.id} · {c.customerName} · {c.priority}
                    </div>
                  </div>
                  <StatusText status={c.status} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Overview"
        subtitle="Real-time liquidity, balanced double-entry accounting, and pending dual-control decisions."
        actions={
          canPostJournal ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate('accounting', { tab: 'journals', action: 'new' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Journal
            </motion.button>
          ) : undefined
        }
      />

      {/* KPI Row with animated numeric roll-in */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Total Assets & Safeguarding"
            value={
              balancesHidden ? (
                '••••••'
              ) : (
                <AnimatedNumber value={metrics.totalAssets} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={`Coverage ${((metrics.totalAssets / Math.max(1, metrics.totalLiabilities)) * 100).toFixed(1)}%`}
            delta="+4.2%"
            onClick={() => navigate('accounting')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Net Operating Margin"
            value={
              balancesHidden ? (
                '••••••'
              ) : (
                <AnimatedNumber value={metrics.netIncome} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={metrics.trialBalanced ? 'Trial balance reconciled' : 'Out of balance'}
            tone="success"
            onClick={() => navigate('accounting', { tab: 'statements' })}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Approvals"
            value={<AnimatedNumber value={metrics.totalPendingApprovals} format={(v) => String(Math.round(v))} />}
            meta={
              metrics.criticalApprovals > 0
                ? `${metrics.criticalApprovals} critical awaiting sign-off`
                : 'All high-risk actions cleared'
            }
            tone={metrics.criticalApprovals > 0 ? 'warning' : 'default'}
            onClick={() => navigate('approvals')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="FX Exposure Utilization"
            value={<AnimatedNumber value={metrics.fxUtilization} format={(v) => `${Math.round(v)}%`} />}
            meta={
              balancesHidden
                ? 'Exposure amount hidden'
                : `${formatMoney(metrics.fxExposure, 'USD', true)} of ${formatMoney(metrics.fxLimit, 'USD', true)}`
            }
            tone={metrics.fxUtilization >= 80 ? 'warning' : 'default'}
            onClick={() => navigate('fx-desk')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Interactive Quick Launcher Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <motion.button
              key={action.label}
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={action.onClick}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 hover:text-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
            >
              <Icon className="w-3.5 h-3.5 opacity-80" />
              {action.label}
            </motion.button>
          );
        })}
      </div>

      {/* Platform Wealth vs. Safeguarded Customer Funds Snapshot */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.05, ease: ORBI_EASE }}
        className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
              Platform Wealth &amp; Income Sources
            </h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
              Separates ORBI&apos;s own equity &amp; profit from customer funds, government taxes (GL 2050), third-party commissions (GL 2060), and statutory levies (GL 2070)
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('platform-wealth')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Inspect Money Split <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
          <div className="xl:col-span-5 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">ORBI Own Wealth (Equity + Net Profit)</div>
                <div className="text-xl font-semibold font-numeric text-[var(--color-orbi-text)] mt-0.5">
                  {balancesHidden ? (
                    '••••••'
                  ) : (
                    <AnimatedNumber value={metrics.platformOwnWealth} format={(v) => formatMoney(v, 'USD')} />
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Taxes &amp; 3P Pass-Through</div>
                <div className="text-sm font-semibold font-numeric text-[var(--color-orbi-warning)] mt-0.5">
                  {maskMoney(
                    formatMoney(metrics.govTaxesPayable + metrics.thirdPartyPayable + metrics.statutoryLevies, 'USD', true)
                  )}
                </div>
              </div>
            </div>

            {(() => {
              const totalClaims = Math.max(1, metrics.totalAssets);
              const customerPct = (metrics.customerLiabilities / totalClaims) * 100;
              const passThroughPct = ((metrics.govTaxesPayable + metrics.thirdPartyPayable + metrics.statutoryLevies) / totalClaims) * 100;
              const ownPct = (metrics.platformOwnWealth / totalClaims) * 100;
              return (
                <>
                  <div className="h-2.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px]">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, ease: ORBI_EASE }}
                      style={{ flexGrow: Math.max(1, customerPct), transformOrigin: 'left center' }}
                      className="h-full bg-slate-400/70 dark:bg-slate-600 rounded-l-full"
                    />
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, delay: 0.08, ease: ORBI_EASE }}
                      style={{ flexGrow: Math.max(2.5, passThroughPct), transformOrigin: 'left center' }}
                      className="h-full bg-amber-500"
                    />
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, delay: 0.14, ease: ORBI_EASE }}
                      style={{ flexGrow: Math.max(1, ownPct), transformOrigin: 'left center' }}
                      className="h-full bg-[var(--color-orbi-accent)] rounded-r-full"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--color-orbi-text-muted)]">
                    <span>Customers {maskMoney(formatMoney(metrics.customerLiabilities, 'USD', true))}</span>
                    <span className="text-[var(--color-orbi-warning)]">
                      Taxes {maskMoney(formatMoney(metrics.govTaxesPayable, 'USD', true))} · Partners{' '}
                      {maskMoney(formatMoney(metrics.thirdPartyPayable, 'USD', true))}
                    </span>
                    <span className="font-medium text-[var(--color-orbi-accent)]">Own {ownPct.toFixed(1)}%</span>
                  </div>
                </>
              );
            })()}
          </div>

          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 xl:pt-0 xl:pl-5 border-t xl:border-t-0 xl:border-l border-[var(--color-orbi-border)]">
            {metrics.topSources.map((src, idx) => (
              <button
                key={src.source}
                type="button"
                onClick={() => navigate('platform-wealth')}
                className="text-left p-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 hover:border-[var(--color-orbi-accent)]/40 transition-colors group"
              >
                <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] truncate group-hover:text-[var(--color-orbi-accent)] transition-colors">
                  {src.label}
                </div>
                <div className="text-sm font-semibold font-numeric text-[var(--color-orbi-text)] mt-1">
                  {maskMoney(formatMoney(src.amount, 'USD', true))}
                </div>
                <div className="mt-2 h-1 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.08, src.sharePct / 100) }}
                    transition={{ duration: 0.5, delay: 0.1 + idx * 0.05, ease: ORBI_EASE }}
                    style={{ transformOrigin: 'left center', backgroundColor: src.color }}
                    className="h-full w-full rounded-full"
                  />
                </div>
                <div className="mt-1.5 text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                  {src.sharePct.toFixed(1)}% of tracked income
                </div>
              </button>
            ))}
          </div>
        </div>
      </motion.section>

      {/* Financial Controls & Circuit Breaker Posture */}
      {canAccessView(role, 'financial-controls') && (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.06, ease: ORBI_EASE }}
          className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-orbi-text)]">
                <span>Financial Controls &amp; Rail Limits</span>
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                {store.globalLock.active
                  ? `Global Emergency Lock active (${store.globalLock.incidentRef}) · ${store.globalLock.affectedScopes.length} scopes halted`
                  : `Normal operations · ${store.railCircuitBreakers.filter((r) => r.status === 'OPEN').length} open rails · ${store.railCircuitBreakers.filter((r) => r.status === 'THROTTLED').length} throttled · ${store.velocityLimits.reduce((s, v) => s + v.breachCount24h, 0)} velocity breaches (24h)`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('financial-controls')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Manage Controls <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {store.railCircuitBreakers.slice(0, 4).map((cb) => {
              const pct = Math.min(100, Math.round((cb.currentHourlyVolumeUsd / Math.max(1, cb.hourlyLimitUsd)) * 100));
              const toneColor =
                cb.status === 'HALTED' || pct >= cb.autoHaltThresholdPct
                  ? 'var(--color-orbi-danger)'
                  : cb.status === 'THROTTLED' || pct >= cb.velocityAlertPct
                  ? 'var(--color-orbi-warning)'
                  : 'var(--color-orbi-accent)';
              return (
                <button
                  key={cb.id}
                  type="button"
                  onClick={() => navigate('financial-controls', { tab: 'breakers' })}
                  className="text-left p-3.5 rounded-xl border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--color-orbi-text)] truncate">{cb.railName}</span>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        cb.status === 'OPEN'
                          ? 'text-[var(--color-orbi-success)]'
                          : cb.status === 'THROTTLED'
                          ? 'text-[var(--color-orbi-warning)]'
                          : 'text-[var(--color-orbi-danger)]'
                      }`}
                    >
                      {cb.status === 'OPEN' ? 'Open' : cb.status === 'THROTTLED' ? 'Throttled' : 'Halted'}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between gap-2 font-numeric">
                    <span className="text-lg font-semibold text-[var(--color-orbi-text)]">{pct}%</span>
                    <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                      {maskMoney(formatMoney(cb.currentHourlyVolumeUsd, 'USD', true))} / hr
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full origin-left"
                      style={{ transform: `scaleX(${Math.max(0.04, pct / 100)})`, backgroundColor: toneColor }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-[var(--color-orbi-text-muted)] font-numeric">
                    Cap {maskMoney(formatMoney(cb.perTxLimitUsd, 'USD', true))} / tx
                  </div>
                </button>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* Main Analytics + Priority Approvals */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.08, ease: ORBI_EASE }}
          className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <h2 className="text-2xl font-semibold font-numeric text-[var(--color-orbi-text)] tracking-tight">
                  {balancesHidden ? (
                    '••••••'
                  ) : (
                    <AnimatedNumber value={periodTotal} format={(v) => `$${v.toFixed(2)}M`} />
                  )}
                </h2>
                <span
                  className={`text-xs font-numeric font-medium ${
                    periodDeltaPct >= 0
                      ? 'text-[var(--color-orbi-success)]'
                      : 'text-[var(--color-orbi-danger)]'
                  }`}
                >
                  {periodDeltaPct >= 0 ? '+' : ''}
                  {periodDeltaPct.toFixed(1)}%
                </span>
                <span className="text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  {metricInfo.label} · {range.toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">{metricInfo.caption}</p>
            </div>
            <SegmentedTabs
              layoutId="dashRangeTabs"
              value={range}
              onChange={setRange}
              tabs={[
                { value: '7d', label: '7D' },
                { value: '30d', label: '30D' },
                { value: '90d', label: '90D' },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <SegmentedTabs
              layoutId="dashMetricTabs"
              value={chartMetric}
              onChange={setChartMetric}
              tabs={[
                { value: 'volume', label: 'Volume' },
                { value: 'fees', label: 'Fee Revenue' },
                { value: 'netFlow', label: 'Net Flow' },
              ]}
            />
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleExportSeries}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => navigate('transactions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                View transactions <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id={`orbiFill-${chartMetric}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: tickColor, fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: tickColor, fontSize: 12 }}
                  tickFormatter={(v) => (balancesHidden ? '••' : `$${v}M`)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#0F1520' : '#FFFFFF',
                    borderColor: theme === 'dark' ? 'rgba(148,163,184,0.2)' : '#E5E8EE',
                    borderRadius: '12px',
                    fontSize: '12px',
                    boxShadow: '0 8px 24px rgba(15,23,42,0.12)',
                    color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
                  }}
                  formatter={(value: any) => [
                    balancesHidden ? '••••••' : `$${Number(value).toFixed(3)}M`,
                    metricInfo.label,
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke={strokeColor}
                  strokeWidth={2.2}
                  fill={`url(#orbiFill-${chartMetric})`}
                  animationDuration={450}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.14, ease: ORBI_EASE }}
          className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-col overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                  Approvals Queue
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Awaiting dual-control review
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('approvals')}
                className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                Open inbox
              </button>
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)]">
              {(
                [
                  { value: 'ALL', label: 'All' },
                  { value: 'CRITICAL', label: 'Critical' },
                  { value: 'HIGH', label: 'High' },
                ] as const
              ).map((opt) => {
                const active = approvalFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setApprovalFilter(opt.value)}
                    className={`relative px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      active
                        ? 'text-[var(--color-orbi-text)]'
                        : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="approvalFilterActive"
                        transition={{ duration: 0.2, ease: ORBI_EASE }}
                        className="absolute inset-0 rounded-md bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)]"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="divide-y divide-[var(--color-orbi-border)] flex-1">
            <AnimatePresence mode="popLayout" initial={false}>
              {pendingApprovals.length === 0 ? (
                <motion.div
                  key="empty-approvals"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: ORBI_EASE }}
                  className="py-12 px-5 text-center text-sm text-[var(--color-orbi-text-muted)]"
                >
                  {approvalFilter === 'ALL'
                    ? 'All approvals are cleared.'
                    : `No ${approvalFilter.toLowerCase()} approvals awaiting sign-off.`}
                </motion.div>
              ) : (
                pendingApprovals.map((item) => (
                  <motion.button
                    key={item.id}
                    layout
                    type="button"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    whileHover={{ x: 2 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    onClick={() => navigate('approvals', { focus: item.id })}
                    className="w-full px-5 py-3.5 text-left hover:bg-[var(--color-orbi-surface-hover)] transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--color-orbi-text)] truncate">
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--color-orbi-text-muted)] truncate">
                        {item.id} · {item.requestedBy} · {item.checkerCount}/{item.checkerRequired} signed
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {item.amount ? (
                        <div className="text-xs font-numeric font-medium text-[var(--color-orbi-text)]">
                          {maskMoney(formatMoney(item.amount, item.currency))}
                        </div>
                      ) : null}
                      <StatusText status={item.severity} />
                    </div>
                  </motion.button>
                ))
              )}
            </AnimatePresence>
          </div>
        </motion.section>
      </div>

      {/* Operational Liquidity & Recent Journals */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.18, ease: ORBI_EASE }}
          className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5"
        >
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                Liquidity Pools
              </h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 font-numeric">
                Avg floor coverage {liquiditySummary.avgCoverage}%
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)]">
                {(
                  [
                    { value: 'ALL', label: 'All' },
                    { value: 'WATCH', label: `Watch (${liquiditySummary.watchAccounts.length})` },
                  ] as const
                ).map((opt) => {
                  const active = poolFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPoolFilter(opt.value)}
                      className={`relative px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[var(--color-orbi-text)]'
                          : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="poolFilterActive"
                          transition={{ duration: 0.2, ease: ORBI_EASE }}
                          className="absolute inset-0 rounded-md bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)]"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => navigate('treasury')}
                className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
          </div>
          <div className="space-y-4">
            <AnimatePresence mode="popLayout" initial={false}>
              {visiblePools.length === 0 ? (
                <motion.div
                  key="empty-pools"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: ORBI_EASE }}
                  className="py-10 text-center text-xs text-[var(--color-orbi-text-muted)]"
                >
                  All liquidity pools are comfortably above floor.
                </motion.div>
              ) : (
                visiblePools.map((acc, idx) => {
                  const ratio = Math.min(100, Math.round((acc.availableBalance / (acc.lowThreshold * 6)) * 100));
                  const healthy = acc.availableBalance >= acc.lowThreshold;
                  return (
                    <motion.button
                      key={acc.id}
                      layout
                      type="button"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: ORBI_EASE }}
                      onClick={() => navigate('treasury', { focus: acc.id })}
                      className="w-full text-left group"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-medium text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors truncate">
                          {acc.name}
                        </span>
                        <span className="text-xs font-numeric font-medium text-[var(--color-orbi-text)] shrink-0">
                          {maskMoney(formatMoney(acc.availableBalance, acc.currency))}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: Math.max(0.08, ratio / 100) }}
                          transition={{ duration: 0.55, delay: 0.06 + idx * 0.04, ease: ORBI_EASE }}
                          style={{
                            transformOrigin: 'left center',
                            backgroundColor: healthy ? (theme === 'dark' ? '#3B82F6' : '#0B57D0') : '#DC2626',
                          }}
                          className="h-full w-full rounded-full"
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
                        <span>{acc.bankPartner}</span>
                        <span>Floor {maskMoney(formatMoney(acc.lowThreshold, acc.currency, true))}</span>
                      </div>
                    </motion.button>
                  );
                })
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.22, ease: ORBI_EASE }}
          className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
              Recent Journals
            </h2>
            <button
              type="button"
              onClick={() => navigate('accounting', { tab: 'journals' })}
              className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
            >
              All entries
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/70">
                  <th className="py-2.5 px-5">Entry</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Posted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.journals.slice(0, 6).map((jrn) => {
                  const total = jrn.lines.reduce((s, l) => s + l.debit, 0);
                  return (
                    <tr
                      key={jrn.id}
                      onClick={() => navigate('accounting', { tab: 'journals' })}
                      className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 whitespace-nowrap">
                        <CopyId value={jrn.id} />
                      </td>
                      <td className="py-3 px-4 max-w-[260px] truncate text-[var(--color-orbi-text)]">
                        {jrn.description}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text)] whitespace-nowrap">
                        {maskMoney(formatMoney(total, jrn.currency))}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText status={jrn.status} />
                      </td>
                      <td className="py-3 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                        {formatRelativeTime(jrn.postedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.section>
      </div>
    </div>
  );
}

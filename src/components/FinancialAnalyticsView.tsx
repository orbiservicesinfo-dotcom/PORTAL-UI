import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import type { PlatformRevenueSource } from '../types';
import { useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { canAccessView, canExportData } from '../lib/rbac';
import { useTheme } from '../lib/theme';
import { useMaskBalances } from '../lib/displayPrefs';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  downloadCsv,
  ExportButton,
  formatMoney,
  MetricTile,
  PageHeader,
  SegmentedTabs,
} from './ui/Primitives';
import { useActionModal } from './ui/ActionModal';

type EvalPeriod = '30d' | 'qtd' | 'ytd';
type AnalysisTab = 'overview' | 'unit-economics' | 'stress' | 'ratios';
type PnlViewMode = 'composed' | 'cumulative' | 'margin';
type RailMetricMode = 'costBps' | 'successRate' | 'volumeM';
type RatioFilter = 'ALL' | 'OPTIMAL' | 'WATCH' | 'CRITICAL';

const PNL_SERIES: Record<
  EvalPeriod,
  { period: string; revenue: number; expense: number; marginPct: number; net: number }[]
> = {
  '30d': [
    { period: 'Wk 1', revenue: 192, expense: 88, net: 104, marginPct: 54.2 },
    { period: 'Wk 2', revenue: 218, expense: 94, net: 124, marginPct: 56.9 },
    { period: 'Wk 3', revenue: 204, expense: 91, net: 113, marginPct: 55.4 },
    { period: 'Wk 4', revenue: 256, expense: 108, net: 148, marginPct: 57.8 },
  ],
  qtd: [
    { period: 'Oct', revenue: 374, expense: 171, net: 203, marginPct: 54.3 },
    { period: 'Nov', revenue: 412, expense: 184, net: 228, marginPct: 55.3 },
    { period: 'Dec', revenue: 439, expense: 180, net: 259, marginPct: 59.0 },
  ],
  ytd: [
    { period: 'Q1', revenue: 690, expense: 342, net: 348, marginPct: 50.4 },
    { period: 'Q2', revenue: 845, expense: 398, net: 447, marginPct: 52.9 },
    { period: 'Q3', revenue: 1020, expense: 454, net: 566, marginPct: 55.5 },
    { period: 'Q4', revenue: 1225, expense: 535, net: 690, marginPct: 56.3 },
  ],
};

const RAIL_EFFICIENCY = [
  { rail: 'FedNow', successRate: 99.6, costBps: 12, volumeM: 18.4, avgLatencyMs: 380, netYieldBps: 28 },
  { rail: 'SEPA Instant', successRate: 99.2, costBps: 16, volumeM: 12.6, avgLatencyMs: 520, netYieldBps: 31 },
  { rail: 'TIPS', successRate: 98.4, costBps: 24, volumeM: 6.2, avgLatencyMs: 1140, netYieldBps: 42 },
  { rail: 'M-Pesa', successRate: 97.9, costBps: 45, volumeM: 5.1, avgLatencyMs: 890, netYieldBps: 65 },
  { rail: 'Card Gateway', successRate: 96.8, costBps: 145, volumeM: 4.3, avgLatencyMs: 640, netYieldBps: 105 },
];

const STRESS_PRESETS = [
  { id: 'base', label: 'Base', fx: 0, outflow: 0 },
  { id: 'em-fx', label: 'EM FX Shock', fx: 8, outflow: 5 },
  { id: 'liquidity', label: 'Liquidity Crunch', fx: 4, outflow: 18 },
  { id: 'severe', label: 'Severe Combined', fx: 14, outflow: 28 },
] as const;

const INCOME_SOURCE_META: Record<
  PlatformRevenueSource,
  { label: string; glCode: string; colorLight: string; colorDark: string }
> = {
  MERCHANT_ACQUIRING: { label: 'Merchant Acquiring', glCode: '4010', colorLight: '#0B57D0', colorDark: '#3B82F6' },
  FX_SPREAD: { label: 'FX Spread Margin', glCode: '4020', colorLight: '#047857', colorDark: '#34D399' },
  WEALTH_MGMT_FEE: { label: 'Wealth & Vault Fees', glCode: '4030', colorLight: '#4F46E5', colorDark: '#818CF8' },
  TRANSFER_FEES: { label: 'Rail & Transfer Fees', glCode: '4010', colorLight: '#0284C7', colorDark: '#38BDF8' },
  AGENT_SPREAD: { label: 'Agent Net Spread', glCode: '4010', colorLight: '#B45309', colorDark: '#FBBF24' },
  ESCROW_FEES: { label: 'Escrow Service Fees', glCode: '4030', colorLight: '#475569', colorDark: '#94A3B8' },
};

const RAIL_METRIC_META: Record<
  RailMetricMode,
  { label: string; unit: string; colorLight: string; colorDark: string; caption: string }
> = {
  costBps: {
    label: 'Cost (bps)',
    unit: 'bps',
    colorLight: '#4F46E5',
    colorDark: '#818CF8',
    caption: 'Average network clearing fee per transaction volume',
  },
  successRate: {
    label: 'Success %',
    unit: '%',
    colorLight: '#047857',
    colorDark: '#34D399',
    caption: 'End-to-end settled authorization rate across rails',
  },
  volumeM: {
    label: 'Volume ($M)',
    unit: 'M',
    colorLight: '#0B57D0',
    colorDark: '#3B82F6',
    caption: 'Total processed value routed through each corridor',
  },
};

function navigatePortal(view: string, params?: Record<string, string>) {
  window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view, params } }));
}

function EvalToneLabel({ status }: { status: 'OPTIMAL' | 'WATCH' | 'CRITICAL' }) {
  const tone =
    status === 'OPTIMAL'
      ? 'text-[var(--color-orbi-success)]'
      : status === 'WATCH'
      ? 'text-[var(--color-orbi-warning)]'
      : 'text-[var(--color-orbi-danger)]';
  const label = status === 'OPTIMAL' ? 'Optimal' : status === 'WATCH' ? 'Watch' : 'Critical';
  return <span className={clsx('text-xs font-medium whitespace-nowrap', tone)}>{label}</span>;
}

export function FinancialAnalyticsView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { theme } = useTheme();
  const balancesHidden = useMaskBalances();
  const { toast } = useActionModal();

  const [tab, setTab] = useState<AnalysisTab>('overview');
  const [period, setPeriod] = useState<EvalPeriod>('ytd');
  const [pnlMode, setPnlMode] = useState<PnlViewMode>('composed');
  const [railMetric, setRailMetric] = useState<RailMetricMode>('costBps');
  const [fxShockPct, setFxShockPct] = useState(5);
  const [outflowShockPct, setOutflowShockPct] = useState(10);
  const [activeSlice, setActiveSlice] = useState<string | null>(null);
  const [ratioFilter, setRatioFilter] = useState<RatioFilter>('ALL');

  const canExport = canExportData(session?.role);
  const canOpenControls = canAccessView(session?.role, 'financial-controls');
  const maskMoney = (formatted: string) => (balancesHidden ? '••••••' : formatted);

  const isDark = theme === 'dark';
  const gridColor = isDark ? 'rgba(148,163,184,0.1)' : '#E5E8EE';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F1520' : '#FFFFFF',
    borderColor: isDark ? 'rgba(148,163,184,0.22)' : '#E5E8EE',
    borderRadius: '12px',
    fontSize: '12px',
    boxShadow: '0 8px 24px rgba(15,23,42,0.12)',
    color: isDark ? '#F1F5F9' : '#0F172A',
  };

  const evalData = useMemo(() => {
    const assets = store.glAccounts.filter((a) => a.accountClass === 'ASSET').reduce((s, a) => s + a.balance, 0);
    const liabilities = store.glAccounts.filter((a) => a.accountClass === 'LIABILITY').reduce((s, a) => s + a.balance, 0);
    const equity = store.glAccounts.filter((a) => a.accountClass === 'EQUITY').reduce((s, a) => s + a.balance, 0);
    const revenue = store.glAccounts.filter((a) => a.accountClass === 'REVENUE').reduce((s, a) => s + a.balance, 0);
    const expense = store.glAccounts.filter((a) => a.accountClass === 'EXPENSE').reduce((s, a) => s + a.balance, 0);
    const netIncome = revenue - expense;
    const cashAssets = store.glAccounts
      .filter((a) => ['1010', '1020', '1040'].includes(a.code))
      .reduce((s, a) => s + a.balance, 0);

    const lcr = liabilities > 0 ? (cashAssets / liabilities) * 100 : 100;
    const safeguardingCoverage = liabilities > 0 ? (assets / liabilities) * 100 : 100;
    const netMarginPct = revenue > 0 ? (netIncome / revenue) * 100 : 0;
    const opexRatio = revenue > 0 ? (expense / revenue) * 100 : 0;
    const equityRatio = assets > 0 ? (equity / assets) * 100 : 0;
    const roePct = equity > 0 ? (netIncome / equity) * 100 : 0;

    const settledCount = store.portalTransactions.filter((t) => t.status === 'settled' || t.status === 'verified').length;
    const totalTx = Math.max(1, store.portalTransactions.length);
    const settlementRate = (settledCount / totalTx) * 100;

    const allocation = [
      { name: 'FedNow Cash', glCode: '1010', value: store.glAccounts.find((a) => a.code === '1010')?.balance || 0, color: isDark ? '#3B82F6' : '#0B57D0' },
      { name: 'SEPA Clearing', glCode: '1020', value: store.glAccounts.find((a) => a.code === '1020')?.balance || 0, color: isDark ? '#34D399' : '#047857' },
      { name: 'FX Nostro', glCode: '1040', value: store.glAccounts.find((a) => a.code === '1040')?.balance || 0, color: isDark ? '#818CF8' : '#4F46E5' },
      { name: 'Acquirer Float', glCode: '1030', value: store.glAccounts.find((a) => a.code === '1030')?.balance || 0, color: isDark ? '#FBBF24' : '#B45309' },
      { name: 'Receivables', glCode: '1150', value: store.glAccounts.find((a) => a.code === '1150')?.balance || 0, color: isDark ? '#94A3B8' : '#64748B' },
    ];

    const fxStress = store.fxCorridors.map((c) => {
      const impact = (c.exposure * Math.abs(fxShockPct)) / 100;
      const stressed = fxShockPct >= 0 ? c.exposure + impact : Math.max(0, c.exposure - impact);
      const utilPct = c.exposureLimit > 0 ? (stressed / c.exposureLimit) * 100 : 0;
      return {
        pair: c.pair,
        baseline: Math.round(c.exposure / 1000),
        stressed: Math.round(stressed / 1000),
        limitK: Math.round(c.exposureLimit / 1000),
        pnlImpact: (fxShockPct >= 0 ? -1 : 1) * impact,
        utilPct,
      };
    });

    const totalShockImpact = fxStress.reduce((s, r) => s + r.pnlImpact, 0);
    const simulatedOutflow = liabilities * (outflowShockPct / 100);
    const postStressCash = Math.max(0, cashAssets - simulatedOutflow);
    const postStressAssets = Math.max(0, assets - simulatedOutflow + totalShockImpact);
    const postStressLiab = Math.max(1, liabilities - simulatedOutflow);
    const postStressEquity = equity + netIncome + totalShockImpact;
    const postStressSafeguarding = (postStressAssets / postStressLiab) * 100;
    const postStressLcr = (postStressCash / postStressLiab) * 100;

    const ratios: {
      metric: string;
      category: string;
      actual: string;
      target: string;
      headroom: string;
      note: string;
      status: 'OPTIMAL' | 'WATCH' | 'CRITICAL';
    }[] = [
      {
        metric: 'Safeguarding Coverage',
        category: 'Capital',
        actual: `${safeguardingCoverage.toFixed(1)}%`,
        target: '≥ 105.0%',
        headroom: `${(safeguardingCoverage - 105).toFixed(1)} pp`,
        note: 'Total assets divided by customer, merchant, escrow, and agent liabilities',
        status: safeguardingCoverage >= 105 ? 'OPTIMAL' : safeguardingCoverage >= 101 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Liquidity Coverage (LCR)',
        category: 'Liquidity',
        actual: `${lcr.toFixed(1)}%`,
        target: '≥ 100.0%',
        headroom: `${(lcr - 100).toFixed(1)} pp`,
        note: 'Immediate cash in GL 1010, 1020, and 1040 over short-term obligations',
        status: lcr >= 100 ? 'OPTIMAL' : lcr >= 85 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Net Operating Margin',
        category: 'Profitability',
        actual: `${netMarginPct.toFixed(1)}%`,
        target: '≥ 45.0%',
        headroom: `${(netMarginPct - 45).toFixed(1)} pp`,
        note: 'Net operating income divided by gross fee and FX spread revenue',
        status: netMarginPct >= 45 ? 'OPTIMAL' : netMarginPct >= 30 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Operating Expense Ratio',
        category: 'Efficiency',
        actual: `${opexRatio.toFixed(1)}%`,
        target: '≤ 50.0%',
        headroom: `${(50 - opexRatio).toFixed(1)} pp`,
        note: 'Clearing, partner sponsorship, and provision costs relative to gross revenue',
        status: opexRatio <= 50 ? 'OPTIMAL' : opexRatio <= 65 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Capital Adequacy (Equity / Assets)',
        category: 'Capital',
        actual: `${equityRatio.toFixed(1)}%`,
        target: '≥ 12.0%',
        headroom: `${(equityRatio - 12).toFixed(1)} pp`,
        note: 'Paid-in institutional capital and retained reserves buffer',
        status: equityRatio >= 12 ? 'OPTIMAL' : equityRatio >= 8 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Return on Equity (ROE)',
        category: 'Profitability',
        actual: `${roePct.toFixed(1)}%`,
        target: '≥ 12.0%',
        headroom: `${(roePct - 12).toFixed(1)} pp`,
        note: 'Current-period net income divided by paid-in equity & reserves',
        status: roePct >= 12 ? 'OPTIMAL' : roePct >= 6 ? 'WATCH' : 'CRITICAL',
      },
      {
        metric: 'Transaction Settlement Rate',
        category: 'Operations',
        actual: `${settlementRate.toFixed(1)}%`,
        target: '≥ 95.0%',
        headroom: `${(settlementRate - 95).toFixed(1)} pp`,
        note: 'Settled and verified share across the active ledger window',
        status: settlementRate >= 95 ? 'OPTIMAL' : settlementRate >= 60 ? 'WATCH' : 'CRITICAL',
      },
    ];

    const sourceBuckets = new Map<
      PlatformRevenueSource,
      { volume: number; revenue: number; directCost: number; count: number }
    >();
    for (const entry of store.platformRevenueEntries || []) {
      const prev = sourceBuckets.get(entry.source) || { volume: 0, revenue: 0, directCost: 0, count: 0 };
      sourceBuckets.set(entry.source, {
        volume: prev.volume + entry.grossVolumeUsd,
        revenue: prev.revenue + entry.revenueUsd,
        directCost: prev.directCost + entry.directCostUsd,
        count: prev.count + 1,
      });
    }
    const trackedRevenueTotal = Array.from(sourceBuckets.values()).reduce((s, v) => s + v.revenue, 0);
    const trackedCostTotal = Array.from(sourceBuckets.values()).reduce((s, v) => s + v.directCost, 0);
    const trackedVolumeTotal = Array.from(sourceBuckets.values()).reduce((s, v) => s + v.volume, 0);
    const revenueBySource = Array.from(sourceBuckets.entries())
      .map(([source, b]) => {
        const net = b.revenue - b.directCost;
        const meta = INCOME_SOURCE_META[source];
        return {
          source,
          label: meta.label,
          glCode: meta.glCode,
          color: isDark ? meta.colorDark : meta.colorLight,
          volume: b.volume,
          revenue: b.revenue,
          directCost: b.directCost,
          net,
          takeRateBps: b.volume > 0 ? (b.revenue / b.volume) * 10_000 : 0,
          marginPct: b.revenue > 0 ? (net / b.revenue) * 100 : 0,
          sharePct: trackedRevenueTotal > 0 ? (b.revenue / trackedRevenueTotal) * 100 : 0,
          count: b.count,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    return {
      assets,
      liabilities,
      equity,
      cashAssets,
      revenue,
      expense,
      netIncome,
      platformOwnWealth: equity + netIncome,
      lcr,
      safeguardingCoverage,
      netMarginPct,
      opexRatio,
      equityRatio,
      roePct,
      settlementRate,
      allocation,
      fxStress,
      totalShockImpact,
      simulatedOutflow,
      postStressCash,
      postStressEquity,
      postStressSafeguarding,
      postStressLcr,
      ratios,
      revenueBySource,
      trackedRevenueTotal,
      trackedCostTotal,
      trackedVolumeTotal,
    };
  }, [store, fxShockPct, outflowShockPct, isDark]);

  const pnlRaw = PNL_SERIES[period];
  const pnlChartData = useMemo(() => {
    let runRev = 0;
    let runExp = 0;
    let runNet = 0;
    return pnlRaw.map((pt) => {
      runRev += pt.revenue;
      runExp += pt.expense;
      runNet += pt.net;
      return {
        ...pt,
        cumRevenue: runRev,
        cumExpense: runExp,
        cumNet: runNet,
      };
    });
  }, [pnlRaw]);

  const pnlSummary = useMemo(() => {
    const totalRev = pnlRaw.reduce((s, p) => s + p.revenue, 0);
    const totalExp = pnlRaw.reduce((s, p) => s + p.expense, 0);
    const totalNet = totalRev - totalExp;
    const avgMargin = totalRev > 0 ? (totalNet / totalRev) * 100 : 0;
    const first = pnlRaw[0]?.revenue || 1;
    const last = pnlRaw[pnlRaw.length - 1]?.revenue || first;
    const growthPct = ((last - first) / first) * 100;
    return { totalRev, totalExp, totalNet, avgMargin, growthPct };
  }, [pnlRaw]);

  const activeAllocation = activeSlice
    ? evalData.allocation.find((a) => a.name === activeSlice) || null
    : null;

  const filteredRatios = useMemo(() => {
    if (ratioFilter === 'ALL') return evalData.ratios;
    return evalData.ratios.filter((r) => r.status === ratioFilter);
  }, [evalData.ratios, ratioFilter]);

  const ratioCounts = useMemo(
    () => ({
      optimal: evalData.ratios.filter((r) => r.status === 'OPTIMAL').length,
      watch: evalData.ratios.filter((r) => r.status === 'WATCH').length,
      critical: evalData.ratios.filter((r) => r.status === 'CRITICAL').length,
    }),
    [evalData.ratios]
  );

  const railInfo = RAIL_METRIC_META[railMetric];

  const handleExport = () => {
    if (tab === 'unit-economics') {
      downloadCsv(
        `orbi-unit-economics-${period}.csv`,
        ['Income Source', 'GL Code', 'Gross Volume USD', 'Revenue USD', 'Direct Cost USD', 'Net Contribution USD', 'Margin %', 'Share %'],
        evalData.revenueBySource.map((r) => [
          r.label,
          r.glCode,
          r.volume.toFixed(2),
          r.revenue.toFixed(2),
          r.directCost.toFixed(2),
          r.net.toFixed(2),
          r.marginPct.toFixed(1),
          r.sharePct.toFixed(1),
        ])
      );
      toast('Unit economics exported', 'success', 'Downloaded revenue attribution CSV.');
      return;
    }
    downloadCsv(
      `orbi-financial-analysis-${period}.csv`,
      ['Metric', 'Category', 'Current', 'Benchmark', 'Headroom', 'Assessment', 'Basis'],
      evalData.ratios.map((r) => [r.metric, r.category, r.actual, r.target, r.headroom, r.status, r.note])
    );
    toast('Financial report exported', 'success', `Downloaded ${period.toUpperCase()} evaluation CSV.`);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Financial Analysis"
        subtitle="Capital adequacy, P&L trajectory, rail unit economics, and multi-factor treasury stress modeling."
        actions={
          <>
            <SegmentedTabs
              layoutId="evalPeriodTabs"
              value={period}
              onChange={setPeriod}
              tabs={[
                { value: '30d', label: '30D' },
                { value: 'qtd', label: 'QTD' },
                { value: 'ytd', label: 'YTD' },
              ]}
            />
            <ExportButton
              onClick={handleExport}
              disabled={!canExport}
              label="Export CSV"
              title={canExport ? 'Export active financial analysis CSV' : 'Export restricted for your role'}
            />
          </>
        }
      />

      {/* Executive KPI Row */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Safeguarding Coverage"
            value={<AnimatedNumber value={evalData.safeguardingCoverage} format={(v) => `${v.toFixed(1)}%`} />}
            meta={
              balancesHidden
                ? 'Balances hidden'
                : `${formatMoney(evalData.assets, 'USD', true)} assets / ${formatMoney(evalData.liabilities, 'USD', true)} liab.`
            }
            tone={evalData.safeguardingCoverage >= 105 ? 'success' : 'warning'}
            onClick={() => setTab('ratios')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Liquidity Coverage (LCR)"
            value={<AnimatedNumber value={evalData.lcr} format={(v) => `${v.toFixed(1)}%`} />}
            meta="Target benchmark ≥ 100.0%"
            tone={evalData.lcr >= 100 ? 'success' : 'warning'}
            onClick={() => setTab('stress')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Net Operating Margin"
            value={<AnimatedNumber value={evalData.netMarginPct} format={(v) => `${v.toFixed(1)}%`} />}
            meta={balancesHidden ? 'Net income hidden' : `Net income ${formatMoney(evalData.netIncome, 'USD', true)}`}
            delta={`+${pnlSummary.growthPct.toFixed(1)}%`}
            tone="accent"
            onClick={() => setTab('overview')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Operating Expense Ratio"
            value={<AnimatedNumber value={evalData.opexRatio} format={(v) => `${v.toFixed(1)}%`} />}
            meta={balancesHidden ? 'Expenses hidden' : `Expenses ${formatMoney(evalData.expense, 'USD', true)}`}
            tone={evalData.opexRatio <= 50 ? 'success' : 'warning'}
            onClick={() => setTab('unit-economics')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Focused Analytical Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="analysisSectionTabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'overview', label: 'P&L & Mix' },
            { value: 'unit-economics', label: 'Unit Economics', count: evalData.revenueBySource.length },
            { value: 'stress', label: 'Stress Testing' },
            { value: 'ratios', label: 'Health Ratios', count: evalData.ratios.length },
          ]}
        />
        <div className="flex items-center gap-3 text-xs text-[var(--color-orbi-text-muted)]">
          <span>
            {ratioCounts.optimal}/{evalData.ratios.length} benchmarks optimal
          </span>
          {ratioCounts.watch + ratioCounts.critical > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--color-orbi-warning)] font-medium">
                {ratioCounts.watch + ratioCounts.critical} watch
              </span>
            </>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {tab === 'overview' && (
          <motion.div
            key="tab-overview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* Main P&L Chart with Mode Switcher & Period Summary Strip */}
              <section className="xl:col-span-8 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--color-orbi-border)]">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      Revenue, Expense &amp; Net Margin
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Gross fee &amp; FX income versus clearing costs ({period.toUpperCase()}, USD thousands)
                    </p>
                  </div>
                  <SegmentedTabs
                    layoutId="pnlModeTabs"
                    value={pnlMode}
                    onChange={setPnlMode}
                    tabs={[
                      { value: 'composed', label: 'Bars + Margin' },
                      { value: 'cumulative', label: 'Cumulative' },
                      { value: 'margin', label: 'Margin %' },
                    ]}
                  />
                </div>

                {/* Inline Period Summary Strip (Hairline-separated, zero nested boxes) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-[var(--color-orbi-border)]">
                  <div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Period Revenue</div>
                    <div className="text-base font-semibold font-numeric text-[var(--color-orbi-text)] mt-0.5">
                      {maskMoney(`$${pnlSummary.totalRev.toLocaleString()}k`)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Period Expense</div>
                    <div className="text-base font-semibold font-numeric text-[var(--color-orbi-text-secondary)] mt-0.5">
                      {maskMoney(`$${pnlSummary.totalExp.toLocaleString()}k`)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Net Profit</div>
                    <div className="text-base font-semibold font-numeric text-[var(--color-orbi-success)] mt-0.5">
                      {maskMoney(`$${pnlSummary.totalNet.toLocaleString()}k`)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Avg Margin</div>
                    <div className="text-base font-semibold font-numeric text-[var(--color-orbi-accent)] mt-0.5">
                      {pnlSummary.avgMargin.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-h-[290px] w-full pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    {pnlMode === 'composed' ? (
                      <ComposedChart data={pnlChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="period" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                        <YAxis
                          yAxisId="left"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: tickColor, fontSize: 11 }}
                          tickFormatter={(v) => (balancesHidden ? '••' : `$${v}k`)}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          domain={[35, 70]}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: tickColor, fontSize: 11 }}
                          tickFormatter={(v) => `${v}%`}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: any, name: any) =>
                            name === 'marginPct'
                              ? [`${Number(value).toFixed(1)}%`, 'Net Margin']
                              : [balancesHidden ? '••••••' : `$${Number(value).toLocaleString()}k`, name === 'revenue' ? 'Revenue' : 'Expense']
                          }
                        />
                        <Bar yAxisId="left" dataKey="revenue" fill={isDark ? '#3B82F6' : '#0B57D0'} radius={[5, 5, 0, 0]} maxBarSize={38} />
                        <Bar yAxisId="left" dataKey="expense" fill={isDark ? '#475569' : '#CBD5E1'} radius={[5, 5, 0, 0]} maxBarSize={38} />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="marginPct"
                          stroke={isDark ? '#34D399' : '#047857'}
                          strokeWidth={2.3}
                          dot={{ r: 3.5, fill: isDark ? '#34D399' : '#047857', strokeWidth: 0 }}
                        />
                      </ComposedChart>
                    ) : pnlMode === 'cumulative' ? (
                      <AreaChart data={pnlChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="cumRevFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isDark ? '#3B82F6' : '#0B57D0'} stopOpacity={0.22} />
                            <stop offset="95%" stopColor={isDark ? '#3B82F6' : '#0B57D0'} stopOpacity={0.01} />
                          </linearGradient>
                          <linearGradient id="cumNetFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isDark ? '#34D399' : '#047857'} stopOpacity={0.22} />
                            <stop offset="95%" stopColor={isDark ? '#34D399' : '#047857'} stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="period" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => (balancesHidden ? '••' : `$${v}k`)} />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: any, name: any) => [
                            balancesHidden ? '••••••' : `$${Number(value).toLocaleString()}k`,
                            name === 'cumRevenue' ? 'Cumulative Revenue' : name === 'cumNet' ? 'Cumulative Net Profit' : 'Cumulative Expense',
                          ]}
                        />
                        <Area type="monotone" dataKey="cumRevenue" stroke={isDark ? '#3B82F6' : '#0B57D0'} strokeWidth={2.2} fill="url(#cumRevFill)" />
                        <Area type="monotone" dataKey="cumNet" stroke={isDark ? '#34D399' : '#047857'} strokeWidth={2.2} fill="url(#cumNetFill)" />
                      </AreaChart>
                    ) : (
                      <AreaChart data={pnlChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="marginTrendFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isDark ? '#34D399' : '#047857'} stopOpacity={0.24} />
                            <stop offset="95%" stopColor={isDark ? '#34D399' : '#047857'} stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="period" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                        <YAxis domain={[40, 65]} axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                        <ReferenceLine y={45} stroke={isDark ? '#FBBF24' : '#B45309'} strokeDasharray="4 4" />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: any) => [`${Number(value).toFixed(1)}%`, 'Operating Margin']}
                        />
                        <Area type="monotone" dataKey="marginPct" stroke={isDark ? '#34D399' : '#047857'} strokeWidth={2.4} fill="url(#marginTrendFill)" />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Asset Mix Donut with Live Center Callout */}
              <section className="xl:col-span-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--color-orbi-border)]">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      Asset &amp; Safeguarding Mix
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Hover a row or slice to inspect GL balance
                    </p>
                  </div>
                </div>

                <div className="relative h-[220px] w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={evalData.allocation}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={66}
                        outerRadius={92}
                        paddingAngle={2}
                        stroke="none"
                        onMouseEnter={(_, idx) => setActiveSlice(evalData.allocation[idx]?.name || null)}
                        onMouseLeave={() => setActiveSlice(null)}
                      >
                        {evalData.allocation.map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={entry.color}
                            opacity={activeSlice && activeSlice !== entry.name ? 0.35 : 1}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: any) => [maskMoney(formatMoney(Number(v), 'USD')), 'Balance']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[120px]">
                      {activeAllocation ? activeAllocation.name : 'Total Assets'}
                    </span>
                    <span className="text-base font-semibold font-numeric text-[var(--color-orbi-text)] mt-0.5">
                      {maskMoney(formatMoney(activeAllocation ? activeAllocation.value : evalData.assets, 'USD', true))}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[var(--color-orbi-border)] flex-1">
                  {evalData.allocation.map((item) => {
                    const pct = evalData.assets > 0 ? (item.value / evalData.assets) * 100 : 0;
                    const highlighted = activeSlice === item.name;
                    return (
                      <div
                        key={item.name}
                        onMouseEnter={() => setActiveSlice(item.name)}
                        onMouseLeave={() => setActiveSlice(null)}
                        className={clsx(
                          'flex items-center justify-between gap-3 py-2.5 px-1.5 -mx-1.5 rounded-lg text-xs transition-colors cursor-default',
                          highlighted && 'bg-[var(--color-orbi-surface-hover)]'
                        )}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                          <span className="text-[var(--color-orbi-text)] font-medium truncate">{item.name}</span>
                          <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] hidden sm:inline">
                            {item.glCode}
                          </span>
                        </span>
                        <span className="flex items-center gap-2.5 font-numeric shrink-0">
                          <span className="text-[var(--color-orbi-text-muted)]">{pct.toFixed(1)}%</span>
                          <span className="font-medium text-[var(--color-orbi-text)] w-16 text-right">
                            {maskMoney(formatMoney(item.value, 'USD', true))}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Balance Sheet Capital Stack Bar */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Claims &amp; Capital Structure
                  </h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Customer liabilities, institutional equity, and retained earnings backing total assets
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigatePortal('accounting', { tab: 'statements' })}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Open Financial Statements <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {(() => {
                const total = Math.max(1, evalData.liabilities + evalData.equity + Math.max(0, evalData.netIncome));
                const liabPct = (evalData.liabilities / total) * 100;
                const eqPct = (evalData.equity / total) * 100;
                const niPct = (Math.max(0, evalData.netIncome) / total) * 100;
                return (
                  <div className="space-y-3">
                    <div className="h-3 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px]">
                      <div style={{ width: `${liabPct}%` }} className="h-full bg-slate-400/80 dark:bg-slate-600" />
                      <div style={{ width: `${eqPct}%` }} className="h-full bg-[var(--color-orbi-accent)]" />
                      <div style={{ width: `${niPct}%` }} className="h-full bg-[var(--color-orbi-success)]" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Total Liabilities</span>
                        <span className="font-numeric font-medium text-[var(--color-orbi-text)]">
                          {maskMoney(formatMoney(evalData.liabilities, 'USD', true))} ({liabPct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Institutional Equity</span>
                        <span className="font-numeric font-medium text-[var(--color-orbi-accent)]">
                          {maskMoney(formatMoney(evalData.equity, 'USD', true))} ({eqPct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Current Net Income</span>
                        <span className="font-numeric font-medium text-[var(--color-orbi-success)]">
                          {maskMoney(formatMoney(evalData.netIncome, 'USD', true))} ({niPct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </section>
          </motion.div>
        )}

        {tab === 'unit-economics' && (
          <motion.div
            key="tab-unit"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-5"
          >
            {/* Rail Economics Chart with Metric Switch */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Payment Rail Economics
                  </h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{railInfo.caption}</p>
                </div>
                <SegmentedTabs
                  layoutId="railMetricTabs"
                  value={railMetric}
                  onChange={setRailMetric}
                  tabs={[
                    { value: 'costBps', label: 'Cost (bps)' },
                    { value: 'successRate', label: 'Success %' },
                    { value: 'volumeM', label: 'Volume ($M)' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
                <div className="xl:col-span-6 h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={RAIL_EFFICIENCY} layout="vertical" margin={{ top: 4, right: 20, left: 12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis
                        type="number"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: tickColor, fontSize: 11 }}
                        domain={railMetric === 'successRate' ? [95, 100] : [0, 'auto']}
                        tickFormatter={(v) =>
                          railMetric === 'volumeM' ? (balancesHidden ? '••' : `$${v}M`) : `${v}${railInfo.unit === '%' ? '%' : ''}`
                        }
                      />
                      <YAxis type="category" dataKey="rail" width={92} axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: any) => [
                          railMetric === 'volumeM'
                            ? balancesHidden
                              ? '••••••'
                              : `$${value}M`
                            : `${value} ${railInfo.unit}`,
                          railInfo.label,
                        ]}
                      />
                      <Bar
                        dataKey={railMetric}
                        fill={isDark ? railInfo.colorDark : railInfo.colorLight}
                        radius={[0, 5, 5, 0]}
                        barSize={20}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="xl:col-span-6 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                        <th className="py-2.5 pr-4">Rail</th>
                        <th className="py-2.5 px-3 text-right">Volume</th>
                        <th className="py-2.5 px-3 text-right">Success</th>
                        <th className="py-2.5 px-3 text-right">Cost</th>
                        <th className="py-2.5 pl-3 text-right">Net Yield</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                      {RAIL_EFFICIENCY.map((row) => (
                        <tr key={row.rail} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                          <td className="py-3 pr-4 font-medium text-[var(--color-orbi-text)] whitespace-nowrap">{row.rail}</td>
                          <td className="py-3 px-3 text-right font-numeric text-[var(--color-orbi-text)]">
                            {maskMoney(`$${row.volumeM.toFixed(1)}M`)}
                          </td>
                          <td className="py-3 px-3 text-right font-numeric text-[var(--color-orbi-success)]">
                            {row.successRate.toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right font-numeric text-[var(--color-orbi-text-secondary)]">
                            {row.costBps} bps
                          </td>
                          <td className="py-3 pl-3 text-right font-numeric font-medium text-[var(--color-orbi-accent)]">
                            {row.netYieldBps} bps
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Clean Institutional Revenue Attribution Table (No nested cards!) */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Revenue Attribution by Source
                  </h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    {maskMoney(formatMoney(evalData.trackedRevenueTotal, 'USD'))} attributed across {evalData.revenueBySource.length} streams · Direct cost {maskMoney(formatMoney(evalData.trackedCostTotal, 'USD', true))}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigatePortal('platform-wealth')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Open Platform Wealth <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/60">
                      <th className="py-2.5 px-5">Income Stream</th>
                      <th className="py-2.5 px-4 text-right">Volume</th>
                      <th className="py-2.5 px-4 text-right">Gross Revenue</th>
                      <th className="py-2.5 px-4 text-right">Direct Cost</th>
                      <th className="py-2.5 px-4 text-right">Take Rate</th>
                      <th className="py-2.5 px-4 min-w-[160px]">Share</th>
                      <th className="py-2.5 px-5 text-right">Net Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {evalData.revenueBySource.map((item) => (
                      <tr key={item.source} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                            <div>
                              <div className="text-xs font-medium text-[var(--color-orbi-text)]">{item.label}</div>
                              <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                                GL {item.glCode} · {item.count} postings
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {maskMoney(formatMoney(item.volume, 'USD', true))}
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                          {maskMoney(formatMoney(item.revenue, 'USD', true))}
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {maskMoney(formatMoney(item.directCost, 'USD', true))}
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {item.takeRateBps.toFixed(0)} bps
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex-1 h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${Math.max(4, item.sharePct)}%`, backgroundColor: item.color }}
                              />
                            </div>
                            <span className="font-numeric text-[11px] text-[var(--color-orbi-text-muted)] w-10 text-right">
                              {item.sharePct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-5 text-right font-numeric text-xs font-medium text-[var(--color-orbi-success)] whitespace-nowrap">
                          {item.marginPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {tab === 'stress' && (
          <motion.div
            key="tab-stress"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-5"
          >
            {/* Scenario Control Bar */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Multi-Factor Stress Scenario
                  </h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Combine parallel FX depreciation with sudden liability redemptions against live GL balances
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {STRESS_PRESETS.map((preset) => {
                    const active = fxShockPct === preset.fx && outflowShockPct === preset.outflow;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setFxShockPct(preset.fx);
                          setOutflowShockPct(preset.outflow);
                        }}
                        className={clsx(
                          'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap',
                          active
                            ? 'bg-[var(--color-orbi-accent-glow)] border-[var(--color-orbi-accent)]/40 text-[var(--color-orbi-accent)]'
                            : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setFxShockPct(0);
                      setOutflowShockPct(0);
                    }}
                    title="Reset scenario"
                    className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[var(--color-orbi-border)]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--color-orbi-text)]">FX Parallel Shock</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      {fxShockPct > 0 ? `+${fxShockPct}%` : `${fxShockPct}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={1}
                    value={fxShockPct}
                    onChange={(e) => setFxShockPct(Number(e.target.value))}
                    aria-label="FX shock percentage"
                    className="w-full accent-[var(--color-orbi-accent)] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                    <span>-15% favorable</span>
                    <span>P&amp;L impact: {maskMoney(`${evalData.totalShockImpact >= 0 ? '+' : ''}${formatMoney(evalData.totalShockImpact, 'USD', true)}`)}</span>
                    <span>+15% adverse</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--color-orbi-text)]">Sudden Liability Outflow</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      -{outflowShockPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={outflowShockPct}
                    onChange={(e) => setOutflowShockPct(Number(e.target.value))}
                    aria-label="Liability outflow shock percentage"
                    className="w-full accent-[var(--color-orbi-accent)] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                    <span>0%</span>
                    <span>Simulated draw: {maskMoney(formatMoney(evalData.simulatedOutflow, 'USD', true))}</span>
                    <span>-40% severe</span>
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      FX Corridor Exposure vs. Stressed Load
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Baseline open exposure compared against shocked notional (USD thousands)
                    </p>
                  </div>
                </div>
                <div className="flex-1 min-h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={evalData.fxStress} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="pair" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => (balancesHidden ? '••' : `$${v}k`)} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: any, name: any) => [
                          balancesHidden ? '••••••' : `$${Number(v).toLocaleString()}k`,
                          name === 'baseline' ? 'Baseline' : 'Stressed',
                        ]}
                      />
                      <Bar dataKey="baseline" fill={isDark ? '#475569' : '#CBD5E1'} radius={[5, 5, 0, 0]} maxBarSize={26} />
                      <Bar
                        dataKey="stressed"
                        fill={fxShockPct > 0 ? (isDark ? '#F87171' : '#DC2626') : (isDark ? '#34D399' : '#047857')}
                        radius={[5, 5, 0, 0]}
                        maxBarSize={26}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-col overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      Post-Stress Impact Summary
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Baseline versus shocked resilience metrics
                    </p>
                  </div>
                  {canOpenControls && (
                    <button
                      type="button"
                      onClick={() => navigatePortal('financial-controls', { tab: 'reserves' })}
                      className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0"
                    >
                      Floor policies
                    </button>
                  )}
                </div>
                <div className="divide-y divide-[var(--color-orbi-border)] flex-1">
                  {[
                    {
                      label: 'Safeguarding Coverage',
                      base: `${evalData.safeguardingCoverage.toFixed(1)}%`,
                      stressed: `${evalData.postStressSafeguarding.toFixed(1)}%`,
                      ok: evalData.postStressSafeguarding >= 101,
                      warn: evalData.postStressSafeguarding >= 105,
                    },
                    {
                      label: 'Liquidity Coverage (LCR)',
                      base: `${evalData.lcr.toFixed(1)}%`,
                      stressed: `${evalData.postStressLcr.toFixed(1)}%`,
                      ok: evalData.postStressLcr >= 85,
                      warn: evalData.postStressLcr >= 100,
                    },
                    {
                      label: 'Unencumbered Liquid Cash',
                      base: maskMoney(formatMoney(evalData.cashAssets, 'USD', true)),
                      stressed: maskMoney(formatMoney(evalData.postStressCash, 'USD', true)),
                      ok: evalData.postStressCash >= 2_500_000,
                      warn: evalData.postStressCash >= 5_000_000,
                    },
                    {
                      label: 'Platform Own Equity',
                      base: maskMoney(formatMoney(evalData.platformOwnWealth, 'USD', true)),
                      stressed: maskMoney(formatMoney(evalData.postStressEquity, 'USD', true)),
                      ok: evalData.postStressEquity >= 2_000_000,
                      warn: evalData.postStressEquity >= 4_000_000,
                    },
                  ].map((row) => (
                    <div key={row.label} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--color-orbi-text)]">{row.label}</div>
                        <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)] mt-0.5">
                          Base {row.base}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={clsx(
                            'text-sm font-numeric font-semibold',
                            !row.ok
                              ? 'text-[var(--color-orbi-danger)]'
                              : !row.warn
                              ? 'text-[var(--color-orbi-warning)]'
                              : 'text-[var(--color-orbi-success)]'
                          )}
                        >
                          {row.stressed}
                        </div>
                        <EvalToneLabel status={!row.ok ? 'CRITICAL' : !row.warn ? 'WATCH' : 'OPTIMAL'} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </motion.div>
        )}

        {tab === 'ratios' && (
          <motion.section
            key="tab-ratios"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                  Financial Health Evaluation Matrix
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Computed live from double-entry General Ledger balances &amp; transaction settlement register
                </p>
              </div>
              <SegmentedTabs
                layoutId="ratioFilterTabs"
                value={ratioFilter}
                onChange={setRatioFilter}
                tabs={[
                  { value: 'ALL', label: 'All', count: evalData.ratios.length },
                  { value: 'OPTIMAL', label: 'Optimal', count: ratioCounts.optimal },
                  { value: 'WATCH', label: 'Watch', count: ratioCounts.watch },
                  { value: 'CRITICAL', label: 'Critical', count: ratioCounts.critical },
                ]}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/60">
                    <th className="py-2.5 px-5">Evaluation Metric</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Current</th>
                    <th className="py-2.5 px-4 text-right">Benchmark</th>
                    <th className="py-2.5 px-4 text-right">Headroom</th>
                    <th className="py-2.5 px-4">Basis</th>
                    <th className="py-2.5 px-5 text-right">Assessment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                  {filteredRatios.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-5 text-center text-xs text-[var(--color-orbi-text-muted)]">
                        No ratios currently match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRatios.map((row) => (
                      <tr key={row.metric} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5 font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                          {row.metric}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {row.category}
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                          {row.actual}
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {row.target}
                        </td>
                        <td
                          className={clsx(
                            'py-3.5 px-4 text-right font-numeric text-xs whitespace-nowrap',
                            row.headroom.startsWith('-')
                              ? 'text-[var(--color-orbi-danger)] font-medium'
                              : 'text-[var(--color-orbi-success)]'
                          )}
                        >
                          {row.headroom.startsWith('-') ? row.headroom : `+${row.headroom}`}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-muted)] max-w-[300px] truncate">
                          {row.note}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <EvalToneLabel status={row.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

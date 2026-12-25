import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  Building2,
  Calculator,
  CheckCircle2,
  Handshake,
  Landmark,
  Layers,
  Plus,
  ReceiptText,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  UserRoundSearch,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  PassThroughCategory,
  PassThroughObligation,
  PlatformRevenueEntry,
  PlatformRevenueSource,
  TaxSubType,
  ViewState,
} from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { useActionModal } from './ui/ActionModal';
import {
  DateRangeFilter,
  EMPTY_DATE_RANGE,
  matchesDateRange,
  type DateRangeValue,
} from './ui/DateRangeFilter';
import { AnimatedNumber, ORBI_EASE, ORBI_SPRING, StaggerGroup, StaggerItem } from './ui/Motion';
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

type WealthTab = 'flow' | 'revenue' | 'taxes' | 'partners' | 'balances' | 'model';
type PartnerFilter = 'ALL' | 'PARTNER_COMMISSION' | 'NETWORK_SCHEME_FEE' | 'STATUTORY_LEVY';
type SimProductKey = 'MERCHANT_CARD' | 'FX_CONVERSION' | 'MOBILE_CASH_OUT' | 'WEALTH_YIELD' | 'INSTANT_TRANSFER';

const SOURCE_META: Record<
  PlatformRevenueSource,
  {
    label: string;
    shortLabel: string;
    glCode: '4010' | '4020' | '4030';
    description: string;
    colorLight: string;
    colorDark: string;
    targetView: ViewState;
  }
> = {
  MERCHANT_ACQUIRING: {
    label: 'Merchant Acquiring & Clearing',
    shortLabel: 'Merchants',
    glCode: '4010',
    description: 'Card, checkout, and batch settlement margins deducted from merchant payouts',
    colorLight: '#0B57D0',
    colorDark: '#3B82F6',
    targetView: 'merchants',
  },
  FX_SPREAD: {
    label: 'FX Spread & Conversion Margin',
    shortLabel: 'FX Spread',
    glCode: '4020',
    description: 'Bid/ask spread realized across cross-currency corridors and treasury rebalances',
    colorLight: '#047857',
    colorDark: '#34D399',
    targetView: 'fx-desk',
  },
  WEALTH_MGMT_FEE: {
    label: 'Wealth & Vault Management Fee',
    shortLabel: 'Wealth Fees',
    glCode: '4030',
    description: 'Spread retained between underlying yield instruments and customer vault APY',
    colorLight: '#4F46E5',
    colorDark: '#818CF8',
    targetView: 'wealth',
  },
  TRANSFER_FEES: {
    label: 'Payment Rail & Transfer Fees',
    shortLabel: 'Transfer Fees',
    glCode: '4010',
    description: 'Per-transfer clearing fees on FedNow, SEPA Instant, TIPS, and M-Pesa payouts',
    colorLight: '#0284C7',
    colorDark: '#38BDF8',
    targetView: 'transactions',
  },
  AGENT_SPREAD: {
    label: 'Agent Network Net Spread',
    shortLabel: 'Agent Spread',
    glCode: '4010',
    description: 'Net platform share retained after paying cash-in/out agent commissions',
    colorLight: '#B45309',
    colorDark: '#FBBF24',
    targetView: 'agents',
  },
  ESCROW_FEES: {
    label: 'Escrow & Safeguarding Service Fees',
    shortLabel: 'Escrow Fees',
    glCode: '4030',
    description: 'Ring-fencing, milestone verification, and arbitration fees on escrow contracts',
    colorLight: '#475569',
    colorDark: '#94A3B8',
    targetView: 'escrow',
  },
};

const SOURCE_ORDER: PlatformRevenueSource[] = [
  'MERCHANT_ACQUIRING',
  'FX_SPREAD',
  'WEALTH_MGMT_FEE',
  'TRANSFER_FEES',
  'AGENT_SPREAD',
  'ESCROW_FEES',
];

const SIM_PRODUCTS: Record<
  SimProductKey,
  {
    label: string;
    defaultAmount: number;
    feeBps: number;
    govTaxPctOfFee: number;
    taxLabel: string;
    partnerPctOfFee: number;
    partnerLabel: string;
    levyPctOfFee: number;
    levyLabel: string;
    opexPctOfFee: number;
  }
> = {
  MERCHANT_CARD: {
    label: 'Merchant Card Checkout',
    defaultAmount: 10000,
    feeBps: 240,
    govTaxPctOfFee: 18,
    taxLabel: 'VAT (18% of fee)',
    partnerPctOfFee: 38,
    partnerLabel: 'Card scheme & acquirer',
    levyPctOfFee: 4,
    levyLabel: 'Statutory pool levy',
    opexPctOfFee: 11,
  },
  FX_CONVERSION: {
    label: 'Cross-Border FX Transfer',
    defaultAmount: 25000,
    feeBps: 145,
    govTaxPctOfFee: 12,
    taxLabel: 'Excise / WHT on spread',
    partnerPctOfFee: 24,
    partnerLabel: 'Corridor & sponsor bank',
    levyPctOfFee: 6,
    levyLabel: 'Central bank FX levy',
    opexPctOfFee: 12,
  },
  MOBILE_CASH_OUT: {
    label: 'Agent / Mobile Cash-Out',
    defaultAmount: 5000,
    feeBps: 190,
    govTaxPctOfFee: 15,
    taxLabel: 'Excise duty on fee',
    partnerPctOfFee: 46,
    partnerLabel: 'M-Pesa & super-agent',
    levyPctOfFee: 3,
    levyLabel: 'Regulatory e-levy',
    opexPctOfFee: 9,
  },
  WEALTH_YIELD: {
    label: 'Wealth Vault Yield Payout',
    defaultAmount: 50000,
    feeBps: 110,
    govTaxPctOfFee: 20,
    taxLabel: 'Withholding tax (20%)',
    partnerPctOfFee: 14,
    partnerLabel: 'Custodian & API partner',
    levyPctOfFee: 5,
    levyLabel: 'Deposit insurance levy',
    opexPctOfFee: 8,
  },
  INSTANT_TRANSFER: {
    label: 'Instant Bank / Wallet Rail',
    defaultAmount: 8000,
    feeBps: 85,
    govTaxPctOfFee: 14,
    taxLabel: 'Digital service / VAT',
    partnerPctOfFee: 22,
    partnerLabel: 'Rail clearing partner',
    levyPctOfFee: 4,
    levyLabel: 'Safeguarding levy',
    opexPctOfFee: 15,
  },
};

const SUBTYPE_LABELS: Record<TaxSubType, string> = {
  VAT_GST: 'VAT / GST',
  WITHHOLDING_TAX: 'Withholding Tax',
  EXCISE_STAMP_DUTY: 'Excise & Stamp Duty',
  E_LEVY_DST: 'Digital / E-Levy',
  AFFILIATE_SHARE: 'Affiliate Share',
  TELCO_RAIL_SHARE: 'Telco Rail Share',
  CARD_SCHEME_SHARE: 'Card Scheme Share',
  SUPER_AGENT_COMMISSION: 'Super-Agent Split',
  SPONSOR_BANK_SHARE: 'Sponsor Bank Share',
  DEPOSIT_INSURANCE: 'Deposit Insurance',
  CENTRAL_BANK_LEVY: 'Central Bank Levy',
};

function daysUntil(dateIso: string): number {
  const diff = new Date(dateIso).getTime() - Date.now();
  return Math.ceil(diff / 86_400_000);
}

export function PlatformWealthView({
  onNavigate,
}: {
  onNavigate?: (view: ViewState, params?: Record<string, any>) => void;
}) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<WealthTab>('flow');
  const [dateRange, setDateRange] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [sourceFilter, setSourceFilter] = useState<'ALL' | PlatformRevenueSource>('ALL');
  const [partnerFilter, setPartnerFilter] = useState<PartnerFilter>('ALL');
  const [search, setSearch] = useState('');
  const [taxSearch, setTaxSearch] = useState('');
  const [partnerSearch, setPartnerSearch] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedObligationId, setSelectedObligationId] = useState<string | null>(null);

  // Interactive Transaction Split Simulator state
  const [simProduct, setSimProduct] = useState<SimProductKey>('MERCHANT_CARD');
  const [simAmount, setSimAmount] = useState<number>(10000);

  const actor = session?.user?.name || 'Finance Desk';
  const role = session?.role || 'SUPER_ADMIN';
  const canPost = hasPermission('ledger.write') || hasPermission('admin.approve');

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

  const navigate = (view: ViewState, params?: Record<string, any>) => {
    if (onNavigate) {
      onNavigate(view, params);
    } else {
      window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view, params } }));
    }
  };

  // Authoritative GL Balance Sheet + Pass-Through Tax/Partner/Levy Separation
  const balanceSheet = useMemo(() => {
    const assetAccounts = store.glAccounts.filter((a) => a.accountClass === 'ASSET');
    const liabilityAccounts = store.glAccounts.filter((a) => a.accountClass === 'LIABILITY');
    const equityAccounts = store.glAccounts.filter((a) => a.accountClass === 'EQUITY');
    const revenueAccounts = store.glAccounts.filter((a) => a.accountClass === 'REVENUE');
    const expenseAccounts = store.glAccounts.filter((a) => a.accountClass === 'EXPENSE');

    const totalAssets = assetAccounts.reduce((s, a) => s + a.balance, 0);
    const totalLiabilities = liabilityAccounts.reduce((s, a) => s + a.balance, 0);

    const customerPartnerLiabilities = liabilityAccounts
      .filter((a) => ['2010', '2020', '2030', '2040'].includes(a.code))
      .reduce((s, a) => s + a.balance, 0);
    const govTaxPayable = store.glAccounts.find((a) => a.code === '2050')?.balance || 0;
    const thirdPartyPayable = store.glAccounts.find((a) => a.code === '2060')?.balance || 0;
    const statutoryLevyPayable = store.glAccounts.find((a) => a.code === '2070')?.balance || 0;
    const totalPassThroughPayable = govTaxPayable + thirdPartyPayable + statutoryLevyPayable;
    const ringFencedPoolAsset = store.glAccounts.find((a) => a.code === '1050')?.balance || 0;

    const paidInEquity = equityAccounts.reduce((s, a) => s + a.balance, 0);
    const totalRevenue = revenueAccounts.reduce((s, a) => s + a.balance, 0);
    const totalExpenses = expenseAccounts.reduce((s, a) => s + a.balance, 0);
    const netEarnings = totalRevenue - totalExpenses;
    const platformOwnWealth = paidInEquity + netEarnings;
    const balanceDelta = totalAssets - (totalLiabilities + platformOwnWealth);
    const isBalanced = Math.abs(balanceDelta) < 0.01;
    const totalDebit = store.glAccounts.reduce((s, a) => s + a.debitTotal, 0);
    const totalCredit = store.glAccounts.reduce((s, a) => s + a.creditTotal, 0);
    const trialBalanced = Math.abs(totalDebit - totalCredit) < 0.01;
    const netMarginPct = totalRevenue > 0 ? (netEarnings / totalRevenue) * 100 : 0;

    return {
      assetAccounts,
      liabilityAccounts,
      equityAccounts,
      revenueAccounts,
      expenseAccounts,
      totalAssets,
      totalLiabilities,
      customerPartnerLiabilities,
      govTaxPayable,
      thirdPartyPayable,
      statutoryLevyPayable,
      totalPassThroughPayable,
      ringFencedPoolAsset,
      paidInEquity,
      totalRevenue,
      totalExpenses,
      netEarnings,
      platformOwnWealth,
      balanceDelta,
      isBalanced,
      totalDebit,
      totalCredit,
      trialBalanced,
      netMarginPct,
    };
  }, [store.glAccounts]);

  // Sub-ledger aggregations for Taxes, 3rd-Party Commissions, and Statutory Levies
  const obligationsSummary = useMemo(() => {
    const items = store.passThroughObligations || [];
    const govTaxes = items.filter((o) => o.category === 'GOVERNMENT_TAX');
    const partnerItems = items.filter((o) => o.category !== 'GOVERNMENT_TAX');
    const schemeItems = items.filter((o) => o.category === 'NETWORK_SCHEME_FEE');
    const commItems = items.filter((o) => o.category === 'PARTNER_COMMISSION');
    const levyItems = items.filter((o) => o.category === 'STATUTORY_LEVY');

    const sum = (arr: PassThroughObligation[], key: 'collectedUsd' | 'remittedUsd' | 'payableUsd') =>
      arr.reduce((s, r) => s + r[key], 0);

    return {
      all: items,
      govTaxes,
      partnerItems,
      schemeItems,
      commItems,
      levyItems,
      govCollected: sum(govTaxes, 'collectedUsd'),
      govRemitted: sum(govTaxes, 'remittedUsd'),
      govPayable: sum(govTaxes, 'payableUsd'),
      partnerCollected: sum(commItems, 'collectedUsd') + sum(schemeItems, 'collectedUsd'),
      partnerRemitted: sum(commItems, 'remittedUsd') + sum(schemeItems, 'remittedUsd'),
      partnerPayable: sum(commItems, 'payableUsd') + sum(schemeItems, 'payableUsd'),
      levyCollected: sum(levyItems, 'collectedUsd'),
      levyRemitted: sum(levyItems, 'remittedUsd'),
      levyPayable: sum(levyItems, 'payableUsd'),
      totalCollectedPassThrough: sum(items, 'collectedUsd'),
      totalRemittedPassThrough: sum(items, 'remittedUsd'),
      totalPayablePassThrough: sum(items, 'payableUsd'),
      dueSoonCount: items.filter((i) => i.payableUsd > 0 && daysUntil(i.dueDate) <= 10).length,
    };
  }, [store.passThroughObligations]);

  // Filtered income attribution entries
  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.platformRevenueEntries
      .filter((entry) => {
        if (sourceFilter !== 'ALL' && entry.source !== sourceFilter) return false;
        if (!matchesDateRange(entry.recordedAt, dateRange)) return false;
        if (!q) return true;
        return (
          entry.id.toLowerCase().includes(q) ||
          entry.title.toLowerCase().includes(q) ||
          entry.actorName.toLowerCase().includes(q) ||
          entry.sourceRefId.toLowerCase().includes(q) ||
          entry.ruleOrContractId.toLowerCase().includes(q) ||
          entry.glAccountCode.includes(q)
        );
      })
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  }, [store.platformRevenueEntries, sourceFilter, dateRange, search]);

  const filteredTaxes = useMemo(() => {
    const q = taxSearch.trim().toLowerCase();
    return obligationsSummary.govTaxes
      .filter((t) => {
        if (!q) return true;
        return (
          t.counterpartyName.toLowerCase().includes(q) ||
          t.jurisdictionOrRail.toLowerCase().includes(q) ||
          t.referenceCode.toLowerCase().includes(q) ||
          SUBTYPE_LABELS[t.subType].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [obligationsSummary.govTaxes, taxSearch]);

  const filteredPartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    return obligationsSummary.partnerItems
      .filter((p) => {
        if (partnerFilter !== 'ALL' && p.category !== partnerFilter) return false;
        if (!q) return true;
        return (
          p.counterpartyName.toLowerCase().includes(q) ||
          p.jurisdictionOrRail.toLowerCase().includes(q) ||
          p.referenceCode.toLowerCase().includes(q) ||
          SUBTYPE_LABELS[p.subType].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.payableUsd - a.payableUsd);
  }, [obligationsSummary.partnerItems, partnerFilter, partnerSearch]);

  const sourceSummary = useMemo(() => {
    const dateScoped = store.platformRevenueEntries.filter((e) => matchesDateRange(e.recordedAt, dateRange));
    const map = new Map<
      PlatformRevenueSource,
      { revenue: number; directCost: number; netMargin: number; volume: number; count: number }
    >();
    for (const s of SOURCE_ORDER) {
      map.set(s, { revenue: 0, directCost: 0, netMargin: 0, volume: 0, count: 0 });
    }
    for (const e of dateScoped) {
      const cur = map.get(e.source)!;
      cur.revenue += e.revenueUsd;
      cur.directCost += e.directCostUsd;
      cur.netMargin += e.netMarginUsd;
      cur.volume += e.grossVolumeUsd;
      cur.count += 1;
    }

    const totalAttributed = Array.from(map.values()).reduce((s, r) => s + r.revenue, 0);
    const totalAttributedNet = Array.from(map.values()).reduce((s, r) => s + r.netMargin, 0);

    const rows = SOURCE_ORDER.map((source) => {
      const stats = map.get(source)!;
      const meta = SOURCE_META[source];
      return {
        source,
        label: meta.label,
        shortLabel: meta.shortLabel,
        glCode: meta.glCode,
        description: meta.description,
        targetView: meta.targetView,
        color: isDark ? meta.colorDark : meta.colorLight,
        revenue: stats.revenue,
        directCost: stats.directCost,
        netMargin: stats.netMargin,
        volume: stats.volume,
        count: stats.count,
        sharePct: totalAttributed > 0 ? (stats.revenue / totalAttributed) * 100 : 0,
        takeRateBps: stats.volume > 0 ? (stats.revenue / stats.volume) * 10000 : 0,
      };
    }).sort((a, b) => b.revenue - a.revenue);

    return { rows, totalAttributed, totalAttributedNet, entryCount: dateScoped.length };
  }, [store.platformRevenueEntries, dateRange, isDark]);

  // Complete Gross-to-Net Waterfall across ORBI Revenue + Pass-Through Taxes, 3P Partners & Levies
  const grossPlatformCollection =
    balanceSheet.totalRevenue + obligationsSummary.totalCollectedPassThrough;

  const flowWaterfall = useMemo(
    () => [
      {
        label: 'Total Gross Collected',
        amount: grossPlatformCollection,
        type: 'total' as const,
        color: isDark ? '#3B82F6' : '#0B57D0',
        note: 'All fees, taxes, partner shares & levies collected across the platform',
      },
      {
        label: 'Government Taxes (GL 2050)',
        amount: -obligationsSummary.govCollected,
        type: 'deduct' as const,
        color: isDark ? '#F59E0B' : '#D97706',
        note: 'VAT, excise, WHT & DST owed directly to tax authorities (TRA, KRA, HMRC, IRS, EU)',
      },
      {
        label: '3rd-Party Commissions (GL 2060)',
        amount: -obligationsSummary.partnerCollected,
        type: 'deduct' as const,
        color: isDark ? '#A78BFA' : '#7C3AED',
        note: 'Card schemes, M-Pesa telco, Paysafe, sponsor banks, super-agents & affiliates',
      },
      {
        label: 'Statutory Levies (GL 2070)',
        amount: -obligationsSummary.levyCollected,
        type: 'deduct' as const,
        color: isDark ? '#2DD4BF' : '#0D9488',
        note: 'Deposit insurance protection & central bank FX stamp duties',
      },
      {
        label: 'ORBI Recognized Revenue (4xxx)',
        amount: balanceSheet.totalRevenue,
        type: 'subtotal' as const,
        color: isDark ? '#38BDF8' : '#0284C7',
        note: 'Revenue legally earned and owned by ORBI after ring-fencing pass-throughs',
      },
      {
        label: 'Operating Expenses (5xxx)',
        amount: -balanceSheet.totalExpenses,
        type: 'deduct' as const,
        color: isDark ? '#64748B' : '#94A3B8',
        note: 'Clearing rail costs, bank sponsorship & chargeback exception provisions',
      },
      {
        label: 'ORBI True Net Profit',
        amount: Math.max(0, balanceSheet.netEarnings),
        type: 'final' as const,
        color: isDark ? '#34D399' : '#047857',
        note: 'Real bottom-line wealth available to retain into Operational Reserves (GL 3020)',
      },
    ],
    [grossPlatformCollection, obligationsSummary, balanceSheet, isDark]
  );

  // Interactive Transaction Fee Split calculation
  const simBreakdown = useMemo(() => {
    const cfg = SIM_PRODUCTS[simProduct];
    const amt = Math.max(100, Number(simAmount) || 0);
    const grossCharge = (amt * cfg.feeBps) / 10000;
    const govTax = (grossCharge * cfg.govTaxPctOfFee) / 100;
    const partnerShare = (grossCharge * cfg.partnerPctOfFee) / 100;
    const levy = (grossCharge * cfg.levyPctOfFee) / 100;
    const opex = (grossCharge * cfg.opexPctOfFee) / 100;
    const orbiNet = Math.max(0, grossCharge - govTax - partnerShare - levy - opex);
    const customerReceives = amt - grossCharge;
    return { cfg, amt, grossCharge, govTax, partnerShare, levy, opex, orbiNet, customerReceives };
  }, [simProduct, simAmount]);

  const selectedEntry = useMemo(
    () => store.platformRevenueEntries.find((e) => e.id === selectedEntryId) || null,
    [store.platformRevenueEntries, selectedEntryId]
  );
  const selectedObligation = useMemo(
    () => (store.passThroughObligations || []).find((o) => o.id === selectedObligationId) || null,
    [store.passThroughObligations, selectedObligationId]
  );

  const filteredTotalRevenue = useMemo(
    () => filteredEntries.reduce((s, e) => s + e.revenueUsd, 0),
    [filteredEntries]
  );
  const filteredTotalMargin = useMemo(
    () => filteredEntries.reduce((s, e) => s + e.netMarginUsd, 0),
    [filteredEntries]
  );

  // Ownership segments for hero proportional bar
  const ownershipSegments = useMemo(() => {
    const total = Math.max(1, balanceSheet.totalAssets);
    return [
      {
        id: 'customers',
        label: 'Customer & Partner Funds',
        gl: '2010–2040',
        amount: balanceSheet.customerPartnerLiabilities,
        pct: (balanceSheet.customerPartnerLiabilities / total) * 100,
        color: isDark ? '#475569' : '#94A3B8',
        targetTab: 'balances' as WealthTab,
      },
      {
        id: 'taxes',
        label: 'Gov Taxes Payable',
        gl: '2050',
        amount: balanceSheet.govTaxPayable,
        pct: (balanceSheet.govTaxPayable / total) * 100,
        color: isDark ? '#F59E0B' : '#D97706',
        targetTab: 'taxes' as WealthTab,
      },
      {
        id: 'partners',
        label: '3rd-Party Commissions',
        gl: '2060',
        amount: balanceSheet.thirdPartyPayable,
        pct: (balanceSheet.thirdPartyPayable / total) * 100,
        color: isDark ? '#A78BFA' : '#7C3AED',
        targetTab: 'partners' as WealthTab,
      },
      {
        id: 'levies',
        label: 'Statutory Levies',
        gl: '2070',
        amount: balanceSheet.statutoryLevyPayable,
        pct: (balanceSheet.statutoryLevyPayable / total) * 100,
        color: isDark ? '#2DD4BF' : '#0D9488',
        targetTab: 'partners' as WealthTab,
      },
      {
        id: 'orbi',
        label: 'ORBI Own Wealth',
        gl: '3xxx + Profit',
        amount: balanceSheet.platformOwnWealth,
        pct: (balanceSheet.platformOwnWealth / total) * 100,
        color: isDark ? '#3B82F6' : '#0B57D0',
        targetTab: 'flow' as WealthTab,
      },
    ];
  }, [balanceSheet, isDark]);

  // Actions
  const handleRecordEntry = async () => {
    const res = await openForm({
      title: 'Record platform income or expense',
      description: 'Posts a balanced double-entry journal directly to the General Ledger and updates Platform Wealth live.',
      confirmLabel: 'Post Entry',
      fields: [
        {
          name: 'entryKind',
          label: 'Entry Type',
          type: 'select',
          defaultValue: 'INCOME',
          options: [
            { label: 'Platform Income (Revenue Recognition)', value: 'INCOME' },
            { label: 'Operating Expense (Cost Booking)', value: 'EXPENSE' },
          ],
          required: true,
        },
        {
          name: 'source',
          label: 'Revenue Source / Domain',
          type: 'select',
          defaultValue: 'MERCHANT_ACQUIRING',
          options: SOURCE_ORDER.map((s) => ({ label: SOURCE_META[s].label, value: s })),
          required: true,
        },
        {
          name: 'glAccountCode',
          label: 'Target GL Account',
          type: 'select',
          defaultValue: '4010',
          options: [
            { label: '4010 — Payment Rail & Transfer Fee Revenue', value: '4010' },
            { label: '4020 — FX Spread & Conversion Margin', value: '4020' },
            { label: '4030 — Escrow & Treasury Service Fees', value: '4030' },
            { label: '5010 — Clearing & Network Rail Expenses', value: '5010' },
            { label: '5020 — Partner Bank Sponsorship Fees', value: '5020' },
            { label: '5030 — Chargeback & Exception Provisions', value: '5030' },
          ],
          required: true,
        },
        { name: 'title', label: 'Description', placeholder: 'e.g. Q4 merchant settlement fee capture', required: true },
        { name: 'actorName', label: 'Counterparty / Source Actor', placeholder: 'e.g. Kestrel Digital Retail', required: true },
        { name: 'grossVolumeUsd', label: 'Underlying Gross Volume (USD)', type: 'number', defaultValue: '100000', required: true },
        { name: 'amountUsd', label: 'Income / Expense Amount (USD)', type: 'number', defaultValue: '1500', required: true },
        { name: 'directCostUsd', label: 'Direct Cost (USD, optional for income)', type: 'number', defaultValue: '0' },
        { name: 'referenceId', label: 'Source Reference ID', placeholder: 'e.g. STL-BATCH-0902', required: true },
        { name: 'note', label: 'Audit Note', type: 'textarea', placeholder: 'Settlement batch, FX desk deal ticket, or invoice reference…', required: true },
      ],
    });
    if (!res) return;
    const amountUsd = Number(res.amountUsd);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      toast('Invalid amount', 'error', 'Amount must be greater than zero.');
      return;
    }
    bankingActions.recordPlatformWealthEntry({
      entryKind: res.entryKind as 'INCOME' | 'EXPENSE',
      source: res.source as PlatformRevenueSource,
      glAccountCode: res.glAccountCode as '4010' | '4020' | '4030' | '5010' | '5020' | '5030',
      title: res.title,
      actorName: res.actorName,
      grossVolumeUsd: Number(res.grossVolumeUsd) || amountUsd,
      amountUsd,
      directCostUsd: Number(res.directCostUsd) || 0,
      referenceId: res.referenceId,
      note: res.note,
      actor,
      actorRole: role,
    });
    toast(
      res.entryKind === 'INCOME' ? 'Platform income recorded' : 'Operating expense posted',
      'success',
      `${formatMoney(amountUsd, 'USD')} posted to GL ${res.glAccountCode}.`
    );
  };

  const handleRecordPassThrough = async (defaultCategory: PassThroughCategory = 'GOVERNMENT_TAX') => {
    const res = await openForm({
      title: 'Record tax, partner commission, or statutory levy',
      description: 'Ring-fences pass-through cash in GL 1050 offset 1:1 by liability GL 2050, 2060, or 2070 so ORBI revenue is never inflated.',
      confirmLabel: 'Ring-Fence Accrual',
      fields: [
        {
          name: 'category',
          label: 'Pass-Through Bucket',
          type: 'select',
          defaultValue: defaultCategory,
          options: [
            { label: 'Government Tax & Duty (GL 2050)', value: 'GOVERNMENT_TAX' },
            { label: '3rd-Party Partner Commission (GL 2060)', value: 'PARTNER_COMMISSION' },
            { label: 'Card Scheme / Network Fee (GL 2060)', value: 'NETWORK_SCHEME_FEE' },
            { label: 'Statutory / Regulatory Levy (GL 2070)', value: 'STATUTORY_LEVY' },
          ],
          required: true,
        },
        {
          name: 'subType',
          label: 'Sub-Type',
          type: 'select',
          defaultValue: defaultCategory === 'GOVERNMENT_TAX' ? 'VAT_GST' : 'TELCO_RAIL_SHARE',
          options: (Object.keys(SUBTYPE_LABELS) as TaxSubType[]).map((k) => ({
            label: SUBTYPE_LABELS[k],
            value: k,
          })),
          required: true,
        },
        { name: 'counterpartyName', label: 'Authority / Connected Partner', placeholder: 'e.g. TRA — Tanzania Revenue Authority', required: true },
        { name: 'jurisdictionOrRail', label: 'Jurisdiction or Payment Rail', placeholder: 'e.g. TZ · Dar es Salaam', required: true },
        { name: 'rateLabel', label: 'Rate Label', defaultValue: '18.0% VAT', required: true },
        { name: 'taxBaseUsd', label: 'Taxable / Fee Base (USD)', type: 'number', defaultValue: '50000', required: true },
        { name: 'amountUsd', label: 'Collected Amount to Ring-Fence (USD)', type: 'number', defaultValue: '9000', required: true },
        { name: 'periodLabel', label: 'Filing / Settlement Period', defaultValue: 'Dec 2026', required: true },
        { name: 'dueDate', label: 'Remittance Due Date (YYYY-MM-DD)', defaultValue: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10), required: true },
        { name: 'referenceCode', label: 'Filing / Contract Reference', placeholder: 'e.g. TRA-VAT-2026-12B', required: true },
        { name: 'note', label: 'Audit Note', type: 'textarea', placeholder: 'Source settlement batch or tax rule reference…', required: true },
      ],
    });
    if (!res) return;
    const amt = Number(res.amountUsd);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast('Invalid amount', 'error', 'Collected amount must be positive.');
      return;
    }
    bankingActions.recordPassThroughCollection({
      category: res.category as PassThroughCategory,
      subType: res.subType as TaxSubType,
      counterpartyName: res.counterpartyName,
      jurisdictionOrRail: res.jurisdictionOrRail,
      rateLabel: res.rateLabel,
      taxBaseUsd: Number(res.taxBaseUsd) || amt,
      amountUsd: amt,
      periodLabel: res.periodLabel,
      dueDate: res.dueDate,
      referenceCode: res.referenceCode,
      linkedRevenueSource: res.category === 'GOVERNMENT_TAX' ? 'MERCHANT_ACQUIRING' : 'TRANSFER_FEES',
      note: res.note,
      actor,
      actorRole: role,
    });
    toast('Pass-through accrual ring-fenced', 'success', `${formatMoney(amt, 'USD')} held in GL 1050 for ${res.counterpartyName}.`);
  };

  const handleRemitObligation = async (item: PassThroughObligation) => {
    if (item.payableUsd <= 0.01) {
      toast('Already settled', 'info', `${item.counterpartyName} has no remaining balance payable.`);
      return;
    }
    const isTax = item.category === 'GOVERNMENT_TAX';
    const res = await openForm({
      title: isTax ? `Remit tax to ${item.counterpartyName}` : `Settle payout to ${item.counterpartyName}`,
      description: `Debits GL ${item.glAccountCode} and releases cash from ring-fenced pool GL 1050. Remaining payable: ${formatMoney(item.payableUsd, 'USD')}.`,
      confirmLabel: isTax ? 'Confirm Remittance' : 'Send Payout',
      fields: [
        { name: 'amountUsd', label: 'Remittance Amount (USD)', type: 'number', defaultValue: String(item.payableUsd), required: true },
        { name: 'paymentRef', label: 'Bank / Authority Receipt Ref', defaultValue: `${item.referenceCode}-PAY`, required: true },
        { name: 'note', label: 'Treasury Settlement Note', type: 'textarea', placeholder: 'e.g. Wire confirmation / filing e-receipt ID', required: true },
      ],
    });
    if (!res) return;
    const amt = Number(res.amountUsd);
    if (!Number.isFinite(amt) || amt <= 0 || amt > item.payableUsd + 0.01) {
      toast('Invalid remittance amount', 'error', 'Enter a positive amount up to the payable balance.');
      return;
    }
    bankingActions.remitPassThroughObligation(item.id, amt, res.paymentRef, res.note, actor, role);
    toast(
      isTax ? 'Tax remitted' : 'Partner payout settled',
      'success',
      `${formatMoney(amt, 'USD')} sent to ${item.counterpartyName} from GL 1050.`
    );
  };

  const handleSweepToReserves = async () => {
    const suggested = Math.min(50_000, Math.max(0, Math.floor(balanceSheet.netEarnings * 0.25)));
    if (balanceSheet.netEarnings <= 0) {
      toast('No undistributed earnings', 'warning', 'Net operating profit must be positive before sweeping to reserves.');
      return;
    }
    const res = await openForm({
      title: 'Retain profit into Operational Reserves (GL 3020)',
      description: `Transfers undistributed earnings from GL 4010 into Retained Operational Reserves (GL 3020). Total Assets remain unchanged. Available net profit: ${formatMoney(balanceSheet.netEarnings, 'USD')}.`,
      confirmLabel: 'Sweep to Reserves',
      fields: [
        { name: 'amount', label: 'Allocation Amount (USD)', type: 'number', defaultValue: String(suggested || 10000), required: true },
        { name: 'reason', label: 'Board / Treasury Memo', type: 'textarea', placeholder: 'e.g. Monthly 25% profit retention into operational capital reserve', required: true },
      ],
    });
    if (!res) return;
    const amt = Number(res.amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > balanceSheet.netEarnings) {
      toast('Invalid sweep amount', 'error', 'Enter a positive amount within current net earnings.');
      return;
    }
    bankingActions.sweepProfitToReserves(amt, res.reason, actor, role);
    toast('Earnings retained', 'success', `${formatMoney(amt, 'USD')} moved into GL 3020 Reserves.`);
  };

  const handleExportRevenueCsv = () => {
    downloadCsv(
      'orbi-platform-revenue-attribution.csv',
      ['Entry ID', 'Source Stream', 'GL Code', 'Title', 'Reference ID', 'Actor', 'Gross Volume USD', 'Rate (bps)', 'Revenue USD', 'Direct Cost USD', 'Net Margin USD', 'Status', 'Recorded At'],
      filteredEntries.map((e) => [
        e.id, SOURCE_META[e.source].label, e.glAccountCode, e.title, e.sourceRefId, e.actorName,
        e.grossVolumeUsd, e.rateBps, e.revenueUsd, e.directCostUsd, e.netMarginUsd, e.status, e.recordedAt,
      ])
    );
    toast('Revenue ledger exported', 'success', `${filteredEntries.length} attributed entries downloaded.`);
  };

  const handleExportObligationsCsv = (rows: PassThroughObligation[], filename: string) => {
    downloadCsv(
      filename,
      ['ID', 'Category', 'Sub-Type', 'GL Code', 'Counterparty', 'Jurisdiction/Rail', 'Rate', 'Collected USD', 'Remitted USD', 'Payable USD', 'Period', 'Due Date', 'Status', 'Reference'],
      rows.map((o) => [
        o.id, o.category, SUBTYPE_LABELS[o.subType], o.glAccountCode, o.counterpartyName, o.jurisdictionOrRail,
        o.rateLabel, o.collectedUsd, o.remittedUsd, o.payableUsd, o.periodLabel, o.dueDate, o.status, o.referenceCode,
      ])
    );
    toast('Schedule exported', 'success', `${rows.length} ring-fenced records downloaded.`);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Platform Wealth & Money Split"
        subtitle="See every dollar in motion — ORBI's own equity and net profit strictly separated from customer funds, government taxes, third-party partner commissions, and statutory levies."
        actions={
          <>
            {canPost && (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => handleRecordPassThrough(activeTab === 'partners' ? 'PARTNER_COMMISSION' : 'GOVERNMENT_TAX')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  Book Tax / Partner
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={handleSweepToReserves}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retain Profit
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={handleRecordEntry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Income
                </motion.button>
              </>
            )}
          </>
        }
      />

      {/* Executive KPI Row */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="ORBI Own Wealth"
            value={<AnimatedNumber value={balanceSheet.platformOwnWealth} format={(v) => formatMoney(v, 'USD')} />}
            meta={`Capital ${formatMoney(balanceSheet.paidInEquity, 'USD', true)} + Profit ${formatMoney(balanceSheet.netEarnings, 'USD', true)}`}
            tone="accent"
            onClick={() => setActiveTab('flow')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Gov Taxes Payable (GL 2050)"
            value={<AnimatedNumber value={balanceSheet.govTaxPayable} format={(v) => formatMoney(v, 'USD')} />}
            meta={`${obligationsSummary.govTaxes.length} tax authorities · ${formatMoney(obligationsSummary.govRemitted, 'USD', true)} remitted`}
            tone="warning"
            onClick={() => setActiveTab('taxes')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="3rd-Party Commissions (GL 2060)"
            value={<AnimatedNumber value={balanceSheet.thirdPartyPayable} format={(v) => formatMoney(v, 'USD')} />}
            meta={`+ ${formatMoney(balanceSheet.statutoryLevyPayable, 'USD', true)} statutory levies (GL 2070)`}
            onClick={() => setActiveTab('partners')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Ring-Fenced Pool (GL 1050)"
            value={<AnimatedNumber value={balanceSheet.ringFencedPoolAsset} format={(v) => formatMoney(v, 'USD')} />}
            meta={
              Math.abs(balanceSheet.ringFencedPoolAsset - balanceSheet.totalPassThroughPayable) < 0.01
                ? '100% matched to taxes, partners & levies'
                : 'Reconciliation check needed'
            }
            tone="success"
            onClick={() => setActiveTab('balances')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Interactive Ownership Split Bar */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: ORBI_EASE }}
        className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
              Who Owns Every Dollar on Balance Sheet ({formatMoney(balanceSheet.totalAssets, 'USD')})
            </h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
              Click any segment below to inspect customer funds, government taxes, partner commissions, statutory levies, or ORBI&apos;s own equity.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-orbi-success)] whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {balanceSheet.isBalanced && balanceSheet.trialBalanced ? 'Ledger balanced ($0.00 delta)' : 'Review variance'}
          </span>
        </div>

        {/* Multi-segment animated bar */}
        <div className="h-3.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px] p-[2px]">
          {ownershipSegments.map((seg, idx) => (
            <motion.button
              key={seg.id}
              type="button"
              onClick={() => setActiveTab(seg.targetTab)}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.55, delay: idx * 0.05, ease: ORBI_EASE }}
              title={`${seg.label}: ${formatMoney(seg.amount, 'USD')} (${seg.pct.toFixed(2)}%)`}
              style={{
                flexGrow: Math.max(seg.pct, seg.amount > 0 ? 1.8 : 0),
                backgroundColor: seg.color,
                transformOrigin: 'left center',
              }}
              className="h-full rounded-full transition-opacity hover:opacity-85 cursor-pointer"
            />
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 mt-4">
          {ownershipSegments.map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => setActiveTab(seg.targetTab)}
              className="text-left p-2.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 hover:border-[var(--color-orbi-accent)]/45 transition-colors group"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-text)] transition-colors">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="truncate">{seg.label}</span>
              </div>
              <div className="mt-1 font-numeric text-sm font-semibold text-[var(--color-orbi-text)]">
                {formatMoney(seg.amount, 'USD', true)}
              </div>
              <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                GL {seg.gl} · {seg.pct.toFixed(2)}%
              </div>
            </button>
          ))}
        </div>
      </motion.section>

      {/* Primary Navigation Tabs */}
      <div className="overflow-x-auto pb-1 -mb-1">
        <SegmentedTabs
          layoutId="platformWealthTabs"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: 'flow', label: 'Money Flow & Split' },
            { value: 'revenue', label: 'Income Sources' },
            { value: 'taxes', label: `Gov Taxes (${obligationsSummary.govTaxes.length})` },
            { value: 'partners', label: `3rd-Party & Levies (${obligationsSummary.partnerItems.length})` },
            { value: 'balances', label: 'Balances' },
            { value: 'model', label: 'How It Works' },
          ]}
        />
      </div>

      {/* Animated Tab Content */}
      <AnimatePresence mode="wait" initial={false}>
        {/* ================= TAB 1: MONEY FLOW & INTERACTIVE SIMULATOR ================= */}
        {activeTab === 'flow' && (
          <motion.div
            key="tab-flow"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
          >
            {/* Gross-to-Net Platform Waterfall */}
            <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Gross-to-Net Money Waterfall
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Starts from everything collected across rails, strips out government taxes, partner commissions &amp; levies, leaving ORBI&apos;s real profit.
                  </p>
                </div>
                <span className="font-numeric text-xs font-semibold text-[var(--color-orbi-success)] whitespace-nowrap shrink-0">
                  {balanceSheet.netMarginPct.toFixed(1)}% net margin
                </span>
              </div>

              <div className="space-y-3.5 flex-1">
                {flowWaterfall.map((row, idx) => {
                  const pct = grossPlatformCollection > 0 ? Math.min(100, (Math.abs(row.amount) / grossPlatformCollection) * 100) : 0;
                  const isNeg = row.amount < 0;
                  return (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <span className={clsx('text-xs sm:text-[13px] font-medium', row.type === 'final' ? 'text-[var(--color-orbi-success)] font-semibold' : 'text-[var(--color-orbi-text)]')}>
                            {row.label}
                          </span>
                          <p className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">{row.note}</p>
                        </div>
                        <span
                          className={clsx(
                            'font-numeric text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0',
                            row.type === 'final'
                              ? 'text-[var(--color-orbi-success)]'
                              : isNeg
                              ? 'text-[var(--color-orbi-text-secondary)]'
                              : 'text-[var(--color-orbi-text)]'
                          )}
                        >
                          {isNeg ? '−' : ''}{formatMoney(Math.abs(row.amount), 'USD')}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: Math.max(0.02, pct / 100) }}
                          transition={{ duration: 0.52, delay: idx * 0.05, ease: ORBI_EASE }}
                          style={{ transformOrigin: 'left center', backgroundColor: row.color }}
                          className="h-full w-full rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 pt-4 border-t border-[var(--color-orbi-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-[var(--color-orbi-text-muted)]">
                  Ring-fenced pass-throughs already settled: <span className="font-numeric font-medium text-[var(--color-orbi-text)]">{formatMoney(obligationsSummary.totalRemittedPassThrough, 'USD')}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setActiveTab('taxes')} className="text-[var(--color-orbi-accent)] font-medium hover:underline whitespace-nowrap">
                    Inspect Taxes →
                  </button>
                  <button type="button" onClick={() => setActiveTab('partners')} className="text-[var(--color-orbi-accent)] font-medium hover:underline whitespace-nowrap">
                    Inspect Partners →
                  </button>
                </div>
              </div>
            </section>

            {/* Interactive Transaction Fee Split Simulator */}
            <section className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
              <div className="flex items-center gap-2 mb-1">
                <Calculator className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                  Live Transaction Split Simulator
                </h3>
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mb-4">
                Preview exactly how any payment is automatically split across Customer, Government Tax, 3rd-Party Partner, Statutory Levy, and ORBI Profit.
              </p>

              <div className="space-y-3 mb-5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-muted)] mb-1.5">
                    Banking Product / Rail
                  </label>
                  <select
                    value={simProduct}
                    onChange={(e) => {
                      const k = e.target.value as SimProductKey;
                      setSimProduct(k);
                      setSimAmount(SIM_PRODUCTS[k].defaultAmount);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-sm text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30"
                  >
                    {(Object.keys(SIM_PRODUCTS) as SimProductKey[]).map((k) => (
                      <option key={k} value={k}>
                        {SIM_PRODUCTS[k].label} ({(SIM_PRODUCTS[k].feeBps / 100).toFixed(2)}% total fee)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-[var(--color-orbi-text-muted)] mb-1.5">
                    <span>Transaction Amount (USD)</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      {formatMoney(simBreakdown.amt, 'USD')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <SlidersHorizontal className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                    <input
                      type="range"
                      min={500}
                      max={100000}
                      step={500}
                      value={simAmount}
                      onChange={(e) => setSimAmount(Number(e.target.value))}
                      className="flex-1 accent-[var(--color-orbi-accent)] cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Clean Receipt-Style Live Split Card */}
              <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4 space-y-2.5 flex-1">
                <div className="flex items-center justify-between text-xs pb-2.5 border-b border-[var(--color-orbi-border)]">
                  <span className="text-[var(--color-orbi-text-muted)]">Net to User / Merchant</span>
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {formatMoney(simBreakdown.customerReceives, 'USD')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--color-orbi-text-muted)]">Total Charge ({(simBreakdown.cfg.feeBps / 100).toFixed(2)}%)</span>
                  <span className="font-numeric font-medium text-[var(--color-orbi-text)]">
                    {formatMoney(simBreakdown.grossCharge, 'USD')}
                  </span>
                </div>

                {[
                  { label: simBreakdown.cfg.taxLabel, gl: '2050', value: simBreakdown.govTax, color: isDark ? '#F59E0B' : '#D97706' },
                  { label: simBreakdown.cfg.partnerLabel, gl: '2060', value: simBreakdown.partnerShare, color: isDark ? '#A78BFA' : '#7C3AED' },
                  { label: simBreakdown.cfg.levyLabel, gl: '2070', value: simBreakdown.levy, color: isDark ? '#2DD4BF' : '#0D9488' },
                  { label: 'Rail & ops cost', gl: '5010', value: simBreakdown.opex, color: isDark ? '#64748B' : '#94A3B8' },
                ].map((line) => (
                  <div key={line.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 text-[var(--color-orbi-text-secondary)] truncate">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: line.color }} />
                        <span className="truncate">{line.label}</span>
                        <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">GL {line.gl}</span>
                      </span>
                      <span className="font-numeric text-[var(--color-orbi-text)] shrink-0">
                        {formatMoney(line.value, 'USD')}
                      </span>
                    </div>
                  </div>
                ))}

                <div className="pt-2.5 mt-2 border-t border-[var(--color-orbi-border)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--color-orbi-success)]">ORBI True Net Profit</span>
                  <span className="font-numeric text-base font-bold text-[var(--color-orbi-success)]">
                    {formatMoney(simBreakdown.orbiNet, 'USD')}
                  </span>
                </div>
              </div>
            </section>
          </motion.div>
        )}

        {/* ================= TAB 2: REVENUE & INCOME SOURCES ================= */}
        {activeTab === 'revenue' && (
          <motion.div
            key="tab-revenue"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      Revenue by Exact Source of Income
                    </h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Click any bar to cross-filter the ledger below ({formatMoney(sourceSummary.totalAttributed, 'USD')} across {sourceSummary.entryCount} entries)
                    </p>
                  </div>
                  {sourceFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setSourceFilter('ALL')}
                      className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0"
                    >
                      Clear filter
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sourceSummary.rows} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="shortLabel" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: any, _n, item: any) => [
                          `${formatMoney(Number(value), 'USD')} (${item.payload.sharePct.toFixed(1)}%)`,
                          item.payload.label,
                        ]}
                      />
                      <Bar
                        dataKey="revenue"
                        radius={[8, 8, 0, 0]}
                        maxBarSize={48}
                        className="cursor-pointer"
                        onClick={(data: any) => {
                          if (data?.source) {
                            setSourceFilter((prev) => (prev === data.source ? 'ALL' : data.source));
                          }
                        }}
                      >
                        {sourceSummary.rows.map((row) => (
                          <Cell
                            key={row.source}
                            fill={row.color}
                            opacity={sourceFilter === 'ALL' || sourceFilter === row.source ? 1 : 0.35}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Income Share &amp; Take Rate</h3>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 mb-2">
                  Contribution of each stream to ORBI&apos;s recognized revenue
                </p>
                <div className="h-[180px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={sourceSummary.rows}
                        dataKey="revenue"
                        nameKey="shortLabel"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={2.5}
                        stroke="none"
                      >
                        {sourceSummary.rows.map((r) => (
                          <Cell key={r.source} fill={r.color} opacity={sourceFilter === 'ALL' || sourceFilter === r.source ? 1 : 0.35} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [formatMoney(Number(v), 'USD'), 'Revenue']} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 mt-2 flex-1">
                  {sourceSummary.rows.map((row) => (
                    <button
                      key={row.source}
                      type="button"
                      onClick={() => setSourceFilter((prev) => (prev === row.source ? 'ALL' : row.source))}
                      className={clsx(
                        'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors',
                        sourceFilter === row.source
                          ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                          : 'hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text-secondary)]'
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: row.color }} />
                        <span className="truncate font-medium">{row.shortLabel}</span>
                        <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">GL {row.glCode}</span>
                      </span>
                      <span className="font-numeric shrink-0 text-[var(--color-orbi-text)]">
                        {formatMoney(row.revenue, 'USD', true)} · {row.sharePct.toFixed(1)}%
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                      Income Source Attribution Ledger
                    </h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      {filteredEntries.length} records · Revenue {formatMoney(filteredTotalRevenue, 'USD')} · Net Margin {formatMoney(filteredTotalMargin, 'USD')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value as 'ALL' | PlatformRevenueSource)}
                      className="h-9 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none"
                    >
                      <option value="ALL">All Income Sources</option>
                      {SOURCE_ORDER.map((s) => (
                        <option key={s} value={s}>{SOURCE_META[s].label}</option>
                      ))}
                    </select>
                    <TableSearchInput value={search} onChange={setSearch} placeholder="Search ref, actor, GL…" />
                    <ExportButton onClick={handleExportRevenueCsv} label="CSV" />
                  </div>
                </div>
                <DateRangeFilter value={dateRange} onChange={setDateRange} compact />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/70">
                      <th className="py-2.5 px-5">Entry</th>
                      <th className="py-2.5 px-4">Source Stream</th>
                      <th className="py-2.5 px-4">Source (DR) → Revenue (CR)</th>
                      <th className="py-2.5 px-4 text-right">Volume</th>
                      <th className="py-2.5 px-4 text-right">Revenue</th>
                      <th className="py-2.5 px-4 text-right">Net Margin</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-5 text-right">Recorded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
                          No revenue entries match your current calendar or search filters.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => {
                        const meta = SOURCE_META[entry.source];
                        return (
                          <tr
                            key={entry.id}
                            onClick={() => setSelectedEntryId(entry.id)}
                            className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-5 whitespace-nowrap">
                              <CopyId value={entry.id} />
                            </td>
                            <td className="py-3 px-4 min-w-[200px]">
                              <div className="text-xs font-medium text-[var(--color-orbi-text)] truncate">{meta.shortLabel} · GL {entry.glAccountCode}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[230px]">{entry.title}</div>
                            </td>
                            <td className="py-3 px-4 min-w-[190px]">
                              <div className="space-y-0.5 text-[11px] leading-tight">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 shrink-0">DR</span>
                                  <span className="font-medium text-[var(--color-orbi-text-secondary)] truncate">{entry.actorName}</span>
                                </div>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 shrink-0">CR</span>
                                  <span className="font-medium text-[var(--color-orbi-text)] truncate">ORBI {meta.shortLabel} (GL {entry.glAccountCode})</span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                              {formatMoney(entry.grossVolumeUsd, 'USD', true)}
                            </td>
                            <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                              {formatMoney(entry.revenueUsd, 'USD')}
                            </td>
                            <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-success)] whitespace-nowrap">
                              {formatMoney(entry.netMarginUsd, 'USD')}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusText status={entry.status === 'RECOGNIZED' ? 'SETTLED' : entry.status === 'ADJUSTED' ? 'MEDIUM' : 'PENDING'} />
                            </td>
                            <td className="py-3 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                              {formatRelativeTime(entry.recordedAt)}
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

        {/* ================= TAB 3: GOVERNMENT COLLECTED TAXES ================= */}
        {activeTab === 'taxes' && (
          <motion.div
            key="tab-taxes"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <MetricTile
                label="Total Taxes Collected"
                value={formatMoney(obligationsSummary.govCollected, 'USD')}
                meta="VAT, Excise, Withholding Tax & DST"
              />
              <MetricTile
                label="Already Remitted"
                value={formatMoney(obligationsSummary.govRemitted, 'USD')}
                meta="Filed & wired to revenue authorities"
                tone="success"
              />
              <MetricTile
                label="Currently Owed (GL 2050)"
                value={formatMoney(obligationsSummary.govPayable, 'USD')}
                meta="100% ring-fenced inside cash pool GL 1050"
                tone="warning"
              />
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <section className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
                <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Tax Liability by Authority</h3>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 mb-4">
                  Unremitted balances held in GL 2050 awaiting filing deadline
                </p>
                <div className="flex-1 min-h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={obligationsSummary.govTaxes.map((t) => ({
                        authority: t.counterpartyName.split(' ')[0],
                        payable: t.payableUsd,
                        remitted: t.remittedUsd,
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                      <YAxis type="category" dataKey="authority" width={64} axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: any, n: any) => [formatMoney(Number(v), 'USD'), n === 'payable' ? 'Owed' : 'Remitted']} />
                      <Bar dataKey="remitted" stackId="a" fill={isDark ? '#34D399' : '#047857'} radius={[0, 0, 0, 0]} barSize={18} />
                      <Bar dataKey="payable" stackId="a" fill={isDark ? '#F59E0B' : '#D97706'} radius={[0, 6, 6, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden flex flex-col">
                <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Government Tax Filing Schedule</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Click any tax row to inspect base calculations or remit straight from GL 1050
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <TableSearchInput value={taxSearch} onChange={setTaxSearch} placeholder="Search authority, ref…" />
                    <ExportButton onClick={() => handleExportObligationsCsv(filteredTaxes, 'orbi-government-taxes.csv')} label="CSV" />
                  </div>
                </div>
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/70">
                        <th className="py-2.5 px-5">Authority</th>
                        <th className="py-2.5 px-4">Type &amp; Rate</th>
                        <th className="py-2.5 px-4 text-right">Payable</th>
                        <th className="py-2.5 px-4">Due</th>
                        <th className="py-2.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                      {filteredTaxes.map((tax) => {
                        const dLeft = daysUntil(tax.dueDate);
                        return (
                          <tr
                            key={tax.id}
                            onClick={() => setSelectedObligationId(tax.id)}
                            className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-5 min-w-[200px]">
                              <div className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">{tax.counterpartyName}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono">{tax.referenceCode} · {tax.jurisdictionOrRail}</div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="text-xs text-[var(--color-orbi-text)]">{SUBTYPE_LABELS[tax.subType]}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{tax.rateLabel}</div>
                            </td>
                            <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                              {formatMoney(tax.payableUsd, 'USD')}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="text-xs font-numeric text-[var(--color-orbi-text-secondary)]">{tax.dueDate}</div>
                              <div className={clsx('text-[11px]', tax.payableUsd <= 0.01 ? 'text-[var(--color-orbi-success)]' : dLeft <= 7 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text-muted)]')}>
                                {tax.payableUsd <= 0.01 ? 'Remitted' : dLeft >= 0 ? `In ${dLeft}d` : `${Math.abs(dLeft)}d overdue`}
                              </div>
                            </td>
                            <td className="py-3 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {tax.payableUsd > 0.01 && canPost ? (
                                <button
                                  type="button"
                                  onClick={() => handleRemitObligation(tax)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-[11px] font-medium transition-colors whitespace-nowrap"
                                >
                                  Remit
                                </button>
                              ) : (
                                <StatusText status={tax.payableUsd <= 0.01 ? 'SETTLED' : 'SCHEDULED'} />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </motion.div>
        )}

        {/* ================= TAB 4: 3RD-PARTY COMMISSIONS & STATUTORY LEVIES ================= */}
        {activeTab === 'partners' && (
          <motion.div
            key="tab-partners"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <MetricTile
                label="Card Schemes & Acquirers"
                value={formatMoney(obligationsSummary.schemeItems.reduce((s, i) => s + i.payableUsd, 0), 'USD')}
                meta="Visa / Mastercard & Paysafe splits (GL 2060)"
              />
              <MetricTile
                label="Connected Partners & Agents"
                value={formatMoney(obligationsSummary.commItems.reduce((s, i) => s + i.payableUsd, 0), 'USD')}
                meta="M-Pesa, ClearBank, Super-Agents & Affiliates"
                tone="accent"
              />
              <MetricTile
                label="Statutory Levies (GL 2070)"
                value={formatMoney(obligationsSummary.levyPayable, 'USD')}
                meta="Deposit insurance & central bank FX duties"
                tone="warning"
              />
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Third-Party Connected Commissions &amp; Statutory Levies
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Every connected network, telco, sponsor bank, affiliate &amp; regulatory fee kept outside ORBI profit
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <SegmentedTabs
                    layoutId="partnerBucketTabs"
                    value={partnerFilter}
                    onChange={setPartnerFilter}
                    tabs={[
                      { value: 'ALL', label: 'All' },
                      { value: 'PARTNER_COMMISSION', label: 'Partners' },
                      { value: 'NETWORK_SCHEME_FEE', label: 'Schemes' },
                      { value: 'STATUTORY_LEVY', label: 'Levies' },
                    ]}
                  />
                  <TableSearchInput value={partnerSearch} onChange={setPartnerSearch} placeholder="Search partner, rail…" />
                  <ExportButton onClick={() => handleExportObligationsCsv(filteredPartners, 'orbi-partner-commissions.csv')} label="CSV" />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/70">
                      <th className="py-2.5 px-5">Connected Counterparty</th>
                      <th className="py-2.5 px-4">Share Type &amp; Rate</th>
                      <th className="py-2.5 px-4 text-right">Collected</th>
                      <th className="py-2.5 px-4 text-right">Paid Out</th>
                      <th className="py-2.5 px-4 text-right">Payable Now</th>
                      <th className="py-2.5 px-4">Due</th>
                      <th className="py-2.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {filteredPartners.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedObligationId(p.id)}
                        className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-5 min-w-[220px]">
                          <div className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">{p.counterpartyName}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono">
                            {p.referenceCode} · GL {p.glAccountCode} · {p.jurisdictionOrRail}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-xs text-[var(--color-orbi-text)]">{SUBTYPE_LABELS[p.subType]}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{p.rateLabel}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {formatMoney(p.collectedUsd, 'USD')}
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-success)] whitespace-nowrap">
                          {formatMoney(p.remittedUsd, 'USD')}
                        </td>
                        <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                          {formatMoney(p.payableUsd, 'USD')}
                        </td>
                        <td className="py-3 px-4 text-xs font-numeric text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {p.dueDate}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {p.payableUsd > 0.01 && canPost ? (
                            <button
                              type="button"
                              onClick={() => handleRemitObligation(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-[11px] font-medium transition-colors whitespace-nowrap"
                            >
                              Settle
                            </button>
                          ) : (
                            <StatusText status={p.payableUsd <= 0.01 ? 'SETTLED' : 'SCHEDULED'} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {/* ================= TAB 5: PLATFORM BALANCES ================= */}
        {activeTab === 'balances' && (
          <motion.div
            key="tab-balances"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Left: Assets */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Assets Held (1xxx)</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)]">Cash pools, clearing floats &amp; ring-fenced tax/partner pool</p>
                  </div>
                  <span className="font-numeric text-sm font-bold text-[var(--color-orbi-text)]">
                    {formatMoney(balanceSheet.totalAssets, 'USD')}
                  </span>
                </div>
                <div className="divide-y divide-[var(--color-orbi-border)]">
                  {balanceSheet.assetAccounts.map((acc) => (
                    <div key={acc.code} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--color-orbi-text)] truncate">{acc.name}</div>
                        <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                          GL {acc.code} {acc.code === '1050' ? '· Ring-fenced for GL 2050–2070' : ''}
                        </div>
                      </div>
                      <span className="font-numeric font-semibold text-[var(--color-orbi-text)] shrink-0">
                        {formatMoney(acc.balance, 'USD')}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Right: Claims & Equity */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Claims &amp; ORBI Own Wealth</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)]">Liabilities (2xxx) + Equity (3xxx) + Net Earnings</p>
                  </div>
                  <span className="font-numeric text-sm font-bold text-[var(--color-orbi-text)]">
                    {formatMoney(balanceSheet.totalLiabilities + balanceSheet.platformOwnWealth, 'USD')}
                  </span>
                </div>
                <div className="divide-y divide-[var(--color-orbi-border)]">
                  {balanceSheet.liabilityAccounts.map((acc) => (
                    <div key={acc.code} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--color-orbi-text)] truncate">{acc.name}</div>
                        <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                          GL {acc.code} · {['2050', '2060', '2070'].includes(acc.code) ? 'Pass-Through Liability' : 'Customer/Partner Liability'}
                        </div>
                      </div>
                      <span className="font-numeric text-[var(--color-orbi-text-secondary)] shrink-0">
                        {formatMoney(acc.balance, 'USD')}
                      </span>
                    </div>
                  ))}
                  {balanceSheet.equityAccounts.map((acc) => (
                    <div key={acc.code} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs bg-[var(--color-orbi-accent-glow)]/40">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--color-orbi-accent)] truncate">{acc.name}</div>
                        <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">GL {acc.code} · ORBI Owned Equity</div>
                      </div>
                      <span className="font-numeric font-semibold text-[var(--color-orbi-accent)] shrink-0">
                        {formatMoney(acc.balance, 'USD')}
                      </span>
                    </div>
                  ))}
                  <div className="px-5 py-3 flex items-center justify-between gap-3 text-xs bg-[var(--color-orbi-success)]/5">
                    <div>
                      <div className="font-semibold text-[var(--color-orbi-success)]">Current Period Net Profit (4xxx − 5xxx)</div>
                      <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)]">Undistributed earnings belonging to ORBI</div>
                    </div>
                    <span className="font-numeric font-bold text-[var(--color-orbi-success)] shrink-0">
                      {formatMoney(balanceSheet.netEarnings, 'USD')}
                    </span>
                  </div>
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Operational Bank &amp; Settlement Pools</h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)]">Live external bank accounts backing platform liquidity</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('treasury')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                >
                  Open Treasury <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface-elevated)]/70">
                      <th className="py-2.5 px-5">Account</th>
                      <th className="py-2.5 px-4">Bank Partner</th>
                      <th className="py-2.5 px-4 text-right">Available</th>
                      <th className="py-2.5 px-4 text-right">Floor</th>
                      <th className="py-2.5 px-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {store.operationalAccounts.map((acc) => (
                      <tr key={acc.id} onClick={() => navigate('treasury', { focus: acc.id })} className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors">
                        <td className="py-3 px-5 text-xs font-medium text-[var(--color-orbi-text)]">{acc.name}</td>
                        <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">{acc.bankPartner}</td>
                        <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)]">{formatMoney(acc.availableBalance, acc.currency)}</td>
                        <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)]">{formatMoney(acc.lowThreshold, acc.currency)}</td>
                        <td className="py-3 px-5 text-right"><StatusText status={acc.availableBalance >= acc.lowThreshold ? 'ACTIVE' : 'WARNING'} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {/* ================= TAB 6: HOW IT WORKS ================= */}
        {activeTab === 'model' && (
          <motion.div
            key="tab-model"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  icon: Wallet,
                  step: '01',
                  title: 'Customer & Partner Funds',
                  gl: 'GL 2010–2040',
                  body: 'Every deposit into wallets, merchant payouts, escrow contracts, or agent floats is safeguarded as a liability—never counted as ORBI revenue.',
                },
                {
                  icon: Building2,
                  step: '02',
                  title: 'Gov Taxes & Statutory Levies',
                  gl: 'GL 2050 & 2070',
                  body: 'VAT, excise duty, withholding tax, DST, deposit insurance, and central bank FX levies are ring-fenced inside GL 1050 until wired to authorities.',
                },
                {
                  icon: Handshake,
                  step: '03',
                  title: '3rd-Party Commissions',
                  gl: 'GL 2060',
                  body: 'Card schemes (Visa/Mastercard), telco rails (M-Pesa), acquirers (Paysafe), sponsor banks, super-agents, and affiliates are paid straight from GL 1050.',
                },
                {
                  icon: TrendingUp,
                  step: '04',
                  title: 'ORBI True Wealth & Profit',
                  gl: 'GL 3xxx + (4xxx − 5xxx)',
                  body: 'Only after taxes, partner shares, levies, and operating expenses are stripped out does remaining income become ORBI net profit and retained equity.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.step} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="w-9 h-9 rounded-xl bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="font-mono text-xs text-[var(--color-orbi-text-muted)]">{card.step}</span>
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[var(--color-orbi-text)]">{card.title}</h4>
                      <div className="font-mono text-[11px] text-[var(--color-orbi-accent)] mt-0.5">{card.gl}</div>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">{card.body}</p>
                  </div>
                );
              })}
            </div>

            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
              <div className="flex items-center gap-2 mb-3">
                <Scale className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                <h3 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Live Accounting Identity Proof</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Total Assets (1xxx)</div>
                  <div className="text-lg font-numeric font-bold text-[var(--color-orbi-text)] mt-1">{formatMoney(balanceSheet.totalAssets, 'USD')}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Liabilities + Capital + Net Profit</div>
                  <div className="text-lg font-numeric font-bold text-[var(--color-orbi-text)] mt-1">{formatMoney(balanceSheet.totalLiabilities + balanceSheet.platformOwnWealth, 'USD')}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-success)]/5 p-4">
                  <div className="text-[11px] text-[var(--color-orbi-success)]">Variance (Must Equal $0.00)</div>
                  <div className="text-lg font-numeric font-bold text-[var(--color-orbi-success)] mt-1">{formatMoney(Math.abs(balanceSheet.balanceDelta), 'USD')}</div>
                </div>
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= CENTERED PROMPT PAGE: INCOME SOURCE INSPECTOR ================= */}
      <AnimatePresence>
        {selectedEntry && (
          <motion.div
            key="rev-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedEntryId(null);
            }}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 backdrop-blur-[3px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Income Source Attribution Detail"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={ORBI_SPRING}
              className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl"
            >
              <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4 sticky top-0 bg-[var(--color-orbi-surface)] z-10">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-lg font-semibold text-[var(--color-orbi-text)]">{selectedEntry.title}</h3>
                    <StatusText status={selectedEntry.status === 'RECOGNIZED' ? 'SETTLED' : 'PENDING'} />
                  </div>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1 font-mono">
                    {selectedEntry.id} · {SOURCE_META[selectedEntry.source].label} · GL {selectedEntry.glAccountCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEntryId(null)}
                  className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Gross Volume</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-1">{formatMoney(selectedEntry.grossVolumeUsd, 'USD')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Recognized Revenue</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-1">{formatMoney(selectedEntry.revenueUsd, 'USD')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Direct Cost</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text-secondary)] mt-1">{formatMoney(selectedEntry.directCostUsd, 'USD')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-success)]/5 p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-success)]">Net Margin</div>
                    <div className="font-numeric text-sm font-bold text-[var(--color-orbi-success)] mt-1">{formatMoney(selectedEntry.netMarginUsd, 'USD')}</div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-4 text-xs text-[var(--color-orbi-text-secondary)] leading-relaxed">
                  <div className="font-semibold text-[var(--color-orbi-text)] mb-1">Attribution Audit Note</div>
                  {selectedEntry.note}
                  <div className="mt-2 font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                    Recorded {formatDateTime(selectedEntry.recordedAt)} · Rule {selectedEntry.ruleOrContractId} · Ref {selectedEntry.sourceRefId}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--color-orbi-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntryId(null);
                      navigate('accounting', { search: selectedEntry.glAccountCode });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <BookOpenCheck className="w-3.5 h-3.5" /> Open GL {selectedEntry.glAccountCode}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntryId(null);
                      navigate(selectedEntry.sourceView, { search: selectedEntry.sourceRefId });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" /> Open Source Workspace
                  </button>
                  {selectedEntry.actorId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEntryId(null);
                        navigate('users', { userId: selectedEntry.actorId });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                    >
                      <UserRoundSearch className="w-3.5 h-3.5" /> Inspect Profile
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= CENTERED PROMPT PAGE: TAX / PARTNER / LEVY DETAIL ================= */}
      <AnimatePresence>
        {selectedObligation && (
          <motion.div
            key="obl-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedObligationId(null);
            }}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 backdrop-blur-[3px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Pass-Through Obligation Detail"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={ORBI_SPRING}
              className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl"
            >
              <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4 sticky top-0 bg-[var(--color-orbi-surface)] z-10">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-lg font-semibold text-[var(--color-orbi-text)]">{selectedObligation.counterpartyName}</h3>
                    <StatusText status={selectedObligation.payableUsd <= 0.01 ? 'SETTLED' : selectedObligation.status === 'DUE_SOON' ? 'HIGH' : 'SCHEDULED'} />
                  </div>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1 font-mono">
                    {selectedObligation.id} · {SUBTYPE_LABELS[selectedObligation.subType]} · {selectedObligation.rateLabel} · GL {selectedObligation.glAccountCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedObligationId(null)}
                  className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Tax / Fee Base</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-1">{formatMoney(selectedObligation.taxBaseUsd, 'USD', true)}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Total Collected</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-1">{formatMoney(selectedObligation.collectedUsd, 'USD')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Already Remitted</div>
                    <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-success)] mt-1">{formatMoney(selectedObligation.remittedUsd, 'USD')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-warning)]/5 p-3.5">
                    <div className="text-[11px] text-[var(--color-orbi-warning)]">Remaining Payable</div>
                    <div className="font-numeric text-sm font-bold text-[var(--color-orbi-text)] mt-1">{formatMoney(selectedObligation.payableUsd, 'USD')}</div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-4 space-y-2 text-xs text-[var(--color-orbi-text-secondary)]">
                  <div className="flex items-center gap-2 font-semibold text-[var(--color-orbi-text)]">
                    <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                    Ring-Fenced Pass-Through Treatment (Not ORBI Revenue)
                  </div>
                  <p className="leading-relaxed">{selectedObligation.note}</p>
                  <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)] pt-1">
                    Period {selectedObligation.periodLabel} · Due {selectedObligation.dueDate} · Ref {selectedObligation.referenceCode} · Backed by GL 1050
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-orbi-border)]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedObligationId(null);
                        navigate('accounting', { search: selectedObligation.glAccountCode });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                    >
                      <Landmark className="w-3.5 h-3.5" /> View GL {selectedObligation.glAccountCode}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedObligationId(null);
                        setActiveTab('revenue');
                        setSourceFilter(selectedObligation.linkedRevenueSource);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                    >
                      <Layers className="w-3.5 h-3.5" /> View Linked Source
                    </button>
                  </div>

                  {selectedObligation.payableUsd > 0.01 && canPost && (
                    <button
                      type="button"
                      onClick={() => {
                        const item = selectedObligation;
                        setSelectedObligationId(null);
                        handleRemitObligation(item);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                    >
                      {selectedObligation.category === 'GOVERNMENT_TAX' ? 'Remit Tax to Authority' : 'Settle Partner Payout'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

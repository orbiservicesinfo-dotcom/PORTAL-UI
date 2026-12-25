import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { AccountClass, GLAccount, JournalEntry } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { useMaskBalances } from '../lib/displayPrefs';
import { canBypassApprovals, canWriteView } from '../lib/rbac';
import { evaluateDualControl, isPeriodLocked, requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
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
import { AccountsPayablePanel } from './accounting/AccountsPayablePanel';
import { AccountsReceivablePanel } from './accounting/AccountsReceivablePanel';
import { ReconciliationPanel } from './accounting/ReconciliationPanel';
import { FixedAssetsPanel } from './accounting/FixedAssetsPanel';
import {
  BudgetsPanel,
  FiscalClosePanel,
  RecurringJournalsPanel,
  TaxCompliancePanel,
} from './accounting/BudgetsTaxClosePanel';

export type AccountingTab =
  | 'coa'
  | 'journals'
  | 'trial-balance'
  | 'statements'
  | 'ap'
  | 'ar'
  | 'reconciliation'
  | 'assets'
  | 'budgets'
  | 'tax'
  | 'periods'
  | 'recurring';

type AccountingGroup = 'ledger' | 'subledgers' | 'ops' | 'planning';

const VALID_TABS = new Set<AccountingTab>([
  'coa',
  'journals',
  'trial-balance',
  'statements',
  'ap',
  'ar',
  'reconciliation',
  'assets',
  'budgets',
  'tax',
  'periods',
  'recurring',
]);

const GROUP_BY_TAB: Record<AccountingTab, AccountingGroup> = {
  coa: 'ledger',
  journals: 'ledger',
  'trial-balance': 'ledger',
  statements: 'ledger',
  ap: 'subledgers',
  ar: 'subledgers',
  reconciliation: 'ops',
  assets: 'ops',
  budgets: 'planning',
  tax: 'planning',
  periods: 'planning',
  recurring: 'planning',
};

const GROUP_TABS: Record<AccountingGroup, { value: AccountingTab; label: string }[]> = {
  ledger: [
    { value: 'coa', label: 'Chart of Accounts' },
    { value: 'journals', label: 'Journal Entries' },
    { value: 'trial-balance', label: 'Trial Balance' },
    { value: 'statements', label: 'Financial Statements' },
  ],
  subledgers: [
    { value: 'ap', label: 'Accounts Payable' },
    { value: 'ar', label: 'Accounts Receivable' },
  ],
  ops: [
    { value: 'reconciliation', label: 'Bank Reconciliation' },
    { value: 'assets', label: 'Fixed Assets' },
  ],
  planning: [
    { value: 'budgets', label: 'Budgets & Variance' },
    { value: 'tax', label: 'Tax Compliance' },
    { value: 'periods', label: 'Fiscal Close' },
    { value: 'recurring', label: 'Recurring Journals' },
  ],
};

interface DraftLine {
  accountCode: string;
  debit: string;
  credit: string;
  memo: string;
}

interface AdjustingTemplate {
  id: string;
  label: string;
  reference: string;
  description: string;
  source: JournalEntry['source'];
  lines: DraftLine[];
}

const ADJUSTING_TEMPLATES: AdjustingTemplate[] = [
  {
    id: 'accrual',
    label: 'Accrued Operating Expense',
    reference: 'ACC-EXP',
    description: 'Month-end accrued clearing & vendor operating expense',
    source: 'MANUAL',
    lines: [
      { accountCode: '5050', debit: '12500.00', credit: '', memo: 'Operating expense accrual' },
      { accountCode: '2080', debit: '', credit: '12500.00', memo: 'Accrued vendor payable' },
    ],
  },
  {
    id: 'prepaid',
    label: 'Prepaid Expense Amortization',
    reference: 'PRE-AMZ',
    description: 'Monthly amortization of prepaid software & infrastructure',
    source: 'MANUAL',
    lines: [
      { accountCode: '5050', debit: '4500.00', credit: '', memo: 'Amortization expense' },
      { accountCode: '1200', debit: '', credit: '4500.00', memo: 'Reduction in receivable/prepaid' },
    ],
  },
  {
    id: 'depreciation',
    label: 'Depreciation Adjustment',
    reference: 'DEP-ADJ',
    description: 'Monthly fixed asset depreciation adjustment',
    source: 'MANUAL',
    lines: [
      { accountCode: '5040', debit: '8200.00', credit: '', memo: 'Depreciation expense' },
      { accountCode: '1510', debit: '', credit: '8200.00', memo: 'Accumulated depreciation' },
    ],
  },
  {
    id: 'bad-debt',
    label: 'Bad Debt / Credit Provision',
    reference: 'PROV-BD',
    description: 'Allowance for doubtful receivables adjustment',
    source: 'MANUAL',
    lines: [
      { accountCode: '5030', debit: '6000.00', credit: '', memo: 'Credit loss provision' },
      { accountCode: '1200', debit: '', credit: '6000.00', memo: 'AR allowance adjustment' },
    ],
  },
];

type StatementFocus = 'all' | 'balance-sheet' | 'income-statement' | 'cash-flows' | 'equity';

const CLASS_META: Record<AccountClass, { label: string; short: string; colorLight: string; colorDark: string }> = {
  ASSET: { label: 'Assets', short: 'Assets', colorLight: '#0B57D0', colorDark: '#3B82F6' },
  LIABILITY: { label: 'Liabilities', short: 'Liabilities', colorLight: '#B45309', colorDark: '#FBBF24' },
  EQUITY: { label: 'Equity', short: 'Equity', colorLight: '#4F46E5', colorDark: '#818CF8' },
  REVENUE: { label: 'Revenue', short: 'Revenue', colorLight: '#047857', colorDark: '#34D399' },
  EXPENSE: { label: 'Expenses', short: 'Expenses', colorLight: '#DC2626', colorDark: '#F87171' },
};

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDay) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function effectiveBalance(account: GLAccount): number {
  if (account.accountClass === 'ASSET' && account.normalSide === 'CREDIT') return -account.balance;
  if (account.accountClass === 'LIABILITY' && account.normalSide === 'DEBIT') return -account.balance;
  if (account.accountClass === 'EQUITY' && account.normalSide === 'DEBIT') return -account.balance;
  return account.balance;
}

export function AccountingView({
  initialTab,
  initialSearch,
  initialAction,
}: {
  initialTab?: string;
  initialSearch?: string;
  initialAction?: string;
}) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const balancesHidden = useMaskBalances();
  const maskMoney = (formatted: string) => (balancesHidden ? '••••••' : formatted);
  const { toast, confirm, openForm } = useActionModal();
  const canWrite = canWriteView(session?.role, 'accounting');

  const resolveTab = (raw?: string): AccountingTab =>
    raw && VALID_TABS.has(raw as AccountingTab) ? (raw as AccountingTab) : 'coa';

  const [tab, setTab] = useState<AccountingTab>(() => resolveTab(initialTab));
  const [search, setSearch] = useState(initialSearch || '');
  const [classFilter, setClassFilter] = useState<AccountClass | 'ALL'>('ALL');
  const [journalStatusFilter, setJournalStatusFilter] = useState<'ALL' | JournalEntry['status']>('ALL');
  const [journalSourceFilter, setJournalSourceFilter] = useState<'ALL' | JournalEntry['source']>('ALL');
  const [expandedJournals, setExpandedJournals] = useState<Record<string, boolean>>({});
  const [collapsedTbGroups, setCollapsedTbGroups] = useState<Record<string, boolean>>({});
  const [statementFocus, setStatementFocus] = useState<StatementFocus>('all');
  const [drawerOpen, setDrawerOpen] = useState(initialAction === 'new' && canWrite);
  const [drillAccount, setDrillAccount] = useState<GLAccount | null>(null);

  // New Journal Entry state
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<JournalEntry['source']>('MANUAL');
  const [stageAsPending, setStageAsPending] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([
    { accountCode: '1010', debit: '', credit: '', memo: '' },
    { accountCode: '2010', debit: '', credit: '', memo: '' },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSearch !== undefined) setSearch(initialSearch);
    if (initialTab && VALID_TABS.has(initialTab as AccountingTab)) {
      setTab(initialTab as AccountingTab);
    }
    if (initialAction === 'new' && canWrite) setDrawerOpen(true);
  }, [initialTab, initialSearch, initialAction, canWrite]);

  const activeGroup = GROUP_BY_TAB[tab];

  const totals = useMemo(() => {
    const sumEffective = (cls: AccountClass) =>
      store.glAccounts
        .filter((a) => a.accountClass === cls)
        .reduce((s, a) => s + effectiveBalance(a), 0);

    const totalDebits = store.glAccounts.reduce((s, a) => s + a.debitTotal, 0);
    const totalCredits = store.glAccounts.reduce((s, a) => s + a.creditTotal, 0);
    const assets = sumEffective('ASSET');
    const liabilities = sumEffective('LIABILITY');
    const equity = sumEffective('EQUITY');
    const revenue = sumEffective('REVENUE');
    const expenses = sumEffective('EXPENSE');
    const netIncome = revenue - expenses;
    const isBalanced = Math.abs(totalDebits - totalCredits) < 0.01;
    const bsDelta = assets - (liabilities + equity + netIncome);
    const operatingMargin = revenue > 0 ? (netIncome / revenue) * 100 : 0;

    const openAp = store.vendorBills
      .filter((b) => b.status === 'PENDING_APPROVAL' || b.status === 'APPROVED' || b.status === 'PARTIAL' || b.status === 'OVERDUE')
      .reduce((s, b) => s + Math.max(0, b.amount - b.paidAmount), 0);
    const openAr = store.customerInvoices
      .filter((i) => i.status === 'SENT' || i.status === 'PARTIAL' || i.status === 'OVERDUE')
      .reduce((s, i) => s + Math.max(0, i.total - i.paidAmount), 0);

    const cashAccounts = store.glAccounts.filter((a) => a.code.startsWith('10'));
    const totalCash = cashAccounts.reduce((s, a) => s + effectiveBalance(a), 0);
    const deprecExpense = store.glAccounts.find((a) => a.code === '5040')?.balance || 0;
    const fixedAssetCapex = store.fixedAssets.reduce((s, f) => s + f.cost, 0);
    const netWorkingCapitalDelta = openAp - openAr;
    const operatingCashFlow = netIncome + deprecExpense + Math.round(netWorkingCapitalDelta * 0.25);
    const investingCashFlow = -fixedAssetCapex * 0.12;
    const financingCashFlow = store.glAccounts.find((a) => a.code === '3010')?.debitTotal
      ? 0
      : 0;
    const netCashChange = operatingCashFlow + investingCashFlow + financingCashFlow;

    return {
      totalDebits,
      totalCredits,
      assets,
      liabilities,
      equity,
      revenue,
      expenses,
      netIncome,
      isBalanced,
      bsDelta,
      operatingMargin,
      openAp,
      openAr,
      totalCash,
      deprecExpense,
      operatingCashFlow,
      investingCashFlow,
      financingCashFlow,
      netCashChange,
    };
  }, [store.glAccounts, store.vendorBills, store.customerInvoices, store.fixedAssets]);

  const filteredAccounts = useMemo(() => {
    return store.glAccounts
      .filter((a) => {
        if (classFilter !== 'ALL' && a.accountClass !== classFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [store.glAccounts, classFilter, search]);

  const filteredJournals = useMemo(() => {
    return store.journals.filter((j) => {
      if (journalStatusFilter !== 'ALL' && j.status !== journalStatusFilter) return false;
      if (journalSourceFilter !== 'ALL' && j.source !== journalSourceFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          j.id.toLowerCase().includes(q) ||
          j.reference.toLowerCase().includes(q) ||
          j.description.toLowerCase().includes(q) ||
          j.postedBy.toLowerCase().includes(q) ||
          j.lines.some((l) => l.accountCode.toLowerCase().includes(q) || l.accountName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [store.journals, journalStatusFilter, journalSourceFilter, search]);

  const journalGroups = useMemo(() => {
    const map = new Map<string, { key: string; heading: string; entries: JournalEntry[]; volume: number }>();
    for (const j of filteredJournals) {
      const k = dayKey(j.postedAt || j.date);
      const existing = map.get(k) || {
        key: k,
        heading: formatDayHeading(j.postedAt || j.date),
        entries: [],
        volume: 0,
      };
      existing.entries.push(j);
      existing.volume += j.lines.reduce((s, l) => s + l.debit, 0);
      map.set(k, existing);
    }
    return Array.from(map.values());
  }, [filteredJournals]);

  const filteredJournalVolume = useMemo(
    () =>
      filteredJournals.reduce(
        (sum, j) => sum + j.lines.reduce((s, l) => s + l.debit, 0),
        0
      ),
    [filteredJournals]
  );

  const coaSummary = useMemo(() => {
    const order: AccountClass[] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
    const buckets = order.map((cls) => {
      const items = store.glAccounts.filter((a) => a.accountClass === cls);
      const absTotal = items.reduce((s, a) => s + Math.abs(effectiveBalance(a)), 0);
      const netTotal = items.reduce((s, a) => s + effectiveBalance(a), 0);
      return {
        cls,
        count: items.length,
        absTotal,
        netTotal,
        maxAbs: Math.max(1, ...items.map((a) => Math.abs(a.balance))),
      };
    });
    const grandAbs = Math.max(1, buckets.reduce((s, b) => s + b.absTotal, 0));
    return { buckets, grandAbs };
  }, [store.glAccounts]);

  const isJournalExpanded = (id: string, index: number) => {
    if (id in expandedJournals) return expandedJournals[id];
    return index < 2;
  };

  const toggleJournal = (id: string, current: boolean) => {
    setExpandedJournals((prev) => ({ ...prev, [id]: !current }));
  };

  const allFilteredExpanded =
    filteredJournals.length > 0 && filteredJournals.every((j, idx) => isJournalExpanded(j.id, idx));

  const toggleAllJournals = () => {
    const next: Record<string, boolean> = {};
    filteredJournals.forEach((j) => {
      next[j.id] = !allFilteredExpanded;
    });
    setExpandedJournals(next);
  };

  const openAccountByCode = (code: string) => {
    const acc = store.glAccounts.find((a) => a.code === code);
    if (acc) setDrillAccount(acc);
  };

  const trialBalanceGroups = useMemo(() => {
    const order: AccountClass[] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
    return order.map((cls) => {
      const items = store.glAccounts
        .filter((a) => a.accountClass === cls)
        .sort((a, b) => a.code.localeCompare(b.code));
      return {
        cls,
        items,
        debitSum: items.reduce((s, a) => s + a.debitTotal, 0),
        creditSum: items.reduce((s, a) => s + a.creditTotal, 0),
        balanceSum: items.reduce((s, a) => s + effectiveBalance(a), 0),
      };
    });
  }, [store.glAccounts]);

  const drillEntries = useMemo(() => {
    if (!drillAccount) return [];
    const matched: {
      journalId: string;
      reference: string;
      date: string;
      source: JournalEntry['source'];
      description: string;
      status: JournalEntry['status'];
      debit: number;
      credit: number;
      memo?: string;
      running: number;
    }[] = [];
    const chronological = [...store.journals]
      .filter((j) => j.status === 'POSTED' || j.status === 'REVERSED')
      .reverse();
    let running = 0;
    for (const j of chronological) {
      for (const l of j.lines) {
        if (l.accountCode !== drillAccount.code) continue;
        const delta =
          drillAccount.normalSide === 'DEBIT' ? l.debit - l.credit : l.credit - l.debit;
        running += delta;
        matched.push({
          journalId: j.id,
          reference: j.reference,
          date: j.date,
          source: j.source,
          description: j.description,
          status: j.status,
          debit: l.debit,
          credit: l.credit,
          memo: l.memo,
          running,
        });
      }
    }
    return matched.reverse();
  }, [drillAccount, store.journals]);

  const drillSparkline = useMemo(
    () =>
      drillEntries
        .slice()
        .reverse()
        .map((row, idx) => ({
          idx,
          label: `${row.date} · ${row.journalId}`,
          shortDate: row.date.slice(5),
          running: row.running,
        })),
    [drillEntries]
  );

  const draftDebitSum = lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0);
  const draftCreditSum = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);
  const draftDelta = draftDebitSum - draftCreditSum;
  const draftBalanced = draftDebitSum > 0 && Math.abs(draftDelta) < 0.005;

  const applyTemplate = (templateId: string) => {
    const tpl = ADJUSTING_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setReference(`${tpl.reference}-${new Date().getMonth() + 1}`);
    setDescription(tpl.description);
    setSource(tpl.source);
    setLines(tpl.lines.map((l) => ({ ...l })));
    setFormError(null);
  };

  const autoBalanceDraft = () => {
    const diff = Number((draftDebitSum - draftCreditSum).toFixed(2));
    if (Math.abs(diff) < 0.005) return;
    setLines((prev) => {
      const next = prev.map((l) => ({ ...l }));
      const emptyIdx = next.findIndex((l) => !parseFloat(l.debit) && !parseFloat(l.credit));
      if (emptyIdx >= 0) {
        if (diff > 0) {
          next[emptyIdx].credit = diff.toFixed(2);
          next[emptyIdx].debit = '';
        } else {
          next[emptyIdx].debit = Math.abs(diff).toFixed(2);
          next[emptyIdx].credit = '';
        }
        return next;
      }
      return [
        ...next,
        {
          accountCode: diff > 0 ? '2010' : '1010',
          debit: diff < 0 ? Math.abs(diff).toFixed(2) : '',
          credit: diff > 0 ? diff.toFixed(2) : '',
          memo: 'Auto-balance offset',
        },
      ];
    });
    setFormError(null);
  };

  const openNewAccountModal = async () => {
    if (!canWrite) {
      toast('Read-only access', 'error', 'Only Accountant or Super Admin roles can create GL accounts.');
      return;
    }
    const result = await openForm({
      title: 'Add GL Account',
      description: 'Create a new account inside the double-entry Chart of Accounts.',
      confirmLabel: 'Create Account',
      fields: [
        { name: 'code', label: 'Account Code', placeholder: 'e.g. 5060', required: true },
        { name: 'name', label: 'Account Name', placeholder: 'e.g. Cloud & Security Software', required: true },
        {
          name: 'accountClass',
          label: 'Account Class',
          type: 'select',
          required: true,
          defaultValue: 'EXPENSE',
          options: [
            { value: 'ASSET', label: 'Asset (1000s)' },
            { value: 'LIABILITY', label: 'Liability (2000s)' },
            { value: 'EQUITY', label: 'Equity (3000s)' },
            { value: 'REVENUE', label: 'Revenue (4000s)' },
            { value: 'EXPENSE', label: 'Expense (5000s)' },
          ],
        },
        {
          name: 'normalSide',
          label: 'Normal Balance Side',
          type: 'select',
          required: true,
          defaultValue: 'DEBIT',
          options: [
            { value: 'DEBIT', label: 'Debit (Assets / Expenses / Contra-Liab)' },
            { value: 'CREDIT', label: 'Credit (Liab / Equity / Rev / Contra-Asset)' },
          ],
        },
        {
          name: 'currency',
          label: 'Currency',
          type: 'select',
          required: true,
          defaultValue: 'USD',
          options: [
            { value: 'USD', label: 'USD' },
            { value: 'EUR', label: 'EUR' },
            { value: 'GBP', label: 'GBP' },
          ],
        },
        {
          name: 'isControlAccount',
          label: 'Account Designation',
          type: 'select',
          defaultValue: 'false',
          options: [
            { value: 'false', label: 'Posting Account' },
            { value: 'true', label: 'Control / Sub-Ledger Account' },
          ],
        },
      ],
    });
    if (!result) return;
    try {
      const created = bankingActions.addGlAccount(
        {
          code: result.code.trim(),
          name: result.name.trim(),
          accountClass: result.accountClass as AccountClass,
          normalSide: result.normalSide as 'DEBIT' | 'CREDIT',
          currency: result.currency || 'USD',
          isControlAccount: result.isControlAccount === 'true',
        },
        session?.user.name || 'Accountant',
        session?.role || 'ACCOUNTANT'
      );
      toast('GL account created', 'success', `${created.code} — ${created.name} added to Chart of Accounts.`);
    } catch (err: any) {
      toast('Could not create account', 'error', err?.message || 'Invalid account details.');
    }
  };

  const submitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      toast('Read-only access', 'error', 'Only Accountant or Super Admin roles can post journal entries.');
      return;
    }
    if (!description.trim()) {
      setFormError('Description is required for the audit trail.');
      return;
    }
    if (!draftBalanced) {
      setFormError(`Entry is out of balance by ${formatMoney(Math.abs(draftDelta))}. Debits must equal Credits.`);
      return;
    }
    const parsedLines = lines
      .map((l) => {
        const acc = store.glAccounts.find((a) => a.code === l.accountCode);
        return {
          accountCode: l.accountCode,
          accountName: acc?.name || l.accountCode,
          debit: Number((parseFloat(l.debit) || 0).toFixed(2)),
          credit: Number((parseFloat(l.credit) || 0).toFixed(2)),
          memo: l.memo.trim() || undefined,
        };
      })
      .filter((l) => l.debit > 0 || l.credit > 0);

    try {
      const entry = bankingActions.postJournalEntry({
        reference: reference.trim(),
        description: description.trim(),
        currency: 'USD',
        source,
        lines: parsedLines,
        actor: session?.user.name || 'Accountant',
        role: session?.role || 'ACCOUNTANT',
        stageAsPending,
      });
      toast(
        stageAsPending ? 'Journal staged for approval' : 'Journal entry posted',
        'success',
        `${entry.id} ${stageAsPending ? 'queued' : 'balanced'} at ${formatMoney(draftDebitSum)}.`
      );
      setDrawerOpen(false);
      setReference('');
      setDescription('');
      setStageAsPending(false);
      setLines([
        { accountCode: '1010', debit: '', credit: '', memo: '' },
        { accountCode: '2010', debit: '', credit: '', memo: '' },
      ]);
      setFormError(null);
      setTab('journals');
    } catch (err: any) {
      setFormError(err?.message || 'Unable to post journal entry.');
    }
  };

  const approveJournal = async (entry: JournalEntry) => {
    if (!canWrite) return;
    const res = await confirm({
      title: `Post journal ${entry.id}`,
      description: `${entry.description}`,
      confirmLabel: 'Approve & Post',
      requireReason: true,
      defaultReason: 'Verified and approved.',
    });
    if (!res.confirmed) return;
    try {
      bankingActions.approvePendingJournal(
        entry.id,
        session?.user.name || 'Accountant',
        session?.role || 'ACCOUNTANT'
      );
      toast(`Posted ${entry.id}`, 'success', 'Journal posted.');
    } catch (err: any) {
      toast('Approval blocked', 'error', err?.message || 'Unable to post this journal.');
    }
  };

  const reverseJournal = async (entry: JournalEntry) => {
    if (!canWrite) return;
    const total = entry.lines.reduce((s, l) => s + l.debit, 0);
    const directAccess = canBypassApprovals(session?.role);
    const periodClosed = isPeriodLocked(entry.postedAt || entry.date);
    const dc = evaluateDualControl({
      amount: total,
      currency: entry.currency,
      role: session?.role || 'ACCOUNTANT',
      directAccessFlag: directAccess,
      forceDualControl: periodClosed,
    });

    const verified = await requestStepUpAuth(openForm, {
      actor: session?.user.name || 'Accountant',
      role: session?.role || 'ACCOUNTANT',
      actionLabel: `Reverse Journal ${entry.id}`,
      targetId: entry.id,
      force: true,
    });
    if (!verified) {
      toast('Verification cancelled', 'warning', 'Step-up MFA is required before reversing a journal entry.');
      return;
    }

    if (dc.canDirectExecute && !periodClosed) {
      const res = await confirm({
        title: `Reverse journal ${entry.id}`,
        description: `Posts an offsetting reversal of ${formatMoney(total, entry.currency)} (Tier 1 MFA verified).`,
        confirmLabel: 'Reverse',
        tone: 'danger',
        requireReason: true,
        defaultReason: 'Posting correction.',
      });
      if (!res.confirmed) return;
      const rev = bankingActions.reverseJournalEntry(
        entry.id,
        res.reason || 'Manual reversal',
        session?.user.name || 'Super Admin',
        session?.role || 'SUPER_ADMIN'
      );
      if (rev) {
        toast(`Reversed ${entry.id}`, 'success', `Posted ${rev.id}.`);
      }
      return;
    }

    const res = await confirm({
      title: `Request reversal for ${entry.id}`,
      description: periodClosed
        ? `Closed accounting period — submits a reversal of ${formatMoney(total, entry.currency)} for ${Math.max(2, dc.requiredCheckers)}-checker dual control.`
        : `Submits a reversal of ${formatMoney(total, entry.currency)} for ${Math.max(2, dc.requiredCheckers)}-checker approval.`,
      confirmLabel: 'Submit Reversal',
      tone: 'danger',
      requireReason: true,
      defaultReason: 'Posting correction.',
    });
    if (!res.confirmed) return;
    const approval = bankingActions.requestDualControlAction({
      category: 'JOURNAL_REVERSAL',
      title: `Reverse Journal ${entry.id} (${entry.reference})`,
      subtitle: entry.description,
      severity: 'CRITICAL',
      amount: total,
      currency: entry.currency,
      checkerRequired: Math.max(2, dc.requiredCheckers),
      reason: res.reason || 'Manual reversal request',
      actor: session?.user.name || 'Accountant',
      actorId: session?.user.id,
      role: session?.role || 'ACCOUNTANT',
      beforeSnapshot: {
        Journal: entry.id,
        Status: entry.status,
        Total: formatMoney(total, entry.currency),
      },
      afterSnapshot: {
        Journal: entry.id,
        Status: 'REVERSED',
        Offset: `REVERSAL (${formatMoney(total, entry.currency)})`,
      },
      executionPayload: {
        journalId: entry.id,
        reason: res.reason || 'Manual reversal request',
      },
    });
    toast(
      'Reversal queued for dual control',
      'success',
      `${approval.id} created — awaiting ${Math.max(2, dc.requiredCheckers)} distinct checker signatures in Approvals.`
    );
  };

  const markDrillReconciled = (account: GLAccount) => {
    if (!canWrite) return;
    bankingActions.completeAccountReconciliation(
      account.code,
      session?.user.name || 'Accountant',
      session?.role || 'ACCOUNTANT'
    );
    toast(`Reconciled ${account.code}`, 'success', `${account.name} signed off.`);
    setDrillAccount({ ...account, reconciledAt: new Date().toISOString() });
  };

  const exportTrialBalance = () => {
    downloadCsv(
      'orbi-trial-balance.csv',
      ['Code', 'Account Name', 'Class', 'Normal Side', 'Debit Total', 'Credit Total', 'Effective Balance'],
      store.glAccounts
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((a) => [
          a.code,
          a.name,
          a.accountClass,
          a.normalSide,
          a.debitTotal.toFixed(2),
          a.creditTotal.toFixed(2),
          effectiveBalance(a).toFixed(2),
        ])
    );
  };

  const exportStatements = () => {
    const rows: string[][] = [];
    rows.push(['BALANCE SHEET', '', '', '']);
    (['ASSET', 'LIABILITY', 'EQUITY'] as AccountClass[]).forEach((cls) => {
      store.glAccounts
        .filter((a) => a.accountClass === cls)
        .sort((a, b) => a.code.localeCompare(b.code))
        .forEach((a) => rows.push([cls, a.code, a.name, effectiveBalance(a).toFixed(2)]));
    });
    rows.push(['EQUITY', 'NI', 'Current Period Net Income', totals.netIncome.toFixed(2)]);
    rows.push(['CHECK', '', 'Balance Sheet Delta', totals.bsDelta.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['INCOME STATEMENT', '', '', '']);
    (['REVENUE', 'EXPENSE'] as AccountClass[]).forEach((cls) => {
      store.glAccounts
        .filter((a) => a.accountClass === cls)
        .sort((a, b) => a.code.localeCompare(b.code))
        .forEach((a) => rows.push([cls, a.code, a.name, effectiveBalance(a).toFixed(2)]));
    });
    rows.push(['TOTAL', '', 'Net Operating Income', totals.netIncome.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['CASH FLOWS', '', '', '']);
    rows.push(['OPERATING', '', 'Net Income + Depreciation + WC Adj.', totals.operatingCashFlow.toFixed(2)]);
    rows.push(['INVESTING', '', 'Capital Expenditures (Fixed Assets)', totals.investingCashFlow.toFixed(2)]);
    rows.push(['FINANCING', '', 'Equity & Financing Activities', totals.financingCashFlow.toFixed(2)]);
    rows.push(['TOTAL', '', 'Net Cash Movement (Est.)', totals.netCashChange.toFixed(2)]);
    downloadCsv('orbi-financial-statements.csv', ['Section', 'Code', 'Line Item', 'Amount (USD)'], rows);
  };

  const exportJournalsCsv = () => {
    const rows: (string | number | undefined)[][] = [];
    for (const j of filteredJournals) {
      for (const l of j.lines) {
        rows.push([
          j.id,
          j.date,
          j.reference,
          j.source,
          j.status,
          j.postedBy,
          j.description,
          l.accountCode,
          l.accountName,
          l.debit.toFixed(2),
          l.credit.toFixed(2),
          l.memo || '',
        ]);
      }
    }
    downloadCsv(
      'orbi-journal-history.csv',
      ['Journal ID', 'Date', 'Reference', 'Source', 'Status', 'Posted By', 'Description', 'Account Code', 'Account Name', 'Debit', 'Credit', 'Memo'],
      rows
    );
  };

  const exportDrillCsv = (account: GLAccount) => {
    downloadCsv(
      `orbi-gl-${account.code}-history.csv`,
      ['Date', 'Journal ID', 'Reference', 'Source', 'Status', 'Description', 'Memo', 'Debit', 'Credit', 'Running Activity'],
      drillEntries.map((r) => [
        r.date,
        r.journalId,
        r.reference,
        r.source,
        r.status,
        r.description,
        r.memo || '',
        r.debit.toFixed(2),
        r.credit.toFixed(2),
        r.running.toFixed(2),
      ])
    );
  };

  const pendingJournalsCount = store.journals.filter((j) => j.status === 'PENDING_APPROVAL').length;
  const unreconCount = store.bankStatementLines.filter((l) => l.status === 'UNMATCHED').length;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Accounting & General Ledger"
        subtitle="Full institutional double-entry accounting: GL, AP/AR sub-ledgers, bank reconciliation, fixed assets, budgets, tax compliance, fiscal close, and recurring journals."
        actions={
          <>
            {tab === 'statements' ? (
              <ExportButton onClick={exportStatements} label="Export Statements" />
            ) : tab === 'journals' ? (
              <ExportButton onClick={exportJournalsCsv} label="Export History" />
            ) : (
              <ExportButton onClick={exportTrialBalance} label="Export Trial Balance" />
            )}
            {tab === 'coa' && canWrite && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={openNewAccountModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New GL Account
              </motion.button>
            )}
            {canWrite ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Journal Entry
              </motion.button>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                Read-only ledger access
              </div>
            )}
          </>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Total Assets (Net)"
            value={
              balancesHidden ? (
                '••••••'
              ) : (
                <AnimatedNumber value={totals.assets} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta="Cash, AR & fixed assets net of depr."
            onClick={() => {
              setStatementFocus('balance-sheet');
              setTab('statements');
            }}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Net Income (YTD)"
            value={
              balancesHidden ? (
                '••••••'
              ) : (
                <AnimatedNumber value={totals.netIncome} format={(v) => formatMoney(v, 'USD', true)} />
              )
            }
            meta={
              balancesHidden
                ? `Margin ${totals.operatingMargin.toFixed(1)}%`
                : `Margin ${totals.operatingMargin.toFixed(1)}% · Rev ${formatMoney(totals.revenue, 'USD', true)}`
            }
            tone={totals.netIncome >= 0 ? 'success' : 'danger'}
            onClick={() => {
              setStatementFocus('income-statement');
              setTab('statements');
            }}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Open AR / AP"
            value={
              balancesHidden
                ? '•••• / ••••'
                : `${formatMoney(totals.openAr, 'USD', true)} / ${formatMoney(totals.openAp, 'USD', true)}`
            }
            meta={`${unreconCount} unmatched bank feed items`}
            onClick={() => setTab('ar')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Trial Balance Integrity"
            value={totals.isBalanced ? 'Balanced' : 'Variance'}
            meta={
              balancesHidden
                ? 'Amounts hidden'
                : `Δ ${formatMoney(Math.abs(totals.totalDebits - totals.totalCredits))} · BS Δ ${formatMoney(Math.abs(totals.bsDelta))}`
            }
            tone={totals.isBalanced && Math.abs(totals.bsDelta) < 0.01 ? 'success' : 'danger'}
            onClick={() => setTab('trial-balance')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Two-tier Clean Module Navigation */}
      <div className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <SegmentedTabs<AccountingGroup>
            layoutId="accountingGroupTabs"
            value={activeGroup}
            onChange={(g) => setTab(GROUP_TABS[g][0].value)}
            tabs={[
              { value: 'ledger', label: 'Ledger & Statements', count: pendingJournalsCount || undefined },
              { value: 'subledgers', label: 'AP & AR Sub-Ledgers' },
              { value: 'ops', label: 'Reconcile & Assets', count: unreconCount || undefined },
              { value: 'planning', label: 'Budgets, Tax & Close' },
            ]}
          />

          <div className="flex items-center gap-2.5 flex-wrap">
            {tab === 'coa' && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value as AccountClass | 'ALL')}
                aria-label="Filter account class"
                className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              >
                <option value="ALL">All classes</option>
                <option value="ASSET">Assets (1000s)</option>
                <option value="LIABILITY">Liabilities (2000s)</option>
                <option value="EQUITY">Equity (3000s)</option>
                <option value="REVENUE">Revenue (4000s)</option>
                <option value="EXPENSE">Expenses (5000s)</option>
              </select>
            )}
            {tab === 'journals' && (
              <>
                <select
                  value={journalStatusFilter}
                  onChange={(e) => setJournalStatusFilter(e.target.value as 'ALL' | JournalEntry['status'])}
                  aria-label="Filter journal status"
                  className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                >
                  <option value="ALL">All statuses</option>
                  <option value="POSTED">Posted</option>
                  <option value="PENDING_APPROVAL">Pending approval</option>
                  <option value="REVERSED">Reversed</option>
                </select>
                <select
                  value={journalSourceFilter}
                  onChange={(e) => setJournalSourceFilter(e.target.value as 'ALL' | JournalEntry['source'])}
                  aria-label="Filter journal source"
                  className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                >
                  <option value="ALL">All sources</option>
                  <option value="MANUAL">Manual</option>
                  <option value="SETTLEMENT">Settlement</option>
                  <option value="FX_CONVERSION">FX Conversion</option>
                  <option value="FEE_ENGINE">Fee Engine</option>
                  <option value="REVERSAL">Reversal</option>
                </select>
              </>
            )}
            {(tab === 'coa' || tab === 'journals') && (
              <TableSearchInput value={search} onChange={setSearch} placeholder="Search code, account, entry…" />
            )}
          </div>
        </div>

        {/* Animated Hairline Sub-tab Strip */}
        <div className="flex items-center gap-1 border-b border-[var(--color-orbi-border)] overflow-x-auto">
          {GROUP_TABS[activeGroup].map((item) => {
            const isActive = tab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={clsx(
                  'relative px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors',
                  isActive
                    ? 'text-[var(--color-orbi-accent)]'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                {item.label}
                {item.value === 'journals' && pendingJournalsCount > 0 && (
                  <span className="ml-1.5 font-numeric text-[11px] text-[var(--color-orbi-warning)]">
                    {pendingJournalsCount}
                  </span>
                )}
                {isActive && (
                  <motion.span
                    layoutId="accountingSubTabLine"
                    transition={{ duration: 0.22, ease: ORBI_EASE }}
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-[var(--color-orbi-accent)] rounded-t"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Active Tab Surface */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2, ease: ORBI_EASE }}
          className="space-y-5"
        >
      {/* Chart of Accounts */}
      {tab === 'coa' && (
        <div className="space-y-4">
          {/* Interactive Ledger Class Mix Strip */}
          <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Account Structure</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Click any class below to filter the Chart of Accounts ({store.glAccounts.length} GL codes)
                </p>
              </div>
              {classFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setClassFilter('ALL')}
                  className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                >
                  Show all classes
                </button>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px]">
              {coaSummary.buckets.map((b) => {
                const color = isDark ? CLASS_META[b.cls].colorDark : CLASS_META[b.cls].colorLight;
                const dimmed = classFilter !== 'ALL' && classFilter !== b.cls;
                return (
                  <motion.button
                    key={b.cls}
                    type="button"
                    onClick={() => setClassFilter(classFilter === b.cls ? 'ALL' : b.cls)}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1, opacity: dimmed ? 0.28 : 1 }}
                    transition={{ duration: 0.4, ease: ORBI_EASE }}
                    style={{
                      flexGrow: Math.max(0.5, b.absTotal / coaSummary.grandAbs),
                      backgroundColor: color,
                      transformOrigin: 'left center',
                    }}
                    title={`${CLASS_META[b.cls].label}: ${b.count} accounts`}
                    className="h-full first:rounded-l-full last:rounded-r-full transition-opacity cursor-pointer"
                  />
                );
              })}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {coaSummary.buckets.map((b) => {
                const active = classFilter === b.cls;
                const color = isDark ? CLASS_META[b.cls].colorDark : CLASS_META[b.cls].colorLight;
                return (
                  <button
                    key={b.cls}
                    type="button"
                    onClick={() => setClassFilter(active ? 'ALL' : b.cls)}
                    className={clsx(
                      'text-left p-3 rounded-xl border transition-all',
                      active
                        ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/5'
                        : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 hover:border-[var(--color-orbi-border-strong)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                        {CLASS_META[b.cls].short}
                      </span>
                      <span className="font-numeric">{b.count}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold font-numeric text-[var(--color-orbi-text)] truncate">
                      {maskMoney(formatMoney(Math.abs(b.netTotal), 'USD', true))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3 px-5">Code</th>
                    <th className="py-3 px-4">Account Name</th>
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4">Reconciled</th>
                    <th className="py-3 px-4 text-right">Debit Activity</th>
                    <th className="py-3 px-4 text-right">Credit Activity</th>
                    <th className="py-3 px-4 text-right">Net Balance</th>
                    <th className="py-3 px-5 text-right">Ledger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                  {filteredAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-5 text-center text-xs text-[var(--color-orbi-text-muted)]">
                        No GL accounts match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((acc) => {
                      const isContra =
                        (acc.accountClass === 'ASSET' && acc.normalSide === 'CREDIT') ||
                        ((acc.accountClass === 'LIABILITY' || acc.accountClass === 'EQUITY') && acc.normalSide === 'DEBIT');
                      const classBucket = coaSummary.buckets.find((b) => b.cls === acc.accountClass);
                      const barPct = classBucket ? Math.max(4, Math.min(100, (Math.abs(acc.balance) / classBucket.maxAbs) * 100)) : 4;
                      const barColor = isDark ? CLASS_META[acc.accountClass].colorDark : CLASS_META[acc.accountClass].colorLight;
                      return (
                        <tr
                          key={acc.code}
                          onClick={() => setDrillAccount(acc)}
                          className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-5 font-numeric text-xs font-medium text-[var(--color-orbi-accent)] whitespace-nowrap">
                            {acc.code}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">
                              {acc.name}
                            </span>
                            {acc.isControlAccount && (
                              <span className="ml-2 text-[11px] text-[var(--color-orbi-text-muted)]">· Control</span>
                            )}
                            {isContra && (
                              <span className="ml-2 text-[11px] text-[var(--color-orbi-warning)]">· Contra</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                            <span>{acc.accountClass.charAt(0) + acc.accountClass.slice(1).toLowerCase()}</span>
                            <span className="text-[var(--color-orbi-text-muted)] ml-1.5 text-[11px]">
                              {acc.normalSide === 'DEBIT' ? 'DR' : 'CR'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                            {acc.reconciledAt ? formatRelativeTime(acc.reconciledAt) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                            {maskMoney(formatMoney(acc.debitTotal, acc.currency))}
                          </td>
                          <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                            {maskMoney(formatMoney(acc.creditTotal, acc.currency))}
                          </td>
                          <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                            <div>
                              {maskMoney(
                                isContra ? `(${formatMoney(acc.balance, acc.currency)})` : formatMoney(acc.balance, acc.currency)
                              )}
                            </div>
                            <div className="mt-1 ml-auto w-16 h-1 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ width: `${barPct}%`, backgroundColor: barColor }}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDrillAccount(acc);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              History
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
      )}

      {/* Journal Entries — Modern Chronological Timeline History */}
      {tab === 'journals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-orbi-text)]">
                <Clock className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                {filteredJournals.length} journal {filteredJournals.length === 1 ? 'entry' : 'entries'}
              </span>
              <span className="text-[var(--color-orbi-text-muted)]">·</span>
              <span className="text-[var(--color-orbi-text-muted)]">
                Total posted volume{' '}
                <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                  {maskMoney(formatMoney(filteredJournalVolume))}
                </span>
              </span>
              {(journalStatusFilter !== 'ALL' || journalSourceFilter !== 'ALL' || search.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setJournalStatusFilter('ALL');
                    setJournalSourceFilter('ALL');
                    setSearch('');
                  }}
                  className="font-medium text-[var(--color-orbi-accent)] hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
            {filteredJournals.length > 0 && (
              <button
                type="button"
                onClick={toggleAllJournals}
                className="font-medium text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)] transition-colors whitespace-nowrap"
              >
                {allFilteredExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            )}
          </div>

          {filteredJournals.length === 0 ? (
            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
              No journal entries match the current filter.
            </div>
          ) : (
            <div className="space-y-6">
              {journalGroups.map((group) => {
                let runningIndex = 0;
                return (
                  <div key={group.key} className="space-y-3">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-semibold text-[var(--color-orbi-text)]">{group.heading}</span>
                        <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                          {group.entries.length} {group.entries.length === 1 ? 'posting' : 'postings'}
                        </span>
                      </div>
                      <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                        Day volume {maskMoney(formatMoney(group.volume))}
                      </span>
                    </div>

                    <div className="relative pl-6 sm:pl-7 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-4 before:bottom-4 before:w-[1.5px] before:bg-[var(--color-orbi-border)]">
                      {group.entries.map((entry) => {
                        const globalIdx = filteredJournals.findIndex((x) => x.id === entry.id);
                        const idxForDefault = globalIdx >= 0 ? globalIdx : runningIndex++;
                        const expanded = isJournalExpanded(entry.id, idxForDefault);
                        const total = entry.lines.reduce((s, l) => s + l.debit, 0);
                        const nodeColor =
                          entry.status === 'POSTED'
                            ? 'bg-[var(--color-orbi-success)]'
                            : entry.status === 'PENDING_APPROVAL'
                            ? 'bg-[var(--color-orbi-warning)]'
                            : 'bg-[var(--color-orbi-danger)]';

                        return (
                          <div key={entry.id} className="relative">
                            <span
                              className={clsx(
                                'absolute -left-[20px] sm:-left-[24px] top-5 w-2.5 h-2.5 rounded-full ring-4 ring-[var(--color-orbi-bg)]',
                                nodeColor
                              )}
                            />
                            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden transition-colors hover:border-[var(--color-orbi-border-strong)]">
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => toggleJournal(entry.id, expanded)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleJournal(entry.id, expanded);
                                  }
                                }}
                                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none"
                              >
                                <div className="min-w-0 flex items-start gap-2.5">
                                  <span className="mt-1 text-[var(--color-orbi-text-muted)] shrink-0">
                                    {expanded ? (
                                      <ChevronDown className="w-4 h-4" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)] flex-wrap">
                                      <CopyId value={entry.id} />
                                      <span>·</span>
                                      <span className="font-mono">{entry.reference}</span>
                                      <span>·</span>
                                      <span>{entry.source.replace(/_/g, ' ')}</span>
                                      <span>·</span>
                                      <span>{formatDateTime(entry.postedAt)}</span>
                                      <span>·</span>
                                      <span>By {entry.postedBy}</span>
                                    </div>
                                    <h3 className="mt-1 text-sm font-semibold text-[var(--color-orbi-text)]">
                                      {entry.description}
                                    </h3>
                                    {!expanded && (
                                      <div className="mt-1 text-[11px] text-[var(--color-orbi-text-muted)] font-mono truncate">
                                        {entry.lines.map((l) => `${l.accountCode}`).join(' · ')} ({entry.lines.length} lines)
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <div
                                  className="flex items-center gap-3 shrink-0 flex-wrap pl-6 sm:pl-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="text-right">
                                    <div className="text-sm font-numeric font-semibold text-[var(--color-orbi-text)]">
                                      {maskMoney(formatMoney(total, entry.currency))}
                                    </div>
                                    <StatusText status={entry.status} />
                                  </div>
                                  {canWrite && entry.status === 'PENDING_APPROVAL' && (
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.97 }}
                                      onClick={() => approveJournal(entry)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Approve & Post
                                    </motion.button>
                                  )}
                                  {canWrite && entry.status === 'POSTED' && entry.source !== 'REVERSAL' && (
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.97 }}
                                      onClick={() => reverseJournal(entry)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border-strong)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Reverse
                                    </motion.button>
                                  )}
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {expanded && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2, ease: ORBI_EASE }}
                                    className="overflow-hidden border-t border-[var(--color-orbi-border)]"
                                  >
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[var(--color-orbi-text-muted)]">
                                            <th className="py-2 px-5 font-medium">Account (click to inspect)</th>
                                            <th className="py-2 px-4 font-medium">Line Memo</th>
                                            <th className="py-2 px-4 text-right font-medium">Debit</th>
                                            <th className="py-2 px-5 text-right font-medium">Credit</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--color-orbi-border)]">
                                          {entry.lines.map((line, i) => (
                                            <tr
                                              key={`${entry.id}-${i}`}
                                              onClick={() => openAccountByCode(line.accountCode)}
                                              className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors"
                                            >
                                              <td className="py-2.5 px-5 text-[var(--color-orbi-text)]">
                                                <span className="font-mono text-[var(--color-orbi-accent)] mr-2">
                                                  {line.accountCode}
                                                </span>
                                                {line.accountName}
                                              </td>
                                              <td className="py-2.5 px-4 text-[var(--color-orbi-text-muted)]">
                                                {line.memo || '—'}
                                              </td>
                                              <td className="py-2.5 px-4 text-right font-numeric text-[var(--color-orbi-text)] whitespace-nowrap">
                                                {line.debit > 0 ? maskMoney(formatMoney(line.debit, entry.currency)) : '—'}
                                              </td>
                                              <td className="py-2.5 px-5 text-right font-numeric text-[var(--color-orbi-text)] whitespace-nowrap">
                                                {line.credit > 0 ? maskMoney(formatMoney(line.credit, entry.currency)) : '—'}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Trial Balance */}
      {tab === 'trial-balance' && (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--color-orbi-surface-elevated)]/70">
            <div className="space-y-1">
              <div className="text-xs font-medium text-[var(--color-orbi-text)]">
                Adjusted Trial Balance
              </div>
              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                Click any class header to fold or any account row to inspect posting history
              </div>
            </div>
            <div className="flex items-center gap-4 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const anyOpen = trialBalanceGroups.some((g) => !collapsedTbGroups[g.cls]);
                  const next: Record<string, boolean> = {};
                  trialBalanceGroups.forEach((g) => {
                    next[g.cls] = anyOpen;
                  });
                  setCollapsedTbGroups(next);
                }}
                className="text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)] transition-colors whitespace-nowrap"
              >
                {trialBalanceGroups.some((g) => !collapsedTbGroups[g.cls]) ? 'Collapse groups' : 'Expand groups'}
              </button>
              <div
                className={clsx(
                  'inline-flex items-center gap-1.5 text-xs font-numeric font-semibold',
                  totals.isBalanced ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]'
                )}
              >
                <Scale className="w-3.5 h-3.5" />
                {balancesHidden
                  ? totals.isBalanced
                    ? 'Balanced'
                    : 'Variance'
                  : `Δ Debits − Credits = ${formatMoney(totals.totalDebits - totals.totalCredits)}`}
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-5">Code</th>
                  <th className="py-3 px-4">GL Account</th>
                  <th className="py-3 px-4 text-right">Cumulative Debits</th>
                  <th className="py-3 px-4 text-right">Cumulative Credits</th>
                  <th className="py-3 px-5 text-right">Effective Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {trialBalanceGroups.map((group) => {
                  const collapsed = Boolean(collapsedTbGroups[group.cls]);
                  return (
                    <React.Fragment key={group.cls}>
                      <tr
                        onClick={() =>
                          setCollapsedTbGroups((prev) => ({ ...prev, [group.cls]: !prev[group.cls] }))
                        }
                        className="bg-[var(--color-orbi-surface-elevated)]/60 hover:bg-[var(--color-orbi-surface-elevated)] cursor-pointer transition-colors"
                      >
                        <td colSpan={2} className="py-2.5 px-5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-orbi-text-secondary)]">
                          <span className="inline-flex items-center gap-1.5">
                            {collapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            {group.cls}
                            <span className="font-numeric font-normal text-[var(--color-orbi-text-muted)]">
                              ({group.items.length})
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text-secondary)]">
                          {maskMoney(formatMoney(group.debitSum))}
                        </td>
                        <td className="py-2.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text-secondary)]">
                          {maskMoney(formatMoney(group.creditSum))}
                        </td>
                        <td className="py-2.5 px-5 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)]">
                          {maskMoney(formatMoney(group.balanceSum))}
                        </td>
                      </tr>
                      {!collapsed &&
                        group.items.map((a) => {
                          const eff = effectiveBalance(a);
                          return (
                            <tr
                              key={a.code}
                              onClick={() => setDrillAccount(a)}
                              className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                            >
                              <td className="py-2.5 px-5 font-numeric text-xs text-[var(--color-orbi-accent)]">{a.code}</td>
                              <td className="py-2.5 px-4 text-[var(--color-orbi-text)] text-xs group-hover:text-[var(--color-orbi-accent)] transition-colors">
                                {a.name}
                              </td>
                              <td className="py-2.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)]">
                                {maskMoney(formatMoney(a.debitTotal))}
                              </td>
                              <td className="py-2.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)]">
                                {maskMoney(formatMoney(a.creditTotal))}
                              </td>
                              <td className="py-2.5 px-5 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)]">
                                {maskMoney(eff < 0 ? `(${formatMoney(Math.abs(eff))})` : formatMoney(eff))}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface-elevated)] font-semibold text-sm">
                  <td colSpan={2} className="py-3.5 px-5 text-[var(--color-orbi-text)]">
                    Trial Balance Totals
                  </td>
                  <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text)]">
                    {maskMoney(formatMoney(totals.totalDebits))}
                  </td>
                  <td className="py-3.5 px-4 text-right font-numeric text-[var(--color-orbi-text)]">
                    {maskMoney(formatMoney(totals.totalCredits))}
                  </td>
                  <td className="py-3.5 px-5 text-right font-numeric text-[var(--color-orbi-success)]">
                    {balancesHidden ? '••••••' : `Δ ${formatMoney(Math.abs(totals.totalDebits - totals.totalCredits))}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Financial Statements (4 core statements) */}
      {tab === 'statements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs<StatementFocus>
              layoutId="statementFocusTabs"
              value={statementFocus}
              onChange={setStatementFocus}
              tabs={[
                { value: 'all', label: 'All 4 Statements' },
                { value: 'balance-sheet', label: 'Balance Sheet' },
                { value: 'income-statement', label: 'Income Statement' },
                { value: 'cash-flows', label: 'Cash Flows' },
                { value: 'equity', label: 'Equity Roll-Forward' },
              ]}
            />
            <span className="text-xs text-[var(--color-orbi-text-muted)]">
              Click any GL line item to inspect its posting history
            </span>
          </div>

          <div className={clsx('grid grid-cols-1 gap-5', statementFocus === 'all' && 'lg:grid-cols-2')}>
            {/* Balance Sheet */}
            {(statementFocus === 'all' || statementFocus === 'balance-sheet') && (
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">Balance Sheet</h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      As of {new Date().toLocaleDateString('en-US', { dateStyle: 'long' })}
                    </p>
                  </div>
                  <span
                    className={clsx(
                      'text-xs font-numeric font-semibold whitespace-nowrap',
                      Math.abs(totals.bsDelta) < 0.01 ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]'
                    )}
                  >
                    {balancesHidden
                      ? Math.abs(totals.bsDelta) < 0.01
                        ? 'Balanced'
                        : 'Variance'
                      : Math.abs(totals.bsDelta) < 0.01
                      ? 'Balanced · Δ $0.00'
                      : `Δ ${formatMoney(totals.bsDelta)}`}
                  </span>
                </div>

                {/* Assets vs Claims visual bar */}
                <div className="h-2 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.45, ease: ORBI_EASE }}
                    style={{ flexGrow: Math.max(1, Math.abs(totals.liabilities)), transformOrigin: 'left center' }}
                    className="h-full bg-amber-500 rounded-l-full"
                    title="Total Liabilities"
                  />
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.45, delay: 0.06, ease: ORBI_EASE }}
                    style={{ flexGrow: Math.max(0.5, Math.abs(totals.equity + totals.netIncome)), transformOrigin: 'left center' }}
                    className="h-full bg-[var(--color-orbi-accent)] rounded-r-full"
                    title="Equity & Current Period Earnings"
                  />
                </div>

                {(['ASSET', 'LIABILITY', 'EQUITY'] as AccountClass[]).map((cls) => {
                  const items = store.glAccounts
                    .filter((a) => a.accountClass === cls)
                    .sort((a, b) => a.code.localeCompare(b.code));
                  const total = items.reduce((s, a) => s + effectiveBalance(a), 0);
                  return (
                    <div key={cls} className="space-y-1">
                      <div className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] border-b border-[var(--color-orbi-border)] pb-1 mb-1">
                        {cls === 'ASSET' ? 'Assets' : cls === 'LIABILITY' ? 'Liabilities' : 'Equity'}
                      </div>
                      {items.map((a) => {
                        const eff = effectiveBalance(a);
                        return (
                          <button
                            key={a.code}
                            type="button"
                            onClick={() => setDrillAccount(a)}
                            className="w-full flex items-center justify-between text-xs gap-4 px-2 py-1 -mx-2 rounded-lg hover:bg-[var(--color-orbi-surface-hover)] transition-colors text-left group"
                          >
                            <span className="text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-accent)] truncate flex items-center gap-1">
                              {a.code} · {a.name}
                              <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                            </span>
                            <span className="font-numeric text-[var(--color-orbi-text)] shrink-0">
                              {maskMoney(eff < 0 ? `(${formatMoney(Math.abs(eff))})` : formatMoney(eff))}
                            </span>
                          </button>
                        );
                      })}
                      {cls === 'EQUITY' && (
                        <div className="flex items-center justify-between text-xs gap-4 py-1">
                          <span className="text-[var(--color-orbi-text-muted)]">Current Period Net Income</span>
                          <span className="font-numeric text-[var(--color-orbi-success)] shrink-0">
                            {maskMoney(formatMoney(totals.netIncome))}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-orbi-text)] pt-1.5">
                        <span>
                          {cls === 'ASSET'
                            ? 'Total Assets (Net)'
                            : cls === 'LIABILITY'
                              ? 'Total Liabilities'
                              : 'Total Equity & Current Earnings'}
                        </span>
                        <span className="font-numeric">
                          {maskMoney(formatMoney(cls === 'EQUITY' ? total + totals.netIncome : total))}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div className="pt-3 border-t-2 border-[var(--color-orbi-border-strong)] flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--color-orbi-text)]">
                    Total Liabilities + Equity + Net Income
                  </span>
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {maskMoney(formatMoney(totals.liabilities + totals.equity + totals.netIncome))}
                  </span>
                </div>
              </section>
            )}

            {/* Income Statement */}
            {(statementFocus === 'all' || statementFocus === 'income-statement') && (
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">Income Statement (P&L)</h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      Operating revenue versus clearing, depreciation & vendor expenses
                    </p>
                  </div>
                  <span className="text-xs font-numeric font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                    Operating Margin {totals.operatingMargin.toFixed(1)}%
                  </span>
                </div>

                {/* Margin proportion bar */}
                <div className="h-2 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden flex gap-[2px]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.45, ease: ORBI_EASE }}
                    style={{ flexGrow: Math.max(0.5, Math.abs(totals.expenses)), transformOrigin: 'left center' }}
                    className="h-full bg-slate-400/70 dark:bg-slate-600 rounded-l-full"
                    title="Operating Expenses"
                  />
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.45, delay: 0.06, ease: ORBI_EASE }}
                    style={{ flexGrow: Math.max(0.5, Math.max(0, totals.netIncome)), transformOrigin: 'left center' }}
                    className="h-full bg-[var(--color-orbi-success)] rounded-r-full"
                    title="Net Operating Income"
                  />
                </div>

                {(['REVENUE', 'EXPENSE'] as AccountClass[]).map((cls) => {
                  const items = store.glAccounts
                    .filter((a) => a.accountClass === cls)
                    .sort((a, b) => a.code.localeCompare(b.code));
                  const total = items.reduce((s, a) => s + effectiveBalance(a), 0);
                  return (
                    <div key={cls} className="space-y-1">
                      <div className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] border-b border-[var(--color-orbi-border)] pb-1 mb-1">
                        {cls === 'REVENUE' ? 'Operating Revenue' : 'Operating & Provision Expenses'}
                      </div>
                      {items.map((a) => (
                        <button
                          key={a.code}
                          type="button"
                          onClick={() => setDrillAccount(a)}
                          className="w-full flex items-center justify-between text-xs gap-4 px-2 py-1 -mx-2 rounded-lg hover:bg-[var(--color-orbi-surface-hover)] transition-colors text-left group"
                        >
                          <span className="text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-accent)] truncate flex items-center gap-1">
                            {a.code} · {a.name}
                            <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                          </span>
                          <span className="font-numeric text-[var(--color-orbi-text)] shrink-0">
                            {maskMoney(formatMoney(effectiveBalance(a)))}
                          </span>
                        </button>
                      ))}
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-orbi-text)] pt-1.5">
                        <span>Total {cls === 'REVENUE' ? 'Revenue' : 'Expenses'}</span>
                        <span className="font-numeric">{maskMoney(formatMoney(total))}</span>
                      </div>
                    </div>
                  );
                })}
                <div className="pt-4 border-t-2 border-[var(--color-orbi-border-strong)] flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--color-orbi-text)]">Net Operating Income</span>
                  <span
                    className={clsx(
                      'text-lg font-numeric font-semibold',
                      totals.netIncome >= 0 ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]'
                    )}
                  >
                    {maskMoney(formatMoney(totals.netIncome))}
                  </span>
                </div>
              </section>
            )}

            {/* Statement of Cash Flows */}
            {(statementFocus === 'all' || statementFocus === 'cash-flows') && (
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">Statement of Cash Flows</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Indirect method derived from Net Income, non-cash depreciation, working capital & CapEx
                  </p>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="font-semibold text-[var(--color-orbi-text-secondary)] border-b border-[var(--color-orbi-border)] pb-1">
                    Operating Activities
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Net Operating Income</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(totals.netIncome))}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Add-back: Non-Cash Depreciation (5040)</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(totals.deprecExpense))}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Working Capital Changes (AP / AR)</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">
                      {maskMoney(formatMoney(totals.operatingCashFlow - totals.netIncome - totals.deprecExpense))}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold pt-1">
                    <span className="text-[var(--color-orbi-text)]">Net Cash from Operating Activities</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(totals.operatingCashFlow))}</span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="font-semibold text-[var(--color-orbi-text-secondary)] border-b border-[var(--color-orbi-border)] pb-1">
                    Investing & Financing Activities
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Fixed Asset Capital Additions</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">
                      {maskMoney(`(${formatMoney(Math.abs(totals.investingCashFlow))})`)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Equity & Debt Financing Net</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(totals.financingCashFlow))}</span>
                  </div>
                </div>

                <div className="pt-3 border-t-2 border-[var(--color-orbi-border-strong)] flex items-center justify-between text-xs font-semibold">
                  <span className="text-[var(--color-orbi-text)]">Cash & Equivalents on Balance Sheet</span>
                  <span className="font-numeric text-sm text-[var(--color-orbi-accent)]">{maskMoney(formatMoney(totals.totalCash))}</span>
                </div>
              </section>
            )}

            {/* Statement of Changes in Equity */}
            {(statementFocus === 'all' || statementFocus === 'equity') && (
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">Statement of Changes in Equity</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Roll-forward of contributed capital, retained earnings & current period surplus
                  </p>
                </div>
                <div className="space-y-1.5 text-xs">
                  {store.glAccounts
                    .filter((a) => a.accountClass === 'EQUITY')
                    .sort((a, b) => a.code.localeCompare(b.code))
                    .map((eq) => (
                      <button
                        key={eq.code}
                        type="button"
                        onClick={() => setDrillAccount(eq)}
                        className="w-full flex items-center justify-between gap-4 px-2 py-1 -mx-2 rounded-lg hover:bg-[var(--color-orbi-surface-hover)] transition-colors text-left group"
                      >
                        <span className="text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-accent)] flex items-center gap-1">
                          {eq.code} · {eq.name}
                          <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </span>
                        <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(effectiveBalance(eq)))}</span>
                      </button>
                    ))}
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--color-orbi-border)]">
                    <span className="text-[var(--color-orbi-text-secondary)] font-medium">Opening / Base Equity</span>
                    <span className="font-numeric font-medium text-[var(--color-orbi-text)]">{maskMoney(formatMoney(totals.equity))}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Add: Current Period Net Income</span>
                    <span className="font-numeric text-[var(--color-orbi-success)]">{maskMoney(formatMoney(totals.netIncome))}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--color-orbi-text-muted)]">Less: Dividends / Distributions Declared</span>
                    <span className="font-numeric text-[var(--color-orbi-text)]">{maskMoney(formatMoney(0))}</span>
                  </div>
                </div>
                <div className="pt-3 border-t-2 border-[var(--color-orbi-border-strong)] flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--color-orbi-text)]">Ending Total Equity</span>
                  <span className="text-lg font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {maskMoney(formatMoney(totals.equity + totals.netIncome))}
                  </span>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Sub-Ledger & Operations Panels */}
      {tab === 'ap' && <AccountsPayablePanel />}
      {tab === 'ar' && <AccountsReceivablePanel />}
      {tab === 'reconciliation' && <ReconciliationPanel />}
      {tab === 'assets' && <FixedAssetsPanel />}
      {tab === 'budgets' && <BudgetsPanel />}
      {tab === 'tax' && <TaxCompliancePanel />}
      {tab === 'periods' && <FiscalClosePanel />}
      {tab === 'recurring' && <RecurringJournalsPanel />}
        </motion.div>
      </AnimatePresence>

      {/* Account Ledger Drill-Down Modal */}
      <AnimatePresence>
        {drillAccount && (
          <motion.div
            key="drill-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[3px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setDrillAccount(null);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.2, ease: ORBI_EASE }}
              className="w-full max-w-4xl max-h-[86vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-[var(--color-orbi-accent)]">
                    GL {drillAccount.code} · {drillAccount.accountClass} · Normal {drillAccount.normalSide}
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--color-orbi-text)] mt-0.5">{drillAccount.name}</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Current balance:{' '}
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      {maskMoney(formatMoney(drillAccount.balance, drillAccount.currency))}
                    </span>{' '}
                    · Last reconciled {formatDateTime(drillAccount.reconciledAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {drillEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => exportDrillCsv(drillAccount)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border-strong)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CSV
                    </button>
                  )}
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => markDrillReconciled(drillAccount)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Reconciled
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDrillAccount(null)}
                    className="p-1.5 rounded-xl text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {drillSparkline.length >= 2 && !balancesHidden && (
                <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40">
                  <div className="flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)] mb-1">
                    <span>Running activity trajectory ({drillSparkline.length} postings)</span>
                    <span className="font-numeric font-medium text-[var(--color-orbi-text)]">
                      Net Δ {formatMoney(drillSparkline[drillSparkline.length - 1].running, drillAccount.currency)}
                    </span>
                  </div>
                  <div className="h-[110px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={drillSparkline} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="drillSparkFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isDark ? '#3B82F6' : '#0B57D0'} stopOpacity={0.22} />
                            <stop offset="95%" stopColor={isDark ? '#3B82F6' : '#0B57D0'} stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="shortDate"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 10 }}
                        />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isDark ? '#0F1520' : '#FFFFFF',
                            borderColor: isDark ? 'rgba(148,163,184,0.2)' : '#E5E8EE',
                            borderRadius: '10px',
                            fontSize: '11px',
                            color: isDark ? '#F1F5F9' : '#0F172A',
                          }}
                          formatter={(val: any) => [formatMoney(Number(val), drillAccount.currency), 'Cumulative Δ']}
                          labelFormatter={(_, payload) => payload?.[0]?.payload?.label || ''}
                        />
                        <Area
                          type="monotone"
                          dataKey="running"
                          stroke={isDark ? '#3B82F6' : '#0B57D0'}
                          strokeWidth={2}
                          fill="url(#drillSparkFill)"
                          animationDuration={350}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto">
                {drillEntries.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No individual journal postings found in the current ledger history for GL {drillAccount.code}. Opening balance is reflected in the cumulative Trial Balance.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)]">
                        <th className="py-2.5 px-5 font-medium">Date</th>
                        <th className="py-2.5 px-4 font-medium">Journal</th>
                        <th className="py-2.5 px-4 font-medium">Description / Memo</th>
                        <th className="py-2.5 px-4 text-right font-medium">Debit</th>
                        <th className="py-2.5 px-4 text-right font-medium">Credit</th>
                        <th className="py-2.5 px-5 text-right font-medium">Running Δ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-orbi-border)]">
                      {drillEntries.map((row, idx) => (
                        <tr key={`${row.journalId}-${idx}`} className="hover:bg-[var(--color-orbi-surface-hover)]">
                          <td className="py-2.5 px-5 font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">{row.date}</td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <CopyId value={row.journalId} />
                            <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">
                              {row.source.replace(/_/g, ' ')}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-[var(--color-orbi-text)]">
                            <div>{row.description}</div>
                            {row.memo && <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{row.memo}</div>}
                          </td>
                          <td className="py-2.5 px-4 text-right font-numeric text-[var(--color-orbi-text)] whitespace-nowrap">
                            {row.debit > 0 ? maskMoney(formatMoney(row.debit, drillAccount.currency)) : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-numeric text-[var(--color-orbi-text)] whitespace-nowrap">
                            {row.credit > 0 ? maskMoney(formatMoney(row.credit, drillAccount.currency)) : '—'}
                          </td>
                          <td
                            className={clsx(
                              'py-2.5 px-5 text-right font-numeric font-medium whitespace-nowrap',
                              row.running > 0
                                ? 'text-[var(--color-orbi-success)]'
                                : row.running < 0
                                ? 'text-[var(--color-orbi-danger)]'
                                : 'text-[var(--color-orbi-text)]'
                            )}
                          >
                            {maskMoney(formatMoney(row.running, drillAccount.currency))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Wide Journal Entry Composer */}
      <AnimatePresence>
      {drawerOpen && (
        <motion.div
          key="composer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: ORBI_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[3px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <motion.form
            onSubmit={submitJournal}
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Post Balanced Journal Entry</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Double-entry lines must balance exactly (Total Debits = Total Credits).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) applyTemplate(e.target.value);
                  }}
                  aria-label="Apply adjusting entry template"
                  className="h-8 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)]"
                >
                  <option value="">Adjusting template…</option>
                  {ADJUSTING_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">Reference</label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="e.g. ADJ-2026-014"
                    className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] font-mono focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">Source Module</label>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value as JournalEntry['source'])}
                    className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    <option value="MANUAL">Manual Accounting Adjustment</option>
                    <option value="SETTLEMENT">Settlement Reconciliation</option>
                    <option value="FX_CONVERSION">FX Spread Adjustment</option>
                    <option value="FEE_ENGINE">Fee Correction</option>
                    <option value="REVERSAL">Reversal Entry</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">Posting Mode</label>
                  <select
                    value={stageAsPending ? 'stage' : 'post'}
                    onChange={(e) => setStageAsPending(e.target.value === 'stage')}
                    className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    <option value="post">Post Immediately</option>
                    <option value="stage">Stage for Approval</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">Description *</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="Describe the accounting purpose and supporting reference…"
                  className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--color-orbi-text-secondary)]">Journal Lines</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, { accountCode: '1010', debit: '', credit: '', memo: '' }])}
                    className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    + Add line
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.accountCode}
                      onChange={(e) =>
                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, accountCode: e.target.value } : l)))
                      }
                      className="col-span-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
                    >
                      {store.glAccounts
                        .slice()
                        .sort((a, b) => a.code.localeCompare(b.code))
                        .map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Line memo"
                      value={line.memo}
                      onChange={(e) =>
                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, memo: e.target.value } : l)))
                      }
                      className="col-span-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Debit"
                      value={line.debit}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, debit: e.target.value, credit: e.target.value ? '' : l.credit } : l
                          )
                        )
                      }
                      className="col-span-2 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-2.5 py-2 text-xs font-numeric text-right text-[var(--color-orbi-text)]"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Credit"
                      value={line.credit}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, credit: e.target.value, debit: e.target.value ? '' : l.debit } : l
                          )
                        )
                      }
                      className="col-span-2 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-2.5 py-2 text-xs font-numeric text-right text-[var(--color-orbi-text)]"
                    />
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)] disabled:opacity-30"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-6">
                    <div>
                      <div className="text-[var(--color-orbi-text-muted)]">Total Debits</div>
                      <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-0.5">
                        {formatMoney(draftDebitSum)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--color-orbi-text-muted)]">Total Credits</div>
                      <div className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)] mt-0.5">
                        {formatMoney(draftCreditSum)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {!draftBalanced && Math.abs(draftDelta) >= 0.005 && (
                      <button
                        type="button"
                        onClick={autoBalanceDraft}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/50 text-[11px] font-medium text-[var(--color-orbi-accent)] transition-colors whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3" />
                        Auto-balance {formatMoney(Math.abs(draftDelta))}
                      </button>
                    )}
                    <div className={clsx('font-semibold', draftBalanced ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>
                      {draftBalanced ? 'Balanced' : `Delta ${formatMoney(Math.abs(draftDelta))}`}
                    </div>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface)] overflow-hidden flex gap-[2px]">
                  <div
                    style={{
                      width: `${draftDebitSum + draftCreditSum > 0 ? (draftDebitSum / (draftDebitSum + draftCreditSum)) * 100 : 50}%`,
                    }}
                    className={clsx(
                      'h-full rounded-l-full transition-all duration-300',
                      draftBalanced ? 'bg-[var(--color-orbi-success)]' : 'bg-[var(--color-orbi-accent)]'
                    )}
                  />
                  <div
                    style={{
                      width: `${draftDebitSum + draftCreditSum > 0 ? (draftCreditSum / (draftDebitSum + draftCreditSum)) * 100 : 50}%`,
                    }}
                    className={clsx(
                      'h-full rounded-r-full transition-all duration-300',
                      draftBalanced ? 'bg-[var(--color-orbi-success)]' : 'bg-amber-500'
                    )}
                  />
                </div>
              </div>

              {formError && (
                <div className="rounded-xl border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--color-orbi-danger)]">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                disabled={!draftBalanced}
                className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-45 text-xs font-medium text-white transition-colors"
              >
                {stageAsPending ? 'Stage for Approval' : 'Post to General Ledger'}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

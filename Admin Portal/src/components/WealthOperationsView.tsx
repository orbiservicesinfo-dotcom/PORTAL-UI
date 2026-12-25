import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Coins, Goal, Info, Layers3, Loader2, PiggyBank, RefreshCw, ShieldCheck, TrendingUp, UsersRound, WalletCards } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { toArray, unwrapData } from '../lib/normalizers';
import clsx from 'clsx';

const valueOf = (item: any, keys: string[], fallback = 'n/a') => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return fallback;
};

const amountOf = (item: any) => {
  const amount = Number(item?.amount ?? item?.balance ?? item?.targetAmount ?? item?.target_amount ?? item?.currentAmount ?? item?.current_amount ?? 0);
  const currency = valueOf(item, ['currency'], '');
  return `${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })} ${currency}`.trim();
};

const numberOf = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

const formatMoney = (amount: unknown, currency = 'TZS') =>
  `${numberOf(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const normalizeWealthSummary = (payload: unknown) => {
  const data = unwrapData<any>(payload) || {};
  return {
    currency: String(data.currency || 'TZS').toUpperCase(),
    operatingBalance: numberOf(data.operating_balance ?? data.operatingBalance),
    plannedBalance: numberOf(data.planned_balance ?? data.plannedBalance),
    protectedBalance: numberOf(data.protected_balance ?? data.protectedBalance),
    growingBalance: numberOf(data.growing_balance ?? data.growingBalance),
    goalCount: numberOf(data.goal_count ?? data.goalCount),
    budgetCount: numberOf(data.budget_count ?? data.budgetCount),
    linkedWalletCount: numberOf(data.linked_wallet_count ?? data.linkedWalletCount),
    insights: Array.isArray(data.insights) ? data.insights : [],
    raw: data,
  };
};

function SummaryCard({ label, value, helper, Icon, tone }: {
  key?: React.Key;
  label: string;
  value: string | number;
  helper: string;
  Icon: React.ComponentType<{ className?: string }>;
  tone: 'cyan' | 'emerald' | 'amber' | 'blue';
}) {
  const toneClass = {
    cyan: 'text-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/10 border-[var(--color-orbi-accent)]/20',
    emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    amber: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    blue: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  }[tone];

  return (
    <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5 relative overflow-hidden">
      <div className="absolute -right-6 -bottom-6 h-24 w-24 rounded-full bg-white/[0.03] blur-2xl" />
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
          <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-2">{value}</div>
          <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-2 leading-relaxed">{helper}</p>
        </div>
        <div className={clsx('rounded-xl border p-2.5 shrink-0', toneClass)}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

function DataColumn({ title, records, empty }: { title: string; records: any[]; empty: string }) {
  return (
    <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">{title}</h2>
        <span className="text-xs text-[var(--color-orbi-text-muted)]">{records.length}</span>
      </div>
      <div className="divide-y divide-[var(--color-orbi-border)] max-h-[420px] overflow-y-auto">
        {records.length === 0 ? (
          <div className="p-8 text-sm text-[var(--color-orbi-text-muted)]">{empty}</div>
        ) : records.map((record, index) => (
          <div key={valueOf(record, ['id', 'goalId', 'budgetId', 'potId'], String(index))} className="p-5 hover:bg-white/[0.02]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{valueOf(record, ['id', 'goalId', 'budgetId', 'potId'])}</div>
                <div className="text-sm text-[var(--color-orbi-text)] mt-1">{valueOf(record, ['name', 'title', 'label', 'description'], title)}</div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">{valueOf(record, ['ownerId', 'owner_id', 'userId', 'user_id'])}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-mono text-[var(--color-orbi-text)]">{amountOf(record)}</div>
                <span className="inline-block mt-2 text-[10px] uppercase tracking-widest border border-[var(--color-orbi-border)] rounded-full px-2 py-1 text-[var(--color-orbi-text-muted)]">{valueOf(record, ['status'])}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function WealthOperationsView() {
  const { session } = useAuth();
  const canRead = ['ADMIN', 'SUPER_ADMIN', 'AUDIT', 'ACCOUNTANT', 'RISK_OFFICER'].includes(session?.role || '');
  const [summary, setSummary] = useState<any | null>(null);
  const [goals, setGoals] = useState<any[]>([]);
  const [billReserves, setBillReserves] = useState<any[]>([]);
  const [sharedPots, setSharedPots] = useState<any[]>([]);
  const [sharedBudgets, setSharedBudgets] = useState<any[]>([]);
  const [allocationRules, setAllocationRules] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showRawSummary, setShowRawSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async (silent = false) => {
    if (!canRead) return;
    if (!silent) setIsLoading(true);
    try {
      const response = await api.admin.wealth.operations();
      const data = unwrapData<any>(response) || {};
      const platformSummary = data.summary || {};
      setSummary({
        currency: 'MULTI',
        operatingBalance: 0,
        plannedBalance: 0,
        protectedBalance: numberOf(platformSummary.protectedBalance),
        growingBalance: numberOf(platformSummary.growingBalance),
        goalCount: numberOf(platformSummary.goalCount),
        budgetCount: numberOf(platformSummary.sharedBudgetCount),
        linkedWalletCount: numberOf(platformSummary.allocationRuleCount),
        insights: [],
        raw: data,
      });
      setGoals(toArray(data.goals));
      setBillReserves(toArray(data.billReserves));
      setSharedPots(toArray(data.sharedPots));
      setSharedBudgets(toArray(data.sharedBudgets));
      setAllocationRules(toArray(data.allocationRules));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Wealth operations unavailable');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [canRead]);

  const metrics = useMemo(() => [
    ['Goals', summary?.goalCount ?? goals.length, Goal],
    ['Bill Reserves', billReserves.length, PiggyBank],
    ['Shared Pots', sharedPots.length, UsersRound],
    ['Shared Budgets', summary?.budgetCount ?? sharedBudgets.length, Layers3],
    ['Allocation Rules', allocationRules.length, Coins],
  ], [summary, goals.length, billReserves.length, sharedPots.length, sharedBudgets.length, allocationRules.length]);

  const summaryCards = summary ? [
    ['Operating Balance', formatMoney(summary.operatingBalance, summary.currency), 'Spendable wallet funds currently visible to the wealth layer.', WalletCards, 'cyan'],
    ['Planned Balance', formatMoney(summary.plannedBalance, summary.currency), 'Money reserved for planned future use.', PiggyBank, 'blue'],
    ['Protected Balance', formatMoney(summary.protectedBalance, summary.currency), 'Bill reserves and protected allocations.', ShieldCheck, 'emerald'],
    ['Growing Balance', formatMoney(summary.growingBalance, summary.currency), 'Goal-driven and longer-term wealth allocations.', TrendingUp, 'amber'],
  ] as const : [];

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Wealth Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">Wealth operations require wallet, transaction, or goal visibility.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <WalletCards className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            Wealth & Shared Finance
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2">Platform-wide visibility for Malengo, Bajeti reserves, Fungu, shared budgets, and allocation rules. Values are not cross-currency totals.</p>
        </div>
        <button onClick={() => refresh()} className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {summary ? (
        <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5 shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-5">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">Platform Wealth Read Model</div>
              <h2 className="text-xl font-display text-[var(--color-orbi-text)] mt-1">Mezani, Fungu & Protected Money</h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-2 max-w-3xl leading-relaxed">
                This is an admin-only Core view across the platform. It never uses the operator’s personal wealth context and does not aggregate different currencies into a misleading total.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="rounded-full border border-[var(--color-orbi-border)] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                Currency {summary.currency}
              </span>
              <button
                onClick={() => setShowRawSummary((prev) => !prev)}
                className="rounded-lg border border-[var(--color-orbi-border)] px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
              >
                {showRawSummary ? 'Hide JSON' : 'Show JSON'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SummaryCard label="Protected Money" value="Multi-currency" helper="Bill reserves locked across active customer containers; inspect rows by currency before operational action." Icon={ShieldCheck} tone="emerald" />
            <SummaryCard label="Growing Money" value="Multi-currency" helper="Goals and active Fungu balances; values remain grouped by their originating records." Icon={TrendingUp} tone="amber" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            <SummaryCard label="Malengo" value={summary.goalCount} helper="Goals managed by the wealth engine." Icon={Goal} tone="amber" />
            <SummaryCard label="Shared Budgets" value={summary.budgetCount} helper="Collaborative budget containers under staff visibility." Icon={Layers3} tone="blue" />
            <SummaryCard label="Allocation Rules" value={summary.linkedWalletCount} helper="Automated allocation rules currently registered." Icon={WalletCards} tone="cyan" />
          </div>

          {summary.insights.length > 0 && (
            <div className="mt-5">
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-3">Backend Insights</div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {summary.insights.map((insight: any, index: number) => (
                  <div key={`${insight.type || 'insight'}-${index}`} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4 flex gap-3">
                    <div className={clsx(
                      'rounded-lg border p-2 h-max',
                      insight.severity === 'CRITICAL' || insight.severity === 'HIGH'
                        ? 'border-red-500/20 bg-red-500/10 text-red-400'
                        : insight.severity === 'WARNING'
                          ? 'border-amber-500/20 bg-amber-500/10 text-amber-400'
                          : 'border-[var(--color-orbi-accent)]/20 bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)]',
                    )}>
                      <Info className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">{insight.title || insight.type || 'Insight'}</div>
                      <p className="text-xs text-[var(--color-orbi-text-muted)] mt-2 leading-relaxed">{insight.message || 'No insight message provided.'}</p>
                      {insight.type ? <div className="text-[9px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-3 font-mono">{insight.type}</div> : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showRawSummary && (
            <pre className="mt-5 text-xs text-[var(--color-orbi-text-muted)] overflow-x-auto bg-black/20 border border-[var(--color-orbi-border)] rounded-xl p-4">{JSON.stringify(summary.raw, null, 2)}</pre>
          )}
        </section>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {metrics.map(([label, value, Icon]: any) => (
          <div key={label} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
            <Icon className="w-5 h-5 text-[var(--color-orbi-accent)] mb-4" />
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
            <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-2">{value}</div>
          </div>
        ))}
      </div>

      {error ? <div className="border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 rounded-xl p-4 text-sm text-[var(--color-orbi-danger)] font-mono">{error}</div> : null}

      {isLoading ? (
        <div className="py-20 text-center text-[var(--color-orbi-text-muted)]"><Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-[var(--color-orbi-accent)]" />Loading wealth operations...</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <DataColumn title="Goals" records={goals} empty="No goals returned." />
          <DataColumn title="Bill Reserves" records={billReserves} empty="No bill reserves returned." />
          <DataColumn title="Shared Pots" records={sharedPots} empty="No shared pots returned." />
          <DataColumn title="Shared Budgets" records={sharedBudgets} empty="No shared budgets returned." />
          <DataColumn title="Allocation Rules" records={allocationRules} empty="No allocation rules returned." />
        </div>
      )}
    </div>
  );
}

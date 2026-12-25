import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bot, Clock, Loader2, RefreshCw, RotateCcw, ShieldCheck, TimerReset } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { normalizeTransaction, toArray } from '../lib/normalizers';
import { Transaction } from '../types';

const HOURS_48 = 48 * 60 * 60 * 1000;

const ageHours = (timestamp: string) => Math.max(0, (Date.now() - new Date(timestamp).getTime()) / (60 * 60 * 1000));

export function AutopilotOpsView({ initialSearch }: { initialSearch?: string }) {
  const { hasPermission, session } = useAuth();
  const canRead = hasPermission('transaction.view') || hasPermission('admin.audit.read') || hasPermission('reconciliation.read');
  const canResolve = hasPermission('transaction.reverse') || hasPermission('reconciliation.run') || hasPermission('admin.approve');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [riskAlerts, setRiskAlerts] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async (silent = false) => {
    if (!canRead) return;
    if (!silent) setIsLoading(true);
    try {
      const [txRes, riskRes, reportsRes] = await Promise.allSettled([
        api.admin.transactions.list({ limit: 200 }),
        api.admin.audit.riskAlerts({ days: 14 }),
        api.admin.reconciliation.reports({ limit: 20 }),
      ]);
      if (txRes.status === 'fulfilled') setTransactions(toArray(txRes.value).map(normalizeTransaction));
      if (riskRes.status === 'fulfilled') setRiskAlerts(toArray(riskRes.value));
      if (reportsRes.status === 'fulfilled') setReports(toArray(reportsRes.value));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Autopilot operations unavailable');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [canRead]);

  const stuckTransactions = useMemo(() => transactions
    .filter((tx) => ['pending', 'verified'].includes(tx.status))
    .filter((tx) => Date.now() - new Date(tx.timestamp).getTime() > HOURS_48)
    .filter((tx) => !initialSearch || tx.id.toLowerCase().includes(initialSearch.toLowerCase()))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()), [transactions, initialSearch]);

  const eligibleAutoReverse = useMemo(() => stuckTransactions.filter((tx) => {
    const highRiskForTx = riskAlerts.some((alert: any) => {
      const haystack = JSON.stringify(alert).toLowerCase();
      return haystack.includes(tx.id.toLowerCase()) && /high|critical/.test(haystack);
    });
    return !highRiskForTx && tx.amount < 100000;
  }), [stuckTransactions, riskAlerts]);

  const runReconciliation = async () => {
    if (!hasPermission('reconciliation.run')) return;
    const reason = window.prompt('Reason to run autopilot reconciliation now?');
    if (!reason) return;
    setIsActing(true);
    try {
      await api.admin.reconciliation.run({ reason });
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to run reconciliation');
    } finally {
      setIsActing(false);
    }
  };

  const reverseTransaction = async (tx: Transaction) => {
    if (!hasPermission('transaction.reverse')) return;
    const reason = window.prompt(`Reverse stuck transaction ${tx.id}. Enter case/reason:`, `Autopilot eligible stale transaction, age ${ageHours(tx.timestamp).toFixed(1)}h`);
    if (!reason) return;
    setIsActing(true);
    try {
      await api.admin.transactions.reverse(tx.id, { reason });
      await api.admin.support.createTicket({
        title: `Autopilot reversal: ${tx.id}`,
        body: `Transaction ${tx.id} was manually resolved from the autopilot queue by ${session?.user.email}. Reason: ${reason}`,
        category: 'autopilot_exception',
        priority: 'high',
        relatedTransactionId: tx.id,
        tags: ['autopilot', 'reversal', tx.status],
      }).catch(() => undefined);
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to reverse transaction');
    } finally {
      setIsActing(false);
    }
  };

  const openCase = async (tx: Transaction) => {
    const note = window.prompt(`Create investigation case for ${tx.id}:`, `Stuck transaction older than ${ageHours(tx.timestamp).toFixed(1)} hours`);
    if (!note) return;
    setIsActing(true);
    try {
      await api.admin.support.createTicket({
        title: `Stuck transaction investigation: ${tx.id}`,
        body: note,
        category: 'transaction_dispute',
        priority: 'high',
        relatedTransactionId: tx.id,
        tags: ['autopilot', 'stuck-transaction', tx.status],
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to create case');
    } finally {
      setIsActing(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Autopilot Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">Autopilot operations require transaction, audit, or reconciliation visibility.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <Bot className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            Autopilot Resolution Center
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2">Stuck transaction detection, aging thresholds, reconciliation runs, case creation, and safe reversal override.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => refresh()} className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          <button disabled={!hasPermission('reconciliation.run') || isActing} onClick={runReconciliation} className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest disabled:opacity-50 flex items-center gap-2">
            <TimerReset className="w-4 h-4" /> Run Reconciliation
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          ['Stuck >48h', stuckTransactions.length, Clock],
          ['Auto-Reversal Eligible', eligibleAutoReverse.length, RotateCcw],
          ['Risk Alerts', riskAlerts.length, AlertTriangle],
          ['Recon Reports', reports.length, ShieldCheck],
        ].map(([label, value, Icon]: any) => (
          <div key={label} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
            <Icon className="w-5 h-5 text-[var(--color-orbi-accent)] mb-4" />
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
            <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-2">{value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 p-5">
        <div className="text-sm font-semibold text-[var(--color-orbi-text)]">Autopilot policy visible to operators</div>
        <p className="text-xs text-[var(--color-orbi-text-muted)] mt-2 leading-relaxed">
          Transactions pending or verified for more than 48 hours enter this queue. Low-risk stale transactions below the configured high-value threshold are eligible for reversal review; high/critical risk or high-value transactions require manual case escalation.
        </p>
      </div>

      {error ? <div className="border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 rounded-xl p-4 text-sm text-[var(--color-orbi-danger)] font-mono">{error}</div> : null}

      <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Stuck Transaction Queue</h2>
          <span className="text-xs text-[var(--color-orbi-text-muted)]">{stuckTransactions.length} records</span>
        </div>
        {isLoading ? (
          <div className="py-20 text-center text-[var(--color-orbi-text-muted)]"><Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-[var(--color-orbi-accent)]" />Loading autopilot queue...</div>
        ) : (
          <div className="divide-y divide-[var(--color-orbi-border)]">
            {stuckTransactions.length === 0 ? <div className="p-8 text-sm text-[var(--color-orbi-text-muted)]">No stale transactions over 48 hours detected.</div> : stuckTransactions.map((tx) => {
              const eligible = eligibleAutoReverse.some((candidate) => candidate.id === tx.id);
              return (
                <div key={tx.id} className="p-5 hover:bg-white/[0.02]">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{tx.id}</div>
                      <div className="text-sm text-[var(--color-orbi-text)] mt-1">{tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })} {tx.currency} · {tx.type}</div>
                      <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">Age {ageHours(tx.timestamp).toFixed(1)}h · {tx.sourceWalletId || 'SYS-IN'} → {tx.targetWalletId || 'SYS-OUT'}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className={clsx("text-[10px] uppercase tracking-widest rounded-full px-2 py-1 border", eligible ? "border-[var(--color-orbi-success)]/30 text-[var(--color-orbi-success)] bg-[var(--color-orbi-success)]/10" : "border-[var(--color-orbi-warning)]/30 text-[var(--color-orbi-warning)] bg-[var(--color-orbi-warning)]/10")}>{eligible ? 'Eligible Review' : 'Escalate'}</span>
                      <button disabled={isActing} onClick={() => openCase(tx)} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-warning)] hover:underline disabled:opacity-50">Create Case</button>
                      <button disabled={!eligible || !canResolve || !hasPermission('transaction.reverse') || isActing} onClick={() => reverseTransaction(tx)} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-danger)] hover:underline disabled:opacity-30">Reverse</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Lock, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import type { OperationalAccount, OperationalAccountMovement } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { resolveTreasuryMovementRoute } from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { canBypassApprovals, canExportData, canMutateOperationalAccount } from '../lib/rbac';
import { evaluateDualControl, requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  MetricTile,
  PageHeader,
  StatusText,
} from './ui/Primitives';

export function TreasuryAccountsView({ initialFocusId }: { initialFocusId?: string }) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, toast } = useActionModal();
  const canMutateFunds = canMutateOperationalAccount(session?.role);
  const canExport = canExportData(session?.role);
  const directAccess = canBypassApprovals(session?.role);
  const [selectedId, setSelectedId] = useState<string>(initialFocusId || store.operationalAccounts[0]?.id || '');

  const selected = store.operationalAccounts.find((a) => a.id === selectedId) || store.operationalAccounts[0];

  const stats = useMemo(() => {
    const usdEquiv = store.operationalAccounts.reduce((s, a) => {
      const fx = a.currency === 'EUR' ? 1.084 : a.currency === 'GBP' ? 1.27 : 1;
      return s + a.ledgerBalance * fx;
    }, 0);
    const pendingIn = store.operationalAccounts.reduce((s, a) => s + a.pendingIn, 0);
    const pendingOut = store.operationalAccounts.reduce((s, a) => s + a.pendingOut, 0);
    const reconciling = store.operationalAccounts.filter((a) => a.status === 'RECONCILING').length;
    return { usdEquiv, pendingIn, pendingOut, reconciling };
  }, [store.operationalAccounts]);

  const movements = useMemo(() => {
    if (!selected) return store.accountMovements;
    return store.accountMovements.filter((m) => m.accountId === selected.id);
  }, [store.accountMovements, selected]);

  const handleMovement = async (account: OperationalAccount, type: OperationalAccountMovement['type']) => {
    if (!canMutateFunds) {
      toast('Restricted action', 'error', 'Funding, payouts, and refunds require Admin or Super Admin authorization.');
      return;
    }

    const labels: Record<OperationalAccountMovement['type'], string> = {
      FUND: 'Fund Account',
      PAYOUT: 'Execute Payout',
      REFUND: 'Post Refund',
      SWEEP: 'Treasury Sweep',
      FEE_POST: 'Post Fee',
    };

    const form = await openForm({
      title: `${labels[type]} — ${account.name}`,
      description: `Current available balance: ${formatMoney(account.availableBalance, account.currency)} (${account.code}).`,
      confirmLabel: labels[type],
      tone: type === 'PAYOUT' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${account.currency})`, type: 'number', required: true, placeholder: '25000.00' },
        { name: 'counterparty', label: 'Counterparty / Destination', type: 'text', required: true, placeholder: 'Partner Bank Nostro or Batch Reference' },
        ...(type === 'REFUND'
          ? [{ name: 'originalTransactionId', label: 'Original Transaction ID / Ref *', type: 'text' as const, required: true, placeholder: 'TX-2026-000123' }]
          : []),
        { name: 'reason', label: 'Audit reason', type: 'textarea', required: true, placeholder: 'Document authorization reference and treasury rationale…' },
      ],
    });
    if (!form) return;

    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Enter a positive numeric amount.');
      return;
    }

    if (type === 'REFUND' && !form.originalTransactionId?.trim()) {
      toast('Original transaction required', 'error', 'Refunds must reference the original transaction ID or reference.');
      return;
    }

    const auditReason =
      type === 'REFUND' && form.originalTransactionId?.trim()
        ? `[Orig Tx: ${form.originalTransactionId.trim()}] ${form.reason.trim()}`
        : form.reason.trim();

    const verified = await requestStepUpAuth(openForm, {
      actor: session?.user.name || 'Treasury Operator',
      role: session?.role || 'ADMIN',
      actionLabel: `${labels[type]} (${formatMoney(amount, account.currency)})`,
      targetId: account.id,
      force: type === 'PAYOUT' || type === 'REFUND' || amount >= 10000,
    });
    if (!verified) {
      toast('Verification cancelled', 'warning', 'Step-up MFA is required for treasury movements.');
      return;
    }

    const dc = evaluateDualControl({
      amount,
      currency: account.currency,
      role: session?.role || 'ADMIN',
      directAccessFlag: directAccess,
      forceDualControl: type === 'PAYOUT' || type === 'REFUND',
    });

    if (dc.canDirectExecute) {
      try {
        bankingActions.recordAccountMovement({
          accountId: account.id,
          type,
          amount,
          counterparty: form.counterparty.trim(),
          reason: `[Tier 1 MFA Verified] ${auditReason}`,
          actor: session?.user.name || 'Super Admin',
          role: session?.role || 'SUPER_ADMIN',
        });
        toast(
          `${labels[type]} executed`,
          'success',
          `${formatMoney(amount, account.currency)} applied to ${account.code} (Tier 1 step-up MFA verified).`
        );
      } catch (err: any) {
        toast('Action halted by control lock', 'error', err?.message || 'Global Emergency Lock is active.');
      }
      return;
    }

    const approval = bankingActions.requestDualControlAction({
      category: type === 'REFUND' ? 'TREASURY_REFUND' : 'TREASURY_WITHDRAW',
      title: `${labels[type]} — ${account.name}`,
      subtitle: `${account.code} · Counterparty: ${form.counterparty.trim()}`,
      severity: 'CRITICAL',
      amount,
      currency: account.currency,
      checkerRequired: Math.max(2, dc.requiredCheckers),
      reason: auditReason,
      actor: session?.user.name || 'Treasury Operator',
      actorId: session?.user.id,
      role: session?.role || 'ADMIN',
      beforeSnapshot: {
        Account: account.code,
        Available: formatMoney(account.availableBalance, account.currency),
        Ledger: formatMoney(account.ledgerBalance, account.currency),
      },
      afterSnapshot: {
        Account: account.code,
        Operation: `${type} ${formatMoney(amount, account.currency)}`,
        Counterparty: form.counterparty.trim(),
      },
      executionPayload: {
        accountId: account.id,
        type,
        counterparty: form.counterparty.trim(),
        originalTransactionId: form.originalTransactionId?.trim() || undefined,
      },
    });

    toast(
      `${labels[type]} queued for dual control`,
      'success',
      `${approval.id} requires ${Math.max(2, dc.requiredCheckers)} distinct checker approvals (${dc.rationale})`
    );
  };

  const exportAccounts = () => {
    downloadCsv(
      'orbi-operational-accounts.csv',
      ['Code', 'Name', 'Partner', 'Rail', 'Currency', 'Ledger Balance', 'Available', 'Status'],
      store.operationalAccounts.map((a) => [
        a.code,
        a.name,
        a.bankPartner,
        a.rail,
        a.currency,
        a.ledgerBalance.toFixed(2),
        a.availableBalance.toFixed(2),
        a.status,
      ])
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Treasury & Operational Accounts"
        subtitle="Real-time safeguarding pools, partner bank settlement accounts, Paysafe acquiring float, and controlled fund/payout/refund operations."
        actions={<ExportButton onClick={exportAccounts} disabled={!canExport} title={canExport ? 'Export accounts CSV' : 'Export restricted for your role'} />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricTile label="Total Liquidity (USD eq.)" value={formatMoney(stats.usdEquiv, 'USD', true)} meta={`${store.operationalAccounts.length} active partner pools`} />
        <MetricTile label="Pending Inflows" value={formatMoney(stats.pendingIn, 'USD', true)} meta="Unsettled inbound clearing" tone="success" />
        <MetricTile label="Pending Outflows" value={formatMoney(stats.pendingOut, 'USD', true)} meta="Scheduled merchant payouts" tone="warning" />
        <MetricTile label="Accounts Reconciling" value={String(stats.reconciling)} meta={stats.reconciling > 0 ? 'Check exceptions inbox' : 'All pools synced'} tone={stats.reconciling > 0 ? 'warning' : 'success'} />
      </div>

      {/* Account Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {store.operationalAccounts.map((acc) => {
          const isSelected = selected?.id === acc.id;
          const aboveFloor = acc.availableBalance >= acc.lowThreshold;
          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => setSelectedId(acc.id)}
              className={clsx(
                'text-left rounded-xl border p-5 transition-colors bg-[var(--color-orbi-surface)]',
                isSelected
                  ? 'border-[var(--color-orbi-accent)] ring-1 ring-[var(--color-orbi-accent)]/25'
                  : 'border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-border-strong)]'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{acc.code} · {acc.ibanMasked}</div>
                  <div className="mt-1 text-sm font-semibold text-[var(--color-orbi-text)] truncate">{acc.name}</div>
                </div>
                <StatusText status={acc.status} />
              </div>

              <div className="mt-4 text-2xl font-numeric font-semibold text-[var(--color-orbi-text)]">
                {formatMoney(acc.availableBalance, acc.currency)}
              </div>
              <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)] flex items-center justify-between gap-2">
                <span className="truncate">{acc.bankPartner}</span>
                <span className={clsx('shrink-0', aboveFloor ? 'text-[var(--color-orbi-text-muted)]' : 'text-[var(--color-orbi-danger)] font-medium')}>
                  Floor {formatMoney(acc.lowThreshold, acc.currency, true)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Account Detail & Movement Ledger */}
      {selected && (
        <section className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[var(--color-orbi-text-muted)]">
                {selected.code} · {selected.rail} · {selected.bankPartner}
              </div>
              <h2 className="mt-1 text-lg font-semibold text-[var(--color-orbi-text)]">
                {selected.name}
              </h2>
            </div>
            {canMutateFunds ? (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleMovement(selected, 'FUND')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  Fund
                </button>
                <button
                  type="button"
                  onClick={() => handleMovement(selected, 'PAYOUT')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Payout
                </button>
                <button
                  type="button"
                  onClick={() => handleMovement(selected, 'REFUND')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Refund
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs text-[var(--color-orbi-text-muted)]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Read-only · Fund, payout &amp; refund require Admin or Super Admin</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 px-6 py-4 bg-[var(--color-orbi-surface-elevated)] border-b border-[var(--color-orbi-border)] text-xs">
            <div>
              <div className="text-[var(--color-orbi-text-muted)]">Ledger Balance</div>
              <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-text)]">{formatMoney(selected.ledgerBalance, selected.currency)}</div>
            </div>
            <div>
              <div className="text-[var(--color-orbi-text-muted)]">Available Balance</div>
              <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-text)]">{formatMoney(selected.availableBalance, selected.currency)}</div>
            </div>
            <div>
              <div className="text-[var(--color-orbi-text-muted)]">Pending Inbound</div>
              <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-success)]">{formatMoney(selected.pendingIn, selected.currency)}</div>
            </div>
            <div>
              <div className="text-[var(--color-orbi-text-muted)]">Pending Outbound</div>
              <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-warning)]">{formatMoney(selected.pendingOut, selected.currency)}</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-6">Reference</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Source (DR) → Destination (CR)</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                      No recorded movements for this account yet. Use Fund, Payout, or Refund above.
                    </td>
                  </tr>
                ) : (
                  movements.map((mov) => {
                    const inflow = mov.type === 'FUND' || mov.type === 'REFUND' || mov.type === 'FEE_POST';
                    return (
                      <tr key={mov.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                        <td className="py-3 px-6 whitespace-nowrap"><CopyId value={mov.reference} /></td>
                        <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {mov.type.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-4">
                          <RouteFlowCell route={resolveTreasuryMovementRoute(mov, selected)} />
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">{mov.reason} · {mov.actor}</div>
                        </td>
                        <td className={clsx('py-3 px-4 text-right font-numeric text-xs font-semibold whitespace-nowrap', inflow ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-text)]')}>
                          {inflow ? '+' : '−'}{formatMoney(mov.amount, mov.currency)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap"><StatusText status={mov.status} /></td>
                        <td className="py-3 px-6 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {formatDateTime(mov.timestamp)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

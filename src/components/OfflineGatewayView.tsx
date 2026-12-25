import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  formatDateTime,
  formatMoney,
  MetricTile,
  PageHeader,
  StatusText,
} from './ui/Primitives';

export function OfflineGatewayView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { confirm, toast } = useActionModal();

  const awaiting = store.offlineRequests.filter((r) => r.status === 'AWAITING_CONFIRMATION');
  const confirmedVal = store.offlineRequests
    .filter((r) => r.status === 'CONFIRMED')
    .reduce((s, r) => s + r.amount, 0);

  const resolve = async (id: string, nextStatus: 'CONFIRMED' | 'REJECTED', ref: string) => {
    const res = await confirm({
      title: `${nextStatus === 'CONFIRMED' ? 'Confirm' : 'Reject'} offline request ${id}`,
      description: `Reference ${ref} — Once confirmed, Core triggers settlement credit release.`,
      confirmLabel: nextStatus === 'CONFIRMED' ? 'Confirm Receipt' : 'Reject Voucher',
      tone: nextStatus === 'CONFIRMED' ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.resolveOfflineRequest(
      id,
      nextStatus,
      res.reason,
      session?.user.name || 'Operator',
      session?.role || 'ADMIN'
    );
    toast(`${id} ${nextStatus.toLowerCase()}`, 'success', res.reason);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Offline Gateway & Confirmations"
        subtitle="Verify USSD requests, agent cash-in codes, offline vouchers, and stamped bank deposit slips before crediting ledger wallets."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="Awaiting Confirmation" value={String(awaiting.length)} meta="Pending operator verification" tone={awaiting.length > 0 ? 'warning' : 'success'} />
        <MetricTile label="Confirmed Value" value={formatMoney(confirmedVal)} meta="Released to Core ledger" tone="success" />
        <MetricTile label="Total Offline Queue" value={String(store.offlineRequests.length)} meta="USSD, vouchers & bank slips" />
      </div>

      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Request</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Payer → Payee</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {store.offlineRequests.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                  <td className="py-3.5 px-5">
                    <CopyId value={r.id} />
                    <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{r.reference}</div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                    {r.channel.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-xs font-medium text-[var(--color-orbi-text)]">{r.payerName} → {r.payeeName}</div>
                    {r.receiptNote && <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{r.receiptNote}</div>}
                  </td>
                  <td className="py-3.5 px-4 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                    {formatMoney(r.amount, r.currency)}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={r.status} /></td>
                  <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    {r.status === 'AWAITING_CONFIRMATION' ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => resolve(r.id, 'REJECTED', r.reference)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10"
                        >
                          <XCircle className="w-3 h-3" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => resolve(r.id, 'CONFIRMED', r.reference)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Confirm
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--color-orbi-text-muted)]">Closed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

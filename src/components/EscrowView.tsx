import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { EscrowContract } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type EscrowFilter = 'ALL' | 'ACTIVE' | 'DISPUTED' | 'CLOSED';

export function EscrowView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [filter, setFilter] = useState<EscrowFilter>('ALL');
  const [search, setSearch] = useState('');

  const stats = useMemo(() => {
    const held = store.escrows
      .filter((e) => ['CREATED', 'FUNDED', 'ACCEPTED', 'DISPUTED'].includes(e.status))
      .reduce((s, e) => s + e.amount, 0);
    const disputed = store.escrows.filter((e) => e.status === 'DISPUTED').length;
    const fees = store.escrows.reduce((s, e) => s + e.feeAmount, 0);
    return { held, disputed, fees };
  }, [store.escrows]);

  const filtered = useMemo(() => {
    return store.escrows.filter((e) => {
      if (filter === 'ACTIVE' && !['CREATED', 'FUNDED', 'ACCEPTED'].includes(e.status)) return false;
      if (filter === 'DISPUTED' && e.status !== 'DISPUTED') return false;
      if (filter === 'CLOSED' && !['RELEASED', 'REFUNDED'].includes(e.status)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          e.id.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          e.buyerName.toLowerCase().includes(q) ||
          e.sellerName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.escrows, filter, search]);

  const createContract = async () => {
    const form = await openForm({
      title: 'Create Escrow Contract',
      description: 'Ring-fence funds under liability account 2030 with 0.50% escrow service fee.',
      confirmLabel: 'Create & Lock Funds',
      fields: [
        { name: 'title', label: 'Contract title', required: true, placeholder: 'Commercial shipment milestone escrow' },
        { name: 'buyerName', label: 'Buyer / Payer', required: true, placeholder: 'Apex Holdings Global' },
        { name: 'sellerName', label: 'Seller / Beneficiary', required: true, placeholder: 'Supplier Corp Ltd' },
        { name: 'amount', label: 'Principal amount (USD)', type: 'number', required: true, placeholder: '75000' },
        { name: 'releaseCondition', label: 'Release condition', type: 'textarea', required: true, placeholder: 'Signed delivery confirmation and inspection certificate' },
      ],
    });
    if (!form) return;
    bankingActions.createEscrow({
      title: form.title.trim(),
      buyerName: form.buyerName.trim(),
      sellerName: form.sellerName.trim(),
      amount: Number(form.amount),
      currency: 'USD',
      releaseCondition: form.releaseCondition.trim(),
      actor: session?.user.name || 'Escrow Officer',
      role: session?.role || 'ADMIN',
    });
    toast('Escrow contract created', 'success', 'Funds ring-fenced and recorded in audit log.');
  };

  const transition = async (contract: EscrowContract, next: EscrowContract['status']) => {
    const labelMap: Record<string, string> = {
      ACCEPTED: 'Mark Accepted',
      RELEASED: 'Release to Seller',
      REFUNDED: 'Refund to Buyer',
      DISPUTED: 'Open Dispute Hold',
    };
    const res = await confirm({
      title: `${labelMap[next] || next} — ${contract.id}`,
      description: `${contract.title} (${formatMoney(contract.amount, contract.currency)})`,
      confirmLabel: labelMap[next] || next,
      tone: next === 'DISPUTED' || next === 'REFUNDED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.transitionEscrow(
      contract.id,
      next,
      res.reason,
      session?.user.name || 'Escrow Officer',
      session?.role || 'ADMIN'
    );
    toast(`${contract.id} → ${next}`, 'success', res.reason);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Escrow & Dispute Resolution"
        subtitle="Manage ring-fenced escrow agreements, milestone acceptance, disputed holds, releases, and audited buyer refunds."
        actions={
          <>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-escrows.csv',
                  ['ID', 'Title', 'Buyer', 'Seller', 'Amount', 'Fee', 'Status'],
                  filtered.map((e) => [e.id, e.title, e.buyerName, e.sellerName, e.amount, e.feeAmount, e.status])
                )
              }
            />
            <button
              type="button"
              onClick={createContract}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Escrow
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="Safeguarded Escrow Balance" value={formatMoney(stats.held, 'USD', true)} meta="Ring-fenced under GL 2030" />
        <MetricTile label="Open Disputes" value={String(stats.disputed)} meta="Requires evidence review" tone={stats.disputed > 0 ? 'danger' : 'success'} />
        <MetricTile label="Escrow Service Fees" value={formatMoney(stats.fees)} meta="Recognized under GL 4030" tone="success" />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SegmentedTabs
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'ALL', label: 'All', count: store.escrows.length },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'DISPUTED', label: 'Disputed', count: stats.disputed },
            { value: 'CLOSED', label: 'Closed' },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search contract, buyer, seller…" />
      </div>

      <div className="space-y-3">
        {filtered.map((e) => (
          <div key={e.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)] flex-wrap">
                <CopyId value={e.id} />
                <span>·</span>
                <StatusText status={e.status} />
                <span>·</span>
                <span>Updated {formatDateTime(e.updatedAt)}</span>
              </div>
              <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">{e.title}</h3>
              <p className="text-xs text-[var(--color-orbi-text-secondary)]">
                {e.buyerName} → {e.sellerName} · Condition: {e.releaseCondition}
              </p>
              {e.disputeReason && (
                <p className="text-xs text-[var(--color-orbi-danger)] pt-1">
                  Dispute note: {e.disputeReason}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
              <div className="text-left sm:text-right">
                <div className="text-lg font-numeric font-semibold text-[var(--color-orbi-text)]">
                  {formatMoney(e.amount, e.currency)}
                </div>
                <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                  Fee {formatMoney(e.feeAmount, e.currency)}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {e.status === 'FUNDED' && (
                  <button
                    type="button"
                    onClick={() => transition(e, 'ACCEPTED')}
                    className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    Accept
                  </button>
                )}
                {(e.status === 'FUNDED' || e.status === 'ACCEPTED' || e.status === 'DISPUTED') && (
                  <>
                    <button
                      type="button"
                      onClick={() => transition(e, 'RELEASED')}
                      className="px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                    >
                      Release
                    </button>
                    <button
                      type="button"
                      onClick={() => transition(e, 'REFUNDED')}
                      className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                    >
                      Refund
                    </button>
                  </>
                )}
                {(e.status === 'FUNDED' || e.status === 'ACCEPTED') && (
                  <button
                    type="button"
                    onClick={() => transition(e, 'DISPUTED')}
                    className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10"
                  >
                    Dispute
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

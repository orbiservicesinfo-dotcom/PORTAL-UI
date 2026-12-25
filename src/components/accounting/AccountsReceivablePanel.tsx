import React, { useMemo, useState } from 'react';
import { Banknote, Plus, Send } from 'lucide-react';
import type { CustomerInvoice } from '../../types';
import { bankingActions, useBankingStore } from '../../lib/bankingStore';
import { useAuth } from '../../lib/auth';
import { useActionModal } from '../ui/ActionModal';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatMoney,
  StatusText,
  TableSearchInput,
} from '../ui/Primitives';

function daysOverdue(dueDate: string): number {
  const diff = Date.now() - new Date(`${dueDate}T23:59:59`).getTime();
  return Math.max(0, Math.floor(diff / 86_400_000));
}

export function AccountsReceivablePanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CustomerInvoice['status']>('ALL');

  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const revenueAccounts = useMemo(
    () => store.glAccounts.filter((a) => a.accountClass === 'REVENUE'),
    [store.glAccounts]
  );

  const cashAccounts = useMemo(
    () => store.glAccounts.filter((a) => a.accountClass === 'ASSET' && ['1010', '1020', '1030', '1040'].includes(a.code)),
    [store.glAccounts]
  );

  const aging = useMemo(() => {
    const b = { current: 0, d30: 0, d60: 0, d90: 0, d90Plus: 0, totalOpen: 0, collectedTotal: 0 };
    store.customerInvoices.forEach((inv) => {
      b.collectedTotal += inv.paidAmount;
      const open = Math.max(0, inv.total - inv.paidAmount);
      if (open <= 0.01 || inv.status === 'PAID') return;
      b.totalOpen += open;
      const ov = daysOverdue(inv.dueDate);
      if (ov === 0) b.current += open;
      else if (ov <= 30) b.d30 += open;
      else if (ov <= 60) b.d60 += open;
      else if (ov <= 90) b.d90 += open;
      else b.d90Plus += open;
    });
    return b;
  }, [store.customerInvoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.customerInvoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerEmail.toLowerCase().includes(q)
      );
    });
  }, [store.customerInvoices, search, statusFilter]);

  const handleCreateInvoice = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const values = await openForm({
      title: 'Create Customer Invoice (AR)',
      description: 'Generates a balanced entry: Dr Accounts Receivable (GL 1200) / Cr Revenue & Output Tax Payable (GL 2050).',
      confirmLabel: 'Create Invoice',
      fields: [
        { name: 'customerName', label: 'Customer / Organization', placeholder: 'e.g. Apex Holdings Global', required: true },
        { name: 'customerEmail', label: 'Billing Contact Email', type: 'text', placeholder: 'ap@company.com', required: true },
        { name: 'invoiceNumber', label: 'Invoice Number', defaultValue: `ORBI-INV-${Math.floor(910 + Math.random() * 89)}`, required: true },
        {
          name: 'glRevenueCode',
          label: 'GL Revenue Account',
          type: 'select',
          defaultValue: revenueAccounts[revenueAccounts.length - 1]?.code || '4040',
          options: revenueAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        { name: 'subtotal', label: 'Subtotal (USD)', type: 'number', defaultValue: '10000', required: true },
        {
          name: 'taxRatePct',
          label: 'Tax Rate (%)',
          type: 'select',
          defaultValue: '0',
          options: [
            { value: '0', label: '0% — Tax Exempt / Export' },
            ...store.taxRates
              .filter((t) => t.status === 'ACTIVE')
              .map((t) => ({ value: String(t.ratePct), label: `${t.ratePct}% — ${t.code} (${t.jurisdiction})` })),
          ],
        },
        { name: 'issueDate', label: 'Issue Date', defaultValue: today, required: true },
        { name: 'dueDate', label: 'Due Date', defaultValue: in30, required: true },
        {
          name: 'issueMode',
          label: 'Status',
          type: 'select',
          defaultValue: 'SEND',
          options: [
            { value: 'SEND', label: 'Issue & Post to GL Immediately' },
            { value: 'DRAFT', label: 'Save as Draft' },
          ],
        },
        { name: 'memo', label: 'Line Item Description', type: 'textarea', required: true },
      ],
    });
    if (!values) return;
    bankingActions.createCustomerInvoice(
      {
        invoiceNumber: values.invoiceNumber.trim(),
        customerName: values.customerName.trim(),
        customerEmail: values.customerEmail.trim(),
        glRevenueCode: values.glRevenueCode,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        subtotal: parseFloat(values.subtotal) || 0,
        taxRatePct: parseFloat(values.taxRatePct) || 0,
        currency: 'USD',
        memo: values.memo.trim(),
        issueImmediately: values.issueMode === 'SEND',
      },
      actor,
      role
    );
    toast('Invoice created', 'success', `${values.invoiceNumber} added to Accounts Receivable.`);
  };

  const handleSend = async (inv: CustomerInvoice) => {
    const res = await confirm({
      title: `Issue & send ${inv.invoiceNumber}`,
      description: `Posts Dr GL 1200 ${formatMoney(inv.total, inv.currency)} / Cr GL ${inv.glRevenueCode} & dispatches to ${inv.customerEmail}.`,
      confirmLabel: 'Issue Invoice',
    });
    if (!res.confirmed) return;
    bankingActions.sendCustomerInvoice(inv.id, actor, role);
    toast('Invoice sent', 'success', `${inv.invoiceNumber} posted to Accounts Receivable.`);
  };

  const handleRecordPayment = async (inv: CustomerInvoice) => {
    const remaining = Math.max(0, inv.total - inv.paidAmount);
    const values = await openForm({
      title: `Record payment for ${inv.invoiceNumber}`,
      description: `${inv.customerName} · Open balance ${formatMoney(remaining, inv.currency)}. Posts Dr Cash / Cr GL 1200.`,
      confirmLabel: 'Post Receipt',
      fields: [
        { name: 'amount', label: 'Amount Received (USD)', type: 'number', defaultValue: remaining.toFixed(2), required: true },
        {
          name: 'cashGlCode',
          label: 'Deposit Cash Account',
          type: 'select',
          defaultValue: '1010',
          options: cashAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        { name: 'reference', label: 'Bank / Wire Reference', placeholder: 'e.g. WIRE-IN-4421', required: true },
      ],
    });
    if (!values) return;
    bankingActions.recordInvoicePayment(
      inv.id,
      parseFloat(values.amount) || remaining,
      values.cashGlCode,
      values.reference.trim(),
      actor,
      role
    );
    toast('Payment recorded', 'success', `${formatMoney(parseFloat(values.amount) || remaining)} applied to ${inv.invoiceNumber}.`);
  };

  const exportCsv = () => {
    downloadCsv(
      'orbi-accounts-receivable.csv',
      ['ID', 'Invoice #', 'Customer', 'GL Revenue', 'Issue Date', 'Due Date', 'Subtotal', 'Tax', 'Total', 'Paid', 'Open', 'Status'],
      filtered.map((i) => [
        i.id,
        i.invoiceNumber,
        i.customerName,
        i.glRevenueCode,
        i.issueDate,
        i.dueDate,
        i.subtotal.toFixed(2),
        i.taxAmount.toFixed(2),
        i.total.toFixed(2),
        i.paidAmount.toFixed(2),
        Math.max(0, i.total - i.paidAmount).toFixed(2),
        i.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* AR Aging Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Open AR', value: formatMoney(aging.totalOpen), tone: 'text-[var(--color-orbi-text)]' },
          { label: 'Collected (All)', value: formatMoney(aging.collectedTotal), tone: 'text-[var(--color-orbi-success)]' },
          { label: 'Current', value: formatMoney(aging.current), tone: 'text-[var(--color-orbi-accent)]' },
          { label: '1–30 Days Overdue', value: formatMoney(aging.d30), tone: aging.d30 > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text-muted)]' },
          { label: '31–60 Days', value: formatMoney(aging.d60), tone: aging.d60 > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-muted)]' },
          { label: '61+ Days', value: formatMoney(aging.d90 + aging.d90Plus), tone: aging.d90 + aging.d90Plus > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-muted)]' },
        ].map((bucket) => (
          <div key={bucket.label} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
            <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] truncate">{bucket.label}</div>
            <div className={`mt-1.5 text-lg font-semibold font-numeric ${bucket.tone}`}>{bucket.value}</div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search customer, invoice #…" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | CustomerInvoice['status'])}
            aria-label="Filter invoice status"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
          >
            <option value="ALL">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="SENT">Sent</option>
            <option value="PARTIAL">Partially paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Paid</option>
          </select>
        </div>
        <div className="flex items-center gap-2.5">
          <ExportButton onClick={exportCsv} label="Export AR Aging" />
          <button
            type="button"
            onClick={handleCreateInvoice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Invoice #</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4 text-right">Subtotal</th>
                <th className="py-3 px-4 text-right">Tax</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Balance Due</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No customer invoices match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const open = Math.max(0, inv.total - inv.paidAmount);
                  const ov = inv.status !== 'PAID' && inv.status !== 'DRAFT' ? daysOverdue(inv.dueDate) : 0;
                  return (
                    <tr key={inv.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <CopyId value={inv.invoiceNumber} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-medium text-[var(--color-orbi-text)]">{inv.customerName}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{inv.customerEmail} · GL {inv.glRevenueCode}</div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="font-numeric text-[var(--color-orbi-text)]">{inv.dueDate}</div>
                        {ov > 0 && <div className="text-[11px] text-[var(--color-orbi-danger)]">{ov}d overdue</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                        {formatMoney(inv.subtotal, inv.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                        {inv.taxAmount > 0 ? `${formatMoney(inv.taxAmount, inv.currency)} (${inv.taxRatePct}%)` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                        {formatMoney(inv.total, inv.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                        {formatMoney(open, inv.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inv.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleSend(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Send
                            </button>
                          )}
                          {inv.status !== 'PAID' && inv.status !== 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleRecordPayment(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              Receive
                            </button>
                          )}
                          {inv.status === 'PAID' && (
                            <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Collected</span>
                          )}
                        </div>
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
  );
}

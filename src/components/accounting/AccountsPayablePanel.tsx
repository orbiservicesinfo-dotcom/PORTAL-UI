import React, { useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Plus } from 'lucide-react';
import type { VendorBill } from '../../types';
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

export function AccountsPayablePanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VendorBill['status']>('ALL');

  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const expenseAccounts = useMemo(
    () => store.glAccounts.filter((a) => a.accountClass === 'EXPENSE'),
    [store.glAccounts]
  );

  const cashAccounts = useMemo(
    () => store.glAccounts.filter((a) => a.accountClass === 'ASSET' && ['1010', '1020', '1030', '1040'].includes(a.code)),
    [store.glAccounts]
  );

  const aging = useMemo(() => {
    const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90Plus: 0, totalOpen: 0, overdueCount: 0, pendingApproval: 0 };
    store.vendorBills.forEach((b) => {
      if (b.status === 'PENDING_APPROVAL') buckets.pendingApproval += 1;
      const open = Math.max(0, b.amount - b.paidAmount);
      if (open <= 0.01 || b.status === 'PAID') return;
      buckets.totalOpen += open;
      const ov = daysOverdue(b.dueDate);
      if (ov === 0) buckets.current += open;
      else {
        buckets.overdueCount += 1;
        if (ov <= 30) buckets.d30 += open;
        else if (ov <= 60) buckets.d60 += open;
        else if (ov <= 90) buckets.d90 += open;
        else buckets.d90Plus += open;
      }
    });
    return buckets;
  }, [store.vendorBills]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.vendorBills.filter((b) => {
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q) ||
        b.vendorName.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
  }, [store.vendorBills, search, statusFilter]);

  const handleRecordBill = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const values = await openForm({
      title: 'Record Vendor Bill (AP)',
      description: 'Accrues an expense against Accounts Payable (GL 2080) with balanced double-entry posting.',
      confirmLabel: 'Record Bill',
      fields: [
        { name: 'vendorName', label: 'Vendor Name', placeholder: 'e.g. CloudScale Infrastructure Ltd', required: true },
        { name: 'billNumber', label: 'Vendor Bill / Invoice #', placeholder: 'e.g. INV-2026-8841', required: true },
        { name: 'category', label: 'Expense Category', defaultValue: 'Cloud Hosting', required: true },
        {
          name: 'glExpenseCode',
          label: 'GL Expense Account',
          type: 'select',
          defaultValue: expenseAccounts[expenseAccounts.length - 1]?.code || '5050',
          options: expenseAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        { name: 'amount', label: 'Bill Amount (USD)', type: 'number', defaultValue: '5000', required: true },
        { name: 'issueDate', label: 'Issue Date', defaultValue: today, required: true },
        { name: 'dueDate', label: 'Due Date', defaultValue: in30, required: true },
        {
          name: 'approvalMode',
          label: 'Posting Mode',
          type: 'select',
          defaultValue: 'PENDING',
          options: [
            { value: 'PENDING', label: 'Stage for Approval (Pending)' },
            { value: 'APPROVE', label: 'Approve & Post to GL Immediately' },
          ],
        },
        { name: 'memo', label: 'Description / Memo', type: 'textarea', placeholder: 'PO reference or service period…', required: true },
      ],
    });
    if (!values) return;
    bankingActions.recordVendorBill(
      {
        billNumber: values.billNumber.trim(),
        vendorName: values.vendorName.trim(),
        category: values.category.trim(),
        glExpenseCode: values.glExpenseCode,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        amount: parseFloat(values.amount) || 0,
        currency: 'USD',
        memo: values.memo.trim(),
        autoApprove: values.approvalMode === 'APPROVE',
      },
      actor,
      role
    );
    toast('Vendor bill recorded', 'success', `${values.billNumber} added to Accounts Payable.`);
  };

  const handleApprove = async (bill: VendorBill) => {
    const res = await confirm({
      title: `Approve bill ${bill.billNumber}`,
      description: `${bill.vendorName} · ${formatMoney(bill.amount, bill.currency)} — Posts balanced accrual to GL ${bill.glExpenseCode} / 2080.`,
      confirmLabel: 'Approve & Post',
      requireReason: true,
      defaultReason: 'Matched against PO and signed vendor agreement.',
    });
    if (!res.confirmed) return;
    bankingActions.approveVendorBill(bill.id, actor, role);
    toast('Bill approved', 'success', `${bill.billNumber} posted to General Ledger.`);
  };

  const handlePay = async (bill: VendorBill) => {
    const remaining = Math.max(0, bill.amount - bill.paidAmount);
    const values = await openForm({
      title: `Pay vendor bill ${bill.billNumber}`,
      description: `Settle ${bill.vendorName} (open balance ${formatMoney(remaining, bill.currency)}). Posts Dr GL 2080 / Cr Cash.`,
      confirmLabel: 'Disburse Payment',
      fields: [
        { name: 'amount', label: 'Payment Amount (USD)', type: 'number', defaultValue: remaining.toFixed(2), required: true },
        {
          name: 'cashGlCode',
          label: 'Funding Cash Account',
          type: 'select',
          defaultValue: '1010',
          options: cashAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name} (${formatMoney(a.balance, 'USD', true)})` })),
        },
        { name: 'reference', label: 'Wire / Payment Reference', placeholder: 'e.g. FNW-AP-9921', required: true },
      ],
    });
    if (!values) return;
    bankingActions.payVendorBill(
      bill.id,
      parseFloat(values.amount) || remaining,
      values.cashGlCode,
      values.reference.trim(),
      actor,
      role
    );
    toast('Bill payment posted', 'success', `Settled ${formatMoney(parseFloat(values.amount) || remaining)} for ${bill.billNumber}.`);
  };

  const exportCsv = () => {
    downloadCsv(
      'orbi-accounts-payable.csv',
      ['ID', 'Bill #', 'Vendor', 'Category', 'GL Expense', 'Issue Date', 'Due Date', 'Amount', 'Paid', 'Open', 'Status'],
      filtered.map((b) => [
        b.id,
        b.billNumber,
        b.vendorName,
        b.category,
        b.glExpenseCode,
        b.issueDate,
        b.dueDate,
        b.amount.toFixed(2),
        b.paidAmount.toFixed(2),
        Math.max(0, b.amount - b.paidAmount).toFixed(2),
        b.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* AP Aging Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Open AP', value: formatMoney(aging.totalOpen), tone: 'text-[var(--color-orbi-text)]' },
          { label: 'Current (Not Due)', value: formatMoney(aging.current), tone: 'text-[var(--color-orbi-success)]' },
          { label: '1–30 Days Overdue', value: formatMoney(aging.d30), tone: aging.d30 > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text-muted)]' },
          { label: '31–60 Days', value: formatMoney(aging.d60), tone: aging.d60 > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-muted)]' },
          { label: '61–90 Days', value: formatMoney(aging.d90), tone: aging.d90 > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-muted)]' },
          { label: '90+ Days', value: formatMoney(aging.d90Plus), tone: aging.d90Plus > 0 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text-muted)]' },
        ].map((bucket) => (
          <div
            key={bucket.label}
            className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4"
          >
            <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] truncate">{bucket.label}</div>
            <div className={`mt-1.5 text-lg font-semibold font-numeric ${bucket.tone}`}>{bucket.value}</div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search vendor, bill #, category…" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | VendorBill['status'])}
            aria-label="Filter bill status"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
          >
            <option value="ALL">All statuses</option>
            <option value="PENDING_APPROVAL">Pending approval</option>
            <option value="APPROVED">Approved</option>
            <option value="PARTIAL">Partially paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Paid</option>
          </select>
        </div>
        <div className="flex items-center gap-2.5">
          <ExportButton onClick={exportCsv} label="Export AP Aging" />
          <button
            type="button"
            onClick={handleRecordBill}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Bill
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Bill #</th>
                <th className="py-3 px-4">Vendor</th>
                <th className="py-3 px-4">Category · GL</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Balance Due</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No vendor bills match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((bill) => {
                  const open = Math.max(0, bill.amount - bill.paidAmount);
                  const ov = bill.status !== 'PAID' ? daysOverdue(bill.dueDate) : 0;
                  return (
                    <tr key={bill.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <CopyId value={bill.billNumber} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-medium text-[var(--color-orbi-text)]">{bill.vendorName}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate max-w-[240px]">{bill.memo}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                        {bill.category} · <span className="font-mono text-[var(--color-orbi-accent)]">{bill.glExpenseCode}</span>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="font-numeric text-[var(--color-orbi-text)]">{bill.dueDate}</div>
                        {ov > 0 && <div className="text-[11px] text-[var(--color-orbi-danger)]">{ov}d overdue</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                        {formatMoney(bill.amount, bill.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                        {formatMoney(open, bill.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={bill.status} />
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {(bill.status === 'PENDING_APPROVAL' || bill.status === 'DRAFT') && (
                            <button
                              type="button"
                              onClick={() => handleApprove(bill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve
                            </button>
                          )}
                          {bill.status !== 'PAID' && bill.status !== 'PENDING_APPROVAL' && (
                            <button
                              type="button"
                              onClick={() => handlePay(bill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Pay
                            </button>
                          )}
                          {bill.status === 'PAID' && (
                            <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Settled</span>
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

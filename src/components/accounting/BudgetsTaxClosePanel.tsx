import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  CheckSquare,
  Lock,
  Pause,
  Play,
  Plus,
  Repeat,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  FiscalPeriod,
  FiscalPeriodChecklist,
  RecurringJournalTemplate,
  TaxRateConfig,
} from '../../types';
import { bankingActions, useBankingStore } from '../../lib/bankingStore';
import { useAuth } from '../../lib/auth';
import { useActionModal } from '../ui/ActionModal';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  StatusText,
} from '../ui/Primitives';

/* =====================================================================
   1. BUDGETS & VARIANCE ANALYSIS
   ===================================================================== */
export function BudgetsPanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const rows = useMemo(() => {
    return store.budgets.map((b) => {
      const gl = store.glAccounts.find((a) => a.code === b.glAccountCode);
      const actual = gl?.balance || 0;
      const variance = b.accountClass === 'REVENUE' ? actual - b.annualBudget : b.annualBudget - actual;
      const pctUsed = b.annualBudget > 0 ? (actual / b.annualBudget) * 100 : 0;
      const over = b.accountClass === 'EXPENSE' ? actual > b.annualBudget : actual < b.annualBudget * 0.75;
      return { ...b, actual, variance, pctUsed, over };
    });
  }, [store.budgets, store.glAccounts]);

  const handleAddBudget = async () => {
    const eligible = store.glAccounts.filter((a) => a.accountClass === 'EXPENSE' || a.accountClass === 'REVENUE');
    const values = await openForm({
      title: 'Create Budget Line',
      description: 'Assign an annual target linked directly to a General Ledger revenue or expense account.',
      confirmLabel: 'Save Budget',
      fields: [
        { name: 'department', label: 'Department / Cost Center', placeholder: 'e.g. Payment Operations', required: true },
        {
          name: 'glAccountCode',
          label: 'GL Account',
          type: 'select',
          defaultValue: eligible[0]?.code || '5010',
          options: eligible.map((a) => ({ value: a.code, label: `${a.code} — ${a.name} (${a.accountClass})` })),
        },
        { name: 'annualBudget', label: 'Annual Budget (USD)', type: 'number', defaultValue: '120000', required: true },
        { name: 'periodLabel', label: 'Fiscal Period', defaultValue: 'FY 2026', required: true },
        { name: 'owner', label: 'Budget Owner', defaultValue: actor, required: true },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
    });
    if (!values) return;
    const gl = store.glAccounts.find((a) => a.code === values.glAccountCode);
    const annual = Math.max(0, parseFloat(values.annualBudget) || 0);
    bankingActions.saveBudgetLine(
      {
        department: values.department.trim(),
        glAccountCode: values.glAccountCode,
        accountName: gl?.name || values.glAccountCode,
        accountClass: (gl?.accountClass === 'REVENUE' ? 'REVENUE' : 'EXPENSE'),
        periodLabel: values.periodLabel.trim(),
        annualBudget: annual,
        monthlyBudget: Number((annual / 12).toFixed(2)),
        currency: 'USD',
        owner: values.owner.trim(),
        notes: values.notes?.trim() || undefined,
      },
      actor,
      role
    );
    toast('Budget saved', 'success', `${values.department} budget linked to GL ${values.glAccountCode}.`);
  };

  const handleDelete = async (id: string, name: string) => {
    const res = await confirm({
      title: `Remove budget for ${name}`,
      description: 'Deletes this budget target line. General Ledger balances are unaffected.',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!res.confirmed) return;
    bankingActions.deleteBudgetLine(id, actor, role);
    toast('Budget removed', 'info');
  };

  const totalExpBudget = rows.filter((r) => r.accountClass === 'EXPENSE').reduce((s, r) => s + r.annualBudget, 0);
  const totalExpActual = rows.filter((r) => r.accountClass === 'EXPENSE').reduce((s, r) => s + r.actual, 0);
  const totalRevBudget = rows.filter((r) => r.accountClass === 'REVENUE').reduce((s, r) => s + r.annualBudget, 0);
  const totalRevActual = rows.filter((r) => r.accountClass === 'REVENUE').reduce((s, r) => s + r.actual, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Expense Budget vs Actual</div>
          <div className="mt-1.5 text-lg font-semibold font-numeric text-[var(--color-orbi-text)]">{formatMoney(totalExpActual)} / {formatMoney(totalExpBudget, 'USD', true)}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Expense Remaining</div>
          <div className={clsx('mt-1.5 text-lg font-semibold font-numeric', totalExpBudget - totalExpActual >= 0 ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]')}>
            {formatMoney(totalExpBudget - totalExpActual)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Revenue Target vs Actual</div>
          <div className="mt-1.5 text-lg font-semibold font-numeric text-[var(--color-orbi-text)]">{formatMoney(totalRevActual)} / {formatMoney(totalRevBudget, 'USD', true)}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Over-Threshold Lines</div>
          <div className={clsx('mt-1.5 text-lg font-semibold font-numeric', rows.some((r) => r.over) ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-success)]')}>
            {rows.filter((r) => r.over).length}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <ExportButton
          label="Export Variance CSV"
          onClick={() =>
            downloadCsv(
              'orbi-budget-variance.csv',
              ['Department', 'GL Code', 'Class', 'Annual Budget', 'GL Actual', 'Variance', '% Used', 'Owner'],
              rows.map((r) => [r.department, r.glAccountCode, r.accountClass, r.annualBudget.toFixed(2), r.actual.toFixed(2), r.variance.toFixed(2), r.pctUsed.toFixed(1), r.owner])
            )
          }
        />
        <button
          type="button"
          onClick={handleAddBudget}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Budget Line
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Department &amp; GL</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Annual Budget</th>
                <th className="py-3 px-4 text-right">Live GL Actual</th>
                <th className="py-3 px-4 text-right">Variance</th>
                <th className="py-3 px-4 w-44">Utilization</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {rows.map((row) => {
                const barWidth = Math.min(100, Math.max(0, row.pctUsed));
                return (
                  <tr key={row.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-5">
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">{row.department}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        <span className="font-mono text-[var(--color-orbi-accent)]">{row.glAccountCode}</span> · {row.accountName} · {row.owner}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                      {row.accountClass === 'REVENUE' ? 'Revenue' : 'Expense'}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {formatMoney(row.annualBudget, row.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                      {formatMoney(row.actual, row.currency)}
                    </td>
                    <td
                      className={clsx(
                        'py-3 px-4 text-right font-numeric text-xs font-semibold whitespace-nowrap',
                        row.variance >= 0 ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]'
                      )}
                    >
                      {row.variance >= 0 ? '+' : ''}{formatMoney(row.variance, row.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-between text-[11px] font-numeric mb-1">
                        <span className="text-[var(--color-orbi-text-muted)]">{row.pctUsed.toFixed(1)}%</span>
                        {row.over && <span className="text-[var(--color-orbi-danger)] font-medium">Alert</span>}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                        <div
                          className={clsx(
                            'h-full rounded-full transition-all',
                            row.accountClass === 'REVENUE'
                              ? 'bg-[var(--color-orbi-success)]'
                              : row.over
                              ? 'bg-[var(--color-orbi-danger)]'
                              : row.pctUsed > 80
                              ? 'bg-[var(--color-orbi-warning)]'
                              : 'bg-[var(--color-orbi-accent)]'
                          )}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDelete(row.id, row.department)}
                        className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)] transition-colors"
                        aria-label="Delete budget line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
   2. TAX COMPLIANCE & CODES
   ===================================================================== */
export function TaxCompliancePanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, toast } = useActionModal();
  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const govTaxes = useMemo(
    () => store.passThroughObligations.filter((o) => o.category === 'GOVERNMENT_TAX' || o.category === 'STATUTORY_LEVY'),
    [store.passThroughObligations]
  );

  const totalPayable = govTaxes.reduce((s, t) => s + t.payableUsd, 0);
  const totalRemitted = govTaxes.reduce((s, t) => s + t.remittedUsd, 0);

  const handleAddTaxCode = async () => {
    const values = await openForm({
      title: 'Add Tax Rate Code',
      description: 'Configure a jurisdiction tax rate used in invoicing, fee taxation, and statutory returns.',
      confirmLabel: 'Save Tax Code',
      fields: [
        { name: 'code', label: 'Tax Code', placeholder: 'e.g. US-SALES-8', required: true },
        { name: 'name', label: 'Name', placeholder: 'e.g. Standard Sales Tax', required: true },
        { name: 'jurisdiction', label: 'Jurisdiction / Authority', placeholder: 'e.g. Tanzania (TRA)', required: true },
        {
          name: 'taxType',
          label: 'Tax Type',
          type: 'select',
          defaultValue: 'VAT',
          options: [
            { value: 'VAT', label: 'VAT / GST' },
            { value: 'WHT', label: 'Withholding Tax (WHT)' },
            { value: 'EXCISE', label: 'Excise Duty' },
            { value: 'DST', label: 'Digital Services Tax' },
            { value: 'CORPORATE', label: 'Corporate Income Tax' },
          ],
        },
        { name: 'ratePct', label: 'Rate (%)', type: 'number', defaultValue: '18', required: true },
        {
          name: 'filingFrequency',
          label: 'Filing Frequency',
          type: 'select',
          defaultValue: 'MONTHLY',
          options: [
            { value: 'MONTHLY', label: 'Monthly' },
            { value: 'QUARTERLY', label: 'Quarterly' },
            { value: 'ANNUAL', label: 'Annual' },
          ],
        },
      ],
    });
    if (!values) return;
    bankingActions.saveTaxRateConfig(
      {
        code: values.code.trim().toUpperCase(),
        name: values.name.trim(),
        jurisdiction: values.jurisdiction.trim(),
        taxType: values.taxType as TaxRateConfig['taxType'],
        ratePct: parseFloat(values.ratePct) || 0,
        glLiabilityCode: values.taxType === 'DST' ? '2070' : '2050',
        filingFrequency: values.filingFrequency as TaxRateConfig['filingFrequency'],
        status: 'ACTIVE',
      },
      actor,
      role
    );
    toast('Tax code added', 'success', `${values.code.toUpperCase()} is now available for invoicing & filings.`);
  };

  const handleRemit = async (id: string, name: string, payable: number) => {
    const values = await openForm({
      title: `File & remit ${name}`,
      description: `Settles up to ${formatMoney(payable)} from ring-fenced Tax Clearing Pool (GL 1050).`,
      confirmLabel: 'Post Remittance',
      fields: [
        { name: 'amount', label: 'Remittance Amount (USD)', type: 'number', defaultValue: payable.toFixed(2), required: true },
        { name: 'paymentRef', label: 'Filing Receipt / Control #', placeholder: 'e.g. TRA-2026-12091', required: true },
        { name: 'note', label: 'Filing Note', type: 'textarea', defaultValue: 'Statutory tax filing remitted on schedule.' },
      ],
    });
    if (!values) return;
    bankingActions.remitPassThroughObligation(
      id,
      parseFloat(values.amount) || payable,
      values.paymentRef.trim(),
      values.note?.trim() || '',
      actor,
      role
    );
    toast('Tax remittance posted', 'success', `Cleared ${formatMoney(parseFloat(values.amount) || payable)} to ${name}.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Tax &amp; Levy Liabilities Due</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-warning)]">{formatMoney(totalPayable)}</div>
          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">GL 2050 &amp; GL 2070</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Remitted (Period to Date)</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-success)]">{formatMoney(totalRemitted)}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Active Tax Codes</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-text)]">
            {store.taxRates.filter((t) => t.status === 'ACTIVE').length}
          </div>
        </div>
      </div>

      {/* Statutory Returns Ledger */}
      <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Statutory Tax Returns &amp; Remittances</h3>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">Ring-fenced obligations funded by GL 1050 clearing pool</p>
          </div>
          <ExportButton
            label="Export Tax Ledger"
            onClick={() =>
              downloadCsv(
                'orbi-tax-filings.csv',
                ['ID', 'Authority', 'Jurisdiction', 'Rate', 'Period', 'Due Date', 'Collected', 'Remitted', 'Payable', 'Status'],
                govTaxes.map((t) => [t.id, t.counterpartyName, t.jurisdictionOrRail, t.rateLabel, t.periodLabel, t.dueDate, t.collectedUsd.toFixed(2), t.remittedUsd.toFixed(2), t.payableUsd.toFixed(2), t.status])
              )
            }
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Authority</th>
                <th className="py-3 px-4">Period · GL</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4 text-right">Collected</th>
                <th className="py-3 px-4 text-right">Payable</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
              {govTaxes.map((tax) => (
                <tr key={tax.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                  <td className="py-3 px-5">
                    <div className="font-medium text-[var(--color-orbi-text)]">{tax.counterpartyName}</div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{tax.jurisdictionOrRail} · {tax.rateLabel}</div>
                  </td>
                  <td className="py-3 px-4 text-[var(--color-orbi-text-secondary)]">
                    {tax.periodLabel} · <span className="font-mono text-[var(--color-orbi-accent)]">{tax.glAccountCode}</span>
                  </td>
                  <td className="py-3 px-4 font-numeric text-[var(--color-orbi-text)]">{tax.dueDate}</td>
                  <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text-secondary)]">{formatMoney(tax.collectedUsd)}</td>
                  <td className="py-3 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)]">{formatMoney(tax.payableUsd)}</td>
                  <td className="py-3 px-4"><StatusText status={tax.status} /></td>
                  <td className="py-3 px-5 text-right">
                    {tax.payableUsd > 0.01 ? (
                      <button
                        type="button"
                        onClick={() => handleRemit(tax.id, tax.counterpartyName, tax.payableUsd)}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
                      >
                        Remit
                      </button>
                    ) : (
                      <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Filed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tax Rate Codes */}
      <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Configured Tax Codes</h3>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">Applied automatically across customer invoices and accrual journals</p>
          </div>
          <button
            type="button"
            onClick={handleAddTaxCode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Tax Code
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Code</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Jurisdiction</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4">Cadence</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
              {store.taxRates.map((tr) => (
                <tr key={tr.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                  <td className="py-3 px-5 font-mono font-medium text-[var(--color-orbi-accent)]">{tr.code}</td>
                  <td className="py-3 px-4 text-[var(--color-orbi-text)] font-medium">{tr.name}</td>
                  <td className="py-3 px-4 text-[var(--color-orbi-text-secondary)]">{tr.jurisdiction}</td>
                  <td className="py-3 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)]">{tr.ratePct.toFixed(2)}%</td>
                  <td className="py-3 px-4 text-[var(--color-orbi-text-muted)]">{tr.filingFrequency.charAt(0) + tr.filingFrequency.slice(1).toLowerCase()}</td>
                  <td className="py-3 px-4"><StatusText status={tr.status} /></td>
                  <td className="py-3 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => bankingActions.toggleTaxRateStatus(tr.id, actor, role)}
                      className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                    >
                      {tr.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* =====================================================================
   3. FISCAL PERIODS & MONTH-END CLOSE
   ===================================================================== */
const CHECKLIST_LABELS: { key: keyof FiscalPeriodChecklist; label: string; help: string }[] = [
  { key: 'trialBalanceVerified', label: 'Trial balance debits equal credits', help: 'Verify Δ $0.00 across all GL control accounts' },
  { key: 'bankReconciled', label: 'Bank & acquirer feeds reconciled', help: 'Clear unmatched MT940 / CAMT.053 breaks' },
  { key: 'depreciationPosted', label: 'Monthly depreciation schedule posted', help: 'Charge GL 5040 / credit GL 1510' },
  { key: 'pendingJournalsCleared', label: 'All pending journal approvals cleared', help: 'No unposted maker-checker entries remain' },
  { key: 'apArAged', label: 'AP & AR sub-ledger aging reviewed', help: 'Reconcile GL 1200 and GL 2080 totals' },
  { key: 'taxAccrued', label: 'Statutory taxes accrued & scheduled', help: 'Confirm GL 2050 and GL 2070 balances' },
];

export function FiscalClosePanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { confirm, toast } = useActionModal();
  const [selectedId, setSelectedId] = useState<string>(
    () => store.fiscalPeriods.find((p) => p.status === 'OPEN')?.id || store.fiscalPeriods[0]?.id || ''
  );

  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const activePeriod = store.fiscalPeriods.find((p) => p.id === selectedId) || store.fiscalPeriods[0];

  const handleSetStatus = async (period: FiscalPeriod, next: FiscalPeriod['status']) => {
    const res = await confirm({
      title: `${next === 'CLOSED' ? 'Hard close' : next === 'SOFT_CLOSED' ? 'Soft close' : 'Reopen'} ${period.label}`,
      description:
        next === 'CLOSED'
          ? 'Permanently locks this accounting period from further adjustments.'
          : next === 'SOFT_CLOSED'
          ? 'Restricts standard postings while allowing audit adjustments.'
          : 'Reopens this period for authorized adjusting entries.',
      confirmLabel: next === 'OPEN' ? 'Reopen Period' : 'Confirm Close',
      tone: next === 'CLOSED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateFiscalPeriodStatus(period.id, next, res.reason || '', actor, role);
    toast(`${period.label} updated`, 'success', `Status set to ${next.replace(/_/g, ' ')}.`);
  };

  const handleClosingEntry = async (period: FiscalPeriod) => {
    const rev = store.glAccounts.filter((a) => a.accountClass === 'REVENUE').reduce((s, a) => s + a.balance, 0);
    const exp = store.glAccounts.filter((a) => a.accountClass === 'EXPENSE').reduce((s, a) => s + a.balance, 0);
    const net = rev - exp;
    const res = await confirm({
      title: `Post period closing entry — ${period.label}`,
      description: `Closes ${formatMoney(rev)} revenue and ${formatMoney(exp)} expenses, transferring net ${formatMoney(net)} to Retained Operational Reserves (GL 3020).`,
      confirmLabel: 'Post Closing Entry',
      tone: 'warning',
      requireReason: true,
      defaultReason: `Official period-end closing entry for ${period.label}.`,
    });
    if (!res.confirmed) return;
    const closed = bankingActions.runPeriodClosingEntry(period.label, actor, role);
    toast('Closing entry posted', 'success', `Transferred ${formatMoney(closed)} net income to GL 3020.`);
  };

  if (!activePeriod) return null;
  const doneCount = CHECKLIST_LABELS.filter((c) => activePeriod.checklist[c.key]).length;
  const pct = Math.round((doneCount / CHECKLIST_LABELS.length) * 100);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
      {/* Periods List */}
      <div className="space-y-2.5">
        {store.fiscalPeriods.map((p) => {
          const isSelected = p.id === activePeriod.id;
          const pDone = CHECKLIST_LABELS.filter((c) => p.checklist[c.key]).length;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={clsx(
                'w-full text-left rounded-xl border p-4 transition-colors',
                isSelected
                  ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent-glow)]'
                  : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-border-strong)]'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--color-orbi-text)]">{p.label}</span>
                <StatusText status={p.status === 'CLOSED' ? 'LOCKED' : p.status === 'SOFT_CLOSED' ? 'IN_REVIEW' : 'ACTIVE'} />
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--color-orbi-text-muted)] font-numeric">
                {p.startDate} – {p.endDate} · {pDone}/{CHECKLIST_LABELS.length} verified
              </div>
            </button>
          );
        })}
      </div>

      {/* Checklist & Actions */}
      <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--color-orbi-border)]">
          <div>
            <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">
              {activePeriod.label} Close Checklist
            </h3>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
              {doneCount} of {CHECKLIST_LABELS.length} controls complete ({pct}%)
              {activePeriod.closedBy ? ` · Updated by ${activePeriod.closedBy}` : ''}
              {activePeriod.closedAt ? ` on ${formatDateTime(activePeriod.closedAt)}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {activePeriod.status !== 'CLOSED' && (
              <>
                <button
                  type="button"
                  onClick={() => handleClosingEntry(activePeriod)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
                >
                  Run Closing Entry
                </button>
                {activePeriod.status === 'OPEN' && (
                  <button
                    type="button"
                    onClick={() => handleSetStatus(activePeriod, 'SOFT_CLOSED')}
                    className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-warning)] text-xs font-medium text-[var(--color-orbi-warning)] transition-colors whitespace-nowrap"
                  >
                    Soft Close
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSetStatus(activePeriod, 'CLOSED')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Hard Close
                </button>
              </>
            )}
            {activePeriod.status !== 'OPEN' && (
              <button
                type="button"
                onClick={() => handleSetStatus(activePeriod, 'OPEN')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                Reopen
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[var(--color-orbi-border)]">
          {CHECKLIST_LABELS.map((item) => {
            const checked = activePeriod.checklist[item.key];
            return (
              <button
                key={item.key}
                type="button"
                disabled={activePeriod.status === 'CLOSED'}
                onClick={() => bankingActions.toggleFiscalChecklistItem(activePeriod.id, item.key)}
                className="w-full py-3.5 flex items-start gap-3 text-left hover:bg-[var(--color-orbi-surface-hover)] px-2 -mx-2 rounded-lg transition-colors disabled:opacity-70"
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-[var(--color-orbi-success)] shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0 mt-0.5" />
                )}
                <div>
                  <div className={clsx('text-sm font-medium', checked ? 'text-[var(--color-orbi-text)]' : 'text-[var(--color-orbi-text-secondary)]')}>
                    {item.label}
                  </div>
                  <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{item.help}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* =====================================================================
   4. RECURRING JOURNAL TEMPLATES
   ===================================================================== */
export function RecurringJournalsPanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const handleCreate = async () => {
    const values = await openForm({
      title: 'New Recurring Journal Template',
      description: 'Automate repetitive accruals, reserves, or amortizations with balanced Dr/Cr lines.',
      confirmLabel: 'Save Template',
      fields: [
        { name: 'name', label: 'Template Name', placeholder: 'e.g. Monthly Cloud Hosting Accrual', required: true },
        {
          name: 'frequency',
          label: 'Frequency',
          type: 'select',
          defaultValue: 'MONTHLY',
          options: [
            { value: 'WEEKLY', label: 'Weekly' },
            { value: 'MONTHLY', label: 'Monthly' },
            { value: 'QUARTERLY', label: 'Quarterly' },
          ],
        },
        { name: 'nextRunDate', label: 'Next Run Date', defaultValue: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), required: true },
        {
          name: 'debitAccount',
          label: 'Debit GL Account',
          type: 'select',
          defaultValue: '5050',
          options: store.glAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        {
          name: 'creditAccount',
          label: 'Credit GL Account',
          type: 'select',
          defaultValue: '2080',
          options: store.glAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        { name: 'amount', label: 'Amount (USD)', type: 'number', defaultValue: '10000', required: true },
        { name: 'description', label: 'Journal Description', type: 'textarea', required: true },
      ],
    });
    if (!values) return;
    const amount = Math.max(0.01, parseFloat(values.amount) || 0);
    const drAcc = store.glAccounts.find((a) => a.code === values.debitAccount);
    const crAcc = store.glAccounts.find((a) => a.code === values.creditAccount);
    bankingActions.saveRecurringJournal(
      {
        name: values.name.trim(),
        frequency: values.frequency as RecurringJournalTemplate['frequency'],
        nextRunDate: values.nextRunDate,
        status: 'ACTIVE',
        currency: 'USD',
        source: 'MANUAL',
        description: values.description.trim(),
        lines: [
          { accountCode: values.debitAccount, accountName: drAcc?.name || values.debitAccount, debit: amount, credit: 0, memo: 'Scheduled debit' },
          { accountCode: values.creditAccount, accountName: crAcc?.name || values.creditAccount, debit: 0, credit: amount, memo: 'Scheduled credit' },
        ],
      },
      actor,
      role
    );
    toast('Template created', 'success', `${values.name} scheduled (${values.frequency}).`);
  };

  const handleRunNow = async (tpl: RecurringJournalTemplate) => {
    const total = tpl.lines.reduce((s, l) => s + l.debit, 0);
    const res = await confirm({
      title: `Run "${tpl.name}" now`,
      description: `Immediately posts a balanced journal of ${formatMoney(total, tpl.currency)} and advances the next scheduled run date.`,
      confirmLabel: 'Post Now',
    });
    if (!res.confirmed) return;
    bankingActions.runRecurringJournalNow(tpl.id, actor, role);
    toast('Recurring entry posted', 'success', `${tpl.name} executed and posted to General Ledger.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--color-orbi-text-muted)]">
          Pre-approved double-entry templates for accruals, provisions, and scheduled amortization entries.
        </p>
        <button
          type="button"
          onClick={handleCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New Template
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {store.recurringJournals.map((tpl) => {
          const total = tpl.lines.reduce((s, l) => s + l.debit, 0);
          return (
            <div
              key={tpl.id}
              className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                      <CopyId value={tpl.id} />
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Repeat className="w-3 h-3" />
                        {tpl.frequency.charAt(0) + tpl.frequency.slice(1).toLowerCase()}
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-semibold text-[var(--color-orbi-text)]">{tpl.name}</h4>
                  </div>
                  <StatusText status={tpl.status} />
                </div>
                <p className="mt-2 text-xs text-[var(--color-orbi-text-muted)]">{tpl.description}</p>
                <div className="mt-3 pt-3 border-t border-[var(--color-orbi-border)] space-y-1.5 text-xs">
                  {tpl.lines.map((l, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="text-[var(--color-orbi-text-secondary)] truncate">
                        <span className="font-mono text-[var(--color-orbi-accent)] mr-1.5">{l.accountCode}</span>
                        {l.accountName}
                      </span>
                      <span className="font-numeric text-[var(--color-orbi-text)] shrink-0">
                        {l.debit > 0 ? `Dr ${formatMoney(l.debit, tpl.currency)}` : `Cr ${formatMoney(l.credit, tpl.currency)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--color-orbi-border)]">
                <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-numeric">
                  Next: {tpl.nextRunDate} · {formatMoney(total, tpl.currency)}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bankingActions.toggleRecurringJournalStatus(tpl.id, actor, role)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors"
                  >
                    {tpl.status === 'ACTIVE' ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {tpl.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunNow(tpl)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                  >
                    Run Now
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Link2, Plus, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { BankStatementLine } from '../../types';
import { bankingActions, useBankingStore } from '../../lib/bankingStore';
import { useAuth } from '../../lib/auth';
import { useActionModal } from '../ui/ActionModal';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatMoney,
  formatRelativeTime,
  StatusText,
  TableSearchInput,
} from '../ui/Primitives';

export function ReconciliationPanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BankStatementLine['status']>('ALL');

  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const cashAccounts = useMemo(
    () => store.glAccounts.filter((a) => ['1010', '1020', '1030', '1040', '1050'].includes(a.code)),
    [store.glAccounts]
  );

  const summary = useMemo(() => {
    const matched = store.bankStatementLines.filter((l) => l.status === 'MATCHED').length;
    const unmatched = store.bankStatementLines.filter((l) => l.status === 'UNMATCHED').length;
    const exceptions = store.bankStatementLines.filter((l) => l.status === 'EXCEPTION').length;
    const exceptionValue = store.bankStatementLines
      .filter((l) => l.status === 'EXCEPTION' || l.status === 'UNMATCHED')
      .reduce((s, l) => s + l.amount, 0);
    return { matched, unmatched, exceptions, exceptionValue, total: store.bankStatementLines.length };
  }, [store.bankStatementLines]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.bankStatementLines.filter((l) => {
      if (accountFilter !== 'ALL' && l.glAccountCode !== accountFilter) return false;
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.reference.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.sourceFile.toLowerCase().includes(q)
      );
    });
  }, [store.bankStatementLines, search, accountFilter, statusFilter]);

  const handleAutoMatch = () => {
    const matched = bankingActions.autoMatchBankLines(actor, role);
    toast(
      matched > 0 ? `Auto-matched ${matched} line${matched === 1 ? '' : 's'}` : 'No new exact matches found',
      matched > 0 ? 'success' : 'info',
      matched > 0 ? 'Statement references reconciled against posted GL journals.' : 'Unmatched lines require manual review or adjustment journals.'
    );
  };

  const handleImportLine = async () => {
    const values = await openForm({
      title: 'Import Bank Statement Line',
      description: 'Add a feed line from MT940, CAMT.053, or acquirer CSV for three-way ledger matching.',
      confirmLabel: 'Add Statement Line',
      fields: [
        {
          name: 'glAccountCode',
          label: 'Cash / Clearing GL Account',
          type: 'select',
          defaultValue: '1010',
          options: cashAccounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
        },
        { name: 'bankDate', label: 'Value Date', defaultValue: new Date().toISOString().slice(0, 10), required: true },
        { name: 'reference', label: 'Bank Reference', placeholder: 'e.g. FNW-2026-9910', required: true },
        { name: 'description', label: 'Bank Narrative', placeholder: 'Counterparty or settlement batch description', required: true },
        { name: 'amount', label: 'Amount (USD)', type: 'number', defaultValue: '1000', required: true },
        {
          name: 'direction',
          label: 'Movement Direction',
          type: 'select',
          defaultValue: 'DEBIT',
          options: [
            { value: 'DEBIT', label: 'Inflow / Deposit (Debit Cash)' },
            { value: 'CREDIT', label: 'Outflow / Fee (Credit Cash)' },
          ],
        },
        { name: 'sourceFile', label: 'Source Statement File', defaultValue: 'manual-mt940-import.csv', required: true },
      ],
    });
    if (!values) return;
    bankingActions.addBankStatementLine(
      {
        glAccountCode: values.glAccountCode,
        bankDate: values.bankDate,
        reference: values.reference.trim(),
        description: values.description.trim(),
        amount: parseFloat(values.amount) || 0,
        direction: values.direction as 'DEBIT' | 'CREDIT',
        currency: 'USD',
        sourceFile: values.sourceFile.trim(),
      },
      actor,
      role
    );
    toast('Statement line imported', 'success', `${values.reference} queued for reconciliation.`);
  };

  const handleAdjustAndMatch = async (line: BankStatementLine) => {
    const offsetOptions = store.glAccounts
      .filter((a) => a.code !== line.glAccountCode)
      .map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }));
    const values = await openForm({
      title: `Post adjustment for ${line.reference}`,
      description: `Posts a balanced journal matching ${formatMoney(line.amount, line.currency)} on GL ${line.glAccountCode} and marks this statement line matched.`,
      confirmLabel: 'Post Adjustment & Match',
      fields: [
        {
          name: 'offsetGlCode',
          label: 'Offset GL Account',
          type: 'select',
          defaultValue: line.direction === 'CREDIT' ? '5010' : '4010',
          options: offsetOptions,
        },
        { name: 'reason', label: 'Reconciliation Note', type: 'textarea', defaultValue: line.description, required: true },
      ],
    });
    if (!values) return;
    const cashGl = store.glAccounts.find((a) => a.code === line.glAccountCode);
    const offsetGl = store.glAccounts.find((a) => a.code === values.offsetGlCode);
    const entry = bankingActions.postJournalEntry({
      reference: line.reference,
      description: `Reconciliation adjustment: ${values.reason}`,
      currency: line.currency,
      source: 'SETTLEMENT',
      actor,
      role,
      lines: [
        {
          accountCode: line.glAccountCode,
          accountName: cashGl?.name || line.glAccountCode,
          debit: line.direction === 'DEBIT' ? line.amount : 0,
          credit: line.direction === 'CREDIT' ? line.amount : 0,
          memo: line.sourceFile,
        },
        {
          accountCode: values.offsetGlCode,
          accountName: offsetGl?.name || values.offsetGlCode,
          debit: line.direction === 'CREDIT' ? line.amount : 0,
          credit: line.direction === 'DEBIT' ? line.amount : 0,
          memo: 'Recon break offset',
        },
      ],
    });
    bankingActions.matchBankStatementLine(line.id, 'MATCHED', entry.id, actor, role);
    toast('Break resolved', 'success', `Posted ${entry.id} and reconciled ${line.reference}.`);
  };

  const handleSignOffAccount = async (code: string, name: string) => {
    const res = await confirm({
      title: `Sign off reconciliation — GL ${code}`,
      description: `Confirm that external bank balances and sub-ledger control totals match ${name}.`,
      confirmLabel: 'Sign Off Reconciled',
      requireReason: true,
      defaultReason: 'Verified bank feed balance against General Ledger trial total.',
    });
    if (!res.confirmed) return;
    bankingActions.completeAccountReconciliation(code, actor, role);
    toast(`GL ${code} reconciled`, 'success', 'Reconciliation timestamp updated.');
  };

  const exportCsv = () => {
    downloadCsv(
      'orbi-reconciliation.csv',
      ['ID', 'GL Account', 'Date', 'Reference', 'Description', 'Direction', 'Amount', 'Status', 'Matched Journal', 'Source File'],
      filtered.map((l) => [l.id, l.glAccountCode, l.bankDate, l.reference, l.description, l.direction, l.amount.toFixed(2), l.status, l.matchedJournalId || '', l.sourceFile])
    );
  };

  return (
    <div className="space-y-5">
      {/* Control Account Reconciliation Status Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {cashAccounts.map((acc) => {
          const openBreaks = store.bankStatementLines.filter(
            (l) => l.glAccountCode === acc.code && l.status !== 'MATCHED'
          ).length;
          return (
            <div
              key={acc.code}
              className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono font-medium text-[var(--color-orbi-accent)]">GL {acc.code}</span>
                  <span className={openBreaks > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-success)]'}>
                    {openBreaks > 0 ? `${openBreaks} open` : 'Matched'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[var(--color-orbi-text)] truncate">{acc.name}</div>
                <div className="mt-2 text-base font-semibold font-numeric text-[var(--color-orbi-text)]">
                  {formatMoney(acc.balance, acc.currency)}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--color-orbi-border)]">
                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                  {formatRelativeTime(acc.reconciledAt)}
                </span>
                <button
                  type="button"
                  onClick={() => handleSignOffAccount(acc.code, acc.name)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-orbi-accent)] hover:underline"
                >
                  <ShieldCheck className="w-3 h-3" />
                  Sign off
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search reference, narrative, file…" />
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="Filter GL account"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
          >
            <option value="ALL">All cash accounts</option>
            {cashAccounts.map((a) => (
              <option key={a.code} value={a.code}>GL {a.code}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BankStatementLine['status'])}
            aria-label="Filter match status"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
          >
            <option value="ALL">All ({summary.total})</option>
            <option value="MATCHED">Matched ({summary.matched})</option>
            <option value="UNMATCHED">Unmatched ({summary.unmatched})</option>
            <option value="EXCEPTION">Exceptions ({summary.exceptions})</option>
          </select>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <ExportButton onClick={exportCsv} label="Export Recon" />
          <button
            type="button"
            onClick={handleAutoMatch}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Auto-Match
          </button>
          <button
            type="button"
            onClick={handleImportLine}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Import Feed Line
          </button>
        </div>
      </div>

      {/* Statement Line Matching Table */}
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Reference</th>
                <th className="py-3 px-4">GL</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Bank Narrative &amp; Source</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Matched Journal</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.map((line) => (
                <tr key={line.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                  <td className="py-3 px-5 whitespace-nowrap">
                    <CopyId value={line.reference} />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[var(--color-orbi-accent)]">{line.glAccountCode}</td>
                  <td className="py-3 px-4 font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">{line.bankDate}</td>
                  <td className="py-3 px-4">
                    <div className="text-xs font-medium text-[var(--color-orbi-text)]">{line.description}</div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono">{line.sourceFile}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-numeric text-xs whitespace-nowrap">
                    <span className={line.direction === 'DEBIT' ? 'text-[var(--color-orbi-success)] font-medium' : 'text-[var(--color-orbi-text)] font-medium'}>
                      {line.direction === 'DEBIT' ? '+' : '−'}{formatMoney(line.amount, line.currency)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                    {line.matchedJournalId ? <CopyId value={line.matchedJournalId} /> : '—'}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={line.status === 'EXCEPTION' ? 'DISPUTED' : line.status} />
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    {line.status !== 'MATCHED' ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAdjustAndMatch(line)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Adjust &amp; Match
                        </button>
                        {line.status !== 'EXCEPTION' && (
                          <button
                            type="button"
                            onClick={() => {
                              bankingActions.matchBankStatementLine(line.id, 'EXCEPTION', undefined, actor, role);
                              toast('Flagged as exception', 'warning', `${line.reference} escalated for investigation.`);
                            }}
                            className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-warning)] hover:border-[var(--color-orbi-warning)] transition-colors"
                            title="Flag exception"
                            aria-label="Flag exception"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-orbi-success)]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Reconciled
                      </span>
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

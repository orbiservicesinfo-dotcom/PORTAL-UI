import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CheckCircle2, ShieldAlert, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import type { ApprovalItem } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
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

type StatusTab = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const CATEGORY_LABELS: Record<ApprovalItem['category'], string> = {
  TREASURY_WITHDRAW: 'Treasury Movement',
  TREASURY_REFUND: 'Treasury Refund',
  JOURNAL_REVERSAL: 'Journal Reversal',
  WALLET_CREDIT: 'Wallet Adjustment',
  FINANCIAL_EXCEPTION: 'Financial Exception',
  AUTOSWEEP: 'Autosweep Policy',
  APPROVER_CHANGE: 'Approver Change',
  ORG_ADMIN_CHANGE: 'Org Admin Change',
  OPS_ACTION: 'Ops Runbook Action',
};

export function ApprovalsView({ initialFocusId }: { initialFocusId?: string }) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { confirm, openForm, toast } = useActionModal();
  const [statusTab, setStatusTab] = useState<StatusTab>('PENDING');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialFocusId || null);

  useEffect(() => {
    if (initialFocusId) {
      setSelectedId(initialFocusId);
      const match = store.approvals.find((a) => a.id === initialFocusId);
      if (match && match.status !== 'PENDING') {
        setStatusTab('ALL');
      }
    }
  }, [initialFocusId, store.approvals]);

  const counts = useMemo(
    () => ({
      pending: store.approvals.filter((a) => a.status === 'PENDING').length,
      approved: store.approvals.filter((a) => a.status === 'APPROVED').length,
      rejected: store.approvals.filter((a) => a.status === 'REJECTED').length,
      critical: store.approvals.filter((a) => a.status === 'PENDING' && a.severity === 'CRITICAL').length,
      exposure: store.approvals
        .filter((a) => a.status === 'PENDING' && a.amount)
        .reduce((s, a) => s + (a.amount || 0), 0),
    }),
    [store.approvals]
  );

  const filtered = useMemo(() => {
    return store.approvals.filter((item) => {
      if (statusTab !== 'ALL' && item.status !== statusTab) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.id.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.requestedBy.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.approvals, statusTab, categoryFilter, search]);

  const selected = store.approvals.find((a) => a.id === selectedId) || null;
  const currentActorName = session?.user.name || 'Operator';
  const currentActorId = session?.user.id || '';
  const currentActorNorm = currentActorName.trim().toLowerCase();
  const currentActorIdNorm = currentActorId.trim().toLowerCase();

  const isMaker = selected
    ? (Boolean(selected.requestedById && currentActorIdNorm) &&
        selected.requestedById?.toLowerCase() === currentActorIdNorm) ||
      selected.requestedBy.trim().toLowerCase() === currentActorNorm
    : false;
  const hasAlreadySigned = selected
    ? (selected.checkerSignatures || []).some(
        (s) =>
          (Boolean(currentActorIdNorm && s.actorUserId) &&
            s.actorUserId?.toLowerCase() === currentActorIdNorm) ||
          s.actorId === currentActorNorm
      )
    : false;
  const nextCount = selected ? (selected.checkerSignatures?.length ?? selected.checkerCount) + 1 : 1;
  const requiredCount = selected ? Math.max(1, selected.checkerRequired) : 2;
  const isFinalSignature = nextCount >= requiredCount;

  const handleDecision = async (item: ApprovalItem, decision: 'APPROVED' | 'REJECTED') => {
    const itemNextCount = (item.checkerSignatures?.length ?? item.checkerCount) + 1;
    const itemReq = Math.max(1, item.checkerRequired);
    const willExecute = decision === 'APPROVED' && itemNextCount >= itemReq;

    const verified = await requestStepUpAuth(openForm, {
      actor: currentActorName,
      role: session?.role || 'ADMIN',
      actionLabel: `${decision === 'REJECTED' ? 'Reject' : willExecute ? 'Approve & Execute' : 'Sign'} ${item.category}`,
      targetId: item.id,
      force: willExecute,
    });
    if (!verified) {
      toast('Verification cancelled', 'warning', 'Step-up MFA verification is required for approval actions.');
      return;
    }

    const res = await confirm({
      title: `${
        decision === 'REJECTED'
          ? 'Reject'
          : willExecute
          ? 'Approve & Execute'
          : 'Approve'
      } ${item.id}`,
      description: item.title,
      confirmLabel:
        decision === 'REJECTED'
          ? 'Reject'
          : willExecute
          ? 'Approve & Execute'
          : `Approve (${itemNextCount}/${itemReq})`,
      tone: decision === 'REJECTED' ? 'danger' : 'primary',
      requireReason: true,
      reasonLabel: 'Note',
      reasonPlaceholder:
        decision === 'APPROVED'
          ? 'Add an approval note.'
          : 'Add a rejection reason.',
      defaultReason: decision === 'APPROVED' ? 'Approved.' : '',
    });
    if (!res.confirmed) return;

    try {
      const outcome = bankingActions.resolveApproval(
        item.id,
        decision,
        res.reason,
        currentActorName,
        session?.role || 'SUPER_ADMIN',
        { actorId: currentActorId }
      );

      if (outcome.status === 'PENDING') {
        toast(`Approved ${item.id} (${outcome.checkerCount}/${outcome.checkerRequired})`, 'success', 'Waiting for remaining approval.');
      } else if (outcome.status === 'APPROVED') {
        toast(
          `Executed ${item.id}`,
          'success',
          outcome.executedRef ? `Reference ${outcome.executedRef}` : 'Completed.'
        );
      } else {
        toast(`Rejected ${item.id}`, 'warning', 'Request closed.');
      }
    } catch (err: any) {
      toast('Action blocked', 'error', err?.message || 'Unable to process request.');
    }
  };

  const exportList = () => {
    downloadCsv(
      'orbi-approvals-inbox.csv',
      ['ID', 'Category', 'Title', 'Requested By', 'Severity', 'Amount', 'Currency', 'Status', 'Requested At'],
      filtered.map((a) => [
        a.id,
        CATEGORY_LABELS[a.category],
        a.title,
        a.requestedBy,
        a.severity,
        a.amount ?? '',
        a.currency ?? '',
        a.status,
        a.requestedAt,
      ])
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Approvals & Financial Exceptions"
        subtitle="Centralized maker–checker inbox for treasury withdrawals, reconciliation exception resolutions, autosweep mandates, org admin changes, and production runbooks."
        actions={<ExportButton onClick={exportList} />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Awaiting Sign-Off" value={String(counts.pending)} meta="Maker–checker queue" tone={counts.pending > 0 ? 'warning' : 'default'} />
        <MetricTile label="Critical Requests" value={String(counts.critical)} meta="2-checker quorum mandatory" tone={counts.critical > 0 ? 'danger' : 'default'} />
        <MetricTile label="Pending Value" value={formatMoney(counts.exposure, 'USD', true)} meta="Total notional awaiting release" />
        <MetricTile label="Approved (Session)" value={String(counts.approved)} meta={`${counts.rejected} rejected`} tone="success" />
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedTabs
          value={statusTab}
          onChange={setStatusTab}
          tabs={[
            { value: 'PENDING', label: 'Pending', count: counts.pending },
            { value: 'APPROVED', label: 'Approved', count: counts.approved },
            { value: 'REJECTED', label: 'Rejected', count: counts.rejected },
            { value: 'ALL', label: 'All', count: store.approvals.length },
          ]}
        />
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
          >
            <option value="ALL">All categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search ID, maker, title…" />
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Request ID</th>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Maker</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Quorum</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
                    No approvals match the selected filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={clsx(
                      'cursor-pointer transition-colors hover:bg-[var(--color-orbi-surface-hover)]',
                      selectedId === item.id && 'bg-[var(--color-orbi-accent-glow)]/50'
                    )}
                  >
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <CopyId value={item.id} />
                    </td>
                    <td className="py-3.5 px-4 max-w-[300px]">
                      <div className="font-medium text-[var(--color-orbi-text)] truncate">{item.title}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] truncate mt-0.5">{item.subtitle}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">{item.requestedBy}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{item.requestedRole.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)] whitespace-nowrap">
                      {item.amount ? formatMoney(item.amount, item.currency) : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {item.checkerCount} / {item.checkerRequired}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText status={item.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                      {item.status === 'PENDING' ? formatRelativeTime(item.slaDeadline) : 'Completed'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Wide Inspection & Diff Prompt Page */}
      <AnimatePresence>
        {selected && (
          <motion.div
            key="apr-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[3px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedId(null);
            }}
          >
            <motion.div
              key={selected.id}
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={ORBI_SPRING}
              className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
            >
            <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-[var(--color-orbi-text-muted)]">
                  {selected.id} · {CATEGORY_LABELS[selected.category]} · <StatusText status={selected.severity} />
                </div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--color-orbi-text)] leading-snug">
                  {selected.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Requested by</div>
                  <div className="mt-1 font-medium text-[var(--color-orbi-text)]">
                    {selected.requestedBy} ({selected.requestedRole.replace(/_/g, ' ')})
                  </div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Submitted</div>
                  <div className="mt-1 font-numeric text-[var(--color-orbi-text)]">
                    {formatDateTime(selected.requestedAt)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Approval Quorum</div>
                  <div className="mt-1 font-numeric text-[var(--color-orbi-text)]">
                    {selected.checkerCount} of {selected.checkerRequired} checkers signed
                  </div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Current Status</div>
                  <div className="mt-1">
                    <StatusText status={selected.status} />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] mb-1.5">
                  Maker Justification
                </h3>
                <p className="text-sm text-[var(--color-orbi-text)] leading-relaxed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] rounded-lg p-3.5">
                  {selected.reason}
                </p>
              </div>

              {/* Before -> After Diff Preview */}
              {selected.beforeSnapshot && selected.afterSnapshot && (
                <div>
                  <h3 className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] mb-2">
                    State Change Preview (Before → After)
                  </h3>
                  <div className="rounded-lg border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                    {Object.keys(selected.beforeSnapshot).map((key) => (
                      <div key={key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3.5 py-2.5 text-xs">
                        <div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{key}</div>
                          <div className="font-numeric text-[var(--color-orbi-text-secondary)] mt-0.5">
                            {String(selected.beforeSnapshot?.[key] ?? '—')}
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                        <div className="text-right">
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Proposed</div>
                          <div className="font-numeric font-medium text-[var(--color-orbi-text)] mt-0.5">
                            {String(selected.afterSnapshot?.[key] ?? '—')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Checker Signatures Timeline */}
              <div>
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text-secondary)] mb-2">
                  Checker Signatures ({selected.checkerSignatures?.length ?? selected.checkerCount} / {selected.checkerRequired})
                </h3>
                {selected.checkerSignatures && selected.checkerSignatures.length > 0 ? (
                  <div className="rounded-lg border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                    {selected.checkerSignatures.map((sig, idx) => (
                      <div key={`${sig.actorId}-${idx}`} className="px-3.5 py-2.5 text-xs bg-[var(--color-orbi-surface-elevated)]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--color-orbi-text)]">
                            {sig.actorName} ({sig.role.replace(/_/g, ' ')})
                          </span>
                          <span className="font-numeric text-[11px] text-[var(--color-orbi-text-muted)]">
                            {formatDateTime(sig.signedAt)}
                          </span>
                        </div>
                        {sig.note && (
                          <div className="mt-1 text-[var(--color-orbi-text-muted)]">{sig.note}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[var(--color-orbi-border)] px-3.5 py-3 text-xs text-[var(--color-orbi-text-muted)]">
                    No checker signatures recorded yet. Requires {selected.checkerRequired} distinct operators (excluding maker {selected.requestedBy}).
                  </div>
                )}
              </div>

              {selected.resolutionNote && (
                <div className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5 text-xs space-y-1">
                  <div className="font-medium text-[var(--color-orbi-text)]">
                    Resolved by {selected.resolvedBy} · {selected.resolvedAt ? formatDateTime(selected.resolvedAt) : ''}
                  </div>
                  <div className="text-[var(--color-orbi-text-muted)]">{selected.resolutionNote}</div>
                </div>
              )}
            </div>

            {selected.status === 'PENDING' && (
              <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleDecision(selected, 'REJECTED')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors whitespace-nowrap"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={isMaker || hasAlreadySigned}
                  onClick={() => handleDecision(selected, 'APPROVED')}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                    isMaker || hasAlreadySigned
                      ? 'bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text-muted)] cursor-not-allowed border border-[var(--color-orbi-border)]'
                      : 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                  )}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isMaker
                    ? 'Maker Cannot Approve'
                    : hasAlreadySigned
                      ? 'Already Signed'
                      : isFinalSignature
                        ? `Approve & Execute (${nextCount}/${requiredCount})`
                        : `Approve (${nextCount}/${requiredCount})`}
                  </button>
              </div>
            )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

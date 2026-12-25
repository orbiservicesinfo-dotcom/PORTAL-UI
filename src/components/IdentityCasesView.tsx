import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, CheckCircle2, Eye, Mail, MapPin, RotateCcw, ShieldCheck, UserRoundSearch, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { getInitials } from './ui/profileThemes';
import { ORBI_EASE, ORBI_SPRING, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatDateTime,
  formatRelativeTime,
} from './ui/Primitives';
import type { IdentityCase } from '../types';

export function IdentityCasesView({
  initialFocusId,
  initialSearch,
}: {
  initialFocusId?: string;
  initialSearch?: string;
} = {}) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, toast } = useActionModal();

  const [statusFilter, setStatusFilter] = useState<'ALL' | IdentityCase['status']>('ALL');
  const [search, setSearch] = useState(initialSearch || '');
  const [selectedId, setSelectedId] = useState<string | null>(initialFocusId || null);

  React.useEffect(() => {
    const targetId = initialFocusId || initialSearch;
    if (!targetId) return;
    const match = store.identityCases.find(
      (c) => c.id.toLowerCase() === targetId.trim().toLowerCase()
    );
    if (match) {
      setStatusFilter('ALL');
      setSelectedId(match.id);
    } else if (initialSearch) {
      setSearch(initialSearch);
    }
  }, [initialFocusId, initialSearch, store.identityCases]);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'RISK_OFFICER';
  const canReview = hasPermission('kyc.review') || hasPermission('document.review') || hasPermission('admin.approve');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.identityCases.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.applicantName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [store.identityCases, statusFilter, search]);

  const selected = store.identityCases.find((c) => c.id === selectedId) || null;

  const handleDecision = async (item: IdentityCase, decision: IdentityCase['status']) => {
    const { confirmed, reason } = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : decision === 'REJECTED' ? 'Reject' : 'Request Resubmission'} · ${item.applicantName}`,
      description: 'This decision syncs immediately with the applicant profile KYC status and records an immutable audit event.',
      confirmLabel: decision === 'APPROVED' ? 'Approve Identity' : decision === 'REJECTED' ? 'Reject Case' : 'Request Resubmit',
      tone: decision === 'REJECTED' ? 'danger' : decision === 'RESUBMIT_REQUESTED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.reviewIdentityCase(item.id, decision, reason, actor, role);
    toast('Identity case updated', 'success', `${item.applicantName} → ${decision}`);
  };

  const pendingCount = store.identityCases.filter((c) => c.status === 'PENDING' || c.status === 'IN_REVIEW').length;
  const pepCount = store.identityCases.filter((c) => c.pepMatch || c.sanctionHit).length;
  const avgOcr = store.identityCases.length
    ? Math.round(store.identityCases.reduce((s, c) => s + c.ocrMatchPct, 0) / store.identityCases.length)
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Identity & KYC Cases"
        subtitle="Review individual KYC and business KYB packets with biometric, OCR, and PEP screening synced to user accounts."
        actions={
          <ExportButton
            onClick={() =>
              downloadCsv(
                'orbi-identity-cases.csv',
                ['ID', 'Applicant', 'Type', 'Country', 'Document', 'Risk Score', 'OCR %', 'PEP', 'Status'],
                filtered.map((c) => [c.id, c.applicantName, c.entityType, c.country, c.documentType, c.riskScore, c.ocrMatchPct, c.pepMatch ? 'YES' : 'NO', c.status])
              )
            }
          />
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Queue Pending Review" value={pendingCount} meta="Awaiting officer sign-off" tone={pendingCount > 0 ? 'warning' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="PEP / Sanctions Hits" value={pepCount} meta="Enhanced due diligence" tone={pepCount > 0 ? 'danger' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Mean OCR Match" value={`${avgOcr}%`} meta="Document scan quality" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Approved Cases" value={store.identityCases.filter((c) => c.status === 'APPROVED').length} meta="Synced as Verified users" tone="success" />
        </StaggerItem>
      </StaggerGroup>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <SegmentedTabs
          value={statusFilter}
          onChange={setStatusFilter}
          tabs={[
            { value: 'ALL', label: 'All Cases', count: store.identityCases.length },
            { value: 'IN_REVIEW', label: 'In Review', count: store.identityCases.filter((c) => c.status === 'IN_REVIEW').length },
            { value: 'PENDING', label: 'Pending', count: store.identityCases.filter((c) => c.status === 'PENDING').length },
            { value: 'RESUBMIT_REQUESTED', label: 'Resubmit', count: store.identityCases.filter((c) => c.status === 'RESUBMIT_REQUESTED').length },
            { value: 'APPROVED', label: 'Approved', count: store.identityCases.filter((c) => c.status === 'APPROVED').length },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search applicant, email, country…" />
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Applicant</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Screening</th>
                <th className="py-3 px-4 text-right">OCR / Risk</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Submitted</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer group"
                >
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <div
                        className={clsx(
                          'w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0',
                          item.entityType === 'BUSINESS' ? 'bg-indigo-600' : 'bg-blue-600'
                        )}
                      >
                        {getInitials(item.applicantName)}
                      </div>
                      <div>
                        <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">
                          {item.applicantName}
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                          {item.id} · {item.entityType} · {item.country}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                    {item.documentType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                    Liveness: <span className="font-medium">{item.livenessStatus}</span>
                    {item.pepMatch && <span className="text-[var(--color-orbi-danger)]"> · PEP Hit</span>}
                    {item.sanctionHit && <span className="text-[var(--color-orbi-danger)]"> · Sanctions</span>}
                  </td>
                  <td className="py-3.5 px-4 text-right font-numeric text-xs">
                    <span className="text-[var(--color-orbi-text)] font-semibold">{item.ocrMatchPct}%</span>
                    <span className="text-[var(--color-orbi-text-muted)]"> · Risk {item.riskScore}</span>
                  </td>
                  <td className="py-3.5 px-4"><StatusText status={item.status} /></td>
                  <td className="py-3.5 px-4 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                    {formatRelativeTime(item.submittedAt)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(item.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" /> Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Wide Prompt Page for KYC Review */}
      <AnimatePresence>
        {selected && (
          <motion.div
            key="kyc-modal-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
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
              <div
                className={clsx(
                  'px-6 py-5 text-white bg-gradient-to-r flex items-start justify-between gap-4 shrink-0',
                  selected.entityType === 'BUSINESS'
                    ? 'from-[#1E3A8A] via-[#3730A3] to-[#4338CA]'
                    : 'from-[#0F3D6E] via-[#0B57D0] to-[#1D4ED8]'
                )}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-base font-bold shrink-0">
                    {getInitials(selected.applicantName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold truncate">{selected.applicantName}</h2>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[10px] font-semibold uppercase tracking-wide">
                        {selected.entityType}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[10px] font-mono">
                        {selected.id}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-blue-100/95">
                      <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5 opacity-85" />{selected.email}</span>
                      <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 opacity-85" />{selected.country}</span>
                      <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 opacity-85" />{selected.documentType.replace(/_/g, ' ')}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-xl p-2 bg-white/10 hover:bg-white/20 text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-5 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">OCR Match</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{selected.ocrMatchPct}%</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Risk Score</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{selected.riskScore}/100</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Liveness</div>
                    <div className="mt-1 text-sm font-semibold">{selected.livenessStatus}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">PEP / Watchlist</div>
                    <div className="mt-1 text-sm font-semibold">{selected.pepMatch || selected.sanctionHit ? 'Match Flagged' : 'Clear'}</div>
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4">
                  <div className="text-xs font-medium text-[var(--color-orbi-text-muted)] mb-1">Compliance Notes</div>
                  <p className="text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">{selected.notes}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!canReview}
                    onClick={() => handleDecision(selected, 'APPROVED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Identity
                  </button>
                  <button
                    type="button"
                    disabled={!canReview}
                    onClick={() => handleDecision(selected, 'RESUBMIT_REQUESTED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Request Resubmission
                  </button>
                  <button
                    type="button"
                    disabled={!canReview}
                    onClick={() => handleDecision(selected, 'REJECTED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject Case
                  </button>
                  {selected.userId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        window.dispatchEvent(
                          new CustomEvent('app:navigate', { detail: { view: 'users', params: { userId: selected.userId } } })
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-surface-hover)] ml-auto"
                    >
                      <UserRoundSearch className="w-3.5 h-3.5" />
                      Open Customer Profile
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

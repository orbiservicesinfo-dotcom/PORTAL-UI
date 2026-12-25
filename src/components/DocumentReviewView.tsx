import React, { useState } from 'react';
import { CheckCircle2, FileText, RefreshCw, XCircle } from 'lucide-react';
import clsx from 'clsx';
import type { DocumentReviewItem } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  formatDateTime,
  MetricTile,
  PageHeader,
  StatusText,
} from './ui/Primitives';

export function DocumentReviewView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { confirm, toast } = useActionModal();
  const [selectedId, setSelectedId] = useState<string>(store.documents[0]?.id || '');

  const selected = store.documents.find((d) => d.id === selectedId) || store.documents[0];
  const pendingCount = store.documents.filter((d) => d.status === 'PENDING').length;

  const decide = async (doc: DocumentReviewItem, nextStatus: DocumentReviewItem['status']) => {
    const labelMap: Record<DocumentReviewItem['status'], string> = {
      VERIFIED: 'Approve Document',
      REJECTED: 'Reject Document',
      RESUBMIT_REQUESTED: 'Request Resubmission',
      PENDING: 'Return to Pending',
    };
    const res = await confirm({
      title: `${labelMap[nextStatus]} — ${doc.id}`,
      description: `${doc.applicantName} · ${doc.documentType.replace(/_/g, ' ')} (${doc.referenceCode})`,
      confirmLabel: labelMap[nextStatus],
      tone: nextStatus === 'REJECTED' ? 'danger' : nextStatus === 'RESUBMIT_REQUESTED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.reviewDocument(
      doc.id,
      nextStatus,
      res.reason,
      session?.user.name || 'Compliance Officer',
      session?.role || 'RISK_OFFICER'
    );
    toast(`${doc.id} marked ${nextStatus.replace(/_/g, ' ').toLowerCase()}`, 'success', doc.applicantName);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Document Verification Desk"
        subtitle="Inspect submitted KYC/KYB identity documents, incorporation certificates, and tax filings with audited verification decisions."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="Pending Review" value={String(pendingCount)} meta="Documents awaiting decision" tone={pendingCount > 0 ? 'warning' : 'success'} />
        <MetricTile label="Verified Documents" value={String(store.documents.filter((d) => d.status === 'VERIFIED').length)} meta="Accepted for onboarding" tone="success" />
        <MetricTile label="Total Queue" value={String(store.documents.length)} meta="Individual, merchant & org" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
          {store.documents.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => setSelectedId(doc.id)}
              className={clsx(
                'w-full text-left px-5 py-4 transition-colors hover:bg-[var(--color-orbi-surface-hover)]',
                selected?.id === doc.id && 'bg-[var(--color-orbi-accent-glow)]/50'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{doc.applicantName}</span>
                <StatusText status={doc.status} />
              </div>
              <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                {doc.documentType.replace(/_/g, ' ')} · {doc.country} · {doc.confidenceLabel}
              </div>
            </button>
          ))}
        </div>

        {selected && (
          <section className="xl:col-span-7 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--color-orbi-border)] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                  <CopyId value={selected.id} />
                  <span>·</span>
                  <span>{selected.entityType}</span>
                  <span>·</span>
                  <StatusText status={selected.status} />
                </div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--color-orbi-text)]">{selected.applicantName}</h2>
              </div>
              <span className="text-xs text-[var(--color-orbi-text-muted)]">{formatDateTime(selected.submittedAt)}</span>
            </div>

            {/* Clean Document Inspection Preview Frame */}
            <div className="rounded-xl border border-dashed border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface-elevated)] p-8 flex flex-col items-center justify-center text-center">
              <FileText className="w-10 h-10 text-[var(--color-orbi-accent)] opacity-75 mb-3" />
              <div className="text-sm font-medium text-[var(--color-orbi-text)]">
                {selected.documentType.replace(/_/g, ' ')} — {selected.referenceCode}
              </div>
              <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)] max-w-md">
                Signed document preview fetched via Core vault when connected. Expiry date: {selected.expiryDate}.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-[var(--color-orbi-text-muted)]">Reference Code</div>
                <div className="mt-1 font-mono font-medium text-[var(--color-orbi-text)]">{selected.referenceCode}</div>
              </div>
              <div>
                <div className="text-[var(--color-orbi-text-muted)]">Jurisdiction</div>
                <div className="mt-1 font-medium text-[var(--color-orbi-text)]">{selected.country}</div>
              </div>
              <div>
                <div className="text-[var(--color-orbi-text-muted)]">Expiry Date</div>
                <div className="mt-1 font-numeric font-medium text-[var(--color-orbi-text)]">{selected.expiryDate}</div>
              </div>
              <div>
                <div className="text-[var(--color-orbi-text-muted)]">Verification Signal</div>
                <div className="mt-1 font-medium text-[var(--color-orbi-text)]">{selected.confidenceLabel}</div>
              </div>
            </div>

            {selected.notes && (
              <div className="text-xs text-[var(--color-orbi-text-secondary)] rounded-lg bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] p-3">
                Last review note: {selected.notes}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--color-orbi-border)] flex-wrap">
              <button
                type="button"
                onClick={() => decide(selected, 'RESUBMIT_REQUESTED')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Request Resubmit
              </button>
              <button
                type="button"
                onClick={() => decide(selected, 'REJECTED')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10"
              >
                <XCircle className="w-3.5 h-3.5" />
                Reject
              </button>
              <button
                type="button"
                onClick={() => decide(selected, 'VERIFIED')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verify Document
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

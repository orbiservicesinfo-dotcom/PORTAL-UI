import React, { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import type { AuditExportPackage } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  formatDateTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
} from './ui/Primitives';

export function AuditExportsView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [tab, setTab] = useState<'exports' | 'anomalies'>('exports');

  const openAnomalies = store.securityAnomalies.filter((a) => a.status === 'OPEN').length;

  const generatePackage = async () => {
    const form = await openForm({
      title: 'Generate Signed Audit Export Package',
      description: 'Creates a tamper-evident SHA-256 attested archive ready for regulators or external auditors.',
      confirmLabel: 'Generate Package',
      fields: [
        { name: 'title', label: 'Package title', required: true, placeholder: '2026 External Audit Evidence Bundle' },
        { name: 'scope', label: 'Data scope', required: true, defaultValue: 'GL Accounts, Journals, Approvals, Audit Trail' },
        { name: 'dateRange', label: 'Period covered', required: true, defaultValue: 'Dec 1 – Dec 20, 2026' },
        {
          name: 'format',
          label: 'Format',
          type: 'select',
          options: [
            { label: 'Signed JSON Bundle', value: 'JSON_SIGNED' },
            { label: 'CSV Archive Bundle', value: 'CSV_BUNDLE' },
            { label: 'Attested PDF Report', value: 'PDF_ATTESTED' },
          ],
        },
      ],
    });
    if (!form) return;
    bankingActions.createAuditExport({
      title: form.title.trim(),
      scope: form.scope.trim(),
      dateRange: form.dateRange.trim(),
      format: form.format as AuditExportPackage['format'],
      actor: session?.user.name || 'Auditor',
      role: session?.role || 'AUDIT',
    });
    toast('Audit export ready', 'success', 'Package signed with SHA-256 integrity manifest.');
  };

  const downloadManifest = (pkg: AuditExportPackage) => {
    const payload = {
      packageId: pkg.id,
      title: pkg.title,
      scope: pkg.scope,
      dateRange: pkg.dateRange,
      format: pkg.format,
      sha256: pkg.sha256Preview,
      exportedAt: new Date().toISOString(),
      auditEventsIncluded: store.auditEvents.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pkg.id.toLowerCase()}-manifest.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Downloaded ${pkg.id}`, 'info', 'Integrity manifest saved locally.');
  };

  const handleAnomaly = async (id: string, nextStatus: 'CONTAINED' | 'DISMISSED', title: string) => {
    const res = await confirm({
      title: `${nextStatus === 'CONTAINED' ? 'Contain' : 'Dismiss'} anomaly ${id}`,
      description: title,
      confirmLabel: nextStatus === 'CONTAINED' ? 'Mark Contained' : 'Dismiss Signal',
      tone: nextStatus === 'CONTAINED' ? 'primary' : 'warning',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.resolveAnomaly(
      id,
      nextStatus,
      res.reason,
      session?.user.name || 'Security Officer',
      session?.role || 'RISK_OFFICER'
    );
    toast(`Anomaly ${id} ${nextStatus.toLowerCase()}`, 'success', res.reason);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Audit Exports & Security Anomalies"
        subtitle="Produce tamper-evident regulatory evidence bundles and triage real-time platform security anomalies."
        actions={
          <button
            type="button"
            onClick={generatePackage}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Export Package
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="Ready Export Packages" value={String(store.auditExports.length)} meta="SHA-256 attested bundles" />
        <MetricTile label="Open Security Anomalies" value={String(openAnomalies)} meta="Awaiting analyst triage" tone={openAnomalies > 0 ? 'warning' : 'success'} />
        <MetricTile label="Recorded Audit Events" value={String(store.auditEvents.length)} meta="Immutable append-only chain" />
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'exports', label: 'Export Packages', count: store.auditExports.length },
          { value: 'anomalies', label: 'Security Anomalies', count: openAnomalies },
        ]}
      />

      {tab === 'exports' ? (
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-5">Package</th>
                  <th className="py-3 px-4">Scope & Period</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4">SHA-256</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.auditExports.map((pkg) => (
                  <tr key={pkg.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-[var(--color-orbi-text)]">{pkg.title}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{pkg.id} · {pkg.requestedBy} · {pkg.sizeLabel}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                      <div>{pkg.scope}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{pkg.dateRange}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-[var(--color-orbi-text-secondary)]">{pkg.format}</td>
                    <td className="py-3.5 px-4"><CopyId value={pkg.sha256Preview} short /></td>
                    <td className="py-3.5 px-4"><StatusText status={pkg.status} /></td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => downloadManifest(pkg)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                      >
                        <Download className="w-3 h-3" />
                        Manifest
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {store.securityAnomalies.map((a) => (
            <div key={a.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                  <CopyId value={a.id} />
                  <span>·</span>
                  <span>{a.category.replace(/_/g, ' ')}</span>
                  <span>·</span>
                  <StatusText status={a.severity} />
                  <span>·</span>
                  <StatusText status={a.status} />
                  <span>·</span>
                  <span>{formatDateTime(a.detectedAt)}</span>
                </div>
                <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{a.title}</div>
                <div className="text-xs text-[var(--color-orbi-text-secondary)]">Actor: {a.actor} — {a.signalDetail}</div>
              </div>
              {a.status === 'OPEN' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAnomaly(a.id, 'DISMISSED', a.title)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border-strong)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAnomaly(a.id, 'CONTAINED', a.title)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                  >
                    Contain
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, CheckCircle2, FileWarning, ShieldAlert, ShieldCheck, UserRoundSearch, X } from 'lucide-react';
import clsx from 'clsx';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { complianceActions, useComplianceStore } from '../lib/complianceStore';
import { useAuth } from '../lib/auth';
import { canExportData, canFileOrDismissSar, canViewSarCases } from '../lib/rbac';
import { useActionModal } from './ui/ActionModal';
import { ComplianceWorkflowsPanel } from './ComplianceWorkflowsPanel';
import { GeoRiskHeatmap } from './GeoRiskHeatmap';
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
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';
import type { GeoRiskAlert } from '../types';

export function RiskView({
  initialFocusId,
  initialSearch,
}: {
  initialFocusId?: string;
  initialSearch?: string;
} = {}) {
  const store = useBankingStore();
  const compliance = useComplianceStore();
  const { session, hasPermission } = useAuth();
  const { confirm, toast } = useActionModal();

  const [tab, setTab] = useState<'ALERTS' | 'ANOMALIES' | 'SAR_STR' | 'SANCTIONS' | 'GDPR'>('ALERTS');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED'>('ALL');
  const [search, setSearch] = useState(initialSearch || '');
  const [selectedId, setSelectedId] = useState<string | null>(initialFocusId || null);

  React.useEffect(() => {
    const targetId = initialFocusId || initialSearch;
    if (!targetId) return;
    const match = store.geoRiskAlerts.find(
      (a) => a.id.toLowerCase() === targetId.trim().toLowerCase()
    );
    if (match) {
      setTab('ALERTS');
      setStatusFilter('ALL');
      setSelectedId(match.id);
    } else if (initialSearch) {
      setSearch(initialSearch);
    }
  }, [initialFocusId, initialSearch, store.geoRiskAlerts]);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'RISK_OFFICER';
  const canAct = hasPermission('admin.freeze') || hasPermission('admin.approve') || hasPermission('user.freeze');
  const canExport = canExportData(session?.role);

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.geoRiskAlerts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.countryName.toLowerCase().includes(q) ||
        a.affectedName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [store.geoRiskAlerts, statusFilter, search]);

  const metrics = useMemo(() => {
    const openAlerts = store.geoRiskAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING');
    const exposure = openAlerts.reduce((s, a) => s + a.amountAtRiskUsd, 0);
    const critical = openAlerts.filter((a) => a.severity === 'CRITICAL').length;
    const openAnomalies = store.securityAnomalies.filter((a) => a.status === 'OPEN').length;
    return { openCount: openAlerts.length, exposure, critical, openAnomalies };
  }, [store.geoRiskAlerts, store.securityAnomalies]);

  const selected = store.geoRiskAlerts.find((a) => a.id === selectedId) || null;

  const handleTransition = async (alert: GeoRiskAlert, nextStatus: GeoRiskAlert['status']) => {
    const { confirmed, reason } = await confirm({
      title: `Mark ${alert.id} as ${nextStatus}`,
      description: `${alert.title} affecting ${alert.affectedName} (${formatMoney(alert.amountAtRiskUsd, 'USD')}).`,
      confirmLabel: `Mark ${nextStatus}`,
      tone: nextStatus === 'CONTAINED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateGeoRiskAlert(alert.id, nextStatus, reason, actor, role);
    toast('Risk alert updated', 'success', `${alert.id} → ${nextStatus}`);
  };

  const handleResolveAnomaly = async (id: string, nextStatus: 'CONTAINED' | 'DISMISSED') => {
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'CONTAINED' ? 'Contain' : 'Dismiss'} Anomaly ${id}`,
      description: 'Update the platform security anomaly register with your compliance decision.',
      confirmLabel: nextStatus === 'CONTAINED' ? 'Contain Anomaly' : 'Dismiss Anomaly',
      tone: nextStatus === 'CONTAINED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.resolveAnomaly(id, nextStatus, reason, actor, role);
    toast('Anomaly updated', 'success', `${id} → ${nextStatus}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Fraud Intelligence"
        subtitle="Real-time exposure mapping, sanctions matches, velocity bursts, and security anomalies tied directly to the unified audit log."
        actions={
          <ExportButton
            disabled={!canExport}
            title={!canExport ? 'CSV export restricted for your role' : 'Downloads watermarked CSV & logs audit event'}
            onClick={() =>
              downloadCsv(
                'orbi-risk-alerts.csv',
                ['ID', 'Title', 'Region', 'Country', 'Severity', 'Category', 'Exposure USD', 'Affected', 'Status'],
                filteredAlerts.map((a) => [a.id, a.title, a.region, a.countryName, a.severity, a.category, a.amountAtRiskUsd, a.affectedName, a.status]),
                { actor, role, allowed: canExport }
              )
            }
          />
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Active Exposure" value={formatMoney(metrics.exposure, 'USD', true)} meta={`${metrics.openCount} active investigations`} tone="danger" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Critical Alerts" value={metrics.critical} meta="Immediate review priority" tone={metrics.critical > 0 ? 'danger' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Open Anomalies" value={metrics.openAnomalies} meta="Sentinel ledger & recon triggers" tone={metrics.openAnomalies > 0 ? 'warning' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Contained / Resolved" value={store.geoRiskAlerts.filter((a) => a.status === 'CONTAINED' || a.status === 'RESOLVED').length} meta="Cleared exposure records" tone="success" />
        </StaggerItem>
      </StaggerGroup>

      <GeoRiskHeatmap alerts={store.geoRiskAlerts} onSelectAlert={(a) => setSelectedId(a.id)} />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'ALERTS', label: 'Fraud & Geo Alerts', count: store.geoRiskAlerts.length },
              { value: 'ANOMALIES', label: 'Ledger Anomalies', count: store.securityAnomalies.length },
              ...(canViewSarCases(session?.role)
                ? [{ value: 'SAR_STR' as const, label: 'SAR / STR', count: compliance.sarCases.length }]
                : []),
              { value: 'SANCTIONS', label: 'Sanctions & PEP', count: compliance.sanctionsSnapshots.length },
              { value: 'GDPR', label: 'GDPR & Retention', count: compliance.gdprRequests.length },
            ]}
          />
          {tab === 'ALERTS' && (
            <SegmentedTabs
              value={statusFilter}
              onChange={setStatusFilter}
              tabs={[
                { value: 'ALL', label: 'All' },
                { value: 'OPEN', label: 'Open' },
                { value: 'INVESTIGATING', label: 'Investigating' },
                { value: 'CONTAINED', label: 'Contained' },
                { value: 'RESOLVED', label: 'Resolved' },
              ]}
            />
          )}
        </div>
        {tab === 'ALERTS' && <TableSearchInput value={search} onChange={setSearch} placeholder="Search alert, country, entity…" />}
      </div>

      {tab === 'ALERTS' ? (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Alert / Entity</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4 text-right">Exposure</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Raised</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {filteredAlerts.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--color-orbi-text)]">{a.title}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                        {a.id} · {a.affectedName} · {a.category.replace(/_/g, ' ')}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                      {a.countryName} · {a.region}
                    </td>
                    <td className="py-3 px-4"><StatusText status={a.severity} /></td>
                    <td className="py-3 px-4 text-right font-numeric font-medium text-[var(--color-orbi-text)]">
                      {formatMoney(a.amountAtRiskUsd, 'USD')}
                    </td>
                    <td className="py-3 px-4"><StatusText status={a.status} /></td>
                    <td className="py-3 px-4 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                      {formatRelativeTime(a.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'ANOMALIES' ? (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Anomaly</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Detected</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.securityAnomalies.map((anm) => (
                  <tr key={anm.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-medium text-[var(--color-orbi-text)]">{anm.title}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{anm.signalDetail}</div>
                    </td>
                    <td className="py-3 px-4"><StatusText status={anm.severity} /></td>
                    <td className="py-3 px-4"><StatusText status={anm.status} /></td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">{formatRelativeTime(anm.detectedAt)}</td>
                    <td className="py-3 px-4 text-right">
                      {canAct && anm.status === 'OPEN' && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleResolveAnomaly(anm.id, 'CONTAINED')}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-medium text-white"
                          >
                            Contain
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveAnomaly(anm.id, 'DISMISSED')}
                            className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <ComplianceWorkflowsPanel mode={tab} canAct={canAct} />
      )}

      {/* Centered Wide Prompt Page for Alert Investigation */}
      <AnimatePresence>
        {selected && (
          <motion.div
            key="risk-modal-bg"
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
              <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <ShieldAlert className="w-4 h-4 text-[var(--color-orbi-danger)]" />
                    <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">{selected.title}</h2>
                    <StatusText status={selected.severity} />
                    <StatusText status={selected.status} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                    {selected.id} · {selected.affectedName} · {selected.countryName} · Raised {formatDateTime(selected.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-5 overflow-y-auto">
                <p className="text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">{selected.description}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Exposure at Risk</div>
                    <div className="mt-1 text-lg font-semibold font-numeric text-[var(--color-orbi-danger)]">
                      {formatMoney(selected.amountAtRiskUsd, 'USD')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Category</div>
                    <div className="mt-1 text-sm font-medium">{selected.category.replace(/_/g, ' ')}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Assigned Officer</div>
                    <div className="mt-1 text-sm font-medium">{selected.assignedTo}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={!canAct}
                    onClick={() => handleTransition(selected, 'INVESTIGATING')}
                    className={clsx(
                      'px-4 py-2 rounded-xl border text-xs font-medium transition-colors',
                      canAct ? 'border-[var(--color-orbi-border-strong)] hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text)]' : 'opacity-50 cursor-not-allowed'
                    )}
                  >
                    Mark Investigating
                  </button>
                  <button
                    type="button"
                    disabled={!canAct}
                    onClick={() => handleTransition(selected, 'CONTAINED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Contain Threat
                  </button>
                  <button
                    type="button"
                    disabled={!canAct}
                    onClick={() => handleTransition(selected, 'RESOLVED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resolve &amp; Clear
                  </button>
                  <button
                    type="button"
                    disabled={!canFileOrDismissSar(session?.role)}
                    onClick={async () => {
                      if (!canFileOrDismissSar(session?.role)) return;
                      const c = await confirm({
                        title: `Escalate ${selected.id} to SAR Case`,
                        description: `Opens a confidential regulatory SAR draft linked to ${selected.affectedName} and places a statutory retention hold.`,
                        confirmLabel: 'Create SAR Draft',
                        tone: 'danger',
                        requireReason: true,
                      });
                      if (!c.confirmed) return;
                      const sar = complianceActions.createSarCase({
                        caseType: 'SAR',
                        subjectId: selected.affectedUserId || selected.id,
                        subjectName: selected.affectedName,
                        linkedAlertId: selected.id,
                        jurisdiction: selected.countryName,
                        typology: selected.category.replace(/_/g, ' '),
                        amountUsd: selected.amountAtRiskUsd,
                        narrative: `${selected.description} Escalation note: ${c.reason}`,
                        actor,
                        actorId: session?.user?.id,
                        role,
                      });
                      setSelectedId(null);
                      setTab('SAR_STR');
                      toast('Escalated to SAR', 'warning', `${sar.id} opened with statutory retention hold.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-medium text-white disabled:opacity-50"
                  >
                    <FileWarning className="w-3.5 h-3.5" />
                    Escalate to SAR
                  </button>
                  {selected.affectedUserId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        window.dispatchEvent(
                          new CustomEvent('app:navigate', { detail: { view: 'users', params: { userId: selected.affectedUserId } } })
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-surface-hover)] ml-auto"
                    >
                      <UserRoundSearch className="w-3.5 h-3.5" />
                      Investigate User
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

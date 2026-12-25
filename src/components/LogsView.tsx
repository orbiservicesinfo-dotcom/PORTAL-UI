import React, { useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { canExportData } from '../lib/rbac';
import { useBankingStore } from '../lib/bankingStore';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import {
  DateRangeFilter,
  EMPTY_DATE_RANGE,
  matchesDateRange,
  type DateRangeValue,
} from './ui/DateRangeFilter';
import {
  CopyId,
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

type LogFilter = 'ALL' | 'money_movement' | 'security' | 'governance' | 'fee' | 'wallet';

export function LogsView({ initialSearch = '' }: { initialSearch?: string }) {
  const store = useBankingStore();
  const { session } = useAuth();
  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'AUDIT';
  const canExport = canExportData(session?.role);
  const [filter, setFilter] = useState<LogFilter>('ALL');
  const [search, setSearch] = useState(initialSearch);
  const [dateRange, setDateRange] = useState<DateRangeValue>(EMPTY_DATE_RANGE);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.auditEvents.filter((ev) => {
      if (filter !== 'ALL' && ev.eventType !== filter) return false;
      if (!matchesDateRange(ev.timestamp, dateRange)) return false;
      if (!q) return true;
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.actorId.toLowerCase().includes(q) ||
        (ev.targetId || '').toLowerCase().includes(q) ||
        (ev.summary || '').toLowerCase().includes(q) ||
        (ev.traceId || '').toLowerCase().includes(q)
      );
    });
  }, [store.auditEvents, filter, search, dateRange]);

  const criticalCount = store.auditEvents.filter((e) => e.riskSensitivity === 'CRITICAL').length;
  const blockedCount = store.auditEvents.filter((e) => e.status === 'BLOCKED' || e.status === 'FAILED').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit & Activity Logs"
        subtitle="Tamper-evident hash-chained stream of every financial adjustment, read-access, PII reveal, export, MFA step-up, and governance action."
        actions={
          <ExportButton
            disabled={!canExport}
            title={!canExport ? 'CSV export restricted for your role' : 'Downloads watermarked CSV & logs export event'}
            onClick={() =>
              downloadCsv(
                'orbi-audit-logs.csv',
                ['ID', 'Timestamp', 'Category', 'Action', 'Actor', 'Role', 'Target', 'Status', 'Risk', 'Trace ID', 'Integrity Hash', 'Summary'],
                filtered.map((e) => [
                  e.id,
                  e.timestamp,
                  e.eventType,
                  e.action,
                  e.actorId,
                  e.actorRole,
                  e.targetId,
                  e.status,
                  e.riskSensitivity,
                  e.traceId,
                  e.integrityHash || '',
                  e.summary,
                ]),
                { actor, role, allowed: canExport }
              )
            }
          />
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Total Audit Events" value={store.auditEvents.length} meta="Live session ledger" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Critical Sensitivity" value={criticalCount} meta="Dual-control & access events" tone={criticalCount > 0 ? 'warning' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Blocked / Failed" value={blockedCount} meta="Rejected or flagged ops" tone={blockedCount > 0 ? 'danger' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Actor Activity Feed" value={store.actorActivities.length} meta="Merchant, agent & org ops" tone="accent" />
        </StaggerItem>
      </StaggerGroup>

      <div className="space-y-3 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <SegmentedTabs
            value={filter}
            onChange={setFilter}
            tabs={[
              { value: 'ALL', label: 'All', count: store.auditEvents.length },
              { value: 'money_movement', label: 'Money', count: store.auditEvents.filter((e) => e.eventType === 'money_movement').length },
              { value: 'security', label: 'Security', count: store.auditEvents.filter((e) => e.eventType === 'security').length },
              { value: 'governance', label: 'Governance', count: store.auditEvents.filter((e) => e.eventType === 'governance').length },
              { value: 'fee', label: 'Fees', count: store.auditEvents.filter((e) => e.eventType === 'fee').length },
              { value: 'wallet', label: 'Wallets', count: store.auditEvents.filter((e) => e.eventType === 'wallet').length },
            ]}
          />
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search action, actor, target, trace…" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--color-orbi-border)]">
          <DateRangeFilter value={dateRange} onChange={setDateRange} compact />
          <span className="text-xs text-[var(--color-orbi-text-muted)]">
            Showing <strong className="font-numeric text-[var(--color-orbi-text)]">{filtered.length}</strong> of{' '}
            <span className="font-numeric">{store.auditEvents.length}</span> events
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Event / Summary</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Target / Trace</th>
                <th className="py-3 px-4">Risk</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
                    <ShieldAlert className="w-5 h-5 mx-auto mb-2 opacity-60" />
                    No audit records match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-medium text-[var(--color-orbi-text)] text-xs font-mono">{ev.action}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 leading-relaxed">{ev.summary}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">{ev.actorId}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{ev.actorRole}</div>
                    </td>
                    <td className="py-3 px-4">
                      <CopyId value={ev.targetId || ev.id} short />
                      <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                        {ev.traceId || '—'}
                        {ev.integrityHash && (
                          <span className="ml-1.5 text-[10px] text-emerald-600 dark:text-emerald-400" title={`Prev: ${ev.prevHash || 'GENESIS'} → Hash: ${ev.integrityHash}`}>
                            #{ev.integrityHash.slice(0, 8)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={ev.riskSensitivity} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={ev.status === 'SUCCESS' ? 'APPROVED' : ev.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">{formatRelativeTime(ev.timestamp)}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)] whitespace-nowrap">{formatDateTime(ev.timestamp)}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

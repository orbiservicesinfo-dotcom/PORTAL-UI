import React, { useMemo, useState } from 'react';
import { Lock, SlidersHorizontal } from 'lucide-react';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import {
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  formatRelativeTime,
} from './ui/Primitives';
import type { PlatformConfigEntry } from '../types';

export function ConfigStudioView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, toast } = useActionModal();

  const [namespace, setNamespace] = useState<'ALL' | PlatformConfigEntry['namespace']>('ALL');
  const [search, setSearch] = useState('');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';
  const canEdit = hasPermission('config.ledger.write') || hasPermission('config.fx.write') || hasPermission('admin.approve');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.platformConfigs.filter((c) => {
      if (namespace !== 'ALL' && c.namespace !== namespace) return false;
      if (!q) return true;
      return c.label.toLowerCase().includes(q) || c.key.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
    });
  }, [store.platformConfigs, namespace, search]);

  const handleEdit = async (cfg: PlatformConfigEntry) => {
    const res = await openForm({
      title: `Edit ${cfg.label}`,
      description: cfg.requiresDualControl
        ? 'Changes to this protected parameter automatically queue an approval item for second-checker sign-off.'
        : 'Updates apply to the unified platform configuration store immediately.',
      confirmLabel: cfg.requiresDualControl ? 'Stage for Approval' : 'Publish Change',
      fields:
        cfg.valueType === 'BOOLEAN'
          ? [
              {
                name: 'value',
                label: 'Value',
                type: 'select',
                defaultValue: cfg.value,
                options: [
                  { label: 'Enabled (true)', value: 'true' },
                  { label: 'Disabled (false)', value: 'false' },
                ],
              },
              { name: 'reason', label: 'Change justification', type: 'textarea', required: true },
            ]
          : [
              {
                name: 'value',
                label: `New Value${cfg.unit ? ` (${cfg.unit})` : ''}`,
                type: cfg.valueType === 'STRING' ? 'text' : 'number',
                defaultValue: cfg.value,
                required: true,
              },
              { name: 'reason', label: 'Change justification', type: 'textarea', required: true },
            ],
    });
    if (!res) return;
    const publishNow = !cfg.requiresDualControl;
    bankingActions.updatePlatformConfig(cfg.id, String(res.value), publishNow, res.reason, actor, role);
    toast(
      publishNow ? 'Configuration published' : 'Queued for dual-control approval',
      publishNow ? 'success' : 'info',
      `${cfg.label} → ${res.value}`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Config Studio"
        subtitle="Versioned parameters for ledger invariants, FX quotes, risk scoring, limits, and dual-control feature releases."
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Published Keys" value={store.platformConfigs.filter((c) => c.status === 'PUBLISHED').length} meta="Active in runtime" tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Pending Approval" value={store.platformConfigs.filter((c) => c.status === 'PENDING_APPROVAL').length} meta="Synced with Approvals queue" tone="warning" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Dual-Control Protected" value={store.platformConfigs.filter((c) => c.requiresDualControl).length} meta="Mandatory maker-checker" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Draft Changes" value={store.platformConfigs.filter((c) => c.status === 'DRAFT').length} meta="Unpublished revisions" />
        </StaggerItem>
      </StaggerGroup>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedTabs
          value={namespace}
          onChange={setNamespace}
          tabs={[
            { value: 'ALL', label: 'All', count: store.platformConfigs.length },
            { value: 'LIMITS', label: 'Limits' },
            { value: 'FX', label: 'FX' },
            { value: 'RISK', label: 'Risk' },
            { value: 'LEDGER', label: 'Ledger' },
            { value: 'COMMISSIONS', label: 'Commissions' },
            { value: 'FEATURES', label: 'Features' },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search parameter key or label…" />
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Parameter</th>
                <th className="py-3 px-4">Namespace</th>
                <th className="py-3 px-4 text-right">Current Value</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Updated</th>
                <th className="py-3 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.map((cfg) => (
                <tr key={cfg.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                  <td className="py-3 px-4 max-w-md">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--color-orbi-text)]">
                      {cfg.requiresDualControl && <Lock className="w-3.5 h-3.5 text-[var(--color-orbi-warning)] shrink-0" />}
                      <span>{cfg.label}</span>
                    </div>
                    <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{cfg.key} · v{cfg.version}</div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{cfg.description}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                    {cfg.namespace.charAt(0) + cfg.namespace.slice(1).toLowerCase()}
                  </td>
                  <td className="py-3 px-4 text-right font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {cfg.value}{cfg.unit ? ` ${cfg.unit}` : ''}
                  </td>
                  <td className="py-3 px-4"><StatusText status={cfg.status === 'PUBLISHED' ? 'ACTIVE' : cfg.status} /></td>
                  <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)]">
                    <div>{cfg.updatedBy}</div>
                    <div>{formatRelativeTime(cfg.updatedAt)}</div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleEdit(cfg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)]"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Edit
                      </button>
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

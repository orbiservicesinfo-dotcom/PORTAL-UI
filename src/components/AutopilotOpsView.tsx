import React, { useMemo, useState } from 'react';
import { Pause, Play, Zap } from 'lucide-react';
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
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';
import type { AutopilotRule } from '../types';

export function AutopilotOpsView({ initialSearch }: { initialSearch?: string }) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, toast } = useActionModal();
  const [filter, setFilter] = useState<'ALL' | AutopilotRule['status']>('ALL');
  const [search, setSearch] = useState(initialSearch || '');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';
  const canManage = hasPermission('admin.approve') || hasPermission('reconciliation.run');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.autopilotRules.filter((r) => {
      if (filter !== 'ALL' && r.status !== filter) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || r.lastOutcome.toLowerCase().includes(q);
    });
  }, [store.autopilotRules, filter, search]);

  const handleToggle = async (rule: AutopilotRule) => {
    const nextStatus: AutopilotRule['status'] = rule.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'ACTIVE' ? 'Enable' : 'Pause'} ${rule.name}`,
      description: rule.actionSummary,
      confirmLabel: nextStatus === 'ACTIVE' ? 'Enable Automation' : 'Pause Automation',
      tone: nextStatus === 'PAUSED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateAutopilotRule(rule.id, { status: nextStatus }, reason, actor, role);
    toast(`Autopilot ${nextStatus === 'ACTIVE' ? 'resumed' : 'paused'}`, 'success', rule.name);
  };

  const handleRunNow = (rule: AutopilotRule) => {
    bankingActions.updateAutopilotRule(
      rule.id,
      {
        status: 'ACTIVE',
        lastRunAt: new Date().toISOString(),
        runsToday: rule.runsToday + 1,
        lastOutcome: `Manual check completed cleanly by ${actor}`,
      },
      'Manual run triggered from Autopilot Operations',
      actor,
      role
    );
    toast('Automation executed', 'success', `${rule.name} completed.`);
  };

  const activeCount = store.autopilotRules.filter((r) => r.status === 'ACTIVE').length;
  const totalRuns = store.autopilotRules.reduce((s, r) => s + r.runsToday, 0);
  const attentionCount = store.autopilotRules.filter((r) => r.status === 'ATTENTION').length;
  const avgSuccess = store.autopilotRules.length
    ? store.autopilotRules.reduce((s, r) => s + r.successRatePct, 0) / store.autopilotRules.length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Autopilot Operations"
        subtitle="Automated treasury sweeps, velocity holds, reconciliation jobs, settlement batches, and SLA escalations."
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Active Automations" value={activeCount} meta={`${store.autopilotRules.length} total rules`} tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Runs Today" value={totalRuns} meta="Audited executions" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Needs Attention" value={attentionCount} meta="Flagged exceptions" tone={attentionCount > 0 ? 'warning' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Mean Reliability" value={`${avgSuccess.toFixed(1)}%`} meta="30-day execution success" tone="success" />
        </StaggerItem>
      </StaggerGroup>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <SegmentedTabs
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'ALL', label: 'All', count: store.autopilotRules.length },
            { value: 'ACTIVE', label: 'Active', count: activeCount },
            { value: 'ATTENTION', label: 'Attention', count: attentionCount },
            { value: 'PAUSED', label: 'Paused', count: store.autopilotRules.filter((r) => r.status === 'PAUSED').length },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search automation rule or outcome…" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((rule) => (
          <div key={rule.id} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">{rule.name}</h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    {rule.category.replace(/_/g, ' ')} · {rule.schedule}
                  </p>
                </div>
                <StatusText status={rule.status === 'ATTENTION' ? 'PENDING' : rule.status} />
              </div>

              <div className="text-xs space-y-1.5">
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Trigger: </span>
                  <span className="text-[var(--color-orbi-text-secondary)] font-medium">{rule.triggerCondition}</span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Action: </span>
                  <span className="text-[var(--color-orbi-text-secondary)]">{rule.actionSummary}</span>
                </div>
                <div>
                  <span className="text-[var(--color-orbi-text-muted)]">Last outcome: </span>
                  <span className="text-[var(--color-orbi-text)]">{rule.lastOutcome}</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--color-orbi-text-muted)] pt-1 font-numeric">
                <span>{rule.runsToday} runs today · {rule.successRatePct}% ok</span>
                <span>Last {formatRelativeTime(rule.lastRunAt)}</span>
              </div>
              {rule.autoApproveLimitUsd > 0 && (
                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                  Auto-approve cap: <span className="font-numeric font-medium text-[var(--color-orbi-text-secondary)]">{formatMoney(rule.autoApproveLimitUsd, 'USD')}</span>
                </div>
              )}
            </div>

            {canManage && (
              <div className="flex items-center gap-2 pt-3 border-t border-[var(--color-orbi-border)]">
                <button
                  type="button"
                  onClick={() => handleRunNow(rule)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Run Now
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(rule)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  {rule.status === 'PAUSED' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {rule.status === 'PAUSED' ? 'Resume' : 'Pause'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

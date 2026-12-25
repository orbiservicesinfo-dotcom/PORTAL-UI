import React from 'react';
import { CheckCircle2, Play, Plus, XCircle } from 'lucide-react';
import type { OpsRunbookAction } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  formatDateTime,
  MetricTile,
  PageHeader,
  StatusText,
} from './ui/Primitives';

export function OpsRunbooksView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const createPlan = async () => {
    const form = await openForm({
      title: 'Create Ops / DR Runbook Action',
      description: 'New production operations plans require dual approval before execution.',
      confirmLabel: 'Submit for Approval',
      fields: [
        {
          name: 'kind',
          label: 'Runbook type',
          type: 'select',
          options: [
            { label: 'Backup Snapshot', value: 'BACKUP' },
            { label: 'Restore Drill', value: 'RESTORE_DRILL' },
            { label: 'Deployment Release', value: 'DEPLOYMENT' },
            { label: 'KMS Key Rotation', value: 'KEY_ROTATION' },
            { label: 'Failover Test', value: 'FAILOVER_TEST' },
          ],
        },
        { name: 'title', label: 'Plan title', required: true, placeholder: 'Q4 Region Failover Simulation' },
        {
          name: 'environment',
          label: 'Target environment',
          type: 'select',
          options: [
            { label: 'DR Standby', value: 'DR_STANDBY' },
            { label: 'Staging', value: 'STAGING' },
            { label: 'Production', value: 'PRODUCTION' },
          ],
        },
        { name: 'rtoTarget', label: 'RTO / rollback target', required: true, defaultValue: '15m RTO / 5m RPO' },
        { name: 'notes', label: 'Runbook notes', type: 'textarea', required: true, placeholder: 'Outline pre-checks, invariants, and rollback triggers…' },
      ],
    });
    if (!form) return;
    bankingActions.createOpsRunbook({
      kind: form.kind as OpsRunbookAction['kind'],
      title: form.title.trim(),
      environment: form.environment as OpsRunbookAction['environment'],
      rtoTarget: form.rtoTarget.trim(),
      notes: form.notes.trim(),
      actor: session?.user.name || 'SRE Engineer',
      role: session?.role || 'IT',
    });
    toast('Runbook submitted', 'success', 'Queued for approval before execution.');
  };

  const transition = async (item: OpsRunbookAction, next: OpsRunbookAction['status']) => {
    if (next === 'EXECUTED' && item.environment === 'PRODUCTION' && item.status !== 'APPROVED') {
      toast('Approval required', 'error', 'Production runbooks must receive dual-control approval before execution (no single-operator bypass).');
      return;
    }
    if (next === 'EXECUTED' && item.environment === 'PRODUCTION') {
      const verified = await requestStepUpAuth(openForm, {
        actor: session?.user.name || 'SRE Engineer',
        role: session?.role || 'IT',
        actionLabel: `Execute Production Runbook ${item.id}`,
        targetId: item.id,
        force: true,
      });
      if (!verified) {
        toast('Verification cancelled', 'warning', 'Step-up MFA is required before executing production runbooks.');
        return;
      }
    }
    const res = await confirm({
      title: `${next === 'APPROVED' ? 'Approve' : next === 'EXECUTED' ? 'Execute' : 'Cancel'} ${item.id}`,
      description: `${item.title} (${item.environment})`,
      confirmLabel: next === 'APPROVED' ? 'Approve Plan' : next === 'EXECUTED' ? 'Execute Now' : 'Cancel Plan',
      tone: next === 'CANCELLED' ? 'danger' : next === 'EXECUTED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.transitionOpsRunbook(
      item.id,
      next,
      res.reason,
      session?.user.name || 'SRE Engineer',
      session?.role || 'IT'
    );
    toast(`${item.id} → ${next}`, 'success', res.reason);
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Ops Actions & Disaster Recovery"
        subtitle="Manage approval-gated production backups, point-in-time restore drills, deployments, KMS key rotations, and failover tests."
        actions={
          <button
            type="button"
            onClick={createPlan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Runbook Action
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="Awaiting Approval" value={String(store.opsRunbooks.filter((o) => o.status === 'PENDING_APPROVAL').length)} meta="Dual-control gate active" tone="warning" />
        <MetricTile label="Approved & Scheduled" value={String(store.opsRunbooks.filter((o) => o.status === 'APPROVED').length)} meta="Ready to execute" />
        <MetricTile label="Executed Plans" value={String(store.opsRunbooks.filter((o) => o.status === 'EXECUTED').length)} meta="Verified with audit manifest" tone="success" />
      </div>

      <div className="space-y-3">
        {store.opsRunbooks.map((op) => (
          <div key={op.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)] flex-wrap">
                <CopyId value={op.id} />
                <span>·</span>
                <span>{op.kind.replace(/_/g, ' ')}</span>
                <span>·</span>
                <span>{op.environment}</span>
                <span>·</span>
                <StatusText status={op.status} />
              </div>
              <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">{op.title}</h3>
              <p className="text-xs text-[var(--color-orbi-text-secondary)]">{op.notes}</p>
              <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                Target: {op.rtoTarget} · {op.checklistCount} checklist items · Scheduled {formatDateTime(op.scheduledFor)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {(op.status === 'PENDING_APPROVAL' || op.status === 'DRAFT') && (
                <>
                  <button
                    type="button"
                    onClick={() => transition(op, 'APPROVED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => transition(op, 'CANCELLED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-danger)]/40 text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                </>
              )}
              {op.status === 'APPROVED' && (
                <button
                  type="button"
                  onClick={() => transition(op, 'EXECUTED')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Execute
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

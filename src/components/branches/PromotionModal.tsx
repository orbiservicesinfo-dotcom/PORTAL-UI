import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, ShieldCheck, X } from 'lucide-react';
import type {
  BranchRecord,
  DepartmentRecord,
  PositionTemplate,
  StaffMember,
  WorkerBranchAssignment,
} from '../../types';
import { ROLE_META } from '../../lib/rbac';
import { getBranchLabel } from '../../lib/branchStore';
import { formatMoney } from '../ui/Primitives';

interface Props {
  open: boolean;
  initialStaffId?: string;
  staffMembers: StaffMember[];
  assignments: WorkerBranchAssignment[];
  positions: PositionTemplate[];
  branches: BranchRecord[];
  departments: DepartmentRecord[];
  isHqSuperAdmin: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    staff: StaffMember;
    targetPositionId: string;
    targetBranchId: string;
    targetDepartmentId: string;
    applyRoleBundle: boolean;
    effectiveDate: string;
    reason: string;
  }) => void;
}

export function PromotionModal({
  open,
  initialStaffId,
  staffMembers,
  assignments,
  positions,
  branches,
  departments,
  isHqSuperAdmin,
  onClose,
  onSubmit,
}: Props) {
  const defaultStaffId = initialStaffId || staffMembers[0]?.id || '';
  const activePositions = useMemo(
    () => positions.filter((p) => p.status === 'ACTIVE').sort((a, b) => a.level - b.level),
    [positions]
  );

  const [staffId, setStaffId] = useState(defaultStaffId);
  const [targetPositionId, setTargetPositionId] = useState(() => {
    const a = assignments.find((x) => x.staffId === defaultStaffId);
    const higher = activePositions.find((p) => p.level > (a?.positionLevel ?? 1));
    return higher?.id || activePositions[0]?.id || '';
  });
  const [targetBranchId, setTargetBranchId] = useState(() => {
    const a = assignments.find((x) => x.staffId === defaultStaffId);
    return a?.branchId || branches[0]?.id || '';
  });
  const [targetDepartmentId, setTargetDepartmentId] = useState(() => {
    const a = assignments.find((x) => x.staffId === defaultStaffId);
    return a?.departmentId || departments[0]?.id || '';
  });
  const [applyRoleBundle, setApplyRoleBundle] = useState(true);
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open) return;
    const nextStaffId = initialStaffId || staffMembers[0]?.id || '';
    const a = assignments.find((x) => x.staffId === nextStaffId);
    const higher = activePositions.find((p) => p.level > (a?.positionLevel ?? 1));
    setStaffId(nextStaffId);
    setTargetPositionId(higher?.id || activePositions[0]?.id || '');
    setTargetBranchId(a?.branchId || branches[0]?.id || '');
    setTargetDepartmentId(a?.departmentId || departments[0]?.id || '');
    setApplyRoleBundle(true);
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setReason('');
    setError('');
  }, [open, initialStaffId]);

  if (!open) return null;

  const staff = staffMembers.find((s) => s.id === staffId) || staffMembers[0];
  const currentAssign = staff ? assignments.find((a) => a.staffId === staff.id) : undefined;
  const targetPos = activePositions.find((p) => p.id === targetPositionId) || activePositions[0];
  const targetBranch = branches.find((b) => b.id === targetBranchId) || branches[0];

  const currentLevel = currentAssign?.positionLevel ?? 1;
  const currentBundle = currentAssign?.roleBundle || (staff ? [staff.role] : []);
  const addedRoles = targetPos
    ? targetPos.roleBundle.filter((r) => !currentBundle.includes(r))
    : [];
  const limitDelta = (targetPos?.approvalLimitUsd ?? 0) - (staff?.approvalLimitUsd ?? 0);
  const levelDelta = (targetPos?.level ?? 1) - currentLevel;
  const changeLabel =
    levelDelta > 0 ? 'Promotion' : levelDelta < 0 ? 'Demotion' : 'Lateral Transfer';
  const requiresHqApproval = Boolean(
    targetPos &&
      !isHqSuperAdmin &&
      (targetPos.requiresHqApproval ||
        targetPos.primaryRole === 'SUPER_ADMIN' ||
        targetPos.scope === 'HQ_GLOBAL')
  );

  const handleStaffChange = (nextId: string) => {
    setStaffId(nextId);
    const a = assignments.find((x) => x.staffId === nextId);
    if (a?.branchId) setTargetBranchId(a.branchId);
    if (a?.departmentId) setTargetDepartmentId(a.departmentId);
    const higher = activePositions.find((p) => p.level > (a?.positionLevel ?? 1));
    if (higher) setTargetPositionId(higher.id);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff || !targetPos || !targetBranch) return;
    if (!reason.trim()) {
      setError('A promotion or transfer rationale is required for the audit trail.');
      return;
    }
    setError('');
    onSubmit({
      staff,
      targetPositionId: targetPos.id,
      targetBranchId: targetBranch.id,
      targetDepartmentId,
      applyRoleBundle,
      effectiveDate,
      reason: reason.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Promote or Transfer Staff"
    >
      <form
        onSubmit={handleFormSubmit}
        className="w-full max-w-2xl rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">
              Promote or Transfer Staff
            </h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
              Move a worker to another position. The target position&apos;s pre-configured role group and approval limits apply automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
            aria-label="Close promotion dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 overflow-y-auto">
          {/* Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                Staff Member
              </label>
              <select
                value={staffId}
                onChange={(e) => handleStaffChange(e.target.value)}
                className="w-full h-10 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                {staffMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {ROLE_META[m.role]?.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                Target Position (with Role Group)
              </label>
              <select
                value={targetPositionId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTargetPositionId(id);
                  const pos = activePositions.find((p) => p.id === id);
                  if (pos?.defaultDepartmentId) setTargetDepartmentId(pos.defaultDepartmentId);
                }}
                className="w-full h-10 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                {activePositions.map((p) => (
                  <option key={p.id} value={p.id}>
                    L{p.level} · {p.title} ({p.roleBundle.length} roles)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Comparison Strip */}
          {staff && targetPos && (
            <div className="border-y border-[var(--color-orbi-border)] py-4 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-center">
              <div className="space-y-1">
                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Current Position</div>
                <div className="text-sm font-semibold text-[var(--color-orbi-text)]">
                  {currentAssign?.positionTitle || 'Unassigned Position'}
                </div>
                <div className="text-xs text-[var(--color-orbi-text-muted)] tabular-nums">
                  L{currentLevel} · {ROLE_META[staff.role]?.shortLabel} · Limit {formatMoney(staff.approvalLimitUsd, 'USD', true)}
                </div>
                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                  Roles: {currentBundle.map((r) => ROLE_META[r]?.shortLabel || r).join(', ')}
                </div>
              </div>

              <div className="flex items-center justify-center">
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-orbi-accent)] whitespace-nowrap">
                  <ArrowRight className="w-4 h-4" />
                  {changeLabel}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] text-[var(--color-orbi-accent)] font-medium">
                  New Position {targetPos.isBranchAdmin ? '· Grants Branch Admin' : ''}
                </div>
                <div className="text-sm font-semibold text-[var(--color-orbi-text)]">
                  {targetPos.title}
                </div>
                <div className="text-xs text-[var(--color-orbi-text-secondary)] tabular-nums">
                  L{targetPos.level} · {ROLE_META[targetPos.primaryRole]?.shortLabel} · Limit {formatMoney(targetPos.approvalLimitUsd, 'USD', true)}{' '}
                  <span className={limitDelta >= 0 ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-danger)]'}>
                    ({limitDelta >= 0 ? '+' : ''}{formatMoney(limitDelta, 'USD', true)})
                  </span>
                </div>
                <div className="text-[11px] text-[var(--color-orbi-text-secondary)]">
                  Role Group: {targetPos.roleBundle.map((r) => ROLE_META[r]?.shortLabel || r).join(', ')}
                </div>
                {addedRoles.length > 0 && (
                  <div className="text-[11px] text-[var(--color-orbi-success)]">
                    +{addedRoles.length} new role{addedRoles.length > 1 ? 's' : ''} added: {addedRoles.map((r) => ROLE_META[r]?.shortLabel || r).join(', ')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Destination Branch, Dept, Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                Target Branch (Country · Region · Name)
              </label>
              <select
                value={targetBranchId}
                onChange={(e) => setTargetBranchId(e.target.value)}
                className="w-full h-10 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {getBranchLabel(b)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                Effective Date
              </label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full h-10 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
              Target Department
            </label>
            <select
              value={targetDepartmentId}
              onChange={(e) => setTargetDepartmentId(e.target.value)}
              className="w-full h-10 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={applyRoleBundle}
              onChange={(e) => setApplyRoleBundle(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--color-orbi-accent)]"
            />
            <span className="text-xs text-[var(--color-orbi-text-secondary)] leading-relaxed">
              Automatically apply the target position&apos;s pre-set role group and approval limit to this staff member&apos;s RBAC permissions.
            </span>
          </label>

          <div>
            <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
              Justification / Audit Rationale *
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="Document performance review, appointment mandate, or transfer reason..."
              className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
            />
            {error && <p className="text-xs text-[var(--color-orbi-danger)] mt-1">{error}</p>}
          </div>

          {requiresHqApproval && (
            <div className="flex items-start gap-2 text-xs text-[var(--color-orbi-warning)]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                This position requires HQ Super Admin sign-off. Submitting will place this promotion in the Pending HQ Approval queue.
              </span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            {requiresHqApproval ? 'Submit for HQ Approval' : `Apply ${changeLabel}`}
          </button>
        </div>
      </form>
    </div>
  );
}

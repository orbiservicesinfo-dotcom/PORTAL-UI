import React, { useEffect, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import clsx from 'clsx';
import type {
  BranchRecord,
  DepartmentRecord,
  PositionTemplate,
  Role,
  StaffMember,
  WorkerBranchAssignment,
} from '../../types';
import { getBranchLabel } from '../../lib/branchStore';
import { ROLE_META } from '../../lib/rbac';

export interface AssignWorkerPayload {
  mode: 'EXISTING' | 'NEW';
  existingStaffId?: string;
  newName?: string;
  newEmail?: string;
  newPhone?: string;
  newRole?: Role;
  positionId?: string;
  branchId: string;
  departmentId: string;
  isBranchManager: boolean;
  canServiceCrossBranch: boolean;
}

interface Props {
  open: boolean;
  initialStaffId?: string;
  initialBranchId?: string;
  staffMembers: StaffMember[];
  assignments: WorkerBranchAssignment[];
  positions: PositionTemplate[];
  branches: BranchRecord[];
  departments: DepartmentRecord[];
  canAssignManager: boolean;
  onClose: () => void;
  onSubmit: (payload: AssignWorkerPayload) => string | void;
}

const ASSIGNABLE_ROLES: Role[] = [
  'CUSTOMER_CARE',
  'ACCOUNTANT',
  'RISK_OFFICER',
  'FRAUD',
  'MARKETING',
  'IT',
  'AUDIT',
  'HUMAN_RESOURCE',
  'ADMIN',
];

export function AssignWorkerModal({
  open,
  initialStaffId,
  initialBranchId,
  staffMembers,
  assignments,
  positions,
  branches,
  departments,
  canAssignManager,
  onClose,
  onSubmit,
}: Props) {
  const [mode, setMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [existingStaffId, setExistingStaffId] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<Role>('CUSTOMER_CARE');
  const [positionId, setPositionId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [isBranchManager, setIsBranchManager] = useState(false);
  const [canServiceCrossBranch, setCanServiceCrossBranch] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const defaultStaff = staffMembers.find((s) => s.id === initialStaffId) || staffMembers[0];
    const currentAssign = defaultStaff ? assignments.find((a) => a.staffId === defaultStaff.id) : undefined;
    const defaultBranchId = initialBranchId || currentAssign?.branchId || branches[0]?.id || '';
    const defaultDeptId =
      currentAssign?.departmentId ||
      departments.find((d) => d.scope === 'HQ_GLOBAL' || d.branchIds.includes(defaultBranchId))?.id ||
      departments[0]?.id ||
      '';

    setMode(initialStaffId ? 'EXISTING' : 'EXISTING');
    setExistingStaffId(defaultStaff?.id || '');
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewRole('CUSTOMER_CARE');
    setPositionId(currentAssign?.positionId || '');
    setBranchId(defaultBranchId);
    setDepartmentId(defaultDeptId);
    setIsBranchManager(Boolean(initialStaffId && currentAssign?.isBranchManager));
    setCanServiceCrossBranch(currentAssign ? currentAssign.canServiceCrossBranch : true);
    setError('');
  }, [open, initialStaffId, initialBranchId, staffMembers, assignments, branches, departments]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activePositions = positions.filter((p) => p.status === 'ACTIVE');
  const selectedPosition = activePositions.find((p) => p.id === positionId);

  const handlePositionChange = (nextPosId: string) => {
    setPositionId(nextPosId);
    const pos = activePositions.find((p) => p.id === nextPosId);
    if (!pos) return;
    setNewRole(pos.primaryRole);
    if (pos.defaultDepartmentId && departments.some((d) => d.id === pos.defaultDepartmentId)) {
      setDepartmentId(pos.defaultDepartmentId);
    }
    if (pos.isBranchAdmin && canAssignManager) {
      setIsBranchManager(true);
    }
  };

  const handleExistingStaffChange = (nextStaffId: string) => {
    setExistingStaffId(nextStaffId);
    const a = assignments.find((x) => x.staffId === nextStaffId);
    if (a) {
      if (!initialBranchId) setBranchId(a.branchId);
      setDepartmentId(a.departmentId);
      setPositionId(a.positionId || '');
      setIsBranchManager(a.isBranchManager);
      setCanServiceCrossBranch(a.canServiceCrossBranch);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!branchId) {
      setError('Select a branch.');
      return;
    }
    if (!departmentId) {
      setError('Select a department.');
      return;
    }

    if (mode === 'NEW') {
      if (!newName.trim()) {
        setError('Enter the new worker full name.');
        return;
      }
      if (!newEmail.trim() || !newEmail.includes('@')) {
        setError('Enter a valid work email address.');
        return;
      }
    } else if (!existingStaffId) {
      setError('Select an existing worker or switch to Register New Worker.');
      return;
    }

    const resultError = onSubmit({
      mode,
      existingStaffId: mode === 'EXISTING' ? existingStaffId : undefined,
      newName: mode === 'NEW' ? newName.trim() : undefined,
      newEmail: mode === 'NEW' ? newEmail.trim() : undefined,
      newPhone: mode === 'NEW' ? newPhone.trim() : undefined,
      newRole: mode === 'NEW' ? newRole : undefined,
      positionId: positionId || undefined,
      branchId,
      departmentId,
      isBranchManager: canAssignManager && isBranchManager,
      canServiceCrossBranch,
    });

    if (resultError) {
      setError(resultError);
      return;
    }
    onClose();
  };

  const selectedBranch = branches.find((b) => b.id === branchId);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-slate-950/65 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Assign Worker"
    >
      <form
        onSubmit={handleFormSubmit}
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">
              {initialStaffId ? 'Reassign Worker Branch & Department' : 'Assign Worker to Branch & Department'}
            </h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
              Assign an existing staff member or register a brand-new worker directly into a branch and department.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Source Switcher */}
          {!initialStaffId && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60">
              {(
                [
                  { id: 'EXISTING', label: 'Existing Staff Member' },
                  { id: 'NEW', label: 'Register New Worker' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    setError('');
                  }}
                  className={clsx(
                    'h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                    mode === opt.id
                      ? 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text)] border border-[var(--color-orbi-border-strong)]'
                      : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {mode === 'EXISTING' ? (
            <label className="block space-y-1.5">
              <span className="font-medium text-[var(--color-orbi-text-secondary)]">Select Worker *</span>
              <select
                value={existingStaffId}
                onChange={(e) => handleExistingStaffChange(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
              >
                {staffMembers.map((m) => {
                  const a = assignments.find((x) => x.staffId === m.id);
                  const br = a ? branches.find((b) => b.id === a.branchId) : undefined;
                  const dept = a ? departments.find((d) => d.id === a.departmentId) : undefined;
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} · {ROLE_META[m.role]?.shortLabel || m.role}
                      {br ? ` — ${br.name}` : ' — Unassigned'}
                      {dept ? ` (${dept.code})` : ''}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1.5">
                <span className="font-medium text-[var(--color-orbi-text-secondary)]">Full Name *</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Asha Mwambene"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="font-medium text-[var(--color-orbi-text-secondary)]">Work Email *</span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="asha.m@orbifinancial.com"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="font-medium text-[var(--color-orbi-text-secondary)]">Phone Number</span>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+255 754 000 000"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="font-medium text-[var(--color-orbi-text-secondary)]">Primary Role</span>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as Role)}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r]?.label || r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {/* Branch & Department */}
          <div className="pt-4 border-t border-[var(--color-orbi-border)] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1.5">
              <span className="font-medium text-[var(--color-orbi-text-secondary)]">Branch (Country · Region · Name) *</span>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {getBranchLabel(b)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="font-medium text-[var(--color-orbi-text-secondary)]">Department *</span>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
              >
                {departments.map((d) => {
                  const linked = d.scope === 'HQ_GLOBAL' || (selectedBranch && d.branchIds.includes(selectedBranch.id));
                  return (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}{linked ? '' : ' (will enable on branch)'}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="font-medium text-[var(--color-orbi-text-secondary)]">
                Position & Pre-Set Role Group (optional)
              </span>
              <select
                value={positionId}
                onChange={(e) => handlePositionChange(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
              >
                <option value="">Keep individual role / no position template</option>
                {activePositions.map((p) => (
                  <option key={p.id} value={p.id}>
                    L{p.level} · {p.title} ({p.roleBundle.map((r) => ROLE_META[r]?.shortLabel || r).join(' + ')})
                  </option>
                ))}
              </select>
              {selectedPosition && (
                <p className="text-[11px] text-[var(--color-orbi-text-muted)] pt-0.5">
                  Includes roles:{' '}
                  <span className="text-[var(--color-orbi-text-secondary)]">
                    {selectedPosition.roleBundle.map((r) => ROLE_META[r]?.label || r).join(' · ')}
                  </span>
                </p>
              )}
            </label>
          </div>

          {/* Authority flags */}
          <div className="pt-3 border-t border-[var(--color-orbi-border)] space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={canServiceCrossBranch}
                onChange={(e) => setCanServiceCrossBranch(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--color-orbi-accent)]"
              />
              <span>
                <span className="font-medium text-[var(--color-orbi-text)]">Enable cross-branch client servicing</span>
                <span className="block text-[11px] text-[var(--color-orbi-text-muted)]">
                  Allows servicing ORBI users from other branches or countries with dual branch attribution.
                </span>
              </span>
            </label>

            {canAssignManager && (
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBranchManager}
                  onChange={(e) => setIsBranchManager(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-orbi-accent)]"
                />
                <span>
                  <span className="font-medium text-[var(--color-orbi-text)]">Grant Branch Manager (Branch Admin) authority</span>
                  <span className="block text-[11px] text-[var(--color-orbi-text-muted)]">
                    Gives Admin-equivalent authority strictly inside {selectedBranch?.name || 'the selected branch'}.
                  </span>
                </span>
              </label>
            )}
          </div>

          {error && (
            <p className="text-xs font-medium text-[var(--color-orbi-danger)] pt-1">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {mode === 'NEW' ? 'Assign Worker' : 'Save Assignment'}
          </button>
        </div>
      </form>
    </div>
  );
}

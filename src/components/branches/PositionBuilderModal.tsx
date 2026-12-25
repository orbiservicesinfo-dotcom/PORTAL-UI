import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DepartmentRecord, DepartmentScope, PositionTemplate, Role } from '../../types';
import { ROLE_META } from '../../lib/rbac';

const ALL_ROLES = Object.keys(ROLE_META) as Role[];

interface Props {
  open: boolean;
  editing: PositionTemplate | null;
  departments: DepartmentRecord[];
  onClose: () => void;
  onSave: (data: {
    id?: string;
    code: string;
    title: string;
    level: number;
    description: string;
    primaryRole: Role;
    roleBundle: Role[];
    scope: DepartmentScope;
    defaultDepartmentId?: string;
    approvalLimitUsd: number;
    isBranchAdmin: boolean;
    canServiceCrossBranch: boolean;
    requiresHqApproval: boolean;
    status: 'ACTIVE' | 'INACTIVE';
  }) => void;
}

export function PositionBuilderModal({ open, editing, departments, onClose, onSave }: Props) {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState(3);
  const [description, setDescription] = useState('');
  const [primaryRole, setPrimaryRole] = useState<Role>('ADMIN');
  const [roleBundle, setRoleBundle] = useState<Role[]>(['ADMIN', 'CUSTOMER_CARE']);
  const [scope, setScope] = useState<DepartmentScope>('BRANCH_LOCAL');
  const [defaultDepartmentId, setDefaultDepartmentId] = useState('DEP-OPS');
  const [approvalLimitUsd, setApprovalLimitUsd] = useState('25000');
  const [isBranchAdmin, setIsBranchAdmin] = useState(false);
  const [canServiceCrossBranch, setCanServiceCrossBranch] = useState(true);
  const [requiresHqApproval, setRequiresHqApproval] = useState(false);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setCode(editing.code);
      setTitle(editing.title);
      setLevel(editing.level);
      setDescription(editing.description);
      setPrimaryRole(editing.primaryRole);
      setRoleBundle(editing.roleBundle);
      setScope(editing.scope);
      setDefaultDepartmentId(editing.defaultDepartmentId || 'DEP-OPS');
      setApprovalLimitUsd(String(editing.approvalLimitUsd));
      setIsBranchAdmin(editing.isBranchAdmin);
      setCanServiceCrossBranch(editing.canServiceCrossBranch);
      setRequiresHqApproval(editing.requiresHqApproval);
      setStatus(editing.status);
    } else {
      setCode('');
      setTitle('');
      setLevel(3);
      setDescription('');
      setPrimaryRole('CUSTOMER_CARE');
      setRoleBundle(['CUSTOMER_CARE', 'RISK_OFFICER']);
      setScope('BRANCH_LOCAL');
      setDefaultDepartmentId('DEP-OPS');
      setApprovalLimitUsd('15000');
      setIsBranchAdmin(false);
      setCanServiceCrossBranch(true);
      setRequiresHqApproval(false);
      setStatus('ACTIVE');
    }
  }, [open, editing]);

  if (!open) return null;

  const toggleRole = (r: Role) => {
    if (r === primaryRole) return; // primary always included
    setRoleBundle((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || (!editing && !code.trim())) return;
    onSave({
      id: editing?.id,
      code: code.trim().toUpperCase(),
      title: title.trim(),
      level,
      description: description.trim(),
      primaryRole,
      roleBundle: Array.from(new Set([primaryRole, ...roleBundle])),
      scope,
      defaultDepartmentId,
      approvalLimitUsd: Number(approvalLimitUsd) || 0,
      isBranchAdmin,
      canServiceCrossBranch,
      requiresHqApproval,
      status,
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
      aria-label={editing ? 'Edit Position Template' : 'Create Position Template'}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">
              {editing ? `Edit Position — ${editing.title}` : 'Create Position & Role Group'}
            </h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
              Bundle a pre-set group of RBAC roles, approval limit, and Branch Admin scope for seamless staff promotions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
            aria-label="Close position dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Code *</label>
              <input
                required
                disabled={Boolean(editing)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g., L4-ASST-BM"
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs font-mono uppercase text-[var(--color-orbi-text)] disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Position Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Assistant Branch Manager"
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Grade Level (1–6)</label>
              <select
                value={level}
                onChange={(e) => setLevel(Number(e.target.value))}
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)]"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>Level {n}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Primary RBAC Role</label>
              <select
                value={primaryRole}
                onChange={(e) => {
                  const r = e.target.value as Role;
                  setPrimaryRole(r);
                  setRoleBundle((prev) => Array.from(new Set([r, ...prev])));
                }}
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)]"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_META[r].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Approval Limit (USD)</label>
              <input
                type="number"
                value={approvalLimitUsd}
                onChange={(e) => setApprovalLimitUsd(e.target.value)}
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Operating Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as DepartmentScope)}
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="BRANCH_LOCAL">Branch Local</option>
                <option value="MULTI_BRANCH">Multi-Branch</option>
                <option value="HQ_GLOBAL">HQ Global</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Default Department</label>
              <select
                value={defaultDepartmentId}
                onChange={(e) => setDefaultDepartmentId(e.target.value)}
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">Role Description *</label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize responsibilities for this position..."
              className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-[var(--color-orbi-text)] mb-2">
              Pre-Set Role Group Bundle ({roleBundle.length} selected)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_ROLES.map((r) => {
                const isPrimary = r === primaryRole;
                const checked = roleBundle.includes(r);
                return (
                  <label
                    key={r}
                    className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPrimary}
                      onChange={() => toggleRole(r)}
                      className="w-3.5 h-3.5 accent-[var(--color-orbi-accent)]"
                    />
                    <span className="truncate text-[var(--color-orbi-text)]">
                      {ROLE_META[r].shortLabel}
                      {isPrimary && <span className="text-[10px] text-[var(--color-orbi-accent)] ml-1">Primary</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-[var(--color-orbi-border)]">
            <label className="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-xs text-[var(--color-orbi-text)]">
                Grants Branch Admin Scope (Branch Manager behaves as Admin on their branch)
              </span>
              <input
                type="checkbox"
                checked={isBranchAdmin}
                onChange={(e) => setIsBranchAdmin(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-orbi-accent)]"
              />
            </label>
            <label className="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-xs text-[var(--color-orbi-text)]">
                Allow Cross-Branch Client Servicing
              </span>
              <input
                type="checkbox"
                checked={canServiceCrossBranch}
                onChange={(e) => setCanServiceCrossBranch(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-orbi-accent)]"
              />
            </label>
            <label className="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-xs text-[var(--color-orbi-text)]">
                Require HQ Super Admin Approval on Promotion
              </span>
              <input
                type="checkbox"
                checked={requiresHqApproval}
                onChange={(e) => setRequiresHqApproval(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-orbi-accent)]"
              />
            </label>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white"
          >
            {editing ? 'Save Position' : 'Create Position'}
          </button>
        </div>
      </form>
    </div>
  );
}

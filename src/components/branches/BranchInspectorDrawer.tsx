import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  BranchRecord,
  BranchStatus,
  BranchType,
  DepartmentRecord,
  WorkerBranchAssignment,
} from '../../types';
import { ROLE_META } from '../../lib/rbac';
import { StatusText, formatMoney } from '../ui/Primitives';

type DrawerTab = 'overview' | 'manager' | 'policy' | 'departments';

interface Props {
  branch: BranchRecord | null;
  departments: DepartmentRecord[];
  workers: WorkerBranchAssignment[];
  canAdminBranch: boolean;
  isHqSuperAdmin: boolean;
  canToggleVault: boolean;
  onClose: () => void;
  onUpdateBranch: (patch: {
    id: string;
    country: string;
    region: string;
    name: string;
    type: BranchType;
    currency: string;
    timezone: string;
    address: string;
    phone: string;
  }) => void;
  onUpdateStatus: (branch: BranchRecord, status: BranchStatus) => void;
  onToggleVaultFreeze: (branch: BranchRecord, frozen: boolean) => void;
  onUpdateVaultBalance: (branch: BranchRecord, balance: number) => void;
  onUpdatePolicy: (
    branch: BranchRecord,
    policy: {
      dailyCashLimitUsd: number;
      crossBranchServiceLimitUsd: number;
      maxSingleOverrideUsd: number;
      hqApprovalAboveUsd: number;
      allowCrossBranchServicing: boolean;
      allowWalkInOnboarding: boolean;
    }
  ) => void;
  onDeleteBranch: (branch: BranchRecord) => void;
  onAssignManager: (branch: BranchRecord) => void;
  onGrantAdminScope: (branch: BranchRecord) => void;
  onToggleDeptBranch: (deptId: string, branchId: string, enabled: boolean) => void;
  onPromoteWorker: (staffId: string) => void;
  onReassignWorker: (staffId: string) => void;
  onAssignWorkerToBranch: (branch: BranchRecord) => void;
}

export function BranchInspectorDrawer({
  branch,
  departments,
  workers,
  canAdminBranch,
  isHqSuperAdmin,
  canToggleVault,
  onClose,
  onUpdateBranch,
  onUpdateStatus,
  onToggleVaultFreeze,
  onUpdateVaultBalance,
  onUpdatePolicy,
  onDeleteBranch,
  onAssignManager,
  onGrantAdminScope,
  onToggleDeptBranch,
  onPromoteWorker,
  onReassignWorker,
  onAssignWorkerToBranch,
}: Props) {
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('overview');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<BranchType>('BRANCH');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [vaultInput, setVaultInput] = useState('');

  const [dailyCash, setDailyCash] = useState('');
  const [crossBranchCap, setCrossBranchCap] = useState('');
  const [hqAbove, setHqAbove] = useState('');
  const [maxOverride, setMaxOverride] = useState('');
  const [allowCross, setAllowCross] = useState(true);
  const [allowWalkIn, setAllowWalkIn] = useState(true);

  useEffect(() => {
    if (!branch) return;
    setCountry(branch.country);
    setRegion(branch.region);
    setName(branch.name);
    setType(branch.type);
    setCurrency(branch.currency);
    setTimezone(branch.timezone);
    setAddress(branch.address);
    setPhone(branch.phone);
    setVaultInput(String(branch.vaultBalanceUsd));
    setDailyCash(String(branch.policy.dailyCashLimitUsd));
    setCrossBranchCap(String(branch.policy.crossBranchServiceLimitUsd));
    setHqAbove(String(branch.policy.hqApprovalAboveUsd));
    setMaxOverride(String(branch.policy.maxSingleOverrideUsd));
    setAllowCross(branch.policy.allowCrossBranchServicing);
    setAllowWalkIn(branch.policy.allowWalkInOnboarding);
  }, [branch]);

  useEffect(() => {
    if (!branch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [branch, onClose]);

  if (!branch) return null;

  const branchWorkers = workers.filter((w) => w.branchId === branch.id);
  const editable = canAdminBranch;

  const handleSaveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!country.trim() || !region.trim() || !name.trim()) return;
    onUpdateBranch({
      id: branch.id,
      country: country.trim(),
      region: region.trim(),
      name: name.trim(),
      type,
      currency: currency.trim().toUpperCase(),
      timezone: timezone.trim(),
      address: address.trim(),
      phone: phone.trim(),
    });
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePolicy(branch, {
      dailyCashLimitUsd: Number(dailyCash) || branch.policy.dailyCashLimitUsd,
      crossBranchServiceLimitUsd: Number(crossBranchCap) || branch.policy.crossBranchServiceLimitUsd,
      hqApprovalAboveUsd: Number(hqAbove) || branch.policy.hqApprovalAboveUsd,
      maxSingleOverrideUsd: Number(maxOverride) || branch.policy.maxSingleOverrideUsd,
      allowCrossBranchServicing: allowCross,
      allowWalkInOnboarding: allowWalkIn,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Manage branch ${branch.name}`}
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="text-xs text-[var(--color-orbi-text-muted)] flex items-center gap-1.5 flex-wrap">
              <span>{branch.country}</span>
              <span aria-hidden="true">·</span>
              <span>{branch.region}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{branch.code}</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--color-orbi-text)] mt-1 truncate">
              {branch.name}
            </h2>
            <div className="mt-1.5 flex items-center gap-3 text-xs text-[var(--color-orbi-text-muted)]">
              <StatusText status={branch.status} />
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Vault {formatMoney(branch.vaultBalanceUsd, 'USD', true)}</span>
              {branch.vaultFrozen && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--color-orbi-danger)] font-medium">Vault Frozen</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
            aria-label="Close branch inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Modal Tabs */}
        <div className="px-6 pt-3 border-b border-[var(--color-orbi-border)] flex items-center gap-5 overflow-x-auto shrink-0">
          {(
            [
              { id: 'overview', label: 'Administration', icon: Building2 },
              { id: 'manager', label: 'Manager & Admin Scope', icon: ShieldCheck },
              { id: 'policy', label: 'Limits & Policy', icon: SlidersHorizontal },
              { id: 'departments', label: 'Depts & Staff', icon: Users },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = drawerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDrawerTab(t.id)}
                className={clsx(
                  'inline-flex items-center gap-1.5 pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0',
                  active
                    ? 'border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)]'
                    : 'border-transparent text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {drawerTab === 'overview' && (
            <>
              {/* Quick Operational Controls */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">
                  Operational Controls
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {(['ACTIVE', 'RESTRICTED', 'SUSPENDED'] as BranchStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!editable || branch.status === st}
                      onClick={() => onUpdateStatus(branch, st)}
                      className={clsx(
                        'h-9 px-3.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50',
                        branch.status === st
                          ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)]'
                          : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                      )}
                    >
                      {st === 'ACTIVE' ? 'Active' : st === 'RESTRICTED' ? 'Restricted' : 'Suspended'}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!canToggleVault}
                    onClick={() => onToggleVaultFreeze(branch, !branch.vaultFrozen)}
                    className={clsx(
                      'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50',
                      branch.vaultFrozen
                        ? 'border-[var(--color-orbi-success)]/40 text-[var(--color-orbi-success)] hover:bg-[var(--color-orbi-success)]/10'
                        : 'border-[var(--color-orbi-danger)]/40 text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10'
                    )}
                  >
                    <Snowflake className="w-3.5 h-3.5" />
                    {branch.vaultFrozen ? 'Unfreeze Vault' : 'Freeze Vault'}
                  </button>
                </div>

                {/* Reconciled Vault Balance */}
                <div className="pt-2 flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Reconciled Vault Balance (USD)
                    </label>
                    <input
                      type="number"
                      value={vaultInput}
                      disabled={!editable}
                      onChange={(e) => setVaultInput(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => onUpdateVaultBalance(branch, Number(vaultInput) || 0)}
                    className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface-elevated)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Update Balance
                  </button>
                </div>
                {branch.operationalNote && (
                  <p className="text-xs text-[var(--color-orbi-text-muted)] pt-1">
                    Note: {branch.operationalNote}
                  </p>
                )}
              </div>

              <hr className="border-[var(--color-orbi-border)]" />

              {/* Identity Form */}
              <form onSubmit={handleSaveIdentity} className="space-y-4">
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">
                  Branch Identity (Country, Region, and Name Required)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Country *
                    </label>
                    <input
                      required
                      disabled={!editable}
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Region / Province / County *
                    </label>
                    <input
                      required
                      disabled={!editable}
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                    Branch Name *
                  </label>
                  <input
                    required
                    disabled={!editable}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Type
                    </label>
                    <select
                      disabled={!editable}
                      value={type}
                      onChange={(e) => setType(e.target.value as BranchType)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    >
                      <option value="HQ">Headquarters</option>
                      <option value="REGIONAL_HUB">Regional Hub</option>
                      <option value="BRANCH">Retail Branch</option>
                      <option value="KIOSK">Service Kiosk</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Currency
                    </label>
                    <input
                      required
                      disabled={!editable}
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs font-mono uppercase text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Timezone
                    </label>
                    <input
                      required
                      disabled={!editable}
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Street Address
                    </label>
                    <input
                      required
                      disabled={!editable}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                      Phone
                    </label>
                    <input
                      disabled={!editable}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] disabled:opacity-60"
                    />
                  </div>
                </div>
                {editable && (
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => onDeleteBranch(branch)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-orbi-danger)] hover:underline whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Archive Branch
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      Save Identity
                    </button>
                  </div>
                )}
              </form>
            </>
          )}

          {drawerTab === 'manager' && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">
                  Branch Manager Authority
                </h3>
                <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                  Every appointed Branch Manager receives Branch Admin scope — equivalent to an Admin role strictly inside {branch.name}. Actions above branch thresholds or marked HQ-only continue to require HQ Super Admin approval.
                </p>
              </div>

              <div className="py-4 border-y border-[var(--color-orbi-border)] space-y-2">
                {branch.managerName ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[var(--color-orbi-text)]">
                          {branch.managerName}
                        </div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)]">
                          {branch.managerEmail} · {branch.managerStaffId}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--color-orbi-accent)]">
                        {branch.managerAdminScope === 'HQ_SUPER_ADMIN' ? 'HQ Super Admin' : 'Branch Admin'}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--color-orbi-text-secondary)] pt-1">
                      Permissions on this branch: Assign local staff · Manage local departments · Freeze/unfreeze branch vault · Approve local servicing up to {formatMoney(branch.policy.hqApprovalAboveUsd, 'USD', true)} · Escalate HQ-only requests.
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[var(--color-orbi-warning)]">
                    No Branch Manager is currently assigned to {branch.name}. Appoint or register one to activate local Branch Admin governance.
                  </div>
                )}
              </div>

              {editable && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAssignManager(branch)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {branch.managerName ? 'Replace / Register Manager' : 'Register Branch Manager'}
                  </button>
                  {branch.managerStaffId && branch.managerAdminScope !== 'BRANCH_ADMIN' && isHqSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => onGrantAdminScope(branch)}
                      className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface-elevated)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0"
                    >
                      Set Branch Admin Scope
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">
                  Boundary Between Branch Admin & HQ Super Admin
                </h4>
                <div className="divide-y divide-[var(--color-orbi-border)] text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[var(--color-orbi-text-secondary)]">Local staff assignment & cross-branch service</span>
                    <span className="font-medium text-[var(--color-orbi-success)] shrink-0">Branch Admin</span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[var(--color-orbi-text-secondary)]">Local vault freeze / reconciliation note</span>
                    <span className="font-medium text-[var(--color-orbi-success)] shrink-0">Branch Admin</span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[var(--color-orbi-text-secondary)]">Single transactions above {formatMoney(branch.policy.hqApprovalAboveUsd, 'USD', true)}</span>
                    <span className="font-medium text-[var(--color-orbi-warning)] shrink-0">HQ Super Admin</span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[var(--color-orbi-text-secondary)]">Global Emergency Lock, fee schedules & FX margins</span>
                    <span className="font-medium text-[var(--color-orbi-danger)] shrink-0">HQ Super Admin</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {drawerTab === 'policy' && (
            <form onSubmit={handleSavePolicy} className="space-y-4">
              <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                Thresholds govern autonomous branch operations. Actions exceeding these limits automatically create an HQ Super Admin escalation request.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                    Daily Cash Limit (USD)
                  </label>
                  <input
                    type="number"
                    required
                    disabled={!editable}
                    value={dailyCash}
                    onChange={(e) => setDailyCash(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                    Cross-Branch Service Cap (USD)
                  </label>
                  <input
                    type="number"
                    required
                    disabled={!editable}
                    value={crossBranchCap}
                    onChange={(e) => setCrossBranchCap(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                    Require HQ Approval Above (USD)
                  </label>
                  <input
                    type="number"
                    required
                    disabled={!editable}
                    value={hqAbove}
                    onChange={(e) => setHqAbove(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--color-orbi-text-muted)] mb-1">
                    Max Manager Override (USD)
                  </label>
                  <input
                    type="number"
                    required
                    disabled={!editable}
                    value={maxOverride}
                    onChange={(e) => setMaxOverride(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs tabular-nums text-[var(--color-orbi-text)] disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="divide-y divide-[var(--color-orbi-border)] pt-2">
                <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-[var(--color-orbi-text)]">
                      Allow Cross-Branch Client Servicing
                    </div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                      Let staff serve clients whose home branch is in another region or country.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={allowCross}
                    onChange={(e) => setAllowCross(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-orbi-accent)]"
                  />
                </label>
                <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-[var(--color-orbi-text)]">
                      Allow Walk-In Client Onboarding
                    </div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                      Disable during compliance restrictions to require HQ review.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={allowWalkIn}
                    onChange={(e) => setAllowWalkIn(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-orbi-accent)]"
                  />
                </label>
              </div>

              <div className="pt-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)]">
                  <Lock className="w-3.5 h-3.5" />
                  {branch.policy.hqRequiredActions.length} HQ-only rules enforced
                </span>
                {editable && (
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Save Policy
                  </button>
                )}
              </div>
            </form>
          )}

          {drawerTab === 'departments' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text)] mb-2">
                  Departments Operating in This Branch
                </h3>
                <div className="divide-y divide-[var(--color-orbi-border)]">
                  {departments.map((d) => {
                    const globalDept = d.scope === 'HQ_GLOBAL';
                    const active = globalDept || d.branchIds.includes(branch.id);
                    return (
                      <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--color-orbi-text)] truncate">
                            {d.name}
                            <span className="ml-1.5 font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                              {d.code}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                            {globalDept ? 'Applies to all branches (HQ Global)' : d.scope === 'MULTI_BRANCH' ? 'Multi-Branch' : 'Branch Local'}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          disabled={globalDept || !editable}
                          checked={active}
                          onChange={(e) => onToggleDeptBranch(d.id, branch.id, e.target.checked)}
                          aria-label={`Toggle ${d.name} in ${branch.name}`}
                          className="w-4 h-4 accent-[var(--color-orbi-accent)] shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">
                    Assigned Workers ({branchWorkers.length})
                  </h3>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => onAssignWorkerToBranch(branch)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Assign Worker
                    </button>
                  )}
                </div>
                {branchWorkers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--color-orbi-border-strong)] p-5 text-center space-y-2.5">
                    <p className="text-xs text-[var(--color-orbi-text-muted)]">
                      No workers currently assigned to {branch.name}. Assign an existing staff member or register a new worker with a department.
                    </p>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => onAssignWorkerToBranch(branch)}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface-elevated)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Assign Worker
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--color-orbi-border)]">
                    {branchWorkers.map((w) => {
                      const dept = departments.find((d) => d.id === w.departmentId);
                      return (
                        <div key={w.staffId} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">
                              {w.staffName}
                              {w.isBranchManager && (
                                <span className="ml-2 text-[11px] font-medium text-[var(--color-orbi-accent)]">
                                  Branch Admin
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                              {dept ? `${dept.name} (${dept.code})` : w.departmentId}
                              {' · '}
                              {w.positionTitle || ROLE_META[w.staffRole]?.label}
                              {w.positionLevel ? ` · L${w.positionLevel}` : ''}
                            </div>
                          </div>
                          {editable && (
                            <div className="flex items-center gap-3 shrink-0">
                              <button
                                type="button"
                                onClick={() => onPromoteWorker(w.staffId)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Promote
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onReassignWorker(w.staffId)}
                                className="text-xs text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] whitespace-nowrap cursor-pointer"
                              >
                                Change Dept / Branch
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-[var(--color-orbi-text-muted)] truncate">
            {branch.country} · {branch.region} · <span className="font-mono">{branch.code}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

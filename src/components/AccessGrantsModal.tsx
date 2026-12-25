import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Lock, RotateCcw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import clsx from 'clsx';
import type {
  AccessGrants,
  BranchAccessLevel,
  BranchRecord,
  DepartmentRecord,
  Permission,
  Role,
  StaffMember,
  ViewState,
  WorkerBranchAssignment,
} from '../types';
import {
  MONEY_DOMAIN_META,
  ROLE_META,
  SUPER_ADMIN_ONLY_PERMISSIONS,
  VIEW_ACCESS_POLICY,
  buildAccessGrantsFromRole,
  resolveStaffAccess,
  type MoneyDomain,
} from '../lib/rbac';
import { PERMISSION_MODULES } from './ui/profileThemes';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';

interface AccessGrantsModalProps {
  member: StaffMember | null;
  grantorRole: Role;
  grantorId?: string;
  branches?: BranchRecord[];
  departments?: DepartmentRecord[];
  assignment?: WorkerBranchAssignment | null;
  canAssignHqGlobal?: boolean;
  onClose: () => void;
  onSave: (member: StaffMember, grants: AccessGrants | undefined, reason: string) => void;
}

const DOMAIN_ORDER: MoneyDomain[] = ['SHARED', 'PLATFORM_FINANCE', 'CUSTOMER_OPS', 'PLATFORM_GOV'];

export function AccessGrantsModal({
  member,
  grantorRole,
  branches = [],
  departments = [],
  assignment = null,
  canAssignHqGlobal = true,
  onClose,
  onSave,
}: AccessGrantsModalProps) {
  const [tab, setTab] = useState<'views' | 'permissions' | 'scope'>('views');
  const [allowedViews, setAllowedViews] = useState<Set<ViewState>>(new Set());
  const [writeViews, setWriteViews] = useState<Set<ViewState>>(new Set());
  const [permissions, setPermissions] = useState<Set<Permission>>(new Set());
  const [bypassApprovals, setBypassApprovals] = useState(false);
  const [branchScope, setBranchScope] = useState<BranchAccessLevel>('HQ_GLOBAL');
  const [homeBranchId, setHomeBranchId] = useState<string>('');
  const [allowedBranchIds, setAllowedBranchIds] = useState<Set<string>>(new Set());
  const [homeDepartmentId, setHomeDepartmentId] = useState<string>('');
  const [allowedDepartmentIds, setAllowedDepartmentIds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isGrantorSuperAdmin = grantorRole === 'SUPER_ADMIN';
  const superOnlySet = useMemo(() => new Set<Permission>(SUPER_ADMIN_ONLY_PERMISSIONS), []);

  useEffect(() => {
    if (!member) return;
    const resolved = resolveStaffAccess(member.role, member.accessGrants);
    setAllowedViews(new Set(resolved.allowedViews));
    setWriteViews(new Set(resolved.writeViews));
    setPermissions(new Set(resolved.permissions));
    setBypassApprovals(resolved.bypassApprovals);
    const rawDefaultScope: BranchAccessLevel =
      member.accessGrants?.branchScope ||
      (member.role === 'SUPER_ADMIN' || member.role === 'ADMIN' || member.role === 'AUDIT'
        ? 'HQ_GLOBAL'
        : assignment?.canServiceCrossBranch
        ? 'MULTI_BRANCH'
        : assignment
        ? 'BRANCH_LOCAL'
        : 'HQ_GLOBAL');
    setBranchScope(!canAssignHqGlobal && rawDefaultScope === 'HQ_GLOBAL' ? 'MULTI_BRANCH' : rawDefaultScope);
    const initHomeBranch = member.accessGrants?.homeBranchId || assignment?.branchId || '';
    setHomeBranchId(initHomeBranch);
    setAllowedBranchIds(
      new Set(
        member.accessGrants?.allowedBranchIds && member.accessGrants.allowedBranchIds.length > 0
          ? member.accessGrants.allowedBranchIds
          : initHomeBranch
          ? [initHomeBranch]
          : []
      )
    );
    const initHomeDept = member.accessGrants?.homeDepartmentId || assignment?.departmentId || '';
    setHomeDepartmentId(initHomeDept);
    setAllowedDepartmentIds(
      new Set(
        member.accessGrants?.allowedDepartmentIds && member.accessGrants.allowedDepartmentIds.length > 0
          ? member.accessGrants.allowedDepartmentIds
          : initHomeDept
          ? [initHomeDept]
          : []
      )
    );
    setReason('');
    setError(null);
    setTab('views');
  }, [member, assignment, canAssignHqGlobal]);

  useEffect(() => {
    if (!member) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [member, onClose]);

  const viewsByDomain = useMemo(() => {
    const entries = (Object.keys(VIEW_ACCESS_POLICY) as ViewState[]).map((v) => ({
      view: v,
      policy: VIEW_ACCESS_POLICY[v],
    }));
    return DOMAIN_ORDER.map((domain) => ({
      domain,
      meta: MONEY_DOMAIN_META[domain],
      items: entries.filter((e) => e.policy.domain === domain),
    })).filter((g) => g.items.length > 0);
  }, []);

  if (!member) return null;

  const setViewAccess = (view: ViewState, level: 'NONE' | 'VIEW' | 'EDIT') => {
    if (view === 'logs' && level === 'EDIT') return;
    const nextAllowed = new Set(allowedViews);
    const nextWrite = new Set(writeViews);
    if (level === 'NONE') {
      nextAllowed.delete(view);
      nextWrite.delete(view);
    } else if (level === 'VIEW') {
      nextAllowed.add(view);
      nextWrite.delete(view);
    } else {
      nextAllowed.add(view);
      nextWrite.add(view);
    }
    setAllowedViews(nextAllowed);
    setWriteViews(nextWrite);
  };

  const togglePermission = (perm: Permission) => {
    if (!isGrantorSuperAdmin && superOnlySet.has(perm)) return;
    const next = new Set(permissions);
    if (next.has(perm)) next.delete(perm);
    else next.add(perm);
    setPermissions(next);
  };

  const applyRoleTemplate = () => {
    const tpl = buildAccessGrantsFromRole(member.role);
    setAllowedViews(new Set(tpl.allowedViews));
    setWriteViews(new Set(tpl.writeViews));
    setPermissions(new Set(tpl.permissions));
    if (isGrantorSuperAdmin) {
      setBypassApprovals(Boolean(tpl.bypassApprovals));
    }
  };

  const applyReadOnlyAll = () => {
    const allViews = Object.keys(VIEW_ACCESS_POLICY) as ViewState[];
    setAllowedViews(new Set(allViews));
    setWriteViews(new Set());
    if (isGrantorSuperAdmin) setBypassApprovals(false);
  };

  const handleSave = () => {
    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      setError('Enter an audit reason (at least 5 characters) explaining this access change.');
      return;
    }
    const grants: AccessGrants = {
      permissions: Array.from(permissions),
      allowedViews: Array.from(allowedViews),
      writeViews: Array.from(writeViews).filter((v) => allowedViews.has(v) && v !== 'logs'),
      bypassApprovals: isGrantorSuperAdmin ? bypassApprovals : Boolean(member.accessGrants?.bypassApprovals),
      branchScope,
      homeBranchId: homeBranchId || undefined,
      allowedBranchIds: branchScope === 'HQ_GLOBAL' ? undefined : Array.from(new Set([...(homeBranchId ? [homeBranchId] : []), ...allowedBranchIds])),
      homeDepartmentId: homeDepartmentId || undefined,
      allowedDepartmentIds: allowedDepartmentIds.size > 0 ? Array.from(allowedDepartmentIds) : undefined,
      roleBundle: member.accessGrants?.roleBundle || assignment?.roleBundle,
    };
    onSave(member, grants, cleanReason);
  };

  const handleResetToDefault = () => {
    const cleanReason = reason.trim() || `Reset ${member.name} to ${ROLE_META[member.role]?.label || member.role} default template`;
    onSave(member, undefined, cleanReason);
  };

  const isCustom = Boolean(member.accessGrants);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: ORBI_EASE }}
        className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-[4px]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Assign Access for ${member.name}`}
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 8 }}
          transition={ORBI_SPRING}
          className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">
                  Assign Access · {member.name}
                </h2>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-secondary)]">
                  {isCustom ? 'Custom Assigned Grants' : `Template: ${ROLE_META[member.role]?.label || member.role}`}
                </span>
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
                Customize exact portal pages, view/edit levels, permissions, and direct execution rights for {member.email}. Changes take effect immediately and are audit-logged.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
              aria-label="Close access editor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Direct Approval Bypass Toggle */}
          <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--color-orbi-text)] flex items-center gap-1.5">
                {bypassApprovals ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-orbi-warning)] shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] shrink-0" />
                )}
                Run actions without approval
              </div>
              <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                {isGrantorSuperAdmin
                  ? 'Allow this user to run treasury, wallet, journal, and runbook actions immediately.'
                  : 'Only a Super Admin can change this setting.'}
              </p>
            </div>
            <button
              type="button"
              disabled={!isGrantorSuperAdmin}
              onClick={() => setBypassApprovals((v) => !v)}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0',
                !isGrantorSuperAdmin && 'opacity-50 cursor-not-allowed border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]',
                isGrantorSuperAdmin && bypassApprovals && 'bg-[var(--color-orbi-warning)]/15 border-[var(--color-orbi-warning)]/40 text-[var(--color-orbi-warning)]',
                isGrantorSuperAdmin && !bypassApprovals && 'bg-[var(--color-orbi-surface)] border-[var(--color-orbi-border-strong)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
              )}
            >
              {bypassApprovals ? 'Enabled' : 'Approval required'}
            </button>
          </div>

          {/* Toolbar */}
          <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex rounded-lg border border-[var(--color-orbi-border)] p-0.5 bg-[var(--color-orbi-surface-elevated)] w-fit">
              <button
                type="button"
                onClick={() => setTab('views')}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  tab === 'views'
                    ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-xs'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                Portal Views ({allowedViews.size})
              </button>
              <button
                type="button"
                onClick={() => setTab('permissions')}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  tab === 'permissions'
                    ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-xs'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                Permissions ({permissions.size})
              </button>
              <button
                type="button"
                onClick={() => setTab('scope')}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  tab === 'scope'
                    ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-xs'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                Dept & Branch Scope
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={applyReadOnlyAll}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] whitespace-nowrap"
              >
                Read-Only All Views
              </button>
              <button
                type="button"
                onClick={applyRoleTemplate}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] whitespace-nowrap"
              >
                Load Role Template
              </button>
              {isCustom && (
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Revert to Template
                </button>
              )}
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {tab === 'views' ? (
              viewsByDomain.map((group) => (
                <div key={group.domain} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">{group.meta.label}</h3>
                    <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                      {group.items.filter((i) => allowedViews.has(i.view)).length} / {group.items.length} enabled
                    </span>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                    {group.items.map(({ view, policy }) => {
                      const level: 'NONE' | 'VIEW' | 'EDIT' = writeViews.has(view)
                        ? 'EDIT'
                        : allowedViews.has(view)
                        ? 'VIEW'
                        : 'NONE';
                      const isAppendOnly = view === 'logs';
                      return (
                        <div
                          key={view}
                          className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[var(--color-orbi-surface)]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[var(--color-orbi-text)]">{policy.label}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">{policy.rationale}</div>
                          </div>
                          <div className="inline-flex rounded-lg border border-[var(--color-orbi-border)] p-0.5 bg-[var(--color-orbi-surface-elevated)] shrink-0">
                            {(['NONE', 'VIEW', 'EDIT'] as const).map((opt) => {
                              const disabled = isAppendOnly && opt === 'EDIT';
                              const active = level === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => setViewAccess(view, opt)}
                                  className={clsx(
                                    'px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap',
                                    disabled && 'opacity-35 cursor-not-allowed',
                                    active && opt === 'NONE' && 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-secondary)] shadow-xs',
                                    active && opt === 'VIEW' && 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
                                    active && opt === 'EDIT' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
                                    !active && !disabled && 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                                  )}
                                >
                                  {opt === 'NONE' ? 'None' : opt === 'VIEW' ? 'View' : 'Edit'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : tab === 'permissions' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PERMISSION_MODULES.map((mod) => (
                  <div
                    key={mod.id}
                    className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--color-orbi-text)]">{mod.label}</span>
                      <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                        {mod.permissions.filter((p) => permissions.has(p)).length} / {mod.permissions.length}
                      </span>
                    </div>
                    <div className="p-2.5 flex flex-wrap gap-1.5">
                      {mod.permissions.map((perm) => {
                        const checked = permissions.has(perm);
                        const locked = !isGrantorSuperAdmin && superOnlySet.has(perm);
                        return (
                          <button
                            key={perm}
                            type="button"
                            disabled={locked}
                            onClick={() => togglePermission(perm)}
                            title={locked ? 'Restricted to Super Admin' : perm}
                            className={clsx(
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors',
                              locked && 'opacity-45 cursor-not-allowed border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]',
                              !locked && checked && 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                              !locked && !checked && 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                            )}
                          >
                            {locked ? (
                              <Lock className="w-3 h-3 shrink-0" />
                            ) : checked ? (
                              <Check className="w-3 h-3 shrink-0" />
                            ) : null}
                            {perm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {([
                    {
                      value: 'HQ_GLOBAL' as BranchAccessLevel,
                      title: 'HQ Global (Full Access)',
                      desc: 'Full operational access across all branches, platform finance, routing, config & branch governance.',
                    },
                    {
                      value: 'MULTI_BRANCH' as BranchAccessLevel,
                      title: 'Multi-Branch (Regional)',
                      desc: 'Regional operations within selected branches; HQ finance, routing & config stay read-only.',
                    },
                    {
                      value: 'BRANCH_LOCAL' as BranchAccessLevel,
                      title: 'Branch Local',
                      desc: 'Locked to assigned home branch only; HQ-level controls require escalation.',
                    },
                  ]).map((opt) => {
                    const lockedHq = opt.value === 'HQ_GLOBAL' && !canAssignHqGlobal;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={lockedHq}
                        onClick={() => setBranchScope(opt.value)}
                        className={clsx(
                          'p-3.5 rounded-xl border text-left transition-colors',
                          lockedHq && 'opacity-50 cursor-not-allowed',
                          branchScope === opt.value
                            ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/10'
                            : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-orbi-text)]">
                          <span>{opt.title}</span>
                          {lockedHq && <Lock className="w-3 h-3 text-[var(--color-orbi-text-muted)] shrink-0" />}
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="space-y-1.5">
                    <span className="text-xs font-semibold text-[var(--color-orbi-text)]">Home Branch</span>
                    <select
                      value={homeBranchId}
                      onChange={(e) => setHomeBranchId(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
                    >
                      <option value="">— No home branch pinned —</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.country} · {b.region} · {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs font-semibold text-[var(--color-orbi-text)]">Home Department</span>
                    <select
                      value={homeDepartmentId}
                      onChange={(e) => setHomeDepartmentId(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
                    >
                      <option value="">— No home department pinned —</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {branchScope !== 'HQ_GLOBAL' && branches.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--color-orbi-text)]">
                      Allowed Branches ({branchScope === 'BRANCH_LOCAL' ? 'Home branch only' : `${allowedBranchIds.size} selected`})
                    </div>
                    <div className="rounded-xl border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                      {branches.map((b) => {
                        const isHome = b.id === homeBranchId;
                        const checked = isHome || allowedBranchIds.has(b.id);
                        return (
                          <label
                            key={b.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[var(--color-orbi-surface)] text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-[var(--color-orbi-text)]">{b.name}</span>
                              <span className="ml-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                                {b.country} · {b.region} · {b.code}
                                {isHome ? ' · Home' : ''}
                              </span>
                            </div>
                            <input
                              type="checkbox"
                              disabled={isHome || branchScope === 'BRANCH_LOCAL'}
                              checked={checked}
                              onChange={(e) => {
                                const next = new Set(allowedBranchIds);
                                if (e.target.checked) next.add(b.id);
                                else next.delete(b.id);
                                setAllowedBranchIds(next);
                              }}
                              className="w-4 h-4 accent-[var(--color-orbi-accent)] shrink-0"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {departments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--color-orbi-text)]">
                      Visible Departments ({allowedDepartmentIds.size === 0 ? 'All allowed' : `${allowedDepartmentIds.size} selected`})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {departments.map((d) => {
                        const isHome = d.id === homeDepartmentId;
                        const checked = isHome || allowedDepartmentIds.has(d.id);
                        return (
                          <label
                            key={d.id}
                            className="px-3 py-2 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="truncate text-[var(--color-orbi-text)]">
                              <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)] mr-1.5">{d.code}</span>
                              {d.name}
                            </span>
                            <input
                              type="checkbox"
                              disabled={isHome}
                              checked={checked}
                              onChange={(e) => {
                                const next = new Set(allowedDepartmentIds);
                                if (e.target.checked) next.add(d.id);
                                else next.delete(d.id);
                                setAllowedDepartmentIds(next);
                              }}
                              className="w-4 h-4 accent-[var(--color-orbi-accent)] shrink-0"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer with Audit Reason */}
          <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] space-y-2.5">
            {error && <div className="text-xs text-[var(--color-orbi-danger)] font-medium">{error}</div>}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="text"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Audit reason (required, e.g., Granting temporary Treasury read access for Q4 close)"
                className="flex-1 h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Save Assigned Access
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

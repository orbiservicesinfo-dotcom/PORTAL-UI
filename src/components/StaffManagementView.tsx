import React, { useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Unlock,
  UserCheck,
} from 'lucide-react';
import clsx from 'clsx';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useBranchStore } from '../lib/branchStore';
import { useAuth } from '../lib/auth';
import {
  ROLE_META,
  filterAccessibleBranches,
  filterAccessibleDepartments,
  resolveStaffAccess,
} from '../lib/rbac';
import { useActionModal } from './ui/ActionModal';
import { StaffProfileModal } from './EntityProfileModals';
import { AccessGrantsModal } from './AccessGrantsModal';
import {
  StaffOnboardingModal,
  buildInviteUrl,
  copyTextSafely,
  type OnboardingMode,
} from './StaffOnboardingModal';
import { getInitials, PERMISSION_MODULES, resolveStaffRoleTheme, resolveStatusDotClass } from './ui/profileThemes';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import {
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';
import type { AccessGrants, Role, StaffMember } from '../types';

type LayoutMode = 'cards' | 'table';

export function StaffManagementView() {
  const store = useBankingStore();
  const branchStore = useBranchStore();
  const { session, hasPermission, accessScope, canAccessBranch, canAccessDepartment } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const [statusFilter, setStatusFilter] = useState<'ALL' | StaffMember['status']>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('cards');
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [accessEditorId, setAccessEditorId] = useState<string | null>(null);
  const [onboardingModal, setOnboardingModal] = useState<{ open: boolean; mode: OnboardingMode }>({
    open: false,
    mode: 'DIRECT',
  });
  const [search, setSearch] = useState('');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const actorRole = session?.role || 'SUPER_ADMIN';
  const canManage = hasPermission('staff.write') || hasPermission('admin.user.manage');
  const canDirectCreate = accessScope.canAdminAllBranches;

  const accessibleBranches = useMemo(
    () => filterAccessibleBranches(branchStore.branches, accessScope),
    [branchStore.branches, accessScope]
  );
  const accessibleDepartments = useMemo(
    () => filterAccessibleDepartments(branchStore.departments, accessScope),
    [branchStore.departments, accessScope]
  );

  // Scope visible staff members by operator access level (HQ Global sees all; scoped operators see their branch/dept peers + themselves)
  const scopedStaffMembers = useMemo(() => {
    if (accessScope.canSwitchAllBranches) return store.staffMembers;
    return store.staffMembers.filter((m) => {
      if (m.id === session?.user?.id || m.email.toLowerCase() === (session?.user?.email || '').toLowerCase()) {
        return true;
      }
      const assign = branchStore.workerAssignments.find(
        (w) => w.staffId === m.id || w.staffEmail.toLowerCase() === m.email.toLowerCase()
      );
      if (!assign) return false;
      return canAccessBranch(assign.branchId) && canAccessDepartment(assign.departmentId);
    });
  }, [store.staffMembers, branchStore.workerAssignments, accessScope.canSwitchAllBranches, canAccessBranch, canAccessDepartment, session?.user?.id, session?.user?.email]);

  const effectiveBranchFilter =
    branchFilter !== 'ALL' && canAccessBranch(branchFilter)
      ? branchFilter
      : branchStore.activeBranchId !== 'ALL' && canAccessBranch(branchStore.activeBranchId)
      ? branchStore.activeBranchId
      : 'ALL';

  const departments = useMemo(() => {
    const names = new Set<string>();
    scopedStaffMembers.forEach((m) => names.add(m.department));
    accessibleDepartments.forEach((d) => names.add(d.name));
    return Array.from(names).sort();
  }, [scopedStaffMembers, accessibleDepartments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedStaffMembers.filter((m) => {
      const assign = branchStore.workerAssignments.find(
        (w) => w.staffId === m.id || w.staffEmail.toLowerCase() === m.email.toLowerCase()
      );
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && m.role !== roleFilter) return false;
      if (deptFilter !== 'ALL' && m.department !== deptFilter) return false;
      if (effectiveBranchFilter !== 'ALL' && assign?.branchId !== effectiveBranchFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q)
      );
    });
  }, [scopedStaffMembers, branchStore.workerAssignments, statusFilter, roleFilter, deptFilter, effectiveBranchFilter, search]);

  const selectedMember = selectedStaffId
    ? store.staffMembers.find((m) => m.id === selectedStaffId) || null
    : null;
  const accessEditorMember = accessEditorId
    ? store.staffMembers.find((m) => m.id === accessEditorId) || null
    : null;

  const getModuleCount = (member: StaffMember) => {
    const resolved = resolveStaffAccess(member.role, member.accessGrants);
    const set = new Set(resolved.permissions);
    return PERMISSION_MODULES.filter((mod) => mod.permissions.some((p) => set.has(p))).length;
  };

  const handleOpenAssignAccess = (member: StaffMember) => {
    if (actorRole !== 'SUPER_ADMIN' && member.role === 'SUPER_ADMIN') {
      toast('Restricted account', 'error', 'Only a Super Admin can modify another Super Admin account’s access.');
      return;
    }
    if (!accessScope.isHqFullAccess && member.accessGrants?.branchScope === 'HQ_GLOBAL') {
      toast('HQ-scoped account', 'error', 'Only HQ Global operators can modify an HQ Full Access operator.');
      return;
    }
    setAccessEditorId(member.id);
  };

  const handleSaveAccessGrants = (member: StaffMember, grants: AccessGrants | undefined, reason: string) => {
    if (!accessScope.isHqFullAccess && grants) {
      if (grants.branchScope === 'HQ_GLOBAL') {
        toast('HQ access required', 'error', 'Branch-scoped operators cannot grant HQ Global operational access.');
        return;
      }
      const allowedSet = new Set(accessScope.allowedBranchIds);
      const unauthorizedBranch = (grants.allowedBranchIds || []).some((id) => !allowedSet.has(id));
      if (unauthorizedBranch || (grants.homeBranchId && !allowedSet.has(grants.homeBranchId))) {
        toast('Branch scope exceeded', 'error', 'You can only assign access within your own authorized branches.');
        return;
      }
    }
    bankingActions.updateStaffAccessGrants(member.id, grants, reason, actor, actorRole);
    setAccessEditorId(null);
    toast(
      grants ? 'Assigned access updated' : 'Reset to role template',
      'success',
      grants
        ? `${member.name} now has ${grants.allowedViews.length} views & ${grants.permissions.length} permissions.`
        : `${member.name} reverted to ${ROLE_META[member.role]?.label || member.role} template.`
    );
  };

  const isActorSuperAdmin = actorRole === 'SUPER_ADMIN';
  const assignableRoles = Object.values(ROLE_META).filter((r) => isActorSuperAdmin || r.role !== 'SUPER_ADMIN');

  const handleOpenOnboarding = (mode: OnboardingMode) => {
    setOnboardingModal({ open: true, mode });
  };

  const handleDirectCreated = (payload: {
    id?: string;
    name: string;
    email: string;
    role: Role;
    department: string;
    location: string;
    approvalLimitUsd: number;
    phone?: string;
    mustChangePassword: boolean;
    provisionedViaCore: boolean;
  }) => {
    const member = bankingActions.createStaffMemberDirect(payload, actor, actorRole);
    toast(
      payload.provisionedViaCore ? 'Operator provisioned in Orbi Core' : 'Operator created locally (Core API offline)',
      payload.provisionedViaCore ? 'success' : 'warning',
      `${member.name} added as active ${ROLE_META[member.role]?.label || member.role}.`
    );
    return member;
  };

  const handleInvited = (payload: {
    name: string;
    email: string;
    role: Role;
    department: string;
    location: string;
    approvalLimitUsd: number;
    phone?: string;
  }) => {
    const member = bankingActions.inviteStaffMember(payload, actor, actorRole);
    toast(
      'Pending invite created',
      'success',
      `${member.name} added as ${ROLE_META[member.role]?.label || member.role} (7-day link).`
    );
    return member;
  };

  const handleCopyInviteLink = async (member: StaffMember) => {
    const url = buildInviteUrl(member);
    const ok = await copyTextSafely(url);
    toast(
      ok ? 'Invite link copied' : 'Unable to copy automatically',
      ok ? 'success' : 'warning',
      ok ? `Single-use onboarding link copied for ${member.email}.` : url
    );
  };

  const handleResendInvite = async (member: StaffMember) => {
    const updated = bankingActions.resendStaffInvite(member.id, actor, actorRole);
    if (!updated) return;
    await copyTextSafely(buildInviteUrl(updated));
    toast(
      'Invite reissued & link copied',
      'success',
      `New 7-day onboarding link generated for ${member.email} (expires ${updated.inviteExpiresAt?.slice(0, 10)}).`
    );
  };

  const handleActivateInvite = async (member: StaffMember) => {
    const { confirmed, reason } = await confirm({
      title: `Activate Invite · ${member.name}`,
      description: `Marks ${member.email} as ACTIVE immediately (requiring password setup and MFA enrollment on first sign-in) and expires the pending invite link.`,
      confirmLabel: 'Activate Operator',
      tone: 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.activateInvitedStaff(member.id, reason, actor, actorRole);
    toast('Operator activated', 'success', `${member.name} is now active.`);
  };

  const handleRevokeInvite = async (member: StaffMember) => {
    const { confirmed, reason } = await confirm({
      title: `Revoke Invite · ${member.name}`,
      description: `Permanently invalidates the pending onboarding link for ${member.email} and removes the seat from Staff & Roles.`,
      confirmLabel: 'Revoke Invite',
      tone: 'danger',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.revokeStaffInvite(member.id, reason, actor, actorRole);
    if (selectedStaffId === member.id) setSelectedStaffId(null);
    toast('Invite revoked', 'success', `${member.email} removed from pending invites.`);
  };

  const handleEditRole = async (member: StaffMember) => {
    if (!isActorSuperAdmin && member.role === 'SUPER_ADMIN') {
      toast('Restricted account', 'error', 'Only a Super Admin can modify another Super Admin account.');
      return;
    }
    const res = await openForm({
      title: `Update Access · ${member.name}`,
      confirmLabel: 'Save Access Policy',
      fields: [
        {
          name: 'role',
          label: 'RBAC Role',
          type: 'select',
          defaultValue: member.role,
          options: assignableRoles.map((r) => ({ label: r.label, value: r.role })),
        },
        {
          name: 'limit',
          label: 'Approval Limit (USD)',
          type: 'number',
          defaultValue: String(member.approvalLimitUsd),
          required: true,
        },
        { name: 'reason', label: 'Audit reason', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    if (!isActorSuperAdmin && res.role === 'SUPER_ADMIN') {
      toast('Restricted role', 'error', 'Only a Super Admin can promote an operator to Super Admin.');
      return;
    }
    bankingActions.updateStaffMember(
      member.id,
      { role: res.role as Role, approvalLimitUsd: Math.max(0, Number(res.limit) || 0) },
      res.reason,
      actor,
      actorRole
    );
    toast('Operator role updated', 'success', `${member.name} → ${ROLE_META[res.role as Role]?.label}`);
  };

  const handleToggleMfa = async (member: StaffMember) => {
    const next = !member.mfaEnabled;
    const { confirmed, reason } = await confirm({
      title: `${next ? 'Enforce MFA' : 'Reset MFA Binding'} · ${member.name}`,
      description: next
        ? 'Marks multi-factor authentication as enforced for this operator seat.'
        : 'Clears current TOTP/hardware binding so the operator must re-enroll at next sign-in.',
      confirmLabel: next ? 'Enforce MFA' : 'Reset MFA',
      tone: next ? 'primary' : 'warning',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateStaffMember(member.id, { mfaEnabled: next }, reason, actor, actorRole);
    toast(next ? 'MFA enforced' : 'MFA reset', 'success', member.name);
  };

  const handleResetPassword = async (member: StaffMember) => {
    const { confirmed } = await confirm({
      title: `Send password reset · ${member.name}`,
      description: `Dispatches a single-use password reset link to ${member.email} and invalidates cached tokens.`,
      confirmLabel: 'Send Reset Link',
      tone: 'warning',
      requireReason: false,
    });
    if (!confirmed) return;
    toast('Reset link dispatched', 'success', `Sent securely to ${member.email}.`);
  };

  const handleMessageOperator = async (member: StaffMember) => {
    const res = await openForm({
      title: `Message ${member.name}`,
      description: `Internal operator ping to ${member.email} (${member.department}).`,
      confirmLabel: 'Send Ping',
      fields: [
        { name: 'subject', label: 'Topic', placeholder: 'Approval Queue / Escalation Handover', required: true },
        { name: 'message', label: 'Message', type: 'textarea', placeholder: 'Write message…', required: true },
      ],
    });
    if (!res) return;
    toast('Message sent', 'success', `Delivered to ${member.name}.`);
  };

  const handleRevokeSessions = async (member: StaffMember) => {
    const { confirmed, reason } = await confirm({
      title: `Revoke Sessions · ${member.name}`,
      description: `Immediately terminates ${member.activeSessions} active session(s) and forces fresh MFA sign-in.`,
      confirmLabel: 'Revoke All Sessions',
      tone: 'warning',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateStaffMember(member.id, { activeSessions: 0 }, reason, actor, actorRole);
    toast('Sessions revoked', 'success', member.name);
  };

  const handleToggleSuspend = async (member: StaffMember) => {
    if (member.status === 'INVITED') {
      toast('Pending invite', 'warning', 'Use Revoke Invite or Activate Operator for invited seats.');
      return;
    }
    const nextStatus: StaffMember['status'] = member.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} ${member.name}`,
      description: nextStatus === 'SUSPENDED' ? 'Blocks all console access and revokes active tokens.' : 'Restores console access under existing role.',
      confirmLabel: nextStatus === 'SUSPENDED' ? 'Suspend Operator' : 'Reactivate',
      tone: nextStatus === 'SUSPENDED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateStaffMember(
      member.id,
      { status: nextStatus, activeSessions: nextStatus === 'SUSPENDED' ? 0 : member.activeSessions },
      reason,
      actor,
      actorRole
    );
    toast(`Operator ${nextStatus.toLowerCase()}`, 'success', member.name);
  };

  const mfaCount = scopedStaffMembers.filter((m) => m.mfaEnabled).length;
  const sessionTotal = scopedStaffMembers.reduce((s, m) => s + m.activeSessions, 0);

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Staff & RBAC Directory"
        subtitle="Role color-coded operator team management with live permission modules, MFA enforcement, session controls, and full operator profiles."
        actions={
          <>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-staff-directory.csv',
                  ['ID', 'Name', 'Email', 'Role', 'Department', 'Location', 'MFA', 'Approval Cap USD', 'Status'],
                  filtered.map((m) => [m.id, m.name, m.email, m.role, m.department, m.location, m.mfaEnabled ? 'YES' : 'NO', m.approvalLimitUsd, m.status])
                )
              }
            />
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenOnboarding('INVITE')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                  Invite Operator
                </button>
                {canDirectCreate && (
                  <button
                    type="button"
                    onClick={() => handleOpenOnboarding('DIRECT')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Operator
                  </button>
                )}
              </>
            )}
          </>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Active Operators" value={scopedStaffMembers.filter((m) => m.status === 'ACTIVE').length} meta={`${scopedStaffMembers.length} total seats`} tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="MFA Enrolled" value={`${mfaCount} / ${scopedStaffMembers.length}`} meta="Hardware / TOTP bound" tone={mfaCount === scopedStaffMembers.length ? 'success' : 'warning'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Live Sessions" value={sessionTotal} meta="Revocable operator tokens" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Pending Invites" value={scopedStaffMembers.filter((m) => m.status === 'INVITED').length} meta="Awaiting onboarding" />
        </StaggerItem>
      </StaggerGroup>

      {/* Toolbar: Status Tabs + Role & Dept Filters + Search + View Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <SegmentedTabs
            layoutId="staffStatusTabs"
            value={statusFilter}
            onChange={setStatusFilter}
            tabs={[
              { value: 'ALL', label: 'All Staff', count: scopedStaffMembers.length },
              { value: 'ACTIVE', label: 'Active', count: scopedStaffMembers.filter((m) => m.status === 'ACTIVE').length },
              { value: 'INVITED', label: 'Invited', count: scopedStaffMembers.filter((m) => m.status === 'INVITED').length },
              { value: 'SUSPENDED', label: 'Suspended', count: scopedStaffMembers.filter((m) => m.status === 'SUSPENDED').length },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | Role)}
              aria-label="Filter by role"
              className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
            >
              <option value="ALL">All Roles</option>
              {Object.values(ROLE_META).map((r) => (
                <option key={r.role} value={r.role}>{r.label}</option>
              ))}
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            {accessibleBranches.length > 0 && (
              <select
                value={effectiveBranchFilter}
                disabled={!accessScope.canSwitchAllBranches && accessibleBranches.length <= 1}
                onChange={(e) => setBranchFilter(e.target.value)}
                aria-label="Filter by branch"
                className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 disabled:opacity-80"
              >
                {accessScope.canSwitchAllBranches && <option value="ALL">All Branches</option>}
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.countryCode} · {b.name}
                  </option>
                ))}
              </select>
            )}
            <TableSearchInput value={search} onChange={setSearch} placeholder="Search name, email, role…" />
            <div className="inline-flex items-center p-1 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] shrink-0">
              <button
                type="button"
                onClick={() => setLayoutMode('cards')}
                aria-label="Card view"
                className={clsx(
                  'p-1.5 rounded-lg transition-colors',
                  layoutMode === 'cards' ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-accent)] shadow-xs' : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('table')}
                aria-label="Table view"
                className={clsx(
                  'p-1.5 rounded-lg transition-colors',
                  layoutMode === 'table' ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-accent)] shadow-xs' : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Staff Content */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] py-16 text-center text-sm text-[var(--color-orbi-text-muted)]">
          No staff operators match your current filters.
        </div>
      ) : layoutMode === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m) => {
            const roleMeta = ROLE_META[m.role];
            const roleTheme = resolveStaffRoleTheme(m.role);
            const moduleCount = getModuleCount(m);
            const dotClass = resolveStatusDotClass(m.status);
            const branchAssign = branchStore.workerAssignments.find((a) => a.staffId === m.id);
            const assignedBranch = branchAssign ? branchStore.branches.find((b) => b.id === branchAssign.branchId) : null;

            return (
              <div
                key={m.id}
                onClick={() => setSelectedStaffId(m.id)}
                className="group rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/45 transition-all p-5 flex flex-col gap-4 cursor-pointer"
              >
                {/* Top row: Role badge + Status */}
                <div className="flex items-center justify-between gap-2">
                  <span className={clsx('px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide truncate max-w-[68%]', roleTheme.softBadge)}>
                    {roleMeta?.label || roleTheme.label}
                  </span>
                  <StatusText status={m.status === 'INVITED' ? 'PENDING' : m.status} />
                </div>

                {/* Centered Avatar & Identity (Directly matching POS Staff Card aesthetic) */}
                <div className="flex flex-col items-center text-center pt-1">
                  <div className={clsx('relative w-16 h-16 rounded-2xl flex items-center justify-center text-lg font-bold tracking-tight shadow-sm', roleTheme.avatarBg)}>
                    {getInitials(m.name)}
                    <span className={clsx('w-3.5 h-3.5 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-1 -right-1', dotClass)} />
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors truncate max-w-full">
                    {m.name}
                  </h3>
                  <div className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--color-orbi-text-muted)] max-w-full truncate">
                    <Mail className="w-3 h-3 shrink-0 opacity-75" />
                    <span className="truncate">{m.email}</span>
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--color-orbi-text-muted)]">
                    <MapPin className="w-3 h-3 shrink-0 opacity-75" />
                    <span>{m.location}</span>
                  </div>
                </div>

                {/* Compact Stats Box */}
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Approval Cap:</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-accent)]">
                      {m.approvalLimitUsd > 0 ? formatMoney(m.approvalLimitUsd, 'USD', true) : 'Read-only'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">System Access:</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      {moduleCount} modules{m.accessGrants ? ' · Custom' : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Department:</span>
                    <span className={clsx('font-semibold truncate', roleTheme.accentText)}>{m.department}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Branch:</span>
                    <span className="font-medium text-[var(--color-orbi-text)] truncate max-w-[65%]" title={assignedBranch ? `${assignedBranch.country} · ${assignedBranch.region} · ${assignedBranch.name}` : 'Unassigned'}>
                      {assignedBranch ? `${assignedBranch.countryCode} · ${assignedBranch.region.replace(/ (Region|County|Province)$/i, '')}${branchAssign?.isBranchManager ? ' (Mgr)' : ''}` : 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Security:</span>
                    <span className={clsx('inline-flex items-center gap-1 font-medium', m.mfaEnabled ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>
                      {m.mfaEnabled ? <ShieldCheck className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {m.mfaEnabled ? 'MFA On' : 'Pending'} · {m.activeSessions} sess
                    </span>
                  </div>
                </div>

                {/* Action Button */}
                <div className="flex items-center gap-2 mt-auto">
                  {m.status === 'INVITED' && canManage ? (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyInviteLink(m);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy Link
                      </button>
                      <button
                        type="button"
                        title="Resend invite & renew 7-day link"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleResendInvite(m);
                        }}
                        className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-[var(--color-orbi-accent)]/40 text-[var(--color-orbi-accent)] transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Revoke pending invite"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRevokeInvite(m);
                        }}
                        className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-red-500/40 text-red-600 dark:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedStaffId(m.id);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Profile
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          title="Edit role & approval cap"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditRole(m);
                          }}
                          className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-amber-500/40 text-amber-600 dark:text-amber-400 transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-5">Operator</th>
                  <th className="py-3 px-4">Role / Dept</th>
                  <th className="py-3 px-4 text-right">Approval Cap</th>
                  <th className="py-3 px-4">Security</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {filtered.map((m) => {
                  const roleTheme = resolveStaffRoleTheme(m.role);
                  const moduleCount = getModuleCount(m);
                  const branchAssign = branchStore.workerAssignments.find((a) => a.staffId === m.id);
                  const assignedBranch = branchAssign ? branchStore.branches.find((b) => b.id === branchAssign.branchId) : null;
                  return (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedStaffId(m.id)}
                      className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className={clsx('w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0', roleTheme.avatarBg)}>
                            {getInitials(m.name)}
                          </div>
                          <div>
                            <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">{m.name}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.email} · {assignedBranch ? `${assignedBranch.country} · ${assignedBranch.region}` : m.location}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={clsx('px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', roleTheme.softBadge)}>
                          {ROLE_META[m.role]?.label || roleTheme.label}
                        </span>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
                          {m.department} · {assignedBranch ? `${assignedBranch.name}${branchAssign?.isBranchManager ? ' (Mgr)' : ''}` : `${moduleCount} modules`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold whitespace-nowrap">
                        {m.approvalLimitUsd > 0 ? formatMoney(m.approvalLimitUsd, 'USD', true) : 'Read-only'}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <div className={m.mfaEnabled ? 'text-[var(--color-orbi-success)] inline-flex items-center gap-1' : 'text-[var(--color-orbi-warning)] inline-flex items-center gap-1'}>
                          {m.mfaEnabled ? <ShieldCheck className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          {m.mfaEnabled ? 'MFA On' : 'MFA Pending'}
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                          {m.activeSessions} session{m.activeSessions === 1 ? '' : 's'} · {formatRelativeTime(m.lastActiveAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={m.status === 'INVITED' ? 'PENDING' : m.status} /></td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {m.status === 'INVITED' && canManage ? (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyInviteLink(m);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium whitespace-nowrap"
                              >
                                <Copy className="w-3.5 h-3.5" /> Copy Link
                              </button>
                              <button
                                type="button"
                                title="Resend invite & renew 7-day link"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleResendInvite(m);
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-surface-hover)]"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Activate invited operator"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleActivateInvite(m);
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Revoke pending invite"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRevokeInvite(m);
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-red-600 dark:text-red-400 hover:bg-red-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedStaffId(m.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" /> View Profile
                              </button>
                              {canManage && (
                                <button
                                  type="button"
                                  title={m.status === 'SUSPENDED' ? 'Restore operator' : 'Suspend operator'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleSuspend(m);
                                  }}
                                  className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                >
                                  {m.status === 'SUSPENDED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Centered Wide Staff Profile Prompt Page */}
      <StaffProfileModal
        member={selectedMember}
        auditEvents={store.auditEvents}
        canManage={canManage}
        onClose={() => setSelectedStaffId(null)}
        onEditRole={handleEditRole}
        onAssignAccess={handleOpenAssignAccess}
        onToggleMfa={handleToggleMfa}
        onResetPassword={handleResetPassword}
        onRevokeSessions={handleRevokeSessions}
        onToggleSuspend={handleToggleSuspend}
        onMessage={handleMessageOperator}
        onCopyInviteLink={handleCopyInviteLink}
        onResendInvite={handleResendInvite}
        onActivateInvite={handleActivateInvite}
        onRevokeInvite={handleRevokeInvite}
      />

      {/* Dual-mode Add Operator / Invite Operator Modal */}
      <StaffOnboardingModal
        open={onboardingModal.open}
        initialMode={onboardingModal.mode}
        actorRole={actorRole}
        existingMembers={store.staffMembers}
        onClose={() => setOnboardingModal((prev) => ({ ...prev, open: false }))}
        onDirectCreated={handleDirectCreated}
        onInvited={handleInvited}
      />

      {/* Dynamic Per-User Access Assignment Modal */}
      <AccessGrantsModal
        member={accessEditorMember}
        grantorRole={actorRole}
        grantorId={session?.user?.id}
        branches={accessibleBranches}
        departments={accessibleDepartments}
        canAssignHqGlobal={accessScope.isHqFullAccess}
        assignment={
          accessEditorMember
            ? branchStore.workerAssignments.find(
                (w) =>
                  w.staffId === accessEditorMember.id ||
                  w.staffEmail.toLowerCase() === accessEditorMember.email.toLowerCase()
              ) || null
            : null
        }
        onClose={() => setAccessEditorId(null)}
        onSave={handleSaveAccessGrants}
      />
    </div>
  );
}

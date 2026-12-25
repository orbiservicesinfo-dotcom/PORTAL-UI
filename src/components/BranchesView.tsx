import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Edit3,
  Globe2,
  Layers,
  MapPin,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  BranchRecord,
  BranchStatus,
  BranchType,
  CrossBranchServiceType,
  DepartmentRecord,
  DepartmentScope,
  HqOnlyActionType,
  PositionTemplate,
  PromotionRecord,
  Role,
  StaffMember,
} from '../types';
import {
  COUNTRY_REGIONS_PRESET,
  HQ_ACTION_META,
  SERVICE_TYPE_LABELS,
  branchActions,
  getBranchLabel,
  useBranchStore,
} from '../lib/branchStore';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import {
  ROLE_META,
  buildAccessGrantsFromRoleGroup,
  filterAccessibleBranches,
  filterAccessibleDepartments,
} from '../lib/rbac';
import { useActionModal } from './ui/ActionModal';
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
import { BranchInspectorDrawer } from './branches/BranchInspectorDrawer';
import { PromotionModal } from './branches/PromotionModal';
import { PositionBuilderModal } from './branches/PositionBuilderModal';
import { AssignWorkerModal, type AssignWorkerPayload } from './branches/AssignWorkerModal';
import { BranchPerformanceChart } from './branches/BranchPerformanceChart';

type BranchTab =
  | 'branches'
  | 'promotions'
  | 'departments'
  | 'assignments'
  | 'cross-branch'
  | 'escalations';

const BRANCH_TYPE_LABELS: Record<BranchType, string> = {
  HQ: 'Headquarters',
  REGIONAL_HUB: 'Regional Hub',
  BRANCH: 'Retail Branch',
  KIOSK: 'Service Kiosk',
};

const SCOPE_LABELS: Record<DepartmentScope, string> = {
  HQ_GLOBAL: 'HQ Global',
  MULTI_BRANCH: 'Multi-Branch',
  BRANCH_LOCAL: 'Branch Local',
};

export function BranchesView({ initialTab }: { initialTab?: string }) {
  const store = useBranchStore();
  const banking = useBankingStore();
  const { session, accessScope, canAccessBranch, canAccessDepartment } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const validTab = (t?: string): BranchTab =>
    t === 'promotions' ||
    t === 'departments' ||
    t === 'assignments' ||
    t === 'cross-branch' ||
    t === 'escalations'
      ? t
      : 'branches';

  const [tab, setTab] = useState<BranchTab>(() => validTab(initialTab));
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BranchStatus>('ALL');
  const [assignmentMode, setAssignmentMode] = useState<'workers' | 'clients'>('workers');

  // Dedicated modern modals / drawers
  const [inspectedBranchId, setInspectedBranchId] = useState<string | null>(null);
  const [promotionModalOpen, setPromotionModalOpen] = useState(false);
  const [promotionStaffId, setPromotionStaffId] = useState<string | undefined>(undefined);
  const [positionModalOpen, setPositionModalOpen] = useState(false);
  const [editingPosition, setEditingPosition] = useState<PositionTemplate | null>(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignInitialStaffId, setAssignInitialStaffId] = useState<string | undefined>(undefined);
  const [assignInitialBranchId, setAssignInitialBranchId] = useState<string | undefined>(undefined);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const actorId = session?.user?.id || 'STF-00';
  const actorRole = session?.role || 'CUSTOMER_CARE';
  const isHqSuperAdmin = accessScope.canApproveHqEscalations;
  const canAdminBranches = accessScope.canRegisterBranches;
  const canAssignManagers = accessScope.canAssignBranchManagers;
  const canEditGlobalTemplates = accessScope.canManagePositionsAndTemplates;
  const canManagePeople = canEditGlobalTemplates || accessScope.isBranchAdmin;

  const isMyBranchAdmin = (branchId: string) =>
    accessScope.canAdminAllBranches ||
    (accessScope.isBranchAdmin && accessScope.branchAdminBranchIds.includes(branchId));

  // Scope visible branches & departments by the signed-in operator's access level
  const accessibleBranches = useMemo(
    () => filterAccessibleBranches(store.branches, accessScope),
    [store.branches, accessScope]
  );
  const accessibleDepartments = useMemo(
    () => filterAccessibleDepartments(store.departments, accessScope),
    [store.departments, accessScope]
  );
  const effectiveActiveBranchId =
    store.activeBranchId !== 'ALL' && canAccessBranch(store.activeBranchId)
      ? store.activeBranchId
      : accessScope.canSwitchAllBranches
      ? 'ALL'
      : accessScope.homeBranchId || accessibleBranches[0]?.id || 'ALL';

  const activeBranch = useMemo(
    () => accessibleBranches.find((b) => b.id === effectiveActiveBranchId) || null,
    [accessibleBranches, effectiveActiveBranchId]
  );
  const inspectedBranch = useMemo(
    () => accessibleBranches.find((b) => b.id === inspectedBranchId) || null,
    [accessibleBranches, inspectedBranchId]
  );

  // Derived filters (scoped to operator's accessible branches & departments)
  const countries = useMemo(
    () => Array.from(new Set(accessibleBranches.map((b) => b.country))).sort(),
    [accessibleBranches]
  );
  const regions = useMemo(() => {
    const base =
      countryFilter === 'ALL'
        ? accessibleBranches
        : accessibleBranches.filter((b) => b.country === countryFilter);
    return Array.from(new Set(base.map((b) => b.region))).sort();
  }, [accessibleBranches, countryFilter]);

  const filteredBranches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accessibleBranches.filter((b) => {
      if (effectiveActiveBranchId !== 'ALL' && b.id !== effectiveActiveBranchId) return false;
      if (countryFilter !== 'ALL' && b.country !== countryFilter) return false;
      if (regionFilter !== 'ALL' && b.region !== regionFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (departmentFilter !== 'ALL') {
        const dept = accessibleDepartments.find((d) => d.id === departmentFilter);
        if (dept && dept.scope !== 'HQ_GLOBAL' && !dept.branchIds.includes(b.id)) return false;
      }
      if (!q) return true;
      return (
        b.country.toLowerCase().includes(q) ||
        b.region.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        (b.managerName || '').toLowerCase().includes(q)
      );
    });
  }, [accessibleBranches, accessibleDepartments, effectiveActiveBranchId, countryFilter, regionFilter, statusFilter, departmentFilter, search]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accessibleDepartments.filter((d) => {
      if (departmentFilter !== 'ALL' && d.id !== departmentFilter) return false;
      if (
        effectiveActiveBranchId !== 'ALL' &&
        d.scope !== 'HQ_GLOBAL' &&
        !d.branchIds.includes(effectiveActiveBranchId)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        (d.headName || '').toLowerCase().includes(q)
      );
    });
  }, [accessibleDepartments, departmentFilter, effectiveActiveBranchId, search]);

  const filteredPositions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...store.positions]
      .sort((a, b) => a.level - b.level)
      .filter((p) => {
        if (departmentFilter !== 'ALL' && p.defaultDepartmentId && p.defaultDepartmentId !== departmentFilter) {
          return false;
        }
        if (!accessScope.canSwitchAllBranches && p.defaultDepartmentId && !canAccessDepartment(p.defaultDepartmentId)) {
          return false;
        }
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.roleBundle.some((r) => ROLE_META[r]?.label.toLowerCase().includes(q))
        );
      });
  }, [store.positions, departmentFilter, accessScope.canSwitchAllBranches, canAccessDepartment, search]);

  const scopedPromotions = useMemo(
    () =>
      store.promotions.filter((p) => {
        const branchVisible = canAccessBranch(p.fromBranchId) || canAccessBranch(p.toBranchId);
        if (!branchVisible) return false;
        if (!accessScope.canSwitchAllBranches && p.toDepartmentId && !canAccessDepartment(p.toDepartmentId)) {
          return false;
        }
        return true;
      }),
    [store.promotions, canAccessBranch, canAccessDepartment, accessScope.canSwitchAllBranches]
  );

  const filteredPromotions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedPromotions.filter((p) => {
      if (
        effectiveActiveBranchId !== 'ALL' &&
        p.fromBranchId !== effectiveActiveBranchId &&
        p.toBranchId !== effectiveActiveBranchId
      ) {
        return false;
      }
      if (departmentFilter !== 'ALL' && p.toDepartmentId !== departmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.staffName.toLowerCase().includes(q) ||
        p.fromPositionTitle.toLowerCase().includes(q) ||
        p.toPositionTitle.toLowerCase().includes(q) ||
        p.toBranchLabel.toLowerCase().includes(q)
      );
    });
  }, [scopedPromotions, effectiveActiveBranchId, departmentFilter, search]);

  const scopedWorkers = useMemo(
    () =>
      store.workerAssignments.filter(
        (w) => canAccessBranch(w.branchId) && canAccessDepartment(w.departmentId)
      ),
    [store.workerAssignments, canAccessBranch, canAccessDepartment]
  );

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedWorkers.filter((w) => {
      if (effectiveActiveBranchId !== 'ALL' && w.branchId !== effectiveActiveBranchId) return false;
      if (departmentFilter !== 'ALL' && w.departmentId !== departmentFilter) return false;
      if (!q) return true;
      const br = store.branches.find((b) => b.id === w.branchId);
      const dept = store.departments.find((d) => d.id === w.departmentId);
      return (
        w.staffName.toLowerCase().includes(q) ||
        w.staffEmail.toLowerCase().includes(q) ||
        (w.positionTitle || '').toLowerCase().includes(q) ||
        (br?.name || '').toLowerCase().includes(q) ||
        (br?.country || '').toLowerCase().includes(q) ||
        (br?.region || '').toLowerCase().includes(q) ||
        (dept?.name || '').toLowerCase().includes(q)
      );
    });
  }, [scopedWorkers, effectiveActiveBranchId, departmentFilter, store.branches, store.departments, search]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.clientAttributions.filter((c) => {
      if (!canAccessBranch(c.homeBranchId) && !canAccessBranch(c.lastServicedBranchId)) return false;
      if (
        effectiveActiveBranchId !== 'ALL' &&
        c.homeBranchId !== effectiveActiveBranchId &&
        c.lastServicedBranchId !== effectiveActiveBranchId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.userName.toLowerCase().includes(q) ||
        c.userEmail.toLowerCase().includes(q) ||
        c.homeCountry.toLowerCase().includes(q) ||
        c.homeRegion.toLowerCase().includes(q) ||
        c.homeBranchName.toLowerCase().includes(q)
      );
    });
  }, [store.clientAttributions, canAccessBranch, effectiveActiveBranchId, search]);

  const scopedActivities = useMemo(
    () =>
      store.activities.filter(
        (a) => canAccessBranch(a.homeBranchId) || canAccessBranch(a.servicingBranchId)
      ),
    [store.activities, canAccessBranch]
  );

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedActivities.filter((a) => {
      if (
        effectiveActiveBranchId !== 'ALL' &&
        a.homeBranchId !== effectiveActiveBranchId &&
        a.servicingBranchId !== effectiveActiveBranchId
      ) {
        return false;
      }
      if (departmentFilter !== 'ALL' && a.departmentId !== departmentFilter) return false;
      if (!q) return true;
      return (
        a.clientName.toLowerCase().includes(q) ||
        a.reference.toLowerCase().includes(q) ||
        a.homeCountry.toLowerCase().includes(q) ||
        a.homeRegion.toLowerCase().includes(q) ||
        a.homeBranchName.toLowerCase().includes(q) ||
        a.servicingCountry.toLowerCase().includes(q) ||
        a.servicingRegion.toLowerCase().includes(q) ||
        a.servicingBranchName.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q)
      );
    });
  }, [scopedActivities, effectiveActiveBranchId, departmentFilter, search]);

  const scopedEscalations = useMemo(
    () => store.escalations.filter((e) => canAccessBranch(e.branchId)),
    [store.escalations, canAccessBranch]
  );

  const filteredEscalations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedEscalations.filter((e) => {
      if (effectiveActiveBranchId !== 'ALL' && e.branchId !== effectiveActiveBranchId) return false;
      if (departmentFilter !== 'ALL') {
        const dept = accessibleDepartments.find((d) => d.id === departmentFilter);
        if (dept && e.departmentName.toLowerCase() !== dept.name.toLowerCase()) return false;
      }
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.branchName.toLowerCase().includes(q) ||
        e.country.toLowerCase().includes(q) ||
        e.region.toLowerCase().includes(q) ||
        e.requestedBy.toLowerCase().includes(q)
      );
    });
  }, [scopedEscalations, effectiveActiveBranchId, departmentFilter, accessibleDepartments, search]);

  // Metrics (strictly scoped to accessible branches/departments)
  const pendingEscalations = scopedEscalations.filter((e) => e.status === 'PENDING').length;
  const pendingPromotions = scopedPromotions.filter((p) => p.status === 'PENDING_HQ_APPROVAL').length;
  const totalRegions = new Set(accessibleBranches.map((b) => `${b.country}::${b.region}`)).size;
  const branchAdminCount = accessibleBranches.filter((b) => Boolean(b.managerStaffId)).length;
  const crossBorderCount = scopedActivities.filter((a) => a.isCrossBorder).length;

  const logAudit = (
    action: string,
    targetId: string,
    summary: string,
    risk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'MEDIUM'
  ) => {
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action,
      actorId,
      actorRole,
      targetId,
      status: 'SUCCESS',
      riskSensitivity: risk,
      summary,
    });
  };

  // Sync promotion role bundle + approval limit into StaffManagement store
  const syncStaffWithPromotion = (promo: PromotionRecord) => {
    const grants = promo.applyRoleBundle
      ? buildAccessGrantsFromRoleGroup(promo.toRoleBundle, promo.toPrimaryRole, {
          updatedBy: actor,
        })
      : undefined;
    bankingActions.updateStaffMember(
      promo.staffId,
      {
        role: promo.toPrimaryRole,
        approvalLimitUsd: promo.toApprovalLimitUsd,
        ...(grants ? { accessGrants: grants } : {}),
      },
      `${promo.changeType}: ${promo.fromPositionTitle} → ${promo.toPositionTitle} (${promo.toBranchLabel})`,
      actor,
      actorRole
    );
    const destBranch = store.branches.find((b) => b.id === promo.toBranchId);
    bankingActions.updateStaffProfile(
      { id: promo.staffId },
      {
        department: promo.toDepartmentName,
        location: destBranch ? `${destBranch.region}, ${destBranch.countryCode}` : undefined,
        jobTitle: promo.toPositionTitle,
      },
      actor,
      actorRole,
      'STAFF_PROMOTED'
    );
  };

  // ---------- Handlers ----------

  const handleRegisterBranch = async () => {
    if (!canAdminBranches) {
      toast('Only Platform Admin or HQ Super Admin can register branches. Submitting HQ escalation.', 'warning');
      await handleRequestEscalation('REGISTER_BRANCH');
      return;
    }

    const countryOptions = COUNTRY_REGIONS_PRESET.map((c) => ({
      value: c.country,
      label: `${c.country} (${c.countryCode})`,
    }));
    const values = await openForm({
      title: 'Register New Branch',
      description: 'Country, Region, and Branch Name are mandatory for every ORBI branch.',
      confirmLabel: 'Register Branch',
      fields: [
        {
          name: 'country',
          label: 'Country',
          type: 'select',
          required: true,
          defaultValue: 'Tanzania',
          options: [...countryOptions, { value: 'OTHER', label: 'Other Country (enter below)' }],
        },
        { name: 'customCountry', label: 'Custom Country (only if Other)', type: 'text', placeholder: 'e.g., Burundi' },
        { name: 'region', label: 'Region / Province / County', type: 'text', required: true, placeholder: 'e.g., Dodoma Region, Kigali City, Mombasa County' },
        { name: 'name', label: 'Branch Name', type: 'text', required: true, placeholder: 'e.g., Dodoma — Capital Plaza Branch' },
        { name: 'code', label: 'Branch Code (optional)', type: 'text', placeholder: 'Auto-generated if blank' },
        {
          name: 'type',
          label: 'Classification',
          type: 'select',
          required: true,
          defaultValue: 'BRANCH',
          options: [
            { value: 'BRANCH', label: 'Retail Branch' },
            { value: 'REGIONAL_HUB', label: 'Regional Hub' },
            { value: 'KIOSK', label: 'Service Kiosk' },
            { value: 'HQ', label: 'Headquarters (HQ)' },
          ],
        },
        { name: 'address', label: 'Street Address', type: 'text', required: true, placeholder: 'Plot / Avenue / District' },
        { name: 'phone', label: 'Branch Phone', type: 'text', placeholder: '+255 ...' },
        { name: 'dailyCashLimitUsd', label: 'Daily Cash Limit (USD)', type: 'number', defaultValue: '100000', required: true },
        { name: 'crossBranchServiceLimitUsd', label: 'Cross-Branch Servicing Cap (USD)', type: 'number', defaultValue: '25000', required: true },
        { name: 'hqApprovalAboveUsd', label: 'Require HQ Approval Above (USD)', type: 'number', defaultValue: '10000', required: true },
        {
          name: 'managerStaffId',
          label: 'Initial Branch Manager (grants Branch Admin)',
          type: 'select',
          defaultValue: '',
          options: [
            { value: '', label: '— Assign later —' },
            ...banking.staffMembers.map((m) => ({
              value: m.id,
              label: `${m.name} (${ROLE_META[m.role].shortLabel})`,
            })),
          ],
        },
      ],
    });
    if (!values) return;

    const country =
      values.country === 'OTHER'
        ? String(values.customCountry || '').trim()
        : String(values.country || '').trim();
    if (!country) {
      toast('Country is required to register a branch.', 'warning');
      return;
    }
    const preset = COUNTRY_REGIONS_PRESET.find((c) => c.country.toLowerCase() === country.toLowerCase());
    const mgr = banking.staffMembers.find((s) => s.id === values.managerStaffId);
    const created = branchActions.registerBranch({
      country,
      countryCode: preset?.countryCode,
      region: String(values.region || '').trim(),
      name: String(values.name || '').trim(),
      code: String(values.code || '').trim() || undefined,
      type: (values.type as BranchType) || 'BRANCH',
      currency: preset?.currency || 'USD',
      timezone: preset?.timezone || 'UTC',
      address: String(values.address || ''),
      phone: String(values.phone || ''),
      dailyCashLimitUsd: Number(values.dailyCashLimitUsd) || 100000,
      crossBranchServiceLimitUsd: Number(values.crossBranchServiceLimitUsd) || 25000,
      hqApprovalAboveUsd: Number(values.hqApprovalAboveUsd) || 10000,
      managerStaffId: mgr?.id,
      managerName: mgr?.name,
      managerEmail: mgr?.email,
      actor,
      actorRole,
    });
    if (mgr) {
      branchActions.grantBranchAdminScope({
        branchId: created.id,
        staffId: mgr.id,
        scope: mgr.role === 'SUPER_ADMIN' ? 'HQ_SUPER_ADMIN' : 'BRANCH_ADMIN',
        actor,
      });
    }
    logAudit('BRANCH_REGISTERED', created.id, `Registered ${created.country} · ${created.region} · ${created.name} (${created.code})`, 'HIGH');
    toast(`Registered ${created.country} · ${created.region} · ${created.name}`, 'success');
    setInspectedBranchId(created.id);
  };

  const handleAssignOrRegisterManager = async (branch: BranchRecord) => {
    if (!canAdminBranches) {
      toast('Appointing a Branch Manager requires Admin or HQ Super Admin approval.', 'warning');
      await handleRequestEscalation('ASSIGN_BRANCH_MANAGER', branch.id);
      return;
    }
    const values = await openForm({
      title: `Register / Assign Branch Manager — ${branch.name}`,
      description: `${branch.country} · ${branch.region} · Appointed manager automatically receives Branch Admin scope on this branch.`,
      confirmLabel: 'Appoint Branch Manager',
      fields: [
        {
          name: 'mode',
          label: 'Manager Source',
          type: 'select',
          required: true,
          defaultValue: 'EXISTING',
          options: [
            { value: 'EXISTING', label: 'Select existing staff member' },
            { value: 'NEW', label: 'Register new Branch Manager profile' },
          ],
        },
        {
          name: 'existingStaffId',
          label: 'Existing Staff',
          type: 'select',
          defaultValue: branch.managerStaffId || banking.staffMembers[0]?.id || '',
          options: banking.staffMembers.map((m) => ({
            value: m.id,
            label: `${m.name} — ${ROLE_META[m.role].label}`,
          })),
        },
        { name: 'newName', label: 'New Manager Full Name', type: 'text', placeholder: 'e.g., Neema Mwakasege' },
        { name: 'newEmail', label: 'New Manager Work Email', type: 'text', placeholder: 'neema@orbifinancial.com' },
        { name: 'newPhone', label: 'New Manager Phone', type: 'text', placeholder: '+255 754 ...' },
        {
          name: 'departmentId',
          label: 'Department',
          type: 'select',
          defaultValue: 'DEP-OPS',
          options: store.departments.map((d) => ({ value: d.id, label: `${d.code} — ${d.name}` })),
        },
      ],
    });
    if (!values) return;

    const dept = store.departments.find((d) => d.id === values.departmentId);
    if (values.mode === 'NEW') {
      const name = String(values.newName || '').trim();
      const email = String(values.newEmail || '').trim();
      if (!name || !email) {
        toast('Full name and work email are required to register a new Branch Manager.', 'warning');
        return;
      }
      const createdStaff = bankingActions.createStaffMemberDirect(
        {
          name,
          email,
          phone: String(values.newPhone || ''),
          role: 'ADMIN',
          department: dept?.name || 'Branch & Retail Operations',
          location: `${branch.region}, ${branch.countryCode}`,
          approvalLimitUsd: branch.policy.maxSingleOverrideUsd,
          mustChangePassword: true,
        },
        actor,
        actorRole
      );
      branchActions.assignBranchManager({
        branchId: branch.id,
        staffId: createdStaff.id,
        staffName: createdStaff.name,
        staffEmail: createdStaff.email,
        staffRole: createdStaff.role,
        departmentId: dept?.id || 'DEP-OPS',
        actor,
      });
      logAudit('BRANCH_MANAGER_REGISTERED', branch.id, `Registered ${createdStaff.name} as Branch Manager (Branch Admin) for ${branch.name}`, 'HIGH');
      toast(`Registered & appointed ${createdStaff.name} as Branch Manager (Branch Admin).`, 'success');
      return;
    }

    const existing = banking.staffMembers.find((s) => s.id === values.existingStaffId);
    if (!existing) return;
    branchActions.assignBranchManager({
      branchId: branch.id,
      staffId: existing.id,
      staffName: existing.name,
      staffEmail: existing.email,
      staffRole: existing.role,
      departmentId: dept?.id || 'DEP-OPS',
      actor,
    });
    bankingActions.updateStaffProfile(
      { id: existing.id },
      { location: `${branch.region}, ${branch.countryCode}`, department: dept?.name || existing.department, jobTitle: 'Branch Manager (Branch Admin)' },
      actor,
      actorRole
    );
    logAudit('BRANCH_MANAGER_ASSIGNED', branch.id, `Appointed ${existing.name} as Branch Manager (Branch Admin) for ${branch.name}`, 'HIGH');
    toast(`Appointed ${existing.name} as Branch Manager (Branch Admin).`, 'success');
  };

  const handleUpdateBranchStatus = async (branch: BranchRecord, nextStatus: BranchStatus) => {
    if (!canAdminBranches) {
      toast('Changing branch operational status requires Admin or HQ Super Admin.', 'warning');
      await handleRequestEscalation('SUSPEND_BRANCH', branch.id);
      return;
    }
    const { confirmed, reason } = await confirm({
      title: `Set ${branch.name} to ${nextStatus}?`,
      description: `${branch.country} · ${branch.region} · Operational status changes are recorded immutably in the audit trail.`,
      tone: nextStatus === 'SUSPENDED' ? 'danger' : nextStatus === 'RESTRICTED' ? 'warning' : 'primary',
      requireReason: true,
      confirmLabel: `Set ${nextStatus}`,
    });
    if (!confirmed) return;
    branchActions.updateBranchStatus({ id: branch.id, status: nextStatus, reason });
    logAudit('BRANCH_STATUS_CHANGED', branch.id, `Set ${branch.name} to ${nextStatus}: ${reason}`, 'CRITICAL');
    toast(`${branch.name} set to ${nextStatus.toLowerCase()}.`, 'success');
  };

  const handleToggleVaultFreeze = async (branch: BranchRecord, frozen: boolean) => {
    if (!isMyBranchAdmin(branch.id)) {
      toast('Vault freeze controls require Branch Admin, Platform Admin, or HQ Super Admin.', 'warning');
      return;
    }
    const { confirmed, reason } = await confirm({
      title: frozen ? `Freeze Vault — ${branch.name}?` : `Unfreeze Vault — ${branch.name}?`,
      description: frozen
        ? 'Halts local cash disbursements at this branch pending reconciliation or release.'
        : 'Restores normal local cash vault disbursement capability.',
      tone: frozen ? 'danger' : 'primary',
      requireReason: true,
      confirmLabel: frozen ? 'Freeze Vault' : 'Unfreeze Vault',
    });
    if (!confirmed) return;
    branchActions.toggleBranchVaultFreeze({ branchId: branch.id, frozen, reason });
    logAudit(frozen ? 'BRANCH_VAULT_FROZEN' : 'BRANCH_VAULT_UNFROZEN', branch.id, `${branch.name}: ${reason}`, 'CRITICAL');
    toast(`Vault ${frozen ? 'frozen' : 'unfrozen'} for ${branch.name}.`, 'success');
  };

  const handleArchiveBranch = async (branch: BranchRecord) => {
    if (!canAdminBranches) return;
    if (store.branches.length <= 1) {
      toast('Cannot archive the last remaining branch.', 'warning');
      return;
    }
    const { confirmed, reason } = await confirm({
      title: `Archive ${branch.name}?`,
      description: `${branch.country} · ${branch.region} · Assigned workers will be reassigned automatically to another active branch.`,
      tone: 'danger',
      requireReason: true,
      confirmLabel: 'Archive Branch',
    });
    if (!confirmed) return;
    branchActions.deleteBranch({ id: branch.id, reason });
    setInspectedBranchId(null);
    logAudit('BRANCH_ARCHIVED', branch.id, `Archived branch ${branch.country} · ${branch.region} · ${branch.name}: ${reason}`, 'CRITICAL');
    toast(`Archived ${branch.name}.`, 'success');
  };

  const handleCreateOrEditDepartment = async (existing?: DepartmentRecord) => {
    if (!canEditGlobalTemplates) {
      toast('Only HQ Global Admin, HR, or Super Admin can create or edit departments.', 'warning');
      return;
    }
    if (existing && existing.scope === 'HQ_GLOBAL' && !accessScope.isHqFullAccess) {
      toast('HQ Global departments can only be modified by HQ operators.', 'warning');
      return;
    }
    const scopeOptions = accessScope.isHqFullAccess
      ? [
          { value: 'HQ_GLOBAL', label: 'HQ Global (All Branches)' },
          { value: 'MULTI_BRANCH', label: 'Multi-Branch' },
          { value: 'BRANCH_LOCAL', label: 'Branch Local' },
        ]
      : [
          { value: 'MULTI_BRANCH', label: 'Multi-Branch' },
          { value: 'BRANCH_LOCAL', label: 'Branch Local' },
        ];

    const values = await openForm({
      title: existing ? `Edit Department — ${existing.name}` : 'Create Department',
      description: 'Group workers across HQ Global, Multi-Branch, or Branch Local scopes.',
      confirmLabel: existing ? 'Save Department' : 'Create Department',
      fields: [
        ...(!existing
          ? [{ name: 'code', label: 'Department Code', type: 'text' as const, required: true, placeholder: 'e.g., AML, LOAN' }]
          : []),
        { name: 'name', label: 'Department Name', type: 'text', required: true, defaultValue: existing?.name || '' },
        { name: 'description', label: 'Description', type: 'textarea', required: true, defaultValue: existing?.description || '' },
        {
          name: 'scope',
          label: 'Operating Scope',
          type: 'select',
          defaultValue: existing?.scope || (accessScope.isHqFullAccess ? 'MULTI_BRANCH' : 'BRANCH_LOCAL'),
          options: scopeOptions,
        },
        {
          name: 'defaultRole',
          label: 'Default RBAC Role',
          type: 'select',
          defaultValue: existing?.defaultRole || 'CUSTOMER_CARE',
          options: (Object.keys(ROLE_META) as Role[]).map((r) => ({ value: r, label: ROLE_META[r].label })),
        },
        {
          name: 'headStaffId',
          label: 'Department Head',
          type: 'select',
          defaultValue: existing?.headStaffId || banking.staffMembers[0]?.id || '',
          options: banking.staffMembers.map((m) => ({ value: m.id, label: `${m.name} (${ROLE_META[m.role].shortLabel})` })),
        },
        {
          name: 'requiresHqApproval',
          label: 'Sensitive Escalation Policy',
          type: 'select',
          defaultValue: existing?.requiresHqApproval === false ? 'NO' : 'YES',
          options: accessScope.canAdminAllBranches
            ? [
                { value: 'YES', label: 'Escalate to HQ Super Admin' },
                { value: 'NO', label: 'Local autonomy within branch caps' },
              ]
            : [{ value: 'YES', label: 'Escalate to HQ Super Admin' }],
        },
      ],
    });
    if (!values) return;
    const head = banking.staffMembers.find((s) => s.id === values.headStaffId);
    const resolvedScope: DepartmentScope =
      !accessScope.isHqFullAccess && values.scope === 'HQ_GLOBAL'
        ? 'BRANCH_LOCAL'
        : (values.scope as DepartmentScope);
    const resolvedRequiresHq = accessScope.canAdminAllBranches ? values.requiresHqApproval === 'YES' : true;
    if (existing) {
      branchActions.updateDepartment({
        id: existing.id,
        name: String(values.name),
        description: String(values.description),
        scope: resolvedScope,
        headStaffId: head?.id,
        headName: head?.name,
        branchIds: resolvedScope === 'HQ_GLOBAL' ? [] : existing.branchIds,
        requiresHqApproval: resolvedRequiresHq,
        defaultRole: values.defaultRole as Role,
        status: existing.status,
      });
      logAudit('DEPARTMENT_UPDATED', existing.id, `Updated department ${values.name}`, 'MEDIUM');
      toast(`Updated ${values.name}`, 'success');
    } else {
      const created = branchActions.createDepartment({
        code: String(values.code),
        name: String(values.name),
        description: String(values.description),
        scope: resolvedScope,
        headStaffId: head?.id,
        headName: head?.name,
        branchIds:
          resolvedScope === 'HQ_GLOBAL'
            ? []
            : effectiveActiveBranchId !== 'ALL'
            ? [effectiveActiveBranchId]
            : accessibleBranches.slice(0, 3).map((b) => b.id),
        requiresHqApproval: resolvedRequiresHq,
        defaultRole: values.defaultRole as Role,
      });
      logAudit('DEPARTMENT_CREATED', created.id, `Created department ${created.code} — ${created.name}`, 'MEDIUM');
      toast(`Created ${created.name}`, 'success');
    }
  };

  const handleAssignWorker = (defaultStaffId?: string, defaultBranchId?: string) => {
    setAssignInitialStaffId(defaultStaffId);
    setAssignInitialBranchId(defaultBranchId);
    setAssignModalOpen(true);
  };

  const handleAssignWorkerSubmit = (payload: AssignWorkerPayload): string | void => {
    const branch = store.branches.find((b) => b.id === payload.branchId);
    const dept = store.departments.find((d) => d.id === payload.departmentId);
    if (!branch || !dept) return 'Selected branch or department no longer exists.';
    if (!accessScope.canAdminAllBranches && !isMyBranchAdmin(branch.id) && !accessScope.canManagePositionsAndTemplates) {
      return 'You can only assign workers within branches you administer. Escalate cross-branch moves to HQ.';
    }
    const allowBranchManagerGrant = canAssignManagers && payload.isBranchManager;
    const selectedPosition = payload.positionId
      ? store.positions.find((p) => p.id === payload.positionId)
      : undefined;
    if (selectedPosition && !accessScope.isHqFullAccess && (selectedPosition.scope === 'HQ_GLOBAL' || selectedPosition.primaryRole === 'SUPER_ADMIN')) {
      return 'Only HQ operators can assign HQ Global positions.';
    }

    if (payload.mode === 'NEW') {
      const email = String(payload.newEmail || '').trim().toLowerCase();
      const duplicate = banking.staffMembers.find((s) => s.email.toLowerCase() === email);
      if (duplicate) {
        return `A staff profile already exists for ${email}. Switch to Existing Staff Member to assign them.`;
      }
      const primaryRole: Role = selectedPosition?.primaryRole || payload.newRole || 'CUSTOMER_CARE';
      const roleBundle: Role[] = selectedPosition?.roleBundle || [primaryRole];
      const approvalLimitUsd = selectedPosition?.approvalLimitUsd ?? 2500;
      const createdStaff = bankingActions.createStaffMemberDirect(
        {
          name: String(payload.newName || '').trim(),
          email: String(payload.newEmail || '').trim(),
          phone: String(payload.newPhone || ''),
          role: primaryRole,
          department: dept.name,
          location: `${branch.region}, ${branch.countryCode}`,
          approvalLimitUsd,
          mustChangePassword: true,
        },
        actor,
        actorRole
      );
      if (selectedPosition) {
        const grants = buildAccessGrantsFromRoleGroup(roleBundle, primaryRole, {
          updatedBy: actor,
        });
        bankingActions.updateStaffMember(
          createdStaff.id,
          { role: primaryRole, approvalLimitUsd, accessGrants: grants },
          `Assigned to ${branch.name} (${dept.name}) as ${selectedPosition.title}`,
          actor,
          actorRole
        );
        bankingActions.updateStaffProfile(
          { id: createdStaff.id },
          { jobTitle: selectedPosition.title, department: dept.name, location: `${branch.region}, ${branch.countryCode}` },
          actor,
          actorRole
        );
      }
      branchActions.assignWorkerToBranch({
        staffId: createdStaff.id,
        staffName: createdStaff.name,
        staffEmail: createdStaff.email,
        staffRole: createdStaff.role,
        branchId: branch.id,
        departmentId: dept.id,
        positionId: selectedPosition?.id,
        positionTitle: selectedPosition?.title,
        positionLevel: selectedPosition?.level,
        roleBundle,
        isBranchManager: allowBranchManagerGrant,
        canServiceCrossBranch: payload.canServiceCrossBranch,
        actor,
      });
      logAudit(
        'WORKER_REGISTERED_AND_ASSIGNED',
        createdStaff.id,
        `Registered ${createdStaff.name} → ${branch.country} · ${branch.region} · ${branch.name} (${dept.name})`,
        payload.isBranchManager ? 'HIGH' : 'MEDIUM'
      );
      toast(`Registered & assigned ${createdStaff.name} → ${branch.name} (${dept.code})`, 'success');
      return;
    }

    const staff = banking.staffMembers.find((s) => s.id === payload.existingStaffId);
    if (!staff) return 'Selected staff member was not found.';
    const roleBundle: Role[] = selectedPosition?.roleBundle || [staff.role];
    branchActions.assignWorkerToBranch({
      staffId: staff.id,
      staffName: staff.name,
      staffEmail: staff.email,
      staffRole: selectedPosition?.primaryRole || staff.role,
      branchId: branch.id,
      departmentId: dept.id,
      positionId: selectedPosition?.id,
      positionTitle: selectedPosition?.title,
      positionLevel: selectedPosition?.level,
      roleBundle,
      isBranchManager: allowBranchManagerGrant,
      canServiceCrossBranch: payload.canServiceCrossBranch,
      actor,
    });
    if (selectedPosition) {
      const grants = buildAccessGrantsFromRoleGroup(roleBundle, selectedPosition.primaryRole, {
        updatedBy: actor,
      });
      bankingActions.updateStaffMember(
        staff.id,
        {
          role: selectedPosition.primaryRole,
          approvalLimitUsd: selectedPosition.approvalLimitUsd,
          accessGrants: grants,
        },
        `Assigned to ${branch.name} (${dept.name}) as ${selectedPosition.title}`,
        actor,
        actorRole
      );
    }
    bankingActions.updateStaffProfile(
      { id: staff.id },
      {
        location: `${branch.region}, ${branch.countryCode}`,
        department: dept.name,
        ...(selectedPosition ? { jobTitle: selectedPosition.title } : {}),
      },
      actor,
      actorRole
    );
    logAudit(
      'WORKER_BRANCH_ASSIGNED',
      staff.id,
      `Assigned ${staff.name} → ${branch.country} · ${branch.region} · ${branch.name} (${dept.name})`,
      payload.isBranchManager ? 'HIGH' : 'LOW'
    );
    toast(`Assigned ${staff.name} → ${branch.name} (${dept.code})`, 'success');
  };

  const handlePromotionSubmit = (payload: {
    staff: StaffMember;
    targetPositionId: string;
    targetBranchId: string;
    targetDepartmentId: string;
    applyRoleBundle: boolean;
    effectiveDate: string;
    reason: string;
  }) => {
    const record = branchActions.promoteStaff({
      staffId: payload.staff.id,
      staffName: payload.staff.name,
      staffEmail: payload.staff.email,
      currentRole: payload.staff.role,
      currentApprovalLimitUsd: payload.staff.approvalLimitUsd,
      targetPositionId: payload.targetPositionId,
      targetBranchId: payload.targetBranchId,
      targetDepartmentId: payload.targetDepartmentId,
      applyRoleBundle: payload.applyRoleBundle,
      effectiveDate: payload.effectiveDate,
      reason: payload.reason,
      requestedBy: actor,
      requestedByRole: actorRole,
    });
    if (!record) return;

    if (record.status === 'APPLIED') {
      syncStaffWithPromotion(record);
      logAudit(
        'STAFF_PROMOTION_APPLIED',
        record.staffId,
        `${record.changeType}: ${record.staffName} moved from ${record.fromPositionTitle} to ${record.toPositionTitle} (roles: ${record.toRoleBundle.join(', ')})`,
        'HIGH'
      );
      toast(`${record.staffName} promoted to ${record.toPositionTitle}.`, 'success');
    } else {
      logAudit(
        'STAFF_PROMOTION_REQUESTED_HQ',
        record.id,
        `Submitted promotion for ${record.staffName} to ${record.toPositionTitle} for HQ Super Admin approval.`,
        'HIGH'
      );
      toast(`Submitted promotion ${record.id} for HQ Super Admin approval.`, 'warning');
    }
    setTab('promotions');
  };

  const handleResolvePromotion = async (promo: PromotionRecord, decision: 'APPLIED' | 'REJECTED') => {
    if (!isHqSuperAdmin) {
      toast('Only HQ Super Admin can approve or reject HQ-gated promotions.', 'warning');
      return;
    }
    const values = await openForm({
      title: `${decision === 'APPLIED' ? 'Approve' : 'Reject'} Promotion — ${promo.staffName}`,
      description: `${promo.fromPositionTitle} → ${promo.toPositionTitle} (${promo.toRoleBundle.map((r) => ROLE_META[r]?.shortLabel).join(', ')})`,
      confirmLabel: decision === 'APPLIED' ? 'Approve & Apply Roles' : 'Reject Promotion',
      fields: [
        { name: 'decisionNote', label: 'HQ Audit Rationale', type: 'textarea', required: true, placeholder: 'Document reason for approval or rejection...' },
      ],
    });
    if (!values) return;
    const updated = branchActions.resolvePromotion({
      id: promo.id,
      decision,
      decisionNote: String(values.decisionNote),
      decidedBy: actor,
    });
    if (updated && decision === 'APPLIED') {
      syncStaffWithPromotion(updated);
    }
    logAudit(
      decision === 'APPLIED' ? 'STAFF_PROMOTION_APPROVED' : 'STAFF_PROMOTION_REJECTED',
      promo.id,
      `HQ ${decision.toLowerCase()} promotion ${promo.id} for ${promo.staffName}: ${values.decisionNote}`,
      'CRITICAL'
    );
    toast(`Promotion ${promo.id} ${decision === 'APPLIED' ? 'approved & applied' : 'rejected'}.`, 'success');
  };

  const handleLogCrossBranchService = async (preset?: { clientUserId?: string; servicingBranchId?: string }) => {
    const defaultClient =
      store.clientAttributions.find((c) => c.userId === preset?.clientUserId) ||
      store.clientAttributions[0];
    const defaultServicing =
      store.branches.find((b) => b.id === preset?.servicingBranchId) ||
      (store.activeBranchId !== 'ALL' ? store.branches.find((b) => b.id === store.activeBranchId) : undefined) ||
      store.branches.find((b) => b.id === 'BR-KGL-01') ||
      store.branches[0];

    const values = await openForm({
      title: 'Cross-Branch Client Service Desk',
      description: 'Service any ORBI client from any branch or country. Dual attribution is recorded automatically.',
      confirmLabel: 'Record Service',
      fields: [
        {
          name: 'clientUserId',
          label: 'ORBI Client (with Home Branch)',
          type: 'select',
          required: true,
          defaultValue: defaultClient?.userId || '',
          options: store.clientAttributions.map((c) => ({
            value: c.userId,
            label: `${c.userName} (Home: ${c.homeCountry} · ${c.homeRegion})`,
          })),
        },
        {
          name: 'servicingBranchId',
          label: 'Servicing Branch (Country · Region · Name)',
          type: 'select',
          required: true,
          defaultValue: defaultServicing?.id || '',
          options: store.branches.map((b) => ({
            value: b.id,
            label: `${getBranchLabel(b)} (${b.currency})`,
          })),
        },
        {
          name: 'departmentId',
          label: 'Department',
          type: 'select',
          defaultValue: 'DEP-CARE',
          options: store.departments.map((d) => ({ value: d.id, label: `${d.code} — ${d.name}` })),
        },
        {
          name: 'serviceType',
          label: 'Service Type',
          type: 'select',
          defaultValue: 'CASH_WITHDRAWAL',
          options: (Object.keys(SERVICE_TYPE_LABELS) as CrossBranchServiceType[]).map((k) => ({
            value: k,
            label: SERVICE_TYPE_LABELS[k],
          })),
        },
        { name: 'usdEquivalent', label: 'Amount (USD Equivalent)', type: 'number', required: true, defaultValue: '2500' },
        { name: 'note', label: 'Verification Note', type: 'textarea', required: true, placeholder: 'ID & OTP verified at branch desk' },
      ],
    });
    if (!values) return;
    const client = store.clientAttributions.find((c) => c.userId === values.clientUserId);
    const svcBranch = store.branches.find((b) => b.id === values.servicingBranchId);
    if (!client || !svcBranch) return;
    const usdEq = Number(values.usdEquivalent) || 0;
    const { activity, escalation } = branchActions.logCrossBranchService({
      clientUserId: client.userId,
      clientName: client.userName,
      clientEmail: client.userEmail,
      homeBranchId: client.homeBranchId,
      servicingBranchId: svcBranch.id,
      departmentId: String(values.departmentId),
      serviceType: values.serviceType as CrossBranchServiceType,
      amount: usdEq,
      currency: svcBranch.currency,
      usdEquivalent: usdEq,
      note: String(values.note || ''),
      actorId,
      actorName: actor,
      actorRole,
    });
    logAudit(
      escalation ? 'CROSS_BRANCH_ESCALATED_HQ' : 'CROSS_BRANCH_SERVICE_COMPLETED',
      activity.id,
      `${activity.clientName} serviced at ${svcBranch.country} · ${svcBranch.region} · ${svcBranch.name} ($${usdEq.toLocaleString()})`,
      escalation ? 'HIGH' : 'LOW'
    );
    toast(
      escalation
        ? `Escalated to HQ Super Admin (${escalation.id}) — above branch cap.`
        : `Completed at ${svcBranch.country} · ${svcBranch.region} · ${svcBranch.name}`,
      escalation ? 'warning' : 'success'
    );
  };

  const handleRequestEscalation = async (defaultType?: HqOnlyActionType, defaultBranchId?: string) => {
    const values = await openForm({
      title: 'Submit HQ Super Admin Escalation',
      description: 'Route privileged actions outside branch limits to HQ Super Admin.',
      confirmLabel: 'Submit to HQ',
      fields: [
        {
          name: 'actionType',
          label: 'HQ-Controlled Action',
          type: 'select',
          defaultValue: defaultType || 'LIMIT_OVERRIDE',
          options: (Object.keys(HQ_ACTION_META) as HqOnlyActionType[]).map((k) => ({
            value: k,
            label: HQ_ACTION_META[k].label,
          })),
        },
        {
          name: 'branchId',
          label: 'Requesting Branch',
          type: 'select',
          defaultValue: defaultBranchId || (store.activeBranchId !== 'ALL' ? store.activeBranchId : store.branches[0]?.id || ''),
          options: store.branches.map((b) => ({ value: b.id, label: getBranchLabel(b) })),
        },
        { name: 'departmentName', label: 'Department', type: 'text', defaultValue: 'Branch & Retail Operations', required: true },
        { name: 'title', label: 'Request Title', type: 'text', required: true },
        { name: 'amountUsd', label: 'Amount (USD, optional)', type: 'number' },
        { name: 'description', label: 'Justification', type: 'textarea', required: true },
      ],
    });
    if (!values) return;
    const req = branchActions.requestHqEscalation({
      actionType: values.actionType as HqOnlyActionType,
      branchId: String(values.branchId),
      departmentName: String(values.departmentName),
      title: String(values.title),
      description: String(values.description),
      amountUsd: Number(values.amountUsd) || undefined,
      requestedBy: actor,
      requestedByRole: actorRole,
    });
    logAudit('HQ_ESCALATION_SUBMITTED', req.id, `${req.title} (${req.country} · ${req.region})`, 'HIGH');
    toast(`Submitted escalation ${req.id}.`, 'success');
  };

  const handleResolveEscalation = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    if (!isHqSuperAdmin) {
      toast('Only HQ Super Admin can resolve HQ escalations.', 'warning');
      return;
    }
    const values = await openForm({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} Escalation — ${id}`,
      description: 'Decision is permanently recorded in the Audit Trail.',
      confirmLabel: decision === 'APPROVED' ? 'Approve' : 'Reject',
      fields: [{ name: 'decisionNote', label: 'HQ Audit Rationale', type: 'textarea', required: true }],
    });
    if (!values) return;
    branchActions.resolveHqEscalation({
      id,
      decision,
      decisionNote: String(values.decisionNote),
      decidedBy: actor,
    });
    logAudit(`HQ_ESCALATION_${decision}`, id, `HQ ${decision.toLowerCase()} ${id}: ${values.decisionNote}`, 'CRITICAL');
    toast(`Escalation ${id} ${decision.toLowerCase()}.`, 'success');
  };

  const openPromoteFor = (staffId?: string) => {
    setPromotionStaffId(staffId);
    setPromotionModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header: clean title + single focal CTA */}
      <PageHeader
        title="Branches, Roles & Promotions"
        subtitle="Administer branches across every country and region, grant Branch Managers local Branch Admin authority, define position role groups, and promote staff with full audit trails."
        actions={
          <>
            <select
              value={effectiveActiveBranchId}
              disabled={!accessScope.canSwitchAllBranches && accessibleBranches.length <= 1}
              onChange={(e) => branchActions.setActiveBranchScope(e.target.value)}
              aria-label="Active Branch Scope"
              className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 max-w-[260px] truncate disabled:opacity-80"
            >
              {accessScope.canSwitchAllBranches && (
                <option value="ALL">HQ · All Branches ({accessibleBranches.length})</option>
              )}
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.country} · {b.region} · {b.name}
                </option>
              ))}
            </select>
            {canManagePeople && (
              <button
                type="button"
                onClick={() => openPromoteFor()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                Promote Staff
              </button>
            )}
            <button
              type="button"
              onClick={handleRegisterBranch}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {canAdminBranches ? 'Register Branch' : 'Request New Branch'}
            </button>
          </>
        }
      />

      {/* Focused Branch Context Line (flat hairline, no thick left bar) */}
      {activeBranch && (
        <div className="py-3 border-y border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-[var(--color-orbi-text-secondary)]">
            <MapPin className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
            <span className="truncate">
              <strong className="text-[var(--color-orbi-text)] font-semibold">
                {activeBranch.country} · {activeBranch.region} · {activeBranch.name}
              </strong>
              {' · '}Manager: {activeBranch.managerName || 'Unassigned'}
              {activeBranch.managerAdminScope ? ' (Branch Admin)' : ''}
              {' · '}Vault {formatMoney(activeBranch.vaultBalanceUsd, 'USD', true)}
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setInspectedBranchId(activeBranch.id)}
              className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
            >
              Manage Branch
            </button>
            {accessScope.canSwitchAllBranches && (
              <button
                type="button"
                onClick={() => branchActions.setActiveBranchScope('ALL')}
                className="text-xs text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] whitespace-nowrap"
              >
                View All Branches
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricTile
          label="Active Branches"
          value={accessibleBranches.filter((b) => b.status === 'ACTIVE').length}
          meta={`${countries.length} countries · ${totalRegions} regions`}
          tone="accent"
        />
        <MetricTile
          label="Branch Managers"
          value={branchAdminCount}
          meta="Branch Admin scoped"
        />
        <MetricTile
          label="Positions & Role Groups"
          value={store.positions.filter((p) => p.status === 'ACTIVE').length}
          meta={`${scopedPromotions.length} promotion records`}
          onClick={() => setTab('promotions')}
        />
        <MetricTile
          label="Pending Promotions"
          value={pendingPromotions}
          meta={isHqSuperAdmin ? 'Ready for HQ approval' : 'Awaiting Super Admin'}
          tone={pendingPromotions > 0 ? 'warning' : 'default'}
          onClick={() => setTab('promotions')}
        />
        <MetricTile
          label="HQ Escalations"
          value={pendingEscalations}
          meta={`${crossBorderCount} cross-border services`}
          tone={pendingEscalations > 0 ? 'warning' : 'default'}
          onClick={() => setTab('escalations')}
        />
      </div>

      {/* Tabs & Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs<BranchTab>
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'branches', label: 'Branches', count: filteredBranches.length },
            { value: 'promotions', label: 'Promotions & Positions', count: pendingPromotions || filteredPromotions.length },
            { value: 'departments', label: 'Departments', count: filteredDepartments.length },
            { value: 'assignments', label: 'Workers & Clients', count: filteredWorkers.length },
            { value: 'cross-branch', label: 'Cross-Branch Desk', count: filteredActivities.length },
            { value: 'escalations', label: 'HQ Governance', count: pendingEscalations },
          ]}
        />
        <div className="flex items-center gap-2 flex-wrap">
          <TableSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search country, region, branch, staff…"
          />
          {accessibleDepartments.length > 0 && (
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Filter by department"
              className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)] max-w-[200px]"
            >
              <option value="ALL">All Departments ({accessibleDepartments.length})</option>
              {accessibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          )}
          {tab === 'branches' && (
            <>
              <select
                value={countryFilter}
                onChange={(e) => {
                  setCountryFilter(e.target.value);
                  setRegionFilter('ALL');
                }}
                aria-label="Filter by country"
                className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All Countries</option>
                {countries.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                aria-label="Filter by region"
                className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All Regions</option>
                {regions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BranchStatus)}
                aria-label="Filter by status"
                className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="RESTRICTED">Restricted</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </>
          )}
          <ExportButton
            onClick={() =>
              downloadCsv(
                `orbi-branches-${tab}.csv`,
                tab === 'promotions'
                  ? ['ID', 'Staff', 'From Position', 'To Position', 'Role Bundle', 'Target Branch', 'Effective Date', 'Status']
                  : tab === 'departments'
                  ? ['ID', 'Code', 'Name', 'Scope', 'Head', 'Status']
                  : ['ID', 'Code', 'Country', 'Region', 'Branch Name', 'Manager', 'Admin Scope', 'Vault USD', 'Status'],
                tab === 'promotions'
                  ? filteredPromotions.map((p) => [p.id, p.staffName, p.fromPositionTitle, p.toPositionTitle, p.toRoleBundle.join('|'), p.toBranchLabel, p.effectiveDate, p.status])
                  : tab === 'departments'
                  ? filteredDepartments.map((d) => [d.id, d.code, d.name, d.scope, d.headName || '', d.status])
                  : filteredBranches.map((b) => [b.id, b.code, b.country, b.region, b.name, b.managerName || 'Unassigned', b.managerAdminScope || '', b.vaultBalanceUsd, b.status])
              )
            }
          />
        </div>
      </div>

      {/* ── TAB 1: BRANCHES ─────────────────────────────────────────────── */}
      {tab === 'branches' && (
        <div className="space-y-5">
          <BranchPerformanceChart
            branches={filteredBranches}
            activities={scopedActivities}
            defaultMode="performance"
            onSelectBranch={(id) => setInspectedBranchId(id)}
          />
          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Country / Region</th>
                  <th className="py-3 px-4">Branch Name & Code</th>
                  <th className="py-3 px-4">Branch Manager (Admin Role)</th>
                  <th className="py-3 px-4 text-right">Workers / Clients</th>
                  <th className="py-3 px-4 text-right">Daily Vol / Vault</th>
                  <th className="py-3 px-4 text-right">HQ Threshold</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Administration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)]">
                {filteredBranches.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[var(--color-orbi-text-muted)]">
                      No branches match your current filters.
                    </td>
                  </tr>
                ) : (
                  filteredBranches.map((b) => {
                    const workerCount = store.workerAssignments.filter((w) => w.branchId === b.id).length;
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setInspectedBranchId(b.id)}
                        className="hover:bg-[var(--color-orbi-surface-hover)]/45 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-semibold text-[var(--color-orbi-text)]">
                            {b.country}
                            <span className="ml-1.5 font-mono text-[10px] text-[var(--color-orbi-text-muted)] font-normal">
                              {b.countryCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{b.region}</div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-semibold text-[var(--color-orbi-text)]">
                            {b.name}
                            {b.isHq && (
                              <span className="ml-2 text-[11px] font-medium text-[var(--color-orbi-accent)]">
                                HQ
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                            <span className="font-mono">{b.code}</span> · {BRANCH_TYPE_LABELS[b.type]} · {b.currency}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          {b.managerName ? (
                            <>
                              <div className="font-medium text-[var(--color-orbi-text)]">{b.managerName}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                                {b.managerAdminScope === 'HQ_SUPER_ADMIN' ? 'HQ Super Admin' : 'Branch Admin'}
                              </div>
                            </>
                          ) : (
                            <span className="text-[var(--color-orbi-warning)] font-medium">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-right tabular-nums">
                          <div className="text-[var(--color-orbi-text)]">{workerCount} staff</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{b.clientCount.toLocaleString()} clients</div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right tabular-nums">
                          <div className="text-[var(--color-orbi-text)]">{formatMoney(b.dailyVolumeUsd, 'USD', true)}</div>
                          <div className={clsx('text-[11px] mt-0.5', b.vaultFrozen ? 'text-[var(--color-orbi-danger)] font-medium' : 'text-[var(--color-orbi-text-muted)]')}>
                            {b.vaultFrozen ? 'Vault frozen' : `Vault ${formatMoney(b.vaultBalanceUsd, 'USD', true)}`}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right tabular-nums">
                          <div className="text-[var(--color-orbi-text)]">{formatMoney(b.policy.hqApprovalAboveUsd, 'USD', true)}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                            X-Branch {formatMoney(b.policy.crossBranchServiceLimitUsd, 'USD', true)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <StatusText status={b.status} />
                        </td>
                        <td
                          className="py-3.5 px-4 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setInspectedBranchId(b.id)}
                            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            Manage
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* ── TAB 2: PROMOTIONS & POSITIONS (PRE-SET ROLE GROUPS) ─────────── */}
      {tab === 'promotions' && (
        <div className="space-y-8">
          {/* Promotion Ledger */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">
                  Staff Promotions & Transfers
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)]">
                  Promote workers from one position to another. Target position role groups merge automatically into RBAC access.
                </p>
              </div>
              {canManagePeople && (
                <button
                  type="button"
                  onClick={() => openPromoteFor()}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  New Promotion
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4">Position Transition</th>
                      <th className="py-3 px-4">Role Group Applied</th>
                      <th className="py-3 px-4">Destination Branch</th>
                      <th className="py-3 px-4 text-right">Limit Change</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)]">
                    {filteredPromotions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                          No promotions recorded yet. Promote a staff member to move them between position role groups.
                        </td>
                      </tr>
                    ) : (
                      filteredPromotions.map((p) => (
                        <tr key={p.id} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-semibold text-[var(--color-orbi-text)]">{p.staffName}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums mt-0.5">
                              {p.id} · Effective {p.effectiveDate}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[var(--color-orbi-text-muted)]">{p.fromPositionTitle}</span>
                              <ArrowRight className="w-3 h-3 text-[var(--color-orbi-accent)] shrink-0" />
                              <span className="font-semibold text-[var(--color-orbi-text)]">{p.toPositionTitle}</span>
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 tabular-nums">
                              L{p.fromLevel} → L{p.toLevel} · {p.changeType.replace('_', ' ')}
                              {p.grantsBranchAdmin && ' · Grants Branch Admin'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                            {p.toRoleBundle.map((r) => ROLE_META[r]?.shortLabel || r).join(', ')}
                          </td>
                          <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                            <div className="max-w-[240px] truncate">{p.toBranchLabel}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{p.toDepartmentName}</div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-right tabular-nums">
                            <div className="text-[var(--color-orbi-text)]">{formatMoney(p.toApprovalLimitUsd, 'USD', true)}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">from {formatMoney(p.fromApprovalLimitUsd, 'USD', true)}</div>
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <StatusText status={p.status === 'APPLIED' ? 'COMPLETED' : p.status} />
                          </td>
                          <td className="py-3.5 px-4 align-top text-right">
                            {p.status === 'PENDING_HQ_APPROVAL' && isHqSuperAdmin ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleResolvePromotion(p, 'APPLIED')}
                                  className="text-xs font-semibold text-[var(--color-orbi-success)] hover:underline whitespace-nowrap"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResolvePromotion(p, 'REJECTED')}
                                  className="text-xs font-medium text-[var(--color-orbi-danger)] hover:underline whitespace-nowrap"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                {p.decidedBy || 'Awaiting HQ'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Positions & Role Group Templates */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">
                  Positions & Pre-Set Role Groups
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)]">
                  Each position defines seniority grade, bundled RBAC roles, approval limit, and whether holders act as Branch Admin on their branch.
                </p>
              </div>
              {canEditGlobalTemplates && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPosition(null);
                    setPositionModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Position
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-4">Grade & Position</th>
                      <th className="py-3 px-4">Pre-Set Role Group</th>
                      <th className="py-3 px-4">Scope & Authority</th>
                      <th className="py-3 px-4 text-right">Approval Limit</th>
                      <th className="py-3 px-4 text-right">Workers</th>
                      <th className="py-3 px-4 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)]">
                    {filteredPositions.map((pos) => {
                      const count = store.workerAssignments.filter((w) => w.positionId === pos.id).length;
                      return (
                        <tr key={pos.id} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-semibold text-[var(--color-orbi-text)]">
                              <span className="font-mono text-[var(--color-orbi-accent)] mr-2 tabular-nums">L{pos.level}</span>
                              {pos.title}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 max-w-md">
                              {pos.description}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                            {pos.roleBundle.map((r) => ROLE_META[r]?.shortLabel || r).join(' · ')}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <div className="text-[var(--color-orbi-text)]">{SCOPE_LABELS[pos.scope]}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                              {pos.isBranchAdmin ? 'Branch Admin · ' : ''}
                              {pos.requiresHqApproval ? 'HQ approval required' : 'Admin direct apply'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-right tabular-nums text-[var(--color-orbi-text)]">
                            {formatMoney(pos.approvalLimitUsd, 'USD', true)}
                          </td>
                          <td className="py-3.5 px-4 align-top text-right tabular-nums text-[var(--color-orbi-text)]">
                            {count}
                          </td>
                          <td className="py-3.5 px-4 align-top text-right">
                            {canEditGlobalTemplates && (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPosition(pos);
                                    setPositionModalOpen(true);
                                  }}
                                  className="text-xs text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)]"
                                  aria-label={`Edit ${pos.title}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {canAdminBranches && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const { confirmed } = await confirm({
                                        title: `Delete position "${pos.title}"?`,
                                        description: 'Existing staff retain their current permissions; this removes the template from future promotions.',
                                        tone: 'danger',
                                        confirmLabel: 'Delete Position',
                                      });
                                      if (!confirmed) return;
                                      branchActions.deletePosition({ id: pos.id });
                                      toast(`Deleted ${pos.title}.`, 'success');
                                    }}
                                    className="text-xs text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)]"
                                    aria-label={`Delete ${pos.title}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ── TAB 3: DEPARTMENTS ──────────────────────────────────────────── */}
      {tab === 'departments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--color-orbi-text-muted)]">
              Organize workers across HQ Global, Multi-Branch, and Local Branch operational units.
            </p>
            {canEditGlobalTemplates && (
              <button
                type="button"
                onClick={() => handleCreateOrEditDepartment()}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Department
              </button>
            )}
          </div>
          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Scope & Coverage</th>
                    <th className="py-3 px-4">Head</th>
                    <th className="py-3 px-4 text-right">Workers</th>
                    <th className="py-3 px-4">Escalation</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)]">
                  {filteredDepartments.map((d) => {
                    const workers = store.workerAssignments.filter((w) => w.departmentId === d.id).length;
                    return (
                      <tr key={d.id} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-semibold text-[var(--color-orbi-text)]">
                            {d.name}
                            <span className="ml-2 font-mono text-[10px] text-[var(--color-orbi-text-muted)] font-normal">{d.code}</span>
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 max-w-md">{d.description}</div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                          <div>{SCOPE_LABELS[d.scope]}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums">
                            {d.scope === 'HQ_GLOBAL' ? 'All branches' : `${d.branchIds.length} branches`}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text)]">{d.headName || 'Unassigned'}</td>
                        <td className="py-3.5 px-4 align-top text-right tabular-nums text-[var(--color-orbi-text)]">{workers}</td>
                        <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                          {d.requiresHqApproval ? 'HQ Super Admin' : 'Local Autonomy'}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <StatusText status={d.status} />
                        </td>
                        <td className="py-3.5 px-4 align-top text-right">
                          {canEditGlobalTemplates && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCreateOrEditDepartment(d)}
                                className="text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)]"
                                aria-label={`Edit ${d.name}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  branchActions.updateDepartmentStatus({
                                    id: d.id,
                                    status: d.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                                  })
                                }
                                className="text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-warning)]"
                                aria-label={d.status === 'ACTIVE' ? `Pause ${d.name}` : `Activate ${d.name}`}
                              >
                                {d.status === 'ACTIVE' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                              </button>
                              {canAdminBranches && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const { confirmed } = await confirm({
                                      title: `Delete department "${d.name}"?`,
                                      description: 'Remove this department definition from the portal.',
                                      tone: 'danger',
                                      confirmLabel: 'Delete',
                                    });
                                    if (!confirmed) return;
                                    branchActions.deleteDepartment({ id: d.id });
                                    toast(`Deleted ${d.name}.`, 'success');
                                  }}
                                  className="text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)]"
                                  aria-label={`Delete ${d.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: WORKERS & CLIENT HOME BRANCH ATTRIBUTION ─────────────── */}
      {tab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] w-fit">
              <button
                type="button"
                onClick={() => setAssignmentMode('workers')}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  assignmentMode === 'workers'
                    ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-sm'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                Workers ({filteredWorkers.length})
              </button>
              <button
                type="button"
                onClick={() => setAssignmentMode('clients')}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  assignmentMode === 'clients'
                    ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-sm'
                    : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                Client Home Branches ({filteredClients.length})
              </button>
            </div>
            {canManagePeople && assignmentMode === 'workers' && (
              <button
                type="button"
                onClick={() => handleAssignWorker()}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Assign Worker
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              {assignmentMode === 'workers' ? (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-4">Worker & Position</th>
                      <th className="py-3 px-4">Role Group Bundle</th>
                      <th className="py-3 px-4">Assigned Branch</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Authority</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)]">
                    {filteredWorkers.map((w) => {
                      const br = store.branches.find((b) => b.id === w.branchId);
                      const dept = store.departments.find((d) => d.id === w.departmentId);
                      return (
                        <tr key={w.staffId} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-semibold text-[var(--color-orbi-text)]">{w.staffName}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 tabular-nums">
                              {w.positionTitle || ROLE_META[w.staffRole]?.label}
                              {w.positionLevel ? ` · L${w.positionLevel}` : ''}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text-secondary)]">
                            {(w.roleBundle && w.roleBundle.length > 0 ? w.roleBundle : [w.staffRole])
                              .map((r) => ROLE_META[r]?.shortLabel || r)
                              .join(' · ')}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-medium text-[var(--color-orbi-text)]">
                              {br ? `${br.country} · ${br.region}` : '—'}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{br?.name || w.branchId}</div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-[var(--color-orbi-text)]">{dept?.name || w.departmentId}</td>
                          <td className="py-3.5 px-4 align-top">
                            <div className={w.isBranchManager ? 'font-medium text-[var(--color-orbi-accent)]' : 'text-[var(--color-orbi-text-muted)]'}>
                              {w.isBranchManager ? 'Branch Admin' : 'Branch Staff'}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                              {w.canServiceCrossBranch ? 'Cross-branch enabled' : 'Local only'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top text-right">
                            {canManagePeople && (
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => openPromoteFor(w.staffId)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                                >
                                  Promote
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAssignWorker(w.staffId)}
                                  className="text-xs text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] whitespace-nowrap"
                                >
                                  Reassign
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-4">ORBI Client</th>
                      <th className="py-3 px-4">Home Branch</th>
                      <th className="py-3 px-4">Last Serviced At</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)]">
                    {filteredClients.map((c) => {
                      const lastBr = store.branches.find((b) => b.id === c.lastServicedBranchId);
                      const isCross = c.homeBranchId !== c.lastServicedBranchId;
                      return (
                        <tr key={c.userId} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[var(--color-orbi-text)]">{c.userName}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{c.userId} · {c.userEmail}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[var(--color-orbi-text)]">{c.homeCountry} · {c.homeRegion}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{c.homeBranchName}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="text-[var(--color-orbi-text)]">
                              {lastBr ? `${lastBr.country} · ${lastBr.region}` : '—'}
                              {isCross && <span className="ml-2 text-[11px] font-medium text-[var(--color-orbi-accent)]">Cross-Branch</span>}
                            </div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                              {lastBr?.name} · {formatRelativeTime(c.lastServicedAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleLogCrossBranchService({ clientUserId: c.userId })}
                              className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                            >
                              Service at Any Branch
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 5: CROSS-BRANCH SERVICE DESK ────────────────────────────── */}
      {tab === 'cross-branch' && (
        <div className="space-y-4">
          <BranchPerformanceChart
            branches={filteredBranches}
            activities={scopedActivities}
            defaultMode="flow"
            onSelectBranch={(id) => setInspectedBranchId(id)}
          />
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-3 border-b border-[var(--color-orbi-border)]">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[var(--color-orbi-text)] flex items-center gap-1.5">
                <Globe2 className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                Universal Cross-Branch Servicing (Dar es Salaam ↔ Mwanza ↔ Kigali ↔ Nairobi)
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)]">
                Clients retain their home branch attribution while receiving service at any active branch. Amounts over local thresholds route automatically to HQ Super Admin.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => handleLogCrossBranchService({ clientUserId: 'USR-40155', servicingBranchId: 'BR-MWZ-01' })}
                className="h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
              >
                DSM → Mwanza
              </button>
              <button
                type="button"
                onClick={() => handleLogCrossBranchService({ clientUserId: 'USR-40155', servicingBranchId: 'BR-KGL-01' })}
                className="h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
              >
                DSM → Rwanda
              </button>
              <button
                type="button"
                onClick={() => handleLogCrossBranchService({ clientUserId: 'USR-40155', servicingBranchId: 'BR-NBO-01' })}
                className="h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
              >
                DSM → Kenya
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Home → Servicing Branch</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4 text-right">Amount (USD Eq.)</th>
                    <th className="py-3 px-4">Worker</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)]">
                  {filteredActivities.map((a) => (
                    <tr key={a.id} className="hover:bg-[var(--color-orbi-surface-hover)]/45">
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-mono text-[var(--color-orbi-text)]">{a.reference}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{formatRelativeTime(a.timestamp)}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-[var(--color-orbi-text)]">{a.clientName}</div>
                        <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{a.clientUserId}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-[var(--color-orbi-text)]">{a.homeCountry} · {a.homeRegion}</span>
                          <ArrowRight className="w-3 h-3 text-[var(--color-orbi-accent)] shrink-0" />
                          <span className="font-medium text-[var(--color-orbi-text)]">{a.servicingCountry} · {a.servicingRegion}</span>
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                          {a.isCrossBorder ? `Cross-Border${a.fxCorridor ? ` (${a.fxCorridor})` : ''}` : a.isCrossBranch ? 'Cross-Branch Domestic' : 'Home Branch'} · {a.servicingBranchName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-medium text-[var(--color-orbi-text)]">{SERVICE_TYPE_LABELS[a.serviceType]}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{a.departmentName}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right tabular-nums">
                        {a.usdEquivalent > 0 ? formatMoney(a.usdEquivalent, 'USD') : '—'}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="text-[var(--color-orbi-text)]">{a.actorName}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{ROLE_META[a.actorRole as Role]?.shortLabel || a.actorRole}</div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <StatusText status={a.status} />
                        {a.hqEscalationId && (
                          <div className="text-[10px] font-mono text-[var(--color-orbi-warning)] mt-0.5">{a.hqEscalationId}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 6: HQ GOVERNANCE & ESCALATIONS ──────────────────────────── */}
      {tab === 'escalations' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
              <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
              <span>
                {isHqSuperAdmin
                  ? 'Signed in as HQ Super Admin — authorized to approve or reject HQ escalations.'
                  : 'Branch Admins & Staff can submit escalations below for HQ Super Admin review.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleRequestEscalation()}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-orbi-warning)]" />
              Request HQ Action
            </button>
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] divide-y divide-[var(--color-orbi-border)]">
            {filteredEscalations.map((esc) => (
              <div
                key={esc.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[var(--color-orbi-accent)] font-semibold">{esc.id}</span>
                    <span>·</span>
                    <span>{HQ_ACTION_META[esc.actionType]?.label || esc.actionType}</span>
                    <span>·</span>
                    <StatusText status={esc.status} />
                  </div>
                  <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{esc.title}</div>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] max-w-3xl">{esc.description}</p>
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] pt-0.5 tabular-nums">
                    {esc.country} · {esc.region} · {esc.branchName} · Requested by {esc.requestedBy} ({formatRelativeTime(esc.requestedAt)})
                    {esc.amountUsd ? ` · ${formatMoney(esc.amountUsd, 'USD')}` : ''}
                  </div>
                  {esc.decisionNote && (
                    <div className="text-[11px] text-[var(--color-orbi-text-secondary)] pt-0.5">
                      HQ Decision ({esc.decidedBy}): {esc.decisionNote}
                    </div>
                  )}
                </div>

                {esc.status === 'PENDING' && isHqSuperAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveEscalation(esc.id, 'APPROVED')}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--color-orbi-success)]/15 hover:bg-[var(--color-orbi-success)]/25 text-xs font-semibold text-[var(--color-orbi-success)] whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveEscalation(esc.id, 'REJECTED')}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--color-orbi-danger)]/15 hover:bg-[var(--color-orbi-danger)]/25 text-xs font-semibold text-[var(--color-orbi-danger)] whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Operational Tier Hierarchy: HQ Full Access vs Regional vs Branch Local */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)]" />
              Operational Access Hierarchy (HQ vs. Branches)
            </h3>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-2.5 px-4">Operational Capability</th>
                      <th className="py-2.5 px-4">HQ Global (Full Access)</th>
                      <th className="py-2.5 px-4">Multi-Branch (Regional)</th>
                      <th className="py-2.5 px-4">Branch Local</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)]">
                    {[
                      { cap: 'Branch & Country Visibility', hq: 'All branches & countries', multi: 'Assigned branches only', local: 'Home branch only' },
                      { cap: 'Platform Finance, Treasury & Fees', hq: 'Full read & execute', multi: 'Read-only / Restricted', local: 'Read-only / Restricted' },
                      { cap: 'Routing, Gateways & Config Studio', hq: 'Full control', multi: 'Read-only', local: 'Escalation only' },
                      { cap: 'Register / Suspend / Archive Branches', hq: 'Admin & Super Admin', multi: 'Escalate to HQ', local: 'Escalate to HQ' },
                      { cap: 'Appoint Branch Managers', hq: 'Admin & Super Admin', multi: 'Escalate to HQ', local: 'Escalate to HQ' },
                      { cap: 'Vault Freeze & Branch Desk', hq: 'All branches', multi: 'Assigned branches', local: 'Own branch (Manager)' },
                      { cap: 'HQ Escalations & Senior Promotions', hq: 'Super Admin decision', multi: 'Submit request', local: 'Submit request' },
                    ].map((row) => (
                      <tr key={row.cap}>
                        <td className="py-2.5 px-4 font-medium text-[var(--color-orbi-text)]">{row.cap}</td>
                        <td className="py-2.5 px-4 text-[var(--color-orbi-success)] font-medium">{row.hq}</td>
                        <td className="py-2.5 px-4 text-[var(--color-orbi-text-secondary)]">{row.multi}</td>
                        <td className="py-2.5 px-4 text-[var(--color-orbi-text-muted)]">{row.local}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Flat Authority Matrix */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--color-orbi-accent)]" />
              Branch Admin vs HQ Super Admin Control Matrix
            </h3>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] divide-y divide-[var(--color-orbi-border)]">
              {(Object.keys(HQ_ACTION_META) as HqOnlyActionType[]).map((key) => {
                const meta = HQ_ACTION_META[key];
                return (
                  <div key={key} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-[var(--color-orbi-text)]">{meta.label}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{meta.description}</div>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--color-orbi-danger)] whitespace-nowrap shrink-0">
                      {key === 'REGISTER_BRANCH' || key === 'SUSPEND_BRANCH' || key === 'ASSIGN_BRANCH_MANAGER'
                        ? 'HQ Admin / Super Admin'
                        : 'HQ Super Admin Only'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Slide-Over Branch Administration Inspector */}
      <BranchInspectorDrawer
        branch={inspectedBranch}
        departments={accessibleDepartments}
        workers={scopedWorkers}
        canAdminBranch={inspectedBranch ? isMyBranchAdmin(inspectedBranch.id) : false}
        isHqSuperAdmin={isHqSuperAdmin}
        canToggleVault={inspectedBranch ? isMyBranchAdmin(inspectedBranch.id) : false}
        onClose={() => setInspectedBranchId(null)}
        onUpdateBranch={(patch) => {
          branchActions.updateBranch(patch);
          logAudit('BRANCH_UPDATED', patch.id, `Updated ${patch.country} · ${patch.region} · ${patch.name}`, 'MEDIUM');
          toast(`Saved changes for ${patch.name}.`, 'success');
        }}
        onUpdateStatus={handleUpdateBranchStatus}
        onToggleVaultFreeze={handleToggleVaultFreeze}
        onUpdateVaultBalance={(br, balance) => {
          if (!canAdminBranches) {
            toast('Only HQ Global Admin or Super Admin can reconcile branch vault limits directly.', 'warning');
            return;
          }
          branchActions.updateBranchVaultBalance({ branchId: br.id, vaultBalanceUsd: balance });
          logAudit('BRANCH_VAULT_RECONCILED', br.id, `Updated vault balance for ${br.name} to $${balance.toLocaleString()}`, 'HIGH');
          toast(`Updated vault balance for ${br.name}.`, 'success');
        }}
        onUpdatePolicy={(br, policy) => {
          if (!canAdminBranches) {
            toast('Changing branch HQ thresholds or policy caps requires HQ Global Admin or Super Admin.', 'warning');
            return;
          }
          branchActions.updateBranchPolicy({ branchId: br.id, policy });
          logAudit('BRANCH_POLICY_UPDATED', br.id, `Updated limits & HQ policy for ${br.name}`, 'HIGH');
          toast(`Updated policy for ${br.name}.`, 'success');
        }}
        onDeleteBranch={handleArchiveBranch}
        onAssignManager={handleAssignOrRegisterManager}
        onGrantAdminScope={(br) => {
          if (!canAssignManagers) {
            toast('Granting Branch Admin scope requires HQ Global Admin or Super Admin.', 'warning');
            return;
          }
          if (!br.managerStaffId) return;
          branchActions.grantBranchAdminScope({
            branchId: br.id,
            staffId: br.managerStaffId,
            scope: 'BRANCH_ADMIN',
            actor,
          });
          toast(`Confirmed Branch Admin scope for ${br.managerName}.`, 'success');
        }}
        onToggleDeptBranch={(departmentId, branchId, enabled) => {
          branchActions.toggleDepartmentBranch({ departmentId, branchId, enabled });
          toast(`${enabled ? 'Enabled' : 'Disabled'} department in branch.`, 'success');
        }}
        onPromoteWorker={(staffId) => {
          setInspectedBranchId(null);
          openPromoteFor(staffId);
        }}
        onReassignWorker={(staffId) => {
          handleAssignWorker(staffId, inspectedBranchId || undefined);
        }}
        onAssignWorkerToBranch={(br) => {
          handleAssignWorker(undefined, br.id);
        }}
      />

      {/* Centered Assign Worker Modal */}
      <AssignWorkerModal
        open={assignModalOpen}
        initialStaffId={assignInitialStaffId}
        initialBranchId={assignInitialBranchId}
        staffMembers={banking.staffMembers}
        assignments={scopedWorkers}
        positions={store.positions}
        branches={accessibleBranches}
        departments={accessibleDepartments}
        canAssignManager={canAssignManagers}
        onClose={() => setAssignModalOpen(false)}
        onSubmit={handleAssignWorkerSubmit}
      />

      {/* Dedicated Staff Promotion Console */}
      <PromotionModal
        open={promotionModalOpen}
        initialStaffId={promotionStaffId}
        staffMembers={banking.staffMembers}
        assignments={scopedWorkers}
        positions={store.positions}
        branches={accessibleBranches}
        departments={accessibleDepartments}
        isHqSuperAdmin={isHqSuperAdmin}
        onClose={() => setPromotionModalOpen(false)}
        onSubmit={handlePromotionSubmit}
      />

      {/* Dedicated Position & Role Group Builder */}
      <PositionBuilderModal
        open={positionModalOpen}
        editing={editingPosition}
        departments={accessibleDepartments}
        onClose={() => setPositionModalOpen(false)}
        onSave={(data) => {
          if (data.id) {
            branchActions.updatePosition({
              id: data.id,
              title: data.title,
              level: data.level,
              description: data.description,
              primaryRole: data.primaryRole,
              roleBundle: data.roleBundle,
              scope: data.scope,
              defaultDepartmentId: data.defaultDepartmentId,
              approvalLimitUsd: data.approvalLimitUsd,
              isBranchAdmin: data.isBranchAdmin,
              canServiceCrossBranch: data.canServiceCrossBranch,
              requiresHqApproval: data.requiresHqApproval,
              status: data.status,
            });
            logAudit('POSITION_UPDATED', data.id, `Updated position ${data.title} (${data.roleBundle.join(', ')})`, 'MEDIUM');
            toast(`Updated position ${data.title}.`, 'success');
          } else {
            const created = branchActions.createPosition({
              code: data.code,
              title: data.title,
              level: data.level,
              description: data.description,
              primaryRole: data.primaryRole,
              roleBundle: data.roleBundle,
              scope: data.scope,
              defaultDepartmentId: data.defaultDepartmentId,
              approvalLimitUsd: data.approvalLimitUsd,
              isBranchAdmin: data.isBranchAdmin,
              canServiceCrossBranch: data.canServiceCrossBranch,
              requiresHqApproval: data.requiresHqApproval,
            });
            logAudit('POSITION_CREATED', created.id, `Created position ${created.title} (${created.roleBundle.join(', ')})`, 'MEDIUM');
            toast(`Created position ${created.title}.`, 'success');
          }
        }}
      />
    </div>
  );
}

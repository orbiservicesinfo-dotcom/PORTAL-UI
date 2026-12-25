import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  ActorActivityEntry,
  AuditLog,
  EnterpriseOrg,
  OrgAccountWallet,
  OrgLifecycleCase,
  OrgMember,
  StaffMember,
} from '../types';
import { ROLE_META, resolveStaffAccess } from '../lib/rbac';
import { resolveActorActivityRoute } from '../lib/doubleEntry';
import { ORBI_SPRING } from './ui/Motion';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  getInitials,
  PERMISSION_MODULES,
  resolveActivityVisual,
  resolveOrgTierTheme,
  resolveStaffRoleTheme,
  resolveStatusDotClass,
} from './ui/profileThemes';
import {
  CopyId,
  downloadCsv,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  SegmentedTabs,
  StatusText,
} from './ui/Primitives';

// ============================================================
// ORGANIZATION PROFILE MODAL (Centered Wide Prompt Page)
// ============================================================

interface OrganizationProfileModalProps {
  org: EnterpriseOrg | null;
  wallets: OrgAccountWallet[];
  members: OrgMember[];
  activities: ActorActivityEntry[];
  cases: OrgLifecycleCase[];
  onClose: () => void;
  onMoneyOp: (org: EnterpriseOrg, direction: 'FUND' | 'DEBIT' | 'PAYOUT') => void;
  onEditLimits: (org: EnterpriseOrg) => void;
  onAddMember: (org: EnterpriseOrg) => void;
  onMemberToggle: (member: OrgMember, patch: Partial<Pick<OrgMember, 'role' | 'status'>>) => void;
  onToggleStatus: (org: EnterpriseOrg) => void;
  onResolveCase: (item: OrgLifecycleCase, decision: 'APPROVED' | 'REJECTED') => void;
  onContactAdmin: (org: EnterpriseOrg) => void;
  permissions: {
    canManageOrg: boolean;
    canMoveMoney: boolean;
    canFreeze: boolean;
    canApprove: boolean;
  };
}

export function OrganizationProfileModal({
  org,
  wallets,
  members,
  activities,
  cases,
  onClose,
  onMoneyOp,
  onEditLimits,
  onAddMember,
  onMemberToggle,
  onToggleStatus,
  onResolveCase,
  onContactAdmin,
  permissions,
}: OrganizationProfileModalProps) {
  const [activeTab, setActiveTab] = useState<'wallets' | 'signers' | 'activity' | 'cases'>('wallets');
  const [activityFilter, setActivityFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);

  useEffect(() => {
    if (!org) {
      setExpandedWorkspace(false);
      return;
    }
    setActiveTab('wallets');
    setActivityFilter('ALL');
  }, [org?.id, org]);

  useEffect(() => {
    if (!org) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [org, expandedWorkspace, onClose]);

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'ALL') return activities;
    return activities.filter((a) => a.direction === activityFilter);
  }, [activities, activityFilter]);

  const totalAvail = wallets.reduce((s, w) => s + w.availableBalance, 0);
  const totalHeld = wallets.reduce((s, w) => s + w.heldBalance, 0);
  const pendingCases = cases.filter((c) => c.status === 'PENDING').length;

  const handleExportActivity = () => {
    if (!org) return;
    downloadCsv(
      `orbi-org-statement-${org.id}.csv`,
      ['Activity ID', 'Kind', 'Direction', 'Debit Source (DR)', 'Credit Destination (CR)', 'Counterparty', 'Amount', 'Currency', 'Status', 'Reference', 'Actor', 'Timestamp'],
      filteredActivities.map((a) => {
        const route = resolveActorActivityRoute(a);
        return [
          a.id,
          a.kind,
          a.direction,
          `${route.debit.label} (${route.debit.accountId} · GL ${route.debit.glCode})`,
          `${route.credit.label} (${route.credit.accountId} · GL ${route.credit.glCode})`,
          a.counterparty,
          a.amount,
          a.currency,
          a.status,
          a.reference,
          a.actor,
          a.timestamp,
        ];
      })
    );
  };

  return (
    <AnimatePresence>
      {org && (() => {
        const tierTheme = resolveOrgTierTheme(org.tier);
        return (
          <div className={clsx('fixed inset-0 z-[85] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-5')}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`${org.name} Organization Profile`}
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={ORBI_SPRING}
              className={clsx(
                'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
                expandedWorkspace
                  ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                  : 'max-w-6xl max-h-[92vh] rounded-2xl border border-[var(--color-orbi-border)]'
              )}
            >
              {/* Signature Org Tier Gradient Banner */}
              <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', tierTheme.gradient)}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-bold tracking-tight shrink-0 shadow-inner">
                      {getInitials(org.name)}
                      <span
                        className={clsx(
                          'w-3.5 h-3.5 rounded-full border-2 border-white/80 absolute -bottom-0.5 -right-0.5',
                          resolveStatusDotClass(org.status)
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold tracking-tight truncate">{org.name}</h2>
                        <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                          {tierTheme.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono whitespace-nowrap">
                          {org.id}
                        </span>
                      </div>
                      <div className={clsx('mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', tierTheme.subText)}>
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 opacity-85" />
                          Reg: {org.registrationNumber}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 opacity-85" />
                          {org.country} · {org.currency}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 opacity-85" />
                          Primary Admin: {org.primaryAdmin}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-4 shrink-0">
                    <div className="hidden md:block text-right">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75">Total Org Liquidity</div>
                      <div className="text-xl font-bold font-numeric tracking-tight">{formatMoney(totalAvail, org.currency)}</div>
                      <div className="text-[11px] text-white/80 font-numeric">
                        {totalHeld > 0 ? `${formatMoney(totalHeld, org.currency)} held` : 'No active holds'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedWorkspace((v) => !v)}
                        title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                        aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                        className={clsx(
                          'hidden sm:inline-flex p-2 rounded-xl transition-colors shrink-0',
                          expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                        )}
                      >
                        {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close organization profile"
                        className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dedicated Quick-Action Bar */}
              <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onContactAdmin(org)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Message Admin
                  </button>
                  <button
                    type="button"
                    disabled={!permissions.canMoveMoney}
                    onClick={() => onMoneyOp(org, 'FUND')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> Fund Account
                  </button>
                  <button
                    type="button"
                    disabled={!permissions.canMoveMoney}
                    onClick={() => onMoneyOp(org, 'PAYOUT')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" /> Initiate Payout
                  </button>
                  <button
                    type="button"
                    disabled={!permissions.canMoveMoney}
                    onClick={() => onMoneyOp(org, 'DEBIT')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-amber-500/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                  >
                    <MinusCircle className="w-3.5 h-3.5 text-amber-500" /> Debit / Reclaim
                  </button>
                  <button
                    type="button"
                    disabled={!permissions.canManageOrg}
                    onClick={() => onEditLimits(org)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Limits
                  </button>
                  <button
                    type="button"
                    disabled={!permissions.canManageOrg}
                    onClick={() => onAddMember(org)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add Signer
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!permissions.canFreeze}
                  onClick={() => onToggleStatus(org)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                    org.status === 'ACTIVE'
                      ? 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  )}
                >
                  {org.status === 'ACTIVE' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {org.status === 'ACTIVE' ? 'Restrict Org' : 'Restore Org'}
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                {/* 5 Balanced KPI Summary Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Org Liquidity</div>
                    <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-accent)]">
                      {formatMoney(totalAvail, org.currency, true)}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{wallets.length} wallet{wallets.length === 1 ? '' : 's'}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Monthly Volume</div>
                    <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-success)]">
                      {formatMoney(org.monthlyVolume, org.currency, true)}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">B2B rolling 30d</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Single Tx Cap</div>
                    <div className="mt-1.5 font-numeric text-base font-bold text-indigo-600 dark:text-indigo-400">
                      {formatMoney(org.singleTxLimit, org.currency, true)}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Per wire / batch</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Daily Cap</div>
                    <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-text)]">
                      {formatMoney(org.dailyLimit, org.currency, true)}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Aggregate outflow</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5 col-span-2 sm:col-span-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Signers &amp; Cases</div>
                    <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-text)]">
                      {members.length || org.memberCount}
                      {pendingCases > 0 && (
                        <span className="ml-1.5 text-xs font-semibold text-[var(--color-orbi-warning)]">({pendingCases} pending)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{org.budgetAlertCount} budget alert{org.budgetAlertCount === 1 ? '' : 's'}</div>
                  </div>
                </div>

                {/* Quorum Governance Policy Strip */}
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Shield className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                    <span className="text-[var(--color-orbi-text-muted)]">Quorum Policy:</span>
                    <span className="font-medium text-[var(--color-orbi-text)]">{org.treasuryPolicy}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0" />
                    <span className="text-[var(--color-orbi-text-muted)]">MFA Bound:</span>
                    <span className="font-numeric font-medium text-[var(--color-orbi-success)]">
                      {members.filter((m) => m.mfaBound).length} / {members.length || org.memberCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusText status={org.status} />
                  </div>
                </div>

                <SegmentedTabs
                  layoutId="orgModalSubTabs"
                  value={activeTab}
                  onChange={setActiveTab}
                  tabs={[
                    { value: 'wallets', label: 'Operating Wallets', count: wallets.length },
                    { value: 'signers', label: 'Authorized Signers', count: members.length },
                    { value: 'activity', label: 'Financial Activity', count: activities.length },
                    { value: 'cases', label: 'Lifecycle Cases', count: cases.length },
                  ]}
                />

                {activeTab === 'wallets' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {wallets.map((w) => {
                        const budgetPct = w.monthlyBudget > 0 ? Math.min(100, Math.round((w.budgetSpent / w.monthlyBudget) * 100)) : 0;
                        return (
                          <div key={w.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Wallet className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                                <span className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">{w.name}</span>
                              </div>
                              <StatusText status={w.status} />
                            </div>
                            <div className="text-xl font-bold font-numeric text-[var(--color-orbi-text)]">
                              {formatMoney(w.availableBalance, w.currency)}
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                              <span>{w.accountType.replace(/_/g, ' ')}</span>
                              <span>{w.ibanOrRef}</span>
                            </div>
                            <div className="pt-2 border-t border-[var(--color-orbi-border)] space-y-1.5">
                              <div className="flex justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
                                <span>Monthly Budget Used</span>
                                <span className={clsx('font-numeric font-medium', budgetPct >= 88 ? 'text-[var(--color-orbi-warning)]' : '')}>{budgetPct}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                                <div
                                  className={clsx('h-full rounded-full', budgetPct >= 88 ? 'bg-amber-500' : 'bg-[var(--color-orbi-accent)]')}
                                  style={{ width: `${Math.max(3, budgetPct)}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Enabled Treasury Capabilities */}
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-2.5">
                        Enabled {tierTheme.label} Treasury Capabilities
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {tierTheme.capabilities.map((cap) => (
                          <div
                            key={cap}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40 text-xs font-medium text-[var(--color-orbi-text)]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="truncate">{cap}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'signers' && (
                  <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                            <th className="py-2.5 px-4">Authorized Signer</th>
                            <th className="py-2.5 px-3">Org Role</th>
                            <th className="py-2.5 px-3 text-right">Approval Cap</th>
                            <th className="py-2.5 px-3">MFA</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-4 text-right">Controls</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                          {members.map((m) => (
                            <tr key={m.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center gap-2.5">
                                  <div className={clsx('w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0', tierTheme.avatarBg)}>
                                    {getInitials(m.name)}
                                  </div>
                                  <div>
                                    <div className="font-semibold text-[var(--color-orbi-text)]">{m.name}</div>
                                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{m.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                                {m.role.replace(/_/g, ' ')}
                              </td>
                              <td className="py-3 px-3 text-right font-numeric font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                                {m.approvalCap > 0 ? formatMoney(m.approvalCap, org.currency, true) : 'View Only'}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className={clsx('inline-flex items-center gap-1 font-medium', m.mfaBound ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>
                                  <ShieldCheck className="w-3.5 h-3.5" /> {m.mfaBound ? 'Bound' : 'Pending'}
                                </span>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap"><StatusText status={m.status} /></td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {m.role !== 'PRIMARY_ADMIN' && m.status === 'ACTIVE' && (
                                    <button
                                      type="button"
                                      disabled={!permissions.canManageOrg}
                                      onClick={() => onMemberToggle(m, { role: 'PRIMARY_ADMIN' })}
                                      className="font-medium text-[var(--color-orbi-accent)] hover:underline disabled:opacity-40"
                                    >
                                      Promote
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={!permissions.canManageOrg}
                                    onClick={() => onMemberToggle(m, { status: m.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED' })}
                                    className="font-medium text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-danger)] disabled:opacity-40"
                                  >
                                    {m.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'activity' && (
                  <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-hidden">
                    <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text)]">
                        Financial Activity ({filteredActivities.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(['ALL', 'IN', 'OUT'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setActivityFilter(f)}
                            className={clsx(
                              'px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors',
                              activityFilter === f
                                ? 'bg-[var(--color-orbi-accent)] text-white'
                                : 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                            )}
                          >
                            {f === 'ALL' ? 'All' : f === 'IN' ? 'Inbound' : 'Outbound'}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={handleExportActivity}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] ml-1"
                        >
                          <Download className="w-3 h-3" /> CSV
                        </button>
                      </div>
                    </div>
                    {filteredActivities.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                        No financial activities match this filter.
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--color-orbi-border)]">
                        {filteredActivities.map((act) => {
                          const visual = resolveActivityVisual(act.kind, act.direction);
                          return (
                          <div key={act.id} className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--color-orbi-surface-hover)]">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', visual.iconBgClass)}>
                                {act.direction === 'IN' ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', visual.badgeClass)}>
                                    {visual.label}
                                  </span>
                                  <span className="text-xs font-mono text-[var(--color-orbi-text-muted)] truncate">{act.reference}</span>
                                </div>
                                <RouteFlowCell
                                  route={resolveActorActivityRoute(act)}
                                  inline
                                  showCodes={false}
                                  className="mt-1"
                                />
                                <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                                  By {act.actor} ({act.actorRole}) · {formatRelativeTime(act.timestamp)}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className={clsx('text-xs font-bold font-numeric', visual.amountClass)}>
                                {act.direction === 'IN' ? '+' : act.direction === 'OUT' ? '−' : ''}
                                {formatMoney(act.amount, act.currency)}
                              </div>
                              <StatusText status={act.status} className="text-[11px]" />
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'cases' && (
                  <div className="space-y-3">
                    {cases.length === 0 ? (
                      <div className="rounded-xl border border-[var(--color-orbi-border)] py-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                        No lifecycle cases linked to this organization.
                      </div>
                    ) : (
                      cases.map((c) => (
                        <div key={c.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                              <CopyId value={c.id} />
                              <span>·</span>
                              <span>{c.caseType.replace(/_/g, ' ')}</span>
                              <span>·</span>
                              <StatusText status={c.status} />
                            </div>
                            <div className="text-xs font-semibold text-[var(--color-orbi-text)]">{c.summary}</div>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                              Requested by {c.requestedBy} · {formatDateTime(c.createdAt)}
                            </div>
                          </div>
                          {c.status === 'PENDING' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={!permissions.canApprove}
                                onClick={() => onResolveCase(c, 'REJECTED')}
                                className="px-3 py-1.5 rounded-lg border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={!permissions.canApprove}
                                onClick={() => onResolveCase(c, 'APPROVED')}
                                className="px-3 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white disabled:opacity-40"
                              >
                                Approve
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Sticky Clean Footer */}
              <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex items-center justify-between gap-3 shrink-0">
                <div className="text-xs text-[var(--color-orbi-text-muted)]">
                  Registration: <span className="font-mono text-[var(--color-orbi-text)]">{org.registrationNumber}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportActivity}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Activity
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                  >
                    Close Profile
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        );
      })()}
    </AnimatePresence>
  );
}

// ============================================================
// STAFF OPERATOR PROFILE MODAL (Centered Wide Prompt Page)
// Inspired directly by POS Staff Profile screenshot
// ============================================================

interface StaffProfileModalProps {
  member: StaffMember | null;
  auditEvents: AuditLog[];
  canManage: boolean;
  onClose: () => void;
  onEditRole: (member: StaffMember) => void;
  onAssignAccess?: (member: StaffMember) => void;
  onToggleMfa: (member: StaffMember) => void;
  onResetPassword: (member: StaffMember) => void;
  onRevokeSessions: (member: StaffMember) => void;
  onToggleSuspend: (member: StaffMember) => void;
  onMessage: (member: StaffMember) => void;
  onCopyInviteLink?: (member: StaffMember) => void;
  onResendInvite?: (member: StaffMember) => void;
  onActivateInvite?: (member: StaffMember) => void;
  onRevokeInvite?: (member: StaffMember) => void;
}

export function StaffProfileModal({
  member,
  auditEvents,
  canManage,
  onClose,
  onEditRole,
  onAssignAccess,
  onToggleMfa,
  onResetPassword,
  onRevokeSessions,
  onToggleSuspend,
  onMessage,
  onCopyInviteLink,
  onResendInvite,
  onActivateInvite,
  onRevokeInvite,
}: StaffProfileModalProps) {
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);

  useEffect(() => {
    if (!member) {
      setExpandedWorkspace(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [member, expandedWorkspace, onClose]);

  const operatorEvents = useMemo(() => {
    if (!member) return [];
    const nameL = member.name.toLowerCase();
    const idL = member.id.toLowerCase();
    const emailL = member.email.toLowerCase();
    return auditEvents
      .filter((ev) => {
        const hay = `${ev.actorId} ${ev.targetId || ''} ${ev.summary || ''}`.toLowerCase();
        return hay.includes(nameL) || hay.includes(idL) || hay.includes(emailL);
      })
      .slice(0, 12);
  }, [auditEvents, member]);

  const handleExportAudit = () => {
    if (!member) return;
    downloadCsv(
      `orbi-staff-audit-${member.id}.csv`,
      ['Event ID', 'Action', 'Type', 'Actor', 'Target', 'Status', 'Sensitivity', 'Summary', 'Timestamp'],
      operatorEvents.map((e) => [e.id, e.action, e.eventType, e.actorId, e.targetId || '', e.status, e.riskSensitivity, e.summary || '', e.timestamp])
    );
  };

  return (
    <AnimatePresence>
      {member && (() => {
        const roleMeta = ROLE_META[member.role];
        const roleTheme = resolveStaffRoleTheme(member.role);
        const resolvedAccess = resolveStaffAccess(member.role, member.accessGrants);
        const grantedPerms = new Set(resolvedAccess.permissions);
        const enabledModules = PERMISSION_MODULES.filter((mod) => mod.permissions.some((p) => grantedPerms.has(p)));

        return (
          <div className={clsx('fixed inset-0 z-[85] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-5')}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`${member.name} Staff Profile`}
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={ORBI_SPRING}
              className={clsx(
                'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
                expandedWorkspace
                  ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                  : 'max-w-5xl max-h-[90vh] rounded-2xl border border-[var(--color-orbi-border)]'
              )}
            >
              {/* Signature Role-Colored Gradient Banner */}
              <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', roleTheme.gradient)}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-bold tracking-tight shrink-0 shadow-inner">
                      {getInitials(member.name)}
                      <span
                        className={clsx(
                          'w-3.5 h-3.5 rounded-full border-2 border-white/80 absolute -bottom-0.5 -right-0.5',
                          resolveStatusDotClass(member.status)
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold tracking-tight truncate">{member.name}</h2>
                        <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                          {roleMeta?.label || roleTheme.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono whitespace-nowrap">
                          {member.id}
                        </span>
                      </div>
                      <div className={clsx('mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', roleTheme.subText)}>
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 opacity-85" />
                          {member.email}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 opacity-85" />
                          {member.department} · {member.location}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 opacity-85" />
                          {roleMeta?.label || member.role.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedWorkspace((v) => !v)}
                      title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                      aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                      className={clsx(
                        'hidden sm:inline-flex p-2 rounded-xl transition-colors shrink-0',
                        expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                      )}
                    >
                      {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close staff profile"
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Dedicated Staff Quick-Action Bar */}
              <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
                {member.status === 'INVITED' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      {onCopyInviteLink && (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onCopyInviteLink(member)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy Invite Link
                        </button>
                      )}
                      {onResendInvite && (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onResendInvite(member)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" /> Resend Invite
                        </button>
                      )}
                      {onActivateInvite && (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onActivateInvite(member)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> Activate Now
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onEditRole(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Role &amp; Cap
                      </button>
                    </div>

                    {onRevokeInvite && (
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onRevokeInvite(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Revoke Invite
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onMessage(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message Operator
                      </button>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onEditRole(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Role &amp; Cap
                      </button>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onResetPassword(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-purple-500/35 bg-purple-500/10 text-purple-700 dark:text-purple-300 hover:bg-purple-500/15 disabled:opacity-40 text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Reset Password
                      </button>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onToggleMfa(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-emerald-500/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                      >
                        {member.mfaEnabled ? <ShieldOff className="w-3.5 h-3.5 text-amber-500" /> : <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />}
                        {member.mfaEnabled ? 'Reset MFA' : 'Enforce MFA'}
                      </button>
                      {member.activeSessions > 0 && (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onRevokeSessions(member)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Revoke Sessions ({member.activeSessions})
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => onToggleSuspend(member)}
                      className={clsx(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                        member.status === 'SUSPENDED'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
                      )}
                    >
                      {member.status === 'SUSPENDED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      {member.status === 'SUSPENDED' ? 'Restore Operator' : 'Suspend Operator'}
                    </button>
                  </>
                )}
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {/* Performance & Security KPI Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Approval Limit</div>
                    <div className="mt-1.5 font-numeric text-lg font-bold text-[var(--color-orbi-accent)]">
                      {member.approvalLimitUsd > 0 ? formatMoney(member.approvalLimitUsd, 'USD', true) : 'Read-only'}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Per dual-control item</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">System Access</div>
                    <div className="mt-1.5 font-numeric text-lg font-bold text-[var(--color-orbi-success)]">
                      {enabledModules.length} / {PERMISSION_MODULES.length}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{grantedPerms.size} granular scopes</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Active Sessions</div>
                    <div className="mt-1.5 font-numeric text-lg font-bold text-indigo-600 dark:text-indigo-400">
                      {member.activeSessions}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Seen {formatRelativeTime(member.lastActiveAt)}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-4">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">MFA Enrollment</div>
                    <div className={clsx('mt-1.5 text-lg font-bold', member.mfaEnabled ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>
                      {member.mfaEnabled ? 'Enforced' : 'Pending'}
                    </div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Joined {member.joinedAt.slice(0, 10)}</div>
                  </div>
                </div>

                {/* Pending Invite Banner */}
                {member.status === 'INVITED' && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                    <div>
                      <span className="font-semibold">Pending Onboarding Invite:</span>{' '}
                      <span>
                        No live login or session exists yet.
                        {member.invitedBy ? ` Invited by ${member.invitedBy}.` : ''}
                        {member.inviteExpiresAt ? ` Expires ${formatDateTime(member.inviteExpiresAt)}.` : ''}
                      </span>
                    </div>
                    <StatusText status="PENDING" />
                  </div>
                )}

                {/* Role Description Strip */}
                {roleMeta && (
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[var(--color-orbi-text)]">{roleMeta.label}:</span>{' '}
                      <span className="text-[var(--color-orbi-text-secondary)]">{roleMeta.description}</span>
                    </div>
                    <StatusText status={member.status === 'INVITED' ? 'PENDING' : member.status} />
                  </div>
                )}

                {/* REAL System Permissions & Access Checkmarked Grid */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                      Assigned System Access ({enabledModules.length} modules · {resolvedAccess.allowedViews.length} views)
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        {resolvedAccess.isCustom
                          ? `Custom assigned${member.accessGrants?.updatedBy ? ` by ${member.accessGrants.updatedBy}` : ''}`
                          : 'Using role template'}
                        {resolvedAccess.bypassApprovals ? ' · Direct override ON' : ''}
                      </span>
                      {canManage && onAssignAccess && (
                        <button
                          type="button"
                          onClick={() => onAssignAccess(member)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-[11px] font-medium whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Assign Access
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {PERMISSION_MODULES.map((mod) => {
                      const hasAccess = mod.permissions.some((p) => grantedPerms.has(p));
                      return (
                        <div
                          key={mod.id}
                          className={clsx(
                            'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors',
                            hasAccess
                              ? 'border-emerald-500/25 bg-emerald-500/6 text-[var(--color-orbi-text)]'
                              : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 text-[var(--color-orbi-text-muted)] opacity-60'
                          )}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            {hasAccess ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 opacity-60 shrink-0" />
                            )}
                            <span className="truncate">{mod.label}</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{hasAccess ? 'ON' : 'OFF'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Operator Audit Activity */}
                <div className="rounded-xl border border-[var(--color-orbi-border)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/50 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text)]">
                      Recent Operator Audit Activity ({operatorEvents.length})
                    </h3>
                    {operatorEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={handleExportAudit}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                      >
                        <Download className="w-3 h-3" /> Export CSV
                      </button>
                    )}
                  </div>
                  {operatorEvents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--color-orbi-text-muted)]">
                      No recent audit events attributed to {member.name}.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--color-orbi-border)]">
                      {operatorEvents.map((ev) => (
                        <div key={ev.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs hover:bg-[var(--color-orbi-surface-hover)]">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-semibold text-[var(--color-orbi-text)]">{ev.action}</span>
                              <StatusText status={ev.riskSensitivity} />
                            </div>
                            {ev.summary && <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">{ev.summary}</div>}
                          </div>
                          <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap shrink-0">
                            {formatDateTime(ev.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Clean Footer */}
              <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="text-xs text-[var(--color-orbi-text-muted)]">
                  Department: <span className="font-medium text-[var(--color-orbi-text)]">{member.department}</span>
                  <span className="mx-2 opacity-40">·</span>
                  Last active: <span className="text-[var(--color-orbi-text)]">{formatDateTime(member.lastActiveAt)}</span>
                </div>
                <div className="flex items-center gap-2">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => onEditRole(member)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-medium text-white transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Staff Details
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        );
      })()}
    </AnimatePresence>
  );
}

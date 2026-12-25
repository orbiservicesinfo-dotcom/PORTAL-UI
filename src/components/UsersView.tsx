import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRightLeft,
  Eye,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Unlock,
  UserPlus,
} from 'lucide-react';
import clsx from 'clsx';
import type { ManagedUserProfile } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { UserDetailPanel } from './UserDetailPanel';
import { inferWalletRole } from '../lib/doubleEntry';
import { canViewRawPiiByDefault } from '../lib/rbac';
import { convertToUsd, maskEmail, maskPhone } from '../lib/securityControls';
import { PiiRevealField } from './ui/PiiRevealField';
import { getInitials, resolveStatusDotClass, resolveUserTierTheme } from './ui/profileThemes';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type StatusFilter = 'ALL' | 'ACTIVE' | 'PENDING_KYC' | 'RESTRICTED' | 'SUSPENDED';
type TierFilter = 'ALL' | ManagedUserProfile['tier'];
type LayoutMode = 'cards' | 'table';

function sumWalletsUsd(user: ManagedUserProfile): number {
  return user.wallets.reduce((sum, w) => sum + convertToUsd(w.availableBalance, w.currency), 0);
}

export function UsersView({
  initialUserId,
  initialSearch,
}: {
  initialUserId?: string;
  initialSearch?: string;
}) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, openForm, toast } = useActionModal();

  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialUserId || null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('cards');
  const [search, setSearch] = useState(initialSearch || '');

  useEffect(() => {
    if (initialUserId) setSelectedUserId(initialUserId);
  }, [initialUserId]);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const canRegister = hasPermission('admin.user.manage') || hasPermission('user.update');
  const canFreeze = hasPermission('user.freeze');
  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'CUSTOMER_CARE';

  const stats = useMemo(() => {
    const total = store.managedUsers.length;
    const verified = store.managedUsers.filter((u) => u.kycStatus === 'VERIFIED').length;
    const restricted = store.managedUsers.filter((u) => u.status === 'RESTRICTED' || u.status === 'SUSPENDED').length;
    const totalUsd = store.managedUsers.reduce((s, u) => s + sumWalletsUsd(u), 0);
    const pending = store.managedUsers.filter((u) => u.status === 'PENDING_KYC' || u.kycStatus === 'IN_REVIEW').length;
    return { total, verified, restricted, pending, totalUsd };
  }, [store.managedUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.managedUsers.filter((u) => {
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (tierFilter !== 'ALL' && u.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q) ||
        u.tier.toLowerCase().includes(q) ||
        u.wallets.some(
          (w) =>
            w.id.toLowerCase().includes(q) ||
            (w.name || '').toLowerCase().includes(q) ||
            (w.vaultRole || '').toLowerCase().includes(q)
        )
      );
    });
  }, [store.managedUsers, statusFilter, tierFilter, search]);

  const selectedUser = selectedUserId
    ? store.managedUsers.find((u) => u.id === selectedUserId) || null
    : null;

  const handleRegister = async () => {
    const res = await openForm({
      title: 'Register managed user profile',
      description: 'Creates a new customer profile with a default USD wallet queued for KYC review.',
      confirmLabel: 'Create Profile',
      fields: [
        { name: 'name', label: 'Full Name', placeholder: 'e.g. Miriam Al-Farsi', required: true },
        { name: 'email', label: 'Email Address', placeholder: 'miriam@company.com', required: true },
        { name: 'phone', label: 'Phone Number', placeholder: '+1 415 555 0198' },
        { name: 'country', label: 'Country Code (ISO-2)', placeholder: 'US', defaultValue: 'US', required: true },
        {
          name: 'tier',
          label: 'Account Tier',
          type: 'select',
          options: [
            { label: 'Consumer', value: 'CONSUMER' },
            { label: 'Business', value: 'BUSINESS' },
            { label: 'Enterprise', value: 'ENTERPRISE' },
            { label: 'Agent', value: 'AGENT' },
          ],
          required: true,
        },
        { name: 'dailyLimit', label: 'Initial Daily Limit (USD)', type: 'number', defaultValue: '25000', required: true },
      ],
    });
    if (!res) return;
    const created = bankingActions.registerManagedUser({
      name: res.name,
      email: res.email,
      phone: res.phone || '',
      country: res.country || 'US',
      tier: (res.tier as ManagedUserProfile['tier']) || 'CONSUMER',
      dailyLimit: Number(res.dailyLimit) || 25000,
      actor,
      role,
    });
    toast('Profile registered', 'success', `${created.name} (${created.id}) created and queued for KYC.`);
    setSelectedUserId(created.id);
  };

  const handleQuickFreeze = async (user: ManagedUserProfile, e: React.MouseEvent) => {
    e.stopPropagation();
    const isFrozen = user.status === 'SUSPENDED';
    const nextStatus = isFrozen ? 'ACTIVE' : 'SUSPENDED';
    const res = await confirm({
      title: isFrozen ? `Restore ${user.name}` : `Freeze ${user.name}`,
      description: isFrozen
        ? 'Restore account access and unfreeze all associated customer wallets.'
        : 'Immediately suspend account logins and freeze all active wallet balances.',
      confirmLabel: isFrozen ? 'Restore Account' : 'Freeze Account',
      tone: isFrozen ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateUserStatus(user.id, nextStatus, res.reason, actor, role);
    toast(isFrozen ? 'Account restored' : 'Account frozen', isFrozen ? 'success' : 'warning', `${user.name} is now ${nextStatus.toLowerCase()}.`);
  };

  const handleQuickMessage = async (user: ManagedUserProfile, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await openForm({
      title: `Message ${user.name}`,
      description: `Sends a logged compliance or support outreach via ${user.email}.`,
      confirmLabel: 'Send Message',
      fields: [
        { name: 'subject', label: 'Subject', placeholder: 'Account Verification / Transaction Update', required: true },
        { name: 'message', label: 'Message', type: 'textarea', placeholder: 'Type message to customer…', required: true },
      ],
    });
    if (!res) return;
    bankingActions.addUserNote(user.id, `Outbound message sent (${res.subject}): ${res.message}`, actor, role);
    toast('Message logged & queued', 'success', `Sent to ${user.email} and recorded on profile.`);
  };

  const handleOpenTransactions = (query: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: query } }));
  };

  const handleExport = () => {
    const showRawPii = canViewRawPiiByDefault(session?.role);
    downloadCsv(
      'orbi-managed-users.csv',
      ['ID', 'Name', 'Email', 'Phone', 'Tier', 'Country', 'Status', 'KYC', 'Risk', 'USD Balance', 'Daily Limit', 'Used Today'],
      filtered.map((u) => [
        u.id,
        u.name,
        showRawPii ? u.email : maskEmail(u.email),
        showRawPii ? u.phone : maskPhone(u.phone || ''),
        u.tier,
        u.country,
        u.status,
        u.kycStatus,
        u.riskLevel,
        sumWalletsUsd(u).toFixed(2),
        u.dailyLimit.toFixed(2),
        u.usedToday.toFixed(2),
      ])
    );
    toast('CSV exported', 'info', `Downloaded ${filtered.length} user records.`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: ORBI_EASE }}
      className="space-y-6 pb-8"
    >
      <PageHeader
        title="Users & Profiles"
        subtitle="Account-type color-coded directory for Consumer, Business, Enterprise, and Agent users with instant profile inspection and RBAC controls."
        actions={
          <>
            <ExportButton onClick={handleExport} />
            <button
              type="button"
              disabled={!canRegister}
              onClick={handleRegister}
              title={!canRegister ? 'Requires user.update or admin.user.manage permission' : undefined}
              className={clsx(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap',
                canRegister
                  ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                  : 'opacity-45 cursor-not-allowed bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
              )}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Register User
            </button>
          </>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Total Profiles"
            value={<AnimatedNumber value={stats.total} format={(v) => String(Math.round(v))} />}
            meta={`${stats.verified} KYC verified`}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Combined Balances"
            value={<AnimatedNumber value={stats.totalUsd} format={(v) => formatMoney(v, 'USD', true)} />}
            meta="USD equivalent across all tiers"
            tone="accent"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Restricted / Suspended"
            value={<AnimatedNumber value={stats.restricted} format={(v) => String(Math.round(v))} />}
            meta="Active freezes or compliance caps"
            tone={stats.restricted > 0 ? 'danger' : 'success'}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Review"
            value={<AnimatedNumber value={stats.pending} format={(v) => String(Math.round(v))} />}
            meta="Awaiting identity verification"
            tone={stats.pending > 0 ? 'warning' : 'success'}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Toolbar: Status Tabs, Tier Filter, Search, Layout Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <SegmentedTabs
            layoutId="usersStatusFilter"
            value={statusFilter}
            onChange={setStatusFilter}
            tabs={[
              { value: 'ALL', label: 'All', count: store.managedUsers.length },
              { value: 'ACTIVE', label: 'Active', count: store.managedUsers.filter((u) => u.status === 'ACTIVE').length },
              { value: 'PENDING_KYC', label: 'Pending KYC', count: store.managedUsers.filter((u) => u.status === 'PENDING_KYC').length },
              { value: 'RESTRICTED', label: 'Restricted', count: store.managedUsers.filter((u) => u.status === 'RESTRICTED').length },
              { value: 'SUSPENDED', label: 'Suspended', count: store.managedUsers.filter((u) => u.status === 'SUSPENDED').length },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as TierFilter)}
              aria-label="Filter by account tier"
              className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
            >
              <option value="ALL">All Account Types</option>
              <option value="CONSUMER">Consumer</option>
              <option value="BUSINESS">Business</option>
              <option value="ENTERPRISE">Enterprise</option>
              <option value="AGENT">Agent</option>
            </select>
            <TableSearchInput value={search} onChange={setSearch} placeholder="Search name, email, phone, ID…" />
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

      {/* Directory Content */}
      {filtered.length === 0 ? (
        <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] py-16 text-center text-sm text-[var(--color-orbi-text-muted)]">
          No user profiles match the current filter.
        </section>
      ) : layoutMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((user) => {
            const theme = resolveUserTierTheme(user.tier);
            const usdBalance = sumWalletsUsd(user);
            const usagePct = user.dailyLimit > 0 ? Math.min(100, Math.round((user.usedToday / user.dailyLimit) * 100)) : 0;
            const dotClass = resolveStatusDotClass(user.status);

            return (
              <div
                key={user.id}
                onClick={() => setSelectedUserId(user.id)}
                className="group rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/45 transition-all p-5 flex flex-col gap-4 cursor-pointer"
              >
                {/* Top Row: Tier label + Status */}
                <div className="flex items-center justify-between gap-2">
                  <span className={clsx('px-2.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider', theme.softBadge)}>
                    {theme.label}
                  </span>
                  <StatusText status={user.status} />
                </div>

                {/* Identity Header */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-bold tracking-tight shrink-0 shadow-xs', theme.avatarBg)}>
                    {getInitials(user.name)}
                    <span className={clsx('w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5', dotClass)} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] truncate group-hover:text-[var(--color-orbi-accent)] transition-colors">
                      {user.name}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--color-orbi-text-muted)] truncate" onClick={(e) => e.stopPropagation()}>
                      <Mail className="w-3 h-3 shrink-0 opacity-75" />
                      <PiiRevealField
                        value={user.email}
                        maskedValue={maskEmail(user.email)}
                        fieldLabel="email"
                        targetId={user.id}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--color-orbi-text-muted)]" onClick={(e) => e.stopPropagation()}>
                      <span className="inline-flex items-center gap-1 truncate">
                        <Phone className="w-3 h-3 shrink-0 opacity-75" />
                        {user.phone ? (
                          <PiiRevealField
                            value={user.phone}
                            maskedValue={maskPhone(user.phone)}
                            fieldLabel="phone"
                            targetId={user.id}
                          />
                        ) : '—'}
                      </span>
                      <span className="opacity-40">·</span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        <MapPin className="w-3 h-3 opacity-75" />
                        {user.country}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Stats Summary Box */}
                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Balance (USD eq.)</span>
                    <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                      {formatMoney(usdBalance, 'USD')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">Daily Limit Used</span>
                    <span className="font-numeric text-[var(--color-orbi-text-secondary)]">
                      {formatMoney(user.usedToday, 'USD', true)} / {formatMoney(user.dailyLimit, 'USD', true)} ({usagePct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-orbi-text-muted)]">KYC &amp; Risk</span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldCheck className={clsx('w-3.5 h-3.5', user.kycStatus === 'VERIFIED' ? 'text-emerald-500' : 'text-amber-500')} />
                      <StatusText status={user.kycStatus} />
                      <span className="text-[var(--color-orbi-text-muted)]">·</span>
                      <StatusText status={user.riskLevel} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--color-orbi-border)]/70">
                    <span className="text-[var(--color-orbi-text-muted)]">Vaults &amp; Wallets</span>
                    <span className="inline-flex flex-wrap items-center justify-end gap-1 text-[10px] font-medium">
                      {user.wallets.some((w) => inferWalletRole(w) === 'OPERATING') && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                          Operating
                        </span>
                      )}
                      {user.wallets.some((w) => inferWalletRole(w) === 'INTERNAL_TRANSFER') && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                          PaySafe
                        </span>
                      )}
                      {user.wallets.some((w) => inferWalletRole(w) === 'STAKING_VAULT') && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/12 text-violet-700 dark:text-violet-300 border border-violet-500/20">
                          Staking
                        </span>
                      )}
                      {user.wallets.filter((w) => ['SAVINGS_VAULT', 'SHARED_POT', 'SHARED_BUDGET'].includes(inferWalletRole(w))).length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-500/12 text-teal-700 dark:text-teal-300 border border-teal-500/20">
                          +{user.wallets.filter((w) => ['SAVINGS_VAULT', 'SHARED_POT', 'SHARED_BUDGET'].includes(inferWalletRole(w))).length} Sub
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center justify-between gap-2 mt-auto pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedUserId(user.id);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View Profile
                  </button>
                  <button
                    type="button"
                    title={`Message ${user.name}`}
                    onClick={(e) => handleQuickMessage(user, e)}
                    className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="View transactions"
                    onClick={(e) => handleOpenTransactions(user.name, e)}
                    className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-[var(--color-orbi-accent)]/40 text-[var(--color-orbi-text-secondary)] transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </button>
                  {canFreeze && (
                    <button
                      type="button"
                      title={user.status === 'SUSPENDED' ? 'Restore account' : 'Freeze account'}
                      onClick={(e) => handleQuickFreeze(user, e)}
                      className={clsx(
                        'p-2 rounded-xl border transition-colors',
                        user.status === 'SUSPENDED'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-red-500/40 text-red-600 dark:text-red-400'
                      )}
                    >
                      {user.status === 'SUSPENDED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-5">User Profile</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Account Type</th>
                  <th className="py-3 px-4 text-right">Balance (USD eq.)</th>
                  <th className="py-3 px-4">Daily Usage</th>
                  <th className="py-3 px-4">KYC / Status</th>
                  <th className="py-3 px-4">Last Active</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {filtered.map((user) => {
                  const theme = resolveUserTierTheme(user.tier);
                  const usdBalance = sumWalletsUsd(user);
                  const usagePct = user.dailyLimit > 0 ? Math.min(100, Math.round((user.usedToday / user.dailyLimit) * 100)) : 0;

                  return (
                    <tr
                      key={user.id}
                      onClick={() => setSelectedUserId(user.id)}
                      className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className={clsx('w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0', theme.avatarBg)}>
                            {getInitials(user.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">
                              {user.name}
                            </div>
                            <CopyId value={user.id} />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="text-xs text-[var(--color-orbi-text)]">
                          <PiiRevealField
                            value={user.email}
                            maskedValue={maskEmail(user.email)}
                            fieldLabel="email"
                            targetId={user.id}
                          />
                        </div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] flex items-center gap-1">
                          {user.phone ? (
                            <PiiRevealField
                              value={user.phone}
                              maskedValue={maskPhone(user.phone)}
                              fieldLabel="phone"
                              targetId={user.id}
                            />
                          ) : '—'}
                          <span>· {user.country}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={clsx('px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', theme.softBadge)}>
                          {user.tier}
                        </span>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
                          {user.wallets.length} vault{user.wallets.length === 1 ? '' : 's'}
                          {user.wallets.some((w) => inferWalletRole(w) === 'INTERNAL_TRANSFER') ? ' · PaySafe' : ''}
                          {user.wallets.some((w) => inferWalletRole(w) === 'STAKING_VAULT') ? ' · Staking' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                        {formatMoney(usdBalance, 'USD')}
                      </td>
                      <td className="py-3.5 px-4 min-w-[140px]">
                        <div className="flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)] mb-1">
                          <span className="font-numeric">{formatMoney(user.usedToday, 'USD', true)}</span>
                          <span className="font-numeric">{usagePct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                          <div
                            className={clsx(
                              'h-full rounded-full transition-all',
                              usagePct >= 85 ? 'bg-red-500' : usagePct >= 65 ? 'bg-amber-500' : 'bg-[var(--color-orbi-accent)]'
                            )}
                            style={{ width: `${Math.max(3, usagePct)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusText status={user.kycStatus} />
                        <div className="mt-0.5"><StatusText status={user.status} className="text-[11px]" /></div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                        {formatRelativeTime(user.lastActiveAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Message customer"
                            onClick={(e) => handleQuickMessage(user, e)}
                            className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedUserId(user.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Profile
                          </button>
                          {canFreeze && (
                            <button
                              type="button"
                              title={user.status === 'SUSPENDED' ? 'Restore account' : 'Freeze account'}
                              onClick={(e) => handleQuickFreeze(user, e)}
                              className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-red-600 dark:text-red-400 hover:bg-red-500/10"
                            >
                              {user.status === 'SUSPENDED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Centered Wide User Profile Prompt Page */}
      <AnimatePresence>
        {selectedUser && (
          <UserDetailPanel
            key={`user-modal-${selectedUser.id}`}
            user={selectedUser}
            onClose={() => setSelectedUserId(null)}
            onOpenTransaction={(txId) => {
              setSelectedUserId(null);
              window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: txId } }));
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

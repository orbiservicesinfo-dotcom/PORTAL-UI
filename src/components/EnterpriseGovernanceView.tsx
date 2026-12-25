import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Eye,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  PlusCircle,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type { EnterpriseOrg, OrgLifecycleCase, OrgMember } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { resolveActorActivityRoute } from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { OrganizationProfileModal } from './EntityProfileModals';
import { RouteFlowCell } from './ui/RouteFlowCell';
import {
  getInitials,
  resolveActivityVisual,
  resolveOrgTierTheme,
  resolveStatusDotClass,
} from './ui/profileThemes';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type OrgTab = 'orgs' | 'activity' | 'cases';
type TierFilter = 'ALL' | EnterpriseOrg['tier'];
type LayoutMode = 'cards' | 'table';

export function EnterpriseGovernanceView({ initialSearch }: { initialSearch?: string }) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const [tab, setTab] = useState<OrgTab>('orgs');
  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('cards');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [search, setSearch] = useState(initialSearch || '');

  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'ADMIN';

  const canManageOrg = hasPermission('admin.user.manage') || hasPermission('institutional_account.write');
  const canMoveMoney = hasPermission('institutional_account.write') || hasPermission('wallet.credit') || hasPermission('wallet.debit');
  const canApprove = hasPermission('admin.approve');
  const canFreeze = hasPermission('admin.freeze') || hasPermission('user.freeze');

  const stats = useMemo(() => {
    const active = store.organizations.filter((o) => o.status === 'ACTIVE').length;
    const totalOrgBalances = store.orgWallets.reduce((s, w) => s + w.availableBalance, 0);
    const monthlyVol = store.organizations.reduce((s, o) => s + o.monthlyVolume, 0);
    const pendingCases = store.orgCases.filter((c) => c.status === 'PENDING').length;
    return { active, totalOrgBalances, monthlyVol, pendingCases };
  }, [store]);

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.organizations.filter((o) => {
      if (tierFilter !== 'ALL' && o.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q) ||
        o.registrationNumber.toLowerCase().includes(q) ||
        o.primaryAdmin.toLowerCase().includes(q) ||
        o.country.toLowerCase().includes(q)
      );
    });
  }, [store.organizations, tierFilter, search]);

  const orgActivities = useMemo(
    () =>
      store.actorActivities
        .filter((a) => a.actorType === 'ORGANIZATION')
        .filter((a) => {
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return (
            a.actorName.toLowerCase().includes(q) ||
            a.counterparty.toLowerCase().includes(q) ||
            a.reference.toLowerCase().includes(q)
          );
        }),
    [store.actorActivities, search]
  );

  const selectedOrg = selectedOrgId
    ? store.organizations.find((o) => o.id === selectedOrgId) || null
    : null;

  const selectedWallets = selectedOrg ? store.orgWallets.filter((w) => w.orgId === selectedOrg.id) : [];
  const selectedMembers = selectedOrg ? store.orgMembers.filter((m) => m.orgId === selectedOrg.id) : [];
  const selectedActivity = selectedOrg
    ? store.actorActivities.filter((a) => a.actorType === 'ORGANIZATION' && a.actorId === selectedOrg.id)
    : [];
  const selectedCases = selectedOrg
    ? store.orgCases.filter((c) => c.orgId === selectedOrg.id)
    : [];

  // ---------- Handlers ----------
  const handleRegisterOrg = async () => {
    const res = await openForm({
      title: 'Register organization account',
      description: 'Provisions a corporate treasury profile, primary operating wallet, and initial primary admin signer.',
      confirmLabel: 'Create Organization',
      fields: [
        { name: 'name', label: 'Organization Name', placeholder: 'e.g. Meridian Maritime Ltd', required: true },
        { name: 'registrationNumber', label: 'Registration / Tax Number', placeholder: 'REG-2026-8812', required: true },
        { name: 'country', label: 'Country (ISO-2)', defaultValue: 'US', required: true },
        {
          name: 'tier',
          label: 'Tier',
          type: 'select',
          options: [
            { label: 'Institutional', value: 'INSTITUTIONAL' },
            { label: 'Enterprise', value: 'ENTERPRISE' },
            { label: 'Growth', value: 'GROWTH' },
          ],
          required: true,
        },
        {
          name: 'currency',
          label: 'Primary Currency',
          type: 'select',
          options: [
            { label: 'USD', value: 'USD' },
            { label: 'EUR', value: 'EUR' },
            { label: 'GBP', value: 'GBP' },
          ],
          required: true,
        },
        { name: 'singleTxLimit', label: 'Single Tx Limit', type: 'number', defaultValue: '100000', required: true },
        { name: 'dailyLimit', label: 'Daily Limit', type: 'number', defaultValue: '500000', required: true },
        { name: 'primaryAdminName', label: 'Primary Admin Full Name', placeholder: 'Jane Doe', required: true },
        { name: 'primaryAdminEmail', label: 'Primary Admin Email', placeholder: 'jane@meridian.com', required: true },
        { name: 'treasuryPolicy', label: 'Quorum Policy', defaultValue: '2-of-2 Dual Control above $50k', required: true },
      ],
    });
    if (!res) return;
    const created = bankingActions.registerOrganization({
      name: res.name,
      registrationNumber: res.registrationNumber,
      country: res.country,
      tier: (res.tier as EnterpriseOrg['tier']) || 'ENTERPRISE',
      currency: res.currency || 'USD',
      singleTxLimit: Number(res.singleTxLimit) || 100_000,
      dailyLimit: Number(res.dailyLimit) || 500_000,
      primaryAdminName: res.primaryAdminName,
      primaryAdminEmail: res.primaryAdminEmail,
      treasuryPolicy: res.treasuryPolicy,
      actor,
      role,
    });
    toast('Organization onboarded', 'success', `${created.name} (${created.id}) created.`);
    setSelectedOrgId(created.id);
  };

  const editLimits = async (org: EnterpriseOrg) => {
    const form = await openForm({
      title: `Update limits — ${org.name}`,
      description: `Policy: ${org.treasuryPolicy}`,
      confirmLabel: 'Save Limits',
      fields: [
        { name: 'singleTxLimit', label: `Single transaction limit (${org.currency})`, type: 'number', required: true, defaultValue: String(org.singleTxLimit) },
        { name: 'dailyLimit', label: `Daily aggregate limit (${org.currency})`, type: 'number', required: true, defaultValue: String(org.dailyLimit) },
        { name: 'reason', label: 'Governance justification', type: 'textarea', required: true },
      ],
    });
    if (!form) return;
    bankingActions.updateOrgLimits(
      org.id,
      Number(form.singleTxLimit) || org.singleTxLimit,
      Number(form.dailyLimit) || org.dailyLimit,
      form.reason.trim(),
      actor,
      role
    );
    toast(`Updated limits for ${org.name}`, 'success', 'New transaction caps are active.');
  };

  const handleToggleOrgStatus = async (org: EnterpriseOrg) => {
    const nextStatus = org.status === 'ACTIVE' ? 'RESTRICTED' : 'ACTIVE';
    const res = await confirm({
      title: nextStatus === 'RESTRICTED' ? `Restrict ${org.name}` : `Restore ${org.name}`,
      description:
        nextStatus === 'RESTRICTED'
          ? 'Freezes all organization wallets and halts outbound treasury wires.'
          : 'Unfreezes all wallets and restores normal institutional transaction limits.',
      confirmLabel: nextStatus === 'RESTRICTED' ? 'Restrict Organization' : 'Restore Organization',
      tone: nextStatus === 'RESTRICTED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateOrganizationStatus(org.id, nextStatus, res.reason, actor, role);
    toast('Organization updated', nextStatus === 'ACTIVE' ? 'success' : 'warning', `${org.name} is now ${nextStatus.toLowerCase()}.`);
  };

  const handleOrgMoneyOp = async (org: EnterpriseOrg, direction: 'FUND' | 'DEBIT' | 'PAYOUT') => {
    const wallets = store.orgWallets.filter((w) => w.orgId === org.id);
    if (wallets.length === 0) return;
    const labels = {
      FUND: 'Fund operating account',
      DEBIT: 'Debit / reclaim balance',
      PAYOUT: 'Initiate outbound wire payout',
    };
    const res = await openForm({
      title: `${labels[direction]} — ${org.name}`,
      description: `Single tx cap: ${formatMoney(org.singleTxLimit, org.currency)}. Daily cap: ${formatMoney(org.dailyLimit, org.currency)}.`,
      confirmLabel: direction === 'FUND' ? 'Post Funding' : direction === 'PAYOUT' ? 'Send Payout' : 'Post Debit',
      tone: direction === 'FUND' ? 'primary' : direction === 'DEBIT' ? 'danger' : 'warning',
      fields: [
        {
          name: 'walletId',
          label: 'Account Wallet',
          type: 'select',
          options: wallets.map((w) => ({
            label: `${w.name} (${w.currency} · ${formatMoney(w.availableBalance, w.currency)})`,
            value: w.id,
          })),
          required: true,
        },
        { name: 'amount', label: 'Amount', type: 'number', placeholder: '25000.00', required: true },
        {
          name: 'counterparty',
          label: 'Counterparty / Beneficiary',
          placeholder: direction === 'FUND' ? 'Incoming Bank Wire' : 'Supplier / Beneficiary Account',
          required: true,
        },
        { name: 'reason', label: 'Audit Reference / Reason', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    const amount = Number(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Amount must exceed zero.');
      return;
    }
    bankingActions.adjustOrgWallet({
      orgId: org.id,
      walletId: res.walletId,
      direction,
      amount,
      counterparty: res.counterparty,
      reason: res.reason,
      actor,
      role,
    });
    toast(labels[direction], 'success', `${formatMoney(amount, org.currency)} posted on ${org.name}.`);
  };

  const handleAddMember = async (org: EnterpriseOrg) => {
    const res = await openForm({
      title: `Add authorized actor — ${org.name}`,
      description: 'Assigns role-based treasury permissions and per-transaction approval cap.',
      confirmLabel: 'Add Signer',
      fields: [
        { name: 'name', label: 'Full Name', placeholder: 'e.g. Laura Mendez', required: true },
        { name: 'email', label: 'Work Email', placeholder: 'l.mendez@company.com', required: true },
        {
          name: 'memberRole',
          label: 'Organization Role',
          type: 'select',
          options: [
            { label: 'Approver', value: 'APPROVER' },
            { label: 'Finance Maker', value: 'FINANCE_MAKER' },
            { label: 'Primary Admin', value: 'PRIMARY_ADMIN' },
            { label: 'Auditor (Read-Only)', value: 'AUDITOR' },
          ],
          required: true,
        },
        { name: 'approvalCap', label: `Approval Cap (${org.currency})`, type: 'number', defaultValue: '100000', required: true },
      ],
    });
    if (!res) return;
    bankingActions.addOrgMember({
      orgId: org.id,
      name: res.name,
      email: res.email,
      memberRole: (res.memberRole as OrgMember['role']) || 'FINANCE_MAKER',
      approvalCap: Number(res.approvalCap) || 0,
      actor,
      role,
    });
    toast('Actor added', 'success', `${res.name} added to ${org.name}.`);
  };

  const handleMemberToggle = async (member: OrgMember, patch: Partial<Pick<OrgMember, 'role' | 'status'>>) => {
    const actionLabel = patch.status === 'SUSPENDED' ? 'Suspend' : patch.status === 'ACTIVE' ? 'Restore' : 'Promote to Primary Admin';
    const res = await confirm({
      title: `${actionLabel} — ${member.name}`,
      description: `${member.email} · Current role: ${member.role.replace(/_/g, ' ')}`,
      confirmLabel: actionLabel,
      tone: patch.status === 'SUSPENDED' ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateOrgMember(member.id, patch, res.reason, actor, role);
    toast('Signer updated', 'success', `${member.name} updated.`);
  };

  const handleContactAdmin = async (org: EnterpriseOrg) => {
    const res = await openForm({
      title: `Message ${org.primaryAdmin}`,
      description: `Corporate outreach for ${org.name} (${org.registrationNumber}).`,
      confirmLabel: 'Send Message',
      fields: [
        { name: 'subject', label: 'Subject', placeholder: 'Treasury Limit / Compliance Review', required: true },
        { name: 'message', label: 'Message', type: 'textarea', placeholder: 'Write message to primary organization admin…', required: true },
      ],
    });
    if (!res) return;
    toast('Admin notified', 'success', `Logged outreach to ${org.primaryAdmin} (${org.name}).`);
  };

  const resolveCase = async (item: OrgLifecycleCase, decision: 'APPROVED' | 'REJECTED') => {
    const res = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} ${item.caseType.replace(/_/g, ' ')}`,
      description: `${item.orgName} — ${item.summary}`,
      confirmLabel: decision === 'APPROVED' ? 'Approve Case' : 'Reject Case',
      tone: decision === 'APPROVED' ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.resolveOrgCase(item.id, decision, res.reason, actor, role);
    toast(`${item.id} ${decision.toLowerCase()}`, 'success', item.orgName);
  };

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Organization Accounts"
        subtitle="Tier color-coded corporate & institutional directory with operating wallets, quorum signers, treasury limits, and centered profile controls."
        actions={
          <>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-organizations.csv',
                  ['ID', 'Name', 'Country', 'Tier', 'Members', 'Single Tx Limit', 'Daily Limit', 'MonthlyVol', 'Status'],
                  filteredOrgs.map((o) => [o.id, o.name, o.country, o.tier, o.memberCount, o.singleTxLimit, o.dailyLimit, o.monthlyVolume, o.status])
                )
              }
            />
            <button
              type="button"
              disabled={!canManageOrg}
              onClick={handleRegisterOrg}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Organization
            </button>
          </>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Active Organizations"
            value={<AnimatedNumber value={stats.active} format={(v) => String(Math.round(v))} />}
            meta={`of ${store.organizations.length} onboarded`}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Total Org Liquidity"
            value={<AnimatedNumber value={stats.totalOrgBalances} format={(v) => formatMoney(v, 'USD', true)} />}
            meta={`${store.orgWallets.length} operating & reserve wallets`}
            tone="accent"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Monthly B2B Volume"
            value={<AnimatedNumber value={stats.monthlyVol} format={(v) => formatMoney(v, 'USD', true)} />}
            meta="Enterprise & institutional rails"
            tone="success"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Lifecycle Cases"
            value={<AnimatedNumber value={stats.pendingCases} format={(v) => String(Math.round(v))} />}
            meta="Admin changes, recovery & budgets"
            tone={stats.pendingCases > 0 ? 'warning' : 'success'}
            onClick={() => setTab('cases')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="orgGovTabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'orgs', label: 'Organizations', count: store.organizations.length },
            { value: 'activity', label: 'Account Activity', count: orgActivities.length },
            { value: 'cases', label: 'Lifecycle Cases', count: stats.pendingCases },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'orgs' && (
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as TierFilter)}
              aria-label="Filter by organization tier"
              className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
            >
              <option value="ALL">All Tiers</option>
              <option value="INSTITUTIONAL">Institutional</option>
              <option value="ENTERPRISE">Enterprise</option>
              <option value="GROWTH">Growth</option>
            </select>
          )}
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search organization, admin, reg #…" />
          {tab === 'orgs' && (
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
          )}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {tab === 'orgs' && (
          layoutMode === 'cards' ? (
            <motion.div
              key="orgs-cards"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: ORBI_EASE }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {filteredOrgs.map((org) => {
                const theme = resolveOrgTierTheme(org.tier);
                const orgBal = store.orgWallets
                  .filter((w) => w.orgId === org.id)
                  .reduce((s, w) => s + w.availableBalance, 0);
                const orgWalletCount = store.orgWallets.filter((w) => w.orgId === org.id).length;
                const memberCount = store.orgMembers.filter((m) => m.orgId === org.id).length || org.memberCount;
                const dotClass = resolveStatusDotClass(org.status);

                return (
                  <div
                    key={org.id}
                    onClick={() => setSelectedOrgId(org.id)}
                    className="group rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/45 transition-all p-5 flex flex-col gap-4 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={clsx('px-2.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider', theme.softBadge)}>
                        {theme.label}
                      </span>
                      <StatusText status={org.status} />
                    </div>

                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={clsx('relative w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-bold tracking-tight shrink-0 shadow-xs', theme.avatarBg)}>
                        {getInitials(org.name)}
                        <span className={clsx('w-3 h-3 rounded-full border-2 border-[var(--color-orbi-surface)] absolute -bottom-0.5 -right-0.5', dotClass)} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] truncate group-hover:text-[var(--color-orbi-accent)] transition-colors">
                          {org.name}
                        </h3>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--color-orbi-text-muted)] truncate">
                          <Building2 className="w-3 h-3 shrink-0 opacity-75" />
                          <span className="font-mono truncate">{org.registrationNumber}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                          <span className="inline-flex items-center gap-1 truncate">
                            <ShieldCheck className="w-3 h-3 opacity-75 shrink-0" />
                            {org.primaryAdmin}
                          </span>
                          <span className="opacity-40">·</span>
                          <span className="inline-flex items-center gap-0.5 shrink-0">
                            <MapPin className="w-3 h-3 opacity-75" />
                            {org.country}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Total Liquidity</span>
                        <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                          {formatMoney(orgBal, org.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Single / Daily Cap</span>
                        <span className="font-numeric text-[var(--color-orbi-text-secondary)]">
                          {formatMoney(org.singleTxLimit, org.currency, true)} / {formatMoney(org.dailyLimit, org.currency, true)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--color-orbi-text-muted)]">Structure</span>
                        <span className="font-medium text-[var(--color-orbi-text)]">
                          {orgWalletCount} wallets · {memberCount} signers
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-auto pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrgId(org.id);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Org Profile
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveMoney}
                        title="Fund operating account"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOrgMoneyOp(org, 'FUND');
                        }}
                        className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 disabled:opacity-40 transition-colors"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canManageOrg}
                        title="Edit limits"
                        onClick={(e) => {
                          e.stopPropagation();
                          editLimits(org);
                        }}
                        className="p-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:border-[var(--color-orbi-accent)]/40 text-[var(--color-orbi-text-secondary)] disabled:opacity-40 transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          ) : (
            <motion.section
              key="orgs-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: ORBI_EASE }}
              className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3 px-5">Organization</th>
                      <th className="py-3 px-4">Tier / Country</th>
                      <th className="py-3 px-4">Signers</th>
                      <th className="py-3 px-4 text-right">Org Liquidity</th>
                      <th className="py-3 px-4 text-right">Single / Daily Cap</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {filteredOrgs.map((org) => {
                      const theme = resolveOrgTierTheme(org.tier);
                      const orgBal = store.orgWallets
                        .filter((w) => w.orgId === org.id)
                        .reduce((s, w) => s + w.availableBalance, 0);
                      const memberCount = store.orgMembers.filter((m) => m.orgId === org.id).length || org.memberCount;
                      return (
                        <tr
                          key={org.id}
                          onClick={() => setSelectedOrgId(org.id)}
                          className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                        >
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className={clsx('w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0', theme.avatarBg)}>
                                {getInitials(org.name)}
                              </div>
                              <div>
                                <div className="font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">
                                  {org.name}
                                </div>
                                <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                                  {org.id} · {org.registrationNumber}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={clsx('px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', theme.softBadge)}>
                              {org.tier}
                            </span>
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">{org.country} · {org.primaryAdmin}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--color-orbi-text)]">
                              <Users className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" /> {memberCount}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                            {formatMoney(orgBal, org.currency)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                            {formatMoney(org.singleTxLimit, org.currency, true)} / {formatMoney(org.dailyLimit, org.currency, true)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={org.status} /></td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedOrgId(org.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" /> View Profile
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  editLimits(org);
                                }}
                                disabled={!canManageOrg}
                                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-elevated)] disabled:opacity-40"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )
        )}

        {tab === 'activity' && (
          <motion.section
            key="orgs-activity"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            <div className="divide-y divide-[var(--color-orbi-border)]">
              {orgActivities.map((act) => {
                const visual = resolveActivityVisual(act.kind, act.direction);
                return (
                <div key={act.id} className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--color-orbi-surface-hover)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={clsx('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', visual.iconBgClass)}>
                      {act.direction === 'IN' ? (
                        <ArrowDownLeft className="w-4 h-4 shrink-0" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 shrink-0" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{act.actorName}</span>
                        <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', visual.badgeClass)}>
                          {visual.label}
                        </span>
                      </div>
                      <RouteFlowCell
                        route={resolveActorActivityRoute(act)}
                        inline
                        showCodes={false}
                        className="mt-1"
                      />
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                        {act.reference} · By {act.actor}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={clsx('text-sm font-semibold font-numeric', visual.amountClass)}>
                      {act.direction === 'IN' ? '+' : act.direction === 'OUT' ? '−' : ''}
                      {formatMoney(act.amount, act.currency)}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <StatusText status={act.status} />
                      <span className="text-[11px] text-[var(--color-orbi-text-muted)]">{formatRelativeTime(act.timestamp)}</span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </motion.section>
        )}

        {tab === 'cases' && (
          <motion.div
            key="orgs-cases"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="space-y-3"
          >
            {store.orgCases.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                    <CopyId value={c.id} />
                    <span>·</span>
                    <span>{c.caseType.replace(/_/g, ' ')}</span>
                    <span>·</span>
                    <StatusText status={c.status} />
                    <span>·</span>
                    <span>{formatDateTime(c.createdAt)}</span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{c.orgName}</div>
                  <div className="text-xs text-[var(--color-orbi-text-secondary)]">{c.summary}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedOrgId(c.orgId)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <Eye className="w-3.5 h-3.5" /> Profile
                  </button>
                  {c.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => resolveCase(c, 'REJECTED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => resolveCase(c, 'APPROVED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Wide Organization Profile Prompt Page */}
      <OrganizationProfileModal
        org={selectedOrg}
        wallets={selectedWallets}
        members={selectedMembers}
        activities={selectedActivity}
        cases={selectedCases}
        onClose={() => setSelectedOrgId(null)}
        onMoneyOp={handleOrgMoneyOp}
        onEditLimits={editLimits}
        onAddMember={handleAddMember}
        onMemberToggle={handleMemberToggle}
        onToggleStatus={handleToggleOrgStatus}
        onResolveCase={resolveCase}
        onContactAdmin={handleContactAdmin}
        permissions={{ canManageOrg, canMoveMoney, canFreeze, canApprove }}
      />
    </div>
  );
}

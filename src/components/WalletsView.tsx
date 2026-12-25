import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CreditCard,
  HandCoins,
  Lock,
  ShieldCheck,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import clsx from 'clsx';
import type { WalletVaultRole } from '../types';
import { bankingActions, ensureAgentWallets, useBankingStore } from '../lib/bankingStore';
import { getWalletDisplayName, inferWalletRole, WALLET_ROLE_META } from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { canBypassApprovals, canExportData, canViewInternalVaults, canViewPlatformMoney } from '../lib/rbac';
import { evaluateDualControl, requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import { ORBI_EASE, ORBI_SPRING, StaggerGroup, StaggerItem } from './ui/Motion';
import { UserWalletLedgerModal } from './UserWalletLedgerModal';
import { ActorWalletLedgerModal } from './ActorWalletLedgerModal';
import {
  CopyId,
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatMoney,
} from './ui/Primitives';

type WalletScope = 'ALL' | 'USER' | 'MERCHANT' | 'AGENT' | 'ORGANIZATION' | 'TREASURY';
type VaultRoleFilter = 'ALL' | 'OPERATING' | 'INTERNAL_TRANSFER' | 'STAKING_VAULT' | 'SUB_WALLET';

interface UnifiedWalletRow {
  uid: string;
  scope: Exclude<WalletScope, 'ALL'>;
  ownerId: string;
  ownerName: string;
  walletId: string;
  label: string;
  currency: string;
  available: number;
  held: number;
  status: string;
  reference: string;
  vaultRole?: WalletVaultRole;
  sourceTable?: 'platform_vaults' | 'wallets';
  isMaskedFromUser?: boolean;
  isRestrictedInternal?: boolean;
  apyPct?: number;
}

export function WalletsView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, toast } = useActionModal();

  const [scope, setScope] = useState<WalletScope>('ALL');
  const [vaultRoleFilter, setVaultRoleFilter] = useState<VaultRoleFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';
  const canSeeTreasury = canViewPlatformMoney(session?.role);
  const canSeeInternalVaults = canViewInternalVaults(session?.role);
  const canExport = canExportData(session?.role);
  const directAccess = canBypassApprovals(session?.role);
  const canUserCredit = hasPermission('wallet.credit');
  const canUserDebit = hasPermission('wallet.debit');
  const canUserMutate =
    canUserCredit ||
    canUserDebit ||
    hasPermission('wallet.freeze') ||
    hasPermission('user.freeze') ||
    hasPermission('admin.freeze') ||
    hasPermission('transaction.verify') ||
    hasPermission('transaction.reverse');
  const canCredit = canUserCredit || hasPermission('institutional_account.write');
  const canDebit = canUserDebit || hasPermission('institutional_account.write');

  const rows = useMemo<UnifiedWalletRow[]>(() => {
    const list: UnifiedWalletRow[] = [];

    for (const u of store.managedUsers) {
      for (const w of u.wallets) {
        const vRole = inferWalletRole(w);
        const meta = WALLET_ROLE_META[vRole];
        list.push({
          uid: `USER:${u.id}:${w.id}`,
          scope: 'USER',
          ownerId: u.id,
          ownerName: u.name,
          walletId: w.id,
          label: getWalletDisplayName(w),
          currency: w.currency,
          available: w.availableBalance,
          held: w.heldBalance,
          status: w.status,
          reference: w.ibanOrRef,
          vaultRole: vRole,
          sourceTable: w.sourceTable || meta.sourceTable,
          isMaskedFromUser: w.isMaskedFromUser ?? vRole === 'INTERNAL_TRANSFER',
          isRestrictedInternal: vRole === 'INTERNAL_TRANSFER' && !canSeeInternalVaults,
          apyPct: w.apyPct,
        });
      }
    }

    for (const m of store.merchants) {
      for (const w of m.wallets) {
        list.push({
          uid: `MERCHANT:${m.id}:${w.id}`,
          scope: 'MERCHANT',
          ownerId: m.id,
          ownerName: m.businessName,
          walletId: w.id,
          label: w.label,
          currency: w.currency,
          available: w.availableBalance,
          held: w.heldBalance,
          status: w.status,
          reference: w.accountRef,
        });
      }
    }

    for (const rawAgent of store.agents) {
      const ag = ensureAgentWallets(rawAgent);
      for (const w of ag.wallets ?? []) {
        list.push({
          uid: `AGENT:${ag.id}:${w.id}`,
          scope: 'AGENT',
          ownerId: ag.id,
          ownerName: ag.name,
          walletId: w.id,
          label: w.label,
          currency: w.currency,
          available: w.availableBalance,
          held: w.heldBalance,
          status: w.status,
          reference: w.accountRef,
        });
      }
    }

    for (const w of store.orgWallets) {
      const org = store.organizations.find((o) => o.id === w.orgId);
      list.push({
        uid: `ORGANIZATION:${w.orgId}:${w.id}`,
        scope: 'ORGANIZATION',
        ownerId: w.orgId,
        ownerName: org?.name || w.orgId,
        walletId: w.id,
        label: w.name,
        currency: w.currency,
        available: w.availableBalance,
        held: w.heldBalance,
        status: w.status,
        reference: w.ibanOrRef,
      });
    }

    if (canSeeTreasury) {
      for (const a of store.operationalAccounts) {
        list.push({
          uid: `TREASURY:${a.id}:${a.id}`,
          scope: 'TREASURY',
          ownerId: a.id,
          ownerName: a.bankPartner,
          walletId: a.id,
          label: a.name,
          currency: a.currency,
          available: a.availableBalance,
          held: a.pendingIn,
          status: a.status,
          reference: a.ibanMasked,
        });
      }
    }

    return list;
  }, [store.managedUsers, store.merchants, store.agents, store.orgWallets, store.organizations, store.operationalAccounts, canSeeTreasury, canSeeInternalVaults]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (scope !== 'ALL' && r.scope !== scope) return false;
      if (vaultRoleFilter !== 'ALL') {
        if (vaultRoleFilter === 'SUB_WALLET') {
          if (!r.vaultRole || !['SAVINGS_VAULT', 'SHARED_POT', 'SHARED_BUDGET', 'LINKED'].includes(r.vaultRole)) {
            return false;
          }
        } else if (r.vaultRole !== vaultRoleFilter) {
          return false;
        }
      }
      if (!q) return true;
      if (r.isRestrictedInternal) {
        return (
          r.ownerName.toLowerCase().includes(q) ||
          r.currency.toLowerCase().includes(q) ||
          (r.vaultRole || '').toLowerCase().includes(q) ||
          (r.sourceTable || '').toLowerCase().includes(q)
        );
      }
      return (
        r.ownerName.toLowerCase().includes(q) ||
        r.walletId.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q) ||
        r.currency.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        (r.vaultRole || '').toLowerCase().includes(q) ||
        (r.sourceTable || '').toLowerCase().includes(q)
      );
    });
  }, [rows, scope, vaultRoleFilter, search]);

  const totals = useMemo(() => {
    const visibleRows = rows.filter((r) => !r.isRestrictedInternal);
    const totalAvailable = visibleRows.reduce((s, r) => s + r.available, 0);
    const totalHeld = visibleRows.reduce((s, r) => s + r.held, 0);
    const frozenCount = visibleRows.filter((r) => r.status === 'FROZEN' || r.status === 'RESTRICTED').length;
    const visibleScopes = canSeeTreasury
      ? ['USER', 'MERCHANT', 'AGENT', 'ORGANIZATION', 'TREASURY']
      : ['USER', 'MERCHANT', 'AGENT', 'ORGANIZATION'];
    const byScope = visibleScopes.map((sc) => ({
      name: sc.charAt(0) + sc.slice(1).toLowerCase(),
      available: Math.round(visibleRows.filter((r) => r.scope === sc).reduce((s, r) => s + r.available, 0)),
      held: Math.round(visibleRows.filter((r) => r.scope === sc).reduce((s, r) => s + r.held, 0)),
    }));
    return { totalAvailable, totalHeld, frozenCount, byScope };
  }, [rows, canSeeTreasury]);

  const selected = rows.find((r) => r.uid === selectedUid) || null;

  const handleAdjust = async (row: UnifiedWalletRow, direction: 'CREDIT' | 'DEBIT') => {
    const values = await openForm({
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${row.ownerName}`,
      description: `Post an audited balance adjustment to ${row.label} (${row.currency}).`,
      confirmLabel: direction === 'CREDIT' ? 'Post Credit' : 'Post Debit',
      tone: direction === 'DEBIT' ? 'warning' : 'primary',
      fields: [
        { name: 'amount', label: `Amount (${row.currency})`, type: 'number', placeholder: '1000.00', required: true },
        { name: 'counterparty', label: 'Counterparty / Reference', type: 'text', placeholder: 'Treasury Adjustment', required: row.scope === 'ORGANIZATION' || row.scope === 'TREASURY', defaultValue: 'ORBI Treasury Control' },
        { name: 'reason', label: 'Audit reason', type: 'textarea', placeholder: 'Document business justification…', required: true },
      ],
    });
    if (!values) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Enter a valid positive amount', 'error');
      return;
    }

    const dc = evaluateDualControl({
      amount,
      currency: row.currency,
      role,
      directAccessFlag: directAccess,
      forceDualControl: row.scope === 'TREASURY' && amount >= 10000,
    });

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${formatMoney(amount, row.currency)}`,
      targetId: row.walletId,
    });
    if (!verified) {
      toast('MFA verification cancelled or invalid', 'warning', 'Adjustment was not submitted.');
      return;
    }

    if (dc.canDirectExecute) {
      const overrideReason = `[Tier 1 Direct · MFA Verified] ${values.reason}`;
      if (row.scope === 'USER') {
        bankingActions.adjustUserWallet({ userId: row.ownerId, walletId: row.walletId, direction, amount, reason: overrideReason, actor, role });
      } else if (row.scope === 'MERCHANT') {
        bankingActions.adjustMerchantWallet({ merchantId: row.ownerId, walletId: row.walletId, direction, amount, reason: overrideReason, actor, role });
      } else if (row.scope === 'ORGANIZATION') {
        bankingActions.adjustOrgWallet({
          orgId: row.ownerId,
          walletId: row.walletId,
          direction: direction === 'CREDIT' ? 'FUND' : 'DEBIT',
          amount,
          counterparty: values.counterparty || 'ORBI Treasury Control',
          reason: overrideReason,
          actor,
          role,
        });
      } else {
        bankingActions.recordAccountMovement({
          accountId: row.ownerId,
          type: direction === 'CREDIT' ? 'FUND' : 'PAYOUT',
          amount,
          counterparty: values.counterparty || 'ORBI Treasury Control',
          reason: overrideReason,
          actor,
          role,
        });
      }
      toast(
        `${direction === 'CREDIT' ? 'Credited' : 'Debited'} ${formatMoney(amount, row.currency)} directly`,
        'success',
        `${dc.rationale}`
      );
      return;
    }

    const delta = direction === 'CREDIT' ? amount : -amount;
    const isTreasury = row.scope === 'TREASURY';
    const approval = bankingActions.requestDualControlAction({
      category: isTreasury ? 'TREASURY_WITHDRAW' : 'WALLET_CREDIT',
      title: `${direction === 'CREDIT' ? 'Credit' : 'Debit'} ${row.ownerName} (${row.label})`,
      subtitle: `${row.scope} · ${row.reference} · Tier ${dc.tier}`,
      severity: 'CRITICAL',
      amount,
      currency: row.currency,
      checkerRequired: dc.requiredCheckers || 2,
      reason: `[Tier ${dc.tier} · $${dc.usdEquivalent.toLocaleString()} eq.] ${values.reason}`,
      actor,
      role,
      beforeSnapshot: {
        Entity: row.ownerName,
        Available: formatMoney(row.available, row.currency),
        Scope: row.scope,
      },
      afterSnapshot: {
        Entity: row.ownerName,
        Available: formatMoney(row.available + delta, row.currency),
        Counterparty: values.counterparty || 'ORBI Treasury Control',
      },
      executionPayload: {
        scope: row.scope,
        ownerId: row.ownerId,
        walletId: row.walletId,
        direction,
        accountId: row.ownerId,
        type: direction === 'CREDIT' ? 'FUND' : 'PAYOUT',
        counterparty: values.counterparty || 'ORBI Treasury Control',
      },
    });

    toast(
      `${direction === 'CREDIT' ? 'Credit' : 'Debit'} queued (Tier ${dc.tier})`,
      'success',
      `${approval.id} created — awaiting ${dc.requiredCheckers || 2} distinct checker signatures. ${dc.rationale}`
    );
  };

  const scopeIcon = (sc: UnifiedWalletRow['scope']) => {
    if (sc === 'USER') return <User className="w-3.5 h-3.5" />;
    if (sc === 'MERCHANT') return <Store className="w-3.5 h-3.5" />;
    if (sc === 'AGENT') return <HandCoins className="w-3.5 h-3.5" />;
    if (sc === 'ORGANIZATION') return <Building2 className="w-3.5 h-3.5" />;
    return <CreditCard className="w-3.5 h-3.5" />;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unified Wallets & Accounts"
        subtitle="Cross-entity view across consumer, merchant, organization, and treasury safeguarding wallets with audited balance adjustments."
        actions={
          <div className="flex items-center gap-2">
            {!canUserMutate && (
              <span
                title="You can inspect user wallets in read-only mode. Adjustments, holds, freezes, and reversals require a specialized role or admin-registry assignment."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-500/25 bg-slate-500/10 text-[11px] font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap"
              >
                <Lock className="w-3 h-3" /> Read-Only Access
              </span>
            )}
            <ExportButton
              disabled={!canExport}
              title={!canExport ? 'CSV export requires a banking/audit role or admin registry grant' : 'Downloads watermarked CSV & logs audit event'}
              onClick={() =>
                downloadCsv(
                  'orbi-unified-wallets.csv',
                  ['Scope', 'Owner', 'WalletID', 'Label', 'VaultRole', 'SourceTable', 'Currency', 'Available', 'Held', 'Status', 'Reference'],
                  filtered.map((r) =>
                    r.isRestrictedInternal
                      ? [r.scope, r.ownerName, 'PSF-••••', 'PaySafe Escrow Vault (Restricted)', r.vaultRole || '', r.sourceTable || '', r.currency, 'MASKED', 'MASKED', r.status, 'PSF-••••']
                      : [r.scope, r.ownerName, r.walletId, r.label, r.vaultRole || '', r.sourceTable || '', r.currency, r.available, r.held, r.status, r.reference]
                  ),
                  { actor, role, allowed: canExport }
                )
              }
            />
          </div>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Total Available Liquidity"
            value={formatMoney(totals.totalAvailable, 'USD', true)}
            meta={`${rows.length} unified accounts`}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Held / Ring-Fenced"
            value={formatMoney(totals.totalHeld, 'USD', true)}
            meta="Pending & safeguarding holds"
            tone="warning"
          />
        </StaggerItem>
        {canSeeTreasury ? (
          <StaggerItem>
            <MetricTile
              label="Treasury Accounts"
              value={store.operationalAccounts.length}
              meta="Bank & clearing pools"
              tone="accent"
            />
          </StaggerItem>
        ) : (
          <StaggerItem>
            <MetricTile
              label="Organizations"
              value={store.organizations.length}
              meta="Enterprise customer accounts"
              tone="accent"
            />
          </StaggerItem>
        )}
        <StaggerItem>
          <MetricTile
            label="Restricted / Frozen"
            value={totals.frozenCount}
            meta="Active compliance freezes"
            tone={totals.frozenCount > 0 ? 'danger' : 'success'}
          />
        </StaggerItem>
      </StaggerGroup>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Liquidity Distribution by Entity Scope</h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
              Nominal balances normalized for quick operational oversight
            </p>
          </div>
          <span className="text-xs text-[var(--color-orbi-text-muted)] font-numeric">
            {totals.byScope.length} pools
          </span>
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={totals.byScope} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-orbi-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => `$${(v / 1_000_000).toFixed(1)}M`}
                tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-orbi-surface)',
                  border: '1px solid var(--color-orbi-border)',
                  borderRadius: 12,
                  fontSize: 12,
                }}
                formatter={(val: any) => formatMoney(Number(val), 'USD')}
              />
              <Bar dataKey="available" name="Available" fill="var(--color-orbi-accent)" radius={[6, 6, 0, 0]} maxBarSize={54} />
              <Bar dataKey="held" name="Held" fill="var(--color-orbi-warning)" radius={[6, 6, 0, 0]} maxBarSize={54} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          value={scope}
          onChange={setScope}
          tabs={[
            { value: 'ALL', label: 'All Wallets', count: rows.length },
            { value: 'USER', label: 'Users', count: rows.filter((r) => r.scope === 'USER').length },
            { value: 'MERCHANT', label: 'Merchants', count: rows.filter((r) => r.scope === 'MERCHANT').length },
            { value: 'AGENT', label: 'Agents', count: rows.filter((r) => r.scope === 'AGENT').length },
            { value: 'ORGANIZATION', label: 'Organizations', count: rows.filter((r) => r.scope === 'ORGANIZATION').length },
            ...(canSeeTreasury
              ? [{ value: 'TREASURY' as const, label: 'Treasury', count: rows.filter((r) => r.scope === 'TREASURY').length }]
              : []),
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={vaultRoleFilter}
            onChange={(e) => setVaultRoleFilter(e.target.value as VaultRoleFilter)}
            aria-label="Filter by vault role"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
          >
            <option value="ALL">All Vault Roles</option>
            <option value="OPERATING">Operating (Orbi)</option>
            <option value="INTERNAL_TRANSFER">PaySafe Escrow Vault</option>
            <option value="STAKING_VAULT">Staking Vault</option>
            <option value="SUB_WALLET">Savings / Fungu / Mezani</option>
          </select>
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search owner, vault ID, role, ref…" />
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Owner / Wallet</th>
                <th className="py-3 px-4">Scope</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4 text-right">Available</th>
                <th className="py-3 px-4 text-right">Held</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
                    No wallets match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const restricted = Boolean(row.isRestrictedInternal);
                  return (
                  <tr
                    key={row.uid}
                    onClick={() => {
                      if (restricted) return;
                      setSelectedUid(row.uid);
                    }}
                    title={
                      restricted
                        ? 'PaySafe internal vault is masked. Requires a banking/transaction role (Super Admin, Admin, Audit, Accountant, Customer Care, Risk, Fraud, IT) or ledger.read from admin registry.'
                        : undefined
                    }
                    className={clsx(
                      'transition-colors',
                      restricted
                        ? 'opacity-85 cursor-not-allowed'
                        : 'hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer'
                    )}
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--color-orbi-text)] flex flex-wrap items-center gap-1.5">
                        <span>{row.ownerName}</span>
                        {row.vaultRole && (
                          <span className={clsx('px-1.5 py-0.5 rounded border text-[10px] font-semibold', WALLET_ROLE_META[row.vaultRole].badgeClass)}>
                            {WALLET_ROLE_META[row.vaultRole].shortLabel}
                          </span>
                        )}
                        {restricted ? (
                          <span
                            title="Requires a banking/transaction role or ledger.read via admin registry"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-500/25 text-[9px] font-semibold text-amber-700 dark:text-amber-300"
                          >
                            <Lock className="w-2.5 h-2.5" /> Restricted
                          </span>
                        ) : row.isMaskedFromUser ? (
                          <span
                            title="Hidden from end-user mobile app (display_mode: mask) — visible in Admin Audit"
                            className="px-1.5 py-0.5 rounded bg-slate-500/12 border border-slate-500/25 text-[9px] font-medium text-[var(--color-orbi-text-muted)]"
                          >
                            Admin-Only
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{restricted ? `PaySafe Escrow Vault (Restricted) · ${row.currency}` : `${row.label} · ${row.currency}`}</span>
                        {row.sourceTable && (
                          <span className="font-mono text-[10px] opacity-80">({row.sourceTable})</span>
                        )}
                        {!restricted && row.apyPct ? (
                          <span className="text-[10px] font-medium text-violet-600 dark:text-violet-400">
                            {row.apyPct}% APY
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-orbi-text-secondary)]">
                        {scopeIcon(row.scope)}
                        {row.scope.charAt(0) + row.scope.slice(1).toLowerCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {restricted ? (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--color-orbi-text-muted)]">
                          <Lock className="w-3 h-3" /> PSF-••••
                        </span>
                      ) : (
                        <CopyId value={row.reference} short />
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric font-medium text-[var(--color-orbi-text)]">
                      {restricted ? '••••••' : formatMoney(row.available, row.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text-muted)]">
                      {restricted ? '••••••' : formatMoney(row.held, row.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={row.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {restricted ? (
                        <button
                          type="button"
                          disabled
                          title="Requires a banking/transaction role (Super Admin, Admin, Audit, Accountant, Customer Care, Risk, Fraud, IT) or ledger.read from admin registry"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)] opacity-60 cursor-not-allowed whitespace-nowrap"
                        >
                          <Lock className="w-3 h-3" /> Restricted
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedUid(row.uid);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)] transition-colors whitespace-nowrap"
                        >
                          {row.scope === 'USER' || row.scope === 'MERCHANT' || row.scope === 'AGENT'
                            ? canUserMutate
                              ? 'Open Ledger'
                              : 'View Ledger'
                            : canCredit || canDebit
                              ? 'Manage'
                              : 'View'}
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full-Detail User Wallet Account & Ledger Modal */}
      <UserWalletLedgerModal
        userId={selected?.scope === 'USER' ? selected.ownerId : null}
        walletId={selected?.scope === 'USER' ? selected.walletId : null}
        onClose={() => setSelectedUid(null)}
      />

      {/* Full-Detail Agent & Merchant Wallet Account & Ledger Modal */}
      <ActorWalletLedgerModal
        actorType={selected?.scope === 'AGENT' || selected?.scope === 'MERCHANT' ? selected.scope : null}
        actorId={selected?.scope === 'AGENT' || selected?.scope === 'MERCHANT' ? selected.ownerId : null}
        walletId={selected?.scope === 'AGENT' || selected?.scope === 'MERCHANT' ? selected.walletId : null}
        onClose={() => setSelectedUid(null)}
      />

      {/* Centered Wide Prompt Page for Organization / Treasury Wallet Controls */}
      <AnimatePresence>
        {selected && selected.scope !== 'USER' && selected.scope !== 'AGENT' && selected.scope !== 'MERCHANT' && (
          <motion.div
            key="wallet-modal-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[3px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedUid(null);
            }}
          >
            <motion.div
              key={selected.uid}
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={ORBI_SPRING}
              className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Wallet className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                    <h2 className="text-lg font-semibold text-[var(--color-orbi-text)] truncate">{selected.ownerName}</h2>
                    <StatusText status={selected.status} />
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]">
                    <span>{selected.label}</span>
                    <span>·</span>
                    <span>{selected.scope}</span>
                    <span>·</span>
                    <CopyId value={selected.reference} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUid(null)}
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
                  aria-label="Close wallet dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] p-4">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Available Balance</div>
                    <div className="mt-1.5 text-2xl font-semibold font-numeric text-[var(--color-orbi-text)]">
                      {formatMoney(selected.available, selected.currency)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] p-4">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Held / Pending</div>
                    <div className="mt-1.5 text-2xl font-semibold font-numeric text-[var(--color-orbi-warning)]">
                      {formatMoney(selected.held, selected.currency)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!canCredit}
                    title={!canCredit ? 'Read-only: requires wallet.credit or institutional_account.write from admin registry' : undefined}
                    onClick={() => handleAdjust(selected, 'CREDIT')}
                    className={clsx(
                      'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap',
                      canCredit
                        ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                        : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                    )}
                  >
                    <ArrowDownLeft className="w-4 h-4" />
                    Credit Wallet
                  </button>
                  <button
                    type="button"
                    disabled={!canDebit}
                    title={!canDebit ? 'Read-only: requires wallet.debit or institutional_account.write from admin registry' : undefined}
                    onClick={() => handleAdjust(selected, 'DEBIT')}
                    className={clsx(
                      'inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-colors whitespace-nowrap',
                      canDebit
                        ? 'border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text)]'
                        : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                    )}
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    Debit Wallet
                  </button>
                </div>
                {!canCredit && !canDebit && (
                  <p className="text-xs text-[var(--color-orbi-text-muted)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Read-only view. Balance adjustments require a specialized role or admin-registry permission assignment.
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

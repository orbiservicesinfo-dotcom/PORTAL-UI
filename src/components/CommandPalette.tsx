import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  Building2,
  ClipboardCheck,
  FileSearch,
  GitPullRequestArrow,
  Globe2,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Lock,
  Search,
  ServerCog,
  ShieldCheck,
  Smartphone,
  Scale,
  Store,
  TrendingUp,
  Users,
  Wallet,
  ArrowRightLeft,
} from 'lucide-react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import type { ViewState } from '../types';
import { useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { canAccessView } from '../lib/rbac';
import { formatMoney } from './ui/Primitives';
import { ORBI_EASE } from './ui/Motion';

interface PaletteEntry {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  view: ViewState;
  params?: Record<string, string>;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ENTRIES: PaletteEntry[] = [
  { id: 'nav-dashboard', group: 'Workspaces', title: 'Executive Overview', subtitle: 'KPIs, liquidity, settlements, pending alerts', view: 'dashboard', icon: LayoutDashboard },
  { id: 'nav-platform-wealth', group: 'Workspaces', title: 'Platform Wealth & Revenue Sources', subtitle: 'Own equity vs safeguarded funds, revenue attribution by income source, balances', view: 'platform-wealth', icon: TrendingUp },
  { id: 'nav-analytics', group: 'Workspaces', title: 'Financial Evaluations & Analysis', subtitle: 'P&L ratios, safeguarding, rail cost efficiency, FX stress test', view: 'analytics', icon: BarChart3 },
  { id: 'nav-approvals', group: 'Workspaces', title: 'Approvals & Exceptions', subtitle: 'Dual-control maker–checker inbox', view: 'approvals', icon: ClipboardCheck },
  { id: 'nav-accounting', group: 'Workspaces', title: 'Accounting & General Ledger', subtitle: 'Chart of accounts, trial balance, journal entries, financial statements', view: 'accounting', params: { tab: 'coa' }, icon: BookOpenCheck },
  { id: 'nav-acc-ap', group: 'Accounting', title: 'Accounts Payable (AP)', subtitle: 'Vendor bills, aging schedule, approvals & GL payments', view: 'accounting', params: { tab: 'ap' }, icon: BookOpenCheck },
  { id: 'nav-acc-ar', group: 'Accounting', title: 'Accounts Receivable (AR)', subtitle: 'Customer invoices, aging buckets, partial & full receipts', view: 'accounting', params: { tab: 'ar' }, icon: BookOpenCheck },
  { id: 'nav-acc-recon', group: 'Accounting', title: 'Bank Reconciliation', subtitle: 'Statement feeds, auto-matching, adjustment journals & sign-off', view: 'accounting', params: { tab: 'reconciliation' }, icon: Scale },
  { id: 'nav-acc-assets', group: 'Accounting', title: 'Fixed Assets & Depreciation', subtitle: 'Asset register, SL/DDB schedules, monthly depreciation & disposals', view: 'accounting', params: { tab: 'assets' }, icon: BookOpenCheck },
  { id: 'nav-acc-budgets', group: 'Accounting', title: 'Budgets & Variance', subtitle: 'Annual/quarterly budgets vs live GL actuals and variance %', view: 'accounting', params: { tab: 'budgets' }, icon: BarChart3 },
  { id: 'nav-acc-tax', group: 'Accounting', title: 'Tax Compliance & Codes', subtitle: 'VAT/GST/sales tax rates, liabilities & filing summary', view: 'accounting', params: { tab: 'tax' }, icon: BookOpenCheck },
  { id: 'nav-acc-periods', group: 'Accounting', title: 'Fiscal Periods & Close', subtitle: 'Month-end checklist, period locks & closing entries', view: 'accounting', params: { tab: 'periods' }, icon: ClipboardCheck },
  { id: 'nav-acc-recurring', group: 'Accounting', title: 'Recurring Journals', subtitle: 'Automated schedules for rent, payroll, accruals & amortization', view: 'accounting', params: { tab: 'recurring' }, icon: BookOpenCheck },
  { id: 'nav-treasury', group: 'Workspaces', title: 'Treasury & Operational Accounts', subtitle: 'Safeguarding pools, Paysafe float, partner banks', view: 'treasury', icon: Landmark },
  { id: 'nav-financial-controls', group: 'Workspaces', title: 'Financial Controls & Emergency Lock', subtitle: 'Global kill switch, rail circuit breakers, velocity caps, liquidity stress test', view: 'financial-controls', icon: Lock },
  { id: 'nav-fx-desk', group: 'Workspaces', title: 'FX Treasury Desk', subtitle: 'Corridors, buy/sell margins, exposure limits', view: 'fx-desk', icon: Globe2 },
  { id: 'nav-escrow', group: 'Workspaces', title: 'Escrow & Disputes', subtitle: 'Escrow state machine, releases, refunds', view: 'escrow', icon: Scale },
  { id: 'nav-transactions', group: 'Workspaces', title: 'Transactions', subtitle: 'Live payment search, calendar filter, reversals, holds', view: 'transactions', icon: ArrowRightLeft },
  { id: 'nav-users', group: 'Workspaces', title: 'Users & Profiles', subtitle: 'Customer profiles, wallets, account activity, case file & RBAC controls', view: 'users', icon: Users },
  { id: 'nav-wallets', group: 'Workspaces', title: 'Wallets & Balances', subtitle: 'Customer, merchant, and system wallets', view: 'wallets', icon: Wallet },
  { id: 'nav-enterprise', group: 'Workspaces', title: 'Org Accounts', subtitle: 'Enterprise wallets, authorized signers, funding, payouts & cases', view: 'enterprise', icon: Building2 },
  { id: 'nav-merchants', group: 'Workspaces', title: 'Merchants', subtitle: 'Commercial merchants, clearing wallets, settlements, fees & onboarding', view: 'merchants', icon: Store },
  { id: 'nav-agents', group: 'Workspaces', title: 'Agents', subtitle: 'Field cash-in/out outlets, float liquidity, withdrawals & commissions', view: 'agents', icon: HandCoins },
  { id: 'nav-documents', group: 'Workspaces', title: 'Document Verification', subtitle: 'KYC/KYB document queue and review decisions', view: 'documents', icon: FileSearch },
  { id: 'nav-audit-exports', group: 'Workspaces', title: 'Audit Exports & Anomalies', subtitle: 'Signed evidence packages and security anomalies', view: 'audit-exports', icon: ShieldCheck },
  { id: 'nav-offline-gateway', group: 'Workspaces', title: 'Offline Gateway', subtitle: 'USSD, bank slips, and voucher confirmations', view: 'offline-gateway', icon: Smartphone },
  { id: 'nav-staging-protocol', group: 'Workspaces', title: 'Branch Handoffs', subtitle: 'Route escalations, info briefs, and file uploads from branches to regional hubs and HQ', view: 'staging-protocol', icon: GitPullRequestArrow },
  { id: 'nav-ops-runbooks', group: 'Workspaces', title: 'Ops Runbooks & DR', subtitle: 'Backup plans, restore drills, KMS key rotations', view: 'ops-runbooks', icon: ServerCog },
];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: ViewState, params?: Record<string, string>) => void;
}) {
  const store = useBankingStore();
  const { session, effectiveGrants } = useAuth();
  const role = session?.role;
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allowedNavEntries = useMemo(
    () => NAV_ENTRIES.filter((entry) => canAccessView(role, entry.view, effectiveGrants)),
    [role, effectiveGrants]
  );

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<PaletteEntry[]>(() => {
    const dynamic: PaletteEntry[] = [
      ...store.approvals.slice(0, 6).map((a) => ({
        id: `apr-${a.id}`,
        group: 'Approvals',
        title: a.title,
        subtitle: `${a.id} · ${a.status}${a.amount ? ` · ${formatMoney(a.amount, a.currency)}` : ''}`,
        view: 'approvals' as ViewState,
        params: { focus: a.id },
        icon: ClipboardCheck,
      })),
      ...store.glAccounts.slice(0, 10).map((g) => ({
        id: `gl-${g.code}`,
        group: 'General Ledger',
        title: `${g.code} — ${g.name}`,
        subtitle: `${g.accountClass} · ${formatMoney(g.balance, g.currency)}`,
        view: 'accounting' as ViewState,
        params: { search: g.code },
        icon: BookOpenCheck,
      })),
      ...store.operationalAccounts.map((acc) => ({
        id: `opa-${acc.id}`,
        group: 'Operational Accounts',
        title: `${acc.name} (${acc.code})`,
        subtitle: `${acc.bankPartner} · ${formatMoney(acc.availableBalance, acc.currency)}`,
        view: 'treasury' as ViewState,
        params: { focus: acc.id },
        icon: Landmark,
      })),
      ...store.escrows.map((e) => ({
        id: `esc-${e.id}`,
        group: 'Escrow',
        title: `${e.id} — ${e.title}`,
        subtitle: `${e.status} · ${formatMoney(e.amount, e.currency)}`,
        view: 'escrow' as ViewState,
        params: { focus: e.id },
        icon: Scale,
      })),
      ...store.organizations.map((org) => ({
        id: `org-${org.id}`,
        group: 'Enterprise Orgs',
        title: org.name,
        subtitle: `${org.tier} · ${org.country} · ${org.status}`,
        view: 'enterprise' as ViewState,
        params: { search: org.name },
        icon: Building2,
      })),
      ...store.fxCorridors.map((fx) => ({
        id: `fx-${fx.id}`,
        group: 'FX Corridors',
        title: fx.pair,
        subtitle: `Mid ${fx.midRate.toFixed(4)} · ${fx.provider} · ${fx.status}`,
        view: 'fx-desk' as ViewState,
        icon: Globe2,
      })),
      ...store.managedUsers.map((u) => ({
        id: `usr-${u.id}`,
        group: 'User Profiles',
        title: u.name,
        subtitle: `${u.id} · ${u.tier} · ${u.status} · ${u.email}`,
        view: 'users' as ViewState,
        icon: Users,
      })),
      ...store.portalTransactions.slice(0, 10).map((tx) => ({
        id: `tx-${tx.id}`,
        group: 'Transactions',
        title: `${tx.id} — ${tx.userName}`,
        subtitle: `${formatMoney(tx.amount, tx.currency)} · ${tx.rail} · ${tx.status}`,
        view: 'transactions' as ViewState,
        params: { search: tx.id },
        icon: ArrowRightLeft,
      })),
      ...store.merchants.map((m) => ({
        id: `mrc-${m.id}`,
        group: 'Merchants',
        title: m.businessName,
        subtitle: `${m.id} · ${m.category} · ${m.feeRateBps} bps · ${m.status}`,
        view: 'merchants' as ViewState,
        icon: Store,
      })),
      ...store.agents.map((a) => ({
        id: `agt-${a.id}`,
        group: 'Agents',
        title: `${a.name} (${a.agentCode})`,
        subtitle: `${a.region} · Float ${formatMoney(a.serviceFloat, a.currency)} · ${a.status}`,
        view: 'agents' as ViewState,
        icon: HandCoins,
      })),
    ];
    return [...allowedNavEntries, ...dynamic.filter((item) => canAccessView(role, item.view, effectiveGrants))];
  }, [store, allowedNavEntries, role, effectiveGrants]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allowedNavEntries;
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allItems, allowedNavEntries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        const item = filtered[activeIndex];
        onNavigate(item.view, item.params);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose, onNavigate]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: ORBI_EASE }}
          className="fixed inset-0 z-[95] flex items-start justify-center pt-[12vh] bg-slate-950/50 backdrop-blur-[3px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Global Command Search"
        >
          <motion.div
            key="cmd-dialog"
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="w-full max-w-2xl rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--color-orbi-border)]">
              <Search className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to workspace, GL account, approval, escrow, organization, FX pair…"
                className="flex-1 bg-transparent text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
              />
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-[var(--color-orbi-text-muted)] border border-[var(--color-orbi-border)] rounded-md">
                ESC
              </kbd>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-sm text-[var(--color-orbi-text-muted)]">
                  No matching workspaces, accounts, or records for “{query}”.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const isSelected = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onNavigate(item.view, item.params);
                        onClose();
                      }}
                      className={clsx(
                        'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                        isSelected
                          ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                          : 'text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]'
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0 opacity-80" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{item.title}</div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] truncate">
                          {item.group} · {item.subtitle}
                        </div>
                      </div>
                      {isSelected && <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
              <span>Use ↑↓ arrows to navigate, Enter to open</span>
              <span className="font-mono">⌘K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

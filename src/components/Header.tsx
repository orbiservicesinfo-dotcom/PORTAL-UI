import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Building2, ChevronDown, Eye, EyeOff, Lock, LogOut, Menu, Moon, Search, Settings, ShieldAlert, Sun } from 'lucide-react';
import type { SystemHealth, ViewState } from '../types';
import { useAuth } from '../lib/auth';
import { useBankingStore } from '../lib/bankingStore';
import { branchActions, getBranchShortLabel, useBranchStore } from '../lib/branchStore';
import { useTheme } from '../lib/theme';
import { canAccessView, filterAccessibleBranches, getOperationalTierLabel, ROLE_META } from '../lib/rbac';
import { toggleMaskBalances, useMaskBalances } from '../lib/displayPrefs';
import { OperatorAlertBell } from './OperatorAlertBell';
import { ProfileSettingsModal } from './ProfileSettingsModal';
import { ORBI_EASE } from './ui/Motion';

interface HeaderProps {
  activeView: ViewState;
  health: SystemHealth;
  onNavigate: (view: ViewState, params?: any) => void;
  onOpenCommand: () => void;
  onOpenMobileMenu: () => void;
}

const VIEW_LABELS: Record<ViewState, { section: string; label: string; tooltip?: string }> = {
  dashboard: { section: 'Command', label: 'Overview' },
  'platform-wealth': { section: 'Command', label: 'Platform Wealth' },
  analytics: { section: 'Command', label: 'Financial Analysis' },
  approvals: { section: 'Command', label: 'Approvals' },
  'feature-operations': { section: 'Command', label: 'Control Map' },
  accounting: { section: 'Platform Finance', label: 'General Ledger' },
  treasury: { section: 'Platform Finance', label: 'Treasury' },
  transactions: { section: 'Customer Services', label: 'Transactions' },
  wallets: { section: 'Customer Services', label: 'Wallets' },
  'fx-desk': { section: 'Platform Finance', label: 'FX Desk' },
  escrow: { section: 'Customer Services', label: 'Escrow' },
  wealth: { section: 'Customer Services', label: 'Wealth & Pots' },
  fees: { section: 'Platform Finance', label: 'Fees & Pricing' },
  reconciliation: { section: 'Platform Finance', label: 'Reconciliation' },
  autopilot: { section: 'Platform Finance', label: 'Autopilot' },
  users: { section: 'Customer Services', label: 'Users & Profiles' },
  enterprise: { section: 'Customer Services', label: 'Org Accounts' },
  merchants: { section: 'Customer Services', label: 'Merchants' },
  agents: { section: 'Customer Services', label: 'Agents' },
  'service-actors': { section: 'Customer Services', label: 'Merchants' },
  support: { section: 'Support & Comms', label: 'Support Cases' },
  'staging-protocol': {
    section: 'Support & Comms',
    label: 'Branch Handoffs',
    tooltip: 'Route escalations, info briefs, and file uploads from branches to regional hubs and HQ.',
  },
  'orbi-talk': { section: 'Support & Comms', label: 'Orbi Talk' },
  messaging: { section: 'Support & Comms', label: 'Messaging' },
  risk: { section: 'Risk & Compliance', label: 'Risk Intelligence' },
  'identity-cases': { section: 'Risk & Compliance', label: 'Identity Cases' },
  documents: { section: 'Risk & Compliance', label: 'Documents' },
  'audit-exports': { section: 'Risk & Compliance', label: 'Audit Exports' },
  logs: { section: 'Risk & Compliance', label: 'Audit Trail' },
  staff: { section: 'Administration', label: 'Staff & Roles' },
  branches: { section: 'Administration', label: 'Branches & Departments' },
  'config-studio': { section: 'Administration', label: 'Config Studio' },
  'financial-controls': { section: 'Platform Finance', label: 'Financial Controls' },
  providers: { section: 'Infrastructure', label: 'Routing' },
  gateway: { section: 'Infrastructure', label: 'Gateway Ops' },
  'offline-gateway': { section: 'Infrastructure', label: 'Offline Rails' },
  'ops-runbooks': { section: 'Infrastructure', label: 'DR Runbooks' },
  devops: { section: 'Infrastructure', label: 'System Health' },
};

export function Header({
  activeView,
  onNavigate,
  onOpenCommand,
  onOpenMobileMenu,
}: HeaderProps) {
  const { session, effectiveGrants, accessScope, logout } = useAuth();
  const { globalLock } = useBankingStore();
  const branchStore = useBranchStore();
  const accessibleBranches = filterAccessibleBranches(branchStore.branches, accessScope);
  const activeBranch = accessibleBranches.find((b) => b.id === branchStore.activeBranchId) || (accessibleBranches.length === 1 ? accessibleBranches[0] : null);
  const { theme, toggleTheme } = useTheme();
  const balancesHidden = useMaskBalances();
  const canOpenControls = canAccessView(session?.role, 'financial-controls', effectiveGrants);
  const canOpenBranches = canAccessView(session?.role, 'branches', effectiveGrants);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const crumb = VIEW_LABELS[activeView] || { section: 'ORBI Control', label: activeView };

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const roleMeta = session ? ROLE_META[session.role] : null;

  const initials = session?.user.name
    ? session.user.name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'OR';

  return (
    <>
    <header className="h-16 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]/88 backdrop-blur-md flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 shrink-0 sticky top-0 z-20">
      {/* Left: Mobile toggle + Animated Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
          aria-label="Open menu"
        >
          <Menu className="w-4 h-4" />
        </button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap"
          >
            <span className="hidden sm:inline text-[var(--color-orbi-text-muted)]">{crumb.section}</span>
            <span className="hidden sm:inline text-[var(--color-orbi-border-strong)]">/</span>
            <span
              title={(crumb as { tooltip?: string }).tooltip}
              className="font-semibold text-[var(--color-orbi-text)] truncate"
            >
              {crumb.label}
            </span>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Right: Branch Scope, Search, Theme, Alerts, Profile Popover */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {canOpenBranches && accessibleBranches.length > 0 && (
          <div className="hidden lg:flex items-center gap-1.5 h-9 px-2.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60">
            <Building2 className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
            {accessScope.canSwitchAllBranches || accessibleBranches.length > 1 ? (
              <select
                value={
                  branchStore.activeBranchId === 'ALL' && !accessScope.canSwitchAllBranches
                    ? accessibleBranches[0].id
                    : branchStore.activeBranchId
                }
                onChange={(e) => {
                  branchActions.setActiveBranchScope(e.target.value);
                }}
                title={
                  activeBranch
                    ? `${activeBranch.country} · ${activeBranch.region} · ${activeBranch.name}`
                    : 'HQ Global Scope — All Branches'
                }
                aria-label="Active branch scope"
                className="bg-transparent text-xs font-medium text-[var(--color-orbi-text)] focus:outline-none max-w-[165px] cursor-pointer"
              >
                {accessScope.canSwitchAllBranches && <option value="ALL">HQ · All Branches (Full Ops)</option>}
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {getBranchShortLabel(b)} — {b.code}
                  </option>
                ))}
              </select>
            ) : (
              <span
                title={`${accessibleBranches[0].country} · ${accessibleBranches[0].region} · ${accessibleBranches[0].name} (Branch-scoped access)`}
                className="text-xs font-medium text-[var(--color-orbi-text)] max-w-[165px] truncate"
              >
                {getBranchShortLabel(accessibleBranches[0])} — {accessibleBranches[0].code}
              </span>
            )}
          </div>
        )}
        <motion.button
          type="button"
          whileTap={{ scale: 0.985 }}
          onClick={onOpenCommand}
          className="hidden md:flex items-center gap-2.5 h-9 w-60 lg:w-72 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 text-xs text-[var(--color-orbi-text-muted)] hover:border-[var(--color-orbi-border-strong)] hover:text-[var(--color-orbi-text)] transition-colors"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1 text-left truncate">Quick search…</span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]">
            ⌘K
          </kbd>
        </motion.button>

        <button
          type="button"
          onClick={onOpenCommand}
          className="md:hidden p-2 rounded-xl text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
          aria-label="Open command search"
        >
          <Search className="w-4 h-4" />
        </button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={toggleMaskBalances}
          title={balancesHidden ? 'Show balances' : 'Hide balances'}
          aria-label={balancesHidden ? 'Show balances' : 'Hide balances'}
          aria-pressed={balancesHidden}
          className={`p-2 rounded-xl transition-colors ${
            balancesHidden
              ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
              : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={balancesHidden ? 'hidden' : 'shown'}
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.75 }}
              transition={{ duration: 0.14, ease: ORBI_EASE }}
              className="block"
            >
              {balancesHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={toggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label="Toggle color theme"
          className="p-2 rounded-xl text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ rotate: -25, opacity: 0, scale: 0.8 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 25, opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.15, ease: ORBI_EASE }}
              className="block"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        {canOpenControls && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => onNavigate('financial-controls')}
            title={globalLock.active ? 'Global Emergency Lock Active — Open controls' : 'Financial Controls & Emergency Lock'}
            aria-label="Financial Controls"
            className={
              globalLock.active
                ? 'inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-[var(--color-orbi-danger)]/12 text-[var(--color-orbi-danger)] text-xs font-semibold hover:bg-[var(--color-orbi-danger)]/20 transition-colors whitespace-nowrap shrink-0'
                : 'p-2 rounded-xl text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors'
            }
          >
            {globalLock.active ? (
              <>
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Locked</span>
              </>
            ) : (
              <Lock className="w-4 h-4" />
            )}
          </motion.button>
        )}

        <div className="p-1.5">
          <OperatorAlertBell onNavigate={onNavigate} />
        </div>

        {/* Profile / Role Switch Popover */}
        <div className="relative" ref={menuRef}>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors shrink-0"
            aria-label="Account menu"
          >
            <span className="w-6 h-6 rounded-full overflow-hidden bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-[10px] font-semibold ring-1 ring-[var(--color-orbi-border)] shrink-0">
              {session?.user.avatarUrl ? (
                <img
                  src={session.user.avatarUrl}
                  alt={session.user.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </span>
            <span className="hidden sm:inline text-xs font-medium text-[var(--color-orbi-text)] max-w-[110px] truncate">
              {session?.user.name?.split(' ')[0] || 'Account'}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </motion.button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.16, ease: ORBI_EASE }}
                className="absolute right-0 top-11 w-64 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden z-50"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setProfileOpen(true);
                  }}
                  className="w-full px-4 py-3.5 border-b border-[var(--color-orbi-border)] flex items-center gap-3 text-left hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                >
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-xs font-semibold ring-1 ring-[var(--color-orbi-border)] shrink-0">
                    {session?.user.avatarUrl ? (
                      <img
                        src={session.user.avatarUrl}
                        alt={session.user.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">
                      {session?.user.name}
                    </div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] truncate">
                      {session?.user.email}
                    </div>
                    {roleMeta && (
                      <div className="text-[11px] text-[var(--color-orbi-text-secondary)] truncate mt-0.5">
                        {roleMeta.label} · {getOperationalTierLabel(accessScope)}
                      </div>
                    )}
                  </div>
                </button>

                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setProfileOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
                  >
                    <Settings className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                    Account settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

    </header>
    <ProfileSettingsModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}

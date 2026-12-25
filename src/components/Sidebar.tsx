import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  BookOpenCheck,
  Bot,
  Boxes,
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileSearch,
  Fingerprint,
  GitPullRequestArrow,
  Globe2,
  HandCoins,
  Headphones,
  Landmark,
  LayoutDashboard,
  Lock,
  MessagesSquare,
  Network,
  Radio,
  Receipt,
  Scale,
  ServerCog,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Store,
  TerminalSquare,
  TrendingUp,
  Users,
  Wallet,
  WalletCards,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { ViewState } from '../types';
import { useAuth } from '../lib/auth';
import { useBankingStore } from '../lib/bankingStore';
import { useBranchStore } from '../lib/branchStore';
import { useOrbiTalkStore } from '../lib/orbiTalkStore';
import { useStagingStore } from '../lib/stagingStore';
import { canAccessView } from '../lib/rbac';
import { ORBI_EASE, ORBI_SPRING, OrbiLogoMark } from './ui/Motion';

interface SidebarProps {
  activeView: ViewState;
  activeTab?: string;
  onNavigate: (view: ViewState, params?: Record<string, string>) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  key?: string;
  view: ViewState;
  params?: Record<string, string>;
  label: string;
  tooltip?: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export function Sidebar({
  activeView,
  activeTab,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { session, effectiveGrants, canAccessBranch } = useAuth();
  const store = useBankingStore();
  const branchStore = useBranchStore();
  const orbiTalkStore = useOrbiTalkStore();
  const stagingStore = useStagingStore();

  const pendingApprovals = store.approvals.filter((a) => a.status === 'PENDING').length;
  const openDisputes = store.escrows.filter((e) => e.status === 'DISPUTED').length;
  const pendingDocs = store.documents.filter((d) => d.status === 'PENDING').length;
  const pendingOffline = store.offlineRequests.filter((r) => r.status === 'AWAITING_CONFIRMATION').length;
  const openAnomalies = store.securityAnomalies.filter((a) => a.status === 'OPEN').length;
  const pendingOrgCases = store.orgCases.filter((c) => c.status === 'PENDING').length;
  const pendingHqEscalations =
    branchStore.escalations.filter((e) => e.status === 'PENDING' && canAccessBranch(e.branchId)).length +
    (branchStore.promotions || []).filter(
      (p) =>
        p.status === 'PENDING_HQ_APPROVAL' &&
        (canAccessBranch(p.fromBranchId) || canAccessBranch(p.toBranchId))
    ).length;
  const pendingMerchantsCount =
    store.merchantSettlements.filter((s) => s.status === 'PENDING' || s.status === 'ON_HOLD').length +
    store.serviceAccessRequests.filter(
      (r) => r.status === 'PENDING' && (r.requestedRole === 'MERCHANT' || r.requestedRole === 'ENTERPRISE_API')
    ).length;
  const pendingAgentsCount =
    store.agents.filter((a) => a.serviceFloat < a.minFloat).length +
    store.commissions.filter((c) => c.actorType === 'AGENT' && (c.status === 'DISPUTED' || c.status === 'HELD')).length +
    store.serviceAccessRequests.filter((r) => r.status === 'PENDING' && r.requestedRole === 'AGENT').length;

  const openSupportCases = store.supportCases.filter((s) => s.status !== 'RESOLVED').length;
  const stagingAttentionCount = stagingStore.packets.filter(
    (p) =>
      p.status !== 'RESOLVED' &&
      p.status !== 'CLOSED' &&
      (canAccessBranch(p.originBranchId) ||
        canAccessBranch(p.currentOwnerBranchId) ||
        p.createdById === session?.user?.id)
  ).length;
  const orbiTalkAlerts =
    orbiTalkStore.campaigns.filter((c) => c.status === 'SCHEDULED').length +
    orbiTalkStore.dispatches.filter((d) => d.status === 'FAILED').length;
  const unreadMessages = store.operatorThreads.reduce((sum, t) => sum + t.unreadCount, 0);
  const pendingKyc = store.identityCases.filter((c) => c.status === 'PENDING' || c.status === 'IN_REVIEW').length;
  const openRiskAlerts = store.geoRiskAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length;

  const rawSections: NavSection[] = [
    {
      id: 'command',
      title: 'Command',
      items: [
        { view: 'dashboard', label: 'Overview', icon: LayoutDashboard },
        { view: 'platform-wealth', label: 'Platform Wealth', icon: TrendingUp },
        { view: 'analytics', label: 'Financial Analysis', icon: BarChart3 },
        { view: 'approvals', label: 'Approvals', icon: ClipboardCheck, count: pendingApprovals },
        { view: 'feature-operations', label: 'Control Map', icon: Boxes },
      ],
    },
    {
      id: 'banking',
      title: 'Platform Finance',
      items: [
        { key: 'accounting-coa', view: 'accounting', params: { tab: 'coa' }, label: 'General Ledger', icon: BookOpenCheck },
        { key: 'accounting-ap', view: 'accounting', params: { tab: 'ap' }, label: 'AP & AR', icon: Receipt },
        { key: 'accounting-recon', view: 'accounting', params: { tab: 'reconciliation' }, label: 'Reconciliation', icon: Scale },
        { key: 'accounting-assets', view: 'accounting', params: { tab: 'assets' }, label: 'Fixed Assets', icon: BriefcaseBusiness },
        { key: 'accounting-planning', view: 'accounting', params: { tab: 'budgets' }, label: 'Budgets & Tax', icon: BarChart3 },
        { key: 'accounting-close', view: 'accounting', params: { tab: 'periods' }, label: 'Fiscal Close', icon: ClipboardCheck },
        { view: 'treasury', label: 'Treasury', icon: Landmark },
        { view: 'fx-desk', label: 'FX Desk', icon: Globe2 },
        { view: 'fees', label: 'Fees & Pricing', icon: Receipt },
        {
          view: 'financial-controls',
          label: 'Financial Controls',
          icon: Lock,
          count:
            (store.globalLock.active ? 1 : 0) +
            store.railCircuitBreakers.filter((r) => r.status === 'HALTED').length,
        },
        { view: 'autopilot', label: 'Autopilot', icon: Bot },
      ],
    },
    {
      id: 'customers',
      title: 'Customer Services',
      items: [
        { view: 'users', label: 'Users & Profiles', icon: Users },
        { view: 'wallets', label: 'Wallets', icon: Wallet },
        { view: 'transactions', label: 'Transactions', icon: ArrowRightLeft },
        { view: 'escrow', label: 'Escrow', icon: Scale, count: openDisputes },
        { view: 'wealth', label: 'Wealth & Pots', icon: WalletCards },
        { view: 'enterprise', label: 'Org Accounts', icon: Building2, count: pendingOrgCases },
        { view: 'merchants', label: 'Merchants', icon: Store, count: pendingMerchantsCount },
        { view: 'agents', label: 'Agents', icon: HandCoins, count: pendingAgentsCount },
      ],
    },
  {
      id: 'support',
      title: 'Support & Comms',
      items: [
        { view: 'support', label: 'Support Cases', icon: Headphones, count: openSupportCases },
        {
          view: 'staging-protocol',
          label: 'Branch Handoffs',
          tooltip: 'Route escalations, info briefs, and file uploads from branches to regional hubs and HQ.',
          icon: GitPullRequestArrow,
          count: stagingAttentionCount,
        },
        { view: 'orbi-talk', label: 'Orbi Talk', icon: Radio, count: orbiTalkAlerts },
        { view: 'messaging', label: 'Messaging', icon: MessagesSquare, count: unreadMessages },
      ],
    },
    {
      id: 'risk',
      title: 'Risk & Compliance',
      items: [
        { view: 'risk', label: 'Risk Intelligence', icon: ShieldAlert, count: openRiskAlerts },
        { view: 'identity-cases', label: 'Identity Cases', icon: Fingerprint, count: pendingKyc },
        { view: 'documents', label: 'Documents', icon: FileSearch, count: pendingDocs },
        { view: 'audit-exports', label: 'Audit Exports', icon: ShieldCheck, count: openAnomalies },
        { view: 'logs', label: 'Audit Trail', icon: TerminalSquare },
      ],
    },
    {
      id: 'admin',
      title: 'Administration',
      items: [
        { view: 'staff', label: 'Staff & Roles', icon: BriefcaseBusiness },
        { view: 'branches', label: 'Branches & Depts', icon: Building2, count: pendingHqEscalations },
        { view: 'config-studio', label: 'Config Studio', icon: Settings },
      ],
    },
    {
      id: 'infra',
      title: 'Infrastructure',
      items: [
        { view: 'providers', label: 'Routing', icon: Network },
        { view: 'gateway', label: 'Gateway Ops', icon: CreditCard },
        { view: 'offline-gateway', label: 'Offline Rails', icon: Smartphone, count: pendingOffline },
        { view: 'ops-runbooks', label: 'DR Runbooks', icon: ServerCog },
        { view: 'devops', label: 'System Health', icon: Activity },
      ],
    },
  ];

  // Strictly filter sections and items by the authenticated role's domain access
  const sections: NavSection[] = session
    ? rawSections
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => canAccessView(session.role, item.view, effectiveGrants)),
        }))
        .filter((section) => section.items.length > 0)
    : [];

  // Expand primary accessible sections by default so key menus are immediately visible
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    command: true,
    banking: true,
    customers: true,
    support: true,
    risk: false,
    admin: false,
    infra: false,
  });

  // Auto-expand the section containing the active route
  useEffect(() => {
    const owner = sections.find((s) => s.items.some((i) => i.view === activeView));
    if (owner) {
      setOpenSections((prev) => (prev[owner.id] ? prev : { ...prev, [owner.id]: true }));
    }
  }, [activeView]);

  if (!session) return null;

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelect = (view: ViewState, params?: Record<string, string>) => {
    onNavigate(view, params);
    onCloseMobile();
  };

  const navContent = (isCollapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full bg-[var(--color-orbi-sidebar)] border-r border-[var(--color-orbi-border)]">
      {/* Brand Row */}
      <div
        className={clsx(
          'h-16 flex items-center shrink-0 border-b border-[var(--color-orbi-border)]',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-5'
        )}
      >
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left min-w-0 group"
        >
          {isCollapsed ? (
            <OrbiLogoMark className="h-[20px] transition-transform duration-200 group-hover:scale-105" />
          ) : (
            <>
              <OrbiLogoMark className="h-[26px] transition-transform duration-200 group-hover:scale-[1.03]" />
              <span className="h-4 w-px bg-[var(--color-orbi-border-strong)] shrink-0" />
              <span className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                Control
              </span>
            </>
          )}
        </button>
        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Collapsible Navigation */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-4 px-2.5 space-y-3">
        {sections.map((section) => {
          const isOpen = isCollapsed || openSections[section.id];
          const sectionCount = section.items.reduce((sum, item) => sum + (item.count || 0), 0);

          return (
            <div key={section.id}>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors rounded-lg"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span>{section.title}</span>
                    {!isOpen && sectionCount > 0 && (
                      <span className="font-numeric text-[10px] text-[var(--color-orbi-warning)]">
                        {sectionCount}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={clsx(
                      'w-3.5 h-3.5 shrink-0 transition-transform duration-200',
                      isOpen ? 'rotate-0 opacity-60' : '-rotate-90 opacity-45'
                    )}
                  />
                </button>
              )}

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.nav
                    key={`${section.id}-nav`}
                    initial={isCollapsed ? false : { height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={isCollapsed ? undefined : { height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: ORBI_EASE }}
                    className="overflow-hidden space-y-0.5 mt-0.5"
                  >
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const active = (() => {
                        if (item.view === 'accounting' && item.params?.tab) {
                          if (activeView === 'reconciliation') {
                            return item.params.tab === 'reconciliation';
                          }
                          if (activeView !== 'accounting') return false;
                          const tab = activeTab || 'coa';
                          if (item.params.tab === 'coa') return ['coa', 'journals', 'trial-balance', 'statements'].includes(tab);
                          if (item.params.tab === 'ap') return ['ap', 'ar'].includes(tab);
                          if (item.params.tab === 'budgets') return ['budgets', 'tax'].includes(tab);
                          if (item.params.tab === 'periods') return ['periods', 'recurring'].includes(tab);
                          return tab === item.params.tab;
                        }
                        return activeView === item.view;
                      })();
                      return (
                        <button
                          key={item.key || item.view}
                          type="button"
                          onClick={() => handleSelect(item.view, item.params)}
                          title={item.tooltip || (isCollapsed ? item.label : undefined)}
                          className={clsx(
                            'relative z-10 w-full flex items-center rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap group',
                            isCollapsed ? 'justify-center p-2.5' : 'justify-between px-2.5 py-2',
                            active
                              ? 'text-[var(--color-orbi-accent)]'
                              : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                          )}
                        >
                          {active && !isMobile && (
                            <motion.span
                              layoutId="sidebarActivePill"
                              transition={ORBI_SPRING}
                              className="absolute inset-0 rounded-xl bg-[var(--color-orbi-accent-glow)] -z-10"
                            />
                          )}
                          {active && isMobile && (
                            <span className="absolute inset-0 rounded-xl bg-[var(--color-orbi-accent-glow)] -z-10" />
                          )}
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={clsx(
                                'w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                                active ? 'text-[var(--color-orbi-accent)]' : 'opacity-70'
                              )}
                            />
                            {!isCollapsed && <span className="truncate">{item.label}</span>}
                          </span>
                          {!isCollapsed && typeof item.count === 'number' && item.count > 0 && (
                            <span
                              className={clsx(
                                'font-numeric text-[11px] font-medium shrink-0 ml-2',
                                active ? 'text-[var(--color-orbi-accent)]' : 'text-[var(--color-orbi-warning)]'
                              )}
                            >
                              {item.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </motion.nav>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {/* Minimal Footer (Desktop Collapse Toggle) */}
      {!isMobile && (
        <div className="hidden lg:block shrink-0 border-t border-[var(--color-orbi-border)] p-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={clsx(
              'w-full flex items-center rounded-xl py-2 text-xs font-medium text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors whitespace-nowrap',
              isCollapsed ? 'justify-center px-2' : 'justify-between px-3'
            )}
          >
            {!isCollapsed && <span>Collapse</span>}
            {isCollapsed ? <ChevronRight className="w-4 h-4 shrink-0" /> : <ChevronLeft className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={clsx(
          'hidden lg:block sticky top-0 h-dvh shrink-0 transition-[width] duration-200 ease-out',
          collapsed ? 'w-[68px]' : 'w-60'
        )}
      >
        {navContent(collapsed, false)}
      </aside>

      {/* Animated Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={ORBI_SPRING}
              className="relative w-64 max-w-[82vw] h-full shadow-2xl"
            >
              {navContent(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

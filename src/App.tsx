/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Lock, ShieldAlert } from 'lucide-react';
import { ORBI_EASE } from './components/ui/Motion';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { AuthPortal } from './components/AuthPortal';
import { FloatingMessenger } from './components/FloatingMessenger';
import { CommandPalette } from './components/CommandPalette';
import type { ViewState, SystemHealth } from './types';
import { api } from './lib/api';
import { normalizeHealth } from './lib/normalizers';
import { useAuth } from './lib/auth';
import { useBankingStore } from './lib/bankingStore';
import { canAccessView, getOperationalTierLabel, isHqOperationalView } from './lib/rbac';
import { DashboardView } from './components/DashboardView';
import { AccessBoundary } from './components/ui/AccessBoundary';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(() =>
    factory().catch(async () => {
      await new Promise((r) => setTimeout(r, 250));
      return factory();
    })
  );
}

class ViewErrorBoundary extends React.Component<
  { viewKey: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { viewKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unable to load workspace.' };
  }

  componentDidUpdate(prevProps: { viewKey: string }) {
    if (prevProps.viewKey !== this.props.viewKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[45vh] flex-col items-center justify-center gap-3 text-center px-6">
          <div className="text-base font-semibold text-[var(--color-orbi-text)]">
            Workspace refresh needed
          </div>
          <p className="text-xs text-[var(--color-orbi-text-muted)] max-w-md">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const PlatformWealthView = lazyWithRetry(() => import('./components/PlatformWealthView').then((m) => ({ default: m.PlatformWealthView })));
const FinancialAnalyticsView = lazyWithRetry(() => import('./components/FinancialAnalyticsView').then((m) => ({ default: m.FinancialAnalyticsView })));
const ApprovalsView = lazyWithRetry(() => import('./components/ApprovalsView').then((m) => ({ default: m.ApprovalsView })));
const AccountingView = lazyWithRetry(() => import('./components/AccountingView').then((m) => ({ default: m.AccountingView })));
const TreasuryAccountsView = lazyWithRetry(() => import('./components/TreasuryAccountsView').then((m) => ({ default: m.TreasuryAccountsView })));
const FxDeskView = lazyWithRetry(() => import('./components/FxDeskView').then((m) => ({ default: m.FxDeskView })));
const EscrowView = lazyWithRetry(() => import('./components/EscrowView').then((m) => ({ default: m.EscrowView })));
const EnterpriseGovernanceView = lazyWithRetry(() => import('./components/EnterpriseGovernanceView').then((m) => ({ default: m.EnterpriseGovernanceView })));
const AuditExportsView = lazyWithRetry(() => import('./components/AuditExportsView').then((m) => ({ default: m.AuditExportsView })));
const OfflineGatewayView = lazyWithRetry(() => import('./components/OfflineGatewayView').then((m) => ({ default: m.OfflineGatewayView })));
const DocumentReviewView = lazyWithRetry(() => import('./components/DocumentReviewView').then((m) => ({ default: m.DocumentReviewView })));
const OpsRunbooksView = lazyWithRetry(() => import('./components/OpsRunbooksView').then((m) => ({ default: m.OpsRunbooksView })));

const DevOpsView = lazyWithRetry(() => import('./components/DevOpsView').then((m) => ({ default: m.DevOpsView })));
const ProviderRoutingView = lazyWithRetry(() => import('./components/ProviderRoutingView').then((m) => ({ default: m.ProviderRoutingView })));
const ConfigStudioView = lazyWithRetry(() => import('./components/ConfigStudioView').then((m) => ({ default: m.ConfigStudioView })));
const TransactionsView = lazyWithRetry(() => import('./components/TransactionsView').then((m) => ({ default: m.TransactionsView })));
const LogsView = lazyWithRetry(() => import('./components/LogsView').then((m) => ({ default: m.LogsView })));
const UsersView = lazyWithRetry(() => import('./components/UsersView').then((m) => ({ default: m.UsersView })));
const WalletsView = lazyWithRetry(() => import('./components/WalletsView').then((m) => ({ default: m.WalletsView })));
const FeesView = lazyWithRetry(() => import('./components/FeesView').then((m) => ({ default: m.FeesView })));
const RiskView = lazyWithRetry(() => import('./components/RiskView').then((m) => ({ default: m.RiskView })));
const StaffManagementView = lazyWithRetry(() => import('./components/StaffManagementView').then((m) => ({ default: m.StaffManagementView })));
const BranchesView = lazyWithRetry(() => import('./components/BranchesView').then((m) => ({ default: m.BranchesView })));
const MerchantsView = lazyWithRetry(() => import('./components/MerchantsView').then((m) => ({ default: m.MerchantsView })));
const AgentsView = lazyWithRetry(() => import('./components/AgentsView').then((m) => ({ default: m.AgentsView })));
const GatewayOperationsView = lazyWithRetry(() => import('./components/GatewayOperationsView').then((m) => ({ default: m.GatewayOperationsView })));
const WealthOperationsView = lazyWithRetry(() => import('./components/WealthOperationsView').then((m) => ({ default: m.WealthOperationsView })));
const SupportCasesView = lazyWithRetry(() => import('./components/SupportCasesView').then((m) => ({ default: m.SupportCasesView })));
const StagingProtocolView = lazyWithRetry(() => import('./components/StagingProtocolView').then((m) => ({ default: m.StagingProtocolView })));
const IdentityCasesView = lazyWithRetry(() => import('./components/IdentityCasesView').then((m) => ({ default: m.IdentityCasesView })));
const MessagingCenterView = lazyWithRetry(() => import('./components/MessagingCenterView').then((m) => ({ default: m.MessagingCenterView })));
const OrbiTalkView = lazyWithRetry(() => import('./components/OrbiTalkView').then((m) => ({ default: m.OrbiTalkView })));
const AutopilotOpsView = lazyWithRetry(() => import('./components/AutopilotOpsView').then((m) => ({ default: m.AutopilotOpsView })));
const FeatureOperationsView = lazyWithRetry(() => import('./components/FeatureOperationsView').then((m) => ({ default: m.FeatureOperationsView })));
const FinancialControlsView = lazyWithRetry(() => import('./components/FinancialControlsView').then((m) => ({ default: m.FinancialControlsView })));

const VALID_VIEWS = new Set<ViewState>([
  'dashboard',
  'platform-wealth',
  'analytics',
  'approvals',
  'accounting',
  'treasury',
  'transactions',
  'wallets',
  'fx-desk',
  'escrow',
  'fees',
  'reconciliation',
  'autopilot',
  'enterprise',
  'merchants',
  'agents',
  'service-actors',
  'users',
  'support',
  'staging-protocol',
  'messaging',
  'orbi-talk',
  'staff',
  'branches',
  'wealth',
  'providers',
  'gateway',
  'offline-gateway',
  'risk',
  'identity-cases',
  'documents',
  'audit-exports',
  'logs',
  'feature-operations',
  'config-studio',
  'financial-controls',
  'ops-runbooks',
  'devops',
]);

function readHashView(): ViewState {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0] as ViewState;
  return VALID_VIEWS.has(raw) ? raw : 'dashboard';
}

export default function App() {
  const { isAuthenticated, session, effectiveGrants, accessScope } = useAuth();
  const { globalLock } = useBankingStore();
  const [activeView, setActiveView] = useState<ViewState>(() => readHashView());
  const [viewParams, setViewParams] = useState<Record<string, any>>({});
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [health, setHealth] = useState<SystemHealth>({
    status: 'healthy',
    uptime: 99.998,
    activeNodes: 142,
    lastDeployed: new Date().toISOString(),
    version: 'v4.12.0',
    activeCloud: 'Primary',
  });

  const navigate = useCallback((view: ViewState, params?: Record<string, any>) => {
    setActiveView(view);
    setViewParams(params || {});
    if (window.location.hash !== `#/${view}`) {
      window.location.hash = `#/${view}`;
    }
  }, []);

  useEffect(() => {
    const onHash = () => setActiveView(readHashView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Scroll to top cleanly when switching workspaces
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  // Global Cmd+K / Ctrl+K / '/' shortcut for command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (
        e.key === '/' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const checkHealth = () =>
      api.health
        .primary()
        .then((res: any) => setHealth(normalizeHealth(res)))
        .catch(() => {});
    checkHealth();
    const interval = window.setInterval(checkHealth, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleNavigate = (e: any) => {
      if (e.detail?.view) {
        const nextParams = e.detail?.search
          ? { search: e.detail.search }
          : e.detail?.params || {};
        navigate(e.detail.view, nextParams);
      }
    };
    window.addEventListener('app:navigate', handleNavigate);
    return () => window.removeEventListener('app:navigate', handleNavigate);
  }, [navigate]);

  const renderView = () => {
    if (session && !canAccessView(session.role, activeView, effectiveGrants)) {
      return <AccessBoundary role={session.role} grants={effectiveGrants} view={activeView} onNavigate={navigate} />;
    }
    switch (activeView) {
      case 'dashboard':
        return <DashboardView onNavigate={navigate} />;
      case 'platform-wealth':
        return <PlatformWealthView onNavigate={navigate} />;
      case 'analytics':
        return <FinancialAnalyticsView />;
      case 'approvals':
        return <ApprovalsView initialFocusId={viewParams.focus || viewParams.search} />;
      case 'accounting':
      case 'reconciliation':
        return (
          <AccountingView
            initialTab={activeView === 'reconciliation' ? (viewParams.tab || 'reconciliation') : viewParams.tab}
            initialSearch={viewParams.search}
            initialAction={viewParams.action}
          />
        );
      case 'treasury':
        return <TreasuryAccountsView initialFocusId={viewParams.focus} />;
      case 'fx-desk':
        return <FxDeskView />;
      case 'escrow':
        return <EscrowView />;
      case 'enterprise':
        return <EnterpriseGovernanceView initialSearch={viewParams.search} />;
      case 'audit-exports':
        return <AuditExportsView />;
      case 'offline-gateway':
        return <OfflineGatewayView />;
      case 'documents':
        return <DocumentReviewView />;
      case 'ops-runbooks':
        return <OpsRunbooksView />;
      case 'staff':
        return <StaffManagementView />;
      case 'branches':
        return <BranchesView initialTab={viewParams.tab} />;
      case 'merchants':
        return <MerchantsView initialTab={viewParams.tab} />;
      case 'agents':
        return <AgentsView initialTab={viewParams.tab} />;
      case 'service-actors':
        return viewParams.tab === 'agents' ? <AgentsView /> : <MerchantsView />;
      case 'gateway':
        return <GatewayOperationsView />;
      case 'wealth':
        return <WealthOperationsView />;
      case 'support':
        return (
          <SupportCasesView
            initialRelatedTransaction={viewParams.search}
            initialCaseId={viewParams.caseId}
            onNavigate={navigate}
          />
        );
      case 'staging-protocol':
        return (
          <StagingProtocolView
            initialPacketId={viewParams.packetId}
            onNavigate={navigate}
          />
        );
      case 'identity-cases':
        return <IdentityCasesView initialFocusId={viewParams.focus} initialSearch={viewParams.search} />;
      case 'feature-operations':
        return <FeatureOperationsView onNavigate={navigate} />;
      case 'messaging':
        return (
          <MessagingCenterView
            initialThreadId={viewParams.threadId}
            initialTab={viewParams.tab}
            onNavigate={navigate}
          />
        );
      case 'orbi-talk':
        return <OrbiTalkView initialTab={viewParams.tab} />;
      case 'autopilot':
        return <AutopilotOpsView initialSearch={viewParams.search} />;
      case 'devops':
        return <DevOpsView health={health} />;
      case 'users':
        return <UsersView initialUserId={viewParams.userId} initialSearch={viewParams.search} />;
      case 'wallets':
        return <WalletsView />;
      case 'providers':
        return <ProviderRoutingView />;
      case 'fees':
        return <FeesView />;
      case 'config-studio':
        return <ConfigStudioView />;
      case 'financial-controls':
        return <FinancialControlsView initialTab={viewParams.tab} />;
      case 'transactions':
        return <TransactionsView initialSearch={viewParams.search} />;
      case 'logs':
        return <LogsView initialSearch={viewParams.search} />;
      case 'risk':
        return <RiskView initialFocusId={viewParams.focus} initialSearch={viewParams.search} />;
      default:
        return <DashboardView onNavigate={navigate} />;
    }
  };

  if (!isAuthenticated) {
    return (
      <motion.div
        key="auth-shell"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25, ease: ORBI_EASE }}
      >
        <AuthPortal />
      </motion.div>
    );
  }

  return (
    <motion.div
      key="app-shell"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.28, ease: ORBI_EASE }}
      className="flex min-h-screen w-full bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]"
    >
      <Sidebar
        activeView={activeView}
        activeTab={viewParams.tab}
        onNavigate={navigate}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-screen">
        <Header
          activeView={activeView}
          health={health}
          onNavigate={navigate}
          onOpenCommand={() => setCommandOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {globalLock.active && (
          <div className="border-b border-[var(--color-orbi-danger)]/35 bg-[var(--color-orbi-danger)]/[0.08] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--color-orbi-danger)] min-w-0">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="font-semibold whitespace-nowrap">Global Emergency Lock Active</span>
              <span className="hidden md:inline text-[var(--color-orbi-text-secondary)] truncate">
                · {globalLock.incidentRef} · {globalLock.affectedScopes.length} scopes halted until authorized admin unlocks
              </span>
            </div>
            {activeView !== 'financial-controls' && canAccessView(session?.role, 'financial-controls', effectiveGrants) && (
              <button
                type="button"
                onClick={() => navigate('financial-controls')}
                className="font-semibold text-[var(--color-orbi-danger)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Review lock controls
              </button>
            )}
          </div>
        )}

        {session && !accessScope.isHqFullAccess && isHqOperationalView(activeView) && (
          <div className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 px-4 sm:px-6 lg:px-8 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--color-orbi-text-secondary)] min-w-0">
              <Lock className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
              <span className="truncate">
                <strong className="font-semibold text-[var(--color-orbi-text)]">{getOperationalTierLabel(accessScope)}</strong>
                {' · '}HQ operational controls on this workspace are read-only for branch-scoped accounts.
              </span>
            </div>
            {canAccessView(session.role, 'branches', effectiveGrants) && (
              <button
                type="button"
                onClick={() => navigate('branches', { tab: 'escalations' })}
                className="font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Request HQ action
              </button>
            )}
          </div>
        )}

        <div className="flex-1 px-4 sm:px-6 lg:px-8 pt-6 pb-12">
          <div className="w-full max-w-[1520px] mx-auto">
            <ViewErrorBoundary viewKey={activeView}>
              <Suspense
                fallback={
                  <div className="flex min-h-[45vh] items-center justify-center gap-2.5 text-sm text-[var(--color-orbi-text-muted)]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--color-orbi-accent)]" />
                    Loading workspace…
                  </div>
                }
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeView}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: ORBI_EASE }}
                  >
                    {renderView()}
                  </motion.div>
                </AnimatePresence>
              </Suspense>
            </ViewErrorBoundary>
          </div>
        </div>
      </main>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={navigate}
      />

      <FloatingMessenger onNavigate={navigate} />
    </motion.div>
  );
}

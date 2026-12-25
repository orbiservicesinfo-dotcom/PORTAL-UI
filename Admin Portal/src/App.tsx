/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useState, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { AuthPortal } from './components/AuthPortal';
import { FloatingMessenger } from './components/FloatingMessenger';
import { ViewState, SystemHealth } from './types';
import { motion, AnimatePresence } from 'motion/react';
import { api } from './lib/api';
import { normalizeHealth } from './lib/normalizers';
import { useAuth } from './lib/auth';

const DashboardView = lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const DevOpsView = lazy(() => import('./components/DevOpsView').then((m) => ({ default: m.DevOpsView })));
const ProviderRoutingView = lazy(() => import('./components/ProviderRoutingView').then((m) => ({ default: m.ProviderRoutingView })));
const ConfigStudioView = lazy(() => import('./components/ConfigStudioView').then((m) => ({ default: m.ConfigStudioView })));
const TransactionsView = lazy(() => import('./components/TransactionsView').then((m) => ({ default: m.TransactionsView })));
const LogsView = lazy(() => import('./components/LogsView').then((m) => ({ default: m.LogsView })));
const UsersView = lazy(() => import('./components/UsersView').then((m) => ({ default: m.UsersView })));
const WalletsView = lazy(() => import('./components/WalletsView').then((m) => ({ default: m.WalletsView })));
const FeesView = lazy(() => import('./components/FeesView').then((m) => ({ default: m.FeesView })));
const RiskView = lazy(() => import('./components/RiskView').then((m) => ({ default: m.RiskView })));
const StaffManagementView = lazy(() => import('./components/StaffManagementView').then((m) => ({ default: m.StaffManagementView })));
const ServiceActorsView = lazy(() => import('./components/ServiceActorsView').then((m) => ({ default: m.ServiceActorsView })));
const GatewayOperationsView = lazy(() => import('./components/GatewayOperationsView').then((m) => ({ default: m.GatewayOperationsView })));
const WealthOperationsView = lazy(() => import('./components/WealthOperationsView').then((m) => ({ default: m.WealthOperationsView })));
const SupportCasesView = lazy(() => import('./components/SupportCasesView').then((m) => ({ default: m.SupportCasesView })));
const IdentityCasesView = lazy(() => import('./components/IdentityCasesView').then((m) => ({ default: m.IdentityCasesView })));
const MessagingCenterView = lazy(() => import('./components/MessagingCenterView').then((m) => ({ default: m.MessagingCenterView })));
const AutopilotOpsView = lazy(() => import('./components/AutopilotOpsView').then((m) => ({ default: m.AutopilotOpsView })));
const FeatureOperationsView = lazy(() => import('./components/FeatureOperationsView').then((m) => ({ default: m.FeatureOperationsView })));

export default function App() {
  const { isAuthenticated } = useAuth();
  const [activeView, setActiveView] = useState<ViewState>('dashboard');
  const [viewParams, setViewParams] = useState<any>({});
  
  const [health, setHealth] = useState<SystemHealth>({
    status: 'degraded',
    uptime: 0,
    activeNodes: 0,
    lastDeployed: new Date().toISOString(),
    version: '...',
    activeCloud: 'Primary'
  });

  useEffect(() => {
    const checkHealth = () => api.health.primary()
      .then((res: any) => {
        setHealth(normalizeHealth(res));
      })
      .catch((err) => {
        // Silently handle backend absence in preview environment
        console.info("Running in preview mode - Health check backend unavailable");
      });
    checkHealth();
    const interval = window.setInterval(checkHealth, 30000);
    return () => window.clearInterval(interval);
  }, []);

  React.useEffect(() => {
    const handleNavigate = (e: any) => {
      if (e.detail?.view) {
        setActiveView(e.detail.view);
        if (e.detail?.search) {
          setViewParams({ search: e.detail.search });
        } else {
        setViewParams(e.detail?.params || {});
        }
      }
    };
    window.addEventListener('app:navigate', handleNavigate);
    return () => window.removeEventListener('app:navigate', handleNavigate);
  }, []);

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'staff':
        return <StaffManagementView />;
      case 'service-actors':
        return <ServiceActorsView />;
      case 'gateway':
        return <GatewayOperationsView />;
      case 'wealth':
        return <WealthOperationsView />;
      case 'support':
        return <SupportCasesView initialRelatedTransaction={viewParams.search} />;
      case 'identity-cases':
        return <IdentityCasesView />;
      case 'feature-operations':
        return <FeatureOperationsView onNavigate={setActiveView} />;
      case 'messaging':
        return <MessagingCenterView />;
      case 'autopilot':
        return <AutopilotOpsView initialSearch={viewParams.search} />;
      case 'devops':
        return <DevOpsView health={health} />;
      case 'users':
        return <UsersView />;
      case 'wallets':
        return <WalletsView />;
      case 'providers':
        return <ProviderRoutingView />;
      case 'fees':
        return <FeesView />;
      case 'config-studio':
        return <ConfigStudioView />;
      case 'transactions':
        return <TransactionsView initialSearch={viewParams.search} />;
      case 'logs':
        return <LogsView initialSearch={viewParams.search} />;
      case 'risk':
        return <RiskView />;
      default:
        // Placeholder for other views (Users, Transactions, etc.)
        return (
          <div className="flex flex-col items-center justify-center h-96 text-center">
            <div className="w-12 h-12 rounded-full border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex items-center justify-center mb-4 text-[var(--color-orbi-text-muted)] text-xl font-display">
              {activeView.charAt(0).toUpperCase()}
            </div>
            <h2 className="text-xl font-medium text-white mb-2 capitalize">{activeView.replace('-', ' ')}</h2>
            <p className="text-[var(--color-orbi-text-muted)] max-w-sm">
              This module is currently connected to the live API but the interface panel is being loaded.
            </p>
          </div>
        );
    }
  };

  return (
    !isAuthenticated ? <AuthPortal /> :
    <div className="flex h-screen bg-[var(--color-orbi-bg)] overflow-hidden text-[var(--color-orbi-text)]">
      <Sidebar activeView={activeView} onNavigate={setActiveView} />
      
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        <Header health={health} onNavigate={(view, params) => {
          setActiveView(view);
          setViewParams(params || {});
        }} />
        
        <div className="flex-1 overflow-y-auto p-4 md:p-6 2xl:p-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="orbi-wide-shell w-full max-w-[1760px] mx-auto"
            >
              <Suspense fallback={<div className="flex min-h-[45vh] items-center justify-center text-sm text-[var(--color-orbi-text-muted)]">Loading secure workspace…</div>}>
                {renderView()}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <FloatingMessenger onNavigate={(view, params) => {
        setActiveView(view);
        setViewParams(params || {});
      }} />
    </div>
  );
}

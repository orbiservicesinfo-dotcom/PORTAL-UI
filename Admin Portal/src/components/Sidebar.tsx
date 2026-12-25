import React from 'react';
import { 
  LayoutDashboard, 
  Users, 
  ArrowRightLeft, 
  Wallet, 
  Building2, 
  Receipt, 
  ShieldAlert, 
  Fingerprint,
  TerminalSquare, 
  Settings,
  Activity,
  MessageSquare,
  Network,
  BriefcaseBusiness,
  Store,
  CreditCard,
  WalletCards,
  Headphones,
  Bot,
  MessagesSquare,
  Boxes,
} from 'lucide-react';
import { ViewState } from '../types';
import { useAuth, RequirePermission, RequireRole } from '../lib/auth';
import clsx from 'clsx';

interface SidebarProps {
  activeView: ViewState;
  onNavigate: (view: ViewState) => void;
}

export function Sidebar({ activeView, onNavigate }: SidebarProps) {
  const { session } = useAuth();
  
  if (!session) return null;

  return (
    <aside className="w-64 bg-[var(--color-orbi-sidebar)] border-r border-[var(--color-orbi-border)] h-screen flex flex-col pt-6 pb-4">
      {/* Brand */}
      <div className="px-6 mb-8 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[var(--color-orbi-accent)] to-[var(--color-orbi-accent-light)] flex items-center justify-center text-black font-bold italic shadow-[0_0_15px_rgba(212,175,55,0.3)]">
          O
        </div>
        <span className="font-display font-medium text-xl tracking-tight text-[var(--color-orbi-text)]">
          ORBI <span className="font-light opacity-60 uppercase text-xs tracking-widest ml-1 font-sans">Financial OS</span>
        </span>
      </div>

      <div className="flex-1 overflow-y-auto w-full">
        {/* COMMAND & OVERVIEW */}
        <div className="px-4 text-[10px] uppercase tracking-[0.2em] text-[var(--color-orbi-text-muted)] font-semibold mb-2">
          Platform Operations
        </div>
        <nav className="px-3 space-y-0.5 mb-6">
          <button onClick={() => onNavigate('dashboard')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'dashboard' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
            <LayoutDashboard className="w-4 h-4" /><span>Overview</span>
          </button>
          <button onClick={() => onNavigate('feature-operations')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'feature-operations' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
            <Boxes className="w-4 h-4" /><span>Feature Operations</span>
          </button>
          
          <RequirePermission permission="transaction.view">
            <button onClick={() => onNavigate('transactions')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'transactions' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <ArrowRightLeft className="w-4 h-4" /><span>Money Movement</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="transaction.view">
            <button onClick={() => onNavigate('autopilot')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'autopilot' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Bot className="w-4 h-4" /><span>Autopilot Queue</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="wallet.read">
            <button onClick={() => onNavigate('wallets')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'wallets' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Wallet className="w-4 h-4" /><span>Wallets & Ledger</span>
            </button>
          </RequirePermission>
          
          <RequirePermission permission="user.read">
            <button onClick={() => onNavigate('users')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'users' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Users className="w-4 h-4" /><span>Users & Accounts</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="user.read">
            <button onClick={() => onNavigate('support')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'support' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Headphones className="w-4 h-4" /><span>Case Desk</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="user.read">
            <button onClick={() => onNavigate('messaging')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'messaging' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <MessagesSquare className="w-4 h-4" /><span>Customer Messaging</span>
            </button>
          </RequirePermission>

          <RequireRole roles={['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE']}>
            <button onClick={() => onNavigate('staff')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'staff' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <BriefcaseBusiness className="w-4 h-4" /><span>Staff & HR</span>
            </button>
          </RequireRole>

          <RequirePermission permission="user.read">
            <button onClick={() => onNavigate('service-actors')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'service-actors' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Store className="w-4 h-4" /><span>Merchants & Agents</span>
            </button>
          </RequirePermission>

          <RequireRole roles={['SUPER_ADMIN', 'ADMIN', 'AUDIT', 'ACCOUNTANT', 'RISK_OFFICER']}>
            <button onClick={() => onNavigate('wealth')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'wealth' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <WalletCards className="w-4 h-4" /><span>Wealth Operations</span>
            </button>
          </RequireRole>
        </nav>

        {/* GOVERNANCE & NETWORK */}
        <div className="px-4 text-[10px] uppercase tracking-[0.2em] text-[var(--color-orbi-text-muted)] font-semibold mb-2 mt-4">
          Governance & Network
        </div>
        <nav className="px-3 space-y-0.5 mb-6">
          <RequirePermission permission="provider.read">
            <button onClick={() => onNavigate('providers')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'providers' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Network className="w-4 h-4" /><span>Provider Routing</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="transaction.view">
            <button onClick={() => onNavigate('gateway')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'gateway' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <CreditCard className="w-4 h-4" /><span>Gateway Ops</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="config.fx.read">
            <button onClick={() => onNavigate('fees')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'fees' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Receipt className="w-4 h-4" /><span>Fees & FX</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="admin.audit.read">
            <button onClick={() => onNavigate('logs')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'logs' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <TerminalSquare className="w-4 h-4" /><span>Audit Logs</span>
            </button>
          </RequirePermission>

          <RequirePermission permission="admin.audit.read">
            <button onClick={() => onNavigate('risk')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'risk' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <ShieldAlert className="w-4 h-4" /><span>Risk & Compliance</span>
            </button>
          </RequirePermission>

          <RequireRole roles={['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT', 'RISK_OFFICER']}>
            <button onClick={() => onNavigate('identity-cases')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'identity-cases' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Fingerprint className="w-4 h-4" /><span>Identity Cases</span>
            </button>
          </RequireRole>
        </nav>

        {/* INFRASTRUCTURE & CONFIG - Restricted to SUPER_ADMIN / IT */}
        <RequireRole roles={['SUPER_ADMIN', 'IT']}>
          <div className="px-4 text-[10px] uppercase tracking-[0.2em] text-[var(--color-orbi-text-muted)] font-semibold mb-2 mt-4">
            Infrastructure
          </div>
          <nav className="px-3 space-y-0.5">
            <button onClick={() => onNavigate('config-studio')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'config-studio' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Settings className="w-4 h-4" /><span>Config Studio</span>
            </button>
            <button onClick={() => onNavigate('devops')} className={clsx("w-full flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200", activeView === 'devops' ? "bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]")}>
              <Activity className="w-4 h-4" /><span>Platform Ops (Logs)</span>
            </button>
          </nav>
        </RequireRole>
      </div>

      {/* User Profile */}
      <div className="mx-6 mt-6 pt-6 border-t border-[var(--color-orbi-border)]">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-full bg-zinc-200 border border-zinc-300 flex items-center justify-center text-xs font-semibold text-zinc-800">
            {session.user.name.substring(0,2).toUpperCase()}
          </div>
          <div className="flex flex-col text-left">
            <span className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{session.user.name}</span>
            <span className="text-[10px] uppercase text-[var(--color-orbi-text-muted)]">{session.role.replace('_', ' ')}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

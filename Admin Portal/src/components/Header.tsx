import React from 'react';
import { Search, ShieldCheck, LogOut } from 'lucide-react';
import { SystemHealth } from '../types';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { OperatorAlertBell } from './OperatorAlertBell';
import { ViewState } from '../types';

interface HeaderProps {
  health: SystemHealth;
  onNavigate: (view: ViewState, params?: any) => void;
}

export function Header({ health, onNavigate }: HeaderProps) {
  const { session, logout } = useAuth();

  return (
    <header className="h-20 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]/50 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-10">
      <div className="flex items-center w-96 relative">
        <Search className="w-4 h-4 text-[var(--color-orbi-text-muted)] absolute left-3" />
        <input 
          type="text" 
          placeholder="Search TXIDs, Users, or Wallets... (Press '/')"
          className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-md pl-10 pr-4 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] focus:ring-1 focus:ring-[var(--color-orbi-accent)] transition-all placeholder:text-zinc-600"
        />
      </div>

      <div className="flex items-center space-x-4">
        <div className="flex items-center space-x-2 text-xs font-mono bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-full px-3 py-1">
          <div className={clsx("w-2 h-2 rounded-full", health.status === 'healthy' ? 'bg-[var(--color-orbi-success)] animate-pulse' : 'bg-[var(--color-orbi-danger)]')} />
          <span className="text-[var(--color-orbi-text-muted)]">API:</span>
          <span className="text-[var(--color-orbi-text)]">{health.status.toUpperCase()}</span>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-full px-3 py-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
          <span className="text-[var(--color-orbi-text-muted)]">Auth:</span>
          <span className="text-[var(--color-orbi-success)]">Active</span>
        </div>

        <div className="flex items-center space-x-4">
          <OperatorAlertBell onNavigate={onNavigate} />
          
          <div className="h-6 w-px bg-[var(--color-orbi-border)]" />
          
          <button
            onClick={logout}
            className="flex items-center space-x-2 text-sm text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)] transition-colors"
            title={session ? `Logout ${session.user.email}` : 'Logout'}
          >
            <span>{session?.role || 'Staff'}</span>
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

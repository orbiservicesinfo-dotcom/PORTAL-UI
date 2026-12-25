import React, { useState, useEffect } from 'react';
import { Wallet, Search, Filter, ShieldCheck, Lock, Unlock, AlertTriangle, ArrowUpRight, ArrowDownRight, Share2, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { normalizeWallet, toArray } from '../lib/normalizers';

export function WalletsView() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  
  const [wallets, setWallets] = useState<any[]>([]);
  const [selectedWallet, setSelectedWallet] = useState<any | null>(null);
  const [isActing, setIsActing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchWallets = (silent = false) => {
    if (!hasPermission('wallet.read')) return;

    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    api.finance.wallets()
       .then(res => {
         setWallets(toArray(res).map(normalizeWallet));
         setError(null);
         setLastUpdated(new Date());
       })
       .catch(err => {
         setError('Integrations mode: Backend unavailable');
         if (!silent) setWallets([]);
       })
       .finally(() => {
         if (silent) setIsRefreshing(false);
         else setIsLoading(false);
       });
  };

  useEffect(() => {
    fetchWallets();
  }, [hasPermission]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchWallets(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [hasPermission]);

  if (!hasPermission('wallet.read')) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have the required permissions to view ledger wallets.</p>
      </div>
    );
  }

  const filteredWallets = wallets.filter(w => {
    if (filterType !== 'all' && w.type !== filterType.toUpperCase()) return false;
    if (search && !w.id.toLowerCase().includes(search.toLowerCase()) &&
        !w.ownerId.toLowerCase().includes(search.toLowerCase()) &&
        !w.entity?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const currencies: string[] = Array.from(new Set(wallets.map(w => String(w.currency || '').toUpperCase()))).filter(Boolean) as string[];

  const getTotalBalance = (currency: string) => {
    return wallets.filter(w => w.currency?.toUpperCase() === currency.toUpperCase() && w.type !== 'SYSTEM' && w.type !== 'PROVIDER').reduce((sum, w) => sum + (w.balance || 0), 0);
  };

  const getFrozenBalance = (currency: string) => {
    return wallets.filter(w => w.currency?.toUpperCase() === currency.toUpperCase() && (w.isLocked || w.status !== 'ACTIVE')).reduce((sum, w) => sum + (w.balance || 0), 0);
  };

  const getCurrencySymbol = (currency: string) => {
    switch (currency.toUpperCase()) {
      case 'USD': return '$';
      case 'EUR': return '€';
      case 'GBP': return '£';
      case 'JPY': return '¥';
      default: return '';
    }
  };

  const handleWalletLockToggle = async (wallet: any) => {
    if (!hasPermission('wallet.freeze') && !hasPermission('wallet.update')) return;
    const action = wallet.isLocked || wallet.status !== 'ACTIVE' ? 'unlock' : 'lock';
    const reason = window.prompt(`Reason to ${action} wallet ${wallet.id}?`);
    if (!reason) return;
    setIsActing(true);
    try {
      if (action === 'lock') {
        await api.finance.lockWallet(wallet.id, { reason });
      } else {
        await api.finance.unlockWallet(wallet.id, { reason });
      }
      fetchWallets(true);
    } catch (err: any) {
      setError(err?.message || `Unable to ${action} wallet`);
    } finally {
      setIsActing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <Wallet className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            <span>Wallets & Assets</span>
          </h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-[var(--color-orbi-text-muted)]">Ledger balances, system accounts, and custody parameters.</p>
            {isRefreshing && (
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] inline-flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                syncing silently
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-fade-in">
        {currencies.length === 0 ? (
          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 md:col-span-3 text-center text-[var(--color-orbi-text-muted)] font-mono text-sm py-12">
            No active currencies detected in ledger data.
          </div>
        ) : (
          <>
            {currencies.map(curr => (
              <div key={curr} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 relative overflow-hidden group">
                <div className="absolute -right-4 -bottom-4 w-20 h-20 bg-[var(--color-orbi-accent)]/5 rounded-full blur-2xl"></div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mb-2 z-10 relative">Total Consumer {curr}</div>
                <div className="text-2xl font-light text-[var(--color-orbi-text)] font-mono tracking-tight z-10 relative">
                  {getCurrencySymbol(curr)}{getTotalBalance(curr).toLocaleString(undefined, { minimumFractionDigits: 2 })} <span className="text-xs text-[var(--color-orbi-text-muted)]">{getCurrencySymbol(curr) ? '' : curr}</span>
                </div>
              </div>
            ))}
            <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 relative overflow-hidden group border-l-2 border-l-[var(--color-orbi-warning)]">
               <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mb-2 z-10 relative">Frozen Ledger Balances</div>
               <div className="text-xl font-light text-[var(--color-orbi-text)] font-mono tracking-tight z-10 relative space-y-1">
                 {currencies.map(curr => {
                   const frozen = getFrozenBalance(curr);
                   if (frozen === 0) return null;
                   return (
                     <div key={curr} className="text-sm flex justify-between">
                       <span className="text-[var(--color-orbi-text-muted)]">{curr} Frozen:</span>
                       <span>{getCurrencySymbol(curr)}{frozen.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                     </div>
                   );
                 }).filter(Boolean).length === 0 ? (
                   <span className="text-2xl font-light text-white/50">$0.00</span>
                 ) : (
                   currencies.map(curr => {
                     const frozen = getFrozenBalance(curr);
                     if (frozen === 0) return null;
                     return (
                       <div key={curr} className="flex justify-between items-center bg-black/20 px-2.5 py-1.5 rounded border border-[var(--color-orbi-border)]">
                         <span className="text-xs text-[var(--color-orbi-text-muted)]">{curr} FROZEN</span>
                         <span className="text-sm font-semibold">{getCurrencySymbol(curr)}{frozen.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                       </div>
                     );
                   })
                 )}
               </div>
            </div>
          </>
        )}
      </div>

      <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl mt-8">
        <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[#1D1D20] flex items-center justify-between">
          <div className="flex items-center gap-4 w-96 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-orbi-text-muted)]" />
            <input 
              type="text" 
              placeholder="Search Wallet ID, Owner Ref, Name..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-md pl-9 pr-4 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors text-[var(--color-orbi-text)] placeholder:text-zinc-600 font-mono"
            />
          </div>
          <div className="flex items-center gap-3">
            <Filter className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
            <select 
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-xs rounded-md px-3 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors uppercase tracking-widest font-semibold"
            >
              <option value="all">All Ledgers</option>
              <option value="system">System Only</option>
              <option value="consumer">Consumer Only</option>
              <option value="provider">Provider Custody</option>
            </select>
          </div>
        </div>

        <table className="w-full text-left bg-[var(--color-orbi-surface)]">
          <thead className="bg-[#141416] text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] border-b border-[var(--color-orbi-border)]">
            <tr>
              <th className="px-6 py-4 font-normal">Wallet & Reference</th>
              <th className="px-6 py-4 font-normal">Classification</th>
              <th className="px-6 py-4 font-normal">Status & Security</th>
              <th className="px-6 py-4 font-normal text-right">Ledger Balance</th>
              <th className="px-6 py-4 font-normal text-right">Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-[var(--color-orbi-text-muted)]">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[var(--color-orbi-accent)]" />
                  <span className="text-xs uppercase tracking-widest">Loading Ledger...</span>
                </td>
              </tr>
            ) : error && wallets.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <AlertTriangle className="w-6 h-6 mx-auto mb-2 text-[var(--color-orbi-danger)]" />
                  <span className="text-sm text-[var(--color-orbi-danger)] font-mono">{error}</span>
                </td>
              </tr>
            ) : filteredWallets.map(wallet => (
              <tr key={wallet.id} onClick={() => setSelectedWallet(wallet)} className={clsx("hover:bg-white/[0.02] transition-colors cursor-pointer", selectedWallet?.id === wallet.id && "bg-[var(--color-orbi-accent-glow)]")}>
                <td className="px-6 py-5">
                  <div className="font-mono text-[var(--color-orbi-accent)] text-xs hover:underline mb-1 w-max">{wallet.id}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--color-orbi-text)] text-sm">{wallet.entity}</span>
                    <span className="text-[10px] text-[var(--color-orbi-text-muted)] bg-white/5 px-1.5 py-0.5 rounded font-mono">
                      {wallet.ownerId}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <span className={clsx(
                    "text-[10px] px-2 py-0.5 rounded border uppercase tracking-widest font-bold",
                    wallet.type === 'SYSTEM' ? "bg-purple-500/10 text-purple-400 border-purple-500/20" :
                    wallet.type === 'PROVIDER' ? "bg-blue-500/10 text-blue-400 border-blue-500/20" :
                    "bg-zinc-500/10 text-[var(--color-orbi-text-muted)] border-zinc-500/20"
                  )}>
                    {wallet.type}
                  </span>
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <span className={clsx(
                      "text-[10px] uppercase font-bold tracking-widest flex items-center gap-1",
                      wallet.status === 'ACTIVE' ? "text-[var(--color-orbi-success)]" : "text-[var(--color-orbi-danger)]"
                    )}>
                      {wallet.status === 'ACTIVE' ? <ShieldCheck className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {wallet.status}
                    </span>
                    <div className="w-px h-3 bg-[var(--color-orbi-border)]"/>
                    {wallet.isLocked ? (
                      <div className="flex items-center gap-1 text-[var(--color-orbi-warning)] text-[10px] uppercase font-bold tracking-widest">
                        <Lock className="w-3.5 h-3.5" /> Locked
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 text-[var(--color-orbi-text-muted)] text-[10px] uppercase font-bold tracking-widest">
                        <Unlock className="w-3.5 h-3.5" /> Open
                      </div>
                    )}
                  </div>
                </td>
                <td className="px-6 py-5 text-right font-mono">
                  <div className="text-lg text-[var(--color-orbi-text)]">
                    {wallet.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })} <span className="text-xs text-[var(--color-orbi-text-muted)] ml-1">{wallet.currency}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-right">
                  {hasPermission('wallet.freeze') || hasPermission('wallet.update') ? (
                    <button
                      disabled={isActing}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleWalletLockToggle(wallet);
                      }}
                      className={clsx(
                        "px-3 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-widest disabled:opacity-50",
                        wallet.isLocked || wallet.status !== 'ACTIVE'
                          ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border-[var(--color-orbi-success)]/20"
                          : "bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] border-[var(--color-orbi-warning)]/20"
                      )}
                    >
                      {wallet.isLocked || wallet.status !== 'ACTIVE' ? 'Unlock' : 'Lock'}
                    </button>
                  ) : (
                    <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Read Only</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && wallets.length > 0 && (
          <div className="border-t border-amber-500/20 bg-amber-500/10 px-6 py-3 text-xs font-mono text-amber-300">
            Background wallet refresh is degraded. Showing the last stable ledger snapshot.
          </div>
        )}
      </div>

      {selectedWallet ? (
        <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">Wallet Governance Detail</h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1 font-mono">{selectedWallet.id} · owner {selectedWallet.ownerId}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: selectedWallet.id } }))}
                className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50"
              >
                View Transactions
              </button>
              <button
                onClick={() => handleWalletLockToggle(selectedWallet)}
                disabled={isActing || (!hasPermission('wallet.freeze') && !hasPermission('wallet.update'))}
                className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest disabled:opacity-50"
              >
                {selectedWallet.isLocked || selectedWallet.status !== 'ACTIVE' ? 'Unlock Wallet' : 'Lock Wallet'}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5">
            {[
              ['Entity', selectedWallet.entity],
              ['Type', selectedWallet.type],
              ['Status', selectedWallet.status],
              ['Balance', `${selectedWallet.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })} ${selectedWallet.currency}`],
            ].map(([label, value]) => (
              <div key={label} className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-4">
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-1">{label}</div>
                <div className="text-sm font-mono text-[var(--color-orbi-text)]">{value}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

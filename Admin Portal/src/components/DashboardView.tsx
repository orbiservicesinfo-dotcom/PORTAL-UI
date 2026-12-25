import React, { useState, useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowUpRight, ArrowDownRight, Activity, DollarSign, Users, AlertTriangle, Loader2, BarChart3, TrendingUp, RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { Transaction } from '../types';
import { motion } from 'motion/react';
import { normalizeTransaction, toArray } from '../lib/normalizers';
import { useAuth } from '../lib/auth';

export function DashboardView() {
  const { session, hasPermission } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [liveTransactions, setLiveTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchData = (silent = false) => {
    if (!silent) setIsLoading(true);
    return api.admin.transactions.list().then((txs) => {
      const txList = toArray(txs).map(normalizeTransaction);
      setLiveTransactions(txList.slice(0, 10));

      const txCurrencies = Array.from(new Set(txList.map(t => t.currency?.toUpperCase()))).filter(Boolean);
      const mainCurrency = txCurrencies[0] || 'USD';

      // Sum settled/verified transactions
      const totalVolume = txList
        .filter(t => t.status === 'settled' || t.status === 'verified')
        .reduce((sum, t) => sum + (t.amount || 0), 0);

      const totalVolumeStr = `${mainCurrency} ${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

      // Uniquely count matching wallet IDs
      const uniqueWallets = new Set([
        ...txList.map(t => t.sourceWalletId),
        ...txList.map(t => t.targetWalletId)
      ].filter(id => id && id !== 'SYS-IN' && id !== 'SYS-OUT'));
      const activeWalletsValue = uniqueWallets.size.toLocaleString();

      // Success Rate
      const settledCount = txList.filter(t => t.status === 'settled' || t.status === 'verified').length;
      const totalCount = txList.length;
      const successRatePercent = totalCount > 0 ? `${((settledCount / totalCount) * 100).toFixed(2)}%` : '—';

      // Operational hazards/failed items
      const highRiskCount = txList.filter(t => t.status === 'failed' || t.status === 'reversed' || t.amount > 100000).length;

      // Real time temporal buckets
      const dailyBuckets = [
        { time: '00:00', volume: 0, risk: 0 },
        { time: '04:00', volume: 0, risk: 0 },
        { time: '08:00', volume: 0, risk: 0 },
        { time: '12:00', volume: 0, risk: 0 },
        { time: '16:00', volume: 0, risk: 0 },
        { time: '20:00', volume: 0, risk: 0 },
        { time: '24:00', volume: 0, risk: 0 },
      ];

      txList.forEach(t => {
        const hour = new Date(t.timestamp).getHours();
        const bucketIdx = Math.min(Math.floor(hour / 4), 6);
        dailyBuckets[bucketIdx].volume += t.amount;
        if (t.status === 'failed' || t.status === 'reversed') {
          dailyBuckets[bucketIdx].risk += 1;
        }
      });

      setMetrics({
        kpis: [
          { label: 'Settled Ledger Volume', value: totalVolumeStr, change: `${txCurrencies.length} Dynamic CCY`, trend: 'up', icon: DollarSign, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
          { label: 'Active Wallets', value: activeWalletsValue, change: 'Active Accounts', trend: 'up', icon: Users, color: 'text-blue-400', bg: 'bg-blue-500/10' },
          { label: 'Tx Success Rate', value: successRatePercent, change: `${settledCount}/${totalCount} settled`, trend: 'up', icon: Activity, color: 'text-purple-400', bg: 'bg-purple-500/10' },
          { label: 'Operational Hazards', value: String(highRiskCount), change: 'Risk Flags', trend: 'down', icon: AlertTriangle, status: highRiskCount > 0 ? 'warning' : 'stable', color: highRiskCount > 0 ? 'text-red-400' : 'text-zinc-400', bg: highRiskCount > 0 ? 'bg-red-500/10' : 'bg-zinc-500/10' },
        ],
        chart: dailyBuckets,
        currencies: txCurrencies,
        mainCurrency
      });
      setLastUpdated(new Date());
      setLoadError(null);
      setIsLoading(false);
    }).catch((error: any) => {
      if (!silent) {
        setLoadError(String(error?.message || 'Core did not return the operational transaction feed.'));
        setIsLoading(false);
      }
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchData(true);
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  if (isLoading || !metrics) {
    if (loadError) {
      return (
        <section className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center rounded-3xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-10 text-center shadow-sm">
          <div className="mb-5 rounded-2xl bg-amber-500/10 p-4 text-[var(--color-orbi-warning)]"><AlertTriangle className="h-7 w-7" /></div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--color-orbi-text)]">Operational data is unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-orbi-text-muted)]">{loadError}</p>
          <button onClick={() => fetchData()} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--color-orbi-accent)] px-4 py-3 text-xs font-bold uppercase tracking-widest text-white">
            <RefreshCw className="h-4 w-4" /> Retry secure request
          </button>
        </section>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center py-32 h-[80vh]">
        <div className="relative">
          <div className="absolute inset-0 bg-[var(--color-orbi-accent)] opacity-20 blur-xl rounded-full"></div>
          <Loader2 className="w-12 h-12 text-[var(--color-orbi-accent)] animate-spin mb-4 relative z-10" />
        </div>
        <h2 className="text-xl font-display text-[var(--color-orbi-text)] tracking-tight font-light mt-4">Loading Telemetry...</h2>
      </div>
    );
  }

  const { kpis, chart } = metrics;

  const roleActions = [
    { label: 'Resolve Cases', view: 'support', helper: 'Tickets, phone support, KYC follow-up', visible: hasPermission('user.read') },
    { label: 'Autopilot Queue', view: 'autopilot', helper: 'Stuck transactions and reconciliation', visible: hasPermission('transaction.view') },
    { label: 'Money Movement', view: 'transactions', helper: 'Escrow, reversals, holds, audit', visible: hasPermission('transaction.view') },
    { label: 'Wallet Governance', view: 'wallets', helper: 'Wallet locks, balances, ledger links', visible: hasPermission('wallet.read') },
    { label: 'Merchants & Agents', view: 'service-actors', helper: 'Service actors and access review', visible: hasPermission('merchant.read') || hasPermission('service_access.review') },
    { label: 'Staff & HR', view: 'staff', helper: 'Employees, roles, permissions', visible: hasPermission('staff.read') },
    { label: 'Config Studio', view: 'config-studio', helper: 'Providers, routing, FX, fees', visible: hasPermission('config.fx.write') || hasPermission('provider.write') },
  ].filter((action) => action.visible);


  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-4xl font-display font-light text-[var(--color-orbi-text)] tracking-tight flex items-center gap-4">
            <div className="p-2 bg-[var(--color-orbi-accent)]/10 rounded-xl shadow-[0_0_15px_rgba(34,211,238,0.1)] border border-[var(--color-orbi-accent)]/20">
              <BarChart3 className="w-7 h-7 text-[var(--color-orbi-accent)]" />
            </div>
            <span>System Overview</span>
          </h1>
          <div className="flex items-center gap-3 mt-3">
            <p className="text-sm text-[var(--color-orbi-text-muted)]">Real-time platform metrics and volume vectors.</p>
            <span className="text-zinc-700">•</span>
            <div className="flex items-center gap-1.5 bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] rounded px-2 py-0.5">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text-muted)]">Live</span>
            </div>
          </div>
        </div>
        <div className="flex space-x-3">
          <button className="px-4 py-2 bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest rounded-lg hover:border-[var(--color-orbi-accent)]/50 transition-all text-[var(--color-orbi-text)] shadow-sm">
            Generate Report
          </button>
          <button className="px-4 py-2 bg-[var(--color-orbi-accent)] text-black text-xs uppercase tracking-widest font-bold rounded-lg transition-all flex items-center space-x-2 shadow-[0_0_15px_rgba(34,211,238,0.2)] hover:shadow-[0_0_25px_rgba(34,211,238,0.4)] hover:bg-[#1fb9ce]">
            <span>Platform Controls</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {kpis.map((kpi: any, i: number) => (
          <div key={i} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 relative overflow-hidden group hover:border-[var(--color-orbi-accent)]/30 transition-all shadow-lg hover:shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
            <div className="absolute -right-4 -bottom-4 w-24 h-24 bg-[var(--color-orbi-accent)]/5 group-hover:bg-[var(--color-orbi-accent)]/10 transition-colors rounded-full blur-3xl pointer-events-none"></div>
            <div className="flex justify-between items-start mb-6 relative z-10">
              <div className={clsx("p-2.5 rounded-xl border border-white/5", kpi.bg, kpi.color)}>
                <kpi.icon className="w-5 h-5" />
              </div>
              <div className={clsx("flex items-center space-x-1 text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)]", kpi.trend === 'up' && kpi.status !== 'warning' ? 'text-emerald-400' : (kpi.trend === 'down' && kpi.status === 'warning' ? 'text-emerald-400' : 'text-red-400'))}>
                {kpi.trend === 'up' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                <span>{kpi.change}</span>
              </div>
            </div>
            <div className="relative z-10">
              <p className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text-muted)] mb-1.5">{kpi.label}</p>
              <h3 className="text-3xl font-light text-[var(--color-orbi-text)] font-sans tracking-tight">{kpi.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Role Workspace</h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
              {session?.role.replace('_', ' ')} controls filtered by effective permissions. Backend still enforces final access.
            </p>
          </div>
          <span className="text-[10px] uppercase tracking-widest border border-[var(--color-orbi-border)] rounded-full px-3 py-1 text-[var(--color-orbi-text-muted)]">
            {roleActions.length} accessible modules
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {roleActions.map((action) => (
            <button
              key={action.view}
              onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: action.view } }))}
              className="text-left bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-4 hover:border-[var(--color-orbi-accent)]/50 hover:bg-white/[0.03] transition-all"
            >
              <div className="text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">{action.label}</div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-2 leading-relaxed">{action.helper}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-lg">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
               <TrendingUp className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Global Volume ({metrics.mainCurrency || 'USD'})
            </h2>
            <select className="bg-[var(--color-orbi-bg)] font-mono border border-[var(--color-orbi-border)] text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors uppercase tracking-wider">
              <option>Last 24 Hours</option>
              <option>Last 7 Days</option>
            </select>
          </div>
          <div className="h-[320px] min-h-[320px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorVolume" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-orbi-accent)" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="var(--color-orbi-accent)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-orbi-border)" opacity={0.5} />
                <XAxis dataKey="time" stroke="var(--color-orbi-text-muted)" fontSize={11} tickMargin={10} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--color-orbi-text-muted)" fontSize={11} tickMargin={10} tickLine={false} axisLine={false} tickFormatter={(val) => val.toLocaleString(undefined, { compactDisplay: 'short', notation: 'compact' })} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(10,10,12,0.9)', borderColor: 'var(--color-orbi-border)', borderRadius: '12px', backdropFilter: 'blur(8px)', fontSize: '12px', padding: '12px' }}
                  itemStyle={{ color: 'var(--color-orbi-accent)', fontWeight: 'bold' }}
                />
                <Area type="monotone" dataKey="volume" stroke="var(--color-orbi-accent)" strokeWidth={3} fillOpacity={1} fill="url(#colorVolume)" activeDot={{ r: 6, fill: 'var(--color-orbi-accent)', stroke: '#000', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-lg flex flex-col">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-[var(--color-orbi-border)]/50">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Live Transactions</h2>
            <div className="flex items-center gap-2">
              <span className="text-[9px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)]">Live</span>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
              </span>
            </div>
          </div>
          <div className="space-y-3 flex-1 overflow-auto pr-2 custom-scrollbar">
            {liveTransactions.length === 0 ? (
              <div className="text-xs font-mono uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-10 text-center">No active transactions in window</div>
            ) : liveTransactions.map((tx) => (
              <motion.div 
                key={tx.id} 
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-border)]/80 transition-all hover:shadow-md group"
              >
                <div>
                  <div className="flex items-center space-x-3 mb-1.5">
                    <span className="font-mono text-xs text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">{tx.id.split('-').shift()?.toUpperCase()}</span>
                    <span className={clsx(
                      "text-[9px] uppercase font-bold tracking-widest px-2 py-0.5 rounded shadow-sm border",
                      tx.type === 'deposit' ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" :
                      tx.type === 'withdrawal' ? "bg-rose-500/10 text-rose-400 border-rose-500/20" :
                      tx.type === 'transfer' ? "bg-indigo-500/10 text-indigo-400 border-indigo-500/20" : "bg-zinc-500/10 text-[var(--color-orbi-text-muted)] border-zinc-500/20"
                    )}>{tx.type}</span>
                  </div>
                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono flex items-center gap-1.5">
                    <span>{new Date(tx.timestamp).toLocaleTimeString()}</span>
                    <span className="opacity-50">|</span>
                    <span className="uppercase tracking-widest truncate max-w-[80px]">{tx.sourceWalletId?.split('-')?.[1] ?? 'SYS'}</span>
                  </div>
                </div>
                <div className="text-right flex flex-col justify-end items-end">
                  <div className="font-medium text-sm tracking-tight text-[var(--color-orbi-text)] flex items-end gap-1.5">
                    {tx.type === 'withdrawal' ? '-' : '+'}{tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })} 
                    <span className="text-[10px] font-bold text-[var(--color-orbi-text-muted)] pb-[1px]">{tx.currency}</span>
                  </div>
                  <div className={clsx("text-[9px] mt-1.5 uppercase font-bold tracking-widest", tx.status === 'settled' ? "text-emerald-400" : "text-rose-400")}>
                    {tx.status}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

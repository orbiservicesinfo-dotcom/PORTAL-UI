import React, { useState, useEffect } from 'react';
import { Server, Activity, GitCommit, Shield, CloudLightning, Database, AlertCircle, CheckCircle2, RefreshCw, Cpu, HardDrive } from 'lucide-react';
import { SystemHealth } from '../types';
import clsx from 'clsx';
import { motion } from 'motion/react';

export function DevOpsView({ health }: { health: SystemHealth }) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 1500);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <div className="p-2 bg-blue-500/10 rounded-xl border border-blue-500/20 shadow-[0_0_15px_rgba(59,130,246,0.1)]">
               <Server className="w-6 h-6 text-blue-400" />
            </div>
            <span>Infrastructure & Ops</span>
            <span className="bg-red-500/10 text-red-500 text-[10px] px-2.5 py-1 rounded border border-red-500/20 font-bold uppercase tracking-widest hidden md:inline-flex shadow-sm">RESTRICTED</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-3">Global platform health, failover states, and deployment logs.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={handleRefresh} className="px-4 py-2 bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/50 text-xs font-semibold uppercase tracking-widest text-[var(--color-orbi-text)] rounded-lg transition-all flex items-center space-x-2 shadow-sm group">
            <RefreshCw className={clsx("w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-accent)] transition-colors", isRefreshing && "animate-spin text-[var(--color-orbi-accent)]")} />
            <span>Health Check</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-blue-500/30 transition-colors rounded-2xl p-6 relative overflow-hidden group shadow-lg">
          <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 group-hover:bg-blue-500/10 transition-colors rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />
          
          <div className="flex items-center space-x-3 mb-6 relative z-10">
            <div className="bg-[var(--color-orbi-bg)] p-1.5 rounded border border-[var(--color-orbi-border)]">
              <CloudLightning className="w-4 h-4 text-blue-400" />
            </div>
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Active Routing</h2>
          </div>
          
          <div className="space-y-5 relative z-10">
            <div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase font-bold tracking-widest mb-2 flex items-center justify-between">
                <span>Primary Ingress</span>
                <span className="text-emerald-400 font-mono text-[9px]">142.12ms p99</span>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] shadow-inner">
                <div className="flex items-center space-x-3">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className={clsx("absolute inline-flex h-full w-full rounded-full opacity-75", health.activeCloud === 'Primary' ? "bg-emerald-400 animate-ping" : "")}></span>
                    <span className={clsx("relative inline-flex rounded-full h-2.5 w-2.5", health.activeCloud === 'Primary' ? "bg-emerald-400" : "bg-zinc-600")}></span>
                  </span>
                  <span className="text-sm font-semibold text-[var(--color-orbi-text)] tracking-tight">EU-Central-1</span>
                </div>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded border border-emerald-400/20 font-bold">ACTIVE</span>
              </div>
            </div>
            
            <div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase font-bold tracking-widest mb-2 flex items-center justify-between">
                <span>Failover Replica</span>
                <span className="text-[var(--color-orbi-text-muted)] font-mono text-[9px]">Synced</span>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--color-orbi-bg)]/50 border border-[var(--color-orbi-border)]/50 shadow-inner">
                <div className="flex items-center space-x-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600"></span>
                  <span className="text-sm font-medium text-[var(--color-orbi-text-muted)] tracking-tight">US-East-1</span>
                </div>
                <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] uppercase bg-[var(--color-orbi-bg)] px-2 py-0.5 rounded border border-[var(--color-orbi-border)]">STANDBY</span>
              </div>
            </div>
          </div>
          
          <div className="mt-8 pt-6 border-t border-[var(--color-orbi-border)]/50 relative z-10">
            <div className="text-[10px] leading-relaxed text-[var(--color-orbi-text-muted)] mb-3 bg-red-500/5 border border-red-500/10 p-3 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>Backend routing handled via Global DNS. Do not initiate manual failover unless P1 event.</span>
            </div>
            <button className="w-full py-2.5 bg-red-500/5 hover:bg-red-500/15 text-red-500 font-bold uppercase tracking-widest text-[10px] rounded-lg border border-red-500/20 hover:border-red-500/40 transition-all shadow-sm flex items-center justify-center gap-2">
              <Activity className="w-3.5 h-3.5" /> Force Manual Failover
            </button>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
             <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-purple-500/30 transition-colors rounded-2xl p-6 shadow-lg group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/5 group-hover:bg-purple-500/10 transition-colors rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />
                <div className="flex items-center justify-between mb-4 relative z-10">
                  <div className="flex items-center space-x-2">
                    <Cpu className="w-4 h-4 text-purple-400" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Core API Nodes</span>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)] px-2 py-1 rounded border border-[var(--color-orbi-border)]">v{health.version}</span>
                </div>
                <div className="flex items-end gap-3 relative z-10">
                  <div className="text-4xl font-display font-light tracking-tight text-[var(--color-orbi-text)]">{health.activeNodes}</div>
                  <div className="text-xs text-[var(--color-orbi-text-muted)] font-mono uppercase pb-1 tracking-widest">Active</div>
                </div>
                
                <div className="mt-8 relative z-10">
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest mb-2 text-[var(--color-orbi-text-muted)]">
                    <span className="text-purple-400">Load: 85%</span>
                    <span>Scale trigger: 90%</span>
                  </div>
                  <div className="h-2 w-full bg-[var(--color-orbi-bg)] rounded-full overflow-hidden border border-[var(--color-orbi-border)]/50">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: '85%' }}
                      transition={{ duration: 1, ease: "easeOut" }}
                      className="h-full bg-purple-400 rounded-full" 
                    />
                  </div>
                </div>
             </div>

             <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-emerald-500/30 transition-colors rounded-2xl p-6 shadow-lg group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 group-hover:bg-emerald-500/10 transition-colors rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />
                <div className="flex items-center justify-between mb-4 relative z-10">
                  <div className="flex items-center space-x-2">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">DB Sync Engine</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded border border-emerald-500/20 uppercase tracking-widest">
                    <CheckCircle2 className="w-3 h-3" /> OK
                  </div>
                </div>
                <div className="flex items-end gap-3 relative z-10 mb-8">
                  <div className="text-4xl font-display font-light tracking-tight text-[var(--color-orbi-text)]">12<span className="text-2xl text-[var(--color-orbi-text-muted)] ml-1">ms</span></div>
                  <div className="text-xs text-[var(--color-orbi-text-muted)] font-mono uppercase pb-1 tracking-widest">Replication Lag</div>
                </div>
                
                <div className="pt-5 border-t border-[var(--color-orbi-border)]/50 flex items-center justify-between relative z-10">
                   <div className="flex items-center gap-2">
                     <HardDrive className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                     <span className="text-[10px] font-bold text-[var(--color-orbi-text-muted)] uppercase tracking-widest">Ledger Volume</span>
                   </div>
                   <span className="text-xs font-mono text-[var(--color-orbi-text)]">1.2 TB</span>
                </div>
             </div>
          </div>

          <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-lg transition-colors hover:border-[var(--color-orbi-border)]/80">
            <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 flex items-center justify-between">
              <h3 className="font-bold text-sm uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center space-x-2">
                <GitCommit className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
                <span>Deployment & Security Certificates</span>
              </h3>
            </div>
            <div className="p-0">
              <table className="w-full text-sm text-left">
                <tbody>
                  <tr className="border-b border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="px-6 py-4 text-[var(--color-orbi-text-muted)] text-xs font-bold uppercase tracking-widest w-1/3">Release Version</td>
                    <td className="px-6 py-4 font-mono text-[var(--color-orbi-accent)] text-sm font-medium">{health.version}</td>
                  </tr>
                  <tr className="border-b border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="px-6 py-4 text-[var(--color-orbi-text-muted)] text-xs font-bold uppercase tracking-widest">Last Deployed</td>
                    <td className="px-6 py-4 font-mono text-sm text-[var(--color-orbi-text)]">{new Date(health.lastDeployed).toLocaleString()}</td>
                  </tr>
                  <tr className="border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="px-6 py-4 text-[var(--color-orbi-text-muted)] text-xs font-bold uppercase tracking-widest flex items-center space-x-2">
                      <Shield className="w-3.5 h-3.5" />
                      <span>TLS Cert Expiry</span>
                    </td>
                    <td className="px-6 py-4 text-emerald-400 flex items-center space-x-2 font-mono text-sm">
                      <Shield className="w-3.5 h-3.5" />
                      <span>Valid</span>
                      <span className="text-xs text-[var(--color-orbi-text-muted)] font-sans ml-2">(84 days remaining)</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

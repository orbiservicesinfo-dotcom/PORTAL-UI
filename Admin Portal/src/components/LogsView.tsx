import React, { useState, useEffect } from 'react';
import { TerminalSquare, Filter, Download, ShieldCheck, ShieldAlert, AlertTriangle, AlertCircle, RefreshCw, Key, Play, Pause, Loader2 } from 'lucide-react';
import { AuditLog } from '../types';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { motion, AnimatePresence } from 'motion/react';
import { api } from '../lib/api';

export function LogsView({ initialSearch = '' }: { initialSearch?: string }) {
  const { hasPermission } = useAuth();
  const [filterType, setFilterType] = useState<string>('all');
  const [search, setSearch] = useState(initialSearch);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = React.useCallback((silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    api.admin.audit.trail()
       .then(res => {
         setLogs((res.data as AuditLog[]) || []);
         setError(null);
       })
       .catch((err: any) => {
         const code = err?.code || err?.payload?.error;
         const message = err?.payload?.message || err?.message;
         setError(code ? `${code}: ${message || 'Audit activity is temporarily unavailable.'}` : (message || 'Audit activity is temporarily unavailable.'));
         if (!silent) setLogs([]);
       })
       .finally(() => {
         if (silent) setIsRefreshing(false);
         else setIsLoading(false);
       });
  }, []);

  useEffect(() => {
    if (hasPermission('admin.audit.read')) {
      fetchLogs();
    }
  }, [hasPermission, fetchLogs]);

  useEffect(() => {
    if (!isStreaming || !hasPermission('admin.audit.read')) return;

    const interval = setInterval(() => {
      fetchLogs(true); // Keep the current table stable while background deltas arrive.
    }, 5000);

    return () => clearInterval(interval);
  }, [isStreaming, hasPermission, fetchLogs]);

  if (!hasPermission('admin.audit.read')) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have the required permissions to view audit logs.</p>
      </div>
    );
  }

  const filteredLogs = logs.filter(log => {
    if (filterType !== 'all' && log.eventType !== filterType) return false;
    if (search && !log.actorId.toLowerCase().includes(search.toLowerCase()) && !log.action.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const getRiskColor = (risk: AuditLog['riskSensitivity']) => {
    switch (risk) {
      case 'LOW': return 'text-[var(--color-orbi-text-muted)]';
      case 'MEDIUM': return 'text-[var(--color-orbi-info)]';
      case 'HIGH': return 'text-[var(--color-orbi-warning)]';
      case 'CRITICAL': return 'text-[var(--color-orbi-danger)]';
      default: return 'text-[var(--color-orbi-text-muted)]';
    }
  };

  const getRiskIcon = (risk: AuditLog['riskSensitivity']) => {
    switch (risk) {
      case 'LOW': return <ShieldCheck className="w-3.5 h-3.5" />;
      case 'MEDIUM': return <AlertCircle className="w-3.5 h-3.5" />;
      case 'HIGH': return <AlertTriangle className="w-3.5 h-3.5" />;
      case 'CRITICAL': return <ShieldAlert className="w-3.5 h-3.5" />;
      default: return <ShieldCheck className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <TerminalSquare className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            <span>Audit & Activity Logs</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">Immutable system actions, filtered by role and risk severity.</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setIsStreaming(!isStreaming)}
            className={clsx(
              "px-4 py-2 border text-sm font-medium rounded-md transition-colors flex items-center gap-2",
              isStreaming 
                ? "border-[var(--color-orbi-success)]/50 text-[var(--color-orbi-success)] bg-[var(--color-orbi-success)]/10" 
                : "border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
            )}>
            {isStreaming ? (
              <>
                <Pause className="w-4 h-4" />
                <span>Pause Stream</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Live Stream</span>
              </>
            )}
          </button>
          <button onClick={() => fetchLogs(true)} className="px-4 py-2 border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] text-sm font-medium rounded-md hover:bg-[var(--color-orbi-surface-hover)] transition-colors flex items-center gap-2">
            <RefreshCw className={clsx('w-4 h-4', isRefreshing && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button className="px-4 py-2 border border-[var(--color-orbi-accent)] text-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent-glow)] text-sm font-medium rounded-md hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors flex items-center gap-2">
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[#1D1D20] flex items-center justify-between">
          <div className="flex items-center gap-4 w-96">
            <div className="relative w-full">
              <Key className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-orbi-text-muted)]" />
              <input 
                type="text" 
                placeholder="Search Actor ID, Action, Hash..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-md pl-9 pr-4 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors text-[var(--color-orbi-text)] placeholder:text-zinc-600 font-mono"
              />
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
              <select 
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-xs rounded-md px-3 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors uppercase tracking-widest font-semibold"
              >
                <option value="all">All Events</option>
                <option value="auth">Auth & Session</option>
                <option value="security">Security Events</option>
                <option value="governance">Governance</option>
                <option value="money_movement">Money Movement</option>
                <option value="provider">Provider Routing</option>
              </select>
            </div>
          </div>
        </div>
        
        <table className="w-full text-left bg-[var(--color-orbi-surface)]">
          <thead className="bg-[#141416] text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] border-b border-[var(--color-orbi-border)]">
            <tr>
              <th className="px-6 py-4 font-normal">Timestamp / ID</th>
              <th className="px-6 py-4 font-normal">Actor & Role</th>
              <th className="px-6 py-4 font-normal">Action & Target</th>
              <th className="px-6 py-4 font-normal">Risk</th>
              <th className="px-6 py-4 font-normal text-right">Status</th>
            </tr>
          </thead>
          <tbody className="text-sm font-mono relative">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-[var(--color-orbi-text-muted)]">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[var(--color-orbi-accent)]" />
                  <span className="text-xs uppercase tracking-widest">Loading Audit Trail...</span>
                </td>
              </tr>
            ) : error && logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <AlertTriangle className="w-6 h-6 mx-auto mb-2 text-[var(--color-orbi-danger)]" />
                  <span className="text-sm text-[var(--color-orbi-danger)] font-mono">{error}</span>
                </td>
              </tr>
            ) : (
            <AnimatePresence initial={false}>
              {filteredLogs.map(log => (
                <motion.tr 
                  layout
                  initial={{ opacity: 0, y: -20, backgroundColor: 'rgba(212, 175, 55, 0.15)' }}
                  animate={{ opacity: 1, y: 0, backgroundColor: 'transparent' }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5, ease: "easeOut" }}
                  key={log.id} 
                  className="border-b border-[var(--color-orbi-border)] hover:bg-white/[0.02] transition-colors"
                >
                  <td className="px-6 py-4">
                    <div className="text-[var(--color-orbi-text)]">{new Date(log.timestamp).toLocaleString()}</div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1">{log.id}</div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-[var(--color-orbi-text)]">{log.actorId}</div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1 uppercase">{log.actorRole}</div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-[var(--color-orbi-text)] lowercase">{log.action}</div>
                    {log.targetId && <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1">{log.targetId}</div>}
                  </td>
                  <td className="px-6 py-4">
                    <div className={clsx("flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider", getRiskColor(log.riskSensitivity))}>
                      {getRiskIcon(log.riskSensitivity)}
                      <span>{log.riskSensitivity}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className={clsx(
                      "text-[10px] px-2 py-0.5 rounded border uppercase tracking-widest font-bold",
                      log.status === 'SUCCESS' ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border-[var(--color-orbi-success)]/20" : 
                      log.status === 'BLOCKED' ? "bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] border-[var(--color-orbi-warning)]/20" :
                      "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)] border-[var(--color-orbi-danger)]/20"
                    )}>
                      {log.status}
                    </span>
                    {log.traceId && (
                       <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-2">trace: {log.traceId}</div>
                    )}
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
            )}
          </tbody>
        </table>
        {error && logs.length > 0 && (
          <div className="border-t border-amber-500/20 bg-amber-500/10 px-6 py-3 text-xs font-mono text-amber-300">
            Background audit refresh is degraded. Showing the last stable audit snapshot.
          </div>
        )}
        
        {filteredLogs.length === 0 && (
          <div className="py-20 text-center text-[var(--color-orbi-text-muted)] font-mono text-sm">
            No events match the current filter.
          </div>
        )}
      </div>
    </div>
  );
}

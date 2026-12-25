import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, ExternalLink, ShieldAlert, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { OrbiRealtimeEvent, useOrbiRealtime } from '../lib/realtime';
import { ViewState } from '../types';
import { useAuth } from '../lib/auth';

type OperatorAlert = {
  id: string;
  title: string;
  body: string;
  severity: 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
  eventCode: string;
  status: 'UNREAD' | 'READ' | 'RESOLVED';
  createdAt: string;
  transactionId?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  actions?: Array<{
    id: string;
    label: string;
    type: 'navigate' | 'acknowledge' | 'resolve' | 'freeze_user' | 'open_case';
    target?: string;
    payload?: Record<string, any>;
  }>;
};

const toAlert = (value: any): OperatorAlert => ({
  id: String(value.id || crypto.randomUUID?.() || Date.now()),
  title: String(value.title || value.eventCode || 'Operator alert'),
  body: String(value.body || value.message || 'A platform activity needs operator attention.'),
  severity: String(value.severity || 'INFO').toUpperCase() as OperatorAlert['severity'],
  eventCode: String(value.eventCode || value.event_code || 'OPERATOR_ALERT'),
  status: String(value.status || 'UNREAD').toUpperCase() as OperatorAlert['status'],
  createdAt: String(value.createdAt || value.created_at || new Date().toISOString()),
  transactionId: value.transactionId || value.transaction_id || null,
  resourceType: value.resourceType || value.resource_type || null,
  resourceId: value.resourceId || value.resource_id || null,
  actions: Array.isArray(value.actions) ? value.actions : [],
});

const severityClass = (severity: OperatorAlert['severity']) => {
  if (severity === 'CRITICAL') return 'border-[var(--color-orbi-danger)]/40 bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]';
  if (severity === 'HIGH') return 'border-[var(--color-orbi-warning)]/40 bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]';
  if (severity === 'WARNING') return 'border-sky-500/40 bg-sky-500/10 text-sky-300';
  return 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)]';
};

export function OperatorAlertBell({ onNavigate }: { onNavigate: (view: ViewState, params?: any) => void }) {
  const { session, hasPermission } = useAuth();
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<OperatorAlert[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [endpointAvailable, setEndpointAvailable] = useState(true);
  const canUseAlerts = hasPermission('admin.audit.read') || hasPermission('transaction.view') || hasPermission('user.read');

  const refresh = useCallback((silent = true) => {
    if (!canUseAlerts || !endpointAvailable) return;
    api.admin.operatorAlerts.list({ limit: 50 })
      .then((response) => setAlerts(((response.data || []) as any[]).map(toAlert)))
      .catch((err) => {
        if (err?.status === 404 || String(err?.message || '').includes('404')) {
          setEndpointAvailable(false);
          setAlerts([]);
          return;
        }
        if (!silent) setError(err?.message || 'Operator alerts are temporarily unavailable.');
      });
  }, [canUseAlerts, endpointAvailable]);

  const handleRealtime = useCallback((event: OrbiRealtimeEvent) => {
    if (event.type !== 'OPERATOR_ALERT') return;
    const alert = toAlert(event.payload || event.raw);
    setAlerts((previous) => [alert, ...previous.filter((item) => item.id !== alert.id)].slice(0, 50));
    setOpen(true);
  }, []);

  const realtimeStatus = useOrbiRealtime(handleRealtime, canUseAlerts && endpointAvailable);

  useEffect(() => {
    refresh(false);
    const interval = window.setInterval(() => refresh(true), realtimeStatus === 'connected' ? 120000 : 30000);
    return () => window.clearInterval(interval);
  }, [refresh, realtimeStatus]);

  const unreadCount = useMemo(() => alerts.filter((alert) => alert.status === 'UNREAD').length, [alerts]);

  const markRead = async (alert: OperatorAlert) => {
    setAlerts((items) => items.map((item) => item.id === alert.id ? { ...item, status: 'READ' } : item));
    await api.admin.operatorAlerts.markRead(alert.id).catch(() => refresh(true));
  };

  const resolve = async (alert: OperatorAlert) => {
    const reason = window.prompt(`Resolution note for ${alert.eventCode}?`, 'Reviewed by operator from portal alert center.');
    if (reason === null) return;
    setAlerts((items) => items.map((item) => item.id === alert.id ? { ...item, status: 'RESOLVED' } : item));
    await api.admin.operatorAlerts.resolve(alert.id, { reason }).catch(() => refresh(true));
  };

  const executeAction = async (alert: OperatorAlert, action: NonNullable<OperatorAlert['actions']>[number]) => {
    if (action.type === 'resolve') return resolve(alert);
    if (action.type === 'acknowledge') return markRead(alert);
    if (action.type === 'open_case') {
      await markRead(alert);
      onNavigate('support', { search: action.payload?.transactionId || alert.transactionId || alert.resourceId });
      setOpen(false);
      return;
    }
    if (action.type === 'navigate' && action.target) {
      await markRead(alert);
      onNavigate(action.target as ViewState, action.payload || { search: alert.transactionId || alert.resourceId });
      setOpen(false);
    }
  };

  if (!canUseAlerts) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((value) => !value)}
        className="relative text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors"
        title={`Operator alerts (${realtimeStatus})`}
      >
        <Bell className={clsx('w-5 h-5', unreadCount > 0 && 'animate-pulse text-[var(--color-orbi-accent)]')} />
        {unreadCount > 0 && (
          <span className="absolute -top-2 -right-2 min-w-4 h-4 px-1 bg-[var(--color-orbi-danger)] text-white text-[10px] flex items-center justify-center rounded-full font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[420px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--color-orbi-border)] p-4">
            <div>
              <div className="text-xs uppercase tracking-[0.24em] text-[var(--color-orbi-accent)] font-bold">Operator Activity Alerts</div>
              <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
                {endpointAvailable ? `Realtime: ${realtimeStatus}` : 'Alerts backend pending'} · Role: {session?.role || 'STAFF'}
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]">
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && <div className="m-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">{error}</div>}

          <div className="max-h-[520px] overflow-y-auto p-3 space-y-3">
            {alerts.length === 0 && (
              <div className="p-8 text-center">
                <CheckCircle2 className="w-8 h-8 mx-auto text-[var(--color-orbi-success)]" />
                <p className="mt-3 text-sm font-semibold text-[var(--color-orbi-text)]">No active operator alerts</p>
                <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">Critical risk, auto-freeze, and broker-threshold activity will appear here instantly.</p>
              </div>
            )}

            {alerts.map((alert) => (
              <div key={alert.id} className={clsx('rounded-xl border p-3', severityClass(alert.severity), alert.status === 'RESOLVED' && 'opacity-50')}>
                <div className="flex items-start gap-3">
                  {alert.severity === 'CRITICAL' ? <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" /> : <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[var(--color-orbi-text)] truncate">{alert.title}</h4>
                      <span className="text-[9px] font-bold uppercase">{alert.status}</span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-[var(--color-orbi-text-muted)] whitespace-pre-wrap">{alert.body}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                      <span>{alert.eventCode}</span>
                      {alert.transactionId && <span>TX {alert.transactionId}</span>}
                      <span>{new Date(alert.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(alert.actions || []).slice(0, 3).map((action) => (
                        <button
                          key={action.id}
                          onClick={() => executeAction(alert, action)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-orbi-text)] hover:bg-white/20"
                        >
                          {action.label} <ExternalLink className="w-3 h-3" />
                        </button>
                      ))}
                      {alert.status !== 'RESOLVED' && (
                        <button onClick={() => resolve(alert)} className="rounded-lg border border-[var(--color-orbi-border)] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]">
                          Resolve
                        </button>
                      )}
                      {alert.status === 'UNREAD' && (
                        <button onClick={() => markRead(alert)} className="rounded-lg border border-[var(--color-orbi-border)] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]">
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

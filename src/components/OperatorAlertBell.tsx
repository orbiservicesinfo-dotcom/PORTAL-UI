import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Headphones,
  MessageSquare,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type { ViewState } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { canAccessView } from '../lib/rbac';
import { formatRelativeTime } from './ui/Primitives';

interface DerivedAlert {
  id: string;
  kind: 'APPROVAL' | 'RISK' | 'KYC' | 'TICKET' | 'MESSAGE';
  title: string;
  detail: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  targetView: ViewState;
  targetParams: Record<string, string>;
  time: string;
  onBeforeNavigate?: () => void;
}

export function OperatorAlertBell({ onNavigate }: { onNavigate: (view: ViewState, params?: any) => void }) {
  const store = useBankingStore();
  const { session, effectiveGrants } = useAuth();
  const role = session?.role;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const alerts = useMemo<DerivedAlert[]>(() => {
    const items: DerivedAlert[] = [];

    for (const apr of store.approvals.filter((a) => a.status === 'PENDING').slice(0, 3)) {
      items.push({
        id: apr.id,
        kind: 'APPROVAL',
        title: apr.title,
        detail: `Approval · ${apr.id} · ${apr.requestedBy}`,
        severity: apr.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        targetView: 'approvals',
        targetParams: { focus: apr.id },
        time: apr.requestedAt,
      });
    }

    for (const rsk of store.geoRiskAlerts.filter((a) => a.status === 'OPEN').slice(0, 3)) {
      items.push({
        id: rsk.id,
        kind: 'RISK',
        title: rsk.title,
        detail: `Risk · ${rsk.id} · ${rsk.countryName}`,
        severity: rsk.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        targetView: 'risk',
        targetParams: { focus: rsk.id },
        time: rsk.createdAt,
      });
    }

    for (const kyc of store.identityCases.filter((c) => c.status === 'PENDING' || c.status === 'IN_REVIEW').slice(0, 2)) {
      items.push({
        id: kyc.id,
        kind: 'KYC',
        title: `KYC review: ${kyc.applicantName}`,
        detail: `Identity · ${kyc.id} · ${kyc.country}`,
        severity: kyc.pepMatch || kyc.sanctionHit ? 'CRITICAL' : 'INFO',
        targetView: 'identity-cases',
        targetParams: { focus: kyc.id },
        time: kyc.submittedAt,
      });
    }

    for (const ticket of store.supportCases
      .filter((s) => s.status !== 'RESOLVED' && (s.priority === 'URGENT' || s.status === 'ESCALATED'))
      .slice(0, 2)) {
      items.push({
        id: ticket.id,
        kind: 'TICKET',
        title: ticket.subject,
        detail: `Ticket · ${ticket.id} · ${ticket.customerName}`,
        severity: ticket.priority === 'URGENT' || ticket.status === 'ESCALATED' ? 'CRITICAL' : 'WARNING',
        targetView: 'support',
        targetParams: { caseId: ticket.id },
        time: ticket.updatedAt,
      });
    }

    for (const thr of store.operatorThreads.filter((t) => t.unreadCount > 0).slice(0, 3)) {
      const last = thr.messages[thr.messages.length - 1];
      items.push({
        id: thr.id,
        kind: 'MESSAGE',
        title: thr.title,
        detail: `Message · ${last ? `${last.sender}: ${last.body}` : `${thr.unreadCount} unread`}`,
        severity: thr.priority === 'URGENT' ? 'WARNING' : 'INFO',
        targetView: 'messaging',
        targetParams: { threadId: thr.id },
        time: thr.updatedAt,
        onBeforeNavigate: () => bankingActions.markThreadRead(thr.id),
      });
    }

    return items
      .filter((item) => canAccessView(role, item.targetView, effectiveGrants))
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  }, [store.approvals, store.geoRiskAlerts, store.identityCases, store.supportCases, store.operatorThreads, role, effectiveGrants]);

  const iconFor = (kind: DerivedAlert['kind']) => {
    if (kind === 'APPROVAL') return <ClipboardCheck className="w-4 h-4 text-[var(--color-orbi-warning)] shrink-0 mt-0.5" />;
    if (kind === 'RISK') return <ShieldAlert className="w-4 h-4 text-[var(--color-orbi-danger)] shrink-0 mt-0.5" />;
    if (kind === 'TICKET') return <Headphones className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />;
    if (kind === 'MESSAGE') return <MessageSquare className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />;
    return <UserCheck className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />;
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open notifications"
        className="relative rounded-xl p-2 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors"
      >
        <Bell className="w-4 h-4" />
        {alerts.length > 0 && (
          <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-red-600 text-white text-[9px] font-numeric font-semibold flex items-center justify-center">
            {alerts.length > 9 ? '9+' : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[390px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--color-orbi-text)]">Notifications</span>
            <span className="text-xs font-numeric text-[var(--color-orbi-text-muted)]">{alerts.length} open</span>
          </div>
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--color-orbi-border)]">
            {alerts.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
                <CheckCircle2 className="w-5 h-5 mx-auto mb-2 text-[var(--color-orbi-success)]" />
                No pending items right now.
              </div>
            ) : (
              alerts.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => {
                    item.onBeforeNavigate?.();
                    setOpen(false);
                    onNavigate(item.targetView, item.targetParams);
                  }}
                  className="group w-full text-left px-4 py-3 hover:bg-[var(--color-orbi-surface-hover)] transition-colors flex items-start gap-3"
                >
                  {iconFor(item.kind)}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] truncate transition-colors">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 truncate">{item.detail}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] text-[var(--color-orbi-text-muted)] whitespace-nowrap tabular-nums">
                      {formatRelativeTime(item.time)}
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-[var(--color-orbi-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

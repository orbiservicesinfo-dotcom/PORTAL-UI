import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FilePlus2, Headphones, Loader2, RefreshCw, ShieldCheck, TicketCheck } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { toArray } from '../lib/normalizers';

const valueOf = (item: any, keys: string[], fallback = 'n/a') => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return fallback;
};

export function SupportCasesView({ initialRelatedTransaction }: { initialRelatedTransaction?: string }) {
  const { hasPermission, session } = useAuth();
  const canRead = hasPermission('user.read') || hasPermission('admin.audit.read') || hasPermission('service_access.review');
  const canManage = hasPermission('user.update') || hasPermission('service_access.review') || hasPermission('admin.approve');
  const [tickets, setTickets] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    title: '',
    body: '',
    category: 'customer_support',
    priority: 'medium',
    relatedUserId: '',
    relatedTransactionId: '',
  });

  const refresh = async (silent = false) => {
    if (!canRead) return;
    if (!silent) setIsLoading(true);
    try {
      const [ticketsRes, messagesRes] = await Promise.allSettled([
        api.admin.support.tickets({ limit: 100 }),
        api.admin.support.staffMessages(),
      ]);
      if (ticketsRes.status === 'fulfilled') setTickets(toArray(ticketsRes.value));
      if (messagesRes.status === 'fulfilled') setMessages(toArray(messagesRes.value));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Case desk unavailable');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [canRead]);

  useEffect(() => {
    if (initialRelatedTransaction) {
      setCreateForm((current) => ({
        ...current,
        relatedTransactionId: initialRelatedTransaction,
        category: 'transaction_dispute',
        priority: 'high',
        title: current.title || `Transaction case: ${initialRelatedTransaction}`,
      }));
    }
  }, [initialRelatedTransaction]);

  const metrics = useMemo(() => ({
    open: tickets.filter((ticket) => /open|new|pending/i.test(valueOf(ticket, ['status'], ''))).length,
    inProgress: tickets.filter((ticket) => /progress|assigned/i.test(valueOf(ticket, ['status'], ''))).length,
    resolved: tickets.filter((ticket) => /resolved|closed/i.test(valueOf(ticket, ['status'], ''))).length,
  }), [tickets]);

  const createTicket = async () => {
    if (!canManage || !createForm.title || !createForm.body) return;
    setIsActing(true);
    try {
      await api.admin.support.createTicket({
        title: createForm.title,
        body: createForm.body,
        category: createForm.category,
        priority: createForm.priority,
        relatedUserId: createForm.relatedUserId || undefined,
        relatedTransactionId: createForm.relatedTransactionId || undefined,
        tags: ['node-control', session?.role || 'STAFF'],
      });
      setCreateForm({ title: '', body: '', category: 'customer_support', priority: 'medium', relatedUserId: '', relatedTransactionId: '' });
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to create case');
    } finally {
      setIsActing(false);
    }
  };

  const updateTicket = async (ticket: any, status: 'in_progress' | 'resolved' | 'closed') => {
    const id = valueOf(ticket, ['id', 'ticketId', 'ticket_id'], '');
    if (!id || !canManage) return;
    const resolution = status === 'resolved' || status === 'closed'
      ? window.prompt(`Resolution note for ${id}:`)
      : window.prompt(`Internal note for ${id}:`);
    if (!resolution) return;
    setIsActing(true);
    try {
      await api.admin.support.updateTicket(id, {
        status,
        assignedTo: session?.user.id,
        resolution: status === 'resolved' || status === 'closed' ? resolution : undefined,
        internalNote: status === 'in_progress' ? resolution : undefined,
      });
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to update case');
    } finally {
      setIsActing(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Case Desk Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">Support cases are available to customer care, HR, audit, admin, and service-review roles.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <Headphones className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            Case Desk & Worker Activity
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2">Shared case ticketing for phone support, KYC follow-up, transaction disputes, merchant/agent service issues, and staff coordination.</p>
        </div>
        <button onClick={() => refresh()} className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          ['Open Cases', metrics.open, Headphones],
          ['In Progress', metrics.inProgress, TicketCheck],
          ['Resolved', metrics.resolved, ShieldCheck],
          ['Staff Messages', messages.length, FilePlus2],
        ].map(([label, value, Icon]: any) => (
          <div key={label} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
            <Icon className="w-5 h-5 text-[var(--color-orbi-accent)] mb-4" />
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
            <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-2">{value}</div>
          </div>
        ))}
      </div>

      {error ? <div className="border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 rounded-xl p-4 text-sm text-[var(--color-orbi-danger)] font-mono">{error}</div> : null}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Case Queue</h2>
            <span className="text-xs text-[var(--color-orbi-text-muted)]">{tickets.length} records</span>
          </div>
          {isLoading ? (
            <div className="py-20 text-center text-[var(--color-orbi-text-muted)]"><Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-[var(--color-orbi-accent)]" />Loading cases...</div>
          ) : (
            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[650px] overflow-y-auto">
              {tickets.length === 0 ? <div className="p-8 text-sm text-[var(--color-orbi-text-muted)]">No support cases returned.</div> : tickets.map((ticket) => (
                <div key={valueOf(ticket, ['id', 'ticketId', 'ticket_id'])} onClick={() => setSelectedTicket(ticket)} className={clsx("p-5 hover:bg-white/[0.02] cursor-pointer", selectedTicket === ticket && "bg-[var(--color-orbi-accent-glow)]")}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{valueOf(ticket, ['id', 'ticketId', 'ticket_id'])}</div>
                      <div className="text-sm text-[var(--color-orbi-text)] mt-1">{valueOf(ticket, ['title', 'subject'])}</div>
                      <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">{valueOf(ticket, ['category'])} · {valueOf(ticket, ['priority'])} · {valueOf(ticket, ['relatedUserId', 'user_id', 'customerId'])}</div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-widest border border-[var(--color-orbi-border)] rounded-full px-2 py-1 text-[var(--color-orbi-text-muted)]">{valueOf(ticket, ['status'])}</span>
                      {canManage ? (
                        <div className="flex gap-3 mt-3 justify-end">
                          <button disabled={isActing} onClick={(event) => { event.stopPropagation(); updateTicket(ticket, 'in_progress'); }} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-warning)] hover:underline disabled:opacity-50">Assign</button>
                          <button disabled={isActing} onClick={(event) => { event.stopPropagation(); updateTicket(ticket, 'resolved'); }} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-success)] hover:underline disabled:opacity-50">Resolve</button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Create Case</h2>
          <input value={createForm.title} onChange={(event) => setCreateForm({ ...createForm, title: event.target.value })} placeholder="Case title" className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-sm text-[var(--color-orbi-text)]" />
          <textarea value={createForm.body} onChange={(event) => setCreateForm({ ...createForm, body: event.target.value })} placeholder="What happened? Include user, wallet, transaction, and operator note." className="w-full min-h-32 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-sm text-[var(--color-orbi-text)]" />
          <div className="grid grid-cols-2 gap-3">
            <select value={createForm.category} onChange={(event) => setCreateForm({ ...createForm, category: event.target.value })} className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-orbi-text)]">
              <option value="customer_support">Customer Support</option>
              <option value="kyc">KYC</option>
              <option value="transaction_dispute">Transaction Dispute</option>
              <option value="merchant_agent">Merchant/Agent</option>
              <option value="autopilot_exception">Autopilot Exception</option>
            </select>
            <select value={createForm.priority} onChange={(event) => setCreateForm({ ...createForm, priority: event.target.value })} className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-orbi-text)]">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <input value={createForm.relatedUserId} onChange={(event) => setCreateForm({ ...createForm, relatedUserId: event.target.value })} placeholder="Related user ID" className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-sm text-[var(--color-orbi-text)]" />
          <input value={createForm.relatedTransactionId} onChange={(event) => setCreateForm({ ...createForm, relatedTransactionId: event.target.value })} placeholder="Related transaction ID" className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2 text-sm text-[var(--color-orbi-text)]" />
          <button disabled={!canManage || isActing || !createForm.title || !createForm.body} onClick={createTicket} className="w-full py-3 rounded-xl bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest disabled:opacity-50">Create Audited Case</button>
          {selectedTicket ? (
            <div className="pt-4 border-t border-[var(--color-orbi-border)]">
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-2">Selected Case</div>
              <pre className="text-xs text-[var(--color-orbi-text-muted)] overflow-x-auto bg-black/20 border border-[var(--color-orbi-border)] rounded-xl p-4 max-h-64">{JSON.stringify(selectedTicket, null, 2)}</pre>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

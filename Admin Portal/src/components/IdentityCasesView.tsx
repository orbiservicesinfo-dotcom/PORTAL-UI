import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Fingerprint, Loader2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { toArray } from '../lib/normalizers';
import { useAuth } from '../lib/auth';

type Decision = 'REJECTED' | 'CANCELLED';

const value = (item: Record<string, any>, key: string, fallback = '—') => {
  const found = item[key];
  return found === undefined || found === null || found === '' ? fallback : String(found);
};

const statusTone = (status: string) => {
  if (status === 'MANUAL_REVIEW') return 'bg-amber-500/10 text-amber-700 border-amber-500/20';
  if (status === 'IN_PROGRESS' || status === 'PENDING_PROVIDER') return 'bg-blue-500/10 text-blue-700 border-blue-500/20';
  if (status === 'VERIFIED') return 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20';
  return 'bg-slate-500/10 text-slate-700 border-slate-500/20';
};

export function IdentityCasesView() {
  const { session } = useAuth();
  const role = session?.role || 'AUDIT';
  const canRead = ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT', 'RISK_OFFICER'].includes(role);
  const canDecide = ['SUPER_ADMIN', 'ADMIN', 'RISK_OFFICER'].includes(role);
  const [cases, setCases] = useState<Record<string, any>[]>([]);
  const [status, setStatus] = useState('MANUAL_REVIEW');
  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [decision, setDecision] = useState<Decision>('REJECTED');
  const [reasonCode, setReasonCode] = useState('DOCUMENT_MISMATCH');
  const [reason, setReason] = useState('');

  const refresh = async () => {
    if (!canRead) return;
    setIsLoading(true);
    try {
      const response = await api.admin.identityCases.list({ status, limit: 50 });
      const root = response as any;
      setCases(toArray(root?.data?.cases || root?.cases || root));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Identity case queue is unavailable.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { refresh(); }, [status, canRead]);

  const summary = useMemo(() => ({
    manual: cases.filter((item) => value(item, 'status') === 'MANUAL_REVIEW').length,
    active: cases.filter((item) => ['PENDING_PROVIDER', 'IN_PROGRESS'].includes(value(item, 'status'))).length,
    closed: cases.filter((item) => ['REJECTED', 'CANCELLED', 'VERIFIED'].includes(value(item, 'status'))).length,
  }), [cases]);

  const submitDecision = async () => {
    const caseId = value(selected || {}, 'id', '');
    if (!selected || !caseId || !reason.trim()) return;
    setIsActing(true);
    try {
      const idempotencyKey = `identity-case:${caseId}:${decision}:${crypto.randomUUID()}`;
      await api.admin.identityCases.decide(caseId, { decision, reasonCode, reason: reason.trim() }, idempotencyKey);
      setSelected(null);
      setReason('');
      await refresh();
    } catch (err: any) {
      setError(err?.message || 'The decision was not accepted by Core.');
    } finally {
      setIsActing(false);
    }
  };

  if (!canRead) return <div className="py-24 text-center text-sm text-[var(--color-orbi-text-muted)]">Identity case clearance is required.</div>;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[var(--color-orbi-accent)]"><Fingerprint className="h-4 w-4" /> Identity operations</div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--color-orbi-text)]">Identity Case Queue</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--color-orbi-text-muted)]">Case state is sourced from Core. Portal operators can reject or cancel only; verification remains an approved provider and adjudication workflow.</p>
        </div>
        <button onClick={refresh} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-4 py-3 text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)]"><RefreshCw className="h-4 w-4" /> Refresh</button>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          ['Manual review', summary.manual, ShieldAlert],
          ['Provider active', summary.active, Loader2],
          ['Closed / decided', summary.closed, CheckCircle2],
        ].map(([label, count, Icon]: any) => <section key={label} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 shadow-sm"><Icon className="mb-4 h-5 w-5 text-[var(--color-orbi-accent)]" /><p className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</p><p className="mt-2 font-mono text-3xl text-[var(--color-orbi-text)]">{count}</p></section>)}
      </div>

      <section className="overflow-hidden rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--color-orbi-border)] px-5 py-4 sm:flex-row sm:items-center">
          <div><h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Review queue</h2><p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{canDecide ? 'Your role can reject or cancel actionable cases.' : 'Your role is read-only.'}</p></div>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-orbi-text)]"><option value="MANUAL_REVIEW">Manual review</option><option value="PENDING_PROVIDER">Pending provider</option><option value="IN_PROGRESS">In progress</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option></select>
        </div>
        {error ? <div className="m-5 flex gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-[var(--color-orbi-danger)]"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div> : null}
        {isLoading ? <div className="py-20 text-center text-sm text-[var(--color-orbi-text-muted)]"><Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin text-[var(--color-orbi-accent)]" />Loading identity cases…</div> : <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left"><thead className="bg-[var(--color-orbi-bg)] text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]"><tr><th className="px-5 py-4">Case</th><th className="px-5 py-4">Purpose</th><th className="px-5 py-4">Provider</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Opened</th><th className="px-5 py-4 text-right">Action</th></tr></thead><tbody className="divide-y divide-[var(--color-orbi-border)]">{cases.length === 0 ? <tr><td colSpan={6} className="px-5 py-16 text-center text-sm text-[var(--color-orbi-text-muted)]">No cases match this queue.</td></tr> : cases.map((item) => { const currentStatus = value(item, 'status'); const actionable = ['PENDING_PROVIDER', 'IN_PROGRESS', 'MANUAL_REVIEW'].includes(currentStatus); return <tr key={value(item, 'id')} className="hover:bg-[var(--color-orbi-surface-hover)]"><td className="px-5 py-4 font-mono text-xs text-[var(--color-orbi-accent)]">{value(item, 'id')}</td><td className="px-5 py-4 text-sm text-[var(--color-orbi-text)]">{value(item, 'purpose')}</td><td className="px-5 py-4 text-sm text-[var(--color-orbi-text-muted)]">{value(item, 'provider')}</td><td className="px-5 py-4"><span className={clsx('rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider', statusTone(currentStatus))}>{currentStatus.replaceAll('_', ' ')}</span></td><td className="px-5 py-4 text-xs text-[var(--color-orbi-text-muted)]">{value(item, 'created_at')}</td><td className="px-5 py-4 text-right">{canDecide && actionable ? <button onClick={() => { setSelected(item); setReason(''); }} className="rounded-lg border border-[var(--color-orbi-accent)]/25 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-glow)]">Review</button> : <span className="text-xs text-[var(--color-orbi-text-muted)]">{actionable ? 'Read-only' : 'Final'}</span>}</td></tr>; })}</tbody></table></div>}
      </section>

      {selected ? <div className="fixed inset-0 z-50 flex items-end bg-slate-950/35 p-4 sm:items-center sm:justify-center" role="dialog" aria-modal="true"><section className="w-full max-w-xl rounded-3xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)]">Controlled decision</p><h2 className="mt-1 font-display text-xl font-semibold text-[var(--color-orbi-text)]">Resolve identity case</h2></div><button onClick={() => setSelected(null)} className="rounded-lg p-2 text-[var(--color-orbi-text-muted)]"><X className="h-5 w-5" /></button></div><p className="mt-4 text-sm text-[var(--color-orbi-text-muted)]">This action cannot verify KYC or restore credentials. Core will audit your decision and reason.</p><div className="mt-5 grid grid-cols-2 gap-3"><label className="text-xs font-semibold text-[var(--color-orbi-text-muted)]">Decision<select value={decision} onChange={(event) => setDecision(event.target.value as Decision)} className="mt-2 w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-3 text-sm text-[var(--color-orbi-text)]"><option value="REJECTED">Reject case</option><option value="CANCELLED">Cancel case</option></select></label><label className="text-xs font-semibold text-[var(--color-orbi-text-muted)]">Reason code<input value={reasonCode} onChange={(event) => setReasonCode(event.target.value.toUpperCase())} className="mt-2 w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-3 text-sm text-[var(--color-orbi-text)]" /></label></div><label className="mt-4 block text-xs font-semibold text-[var(--color-orbi-text-muted)]">Internal reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} className="mt-2 min-h-28 w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-3 text-sm text-[var(--color-orbi-text)]" placeholder="Explain the decision for the immutable audit record." /></label><button disabled={isActing || !reason.trim()} onClick={submitDecision} className="mt-5 w-full rounded-xl bg-[var(--color-orbi-accent)] py-3 text-xs font-bold uppercase tracking-widest text-white disabled:opacity-50">{isActing ? 'Submitting…' : `${decision === 'REJECTED' ? 'Reject' : 'Cancel'} case with audit`}</button></section></div> : null}
    </div>
  );
}

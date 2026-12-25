import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CreditCard, Loader2, RefreshCw, ShieldAlert, Truck, Wifi } from 'lucide-react';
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

const moneyOf = (item: any) => {
  const amount = Number(item?.amount ?? item?.totalAmount ?? item?.value ?? item?.settlementAmount ?? 0);
  const currency = valueOf(item, ['currency', 'settlementCurrency'], '');
  return `${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })} ${currency}`.trim();
};

export function GatewayOperationsView() {
  const { hasPermission } = useAuth();
  const canRead = hasPermission('transaction.view') || hasPermission('provider.read');
  const canMutate = hasPermission('transaction.verify') || hasPermission('transaction.reverse') || hasPermission('admin.approve');
  const [orders, setOrders] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [scheduler, setScheduler] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async (silent = false) => {
    if (!canRead) return;
    if (!silent) setIsLoading(true);
    try {
      const [ordersRes, settlementsRes, providersRes, schedulerRes] = await Promise.allSettled([
        api.gateway.orders({ limit: 50 }),
        api.gateway.settlements({ limit: 50 }),
        api.gateway.providers(),
        api.gateway.schedulerHealth(),
      ]);
      if (ordersRes.status === 'fulfilled') setOrders(toArray(ordersRes.value));
      if (settlementsRes.status === 'fulfilled') setSettlements(toArray(settlementsRes.value));
      if (providersRes.status === 'fulfilled') setProviders(toArray(providersRes.value));
      if (schedulerRes.status === 'fulfilled') setScheduler(schedulerRes.value);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Gateway operations unavailable');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [canRead]);

  useEffect(() => {
    const interval = window.setInterval(() => refresh(true), 20000);
    return () => window.clearInterval(interval);
  }, [canRead]);

  const totals = useMemo(() => ({
    pendingOrders: orders.filter((order) => /pending|processing|created/i.test(valueOf(order, ['status'], ''))).length,
    failedOrders: orders.filter((order) => /fail|cancel|reject/i.test(valueOf(order, ['status'], ''))).length,
    openSettlements: settlements.filter((settlement) => !/settled|confirmed|complete/i.test(valueOf(settlement, ['status'], ''))).length,
  }), [orders, settlements]);

  const actOnSettlement = async (settlement: any, action: 'confirm' | 'dispute') => {
    const id = valueOf(settlement, ['settlementId', 'settlement_id', 'id'], '');
    if (!id || !canMutate) return;
    const reason = window.prompt(`${action === 'confirm' ? 'Confirm' : 'Dispute'} gateway settlement ${id}. Enter reason:`);
    if (!reason) return;
    setIsActing(true);
    try {
      if (action === 'confirm') {
        await api.gateway.confirmSettlement(id, { reason });
      } else {
        await api.gateway.disputeSettlement(id, { reason });
      }
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || `Unable to ${action} settlement`);
    } finally {
      setIsActing(false);
    }
  };

  const refundOrder = async (order: any) => {
    const id = valueOf(order, ['orderId', 'order_id', 'id'], '');
    if (!id || !canMutate) return;
    const reason = window.prompt(`Refund gateway order ${id}. Enter reason:`);
    if (!reason) return;
    setIsActing(true);
    try {
      await api.gateway.refundPayment(id, { reason });
      await refresh(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to refund order');
    } finally {
      setIsActing(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Gateway Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">Gateway operations require transaction or provider visibility.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <CreditCard className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            Gateway Operations
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2">Gateway providers, payment orders, settlement confirmation, disputes, refunds, and scheduler health.</p>
        </div>
        <button onClick={() => refresh()} className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          ['Gateway Providers', providers.length, Wifi],
          ['Pending Orders', totals.pendingOrders, CreditCard],
          ['Open Settlements', totals.openSettlements, Truck],
          ['Failed Orders', totals.failedOrders, ShieldAlert],
        ].map(([label, value, Icon]: any) => (
          <div key={label} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
            <Icon className="w-5 h-5 text-[var(--color-orbi-accent)] mb-4" />
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
            <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-2">{value}</div>
          </div>
        ))}
      </div>

      {error ? <div className="border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 rounded-xl p-4 text-sm text-[var(--color-orbi-danger)] font-mono">{error}</div> : null}

      {isLoading ? (
        <div className="py-20 text-center text-[var(--color-orbi-text-muted)]"><Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-[var(--color-orbi-accent)]" />Loading gateway state...</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Payment Orders</h2>
              <span className="text-xs text-[var(--color-orbi-text-muted)]">{orders.length} records</span>
            </div>
            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[560px] overflow-y-auto">
              {orders.length === 0 ? <div className="p-8 text-sm text-[var(--color-orbi-text-muted)]">No gateway orders returned.</div> : orders.map((order) => (
                <div key={valueOf(order, ['orderId', 'order_id', 'id'])} className="p-5 hover:bg-white/[0.02]">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{valueOf(order, ['orderId', 'order_id', 'id'])}</div>
                      <div className="text-sm text-[var(--color-orbi-text)] mt-1">{valueOf(order, ['customerName', 'customer_name', 'merchantName', 'description'], 'Gateway order')}</div>
                      <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">{valueOf(order, ['provider', 'providerCode', 'rail'])} · {moneyOf(order)}</div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-widest border border-[var(--color-orbi-border)] rounded-full px-2 py-1 text-[var(--color-orbi-text-muted)]">{valueOf(order, ['status'])}</span>
                      {canMutate ? (
                        <button disabled={isActing} onClick={() => refundOrder(order)} className="block mt-3 text-[10px] uppercase tracking-widest text-[var(--color-orbi-danger)] hover:underline disabled:opacity-50">Refund</button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Settlements</h2>
              <span className={clsx("text-[10px] uppercase tracking-widest px-2 py-1 rounded-full", scheduler ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]" : "bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]")}>Scheduler {scheduler ? 'seen' : 'unknown'}</span>
            </div>
            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[560px] overflow-y-auto">
              {settlements.length === 0 ? <div className="p-8 text-sm text-[var(--color-orbi-text-muted)]">No gateway settlements returned.</div> : settlements.map((settlement) => (
                <div key={valueOf(settlement, ['settlementId', 'settlement_id', 'id'])} className="p-5 hover:bg-white/[0.02]">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{valueOf(settlement, ['settlementId', 'settlement_id', 'id'])}</div>
                      <div className="text-sm text-[var(--color-orbi-text)] mt-1">{moneyOf(settlement)}</div>
                      <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">{valueOf(settlement, ['provider', 'providerCode'])} · {valueOf(settlement, ['createdAt', 'created_at', 'timestamp'])}</div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-widest border border-[var(--color-orbi-border)] rounded-full px-2 py-1 text-[var(--color-orbi-text-muted)]">{valueOf(settlement, ['status'])}</span>
                      {canMutate ? (
                        <div className="flex gap-3 mt-3 justify-end">
                          <button disabled={isActing} onClick={() => actOnSettlement(settlement, 'confirm')} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-success)] hover:underline disabled:opacity-50">Confirm</button>
                          <button disabled={isActing} onClick={() => actOnSettlement(settlement, 'dispute')} className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-warning)] hover:underline disabled:opacity-50">Dispute</button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

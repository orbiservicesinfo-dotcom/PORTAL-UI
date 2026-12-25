import React, { useMemo, useState } from 'react';
import { Activity, Pause, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import {
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';
import type { PaymentProvider, RoutingRule } from '../types';

export function ProviderRoutingView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, openForm, toast } = useActionModal();
  const [tab, setTab] = useState<'PROVIDERS' | 'RULES'>('PROVIDERS');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'IT';
  const canManage = hasPermission('provider_routing.write') || hasPermission('provider.write') || hasPermission('admin.approve');

  const metrics = useMemo(() => {
    const healthy = store.providers.filter((p) => p.status === 'HEALTHY').length;
    const totalVol = store.providers.reduce((s, p) => s + p.dailyVolumeUsd, 0);
    const avgSuccess =
      store.providers.length > 0
        ? store.providers.reduce((s, p) => s + p.successRatePct, 0) / store.providers.length
        : 0;
    const chartData = store.providers.map((p) => ({ name: p.code, share: p.trafficSharePct, success: p.successRatePct }));
    return { healthy, totalVol, avgSuccess, chartData };
  }, [store.providers]);

  const handleToggleCircuit = async (provider: PaymentProvider) => {
    const isTripped = provider.status === 'CIRCUIT_OPEN' || provider.status === 'MAINTENANCE';
    const nextStatus: PaymentProvider['status'] = isTripped ? 'HEALTHY' : 'CIRCUIT_OPEN';
    const { confirmed, reason } = await confirm({
      title: `${isTripped ? 'Restore' : 'Trip Circuit Breaker'} · ${provider.name}`,
      description: isTripped
        ? 'Traffic will gradually resume routing to this provider.'
        : 'New outbound traffic will immediately shift to its configured failover rail.',
      confirmLabel: isTripped ? 'Restore Rail' : 'Trip Circuit',
      tone: isTripped ? 'primary' : 'danger',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateProvider(provider.id, { status: nextStatus }, reason, actor, role);
    toast(`Provider ${isTripped ? 'restored' : 'isolated'}`, isTripped ? 'success' : 'warning', provider.name);
  };

  const handleEditWeight = async (provider: PaymentProvider) => {
    const res = await openForm({
      title: `Update Routing Policy · ${provider.name}`,
      confirmLabel: 'Save Policy',
      fields: [
        { name: 'priority', label: 'Priority (1 = highest)', type: 'number', defaultValue: String(provider.priority), required: true },
        { name: 'trafficSharePct', label: 'Traffic share (%)', type: 'number', defaultValue: String(provider.trafficSharePct), required: true },
        { name: 'dailyCapUsd', label: 'Daily cap (USD)', type: 'number', defaultValue: String(provider.dailyCapUsd), required: true },
        { name: 'reason', label: 'Change reason', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateProvider(
      provider.id,
      {
        priority: Math.max(1, Number(res.priority) || 1),
        trafficSharePct: Math.min(100, Math.max(0, Number(res.trafficSharePct) || 0)),
        dailyCapUsd: Math.max(0, Number(res.dailyCapUsd) || 0),
      },
      res.reason,
      actor,
      role
    );
    toast('Routing policy updated', 'success', provider.name);
  };

  const handleToggleRule = async (rule: RoutingRule) => {
    const { confirmed, reason } = await confirm({
      title: `${rule.status === 'ACTIVE' ? 'Disable' : 'Enable'} Routing Rule`,
      description: `${rule.name} (${rule.corridor})`,
      confirmLabel: rule.status === 'ACTIVE' ? 'Disable Rule' : 'Enable Rule',
      tone: rule.status === 'ACTIVE' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.toggleRoutingRule(rule.id, reason, actor, role);
    toast('Routing rule updated', 'success', rule.name);
  };

  const providerName = (id?: string) => store.providers.find((p) => p.id === id)?.name || id || '—';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Provider Routing & Failover"
        subtitle="Orchestrate bank rails, card acquirers, mobile money switches, traffic shares, and circuit breakers in real time."
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Healthy Rails" value={`${metrics.healthy} / ${store.providers.length}`} meta="Active settlement paths" tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="24h Routed Volume" value={formatMoney(metrics.totalVol, 'USD', true)} meta="Across all providers" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Mean Auth Success" value={`${metrics.avgSuccess.toFixed(2)}%`} meta="Blended rail conversion" tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Active Routing Rules" value={store.routingRules.filter((r) => r.status === 'ACTIVE').length} meta={`${store.routingRules.length} total rules`} />
        </StaggerItem>
      </StaggerGroup>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Traffic Share Allocation</h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">Percentage of outbound payment flow per connected rail</p>
          </div>
          <Activity className="w-4 h-4 text-[var(--color-orbi-accent)]" />
        </div>
        <div className="h-[210px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics.chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-orbi-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => `${v}%`} tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                contentStyle={{ background: 'var(--color-orbi-surface)', border: '1px solid var(--color-orbi-border)', borderRadius: 12, fontSize: 12 }}
                formatter={(v: any) => [`${v}%`, 'Traffic Share']}
              />
              <Bar dataKey="share" fill="var(--color-orbi-accent)" radius={[6, 6, 0, 0]} maxBarSize={52} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'PROVIDERS', label: 'Connected Providers', count: store.providers.length },
          { value: 'RULES', label: 'Corridor Rules', count: store.routingRules.length },
        ]}
      />

      {tab === 'PROVIDERS' ? (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Failover</th>
                  <th className="py-3 px-4 text-right">Success / Latency</th>
                  <th className="py-3 px-4 text-right">Volume / Cap</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.providers.map((p) => {
                  const isolated = p.status === 'CIRCUIT_OPEN' || p.status === 'MAINTENANCE';
                  return (
                    <tr key={p.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--color-orbi-text)]">{p.name}</div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                          P{p.priority} · {p.category.replace('_', ' ')} · {p.trafficSharePct}% share · {formatRelativeTime(p.lastCheckedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                        {providerName(p.failoverProviderId)}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs">
                        <div className="text-[var(--color-orbi-text)]">{p.successRatePct.toFixed(2)}%</div>
                        <div className="text-[var(--color-orbi-text-muted)]">{p.avgLatencyMs} ms</div>
                      </td>
                      <td className="py-3 px-4 text-right font-numeric text-xs">
                        <div className="text-[var(--color-orbi-text)]">{formatMoney(p.dailyVolumeUsd, 'USD', true)}</div>
                        <div className="text-[var(--color-orbi-text-muted)]">of {formatMoney(p.dailyCapUsd, 'USD', true)}</div>
                      </td>
                      <td className="py-3 px-4"><StatusText status={p.status === 'CIRCUIT_OPEN' ? 'BLOCKED' : p.status} /></td>
                      <td className="py-3 px-4 text-right">
                        {canManage && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEditWeight(p)}
                              className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                            >
                              Policy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleCircuit(p)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-white ${isolated ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}`}
                            >
                              {isolated ? <RefreshCw className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                              {isolated ? 'Restore' : 'Trip'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Rule / Corridor</th>
                  <th className="py-3 px-4">Primary → Fallback</th>
                  <th className="py-3 px-4 text-right">Max Txn</th>
                  <th className="py-3 px-4 text-right">24h Routed</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.routingRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--color-orbi-text)]">{rule.name}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{rule.corridor} · {rule.condition}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                      {providerName(rule.primaryProviderId)} → {providerName(rule.fallbackProviderId)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric">{formatMoney(rule.maxAmountUsd, 'USD', true)}</td>
                    <td className="py-3 px-4 text-right font-numeric">{rule.routedCount24h.toLocaleString()}</td>
                    <td className="py-3 px-4"><StatusText status={rule.status === 'DISABLED' ? 'PAUSED' : rule.status} /></td>
                    <td className="py-3 px-4 text-right">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                        >
                          {rule.status === 'ACTIVE' ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          {rule.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

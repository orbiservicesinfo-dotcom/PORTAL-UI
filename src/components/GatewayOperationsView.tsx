import React, { useMemo, useState } from 'react';
import { KeyRound, Pause, Play, RefreshCw } from 'lucide-react';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import {
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  formatRelativeTime,
} from './ui/Primitives';
import type { GatewayEndpoint } from '../types';

export function GatewayOperationsView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { confirm, openForm, toast } = useActionModal();
  const [envFilter, setEnvFilter] = useState<'ALL' | 'PRODUCTION' | 'SANDBOX'>('ALL');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'IT';
  const canManage = hasPermission('provider.write') || hasPermission('admin.approve');

  const filtered = useMemo(
    () => (envFilter === 'ALL' ? store.gatewayEndpoints : store.gatewayEndpoints.filter((g) => g.environment === envFilter)),
    [store.gatewayEndpoints, envFilter]
  );

  const totalRpm = store.gatewayEndpoints.reduce((s, g) => s + g.currentRpm, 0);
  const totalRetries = store.gatewayEndpoints.reduce((s, g) => s + g.webhookRetryCount, 0);
  const avgP95 = store.gatewayEndpoints.length
    ? Math.round(store.gatewayEndpoints.reduce((s, g) => s + g.p95LatencyMs, 0) / store.gatewayEndpoints.length)
    : 0;

  const handleToggle = async (ep: GatewayEndpoint) => {
    const nextStatus: GatewayEndpoint['status'] = ep.status === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'ACTIVE' ? 'Resume' : 'Pause'} ${ep.name}`,
      description: `Endpoint ${ep.endpointPath} (${ep.environment}).`,
      confirmLabel: nextStatus === 'ACTIVE' ? 'Resume Gateway' : 'Enter Maintenance',
      tone: nextStatus === 'ACTIVE' ? 'primary' : 'warning',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateGatewayEndpoint(ep.id, { status: nextStatus }, reason, actor, role);
    toast('Gateway status updated', 'success', `${ep.name} → ${nextStatus}`);
  };

  const handleRateLimit = async (ep: GatewayEndpoint) => {
    const res = await openForm({
      title: `Adjust Rate Limit · ${ep.name}`,
      confirmLabel: 'Apply Limit',
      fields: [
        { name: 'rpm', label: 'Rate limit (requests/min)', type: 'number', defaultValue: String(ep.rateLimitPerMin), required: true },
        { name: 'reason', label: 'Audit reason', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateGatewayEndpoint(
      ep.id,
      { rateLimitPerMin: Math.max(10, Number(res.rpm) || ep.rateLimitPerMin) },
      res.reason,
      actor,
      role
    );
    toast('Rate limit updated', 'success', `${ep.name} capped at ${res.rpm} rpm`);
  };

  const handleRotateKey = async (ep: GatewayEndpoint) => {
    const { confirmed, reason } = await confirm({
      title: `Rotate Signing Secret · ${ep.name}`,
      description: 'Generates a fresh HMAC / mutual-TLS signing timestamp and records the rotation in the security audit trail.',
      confirmLabel: 'Rotate Secret',
      tone: 'warning',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateGatewayEndpoint(
      ep.id,
      { keyRotatedAt: new Date().toISOString() },
      reason,
      actor,
      role
    );
    toast('Signing key rotated', 'success', ep.name);
  };

  const handleFlushRetries = async (ep: GatewayEndpoint) => {
    bankingActions.updateGatewayEndpoint(
      ep.id,
      { webhookRetryCount: 0, status: ep.status === 'THROTTLED' ? 'ACTIVE' : ep.status },
      'Manual webhook dead-letter retry replay executed',
      actor,
      role
    );
    toast('Webhook queue replayed', 'success', `${ep.webhookRetryCount} pending deliveries cleared`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gateway & API Operations"
        subtitle="Control REST ingestion gateways, ISO 20022 clearing bridges, webhook queues, rate limits, and signing key rotation."
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Live Throughput" value={`${totalRpm.toLocaleString()} rpm`} meta="Combined active gateways" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Mean p95 Latency" value={`${avgP95} ms`} meta="End-to-end gateway response" tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Pending Webhook Retries" value={totalRetries} meta="Dead-letter retry queue" tone={totalRetries > 0 ? 'warning' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Active Endpoints" value={store.gatewayEndpoints.filter((g) => g.status === 'ACTIVE').length} meta={`${store.gatewayEndpoints.length} configured channels`} />
        </StaggerItem>
      </StaggerGroup>

      <SegmentedTabs
        value={envFilter}
        onChange={setEnvFilter}
        tabs={[
          { value: 'ALL', label: 'All Environments', count: store.gatewayEndpoints.length },
          { value: 'PRODUCTION', label: 'Production', count: store.gatewayEndpoints.filter((g) => g.environment === 'PRODUCTION').length },
          { value: 'SANDBOX', label: 'Sandbox', count: store.gatewayEndpoints.filter((g) => g.environment === 'SANDBOX').length },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((ep) => {
          const loadPct = Math.min(100, Math.round((ep.currentRpm / Math.max(1, ep.rateLimitPerMin)) * 100));
          return (
            <div key={ep.id} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[var(--color-orbi-text)] truncate">{ep.name}</h3>
                  <p className="mt-0.5 text-xs font-mono text-[var(--color-orbi-text-muted)] truncate">{ep.endpointPath}</p>
                </div>
                <StatusText status={ep.status === 'THROTTLED' ? 'DEGRADED' : ep.status === 'MAINTENANCE' ? 'PAUSED' : ep.status} />
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Traffic</div>
                  <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-text)]">{ep.currentRpm} / {ep.rateLimitPerMin}</div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Error Rate</div>
                  <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-text)]">{ep.errorRatePct.toFixed(2)}%</div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">p95 Latency</div>
                  <div className="mt-0.5 font-numeric font-semibold text-sm text-[var(--color-orbi-text)]">{ep.p95LatencyMs} ms</div>
                </div>
              </div>

              <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${loadPct}%`,
                    backgroundColor: loadPct > 85 ? 'var(--color-orbi-warning)' : 'var(--color-orbi-accent)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
                <span>{ep.channel.replace('_', ' ')} · {ep.environment} · Key rotated {formatRelativeTime(ep.keyRotatedAt)}</span>
                <span>Heartbeat {formatRelativeTime(ep.lastHeartbeatAt)}</span>
              </div>

              {canManage && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--color-orbi-border)]">
                  <button
                    type="button"
                    onClick={() => handleRateLimit(ep)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    Rate Limit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateKey(ep)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Rotate Key
                  </button>
                  {ep.webhookRetryCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleFlushRetries(ep)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-medium text-white"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Replay {ep.webhookRetryCount}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggle(ep)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] ml-auto"
                  >
                    {ep.status === 'ACTIVE' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {ep.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

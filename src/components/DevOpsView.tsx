import React, { useMemo, useState } from 'react';
import { Code2, Database, RefreshCw, RotateCcw, Server, ShieldCheck, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import type { SystemHealth } from '../types';
import { useBankingStore } from '../lib/bankingStore';
import { probeOrbiCore, useCoreBridgeStatus } from '../lib/coreBridge';
import {
  clearAllLocalSeedData,
  restoreLocalSeedData,
  useLocalSeedStatus,
} from '../lib/localSeedManager';
import { getSdkCoverageSummary, SDK_ENDPOINT_REGISTRY } from '../lib/sdkEndpoints';
import { useActionModal } from './ui/ActionModal';
import { StaggerGroup, StaggerItem } from './ui/Motion';
import { MetricTile, PageHeader, StatusText, formatDateTime } from './ui/Primitives';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DevOpsView({ health }: { health: SystemHealth }) {
  const store = useBankingStore();
  const bridge = useCoreBridgeStatus();
  const seedStatus = useLocalSeedStatus();
  const { confirm, toast } = useActionModal();
  const [checking, setChecking] = useState(false);
  const [endpointFilter, setEndpointFilter] = useState<'ALL' | 'LIVE_CORE' | 'PROPOSED_CORE'>('ALL');

  const sdkSummary = useMemo(() => getSdkCoverageSummary(), []);
  const filteredEndpoints = useMemo(
    () =>
      endpointFilter === 'ALL'
        ? SDK_ENDPOINT_REGISTRY
        : SDK_ENDPOINT_REGISTRY.filter((e) => e.status === endpointFilter),
    [endpointFilter]
  );

  const handleProbe = async () => {
    setChecking(true);
    const result = await probeOrbiCore();
    setChecking(false);
    toast(
      result.mode === 'live' ? 'ORBI Core connected' : 'ORBI Core BFF unreachable',
      result.mode === 'live' ? 'success' : 'info',
      result.mode === 'live'
        ? `Responding in ${result.latencyMs ?? 0}ms via same-origin proxy.`
        : 'Running on local browser seed store until ORBI_CORE_API_BASE_URL & BFF are configured.'
    );
  };

  const handleClearSeedData = async () => {
    const res = await confirm({
      title: 'Clear All Local Seed Data',
      description:
        'Removes all browser-local preview datasets (ledger, controls, compliance, announcements) and keeps reloads clean until restored or served by live ORBI Core.',
      confirmLabel: 'Clear Seed Data',
      tone: 'danger',
    });
    if (!res.confirmed) return;
    clearAllLocalSeedData();
    toast(
      'Local seed data cleared',
      'success',
      'All browser seed stores removed. SDK fallback is now disabled until restored.'
    );
  };

  const handleRestoreSeedData = async () => {
    const res = await confirm({
      title: 'Restore Local Seed Data',
      description:
        'Re-populates browser-local preview datasets for offline UI testing and re-enables SDK preview fallback.',
      confirmLabel: 'Restore Seed Data',
      tone: 'primary',
    });
    if (!res.confirmed) return;
    restoreLocalSeedData();
    toast('Local seed data restored', 'success', 'Browser preview datasets have been regenerated.');
  };

  const healthyProviders = store.providers.filter((p) => p.status === 'HEALTHY').length;
  const activeGateways = store.gatewayEndpoints.filter((g) => g.status === 'ACTIVE').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Infrastructure & ORBI Core Link"
        subtitle="Inspect connection state between this Admin Portal, server/portal-bff.ts, and your sovereign ORBI Core backend & database."
        actions={
          <button
            type="button"
            onClick={handleProbe}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', checking && 'animate-spin')} />
            Re-check Core Link
          </button>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="ORBI Core Link"
            value={bridge.mode === 'live' ? 'Connected' : bridge.mode === 'checking' ? 'Checking…' : 'Preview Store'}
            meta={bridge.mode === 'live' && bridge.latencyMs !== null ? `${bridge.latencyMs}ms BFF probe` : 'Awaiting BFF env vars'}
            tone={bridge.mode === 'live' ? 'success' : 'warning'}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="SDK Routes Covered"
            value={`${sdkSummary.live} / ${sdkSummary.total}`}
            meta={`${sdkSummary.proposed} proposed for Core team`}
            tone="accent"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Healthy Rails"
            value={`${healthyProviders} / ${store.providers.length}`}
            meta={`${activeGateways} / ${store.gatewayEndpoints.length} gateways active`}
            tone="success"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Local Seed Data"
            value={seedStatus.seedCleared ? 'Cleared' : 'Active'}
            meta={
              seedStatus.seedCleared
                ? 'Live Core only'
                : `${seedStatus.totalRecords} records · ${formatBytes(seedStatus.totalBytes)}`
            }
            tone={seedStatus.seedCleared ? 'default' : 'warning'}
          />
        </StaggerItem>
      </StaggerGroup>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--color-orbi-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Backend Connection Architecture</h2>
            </div>
            <StatusText status={bridge.mode === 'live' ? 'ACTIVE' : 'PENDING'} />
          </div>
          <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
            The portal communicates strictly same-origin via <span className="font-mono text-[var(--color-orbi-text-secondary)]">src/lib/orbi-admin-sdk.ts</span> → <span className="font-mono text-[var(--color-orbi-text-secondary)]">server/portal-bff.ts</span> → <span className="font-mono text-[var(--color-orbi-text-secondary)]">/Orbi Core</span> (PostgreSQL/Supabase, Valkey/Redis, Keycloak OIDC, and consumer mobile app APIs).
          </p>
          <div className="divide-y divide-[var(--color-orbi-border)] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--color-orbi-text-muted)]">Same-Origin Endpoint</span>
              <span className="font-mono text-[var(--color-orbi-text)] truncate max-w-[260px]">{bridge.endpoint}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--color-orbi-text-muted)]">Core Release Version</span>
              <span className="font-mono text-[var(--color-orbi-text)]">{health.version}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--color-orbi-text-muted)]">Last Probe</span>
              <span className="font-numeric text-[var(--color-orbi-text)]">{formatDateTime(bridge.checkedAt)}</span>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] p-3.5 font-mono text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-1 text-[var(--color-orbi-text-secondary)]">
            <div>ORBI_CORE_API_BASE_URL</div>
            <div>ORBI_OIDC_ISSUER</div>
            <div>ORBI_OIDC_CLIENT_ID</div>
            <div>ORBI_OIDC_CLIENT_SECRET</div>
            <div>ORBI_PORTAL_SESSION_COOKIE_SECRET</div>
            <div>ORBI_PORTAL_REDIS_URL</div>
          </div>
          <div className="flex items-start gap-2 text-xs text-[var(--color-orbi-text-muted)]">
            <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-success)] shrink-0 mt-0.5" />
            <span>Staff OIDC bearer tokens remain server-side inside the BFF and are never exposed to browser JavaScript.</span>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[var(--color-orbi-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Local Browser Seed Data</h2>
            </div>
            <span
              className={clsx(
                'text-[11px] font-medium',
                seedStatus.seedCleared ? 'text-[var(--color-orbi-text-muted)]' : 'text-[var(--color-orbi-warning)]'
              )}
            >
              {seedStatus.seedCleared ? 'Cleared (Live Only)' : 'Active (Preview Fallback)'}
            </span>
          </div>
          <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
            Seed datasets stay isolated in browser storage so every control can be tested before live Core wiring. Clearing removes all local seed records and disables SDK preview fallback across reloads.
          </p>

          <div className="divide-y divide-[var(--color-orbi-border)] text-xs">
            {seedStatus.stores.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[var(--color-orbi-text)] font-medium truncate">{item.label}</div>
                  <div className="font-mono text-[11px] text-[var(--color-orbi-text-muted)] truncate">{item.storageKey}</div>
                </div>
                <div className="text-right shrink-0 font-numeric">
                  <div className="text-[var(--color-orbi-text)]">{item.records} rows</div>
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{formatBytes(item.bytes)}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] p-3 space-y-1.5 text-[11px]">
            <div className="text-[var(--color-orbi-text-muted)]">One-command clear (DevTools Console / CLI)</div>
            <div className="font-mono text-[var(--color-orbi-text-secondary)]">window.ORBI_CLEAR_SEED_DATA()</div>
            <div className="font-mono text-[var(--color-orbi-text-muted)]">npm run clear-seed</div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleClearSeedData}
              disabled={seedStatus.seedCleared}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-danger)] hover:opacity-90 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Seed Data
            </button>
            <button
              type="button"
              onClick={handleRestoreSeedData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Seed Data
            </button>
          </div>
        </div>
      </div>

      {/* SDK Endpoint Registry Summary */}
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[var(--color-orbi-accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Frontend SDK Route Registry</h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)]">
                Full backend developer specification available in <span className="font-mono text-[var(--color-orbi-text-secondary)]">docs/FRONTEND_SDK.md</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {(['ALL', 'LIVE_CORE', 'PROPOSED_CORE'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setEndpointFilter(filter)}
                className={clsx(
                  'px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap',
                  endpointFilter === filter
                    ? 'bg-[var(--color-orbi-accent)] text-white font-medium'
                    : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                )}
              >
                {filter === 'ALL'
                  ? `All (${sdkSummary.total})`
                  : filter === 'LIVE_CORE'
                    ? `Live Core (${sdkSummary.live})`
                    : `Proposed (${sdkSummary.proposed})`}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[var(--color-orbi-surface-elevated)] border-b border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Control</th>
                <th className="py-2.5 px-3 font-medium">Method & Route</th>
                <th className="py-2.5 px-3 font-medium">SDK Call</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Auth / Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)]">
              {filteredEndpoints.map((entry) => (
                <tr key={entry.id} className="hover:bg-[var(--color-orbi-surface-hover)]/50">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-[var(--color-orbi-text)]">{entry.control}</div>
                    <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{entry.view}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--color-orbi-text-secondary)]">
                    <span className="font-semibold text-[var(--color-orbi-text)] mr-1.5">{entry.method}</span>
                    {entry.route}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--color-orbi-text-muted)]">{entry.sdkMethod}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={clsx(
                        'font-medium',
                        entry.status === 'LIVE_CORE'
                          ? 'text-[var(--color-orbi-success)]'
                          : 'text-[var(--color-orbi-warning)]'
                      )}
                    >
                      {entry.status === 'LIVE_CORE' ? 'Live Core' : 'Proposed'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-[11px] text-[var(--color-orbi-text-muted)]">
                    {entry.auth}
                    {entry.stepUpMfa ? ' · MFA' : ''}
                    {entry.idempotent ? ' · Idempotent' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

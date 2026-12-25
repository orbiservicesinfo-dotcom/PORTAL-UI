import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import clsx from 'clsx';
import type { BranchRecord, CrossBranchActivity } from '../../types';
import { useTheme } from '../../lib/theme';
import { formatMoney } from '../ui/Primitives';

type ChartMode = 'performance' | 'customers' | 'vault' | 'flow';

interface ChartRow {
  branchId: string;
  label: string;
  fullName: string;
  country: string;
  countryCode: string;
  region: string;
  dailyVolumeUsd: number;
  vaultBalanceUsd: number;
  dailyCashLimitUsd: number;
  homeClients: number;
  crossBranchServicedCount: number;
  totalCustomersServiced: number;
  inboundFlowUsd: number;
  outboundFlowUsd: number;
  crossBranchFlowUsd: number;
}

interface Props {
  branches: BranchRecord[];
  activities: CrossBranchActivity[];
  onSelectBranch?: (branchId: string) => void;
  defaultMode?: ChartMode;
}

function compactUsd(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${Math.round(value / 1_000)}K`;
  return `$${Math.round(value)}`;
}

function shortBranchLabel(branch: BranchRecord): string {
  const base = branch.name.replace(/\s+Branch$/i, '').replace(/\s+HQ$/i, ' HQ');
  const trimmed = base.length > 16 ? `${base.slice(0, 14)}…` : base;
  return `${trimmed} (${branch.countryCode})`;
}

export function BranchPerformanceChart({
  branches,
  activities,
  onSelectBranch,
  defaultMode = 'performance',
}: Props) {
  const { theme } = useTheme();
  const [mode, setMode] = useState<ChartMode>(defaultMode);

  const isDark = theme === 'dark';
  const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? 'rgba(148,163,184,0.24)' : 'rgba(15,23,42,0.12)';
  const tooltipText = isDark ? '#f8fafc' : '#0f172a';
  const tooltipMuted = isDark ? '#94a3b8' : '#64748b';

  const seriesColors = {
    primary: isDark ? '#3b82f6' : '#2563eb',
    secondary: isDark ? '#10b981' : '#059669',
    tertiary: isDark ? '#f59e0b' : '#d97706',
    muted: isDark ? '#64748b' : '#94a3b8',
  };

  const rows = useMemo<ChartRow[]>(() => {
    return branches
      .map((br) => {
        const inbound = activities.filter(
          (a) => a.servicingBranchId === br.id && a.status !== 'BLOCKED',
        );
        const outbound = activities.filter(
          (a) => a.homeBranchId === br.id && a.isCrossBranch && a.status !== 'BLOCKED',
        );
        const inboundFlowUsd = inbound.reduce((sum, a) => sum + (Number(a.usdEquivalent) || 0), 0);
        const outboundFlowUsd = outbound.reduce((sum, a) => sum + (Number(a.usdEquivalent) || 0), 0);
        const crossBranchServicedCount = inbound.filter((a) => a.isCrossBranch).length;
        const uniqueServicedClients = new Set([
          ...inbound.map((a) => a.clientUserId),
        ]).size;
        const totalCustomersServiced = br.clientCount + uniqueServicedClients;

        return {
          branchId: br.id,
          label: shortBranchLabel(br),
          fullName: br.name,
          country: br.country,
          countryCode: br.countryCode,
          region: br.region,
          dailyVolumeUsd: br.dailyVolumeUsd,
          vaultBalanceUsd: br.vaultBalanceUsd,
          dailyCashLimitUsd: br.policy.dailyCashLimitUsd,
          homeClients: br.clientCount,
          crossBranchServicedCount,
          totalCustomersServiced,
          inboundFlowUsd,
          outboundFlowUsd,
          crossBranchFlowUsd: inboundFlowUsd + outboundFlowUsd,
        };
      })
      .sort((a, b) =>
        mode === 'customers'
          ? b.totalCustomersServiced - a.totalCustomersServiced
          : mode === 'vault'
          ? b.vaultBalanceUsd - a.vaultBalanceUsd
          : mode === 'flow'
          ? b.crossBranchFlowUsd - a.crossBranchFlowUsd
          : b.dailyVolumeUsd - a.dailyVolumeUsd,
      );
  }, [branches, activities, mode]);

  const totals = useMemo(() => {
    const dailyVol = rows.reduce((s, r) => s + r.dailyVolumeUsd, 0);
    const vault = rows.reduce((s, r) => s + r.vaultBalanceUsd, 0);
    const crossFlow = rows.reduce((s, r) => s + r.inboundFlowUsd, 0);
    const customers = rows.reduce((s, r) => s + r.totalCustomersServiced, 0);
    const crossEvents = rows.reduce((s, r) => s + r.crossBranchServicedCount, 0);
    return { dailyVol, vault, crossFlow, customers, crossEvents };
  }, [rows]);

  if (branches.length === 0) return null;

  const modes: { id: ChartMode; label: string }[] = [
    { id: 'performance', label: 'Volume & Customers' },
    { id: 'customers', label: 'Customers Serviced' },
    { id: 'flow', label: 'Cross-Branch Flow' },
    { id: 'vault', label: 'Vault vs Limit' },
  ];

  return (
    <section
      aria-label="Cross-branch financial performance and customers serviced chart"
      className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">
            Cross-Branch Performance & Customers Serviced
          </h2>
          <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 tabular-nums">
            {branches.length} branch{branches.length === 1 ? '' : 'es'}
            {' · '}
            Daily vol {formatMoney(totals.dailyVol, 'USD', true)}
            {' · '}
            Vault {formatMoney(totals.vault, 'USD', true)}
            {' · '}
            Cross-branch {formatMoney(totals.crossFlow, 'USD', true)} ({totals.crossEvents} txns)
            {' · '}
            {totals.customers.toLocaleString()} customers serviced
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 overflow-x-auto max-w-full shrink-0">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={clsx(
                'px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                mode === m.id
                  ? 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text)] border border-[var(--color-orbi-border-strong)]'
                  : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] border border-transparent',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      <div className="w-full h-[290px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={rows}
            margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
            onClick={(state) => {
              const payload = (state as { activePayload?: Array<{ payload?: ChartRow }> })?.activePayload;
              const clickedId = payload?.[0]?.payload?.branchId;
              if (clickedId && onSelectBranch) onSelectBranch(clickedId);
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisColor, fontSize: 11 }}
              axisLine={{ stroke: gridColor }}
              tickLine={false}
              interval={0}
              height={36}
            />
            <YAxis
              yAxisId="left"
              tick={{ fill: axisColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={60}
              tickFormatter={(v: number) =>
                mode === 'customers' ? v.toLocaleString() : compactUsd(v)
              }
            />
            {mode === 'performance' && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fill: seriesColors.tertiary, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={(v: number) => v.toLocaleString()}
              />
            )}
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.04)' }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const d = payload[0]?.payload as ChartRow | undefined;
                if (!d) return null;
                return (
                  <div
                    className="rounded-xl border px-3.5 py-3 shadow-xl text-xs min-w-[230px]"
                    style={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      color: tooltipText,
                    }}
                  >
                    <div className="font-semibold">{d.fullName}</div>
                    <div className="text-[11px] mb-2" style={{ color: tooltipMuted }}>
                      {d.country} · {d.region}
                    </div>
                    <div className="space-y-1 tabular-nums">
                      <div className="flex items-center justify-between gap-4">
                        <span style={{ color: tooltipMuted }}>Daily Volume</span>
                        <span className="font-medium">{formatMoney(d.dailyVolumeUsd, 'USD', true)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span style={{ color: tooltipMuted }}>Vault Balance</span>
                        <span className="font-medium">{formatMoney(d.vaultBalanceUsd, 'USD', true)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span style={{ color: tooltipMuted }}>Cross-Branch In</span>
                        <span className="font-medium">{formatMoney(d.inboundFlowUsd, 'USD', true)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span style={{ color: tooltipMuted }}>Home Outbound</span>
                        <span className="font-medium">{formatMoney(d.outboundFlowUsd, 'USD', true)}</span>
                      </div>
                      <div
                        className="pt-1.5 mt-1.5 border-t flex items-center justify-between gap-4"
                        style={{ borderColor: tooltipBorder }}
                      >
                        <span style={{ color: tooltipMuted }}>Customers Serviced</span>
                        <span className="font-semibold" style={{ color: seriesColors.tertiary }}>
                          {d.totalCustomersServiced.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span style={{ color: tooltipMuted }}>Home · Cross-Branch</span>
                        <span>
                          {d.homeClients.toLocaleString()} · {d.crossBranchServicedCount}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 11, color: axisColor, paddingTop: 4 }}
              iconType="circle"
              iconSize={8}
            />

            {mode === 'performance' && (
              <>
                <Bar
                  yAxisId="left"
                  dataKey="dailyVolumeUsd"
                  name="Daily Volume ($)"
                  fill={seriesColors.primary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
                <Bar
                  yAxisId="left"
                  dataKey="inboundFlowUsd"
                  name="Cross-Branch Serviced ($)"
                  fill={seriesColors.secondary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="totalCustomersServiced"
                  name="Customers Serviced"
                  stroke={seriesColors.tertiary}
                  strokeWidth={2.2}
                  dot={{ r: 3.5, fill: seriesColors.tertiary, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </>
            )}

            {mode === 'customers' && (
              <>
                <Bar
                  yAxisId="left"
                  dataKey="homeClients"
                  name="Home Attributed Clients"
                  fill={seriesColors.primary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
                <Bar
                  yAxisId="left"
                  dataKey="crossBranchServicedCount"
                  name="Cross-Branch Customers Serviced"
                  fill={seriesColors.tertiary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
              </>
            )}

            {mode === 'flow' && (
              <>
                <Bar
                  yAxisId="left"
                  dataKey="inboundFlowUsd"
                  name="Serviced Here (Inbound $)"
                  fill={seriesColors.secondary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
                <Bar
                  yAxisId="left"
                  dataKey="outboundFlowUsd"
                  name="Home-Branch Outbound ($)"
                  fill={seriesColors.primary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
              </>
            )}

            {mode === 'vault' && (
              <>
                <Bar
                  yAxisId="left"
                  dataKey="vaultBalanceUsd"
                  name="Vault Balance ($)"
                  fill={seriesColors.secondary}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
                <Bar
                  yAxisId="left"
                  dataKey="dailyCashLimitUsd"
                  name="Daily Cash Limit ($)"
                  fill={seriesColors.muted}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  className={onSelectBranch ? 'cursor-pointer' : undefined}
                />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

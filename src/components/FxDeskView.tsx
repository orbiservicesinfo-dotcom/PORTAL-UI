import React, { useMemo } from 'react';
import { Pause, Play, SlidersHorizontal } from 'lucide-react';
import type { FxCorridor } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import {
  downloadCsv,
  ExportButton,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  StatusText,
} from './ui/Primitives';

export function FxDeskView() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const summary = useMemo(() => {
    const volume = store.fxCorridors.reduce((s, c) => s + c.dailyVolume, 0);
    const exposure = store.fxCorridors.reduce((s, c) => s + c.exposure, 0);
    const limit = store.fxCorridors.reduce((s, c) => s + c.exposureLimit, 0);
    const alerts = store.fxCorridors.filter((c) => c.status === 'HEDGE_ALERT' || c.providerHealth !== 'HEALTHY').length;
    return { volume, exposure, limit, alerts };
  }, [store.fxCorridors]);

  const editCorridor = async (c: FxCorridor) => {
    const form = await openForm({
      title: `Configure ${c.pair} Margin & Limit`,
      description: `Provider: ${c.provider} · Mid Rate: ${c.midRate.toFixed(4)}`,
      confirmLabel: 'Save Policy',
      fields: [
        { name: 'buyMarginBps', label: 'Buy margin (bps)', type: 'number', required: true, defaultValue: String(c.buyMarginBps) },
        { name: 'sellMarginBps', label: 'Sell margin (bps)', type: 'number', required: true, defaultValue: String(c.sellMarginBps) },
        { name: 'exposureLimit', label: 'Max exposure limit (USD)', type: 'number', required: true, defaultValue: String(c.exposureLimit) },
        { name: 'reason', label: 'Treasury reason', type: 'textarea', required: true, placeholder: 'Explain spread or exposure cap adjustment…' },
      ],
    });
    if (!form) return;

    bankingActions.updateFxCorridor(
      c.id,
      {
        buyMarginBps: Math.max(0, Number(form.buyMarginBps) || c.buyMarginBps),
        sellMarginBps: Math.max(0, Number(form.sellMarginBps) || c.sellMarginBps),
        exposureLimit: Math.max(1000, Number(form.exposureLimit) || c.exposureLimit),
      },
      form.reason.trim(),
      session?.user.name || 'FX Officer',
      session?.role || 'ACCOUNTANT'
    );
    toast(`Updated ${c.pair}`, 'success', 'New spreads and exposure limits are active.');
  };

  const toggleStatus = async (c: FxCorridor) => {
    const next = c.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    const res = await confirm({
      title: `${next === 'PAUSED' ? 'Pause' : 'Resume'} ${c.pair} corridor`,
      description:
        next === 'PAUSED'
          ? 'New FX conversions for this corridor will be halted until resumed.'
          : 'Enable live quoting and settlement routing for this corridor.',
      confirmLabel: next === 'PAUSED' ? 'Pause Corridor' : 'Resume Corridor',
      tone: next === 'PAUSED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;

    bankingActions.updateFxCorridor(
      c.id,
      { status: next },
      res.reason,
      session?.user.name || 'FX Officer',
      session?.role || 'ACCOUNTANT'
    );
    toast(`${c.pair} ${next.toLowerCase()}`, 'info', res.reason);
  };

  const exportCsv = () => {
    downloadCsv(
      'orbi-fx-corridors.csv',
      ['Pair', 'Mid Rate', 'Buy bps', 'Sell bps', 'Daily Volume', 'Exposure', 'Limit', 'Provider', 'Status'],
      store.fxCorridors.map((c) => [c.pair, c.midRate, c.buyMarginBps, c.sellMarginBps, c.dailyVolume, c.exposure, c.exposureLimit, c.provider, c.status])
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="FX Treasury Desk"
        subtitle="Manage multi-currency corridors, buy/sell spread margins, net open exposure limits, provider health, and reconciliation controls."
        actions={<ExportButton onClick={exportCsv} />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricTile label="24h Converted Volume" value={formatMoney(summary.volume, 'USD', true)} meta={`${store.fxCorridors.length} configured corridors`} />
        <MetricTile label="Net Open Exposure" value={formatMoney(summary.exposure, 'USD', true)} meta={`Across active liquidity pools`} />
        <MetricTile label="Aggregate Limit Cap" value={formatMoney(summary.limit, 'USD', true)} meta={`${Math.round((summary.exposure / Math.max(1, summary.limit)) * 100)}% utilized`} />
        <MetricTile label="Hedge / Health Alerts" value={String(summary.alerts)} meta={summary.alerts > 0 ? 'Requires treasury review' : 'All providers healthy'} tone={summary.alerts > 0 ? 'warning' : 'success'} />
      </div>

      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Corridor</th>
                <th className="py-3 px-4 text-right">Mid Rate</th>
                <th className="py-3 px-4 text-right">Buy / Sell (bps)</th>
                <th className="py-3 px-4 text-right">24h Volume</th>
                <th className="py-3 px-4">Exposure Utilization</th>
                <th className="py-3 px-4">Provider</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {store.fxCorridors.map((c) => {
                const util = Math.min(100, Math.round((c.exposure / Math.max(1, c.exposureLimit)) * 100));
                const buyRate = c.midRate * (1 - c.buyMarginBps / 10000);
                const sellRate = c.midRate * (1 + c.sellMarginBps / 10000);
                return (
                  <tr key={c.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <div className="font-semibold text-[var(--color-orbi-text)]">{c.pair}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Updated {formatRelativeTime(c.lastUpdated)}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-numeric text-xs font-medium text-[var(--color-orbi-text)]">{c.midRate.toFixed(4)}</div>
                      <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                        {buyRate.toFixed(2)} / {sellRate.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {c.buyMarginBps} / {c.sellMarginBps}
                    </td>
                    <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)] whitespace-nowrap">
                      {formatMoney(c.dailyVolume, 'USD', true)}
                    </td>
                    <td className="py-3.5 px-4 min-w-[180px]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-numeric text-[var(--color-orbi-text-secondary)]">{formatMoney(c.exposure, 'USD', true)}</span>
                        <span className="font-numeric text-[var(--color-orbi-text-muted)]">{util}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${util}%`,
                            backgroundColor: util >= 85 ? '#DC2626' : util >= 70 ? '#D97706' : 'var(--color-orbi-accent)',
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">{c.provider}</div>
                      <StatusText status={c.providerHealth} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap"><StatusText status={c.status} /></td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => editCorridor(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                        >
                          {c.status === 'PAUSED' ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          {c.status === 'PAUSED' ? 'Resume' : 'Pause'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { Pause, Play, Percent, ShieldCheck } from 'lucide-react';
import {
  Area,
  AreaChart,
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
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  downloadCsv,
  formatDateTime,
  formatMoney,
} from './ui/Primitives';
import type { WealthPosition, WealthProduct } from '../types';

const AUM_TREND = [
  { month: 'Jul', aum: 12.1 },
  { month: 'Aug', aum: 13.4 },
  { month: 'Sep', aum: 14.2 },
  { month: 'Oct', aum: 15.6 },
  { month: 'Nov', aum: 16.5 },
  { month: 'Dec', aum: 17.43 },
];

export function WealthOperationsView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [tab, setTab] = useState<'PRODUCTS' | 'POSITIONS'>('PRODUCTS');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';
  const canManage = hasPermission('institutional_account.write') || hasPermission('admin.approve');

  const metrics = useMemo(() => {
    const totalAum = store.wealthProducts.reduce((s, p) => s + p.totalAum, 0);
    const totalInvestors = store.wealthProducts.reduce((s, p) => s + p.activeInvestors, 0);
    const avgApy =
      store.wealthProducts.length > 0
        ? store.wealthProducts.reduce((s, p) => s + p.apyPct, 0) / store.wealthProducts.length
        : 0;
    const totalAccrued = store.wealthPositions.reduce((s, p) => s + p.accruedYield, 0);
    return { totalAum, totalInvestors, avgApy, totalAccrued };
  }, [store.wealthProducts, store.wealthPositions]);

  const handleAdjustRate = async (product: WealthProduct) => {
    const res = await openForm({
      title: `Update Yield · ${product.name}`,
      confirmLabel: 'Update Product',
      fields: [
        { name: 'apyPct', label: 'Target APY (%)', type: 'number', defaultValue: String(product.apyPct), required: true },
        { name: 'buffer', label: 'Liquidity Buffer (%)', type: 'number', defaultValue: String(product.liquidityBufferPct), required: true },
        { name: 'reason', label: 'Treasury justification', type: 'textarea', placeholder: 'Rate committee decision reference…', required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateWealthProduct(
      product.id,
      {
        apyPct: Math.max(0, Number(res.apyPct) || product.apyPct),
        liquidityBufferPct: Math.max(0, Number(res.buffer) || product.liquidityBufferPct),
      },
      res.reason,
      actor,
      role
    );
    toast('Product yield updated', 'success', `${product.name} → ${res.apyPct}% APY`);
  };

  const handleToggleProduct = async (product: WealthProduct) => {
    const nextStatus: WealthProduct['status'] = product.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'ACTIVE' ? 'Resume' : 'Pause'} ${product.name}`,
      description: nextStatus === 'PAUSED' ? 'New inflows will be paused while existing positions keep accruing.' : 'Re-open vault for new subscriptions.',
      confirmLabel: nextStatus === 'ACTIVE' ? 'Resume Inflows' : 'Pause Inflows',
      tone: nextStatus === 'PAUSED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateWealthProduct(product.id, { status: nextStatus }, reason, actor, role);
    toast(`${product.name} ${nextStatus.toLowerCase()}`, 'success');
  };

  const handlePositionAction = async (pos: WealthPosition, nextStatus: WealthPosition['status']) => {
    const { confirmed, reason } = await confirm({
      title: `Set ${pos.holderName} Position → ${nextStatus}`,
      description: `Principal ${formatMoney(pos.principal, pos.currency)} in ${pos.productName}.`,
      confirmLabel: `Mark ${nextStatus}`,
      tone: nextStatus === 'HELD' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateWealthPositionStatus(pos.id, nextStatus, reason, actor, role);
    toast('Position updated', 'success', `${pos.holderName} → ${nextStatus}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Wealth & Treasury Vaults"
        subtitle="Supervise yield pools, savings goals, fixed-term institutional notes, liquidity buffers, and investor positions."
        actions={
          <ExportButton
            onClick={() =>
              downloadCsv(
                'orbi-wealth-products.csv',
                ['ID', 'Name', 'Type', 'Currency', 'APY %', 'AUM', 'Investors', 'Buffer %', 'Status'],
                store.wealthProducts.map((p) => [p.id, p.name, p.productType, p.currency, p.apyPct, p.totalAum, p.activeInvestors, p.liquidityBufferPct, p.status])
              )
            }
          />
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile label="Total Vault AUM" value={formatMoney(metrics.totalAum, 'USD', true)} delta="+5.6%" meta="Combined product pools" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Active Investors" value={metrics.totalInvestors.toLocaleString()} meta="Users & enterprise treasuries" tone="accent" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Blended Avg APY" value={`${metrics.avgApy.toFixed(2)}%`} meta="Weighted rate guidance" tone="success" />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Accrued Yield Liability" value={formatMoney(metrics.totalAccrued, 'USD')} meta="Across tracked positions" tone="warning" />
        </StaggerItem>
      </StaggerGroup>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">6-Month AUM Growth</h2>
            <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">Total assets under management ($M USD equivalent)</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-orbi-success)]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Buffer compliant
          </span>
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={AUM_TREND} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="aumGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-orbi-accent)" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="var(--color-orbi-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-orbi-border)" vertical={false} />
              <XAxis dataKey="month" tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => `$${v}M`} tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip
                contentStyle={{ background: 'var(--color-orbi-surface)', border: '1px solid var(--color-orbi-border)', borderRadius: 12, fontSize: 12 }}
                formatter={(v: any) => [`$${Number(v).toFixed(2)}M`, 'AUM']}
              />
              <Area type="monotone" dataKey="aum" stroke="var(--color-orbi-accent)" strokeWidth={2.2} fill="url(#aumGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'PRODUCTS', label: 'Vault Products', count: store.wealthProducts.length },
          { value: 'POSITIONS', label: 'Active Positions', count: store.wealthPositions.length },
        ]}
      />

      {tab === 'PRODUCTS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {store.wealthProducts.map((product) => (
            <div
              key={product.id}
              className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">{product.name}</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      {product.productType.replace(/_/g, ' ')} · {product.currency} · {product.lockDays === 0 ? 'Instant liquidity' : `${product.lockDays}-day term`}
                    </p>
                  </div>
                  <StatusText status={product.status} />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">APY</div>
                    <div className="font-numeric font-semibold text-lg text-[var(--color-orbi-success)]">{product.apyPct.toFixed(2)}%</div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Pool AUM</div>
                    <div className="font-numeric font-semibold text-lg text-[var(--color-orbi-text)]">{formatMoney(product.totalAum, product.currency, true)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Buffer</div>
                    <div className="font-numeric font-semibold text-lg text-[var(--color-orbi-text)]">{product.liquidityBufferPct.toFixed(1)}%</div>
                  </div>
                </div>
                <p className="mt-3 text-xs text-[var(--color-orbi-text-muted)]">{product.maturityRule} · Updated {formatDateTime(product.updatedAt)}</p>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[var(--color-orbi-border)]">
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => handleAdjustRate(product)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-50"
                >
                  <Percent className="w-3.5 h-3.5" />
                  Adjust APY
                </button>
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => handleToggleProduct(product)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-50"
                >
                  {product.status === 'ACTIVE' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {product.status === 'ACTIVE' ? 'Pause Inflows' : 'Resume'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Holder / Product</th>
                  <th className="py-3 px-4 text-right">Principal</th>
                  <th className="py-3 px-4 text-right">Accrued Yield</th>
                  <th className="py-3 px-4">Maturity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {store.wealthPositions.map((pos) => (
                  <tr key={pos.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--color-orbi-text)]">{pos.holderName}</div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{pos.productName} · {pos.holderType}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text)]">{formatMoney(pos.principal, pos.currency)}</td>
                    <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-success)]">+{formatMoney(pos.accruedYield, pos.currency)}</td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)]">{formatDateTime(pos.maturesAt)}</td>
                    <td className="py-3 px-4"><StatusText status={pos.status} /></td>
                    <td className="py-3 px-4 text-right">
                      {canManage && pos.status !== 'REDEEMED' && (
                        <button
                          type="button"
                          onClick={() => handlePositionAction(pos, pos.status === 'HELD' ? 'ACTIVE' : 'HELD')}
                          className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                        >
                          {pos.status === 'HELD' ? 'Release' : 'Place Hold'}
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

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pause, Play, Plus, SlidersHorizontal, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import clsx from 'clsx';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { ORBI_EASE, ORBI_SPRING, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatMoney,
} from './ui/Primitives';
import type { FeeRule } from '../types';

export function FeesView() {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED' | 'DRAFT'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';
  const canEdit = hasPermission('config.commissions.write') || hasPermission('admin.approve');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.feeRules.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.rail.toLowerCase().includes(q) ||
        r.tier.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [store.feeRules, statusFilter, search]);

  const metrics = useMemo(() => {
    const active = store.feeRules.filter((r) => r.status === 'ACTIVE');
    const totalRev = store.feeRules.reduce((s, r) => s + r.monthlyRevenueUsd, 0);
    const avgBps = active.length > 0 ? Math.round(active.reduce((s, r) => s + r.bps, 0) / active.length) : 0;
    const chartData = store.feeRules
      .filter((r) => r.monthlyRevenueUsd > 0)
      .map((r) => ({ name: r.rail.replace('_', ' '), revenue: r.monthlyRevenueUsd }));
    return { activeCount: active.length, totalRev, avgBps, chartData };
  }, [store.feeRules]);

  const selected = store.feeRules.find((r) => r.id === selectedId) || null;

  const handleCreate = async () => {
    const res = await openForm({
      title: 'Create Fee Schedule Rule',
      description: 'Add a pricing rule across payment rails. Draft rules remain inactive until enabled.',
      confirmLabel: 'Create Rule',
      fields: [
        { name: 'name', label: 'Rule name', type: 'text', placeholder: 'EU Instant Merchant Tier', required: true },
        {
          name: 'rail',
          label: 'Payment rail',
          type: 'select',
          options: [
            { label: 'Merchant Card', value: 'MERCHANT_CARD' },
            { label: 'FX Conversion', value: 'FX' },
            { label: 'Wire / FedNow', value: 'WIRE' },
            { label: 'Agent Cash', value: 'AGENT_CASH' },
            { label: 'P2P Transfer', value: 'P2P' },
            { label: 'Wallet Top-Up', value: 'WALLET_TOPUP' },
            { label: 'Crypto Bridge', value: 'CRYPTO_BRIDGE' },
          ],
        },
        {
          name: 'tier',
          label: 'Account tier',
          type: 'select',
          options: [
            { label: 'All Tiers', value: 'ALL' },
            { label: 'Consumer', value: 'CONSUMER' },
            { label: 'Business', value: 'BUSINESS' },
            { label: 'Enterprise', value: 'ENTERPRISE' },
          ],
        },
        { name: 'bps', label: 'Variable fee (bps)', type: 'number', defaultValue: '75', required: true },
        { name: 'flatFee', label: 'Flat fee (USD)', type: 'number', defaultValue: '0.25', required: true },
        { name: 'description', label: 'Description', type: 'textarea', placeholder: 'Describe eligibility and revenue split…', required: true },
      ],
    });
    if (!res) return;
    bankingActions.createFeeRule(
      {
        name: res.name.trim(),
        rail: res.rail as FeeRule['rail'],
        tier: res.tier as FeeRule['tier'],
        bps: Number(res.bps) || 0,
        flatFee: Number(res.flatFee) || 0,
        minFee: 0,
        maxFee: 500,
        currency: 'USD',
        status: 'DRAFT',
        description: res.description.trim(),
      },
      actor,
      role
    );
    toast('Fee rule created', 'success', `${res.name} saved as draft.`);
  };

  const handleEditRates = async (rule: FeeRule) => {
    const res = await openForm({
      title: `Adjust Pricing · ${rule.name}`,
      confirmLabel: 'Save Pricing',
      fields: [
        { name: 'bps', label: 'Variable fee (bps)', type: 'number', defaultValue: String(rule.bps), required: true },
        { name: 'flatFee', label: 'Flat fee (USD)', type: 'number', defaultValue: String(rule.flatFee), required: true },
        { name: 'maxFee', label: 'Maximum fee cap (USD)', type: 'number', defaultValue: String(rule.maxFee), required: true },
        { name: 'reason', label: 'Audit reason', type: 'textarea', placeholder: 'Document why pricing is changing…', required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateFeeRule(
      rule.id,
      {
        bps: Math.max(0, Number(res.bps) || 0),
        flatFee: Math.max(0, Number(res.flatFee) || 0),
        maxFee: Math.max(0, Number(res.maxFee) || 0),
      },
      res.reason,
      actor,
      role
    );
    toast('Fee rule updated', 'success', `${rule.name} pricing updated.`);
  };

  const handleToggleStatus = async (rule: FeeRule) => {
    const nextStatus: FeeRule['status'] = rule.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const { confirmed, reason } = await confirm({
      title: `${nextStatus === 'ACTIVE' ? 'Activate' : 'Pause'} ${rule.name}`,
      description: `Transactions on ${rule.rail.replace('_', ' ')} will ${nextStatus === 'ACTIVE' ? 'begin applying' : 'temporarily stop applying'} this schedule.`,
      confirmLabel: nextStatus === 'ACTIVE' ? 'Activate Rule' : 'Pause Rule',
      tone: nextStatus === 'PAUSED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!confirmed) return;
    bankingActions.updateFeeRule(rule.id, { status: nextStatus }, reason, actor, role);
    toast(`Rule ${nextStatus === 'ACTIVE' ? 'activated' : 'paused'}`, 'success', rule.name);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Revenue Schedules"
        subtitle="Manage rail-level pricing, basis-point spreads, flat fees, caps, and commission splits from the unified ledger store."
        actions={
          <>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-fee-schedules.csv',
                  ['ID', 'Name', 'Rail', 'Tier', 'BPS', 'Flat Fee', 'Max Cap', 'Monthly Revenue USD', 'Status'],
                  filtered.map((r) => [r.id, r.name, r.rail, r.tier, r.bps, r.flatFee, r.maxFee, r.monthlyRevenueUsd, r.status])
                )
              }
            />
            {canEdit && (
              <button
                type="button"
                onClick={handleCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Fee Rule
              </button>
            )}
          </>
        }
      />

      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="30-Day Fee Revenue"
            value={formatMoney(metrics.totalRev, 'USD', true)}
            meta="Across active rails"
            delta="+8.4%"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Active Rules"
            value={metrics.activeCount}
            meta={`${store.feeRules.length} total schedules`}
            tone="success"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Avg Variable Rate"
            value={`${metrics.avgBps} bps`}
            meta={`${(metrics.avgBps / 100).toFixed(2)}% mean across active`}
            tone="accent"
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Pending Drafts"
            value={store.feeRules.filter((r) => r.status === 'DRAFT').length}
            meta="Awaiting activation"
            tone="warning"
          />
        </StaggerItem>
      </StaggerGroup>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
        <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Monthly Revenue by Rail</h2>
        <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 mb-4">Gross fee capture before partner bank rebates</p>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics.chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-orbi-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}K`}
                tick={{ fill: 'var(--color-orbi-text-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-orbi-surface)',
                  border: '1px solid var(--color-orbi-border)',
                  borderRadius: 12,
                  fontSize: 12,
                }}
                formatter={(v: any) => formatMoney(Number(v), 'USD')}
              />
              <Bar dataKey="revenue" name="Monthly Revenue" fill="var(--color-orbi-accent)" radius={[6, 6, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <SegmentedTabs
          value={statusFilter}
          onChange={setStatusFilter}
          tabs={[
            { value: 'ALL', label: 'All Rules', count: store.feeRules.length },
            { value: 'ACTIVE', label: 'Active', count: store.feeRules.filter((r) => r.status === 'ACTIVE').length },
            { value: 'PAUSED', label: 'Paused', count: store.feeRules.filter((r) => r.status === 'PAUSED').length },
            { value: 'DRAFT', label: 'Drafts', count: store.feeRules.filter((r) => r.status === 'DRAFT').length },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search fee rule, rail, tier…" />
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Rule / Rail</th>
                <th className="py-3 px-4">Tier</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4 text-right">Cap</th>
                <th className="py-3 px-4 text-right">30d Revenue</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Updated By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.map((rule) => (
                <tr
                  key={rule.id}
                  onClick={() => setSelectedId(rule.id)}
                  className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4">
                    <div className="font-medium text-[var(--color-orbi-text)]">{rule.name}</div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                      {rule.id} · {rule.rail.replace('_', ' ')}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-secondary)]">
                    {rule.tier.charAt(0) + rule.tier.slice(1).toLowerCase()}
                  </td>
                  <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text)]">
                    {rule.bps} bps{rule.flatFee > 0 ? ` + ${formatMoney(rule.flatFee, rule.currency)}` : ''}
                  </td>
                  <td className="py-3 px-4 text-right font-numeric text-[var(--color-orbi-text-muted)]">
                    {formatMoney(rule.maxFee, rule.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-numeric font-medium text-[var(--color-orbi-text)]">
                    {formatMoney(rule.monthlyRevenueUsd, 'USD', true)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={rule.status} />
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-[var(--color-orbi-text-muted)]">{rule.updatedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Wide Prompt Page for Fee Rule Details */}
      <AnimatePresence>
        {selected && (
          <motion.div
            key="fee-modal-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[3px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedId(null);
            }}
          >
            <motion.div
              key={selected.id}
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={ORBI_SPRING}
              className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">{selected.name}</h2>
                    <StatusText status={selected.status} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                    {selected.id} · {selected.rail.replace('_', ' ')} · Effective {selected.effectiveFrom}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-5 overflow-y-auto">
                <p className="text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">{selected.description}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Variable</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{selected.bps} bps</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Flat Fee</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{formatMoney(selected.flatFee, selected.currency)}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">Max Cap</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{formatMoney(selected.maxFee, selected.currency)}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3.5">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">30d Revenue</div>
                    <div className="mt-1 text-lg font-semibold font-numeric">{formatMoney(selected.monthlyRevenueUsd, 'USD', true)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleEditRates(selected)}
                    className={clsx(
                      'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap',
                      canEdit
                        ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                        : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                    )}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    Adjust Rates
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleToggleStatus(selected)}
                    className={clsx(
                      'inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-colors whitespace-nowrap',
                      canEdit
                        ? 'border-[var(--color-orbi-border-strong)] hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text)]'
                        : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                    )}
                  >
                    {selected.status === 'ACTIVE' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {selected.status === 'ACTIVE' ? 'Pause Schedule' : 'Activate Schedule'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

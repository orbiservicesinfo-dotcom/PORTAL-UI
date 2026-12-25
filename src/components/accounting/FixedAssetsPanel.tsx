import React, { useMemo, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import type { FixedAsset } from '../../types';
import { bankingActions, useBankingStore } from '../../lib/bankingStore';
import { useAuth } from '../../lib/auth';
import { useActionModal } from '../ui/ActionModal';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatMoney,
  StatusText,
  TableSearchInput,
} from '../ui/Primitives';

function monthlyDepreciationAmount(asset: FixedAsset): number {
  if (asset.status !== 'ACTIVE') return 0;
  const depreciableBase = Math.max(0, asset.cost - asset.salvageValue);
  const nbv = Math.max(0, asset.cost - asset.accumulatedDepreciation);
  const remaining = Math.max(0, nbv - asset.salvageValue);
  if (remaining <= 0.01) return 0;
  const raw =
    asset.depreciationMethod === 'STRAIGHT_LINE'
      ? depreciableBase / Math.max(1, asset.usefulLifeMonths)
      : (nbv * 2) / Math.max(1, asset.usefulLifeMonths);
  return Number(Math.min(remaining, raw).toFixed(2));
}

export function FixedAssetsPanel() {
  const store = useBankingStore();
  const { session } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const [search, setSearch] = useState('');

  const actor = session?.user.name || 'Accountant';
  const role = session?.role || 'ACCOUNTANT';

  const currentPeriodKey = new Date().toISOString().slice(0, 7);

  const summary = useMemo(() => {
    const grossCost = store.fixedAssets.reduce((s, a) => s + (a.status === 'DISPOSED' ? 0 : a.cost), 0);
    const accum = store.fixedAssets.reduce((s, a) => s + (a.status === 'DISPOSED' ? 0 : a.accumulatedDepreciation), 0);
    const netBookValue = Math.max(0, grossCost - accum);
    const nextRunEstimate = store.fixedAssets.reduce(
      (s, a) => s + (a.lastDepreciatedPeriod === currentPeriodKey ? 0 : monthlyDepreciationAmount(a)),
      0
    );
    return { grossCost, accum, netBookValue, nextRunEstimate };
  }, [store.fixedAssets, currentPeriodKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return store.fixedAssets;
    return store.fixedAssets.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [store.fixedAssets, search]);

  const handleRegisterAsset = async () => {
    const values = await openForm({
      title: 'Capitalize Fixed Asset',
      description: 'Adds asset to the register and posts Dr Fixed Assets (GL 1500) / Cr Cash (GL 1010).',
      confirmLabel: 'Capitalize Asset',
      fields: [
        { name: 'assetTag', label: 'Asset Tag', defaultValue: `ORBI-AST-${Math.floor(100 + Math.random() * 899)}`, required: true },
        { name: 'name', label: 'Asset Name', placeholder: 'e.g. Core Banking HSM Backup Appliance', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          defaultValue: 'IT_INFRASTRUCTURE',
          options: [
            { value: 'IT_INFRASTRUCTURE', label: 'IT Infrastructure' },
            { value: 'NETWORK_HARDWARE', label: 'Network Hardware' },
            { value: 'SOFTWARE_LICENSE', label: 'Software License' },
            { value: 'OFFICE_EQUIPMENT', label: 'Office Equipment' },
            { value: 'FACILITIES', label: 'Facilities & Leasehold' },
            { value: 'VEHICLE', label: 'Vehicle' },
          ],
        },
        { name: 'purchaseDate', label: 'Acquisition Date', defaultValue: new Date().toISOString().slice(0, 10), required: true },
        { name: 'cost', label: 'Capitalized Cost (USD)', type: 'number', defaultValue: '25000', required: true },
        { name: 'salvageValue', label: 'Salvage Value (USD)', type: 'number', defaultValue: '2000', required: true },
        { name: 'usefulLifeMonths', label: 'Useful Life (Months)', type: 'number', defaultValue: '48', required: true },
        {
          name: 'depreciationMethod',
          label: 'Depreciation Method',
          type: 'select',
          defaultValue: 'STRAIGHT_LINE',
          options: [
            { value: 'STRAIGHT_LINE', label: 'Straight-Line' },
            { value: 'DECLINING_BALANCE', label: 'Double Declining Balance' },
          ],
        },
        { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Serial number, location, or custody notes…' },
      ],
    });
    if (!values) return;
    bankingActions.registerFixedAsset(
      {
        assetTag: values.assetTag.trim(),
        name: values.name.trim(),
        category: values.category as FixedAsset['category'],
        purchaseDate: values.purchaseDate,
        cost: parseFloat(values.cost) || 0,
        salvageValue: parseFloat(values.salvageValue) || 0,
        usefulLifeMonths: Math.max(1, parseInt(values.usefulLifeMonths, 10) || 48),
        depreciationMethod: values.depreciationMethod as FixedAsset['depreciationMethod'],
        currency: 'USD',
        expenseGlCode: '5040',
        accumGlCode: '1510',
        notes: values.notes?.trim() || undefined,
      },
      actor,
      role
    );
    toast('Asset capitalized', 'success', `${values.assetTag} posted to GL 1500.`);
  };

  const handleRunDepreciation = async () => {
    if (summary.nextRunEstimate <= 0) {
      toast('Already depreciated', 'info', `All active assets are posted through ${currentPeriodKey}.`);
      return;
    }
    const res = await confirm({
      title: `Run depreciation for ${currentPeriodKey}`,
      description: `Posts ${formatMoney(summary.nextRunEstimate)} as Dr Depreciation Expense (GL 5040) / Cr Accumulated Depreciation (GL 1510).`,
      confirmLabel: 'Run & Post Schedule',
    });
    if (!res.confirmed) return;
    const total = bankingActions.runMonthlyDepreciation(currentPeriodKey, actor, role);
    toast('Depreciation posted', 'success', `Charged ${formatMoney(total)} across active assets for ${currentPeriodKey}.`);
  };

  const handleDispose = async (asset: FixedAsset) => {
    const res = await confirm({
      title: `Dispose asset ${asset.assetTag}`,
      description: `Removes ${asset.name} from active depreciation schedule.`,
      confirmLabel: 'Confirm Disposal',
      tone: 'danger',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.disposeFixedAsset(asset.id, actor, role);
    toast('Asset disposed', 'info', `${asset.assetTag} marked as disposed.`);
  };

  const exportCsv = () => {
    downloadCsv(
      'orbi-fixed-assets.csv',
      ['Tag', 'Name', 'Category', 'Acquired', 'Cost', 'Salvage', 'Life (mo)', 'Method', 'Accum. Depr.', 'Net Book Value', 'Monthly Depr.', 'Status'],
      store.fixedAssets.map((a) => [
        a.assetTag,
        a.name,
        a.category,
        a.purchaseDate,
        a.cost.toFixed(2),
        a.salvageValue.toFixed(2),
        a.usefulLifeMonths,
        a.depreciationMethod,
        a.accumulatedDepreciation.toFixed(2),
        Math.max(0, a.cost - a.accumulatedDepreciation).toFixed(2),
        monthlyDepreciationAmount(a).toFixed(2),
        a.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Gross Capitalized Cost</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-text)]">{formatMoney(summary.grossCost)}</div>
          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">GL 1500 Control</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Accumulated Depreciation</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-warning)]">{formatMoney(summary.accum)}</div>
          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">GL 1510 Contra-Asset</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Net Book Value (NBV)</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-success)]">{formatMoney(summary.netBookValue)}</div>
          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">Carrying value</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4">
          <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Pending Run ({currentPeriodKey})</div>
          <div className="mt-1.5 text-xl font-semibold font-numeric text-[var(--color-orbi-accent)]">{formatMoney(summary.nextRunEstimate)}</div>
          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">Straight-line &amp; DB</div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search asset tag, name, category…" />
        <div className="flex items-center gap-2.5 flex-wrap">
          <ExportButton onClick={exportCsv} label="Export Schedule" />
          <button
            type="button"
            onClick={handleRunDepreciation}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)] text-xs font-medium text-[var(--color-orbi-text-secondary)] transition-colors whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            Run Monthly Depreciation
          </button>
          <button
            type="button"
            onClick={handleRegisterAsset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Capitalize Asset
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-5">Tag</th>
                <th className="py-3 px-4">Asset &amp; Method</th>
                <th className="py-3 px-4">Acquired</th>
                <th className="py-3 px-4 text-right">Cost</th>
                <th className="py-3 px-4 text-right">Accum. Depr.</th>
                <th className="py-3 px-4 text-right">Net Book Value</th>
                <th className="py-3 px-4 text-right">Monthly Run</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filtered.map((asset) => {
                const nbv = Math.max(0, asset.cost - asset.accumulatedDepreciation);
                const monthly = monthlyDepreciationAmount(asset);
                return (
                  <tr key={asset.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <CopyId value={asset.assetTag} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">{asset.name}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        {asset.category.replace(/_/g, ' ')} · {asset.depreciationMethod === 'STRAIGHT_LINE' ? 'Straight-line' : 'Declining balance'} ({asset.usefulLifeMonths} mo)
                      </div>
                    </td>
                    <td className="py-3 px-4 font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {asset.purchaseDate}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)] whitespace-nowrap">
                      {formatMoney(asset.cost, asset.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                      {formatMoney(asset.accumulatedDepreciation, asset.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)] whitespace-nowrap">
                      {formatMoney(nbv, asset.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs text-[var(--color-orbi-accent)] whitespace-nowrap">
                      {asset.lastDepreciatedPeriod === currentPeriodKey ? 'Posted' : formatMoney(monthly, asset.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={asset.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {asset.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => handleDispose(asset)}
                          className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors"
                          title="Dispose asset"
                          aria-label="Dispose asset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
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

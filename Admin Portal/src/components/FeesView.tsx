import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  FileJson,
  Layers,
  Loader2,
  Pencil,
  Receipt,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { toArray, unwrapData } from '../lib/normalizers';

type PlatformFeeRule = {
  id?: string;
  name: string;
  flowCode: string;
  transactionModel?: string;
  categoryCode?: string;
  categoryId?: string;
  transactionType?: string;
  operationType?: string;
  direction?: string;
  rail?: string;
  channel?: string;
  providerId?: string;
  currency?: string;
  countryCode?: string;
  percentageRate: number;
  fixedAmount: number;
  minimumFee: number;
  maximumFee: number | null;
  taxRate: number;
  govFeeRate: number;
  stampDutyFixed: number;
  priority: number;
  status: 'ACTIVE' | 'INACTIVE';
  metadata: Record<string, unknown>;
};

type FxRate = {
  pair: string;
  rate: number;
  change: string;
  trend: 'up' | 'down';
  status: string;
};

const FLOW_CODES = [
  'CORE_TRANSACTION',
  'INTERNAL_TRANSFER',
  'EXTERNAL_PAYMENT',
  'WITHDRAWAL',
  'DEPOSIT',
  'EXTERNAL_TO_INTERNAL',
  'INTERNAL_TO_EXTERNAL',
  'EXTERNAL_TO_EXTERNAL',
  'CARD_SETTLEMENT',
  'GATEWAY_SETTLEMENT',
  'FX_CONVERSION',
  'TENANT_SETTLEMENT_PAYOUT',
  'MERCHANT_PAYMENT',
  'AGENT_CASH_DEPOSIT',
  'AGENT_CASH_WITHDRAWAL',
  'AGENT_REFERRAL_COMMISSION',
  'AGENT_CASH_COMMISSION',
  'SYSTEM_OPERATION',
];

const TRANSACTION_MODELS = [
  '',
  'WALLET_TRANSFER',
  'MERCHANT_PAYMENT',
  'AGENT_CASH',
  'BILL_PAYMENT',
  'EXTERNAL_FUNDS',
  'CARD_PAYMENT',
  'FX_CONVERSION',
  'GATEWAY_SETTLEMENT',
  'SYSTEM_OPERATION',
];

const TRANSACTION_TYPES = [
  '',
  'TRANSFER',
  'DEPOSIT',
  'WITHDRAWAL',
  'PAYMENT',
  'REFUND',
  'REVERSAL',
  'FEE',
  'FX',
  'SETTLEMENT',
  'COMMISSION',
];

const OPERATION_TYPES = [
  '',
  'COLLECTION',
  'DISBURSEMENT',
  'PAYOUT',
  'CASH_DEPOSIT',
  'CASH_WITHDRAWAL',
  'SETTLEMENT',
  'REFUND',
  'REVERSAL',
  'QUOTE',
];

const DIRECTIONS = [
  '',
  'INTERNAL_TO_INTERNAL',
  'INTERNAL_TO_EXTERNAL',
  'EXTERNAL_TO_INTERNAL',
  'EXTERNAL_TO_EXTERNAL',
  'DEBIT',
  'CREDIT',
];

const RAILS = ['', 'WALLET', 'MOBILE_MONEY', 'BANK', 'CARD_GATEWAY', 'CRYPTO'];
const CHANNELS = ['', 'MOBILE', 'WEB', 'ADMIN_PORTAL', 'API', 'USSD', 'SMS'];

const emptyRule = (): PlatformFeeRule => ({
  name: 'New transaction fee rule',
  flowCode: 'CORE_TRANSACTION',
  transactionModel: '',
  categoryCode: '',
  categoryId: '',
  transactionType: '',
  operationType: '',
  direction: '',
  rail: '',
  channel: '',
  providerId: '',
  currency: 'TZS',
  countryCode: 'TZ',
  percentageRate: 0,
  fixedAmount: 0,
  minimumFee: 0,
  maximumFee: null,
  taxRate: 0,
  govFeeRate: 0,
  stampDutyFixed: 0,
  priority: 100,
  status: 'ACTIVE',
  metadata: {},
});

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? value as Record<string, any> : {};

const numberValue = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const optionalString = (value: unknown) => {
  const text = String(value ?? '').trim();
  return text.length ? text : undefined;
};

const normalizePlatformFee = (input: unknown): PlatformFeeRule => {
  const row = asRecord(input);
  return {
    id: optionalString(row.id),
    name: String(row.name ?? 'Unnamed fee rule'),
    flowCode: String(row.flowCode ?? row.flow_code ?? 'CORE_TRANSACTION'),
    transactionModel: String(row.transactionModel ?? row.transaction_model ?? ''),
    categoryCode: String(row.categoryCode ?? row.category_code ?? ''),
    categoryId: String(row.categoryId ?? row.category_id ?? ''),
    transactionType: String(row.transactionType ?? row.transaction_type ?? ''),
    operationType: String(row.operationType ?? row.operation_type ?? ''),
    direction: String(row.direction ?? ''),
    rail: String(row.rail ?? ''),
    channel: String(row.channel ?? ''),
    providerId: String(row.providerId ?? row.provider_id ?? ''),
    currency: String(row.currency ?? ''),
    countryCode: String(row.countryCode ?? row.country_code ?? ''),
    percentageRate: numberValue(row.percentageRate ?? row.percentage_rate),
    fixedAmount: numberValue(row.fixedAmount ?? row.fixed_amount),
    minimumFee: numberValue(row.minimumFee ?? row.minimum_fee),
    maximumFee: row.maximumFee ?? row.maximum_fee == null ? null : numberValue(row.maximumFee ?? row.maximum_fee),
    taxRate: numberValue(row.taxRate ?? row.tax_rate),
    govFeeRate: numberValue(row.govFeeRate ?? row.gov_fee_rate),
    stampDutyFixed: numberValue(row.stampDutyFixed ?? row.stamp_duty_fixed),
    priority: Math.trunc(numberValue(row.priority, 100)),
    status: String(row.status ?? 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    metadata: asRecord(row.metadata),
  };
};

const platformFeePayload = (rule: PlatformFeeRule) => ({
  name: rule.name.trim(),
  flowCode: rule.flowCode,
  transactionModel: optionalString(rule.transactionModel),
  categoryCode: optionalString(rule.categoryCode),
  categoryId: optionalString(rule.categoryId),
  transactionType: optionalString(rule.transactionType),
  operationType: optionalString(rule.operationType),
  direction: optionalString(rule.direction),
  rail: optionalString(rule.rail),
  channel: optionalString(rule.channel),
  providerId: optionalString(rule.providerId),
  currency: optionalString(rule.currency?.toUpperCase()),
  countryCode: optionalString(rule.countryCode?.toUpperCase()),
  percentageRate: numberValue(rule.percentageRate),
  fixedAmount: numberValue(rule.fixedAmount),
  minimumFee: numberValue(rule.minimumFee),
  maximumFee: rule.maximumFee == null ? undefined : numberValue(rule.maximumFee),
  taxRate: numberValue(rule.taxRate),
  govFeeRate: numberValue(rule.govFeeRate),
  stampDutyFixed: numberValue(rule.stampDutyFixed),
  priority: Math.trunc(numberValue(rule.priority, 100)),
  status: rule.status,
  metadata: rule.metadata,
});

const formatRate = (rate: number) => `${(rate * 100).toFixed(2)}%`;

const formatMoney = (amount: number | null | undefined, currency = 'TZS') =>
  amount == null ? 'No cap' : `${currency || 'TZS'} ${Number(amount || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const scopeText = (rule: PlatformFeeRule) =>
  [
    rule.transactionModel,
    rule.transactionType,
    rule.operationType,
    rule.direction,
    rule.rail,
    rule.channel,
    rule.currency,
    rule.countryCode,
  ].filter(Boolean).join(' / ') || 'Global fallback scope';

const parseFxRates = (payload: unknown): FxRate[] => {
  const data = unwrapData(payload);
  if (Array.isArray(data)) {
    return data.map((row: any) => ({
      pair: String(row.pair ?? row.currency ?? row.code ?? 'PAIR'),
      rate: numberValue(row.rate ?? row.value),
      change: String(row.change ?? '+0.00%'),
      trend: row.trend === 'down' ? 'down' : 'up',
      status: String(row.status ?? 'ACTIVE'),
    }));
  }
  const record = asRecord(data);
  return Object.entries(record).map(([pair, value]) => {
    const row = asRecord(value);
    return {
      pair,
      rate: typeof value === 'number' ? value : numberValue(row.rate ?? row.value),
      change: String(row.change ?? '+0.00%'),
      trend: row.trend === 'down' ? 'down' : 'up',
      status: String(row.status ?? 'ACTIVE'),
    };
  });
};

const SelectField = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) => (
  <label className="space-y-2">
    <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</span>
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-black/30 px-3 py-3 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]"
    >
      {options.map((option) => (
        <option key={option || 'ALL'} value={option}>
          {option || 'ALL / ANY'}
        </option>
      ))}
    </select>
  </label>
);

const InputField = ({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'number';
}) => (
  <label className="space-y-2">
    <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</span>
    <input
      type={type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-black/30 px-3 py-3 text-sm text-[var(--color-orbi-text)] outline-none placeholder:text-[var(--color-orbi-text-muted)] focus:border-[var(--color-orbi-accent)]"
    />
  </label>
);

export function FeesView() {
  const { hasPermission } = useAuth();
  const [fxRates, setFxRates] = useState<FxRate[]>([]);
  const [platformFees, setPlatformFees] = useState<PlatformFeeRule[]>([]);
  const [selectedRule, setSelectedRule] = useState<PlatformFeeRule>(() => emptyRule());
  const [metadataText, setMetadataText] = useState('{}');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [jsonOpen, setJsonOpen] = useState(true);

  const canRead = hasPermission('config.fx.read') || hasPermission('config.commissions.read') || hasPermission('provider.read');
  const canWrite = hasPermission('config.commissions.write') || hasPermission('provider.write') || hasPermission('config.fx.write');

  const loadFeesAndRates = async (silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [platformFeeRes, fxRes] = await Promise.all([
        api.admin.providers.platformFees().catch((err) => ({ error: err, data: [] })),
        api.admin.config.fxRates().catch(() => ({ data: {} })),
      ]);
      const feeRows = toArray(platformFeeRes).map(normalizePlatformFee);
      setPlatformFees(feeRows);
      setFxRates(parseFxRates(fxRes));
      setError(asRecord(platformFeeRes).error ? 'Platform fee endpoint is degraded. Showing the last stable fee snapshot if available.' : null);
    } catch (err: any) {
      setError(err?.message || 'Integrations mode: Backend unavailable');
      if (!silent) {
        setPlatformFees([]);
        setFxRates([]);
      }
    } finally {
      if (silent) setIsRefreshing(false);
      else setIsLoading(false);
    }
  };

  useEffect(() => {
    if (canRead) {
      loadFeesAndRates();
    }
  }, [canRead]);

  const feePayload = useMemo(() => platformFeePayload(selectedRule), [selectedRule]);
  const activeRules = platformFees.filter((rule) => rule.status === 'ACTIVE').length;
  const rulesWithGovFees = platformFees.filter((rule) => rule.govFeeRate > 0 || rule.stampDutyFixed > 0 || rule.taxRate > 0).length;
  const scopedRules = platformFees.filter((rule) => scopeText(rule) !== 'Global fallback scope').length;

  const updateRule = (patch: Partial<PlatformFeeRule>) => {
    setSaveMessage(null);
    setSelectedRule((current) => ({ ...current, ...patch }));
  };

  const selectRule = (rule: PlatformFeeRule) => {
    setSelectedRule(rule);
    setMetadataText(JSON.stringify(rule.metadata || {}, null, 2));
    setSaveMessage(null);
  };

  const startNewRule = () => {
    const next = emptyRule();
    setSelectedRule(next);
    setMetadataText(JSON.stringify(next.metadata, null, 2));
    setSaveMessage(null);
  };

  const saveRule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canWrite) return;
    setIsSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const parsedMetadata = JSON.parse(metadataText || '{}');
      const payload = platformFeePayload({ ...selectedRule, metadata: parsedMetadata });
      if (!payload.name) throw new Error('Fee rule name is required.');
      if (selectedRule.id) {
        await api.admin.providers.updatePlatformFee(selectedRule.id, payload);
        setSaveMessage('Fee rule updated. Backend will use this on the next matching transaction preview/settlement.');
      } else {
        await api.admin.providers.createPlatformFee(payload);
        setSaveMessage('Fee rule created. Backend will apply it by priority and transaction scope.');
        startNewRule();
      }
      await loadFeesAndRates(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to save platform fee rule.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have the required permissions to view transaction fee configuration.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <Receipt className="w-8 h-8 text-[var(--color-orbi-accent)]" />
            <span>Transaction Fee Configuration</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">
            Configure platform fees, government fees, tax, stamp duty, and transaction-scope matching rules.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => loadFeesAndRates(true)}
            className="px-4 py-2 hover:bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] text-sm font-medium rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors flex items-center gap-2"
          >
            <RefreshCw className={clsx('w-4 h-4', isRefreshing && 'animate-spin')} />
            <span>Refresh Rules</span>
          </button>
          {canWrite && (
            <button
              onClick={startNewRule}
              className="px-4 py-2 border border-[var(--color-orbi-accent)] text-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent-glow)] text-sm font-medium rounded-md hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors flex items-center gap-2"
            >
              <Layers className="w-4 h-4" />
              <span>New Fee Rule</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {error}
        </div>
      )}
      {saveMessage && (
        <div className="rounded-2xl border border-[var(--color-orbi-success)]/30 bg-[var(--color-orbi-success)]/10 px-4 py-3 text-sm text-[var(--color-orbi-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{saveMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { icon: SlidersHorizontal, label: 'Fee rules', value: platformFees.length, hint: `${activeRules} active` },
          { icon: ShieldCheck, label: 'Gov / tax rules', value: rulesWithGovFees, hint: 'Tax, gov fee, stamp duty' },
          { icon: Calculator, label: 'Scoped rules', value: scopedRules, hint: 'Type, rail, channel, country' },
          { icon: RefreshCw, label: 'FX pairs', value: fxRates.length, hint: 'Read alongside fee rules' },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <card.icon className="w-5 h-5 text-[var(--color-orbi-accent)]" />
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{card.hint}</span>
            </div>
            <div className="mt-4 text-3xl font-semibold text-[var(--color-orbi-text)]">{card.value}</div>
            <div className="mt-1 text-xs uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{card.label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.08fr_0.92fr] gap-6">
        <form onSubmit={saveRule} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/20 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--color-orbi-text)]">
                {selectedRule.id ? 'Edit Platform Fee Rule' : 'Create Platform Fee Rule'}
              </h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
                Rates are decimals: 0.01 means 1%. Backend resolves final fee during preview and settlement.
              </p>
            </div>
            {selectedRule.id && (
              <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] border border-[var(--color-orbi-border)] rounded-full px-3 py-1">
                {selectedRule.id}
              </span>
            )}
          </div>

          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InputField label="Rule name" value={selectedRule.name} onChange={(name) => updateRule({ name })} />
              <SelectField label="Flow code" value={selectedRule.flowCode} options={FLOW_CODES} onChange={(flowCode) => updateRule({ flowCode })} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <SelectField label="Transaction model" value={selectedRule.transactionModel || ''} options={TRANSACTION_MODELS} onChange={(transactionModel) => updateRule({ transactionModel })} />
              <SelectField label="Transaction type" value={selectedRule.transactionType || ''} options={TRANSACTION_TYPES} onChange={(transactionType) => updateRule({ transactionType })} />
              <SelectField label="Operation type" value={selectedRule.operationType || ''} options={OPERATION_TYPES} onChange={(operationType) => updateRule({ operationType })} />
              <SelectField label="Direction" value={selectedRule.direction || ''} options={DIRECTIONS} onChange={(direction) => updateRule({ direction })} />
              <SelectField label="Rail" value={selectedRule.rail || ''} options={RAILS} onChange={(rail) => updateRule({ rail })} />
              <SelectField label="Channel" value={selectedRule.channel || ''} options={CHANNELS} onChange={(channel) => updateRule({ channel })} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <InputField label="Currency" value={selectedRule.currency || ''} onChange={(currency) => updateRule({ currency: currency.toUpperCase() })} placeholder="TZS" />
              <InputField label="Country" value={selectedRule.countryCode || ''} onChange={(countryCode) => updateRule({ countryCode: countryCode.toUpperCase() })} placeholder="TZ" />
              <InputField label="Provider ID" value={selectedRule.providerId || ''} onChange={(providerId) => updateRule({ providerId })} placeholder="Optional UUID" />
              <InputField label="Priority" type="number" value={selectedRule.priority} onChange={(priority) => updateRule({ priority: numberValue(priority, 100) })} />
              <InputField label="Category code" value={selectedRule.categoryCode || ''} onChange={(categoryCode) => updateRule({ categoryCode })} placeholder="Optional" />
              <InputField label="Category ID" value={selectedRule.categoryId || ''} onChange={(categoryId) => updateRule({ categoryId })} placeholder="Optional" />
              <SelectField label="Status" value={selectedRule.status} options={['ACTIVE', 'INACTIVE']} onChange={(status) => updateRule({ status: status as PlatformFeeRule['status'] })} />
            </div>

            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-black/20 p-4">
              <div className="mb-4 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                <h3 className="text-xs uppercase tracking-widest text-[var(--color-orbi-text)]">Fee stack</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <InputField label="Platform percentage" type="number" value={selectedRule.percentageRate} onChange={(percentageRate) => updateRule({ percentageRate: numberValue(percentageRate) })} />
                <InputField label="Platform fixed amount" type="number" value={selectedRule.fixedAmount} onChange={(fixedAmount) => updateRule({ fixedAmount: numberValue(fixedAmount) })} />
                <InputField label="Minimum fee" type="number" value={selectedRule.minimumFee} onChange={(minimumFee) => updateRule({ minimumFee: numberValue(minimumFee) })} />
                <InputField label="Maximum fee" type="number" value={selectedRule.maximumFee ?? ''} onChange={(maximumFee) => updateRule({ maximumFee: maximumFee === '' ? null : numberValue(maximumFee) })} />
                <InputField label="Tax rate" type="number" value={selectedRule.taxRate} onChange={(taxRate) => updateRule({ taxRate: numberValue(taxRate) })} />
                <InputField label="Government fee rate" type="number" value={selectedRule.govFeeRate} onChange={(govFeeRate) => updateRule({ govFeeRate: numberValue(govFeeRate) })} />
                <InputField label="Stamp duty fixed" type="number" value={selectedRule.stampDutyFixed} onChange={(stampDutyFixed) => updateRule({ stampDutyFixed: numberValue(stampDutyFixed) })} />
              </div>
            </div>

            <label className="space-y-2 block">
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Metadata JSON</span>
              <textarea
                value={metadataText}
                onChange={(event) => setMetadataText(event.target.value)}
                rows={5}
                className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-black/30 px-3 py-3 text-xs font-mono text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-orbi-border)] pt-4">
              <div className="text-xs text-[var(--color-orbi-text-muted)]">
                Every save is audited by actor, route, trace, device, and resulting backend action.
              </div>
              <button
                type="submit"
                disabled={!canWrite || isSaving}
                className="px-5 py-3 rounded-xl bg-[var(--color-orbi-accent)] text-black text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{selectedRule.id ? 'Update Fee Rule' : 'Save Fee Rule'}</span>
              </button>
            </div>
          </div>
        </form>

        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/20 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--color-orbi-text)]">Configured Fee Rules</h2>
              {isLoading && <Loader2 className="w-4 h-4 animate-spin text-[var(--color-orbi-accent)]" />}
            </div>
            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[680px] overflow-auto">
              {!isLoading && platformFees.length === 0 && (
                <div className="p-6 text-sm text-[var(--color-orbi-text-muted)]">
                  No platform fee rules are configured yet. Create a first scoped fee rule for transaction previews and settlements.
                </div>
              )}
              {platformFees.map((rule) => (
                <button
                  key={rule.id || `${rule.flowCode}-${rule.name}`}
                  type="button"
                  onClick={() => selectRule(rule)}
                  className={clsx(
                    'w-full text-left p-5 hover:bg-white/[0.03] transition-colors',
                    selectedRule.id === rule.id && 'bg-[var(--color-orbi-accent-glow)]'
                  )}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-[var(--color-orbi-text)] font-medium">
                        <Pencil className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                        <span>{rule.name}</span>
                      </div>
                      <div className="mt-1 text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{rule.flowCode}</div>
                    </div>
                    <span className={clsx(
                      'text-[10px] px-2 py-1 rounded border uppercase tracking-widest font-bold',
                      rule.status === 'ACTIVE'
                        ? 'bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border-[var(--color-orbi-success)]/20'
                        : 'bg-zinc-500/10 text-[var(--color-orbi-text-muted)] border-zinc-500/20'
                    )}>
                      {rule.status}
                    </span>
                  </div>
                  <div className="mt-4 rounded-xl border border-[var(--color-orbi-border)] bg-black/20 p-3">
                    <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Scope</div>
                    <div className="mt-1 text-xs font-mono text-[var(--color-orbi-text)]">{scopeText(rule)}</div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="block text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Platform</span>
                      <span className="font-mono text-[var(--color-orbi-text)]">{formatRate(rule.percentageRate)} + {formatMoney(rule.fixedAmount, rule.currency)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Government / tax</span>
                      <span className="font-mono text-[var(--color-orbi-text)]">{formatRate(rule.govFeeRate)} gov / {formatRate(rule.taxRate)} tax</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Min / max</span>
                      <span className="font-mono text-[var(--color-orbi-text)]">{formatMoney(rule.minimumFee, rule.currency)} / {formatMoney(rule.maximumFee, rule.currency)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Priority</span>
                      <span className="font-mono text-[var(--color-orbi-text)]">{rule.priority}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setJsonOpen((open) => !open)}
              className="w-full px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/20 flex items-center justify-between text-left"
            >
              <span className="text-sm font-semibold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
                <FileJson className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                Backend payload preview
              </span>
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{jsonOpen ? 'Hide' : 'Show'}</span>
            </button>
            {jsonOpen && (
              <pre className="max-h-[420px] overflow-auto p-5 text-xs font-mono text-[var(--color-orbi-text)] bg-black/30">
                {JSON.stringify(feePayload, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

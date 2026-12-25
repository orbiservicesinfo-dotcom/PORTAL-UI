import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Code2,
  FileJson,
  Globe,
  Layers,
  Loader2,
  Network,
  Play,
  RefreshCw,
  Route,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { toArray } from '../lib/normalizers';

type ProviderForm = {
  id?: string;
  providerCode: string;
  name: string;
  type: 'mobile_money' | 'bank' | 'card' | 'crypto';
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
  logicType: 'REGISTRY' | 'GENERIC_REST' | 'SPECIALIZED';
  apiBaseUrl: string;
  rail: 'MOBILE_MONEY' | 'BANK' | 'CARD_GATEWAY' | 'CRYPTO' | 'WALLET';
  supportedCurrencies: string;
  countries: string;
  operations: string;
  callbackReferenceField: string;
  callbackStatusField: string;
  operationCode: string;
  operationMethod: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  operationUrl: string;
  payloadTemplate: string;
  responseMapping: string;
  clientId: string;
  clientSecret: string;
  apiKey: string;
  merchantId: string;
  webhookSecret: string;
  connectionSecret: string;
};

type RoutingForm = {
  id?: string;
  rail: 'MOBILE_MONEY' | 'BANK' | 'CARD_GATEWAY' | 'CRYPTO' | 'WALLET';
  providerId: string;
  countryCode: string;
  currency: string;
  operationCode: string;
  priority: number;
  status: 'ACTIVE' | 'INACTIVE';
  conditions: string;
};

type ProviderRow = ProviderForm & {
  raw: Record<string, any>;
};

type RoutingRuleRow = RoutingForm & {
  providerName?: string;
  raw: Record<string, any>;
};

type Readiness = {
  label: 'READY' | 'INCOMPLETE' | 'MAINTENANCE' | 'NOT CONFIGURED';
  tone: 'ready' | 'warning' | 'muted';
  summary: string;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
};

const OPERATION_CODES = [
  'AUTH',
  'ACCOUNT_LOOKUP',
  'COLLECTION_REQUEST',
  'COLLECTION_STATUS',
  'DISBURSEMENT_REQUEST',
  'DISBURSEMENT_STATUS',
  'PAYOUT_REQUEST',
  'PAYOUT_STATUS',
  'REVERSAL_REQUEST',
  'REVERSAL_STATUS',
  'BALANCE_INQUIRY',
  'TRANSACTION_LOOKUP',
  'WEBHOOK_VERIFY',
  'BENEFICIARY_VALIDATE',
];

const RAILS = ['MOBILE_MONEY', 'BANK', 'CARD_GATEWAY', 'CRYPTO', 'WALLET'] as const;
const PROVIDER_TYPES = ['mobile_money', 'bank', 'card', 'crypto'] as const;
const LOGIC_TYPES = ['REGISTRY', 'GENERIC_REST', 'SPECIALIZED'] as const;

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? value as Record<string, any> : {};

const parseList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const parseJsonObject = (value: string, fallback: Record<string, unknown> = {}) => {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : fallback;
  } catch {
    return fallback;
  }
};

const emptyProvider = (): ProviderForm => ({
  providerCode: 'MPESA_TZ',
  name: 'Vodacom M-Pesa Tanzania',
  type: 'mobile_money',
  status: 'INACTIVE',
  logicType: 'REGISTRY',
  apiBaseUrl: 'https://provider.example.com',
  rail: 'MOBILE_MONEY',
  supportedCurrencies: 'TZS',
  countries: 'TZ',
  operations: 'COLLECTION_REQUEST,COLLECTION_STATUS,DISBURSEMENT_REQUEST,DISBURSEMENT_STATUS,WEBHOOK_VERIFY',
  callbackReferenceField: 'transaction_id',
  callbackStatusField: 'status',
  operationCode: 'COLLECTION_REQUEST',
  operationMethod: 'POST',
  operationUrl: '/collections',
  payloadTemplate: pretty({
    amount: '{{amount}}',
    currency: '{{currency}}',
    phone: '{{recipient.phone}}',
    reference: '{{reference}}',
  }),
  responseMapping: pretty({
    providerRef: 'data.transaction_id',
    status: 'data.status',
    message: 'message',
  }),
  clientId: '',
  clientSecret: '',
  apiKey: '',
  merchantId: '',
  webhookSecret: '',
  connectionSecret: '',
});

const emptyRoute = (): RoutingForm => ({
  rail: 'MOBILE_MONEY',
  providerId: '',
  countryCode: 'TZ',
  currency: 'TZS',
  operationCode: 'COLLECTION_REQUEST',
  priority: 100,
  status: 'ACTIVE',
  conditions: '{}',
});

const normalizeProvider = (input: unknown): ProviderRow => {
  const row = asRecord(input);
  const meta = asRecord(row.provider_metadata ?? row.providerMetadata ?? row.metadata);
  const mapping = asRecord(row.mapping_config ?? row.mappingConfig);
  const serviceRoots = asRecord(mapping.service_roots);
  const operations = asRecord(mapping.operations);
  const firstOperationCode = Object.keys(operations)[0] || 'COLLECTION_REQUEST';
  const firstOperation = asRecord(operations[firstOperationCode]);
  const callback = asRecord(mapping.callback);
  return {
    id: String(row.id ?? ''),
    providerCode: String(meta.provider_code ?? row.providerCode ?? row.provider_code ?? row.code ?? row.id ?? 'PROVIDER'),
    name: String(row.name ?? meta.display_name ?? meta.brand_name ?? 'Unnamed Provider'),
    type: String(row.type ?? 'mobile_money') as ProviderForm['type'],
    status: String(row.status ?? 'INACTIVE').toUpperCase() as ProviderForm['status'],
    logicType: String(row.logic_type ?? row.logicType ?? 'REGISTRY').toUpperCase() as ProviderForm['logicType'],
    apiBaseUrl: String(row.api_base_url ?? row.apiBaseUrl ?? mapping.service_root ?? serviceRoots.production ?? ''),
    rail: String(meta.rail ?? 'MOBILE_MONEY').toUpperCase() as ProviderForm['rail'],
    supportedCurrencies: Array.isArray(row.supported_currencies)
      ? row.supported_currencies.join(',')
      : Array.isArray(meta.currencies)
        ? meta.currencies.join(',')
        : 'TZS',
    countries: Array.isArray(meta.countries) ? meta.countries.join(',') : 'TZ',
    operations: Array.isArray(meta.operations) ? meta.operations.join(',') : Object.keys(operations).join(','),
    callbackReferenceField: String(callback.reference_field ?? 'transaction_id'),
    callbackStatusField: String(callback.status_field ?? 'status'),
    operationCode: firstOperationCode,
    operationMethod: String(firstOperation.method ?? 'POST').toUpperCase() as ProviderForm['operationMethod'],
    operationUrl: String(firstOperation.url ?? firstOperation.path ?? '/collections'),
    payloadTemplate: pretty(firstOperation.payload_template ?? firstOperation.request_template ?? {}),
    responseMapping: pretty(firstOperation.response_mapping ?? {}),
    clientId: '',
    clientSecret: '',
    apiKey: '',
    merchantId: '',
    webhookSecret: '',
    connectionSecret: '',
    raw: row,
  };
};

const normalizeRoute = (input: unknown): RoutingRuleRow => {
  const row = asRecord(input);
  const partner = asRecord(row.financial_partners);
  return {
    id: String(row.id ?? ''),
    rail: String(row.rail ?? 'MOBILE_MONEY').toUpperCase() as RoutingForm['rail'],
    providerId: String(row.provider_id ?? row.providerId ?? ''),
    countryCode: String(row.country_code ?? row.countryCode ?? ''),
    currency: String(row.currency ?? ''),
    operationCode: String(row.operation_code ?? row.operationCode ?? 'COLLECTION_REQUEST').toUpperCase(),
    priority: Number(row.priority ?? 100),
    status: String(row.status ?? 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    conditions: pretty(row.conditions ?? {}),
    providerName: partner.name ? String(partner.name) : undefined,
    raw: row,
  };
};

const providerPayload = (form: ProviderForm) => {
  const operationCode = form.operationCode.trim().toUpperCase();
  const currencies = parseList(form.supportedCurrencies).map((currency) => currency.toUpperCase());
  const countries = parseList(form.countries).map((country) => country.toUpperCase());
  const operations = Array.from(new Set([...parseList(form.operations), operationCode].map((operation) => operation.toUpperCase())));
  const payloadTemplate = parseJsonObject(form.payloadTemplate);
  const responseMapping = parseJsonObject(form.responseMapping);

  return {
    name: form.name.trim(),
    type: form.type,
    status: form.status,
    logic_type: form.logicType,
    api_base_url: form.apiBaseUrl.trim(),
    supported_currencies: currencies,
    client_id: form.clientId || undefined,
    client_secret: form.clientSecret || undefined,
    api_key: form.apiKey || undefined,
    merchant_id: form.merchantId || undefined,
    webhook_secret: form.webhookSecret || undefined,
    connection_secret: form.connectionSecret || undefined,
    provider_metadata: {
      provider_code: form.providerCode.trim().toUpperCase(),
      display_name: form.name.trim(),
      rail: form.rail,
      countries,
      currencies,
      operations,
      supports_webhooks: operations.includes('WEBHOOK_VERIFY'),
      source: 'orbi-node-control',
    },
    mapping_config: {
      service_root: form.apiBaseUrl.trim(),
      service_roots: {
        production: form.apiBaseUrl.trim(),
      },
      operations: {
        [operationCode]: {
          url: form.operationUrl.trim(),
          method: form.operationMethod,
          payload_template: payloadTemplate,
          response_mapping: responseMapping,
        },
      },
      callback: {
        reference_field: form.callbackReferenceField.trim(),
        status_field: form.callbackStatusField.trim(),
      },
    },
  };
};

const routingPayload = (form: RoutingForm) => ({
  rail: form.rail,
  providerId: form.providerId,
  countryCode: form.countryCode.trim().toUpperCase() || undefined,
  currency: form.currency.trim().toUpperCase() || undefined,
  operationCode: form.operationCode.trim().toUpperCase(),
  priority: Number(form.priority) || 100,
  status: form.status,
  conditions: parseJsonObject(form.conditions),
});

const providerReadiness = (provider: ProviderRow): Readiness => {
  const active = provider.status === 'ACTIVE';
  const maintenance = provider.status === 'MAINTENANCE';
  const hasEndpoint = Boolean(provider.apiBaseUrl && !provider.apiBaseUrl.includes('provider.example') && !provider.apiBaseUrl.includes('localhost'));
  const hasCurrencies = parseList(provider.supportedCurrencies).length > 0;
  const hasOperations = parseList(provider.operations).length > 0;
  const hasCallback = Boolean(provider.callbackReferenceField && provider.callbackStatusField);
  const checks = [
    { label: 'Activation state', passed: active, detail: active ? 'Provider can be considered by routing.' : 'Provider is not active yet.' },
    { label: 'Service endpoint', passed: hasEndpoint, detail: hasEndpoint ? 'Production service root is configured.' : 'Add a production provider service root.' },
    { label: 'Currency coverage', passed: hasCurrencies, detail: hasCurrencies ? provider.supportedCurrencies : 'No supported currencies configured.' },
    { label: 'Operation mapping', passed: hasOperations, detail: hasOperations ? provider.operations : 'No operation codes mapped.' },
    { label: 'Callback mapping', passed: hasCallback, detail: hasCallback ? `${provider.callbackReferenceField} / ${provider.callbackStatusField}` : 'Webhook reference/status fields missing.' },
  ];

  if (maintenance) return { label: 'MAINTENANCE', tone: 'warning', summary: 'Provider is intentionally under maintenance.', checks };
  if (!active) return { label: 'NOT CONFIGURED', tone: 'muted', summary: 'Provider exists but is not active for production routing.', checks };
  if (!hasEndpoint || !hasCurrencies || !hasOperations || !hasCallback) {
    return { label: 'INCOMPLETE', tone: 'warning', summary: 'Provider is active but missing production readiness data.', checks };
  }
  return { label: 'READY', tone: 'ready', summary: 'Provider has baseline production readiness fields.', checks };
};

const badgeClass = (tone: Readiness['tone']) => clsx(
  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest',
  tone === 'ready' && 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  tone === 'warning' && 'border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]',
  tone === 'muted' && 'border-zinc-500/20 bg-zinc-500/10 text-[var(--color-orbi-text-muted)]',
);

const inputClass =
  'w-full rounded-xl border border-[var(--color-orbi-border)] bg-black/30 px-3 py-3 text-sm text-[var(--color-orbi-text)] outline-none placeholder:text-[var(--color-orbi-text-muted)] focus:border-[var(--color-orbi-accent)]';

const labelClass = 'text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold';

function Field({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: 'text' | 'number' | 'password';
  placeholder?: string;
}) {
  return (
    <label className="space-y-2">
      <span className={labelClass}>{label}</span>
      <input className={inputClass} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <label className="space-y-2">
      <span className={labelClass}>{label}</span>
      <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

export function ProviderRoutingView() {
  const { hasPermission } = useAuth();
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [routingRules, setRoutingRules] = useState<RoutingRuleRow[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<ProviderRow | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<RoutingRuleRow | null>(null);
  const [providerForm, setProviderForm] = useState<ProviderForm>(() => emptyProvider());
  const [routingForm, setRoutingForm] = useState<RoutingForm>(() => emptyRoute());
  const [activeEditor, setActiveEditor] = useState<'provider' | 'routing'>('provider');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'provider' | 'routing'>('provider');

  const canRead = hasPermission('provider.read') || hasPermission('provider_routing.read');
  const canWriteProvider = hasPermission('provider.write');
  const canWriteRouting = hasPermission('provider_routing.write');

  const loadData = async (silent = false) => {
    if (!canRead) return;
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [providerRes, routeRes] = await Promise.all([
        hasPermission('provider.read') || hasPermission('provider.write') ? api.admin.providers.partners().catch((err) => ({ error: err, data: [] })) : Promise.resolve({ data: [] }),
        hasPermission('provider_routing.read') || hasPermission('provider_routing.write') ? api.admin.providers.routingRules().catch((err) => ({ error: err, data: [] })) : Promise.resolve({ data: [] }),
      ]);
      const nextProviders = toArray(providerRes).map(normalizeProvider);
      const nextRoutes = toArray(routeRes).map(normalizeRoute);
      setProviders(nextProviders);
      setRoutingRules(nextRoutes);
      setError(asRecord(providerRes).error || asRecord(routeRes).error ? 'Some provider configuration endpoints are degraded. Showing available data.' : null);
      setRoutingForm((current) => current.providerId || !nextProviders[0]?.id ? current : { ...current, providerId: nextProviders[0].id || '' });
    } catch (err: any) {
      setError(err?.message || 'Integrations mode: Backend unavailable');
      if (!silent) {
        setProviders([]);
        setRoutingRules([]);
      }
    } finally {
      if (silent) setIsRefreshing(false);
      else setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [canRead]);

  const selectedReadiness = selectedProvider ? providerReadiness(selectedProvider) : null;
  const currentProviderPayload = useMemo(() => providerPayload(providerForm), [providerForm]);
  const currentRoutingPayload = useMemo(() => routingPayload(routingForm), [routingForm]);

  const setProviderValue = <K extends keyof ProviderForm>(key: K, value: ProviderForm[K]) => {
    setMessage(null);
    setProviderForm((current) => ({ ...current, [key]: value }));
  };

  const setRoutingValue = <K extends keyof RoutingForm>(key: K, value: RoutingForm[K]) => {
    setMessage(null);
    setRoutingForm((current) => ({ ...current, [key]: value }));
  };

  const newProvider = () => {
    setSelectedProvider(null);
    setProviderForm(emptyProvider());
    setActiveEditor('provider');
    setPreviewMode('provider');
    setMessage(null);
  };

  const editProvider = (provider: ProviderRow) => {
    setSelectedProvider(provider);
    setProviderForm(provider);
    setActiveEditor('provider');
    setPreviewMode('provider');
    setMessage(null);
  };

  const newRoute = (providerId?: string) => {
    setSelectedRoute(null);
    setRoutingForm({ ...emptyRoute(), providerId: providerId || selectedProvider?.id || providers[0]?.id || '' });
    setActiveEditor('routing');
    setPreviewMode('routing');
    setMessage(null);
  };

  const editRoute = (route: RoutingRuleRow) => {
    setSelectedRoute(route);
    setRoutingForm(route);
    setActiveEditor('routing');
    setPreviewMode('routing');
    setMessage(null);
  };

  const saveProvider = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canWriteProvider) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (providerForm.id) {
        await api.admin.providers.updatePartner(providerForm.id, currentProviderPayload);
        setMessage('Provider integration updated and audited.');
      } else {
        await api.admin.providers.createPartner(currentProviderPayload);
        setMessage('Provider integration created. Add routing rules before sending production traffic.');
        setProviderForm(emptyProvider());
      }
      await loadData(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to save provider integration.');
    } finally {
      setIsSaving(false);
    }
  };

  const saveRoute = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canWriteRouting) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (!routingForm.providerId) throw new Error('Provider is required for routing rule.');
      if (routingForm.id) {
        await api.admin.providers.updateRoutingRule(routingForm.id, currentRoutingPayload);
        setMessage('Routing rule updated and audited.');
      } else {
        await api.admin.providers.createRoutingRule(currentRoutingPayload);
        setMessage('Routing rule created. Backend can now resolve this rail/operation scope.');
        setRoutingForm({ ...emptyRoute(), providerId: routingForm.providerId });
      }
      await loadData(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to save routing rule.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have provider or routing permissions.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto pb-10">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <div className="p-2 bg-indigo-500/10 rounded-xl border border-indigo-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]">
              <Network className="w-6 h-6 text-indigo-400" />
            </div>
            <span>Provider Configuration & Routing</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-3 max-w-3xl">
            Create provider integrations, configure registry mapping, preview payloads, and attach routing rules for rails, countries, currencies, and operation codes.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => loadData(true)} className="px-4 py-2.5 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] flex items-center gap-2">
            <RefreshCw className={clsx('w-4 h-4', isRefreshing && 'animate-spin')} />
            Refresh
          </button>
          {canWriteProvider && (
            <button onClick={newProvider} className="px-4 py-2.5 bg-[var(--color-orbi-accent)] hover:bg-[#1fb9ce] text-black text-xs font-bold tracking-wide uppercase rounded-xl transition-all flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              New Integration
            </button>
          )}
          {canWriteRouting && (
            <button onClick={() => newRoute()} className="px-4 py-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-bold uppercase tracking-widest hover:bg-indigo-500 hover:text-white flex items-center gap-2">
              <Route className="w-4 h-4" />
              New Route
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{error}</div>}
      {message && <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{message}</div>}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          ['Providers', providers.length, Server],
          ['Routing Rules', routingRules.length, Route],
          ['Ready Providers', providers.filter((provider) => providerReadiness(provider).label === 'READY').length, ShieldCheck],
          ['Active Routes', routingRules.filter((route) => route.status === 'ACTIVE').length, ActivityIcon],
        ].map(([label, value, Icon]: any) => (
          <div key={label} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
            <Icon className="w-5 h-5 text-indigo-300" />
            <div className="mt-4 text-3xl font-semibold text-[var(--color-orbi-text)]">{value}</div>
            <div className="mt-1 text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 2xl:grid-cols-[0.9fr_1.1fr_0.8fr] gap-6">
        <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden shadow-xl">
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] bg-black/30 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
              <Globe className="w-4 h-4 text-indigo-300" /> Integrations
            </h2>
            {isLoading && <Loader2 className="w-4 h-4 animate-spin text-indigo-300" />}
          </div>
          <div className="max-h-[760px] overflow-auto divide-y divide-[var(--color-orbi-border)]">
            {!isLoading && providers.length === 0 && (
              <div className="p-6 text-sm text-[var(--color-orbi-text-muted)]">No provider integrations found. Create the first integration to enable external rails.</div>
            )}
            {providers.map((provider) => {
              const readiness = providerReadiness(provider);
              return (
                <button
                  key={provider.id || provider.providerCode}
                  onClick={() => editProvider(provider)}
                  className={clsx('w-full text-left p-5 hover:bg-white/[0.03] transition-colors', selectedProvider?.id === provider.id && 'bg-indigo-500/10')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-indigo-500/10 text-indigo-300 font-bold ring-1 ring-indigo-500/20">
                        {provider.providerCode.slice(0, 2)}
                      </div>
                      <div>
                        <div className="text-[var(--color-orbi-text)] font-semibold">{provider.name}</div>
                        <div className="mt-1 text-[10px] uppercase font-mono tracking-widest text-[var(--color-orbi-text-muted)]">{provider.providerCode}</div>
                        <div className="mt-3 text-xs text-[var(--color-orbi-text-muted)]">{provider.rail} / {provider.supportedCurrencies || 'No CCY'}</div>
                      </div>
                    </div>
                    <span className={badgeClass(readiness.tone)}>
                      {readiness.label === 'READY' ? <CheckCircle2 className="w-3.5 h-3.5" /> : readiness.label === 'INCOMPLETE' || readiness.label === 'MAINTENANCE' ? <AlertCircle className="w-3.5 h-3.5" /> : <CircleDashed className="w-3.5 h-3.5" />}
                      {readiness.label}
                    </span>
                  </div>
                  <div className="mt-4 rounded-xl border border-[var(--color-orbi-border)] bg-black/20 px-3 py-2 text-[10px] font-mono text-[var(--color-orbi-text-muted)] truncate">
                    {provider.apiBaseUrl || 'No service root'}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden shadow-xl">
          <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] bg-black/30 flex items-center justify-between">
            <div className="flex gap-2">
              <button onClick={() => setActiveEditor('provider')} className={clsx('px-3 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest border', activeEditor === 'provider' ? 'bg-[var(--color-orbi-accent)] text-black border-[var(--color-orbi-accent)]' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]')}>
                Provider Editor
              </button>
              <button onClick={() => setActiveEditor('routing')} className={clsx('px-3 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest border', activeEditor === 'routing' ? 'bg-[var(--color-orbi-accent)] text-black border-[var(--color-orbi-accent)]' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]')}>
                Routing Editor
              </button>
            </div>
          </div>

          {activeEditor === 'provider' ? (
            <form onSubmit={saveProvider} className="p-5 space-y-6 max-h-[760px] overflow-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Provider code" value={providerForm.providerCode} onChange={(value) => setProviderValue('providerCode', value.toUpperCase())} />
                <Field label="Name" value={providerForm.name} onChange={(value) => setProviderValue('name', value)} />
                <SelectField label="Type" value={providerForm.type} options={PROVIDER_TYPES} onChange={(value) => setProviderValue('type', value)} />
                <SelectField label="Status" value={providerForm.status} options={['ACTIVE', 'INACTIVE', 'MAINTENANCE'] as const} onChange={(value) => setProviderValue('status', value)} />
                <SelectField label="Logic type" value={providerForm.logicType} options={LOGIC_TYPES} onChange={(value) => setProviderValue('logicType', value)} />
                <SelectField label="Rail" value={providerForm.rail} options={RAILS} onChange={(value) => setProviderValue('rail', value)} />
                <Field label="API base URL" value={providerForm.apiBaseUrl} onChange={(value) => setProviderValue('apiBaseUrl', value)} />
                <Field label="Supported currencies" value={providerForm.supportedCurrencies} onChange={(value) => setProviderValue('supportedCurrencies', value.toUpperCase())} placeholder="TZS,KES" />
                <Field label="Countries" value={providerForm.countries} onChange={(value) => setProviderValue('countries', value.toUpperCase())} placeholder="TZ,KE" />
                <Field label="Operations" value={providerForm.operations} onChange={(value) => setProviderValue('operations', value.toUpperCase())} />
              </div>

              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-black/20 p-4 space-y-4">
                <div className="text-xs uppercase tracking-widest font-bold text-[var(--color-orbi-text)] flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Operation Mapping
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <SelectField label="Operation code" value={providerForm.operationCode} options={OPERATION_CODES} onChange={(value) => setProviderValue('operationCode', value)} />
                  <SelectField label="Method" value={providerForm.operationMethod} options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const} onChange={(value) => setProviderValue('operationMethod', value)} />
                  <Field label="URL/path" value={providerForm.operationUrl} onChange={(value) => setProviderValue('operationUrl', value)} />
                  <Field label="Callback reference" value={providerForm.callbackReferenceField} onChange={(value) => setProviderValue('callbackReferenceField', value)} />
                  <Field label="Callback status" value={providerForm.callbackStatusField} onChange={(value) => setProviderValue('callbackStatusField', value)} />
                </div>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <label className="space-y-2">
                    <span className={labelClass}>Payload template JSON</span>
                    <textarea className={`${inputClass} min-h-[150px] font-mono text-xs`} value={providerForm.payloadTemplate} onChange={(event) => setProviderValue('payloadTemplate', event.target.value)} />
                  </label>
                  <label className="space-y-2">
                    <span className={labelClass}>Response mapping JSON</span>
                    <textarea className={`${inputClass} min-h-[150px] font-mono text-xs`} value={providerForm.responseMapping} onChange={(event) => setProviderValue('responseMapping', event.target.value)} />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 space-y-4">
                <div className="text-xs uppercase tracking-widest font-bold text-amber-200">Provider secrets are one-way masked after save</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field label="Client ID" value={providerForm.clientId} onChange={(value) => setProviderValue('clientId', value)} />
                  <Field label="Client secret" type="password" value={providerForm.clientSecret} onChange={(value) => setProviderValue('clientSecret', value)} />
                  <Field label="API key" type="password" value={providerForm.apiKey} onChange={(value) => setProviderValue('apiKey', value)} />
                  <Field label="Merchant ID" value={providerForm.merchantId} onChange={(value) => setProviderValue('merchantId', value)} />
                  <Field label="Webhook secret" type="password" value={providerForm.webhookSecret} onChange={(value) => setProviderValue('webhookSecret', value)} />
                  <Field label="Connection secret" type="password" value={providerForm.connectionSecret} onChange={(value) => setProviderValue('connectionSecret', value)} />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-orbi-border)] pt-4">
                <button type="button" onClick={() => { setPreviewMode('provider'); }} className="px-4 py-3 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] flex items-center gap-2">
                  <Play className="w-4 h-4" /> Preview
                </button>
                <button disabled={!canWriteProvider || isSaving} className="px-5 py-3 rounded-xl bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest disabled:opacity-50 flex items-center gap-2">
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {providerForm.id ? 'Update Provider' : 'Create Provider'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={saveRoute} className="p-5 space-y-6 max-h-[760px] overflow-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="space-y-2">
                  <span className={labelClass}>Provider</span>
                  <select className={inputClass} value={routingForm.providerId} onChange={(event) => setRoutingValue('providerId', event.target.value)}>
                    <option value="">Select provider</option>
                    {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name} ({provider.providerCode})</option>)}
                  </select>
                </label>
                <SelectField label="Rail" value={routingForm.rail} options={RAILS} onChange={(value) => setRoutingValue('rail', value)} />
                <Field label="Country code" value={routingForm.countryCode} onChange={(value) => setRoutingValue('countryCode', value.toUpperCase())} />
                <Field label="Currency" value={routingForm.currency} onChange={(value) => setRoutingValue('currency', value.toUpperCase())} />
                <SelectField label="Operation code" value={routingForm.operationCode} options={OPERATION_CODES} onChange={(value) => setRoutingValue('operationCode', value)} />
                <Field label="Priority" type="number" value={routingForm.priority} onChange={(value) => setRoutingValue('priority', Number(value) || 100)} />
                <SelectField label="Status" value={routingForm.status} options={['ACTIVE', 'INACTIVE'] as const} onChange={(value) => setRoutingValue('status', value)} />
              </div>
              <label className="space-y-2 block">
                <span className={labelClass}>Conditions JSON</span>
                <textarea className={`${inputClass} min-h-[190px] font-mono text-xs`} value={routingForm.conditions} onChange={(event) => setRoutingValue('conditions', event.target.value)} />
              </label>
              <div className="flex justify-end gap-3 border-t border-[var(--color-orbi-border)] pt-4">
                <button type="button" onClick={() => setPreviewMode('routing')} className="px-4 py-3 rounded-xl border border-[var(--color-orbi-border)] text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] flex items-center gap-2">
                  <Play className="w-4 h-4" /> Preview
                </button>
                <button disabled={!canWriteRouting || isSaving} className="px-5 py-3 rounded-xl bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest disabled:opacity-50 flex items-center gap-2">
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {routingForm.id ? 'Update Route' : 'Create Route'}
                </button>
              </div>
            </form>
          )}
        </section>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] bg-black/30 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
                <Route className="w-4 h-4 text-indigo-300" /> Routing Rules
              </h2>
            </div>
            <div className="max-h-[330px] overflow-auto divide-y divide-[var(--color-orbi-border)]">
              {routingRules.length === 0 && <div className="p-5 text-sm text-[var(--color-orbi-text-muted)]">No routing rules configured yet.</div>}
              {routingRules.map((route) => (
                <button key={route.id} onClick={() => editRoute(route)} className={clsx('w-full p-4 text-left hover:bg-white/[0.03]', selectedRoute?.id === route.id && 'bg-indigo-500/10')}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{route.operationCode}</div>
                    <span className={clsx('text-[10px] rounded border px-2 py-1 uppercase tracking-widest', route.status === 'ACTIVE' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-zinc-500/20 bg-zinc-500/10 text-zinc-400')}>{route.status}</span>
                  </div>
                  <div className="mt-2 text-xs text-[var(--color-orbi-text-muted)] flex items-center gap-2">
                    <span>{route.rail}</span>
                    <ArrowRight className="w-3 h-3" />
                    <span>{route.providerName || route.providerId}</span>
                  </div>
                  <div className="mt-2 text-[10px] font-mono text-[var(--color-orbi-text-muted)]">{route.countryCode || 'ANY'} / {route.currency || 'ANY'} / P{route.priority}</div>
                </button>
              ))}
            </div>
          </section>

          {selectedProvider && selectedReadiness && (
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">{selectedProvider.name}</h3>
                  <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{selectedReadiness.summary}</p>
                </div>
                <span className={badgeClass(selectedReadiness.tone)}>{selectedReadiness.label}</span>
              </div>
              <div className="mt-4 space-y-2">
                {selectedReadiness.checks.map((check) => (
                  <div key={check.label} className="rounded-xl border border-[var(--color-orbi-border)] bg-black/20 p-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-orbi-text)]">
                      {check.label}
                      {check.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <CircleDashed className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />}
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--color-orbi-text-muted)]">{check.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[#070708] overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] bg-black/40 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
                <FileJson className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Payload Preview
              </h2>
              <div className="flex gap-2">
                <button onClick={() => setPreviewMode('provider')} className={clsx('text-[10px] uppercase tracking-widest px-2 py-1 rounded border', previewMode === 'provider' ? 'border-[var(--color-orbi-accent)] text-[var(--color-orbi-accent)]' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]')}>Provider</button>
                <button onClick={() => setPreviewMode('routing')} className={clsx('text-[10px] uppercase tracking-widest px-2 py-1 rounded border', previewMode === 'routing' ? 'border-[var(--color-orbi-accent)] text-[var(--color-orbi-accent)]' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]')}>Route</button>
              </div>
            </div>
            <pre className="max-h-[420px] overflow-auto p-5 text-xs font-mono text-zinc-200 whitespace-pre-wrap">
              {pretty(previewMode === 'provider' ? currentProviderPayload : currentRoutingPayload)}
            </pre>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ActivityIcon(props: React.ComponentProps<'svg'>) {
  return <Layers {...props} />;
}

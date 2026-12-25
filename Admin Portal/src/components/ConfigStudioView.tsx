import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  Code2,
  FileJson,
  GitCommit,
  Globe,
  Layers,
  Lock,
  Network,
  Percent,
  Play,
  Save,
  Server,
  Settings,
  Shield,
  Terminal,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';

type ConfigTab = 'overview' | 'fx' | 'partner-bank' | 'providers' | 'routing';
type CommitResult = 'preview' | 'success' | 'error' | null;

type FxRates = Record<'USD' | 'EUR' | 'GBP' | 'TZS' | 'KES' | 'UGX' | 'RWF', number>;
type SandboxAccountDiscoveryResult = {
  providerCode?: string;
  bankId?: string;
  scope?: string;
  accounts?: unknown[];
  inspected?: unknown[];
};

type RailCapabilityForm = {
  capabilityCode: string;
  displayName: string;
  rail: 'MOBILE_MONEY' | 'BANK' | 'CARD_GATEWAY' | 'CRYPTO' | 'WALLET';
  countryCode: string;
  currency: string;
  operationCodes: string;
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
  priority: number;
  minAmount: string;
  maxAmount: string;
  feeProfileCode: string;
  payGatewayCapabilityCode: string;
  icon: string;
  color: string;
  requires: string;
};

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

const parseList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const providerSafeCode = (value: string) => value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');

const activeCapabilityCount = (items: RailCapabilityForm[]) =>
  items.filter((item) => item.status === 'ACTIVE' && item.displayName.trim() && item.capabilityCode.trim()).length;

const cleanBaseUrl = (value: string) => value.replace(/\/+$/, '');

const compactValue = (value: unknown, fallback = '—') => {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
};

const firstRecordValue = (record: Record<string, unknown>, keys: string[], fallback = '—') => {
  for (const key of keys) {
    const value = record[key];
    if (value !== null && value !== undefined && value !== '') return compactValue(value, fallback);
  }
  return fallback;
};

const emptyRailCapability = (): RailCapabilityForm => ({
  capabilityCode: '',
  displayName: '',
  rail: 'MOBILE_MONEY',
  countryCode: 'TZ',
  currency: 'TZS',
  operationCodes: 'COLLECTION_REQUEST,DISBURSEMENT_REQUEST',
  status: 'INACTIVE',
  priority: 100,
  minAmount: '',
  maxAmount: '',
  feeProfileCode: '',
  payGatewayCapabilityCode: '',
  icon: '',
  color: '',
  requires: pretty({ msisdn: true }),
});

const inputClass =
  'w-full bg-white border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] focus:ring-2 focus:ring-[var(--color-orbi-accent)]/10 shadow-sm';
const codeInputClass = `${inputClass} font-mono`;

const labelClass = 'text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block';
const panelClass = 'bg-white border border-[var(--color-orbi-border)] rounded-3xl shadow-sm';
const sectionClass = 'bg-white border border-[var(--color-orbi-border)] rounded-2xl p-5 shadow-sm';

export function ConfigStudioView() {
  const { hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState<ConfigTab>('overview');
  const [isWorking, setIsWorking] = useState(false);
  const [result, setResult] = useState<CommitResult>(null);
  const [backendResult, setBackendResult] = useState<unknown>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonTouched, setJsonTouched] = useState(false);
  const [isDiscoveringRails, setIsDiscoveringRails] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState<string | null>(null);
  const [isDiscoveringSandboxAccounts, setIsDiscoveringSandboxAccounts] = useState(false);
  const [sandboxAccountsMessage, setSandboxAccountsMessage] = useState<string | null>(null);
  const [sandboxAccountsResult, setSandboxAccountsResult] = useState<SandboxAccountDiscoveryResult | null>(null);
  const [commitReason, setCommitReason] = useState('Enable NMB OBP sandbox payment discovery for live integration testing.');

  const [fxRates, setFxRates] = useState<FxRates>({
    USD: 1,
    EUR: 0.92,
    GBP: 0.78,
    TZS: 2550,
    KES: 135,
    UGX: 3900,
    RWF: 1280,
  });

  const [fxFee, setFxFee] = useState({
    name: 'ORBI Default FX Conversion Fee',
    percentageRate: 0.015,
    fixedAmount: 0,
    minimumFee: 0,
    maximumFee: '',
    taxRate: 0,
    govFeeRate: 0,
    stampDutyFixed: 0,
    currency: '',
    countryCode: '',
    status: 'ACTIVE',
  });

  const [provider, setProvider] = useState({
    providerCode: 'MPESA_TZ',
    name: 'Vodacom M-Pesa Tanzania',
    type: 'mobile_money',
    status: 'ACTIVE',
    logicType: 'GENERIC_REST',
    apiBaseUrl: 'https://provider.example.com',
    supportedCurrencies: 'TZS',
    countries: 'TZ',
    rail: 'MOBILE_MONEY',
    clientId: '',
    clientSecret: '',
    apiKey: '',
    merchantId: '',
    webhookSecret: '',
    connectionSecret: '',
  });

  const [partnerBank, setPartnerBank] = useState({
    partnerCode: 'NMB_SPONSORED_TIPS',
    name: 'NMB Sponsored TIPS Access',
    status: 'INACTIVE',
    payGatewayProviderCode: 'nmb-obp-sandbox',
    clearingNetwork: 'TIPS',
    messageStandard: 'PROVIDER_NATIVE',
    iso20022Profile: '',
    settlementModel: 'SANDBOX',
    participantId: '',
    sponsoredParticipantId: '',
    supportedCurrencies: 'TZS',
    countries: 'TZ',
    operations: 'COLLECTION_REQUEST,DISBURSEMENT_REQUEST,REVERSAL_REQUEST',
    priority: 40,
    environment: 'sandbox',
  });

  const [railCapabilities, setRailCapabilities] = useState<RailCapabilityForm[]>([]);

  const sandboxAccountRows = useMemo(() => {
    const accounts = Array.isArray(sandboxAccountsResult?.accounts) ? sandboxAccountsResult.accounts : [];
    return accounts
      .map((account, index) => {
        const record = account && typeof account === 'object' ? (account as Record<string, unknown>) : {};
        const views = record.views_available || record.viewsAvailable || record.views;
        return {
          key: `${firstRecordValue(record, ['account_id', 'accountId', 'id'], `sandbox-account-${index}`)}-${index}`,
          label: firstRecordValue(record, ['label', 'name', 'display_name', 'displayName'], `Sandbox account ${index + 1}`),
          accountId: firstRecordValue(record, ['account_id', 'accountId', 'id']),
          currency: firstRecordValue(record, ['currency', 'currency_code', 'currencyCode']),
          type: firstRecordValue(record, ['type', 'account_type', 'accountType']),
          views: Array.isArray(views) ? `${views.length} view(s)` : compactValue(views, 'No views listed'),
        };
      })
      .slice(0, 12);
  }, [sandboxAccountsResult]);

  const sandboxInspectedRows = useMemo(() => {
    const inspected = Array.isArray(sandboxAccountsResult?.inspected) ? sandboxAccountsResult.inspected : [];
    return inspected
      .map((item, index) => {
        const record = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          key: `${firstRecordValue(record, ['path', 'url'], `endpoint-${index}`)}-${index}`,
          path: firstRecordValue(record, ['path', 'url'], `Endpoint ${index + 1}`),
          status: firstRecordValue(record, ['status', 'statusCode']),
          count: firstRecordValue(record, ['count', 'records']),
          error: firstRecordValue(record, ['error', 'message'], ''),
        };
      })
      .slice(0, 8);
  }, [sandboxAccountsResult]);

  const [operation, setOperation] = useState({
    operationCode: 'COLLECTION_REQUEST',
    method: 'POST',
    path: '/collections',
    callbackPath: '/webhooks/mpesa',
    referenceField: 'transaction_id',
    statusField: 'status',
    requestTemplate: pretty({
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
    conditions: '{}',
    priority: 100,
  });

  const generatedPayload = useMemo(() => {
    if (activeTab === 'overview') {
      return {
        configurationCoverage: {
          purpose: 'Operator map of ORBI production configuration surfaces',
          commitMode: 'Select FX, Providers, or Mapping & Routing to generate a bootstrap payload.',
          surfaces: [
            'FX rates and conversion fee',
            'Transaction platform/government fee rules',
            'Provider registry and secrets',
            'Provider operation mapping',
            'Routing rule coverage',
            'Ledger governance',
            'Risk and compliance automation',
            'Support and staff messaging',
          ],
        },
      };
    }

    if (activeTab === 'partner-bank') {
      const downstreamCapabilities = railCapabilities
        .filter((capability) => capability.capabilityCode.trim() && capability.displayName.trim())
        .map((capability) => {
          let requires: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(capability.requires || '{}');
            requires = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
          } catch {
            requires = {};
          }
          return {
            capabilityCode: providerSafeCode(capability.capabilityCode),
            displayName: capability.displayName.trim(),
            rail: capability.rail,
            countryCode: providerSafeCode(capability.countryCode),
            currency: providerSafeCode(capability.currency),
            operationCodes: parseList(capability.operationCodes).map((value) => value.toUpperCase()),
            status: capability.status,
            priority: Number(capability.priority) || 100,
            minAmount: capability.minAmount === '' ? undefined : Number(capability.minAmount),
            maxAmount: capability.maxAmount === '' ? undefined : Number(capability.maxAmount),
            feeProfileCode: capability.feeProfileCode || undefined,
            payGatewayCapabilityCode: capability.payGatewayCapabilityCode || providerSafeCode(capability.capabilityCode),
            icon: capability.icon || undefined,
            color: capability.color || undefined,
            requires,
          };
        });
      return {
        partnerBanks: [
          {
            partnerCode: providerSafeCode(partnerBank.partnerCode),
            name: partnerBank.name,
            status: partnerBank.status,
            payGatewayProviderCode: partnerBank.payGatewayProviderCode,
            clearingNetwork: providerSafeCode(partnerBank.clearingNetwork),
            messageStandard: partnerBank.messageStandard,
            iso20022Profile: partnerBank.iso20022Profile || undefined,
            settlementModel: partnerBank.settlementModel,
            participantId: partnerBank.participantId || undefined,
            sponsoredParticipantId: partnerBank.sponsoredParticipantId || undefined,
            supportedCurrencies: parseList(partnerBank.supportedCurrencies).map((value) => value.toUpperCase()),
            countries: parseList(partnerBank.countries).map((value) => value.toUpperCase()),
            operations: parseList(partnerBank.operations).map((value) => value.toUpperCase()),
            priority: Number(partnerBank.priority) || 50,
            downstreamCapabilities,
            metadata: {
              environment: partnerBank.environment,
              sponsor_model: 'partner_bank',
              configured_from: 'orbi-node-control',
            },
          },
        ],
      };
    }

    let requestTemplate: Record<string, unknown> = {};
    let responseMapping: Record<string, unknown> = {};
    let conditions: Record<string, unknown> = {};

    try {
      requestTemplate = JSON.parse(operation.requestTemplate || '{}');
    } catch {
      requestTemplate = {};
    }

    try {
      responseMapping = JSON.parse(operation.responseMapping || '{}');
    } catch {
      responseMapping = {};
    }

    try {
      conditions = JSON.parse(operation.conditions || '{}');
    } catch {
      conditions = {};
    }

    const providerPayload = {
      providerCode: provider.providerCode,
      name: provider.name,
      type: provider.type,
      status: provider.status,
      logicType: provider.logicType,
      apiBaseUrl: provider.apiBaseUrl,
      clientId: provider.clientId,
      clientSecret: provider.clientSecret,
      apiKey: provider.apiKey,
      merchantId: provider.merchantId,
      webhookSecret: provider.webhookSecret,
      connectionSecret: provider.connectionSecret,
      supportedCurrencies: parseList(provider.supportedCurrencies),
      providerMetadata: {
        rail: provider.rail,
        countries: parseList(provider.countries),
        source: 'orbi-node-control',
        secretsProvided: {
          clientSecret: Boolean(provider.clientSecret),
          apiKey: Boolean(provider.apiKey),
          webhookSecret: Boolean(provider.webhookSecret),
          connectionSecret: Boolean(provider.connectionSecret),
        },
      },
      mappingConfig: {
        service_roots: {
          production: provider.apiBaseUrl,
        },
        operations: {
          [operation.operationCode]: {
            method: operation.method,
            path: operation.path,
            request_template: requestTemplate,
            response_mapping: responseMapping,
            callback: {
              path: operation.callbackPath,
              referenceField: operation.referenceField,
              statusField: operation.statusField,
            },
          },
        },
      },
      routingRules: [
        {
          rail: provider.rail,
          countryCode: parseList(provider.countries)[0] || '',
          currency: parseList(provider.supportedCurrencies)[0] || '',
          operationCode: operation.operationCode,
          priority: Number(operation.priority) || 100,
          status: provider.status,
          conditions,
        },
      ],
    };

    return {
      fx: {
        rates: fxRates,
        fee: {
          name: fxFee.name,
          percentageRate: Number(fxFee.percentageRate),
          fixedAmount: Number(fxFee.fixedAmount),
          minimumFee: Number(fxFee.minimumFee),
          maximumFee: fxFee.maximumFee === '' ? null : Number(fxFee.maximumFee),
          taxRate: Number(fxFee.taxRate),
          govFeeRate: Number(fxFee.govFeeRate),
          stampDutyFixed: Number(fxFee.stampDutyFixed),
          currency: fxFee.currency || null,
          countryCode: fxFee.countryCode || null,
          status: fxFee.status,
          metadata: {
            source: 'orbi-node-control',
            editedSurface: activeTab,
          },
        },
      },
      providers: activeTab === 'fx' ? [] : [providerPayload],
    };
  }, [activeTab, fxFee, fxRates, operation, provider, partnerBank, railCapabilities]);

  useEffect(() => {
    if (!jsonTouched) {
      setJsonText(pretty(generatedPayload));
      setJsonError(null);
    }
  }, [generatedPayload, jsonTouched]);

  useEffect(() => {
    setResult(null);
    setBackendResult(null);
    setErrorMessage(null);
    setJsonTouched(false);
  }, [activeTab]);

  if (!hasPermission('config.fx.write')) {
    return (
      <div className="flex flex-col items-center justify-center py-20 animate-fade-in">
        <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
          <div className="w-20 h-20 bg-[var(--color-orbi-danger)]/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-10 h-10 text-[var(--color-orbi-danger)]" />
          </div>
          <h2 className="text-xl text-[var(--color-orbi-text)] font-semibold tracking-tight">Clearance Required</h2>
          <p className="text-[var(--color-orbi-text-muted)] mt-3 leading-relaxed text-sm">
            You do not possess the appropriate role clearances to review or commit backend financial configuration.
          </p>
        </div>
      </div>
    );
  }

  const readEditorPayload = () => {
    try {
      const parsed = JSON.parse(jsonText);
      setJsonError(null);
      return parsed;
    } catch (error: any) {
      setJsonError(error?.message || 'Invalid JSON');
      return null;
    }
  };

  const handlePreview = async () => {
    const payload = readEditorPayload();
    if (!payload) return;

    setIsWorking(true);
    setResult(null);
    setErrorMessage(null);
    try {
      const response = await api.admin.config.bootstrapPreview(payload);
      setBackendResult(response);
      setResult('preview');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Preview failed');
      setBackendResult(error?.payload || null);
      setResult('error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleCommit = async () => {
    const payload = readEditorPayload();
    if (!payload) return;
    const reason = commitReason.trim();
    if (reason.length < 5) {
      setErrorMessage('Enter a governance reason before committing live configuration.');
      setBackendResult({
        error: 'GOVERNANCE_REASON_REQUIRED',
        message: 'Configuration commits require a readable governance reason for audit and risk controls.',
      });
      setResult('error');
      return;
    }
    const ok = window.confirm(
      'This will update live ORBI backend configuration used by transaction previews, FX quotes, provider routing, and settlement. Continue?',
    );
    if (!ok) return;

    const commitPayload = {
      ...payload,
      reason,
      notes: reason,
      governance: {
        ...((payload as any).governance && typeof (payload as any).governance === 'object' ? (payload as any).governance : {}),
        reason,
        source: 'orbi-node-control-portal',
        tab: activeTab,
      },
    };

    setIsWorking(true);
    setResult(null);
    setErrorMessage(null);
    try {
      await api.admin.config.bootstrapPreview(commitPayload);
      const response = await api.admin.config.bootstrapCommit(commitPayload);
      setBackendResult(response);
      setResult('success');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Commit failed');
      setBackendResult(error?.payload || null);
      setResult('error');
    } finally {
      setIsWorking(false);
    }
  };

  const updateRate = (currency: keyof FxRates, value: string) => {
    setJsonTouched(false);
    setFxRates((prev) => ({ ...prev, [currency]: Number(value) || 0 }));
  };

  const updateFxFee = (key: keyof typeof fxFee, value: string | number) => {
    setJsonTouched(false);
    setFxFee((prev) => ({ ...prev, [key]: value }));
  };

  const updateProvider = (key: keyof typeof provider, value: string) => {
    setJsonTouched(false);
    setProvider((prev) => ({ ...prev, [key]: value }));
  };

  const updatePartnerBank = (key: keyof typeof partnerBank, value: string | number) => {
    setJsonTouched(false);
    setPartnerBank((prev) => ({ ...prev, [key]: value }));
  };

  const addRailCapability = () => {
    setJsonTouched(false);
    setRailCapabilities((prev) => [...prev, emptyRailCapability()]);
  };

  const updateRailCapability = <K extends keyof RailCapabilityForm>(index: number, key: K, value: RailCapabilityForm[K]) => {
    setJsonTouched(false);
    setRailCapabilities((prev) => prev.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)));
  };

  const removeRailCapability = (index: number) => {
    setJsonTouched(false);
    setRailCapabilities((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleDiscoverRailCapabilities = async () => {
    setIsDiscoveringRails(true);
    setDiscoveryMessage(null);
    setErrorMessage(null);
    try {
      const response = await api.admin.providers.discoverObpPaymentCapabilities({
        providerCode: partnerBank.payGatewayProviderCode || 'nmb-obp-sandbox',
        bankId: 'nmbb.01.tz.nmbb',
        countryCode: parseList(partnerBank.countries)[0] || 'TZ',
        currency: parseList(partnerBank.supportedCurrencies)[0] || 'TZS',
      });
      const root = (response?.data || response || {}) as any;
      const capabilities = Array.isArray(root.capabilities) ? root.capabilities : [];
      const discovered = capabilities
        .map((capability: any, index: number): RailCapabilityForm => ({
          capabilityCode: providerSafeCode(String(capability.capabilityCode || capability.code || '')),
          displayName: String(capability.displayName || capability.name || capability.capabilityCode || '').trim(),
          rail: (['MOBILE_MONEY', 'BANK', 'CARD_GATEWAY', 'CRYPTO', 'WALLET'].includes(String(capability.rail))
            ? capability.rail
            : 'BANK') as RailCapabilityForm['rail'],
          countryCode: providerSafeCode(String(capability.countryCode || 'TZ')).slice(0, 3),
          currency: providerSafeCode(String(capability.currency || 'TZS')).slice(0, 8),
          operationCodes: Array.isArray(capability.operationCodes)
            ? capability.operationCodes.join(',')
            : 'COLLECTION_REQUEST,DISBURSEMENT_REQUEST',
          status: 'INACTIVE',
          priority: Number(capability.priority || 20 + index * 10),
          minAmount: '',
          maxAmount: '',
          feeProfileCode: '',
          payGatewayCapabilityCode: providerSafeCode(String(capability.capabilityCode || capability.code || '')),
          icon: '',
          color: '',
          requires: pretty(capability.requires || {}),
        }))
        .filter((capability: RailCapabilityForm) => capability.capabilityCode && capability.displayName);

      if (discovered.length === 0) {
        setDiscoveryMessage('No payment capability candidates were returned by the Pay Gateway discovery scan.');
        return;
      }

      setJsonTouched(false);
      setRailCapabilities((prev) => {
        const existingCodes = new Set(prev.map((item) => providerSafeCode(item.capabilityCode)));
        return [...prev, ...discovered.filter((item: RailCapabilityForm) => !existingCodes.has(providerSafeCode(item.capabilityCode)))];
      });
      setDiscoveryMessage(`${discovered.length} discovered option(s) loaded for review. They are INACTIVE until you activate and commit them.`);
    } catch (error: any) {
      setDiscoveryMessage(error?.message || 'Payment capability discovery failed.');
    } finally {
      setIsDiscoveringRails(false);
    }
  };

  const handleDiscoverSandboxAccounts = async () => {
    const providerCode = partnerBank.payGatewayProviderCode || 'nmb-obp-sandbox';
    const environment = String(partnerBank.environment || '').toLowerCase();
    const sandboxAllowed =
      ['sandbox', 'dev', 'development', 'staging'].includes(environment) || providerCode.toLowerCase().includes('sandbox');
    const operatorKey = import.meta.env.VITE_ORBI_PAY_GATEWAY_OPERATOR_DISCOVERY_API_KEY || '';
    const payGatewayBaseUrl = cleanBaseUrl(import.meta.env.VITE_ORBI_PAY_GATEWAY_BASE_URL || 'https://pay.orbifinancial.com');

    setSandboxAccountsMessage(null);
    setSandboxAccountsResult(null);
    setErrorMessage(null);

    if (!sandboxAllowed) {
      setSandboxAccountsMessage('Sandbox account discovery is disabled while this partner is marked production. Switch Environment to sandbox/dev first.');
      return;
    }

    if (!operatorKey) {
      setSandboxAccountsMessage('Missing VITE_ORBI_PAY_GATEWAY_OPERATOR_DISCOVERY_API_KEY. Add it only to private sandbox/dev portal deployments.');
      return;
    }

    setIsDiscoveringSandboxAccounts(true);
    try {
      const bankId = 'nmbb.01.tz.nmbb';
      const url = `${payGatewayBaseUrl}/v1/discovery/obp/${encodeURIComponent(providerCode)}/banks/${encodeURIComponent(bankId)}/accounts?scope=all`;
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'x-orbi-pay-operator-key': operatorKey,
        },
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok || payload?.success === false) {
        throw new Error(payload?.error || payload?.message || `Sandbox account discovery failed with HTTP ${response.status}.`);
      }

      const data = (payload?.data || payload || {}) as SandboxAccountDiscoveryResult;
      const accountCount = Array.isArray(data.accounts) ? data.accounts.length : 0;
      setSandboxAccountsResult(data);
      setSandboxAccountsMessage(
        accountCount > 0
          ? `${accountCount} sandbox account(s) discovered for dev validation. These accounts are not published to consumer mobile options.`
          : 'Sandbox discovery completed, but no account records were returned. Import OBP sandbox data or check NMB test entitlements.',
      );
    } catch (error: any) {
      setSandboxAccountsMessage(error?.message || 'Sandbox account discovery failed.');
    } finally {
      setIsDiscoveringSandboxAccounts(false);
    }
  };

  const updateOperation = (key: keyof typeof operation, value: string | number) => {
    setJsonTouched(false);
    setOperation((prev) => ({ ...prev, [key]: value }));
  };

  const navigateTo = (view: string, params?: Record<string, unknown>) => {
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view, params } }));
  };

  const renderOverviewEditor = () => {
    const domains = [
      {
        title: 'FX & Conversion',
        owner: 'Treasury / Accountant',
        endpoint: '/api/admin/config/bootstrap',
        status: hasPermission('config.fx.write') ? 'Writable' : 'Read only',
        detail: 'Currency anchors, conversion fee, tax, government levy, and stamp duty for FX flows.',
        action: 'Open FX Bootstrap',
        onClick: () => setActiveTab('fx'),
        icon: Globe,
      },
      {
        title: 'Transaction Fee Registry',
        owner: 'Finance Governance',
        endpoint: '/api/admin/platform-fees',
        status: hasPermission('config.commissions.write') ? 'Writable' : 'Read only',
        detail: 'Platform fee, government fee, tax, stamp duty, transaction type, direction, rail, country, provider, and priority.',
        action: 'Open Fee Workbench',
        onClick: () => navigateTo('fees'),
        icon: Percent,
      },
      {
        title: 'Partner Bank Switch Registry',
        owner: 'IT / Platform Ops',
        endpoint: '/api/admin/config/bootstrap',
        status: hasPermission('provider.write') ? 'Writable' : 'Read only',
        detail: 'Bank partner, sponsored TIPS access, ISO 20022/native profile, countries, currencies, and Pay Gateway provider code.',
        action: 'Configure Partner Bank',
        onClick: () => setActiveTab('partner-bank'),
        icon: Server,
      },
      {
        title: 'Advanced Direct Provider',
        owner: 'IT / Settlement Ops',
        endpoint: '/api/admin/partners',
        status: hasPermission('provider_routing.write') ? 'Writable' : 'Read only',
        detail: 'Only for future direct provider integrations where ORBI owns the provider contract, not for sponsored bank launch.',
        action: 'Open Advanced Provider',
        onClick: () => setActiveTab('providers'),
        icon: Network,
      },
      {
        title: 'Ledger Governance',
        owner: 'Accountant / Audit',
        endpoint: '/v1/admin/config/ledger',
        status: hasPermission('config.ledger.write') ? 'Writable' : 'Read only',
        detail: 'Double-entry authority, ledger write policy, operational account controls, reconciliation and reversal guardrails.',
        action: 'Open Wallets & Ledger',
        onClick: () => navigateTo('wallets'),
        icon: Shield,
      },
      {
        title: 'Gateway Operations',
        owner: 'Settlement / Commerce',
        endpoint: '/v1/gateway/*',
        status: hasPermission('merchant.settlement') || hasPermission('provider.write') ? 'Operational' : 'Read only',
        detail: 'Gateway providers, payment orders, settlement confirmation, disputes, scheduler health, and refunds.',
        action: 'Open Gateway Ops',
        onClick: () => navigateTo('gateway'),
        icon: Layers,
      },
      {
        title: 'Risk & Compliance',
        owner: 'Fraud / Risk Officer',
        endpoint: '/v1/admin/risk/alerts',
        status: hasPermission('admin.audit.read') ? 'Visible' : 'Restricted',
        detail: 'Risk alerts, geo heatmap, compliance node zones, anomaly routing, transaction holds, and staff action evidence.',
        action: 'Open Risk Console',
        onClick: () => navigateTo('risk'),
        icon: AlertTriangle,
      },
      {
        title: 'Staff, Roles & Activity',
        owner: 'Super Admin / HR',
        endpoint: '/api/admin/staff',
        status: hasPermission('staff.write') ? 'Writable' : 'Read only',
        detail: 'Staff creation, role assignment, permission preview, password reset, activity trail, and account status.',
        action: 'Open Staff Control',
        onClick: () => navigateTo('staff'),
        icon: Lock,
      },
      {
        title: 'Messaging & Support',
        owner: 'Customer Care',
        endpoint: '/api/admin/support + messaging',
        status: hasPermission('user.read') ? 'Visible' : 'Restricted',
        detail: 'Support cases, staff messaging, role tags, ticket references, templates, and audited outbound communication.',
        action: 'Open Support',
        onClick: () => navigateTo('support'),
        icon: Terminal,
      },
    ];

    return (
      <div className="space-y-6">
        <section className={`${panelClass} p-5`}>
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Configuration Command Center</h3>
              <p className="mt-2 text-sm text-[var(--color-orbi-text-muted)] max-w-3xl">
                This page is the map of ORBI production controls. Use guided bootstrap only for FX/provider/routing setup; use dedicated workbenches for fee registry, ledger, risk, support, and staff operations.
              </p>
            </div>
            <span className="rounded-full border border-[var(--color-orbi-accent)]/30 bg-[var(--color-orbi-accent)]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)]">
              Backend is source of truth
            </span>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {domains.map((domain) => (
            <article key={domain.title} className="min-w-0 rounded-3xl border border-[var(--color-orbi-border)] bg-white p-5 shadow-sm hover:-translate-y-0.5 hover:border-[var(--color-orbi-accent)]/40 hover:shadow-md transition-all flex flex-col">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="shrink-0 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-accent-glow)] p-2.5">
                    <domain.icon className="w-5 h-5 text-[var(--color-orbi-accent)]" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-[var(--color-orbi-text)]">{domain.title}</h4>
                    <p className="truncate text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{domain.owner}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2 py-1 text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)]">
                  {domain.status}
                </span>
              </div>
              <p className="mt-4 flex-1 text-sm leading-relaxed text-[var(--color-orbi-text-muted)]">{domain.detail}</p>
              <div className="mt-4 min-w-0 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 font-mono text-[10px] text-[var(--color-orbi-text)] break-all">
                {domain.endpoint}
              </div>
              <button
                type="button"
                onClick={domain.onClick}
                className="mt-4 w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2.5 text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-glow)] hover:text-[var(--color-orbi-accent)] transition-colors"
              >
                {domain.action}
              </button>
            </article>
          ))}
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[
            ['Preview before commit', 'Every bootstrap commit must be previewed and explicitly confirmed by the operator.'],
            ['No browser secrets', 'Provider secrets are submitted once, masked in UI, and never stored in localStorage or source code.'],
            ['Dedicated controls', 'Financial fee, ledger, risk, and staff operations live in their own audited workbenches.'],
          ].map(([title, description]) => (
            <div key={title} className="rounded-2xl border border-[var(--color-orbi-border)] bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-orbi-text)]">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {title}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">{description}</p>
            </div>
          ))}
        </section>
      </div>
    );
  };

  const renderFxEditor = () => (
    <div className="space-y-6">
      <section className={sectionClass}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--color-orbi-accent)]" /> FX Rate Anchors
          </h3>
          <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Units per 1 USD</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Object.entries(fxRates).map(([currency, value]) => (
            <label key={currency} className="block">
              <span className={labelClass}>{currency}</span>
              <input
                className={inputClass}
                type="number"
                step="0.0001"
                value={value}
                disabled={currency === 'USD'}
                onChange={(event) => updateRate(currency as keyof FxRates, event.target.value)}
              />
            </label>
          ))}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-4">
          <Percent className="w-4 h-4 text-[var(--color-orbi-accent)]" /> FX Conversion Fee
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label>
            <span className={labelClass}>Fee Name</span>
            <input className={inputClass} value={fxFee.name} onChange={(event) => updateFxFee('name', event.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Status</span>
            <select className={inputClass} value={fxFee.status} onChange={(event) => updateFxFee('status', event.target.value)}>
              <option>ACTIVE</option>
              <option>INACTIVE</option>
            </select>
          </label>
          {(['percentageRate', 'fixedAmount', 'minimumFee', 'maximumFee', 'taxRate', 'govFeeRate', 'stampDutyFixed'] as const).map((key) => (
            <label key={key}>
              <span className={labelClass}>{key}</span>
              <input className={inputClass} type="number" step="0.0001" value={fxFee[key]} onChange={(event) => updateFxFee(key, event.target.value)} />
            </label>
          ))}
          <label>
            <span className={labelClass}>Currency Scope</span>
            <input className={inputClass} placeholder="Blank means all" value={fxFee.currency} onChange={(event) => updateFxFee('currency', event.target.value.toUpperCase())} />
          </label>
          <label>
            <span className={labelClass}>Country Scope</span>
            <input className={inputClass} placeholder="Blank means all" value={fxFee.countryCode} onChange={(event) => updateFxFee('countryCode', event.target.value.toUpperCase())} />
          </label>
        </div>
        <p className="text-xs text-[var(--color-orbi-text-muted)] mt-4">Rate helper: 0.01 = 1%, 0.025 = 2.5%, 1 = 100%.</p>
      </section>
    </div>
  );

  const renderPartnerBankEditor = () => (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[var(--color-orbi-accent)]/25 bg-gradient-to-br from-white via-[var(--color-orbi-sidebar)] to-[var(--color-orbi-accent-glow)] p-6 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Launch Rail Setup
            </h3>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--color-orbi-text-muted)]">
              Connect ORBI Core to one bank or switch partner, then approve the exact payment methods customers will see on mobile. Credentials stay in ORBI Pay Gateway; this screen only controls business routing and mobile-visible options.
            </p>
          </div>
          <span className="rounded-full border border-[var(--color-orbi-accent)]/30 bg-white/80 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)]">
            {activeCapabilityCount(railCapabilities)} active mobile option(s)
          </span>
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[var(--color-orbi-accent)]/20 bg-white/80 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-sm font-semibold text-[var(--color-orbi-text)]">Start from NMB sandbox discovery</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
              Pull supported OBP transaction/request candidates, or inspect sandbox accounts for developer testing. Only activated payment methods are published to mobile.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleDiscoverRailCapabilities}
              disabled={isDiscoveringRails}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--color-orbi-accent)] px-4 py-3 text-xs font-black uppercase tracking-widest text-black shadow-sm hover:bg-[var(--color-orbi-accent-light)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Network className="h-4 w-4" /> {isDiscoveringRails ? 'Discovering...' : 'Discover NMB/OBP'}
            </button>
            <button
              type="button"
              onClick={handleDiscoverSandboxAccounts}
              disabled={isDiscoveringSandboxAccounts}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-3 text-xs font-black uppercase tracking-widest text-[var(--color-orbi-text)] shadow-sm hover:bg-[var(--color-orbi-bg)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Terminal className="h-4 w-4" /> {isDiscoveringSandboxAccounts ? 'Loading...' : 'Sandbox Accounts'}
            </button>
          </div>
        </div>
        {sandboxAccountsMessage && (
          <div className="mt-4 rounded-2xl border border-[var(--color-orbi-border)] bg-white/85 p-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
            {sandboxAccountsMessage}
          </div>
        )}
        {sandboxAccountsResult && (
          <div className="mt-4 rounded-2xl border border-[var(--color-orbi-border)] bg-white/90 p-4 shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-sm font-bold text-[var(--color-orbi-text)]">OBP Sandbox Account Inspector</h4>
                <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                  Provider `{sandboxAccountsResult.providerCode || partnerBank.payGatewayProviderCode}` · Bank `{sandboxAccountsResult.bankId || 'nmbb.01.tz.nmbb'}` · Scope `{sandboxAccountsResult.scope || 'all'}`
                </p>
              </div>
              <span className="rounded-full bg-[var(--color-orbi-bg)] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[var(--color-orbi-text)]">
                {sandboxAccountRows.length} shown
              </span>
            </div>

            {sandboxAccountRows.length > 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
                {sandboxAccountRows.map((account) => (
                  <div key={account.key} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[var(--color-orbi-text)]">{account.label}</div>
                        <div className="mt-1 truncate font-mono text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                          {account.accountId}
                        </div>
                      </div>
                      <span className="w-fit rounded-full bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                        {account.currency}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-[var(--color-orbi-text-muted)] sm:grid-cols-2">
                      <span>Type: {account.type}</span>
                      <span>Views: {account.views}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4 text-xs text-[var(--color-orbi-text-muted)]">
                No sandbox accounts were returned yet. Use the OBP sandbox data import endpoint or confirm NMB entitlements before testing transfers.
              </div>
            )}

            {sandboxInspectedRows.length > 0 && (
              <div className="mt-4 rounded-xl border border-[var(--color-orbi-border)] bg-white p-3">
                <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Inspected OBP endpoints</div>
                <div className="space-y-2">
                  {sandboxInspectedRows.map((endpoint) => (
                    <div key={endpoint.key} className="grid grid-cols-1 gap-2 rounded-lg bg-[var(--color-orbi-bg)] px-3 py-2 text-[11px] text-[var(--color-orbi-text-muted)] lg:grid-cols-[1fr_90px_90px]">
                      <span className="truncate font-mono">{endpoint.path}</span>
                      <span>Status: {endpoint.status}</span>
                      <span>Records: {endpoint.count}</span>
                      {endpoint.error && <span className="text-amber-700 lg:col-span-3">Note: {endpoint.error}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-4">
          {[
            ['1', 'Bank Partner', partnerBank.name || 'Name required'],
            ['2', 'Gateway Link', partnerBank.payGatewayProviderCode || 'Provider code required'],
            ['3', 'Mobile Options', `${railCapabilities.length} configured`],
            ['4', 'Preview + Commit', 'Backend validates before save'],
          ].map(([step, title, detail]) => (
            <div key={step} className="rounded-2xl border border-white/70 bg-white/75 p-4 shadow-sm">
              <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-orbi-accent)] text-xs font-black text-black">
                {step}
              </div>
              <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{title}</div>
              <div className="mt-1 truncate text-xs text-[var(--color-orbi-text-muted)]">{detail}</div>
            </div>
          ))}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="mb-2 text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">1. Bank / Switch Partner</h3>
        <p className="mb-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
          This creates the parent routing profile in ORBI Core. Use a stable code for backend routing and a friendly name for operators.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label>
            <span className={labelClass}>Core Partner Code</span>
            <input className={codeInputClass} value={partnerBank.partnerCode} onChange={(event) => updatePartnerBank('partnerCode', event.target.value.toUpperCase())} />
          </label>
          <label>
            <span className={labelClass}>Operator Display Name</span>
            <input className={inputClass} value={partnerBank.name} onChange={(event) => updatePartnerBank('name', event.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Pay Gateway Provider Code</span>
            <input className={codeInputClass} value={partnerBank.payGatewayProviderCode} onChange={(event) => updatePartnerBank('payGatewayProviderCode', event.target.value)} />
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-orbi-text-muted)]">Must match the provider code in ORBI Pay Gateway manifest, for example `nmb-obp-sandbox`.</p>
          </label>
          <label>
            <span className={labelClass}>Status</span>
            <select className={inputClass} value={partnerBank.status} onChange={(event) => updatePartnerBank('status', event.target.value)}>
              <option>INACTIVE</option>
              <option>ACTIVE</option>
              <option>MAINTENANCE</option>
            </select>
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="mb-2 text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">2. Clearing Network</h3>
        <p className="mb-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
          Choose how this partner talks to the national or bank network. Sandbox can use provider-native APIs; certified production rails can move to ISO 20022.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label>
            <span className={labelClass}>Clearing Network</span>
            <input className={codeInputClass} value={partnerBank.clearingNetwork} onChange={(event) => updatePartnerBank('clearingNetwork', event.target.value.toUpperCase())} placeholder="TIPS" />
          </label>
          <label>
            <span className={labelClass}>Message Standard</span>
            <select className={inputClass} value={partnerBank.messageStandard} onChange={(event) => updatePartnerBank('messageStandard', event.target.value)}>
              <option>PROVIDER_NATIVE</option>
              <option>ISO20022</option>
              <option>ISO8583</option>
              <option>CUSTOM</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>ISO 20022 Profile</span>
            <input className={codeInputClass} value={partnerBank.iso20022Profile} onChange={(event) => updatePartnerBank('iso20022Profile', event.target.value)} placeholder="tips-iso20022-pacs-v1" />
          </label>
          <label>
            <span className={labelClass}>Settlement Model</span>
            <select className={inputClass} value={partnerBank.settlementModel} onChange={(event) => updatePartnerBank('settlementModel', event.target.value)}>
              <option>SANDBOX</option>
              <option>REALTIME_GROSS</option>
              <option>DEFERRED_NET</option>
              <option>BATCH</option>
              <option>HYBRID</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>ORBI Participant ID</span>
            <input className={codeInputClass} value={partnerBank.participantId} onChange={(event) => updatePartnerBank('participantId', event.target.value)} placeholder="Optional until direct TIPS" />
          </label>
          <label>
            <span className={labelClass}>Sponsor Participant ID</span>
            <input className={codeInputClass} value={partnerBank.sponsoredParticipantId} onChange={(event) => updatePartnerBank('sponsoredParticipantId', event.target.value)} placeholder="Partner bank participant id" />
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="mb-2 text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">3. Coverage & Operations</h3>
        <p className="mb-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
          Define the countries, currencies, and transaction operations this partner can process. These values drive routing eligibility.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label>
            <span className={labelClass}>Countries</span>
            <input className={codeInputClass} value={partnerBank.countries} onChange={(event) => updatePartnerBank('countries', event.target.value.toUpperCase())} placeholder="TZ,KE,UG" />
          </label>
          <label>
            <span className={labelClass}>Currencies</span>
            <input className={codeInputClass} value={partnerBank.supportedCurrencies} onChange={(event) => updatePartnerBank('supportedCurrencies', event.target.value.toUpperCase())} placeholder="TZS,KES,UGX" />
          </label>
          <label className="md:col-span-2">
            <span className={labelClass}>Operations</span>
            <input className={codeInputClass} value={partnerBank.operations} onChange={(event) => updatePartnerBank('operations', event.target.value.toUpperCase())} />
          </label>
          <label>
            <span className={labelClass}>Routing Priority</span>
            <input className={inputClass} type="number" value={partnerBank.priority} onChange={(event) => updatePartnerBank('priority', Number(event.target.value) || 50)} />
          </label>
          <label>
            <span className={labelClass}>Environment</span>
            <select className={inputClass} value={partnerBank.environment} onChange={(event) => updatePartnerBank('environment', event.target.value)}>
              <option>sandbox</option>
              <option>staging</option>
              <option>production</option>
            </select>
          </label>
        </div>
        <div className="mt-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
          Credentials are not entered here. Add NMB/TIPS/API credentials only in ORBI Pay Gateway environment or tokenized provider manifest. Core stores the business registry and route selection metadata.
        </div>
      </section>

      <section className={sectionClass}>
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">4. Mobile Payment Methods</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
              These are the exact choices users will see in mobile after they are committed as `ACTIVE`. Discover from NMB/OBP, then review names, limits, and required fields before publishing.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleDiscoverRailCapabilities}
              disabled={isDiscoveringRails}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] shadow-sm hover:bg-[var(--color-orbi-bg)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Network className="h-4 w-4" /> {isDiscoveringRails ? 'Discovering...' : 'Discover NMB/OBP'}
            </button>
            <button
              type="button"
              onClick={addRailCapability}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--color-orbi-accent)] px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-black shadow-sm hover:bg-[var(--color-orbi-accent-light)]"
            >
              <Plus className="h-4 w-4" /> Add Option
            </button>
          </div>
        </div>

        {discoveryMessage && (
          <div className="mb-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
            {discoveryMessage}
          </div>
        )}

        {railCapabilities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-6 text-sm leading-relaxed text-[var(--color-orbi-text-muted)]">
            No mobile payment methods configured yet. Click `Discover NMB/OBP` to load candidates from the bank sandbox, or add one manually. Nothing appears in mobile until status is `ACTIVE` and the configuration is committed.
          </div>
        ) : (
          <div className="space-y-4">
            {railCapabilities.map((capability, index) => (
              <article key={index} className="rounded-2xl border border-[var(--color-orbi-border)] bg-white p-4 shadow-sm">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[var(--color-orbi-text)]">
                        {capability.displayName || 'Unnamed payment method'}
                      </h4>
                      <span className={clsx(
                        'rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-widest',
                        capability.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700'
                          : capability.status === 'MAINTENANCE'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-zinc-100 text-zinc-600',
                      )}>
                        {capability.status}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                      Routing key: {providerSafeCode(capability.capabilityCode) || 'CODE_REQUIRED'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRailCapability(index)}
                    className="rounded-xl border border-[var(--color-orbi-danger)]/20 bg-[var(--color-orbi-danger)]/10 p-2 text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/15"
                    aria-label="Remove payment option"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mb-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Mobile Preview</span>
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-white p-3 shadow-sm">
                    <div>
                      <div className="text-sm font-semibold text-[var(--color-orbi-text)]">{capability.displayName || 'Payment method name'}</div>
                      <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{capability.rail.replaceAll('_', ' ')} · {capability.currency} · {capability.countryCode}</div>
                    </div>
                    <span className="rounded-full bg-[var(--color-orbi-accent)]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)]">
                      {capability.status === 'ACTIVE' ? 'Visible' : 'Hidden'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label>
                    <span className={labelClass}>Name shown in mobile</span>
                    <input className={inputClass} value={capability.displayName} onChange={(event) => updateRailCapability(index, 'displayName', event.target.value)} placeholder="M-Pesa Tz" />
                  </label>
                  <label>
                    <span className={labelClass}>Code</span>
                    <input className={codeInputClass} value={capability.capabilityCode} onChange={(event) => updateRailCapability(index, 'capabilityCode', event.target.value.toUpperCase())} placeholder="M_PESA_TZ" />
                  </label>
                  <label>
                    <span className={labelClass}>Rail</span>
                    <select className={inputClass} value={capability.rail} onChange={(event) => updateRailCapability(index, 'rail', event.target.value as RailCapabilityForm['rail'])}>
                      <option>MOBILE_MONEY</option>
                      <option>BANK</option>
                      <option>CARD_GATEWAY</option>
                      <option>CRYPTO</option>
                      <option>WALLET</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Status</span>
                    <select className={inputClass} value={capability.status} onChange={(event) => updateRailCapability(index, 'status', event.target.value as RailCapabilityForm['status'])}>
                      <option>INACTIVE</option>
                      <option>ACTIVE</option>
                      <option>MAINTENANCE</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Country</span>
                    <input className={codeInputClass} value={capability.countryCode} onChange={(event) => updateRailCapability(index, 'countryCode', event.target.value.toUpperCase())} placeholder="TZ" />
                  </label>
                  <label>
                    <span className={labelClass}>Currency</span>
                    <input className={codeInputClass} value={capability.currency} onChange={(event) => updateRailCapability(index, 'currency', event.target.value.toUpperCase())} placeholder="TZS" />
                  </label>
                  <label className="md:col-span-2">
                    <span className={labelClass}>Operations</span>
                    <input className={codeInputClass} value={capability.operationCodes} onChange={(event) => updateRailCapability(index, 'operationCodes', event.target.value.toUpperCase())} />
                  </label>
                  <label>
                    <span className={labelClass}>Priority</span>
                    <input className={inputClass} type="number" value={capability.priority} onChange={(event) => updateRailCapability(index, 'priority', Number(event.target.value) || 100)} />
                  </label>
                </div>

                <details className="mt-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]">
                  <summary className="cursor-pointer px-4 py-3 text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                    Advanced limits, branding, and required fields
                  </summary>
                  <div className="grid grid-cols-1 gap-4 border-t border-[var(--color-orbi-border)] p-4 md:grid-cols-2">
                    <label>
                      <span className={labelClass}>Pay Gateway Capability Code</span>
                      <input className={codeInputClass} value={capability.payGatewayCapabilityCode} onChange={(event) => updateRailCapability(index, 'payGatewayCapabilityCode', event.target.value.toUpperCase())} placeholder="Optional; defaults to Code" />
                    </label>
                    <label>
                      <span className={labelClass}>Fee Profile Code</span>
                      <input className={codeInputClass} value={capability.feeProfileCode} onChange={(event) => updateRailCapability(index, 'feeProfileCode', event.target.value.toUpperCase())} />
                    </label>
                    <label>
                      <span className={labelClass}>Min Amount</span>
                      <input className={inputClass} type="number" value={capability.minAmount} onChange={(event) => updateRailCapability(index, 'minAmount', event.target.value)} />
                    </label>
                    <label>
                      <span className={labelClass}>Max Amount</span>
                      <input className={inputClass} type="number" value={capability.maxAmount} onChange={(event) => updateRailCapability(index, 'maxAmount', event.target.value)} />
                    </label>
                    <label>
                      <span className={labelClass}>Icon</span>
                      <input className={inputClass} value={capability.icon} onChange={(event) => updateRailCapability(index, 'icon', event.target.value)} placeholder="mpesa" />
                    </label>
                    <label>
                      <span className={labelClass}>Color</span>
                      <input className={inputClass} value={capability.color} onChange={(event) => updateRailCapability(index, 'color', event.target.value)} placeholder="#13A538" />
                    </label>
                    <label className="md:col-span-2">
                      <span className={labelClass}>Required Fields JSON</span>
                      <textarea className={`${codeInputClass} min-h-[94px] resize-y`} value={capability.requires} onChange={(event) => updateRailCapability(index, 'requires', event.target.value)} />
                    </label>
                  </div>
                </details>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  const renderProviderEditor = () => (
    <div className="space-y-6">
      <section className={sectionClass}>
        <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-4">
          <Server className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Provider Identity
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['providerCode', 'name', 'apiBaseUrl', 'supportedCurrencies', 'countries', 'rail'] as const).map((key) => (
            <label key={key}>
              <span className={labelClass}>{key}</span>
              <input className={inputClass} value={provider[key]} onChange={(event) => updateProvider(key, event.target.value)} />
            </label>
          ))}
          <label>
            <span className={labelClass}>Type</span>
            <select className={inputClass} value={provider.type} onChange={(event) => updateProvider('type', event.target.value)}>
              <option value="mobile_money">mobile_money</option>
              <option value="bank">bank</option>
              <option value="card">card</option>
              <option value="crypto">crypto</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Status</span>
            <select className={inputClass} value={provider.status} onChange={(event) => updateProvider('status', event.target.value)}>
              <option>ACTIVE</option>
              <option>INACTIVE</option>
              <option>MAINTENANCE</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Logic Type</span>
            <select className={inputClass} value={provider.logicType} onChange={(event) => updateProvider('logicType', event.target.value)}>
              <option>GENERIC_REST</option>
              <option>REGISTRY</option>
              <option>SPECIALIZED</option>
            </select>
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-4">
          <Lock className="w-4 h-4 text-[var(--color-orbi-warning)]" /> Provider Secrets
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['clientId', 'clientSecret', 'apiKey', 'merchantId', 'webhookSecret', 'connectionSecret'] as const).map((key) => (
            <label key={key}>
              <span className={labelClass}>{key}</span>
              <input
                className={inputClass}
                type={key.toLowerCase().includes('secret') || key === 'apiKey' ? 'password' : 'text'}
                value={provider[key]}
                onChange={(event) => updateProvider(key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-[var(--color-orbi-text-muted)] mt-4">Secrets are masked in fields. Backend owns wrapping/storage; do not hardcode these in source control.</p>
      </section>
    </div>
  );

  const renderRoutingEditor = () => (
    <div className="space-y-6">
      <section className={sectionClass}>
        <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-4">
          <Network className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Operation Mapping
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label>
            <span className={labelClass}>Operation Code</span>
            <select className={inputClass} value={operation.operationCode} onChange={(event) => updateOperation('operationCode', event.target.value)}>
              {['AUTH', 'ACCOUNT_LOOKUP', 'COLLECTION_REQUEST', 'COLLECTION_STATUS', 'DISBURSEMENT_REQUEST', 'DISBURSEMENT_STATUS', 'PAYOUT_REQUEST', 'PAYOUT_STATUS', 'REVERSAL_REQUEST', 'REVERSAL_STATUS', 'BALANCE_INQUIRY', 'TRANSACTION_LOOKUP', 'WEBHOOK_VERIFY', 'BENEFICIARY_VALIDATE'].map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClass}>HTTP Method</span>
            <select className={inputClass} value={operation.method} onChange={(event) => updateOperation('method', event.target.value)}>
              <option>POST</option>
              <option>GET</option>
              <option>PUT</option>
              <option>PATCH</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Path</span>
            <input className={inputClass} value={operation.path} onChange={(event) => updateOperation('path', event.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Priority</span>
            <input className={inputClass} type="number" value={operation.priority} onChange={(event) => updateOperation('priority', Number(event.target.value))} />
          </label>
          <label>
            <span className={labelClass}>Callback Path</span>
            <input className={inputClass} value={operation.callbackPath} onChange={(event) => updateOperation('callbackPath', event.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Reference Field</span>
            <input className={inputClass} value={operation.referenceField} onChange={(event) => updateOperation('referenceField', event.target.value)} />
          </label>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {[
          ['Request Template', 'requestTemplate'],
          ['Response Mapping', 'responseMapping'],
          ['Routing Conditions', 'conditions'],
        ].map(([label, key]) => (
          <label key={key} className={sectionClass}>
            <span className={labelClass}>{label}</span>
            <textarea
              className={`${inputClass} min-h-[180px] resize-y leading-relaxed`}
              value={operation[key as keyof typeof operation] as string}
              onChange={(event) => updateOperation(key as keyof typeof operation, event.target.value)}
            />
          </label>
        ))}
      </section>
    </div>
  );

  const renderActiveEditor = () => {
    if (activeTab === 'overview') return renderOverviewEditor();
    if (activeTab === 'fx') return renderFxEditor();
    if (activeTab === 'partner-bank') return renderPartnerBankEditor();
    if (activeTab === 'providers') return renderProviderEditor();
    return renderRoutingEditor();
  };

  const canBootstrap = activeTab !== 'overview';
  const wideEditor = true;

  return (
    <div className="space-y-6 max-w-[1680px] mx-auto pb-10">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <div className="p-2 bg-[var(--color-orbi-accent)]/10 rounded-xl border border-[var(--color-orbi-accent)]/20 shadow-[0_10px_30px_rgba(176,139,34,0.16)]">
              <Settings className="w-6 h-6 text-[var(--color-orbi-accent)]" />
            </div>
            <span>Production Configuration Studio</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-3 max-w-3xl">
            Review every production configuration surface, jump into dedicated control screens, or build real backend bootstrap payloads from guided fields.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ['overview', 'Overview', Settings],
            ['fx', 'FX Rates', Zap],
            ['partner-bank', 'Launch Rails', Server],
            ['providers', 'Provider Lab', Network],
            ['routing', 'Routing Rules', Layers],
          ].map(([tab, label, Icon]) => (
            <button
              key={tab as string}
              onClick={() => setActiveTab(tab as ConfigTab)}
              className={clsx(
                'px-4 py-2 rounded-xl border text-xs font-bold uppercase tracking-widest flex items-center gap-2 transition-all whitespace-nowrap',
                activeTab === tab
                  ? 'bg-[var(--color-orbi-accent)] text-black border-[var(--color-orbi-accent)]'
                  : 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-muted)] border-[var(--color-orbi-border)] hover:text-[var(--color-orbi-text)]',
              )}
            >
              <Icon className="w-4 h-4" /> {label as string}
            </button>
          ))}
        </div>
      </div>

      <div className={clsx(
        'grid grid-cols-1 gap-6 items-start',
        wideEditor
          ? 'xl:grid-cols-[minmax(0,1fr)_380px]'
          : 'xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.82fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(440px,0.9fr)_380px]',
      )}>
        <div className={`${panelClass} min-w-0 overflow-hidden`}>
          <div className="min-h-14 px-5 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-sidebar)]/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--color-orbi-text)]">
              <Shield className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Guided Configuration
            </div>
            <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Form drives JSON</span>
          </div>
          <div className={clsx(
            'p-5 min-h-[560px]',
            wideEditor ? 'overflow-visible' : 'overflow-y-auto max-h-[calc(100vh-190px)]',
          )}>{renderActiveEditor()}</div>
        </div>

        <div className={clsx(
          'min-w-0 bg-[#111114] border border-black/20 rounded-3xl overflow-hidden flex flex-col shadow-lg',
          wideEditor ? 'xl:col-start-1 xl:row-start-2' : '',
        )}>
          <div className="min-h-14 px-5 py-3 border-b border-white/10 bg-[#17171b] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--color-orbi-text)]">
              <FileJson className="w-4 h-4 text-[var(--color-orbi-accent)]" /> <span className="text-white">Live Bootstrap JSON</span>
            </div>
            <div className="flex items-center gap-2">
              {jsonError ? <span className="text-[10px] text-[var(--color-orbi-danger)] font-bold uppercase">Invalid JSON</span> : <span className="text-[10px] text-emerald-400 font-bold uppercase">Valid JSON</span>}
              <button
                onClick={() => {
                  setJsonTouched(false);
                  setJsonText(pretty(generatedPayload));
                  setJsonError(null);
                }}
                className="text-[10px] uppercase tracking-widest border border-white/15 rounded-lg px-2 py-1 text-zinc-300 hover:text-white hover:border-[var(--color-orbi-accent)]/50"
              >
                Sync From UI
              </button>
            </div>
          </div>
          <textarea
            spellCheck={false}
            value={jsonText}
            onChange={(event) => {
              setJsonTouched(true);
              setJsonText(event.target.value);
              try {
                JSON.parse(event.target.value);
                setJsonError(null);
              } catch (error: any) {
                setJsonError(error?.message || 'Invalid JSON');
              }
            }}
            className={clsx(
              'flex-1 bg-[#0b0b0e] text-zinc-100 font-mono text-xs leading-relaxed p-5 outline-none resize-y',
              wideEditor ? 'min-h-[320px]' : 'min-h-[560px] resize-none',
            )}
          />
          <div className="border-t border-white/10 p-4 bg-[#17171b]">
            <div className="flex items-start gap-2 text-xs text-zinc-300">
              <Code2 className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
              <span>{canBootstrap ? 'The backend receives this exact JSON with `mode` injected by the SDK as `preview` or `commit`. Secrets are not shown after backend save.' : 'Overview JSON is informational only. Choose FX, Providers, or Mapping & Routing before preview/commit.'}</span>
            </div>
            {jsonError ? <div className="mt-3 text-xs text-[var(--color-orbi-danger)] font-mono">{jsonError}</div> : null}
          </div>
        </div>

        <div className={clsx(
          'min-w-0 flex flex-col gap-6',
          wideEditor ? 'xl:col-start-2 xl:row-span-2 xl:row-start-1' : 'xl:col-span-2 2xl:col-span-1',
        )}>
          <div className={`${panelClass} p-6 relative overflow-hidden`}>
            <div className="absolute top-0 right-0 p-4 opacity-5">
              <Terminal className="w-32 h-32 text-[var(--color-orbi-accent)]" />
            </div>
            <h3 className="text-[var(--color-orbi-text)] text-lg tracking-tight font-semibold mb-3 relative z-10 flex items-center gap-2">
              <GitCommit className="w-5 h-5 text-[var(--color-orbi-accent)]" /> Backend Execution Plan
            </h3>
            <p className="text-sm text-[var(--color-orbi-text-muted)] mb-6 relative z-10 leading-relaxed">
              Preview validates and returns the normalized backend plan. Commit re-runs preview, then writes once after operator confirmation.
            </p>
            <div className="space-y-3 relative z-10">
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/70 p-4">
                <label className={labelClass} htmlFor="config-governance-reason">
                  Governance reason
                </label>
                <textarea
                  id="config-governance-reason"
                  value={commitReason}
                  onChange={(event) => setCommitReason(event.target.value)}
                  placeholder="Example: Enable NMB OBP sandbox payment discovery for live integration testing."
                  className="min-h-24 w-full rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)] focus:ring-2 focus:ring-[var(--color-orbi-accent)]/10"
                  disabled={!canBootstrap || isWorking}
                />
                <p className="mt-2 text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
                  Required for live commits. This reason is sent to Core as audit context and prevents risk controls from treating the change as an unexplained configuration mutation.
                </p>
              </div>
              <button
                onClick={handlePreview}
                disabled={!canBootstrap || isWorking || Boolean(jsonError)}
                className="w-full py-3.5 bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-text)] text-sm font-semibold tracking-wide uppercase rounded-xl border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/40 transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Play className="w-4 h-4" /> Preview With Backend
              </button>
              <button
                onClick={handleCommit}
                disabled={!canBootstrap || isWorking || Boolean(jsonError)}
                className="w-full py-3.5 bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-light)] text-black text-sm font-bold tracking-wide uppercase rounded-xl transition-all shadow-[0_12px_30px_rgba(176,139,34,0.22)] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {!canBootstrap ? <><Lock className="w-4 h-4" /> Select Bootstrap Tab</> : isWorking ? <><Zap className="w-4 h-4 animate-pulse" /> Synchronizing</> : <><Save className="w-4 h-4" /> Commit Live Config</>}
              </button>
            </div>
          </div>

          <div className="bg-[#111114] border border-black/20 rounded-3xl flex-1 flex flex-col shadow-lg overflow-hidden relative min-h-[420px]">
            <div className="min-h-12 bg-[#17171b] border-b border-white/10 flex items-center px-4 justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">Backend Result</span>
              <div className={clsx('w-2 h-2 rounded-full', result === 'success' ? 'bg-emerald-400' : result === 'error' ? 'bg-red-400' : result === 'preview' ? 'bg-cyan-400' : 'bg-zinc-700')} />
            </div>
            <div className="flex-1 p-5 font-mono text-xs overflow-auto">
              {!result ? (
                <div className="text-emerald-300 animate-pulse flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> &gt; awaiting preview or commit...
                </div>
              ) : null}
              {result === 'preview' ? (
                <div className="space-y-3">
                  <div className="text-[var(--color-orbi-accent)] font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Preview accepted by backend
                  </div>
                  <pre className="text-zinc-100 whitespace-pre-wrap break-words bg-black/30 border border-white/10 rounded-xl p-3">{pretty(backendResult)}</pre>
                </div>
              ) : null}
              {result === 'success' ? (
                <div className="space-y-3">
                  <div className="text-emerald-400 font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Configuration committed and enforced
                  </div>
                  <pre className="text-zinc-100 whitespace-pre-wrap break-words bg-black/30 border border-white/10 rounded-xl p-3">{pretty(backendResult)}</pre>
                </div>
              ) : null}
              {result === 'error' ? (
                <div className="space-y-3">
                  <div className="text-[var(--color-orbi-danger)] font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" /> Backend rejected configuration
                  </div>
                  <div className="text-red-100 bg-red-500/10 border border-red-500/20 rounded-xl p-3">{errorMessage}</div>
                  {backendResult ? <pre className="text-zinc-100 whitespace-pre-wrap break-words bg-black/30 border border-white/10 rounded-xl p-3">{pretty(backendResult)}</pre> : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

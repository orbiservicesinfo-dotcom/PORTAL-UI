import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Braces,
  CheckCircle2,
  ClipboardList,
  Eye,
  Loader2,
  Mail,
  Megaphone,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toArray } from '../lib/normalizers';

type CustomerChannel = 'sms' | 'email' | 'whatsapp' | 'push';
type TemplateLanguage = 'en' | 'sw';
type MessageType = 'transactional' | 'promotional';
type AudienceMode = 'single' | 'filtered';

type TemplateItem = {
  name?: string;
  templateName?: string;
  channel?: CustomerChannel;
  language?: TemplateLanguage;
  messageType?: MessageType;
  subject?: string;
  body?: string;
  fromEmail?: string;
  variables?: string[];
};

type CustomerComposerState = {
  audienceMode: AudienceMode;
  userIds: string;
  search: string;
  country: string;
  registryType: string;
  kycStatus: string;
  accountStatus: string;
  appOrigin: string;
  hasPhone: boolean;
  hasEmail: boolean;
  maxRecipients: number;
  templateName: string;
  channel: CustomerChannel;
  language: TemplateLanguage;
  messageType: MessageType;
  category: 'security' | 'update' | 'promo' | 'info';
  variablesJson: string;
  reason: string;
};

type VariableDraft = Record<string, string>;

const roleTemplateHints: Record<string, string[]> = {
  CUSTOMER_CARE: ['Issue_Resolved', 'Transactional_Message', 'Service_Access_Approved', 'Merchant_Customer_Payment_Update', 'Agent_Customer_Cash_Update'],
  MARKETING: ['Promo_Message', 'Welcome_Message'],
  RISK_OFFICER: ['Security_Alert_Message', 'New_Device_Alert', 'Transactional_Message'],
  FRAUD: ['Security_Alert_Message', 'New_Device_Alert'],
  HUMAN_RESOURCE: ['Salary_Received', 'Transactional_Message'],
  ACCOUNTANT: ['Salary_Received', 'Treasury_Withdrawal_Request', 'Transactional_Message'],
  ADMIN: ['Transactional_Message', 'Security_Alert_Message', 'Welcome_Message'],
  SUPER_ADMIN: ['Transactional_Message', 'Security_Alert_Message', 'Promo_Message'],
  IT: ['Security_Alert_Message', 'New_Device_Alert', 'Transactional_Message'],
};

const defaultCustomerComposer: CustomerComposerState = {
  audienceMode: 'single',
  userIds: '',
  search: '',
  country: 'TZ',
  registryType: '',
  kycStatus: '',
  accountStatus: 'ACTIVE',
  appOrigin: '',
  hasPhone: true,
  hasEmail: false,
  maxRecipients: 1,
  templateName: '',
  channel: 'sms',
  language: 'en',
  messageType: 'transactional',
  category: 'info',
  variablesJson: JSON.stringify({ refId: 'CASE-2101', body: 'Your ORBI support request has been updated.' }, null, 2),
  reason: '',
};

const unwrapData = (payload: any) => payload?.data ?? payload?.result ?? payload;
const templateNameOf = (template: TemplateItem) => String(template.name || template.templateName || '');

const unique = <T,>(items: T[]) => Array.from(new Set(items));

const extractVariablesFromText = (input?: string) =>
  Array.from(String(input || '').matchAll(/\{\{(.*?)\}\}/g))
    .map((match) => String(match[1] || '').trim())
    .filter(Boolean);

const templateVariablesOf = (template?: TemplateItem | null) =>
  unique([
    ...(Array.isArray(template?.variables) ? template!.variables.map(String) : []),
    ...extractVariablesFromText(template?.subject),
    ...extractVariablesFromText(template?.body),
  ]).sort((a, b) => a.localeCompare(b));

const sampleValueFor = (key: string) => {
  const normalized = key.toLowerCase();
  if (normalized.includes('amount')) return '125000';
  if (normalized.includes('currency')) return 'TZS';
  if (normalized.includes('name')) return 'Amina';
  if (normalized.includes('phone')) return '+255700000000';
  if (normalized.includes('email')) return 'customer@example.com';
  if (normalized.includes('date')) return new Date().toISOString().slice(0, 10);
  if (normalized.includes('time')) return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (normalized.includes('ref') || normalized.includes('case') || normalized.includes('ticket')) return 'CASE-2101';
  if (normalized.includes('transaction') || normalized === 'txid') return 'TX-REVIEW-8842';
  if (normalized.includes('device')) return 'Trusted Android device';
  if (normalized.includes('reason')) return 'Support case resolved';
  if (normalized.includes('body') || normalized.includes('message')) return 'Your ORBI support request has been updated.';
  if (normalized.includes('link') || normalized.includes('url')) return 'https://portal.orbifinancial.com';
  if (normalized.includes('otp') || normalized.includes('code')) return '123456';
  return `sample_${key.replace(/[^a-zA-Z0-9_]/g, '_')}`;
};

const setNestedValue = (target: Record<string, any>, path: string, value: string) => {
  const parts = path.split('.').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return;
  let cursor = target;
  for (const part of parts.slice(0, -1)) {
    cursor[part] = cursor[part] && typeof cursor[part] === 'object' && !Array.isArray(cursor[part])
      ? cursor[part]
      : {};
    cursor = cursor[part];
  }
  cursor[parts[parts.length - 1]] = value;
};

const variableDraftToObject = (draft: VariableDraft) => {
  const output: Record<string, any> = {};
  for (const [key, value] of Object.entries(draft)) {
    setNestedValue(output, key, value);
  }
  return output;
};

const objectToVariableDraft = (value: Record<string, any>, keys: string[]) => {
  const resolve = (path: string) => path.split('.').reduce<any>((acc, part) => {
    if (acc == null || typeof acc !== 'object') return undefined;
    return acc[part];
  }, value);

  return keys.reduce<VariableDraft>((draft, key) => {
    const current = resolve(key);
    draft[key] = current == null || typeof current === 'object' ? '' : String(current);
    return draft;
  }, {});
};

const parseJsonObject = (value: string) => {
  const parsed = JSON.parse(value || '{}');
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('Variables must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
};

export function MessagingCenterView() {
  const { session, hasPermission, hasRole } = useAuth();
  const canCustomerMessage = hasRole(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'MARKETING', 'IT']) || hasPermission('user.update');
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [composer, setComposer] = useState<CustomerComposerState>(defaultCustomerComposer);
  const [templatePreview, setTemplatePreview] = useState<any | null>(null);
  const [audiencePreview, setAudiencePreview] = useState<any | null>(null);
  const [sendResult, setSendResult] = useState<any | null>(null);
  const [variableDraft, setVariableDraft] = useState<VariableDraft>({});
  const [showAdvancedJson, setShowAdvancedJson] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isPreviewingTemplate, setIsPreviewingTemplate] = useState(false);
  const [isPreviewingAudience, setIsPreviewingAudience] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogHost, setCatalogHost] = useState(api.getActiveHostLabel());

  const refresh = async () => {
    if (!canCustomerMessage) return;
    setIsLoading(true);
    try {
      const response = await api.admin.messaging.templates({ limit: 200 });
      setTemplates(toArray(response) as TemplateItem[]);
      setCatalogHost(api.getActiveHostLabel());
      setError(null);
    } catch (err: any) {
      setTemplates([]);
      setError(err?.message || 'Unable to load backend templates.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [canCustomerMessage]);

  const templateOptions = useMemo(() => {
    const roleHints = roleTemplateHints[session?.role || ''] || [];
    return templates
      .filter((template) => {
        const name = templateNameOf(template);
        return name &&
          (!template.channel || template.channel === composer.channel) &&
          (!template.language || template.language === composer.language) &&
          (!template.messageType || template.messageType === composer.messageType);
      })
      .sort((a, b) => {
        const ai = roleHints.includes(templateNameOf(a)) ? 0 : 1;
        const bi = roleHints.includes(templateNameOf(b)) ? 0 : 1;
        return ai - bi || templateNameOf(a).localeCompare(templateNameOf(b));
      });
  }, [templates, composer.channel, composer.language, composer.messageType, session?.role]);

  const selectedTemplate = useMemo(() => {
    return templates.find((template) =>
      templateNameOf(template) === composer.templateName &&
      (!template.channel || template.channel === composer.channel) &&
      (!template.language || template.language === composer.language)
    ) || templateOptions[0] || null;
  }, [templates, templateOptions, composer.templateName, composer.channel, composer.language]);

  useEffect(() => {
    const next = templateOptions[0];
    if (next && !templateOptions.some((template) => templateNameOf(template) === composer.templateName)) {
      setComposer((current) => ({ ...current, templateName: templateNameOf(next) }));
    }
  }, [templateOptions, composer.templateName]);

  const requiredVariables = useMemo(() => templateVariablesOf(selectedTemplate), [selectedTemplate]);

  useEffect(() => {
    if (!selectedTemplate) return;
    let parsed: Record<string, any> = {};
    try {
      parsed = parseJsonObject(composer.variablesJson);
    } catch {
      parsed = {};
    }

    const nextDraft = requiredVariables.reduce<VariableDraft>((draft, key) => {
      const existing = objectToVariableDraft(parsed, [key])[key];
      draft[key] = existing || variableDraft[key] || sampleValueFor(key);
      return draft;
    }, {});

    setVariableDraft(nextDraft);
    setComposer((current) => ({
      ...current,
      variablesJson: JSON.stringify(variableDraftToObject(nextDraft), null, 2),
    }));
  }, [templateNameOf(selectedTemplate || {}), selectedTemplate?.channel, selectedTemplate?.language, selectedTemplate?.messageType]);

  const updateVariable = (key: string, value: string) => {
    setVariableDraft((current) => {
      const next = { ...current, [key]: value };
      setComposer((composerState) => ({
        ...composerState,
        variablesJson: JSON.stringify(variableDraftToObject(next), null, 2),
      }));
      return next;
    });
  };

  const syncJsonToVariables = () => {
    try {
      const parsed = parseJsonObject(composer.variablesJson);
      setVariableDraft(objectToVariableDraft(parsed, requiredVariables));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Variables JSON is invalid.');
    }
  };

  const buildVariablesPayload = () => {
    const payload = showAdvancedJson
      ? parseJsonObject(composer.variablesJson)
      : variableDraftToObject(variableDraft);
    const missing = requiredVariables.filter((key) => {
      const draftValue = objectToVariableDraft(payload, [key])[key];
      return !String(draftValue || '').trim();
    });
    if (missing.length > 0) {
      throw new Error(`Fill required template variable(s): ${missing.join(', ')}`);
    }
    return payload;
  };

  const buildAudiencePayload = () => {
    if (composer.audienceMode === 'single') {
      const userIds = composer.userIds.split(/[,\s]+/).map((id) => id.trim()).filter(Boolean);
      if (!userIds.length) throw new Error('Enter at least one customer user ID.');
      return { userIds, maxRecipients: Math.min(Math.max(composer.maxRecipients || userIds.length, 1), 500) };
    }

    return {
      filters: {
        ...(composer.search ? { search: composer.search } : {}),
        ...(composer.country ? { country: composer.country } : {}),
        ...(composer.registryType ? { registryType: composer.registryType } : {}),
        ...(composer.kycStatus ? { kycStatus: composer.kycStatus } : {}),
        ...(composer.accountStatus ? { accountStatus: composer.accountStatus } : {}),
        ...(composer.appOrigin ? { appOrigin: composer.appOrigin } : {}),
        ...(composer.hasPhone ? { hasPhone: true } : {}),
        ...(composer.hasEmail ? { hasEmail: true } : {}),
        limit: Math.min(Math.max(composer.maxRecipients || 1, 1), 500),
      },
      maxRecipients: Math.min(Math.max(composer.maxRecipients || 1, 1), 500),
    };
  };

  const previewGatewayMessage = async () => {
    const templateName = composer.templateName || templateNameOf(selectedTemplate || {});
    if (!templateName) return setError('No backend template is selected.');
    setIsPreviewingTemplate(true);
    setError(null);
    try {
      const response = await api.admin.messaging.previewTemplate({
        templateName,
        variables: buildVariablesPayload(),
        channel: composer.channel,
        language: composer.language,
        messageType: composer.messageType,
      });
      setTemplatePreview(unwrapData(response));
    } catch (err: any) {
      setError(err?.message || 'Unable to preview customer message.');
    } finally {
      setIsPreviewingTemplate(false);
    }
  };

  const previewAudience = async () => {
    setIsPreviewingAudience(true);
    setError(null);
    try {
      const audience = buildAudiencePayload();
      if ('filters' in audience) {
        const response = await api.admin.messaging.previewAudience(audience.filters);
        setAudiencePreview(unwrapData(response));
      } else {
        setAudiencePreview({ count: audience.userIds.length, sample: audience.userIds.map((id) => ({ id })) });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to preview audience.');
    } finally {
      setIsPreviewingAudience(false);
    }
  };

  const sendGatewayMessage = async () => {
    const templateName = composer.templateName || templateNameOf(selectedTemplate || {});
    if (!templateName) return setError('No backend template is selected.');
    if (!composer.reason.trim()) return setError('Enter the business reason before sending. This is required for audit.');
    if (!window.confirm(`Send ${templateName} as ${composer.channel.toUpperCase()}? This action is audited.`)) return;

    setIsSending(true);
    setError(null);
    try {
      const audience = buildAudiencePayload();
      const response = await api.admin.messaging.sendTemplate({
        templateName,
        variables: {
          ...parseJsonObject(composer.variablesJson),
          ...buildVariablesPayload(),
          staffSender: session?.user.email,
          staffRole: session?.role,
          staffReason: composer.reason,
        },
        ...audience,
        channel: composer.channel,
        language: composer.language,
        messageType: composer.messageType,
        category: composer.category,
        maxRecipients: audience.maxRecipients,
      });
      setSendResult(unwrapData(response));
    } catch (err: any) {
      setError(err?.message || 'Unable to send customer message.');
    } finally {
      setIsSending(false);
    }
  };

  const renderedPreview = unwrapData(templatePreview)?.rendered || unwrapData(templatePreview);
  const audienceCount = Number(audiencePreview?.count || sendResult?.audienceCount || sendResult?.delivered || 0);

  if (!canCustomerMessage) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <AlertCircle className="w-14 h-14 text-[var(--color-orbi-danger)] mb-4" />
        <h2 className="text-xl font-display font-semibold text-[var(--color-orbi-text)]">Customer Messaging Clearance Required</h2>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2 max-w-lg">Direct customer messaging requires Admin, IT, Customer Care, Marketing, or explicit user update permission.</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6">
      <div className="relative overflow-hidden rounded-[2rem] border border-[var(--color-orbi-border)] bg-[radial-gradient(circle_at_top_left,rgba(176,139,34,0.18),transparent_32%),linear-gradient(135deg,#ffffff,#f4f5f7)] p-6">
        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-[var(--color-orbi-accent)] font-bold mb-3">
              <Sparkles className="w-4 h-4" /> ORBI Talk Gateway - approved customer communications
            </div>
            <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)]">Customer Communications</h1>
            <p className="text-sm text-[var(--color-orbi-text-muted)] mt-2 max-w-3xl">
              Send direct user-facing messages through real backend templates only. Staff chat has moved to the floating message button so this page stays focused on audited outbound customer communication.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 min-w-[320px]">
            {[
              ['Templates', templates.length, Wand2],
              ['Audience', audienceCount || 'check', Users],
              ['Core Host', catalogHost === 'fallback' ? 'SECONDARY' : catalogHost.toUpperCase(), Megaphone],
            ].map(([label, value, Icon]: any) => (
              <div key={label} className="rounded-2xl bg-white/70 border border-[var(--color-orbi-border)] p-4 shadow-sm">
                <Icon className="w-4 h-4 text-[var(--color-orbi-accent)] mb-3" />
                <div className="text-xl font-mono text-[var(--color-orbi-text)] truncate">{value}</div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 p-4 text-sm text-[var(--color-orbi-warning)]">{error}</div> : null}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_430px] gap-6">
        <section className="rounded-3xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--color-orbi-accent-glow)] flex items-center justify-center text-[var(--color-orbi-accent)]">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-semibold text-[var(--color-orbi-text)]">Gateway Message Composer</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)]">Select a real template, preview it, preview audience, enter reason, then send.</p>
              </div>
            </div>
            <button onClick={refresh} className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest">
              <RefreshCw className={isLoading ? 'w-4 h-4 animate-spin' : 'w-4 h-4'} /> Reload
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
            <select value={composer.channel} onChange={(event) => setComposer({ ...composer, channel: event.target.value as CustomerChannel })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm">
              <option value="sms">SMS</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="push">In-app push</option>
            </select>
            <select value={composer.language} onChange={(event) => setComposer({ ...composer, language: event.target.value as TemplateLanguage })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm">
              <option value="en">English</option>
              <option value="sw">Swahili</option>
            </select>
            <select value={composer.messageType} onChange={(event) => setComposer({ ...composer, messageType: event.target.value as MessageType })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm">
              <option value="transactional">Transactional</option>
              <option value="promotional">Promotional</option>
            </select>
            <select value={composer.category} onChange={(event) => setComposer({ ...composer, category: event.target.value as CustomerComposerState['category'] })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm">
              <option value="info">Info</option>
              <option value="update">Update</option>
              <option value="security">Security</option>
              <option value="promo">Promo</option>
            </select>
            <input type="number" min={1} max={500} value={composer.maxRecipients} onChange={(event) => setComposer({ ...composer, maxRecipients: Number(event.target.value) || 1 })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_180px] gap-3">
            <select value={composer.templateName} onChange={(event) => setComposer({ ...composer, templateName: event.target.value })} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm">
              {templateOptions.length === 0 ? <option value="">No backend templates loaded</option> : templateOptions.map((template) => {
                const name = templateNameOf(template);
                return <option key={`${name}-${template.channel}-${template.language}`} value={name}>{name}</option>;
              })}
            </select>
            <button disabled={isPreviewingTemplate || !selectedTemplate} onClick={previewGatewayMessage} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest disabled:opacity-50">
              {isPreviewingTemplate ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Preview
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="text-xs uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)]">Audience</div>
                <select value={composer.audienceMode} onChange={(event) => setComposer({ ...composer, audienceMode: event.target.value as AudienceMode, maxRecipients: event.target.value === 'single' ? 1 : 50 })} className="rounded-lg border border-[var(--color-orbi-border)] bg-white px-2 py-1 text-xs">
                  <option value="single">Direct user</option>
                  <option value="filtered">Filtered audience</option>
                </select>
              </div>
              {composer.audienceMode === 'single' ? (
                <textarea value={composer.userIds} onChange={(event) => setComposer({ ...composer, userIds: event.target.value })} placeholder="Paste customer user_id. Multiple IDs may be comma-separated for controlled sends." className="w-full min-h-28 rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <input value={composer.search} onChange={(event) => setComposer({ ...composer, search: event.target.value })} placeholder="Search name, email, phone" className="col-span-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                  <input value={composer.country} onChange={(event) => setComposer({ ...composer, country: event.target.value.toUpperCase() })} placeholder="Country e.g. TZ" className="rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                  <input value={composer.registryType} onChange={(event) => setComposer({ ...composer, registryType: event.target.value })} placeholder="Registry type" className="rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                  <input value={composer.kycStatus} onChange={(event) => setComposer({ ...composer, kycStatus: event.target.value })} placeholder="KYC status" className="rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                  <input value={composer.accountStatus} onChange={(event) => setComposer({ ...composer, accountStatus: event.target.value })} placeholder="Account status" className="rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                  <label className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]"><input type="checkbox" checked={composer.hasPhone} onChange={(event) => setComposer({ ...composer, hasPhone: event.target.checked })} /> Has phone</label>
                  <label className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-muted)]"><input type="checkbox" checked={composer.hasEmail} onChange={(event) => setComposer({ ...composer, hasEmail: event.target.checked })} /> Has email</label>
                </div>
              )}
              <button disabled={isPreviewingAudience} onClick={previewAudience} className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest disabled:opacity-50">
                {isPreviewingAudience ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />} Preview Audience
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[linear-gradient(180deg,#fff,#f6f3ea)] p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <div className="text-xs uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)]">Variable Resolver</div>
                  <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">Fields are extracted from the selected Talk template.</p>
                </div>
                <button type="button" onClick={() => setShowAdvancedJson((value) => !value)} className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-widest">
                  <Braces className="w-3.5 h-3.5" /> {showAdvancedJson ? 'Fields' : 'JSON'}
                </button>
              </div>

              {!showAdvancedJson ? (
                <div className="space-y-3">
                  {requiredVariables.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[var(--color-orbi-border)] bg-white/70 p-4 text-sm text-[var(--color-orbi-text-muted)]">
                      This template has no <code className="font-mono">{'{{variables}}'}</code>. You can still send it after audience and reason checks.
                    </div>
                  ) : requiredVariables.map((key) => (
                    <label key={key} className="block">
                      <span className="flex items-center justify-between gap-3 text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-1.5">
                        <span>{key}</span>
                        <span className="font-mono normal-case tracking-normal text-[var(--color-orbi-accent)]">{`{{${key}}}`}</span>
                      </span>
                      <input value={variableDraft[key] || ''} onChange={(event) => updateVariable(key, event.target.value)} className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-sm" />
                    </label>
                  ))}
                  <div className="rounded-xl bg-white/75 border border-[var(--color-orbi-border)] p-3 text-[11px] leading-5 text-[var(--color-orbi-text-muted)] flex gap-2">
                    <ClipboardList className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
                    Variables are converted into the exact JSON payload ORBI Talk expects, including nested names like `user.full_name`.
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <textarea value={composer.variablesJson} onChange={(event) => setComposer({ ...composer, variablesJson: event.target.value })} className="w-full min-h-56 rounded-xl border border-[var(--color-orbi-border)] bg-white px-3 py-2 text-xs font-mono leading-6" />
                  <button type="button" onClick={syncJsonToVariables} className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest">
                    Sync JSON into fields
                  </button>
                </div>
              )}
            </div>
          </div>

          <input value={composer.reason} onChange={(event) => setComposer({ ...composer, reason: event.target.value })} placeholder="Business reason for audit, e.g. CASE-2101 resolved by Customer Care" className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm" />

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="text-xs text-[var(--color-orbi-text-muted)]">
              Sender comes from the selected backend template. Staff sender, role, and reason are attached to audit metadata.
            </div>
            <button disabled={isSending || !selectedTemplate} onClick={sendGatewayMessage} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-orbi-accent)] text-black px-6 py-3 text-xs font-bold uppercase tracking-widest disabled:opacity-50">
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send via Gateway
            </button>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-3xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
            <div className="flex items-center gap-3 mb-4">
              {composer.channel === 'email' ? <Mail className="w-5 h-5 text-[var(--color-orbi-accent)]" /> : <Smartphone className="w-5 h-5 text-[var(--color-orbi-accent)]" />}
              <div>
                <div className="text-sm font-semibold text-[var(--color-orbi-text)]">Rendered Preview</div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{composer.channel} - {composer.language} - {composer.messageType}</div>
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] p-4 min-h-56">
              <div className="text-xs font-mono text-[var(--color-orbi-accent)]">{renderedPreview?.subject || selectedTemplate?.subject || templateNameOf(selectedTemplate || {}) || 'No template selected'}</div>
              <p className="text-sm leading-7 text-[var(--color-orbi-text)] mt-3 whitespace-pre-wrap">
                {renderedPreview?.body || selectedTemplate?.body || 'Click Preview after choosing a backend template and variables.'}
              </p>
              {selectedTemplate?.fromEmail ? <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-4">From: {selectedTemplate.fromEmail}</p> : null}
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-orbi-text)]">
              <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-success)]" /> Delivery Controls
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4">
              {[
                ['Audience', audienceCount || 'not checked'],
                ['Max send', composer.maxRecipients],
                ['Template', templateNameOf(selectedTemplate || {}) || 'none'],
                ['Role', session?.role || 'unknown'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-[var(--color-orbi-border)] p-3">
                  <div className="text-[9px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{label}</div>
                  <div className="text-xs font-mono text-[var(--color-orbi-text)] mt-2 truncate">{value}</div>
                </div>
              ))}
            </div>
            {sendResult ? (
              <div className="mt-4 rounded-2xl border border-[var(--color-orbi-success)]/30 bg-[var(--color-orbi-success)]/10 p-4 text-sm text-[var(--color-orbi-success)] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5" />
                <span>Sent to {sendResult.delivered ?? sendResult.audienceCount ?? 'selected'} recipient(s). Backend audit recorded this action.</span>
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

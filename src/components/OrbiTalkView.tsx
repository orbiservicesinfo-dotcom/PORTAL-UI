import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  Edit3,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  OrbiTalkAudienceFilter,
  OrbiTalkCategory,
  OrbiTalkChannel,
  OrbiTalkLanguage,
  OrbiTalkMessageType,
  OrbiTalkTemplate,
} from '../types';
import {
  estimateAudienceSize,
  orbiTalkActions,
  renderOrbiTalkTemplate,
  useOrbiTalkStore,
} from '../lib/orbiTalkStore';
import { OFFICIAL_ORBI_TALK_POLICY } from '../lib/orbiTalkOfficialCatalog';
import { useBranchStore } from '../lib/branchStore';
import { useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { filterAccessibleBranches, isSuperAdmin } from '../lib/rbac';
import { useActionModal } from './ui/ActionModal';
import {
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatDateTime,
  formatRelativeTime,
} from './ui/Primitives';
import { OrbiTalkPreviewCard } from './orbiTalk/OrbiTalkPreviewCard';

type OrbiTalkTab = 'composer' | 'campaigns' | 'templates' | 'system-sms' | 'logs' | 'policy';

const CHANNELS: { value: OrbiTalkChannel; label: string }[] = [
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'push', label: 'Push (FCM)' },
];

const LANGUAGES: { value: OrbiTalkLanguage; label: string }[] = [
  { value: 'en', label: 'English (en)' },
  { value: 'sw', label: 'Swahili (sw)' },
];

export function OrbiTalkView({ initialTab }: { initialTab?: string }) {
  const store = useOrbiTalkStore();
  const branchStore = useBranchStore();
  const bankingStore = useBankingStore();
  const { session, accessScope, canAccessBranch } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const accessibleBranches = useMemo(
    () => filterAccessibleBranches(branchStore.branches, accessScope),
    [branchStore.branches, accessScope]
  );

  const validTab = (t?: string): OrbiTalkTab =>
    t === 'campaigns' || t === 'templates' || t === 'system-sms' || t === 'logs' || t === 'policy'
      ? t
      : 'composer';

  const [tab, setTab] = useState<OrbiTalkTab>(() => validTab(initialTab));

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const actorRole = session?.role || 'CUSTOMER_CARE';
  const globalLocked = bankingStore.globalLock.active;
  const canSend =
    isSuperAdmin(actorRole) ||
    ['ADMIN', 'MARKETING', 'CUSTOMER_CARE', 'IT', 'RISK_OFFICER'].includes(actorRole);
  const canSystemSms =
    isSuperAdmin(actorRole) || ['ADMIN', 'IT', 'RISK_OFFICER'].includes(actorRole);
  const canManageCatalog = isSuperAdmin(actorRole) || ['ADMIN', 'IT'].includes(actorRole);

  // ── Composer State ────────────────────────────────────────────────────────
  const [compTitle, setCompTitle] = useState('');
  const [compChannel, setCompChannel] = useState<OrbiTalkChannel>('sms');
  const [compLanguage, setCompLanguage] = useState<OrbiTalkLanguage>('en');
  const [compTemplateName, setCompTemplateName] = useState<string>('Promo_Message');
  const [compMessageType, setCompMessageType] = useState<OrbiTalkMessageType>('promotional');
  const [compCategory, setCompCategory] = useState<OrbiTalkCategory>('promo');
  const [compVars, setCompVars] = useState<Record<string, string>>({
    body: 'Enjoy zero P2P transfer fees this weekend across all ORBI branches.',
    refId: `ORBI-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
  });
  const [compFilters, setCompFilters] = useState<OrbiTalkAudienceFilter>({
    country: '',
    region: '',
    branchId: '',
    registryType: '',
    kycStatus: '',
    accountStatus: 'active',
    hasPhone: true,
    hasEmail: false,
    newCustomersWithinDays: undefined,
    minTransactionCount: undefined,
    minTotalTransactionAmount: undefined,
    limit: 500,
  });
  const [explicitRaw, setExplicitRaw] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');

  // ── System SMS Bypass State ───────────────────────────────────────────────
  const [sysCategory, setSysCategory] = useState<OrbiTalkCategory>('info');
  const [sysCountry, setSysCountry] = useState('');
  const [sysBranchId, setSysBranchId] = useState('');
  const [sysExplicit, setSysExplicit] = useState('');
  const [sysBody, setSysBody] = useState('');
  const [sysAuditReason, setSysAuditReason] = useState('');

  // ── Filters for tables ────────────────────────────────────────────────────
  const [tplSearch, setTplSearch] = useState('');
  const [tplChannelFilter, setTplChannelFilter] = useState<'ALL' | OrbiTalkChannel>('ALL');
  const [tplLangFilter, setTplLangFilter] = useState<'ALL' | OrbiTalkLanguage>('ALL');
  const [tplTypeFilter, setTplTypeFilter] = useState<'ALL' | OrbiTalkMessageType>('ALL');
  const [tplOriginFilter, setTplOriginFilter] = useState<'ALL' | 'OFFICIAL_CORE' | 'STAFF_OUTREACH'>('ALL');
  const [cmpSearch, setCmpSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<'ALL' | 'DELIVERED' | 'SENT' | 'QUEUED' | 'SCHEDULED' | 'FAILED'>('ALL');
  const [logChannelFilter, setLogChannelFilter] = useState<'ALL' | OrbiTalkChannel>('ALL');
  const [policySearch, setPolicySearch] = useState('');

  // Available unique template names for composer matching channel/lang (fallback to all active)
  const activeTemplates = useMemo(
    () => store.templates.filter((t) => t.active),
    [store.templates],
  );

  const selectedTemplate = useMemo<OrbiTalkTemplate | undefined>(() => {
    const exact = activeTemplates.find(
      (t) => t.name === compTemplateName && t.channel === compChannel && t.language === compLanguage,
    );
    if (exact) return exact;
    const sameChannel = activeTemplates.find(
      (t) => t.name === compTemplateName && t.channel === compChannel,
    );
    if (sameChannel) return sameChannel;
    return activeTemplates.find((t) => t.name === compTemplateName) || activeTemplates[0];
  }, [activeTemplates, compTemplateName, compChannel, compLanguage]);

  const uniqueTemplateNames = useMemo(() => {
    const official = new Set<string>();
    const outreach = new Set<string>();
    activeTemplates.forEach((t) => {
      if (t.origin === 'OFFICIAL_CORE') official.add(t.name);
      else outreach.add(t.name);
    });
    return {
      official: Array.from(official).sort(),
      outreach: Array.from(outreach).sort(),
    };
  }, [activeTemplates]);

  const renderedPreview = useMemo(() => {
    if (!selectedTemplate) return { subject: '', body: '' };
    return renderOrbiTalkTemplate(selectedTemplate, compVars);
  }, [selectedTemplate, compVars]);

  const missingVars = useMemo(() => {
    if (!selectedTemplate) return [];
    return selectedTemplate.variables.filter((v) => !compVars[v]?.trim());
  }, [selectedTemplate, compVars]);

  const explicitRecipients = useMemo(
    () =>
      explicitRaw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [explicitRaw],
  );

  const audienceEstimate = useMemo(
    () => estimateAudienceSize(compFilters, explicitRecipients.length),
    [compFilters, explicitRecipients.length],
  );

  const uniqueCountries = useMemo(
    () => Array.from(new Set(accessibleBranches.map((b) => b.country))).sort(),
    [accessibleBranches],
  );

  const availableRegions = useMemo(() => {
    const list = compFilters.country
      ? accessibleBranches.filter((b) => b.country === compFilters.country)
      : accessibleBranches;
    return Array.from(new Set(list.map((b) => b.region))).sort();
  }, [accessibleBranches, compFilters.country]);

  // Metrics
  const scheduledCount = store.campaigns.filter((c) => c.status === 'SCHEDULED').length;
  const failedCount = store.dispatches.filter((d) => d.status === 'FAILED').length;
  const deliveredTotal = store.campaigns.reduce((s, c) => s + c.deliveredCount, 0);
  const officialCount = store.templates.filter((t) => t.origin === 'OFFICIAL_CORE').length;

  // Filtered views
  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return store.templates.filter((t) => {
      if (tplChannelFilter !== 'ALL' && t.channel !== tplChannelFilter) return false;
      if (tplLangFilter !== 'ALL' && t.language !== tplLangFilter) return false;
      if (tplTypeFilter !== 'ALL' && t.messageType !== tplTypeFilter) return false;
      if (tplOriginFilter !== 'ALL' && t.origin !== tplOriginFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.automatedEvent || '').toLowerCase().includes(q)
      );
    });
  }, [store.templates, tplSearch, tplChannelFilter, tplLangFilter, tplTypeFilter, tplOriginFilter]);

  const filteredCampaigns = useMemo(() => {
    const q = cmpSearch.trim().toLowerCase();
    return store.campaigns.filter((c) => {
      if (c.branchId && !canAccessBranch(c.branchId)) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.templateName.toLowerCase().includes(q) ||
        c.audienceSummary.toLowerCase().includes(q) ||
        c.createdBy.toLowerCase().includes(q)
      );
    });
  }, [store.campaigns, canAccessBranch, cmpSearch]);

  const filteredDispatches = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return store.dispatches.filter((d) => {
      if (d.branchId && !canAccessBranch(d.branchId)) return false;
      if (logStatusFilter !== 'ALL' && d.status !== logStatusFilter) return false;
      if (logChannelFilter !== 'ALL' && d.channel !== logChannelFilter) return false;
      if (!q) return true;
      return (
        d.refId.toLowerCase().includes(q) ||
        d.recipientName.toLowerCase().includes(q) ||
        d.recipientContact.toLowerCase().includes(q) ||
        d.templateName.toLowerCase().includes(q) ||
        d.branchName.toLowerCase().includes(q) ||
        d.renderedBody.toLowerCase().includes(q)
      );
    });
  }, [store.dispatches, canAccessBranch, logSearch, logStatusFilter, logChannelFilter]);

  const filteredPolicy = useMemo(() => {
    const q = policySearch.trim().toLowerCase();
    return OFFICIAL_ORBI_TALK_POLICY.filter((p) => {
      if (!q) return true;
      return (
        p.templateName.toLowerCase().includes(q) ||
        p.event.toLowerCase().includes(q) ||
        p.audience.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [policySearch]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleSelectTemplateName = (name: string) => {
    setCompTemplateName(name);
    const match = activeTemplates.find((t) => t.name === name);
    if (match) {
      setCompMessageType(match.messageType);
      setCompCategory(match.messageType === 'promotional' ? 'promo' : name === 'Security_Alert_Message' || name === 'New_Device_Alert' ? 'security' : 'update');
    }
  };

  const handleDispatchBroadcast = async () => {
    if (!canSend || !selectedTemplate) return;
    if (globalLocked) {
      toast('Blocked by Emergency Lock', 'error', 'Unlock Global Emergency Lock before dispatching broadcasts.');
      return;
    }
    const isSched = Boolean(scheduledFor);
    const { confirmed } = await confirm({
      title: isSched ? 'Schedule Orbi Talk Broadcast' : 'Send Orbi Talk Broadcast',
      description: `Dispatch template "${selectedTemplate.name}" via ${compChannel.toUpperCase()} (${compLanguage.toUpperCase()}) to ~${audienceEstimate.count.toLocaleString()} recipients (${audienceEstimate.summary}).`,
      confirmLabel: isSched ? 'Schedule Campaign' : 'Confirm & Send',
      tone: compMessageType === 'promotional' ? 'primary' : 'danger',
    });
    if (!confirmed) return;

    const targetBranch = compFilters.branchId
      ? branchStore.branches.find((b) => b.id === compFilters.branchId)
      : undefined;

    const created = orbiTalkActions.sendTemplateBroadcast({
      title: compTitle || `${selectedTemplate.name} — ${compChannel.toUpperCase()}`,
      templateName: selectedTemplate.name,
      channel: compChannel,
      language: compLanguage,
      messageType: compMessageType,
      category: compCategory,
      variables: compVars,
      renderedSubject: renderedPreview.subject,
      renderedBody: renderedPreview.body,
      audienceFilters: explicitRecipients.length > 0 ? undefined : compFilters,
      explicitRecipients: explicitRecipients.length > 0 ? explicitRecipients : undefined,
      branchId: targetBranch?.id,
      branchName: targetBranch?.name,
      country: compFilters.country || targetBranch?.country,
      region: compFilters.region || targetBranch?.region,
      scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : undefined,
      actorName: actor,
      actorRole,
    });
    setCompTitle('');
    setScheduledFor('');
    toast(
      isSched ? 'Campaign scheduled' : 'Broadcast dispatched',
      'success',
      `${created.id} queued via ${created.channel.toUpperCase()} (${created.estimatedRecipients.toLocaleString()} recipients).`,
    );
    setTab('campaigns');
  };

  const handleSendSystemSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSystemSms) return;
    if (globalLocked) {
      toast('Blocked by Emergency Lock', 'error', 'System SMS bypass is halted while Global Emergency Lock is active.');
      return;
    }
    if (!sysBody.trim() || sysAuditReason.trim().length < 8) {
      toast('Missing required fields', 'warning', 'Enter SMS body and an audit reason (min 8 chars).');
      return;
    }
    const { confirmed } = await confirm({
      title: 'Confirm System SMS Template Bypass',
      description: 'This is the only intentional bypass of ORBI Talk templates. Your reason and message will be written to the immutable audit trail.',
      confirmLabel: 'Send Urgent SMS',
      tone: 'danger',
    });
    if (!confirmed) return;

    const branch = sysBranchId
      ? accessibleBranches.find((b) => b.id === sysBranchId)
      : !accessScope.canSwitchAllBranches
      ? accessibleBranches[0]
      : undefined;
    const explicit = sysExplicit.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    const created = orbiTalkActions.sendUrgentSystemSms({
      body: sysBody.trim(),
      category: sysCategory,
      auditReason: sysAuditReason.trim(),
      country: sysCountry || branch?.country,
      branchId: branch?.id,
      branchName: branch?.name,
      region: branch?.region,
      explicitRecipients: explicit.length > 0 ? explicit : undefined,
      actorName: actor,
    });
    setSysBody('');
    setSysAuditReason('');
    setSysExplicit('');
    toast('System SMS dispatched', 'success', `${created.length} audited bypass message${created.length === 1 ? '' : 's'} logged.`);
    setTab('logs');
  };

  const handleCreateCustomTemplate = async () => {
    const values = await openForm({
      title: 'New Staff Outreach Template',
      description: 'Creates a non-automated outreach template. Automated Core events stay on official Orbi Talk Gateway templates.',
      confirmLabel: 'Create Template',
      fields: [
        { name: 'name', label: 'Template Name (stored as "name")', type: 'text', required: true, placeholder: 'Weekend_Cashback_Promo' },
        {
          name: 'channel',
          label: 'Channel',
          type: 'select',
          required: true,
          defaultValue: 'sms',
          options: CHANNELS.map((c) => ({ value: c.value, label: c.label })),
        },
        {
          name: 'language',
          label: 'Language',
          type: 'select',
          required: true,
          defaultValue: 'en',
          options: LANGUAGES.map((l) => ({ value: l.value, label: l.label })),
        },
        {
          name: 'messageType',
          label: 'Message Type',
          type: 'select',
          required: true,
          defaultValue: 'promotional',
          options: [
            { value: 'promotional', label: 'Promotional' },
            { value: 'transactional', label: 'Transactional' },
          ],
        },
        { name: 'subject', label: 'Subject (Email / Push)', type: 'text', placeholder: 'Optional headline' },
        { name: 'body', label: 'Body (use {{variable}} placeholders)', type: 'textarea', required: true, placeholder: 'Habari {{name}}, {{body}}' },
      ],
    });
    if (!values) return;
    const tpl = orbiTalkActions.createCustomTemplate({
      name: String(values.name),
      channel: values.channel as OrbiTalkChannel,
      language: values.language as OrbiTalkLanguage,
      messageType: values.messageType as OrbiTalkMessageType,
      subject: String(values.subject || ''),
      body: String(values.body),
      updatedBy: actor,
    });
    toast('Template created', 'success', `${tpl.name} (${tpl.channel}/${tpl.language}) added as Staff Outreach.`);
  };

  const handleEditCustomTemplate = async (tpl: OrbiTalkTemplate) => {
    const values = await openForm({
      title: `Edit ${tpl.name}`,
      description: `${tpl.channel.toUpperCase()} · ${tpl.language.toUpperCase()} · Staff Outreach Template`,
      confirmLabel: 'Save Changes',
      fields: [
        {
          name: 'messageType',
          label: 'Message Type',
          type: 'select',
          required: true,
          defaultValue: tpl.messageType,
          options: [
            { value: 'promotional', label: 'Promotional' },
            { value: 'transactional', label: 'Transactional' },
          ],
        },
        { name: 'subject', label: 'Subject', type: 'text', defaultValue: tpl.subject },
        { name: 'body', label: 'Body', type: 'textarea', required: true, defaultValue: tpl.body },
      ],
    });
    if (!values) return;
    orbiTalkActions.updateCustomTemplate(tpl.id, {
      subject: String(values.subject || ''),
      body: String(values.body),
      messageType: values.messageType as OrbiTalkMessageType,
      updatedBy: actor,
    });
    toast('Template updated', 'success', `${tpl.name} saved.`);
  };

  const handleImportJson = async () => {
    const values = await openForm({
      title: 'Import Orbi Talk Templates JSON',
      description: 'Paste a JSON array matching Core gateway storage format. Every object MUST use "name" (not "templateName"), "channel", "language", "messageType", and "body".',
      confirmLabel: 'Validate & Import',
      fields: [
        {
          name: 'json',
          label: 'Template Catalog JSON Array',
          type: 'textarea',
          required: true,
          placeholder: '[{"name":"Holiday_Offer","channel":"sms","language":"en","messageType":"promotional","subject":"","body":"ORBI: {{body}}"}]',
        },
      ],
    });
    if (!values) return;
    const res = orbiTalkActions.importTemplatesJson(String(values.json), actor);
    if (res.error) {
      toast('Import failed', 'error', res.error);
      return;
    }
    toast(
      'Catalog updated',
      'success',
      `Imported ${res.imported} template${res.imported === 1 ? '' : 's'}${res.skipped ? ` (${res.skipped} skipped — missing "name" or "body")` : ''}.`,
    );
  };

  const handleExportTemplatesJson = () => {
    const payload = store.templates.map(({ name, language, subject, body, channel, messageType, fromEmail, replyTo }) => ({
      name,
      language,
      subject,
      body,
      channel,
      messageType,
      ...(fromEmail ? { fromEmail } : {}),
      ...(replyTo ? { replyTo } : {}),
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orbi_talk_gateway_templates.json';
    a.click();
    URL.revokeObjectURL(url);
    toast('Exported JSON catalog', 'success', `${payload.length} templates using Core "name" schema.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orbi Talk"
        subtitle="Platform-to-customer messaging hub powered by ORBI Talk Gateway. Manage official templates, promotional broadcasts, scheduled outreach, audited system SMS bypass, and delivery logs."
        actions={
          <>
            <ExportButton
              onClick={handleExportTemplatesJson}
              label="Export JSON"
            />
            {canSend && (
              <button
                type="button"
                onClick={() => {
                  setTab('composer');
                  setCompTemplateName('Promo_Message');
                  setCompMessageType('promotional');
                  setCompCategory('promo');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-orbi-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                New Broadcast
              </button>
            )}
          </>
        }
      />

      {globalLocked && (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--color-orbi-danger)]/40 bg-[var(--color-orbi-danger)]/8 px-4 py-3 text-xs text-[var(--color-orbi-danger)]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Global Emergency Lock Active</p>
            <p className="mt-0.5 text-[var(--color-orbi-text-secondary)]">
              Outbound promotional broadcasts and System SMS bypass dispatches are halted until an authorized Super Admin unlocks the platform.
            </p>
          </div>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Gateway Templates"
          value={store.templates.length}
          meta={`${officialCount} official Core · ${store.templates.length - officialCount} outreach`}
          onClick={() => setTab('templates')}
        />
        <MetricTile
          label="Campaign Deliveries"
          value={deliveredTotal.toLocaleString()}
          meta={`${store.campaigns.filter((c) => c.status === 'SENT').length} sent · ${scheduledCount} scheduled`}
          tone="success"
          onClick={() => setTab('campaigns')}
        />
        <MetricTile
          label="Scheduled Queue"
          value={scheduledCount}
          meta="Ready for timed dispatch"
          tone={scheduledCount > 0 ? 'warning' : 'default'}
          onClick={() => setTab('campaigns')}
        />
        <MetricTile
          label="Failed Dispatches"
          value={failedCount}
          meta={`Last sync ${formatRelativeTime(store.lastGatewaySyncAt)}`}
          tone={failedCount > 0 ? 'danger' : 'default'}
          onClick={() => {
            setLogStatusFilter('FAILED');
            setTab('logs');
          }}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="overflow-x-auto pb-1">
        <SegmentedTabs<OrbiTalkTab>
          layoutId="orbi-talk-tabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'composer', label: 'Broadcast Composer' },
            { value: 'campaigns', label: 'Promo Campaigns', count: scheduledCount || undefined },
            { value: 'templates', label: 'Templates', count: store.templates.length },
            { value: 'system-sms', label: 'System SMS' },
            { value: 'logs', label: 'Delivery Log', count: failedCount || undefined },
            { value: 'policy', label: 'Official Policy' },
          ]}
        />
      </div>

      {/* ── TAB 1: COMPOSER & BROADCAST ──────────────────────────────────────── */}
      {tab === 'composer' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 space-y-5">
            {/* Step 1: Template & Channel */}
            <section className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--color-orbi-border)]">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">1. Template & Channel</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Routes via <span className="font-mono">POST /v1/admin/messaging/send-template</span> using <span className="font-mono">templateName</span>.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] whitespace-nowrap shrink-0">
                  {selectedTemplate?.origin === 'OFFICIAL_CORE' ? 'Official Core' : 'Staff Outreach'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Campaign / Broadcast Title</span>
                  <input
                    type="text"
                    value={compTitle}
                    onChange={(e) => setCompTitle(e.target.value)}
                    placeholder="e.g. January Zero-Fee Weekend Promo (TZ)"
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </label>

                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Orbi Talk Template</span>
                  <select
                    value={compTemplateName}
                    onChange={(e) => handleSelectTemplateName(e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    <optgroup label="Official Core Templates">
                      {uniqueTemplateNames.official.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </optgroup>
                    {uniqueTemplateNames.outreach.length > 0 && (
                      <optgroup label="Staff Outreach Templates">
                        {uniqueTemplateNames.outreach.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Channel</span>
                  <select
                    value={compChannel}
                    onChange={(e) => setCompChannel(e.target.value as OrbiTalkChannel)}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    {CHANNELS.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Language</span>
                  <select
                    value={compLanguage}
                    onChange={(e) => setCompLanguage(e.target.value as OrbiTalkLanguage)}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Message Type</span>
                  <select
                    value={compMessageType}
                    onChange={(e) => setCompMessageType(e.target.value as OrbiTalkMessageType)}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    <option value="promotional">Promotional</option>
                    <option value="transactional">Transactional</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Category</span>
                  <select
                    value={compCategory}
                    onChange={(e) => setCompCategory(e.target.value as OrbiTalkCategory)}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    <option value="promo">promo</option>
                    <option value="info">info</option>
                    <option value="update">update</option>
                    <option value="security">security</option>
                  </select>
                </label>
              </div>

              {/* Dynamic Variables */}
              {selectedTemplate && selectedTemplate.variables.length > 0 && (
                <div className="pt-3 border-t border-[var(--color-orbi-border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--color-orbi-text)]">Template Variables</span>
                    <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                      {selectedTemplate.variables.length} required/detected
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedTemplate.variables.map((v) => {
                      const isLong = v === 'body' || v === 'reason';
                      return (
                        <label key={v} className={clsx('block space-y-1', isLong && 'sm:col-span-2')}>
                          <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">{`{{${v}}}`}</span>
                          {isLong ? (
                            <textarea
                              rows={3}
                              value={compVars[v] || ''}
                              onChange={(e) => setCompVars((prev) => ({ ...prev, [v]: e.target.value }))}
                              placeholder={`Enter value for ${v}`}
                              className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] resize-y"
                            />
                          ) : (
                            <input
                              type="text"
                              value={compVars[v] || ''}
                              onChange={(e) => setCompVars((prev) => ({ ...prev, [v]: e.target.value }))}
                              placeholder={`Enter ${v}`}
                              className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Step 2: Audience Targeting */}
            <section className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--color-orbi-border)]">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">2. Audience Targeting</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Matches Core <span className="font-mono">MessageAudienceService</span> filters plus branch scope.
                  </p>
                </div>
                <span className="text-xs font-semibold font-numeric text-[var(--color-orbi-accent)] whitespace-nowrap shrink-0">
                  ~{audienceEstimate.count.toLocaleString()} recipients
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Country</span>
                  <select
                    value={compFilters.country || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, country: e.target.value, region: '', branchId: '' }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                  >
                    <option value="">All Countries</option>
                    {uniqueCountries.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Region</span>
                  <select
                    value={compFilters.region || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, region: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                  >
                    <option value="">All Regions</option>
                    {availableRegions.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Branch Attribution</span>
                  <select
                    value={compFilters.branchId || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, branchId: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                  >
                    {accessScope.canSwitchAllBranches && <option value="">All Branches</option>}
                    {accessibleBranches
                      .filter((b) => !compFilters.country || b.country === compFilters.country)
                      .map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.countryCode})</option>
                      ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Segment</span>
                  <select
                    value={compFilters.registryType || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, registryType: e.target.value as OrbiTalkAudienceFilter['registryType'] }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                  >
                    <option value="">All Segments</option>
                    <option value="USER">Users (Retail)</option>
                    <option value="MERCHANT">Merchants</option>
                    <option value="AGENT">Agents</option>
                    <option value="ENTERPRISE">Enterprise Orgs</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">KYC Status</span>
                  <select
                    value={compFilters.kycStatus || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, kycStatus: e.target.value as OrbiTalkAudienceFilter['kycStatus'] }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                  >
                    <option value="">Any KYC</option>
                    <option value="verified">Verified</option>
                    <option value="pending">Pending</option>
                    <option value="unverified">Unverified</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Max Recipients (cap 500)</span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={compFilters.limit || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, limit: e.target.value ? Number(e.target.value) : undefined }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-numeric text-[var(--color-orbi-text)]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">New Within Days</span>
                  <input
                    type="number"
                    min={1}
                    placeholder="e.g. 30"
                    value={compFilters.newCustomersWithinDays || ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, newCustomersWithinDays: e.target.value ? Number(e.target.value) : undefined }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-numeric text-[var(--color-orbi-text)]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Min Tx Count</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="e.g. 5"
                    value={compFilters.minTransactionCount ?? ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, minTransactionCount: e.target.value ? Number(e.target.value) : undefined }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-numeric text-[var(--color-orbi-text)]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Min Total Tx Volume</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="e.g. 500000"
                    value={compFilters.minTotalTransactionAmount ?? ''}
                    onChange={(e) => setCompFilters((f) => ({ ...f, minTotalTransactionAmount: e.target.value ? Number(e.target.value) : undefined }))}
                    className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-numeric text-[var(--color-orbi-text)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-orbi-text-secondary)]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(compFilters.hasPhone)}
                    onChange={(e) => setCompFilters((f) => ({ ...f, hasPhone: e.target.checked }))}
                  />
                  Has verified phone
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(compFilters.hasEmail)}
                    onChange={(e) => setCompFilters((f) => ({ ...f, hasEmail: e.target.checked }))}
                  />
                  Has verified email
                </label>
              </div>

              <label className="block space-y-1.5 pt-2 border-t border-[var(--color-orbi-border)]">
                <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                  Explicit Recipients Override (optional User IDs, comma or newline separated)
                </span>
                <textarea
                  rows={2}
                  value={explicitRaw}
                  onChange={(e) => setExplicitRaw(e.target.value)}
                  placeholder="Leave blank to use segment filters above, or enter e.g. USR-1042, USR-1088"
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-mono text-[var(--color-orbi-text)]"
                />
              </label>
            </section>
          </div>

          {/* Right column: Live Preview + Dispatch */}
          <div className="xl:col-span-5 space-y-5">
            <OrbiTalkPreviewCard
              channel={compChannel}
              language={compLanguage}
              messageType={compMessageType}
              templateName={selectedTemplate?.name || compTemplateName}
              subject={renderedPreview.subject}
              body={renderedPreview.body}
              fromEmail={selectedTemplate?.fromEmail}
              missingVars={missingVars}
            />

            <section className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">3. Schedule & Dispatch</h3>
                <p className="text-xs text-[var(--color-orbi-text-muted)]">
                  Target: {audienceEstimate.summary}
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                  Schedule for Later (leave empty to send immediately)
                </span>
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-numeric text-[var(--color-orbi-text)]"
                />
              </label>

              <button
                type="button"
                disabled={!canSend || globalLocked || !selectedTemplate}
                onClick={() => void handleDispatchBroadcast()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--color-orbi-accent)] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {scheduledFor ? `Schedule Broadcast (~${audienceEstimate.count.toLocaleString()})` : `Send Broadcast Now (~${audienceEstimate.count.toLocaleString()})`}
              </button>

              {!canSend && (
                <p className="text-[11px] text-[var(--color-orbi-warning)]">
                  Your role ({actorRole}) has read-only access to Orbi Talk.
                </p>
              )}

              <div className="pt-3 border-t border-[var(--color-orbi-border)] text-[11px] text-[var(--color-orbi-text-muted)] space-y-1 leading-relaxed">
                <p>Server dispatches through BFF session cookies — zero gateway API keys in the browser.</p>
                <p>Mobile push routes directly via Firebase Admin in Orbi Core.</p>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ── TAB 2: PROMO CAMPAIGNS ───────────────────────────────────────────── */}
      {tab === 'campaigns' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TableSearchInput value={cmpSearch} onChange={setCmpSearch} placeholder="Search campaigns, templates, audiences..." />
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-talk-campaigns.csv',
                  ['ID', 'Title', 'Template', 'Channel', 'Lang', 'Type', 'Status', 'Estimated', 'Delivered', 'Failed', 'Audience', 'Created By'],
                  filteredCampaigns.map((c) => [
                    c.id,
                    c.title,
                    c.templateName,
                    c.channel,
                    c.language,
                    c.messageType,
                    c.status,
                    c.estimatedRecipients,
                    c.deliveredCount,
                    c.failedCount,
                    c.audienceSummary,
                    c.createdBy,
                  ]),
                )
              }
            />
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="border-b border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/40">
                <tr>
                  <th className="py-3 px-4 font-medium">Campaign</th>
                  <th className="py-3 px-4 font-medium">Template · Channel</th>
                  <th className="py-3 px-4 font-medium">Audience</th>
                  <th className="py-3 px-4 font-medium text-right">Delivered / Est.</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">When</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)]">
                {filteredCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[var(--color-orbi-text-muted)]">
                      No campaigns match your search.
                    </td>
                  </tr>
                ) : (
                  filteredCampaigns.map((c) => (
                    <tr key={c.id} className="hover:bg-[var(--color-orbi-surface-elevated)]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--color-orbi-text)]">{c.title}</div>
                        <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                          {c.id} · {c.createdBy}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-[var(--color-orbi-text)]">{c.templateName}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                          {c.channel.toUpperCase()} · {c.language.toUpperCase()} · {c.messageType}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--color-orbi-text-secondary)] max-w-[220px] truncate">
                        {c.audienceSummary}
                      </td>
                      <td className="py-3 px-4 text-right font-numeric">
                        <span className="text-[var(--color-orbi-text)]">{c.deliveredCount.toLocaleString()}</span>
                        <span className="text-[var(--color-orbi-text-muted)]"> / {c.estimatedRecipients.toLocaleString()}</span>
                        {c.openRatePct !== undefined && (
                          <div className="text-[11px] text-[var(--color-orbi-success)]">{c.openRatePct}% rate</div>
                        )}
                      </td>
                      <td className="py-3 px-4"><StatusText status={c.status} /></td>
                      <td className="py-3 px-4 font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                        {c.scheduledFor && c.status === 'SCHEDULED'
                          ? `Due ${formatDateTime(c.scheduledFor)}`
                          : c.sentAt
                          ? formatRelativeTime(c.sentAt)
                          : formatRelativeTime(c.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {canSend && (
                            <button
                              type="button"
                              onClick={() => {
                                orbiTalkActions.duplicateCampaign(c.id, actor, actorRole);
                                toast('Campaign duplicated', 'success', `Cloned ${c.id} into scheduled draft.`);
                              }}
                              title="Duplicate as scheduled draft"
                              className="p-1.5 rounded-md border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/40 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canSend && c.status === 'SCHEDULED' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const { confirmed } = await confirm({
                                  title: 'Cancel Scheduled Campaign',
                                  description: `Stop "${c.title}" (${c.estimatedRecipients.toLocaleString()} recipients) before dispatch?`,
                                  confirmLabel: 'Cancel Campaign',
                                  tone: 'danger',
                                });
                                if (!confirmed) return;
                                orbiTalkActions.cancelCampaign(c.id);
                                toast('Campaign cancelled', 'warning', `${c.id} halted.`);
                              }}
                              title="Cancel scheduled campaign"
                              className="p-1.5 rounded-md border border-[var(--color-orbi-danger)]/35 text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: TEMPLATES CATALOG ─────────────────────────────────────────── */}
      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
              <TableSearchInput value={tplSearch} onChange={setTplSearch} placeholder="Search template name, body, event..." />
              <select
                value={tplChannelFilter}
                onChange={(e) => setTplChannelFilter(e.target.value as 'ALL' | OrbiTalkChannel)}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All channels</option>
                {CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <select
                value={tplLangFilter}
                onChange={(e) => setTplLangFilter(e.target.value as 'ALL' | OrbiTalkLanguage)}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All languages</option>
                <option value="en">EN</option>
                <option value="sw">SW</option>
              </select>
              <select
                value={tplTypeFilter}
                onChange={(e) => setTplTypeFilter(e.target.value as 'ALL' | OrbiTalkMessageType)}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All types</option>
                <option value="transactional">Transactional</option>
                <option value="promotional">Promotional</option>
              </select>
              <select
                value={tplOriginFilter}
                onChange={(e) => setTplOriginFilter(e.target.value as 'ALL' | 'OFFICIAL_CORE' | 'STAFF_OUTREACH')}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All origins</option>
                <option value="OFFICIAL_CORE">Official Core</option>
                <option value="STAFF_OUTREACH">Staff Outreach</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canManageCatalog && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleImportJson()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import JSON
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const { confirmed } = await confirm({
                        title: 'Re-Sync Official Core Catalog',
                        description: 'Restores all 100 official Orbi Talk Gateway templates from Core while keeping your Staff Outreach templates.',
                        confirmLabel: 'Re-Sync Catalog',
                      });
                      if (!confirmed) return;
                      orbiTalkActions.resetOfficialTemplateCatalog();
                      toast('Synced with Core catalog', 'success', '100 official Orbi Talk templates refreshed.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Sync Core
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleExportTemplatesJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs font-medium text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
              {canSend && (
                <button
                  type="button"
                  onClick={() => void handleCreateCustomTemplate()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-orbi-accent)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Outreach
                </button>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[var(--color-orbi-text-muted)]">
            Showing <span className="font-numeric text-[var(--color-orbi-text)]">{filteredTemplates.length}</span> of{' '}
            <span className="font-numeric">{store.templates.length}</span> templates · Gateway JSON imports use <span className="font-mono">"name"</span> while <span className="font-mono">POST /api/send-template</span> dispatches with <span className="font-mono">"templateName"</span>.
          </p>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[880px]">
              <thead className="border-b border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/40">
                <tr>
                  <th className="py-3 px-4 font-medium">Template (`name`)</th>
                  <th className="py-3 px-4 font-medium">Channel · Lang · Type</th>
                  <th className="py-3 px-4 font-medium">Preview</th>
                  <th className="py-3 px-4 font-medium">Variables</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)]">
                {filteredTemplates.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--color-orbi-surface-elevated)]/40 transition-colors align-top">
                    <td className="py-3 px-4">
                      <div className="font-mono font-medium text-[var(--color-orbi-text)]">{t.name}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                        {t.origin === 'OFFICIAL_CORE' ? 'Official Core' : 'Staff Outreach'}
                        {t.automatedEvent ? ` · ${t.automatedEvent}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[var(--color-orbi-text-secondary)]">
                      {t.channel.toUpperCase()} · {t.language.toUpperCase()} · {t.messageType}
                    </td>
                    <td className="py-3 px-4 max-w-[300px]">
                      {t.subject && <div className="font-medium text-[var(--color-orbi-text)] truncate">{t.subject}</div>}
                      <p className="text-[11px] text-[var(--color-orbi-text-muted)] line-clamp-2 whitespace-pre-wrap">{t.body}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-orbi-text-secondary)] max-w-[180px]">
                      {t.variables.length > 0 ? t.variables.join(', ') : '—'}
                    </td>
                    <td className="py-3 px-4"><StatusText status={t.active ? 'ACTIVE' : 'PAUSED'} /></td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCompTemplateName(t.name);
                            setCompChannel(t.channel);
                            setCompLanguage(t.language);
                            setCompMessageType(t.messageType);
                            setTab('composer');
                          }}
                          className="px-2.5 py-1 rounded-md border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-accent)] hover:border-[var(--color-orbi-accent)]/50 cursor-pointer"
                        >
                          Use
                        </button>
                        {canSend && t.origin === 'STAFF_OUTREACH' && (
                          <button
                            type="button"
                            onClick={() => void handleEditCustomTemplate(t)}
                            title="Edit outreach template"
                            className="p-1.5 rounded-md border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canManageCatalog && (
                          <button
                            type="button"
                            onClick={() => orbiTalkActions.toggleTemplateStatus(t.id)}
                            className="px-2 py-1 rounded-md border border-[var(--color-orbi-border)] text-[11px] text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)] cursor-pointer"
                          >
                            {t.active ? 'Pause' : 'Enable'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: SYSTEM SMS BYPASS ─────────────────────────────────────────── */}
      {tab === 'system-sms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => void handleSendSystemSms(e)}
            className="lg:col-span-7 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4"
          >
            <div className="flex items-start gap-3 pb-4 border-b border-[var(--color-orbi-border)]">
              <ShieldAlert className="w-5 h-5 text-[var(--color-orbi-warning)] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Urgent System Custom SMS (Template Bypass)</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1 leading-relaxed">
                  Per <span className="font-mono">POST /v1/admin/messaging/send-system-sms</span>, this is the <strong>only intentional template bypass</strong> in ORBI. Every dispatch is immutably audited with operator ID, reason, and target scope.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Category</span>
                <select
                  value={sysCategory}
                  onChange={(e) => setSysCategory(e.target.value as OrbiTalkCategory)}
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                >
                  <option value="info">info</option>
                  <option value="security">security</option>
                  <option value="update">update</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Country</span>
                <select
                  value={sysCountry}
                  onChange={(e) => setSysCountry(e.target.value)}
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                >
                  <option value="">All Countries</option>
                  {uniqueCountries.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Branch Scope</span>
                <select
                  value={sysBranchId}
                  onChange={(e) => setSysBranchId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                >
                  {accessScope.canSwitchAllBranches && <option value="">All Branches</option>}
                  {accessibleBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Explicit Recipient Phones / User IDs (optional)</span>
              <input
                type="text"
                value={sysExplicit}
                onChange={(e) => setSysExplicit(e.target.value)}
                placeholder="+255754109821, +254722908765"
                className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-mono text-[var(--color-orbi-text)]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Urgent SMS Body</span>
              <textarea
                rows={4}
                required
                value={sysBody}
                onChange={(e) => setSysBody(e.target.value)}
                placeholder="ORBI system notice: scheduled maintenance window 02:00–02:30 EAT..."
                className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">Mandatory Audit Reason</span>
              <input
                type="text"
                required
                value={sysAuditReason}
                onChange={(e) => setSysAuditReason(e.target.value)}
                placeholder="Incident ticket or executive authorization reference (e.g. INC-4410)"
                className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
              />
            </label>

            <button
              type="submit"
              disabled={!canSystemSms || globalLocked}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-orbi-danger)] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Dispatch Audited System SMS
            </button>
            {!canSystemSms && (
              <p className="text-[11px] text-[var(--color-orbi-warning)]">
                Restricted to SUPER_ADMIN, ADMIN, IT, and RISK_OFFICER roles.
              </p>
            )}
          </form>

          <div className="lg:col-span-5">
            <OrbiTalkPreviewCard
              channel="sms"
              language="en"
              messageType="transactional"
              templateName="SYSTEM_CUSTOM_SMS (Bypass)"
              subject="ORBI System Message"
              body={sysBody || 'Enter urgent system SMS text to preview.'}
            />
          </div>
        </div>
      )}

      {/* ── TAB 5: DELIVERY LOG ──────────────────────────────────────────────── */}
      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <TableSearchInput value={logSearch} onChange={setLogSearch} placeholder="Search ref, recipient, branch, template..." />
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value as typeof logStatusFilter)}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All statuses</option>
                <option value="DELIVERED">Delivered</option>
                <option value="SENT">Sent</option>
                <option value="QUEUED">Queued</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="FAILED">Failed</option>
              </select>
              <select
                value={logChannelFilter}
                onChange={(e) => setLogChannelFilter(e.target.value as 'ALL' | OrbiTalkChannel)}
                className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-2 text-xs text-[var(--color-orbi-text)]"
              >
                <option value="ALL">All channels</option>
                {CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-talk-delivery-log.csv',
                  ['Ref ID', 'Recipient', 'Contact', 'Branch', 'Country', 'Template', 'Channel', 'Lang', 'Status', 'Bypass', 'Audit Reason', 'Sent By', 'Created At'],
                  filteredDispatches.map((d) => [
                    d.refId,
                    d.recipientName,
                    d.recipientContact,
                    d.branchName,
                    d.country,
                    d.templateName,
                    d.channel,
                    d.language,
                    d.status,
                    d.isSystemSmsBypass ? 'YES' : 'NO',
                    d.auditReason || '',
                    d.sentBy,
                    d.createdAt,
                  ]),
                )
              }
            />
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[920px]">
              <thead className="border-b border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/40">
                <tr>
                  <th className="py-3 px-4 font-medium">Ref · Recipient</th>
                  <th className="py-3 px-4 font-medium">Branch Scope</th>
                  <th className="py-3 px-4 font-medium">Template · Channel</th>
                  <th className="py-3 px-4 font-medium">Message / Reason</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)]">
                {filteredDispatches.map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--color-orbi-surface-elevated)]/40 transition-colors align-top">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--color-orbi-text)]">{d.recipientName}</div>
                      <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                        {d.refId} · {d.recipientContact}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-[var(--color-orbi-text)]">{d.branchName}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{d.country} · {d.region}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-[var(--color-orbi-text)]">{d.templateName}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                        {d.channel.toUpperCase()} · {d.language.toUpperCase()}
                        {d.isSystemSmsBypass ? ' · Bypass' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-[280px]">
                      <p className="text-[11px] text-[var(--color-orbi-text-secondary)] line-clamp-2">{d.renderedBody}</p>
                      {d.auditReason && (
                        <p className="text-[11px] text-[var(--color-orbi-warning)] mt-0.5">Reason: {d.auditReason}</p>
                      )}
                      {d.failureReason && (
                        <p className="text-[11px] text-[var(--color-orbi-danger)] mt-0.5">{d.failureReason}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={d.status} />
                      <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)] mt-0.5">
                        {formatRelativeTime(d.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {d.status === 'FAILED' && canSend ? (
                        <button
                          type="button"
                          onClick={() => {
                            orbiTalkActions.retryDelivery(d.id);
                            toast('Delivery retried', 'success', `${d.refId} re-queued and delivered.`);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-orbi-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-orbi-accent)] hover:border-[var(--color-orbi-accent)]/50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      ) : (
                        <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                          {d.gatewayMessageId || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 6: OFFICIAL CORE POLICY ──────────────────────────────────────── */}
      {tab === 'policy' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--color-orbi-text-secondary)] max-w-3xl leading-relaxed">
              Official automated ORBI Node events must remain on these <span className="font-mono text-[var(--color-orbi-text)]">Orbi Talk Gateway</span> templates.
              JSON import uses <span className="font-mono text-[var(--color-orbi-text)]">"name"</span>; runtime dispatch uses <span className="font-mono text-[var(--color-orbi-text)]">"templateName"</span>.
              Merchant/agent and customer templates are strictly separated.
            </div>
            <TableSearchInput value={policySearch} onChange={setPolicySearch} placeholder="Search event or template..." />
          </div>

          <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[840px]">
              <thead className="border-b border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/40">
                <tr>
                  <th className="py-3 px-4 font-medium">Official `templateName`</th>
                  <th className="py-3 px-4 font-medium">Automated Core Event</th>
                  <th className="py-3 px-4 font-medium">Audience · Channels</th>
                  <th className="py-3 px-4 font-medium">Required Variables</th>
                  <th className="py-3 px-4 font-medium">Policy Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)]">
                {filteredPolicy.map((p) => (
                  <tr key={p.templateName} className="hover:bg-[var(--color-orbi-surface-elevated)]/40 transition-colors align-top">
                    <td className="py-3 px-4 font-mono font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                      {p.templateName}
                    </td>
                    <td className="py-3 px-4 text-[var(--color-orbi-text)]">{p.event}</td>
                    <td className="py-3 px-4 whitespace-nowrap text-[var(--color-orbi-text-secondary)]">
                      {p.audience} · {p.defaultChannels.map((c) => c.toUpperCase()).join(', ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-orbi-text-secondary)] max-w-[210px]">
                      {p.requiredVars.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-[var(--color-orbi-text-muted)] max-w-[260px]">
                      {p.notes}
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

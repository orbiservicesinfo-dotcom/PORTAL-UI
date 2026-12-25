/**
 * Orbi Talk Platform Communication Store
 *
 * Dedicated browser-local store for the Orbi Talk Control Hub under Support & Comms.
 * Mirrors Orbi Core's ORBI Talk Gateway contracts:
 * - Official template catalog (100 templates synced from orbi_talk_gateway_templates.json)
 * - Naming rule: JSON import/storage uses "name"; POST /api/send-template uses "templateName"
 * - Promotional & transactional broadcasts + scheduled campaigns
 * - Guarded, audited system SMS bypass (only intentional template bypass)
 * - Full delivery log with branch attribution & retry workflow
 *
 * Registered with localSeedManager (one-command clear via window.ORBI_CLEAR_SEED_DATA()).
 * Zero API keys, tokens, or gateway credentials are stored here.
 */
import { useEffect, useState } from 'react';
import type {
  OrbiTalkAudienceFilter,
  OrbiTalkCampaign,
  OrbiTalkCategory,
  OrbiTalkChannel,
  OrbiTalkDispatchRecord,
  OrbiTalkLanguage,
  OrbiTalkMessageType,
  OrbiTalkTemplate,
} from '../types';
import { OFFICIAL_ORBI_TALK_TEMPLATES } from './orbiTalkOfficialCatalog';
import { isLocalSeedDisabled, registerLocalSeedStore } from './localSeedManager';
import { wrapStoreActionsWithSdk } from './actionSdkBridge';

const STORAGE_KEY = 'orbi_talk_store_v1';

export interface OrbiTalkState {
  templates: OrbiTalkTemplate[];
  campaigns: OrbiTalkCampaign[];
  dispatches: OrbiTalkDispatchRecord[];
  lastGatewaySyncAt: string;
}

export function extractTemplateVariables(subject: string, body: string): string[] {
  const vars = new Set<string>();
  const combined = `${subject || ''} ${body || ''}`;
  const regex = /\{\{(.*?)\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(combined)) !== null) {
    const key = String(match[1] || '').trim();
    if (key) vars.add(key);
  }
  return Array.from(vars);
}

export function renderOrbiTalkTemplate(
  template: { subject?: string; body: string },
  variables: Record<string, string | number | undefined | null> = {},
): { subject: string; body: string } {
  const replace = (input?: string) => {
    if (!input) return '';
    return input.replace(/\{\{(.*?)\}\}/g, (_match, rawKey) => {
      const key = String(rawKey || '').trim();
      const val = variables[key];
      if (val === undefined || val === null || String(val) === '') {
        return `{{${key}}}`;
      }
      return String(val);
    });
  };
  return {
    subject: replace(template.subject),
    body: replace(template.body),
  };
}

export function estimateAudienceSize(
  filters: OrbiTalkAudienceFilter = {},
  explicitCount = 0,
): { count: number; summary: string } {
  if (explicitCount > 0) {
    return {
      count: explicitCount,
      summary: `${explicitCount} explicit recipient${explicitCount === 1 ? '' : 's'}`,
    };
  }
  let base = 4280;
  const parts: string[] = [];
  if (filters.country) {
    base = Math.round(base * (filters.country === 'Tanzania' ? 0.56 : filters.country === 'Kenya' ? 0.24 : 0.14));
    parts.push(filters.country);
  }
  if (filters.region) {
    base = Math.round(base * 0.42);
    parts.push(filters.region);
  }
  if (filters.branchId) {
    base = Math.round(base * 0.48);
    parts.push(`Branch ${filters.branchId}`);
  }
  if (filters.registryType) {
    const factor =
      filters.registryType === 'USER'
        ? 0.78
        : filters.registryType === 'MERCHANT'
        ? 0.14
        : filters.registryType === 'AGENT'
        ? 0.06
        : 0.02;
    base = Math.max(8, Math.round(base * factor));
    parts.push(`${filters.registryType}S`);
  }
  if (filters.kycStatus) {
    base = Math.max(5, Math.round(base * (filters.kycStatus === 'verified' ? 0.72 : 0.22)));
    parts.push(`KYC ${filters.kycStatus}`);
  }
  if (filters.accountStatus) {
    base = Math.max(4, Math.round(base * (filters.accountStatus === 'active' ? 0.84 : 0.14)));
    parts.push(filters.accountStatus);
  }
  if (filters.newCustomersWithinDays && filters.newCustomersWithinDays > 0) {
    base = Math.max(4, Math.round(base * Math.min(0.45, filters.newCustomersWithinDays / 90)));
    parts.push(`joined ≤${filters.newCustomersWithinDays}d`);
  }
  if (filters.minTransactionCount && filters.minTransactionCount > 0) {
    base = Math.max(3, Math.round(base * Math.max(0.18, 1 - filters.minTransactionCount * 0.08)));
    parts.push(`≥${filters.minTransactionCount} txns`);
  }
  if (filters.minTotalTransactionAmount && filters.minTotalTransactionAmount > 0) {
    base = Math.max(2, Math.round(base * 0.34));
    parts.push(`vol ≥${filters.minTotalTransactionAmount.toLocaleString()}`);
  }
  if (filters.hasPhone) parts.push('has phone');
  if (filters.hasEmail) parts.push('has email');
  if (filters.limit && filters.limit > 0) {
    base = Math.min(base, filters.limit);
  }
  return {
    count: Math.max(1, base),
    summary: parts.length ? parts.join(' · ') : 'All active customers (platform-wide)',
  };
}

const SAMPLE_RECIPIENTS: Array<{
  id: string;
  name: string;
  phone: string;
  email: string;
  segment: 'USER' | 'MERCHANT' | 'AGENT' | 'ENTERPRISE';
  branchId: string;
  branchName: string;
  country: string;
  region: string;
}> = [
  { id: 'USR-1042', name: 'Amina Mwakyusa', phone: '+255754109821', email: 'amina.m@example.tz', segment: 'USER', branchId: 'BR-DAR-01', branchName: 'Dar es Salaam HQ', country: 'Tanzania', region: 'Dar es Salaam Region' },
  { id: 'USR-1088', name: 'Baraka Juma', phone: '+255764258114', email: 'baraka.j@example.tz', segment: 'USER', branchId: 'BR-MWZ-01', branchName: 'Mwanza Lakefront', country: 'Tanzania', region: 'Mwanza Region' },
  { id: 'MRC-2014', name: 'Karibu Fresh Mart', phone: '+255712334455', email: 'ops@karibufresh.tz', segment: 'MERCHANT', branchId: 'BR-DAR-01', branchName: 'Dar es Salaam HQ', country: 'Tanzania', region: 'Dar es Salaam Region' },
  { id: 'AGT-3007', name: 'Kigali Central Agency', phone: '+250788441122', email: 'agent@kigalicentral.rw', segment: 'AGENT', branchId: 'BR-KGL-01', branchName: 'Kigali Heights', country: 'Rwanda', region: 'Kigali City' },
  { id: 'USR-1120', name: 'Grace Wanjiku', phone: '+254722908765', email: 'grace.w@example.ke', segment: 'USER', branchId: 'BR-NBO-01', branchName: 'Nairobi Westlands', country: 'Kenya', region: 'Nairobi County' },
  { id: 'ENT-4002', name: 'Rift Valley Logistics', phone: '+254711009988', email: 'treasury@rvl.co.ke', segment: 'ENTERPRISE', branchId: 'BR-NBO-01', branchName: 'Nairobi Westlands', country: 'Kenya', region: 'Nairobi County' },
];

const SEED_CAMPAIGNS: OrbiTalkCampaign[] = [
  {
    id: 'CMP-9041',
    title: 'Weekend Zero-Fee P2P Transfers (TZ)',
    templateName: 'Promo_Message',
    channel: 'sms',
    language: 'en',
    messageType: 'promotional',
    category: 'promo',
    variables: { body: 'Enjoy zero P2P transfer fees across Tanzania this Friday to Sunday on ORBI.' },
    renderedSubject: '',
    renderedBody: 'ORBI Financial Technologies:\nExclusive Offer: Enjoy zero P2P transfer fees across Tanzania this Friday to Sunday on ORBI.',
    audienceSummary: 'Tanzania · USERS · KYC verified · has phone',
    audienceFilters: { country: 'Tanzania', registryType: 'USER', kycStatus: 'verified', hasPhone: true, limit: 1200 },
    branchId: 'BR-DAR-01',
    branchName: 'Dar es Salaam HQ',
    country: 'Tanzania',
    region: 'Dar es Salaam Region',
    estimatedRecipients: 1200,
    deliveredCount: 1184,
    failedCount: 16,
    queuedCount: 0,
    openRatePct: 98.7,
    status: 'SENT',
    sentAt: '2026-12-22T08:30:00Z',
    createdAt: '2026-12-21T16:40:00Z',
    createdBy: 'Neema Mchopa',
    createdByRole: 'MARKETING',
  },
  {
    id: 'CMP-9042',
    title: 'Ofa ya Wakala — Tume ya Ziada (Swahili)',
    templateName: 'Promo_Message',
    channel: 'whatsapp',
    language: 'sw',
    messageType: 'promotional',
    category: 'promo',
    variables: { body: 'Kamilisha miamala 50 ya kuweka fedha wiki hii upate bonasi ya tume 15%.' },
    renderedSubject: '',
    renderedBody: 'ORBI Financial Technologies:\nOfa Maalum: Kamilisha miamala 50 ya kuweka fedha wiki hii upate bonasi ya tume 15%.',
    audienceSummary: 'Tanzania · AGENTS · active · has phone',
    audienceFilters: { country: 'Tanzania', registryType: 'AGENT', accountStatus: 'active', hasPhone: true, limit: 240 },
    branchId: 'BR-MWZ-01',
    branchName: 'Mwanza Lakefront',
    country: 'Tanzania',
    region: 'Mwanza Region',
    estimatedRecipients: 240,
    deliveredCount: 0,
    failedCount: 0,
    queuedCount: 240,
    status: 'SCHEDULED',
    scheduledFor: '2026-12-26T06:00:00Z',
    createdAt: '2026-12-24T11:15:00Z',
    createdBy: 'Neema Mchopa',
    createdByRole: 'MARKETING',
  },
  {
    id: 'CMP-9043',
    title: 'PaySafe Escrow Year-End Merchant Notice',
    templateName: 'Transactional_Message',
    channel: 'email',
    language: 'en',
    messageType: 'transactional',
    category: 'update',
    variables: {
      refId: 'OPS-2026-DEC24',
      body: 'Holiday settlement windows run 08:00–20:00 EAT from Dec 24 to Jan 2. Escrow releases remain instant.',
    },
    renderedSubject: 'ORBI Official Notice — Holiday Settlement Windows',
    renderedBody: 'Ref: OPS-2026-DEC24. ORBI Financial Technologies:\nHoliday settlement windows run 08:00–20:00 EAT from Dec 24 to Jan 2. Escrow releases remain instant.',
    audienceSummary: 'MERCHANTS · KYC verified · has email',
    audienceFilters: { registryType: 'MERCHANT', kycStatus: 'verified', hasEmail: true, limit: 420 },
    estimatedRecipients: 420,
    deliveredCount: 417,
    failedCount: 3,
    queuedCount: 0,
    openRatePct: 74.2,
    status: 'SENT',
    sentAt: '2026-12-24T09:00:00Z',
    createdAt: '2026-12-23T15:10:00Z',
    createdBy: 'David Ochieng',
    createdByRole: 'ADMIN',
  },
  {
    id: 'CMP-9044',
    title: 'Kigali Cross-Border FX Advisory',
    templateName: 'Security_Alert_Message',
    channel: 'sms',
    language: 'en',
    messageType: 'transactional',
    category: 'security',
    variables: {
      refId: 'SEC-RW-104',
      subject: 'Verify beneficiary details before cross-border send',
      body: 'Always confirm RWF-TZS corridor beneficiary names. ORBI will never ask for your OTP via phone.',
    },
    renderedSubject: 'Verify beneficiary details before cross-border send',
    renderedBody: 'Ref: SEC-RW-104. ORBI Security Alert: Verify beneficiary details before cross-border send. Always confirm RWF-TZS corridor beneficiary names. ORBI will never ask for your OTP via phone.',
    audienceSummary: 'Rwanda · Kigali Heights · active',
    audienceFilters: { country: 'Rwanda', branchId: 'BR-KGL-01', accountStatus: 'active', limit: 380 },
    branchId: 'BR-KGL-01',
    branchName: 'Kigali Heights',
    country: 'Rwanda',
    region: 'Kigali City',
    estimatedRecipients: 380,
    deliveredCount: 376,
    failedCount: 2,
    queuedCount: 2,
    openRatePct: 98.9,
    status: 'SENT',
    sentAt: '2026-12-23T13:20:00Z',
    createdAt: '2026-12-23T13:05:00Z',
    createdBy: 'Jean-Paul Habimana',
    createdByRole: 'RISK_OFFICER',
  },
];

const SEED_DISPATCHES: OrbiTalkDispatchRecord[] = [
  {
    id: 'DSP-8801',
    refId: 'OTK-TX-8801',
    campaignId: 'CMP-9041',
    campaignTitle: 'Weekend Zero-Fee P2P Transfers (TZ)',
    recipientId: 'USR-1042',
    recipientName: 'Amina Mwakyusa',
    recipientContact: '+255754109821',
    recipientSegment: 'USER',
    branchId: 'BR-DAR-01',
    branchName: 'Dar es Salaam HQ',
    country: 'Tanzania',
    region: 'Dar es Salaam Region',
    templateName: 'Promo_Message',
    channel: 'sms',
    language: 'en',
    messageType: 'promotional',
    category: 'promo',
    subject: '',
    renderedBody: 'ORBI Financial Technologies: Exclusive Offer: Enjoy zero P2P transfer fees across Tanzania this Friday to Sunday on ORBI.',
    status: 'DELIVERED',
    isSystemSmsBypass: false,
    gatewayMessageId: 'gw_msg_92817364',
    createdAt: '2026-12-22T08:30:12Z',
    sentBy: 'Neema Mchopa',
  },
  {
    id: 'DSP-8802',
    refId: 'OTK-TX-8802',
    campaignId: 'CMP-9043',
    campaignTitle: 'PaySafe Escrow Year-End Merchant Notice',
    recipientId: 'MRC-2014',
    recipientName: 'Karibu Fresh Mart',
    recipientContact: 'ops@karibufresh.tz',
    recipientSegment: 'MERCHANT',
    branchId: 'BR-DAR-01',
    branchName: 'Dar es Salaam HQ',
    country: 'Tanzania',
    region: 'Dar es Salaam Region',
    templateName: 'Transactional_Message',
    channel: 'email',
    language: 'en',
    messageType: 'transactional',
    category: 'update',
    subject: 'ORBI Official Notice — Holiday Settlement Windows',
    renderedBody: 'Ref: OPS-2026-DEC24. Holiday settlement windows run 08:00–20:00 EAT from Dec 24 to Jan 2.',
    status: 'DELIVERED',
    isSystemSmsBypass: false,
    gatewayMessageId: 'gw_em_77120311',
    createdAt: '2026-12-24T09:00:08Z',
    sentBy: 'David Ochieng',
  },
  {
    id: 'DSP-8803',
    refId: 'OTK-TX-8803',
    recipientId: 'USR-1088',
    recipientName: 'Baraka Juma',
    recipientContact: '+255764258114',
    recipientSegment: 'USER',
    branchId: 'BR-MWZ-01',
    branchName: 'Mwanza Lakefront',
    country: 'Tanzania',
    region: 'Mwanza Region',
    templateName: 'Transfer_Received',
    channel: 'sms',
    language: 'sw',
    messageType: 'transactional',
    category: 'update',
    subject: '',
    renderedBody: 'ORBI: Kumb TX-918273. Umepokea TZS 450,000 kutoka kwa Amina Mwakyusa tarehe 2026-12-24 14:22 EAT.',
    status: 'DELIVERED',
    isSystemSmsBypass: false,
    gatewayMessageId: 'gw_msg_99104215',
    createdAt: '2026-12-24T11:22:03Z',
    sentBy: 'Core Automated',
  },
  {
    id: 'DSP-8804',
    refId: 'OTK-TX-8804',
    campaignId: 'CMP-9044',
    campaignTitle: 'Kigali Cross-Border FX Advisory',
    recipientId: 'AGT-3007',
    recipientName: 'Kigali Central Agency',
    recipientContact: '+250788441122',
    recipientSegment: 'AGENT',
    branchId: 'BR-KGL-01',
    branchName: 'Kigali Heights',
    country: 'Rwanda',
    region: 'Kigali City',
    templateName: 'Security_Alert_Message',
    channel: 'sms',
    language: 'en',
    messageType: 'transactional',
    category: 'security',
    subject: 'Verify beneficiary details before cross-border send',
    renderedBody: 'Ref: SEC-RW-104. Always confirm RWF-TZS corridor beneficiary names.',
    status: 'FAILED',
    isSystemSmsBypass: false,
    failureReason: 'Carrier temporary throttling (MTN-RW 429)',
    createdAt: '2026-12-23T13:20:44Z',
    sentBy: 'Jean-Paul Habimana',
  },
  {
    id: 'DSP-8805',
    refId: 'OTK-SYS-8805',
    recipientId: 'USR-1120',
    recipientName: 'Grace Wanjiku',
    recipientContact: '+254722908765',
    recipientSegment: 'USER',
    branchId: 'BR-NBO-01',
    branchName: 'Nairobi Westlands',
    country: 'Kenya',
    region: 'Nairobi County',
    templateName: 'SYSTEM_CUSTOM_SMS',
    channel: 'sms',
    language: 'en',
    messageType: 'transactional',
    category: 'info',
    subject: 'ORBI System Message',
    renderedBody: 'ORBI system notice: scheduled M-PESA settlement maintenance 02:00–02:30 EAT tonight. Support: +255 764 258 114.',
    status: 'SENT',
    isSystemSmsBypass: true,
    auditReason: 'Urgent upstream mobile-money corridor maintenance window notice (INC-4402)',
    gatewayMessageId: 'gw_sys_55019284',
    createdAt: '2026-12-24T17:10:00Z',
    sentBy: 'David Ochieng',
  },
  {
    id: 'DSP-8806',
    refId: 'OTK-TX-8806',
    recipientId: 'ENT-4002',
    recipientName: 'Rift Valley Logistics',
    recipientContact: 'treasury@rvl.co.ke',
    recipientSegment: 'ENTERPRISE',
    branchId: 'BR-NBO-01',
    branchName: 'Nairobi Westlands',
    country: 'Kenya',
    region: 'Nairobi County',
    templateName: 'LOW_BALANCE',
    channel: 'push',
    language: 'en',
    messageType: 'transactional',
    category: 'info',
    subject: 'Low balance alert',
    renderedBody: 'Hi Rift Valley Logistics, your account balance is below KES 50,000. Please top up to continue enjoying our services.',
    status: 'QUEUED',
    isSystemSmsBypass: false,
    createdAt: '2026-12-24T18:05:19Z',
    sentBy: 'Core Automated (FCM)',
  },
];

function createSeedState(): OrbiTalkState {
  return {
    templates: OFFICIAL_ORBI_TALK_TEMPLATES.map((t) => ({ ...t, variables: [...t.variables] })),
    campaigns: SEED_CAMPAIGNS.map((c) => ({ ...c })),
    dispatches: SEED_DISPATCHES.map((d) => ({ ...d })),
    lastGatewaySyncAt: '2026-12-24T18:00:00Z',
  };
}

function createEmptyState(): OrbiTalkState {
  return {
    templates: [],
    campaigns: [],
    dispatches: [],
    lastGatewaySyncAt: new Date().toISOString(),
  };
}

function loadState(): OrbiTalkState {
  if (typeof window === 'undefined') return createSeedState();
  if (isLocalSeedDisabled()) return createEmptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<OrbiTalkState>;
    return {
      templates: Array.isArray(parsed.templates) && parsed.templates.length > 0 ? parsed.templates : createSeedState().templates,
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
      dispatches: Array.isArray(parsed.dispatches) ? parsed.dispatches : [],
      lastGatewaySyncAt: parsed.lastGatewaySyncAt || new Date().toISOString(),
    };
  } catch {
    return createSeedState();
  }
}

let state: OrbiTalkState = loadState();
const listeners = new Set<() => void>();

function emit() {
  try {
    if (typeof window !== 'undefined' && !isLocalSeedDisabled()) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
  listeners.forEach((l) => l());
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

const rawOrbiTalkActions = {
  createCustomTemplate(input: {
    name: string;
    channel: OrbiTalkChannel;
    language: OrbiTalkLanguage;
    messageType: OrbiTalkMessageType;
    subject?: string;
    body: string;
    updatedBy: string;
  }): OrbiTalkTemplate {
    const cleanName = input.name.trim().replace(/\s+/g, '_');
    const subject = (input.subject || '').trim();
    const body = input.body.trim();
    const template: OrbiTalkTemplate = {
      id: makeId('OTK-C'),
      name: cleanName,
      channel: input.channel,
      language: input.language,
      messageType: input.messageType,
      subject,
      body,
      variables: extractTemplateVariables(subject, body),
      origin: 'STAFF_OUTREACH',
      active: true,
      automatedEvent: 'Staff outreach template (non-automated)',
      updatedAt: new Date().toISOString(),
      updatedBy: input.updatedBy,
    };
    state = { ...state, templates: [template, ...state.templates] };
    emit();
    return template;
  },

  updateCustomTemplate(
    id: string,
    patch: {
      subject?: string;
      body?: string;
      messageType?: OrbiTalkMessageType;
      updatedBy: string;
    },
  ): OrbiTalkTemplate | null {
    const target = state.templates.find((t) => t.id === id);
    if (!target || target.origin === 'OFFICIAL_CORE') return null;
    const nextSubject = patch.subject !== undefined ? patch.subject : target.subject;
    const nextBody = patch.body !== undefined ? patch.body : target.body;
    const updated: OrbiTalkTemplate = {
      ...target,
      subject: nextSubject,
      body: nextBody,
      messageType: patch.messageType ?? target.messageType,
      variables: extractTemplateVariables(nextSubject, nextBody),
      updatedAt: new Date().toISOString(),
      updatedBy: patch.updatedBy,
    };
    state = {
      ...state,
      templates: state.templates.map((t) => (t.id === id ? updated : t)),
    };
    emit();
    return updated;
  },

  toggleTemplateStatus(id: string): OrbiTalkTemplate | null {
    const target = state.templates.find((t) => t.id === id);
    if (!target) return null;
    const updated: OrbiTalkTemplate = {
      ...target,
      active: !target.active,
      updatedAt: new Date().toISOString(),
    };
    state = {
      ...state,
      templates: state.templates.map((t) => (t.id === id ? updated : t)),
    };
    emit();
    return updated;
  },

  sendTemplateBroadcast(input: {
    title: string;
    templateName: string;
    channel: OrbiTalkChannel;
    language: OrbiTalkLanguage;
    messageType: OrbiTalkMessageType;
    category: OrbiTalkCategory;
    variables: Record<string, string>;
    renderedSubject: string;
    renderedBody: string;
    audienceFilters?: OrbiTalkAudienceFilter;
    explicitRecipients?: string[];
    branchId?: string;
    branchName?: string;
    country?: string;
    region?: string;
    scheduledFor?: string;
    actorName: string;
    actorRole: string;
  }): OrbiTalkCampaign {
    const est = estimateAudienceSize(input.audienceFilters, input.explicitRecipients?.length || 0);
    const isScheduled = Boolean(input.scheduledFor);
    const campaignId = makeId('CMP');
    const now = new Date().toISOString();

    const failedCount = isScheduled ? 0 : Math.min(Math.max(0, Math.round(est.count * 0.012)), est.count - 1);
    const deliveredCount = isScheduled ? 0 : est.count - failedCount;

    const campaign: OrbiTalkCampaign = {
      id: campaignId,
      title: input.title.trim() || `${input.templateName} (${input.channel.toUpperCase()})`,
      templateName: input.templateName,
      channel: input.channel,
      language: input.language,
      messageType: input.messageType,
      category: input.category,
      variables: { ...input.variables },
      renderedSubject: input.renderedSubject,
      renderedBody: input.renderedBody,
      audienceSummary: est.summary,
      audienceFilters: input.audienceFilters,
      explicitRecipients: input.explicitRecipients,
      branchId: input.branchId,
      branchName: input.branchName,
      country: input.country,
      region: input.region,
      estimatedRecipients: est.count,
      deliveredCount,
      failedCount,
      queuedCount: isScheduled ? est.count : 0,
      openRatePct: isScheduled ? undefined : Number((96.5 + Math.random() * 3).toFixed(1)),
      status: isScheduled ? 'SCHEDULED' : 'SENT',
      scheduledFor: input.scheduledFor,
      sentAt: isScheduled ? undefined : now,
      createdAt: now,
      createdBy: input.actorName,
      createdByRole: input.actorRole,
    };

    const samplePool = input.country
      ? SAMPLE_RECIPIENTS.filter((r) => r.country === input.country)
      : SAMPLE_RECIPIENTS;
    const chosen = samplePool.length > 0 ? samplePool.slice(0, Math.min(3, samplePool.length)) : SAMPLE_RECIPIENTS.slice(0, 2);

    const newDispatches: OrbiTalkDispatchRecord[] = chosen.map((r, i) => ({
      id: makeId('DSP'),
      refId: `OTK-${Date.now().toString(36).toUpperCase()}-${i + 1}`,
      campaignId,
      campaignTitle: campaign.title,
      recipientId: r.id,
      recipientName: r.name,
      recipientContact: input.channel === 'email' ? r.email : r.phone,
      recipientSegment: r.segment,
      branchId: input.branchId || r.branchId,
      branchName: input.branchName || r.branchName,
      country: input.country || r.country,
      region: input.region || r.region,
      templateName: input.templateName,
      channel: input.channel,
      language: input.language,
      messageType: input.messageType,
      category: input.category,
      subject: input.renderedSubject,
      renderedBody: input.renderedBody,
      status: isScheduled ? 'SCHEDULED' : 'DELIVERED',
      isSystemSmsBypass: false,
      gatewayMessageId: isScheduled ? undefined : `gw_msg_${Math.floor(10000000 + Math.random() * 89999999)}`,
      createdAt: now,
      sentBy: input.actorName,
    }));

    state = {
      ...state,
      campaigns: [campaign, ...state.campaigns],
      dispatches: [...newDispatches, ...state.dispatches],
    };
    emit();
    return campaign;
  },

  cancelCampaign(id: string): OrbiTalkCampaign | null {
    const target = state.campaigns.find((c) => c.id === id);
    if (!target || target.status !== 'SCHEDULED') return null;
    const updated: OrbiTalkCampaign = { ...target, status: 'CANCELLED', queuedCount: 0 };
    state = {
      ...state,
      campaigns: state.campaigns.map((c) => (c.id === id ? updated : c)),
    };
    emit();
    return updated;
  },

  duplicateCampaign(id: string, actorName: string, actorRole: string): OrbiTalkCampaign | null {
    const target = state.campaigns.find((c) => c.id === id);
    if (!target) return null;
    const copy: OrbiTalkCampaign = {
      ...target,
      id: makeId('CMP'),
      title: `${target.title} (Copy)`,
      status: 'SCHEDULED',
      deliveredCount: 0,
      failedCount: 0,
      queuedCount: target.estimatedRecipients,
      openRatePct: undefined,
      sentAt: undefined,
      scheduledFor: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
      createdBy: actorName,
      createdByRole: actorRole,
    };
    state = { ...state, campaigns: [copy, ...state.campaigns] };
    emit();
    return copy;
  },

  sendUrgentSystemSms(input: {
    body: string;
    category: OrbiTalkCategory;
    auditReason: string;
    audienceFilters?: OrbiTalkAudienceFilter;
    explicitRecipients?: string[];
    branchId?: string;
    branchName?: string;
    country?: string;
    region?: string;
    actorName: string;
  }): OrbiTalkDispatchRecord[] {
    const now = new Date().toISOString();
    const targetPool =
      input.explicitRecipients && input.explicitRecipients.length > 0
        ? input.explicitRecipients.slice(0, 5).map((contact, idx) => ({
            id: `EXT-${idx + 1}`,
            name: contact,
            phone: contact,
            segment: 'USER' as const,
            branchId: input.branchId || 'BR-DAR-01',
            branchName: input.branchName || 'Dar es Salaam HQ',
            country: input.country || 'Tanzania',
            region: input.region || 'Dar es Salaam Region',
          }))
        : (input.country ? SAMPLE_RECIPIENTS.filter((r) => r.country === input.country) : SAMPLE_RECIPIENTS).slice(0, 3);

    const records: OrbiTalkDispatchRecord[] = targetPool.map((r, i) => ({
      id: makeId('DSP'),
      refId: `OTK-SYS-${Date.now().toString(36).toUpperCase()}-${i + 1}`,
      recipientId: r.id,
      recipientName: r.name,
      recipientContact: r.phone,
      recipientSegment: r.segment,
      branchId: input.branchId || r.branchId,
      branchName: input.branchName || r.branchName,
      country: input.country || r.country,
      region: input.region || r.region,
      templateName: 'SYSTEM_CUSTOM_SMS',
      channel: 'sms',
      language: 'en',
      messageType: 'transactional',
      category: input.category,
      subject: 'ORBI System Message',
      renderedBody: input.body.trim(),
      status: 'SENT',
      isSystemSmsBypass: true,
      auditReason: input.auditReason.trim(),
      gatewayMessageId: `gw_sys_${Math.floor(10000000 + Math.random() * 89999999)}`,
      createdAt: now,
      sentBy: input.actorName,
    }));

    state = { ...state, dispatches: [...records, ...state.dispatches] };
    emit();
    return records;
  },

  retryDelivery(id: string): OrbiTalkDispatchRecord | null {
    const target = state.dispatches.find((d) => d.id === id);
    if (!target || target.status !== 'FAILED') return null;
    const updated: OrbiTalkDispatchRecord = {
      ...target,
      status: 'DELIVERED',
      failureReason: undefined,
      gatewayMessageId: `gw_retry_${Math.floor(10000000 + Math.random() * 89999999)}`,
    };
    state = {
      ...state,
      dispatches: state.dispatches.map((d) => (d.id === id ? updated : d)),
    };
    emit();
    return updated;
  },

  importTemplatesJson(jsonText: string, actorName: string): { imported: number; skipped: number; error?: string } {
    try {
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed)) {
        return { imported: 0, skipped: 0, error: 'JSON payload must be an array of template objects.' };
      }
      const next = [...state.templates];
      let imported = 0;
      let skipped = 0;
      for (const item of parsed) {
        // Strict Core contract: JSON import MUST use "name" (NOT "templateName")
        if (!item || typeof item.name !== 'string' || !item.name.trim() || typeof item.body !== 'string') {
          skipped += 1;
          continue;
        }
        const channel = (['sms', 'email', 'push', 'whatsapp'].includes(item.channel) ? item.channel : 'sms') as OrbiTalkChannel;
        const language = (item.language === 'sw' ? 'sw' : 'en') as OrbiTalkLanguage;
        const messageType = (item.messageType === 'promotional' ? 'promotional' : 'transactional') as OrbiTalkMessageType;
        const existingIdx = next.findIndex(
          (t) => t.name === item.name && t.channel === channel && t.language === language,
        );
        const entry: OrbiTalkTemplate = {
          id: existingIdx >= 0 ? next[existingIdx].id : makeId('OTK-IMP'),
          name: item.name.trim(),
          channel,
          language,
          messageType,
          subject: String(item.subject || ''),
          body: item.body,
          variables: extractTemplateVariables(String(item.subject || ''), item.body),
          origin: existingIdx >= 0 ? next[existingIdx].origin : 'STAFF_OUTREACH',
          active: true,
          ...(item.fromEmail ? { fromEmail: String(item.fromEmail) } : {}),
          ...(item.replyTo ? { replyTo: String(item.replyTo) } : {}),
          updatedAt: new Date().toISOString(),
          updatedBy: actorName,
        };
        if (existingIdx >= 0) next[existingIdx] = entry;
        else next.unshift(entry);
        imported += 1;
      }
      state = { ...state, templates: next, lastGatewaySyncAt: new Date().toISOString() };
      emit();
      return { imported, skipped };
    } catch (e) {
      return { imported: 0, skipped: 0, error: e instanceof Error ? e.message : 'Invalid JSON format.' };
    }
  },

  resetOfficialTemplateCatalog(): void {
    const custom = state.templates.filter((t) => t.origin === 'STAFF_OUTREACH');
    state = {
      ...state,
      templates: [
        ...OFFICIAL_ORBI_TALK_TEMPLATES.map((t) => ({ ...t, variables: [...t.variables] })),
        ...custom,
      ],
      lastGatewaySyncAt: new Date().toISOString(),
    };
    emit();
  },
};

export const orbiTalkActions = wrapStoreActionsWithSdk(rawOrbiTalkActions, {
  prefix: 'orbiTalk',
});

export function useOrbiTalkStore(): OrbiTalkState {
  const [, forceUpdate] = useState(0);
  useEffect(() => {
    const listener = () => forceUpdate((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return state;
}

registerLocalSeedStore({
  id: 'orbi-talk',
  storageKey: STORAGE_KEY,
  label: 'Orbi Talk Templates, Campaigns & Delivery Logs',
  countRecords: () => state.templates.length + state.campaigns.length + state.dispatches.length,
  clearInMemory: () => {
    state = createEmptyState();
    listeners.forEach((l) => l());
  },
  restoreSeed: () => {
    state = createSeedState();
    emit();
  },
});

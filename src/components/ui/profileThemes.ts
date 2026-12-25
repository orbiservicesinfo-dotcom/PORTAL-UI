import type { EnterpriseOrg, ManagedUserProfile, Permission, Role } from '../../types';

export interface ProfileTheme {
  label: string;
  gradient: string;
  avatarBg: string;
  avatarRing: string;
  accentText: string;
  softBadge: string;
  subText: string;
  capabilities: string[];
}

export interface ActivityVisual {
  label: string;
  badgeClass: string;
  amountClass: string;
  iconBgClass: string;
  category: 'inflow' | 'outflow' | 'transfer' | 'fx' | 'fee' | 'risk' | 'commerce' | 'neutral';
}

export function getInitials(name?: string | null): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/** Deterministic string hash so real backend tiers/categories never collide or break */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function humanizeToken(raw?: string | null, fallback = 'Standard'): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return fallback;
  return cleaned
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Curated executive gradient palette for unknown real-backend values */
const DYNAMIC_PALETTE: Omit<ProfileTheme, 'label' | 'capabilities'>[] = [
  {
    gradient: 'from-[#0F3D6E] via-[#0B57D0] to-[#1D4ED8]',
    avatarBg: 'bg-gradient-to-br from-[#0F3D6E] to-[#1D4ED8] text-white',
    avatarRing: 'border-blue-600',
    accentText: 'text-blue-600 dark:text-blue-400',
    softBadge: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
    subText: 'text-blue-100/90',
  },
  {
    gradient: 'from-[#1E3A8A] via-[#3730A3] to-[#4338CA]',
    avatarBg: 'bg-gradient-to-br from-[#1E3A8A] to-[#4338CA] text-white',
    avatarRing: 'border-indigo-600',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    softBadge: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
    subText: 'text-indigo-100/90',
  },
  {
    gradient: 'from-[#3B0764] via-[#581C87] to-[#6D28D9]',
    avatarBg: 'bg-gradient-to-br from-[#3B0764] to-[#6D28D9] text-white',
    avatarRing: 'border-violet-700',
    accentText: 'text-violet-600 dark:text-violet-400',
    softBadge: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
    subText: 'text-violet-100/90',
  },
  {
    gradient: 'from-[#065F46] via-[#047857] to-[#0F766E]',
    avatarBg: 'bg-gradient-to-br from-[#065F46] to-[#0F766E] text-white',
    avatarRing: 'border-emerald-600',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    softBadge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    subText: 'text-emerald-100/90',
  },
  {
    gradient: 'from-[#0C4A6E] via-[#0369A1] to-[#0284C7]',
    avatarBg: 'bg-gradient-to-br from-[#0C4A6E] to-[#0284C7] text-white',
    avatarRing: 'border-sky-600',
    accentText: 'text-sky-600 dark:text-sky-400',
    softBadge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
    subText: 'text-sky-100/90',
  },
  {
    gradient: 'from-[#78350F] via-[#B45309] to-[#C2410C]',
    avatarBg: 'bg-gradient-to-br from-[#78350F] to-[#C2410C] text-white',
    avatarRing: 'border-amber-700',
    accentText: 'text-amber-700 dark:text-amber-400',
    softBadge: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25',
    subText: 'text-amber-100/90',
  },
  {
    gradient: 'from-[#115E59] via-[#0F766E] to-[#0284C7]',
    avatarBg: 'bg-gradient-to-br from-[#115E59] to-[#0284C7] text-white',
    avatarRing: 'border-teal-600',
    accentText: 'text-teal-600 dark:text-teal-400',
    softBadge: 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20',
    subText: 'text-teal-100/90',
  },
  {
    gradient: 'from-[#831843] via-[#9D174D] to-[#BE185D]',
    avatarBg: 'bg-gradient-to-br from-[#831843] to-[#BE185D] text-white',
    avatarRing: 'border-pink-700',
    accentText: 'text-pink-600 dark:text-pink-400',
    softBadge: 'bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-500/20',
    subText: 'text-pink-100/90',
  },
];

function pickDynamicPalette(key: string) {
  return DYNAMIC_PALETTE[hashString(key.toLowerCase()) % DYNAMIC_PALETTE.length];
}

export const USER_TIER_THEMES: Record<ManagedUserProfile['tier'], ProfileTheme> = {
  CONSUMER: {
    label: 'Consumer Account',
    gradient: 'from-[#0F3D6E] via-[#0B57D0] to-[#1D4ED8]',
    avatarBg: 'bg-gradient-to-br from-[#0F3D6E] to-[#1D4ED8] text-white',
    avatarRing: 'border-blue-600',
    accentText: 'text-blue-600 dark:text-blue-400',
    softBadge: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
    subText: 'text-blue-100/90',
    capabilities: [
      'P2P Instant Transfers',
      'Virtual & Physical Cards',
      'Multi-Currency Wallets',
      'Savings Vaults & Pots',
      'Bill Pay & Mobile Top-Up',
      'QR Merchant Checkout',
      'Biometric Device Binding',
      'Travel FX Rate Lock',
    ],
  },
  BUSINESS: {
    label: 'Business Account',
    gradient: 'from-[#1E3A8A] via-[#3730A3] to-[#4338CA]',
    avatarBg: 'bg-gradient-to-br from-[#1E3A8A] to-[#4338CA] text-white',
    avatarRing: 'border-indigo-600',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    softBadge: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
    subText: 'text-indigo-100/90',
    capabilities: [
      'Commercial Card Issuing',
      'Batch Vendor Payouts',
      'Multi-Currency FX Desk',
      'Invoicing & Receivables',
      'Accounting Ledger Sync',
      'Team Expense Limits',
      'API & Webhook Access',
      'Instant Settlement Rails',
    ],
  },
  ENTERPRISE: {
    label: 'Enterprise Account',
    gradient: 'from-[#3B0764] via-[#581C87] to-[#6D28D9]',
    avatarBg: 'bg-gradient-to-br from-[#3B0764] to-[#6D28D9] text-white',
    avatarRing: 'border-violet-700',
    accentText: 'text-violet-600 dark:text-violet-400',
    softBadge: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
    subText: 'text-violet-100/90',
    capabilities: [
      'Dual-Control Approvals',
      'High-Value Wire Rails',
      'Escrow & Custody Pools',
      'Automated Cash Sweeps',
      'Dedicated FX Liquidity',
      'ISO 20022 Messaging',
      'Role-Based Signer Matrix',
      'Signed Audit Statements',
    ],
  },
  AGENT: {
    label: 'Agent Account',
    gradient: 'from-[#065F46] via-[#047857] to-[#0F766E]',
    avatarBg: 'bg-gradient-to-br from-[#065F46] to-[#0F766E] text-white',
    avatarRing: 'border-emerald-600',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    softBadge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    subText: 'text-emerald-100/90',
    capabilities: [
      'Cash-In Customer Deposits',
      'Cash-Out Withdrawals',
      'Service Float Rebalancing',
      'Commission Settlement',
      'Offline Voucher Clearing',
      'Assisted KYC Onboarding',
      'Bill Pay Collections',
      'Corridor Remittances',
    ],
  },
};

/** Backend-safe resolver for arbitrary user account tiers (seed or live ORBI Core) */
export function resolveUserTierTheme(tier?: string | null): ProfileTheme {
  const norm = (tier || '').trim().toUpperCase();
  if (norm in USER_TIER_THEMES) return USER_TIER_THEMES[norm as ManagedUserProfile['tier']];
  if (/AGENT|KIOSK|FIELD|CASH_POINT/.test(norm)) return { ...USER_TIER_THEMES.AGENT, label: `${humanizeToken(tier)} Account` };
  if (/ENTERPRISE|INSTITUTION|VIP|PLATINUM|SOVEREIGN|CORP/.test(norm)) {
    return { ...USER_TIER_THEMES.ENTERPRISE, label: `${humanizeToken(tier)} Account` };
  }
  if (/BUSINESS|MERCHANT|COMMERCIAL|SME|PRO|TEAM/.test(norm)) {
    return { ...USER_TIER_THEMES.BUSINESS, label: `${humanizeToken(tier)} Account` };
  }
  if (/CONSUMER|PERSONAL|RETAIL|INDIVIDUAL|STANDARD|BASIC/.test(norm)) {
    return { ...USER_TIER_THEMES.CONSUMER, label: `${humanizeToken(tier)} Account` };
  }
  const dynamic = pickDynamicPalette(norm || 'CONSUMER');
  return {
    ...dynamic,
    label: `${humanizeToken(tier, 'Standard')} Account`,
    capabilities: USER_TIER_THEMES.CONSUMER.capabilities,
  };
}

export const ORG_TIER_THEMES: Record<EnterpriseOrg['tier'], ProfileTheme> = {
  INSTITUTIONAL: {
    label: 'Institutional',
    gradient: 'from-[#0F172A] via-[#1E293B] to-[#334155]',
    avatarBg: 'bg-gradient-to-br from-[#0F172A] to-[#334155] text-white',
    avatarRing: 'border-slate-800',
    accentText: 'text-slate-700 dark:text-slate-300',
    softBadge: 'bg-slate-500/12 text-slate-700 dark:text-slate-200 border-slate-500/25',
    subText: 'text-slate-200/90',
    capabilities: [
      'Safeguarding Custody Accounts',
      'Multi-Signer Quorum Policy',
      'SWIFT & ISO 20022 Wires',
      'Dedicated FX Liquidity Lines',
      'Escrow Pool Orchestration',
      'Automated Liquidity Sweeps',
      'SFTP / API Settlement Bridge',
      'Real-Time Audit Attestation',
    ],
  },
  ENTERPRISE: {
    label: 'Enterprise',
    gradient: 'from-[#312E81] via-[#4338CA] to-[#5B21B6]',
    avatarBg: 'bg-gradient-to-br from-[#312E81] to-[#5B21B6] text-white',
    avatarRing: 'border-indigo-700',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    softBadge: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    subText: 'text-indigo-100/90',
    capabilities: [
      'Multi-Entity Operating Wallets',
      'Payroll & Batch Disbursements',
      'Dual-Control Wire Approvals',
      'Treasury Reserve Vaults',
      'Department Budget Caps',
      'Cross-Border FX Hedging',
      'Maker-Checker Workflows',
      'ERP Ledger Reconciliation',
    ],
  },
  GROWTH: {
    label: 'Growth',
    gradient: 'from-[#115E59] via-[#0F766E] to-[#0284C7]',
    avatarBg: 'bg-gradient-to-br from-[#115E59] to-[#0284C7] text-white',
    avatarRing: 'border-teal-600',
    accentText: 'text-teal-600 dark:text-teal-400',
    softBadge: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
    subText: 'text-teal-100/90',
    capabilities: [
      'Operating & Tax Sub-Wallets',
      'Team Approval Limits',
      'Domestic Instant Payouts',
      'Vendor Bill Automation',
      'Multi-Currency Receiving',
      'Card & Spend Controls',
      'Webhook Event Streams',
      'Monthly Statement Exports',
    ],
  },
};

/** Backend-safe resolver for arbitrary organization tiers */
export function resolveOrgTierTheme(tier?: string | null): ProfileTheme {
  const norm = (tier || '').trim().toUpperCase();
  if (norm in ORG_TIER_THEMES) return ORG_TIER_THEMES[norm as EnterpriseOrg['tier']];
  if (/INSTITUTION|BANK|GOV|SOVEREIGN|LICENSED|CUSTODY/.test(norm)) {
    return { ...ORG_TIER_THEMES.INSTITUTIONAL, label: humanizeToken(tier) };
  }
  if (/ENTERPRISE|CORP|HOLDING|GROUP|GLOBAL/.test(norm)) {
    return { ...ORG_TIER_THEMES.ENTERPRISE, label: humanizeToken(tier) };
  }
  if (/GROWTH|SME|STARTUP|NGO|MID/.test(norm)) {
    return { ...ORG_TIER_THEMES.GROWTH, label: humanizeToken(tier) };
  }
  const dynamic = pickDynamicPalette(norm || 'GROWTH');
  return {
    ...dynamic,
    label: humanizeToken(tier, 'Organization'),
    capabilities: ORG_TIER_THEMES.GROWTH.capabilities,
  };
}

const DEFAULT_MERCHANT_CAPS = [
  'Card Acquiring',
  'Instant Settlements',
  'Multi-Currency Wallets',
  'API & Webhooks',
  'Refunds & Reversals',
  'Escrow Holds',
  'Batch Payouts',
  'Dispute Shield',
];

/** Dynamic merchant color identity based on real business category from backend */
export function resolveMerchantCategoryTheme(category?: string | null): ProfileTheme {
  const raw = (category || '').trim();
  const norm = raw.toUpperCase();

  if (/TRAVEL|HOTEL|HOSPITALITY|AIRLINE|FOOD|RESTAURANT|CAFE|TOUR/.test(norm)) {
    return {
      label: raw || 'Hospitality',
      gradient: 'from-[#78350F] via-[#B45309] to-[#D97706]',
      avatarBg: 'bg-gradient-to-br from-[#78350F] to-[#D97706] text-white',
      avatarRing: 'border-amber-600',
      accentText: 'text-amber-700 dark:text-amber-400',
      softBadge: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
      subText: 'text-amber-100/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }
  if (/HEALTH|PHARM|MEDIC|CLINIC|WELLNESS|EDU|SCHOOL|UNIV|AGRI/.test(norm)) {
    return {
      label: raw || 'Healthcare & Services',
      gradient: 'from-[#065F46] via-[#047857] to-[#0D9488]',
      avatarBg: 'bg-gradient-to-br from-[#065F46] to-[#0D9488] text-white',
      avatarRing: 'border-emerald-600',
      accentText: 'text-emerald-700 dark:text-emerald-400',
      softBadge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      subText: 'text-emerald-100/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }
  if (/TECH|SAAS|SOFTWARE|DIGITAL|TELECOM|CLOUD|MEDIA|GAMING/.test(norm)) {
    return {
      label: raw || 'Digital & SaaS',
      gradient: 'from-[#312E81] via-[#4338CA] to-[#6D28D9]',
      avatarBg: 'bg-gradient-to-br from-[#312E81] to-[#6D28D9] text-white',
      avatarRing: 'border-violet-600',
      accentText: 'text-violet-700 dark:text-violet-400',
      softBadge: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
      subText: 'text-violet-100/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }
  if (/LOGISTIC|SHIPPING|FREIGHT|IMPORT|EXPORT|TRADE|ENERGY|UTILITY|TRANSPORT|AUTO/.test(norm)) {
    return {
      label: raw || 'Trade & Logistics',
      gradient: 'from-[#115E59] via-[#0F766E] to-[#0284C7]',
      avatarBg: 'bg-gradient-to-br from-[#115E59] to-[#0284C7] text-white',
      avatarRing: 'border-teal-600',
      accentText: 'text-teal-700 dark:text-teal-400',
      softBadge: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
      subText: 'text-teal-100/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }
  if (/FINANC|INSUR|BANK|REMIT|CRYPTO|EXCHANGE|BROKER|WEALTH/.test(norm)) {
    return {
      label: raw || 'Financial Services',
      gradient: 'from-[#0F172A] via-[#1E293B] to-[#334155]',
      avatarBg: 'bg-gradient-to-br from-[#0F172A] to-[#334155] text-white',
      avatarRing: 'border-slate-700',
      accentText: 'text-slate-700 dark:text-slate-300',
      softBadge: 'bg-slate-500/12 text-slate-700 dark:text-slate-200 border-slate-500/25',
      subText: 'text-slate-200/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }
  if (/RETAIL|COMMERCE|SHOP|STORE|FASHION|MARKET|ELECTRONICS/.test(norm)) {
    return {
      label: raw || 'Retail & E-Commerce',
      gradient: 'from-[#0B3D91] via-[#0B57D0] to-[#3730A3]',
      avatarBg: 'bg-gradient-to-br from-[#0B57D0] to-[#3730A3] text-white',
      avatarRing: 'border-blue-600',
      accentText: 'text-blue-600 dark:text-blue-400',
      softBadge: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25',
      subText: 'text-blue-100/90',
      capabilities: DEFAULT_MERCHANT_CAPS,
    };
  }

  const dynamic = pickDynamicPalette(norm || 'MERCHANT');
  return {
    ...dynamic,
    label: raw || 'Commercial Merchant',
    capabilities: DEFAULT_MERCHANT_CAPS,
  };
}

const DEFAULT_AGENT_CAPS = [
  'Cash-In Deposits',
  'Cash-Out Withdrawals',
  'Float Rebalancing',
  'Commission Payouts',
  'Offline Voucher Clearing',
  'KYC Assisted Onboarding',
  'Bill Pay Collections',
  'Cross-Border Remittance',
];

/** Dynamic agent color identity based on agent tier from backend */
export function resolveAgentTierTheme(tier?: string | null): ProfileTheme {
  const norm = (tier || '').trim().toUpperCase();
  if (/SUPER|MASTER|HUB|REGIONAL|AGGREGATOR/.test(norm)) {
    return {
      label: humanizeToken(tier, 'Super Agent'),
      gradient: 'from-[#064E3B] via-[#047857] to-[#0F766E]',
      avatarBg: 'bg-gradient-to-br from-[#064E3B] to-[#0F766E] text-white',
      avatarRing: 'border-emerald-700',
      accentText: 'text-emerald-700 dark:text-emerald-400',
      softBadge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      subText: 'text-emerald-100/90',
      capabilities: DEFAULT_AGENT_CAPS,
    };
  }
  if (/STANDARD|RETAIL|PARTNER|BRANCH/.test(norm)) {
    return {
      label: humanizeToken(tier, 'Standard Agent'),
      gradient: 'from-[#115E59] via-[#0E7490] to-[#0369A1]',
      avatarBg: 'bg-gradient-to-br from-[#115E59] to-[#0369A1] text-white',
      avatarRing: 'border-cyan-700',
      accentText: 'text-cyan-700 dark:text-cyan-400',
      softBadge: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300 border-cyan-500/25',
      subText: 'text-cyan-100/90',
      capabilities: DEFAULT_AGENT_CAPS,
    };
  }
  if (/KIOSK|MICRO|MOBILE|FIELD|BOOTH|POINT/.test(norm)) {
    return {
      label: humanizeToken(tier, 'Kiosk Agent'),
      gradient: 'from-[#78350F] via-[#B45309] to-[#0F766E]',
      avatarBg: 'bg-gradient-to-br from-[#B45309] to-[#0F766E] text-white',
      avatarRing: 'border-amber-700',
      accentText: 'text-amber-700 dark:text-amber-400',
      softBadge: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
      subText: 'text-amber-100/90',
      capabilities: DEFAULT_AGENT_CAPS,
    };
  }
  const dynamic = pickDynamicPalette(norm || 'AGENT');
  return {
    ...dynamic,
    label: humanizeToken(tier, 'Field Agent'),
    capabilities: DEFAULT_AGENT_CAPS,
  };
}

export const STAFF_ROLE_THEMES: Record<Role, Omit<ProfileTheme, 'capabilities'>> = {
  SUPER_ADMIN: {
    label: 'Executive Control',
    gradient: 'from-[#1E1B4B] via-[#312E81] to-[#4C1D95]',
    avatarBg: 'bg-gradient-to-br from-[#1E1B4B] to-[#4C1D95] text-white',
    avatarRing: 'border-indigo-900',
    accentText: 'text-indigo-600 dark:text-indigo-300',
    softBadge: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    subText: 'text-indigo-100/90',
  },
  ADMIN: {
    label: 'Platform Ops',
    gradient: 'from-[#1E3A8A] via-[#2563EB] to-[#3730A3]',
    avatarBg: 'bg-gradient-to-br from-[#1E3A8A] to-[#3730A3] text-white',
    avatarRing: 'border-blue-700',
    accentText: 'text-blue-600 dark:text-blue-400',
    softBadge: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25',
    subText: 'text-blue-100/90',
  },
  ACCOUNTANT: {
    label: 'Treasury & GL',
    gradient: 'from-[#064E3B] via-[#047857] to-[#0D9488]',
    avatarBg: 'bg-gradient-to-br from-[#064E3B] to-[#0D9488] text-white',
    avatarRing: 'border-emerald-700',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    softBadge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    subText: 'text-emerald-100/90',
  },
  RISK_OFFICER: {
    label: 'Risk & Compliance',
    gradient: 'from-[#78350F] via-[#B45309] to-[#C2410C]',
    avatarBg: 'bg-gradient-to-br from-[#78350F] to-[#C2410C] text-white',
    avatarRing: 'border-amber-700',
    accentText: 'text-amber-700 dark:text-amber-400',
    softBadge: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
    subText: 'text-amber-100/90',
  },
  FRAUD: {
    label: 'Fraud Operations',
    gradient: 'from-[#7F1D1D] via-[#B91C1C] to-[#C2410C]',
    avatarBg: 'bg-gradient-to-br from-[#7F1D1D] to-[#C2410C] text-white',
    avatarRing: 'border-red-700',
    accentText: 'text-red-600 dark:text-red-400',
    softBadge: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/25',
    subText: 'text-red-100/90',
  },
  CUSTOMER_CARE: {
    label: 'Customer Care',
    gradient: 'from-[#0C4A6E] via-[#0369A1] to-[#0284C7]',
    avatarBg: 'bg-gradient-to-br from-[#0C4A6E] to-[#0284C7] text-white',
    avatarRing: 'border-sky-700',
    accentText: 'text-sky-600 dark:text-sky-400',
    softBadge: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
    subText: 'text-sky-100/90',
  },
  IT: {
    label: 'Infrastructure',
    gradient: 'from-[#0F172A] via-[#1E3A5F] to-[#0E7490]',
    avatarBg: 'bg-gradient-to-br from-[#0F172A] to-[#0E7490] text-white',
    avatarRing: 'border-cyan-800',
    accentText: 'text-cyan-700 dark:text-cyan-400',
    softBadge: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300 border-cyan-500/25',
    subText: 'text-cyan-100/90',
  },
  AUDIT: {
    label: 'Internal Audit',
    gradient: 'from-[#334155] via-[#475569] to-[#64748B]',
    avatarBg: 'bg-gradient-to-br from-[#334155] to-[#64748B] text-white',
    avatarRing: 'border-slate-600',
    accentText: 'text-slate-700 dark:text-slate-300',
    softBadge: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
    subText: 'text-slate-100/90',
  },
  HUMAN_RESOURCE: {
    label: 'People & Access',
    gradient: 'from-[#4C1D95] via-[#6D28D9] to-[#7E22CE]',
    avatarBg: 'bg-gradient-to-br from-[#4C1D95] to-[#7E22CE] text-white',
    avatarRing: 'border-purple-700',
    accentText: 'text-purple-600 dark:text-purple-400',
    softBadge: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/25',
    subText: 'text-purple-100/90',
  },
  MARKETING: {
    label: 'Communications',
    gradient: 'from-[#831843] via-[#9D174D] to-[#BE185D]',
    avatarBg: 'bg-gradient-to-br from-[#831843] to-[#BE185D] text-white',
    avatarRing: 'border-pink-700',
    accentText: 'text-pink-600 dark:text-pink-400',
    softBadge: 'bg-pink-500/12 text-pink-700 dark:text-pink-300 border-pink-500/25',
    subText: 'text-pink-100/90',
  },
};

/** Backend-safe resolver for arbitrary staff RBAC role names */
export function resolveStaffRoleTheme(role?: string | null): Omit<ProfileTheme, 'capabilities'> {
  const norm = (role || '').trim().toUpperCase();
  if (norm in STAFF_ROLE_THEMES) return STAFF_ROLE_THEMES[norm as Role];
  if (/SUPER|OWNER|ROOT|EXEC/.test(norm)) return STAFF_ROLE_THEMES.SUPER_ADMIN;
  if (/ADMIN|OPS|MANAGER/.test(norm)) return STAFF_ROLE_THEMES.ADMIN;
  if (/FINANCE|TREASURY|ACCOUNT|CFO|LEDGER/.test(norm)) return STAFF_ROLE_THEMES.ACCOUNTANT;
  if (/RISK|COMPLI|AML|KYC/.test(norm)) return STAFF_ROLE_THEMES.RISK_OFFICER;
  if (/FRAUD|SECURITY|SECOPS|TRUST/.test(norm)) return STAFF_ROLE_THEMES.FRAUD;
  if (/CARE|SUPPORT|CS|AGENT|HELPDESK/.test(norm)) return STAFF_ROLE_THEMES.CUSTOMER_CARE;
  if (/IT|ENG|INFRA|DEVOPS|SRE|TECH/.test(norm)) return STAFF_ROLE_THEMES.IT;
  if (/AUDIT|LEGAL/.test(norm)) return STAFF_ROLE_THEMES.AUDIT;
  if (/HR|PEOPLE|TALENT/.test(norm)) return STAFF_ROLE_THEMES.HUMAN_RESOURCE;
  if (/MARKET|COMMS|GROWTH|BRAND/.test(norm)) return STAFF_ROLE_THEMES.MARKETING;
  return { ...pickDynamicPalette(norm || 'STAFF'), label: humanizeToken(role, 'Operator') };
}

/** Semantic color system for ALL banking/actor activity types (seed or live backend strings) */
export function resolveActivityVisual(kind?: string | null, direction?: string | null): ActivityVisual {
  const norm = (kind || '').trim().toUpperCase();
  const dir = (direction || '').trim().toUpperCase();

  if (/CHARGEBACK|DISPUTE|REVERS|REFUND|FAIL|HOLD|CLAWBACK|SEIZE|FREEZE/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Hold / Reversal'),
      badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
      amountClass: 'text-rose-600 dark:text-rose-400',
      iconBgClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
      category: 'risk',
    };
  }
  if (/FX|SWAP|CONVERT|EXCHANGE/.test(norm)) {
    return {
      label: humanizeToken(kind, 'FX Exchange'),
      badgeClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
      amountClass: 'text-violet-600 dark:text-violet-400',
      iconBgClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
      category: 'fx',
    };
  }
  if (/DEPOSIT|CASH_IN|FLOAT_TOPUP|TOPUP|FUNDING|CREDIT|INFLOW|PAYIN/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Deposit'),
      badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      amountClass: 'text-emerald-600 dark:text-emerald-400',
      iconBgClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
      category: 'inflow',
    };
  }
  if (/WITHDRAW|CASH_OUT|FLOAT_RECLAIM|RECLAIM|PAYOUT|SETTLE|DEBIT|OUTFLOW|DISBURSE/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Payout'),
      badgeClass: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
      amountClass: 'text-amber-700 dark:text-amber-400',
      iconBgClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
      category: 'outflow',
    };
  }
  if (/FEE|COMMISSION|TAX|LEVY|DUTY|VAT|STAMP/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Fee / Commission'),
      badgeClass: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300 border-cyan-500/25',
      amountClass: 'text-cyan-700 dark:text-cyan-400',
      iconBgClass: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400',
      category: 'fee',
    };
  }
  if (/CHECKOUT|CARD|POS|PURCHASE|INVOICE|BILL|MERCHANT/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Commerce'),
      badgeClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
      amountClass: 'text-indigo-600 dark:text-indigo-400',
      iconBgClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
      category: 'commerce',
    };
  }
  if (/STAK|YIELD/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Staking'),
      badgeClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
      amountClass: 'text-violet-600 dark:text-violet-400',
      iconBgClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
      category: 'fx',
    };
  }
  if (/VAULT_SHIFT|FUNGU|MEZANI|POT|GOAL|PAYSAFE/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Vault Shift'),
      badgeClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
      amountClass: 'text-teal-600 dark:text-teal-400',
      iconBgClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400',
      category: 'transfer',
    };
  }
  if (/TRANSFER|P2P|WALLET_ADJUST|INTERNAL|SWEEP|REBALANCE/.test(norm)) {
    return {
      label: humanizeToken(kind, 'Transfer'),
      badgeClass: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
      amountClass: 'text-sky-600 dark:text-sky-400',
      iconBgClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
      category: 'transfer',
    };
  }

  // Fallback uses direction hint so unknown backend activity kinds remain semantically colored
  if (dir === 'IN') {
    return {
      label: humanizeToken(kind, 'Credit'),
      badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      amountClass: 'text-emerald-600 dark:text-emerald-400',
      iconBgClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
      category: 'inflow',
    };
  }
  if (dir === 'OUT') {
    return {
      label: humanizeToken(kind, 'Debit'),
      badgeClass: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
      amountClass: 'text-amber-700 dark:text-amber-400',
      iconBgClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
      category: 'outflow',
    };
  }
  return {
    label: humanizeToken(kind, 'Activity'),
    badgeClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
    amountClass: 'text-[var(--color-orbi-text)]',
    iconBgClass: 'bg-slate-500/12 text-[var(--color-orbi-text-secondary)]',
    category: 'neutral',
  };
}

export function resolveStatusDotClass(status?: string | null): string {
  const norm = (status || '').trim().toUpperCase();
  if (/ACTIVE|VERIFIED|APPROVED|SETTLED|HEALTHY|OPEN_OK|LIVE/.test(norm)) return 'bg-emerald-400';
  if (/PENDING|REVIEW|INVITED|PAUSED|WAIT|DRAFT|IN_PROGRESS/.test(norm)) return 'bg-amber-400';
  return 'bg-rose-400';
}

export interface PermissionModuleDef {
  id: string;
  label: string;
  permissions: Permission[];
}

export const PERMISSION_MODULES: PermissionModuleDef[] = [
  { id: 'users', label: 'User Directory & Lookup', permissions: ['user.read'] },
  { id: 'user-write', label: 'Edit User Profiles & Limits', permissions: ['user.update', 'admin.user.manage'] },
  { id: 'user-freeze', label: 'Freeze / Suspend Accounts', permissions: ['user.freeze', 'admin.freeze'] },
  { id: 'wallets', label: 'Wallet Inspection', permissions: ['wallet.read'] },
  { id: 'wallet-move', label: 'Credit / Debit Wallets', permissions: ['wallet.credit', 'wallet.debit'] },
  { id: 'tx-view', label: 'Transactions & Tracing', permissions: ['transaction.view'] },
  { id: 'tx-verify', label: 'Verify & Reverse Txns', permissions: ['transaction.verify', 'transaction.reverse'] },
  { id: 'ledger', label: 'General Ledger Access', permissions: ['ledger.read', 'ledger.write'] },
  { id: 'recon', label: 'Reconciliation Engine', permissions: ['reconciliation.read', 'reconciliation.run'] },
  { id: 'approvals', label: 'Dual-Control Approvals', permissions: ['admin.approve'] },
  { id: 'kyc', label: 'KYC & Document Review', permissions: ['kyc.review', 'document.review'] },
  { id: 'devices', label: 'Device Trust Management', permissions: ['device.read', 'device.trust.manage'] },
  { id: 'audit', label: 'Immutable Audit Trail', permissions: ['admin.audit.read'] },
  { id: 'staff', label: 'Staff & RBAC Admin', permissions: ['staff.read', 'staff.write'] },
  { id: 'orgs', label: 'Institutional Accounts', permissions: ['institutional_account.read', 'institutional_account.write'] },
  { id: 'fx', label: 'FX & Commission Config', permissions: ['config.fx.read', 'config.fx.write', 'config.commissions.read'] },
  { id: 'providers', label: 'Provider Routing & Infra', permissions: ['provider.read', 'provider.write', 'provider_routing.write'] },
  { id: 'merchants', label: 'Merchants & Settlements', permissions: ['merchant.read', 'merchant.settlement'] },
  { id: 'agents', label: 'Agent Cash & Float Ops', permissions: ['agent.cash.deposit', 'agent.cash.withdraw', 'agent.float.manage'] },
  { id: 'login-announcements', label: 'Login Announcements', permissions: ['portal.announcements.read', 'portal.announcements.write'] },
];

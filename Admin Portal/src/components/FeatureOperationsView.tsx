import React from 'react';
import { ArrowUpRight, Banknote, Boxes, Building2, ChartNoAxesCombined, Fingerprint, Landmark, MessageSquareText, Network, ShieldCheck, SlidersHorizontal, WalletCards } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ViewState } from '../types';

type Feature = {
  name: string;
  swahili: string;
  description: string;
  control: string;
  view: ViewState;
  permission?: Parameters<ReturnType<typeof useAuth>['hasPermission']>[0];
  roles?: string[];
  Icon: React.ComponentType<{ className?: string }>;
};

const features: Feature[] = [
  { name: 'Mezani', swahili: 'Malengo na akiba', description: 'Platform-wide goals, protected money and allocation-rule visibility.', control: 'Read model and wealth governance', view: 'wealth', roles: ['ADMIN', 'SUPER_ADMIN', 'AUDIT', 'ACCOUNTANT', 'RISK_OFFICER'], Icon: ChartNoAxesCombined },
  { name: 'Fungu', swahili: 'Shared pots', description: 'Collaborative pots, governance status, balances and operational exceptions.', control: 'Wealth operations', view: 'wealth', roles: ['ADMIN', 'SUPER_ADMIN', 'AUDIT', 'ACCOUNTANT', 'RISK_OFFICER'], Icon: WalletCards },
  { name: 'Bajeti', swahili: 'Bill reserves and shared budgets', description: 'Protected bill reserves, shared budget controls and allocation policy.', control: 'Wealth operations', view: 'wealth', roles: ['ADMIN', 'SUPER_ADMIN', 'AUDIT', 'ACCOUNTANT', 'RISK_OFFICER'], Icon: Landmark },
  { name: 'Huduma', swahili: 'Service access', description: 'Merchant, agent, organization and service-role request approval.', control: 'Service access review', view: 'service-actors', permission: 'service_access.review', Icon: Boxes },
  { name: 'Miamala', swahili: 'Money movement', description: 'Transaction investigation, holds, ledger context, audit and reversal workflows.', control: 'Transaction controls', view: 'transactions', permission: 'transaction.view', Icon: Banknote },
  { name: 'Partners', swahili: 'Providers and routing', description: 'Provider readiness, rails, fee configuration and controlled routing change.', control: 'Preview before commit', view: 'providers', permission: 'provider.read', Icon: Network },
  { name: 'Identity', swahili: 'KYC and recovery cases', description: 'Identity queue with auditable cancellation/rejection only—no manual verification bypass.', control: 'Identity case workflow', view: 'identity-cases', roles: ['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT', 'RISK_OFFICER'], Icon: Fingerprint },
  { name: 'Risk', swahili: 'Compliance and fraud', description: 'Operational risk, audit trail, privacy-limited geodata and compliance signals.', control: 'Risk investigation', view: 'risk', permission: 'admin.audit.read', Icon: ShieldCheck },
  { name: 'Communication', swahili: 'Notifications and support', description: 'Approved templates, staff messaging and customer support case workflows.', control: 'Messaging governance', view: 'messaging', permission: 'user.read', Icon: MessageSquareText },
  { name: 'Platform', swahili: 'Configuration and operations', description: 'FX policy, fees, reconciliation and configuration changes through controlled review.', control: 'Operational configuration', view: 'config-studio', roles: ['SUPER_ADMIN', 'ADMIN', 'IT'], Icon: SlidersHorizontal },
  { name: 'Business', swahili: 'Merchants, agents and organizations', description: 'Settlement reports, floats, commission disputes and organization limits.', control: 'B2B operations', view: 'service-actors', permission: 'merchant.read', Icon: Building2 },
];

export function FeatureOperationsView({ onNavigate }: { onNavigate: (view: ViewState) => void }) {
  const { hasPermission, session } = useAuth();
  const isAllowed = (feature: Feature) => {
    if (feature.roles?.includes(session?.role || '')) return true;
    return feature.permission ? hasPermission(feature.permission) : false;
  };
  const accessible = features.filter(isAllowed);

  return <div className="mx-auto max-w-7xl space-y-6 pb-12">
    <header className="rounded-3xl border border-[var(--color-orbi-border)] bg-[linear-gradient(125deg,#0B315B,#0E5AA7_55%,#F5F8FC_55%)] p-7 text-white shadow-[0_18px_60px_rgba(14,90,167,.18)] lg:p-9">
      <p className="text-[10px] font-bold uppercase tracking-[.2em] text-blue-100">ORBI Control Plane</p>
      <div className="mt-4 flex flex-col justify-between gap-5 lg:flex-row lg:items-end"><div><h1 className="font-display text-3xl font-semibold tracking-tight lg:text-4xl">Feature Operations</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-blue-50">One governed entry point for every ORBI capability. A feature is shown only when your staff role has an authorised Core-backed operational surface.</p></div><div className="rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-sm"><span className="font-mono text-2xl font-semibold">{accessible.length}</span><span className="ml-2 text-blue-100">accessible controls</span></div></div>
    </header>
    <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{accessible.map((feature) => <article key={feature.name} className="group rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--color-orbi-accent)]/35 hover:shadow-lg"><div className="flex items-start justify-between gap-3"><div className="rounded-xl bg-[var(--color-orbi-accent-glow)] p-3 text-[var(--color-orbi-accent)]"><feature.Icon className="h-5 w-5" /></div><button onClick={() => onNavigate(feature.view)} className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-orbi-border)] px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)] transition-colors hover:bg-[var(--color-orbi-accent-glow)]">Open <ArrowUpRight className="h-3.5 w-3.5" /></button></div><h2 className="mt-5 font-display text-lg font-semibold text-[var(--color-orbi-text)]">{feature.name}</h2><p className="mt-1 text-xs font-semibold uppercase tracking-widest text-[var(--color-orbi-accent)]">{feature.swahili}</p><p className="mt-3 min-h-12 text-sm leading-6 text-[var(--color-orbi-text-muted)]">{feature.description}</p><div className="mt-5 border-t border-[var(--color-orbi-border)] pt-3 text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{feature.control}</div></article>)}</section>
    <p className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4 text-xs leading-5 text-[var(--color-orbi-text-muted)]">A Control Portal is not a back door: it cannot edit balances directly, bypass settlement, mark KYC verified, or enable an unready provider. Every financial or security-critical decision remains validated and audited by ORBI Core.</p>
  </div>;
}

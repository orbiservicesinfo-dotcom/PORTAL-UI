import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpenCheck,
  Building2,
  ClipboardCheck,
  FileSearch,
  Fingerprint,
  Globe2,
  Landmark,
  MessageSquareText,
  Network,
  Scale,
  ServerCog,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
  WalletCards,
} from 'lucide-react';
import type { ViewState } from '../types';
import { ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import { PageHeader, SegmentedTabs, TableSearchInput } from './ui/Primitives';

type DomainGroup = 'ALL' | 'Banking' | 'Compliance' | 'Operations';

interface ControlSurface {
  title: string;
  domain: string;
  group: Exclude<DomainGroup, 'ALL'>;
  description: string;
  view: ViewState;
  icon: React.ComponentType<{ className?: string }>;
}

const SURFACES: ControlSurface[] = [
  { title: 'Approvals & Exceptions', domain: 'Dual Control', group: 'Compliance', description: 'Maker–checker inbox for treasury withdrawals, reconciliation breaks, and critical actions.', view: 'approvals', icon: ClipboardCheck },
  { title: 'Financial Analysis', domain: 'Evaluations', group: 'Banking', description: 'Margin evaluations, rail cost efficiency, safeguarding mix, and FX stress testing.', view: 'analytics', icon: BarChart3 },
  { title: 'General Ledger', domain: 'Double-Entry', group: 'Banking', description: 'Chart of accounts, balanced journal posting, trial balance, P&L, and balance sheet.', view: 'accounting', icon: BookOpenCheck },
  { title: 'Treasury Accounts', domain: 'Liquidity', group: 'Banking', description: 'FedNow, SEPA RT1, Paysafe float, FX Nostro, and controlled fund/payout/refund flows.', view: 'treasury', icon: Landmark },
  { title: 'FX Treasury Desk', domain: 'Markets', group: 'Banking', description: 'Multi-currency corridors, buy/sell spread bps, exposure caps, and provider health.', view: 'fx-desk', icon: Globe2 },
  { title: 'Escrow & Disputes', domain: 'Safeguarding', group: 'Banking', description: 'Contract state machine for holds, acceptances, releases, refunds, and dispute notes.', view: 'escrow', icon: Scale },
  { title: 'Money Movement', domain: 'Payments', group: 'Banking', description: 'Transaction lookup, ledger legs, holds, audits, and controlled reversals.', view: 'transactions', icon: Banknote },
  { title: 'Users & Profiles', domain: 'Accounts', group: 'Operations', description: 'Customer wallets, account activity, trusted devices, KYC verification, and RBAC freezes.', view: 'users', icon: Users },
  { title: 'Organizations', domain: 'B2B Governance', group: 'Operations', description: 'Institutional limits, treasury policies, recovery, and reactivation cases.', view: 'enterprise', icon: Building2 },
  { title: 'Wealth & Shared Pots', domain: 'Savings', group: 'Banking', description: 'Goals, shared pots, bill reserves, and allocation rule oversight.', view: 'wealth', icon: WalletCards },
  { title: 'Document Review', domain: 'KYC / KYB', group: 'Compliance', description: 'Side-by-side identity, incorporation, and tax document verification desk.', view: 'documents', icon: FileSearch },
  { title: 'Identity Cases', domain: 'Compliance', group: 'Compliance', description: 'Audited case rejections and cancellations with immutable reason codes.', view: 'identity-cases', icon: Fingerprint },
  { title: 'Audit Exports', domain: 'Assurance', group: 'Compliance', description: 'SHA-256 signed regulatory evidence packages and anomaly triage.', view: 'audit-exports', icon: ShieldCheck },
  { title: 'Provider Routing', domain: 'Connectivity', group: 'Operations', description: 'Rail routing priorities, partner readiness, and failover configuration.', view: 'providers', icon: Network },
  { title: 'Offline Gateway', domain: 'Field Rails', group: 'Operations', description: 'USSD, agent cash-in codes, vouchers, and bank slip confirmation queue.', view: 'offline-gateway', icon: Smartphone },
  { title: 'Messaging Center', domain: 'Comms', group: 'Operations', description: 'Template previews, audience targeting, and audited broadcast notifications.', view: 'messaging', icon: MessageSquareText },
  { title: 'Config Studio', domain: 'Platform', group: 'Operations', description: 'Partner banks, rail capabilities, FX policies, and preview-before-commit controls.', view: 'config-studio', icon: SlidersHorizontal },
  { title: 'DR Runbooks', domain: 'Resilience', group: 'Operations', description: 'Approval-gated backups, restore drills, deployments, and KMS key rotations.', view: 'ops-runbooks', icon: ServerCog },
];

export function FeatureOperationsView({ onNavigate }: { onNavigate: (view: ViewState) => void }) {
  const [group, setGroup] = useState<DomainGroup>('ALL');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SURFACES.filter((item) => {
      if (group !== 'ALL' && item.group !== group) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [group, search]);

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Control Map"
        subtitle="Filter and launch any banking, compliance, or infrastructure workspace in one place."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="controlMapFilter"
          value={group}
          onChange={setGroup}
          tabs={[
            { value: 'ALL', label: 'All', count: SURFACES.length },
            { value: 'Banking', label: 'Banking', count: SURFACES.filter((s) => s.group === 'Banking').length },
            { value: 'Compliance', label: 'Compliance', count: SURFACES.filter((s) => s.group === 'Compliance').length },
            { value: 'Operations', label: 'Operations', count: SURFACES.filter((s) => s.group === 'Operations').length },
          ]}
        />
        <TableSearchInput value={search} onChange={setSearch} placeholder="Filter workspaces…" />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] py-16 text-center text-sm text-[var(--color-orbi-text-muted)]">
          No workspaces match “{search}”.
        </div>
      ) : (
        <StaggerGroup key={`${group}-${search}`} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4" stagger={0.03}>
          {filtered.map((item) => {
            const Icon = item.icon;
            return (
              <StaggerItem key={item.title}>
                <motion.button
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.16, ease: ORBI_EASE }}
                  onClick={() => onNavigate(item.view)}
                  className="group w-full h-full text-left rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 hover:border-[var(--color-orbi-accent)]/45 hover:bg-[var(--color-orbi-surface-elevated)]/60 transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-8 h-8 rounded-xl bg-[var(--color-orbi-accent-glow)] flex items-center justify-center text-[var(--color-orbi-accent)]">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">{item.domain}</span>
                    </div>
                    <h2 className="mt-4 text-sm font-semibold text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)] transition-colors">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)]">
                    Open <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </motion.button>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      )}
    </div>
  );
}

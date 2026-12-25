import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, Building2, Gauge, HandCoins, Loader2, RefreshCw, Scale, Search, ShieldCheck, Store, Users } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { normalizeTransaction, normalizeWallet, toArray } from '../lib/normalizers';

type ActorTab = 'merchants' | 'agents' | 'service-access' | 'b2b-ops';

const normalizeActor = (row: any, kind: 'merchant' | 'agent') => ({
  id: String(row.id ?? row.account_id ?? row.merchant_id ?? row.agent_id ?? row.user_id ?? `${kind}-unknown`),
  name: String(row.name ?? row.business_name ?? row.display_name ?? row.full_name ?? row.email ?? `${kind} actor`),
  email: String(row.email ?? row.contact_email ?? row.phone ?? 'not-provided'),
  status: String(row.status ?? row.account_status ?? 'ACTIVE').toUpperCase(),
  country: String(row.country ?? row.country_code ?? row.countryCode ?? 'GLOBAL').toUpperCase(),
  category: String(row.category ?? row.category_name ?? row.business_category ?? kind).toUpperCase(),
  createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
});

const normalizeRequest = (row: any) => ({
  id: String(row.id ?? row.request_id ?? row.service_access_id ?? 'request-unknown'),
  actorId: String(row.actor_id ?? row.user_id ?? row.customer_id ?? row.requester_id ?? 'unknown'),
  actorType: String(row.actor_type ?? row.registry_type ?? row.request_type ?? 'SERVICE').toUpperCase(),
  status: String(row.status ?? row.review_status ?? 'PENDING').toUpperCase(),
  requestedRole: String(row.requested_role ?? row.service_role ?? row.service_type ?? 'MERCHANT').toUpperCase(),
  createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
});

const EmptyState = ({ label }: { label: string }) => (
  <div className="rounded-xl border border-dashed border-[var(--color-orbi-border)] px-4 py-8 text-center text-xs text-[var(--color-orbi-text-muted)]">
    {label}
  </div>
);

export function ServiceActorsView() {
  const { hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState<ActorTab>('merchants');
  const [search, setSearch] = useState('');
  const [merchants, setMerchants] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [merchantWallets, setMerchantWallets] = useState<any[]>([]);
  const [agentWallets, setAgentWallets] = useState<any[]>([]);
  const [merchantTxs, setMerchantTxs] = useState<any[]>([]);
  const [agentTxs, setAgentTxs] = useState<any[]>([]);
  const [b2bRisk, setB2bRisk] = useState<any>(null);
  const [settlementReports, setSettlementReports] = useState<any[]>([]);
  const [floatDashboard, setFloatDashboard] = useState<any[]>([]);
  const [commissionDisputes, setCommissionDisputes] = useState<any[]>([]);
  const [organizationLimits, setOrganizationLimits] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canRead = hasPermission('merchant.read') || hasPermission('user.read') || hasPermission('service_access.review');
  const canReview = hasPermission('service_access.review') || hasPermission('admin.user.manage');

  const load = (silent = false) => {
    if (!canRead) return;
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    Promise.all([
      api.commerce.merchants().catch(() => ({ data: [] })),
      api.commerce.agentLookup().catch(() => ({ data: [] })),
      api.admin.serviceAccess.requests().catch(() => ({ data: [] })),
      api.commerce.merchantWallets().catch(() => ({ data: [] })),
      api.commerce.agentWallets().catch(() => ({ data: [] })),
      api.commerce.merchantTransactions().catch(() => ({ data: [] })),
      api.commerce.agentTransactions().catch(() => ({ data: [] })),
      api.admin.b2b.riskDashboard({ days: 30 }).catch(() => ({ data: null })),
      api.admin.b2b.merchantSettlementReports({ limit: 10 }).catch(() => ({ data: [] })),
      api.admin.b2b.agentFloatDashboard({ days: 1 }).catch(() => ({ data: [] })),
      api.admin.b2b.commissionDisputes({ limit: 10 }).catch(() => ({ data: [] })),
      api.admin.b2b.organizationLimits({ limit: 10 }).catch(() => ({ data: [] })),
    ])
      .then(([merchantRes, agentRes, requestRes, merchantWalletRes, agentWalletRes, merchantTxRes, agentTxRes, b2bRiskRes, settlementReportsRes, floatDashboardRes, commissionDisputesRes, organizationLimitsRes]) => {
        setMerchants(toArray(merchantRes).map((row) => normalizeActor(row, 'merchant')));
        setAgents(toArray(agentRes).map((row) => normalizeActor(row, 'agent')));
        setRequests(toArray(requestRes).map(normalizeRequest));
        setMerchantWallets(toArray(merchantWalletRes).map(normalizeWallet));
        setAgentWallets(toArray(agentWalletRes).map(normalizeWallet));
        setMerchantTxs(toArray(merchantTxRes).map(normalizeTransaction));
        setAgentTxs(toArray(agentTxRes).map(normalizeTransaction));
        setB2bRisk((b2bRiskRes as any)?.data || null);
        setSettlementReports(toArray(settlementReportsRes));
        setFloatDashboard(toArray(floatDashboardRes));
        setCommissionDisputes(toArray(commissionDisputesRes));
        setOrganizationLimits(toArray(organizationLimitsRes));
        setError(null);
      })
      .catch((err: any) => {
        setError(err?.message || 'Unable to load service actor data');
      })
      .finally(() => {
        if (silent) setIsRefreshing(false);
        else setIsLoading(false);
      });
  };

  useEffect(() => {
    load();
  }, [canRead]);

  const activeRows = useMemo(() => {
    const rows = activeTab === 'agents' ? agents : activeTab === 'service-access' ? requests : merchants;
    if (!search) return rows;
    return rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  }, [activeTab, agents, merchants, requests, search]);

  const reviewRequest = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const note = window.prompt(`Reason for ${decision.toLowerCase()} service access request ${id}?`);
    if (!note) return;
    await api.admin.serviceAccess.review(id, { decision, review_note: note });
    load(true);
  };

  const openCommissionDispute = async () => {
    const commissionId = window.prompt('Commission ID to dispute?');
    if (!commissionId) return;
    const reason = window.prompt('Reason for commission dispute?');
    if (!reason) return;
    await api.admin.b2b.openCommissionDispute({ commissionId, reason });
    load(true);
  };

  const saveFloatControl = async () => {
    const agentId = window.prompt('Agent ID for float policy?');
    if (!agentId) return;
    const minFloat = window.prompt('Minimum service float amount?', '0');
    const maxFloat = window.prompt('Maximum service float amount? Leave blank for no cap.', '');
    const dailyCashInLimit = window.prompt('Daily cash-in limit? Leave blank for no cap.', '');
    const dailyCashOutLimit = window.prompt('Daily cash-out limit? Leave blank for no cap.', '');
    const reason = window.prompt('Policy reason?');
    if (!reason) return;
    await api.admin.b2b.saveAgentFloatControl({
      agentId,
      minFloat: Number(minFloat || 0),
      maxFloat: maxFloat ? Number(maxFloat) : undefined,
      dailyCashInLimit: dailyCashInLimit ? Number(dailyCashInLimit) : undefined,
      dailyCashOutLimit: dailyCashOutLimit ? Number(dailyCashOutLimit) : undefined,
      reason,
    });
    load(true);
  };

  const generateSettlementReport = async () => {
    const merchantId = window.prompt('Merchant ID for settlement report?');
    if (!merchantId) return;
    const periodEnd = new Date();
    const periodStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await api.admin.b2b.generateMerchantSettlementReport({
      merchantId,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      currency: 'TZS',
    });
    load(true);
  };

  const saveOrganizationLimit = async () => {
    const organizationId = window.prompt('Organization ID?');
    if (!organizationId) return;
    const maxAmountPerTx = window.prompt('Max amount per transaction?', '');
    const dailyLimit = window.prompt('Daily organization limit?', '');
    const makerCheckerThreshold = window.prompt('Maker-checker threshold?', '');
    const reason = window.prompt('Limit policy reason?');
    if (!reason) return;
    await api.admin.b2b.saveOrganizationLimit({
      organizationId,
      maxAmountPerTx: maxAmountPerTx ? Number(maxAmountPerTx) : undefined,
      dailyLimit: dailyLimit ? Number(dailyLimit) : undefined,
      makerCheckerThreshold: makerCheckerThreshold ? Number(makerCheckerThreshold) : undefined,
      reason,
    });
    load(true);
  };

  const metricCard = (label: string, value: string | number, helper: string, Icon: any, tone = 'text-[var(--color-orbi-accent)]') => (
    <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label}</div>
          <div className="mt-3 text-3xl font-light text-[var(--color-orbi-text)]">{value}</div>
          <div className="mt-2 text-xs text-[var(--color-orbi-text-muted)]">{helper}</div>
        </div>
        <Icon className={clsx('w-5 h-5', tone)} />
      </div>
    </div>
  );

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Service Actor Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have permission to view merchant and agent operations.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <div className="p-2 bg-[var(--color-orbi-accent)]/10 rounded-xl border border-[var(--color-orbi-accent)]/20">
              <Building2 className="w-6 h-6 text-[var(--color-orbi-accent)]" />
            </div>
            <span>Merchants, Agents & Service Access</span>
          </h1>
          <p className="text-sm text-[var(--color-orbi-text-muted)] mt-3">
            Manage commercial actors, float wallets, merchant settlement readiness, agent activity, and service access approvals.
          </p>
        </div>
        <button onClick={() => load(true)} className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-bold uppercase tracking-widest flex items-center gap-2">
          <RefreshCw className={clsx('w-4 h-4', isRefreshing && 'animate-spin')} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          ['Merchants', merchants.length, Store, 'text-blue-500'],
          ['Agents', agents.length, HandCoins, 'text-emerald-500'],
          ['Service Requests', requests.filter((item) => item.status === 'PENDING').length, Users, 'text-amber-500'],
          ['Actor Wallets', merchantWallets.length + agentWallets.length, Banknote, 'text-purple-500'],
        ].map(([label, value, Icon, color]) => (
          <div key={label as string} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{label as string}</span>
              <Icon className={clsx('w-5 h-5', color as string)} />
            </div>
            <div className="text-3xl font-light text-[var(--color-orbi-text)]">{value as number}</div>
          </div>
        ))}
      </div>

      <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 border-b border-[var(--color-orbi-border)] bg-black/5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex gap-2">
            {[
              ['merchants', 'Merchants'],
              ['agents', 'Agents'],
              ['service-access', 'Service Access'],
              ['b2b-ops', 'B2B Ops'],
            ].map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab as ActorTab)}
                className={clsx(
                  'px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-widest border transition-colors',
                  activeTab === tab ? 'bg-[var(--color-orbi-accent)] text-black border-[var(--color-orbi-accent)]' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-96">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-orbi-text-muted)]" />
            <input className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl pl-9 pr-4 py-2 text-sm outline-none" placeholder="Search actors, IDs, roles..." value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-[var(--color-orbi-text-muted)]">
            <Loader2 className="w-7 h-7 animate-spin mx-auto mb-3" /> Loading service actor controls...
          </div>
        ) : activeTab === 'b2b-ops' ? (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {metricCard('B2B Risk Score', `${b2bRisk?.riskScore ?? 0}%`, b2bRisk?.status || 'HEALTHY', Gauge, (b2bRisk?.riskScore || 0) >= 60 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-success)]')}
              {metricCard('Merchant Failure', `${b2bRisk?.merchant?.failureRate ?? 0}%`, `${b2bRisk?.merchant?.failed ?? 0}/${b2bRisk?.merchant?.transactions ?? 0} failed`, Store, 'text-blue-500')}
              {metricCard('Agent Failure', `${b2bRisk?.agent?.failureRate ?? 0}%`, `${b2bRisk?.agent?.lockedFloatControls ?? 0} float policies locked/paused`, HandCoins, 'text-emerald-500')}
              {metricCard('Commission Disputes', b2bRisk?.commissions?.disputed ?? commissionDisputes.length, 'Open or in-review commission cases', Scale, 'text-amber-500')}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-orbi-text)]">Merchant Settlement Reports</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">Generated from merchant transaction records; final money truth stays in ledger.</p>
                  </div>
                  <button onClick={generateSettlementReport} className="px-3 py-2 rounded-lg bg-[var(--color-orbi-accent)] text-black text-[10px] font-bold uppercase tracking-widest">Generate</button>
                </div>
                <div className="space-y-3">
                  {settlementReports.length === 0 ? <EmptyState label="No settlement reports generated yet." /> : settlementReports.slice(0, 5).map((report) => (
                    <div key={report.id} className="rounded-xl border border-[var(--color-orbi-border)] p-3">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-mono text-[var(--color-orbi-text)]">{report.currency || 'TZS'} {Number(report.net_amount || 0).toLocaleString()}</span>
                        <span className="text-xs uppercase text-[var(--color-orbi-text-muted)]">{report.status || 'generated'}</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{report.transaction_count || 0} tx • merchant {String(report.merchant_id || '').slice(0, 8)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-orbi-text)]">Agent Float Controls</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">Monitor service float, caps, and cash-in/out pressure by agent.</p>
                  </div>
                  <button onClick={saveFloatControl} className="px-3 py-2 rounded-lg bg-[var(--color-orbi-accent)] text-black text-[10px] font-bold uppercase tracking-widest">Set Policy</button>
                </div>
                <div className="space-y-3">
                  {floatDashboard.length === 0 ? <EmptyState label="No agent float policies configured yet." /> : floatDashboard.slice(0, 5).map((row) => (
                    <div key={row.id} className="rounded-xl border border-[var(--color-orbi-border)] p-3">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-mono text-[var(--color-orbi-text)]">{row.currency || 'TZS'} {Number(row.current_float || 0).toLocaleString()}</span>
                        <span className={clsx('text-xs uppercase font-bold', row.health === 'HEALTHY' ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>{row.health}</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{row.breach_count || 0} breaches • agent {String(row.agent_id || '').slice(0, 8)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-orbi-text)]">Commission Disputes</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">Hold and resolve agent/merchant commission questions before payout.</p>
                  </div>
                  <button onClick={openCommissionDispute} className="px-3 py-2 rounded-lg bg-[var(--color-orbi-accent)] text-black text-[10px] font-bold uppercase tracking-widest">Open</button>
                </div>
                <div className="space-y-3">
                  {commissionDisputes.length === 0 ? <EmptyState label="No commission disputes returned." /> : commissionDisputes.slice(0, 5).map((row) => (
                    <div key={row.id} className="rounded-xl border border-[var(--color-orbi-border)] p-3">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="text-[var(--color-orbi-text)]">{row.reason || 'Commission review'}</span>
                        <span className="text-xs uppercase text-[var(--color-orbi-text-muted)]">{row.status || 'open'}</span>
                      </div>
                      <div className="mt-1 text-xs font-mono text-[var(--color-orbi-text-muted)]">{row.commission_id}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-orbi-text)]">Organization Limits</h3>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">B2B per-transaction, daily, and maker-checker governance.</p>
                  </div>
                  <button onClick={saveOrganizationLimit} className="px-3 py-2 rounded-lg bg-[var(--color-orbi-accent)] text-black text-[10px] font-bold uppercase tracking-widest">Set Limit</button>
                </div>
                <div className="space-y-3">
                  {organizationLimits.length === 0 ? <EmptyState label="No organization limits configured yet." /> : organizationLimits.slice(0, 5).map((row) => (
                    <div key={row.id} className="rounded-xl border border-[var(--color-orbi-border)] p-3">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-mono text-[var(--color-orbi-text)]">{row.currency || 'TZS'} {Number(row.daily_limit || 0).toLocaleString()} daily</span>
                        <span className="text-xs uppercase text-[var(--color-orbi-text-muted)]">{row.status || 'active'}</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">{row.reason || 'Limit policy'} • org {String(row.organization_id || '').slice(0, 8)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : error && activeRows.length === 0 ? (
          <div className="py-20 text-center text-[var(--color-orbi-danger)]">{error}</div>
        ) : (
          <table className="w-full text-left">
            <thead className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] border-b border-[var(--color-orbi-border)]">
              <tr>
                <th className="px-6 py-4">Actor</th>
                <th className="px-6 py-4">Class</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Operations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {activeRows.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-16 text-center text-[var(--color-orbi-text-muted)]">No records returned for this surface.</td></tr>
              ) : activeRows.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                  <td className="px-6 py-5">
                    <div className="font-semibold text-[var(--color-orbi-text)]">{row.name || row.actorId}</div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] font-mono mt-1">{row.email || row.id}</div>
                  </td>
                  <td className="px-6 py-5">
                    <div className="text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">{row.category || row.requestedRole}</div>
                    <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1">{row.country || row.actorType}</div>
                  </td>
                  <td className="px-6 py-5">
                    <span className={clsx('text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5', row.status === 'ACTIVE' || row.status === 'APPROVED' ? 'text-[var(--color-orbi-success)]' : row.status === 'PENDING' ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-danger)]')}>
                      <ShieldCheck className="w-3.5 h-3.5" /> {row.status}
                    </span>
                  </td>
                  <td className="px-6 py-5">
                    {activeTab === 'service-access' && canReview ? (
                      <div className="flex gap-2">
                        <button onClick={() => reviewRequest(row.id, 'APPROVED')} className="px-3 py-1.5 rounded-lg bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border border-[var(--color-orbi-success)]/20 text-[10px] font-bold uppercase">Approve</button>
                        <button onClick={() => reviewRequest(row.id, 'REJECTED')} className="px-3 py-1.5 rounded-lg bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)] border border-[var(--color-orbi-danger)]/20 text-[10px] font-bold uppercase">Reject</button>
                      </div>
                    ) : (
                      <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">
                        {activeTab === 'merchants' ? `${merchantTxs.length} merchant tx / ${merchantWallets.length} wallets` : `${agentTxs.length} agent tx / ${agentWallets.length} wallets`}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error && activeRows.length > 0 && (
          <div className="border-t border-amber-500/20 bg-amber-500/10 px-6 py-3 text-xs font-mono text-amber-300">
            Background service actor refresh is degraded. Showing the last stable actor snapshot.
          </div>
        )}
      </div>
    </div>
  );
}

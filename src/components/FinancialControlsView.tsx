import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Check,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  EmergencyLockScope,
  RailCircuitBreaker,
  ReservePolicy,
  VelocityLimitRule,
} from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { api } from '../lib/api';
import { dispatchCoreMutation, makeIdempotencyKey } from '../lib/coreSync';
import {
  ALL_EMERGENCY_LOCK_SCOPES,
  EMERGENCY_LOCK_SCOPE_META,
} from '../lib/seedControls';
import { useAuth } from '../lib/auth';
import { canExportData, canMutateOperationalAccount, canWriteView } from '../lib/rbac';
import { requestStepUpAuth } from '../lib/securityControls';
import { useTheme } from '../lib/theme';
import { useMaskBalances } from '../lib/displayPrefs';
import { useActionModal } from './ui/ActionModal';
import { AnimatedNumber, ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';
import {
  CopyId,
  downloadCsv,
  ExportButton,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type ControlsTab = 'breakers' | 'velocity' | 'reserves' | 'events';

const SEGMENT_LABELS: Record<VelocityLimitRule['segment'], string> = {
  CONSUMER: 'Retail Consumer',
  BUSINESS: 'Business',
  ENTERPRISE: 'Enterprise Org',
  MERCHANT: 'Merchant',
  AGENT: 'Field Agent',
  FX_DESK: 'FX Desk',
};

const CONTROL_ACTION_MATCHERS = [
  'EMERGENCY_LOCK',
  'CIRCUIT_BREAKER',
  'VELOCITY_LIMIT',
  'RESERVE_POLICY',
  'FINANCIAL_OVERRIDE',
];

export function FinancialControlsView({ initialTab }: { initialTab?: string }) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { theme } = useTheme();
  const balancesHidden = useMaskBalances();
  const { openForm, confirm, toast } = useActionModal();

  const [tab, setTab] = useState<ControlsTab>(() => {
    if (initialTab === 'velocity' || initialTab === 'reserves' || initialTab === 'events') {
      return initialTab;
    }
    return 'breakers';
  });
  const [search, setSearch] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<EmergencyLockScope[]>(
    store.globalLock.affectedScopes.length > 0
      ? store.globalLock.affectedScopes
      : [...ALL_EMERGENCY_LOCK_SCOPES]
  );
  const [redemptionShockPct, setRedemptionShockPct] = useState(12);

  const actor = session?.user.name || 'Operator';
  const role = session?.role || 'ADMIN';
  const canEditControls = canWriteView(session?.role, 'financial-controls');
  const canAdminUnlock = canMutateOperationalAccount(session?.role);
  const canExport = canExportData(session?.role);
  const maskMoney = (formatted: string) => (balancesHidden ? '••••••' : formatted);

  const isDark = theme === 'dark';
  const gridColor = isDark ? 'rgba(148,163,184,0.1)' : '#E5E8EE';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F1520' : '#FFFFFF',
    borderColor: isDark ? 'rgba(148,163,184,0.22)' : '#E5E8EE',
    borderRadius: '12px',
    fontSize: '12px',
    boxShadow: '0 8px 24px rgba(15,23,42,0.12)',
    color: isDark ? '#F1F5F9' : '#0F172A',
  };

  const lock = store.globalLock;

  const summary = useMemo(() => {
    const haltedRails = store.railCircuitBreakers.filter((r) => r.status === 'HALTED').length;
    const throttledRails = store.railCircuitBreakers.filter((r) => r.status === 'THROTTLED').length;
    const totalHourlyPct = store.railCircuitBreakers.reduce((max, r) => {
      const pct = r.hourlyLimitUsd > 0 ? (r.currentHourlyVolumeUsd / r.hourlyLimitUsd) * 100 : 0;
      return Math.max(max, pct);
    }, 0);
    const totalBreaches24h = store.velocityLimits.reduce((s, v) => s + v.breachCount24h, 0);

    const totalAssets = store.glAccounts
      .filter((a) => a.accountClass === 'ASSET')
      .reduce((s, a) => s + a.balance, 0);
    const totalLiabilities = store.glAccounts
      .filter((a) => a.accountClass === 'LIABILITY')
      .reduce((s, a) => s + a.balance, 0);
    const immediateCash = store.glAccounts
      .filter((a) => ['1010', '1020', '1040'].includes(a.code))
      .reduce((s, a) => s + a.balance, 0);
    const fxBuffer = store.glAccounts.find((a) => a.code === '1040')?.balance || 0;
    const merchantPayables = store.glAccounts.find((a) => a.code === '2020')?.balance || 1;
    const chargebackReserve = store.glAccounts.find((a) => a.code === '5030')?.balance || 0;

    const safeguardingPct = totalLiabilities > 0 ? (totalAssets / totalLiabilities) * 100 : 100;
    const lcrPct = totalLiabilities > 0 ? (immediateCash / totalLiabilities) * 100 : 100;
    const chargebackReservePct = (chargebackReserve / merchantPayables) * 100;

    return {
      haltedRails,
      throttledRails,
      totalHourlyPct: Math.round(totalHourlyPct),
      totalBreaches24h,
      totalAssets,
      totalLiabilities,
      immediateCash,
      fxBuffer,
      safeguardingPct,
      lcrPct,
      chargebackReservePct,
    };
  }, [store.railCircuitBreakers, store.velocityLimits, store.glAccounts]);

  const stressSeries = useMemo(() => {
    const shockLevels = [0, 5, 10, 15, 20, 25, 30, 40];
    return shockLevels.map((shock) => {
      const outflow = summary.totalLiabilities * (shock / 100);
      const remainingCash = Math.max(0, summary.immediateCash - outflow);
      const remainingAssets = Math.max(0, summary.totalAssets - outflow);
      const remainingLiab = Math.max(1, summary.totalLiabilities - outflow);
      const stressedSafeguarding = (remainingAssets / remainingLiab) * 100;
      const stressedLcr = (remainingCash / remainingLiab) * 100;
      return {
        label: shock === 0 ? 'Base' : `-${shock}%`,
        shock,
        cashM: Number((remainingCash / 1_000_000).toFixed(2)),
        safeguarding: Number(stressedSafeguarding.toFixed(1)),
        lcr: Number(stressedLcr.toFixed(1)),
      };
    });
  }, [summary]);

  const activeShock = useMemo(() => {
    const outflow = summary.totalLiabilities * (redemptionShockPct / 100);
    const remainingCash = Math.max(0, summary.immediateCash - outflow);
    const remainingAssets = Math.max(0, summary.totalAssets - outflow);
    const remainingLiab = Math.max(1, summary.totalLiabilities - outflow);
    return {
      outflow,
      remainingCash,
      safeguardingPct: (remainingAssets / remainingLiab) * 100,
      lcrPct: (remainingCash / remainingLiab) * 100,
    };
  }, [summary, redemptionShockPct]);

  const filteredBreakers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return store.railCircuitBreakers;
    return store.railCircuitBreakers.filter(
      (r) =>
        r.railName.toLowerCase().includes(q) ||
        r.railCode.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [store.railCircuitBreakers, search]);

  const filteredVelocity = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return store.velocityLimits;
    return store.velocityLimits.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        v.segment.toLowerCase().includes(q)
    );
  }, [store.velocityLimits, search]);

  const controlAuditEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.auditEvents.filter((ev) => {
      const isControl = CONTROL_ACTION_MATCHERS.some((m) => ev.action.includes(m));
      if (!isControl) return false;
      if (!q) return true;
      return (
        ev.action.toLowerCase().includes(q) ||
        (ev.summary || '').toLowerCase().includes(q) ||
        (ev.targetId || '').toLowerCase().includes(q) ||
        ev.actorId.toLowerCase().includes(q)
      );
    });
  }, [store.auditEvents, search]);

  const toggleScope = (scope: EmergencyLockScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleTriggerGlobalLock = async () => {
    if (!canAdminUnlock) {
      toast('Restricted action', 'error', 'Only Admin or Super Admin can activate the Global Emergency Lock.');
      return;
    }
    if (selectedScopes.length === 0) {
      toast('Select at least one scope', 'warning', 'Choose which financial operations should halt.');
      return;
    }

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: 'Activate Global Emergency Lock',
      targetId: 'GLOBAL_LOCK',
      force: true,
    });
    if (!verified) {
      toast('Verification cancelled', 'warning', 'Step-up MFA is required to trigger emergency lockdown.');
      return;
    }

    const res = await confirm({
      title: 'Activate Global Emergency Lock',
      description: `Immediately halts ${selectedScopes.length} selected operational scope(s) across ORBI Node Control until an authorized administrator explicitly unlocks them.`,
      confirmLabel: 'Lock Operations',
      tone: 'danger',
      requireReason: true,
      reasonLabel: 'Incident justification',
      reasonPlaceholder: 'Document security trigger, anomaly ID, or regulatory directive…',
    });
    if (!res.confirmed) return;

    try {
      await dispatchCoreMutation('triggerGlobalLock', () =>
        api.admin.financialControls.triggerGlobalLock(
          { reason: res.reason, affectedScopes: selectedScopes },
          makeIdempotencyKey('global_lock_trigger')
        )
      );
    } catch (error) {
      toast('Emergency lock failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    const incidentRef = bankingActions.triggerGlobalEmergencyLock({
      reason: res.reason,
      scopes: selectedScopes,
      actor,
      role,
    });
    toast(
      `Global Emergency Lock active`,
      'warning',
      `Incident ${incidentRef} recorded. Sensitive payouts and selected rails are halted.`
    );
  };

  const handleUnlockGlobalLock = async () => {
    if (!canAdminUnlock) {
      toast('Restricted action', 'error', 'An authorized Admin or Super Admin must explicitly release the Global Emergency Lock.');
      return;
    }

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: 'Release Global Emergency Lock',
      targetId: lock.incidentRef || 'GLOBAL_LOCK',
      force: true,
    });
    if (!verified) {
      toast('Verification cancelled', 'warning', 'Step-up MFA is required to release the emergency lock.');
      return;
    }

    const form = await openForm({
      title: `Release Lock ${lock.incidentRef || ''}`,
      description: 'Restores halted financial actions. All unlock approvals are written to the immutable audit trail.',
      confirmLabel: 'Authorize Unlock',
      tone: 'primary',
      fields: [
        {
          name: 'reopenRails',
          label: 'Circuit breakers locked by this incident',
          type: 'select',
          defaultValue: 'yes',
          options: [
            { label: 'Restore locked payment rails to Open', value: 'yes' },
            { label: 'Keep payment rails Halted for manual review', value: 'no' },
          ],
        },
        {
          name: 'reason',
          label: 'Post-incident clearance note',
          type: 'textarea',
          required: true,
          placeholder: 'Summarize root-cause clearance and verification checks…',
        },
      ],
    });
    if (!form) return;

    try {
      await dispatchCoreMutation('unlockGlobalLock', () =>
        api.admin.financialControls.unlockGlobalLock(
          { reason: form.reason.trim(), incidentRef: lock.incidentRef },
          makeIdempotencyKey('global_lock_unlock')
        )
      );
    } catch (error) {
      toast('Unlock failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    bankingActions.unlockGlobalEmergencyLock({
      reason: form.reason.trim(),
      reopenRails: form.reopenRails === 'yes',
      actor,
      role,
    });
    toast(
      'Global Emergency Lock released',
      'success',
      `Normal operations restored${form.reopenRails === 'yes' ? ' and locked rails reopened' : ''}.`
    );
  };

  const handleBreakerStatus = async (cb: RailCircuitBreaker, nextStatus: RailCircuitBreaker['status']) => {
    if (!canEditControls) {
      toast('Read-only access', 'error', 'Your role cannot modify rail circuit breakers.');
      return;
    }
    if (cb.status === nextStatus) return;

    const verified = await requestStepUpAuth(openForm, {
      actor,
      role,
      actionLabel: `Set ${cb.railName} to ${nextStatus}`,
      targetId: cb.railCode,
      force: nextStatus === 'HALTED',
    });
    if (!verified) return;

    const res = await confirm({
      title: `${nextStatus === 'HALTED' ? 'Halt' : nextStatus === 'THROTTLED' ? 'Throttle' : 'Open'} ${cb.railName}`,
      description: `Rail ${cb.railCode} transitions from ${cb.status} to ${nextStatus}. Change takes effect immediately and is audited.`,
      confirmLabel: nextStatus === 'HALTED' ? 'Halt Rail' : nextStatus === 'THROTTLED' ? 'Apply Throttle' : 'Reopen Rail',
      tone: nextStatus === 'HALTED' ? 'danger' : nextStatus === 'THROTTLED' ? 'warning' : 'primary',
      requireReason: true,
      reasonLabel: 'Operational reason',
      reasonPlaceholder: 'Enter risk, liquidity, or partner-status rationale…',
    });
    if (!res.confirmed) return;

    try {
      await dispatchCoreMutation('updateRailCircuitBreaker', () =>
        api.admin.financialControls.updateRailCircuitBreaker(cb.id, { status: nextStatus, reason: res.reason })
      );
    } catch (error) {
      toast('Rail update failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    bankingActions.updateRailCircuitBreaker(cb.id, { status: nextStatus }, res.reason, actor, role);
    toast(`${cb.railName} set to ${nextStatus}`, nextStatus === 'HALTED' ? 'warning' : 'success', res.reason);
  };

  const handleEditBreakerLimits = async (cb: RailCircuitBreaker) => {
    if (!canEditControls) return;
    const form = await openForm({
      title: `Adjust Limits — ${cb.railName}`,
      description: `Configure automated velocity alerts and hard caps for ${cb.railCode}.`,
      confirmLabel: 'Save Limits',
      fields: [
        { name: 'perTxLimitUsd', label: 'Single Transaction Cap (USD)', type: 'number', defaultValue: String(cb.perTxLimitUsd), required: true },
        { name: 'hourlyLimitUsd', label: 'Hourly Outflow Cap (USD)', type: 'number', defaultValue: String(cb.hourlyLimitUsd), required: true },
        { name: 'dailyLimitUsd', label: 'Daily Outflow Cap (USD)', type: 'number', defaultValue: String(cb.dailyLimitUsd), required: true },
        { name: 'velocityAlertPct', label: 'Velocity Alert Threshold (%)', type: 'number', defaultValue: String(cb.velocityAlertPct), required: true },
        { name: 'autoHaltThresholdPct', label: 'Auto-Halt Threshold (%)', type: 'number', defaultValue: String(cb.autoHaltThresholdPct), required: true },
        { name: 'reason', label: 'Audit justification', type: 'textarea', required: true },
      ],
    });
    if (!form) return;

    const patch = {
      perTxLimitUsd: Math.max(1, Number(form.perTxLimitUsd)),
      hourlyLimitUsd: Math.max(1, Number(form.hourlyLimitUsd)),
      dailyLimitUsd: Math.max(1, Number(form.dailyLimitUsd)),
      velocityAlertPct: Math.min(100, Math.max(1, Number(form.velocityAlertPct))),
      autoHaltThresholdPct: Math.min(100, Math.max(1, Number(form.autoHaltThresholdPct))),
    };

    try {
      await dispatchCoreMutation('updateRailCircuitBreakerLimits', () =>
        api.admin.financialControls.updateRailCircuitBreaker(cb.id, { ...patch, reason: form.reason.trim() })
      );
    } catch (error) {
      toast('Limit update failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    bankingActions.updateRailCircuitBreaker(cb.id, patch, form.reason.trim(), actor, role);
    toast('Circuit breaker limits updated', 'success', `${cb.railName} thresholds saved.`);
  };

  const handleEditVelocity = async (rule: VelocityLimitRule) => {
    if (!canEditControls) return;
    const form = await openForm({
      title: `Edit Velocity Cap — ${rule.name}`,
      description: 'Changes enforce immediate pre-settlement validation and write an immutable audit entry.',
      confirmLabel: 'Save Policy',
      fields: [
        { name: 'singleTxCap', label: `Single Transaction Cap (${rule.currency})`, type: 'number', defaultValue: String(rule.singleTxCap), required: true },
        { name: 'dailyOutflowCap', label: `Daily Outflow Cap (${rule.currency})`, type: 'number', defaultValue: String(rule.dailyOutflowCap), required: true },
        { name: 'dualControlThresholdUsd', label: 'Dual-Control Trigger (USD eq.)', type: 'number', defaultValue: String(rule.dualControlThresholdUsd), required: true },
        {
          name: 'enforceHardStop',
          label: 'Breach behavior',
          type: 'select',
          defaultValue: rule.enforceHardStop ? 'true' : 'false',
          options: [
            { label: 'Hard stop (reject & flag)', value: 'true' },
            { label: 'Soft alert (queue for review)', value: 'false' },
          ],
        },
        { name: 'reason', label: 'Audit justification', type: 'textarea', required: true },
      ],
    });
    if (!form) return;

    const patch = {
      singleTxCap: Math.max(1, Number(form.singleTxCap)),
      dailyOutflowCap: Math.max(1, Number(form.dailyOutflowCap)),
      dualControlThresholdUsd: Math.max(0, Number(form.dualControlThresholdUsd)),
      enforceHardStop: form.enforceHardStop === 'true',
    };

    try {
      await dispatchCoreMutation('updateVelocityLimit', () =>
        api.admin.financialControls.updateVelocityLimit(rule.id, { ...patch, reason: form.reason.trim() })
      );
    } catch (error) {
      toast('Velocity update failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    bankingActions.updateVelocityLimitRule(rule.id, patch, form.reason.trim(), actor, role);
    toast('Velocity policy updated', 'success', `${rule.name} saved.`);
  };

  const handleToggleVelocityHardStop = async (rule: VelocityLimitRule) => {
    if (!canEditControls) return;
    const next = !rule.enforceHardStop;
    const reason = `Toggled hard-stop enforcement to ${next ? 'ENABLED' : 'SOFT_ALERT'}`;
    try {
      await dispatchCoreMutation('toggleVelocityHardStop', () =>
        api.admin.financialControls.updateVelocityLimit(rule.id, { enforceHardStop: next, reason })
      );
    } catch (error) {
      toast('Policy toggle failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }
    bankingActions.updateVelocityLimitRule(rule.id, { enforceHardStop: next }, reason, actor, role);
    toast(
      next ? 'Hard stop enabled' : 'Soft alert mode active',
      next ? 'success' : 'warning',
      rule.name
    );
  };

  const handleEditReserve = async (policy: ReservePolicy) => {
    if (!canEditControls) return;
    const form = await openForm({
      title: `Adjust Reserve Policy — ${policy.name}`,
      description: `Set target, warning, and hard-floor thresholds (${policy.unit === 'PERCENT' ? '%' : 'USD'}).`,
      confirmLabel: 'Save Floor',
      fields: [
        { name: 'targetValue', label: `Target (${policy.unit === 'PERCENT' ? '%' : 'USD'})`, type: 'number', defaultValue: String(policy.targetValue), required: true },
        { name: 'warningThreshold', label: `Warning Threshold (${policy.unit === 'PERCENT' ? '%' : 'USD'})`, type: 'number', defaultValue: String(policy.warningThreshold), required: true },
        { name: 'hardFloor', label: `Hard Floor (${policy.unit === 'PERCENT' ? '%' : 'USD'})`, type: 'number', defaultValue: String(policy.hardFloor), required: true },
        {
          name: 'autoSweepEnabled',
          label: 'Automated treasury sweep',
          type: 'select',
          defaultValue: policy.autoSweepEnabled ? 'true' : 'false',
          options: [
            { label: 'Enabled', value: 'true' },
            { label: 'Disabled', value: 'false' },
          ],
        },
        { name: 'reason', label: 'Audit justification', type: 'textarea', required: true },
      ],
    });
    if (!form) return;

    const patch = {
      targetValue: Number(form.targetValue),
      warningThreshold: Number(form.warningThreshold),
      hardFloor: Number(form.hardFloor),
      autoSweepEnabled: form.autoSweepEnabled === 'true',
    };

    try {
      await dispatchCoreMutation('updateReservePolicy', () =>
        api.admin.financialControls.updateReservePolicy(policy.id, { ...patch, reason: form.reason.trim() })
      );
    } catch (error) {
      toast('Reserve policy update failed', 'error', error instanceof Error ? error.message : 'Unable to reach ORBI Core.');
      return;
    }

    bankingActions.updateReservePolicy(policy.id, patch, form.reason.trim(), actor, role);
    toast('Reserve policy updated', 'success', policy.name);
  };

  const resolveCurrentReserveMetric = (key: ReservePolicy['metricKey']): number => {
    switch (key) {
      case 'SAFEGUARDING_COVERAGE':
        return summary.safeguardingPct;
      case 'LCR_RATIO':
        return summary.lcrPct;
      case 'OPERATING_CASH_FLOOR':
        return summary.immediateCash;
      case 'FX_BUFFER':
        return summary.fxBuffer;
      case 'CHARGEBACK_RESERVE':
        return summary.chargebackReservePct;
    }
  };

  const handleExportControls = () => {
    downloadCsv(
      'orbi-financial-controls.csv',
      ['Type', 'ID', 'Name', 'Status', 'Primary Cap', 'Current Utilization', 'Updated By', 'Updated At'],
      [
        ...store.railCircuitBreakers.map((r) => [
          'CIRCUIT_BREAKER',
          r.railCode,
          r.railName,
          r.status,
          r.dailyLimitUsd,
          `${Math.round((r.currentDailyVolumeUsd / Math.max(1, r.dailyLimitUsd)) * 100)}%`,
          r.lastUpdatedBy,
          r.lastUpdatedAt,
        ]),
        ...store.velocityLimits.map((v) => [
          'VELOCITY_LIMIT',
          v.id,
          v.name,
          v.status,
          v.dailyOutflowCap,
          `${Math.round((v.currentDailyPeak / Math.max(1, v.dailyOutflowCap)) * 100)}%`,
          v.updatedBy,
          v.updatedAt,
        ]),
      ]
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Financial Controls"
        subtitle="Global emergency lockdown, payment rail circuit breakers, velocity caps, and safeguarding reserve floors."
        actions={
          <ExportButton
            onClick={handleExportControls}
            disabled={!canExport}
            label="Export Controls"
            title={canExport ? 'Export financial control matrix CSV' : 'Export restricted for your role'}
          />
        }
      />

      {/* Focal Anchor: Global Emergency Lock */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: ORBI_EASE }}
        className={clsx(
          'rounded-2xl border p-6 transition-colors',
          lock.active
            ? 'border-[var(--color-orbi-danger)]/50 bg-[var(--color-orbi-danger)]/[0.06]'
            : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]'
        )}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--color-orbi-text-muted)]">
              {lock.active ? (
                <ShieldAlert className="w-4 h-4 text-[var(--color-orbi-danger)] shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-success)] shrink-0" />
              )}
              <span className={lock.active ? 'text-[var(--color-orbi-danger)] font-semibold' : 'text-[var(--color-orbi-success)] font-semibold'}>
                {lock.active ? 'Global Emergency Lock Active' : 'Normal Operations'}
              </span>
              {lock.active && lock.incidentRef && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[var(--color-orbi-text)]">{lock.incidentRef}</span>
                </>
              )}
              {!lock.active && lock.lastUnlockedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Last verified {formatRelativeTime(lock.lastUnlockedAt)} by {lock.lastUnlockedBy}</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-semibold text-[var(--color-orbi-text)]">
              {lock.active
                ? 'Sensitive treasury payouts, dual-control executions, and selected rails are halted.'
                : 'Institution-wide kill switch & scope isolation'}
            </h2>
            <p className="text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">
              {lock.active
                ? `${lock.reason || 'Emergency halt active.'} Triggered by ${lock.triggeredBy} (${lock.triggeredRole}) on ${lock.triggeredAt ? formatDateTime(lock.triggeredAt) : 'this session'}.`
                : 'Select operational scopes below to contain anomalous activity immediately. Triggering requires step-up MFA and writes an immutable audit event; only an authorized administrator can unlock.'}
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-2.5">
            {lock.active ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={!canAdminUnlock}
                onClick={handleUnlockGlobalLock}
                className={clsx(
                  'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  canAdminUnlock
                    ? 'bg-[var(--color-orbi-text)] text-[var(--color-orbi-surface)] hover:opacity-90'
                    : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                )}
              >
                <Unlock className="w-3.5 h-3.5" />
                {canAdminUnlock ? 'Authorize Unlock' : 'Admin Unlock Required'}
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={!canAdminUnlock}
                onClick={handleTriggerGlobalLock}
                className={clsx(
                  'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  canAdminUnlock
                    ? 'bg-[var(--color-orbi-danger)] text-white hover:opacity-92'
                    : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                )}
              >
                <Lock className="w-3.5 h-3.5" />
                Trigger Emergency Lock
              </motion.button>
            )}
          </div>
        </div>

        {/* Scope Selector Matrix */}
        <div className="mt-5 pt-5 border-t border-[var(--color-orbi-border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
          {ALL_EMERGENCY_LOCK_SCOPES.map((scope) => {
            const meta = EMERGENCY_LOCK_SCOPE_META[scope];
            const isLockedScope = lock.active && lock.affectedScopes.includes(scope);
            const isChecked = lock.active ? isLockedScope : selectedScopes.includes(scope);
            return (
              <button
                key={scope}
                type="button"
                disabled={lock.active || !canAdminUnlock}
                onClick={() => toggleScope(scope)}
                className={clsx(
                  'flex items-start gap-3 text-left py-2 transition-opacity',
                  (lock.active || !canAdminUnlock) && 'cursor-default'
                )}
              >
                <span
                  className={clsx(
                    'mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors',
                    isLockedScope
                      ? 'bg-[var(--color-orbi-danger)] border-[var(--color-orbi-danger)] text-white'
                      : isChecked
                      ? 'bg-[var(--color-orbi-accent)] border-[var(--color-orbi-accent)] text-white'
                      : 'border-[var(--color-orbi-border-strong)] bg-transparent'
                  )}
                >
                  {isChecked && <Check className="w-3 h-3" strokeWidth={2.6} />}
                </span>
                <span className="min-w-0">
                  <span
                    className={clsx(
                      'block text-xs font-medium',
                      isLockedScope ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]'
                    )}
                  >
                    {meta.label}
                  </span>
                  <span className="block text-[11px] text-[var(--color-orbi-text-muted)] leading-snug mt-0.5">
                    {meta.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* Executive KPI Strip */}
      <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricTile
            label="Emergency Lock State"
            value={lock.active ? 'Locked' : 'Clear'}
            meta={lock.active ? `${lock.affectedScopes.length} scopes halted` : 'All scopes armed & monitored'}
            tone={lock.active ? 'danger' : 'success'}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Rail Circuit Breakers"
            value={`${store.railCircuitBreakers.length - summary.haltedRails - summary.throttledRails}/${store.railCircuitBreakers.length} Open`}
            meta={`${summary.throttledRails} throttled · ${summary.haltedRails} halted`}
            tone={summary.haltedRails > 0 ? 'danger' : summary.throttledRails > 0 ? 'warning' : 'success'}
            onClick={() => setTab('breakers')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Peak Hourly Velocity"
            value={<AnimatedNumber value={summary.totalHourlyPct} format={(v) => `${Math.round(v)}%`} />}
            meta={`${summary.totalBreaches24h} limit breach events (24h)`}
            tone={summary.totalHourlyPct >= 85 ? 'warning' : 'default'}
            onClick={() => setTab('velocity')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricTile
            label="Safeguarding Coverage"
            value={<AnimatedNumber value={summary.safeguardingPct} format={(v) => `${v.toFixed(1)}%`} />}
            meta={`LCR ${summary.lcrPct.toFixed(1)}% · Policy floor 101.0%`}
            tone={summary.safeguardingPct >= 105 ? 'success' : summary.safeguardingPct >= 101 ? 'warning' : 'danger'}
            onClick={() => setTab('reserves')}
          />
        </StaggerItem>
      </StaggerGroup>

      {/* Toolbar: Segmented Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedTabs
          layoutId="financialControlsTabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'breakers', label: 'Rail Circuit Breakers', count: store.railCircuitBreakers.length },
            { value: 'velocity', label: 'Velocity & Caps', count: store.velocityLimits.length },
            { value: 'reserves', label: 'Liquidity & Reserves', count: store.reservePolicies.length },
            { value: 'events', label: 'Control Events', count: controlAuditEvents.length },
          ]}
        />
        {tab !== 'reserves' && (
          <TableSearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              tab === 'breakers'
                ? 'Filter rail name or code…'
                : tab === 'velocity'
                ? 'Filter segment or policy…'
                : 'Filter audit action or actor…'
            }
          />
        )}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait" initial={false}>
        {tab === 'breakers' && (
          <motion.section
            key="breakers"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3.5 px-5">Payment Rail</th>
                    <th className="py-3.5 px-4">State</th>
                    <th className="py-3.5 px-4">Hourly Utilization</th>
                    <th className="py-3.5 px-4 text-right">Single-Tx Cap</th>
                    <th className="py-3.5 px-4 text-right">Daily Usage</th>
                    <th className="py-3.5 px-4 text-right">Latency / Decline</th>
                    <th className="py-3.5 px-5 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                  {filteredBreakers.map((cb) => {
                    const hourlyPct = Math.min(100, Math.round((cb.currentHourlyVolumeUsd / Math.max(1, cb.hourlyLimitUsd)) * 100));
                    const dailyPct = Math.min(100, Math.round((cb.currentDailyVolumeUsd / Math.max(1, cb.dailyLimitUsd)) * 100));
                    const barColor =
                      cb.status === 'HALTED' || hourlyPct >= cb.autoHaltThresholdPct
                        ? 'bg-[var(--color-orbi-danger)]'
                        : cb.status === 'THROTTLED' || hourlyPct >= cb.velocityAlertPct
                        ? 'bg-[var(--color-orbi-warning)]'
                        : 'bg-[var(--color-orbi-accent)]';
                    return (
                      <tr key={cb.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5 min-w-[210px]">
                          <div className="font-medium text-[var(--color-orbi-text)]">{cb.railName}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 font-mono">
                            {cb.railCode} · {formatRelativeTime(cb.lastUpdatedAt)}
                          </div>
                          {cb.haltReason && (
                            <div className="text-[11px] text-[var(--color-orbi-warning)] mt-1 max-w-xs truncate" title={cb.haltReason}>
                              {cb.haltReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={clsx(
                              'text-xs font-medium',
                              cb.status === 'OPEN'
                                ? 'text-[var(--color-orbi-success)]'
                                : cb.status === 'THROTTLED'
                                ? 'text-[var(--color-orbi-warning)]'
                                : 'text-[var(--color-orbi-danger)]'
                            )}
                          >
                            {cb.status === 'OPEN' ? 'Open' : cb.status === 'THROTTLED' ? 'Throttled' : 'Halted'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 min-w-[190px]">
                          <div className="flex items-center justify-between text-xs font-numeric mb-1.5">
                            <span className="text-[var(--color-orbi-text)]">{hourlyPct}%</span>
                            <span className="text-[var(--color-orbi-text-muted)]">
                              {maskMoney(formatMoney(cb.currentHourlyVolumeUsd, 'USD', true))} / {maskMoney(formatMoney(cb.hourlyLimitUsd, 'USD', true))}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                            <div
                              className={clsx('h-full rounded-full transition-transform duration-300 origin-left', barColor)}
                              style={{ transform: `scaleX(${Math.max(0.03, hourlyPct / 100)})` }}
                            />
                          </div>
                          <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1">
                            Alert {cb.velocityAlertPct}% · Auto-halt {cb.autoHaltThresholdPct}%
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                          {maskMoney(formatMoney(cb.perTxLimitUsd, 'USD', true))}
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs whitespace-nowrap">
                          <div className="text-[var(--color-orbi-text)]">{maskMoney(formatMoney(cb.currentDailyVolumeUsd, 'USD', true))}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{dailyPct}% of cap</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs whitespace-nowrap">
                          <div className="text-[var(--color-orbi-text)]">{cb.avgLatencyMs} ms</div>
                          <div className={cb.declineRatePct >= 2 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text-muted)]'}>
                            {cb.declineRatePct.toFixed(1)}% decline
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {canEditControls ? (
                            <div className="inline-flex items-center gap-1.5">
                              {cb.status !== 'OPEN' && (
                                <button
                                  type="button"
                                  onClick={() => handleBreakerStatus(cb, 'OPEN')}
                                  title="Open rail"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-success)] hover:bg-[var(--color-orbi-success)]/10 transition-colors"
                                >
                                  <Play className="w-3 h-3" />
                                  Open
                                </button>
                              )}
                              {cb.status !== 'THROTTLED' && (
                                <button
                                  type="button"
                                  onClick={() => handleBreakerStatus(cb, 'THROTTLED')}
                                  title="Throttle rail"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-warning)] hover:bg-[var(--color-orbi-warning)]/10 transition-colors"
                                >
                                  <Pause className="w-3 h-3" />
                                  Throttle
                                </button>
                              )}
                              {cb.status !== 'HALTED' && (
                                <button
                                  type="button"
                                  onClick={() => handleBreakerStatus(cb, 'HALTED')}
                                  title="Halt rail immediately"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-danger)]/35 text-[11px] font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors"
                                >
                                  <Lock className="w-3 h-3" />
                                  Halt
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleEditBreakerLimits(cb)}
                                title="Edit limits"
                                aria-label={`Edit limits for ${cb.railName}`}
                                className="p-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-accent)] hover:border-[var(--color-orbi-accent)]/40 transition-colors"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--color-orbi-text-muted)]">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.section>
        )}

        {tab === 'velocity' && (
          <motion.section
            key="velocity"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-3.5 px-5">Segment Policy</th>
                    <th className="py-3.5 px-4 text-right">Single-Tx Cap</th>
                    <th className="py-3.5 px-4 min-w-[200px]">Peak Daily Utilization</th>
                    <th className="py-3.5 px-4 text-right">Dual-Control Trigger</th>
                    <th className="py-3.5 px-4 text-right">Breaches (24h)</th>
                    <th className="py-3.5 px-4">Enforcement</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                  {filteredVelocity.map((rule) => {
                    const pct = Math.min(100, Math.round((rule.currentDailyPeak / Math.max(1, rule.dailyOutflowCap)) * 100));
                    return (
                      <tr key={rule.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-[var(--color-orbi-text)]">{rule.name}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                            {SEGMENT_LABELS[rule.segment]} · Updated by {rule.updatedBy}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap">
                          {maskMoney(formatMoney(rule.singleTxCap, rule.currency, true))}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-between text-xs font-numeric mb-1.5">
                            <span className={pct >= rule.autoFlagPct ? 'text-[var(--color-orbi-warning)] font-medium' : 'text-[var(--color-orbi-text)]'}>
                              {pct}%
                            </span>
                            <span className="text-[var(--color-orbi-text-muted)]">
                              {maskMoney(formatMoney(rule.currentDailyPeak, rule.currency, true))} / {maskMoney(formatMoney(rule.dailyOutflowCap, rule.currency, true))}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                            <div
                              className={clsx(
                                'h-full rounded-full origin-left',
                                pct >= 90 ? 'bg-[var(--color-orbi-danger)]' : pct >= rule.autoFlagPct ? 'bg-[var(--color-orbi-warning)]' : 'bg-[var(--color-orbi-accent)]'
                              )}
                              style={{ transform: `scaleX(${Math.max(0.03, pct / 100)})` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric text-xs text-[var(--color-orbi-text)] whitespace-nowrap">
                          {maskMoney(formatMoney(rule.dualControlThresholdUsd, 'USD', true))}
                        </td>
                        <td className={clsx('py-3.5 px-4 text-right font-numeric text-xs font-medium', rule.breachCount24h > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text-muted)]')}>
                          {rule.breachCount24h}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canEditControls}
                            onClick={() => handleToggleVelocityHardStop(rule)}
                            className={clsx(
                              'text-xs font-medium transition-colors',
                              rule.enforceHardStop ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]',
                              canEditControls && 'hover:underline cursor-pointer'
                            )}
                          >
                            {rule.enforceHardStop ? 'Hard stop' : 'Soft alert'}
                          </button>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {canEditControls && (
                            <button
                              type="button"
                              onClick={() => handleEditVelocity(rule)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)] transition-colors"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.section>
        )}

        {tab === 'reserves' && (
          <motion.div
            key="reserves"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
          >
            {/* Interactive Stress-Test Simulator */}
            <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    Liquidity Redemption Stress Test
                  </h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Simulates sudden customer &amp; merchant outflows against live GL 1010/1020/1040 liquid reserves.
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Shock Scenario</div>
                  <div className="text-lg font-numeric font-semibold text-[var(--color-orbi-text)]">-{redemptionShockPct}%</div>
                </div>
              </div>

              <div className="mb-5 space-y-2">
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={redemptionShockPct}
                  onChange={(e) => setRedemptionShockPct(Number(e.target.value))}
                  aria-label="Redemption shock percentage"
                  className="w-full accent-[var(--color-orbi-accent)] cursor-pointer"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-numeric text-[var(--color-orbi-text-muted)]">
                  <span>Simulated outflow: <strong className="text-[var(--color-orbi-text)]">{maskMoney(formatMoney(activeShock.outflow, 'USD', true))}</strong></span>
                  <span>Remaining cash: <strong className="text-[var(--color-orbi-text)]">{maskMoney(formatMoney(activeShock.remainingCash, 'USD', true))}</strong></span>
                  <span className={activeShock.lcrPct >= 85 ? 'text-[var(--color-orbi-success)] font-medium' : 'text-[var(--color-orbi-danger)] font-medium'}>
                    Stressed LCR {activeShock.lcrPct.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="flex-1 min-h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={stressSeries} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                    <YAxis
                      yAxisId="pct"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      tickFormatter={(v) => `${v}%`}
                      domain={[60, 140]}
                    />
                    <YAxis
                      yAxisId="cash"
                      orientation="right"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      tickFormatter={(v) => (balancesHidden ? '••' : `$${v}M`)}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val: any, name: any) => {
                        if (name === 'Liquid Cash ($M)') {
                          return [balancesHidden ? '••••••' : `$${val}M`, name];
                        }
                        return [`${val}%`, name];
                      }}
                    />
                    <ReferenceLine yAxisId="pct" y={101} stroke={isDark ? '#FBBF24' : '#B45309'} strokeDasharray="4 4" />
                    <Bar
                      yAxisId="cash"
                      dataKey="cashM"
                      name="Liquid Cash ($M)"
                      fill={isDark ? 'rgba(59,130,246,0.28)' : 'rgba(11,87,208,0.16)'}
                      radius={[6, 6, 0, 0]}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="safeguarding"
                      name="Safeguarding (%)"
                      stroke={isDark ? '#34D399' : '#047857'}
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="lcr"
                      name="LCR (%)"
                      stroke={isDark ? '#60A5FA' : '#0B57D0'}
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Reserve Floor Policies */}
            <section className="xl:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--color-orbi-border)]">
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">
                  Reserve &amp; Floor Policies
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Live GL coverage monitored against automated hard stops
                </p>
              </div>
              <div className="divide-y divide-[var(--color-orbi-border)] flex-1">
                {store.reservePolicies.map((pol) => {
                  const current = resolveCurrentReserveMetric(pol.metricKey);
                  const state =
                    current < pol.hardFloor
                      ? 'BREACH'
                      : current < pol.warningThreshold
                      ? 'WARNING'
                      : 'HEALTHY';
                  const fmt = (v: number) =>
                    pol.unit === 'PERCENT' ? `${v.toFixed(1)}%` : maskMoney(formatMoney(v, 'USD', true));
                  return (
                    <div key={pol.id} className="px-5 py-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--color-orbi-text)] truncate">{pol.name}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">
                            {pol.owner} · {pol.autoSweepEnabled ? 'Auto-sweep on' : 'Manual sweep'}
                          </div>
                        </div>
                        <StatusText status={state === 'HEALTHY' ? 'ACTIVE' : state === 'WARNING' ? 'ELEVATED' : 'CRITICAL'} />
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-xs font-numeric">
                        <span className="text-base font-semibold text-[var(--color-orbi-text)]">{fmt(current)}</span>
                        <span className="text-[var(--color-orbi-text-muted)]">
                          Floor {fmt(pol.hardFloor)} · Target {fmt(pol.targetValue)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                          {pol.enforceHardStop ? 'Hard stop enforced' : 'Alert only'}
                        </span>
                        {canEditControls && (
                          <button
                            type="button"
                            onClick={() => handleEditReserve(pol)}
                            className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
                          >
                            Edit policy
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </motion.div>
        )}

        {tab === 'events' && (
          <motion.section
            key="events"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            {controlAuditEvents.length === 0 ? (
              <div className="py-14 px-6 text-center text-sm text-[var(--color-orbi-text-muted)]">
                No financial control events recorded yet. Lock triggers, circuit breaker trips, limit updates, and admin unlocks appear here automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-3.5 px-5">Timestamp</th>
                      <th className="py-3.5 px-4">Control Event</th>
                      <th className="py-3.5 px-4">Actor</th>
                      <th className="py-3.5 px-4">Target</th>
                      <th className="py-3.5 px-4">Result</th>
                      <th className="py-3.5 px-5 text-right">Integrity Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {controlAuditEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                        <td className="py-3.5 px-5 text-xs font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                          {formatDateTime(ev.timestamp)}
                        </td>
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="text-xs font-medium text-[var(--color-orbi-text)]">{ev.action.replace(/_/g, ' ')}</div>
                          {ev.summary && (
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 line-clamp-2">{ev.summary}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          <div className="text-[var(--color-orbi-text)]">{ev.actorId}</div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{ev.actorRole}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-[var(--color-orbi-text-secondary)] whitespace-nowrap">
                          {ev.targetId || '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusText status={ev.status} />
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {ev.integrityHash ? <CopyId value={ev.integrityHash} short /> : <span className="text-xs text-[var(--color-orbi-text-muted)]">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

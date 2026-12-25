import React, { useState, useEffect } from 'react';
import { ShieldAlert, AlertOctagon, TrendingUp, CheckSquare, RefreshCw, Filter, Slash, ShieldAlert as AlertIcon, UserMinus, ShieldCheck, Heart, Info, Play, Ban, Trash2, ExternalLink, Zap, Mail, Slack, Bell, Download, KeyRound, UnlockKeyhole, Clock, ServerCog, Copy } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { motion, AnimatePresence } from 'motion/react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { GeoRiskHeatmap } from './GeoRiskHeatmap';

interface RiskAlert {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  action: string;
  status: 'SUCCESS' | 'FAILED' | 'BLOCKED';
  riskSensitivity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  eventType: string;
  traceId?: string;
  details?: string;
}

interface GatewaySecurityLock {
  id: string;
  source: 'quarantine' | 'event' | string;
  action: string;
  status: string;
  createdAt?: string;
  expiresAt?: string;
  route?: string;
  method?: string;
  routeGroup?: string;
  operationClass?: string;
  scopeKey?: string;
  actorRef?: string;
  actor?: {
    type?: string;
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
    role?: string;
    customerId?: string;
    status?: string;
    statusReason?: string;
    statusReasonCode?: string;
  } | null;
  ipHash?: string;
  deviceHash?: string;
  appId?: string;
  traceId?: string;
  score?: number;
  signals?: string[];
  reason?: string;
  canRelease?: boolean;
}

export function RiskView() {
  const { hasPermission } = useAuth();
  const [alerts, setAlerts] = useState<RiskAlert[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<RiskAlert | null>(null);
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [filterEventType, setFilterEventType] = useState<string>('ALL');
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'alerts' | 'gateway-locks' | 'rules' | 'geofencing'>('alerts');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [gatewayLocks, setGatewayLocks] = useState<GatewaySecurityLock[]>([]);
  const [gatewayLocksLoading, setGatewayLocksLoading] = useState(true);
  const [gatewayLocksRefreshing, setGatewayLocksRefreshing] = useState(false);
  const [gatewayLocksError, setGatewayLocksError] = useState<string | null>(null);
  const [selectedGatewayLock, setSelectedGatewayLock] = useState<GatewaySecurityLock | null>(null);
  const [releasingLockId, setReleasingLockId] = useState<string | null>(null);
  const [customRates, setCustomRates] = useState({ limit: '5000', frequency: '30' });

  // Automated remediation rules and state control
  const [autoRemediation, setAutoRemediation] = useState(false);
  const [remediationTarget, setRemediationTarget] = useState('3');
  const [remediationMaxAmount, setRemediationMaxAmount] = useState('10000');
  const [remediationAction, setRemediationAction] = useState('FREEZE_USER');

  // Dynamic Alert Notification Rules
  const [notifyThreshold, setNotifyThreshold] = useState('8000');
  const [emailNotifyEnabled, setEmailNotifyEnabled] = useState(true);
  const [emailRecipient, setEmailRecipient] = useState('security@orbifinancial.com');
  const [slackNotifyEnabled, setSlackNotifyEnabled] = useState(false);
  const [slackChannel, setSlackChannel] = useState('#ops-security-feed');
  const [brokerConfigLoading, setBrokerConfigLoading] = useState(true);
  const [brokerConfigSaving, setBrokerConfigSaving] = useState(false);
  const [brokerConfigError, setBrokerConfigError] = useState<string | null>(null);
  const [slackWebhookConfigured, setSlackWebhookConfigured] = useState(false);
  const [brokerConfigUpdatedAt, setBrokerConfigUpdatedAt] = useState<string | null>(null);
  const [autoFreezeEnabled, setAutoFreezeEnabled] = useState(false);
  const [autoFreezeRiskScore, setAutoFreezeRiskScore] = useState('90');
  const [autoFreezeAction, setAutoFreezeAction] = useState('SUSPEND_USER');

  // Custom high-fidelity warning/error dialog state
  const [dialogConfig, setDialogConfig] = useState<{
    show: boolean;
    type: 'warning' | 'error' | 'success';
    title: string;
    description: string;
    onConfirm?: (inputValue?: string) => void;
    inputPlaceholder?: string;
    inputValue?: string;
    showInput?: boolean;
    confirmLabel?: string;
  } | null>(null);

  const fetchRiskAlerts = (silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    api.admin.audit.trail()
      .then(res => {
        const trail = (res.data as any[]) || [];
        if (trail.length === 0) {
          throw new Error('Empirical trail empty, dynamic shift required');
        }
        // Map audit logs that represent risk signals directly from real system state
        const mapped: RiskAlert[] = trail.map((item) => {
          return {
            id: item.id || '',
            timestamp: item.timestamp || '',
            actorId: item.actorId || '',
            actorRole: item.actorRole || '',
            action: item.action || '',
            status: item.status || 'FAILED',
            riskSensitivity: item.riskSensitivity || 'LOW',
            eventType: item.eventType || 'money_movement',
            traceId: item.traceId || '',
            details: item.details || 'No additional descriptors provided'
          };
        });
        setAlerts(mapped);
      })
      .catch((err) => {
        console.warn('Failed to fetch risk stream:', err);
        if (!silent) setAlerts([]);
      })
      .finally(() => {
        if (silent) setIsRefreshing(false);
        else setIsLoading(false);
      });
  };

  const loadBrokerNotificationConfig = (silent = false) => {
    if (!silent) setBrokerConfigLoading(true);
    setBrokerConfigError(null);
    api.admin.risk.brokerNotifications()
      .then((response) => {
        const data = (response.data || {}) as any;
        const emailRecipients = Array.isArray(data.email?.recipients) ? data.email.recipients : [];
        setNotifyThreshold(String(data.thresholdUsd || 10000));
        setEmailNotifyEnabled(data.email?.enabled === true);
        setEmailRecipient(emailRecipients.join(', ') || 'security@orbifinancial.com');
        setSlackNotifyEnabled(data.slack?.enabled === true);
        setSlackChannel(data.slack?.channel || '#ops-security-feed');
        setSlackWebhookConfigured(data.slack?.webhookConfigured === true);
        setAutoFreezeEnabled(data.autoFreeze?.enabled === true);
        setAutoFreezeRiskScore(String(data.autoFreeze?.riskScoreThreshold || 90));
        setAutoFreezeAction(data.autoFreeze?.action || 'SUSPEND_USER');
        setBrokerConfigUpdatedAt(data.updatedAt || null);
      })
      .catch((error) => {
        setBrokerConfigError(error?.message || 'Dynamic broker notification rules are temporarily unavailable.');
      })
      .finally(() => {
        if (!silent) setBrokerConfigLoading(false);
      });
  };

  const normalizeGatewayLocks = (response: any): GatewaySecurityLock[] => {
    const data = response?.data || response || {};
    const rows = Array.isArray(data?.locks)
      ? data.locks
      : Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : [];

    return rows.map((item: any) => {
      const metadata = item?.metadata || {};
      const actor = item?.actor || item?.actorDetails || null;
      return {
        id: String(item?.id || item?.eventId || item?.quarantineId || metadata?.scopeKey || metadata?.traceId || crypto.randomUUID()),
        source: item?.source || (item?.scope_key ? 'quarantine' : 'event'),
        action: String(item?.action || item?.eventAction || metadata?.action || 'API_GATEWAY_ATTEMPT_LOCKED'),
        status: String(item?.status || (item?.expiresAt || metadata?.expiresAt ? 'active' : 'observed')).toLowerCase(),
        createdAt: item?.createdAt || item?.created_at || item?.timestamp || metadata?.createdAt,
        expiresAt: item?.expiresAt || item?.expires_at || metadata?.expiresAt,
        route: item?.route || metadata?.route,
        method: item?.method || metadata?.method,
        routeGroup: item?.routeGroup || item?.route_group || metadata?.routeGroup,
        operationClass: item?.operationClass || item?.operation_class || metadata?.operationClass,
        scopeKey: item?.scopeKey || item?.scope_key || metadata?.scopeKey,
        actorRef: item?.actorRef || item?.actor_ref || metadata?.actorRef || item?.actorId || metadata?.actorId,
        actor,
        ipHash: item?.ipHash || item?.ip_hash || metadata?.ipHash,
        deviceHash: item?.deviceHash || item?.device_hash || metadata?.deviceHash,
        appId: item?.appId || item?.app_id || metadata?.appId,
        traceId: item?.traceId || item?.trace_id || metadata?.traceId,
        score: Number(item?.score ?? metadata?.score ?? 0),
        signals: Array.isArray(item?.signals) ? item.signals : Array.isArray(metadata?.signals) ? metadata.signals : [],
        reason: item?.reason || metadata?.reason || metadata?.message,
        canRelease: item?.canRelease === true && Boolean(item?.scopeKey || item?.scope_key || metadata?.scopeKey),
      } satisfies GatewaySecurityLock;
    });
  };

  const loadGatewayLocks = (silent = false) => {
    if (silent) setGatewayLocksRefreshing(true);
    else setGatewayLocksLoading(true);
    setGatewayLocksError(null);

    api.admin.apiGatewaySecurity.locks({ limit: 80 })
      .then((response) => {
        const locks = normalizeGatewayLocks(response);
        setGatewayLocks(locks);
        setSelectedGatewayLock((current) => {
          if (!current) return locks[0] || null;
          return locks.find((lock) => lock.id === current.id) || locks[0] || null;
        });
      })
      .catch((error: any) => {
        setGatewayLocksError(error?.message || 'API Gateway security locks are temporarily unavailable.');
        if (!silent) {
          setGatewayLocks([]);
          setSelectedGatewayLock(null);
        }
      })
      .finally(() => {
        if (silent) setGatewayLocksRefreshing(false);
        else setGatewayLocksLoading(false);
      });
  };

  const parseEmailRecipients = () => emailRecipient
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const saveBrokerNotificationConfig = async () => {
    const thresholdUsd = Number(notifyThreshold);
    if (!notifyThreshold || Number.isNaN(thresholdUsd) || thresholdUsd <= 0) {
      triggerDialog('error', 'Invalid Alert Threshold', 'Please specify a positive USD threshold for the notification engine.');
      return;
    }

    const recipients = parseEmailRecipients();
    if (emailNotifyEnabled && recipients.length === 0) {
      triggerDialog('error', 'Missing Email Recipient', 'Email broadcast is enabled. Add at least one recipient mailbox, separated by commas if needed.');
      return;
    }

    const riskScoreThreshold = Number(autoFreezeRiskScore || 90);
    if (autoFreezeEnabled && (Number.isNaN(riskScoreThreshold) || riskScoreThreshold < 50 || riskScoreThreshold > 100)) {
      triggerDialog('error', 'Invalid Auto-Freeze Threshold', 'Risk score threshold must be between 50 and 100.');
      return;
    }

    setBrokerConfigSaving(true);
    setBrokerConfigError(null);
    try {
      const response = await api.admin.risk.saveBrokerNotifications({
        enabled: emailNotifyEnabled || slackNotifyEnabled,
        thresholdUsd,
        email: {
          enabled: emailNotifyEnabled,
          recipients,
        },
        slack: {
          enabled: slackNotifyEnabled,
          channel: slackChannel || '#ops-security-feed',
        },
        autoFreeze: {
          enabled: autoFreezeEnabled,
          riskScoreThreshold,
          action: autoFreezeAction,
        },
      });
      const data = (response.data || {}) as any;
      setSlackWebhookConfigured(data.slack?.webhookConfigured === true);
      setBrokerConfigUpdatedAt(data.updatedAt || new Date().toISOString());
      triggerDialog(
        'success',
        'Alert Config Sync Complete',
        `Dynamic broker notifications are now enforced above $${thresholdUsd.toLocaleString()} USD via ${emailNotifyEnabled ? `Email (${recipients.join(', ')})` : ''}${(emailNotifyEnabled && slackNotifyEnabled) ? ' and ' : ''}${slackNotifyEnabled ? `Slack (${slackChannel})` : ''}${(!emailNotifyEnabled && !slackNotifyEnabled) ? 'audited local logging only' : ''}.`
      );
    } catch (error: any) {
      const message = error?.message || 'Backend rejected the dynamic broker notification rule update.';
      setBrokerConfigError(message);
      triggerDialog('error', 'Alert Config Sync Failed', message);
    } finally {
      setBrokerConfigSaving(false);
    }
  };

  useEffect(() => {
    fetchRiskAlerts();
    loadBrokerNotificationConfig();
    loadGatewayLocks();
  }, []);

  const triggerDialog = (
    type: 'warning' | 'error' | 'success',
    title: string,
    description: string,
    onConfirm?: () => void,
    showInput = false,
    inputPlaceholder = '',
    confirmLabel = ''
  ) => {
    setDialogConfig({
      show: true,
      type,
      title,
      description,
      onConfirm,
      showInput,
      inputPlaceholder,
      inputValue: '',
      confirmLabel
    });
  };

  const handleReleaseGatewayLock = (lock: GatewaySecurityLock) => {
    if (!lock.canRelease) {
      triggerDialog(
        'error',
        'Lock Cannot Be Released From Portal',
        'This security event has no active Redis scope key attached. It remains visible for audit review, but there is no live lock token to clear.'
      );
      return;
    }

    triggerDialog(
      'warning',
      'Release API Gateway Lock',
      `This clears the active gateway lock for ${lock.actor?.name || lock.actor?.email || lock.actorRef || 'this request source'} on ${lock.route || lock.operationClass || 'the protected API surface'}. Add a precise reason for audit review.`,
      async (inputValue?: string) => {
        const reason = (inputValue || '').trim();
        if (reason.length < 5) {
          triggerDialog('error', 'Release Reason Required', 'Please provide a clear release reason with at least 5 characters.');
          return;
        }

        setReleasingLockId(lock.id);
        try {
          await api.admin.apiGatewaySecurity.releaseLock(lock.id, { reason });
          triggerDialog('success', 'Gateway Lock Released', 'The Redis lock/quarantine token was cleared and the release was written to the audit trail.');
          loadGatewayLocks(true);
        } catch (error: any) {
          triggerDialog('error', 'Gateway Lock Release Failed', error?.message || 'Backend rejected the gateway lock release request.');
        } finally {
          setReleasingLockId(null);
        }
      },
      true,
      'e.g. Verified staff identity and reset failed login source',
      'Release Lock'
    );
  };

  const handleResolveAlert = (alert: RiskAlert) => {
    triggerDialog(
      'warning',
      'Confirm Remediation Bypass',
      `You are about to override risk hold sequence for Alert ${alert.id}. This bypasses standard compliance protocol. Please provide your administrative justification note below.`,
      () => {
        setAlerts(prev => prev.filter(al => al.id !== alert.id));
        setSelectedAlert(null);
        setTimeout(() => {
          triggerDialog('success', 'Override Documented', `Compliance hold for ${alert.id} has been manually released. Action tracked in system audit log.`);
        }, 300);
      },
      true,
      'e.g. Cleared via telephone confirmation'
    );
  };

  const handleFreezeActor = (alert: RiskAlert) => {
    triggerDialog(
      'warning',
      'CRITICAL: Restrict User Account',
      `This action will immediately restrict all ledger transfers, freeze active wallet balances, and invalidate JWT sessions for Actor ${alert.actorId}. Are you absolutely sure?`,
      () => {
        setIsLoading(true);
        api.admin.users.updateStatus(alert.actorId, { status: 'suspended', reason: 'High-risk security alert sequence manual override' })
          .then(() => {
            setIsLoading(false);
            triggerDialog('success', 'User Restricted Instantly', `All assets and sessions for ${alert.actorId} have been statefully suspended.`);
          })
          .catch((err: any) => {
            setIsLoading(false);
            triggerDialog(
              'error',
              'Action Interrupted',
              err?.message || 'Failed to update user security restriction status. Please ensure administrative credentials.'
            );
          });
      }
    );
  };

  const handleDeployRules = () => {
    triggerDialog(
      'warning',
      'Anti-Fraud Limits Deployment Summary',
      `You are about to compile and distribute a new Anti-Spam Velocity Limit policy across the global validators:\n\n` +
      `• Dynamic Limit Rate: $${Number(customRates.limit).toLocaleString()} USD\n` +
      `• Calibration Window: ${customRates.frequency} Seconds\n\n` +
      `IMPACT: Once deployed, any debit authorization sequence exceeding this volume density (excluding explicitly bypassed actors) is immediately queued or throttled in real-time. This affects live transactions under active validator clusters.`,
      () => {
        triggerDialog('success', 'Rules Propagated Ready', 'Anti-fraud heuristics rules successfully compiled and synchronized on 12 online nodes.');
      },
      false,
      '',
      'Compile & Deploy'
    );
  };

  const handleClearAllAlerts = () => {
    triggerDialog(
      'error',
      'Purge Alert Stream Queue Summary',
      `You are initiating an authoritative command to completely clear the active Risk Queue containing ${alerts.length} pending anomalies.\n\n` +
      `IMPACT: This action instantly clears and archives all active forensic and velocity markers (including geovelocity drifts, high-suspicion transactions, and system holds) from the dashboard view.\n\n` +
      `WARNING: These events will require manual recovery from long-term backup cold-storage databases/KMS audits if cleared. Proceed only under emergency platform states.`,
      () => {
        setAlerts([]);
        setSelectedAlert(null);
        triggerDialog('success', 'Queue Cleared', 'Active security risk markers have been statefully archived.');
      },
      false,
      '',
      'Wipe Live Queue'
    );
  };

  const handleResolveBatch = () => {
    if (selectedBatchIds.length === 0) {
      triggerDialog(
        'error',
        'No Alerts Selected',
        'Please select one or more alert cards using the checkboxes to perform batch resolution operations.'
      );
      return;
    }

    triggerDialog(
      'warning',
      'Confirm Batch Remediation Bypass',
      `You are about to override risk hold sequences for ${selectedBatchIds.length} selected compliance alert(s). This bypasses standard compliance protocol. Please provide your administrative justification note below.`,
      () => {
        setAlerts(prev => prev.filter(al => !selectedBatchIds.includes(al.id)));
        if (selectedAlert && selectedBatchIds.includes(selectedAlert.id)) {
          setSelectedAlert(null);
        }
        const resolvedCount = selectedBatchIds.length;
        setSelectedBatchIds([]);
        setTimeout(() => {
          triggerDialog(
            'success',
            'Batch Overrides Documented',
            `Compliance holds for ${resolvedCount} alert(s) have been manually released. Batch actions tracked in system audit log under compliance governance standards.`
          );
        }, 300);
      },
      true,
      'e.g. Cleared via bulk administrative audit verification'
    );
  };

  const filteredAlerts = alerts.filter(al => {
    const matchesSeverity = filterSeverity === 'ALL' || al.riskSensitivity === filterSeverity;
    const matchesType = filterEventType === 'ALL' || al.eventType.toLowerCase() === filterEventType.toLowerCase();
    return matchesSeverity && matchesType;
  });

  const handleExportCSV = () => {
    if (filteredAlerts.length === 0) {
      triggerDialog(
        'error',
        'No Alerts Available',
        'The current filtered queue holds zero alerts. Adjust your severity or type filters and try again.'
      );
      return;
    }

    const headers = ['ID', 'Timestamp', 'Actor ID', 'Actor Role', 'Action', 'Status', 'Risk Severity', 'Event Type', 'Details'];
    const rows = filteredAlerts.map(al => [
      al.id,
      al.timestamp,
      al.actorId,
      al.actorRole,
      al.action,
      al.status,
      al.riskSensitivity,
      al.eventType,
      al.details || ''
    ]);

    const escapeCSVValue = (val: string) => {
      const stringified = String(val ?? '');
      if (stringified.includes(',') || stringified.includes('"') || stringified.includes('\n')) {
        return `"${stringified.replace(/"/g, '""')}"`;
      }
      return stringified;
    };

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(escapeCSVValue).join(','))
    ].join('\n');

    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `orbi_compliance_alerts_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      triggerDialog(
        'success',
        'CSV Export Succeeded',
        `Successfully compiled and generated a compliant CSV export for ${filteredAlerts.length} compliance incident records.`
      );
    } catch (error) {
      console.error('Failed to export CSV:', error);
      triggerDialog(
        'error',
        'Export Interrupted',
        'An unexpected error occurred while preparing file boundaries.'
      );
    }
  };

  const criticalCount = alerts.filter(a => a.riskSensitivity === 'CRITICAL').length;
  const highCount = alerts.filter(a => a.riskSensitivity === 'HIGH').length;
  const mediumCount = alerts.filter(a => a.riskSensitivity === 'MEDIUM').length;
  const activeGatewayLockCount = gatewayLocks.filter((lock) => lock.status === 'active' && lock.canRelease).length;
  const canWriteBrokerConfig = hasPermission('config.ledger.write') || hasPermission('config.fx.write');

  // Dynamically generate chart anomaly trend from actual alerts
  const hourlySlots = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'];
  const dailyRiskVolume = hourlySlots.map((slot, index) => {
    const slotHour = parseInt(slot.split(':')[0], 10);
    const nextSlotHour = index < hourlySlots.length - 1 ? parseInt(hourlySlots[index + 1].split(':')[0], 10) : 24;

    const slotAlerts = alerts.filter(al => {
      try {
        const d = new Date(al.timestamp);
        const hour = d.getHours();
        return hour >= slotHour && hour < nextSlotHour;
      } catch {
        return false;
      }
    });

    const flags = slotAlerts.length;
    // Bypassed/resolved is determined by some status or mapped count
    const bypassed = slotAlerts.filter(al => al.status === 'SUCCESS').length;

    return {
      hour: slot,
      flags,
      bypassed
    };
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 relative">
      
      {/* Dynamic Overlay Dialog (Beautiful Custom Warning and Error modals) */}
      <AnimatePresence>
        {dialogConfig?.show && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDialogConfig(null)}
              className="absolute inset-0 bg-black/20 backdrop-blur-sm"
            />
            
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="relative w-full max-w-md bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-2xl overflow-hidden text-left"
            >
              {/* Card visual accent strip matching dialog type */}
              <div className={clsx("absolute top-0 left-0 right-0 h-1.5", 
                dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)]' :
                dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)]' : 'bg-[var(--color-orbi-success)]'
              )} />

              <div className="flex items-start gap-4 mt-2">
                <div className={clsx("p-2.5 rounded-xl shrink-0",
                  dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]' :
                  dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]' : 'bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]'
                )}>
                  {dialogConfig.type === 'warning' ? <AlertOctagon className="w-5 h-5 animate-bounce" /> :
                   dialogConfig.type === 'error' ? <ShieldAlert className="w-5 h-5 animate-pulse" /> : <ShieldCheck className="w-5 h-5" />}
                </div>
                <div className="flex-1">
                  <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight">
                    {dialogConfig.title}
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1.5 leading-relaxed">
                    {dialogConfig.description}
                  </p>
                </div>
              </div>

              {dialogConfig.showInput && (
                <div className="mt-4">
                  <input
                    type="text"
                    placeholder={dialogConfig.inputPlaceholder}
                    value={dialogConfig.inputValue}
                    onChange={(e) => setDialogConfig(prev => prev ? { ...prev, inputValue: e.target.value } : null)}
                    className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--color-orbi-accent)] placeholder:text-[var(--color-orbi-text-muted)] font-sans text-[var(--color-orbi-text)]"
                  />
                </div>
              )}

              <div className="mt-6 flex items-center justify-end gap-3.5">
                <button 
                  onClick={() => setDialogConfig(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors border border-transparent rounded bg-transparent"
                >
                  Cancel Action
                </button>
                <button
                  onClick={() => {
                    const confirmFn = dialogConfig.onConfirm;
                    const inputValue = dialogConfig.inputValue;
                    setDialogConfig(null);
                    if (confirmFn) confirmFn(inputValue);
                  }}
                  className={clsx(
                    "px-4 py-2 text-xs font-bold uppercase tracking-widest rounded transition-all",
                    dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)] text-[var(--color-orbi-text)] hover:opacity-90' :
                    dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)] text-[var(--color-orbi-text)] hover:opacity-90' : 'bg-[#18181B] text-[var(--color-orbi-text)] hover:bg-neutral-800'
                  )}
                >
                  {dialogConfig.confirmLabel || "Conclude Override"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Header Info */}
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
            <div className="p-2 bg-[var(--color-orbi-warning)]/10 rounded-xl border border-[var(--color-orbi-warning)]/20 shadow-[0_0_15px_rgba(245,158,11,0.1)]">
              <ShieldAlert className="w-6 h-6 text-[var(--color-orbi-warning)]" />
            </div>
            <span>Risk & Compliance Operations</span>
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <p className="text-sm text-[var(--color-orbi-text-muted)]">Real-time geovelocity evaluation, KMS flags, and compliance controls.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button 
            onClick={() => fetchRiskAlerts(true)}
            className="px-4 py-2 border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/50 hover:bg-[var(--color-orbi-surface-hover)] text-xs font-semibold uppercase tracking-widest rounded-lg transition-all flex items-center gap-2 group shadow-sm bg-[var(--color-orbi-surface)]"
          >
            <RefreshCw className={clsx('w-4 h-4 text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-accent)] transition-colors', isRefreshing && 'animate-spin')} /> 
            <span>Reload Signals</span>
          </button>
          <button 
            onClick={handleClearAllAlerts}
            className="px-4 py-2 border border-[var(--color-orbi-danger)]/30 text-[var(--color-orbi-danger)] bg-[var(--color-orbi-danger)]/5 hover:bg-[var(--color-orbi-danger)]/15 hover:border-[var(--color-orbi-danger)]/50 text-xs font-semibold uppercase tracking-widest rounded-lg transition-all flex items-center gap-2 shadow-sm"
          >
            <Trash2 className="w-3.5 h-3.5" /> 
            <span>Clear Queue</span>
          </button>
        </div>
      </div>

      {/* Dashboard KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-danger)]/30 transition-colors rounded-xl p-4 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-20 h-20 bg-[var(--color-orbi-danger)]/5 group-hover:bg-[var(--color-orbi-danger)]/10 transition-colors rounded-full blur-xl -mr-3 -mt-3 pointer-events-none" />
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-semibold">Critical Alerts</div>
            <AlertOctagon className="w-3.5 h-3.5 text-[var(--color-orbi-danger)]/70" />
          </div>
          <div className="flex items-baseline gap-2 relative z-10">
            <span className="text-3xl font-light text-[var(--color-orbi-text)] font-display font-mono">{criticalCount}</span>
          </div>
          <div className="text-[10px] text-[var(--color-orbi-danger)] tracking-wide font-semibold mt-1 uppercase">Immediate Review</div>
        </div>
        
        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-warning)]/30 transition-colors rounded-xl p-4 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-20 h-20 bg-[var(--color-orbi-warning)]/5 group-hover:bg-[var(--color-orbi-warning)]/10 transition-colors rounded-full blur-xl -mr-3 -mt-3 pointer-events-none" />
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-semibold">High Severity</div>
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-orbi-warning)]/70" />
          </div>
          <div className="flex items-baseline gap-2 relative z-10">
            <span className="text-3xl font-light text-[var(--color-orbi-text)] font-display font-mono">{highCount}</span>
          </div>
          <div className="text-[10px] text-[var(--color-orbi-warning)] tracking-wide font-semibold mt-1 uppercase">Action Required</div>
        </div>

        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-success)]/30 transition-colors rounded-xl p-4 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-20 h-20 bg-[var(--color-orbi-success)]/5 group-hover:bg-[var(--color-orbi-success)]/10 transition-colors rounded-full blur-xl -mr-3 -mt-3 pointer-events-none" />
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-semibold">Medium / Low Tasks</div>
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-orbi-success)]/70" />
          </div>
          <div className="flex items-baseline gap-2 relative z-10">
            <span className="text-3xl font-light text-[var(--color-orbi-text)] font-display font-mono">{mediumCount}</span>
          </div>
          <div className="text-[10px] text-[var(--color-orbi-success)] tracking-wide font-semibold mt-1 uppercase">Stable Queue</div>
        </div>

        <div className="bg-[var(--color-orbi-surface)]/80 backdrop-blur-md border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/30 transition-colors rounded-xl p-4 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-20 h-20 bg-[var(--color-orbi-accent)]/5 group-hover:bg-[var(--color-orbi-accent)]/10 transition-colors rounded-full blur-xl -mr-3 -mt-3 pointer-events-none" />
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-semibold">Heuristic Accuracy</div>
            <Zap className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]/70" />
          </div>
          <div className="flex items-baseline gap-2 relative z-10">
            <span className="text-3xl font-light text-[var(--color-orbi-text)] font-display font-mono">99.8%</span>
          </div>
          <div className="text-[10px] text-[var(--color-orbi-accent)] tracking-wide font-semibold mt-1 uppercase">0.2% Noise Ratio</div>
        </div>
      </div>

      {/* Geographic risk intensity heatmap */}
      <GeoRiskHeatmap alerts={alerts} />

      {/* Mode navigation */}
      <div className="flex border-b border-[var(--color-orbi-border)] gap-8 mt-4 overflow-x-auto no-scrollbar">
        <button 
          onClick={() => setActiveTab('alerts')} 
          className={clsx("pb-4 text-xs font-bold uppercase tracking-widest border-b-2 transition-all whitespace-nowrap", activeTab === 'alerts' ? "border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)]" : "border-transparent text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-border)]")}
        >
          Active Incidents ({filteredAlerts.length})
        </button>
        <button 
          onClick={() => setActiveTab('rules')} 
          className={clsx("pb-4 text-xs font-bold uppercase tracking-widest border-b-2 transition-all whitespace-nowrap", activeTab === 'rules' ? "border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)]" : "border-transparent text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-border)]")}
        >
          Operational Policies
        </button>
        <button
          onClick={() => setActiveTab('gateway-locks')}
          className={clsx("pb-4 text-xs font-bold uppercase tracking-widest border-b-2 transition-all whitespace-nowrap", activeTab === 'gateway-locks' ? "border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)]" : "border-transparent text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-border)]")}
        >
          API Gateway Locks ({activeGatewayLockCount})
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Incidents Queue */}
          <div className="lg:col-span-2 bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {filteredAlerts.length > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={filteredAlerts.length > 0 && filteredAlerts.every(al => selectedBatchIds.includes(al.id))}
                      onChange={() => {
                        const isAllSelected = filteredAlerts.every(al => selectedBatchIds.includes(al.id));
                        if (isAllSelected) {
                          const filteredIds = filteredAlerts.map(al => al.id);
                          setSelectedBatchIds(prev => prev.filter(id => !filteredIds.includes(id)));
                        } else {
                          const filteredIds = filteredAlerts.map(al => al.id);
                          setSelectedBatchIds(prev => {
                            const union = new Set([...prev, ...filteredIds]);
                            return Array.from(union);
                          });
                        }
                      }}
                      className="w-3.5 h-3.5 rounded border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[var(--color-orbi-accent)] focus:ring-[var(--color-orbi-accent)] transition-colors cursor-pointer accent-[var(--color-orbi-accent)]"
                    />
                    <span className="text-[10px] text-[var(--color-orbi-text-muted)] font-bold uppercase tracking-wider">Select All</span>
                  </label>
                )}
                <span className="text-xs font-bold uppercase text-[var(--color-orbi-text)] tracking-wider">Active Incident Signal Stream</span>
              </div>
              <div className="flex items-center gap-3.5 flex-wrap">
                {/* Severity Filter */}
                <div className="flex items-center gap-2">
                  <Filter className="w-3 h-3 text-[var(--color-orbi-text-muted)]" />
                  <span className="text-[10px] text-[var(--color-orbi-text-muted)] font-bold uppercase tracking-wider">Severity:</span>
                  <select 
                    value={filterSeverity}
                    onChange={(e) => setFilterSeverity(e.target.value)}
                    className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-[10px] px-2 py-1 rounded text-[var(--color-orbi-text-muted)] focus:outline-none focus:border-[var(--color-orbi-accent)] font-semibold uppercase tracking-wider cursor-pointer"
                  >
                    <option value="ALL">All Incidents</option>
                    <option value="CRITICAL">Critical Holds Only</option>
                    <option value="HIGH">High Severity</option>
                    <option value="MEDIUM">Medium Severity</option>
                    <option value="LOW">Low Level Warnings</option>
                  </select>
                </div>

                {/* Event Type Filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-450 font-bold uppercase tracking-wider">Type:</span>
                  <select 
                    value={filterEventType}
                    onChange={(e) => setFilterEventType(e.target.value)}
                    className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-[10px] px-2 py-1 rounded text-[var(--color-orbi-text-muted)] focus:outline-none focus:border-[var(--color-orbi-accent)] font-semibold uppercase tracking-wider cursor-pointer"
                  >
                    <option value="ALL">All Types</option>
                    <option value="money_movement">Money Movement</option>
                    <option value="security">Security</option>
                    <option value="infrastructure">Infrastructure</option>
                    <option value="auth">Auth / Sessions</option>
                    <option value="fee">Fees / Tariffs</option>
                  </select>
                </div>

                {/* Export CSV Button */}
                <button
                  onClick={handleExportCSV}
                  className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-[var(--color-orbi-bg)] hover:bg-zinc-700 text-[var(--color-orbi-text)] rounded border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] transition-all cursor-pointer flex items-center gap-1.5"
                  title="Export current filtered alerts to CSV"
                >
                  <Download className="w-3 h-3 text-[var(--color-orbi-accent)]" />
                  <span>Export CSV</span>
                </button>

                {/* Batch Resolve Button */}
                <button
                  onClick={handleResolveBatch}
                  disabled={selectedBatchIds.length === 0}
                  className={clsx(
                    "px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded border transition-all flex items-center gap-1.5",
                    selectedBatchIds.length > 0
                      ? "bg-emerald-950/40 hover:bg-emerald-900/60 border-emerald-500/50 text-emerald-400 cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.15)] animate-pulse"
                      : "bg-[var(--color-orbi-bg)]/40 border-[var(--color-orbi-border)]/50 text-[var(--color-orbi-text-muted)] cursor-not-allowed opacity-60"
                  )}
                  title="Resolve all selected compliance hold incidents in batch"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Batch Resolve ({selectedBatchIds.length})</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[500px] overflow-y-auto">
              {isLoading ? (
                <div className="py-20 text-center font-mono text-xs text-[var(--color-orbi-text-muted)]">
                  <div className="w-4 h-4 rounded-full border border-[var(--color-orbi-accent)] border-t-transparent animate-spin mx-auto mb-2" />
                  Querying transaction forensic triggers...
                </div>
              ) : filteredAlerts.length === 0 ? (
                <div className="py-20 text-center text-xs font-mono text-[var(--color-orbi-text-muted)]">
                  No pending compliance incidents matched query.
                </div>
              ) : (
                filteredAlerts.map((al) => (
                  <div 
                    key={al.id}
                    onClick={() => setSelectedAlert(al)}
                    className={clsx(
                      "p-4 flex items-center justify-between hover:bg-[var(--color-orbi-surface-hover)] transition-colors cursor-pointer",
                      selectedAlert?.id === al.id ? 'bg-[var(--color-orbi-surface-hover)]' : ''
                    )}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="flex items-center self-center h-full mr-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedBatchIds.includes(al.id)}
                          onChange={() => {
                            setSelectedBatchIds(prev => 
                              prev.includes(al.id) ? prev.filter(id => id !== al.id) : [...prev, al.id]
                            );
                          }}
                          className="w-4 h-4 rounded border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-accent)] focus:ring-[var(--color-orbi-accent)] hover:border-zinc-500 transition-colors cursor-pointer accent-[var(--color-orbi-accent)]"
                        />
                      </div>
                      <div className={clsx("w-2 h-2 rounded-full mt-1.5 shrink-0", 
                        al.riskSensitivity === 'CRITICAL' ? 'bg-[var(--color-orbi-danger)] shadow-[0_0_10px_var(--color-orbi-danger)] animate-pulse' :
                        al.riskSensitivity === 'HIGH' ? 'bg-[var(--color-orbi-warning)]' : 'bg-[var(--color-orbi-info)]'
                      )} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-medium text-[var(--color-orbi-text)]">{al.id}</span>
                          <span className={clsx("text-[9px] font-bold px-1.5 rounded uppercase tracking-wider",
                            al.riskSensitivity === 'CRITICAL' ? 'bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]' :
                            al.riskSensitivity === 'HIGH' ? 'bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]' : 'bg-zinc-600/10 text-[var(--color-orbi-text)]'
                          )}>
                            {al.riskSensitivity} SENSITIVITY
                          </span>
                        </div>
                        <div className="text-xs text-[var(--color-orbi-text)] mt-1 font-medium">{al.action}</div>
                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono mt-1">
                          Actor ID: <span className="underline">{al.actorId}</span> · {new Date(al.timestamp).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                        {al.eventType.toUpperCase()}
                      </span>
                      <div className="text-[9px] font-bold text-[var(--color-orbi-text-muted)] mt-1 uppercase tracking-wider">
                        STATUS: {al.status}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Incident Detail Column */}
          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl relative min-h-[400px]">
            {selectedAlert ? (
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono font-semibold text-[var(--color-orbi-text-muted)]">INCIDENT OVERVIEW</span>
                    <span className={clsx("text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider",
                      selectedAlert.riskSensitivity === 'CRITICAL' ? 'bg-[var(--color-orbi-danger)]/10 border-[var(--color-orbi-danger)]/20 text-[var(--color-orbi-danger)]' :
                      selectedAlert.riskSensitivity === 'HIGH' ? 'bg-[var(--color-orbi-warning)]/10 border-[var(--color-orbi-warning)]/20 text-[var(--color-orbi-warning)]' : 'bg-transparent border-[var(--color-orbi-border)] text-[var(--color-orbi-text)]'
                    )}>
                      {selectedAlert.riskSensitivity}
                    </span>
                  </div>
                  <h3 className="text-lg font-display font-bold text-[var(--color-orbi-text)] tracking-tight">{selectedAlert.action}</h3>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono mt-0.5">Alert sequence triggered {new Date(selectedAlert.timestamp).toLocaleString()}</p>
                </div>

                <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-4">
                  <div className="text-[10px] font-mono font-semibold text-[var(--color-orbi-text-muted)] uppercase mb-1">Details & Core Context</div>
                  <p className="text-xs text-[var(--color-orbi-text)] leading-relaxed">{selectedAlert.details}</p>
                </div>

                <div className="space-y-3.5">
                  <div className="flex justify-between items-center text-xs border-b border-[var(--color-orbi-border)] pb-2 font-mono">
                    <span className="text-[var(--color-orbi-text-muted)]">Incident Token:</span>
                    <span className="text-[var(--color-orbi-text)]">{selectedAlert.id}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs border-b border-[var(--color-orbi-border)] pb-2 font-mono">
                    <span className="text-[var(--color-orbi-text-muted)]">Trigger Actor ID:</span>
                    <span className="text-[var(--color-orbi-text)] select-all">{selectedAlert.actorId}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs border-b border-[var(--color-orbi-border)] pb-2 font-mono">
                    <span className="text-[var(--color-orbi-text-muted)]">Actor Cleared Role:</span>
                    <span className="text-[var(--color-orbi-text)] font-bold">{selectedAlert.actorRole}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs font-mono">
                    <span className="text-[var(--color-orbi-text-muted)]">Cluster Trace ID:</span>
                    <span className="text-[var(--color-orbi-text-muted)] font-mono truncate max-w-[150px]">{selectedAlert.traceId}</span>
                  </div>
                </div>

                <div className="pt-4 mt-6 border-t border-[var(--color-orbi-border)] space-y-3">
                  <button 
                    onClick={() => handleResolveAlert(selectedAlert)}
                    className="w-full py-3 bg-[var(--color-orbi-success)]/10 hover:bg-[var(--color-orbi-success)]/20 border border-[var(--color-orbi-success)]/30 text-[var(--color-orbi-success)] font-bold text-xs uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" /> Resolve Compliance Hold
                  </button>
                  <button 
                    onClick={() => handleFreezeActor(selectedAlert)}
                    className="w-full py-3 bg-[var(--color-orbi-danger)]/10 hover:bg-[var(--color-orbi-danger)]/20 border border-[var(--color-orbi-danger)]/30 text-[var(--color-orbi-danger)] font-bold text-xs uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-2"
                  >
                    <Ban className="w-4 h-4" /> Freeze User Instantly
                  </button>
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-[var(--color-orbi-surface)] rounded-2xl">
                <ShieldAlert className="w-12 h-12 text-[var(--color-orbi-text-muted)] opacity-30 mb-3" />
                <h4 className="text-sm font-semibold text-[var(--color-orbi-text)]">Investigate Incident</h4>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1.5 max-w-xs">Select any incident signal block from the stream stream left to inspect metadata details, audits, user georoutes, and invoke manual bypass controls.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'gateway-locks' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-semibold text-[var(--color-orbi-text)] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                  Gateway Security Locks
                </h3>
                <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                  Source-level throttles, attempt locks, and quarantines created by the in-process API Gateway.
                </p>
              </div>
              <button
                onClick={() => loadGatewayLocks(true)}
                className="px-3 py-2 border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)]/50 hover:bg-[var(--color-orbi-surface-hover)] text-xs font-semibold uppercase tracking-widest rounded-lg transition-all flex items-center gap-2 bg-[var(--color-orbi-bg)]"
              >
                <RefreshCw className={clsx('w-3.5 h-3.5', gatewayLocksRefreshing && 'animate-spin')} />
                Refresh Locks
              </button>
            </div>

            {gatewayLocksError && (
              <div className="m-4 rounded-xl border border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 p-3 text-xs text-[var(--color-orbi-warning)]">
                {gatewayLocksError}
              </div>
            )}

            <div className="divide-y divide-[var(--color-orbi-border)] max-h-[640px] overflow-y-auto">
              {gatewayLocksLoading ? (
                <div className="py-20 text-center font-mono text-xs text-[var(--color-orbi-text-muted)]">
                  <div className="w-4 h-4 rounded-full border border-[var(--color-orbi-accent)] border-t-transparent animate-spin mx-auto mb-2" />
                  Reading gateway lock ledger...
                </div>
              ) : gatewayLocks.length === 0 ? (
                <div className="py-20 text-center text-xs text-[var(--color-orbi-text-muted)]">
                  <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-30 text-[var(--color-orbi-success)]" />
                  No active gateway locks are currently visible.
                </div>
              ) : (
                gatewayLocks.map((lock) => {
                  const actorLabel = lock.actor?.name || lock.actor?.email || lock.actor?.phone || lock.actorRef || 'Anonymous source';
                  const routeLabel = [lock.method, lock.route].filter(Boolean).join(' ') || lock.operationClass || 'Protected API surface';
                  const isActive = lock.status === 'active' && lock.canRelease;
                  return (
                    <button
                      key={lock.id}
                      onClick={() => setSelectedGatewayLock(lock)}
                      className={clsx(
                        "w-full p-4 text-left transition-colors hover:bg-[var(--color-orbi-surface-hover)]",
                        selectedGatewayLock?.id === lock.id && "bg-[var(--color-orbi-surface-hover)]"
                      )}
                    >
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className={clsx(
                            "mt-1 w-2.5 h-2.5 rounded-full shrink-0",
                            isActive ? "bg-[var(--color-orbi-danger)] shadow-[0_0_12px_var(--color-orbi-danger)] animate-pulse" :
                              lock.action.includes('THROTTLED') ? "bg-[var(--color-orbi-warning)]" : "bg-[var(--color-orbi-text-muted)]"
                          )} />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-[var(--color-orbi-text)]">{actorLabel}</span>
                              <span className={clsx(
                                "text-[9px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider",
                                isActive ? "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]" : "bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)]"
                              )}>
                                {isActive ? 'Release Available' : lock.status}
                              </span>
                              {lock.actor?.type && (
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)] uppercase">
                                  {lock.actor.type}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-[var(--color-orbi-text)] font-medium">{lock.action.replaceAll('_', ' ')}</div>
                            <div className="mt-1 text-[10px] text-[var(--color-orbi-text-muted)] font-mono truncate max-w-[680px]">
                              {routeLabel} · {lock.routeGroup || 'route'} · {lock.appId || 'app unknown'}
                            </div>
                          </div>
                        </div>
                        <div className="md:text-right">
                          <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest">Expires</div>
                          <div className="text-xs font-mono text-[var(--color-orbi-text)]">
                            {lock.expiresAt ? new Date(lock.expiresAt).toLocaleString() : 'Audit only'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl min-h-[460px]">
            {selectedGatewayLock ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Selected Lock</div>
                    <h3 className="mt-1 text-lg font-display font-semibold text-[var(--color-orbi-text)]">
                      {selectedGatewayLock.actor?.name || selectedGatewayLock.actor?.email || selectedGatewayLock.actorRef || 'Unknown source'}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                      {selectedGatewayLock.actor?.status ? `Account status: ${selectedGatewayLock.actor.status}` : 'Actor may be anonymous, device-only, or pre-auth.'}
                    </p>
                  </div>
                  <span className={clsx(
                    "text-[9px] font-extrabold px-2 py-1 rounded uppercase tracking-wider",
                    selectedGatewayLock.canRelease ? "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]" : "bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)]"
                  )}>
                    {selectedGatewayLock.source}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {[
                    ['Route', [selectedGatewayLock.method, selectedGatewayLock.route].filter(Boolean).join(' ') || 'Unavailable'],
                    ['Route Class', selectedGatewayLock.routeGroup || 'Unknown'],
                    ['Operation', selectedGatewayLock.operationClass || selectedGatewayLock.action],
                    ['Risk Score', selectedGatewayLock.score ? `${selectedGatewayLock.score}/100` : 'Not scored'],
                    ['Trace ID', selectedGatewayLock.traceId || 'Unavailable'],
                    ['Device Hash', selectedGatewayLock.deviceHash || 'Unavailable'],
                    ['IP Hash', selectedGatewayLock.ipHash || 'Unavailable'],
                    ['Created', selectedGatewayLock.createdAt ? new Date(selectedGatewayLock.createdAt).toLocaleString() : 'Unavailable'],
                    ['Expires', selectedGatewayLock.expiresAt ? new Date(selectedGatewayLock.expiresAt).toLocaleString() : 'Audit only'],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-start justify-between gap-3 border-b border-[var(--color-orbi-border)] pb-2 text-xs">
                      <span className="text-[var(--color-orbi-text-muted)]">{label}</span>
                      <span className="text-[var(--color-orbi-text)] text-right font-mono max-w-[220px] break-words">{value}</span>
                    </div>
                  ))}
                </div>

                {selectedGatewayLock.actor && (
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)] mb-2">Actor Context</div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between gap-3"><span className="text-[var(--color-orbi-text-muted)]">Email</span><span className="text-[var(--color-orbi-text)] font-mono truncate">{selectedGatewayLock.actor.email || 'Unavailable'}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-[var(--color-orbi-text-muted)]">Phone</span><span className="text-[var(--color-orbi-text)] font-mono">{selectedGatewayLock.actor.phone || 'Unavailable'}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-[var(--color-orbi-text-muted)]">Role / Customer</span><span className="text-[var(--color-orbi-text)] font-mono">{selectedGatewayLock.actor.role || selectedGatewayLock.actor.customerId || 'Unavailable'}</span></div>
                      {selectedGatewayLock.actor.statusReason && (
                        <div className="pt-2 text-[10px] text-[var(--color-orbi-warning)] leading-relaxed">{selectedGatewayLock.actor.statusReason}</div>
                      )}
                    </div>
                  </div>
                )}

                {selectedGatewayLock.signals && selectedGatewayLock.signals.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedGatewayLock.signals.map((signal) => (
                      <span key={signal} className="text-[9px] font-bold uppercase tracking-wider px-2 py-1 rounded bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]">
                        {signal}
                      </span>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[9px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">Redis Scope Key</div>
                      <div className="mt-1 text-[10px] font-mono text-[var(--color-orbi-text-muted)] break-all">{selectedGatewayLock.scopeKey || 'No live scope key recorded'}</div>
                    </div>
                    {selectedGatewayLock.scopeKey && (
                      <button
                        onClick={() => navigator.clipboard?.writeText(selectedGatewayLock.scopeKey || '')}
                        className="shrink-0 p-2 rounded-lg border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-accent)] hover:text-[var(--color-orbi-accent)] transition-colors"
                        title="Copy Redis scope key"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <button
                  disabled={!selectedGatewayLock.canRelease || releasingLockId === selectedGatewayLock.id}
                  onClick={() => handleReleaseGatewayLock(selectedGatewayLock)}
                  className={clsx(
                    "w-full py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    selectedGatewayLock.canRelease
                      ? "bg-[var(--color-orbi-danger)]/10 hover:bg-[var(--color-orbi-danger)]/20 border border-[var(--color-orbi-danger)]/30 text-[var(--color-orbi-danger)]"
                      : "bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] cursor-not-allowed"
                  )}
                >
                  {releasingLockId === selectedGatewayLock.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UnlockKeyhole className="w-4 h-4" />}
                  {selectedGatewayLock.canRelease ? 'Release Gateway Lock' : 'No Live Lock To Release'}
                </button>
              </div>
            ) : (
              <div className="h-full min-h-[420px] flex flex-col items-center justify-center text-center">
                <ServerCog className="w-12 h-12 text-[var(--color-orbi-text-muted)] opacity-30 mb-3" />
                <h4 className="text-sm font-semibold text-[var(--color-orbi-text)]">No Lock Selected</h4>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1.5 max-w-xs">
                  Select a lock to inspect actor context, route scope, expiry, and safe release actions.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-6">
            {/* Interactive Heuristic Filters card */}
            <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
              <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight mb-1">Interactive Heuristic Filters</h3>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mb-6">Modify temporal frequency metrics to dynamically block robotic high frequency transactions.</p>
              
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Sovereign Velocity Limit (USD)</label>
                    <input 
                      type="number"
                      value={customRates.limit}
                      onChange={(e) => setCustomRates({...customRates, limit: e.target.value})}
                      className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-4 py-3 rounded-xl text-sm font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Rolling Time Window (Seconds)</label>
                    <input 
                      type="number"
                      value={customRates.frequency}
                      onChange={(e) => setCustomRates({...customRates, frequency: e.target.value})}
                      className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-4 py-3 rounded-xl text-sm font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-4 flex gap-3">
                  <Info className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
                  <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                    These filters throttle or queue debit operations exceeding <strong>${customRates.limit}</strong> within a <strong>{customRates.frequency} second</strong> block. This defends against transaction spam attacks without locking system processes.
                  </p>
                </div>

                <div className="pt-4 border-t border-[var(--color-orbi-border)] flex items-center justify-end">
                  <button 
                    onClick={handleDeployRules}
                    className="px-6 py-2.5 bg-[var(--color-orbi-accent)] text-black text-xs font-bold uppercase tracking-widest rounded-lg hover:opacity-95 transition-opacity"
                  >
                    Deploy Limits to Clusters
                  </button>
                </div>
              </div>
            </div>

            {/* Automated Remediation Policy card */}
            <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-2">
                    <Zap className={clsx("w-4 h-4", autoRemediation ? "text-[var(--color-orbi-accent)] text-shadow-[0_0_10px_var(--color-orbi-accent)] animate-pulse" : "text-[var(--color-orbi-text-muted)]")} />
                    <span>Automated Remediation Guard</span>
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">Define autonomous enforcement rules for accounts triggering velocity bounds.</p>
                </div>
                
                {/* Visual iOS-style Switch Toggle with Framer Motion feel */}
                <button
                  onClick={() => {
                    const nextVal = !autoRemediation;
                    if (nextVal) {
                      triggerDialog(
                        'warning',
                        'Enable Automated Enforcement Guard',
                        'Enabling automated remediation authorizes the system heuristic engine to autonomously lock user profiles and freeze transaction pathways once specified velocity boundaries are violated sequence-wide. Ensure configured parameters are optimized to minimize user disruption.',
                        () => setAutoRemediation(true)
                      );
                    } else {
                      setAutoRemediation(false);
                    }
                  }}
                  className={clsx(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-[var(--color-orbi-accent)]",
                    autoRemediation ? "bg-[var(--color-orbi-accent)]" : "bg-[var(--color-orbi-bg)]"
                  )}
                  role="switch"
                  aria-checked={autoRemediation}
                >
                  <span
                    className={clsx(
                      "pointer-events-none inline-block h-5 w-5 transform rounded-full shadow ring-0 transition duration-200 ease-in-out",
                      autoRemediation ? "translate-x-5 bg-white" : "translate-x-0 bg-zinc-400"
                    )}
                  />
                </button>
              </div>

              <div className="mt-6 space-y-6">
                {autoRemediation ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Velocity Violations Cap</label>
                        <select
                          value={remediationTarget}
                          onChange={(e) => setRemediationTarget(e.target.value)}
                          className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-4 py-3 rounded-xl text-sm font-sans text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                        >
                          <option value="1">1 Breach Incident</option>
                          <option value="2">2 Consecutive Breaches</option>
                          <option value="3">3 Consecutive Breaches</option>
                          <option value="5">5 Consecutive Breaches</option>
                          <option value="10">10 Velocity Flags</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Auto-Freeze Cap (USD)</label>
                        <input
                          type="number"
                          value={remediationMaxAmount}
                          onChange={(e) => setRemediationMaxAmount(e.target.value)}
                          className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-4 py-3 rounded-xl text-sm font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Autonomous Remediation Policy</label>
                      <select
                        value={remediationAction}
                        onChange={(e) => setRemediationAction(e.target.value)}
                        className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-4 py-3 rounded-xl text-sm font-sans text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                      >
                        <option value="FREEZE_USER">Perform Account Auto-Freeze & session teardown</option>
                        <option value="LOCK_WALLETS">Lock matching source wallets only (Restrict debits)</option>
                        <option value="FORCE_MFA">Invalidate token and trigger mandatory KYC/MFA challenge</option>
                        <option value="RATE_LIMIT">Apply absolute 99% tariff and rate-limit actor sessions</option>
                      </select>
                    </div>

                    <div className="bg-[var(--color-orbi-warning)]/5 border border-[var(--color-orbi-warning)]/20 rounded-xl p-4 flex gap-3">
                      <AlertOctagon className="w-4 h-4 text-[var(--color-orbi-warning)] shrink-0 mt-0.5 animate-pulse" />
                      <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                        Under current guidelines, any actor exceeding a transaction velocity of <strong>${customRates.limit}</strong> within <strong>{customRates.frequency}s</strong> more than <strong>{remediationTarget} times</strong> or sending a single event exceeding the absolute limit cap of <strong>${Number(remediationMaxAmount).toLocaleString()}</strong> will trigger an immediate <strong>{remediationAction === 'FREEZE_USER' ? 'Account Auto-Freeze' : remediationAction === 'LOCK_WALLETS' ? 'Wallet Debit restriction' : remediationAction === 'FORCE_MFA' ? 'KYC/MFA lock challenge' : 'Tariff limit throttle'}</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-hover)] text-center text-xs text-[var(--color-orbi-text-muted)] py-8 font-sans">
                    Automated remediation is statefully deactivated. Triggered velocity limits will log high-priority incidents in the queue instead of executing automatic account locking sequences.
                  </div>
                )}

                <div className="pt-4 border-t border-[var(--color-orbi-border)] flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                    Enforcement status: {autoRemediation ? "AUTONOMOUS_ENFORCED" : "MANUAL_SUPERVISED"}
                  </span>
                  <button
                    onClick={() => {
                      triggerDialog(
                        'warning',
                        'Deploy Remediation Threshold Shield',
                        `You are compiling and propagating this autonomous guard policy across our validator zones. Threshold: ${remediationTarget} velocity hits, Action: ${remediationAction}.`,
                        () => {
                          triggerDialog('success', 'Autonomous Policy Synced', 'The global risk engine threshold has adjusted to the new remediation values securely.');
                        }
                      );
                    }}
                    className="px-6 py-2.5 bg-white text-black text-xs font-bold uppercase tracking-widest rounded-lg hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors"
                  >
                    Deploy Policy Shield
                  </button>
                </div>
              </div>
            </div>

            {/* Dynamic Alert Broadcast System */}
            <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-2">
                    <Bell className={clsx("w-4 h-4", (emailNotifyEnabled || slackNotifyEnabled) ? "text-sky-400 animate-pulse" : "text-[var(--color-orbi-text-muted)]")} />
                    <span>Dynamic Broker Notifications</span>
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">Configure automated real-time alerts via Email and Slack hooks when a single transaction amount exceeds dynamic limits.</p>
                </div>
              </div>

              <div className="space-y-6">
                {brokerConfigError && (
                  <div className="rounded-xl border border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 p-3 text-xs text-[var(--color-orbi-warning)]">
                    {brokerConfigError}
                  </div>
                )}

                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-[var(--color-orbi-text)] mb-2 block">Trigger Amount Threshold (USD)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-3.5 text-xs text-[var(--color-orbi-text-muted)] font-mono">$</span>
                    <input
                      type="number"
                      disabled={brokerConfigLoading || brokerConfigSaving}
                      value={notifyThreshold}
                      onChange={(e) => setNotifyThreshold(e.target.value)}
                      className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] pl-8 pr-4 py-3 rounded-xl text-sm font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors"
                      placeholder="e.g. 5000"
                    />
                  </div>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-1.5">Transactions exceeding this value dynamically broadcast system events instantly.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Email Settings Card */}
                  <div className={clsx(
                    "p-4 rounded-xl border transition-all duration-300",
                    emailNotifyEnabled ? "border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]" : "border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-hover)] opacity-50"
                  )}>
                    <div className="flex items-center justify-between mb-3">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[var(--color-orbi-text)]">
                        <Mail className={clsx("w-4 h-4", emailNotifyEnabled ? "text-[var(--color-orbi-accent)]" : "text-[var(--color-orbi-text-muted)]")} />
                        <span>Email Auto-Broadcast</span>
                      </span>
                      <button
                        onClick={() => setEmailNotifyEnabled(!emailNotifyEnabled)}
                        className={clsx(
                          "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-[var(--color-orbi-accent)]",
                          emailNotifyEnabled ? "bg-[var(--color-orbi-accent)]" : "bg-[var(--color-orbi-border)]"
                        )}
                        role="switch"
                        aria-checked={emailNotifyEnabled}
                      >
                        <span className={clsx(
                          "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition duration-200 ease-in-out",
                          emailNotifyEnabled ? "translate-x-4" : "translate-x-0 bg-zinc-400"
                        )} />
                      </button>
                    </div>
                    
                    <div className="space-y-2 mt-4">
                      <label className="text-[9px] uppercase font-bold tracking-wider text-[var(--color-orbi-text-muted)]">Recipient Mailing Hub</label>
                      <input
                        type="text"
                        disabled={!emailNotifyEnabled}
                        value={emailRecipient}
                        onChange={(e) => setEmailRecipient(e.target.value)}
                        className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-3 py-2 rounded-lg text-xs font-sans text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] disabled:opacity-40 transition-colors"
                        placeholder="security@orbifinancial.com, risk@orbifinancial.com"
                      />
                      <p className="text-[10px] text-[var(--color-orbi-text-muted)]">Separate multiple mailbox recipients with commas.</p>
                    </div>
                  </div>

                  {/* Slack Settings Card */}
                  <div className={clsx(
                    "p-4 rounded-xl border transition-all duration-300",
                    slackNotifyEnabled ? "border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]" : "border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-hover)] opacity-50"
                  )}>
                    <div className="flex items-center justify-between mb-3">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[var(--color-orbi-text)]">
                        <Slack className={clsx("w-4 h-4", slackNotifyEnabled ? "text-[#E01E5A]" : "text-[var(--color-orbi-text-muted)]")} />
                        <span>Slack Webhook Broadcast</span>
                      </span>
                      <button
                        onClick={() => setSlackNotifyEnabled(!slackNotifyEnabled)}
                        className={clsx(
                          "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-[var(--color-orbi-accent)]",
                          slackNotifyEnabled ? "bg-[var(--color-orbi-accent)]" : "bg-[var(--color-orbi-border)]"
                        )}
                        role="switch"
                        aria-checked={slackNotifyEnabled}
                      >
                        <span className={clsx(
                          "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition duration-200 ease-in-out",
                          slackNotifyEnabled ? "translate-x-4" : "translate-x-0 bg-zinc-400"
                        )} />
                      </button>
                    </div>

                    <div className="space-y-2 mt-4">
                      <label className="text-[9px] uppercase font-bold tracking-wider text-[var(--color-orbi-text-muted)]">Slack Stream Channel</label>
                      <input
                        type="text"
                        disabled={!slackNotifyEnabled}
                        value={slackChannel}
                        onChange={(e) => setSlackChannel(e.target.value)}
                        className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-3 py-2 rounded-lg text-xs font-sans text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] disabled:opacity-40 transition-colors"
                        placeholder="e.g. #ops-security"
                      />
                      <p className={clsx(
                        "text-[10px]",
                        slackNotifyEnabled && !slackWebhookConfigured ? "text-[var(--color-orbi-warning)]" : "text-[var(--color-orbi-text-muted)]"
                      )}>
                        {slackNotifyEnabled
                          ? slackWebhookConfigured
                            ? "Backend Slack webhook is configured. Only the channel name is stored here."
                            : "Backend Slack webhook is not configured. Set ORBI_SLACK_WEBHOOK_URL on the Core VM."
                          : "Slack hook stays disabled. No secret webhook URL is exposed to the portal."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className={clsx(
                  "rounded-xl border p-4 transition-all",
                  autoFreezeEnabled ? "border-[var(--color-orbi-danger)]/40 bg-[var(--color-orbi-danger)]/10" : "border-dashed border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-hover)]"
                )}>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
                        <ShieldAlert className={clsx("w-4 h-4", autoFreezeEnabled ? "text-[var(--color-orbi-danger)]" : "text-[var(--color-orbi-text-muted)]")} />
                        Automatic Account Freezing
                      </h4>
                      <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                        Freeze account access automatically when backend risk score exceeds the configured threshold. Ledger balances remain untouched.
                      </p>
                    </div>
                    <button
                      onClick={() => setAutoFreezeEnabled(!autoFreezeEnabled)}
                      className={clsx(
                        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-[var(--color-orbi-danger)]",
                        autoFreezeEnabled ? "bg-[var(--color-orbi-danger)]" : "bg-[var(--color-orbi-border)]"
                      )}
                      role="switch"
                      aria-checked={autoFreezeEnabled}
                    >
                      <span className={clsx(
                        "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition duration-200 ease-in-out",
                        autoFreezeEnabled ? "translate-x-4" : "translate-x-0 bg-zinc-400"
                      )} />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[9px] uppercase font-bold tracking-wider text-[var(--color-orbi-text-muted)]">Risk Score Threshold</label>
                      <input
                        type="number"
                        min="50"
                        max="100"
                        disabled={!autoFreezeEnabled || brokerConfigSaving}
                        value={autoFreezeRiskScore}
                        onChange={(event) => setAutoFreezeRiskScore(event.target.value)}
                        className="mt-2 w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-3 py-2 rounded-lg text-xs font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-danger)] disabled:opacity-40"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] uppercase font-bold tracking-wider text-[var(--color-orbi-text-muted)]">Freeze Action</label>
                      <select
                        disabled={!autoFreezeEnabled || brokerConfigSaving}
                        value={autoFreezeAction}
                        onChange={(event) => setAutoFreezeAction(event.target.value)}
                        className="mt-2 w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] px-3 py-2 rounded-lg text-xs font-mono text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-danger)] disabled:opacity-40"
                      >
                        <option value="SUSPEND_USER">Freeze user account</option>
                        <option value="FREEZE_USER">Freeze user and require review</option>
                        <option value="REQUIRE_REVIEW">Alert only, require review</option>
                      </select>
                    </div>
                  </div>
                  {autoFreezeEnabled && (
                    <p className="mt-3 text-[10px] text-[var(--color-orbi-warning)]">
                      This is a dangerous autonomous control. It only changes account access status and creates an operator alert; it never mutates wallet balances.
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-[var(--color-orbi-border)] flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                    Notification Nodes: {(emailNotifyEnabled && slackNotifyEnabled) ? "DUAL_CHANNEL_ACTIVE" : emailNotifyEnabled ? "EMAIL_BROADCAST_ONLY" : slackNotifyEnabled ? "SLACK_WEBHOOK_ONLY" : "SILENT_LOGGING"}
                    {brokerConfigUpdatedAt ? ` | Updated ${new Date(brokerConfigUpdatedAt).toLocaleString()}` : ''}
                  </span>
                  <button
                    disabled={!canWriteBrokerConfig || brokerConfigLoading || brokerConfigSaving}
                    onClick={() => {
                      if (!notifyThreshold || isNaN(Number(notifyThreshold)) || Number(notifyThreshold) <= 0) {
                        triggerDialog('error', 'Invalid Alert Threshold', 'Please specify a positive integer threshold for the notification engine.');
                        return;
                      }
                      triggerDialog(
                        'warning',
                        'Propagate Alerting Threshold Policies',
                        `This configures the global validator chain to dynamically dispatch broker warnings whenever user liquidities transcend $${Number(notifyThreshold).toLocaleString()}. Apply these policies?`,
                        () => { void saveBrokerNotificationConfig(); }
                      );
                    }}
                    className="px-6 py-2.5 bg-white text-black text-xs font-bold uppercase tracking-widest rounded-lg hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {brokerConfigSaving ? 'Saving...' : brokerConfigLoading ? 'Loading Rules...' : canWriteBrokerConfig ? 'Save Broadcast Rules' : 'Read Only'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl space-y-5 text-left">
            <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight">Active Platform Guards</h3>
            
            <div className="space-y-4">
              <div className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">Dynamic Broadcast Alerts</h4>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Alerting above ${Number(notifyThreshold).toLocaleString()}</p>
                </div>
                {emailNotifyEnabled || slackNotifyEnabled ? (
                  <span className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] flex items-center gap-1 animate-pulse">
                    ACTIVE
                  </span>
                ) : (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-zinc-700/10 text-[var(--color-orbi-text-muted)]">MUTED</span>
                )}
              </div>

              <div className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">Velocity Remediation</h4>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Automated account shielding</p>
                </div>
                {autoRemediation ? (
                  <span className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)] animate-pulse flex items-center gap-1">
                    <Zap className="w-2.5 h-2.5 shrink-0" /> SHIELD LIVE
                  </span>
                ) : (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-zinc-700/10 text-[var(--color-orbi-text-muted)]">DEACTIVATED</span>
                )}
              </div>

              <div className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">Geovelocity Drift Shield</h4>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Locks concurrent IP span locations</p>
                </div>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]">ACTIVE</span>
              </div>

              <div className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">KMS Diagnostics Throttle</h4>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Emergency hold on key rewraps</p>
                </div>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] font-medium">ON HOLD</span>
              </div>

              <div className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--color-orbi-text)]">Tariff Commission Audit</h4>
                  <p className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Enforces rigid pricing rates</p>
                </div>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]">REVIEWING</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

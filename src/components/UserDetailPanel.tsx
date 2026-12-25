import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  FileSearch,
  FileText,
  FolderOpen,
  Headphones,
  KeyRound,
  Laptop,
  Layers,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  MessageSquarePlus,
  Minimize2,
  MinusCircle,
  Phone,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { GeoRiskAlert, IdentityCase, ManagedUserProfile, ManagedUserWallet } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import {
  classifyTransactionMovement,
  getWalletDisplayName,
  inferWalletRole,
  isSovereignVault,
  WALLET_ROLE_META,
} from '../lib/doubleEntry';
import { useAuth } from '../lib/auth';
import { canViewInternalVaults, canViewRawPiiByDefault, ROLE_META } from '../lib/rbac';
import { useTheme } from '../lib/theme';
import { useActionModal } from './ui/ActionModal';
import {
  DateRangeFilter,
  EMPTY_DATE_RANGE,
  matchesDateRange,
  type DateRangeValue,
} from './ui/DateRangeFilter';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import { UserWalletLedgerModal } from './UserWalletLedgerModal';
import { PiiRevealField } from './ui/PiiRevealField';
import { convertToUsd, logReadAccess, maskEmail, maskIban, maskPhone } from '../lib/securityControls';
import {
  getInitials,
  resolveActivityVisual,
  resolveStatusDotClass,
  resolveUserTierTheme,
} from './ui/profileThemes';
import {
  CopyId,
  downloadCsv,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
  SegmentedTabs,
  StatusText,
  TableSearchInput,
} from './ui/Primitives';

type ProfileTab = 'overview' | 'activity' | 'investigation' | 'devices' | 'notes';

interface UserDetailPanelProps {
  user: ManagedUserProfile;
  onClose: () => void;
  onOpenTransaction?: (txId: string) => void;
}

function toUsd(amount: number, currency: string): number {
  return convertToUsd(amount, currency);
}

export function UserDetailPanel({ user: initialUser, onClose, onOpenTransaction }: UserDetailPanelProps) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { confirm, openForm, toast } = useActionModal();

  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [inspectWalletId, setInspectWalletId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [overviewActivityFilter, setOverviewActivityFilter] = useState<'ALL' | 'deposit' | 'withdrawal' | 'transfer' | 'fx' | 'staking' | 'vault_shift' | 'on_hold'>('ALL');

  // Account Activity filter state
  const [txDateRange, setTxDateRange] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [txRailFilter, setTxRailFilter] = useState<string>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<string>('ALL');
  const [txRiskFilter, setTxRiskFilter] = useState<string>('ALL');
  const [txMinAmount, setTxMinAmount] = useState<string>('');
  const [txMaxAmount, setTxMaxAmount] = useState<string>('');

  // Always read latest state so mutations update live
  const user = store.managedUsers.find((u) => u.id === initialUser.id) || initialUser;

  const actor = session?.user.name || 'ORBI Staff';
  const role = session?.role || 'CUSTOMER_CARE';
  const roleLabel = ROLE_META[role]?.label || role.replace(/_/g, ' ');

  const canFreeze = hasPermission('user.freeze');
  const canReviewKyc = hasPermission('kyc.review');
  const canUpdateLimit = hasPermission('user.update') || hasPermission('admin.user.manage');
  const canCredit = hasPermission('wallet.credit');
  const canDebit = hasPermission('wallet.debit');
  const canManageDevices = hasPermission('device.trust.manage');
  const canActRisk = hasPermission('admin.freeze') || hasPermission('admin.approve') || hasPermission('user.freeze');
  const canCreateTicket = hasPermission('task.create') || hasPermission('user.read');
  const canResetPwd = hasPermission('user.update') || hasPermission('device.trust.manage') || hasPermission('admin.user.manage');
  const canEscalate = hasPermission('user.read');
  const canSeeInternalVaults = canViewInternalVaults(session?.role);

  useEffect(() => {
    logReadAccess({
      actor,
      role,
      action: 'USER_PROFILE_VIEWED',
      targetId: user.id,
      summary: `Opened customer profile for ${user.name} (${user.id}).`,
    });
  }, [actor, role, user.id, user.name]);

  const unlockedControlsCount = [
    true, // Message Customer
    canCreateTicket,
    canResetPwd,
    canEscalate,
    canCredit,
    canDebit,
    canUpdateLimit,
    canReviewKyc,
    canReviewKyc,
    canFreeze,
  ].filter(Boolean).length;

  const userTransactions = useMemo(
    () =>
      store.portalTransactions
        .filter((tx) => tx.userId === user.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [store.portalTransactions, user.id]
  );

  const overviewActivities = useMemo(
    () =>
      userTransactions.filter((tx) => {
        if (overviewActivityFilter === 'ALL') return true;
        if (overviewActivityFilter === 'on_hold') {
          return tx.status === 'on_hold' || tx.status === 'reversed' || tx.status === 'failed';
        }
        return tx.type.toLowerCase().includes(overviewActivityFilter);
      }),
    [userTransactions, overviewActivityFilter]
  );

  const txRails = useMemo(
    () => Array.from(new Set(userTransactions.map((t) => t.rail))).sort(),
    [userTransactions]
  );

  const txTypes = useMemo(
    () => Array.from(new Set(userTransactions.map((t) => t.type))).sort(),
    [userTransactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const minVal = txMinAmount.trim() !== '' ? Number(txMinAmount) : null;
    const maxVal = txMaxAmount.trim() !== '' ? Number(txMaxAmount) : null;

    return userTransactions.filter((tx) => {
      if (!matchesDateRange(tx.timestamp, txDateRange)) return false;
      if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;
      if (txRailFilter !== 'ALL' && tx.rail !== txRailFilter) return false;
      if (txStatusFilter !== 'ALL' && tx.status !== txStatusFilter) return false;
      if (txRiskFilter !== 'ALL' && tx.riskLevel !== txRiskFilter) return false;
      if (minVal !== null && Number.isFinite(minVal) && tx.amount < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && tx.amount > maxVal) return false;
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.reference.toLowerCase().includes(q) ||
        tx.rail.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q) ||
        tx.sourceWalletId.toLowerCase().includes(q) ||
        tx.targetWalletId.toLowerCase().includes(q) ||
        (tx.intermediateVaultId || '').toLowerCase().includes(q) ||
        (tx.movementCode || '').toLowerCase().includes(q) ||
        (tx.debitSourceLabel || '').toLowerCase().includes(q) ||
        (tx.creditSourceLabel || '').toLowerCase().includes(q) ||
        (tx.holdReason || '').toLowerCase().includes(q)
      );
    });
  }, [userTransactions, txDateRange, txSearch, txTypeFilter, txRailFilter, txStatusFilter, txRiskFilter, txMinAmount, txMaxAmount]);

  const filteredTxStats = useMemo(() => {
    let grossUsd = 0;
    let heldUsd = 0;
    let feesUsd = 0;
    for (const tx of filteredTransactions) {
      grossUsd += toUsd(tx.amount, tx.currency);
      feesUsd += toUsd(tx.fee, tx.currency);
      if (tx.status === 'on_hold') heldUsd += toUsd(tx.amount, tx.currency);
    }
    return { grossUsd, heldUsd, feesUsd };
  }, [filteredTransactions]);

  const hasTxFilters = Boolean(
    txDateRange.from ||
      txDateRange.to ||
      txSearch.trim() ||
      txTypeFilter !== 'ALL' ||
      txRailFilter !== 'ALL' ||
      txStatusFilter !== 'ALL' ||
      txRiskFilter !== 'ALL' ||
      txMinAmount.trim() ||
      txMaxAmount.trim()
  );

  const clearTxFilters = () => {
    setTxDateRange(EMPTY_DATE_RANGE);
    setTxSearch('');
    setTxTypeFilter('ALL');
    setTxRailFilter('ALL');
    setTxStatusFilter('ALL');
    setTxRiskFilter('ALL');
    setTxMinAmount('');
    setTxMaxAmount('');
  };

  // Linked Case Investigation Records
  const userTxIds = useMemo(() => new Set(userTransactions.map((t) => t.id)), [userTransactions]);

  const linkedIdentityCases = useMemo(
    () =>
      store.identityCases.filter(
        (c) =>
          c.userId === user.id ||
          c.email.toLowerCase() === user.email.toLowerCase()
      ),
    [store.identityCases, user.id, user.email]
  );

  const linkedRiskAlerts = useMemo(
    () =>
      store.geoRiskAlerts.filter(
        (a) =>
          a.affectedUserId === user.id ||
          a.affectedName.toLowerCase() === user.name.toLowerCase()
      ),
    [store.geoRiskAlerts, user.id, user.name]
  );

  const linkedSupportCases = useMemo(
    () =>
      store.supportCases.filter(
        (s) =>
          s.customerId === user.id ||
          s.customerEmail.toLowerCase() === user.email.toLowerCase() ||
          (s.relatedTransactionRef ? userTxIds.has(s.relatedTransactionRef) : false)
      ),
    [store.supportCases, user.id, user.email, userTxIds]
  );

  const linkedApprovals = useMemo(() => {
    const lowerName = user.name.toLowerCase();
    const lowerId = user.id.toLowerCase();
    return store.approvals.filter((a) => {
      const hay = `${a.title} ${a.subtitle} ${a.reason}`.toLowerCase();
      if (hay.includes(lowerId) || hay.includes(lowerName)) return true;
      for (const txId of userTxIds) {
        if (hay.includes(txId.toLowerCase())) return true;
      }
      return false;
    });
  }, [store.approvals, user.id, user.name, userTxIds]);

  const linkedDocuments = useMemo(() => {
    const lowerName = user.name.toLowerCase();
    const lowerId = user.id.toLowerCase();
    return store.documents.filter((d) => {
      const hay = `${d.applicantName} ${d.referenceCode} ${d.notes || ''}`.toLowerCase();
      return hay.includes(lowerId) || hay.includes(lowerName);
    });
  }, [store.documents, user.id, user.name]);

  const linkedAuditEvents = useMemo(() => {
    const lowerName = user.name.toLowerCase();
    const lowerId = user.id.toLowerCase();
    return store.auditEvents
      .filter((ev) => {
        const hay = `${ev.targetId || ''} ${ev.summary || ''} ${ev.action}`.toLowerCase();
        if (hay.includes(lowerId) || hay.includes(lowerName)) return true;
        for (const txId of userTxIds) {
          if (hay.includes(txId.toLowerCase())) return true;
        }
        return false;
      })
      .slice(0, 40);
  }, [store.auditEvents, user.id, user.name, userTxIds]);

  const totalLinkedCaseCount =
    linkedIdentityCases.length +
    linkedRiskAlerts.length +
    linkedSupportCases.length +
    linkedApprovals.length +
    linkedDocuments.length;

  const totalUsdAvailable = useMemo(
    () => user.wallets.reduce((sum, w) => sum + toUsd(w.availableBalance, w.currency), 0),
    [user.wallets]
  );

  const totalUsdHeld = useMemo(
    () => user.wallets.reduce((sum, w) => sum + toUsd(w.heldBalance, w.currency), 0),
    [user.wallets]
  );

  const limitUtilization = user.dailyLimit > 0 ? Math.min(100, Math.round((user.usedToday / user.dailyLimit) * 100)) : 0;

  const tierTheme = resolveUserTierTheme(user.tier);
  const initials = getInitials(user.name);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (inspectWalletId) return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectWalletId, expandedWorkspace, onClose]);

  const handleMessageCustomer = async () => {
    const res = await openForm({
      title: `Message ${user.name}`,
      description: `Sends a logged compliance or support outreach to ${user.email}.`,
      confirmLabel: 'Send Message',
      fields: [
        { name: 'subject', label: 'Subject', placeholder: 'Account Verification / Transaction Update', required: true },
        { name: 'message', label: 'Message Body', type: 'textarea', placeholder: 'Type your message to the customer…', required: true },
      ],
    });
    if (!res) return;
    bankingActions.addUserNote(user.id, `Outbound message (${res.subject}): ${res.message}`, actor, role);
    toast('Message sent & logged', 'success', `Delivered to ${user.email} and recorded in notes.`);
  };

  const handleOpenSupportTicket = async () => {
    const res = await openForm({
      title: `Open support ticket · ${user.name}`,
      description: 'Creates a live SLA-tracked support case linked to this customer profile and logs an audit record.',
      confirmLabel: 'Create Support Ticket',
      fields: [
        { name: 'subject', label: 'Ticket Subject', placeholder: 'e.g. Delayed transfer settlement or card dispute', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          defaultValue: 'PAYMENT',
          options: [
            { label: 'Payment / Transfer', value: 'PAYMENT' },
            { label: 'KYC Verification', value: 'KYC' },
            { label: 'Account Access', value: 'ACCOUNT_ACCESS' },
            { label: 'Merchant Settlement', value: 'MERCHANT_SETTLEMENT' },
            { label: 'FX Rate Issue', value: 'FX_RATE' },
            { label: 'Fraud Report', value: 'FRAUD_REPORT' },
          ],
          required: true,
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          defaultValue: 'HIGH',
          options: [
            { label: 'Urgent (2h SLA)', value: 'URGENT' },
            { label: 'High (8h SLA)', value: 'HIGH' },
            { label: 'Medium (24h SLA)', value: 'MEDIUM' },
            { label: 'Low (48h SLA)', value: 'LOW' },
          ],
          required: true,
        },
        {
          name: 'channel',
          label: 'Channel',
          type: 'select',
          defaultValue: 'IN_APP',
          options: [
            { label: 'In-App Support', value: 'IN_APP' },
            { label: 'Email', value: 'EMAIL' },
            { label: 'Phone Call', value: 'PHONE' },
            { label: 'Dispute Portal', value: 'DISPUTE_PORTAL' },
          ],
          required: true,
        },
        { name: 'relatedTransactionRef', label: 'Related TXN ID (optional)', placeholder: userTransactions[0]?.id || 'TXN-...' },
        { name: 'initialMessage', label: 'Case Summary & Notes', type: 'textarea', placeholder: 'Describe the customer issue and requested action…', required: true },
      ],
    });
    if (!res) return;
    const created = bankingActions.createSupportCase(
      {
        customerId: user.id,
        customerName: user.name,
        customerEmail: user.email,
        subject: res.subject,
        category: res.category as 'PAYMENT' | 'KYC' | 'ACCOUNT_ACCESS' | 'MERCHANT_SETTLEMENT' | 'FX_RATE' | 'FRAUD_REPORT',
        priority: res.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT',
        channel: res.channel as 'IN_APP' | 'EMAIL' | 'PHONE' | 'DISPUTE_PORTAL',
        relatedTransactionRef: res.relatedTransactionRef,
        initialMessage: res.initialMessage,
      },
      actor,
      role
    );
    toast('Support ticket created', 'success', `${created.id} linked to ${user.name}'s Case File.`);
  };

  const handleResetPassword = async () => {
    const res = await openForm({
      title: `Reset password & force logout · ${user.name}`,
      description: `Dispatches a single-use password reset link to ${user.email}. Optionally revokes trust on all ${user.devices.length} linked device(s).`,
      confirmLabel: 'Send Reset Link',
      tone: 'warning',
      fields: [
        {
          name: 'revokeDevices',
          label: 'Device Session Action',
          type: 'select',
          defaultValue: 'REVOKE',
          options: [
            { label: 'Send reset link & revoke all active sessions', value: 'REVOKE' },
            { label: 'Send reset link only (keep trusted devices)', value: 'KEEP' },
          ],
          required: true,
        },
        { name: 'reason', label: 'Audit Reason', type: 'textarea', placeholder: 'Customer lockout request, suspicious sign-in alert, or verification call…', required: true },
      ],
    });
    if (!res) return;
    const revoke = res.revokeDevices === 'REVOKE';
    bankingActions.requestPasswordReset(user.id, revoke, res.reason, actor, role);
    toast(
      'Password reset dispatched',
      'success',
      revoke ? `Reset sent and ${user.devices.length} device(s) revoked.` : `Single-use link sent to ${user.email}.`
    );
  };

  const handleEscalateToRisk = async () => {
    const res = await openForm({
      title: `Escalate to Risk & Compliance · ${user.name}`,
      description: 'Creates an active alert in the Risk & Fraud Console and links it directly to this account case file.',
      confirmLabel: 'Escalate Account',
      tone: 'danger',
      fields: [
        {
          name: 'category',
          label: 'Risk Signal',
          type: 'select',
          defaultValue: 'VELOCITY',
          options: [
            { label: 'Velocity Anomaly', value: 'VELOCITY' },
            { label: 'Sanctions / PEP Match', value: 'SANCTIONS' },
            { label: 'Impossible Travel', value: 'IMPOSSIBLE_TRAVEL' },
            { label: 'Chargeback Spike', value: 'CHARGEBACK_SPIKE' },
            { label: 'Account Takeover', value: 'ACCOUNT_TAKEOVER' },
          ],
          required: true,
        },
        {
          name: 'severity',
          label: 'Severity',
          type: 'select',
          defaultValue: 'HIGH',
          options: [
            { label: 'Critical', value: 'CRITICAL' },
            { label: 'High', value: 'HIGH' },
            { label: 'Medium', value: 'MEDIUM' },
            { label: 'Low', value: 'LOW' },
          ],
          required: true,
        },
        { name: 'amountAtRiskUsd', label: 'Estimated Exposure (USD)', type: 'number', defaultValue: String(Math.round(totalUsdAvailable || 0)), required: true },
        { name: 'description', label: 'Escalation Findings', type: 'textarea', placeholder: 'Describe observed behavior, TXN IDs, or customer call notes…', required: true },
      ],
    });
    if (!res) return;
    const alert = bankingActions.escalateUserToRisk(
      {
        userId: user.id,
        userName: user.name,
        country: user.country,
        category: res.category as GeoRiskAlert['category'],
        severity: res.severity as GeoRiskAlert['severity'],
        amountAtRiskUsd: Number(res.amountAtRiskUsd) || 0,
        description: res.description,
      },
      actor,
      role
    );
    toast('Escalated to Risk', 'warning', `${alert.id} opened in Risk & Fraud Console.`);
  };

  const gridColor = theme === 'dark' ? 'rgba(148,163,184,0.1)' : '#E5E8EE';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const strokeColor = theme === 'dark' ? '#3B82F6' : '#0B57D0';

  const handleToggleFreeze = async () => {
    const isFrozen = user.status === 'SUSPENDED';
    const nextStatus = isFrozen ? 'ACTIVE' : 'SUSPENDED';
    const res = await confirm({
      title: isFrozen ? `Restore ${user.name}` : `Freeze ${user.name}`,
      description: isFrozen
        ? 'Restore account access and unfreeze all associated customer wallets.'
        : 'Immediately suspend account logins and freeze all active wallet balances.',
      confirmLabel: isFrozen ? 'Restore Account' : 'Freeze Account',
      tone: isFrozen ? 'primary' : 'danger',
      requireReason: true,
      reasonPlaceholder: isFrozen
        ? 'Document compliance clearance or identity verification reference…'
        : 'Document risk signal, sanctions trigger, or customer request…',
    });
    if (!res.confirmed) return;
    bankingActions.updateUserStatus(user.id, nextStatus, res.reason, actor, role);
    toast(
      isFrozen ? 'Account restored' : 'Account frozen',
      isFrozen ? 'success' : 'warning',
      `${user.name} (${user.id}) is now ${nextStatus.toLowerCase()}.`
    );
  };

  const handleKycDecision = async (decision: 'VERIFIED' | 'RESUBMIT_REQUIRED') => {
    const isVerify = decision === 'VERIFIED';
    const res = await confirm({
      title: isVerify ? 'Approve KYC verification' : 'Request KYC resubmission',
      description: isVerify
        ? `Mark ${user.name}'s identity verification as VERIFIED and activate pending account access.`
        : `Flag ${user.name}'s KYC status for document resubmission.`,
      confirmLabel: isVerify ? 'Verify Identity' : 'Request Resubmit',
      tone: isVerify ? 'primary' : 'warning',
      requireReason: true,
      reasonPlaceholder: isVerify
        ? 'ID verification & sanctions screening reference…'
        : 'Specify which document expired or failed clarity check…',
    });
    if (!res.confirmed) return;
    bankingActions.updateUserKyc(user.id, decision, res.reason, actor, role);
    toast(
      isVerify ? 'KYC verified' : 'Resubmission requested',
      isVerify ? 'success' : 'info',
      `${user.name} KYC updated to ${decision.replace(/_/g, ' ').toLowerCase()}.`
    );
  };

  const handleUpdateLimit = async () => {
    const result = await openForm({
      title: `Adjust daily limit — ${user.name}`,
      description: `Current daily limit: ${formatMoney(user.dailyLimit, 'USD')}. Used today: ${formatMoney(user.usedToday, 'USD')}.`,
      confirmLabel: 'Update Limit',
      fields: [
        {
          name: 'dailyLimit',
          label: 'New Daily Limit (USD)',
          type: 'number',
          defaultValue: String(user.dailyLimit),
          required: true,
        },
        {
          name: 'reason',
          label: 'Audit Reason',
          type: 'textarea',
          placeholder: 'Enhanced due diligence review, business tier upgrade, or risk restriction…',
          required: true,
        },
      ],
    });
    if (!result) return;
    const parsed = Number(result.dailyLimit);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast('Invalid amount', 'error', 'Daily limit must be a non-negative number.');
      return;
    }
    bankingActions.updateUserLimit(user.id, parsed, result.reason, actor, role);
    toast('Daily limit updated', 'success', `${user.name} daily cap set to ${formatMoney(parsed, 'USD')}.`);
  };

  const handleWalletAdjust = async (direction: 'CREDIT' | 'DEBIT') => {
    if (user.wallets.length === 0) {
      toast('No wallets available', 'error', 'This profile has no active wallets to adjust.');
      return;
    }
    const result = await openForm({
      title: direction === 'CREDIT' ? `Manual wallet credit — ${user.name}` : `Manual wallet debit — ${user.name}`,
      description:
        direction === 'CREDIT'
          ? 'Credit funds directly from Treasury settlement account (creates settled ledger record).'
          : 'Debit funds directly to Treasury settlement account (creates settled ledger record).',
      confirmLabel: direction === 'CREDIT' ? 'Post Credit' : 'Post Debit',
      tone: direction === 'DEBIT' ? 'danger' : 'primary',
      fields: [
        {
          name: 'walletId',
          label: 'Target Wallet',
          type: 'select',
          options: user.wallets.map((w) => {
            const roleMeta = WALLET_ROLE_META[inferWalletRole(w)];
            return {
              label: `${getWalletDisplayName(w)} · ${roleMeta.shortLabel} · ${w.id} (Avail: ${formatMoney(w.availableBalance, w.currency)})`,
              value: w.id,
            };
          }),
          required: true,
        },
        {
          name: 'amount',
          label: 'Adjustment Amount',
          type: 'number',
          placeholder: '1000.00',
          required: true,
        },
        {
          name: 'reason',
          label: 'Reconciliation / Audit Reason',
          type: 'textarea',
          placeholder: 'Ticket ID, fee rebate, settlement correction, or chargeback recovery…',
          required: true,
        },
      ],
    });
    if (!result) return;
    const amount = Number(result.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Invalid amount', 'error', 'Adjustment amount must be greater than zero.');
      return;
    }
    bankingActions.adjustUserWallet({
      userId: user.id,
      walletId: result.walletId,
      direction,
      amount,
      reason: result.reason,
      actor,
      role,
    });
    toast(
      direction === 'CREDIT' ? 'Wallet credited' : 'Wallet debited',
      'success',
      `${direction === 'CREDIT' ? '+' : '-'}${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} posted on ${result.walletId}.`
    );
  };

  const handleRevokeDevice = async (deviceId: string, label: string) => {
    const res = await confirm({
      title: `Revoke trusted device`,
      description: `Remove trust binding and force step-up verification on "${label}".`,
      confirmLabel: 'Revoke Trust',
      tone: 'danger',
      requireReason: false,
    });
    if (!res.confirmed) return;
    bankingActions.revokeUserDevice(user.id, deviceId, actor, role);
    toast('Device revoked', 'warning', `${label} is no longer a trusted device.`);
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteDraft.trim();
    if (!trimmed) return;
    bankingActions.addUserNote(user.id, trimmed, actor, role);
    setNoteDraft('');
    toast('Note recorded', 'success', 'Compliance note appended to profile timeline.');
  };

  const handleJumpTx = (txId: string) => {
    if (onOpenTransaction) {
      onOpenTransaction(txId);
    } else {
      window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'transactions', search: txId } }));
    }
  };

  const handleExportUserStatement = () => {
    downloadCsv(
      `${user.id}-statement.csv`,
      ['ID', 'Reference', 'Type', 'Rail', 'Amount', 'Currency', 'Fee', 'Status', 'Risk', 'Source Wallet', 'Target Wallet', 'Hold Reason', 'Timestamp'],
      filteredTransactions.map((tx) => [
        tx.id,
        tx.reference,
        tx.type,
        tx.rail,
        tx.amount,
        tx.currency,
        tx.fee,
        tx.status,
        tx.riskLevel,
        tx.sourceWalletId,
        tx.targetWalletId,
        tx.holdReason || '',
        tx.timestamp,
      ])
    );
    toast('Statement exported', 'success', `${filteredTransactions.length} transactions downloaded for ${user.name}.`);
  };

  const handleInlineIdentityDecision = async (item: IdentityCase, decision: IdentityCase['status']) => {
    const res = await confirm({
      title: `${decision === 'APPROVED' ? 'Approve' : decision === 'REJECTED' ? 'Reject' : 'Request Resubmit'} · ${item.id}`,
      description: `Update KYC packet for ${item.applicantName}. This syncs immediately with the customer profile.`,
      confirmLabel: decision === 'APPROVED' ? 'Approve Identity' : decision === 'REJECTED' ? 'Reject Case' : 'Request Resubmit',
      tone: decision === 'REJECTED' ? 'danger' : decision === 'RESUBMIT_REQUESTED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.reviewIdentityCase(item.id, decision, res.reason, actor, role);
    toast('Identity case updated', 'success', `${item.id} → ${decision}`);
  };

  const handleInlineRiskTransition = async (alert: GeoRiskAlert, nextStatus: GeoRiskAlert['status']) => {
    const res = await confirm({
      title: `Mark ${alert.id} as ${nextStatus}`,
      description: `${alert.title} (${formatMoney(alert.amountAtRiskUsd, 'USD')} at risk).`,
      confirmLabel: `Mark ${nextStatus}`,
      tone: nextStatus === 'CONTAINED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!res.confirmed) return;
    bankingActions.updateGeoRiskAlert(alert.id, nextStatus, res.reason, actor, role);
    toast('Risk alert updated', 'success', `${alert.id} → ${nextStatus}`);
  };

  return (
    <div className={clsx('fixed inset-0 z-[85] flex items-center justify-center', expandedWorkspace ? 'p-0' : 'p-3 sm:p-5')}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`${user.name} Profile`}
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={ORBI_SPRING}
        className={clsx(
          'relative w-full bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
          expandedWorkspace
            ? 'max-w-none h-screen max-h-screen rounded-none border-0'
            : 'max-w-6xl max-h-[92vh] rounded-2xl border border-[var(--color-orbi-border)]'
        )}
      >
        {/* Signature Account-Type Gradient Header Banner */}
        <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', tierTheme.gradient)}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-bold tracking-tight shrink-0 shadow-inner">
                {initials}
                <span
                  className={clsx(
                    'w-3.5 h-3.5 rounded-full border-2 border-white/80 absolute -bottom-0.5 -right-0.5',
                    resolveStatusDotClass(user.status)
                  )}
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold tracking-tight truncate">{user.name}</h2>
                  <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                    {tierTheme.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono whitespace-nowrap">
                    {user.id}
                  </span>
                </div>
                <div className={clsx('mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', tierTheme.subText)}>
                  <PiiRevealField
                    value={user.email}
                    maskedValue={maskEmail(user.email)}
                    fieldLabel="email"
                    targetId={user.id}
                    icon={<Mail className="w-3.5 h-3.5 opacity-85 shrink-0" />}
                  />
                  {user.phone ? (
                    <PiiRevealField
                      value={user.phone}
                      maskedValue={maskPhone(user.phone)}
                      fieldLabel="phone"
                      targetId={user.id}
                      icon={<Phone className="w-3.5 h-3.5 opacity-85 shrink-0" />}
                    />
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 opacity-85" />
                      No phone on file
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 opacity-85" />
                    {user.country}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 opacity-85" />
                    KYC {user.kycStatus.replace(/_/g, ' ')} · Risk {user.riskLevel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-4 shrink-0">
              <div className="hidden md:block text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75">Available (USD eq.)</div>
                <div className="text-xl font-bold font-numeric tracking-tight">{formatMoney(totalUsdAvailable, 'USD')}</div>
                <div className="text-[11px] text-white/80 font-numeric">
                  {totalUsdHeld > 0 ? `${formatMoney(totalUsdHeld, 'USD')} held` : 'No holds active'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpandedWorkspace((v) => !v)}
                  title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                  aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                  className={clsx(
                    'hidden sm:inline-flex p-2 rounded-xl transition-colors shrink-0',
                    expandedWorkspace ? 'bg-white/25 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                  )}
                >
                  {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close user profile"
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated RBAC-Gated Quick-Action Bar */}
        <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMessageCustomer}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" /> Message
              </button>
              <button
                type="button"
                disabled={!canCreateTicket}
                onClick={handleOpenSupportTicket}
                title={!canCreateTicket ? 'Requires task.create or user.read permission' : 'Create SLA-tracked support ticket'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Headphones className="w-3.5 h-3.5" /> Open Ticket
              </button>
              <button
                type="button"
                disabled={!canResetPwd}
                onClick={handleResetPassword}
                title={!canResetPwd ? 'Requires user.update or device.trust.manage permission' : 'Dispatch password reset & revoke sessions'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/15 disabled:opacity-40 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" /> Reset Password
              </button>
              <button
                type="button"
                disabled={!canEscalate}
                onClick={handleEscalateToRisk}
                title={!canEscalate ? 'Requires user.read permission' : 'Escalate suspicious activity to Risk & Compliance'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 disabled:opacity-40 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Escalate Risk
              </button>
              <button
                type="button"
                disabled={!canCredit}
                onClick={() => handleWalletAdjust('CREDIT')}
                title={!canCredit ? 'Locked: requires wallet.credit permission' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                <PlusCircle className="w-3.5 h-3.5" /> Credit
              </button>
              <button
                type="button"
                disabled={!canDebit}
                onClick={() => handleWalletAdjust('DEBIT')}
                title={!canDebit ? 'Locked: requires wallet.debit permission' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-amber-500/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
              >
                <MinusCircle className="w-3.5 h-3.5 text-amber-500" /> Debit
              </button>
              <button
                type="button"
                disabled={!canUpdateLimit}
                onClick={handleUpdateLimit}
                title={!canUpdateLimit ? 'Locked: requires user.update permission' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Daily Limit
              </button>
              <button
                type="button"
                disabled={!canReviewKyc || user.kycStatus === 'VERIFIED'}
                onClick={() => handleKycDecision('VERIFIED')}
                title={!canReviewKyc ? 'Locked: requires kyc.review permission' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-emerald-500/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Verify KYC
              </button>
              <button
                type="button"
                disabled={!canReviewKyc}
                onClick={() => handleKycDecision('RESUBMIT_REQUIRED')}
                title={!canReviewKyc ? 'Locked: requires kyc.review permission' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-amber-500/40 disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-500" /> Resubmit KYC
              </button>
            </div>

            <button
              type="button"
              disabled={!canFreeze}
              onClick={handleToggleFreeze}
              title={!canFreeze ? 'Locked: requires user.freeze permission' : undefined}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap',
                user.status === 'SUSPENDED'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15'
              )}
            >
              {user.status === 'SUSPENDED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {user.status === 'SUSPENDED' ? 'Restore Account' : 'Freeze Account'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
            <span>
              RBAC Scope: <strong className="text-[var(--color-orbi-text)]">{roleLabel}</strong> ·{' '}
              <span className="font-numeric">{unlockedControlsCount} / 10</span> profile actions unlocked
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className="text-[var(--color-orbi-accent)] hover:underline font-medium"
            >
              Calendar Transaction Filter →
            </button>
          </div>
        </div>

        {/* Scrollable Profile Workspace */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* 5 Balanced KPI Summary Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Available Balance</div>
              <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-accent)]">
                {formatMoney(totalUsdAvailable, 'USD', true)}
              </div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{user.wallets.length} active wallet{user.wallets.length === 1 ? '' : 's'}</div>
            </div>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Held Funds</div>
              <div className={clsx('mt-1.5 font-numeric text-base font-bold', totalUsdHeld > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text)]')}>
                {formatMoney(totalUsdHeld, 'USD', true)}
              </div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{totalUsdHeld > 0 ? 'Escrow / review hold' : 'All funds liquid'}</div>
            </div>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Daily Limit Used</div>
              <div className={clsx('mt-1.5 font-numeric text-base font-bold', limitUtilization >= 85 ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]')}>
                {limitUtilization}%
              </div>
              <div className="text-[10px] font-numeric text-[var(--color-orbi-text-muted)] mt-0.5">{formatMoney(user.usedToday, 'USD', true)} / {formatMoney(user.dailyLimit, 'USD', true)}</div>
            </div>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">30d Volume</div>
              <div className="mt-1.5 font-numeric text-base font-bold text-[var(--color-orbi-success)]">
                {formatMoney(user.monthlyVolume, 'USD', true)}
              </div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{userTransactions.length} transactions</div>
            </div>
            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 p-3.5 col-span-2 sm:col-span-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">Cases &amp; Devices</div>
              <div className="mt-1.5 font-numeric text-base font-bold text-indigo-600 dark:text-indigo-400">
                {totalLinkedCaseCount} · {user.devices.length}
              </div>
              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">Joined {user.joinedAt.slice(0, 10)}</div>
            </div>
          </div>

          {/* Sub-Tabs */}
          <SegmentedTabs
            layoutId="userDetailTabs"
            value={activeTab}
            onChange={setActiveTab}
            tabs={[
              { value: 'overview', label: 'Overview & Wallets' },
              { value: 'activity', label: 'Transactions', count: userTransactions.length },
              { value: 'investigation', label: 'Case File', count: totalLinkedCaseCount },
              { value: 'devices', label: 'Identity & Devices', count: user.devices.length },
              { value: 'notes', label: 'Compliance Notes', count: user.notes.length },
            ]}
          />

          {/* Tab Content */}
          <AnimatePresence mode="wait">
        {activeTab === 'overview' && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-5"
          >
            {/* Wallets & Daily Limit */}
            <div className="xl:col-span-5 space-y-5">
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Daily Limit Utilization</h2>
                  <span className="text-xs font-numeric font-medium text-[var(--color-orbi-text-secondary)]">
                    {limitUtilization}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--color-orbi-surface-elevated)] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.02, limitUtilization / 100) }}
                    transition={{ duration: 0.5, ease: ORBI_EASE }}
                    style={{ transformOrigin: 'left center' }}
                    className={clsx(
                      'h-full w-full rounded-full',
                      limitUtilization >= 85
                        ? 'bg-red-500'
                        : limitUtilization >= 65
                        ? 'bg-amber-500'
                        : 'bg-[var(--color-orbi-accent)]'
                    )}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--color-orbi-text-muted)]">
                  <span>Used today: <strong className="font-numeric text-[var(--color-orbi-text)]">{formatMoney(user.usedToday, 'USD')}</strong></span>
                  <span>Cap: <strong className="font-numeric text-[var(--color-orbi-text)]">{formatMoney(user.dailyLimit, 'USD')}</strong></span>
                </div>
                <div className="mt-4 pt-4 border-t border-[var(--color-orbi-border)] flex items-center justify-between text-xs">
                  <span className="text-[var(--color-orbi-text-muted)]">Trailing 30d Volume</span>
                  <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">
                    {formatMoney(user.monthlyVolume, 'USD')}
                  </span>
                </div>
              </section>

              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                    <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Vaults &amp; Operating Wallets</h2>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                    {user.wallets.length} accounts
                  </span>
                </div>
                {(() => {
                  const sovereignVaults = user.wallets.filter(isSovereignVault);
                  const linkedVaults = user.wallets.filter((w) => !isSovereignVault(w));

                  const renderWalletCard = (w: ManagedUserWallet) => {
                    const role = inferWalletRole(w);
                    const meta = WALLET_ROLE_META[role];
                    const isRestrictedInternal = role === 'INTERNAL_TRANSFER' && !canSeeInternalVaults;
                    const total = w.availableBalance + w.heldBalance;
                    const heldPct = total > 0 ? Math.round((w.heldBalance / total) * 100) : 0;
                    return (
                      <div
                        key={w.id}
                        role={isRestrictedInternal ? undefined : 'button'}
                        tabIndex={isRestrictedInternal ? undefined : 0}
                        aria-disabled={isRestrictedInternal || undefined}
                        title={
                          isRestrictedInternal
                            ? 'PaySafe internal vault is masked. Requires a banking/transaction role (Super Admin, Admin, Audit, Accountant, Customer Care, Risk, Fraud, IT) or ledger.read from admin registry.'
                            : undefined
                        }
                        onClick={() => {
                          if (isRestrictedInternal) return;
                          setInspectWalletId(w.id);
                        }}
                        onKeyDown={(e) => {
                          if (isRestrictedInternal) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspectWalletId(w.id);
                          }
                        }}
                        className={clsx(
                          'rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3.5 transition-colors',
                          isRestrictedInternal
                            ? 'opacity-85 cursor-not-allowed'
                            : 'cursor-pointer hover:border-[var(--color-orbi-accent)]/60 hover:bg-[var(--color-orbi-surface-hover)]/60 group'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">
                                {isRestrictedInternal ? 'PaySafe Escrow Vault (Restricted)' : getWalletDisplayName(w)}
                              </span>
                              <span className={clsx('px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide', meta.badgeClass)}>
                                {meta.shortLabel}
                              </span>
                              {isRestrictedInternal ? (
                                <span
                                  title="Requires a banking/transaction role or ledger.read via admin registry"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-500/25 text-[9px] font-semibold text-amber-700 dark:text-amber-300"
                                >
                                  <Lock className="w-2.5 h-2.5" /> Restricted
                                </span>
                              ) : w.isMaskedFromUser ? (
                                <span
                                  title="Masked from end-user mobile app (display_mode: mask) — visible for Admin Audit"
                                  className="px-1.5 py-0.5 rounded bg-slate-500/12 border border-slate-500/25 text-[9px] font-medium text-[var(--color-orbi-text-muted)]"
                                >
                                  Admin-Only
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-1 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                              <span className="font-mono text-[10px] font-medium text-[var(--color-orbi-text-muted)]">
                                {w.currency}
                              </span>
                              {isRestrictedInternal ? (
                                <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                                  PSF-••••
                                </span>
                              ) : (
                                <CopyId value={w.id} />
                              )}
                            </div>
                          </div>
                          <StatusText status={w.status} />
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-2">
                          <span className="text-lg font-semibold font-numeric text-[var(--color-orbi-text)]">
                            {isRestrictedInternal ? '••••••' : formatMoney(w.availableBalance, w.currency)}
                          </span>
                          {isRestrictedInternal ? (
                            <span className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)]">
                              Held / Locked ••••••
                            </span>
                          ) : w.heldBalance > 0 ? (
                            <span className="text-[11px] font-numeric text-[var(--color-orbi-warning)]">
                              Held / Locked {formatMoney(w.heldBalance, w.currency)}
                            </span>
                          ) : null}
                        </div>
                        {!isRestrictedInternal && role === 'STAKING_VAULT' && (w.apyPct || w.stakedPrincipal) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-violet-700 dark:text-violet-300 font-medium">
                            {w.apyPct && <span>{w.apyPct}% APY</span>}
                            {w.stakedPrincipal ? (
                              <span>· Principal {formatMoney(w.stakedPrincipal, w.currency)}</span>
                            ) : null}
                            {w.accruedYield ? (
                              <span>· Yield {formatMoney(w.accruedYield, w.currency)}</span>
                            ) : null}
                          </div>
                        )}
                        {!isRestrictedInternal && w.lockReason && (
                          <div className="mt-1 text-[10px] text-[var(--color-orbi-text-muted)] truncate" title={w.lockReason}>
                            {w.lockReason}
                          </div>
                        )}
                        <div className="mt-2 h-1.5 rounded-full bg-[var(--color-orbi-border)] overflow-hidden flex">
                          {isRestrictedInternal ? (
                            <div className="h-full w-full bg-slate-400/25" />
                          ) : (
                            <>
                              <div
                                className={clsx('h-full', meta.accentBarClass)}
                                style={{ width: `${100 - heldPct}%` }}
                              />
                              {heldPct > 0 && (
                                <div
                                  className="h-full bg-amber-500"
                                  style={{ width: `${heldPct}%` }}
                                />
                              )}
                            </>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-[var(--color-orbi-text-muted)] truncate">
                            {isRestrictedInternal
                              ? `Masked · ${w.sourceTable || meta.sourceTable}`
                              : `${canViewRawPiiByDefault(session?.role) ? w.ibanOrRef : maskIban(w.ibanOrRef)} · ${w.sourceTable || meta.sourceTable}`}
                          </span>
                          {isRestrictedInternal ? (
                            <span className="text-[var(--color-orbi-text-muted)] font-medium shrink-0 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Restricted (banking role required)
                            </span>
                          ) : (
                            <span className="text-[var(--color-orbi-accent)] font-medium shrink-0 inline-flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                              {canCredit ||
                              canDebit ||
                              canFreeze ||
                              hasPermission('wallet.freeze') ||
                              hasPermission('admin.freeze') ||
                              hasPermission('transaction.verify') ||
                              hasPermission('transaction.reverse')
                                ? 'Ledger & Controls'
                                : 'View Ledger (Read-Only)'}{' '}
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  };

                  return (
                    <div className="space-y-4">
                      {sovereignVaults.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                            <span>Sovereign Vaults (platform_vaults)</span>
                            <span>{sovereignVaults.length}</span>
                          </div>
                          {sovereignVaults.map(renderWalletCard)}
                        </div>
                      )}
                      {linkedVaults.length > 0 && (
                        <div className="space-y-2.5 pt-2 border-t border-[var(--color-orbi-border)]">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)]">
                            <span>Staking &amp; Sub-Wallets (wallets)</span>
                            <span>{linkedVaults.length}</span>
                          </div>
                          {linkedVaults.map(renderWalletCard)}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            </div>

            {/* 6-Month Volume Chart */}
            <section className="xl:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">6-Month Volume Trend</h2>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                    Settled inbound and outbound flow attributed to this customer profile
                  </p>
                </div>
                <CreditCard className="w-4 h-4 text-[var(--color-orbi-text-muted)] shrink-0 mt-0.5" />
              </div>
              <div className="flex-1 min-h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={user.volumeHistory} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <defs>
                      <linearGradient id={`userVolFill-${user.id}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={strokeColor} stopOpacity={0.22} />
                        <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 12 }} />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: tickColor, fontSize: 12 }}
                      tickFormatter={(v) => (v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: theme === 'dark' ? '#0F1520' : '#FFFFFF',
                        borderColor: theme === 'dark' ? 'rgba(148,163,184,0.2)' : '#E5E8EE',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
                      }}
                      formatter={(val: any) => [formatMoney(Number(val), 'USD'), 'Monthly Volume']}
                    />
                    <Area
                      type="monotone"
                      dataKey="volume"
                      stroke={strokeColor}
                      strokeWidth={2.2}
                      fill={`url(#userVolFill-${user.id})`}
                      animationDuration={450}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Tier-Specific Enabled Account Capabilities Grid */}
            <div className="xl:col-span-12">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-2.5">
                Enabled {tierTheme.label} Capabilities &amp; Rails
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {tierTheme.capabilities.map((cap) => (
                  <div
                    key={cap}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40 text-xs font-medium text-[var(--color-orbi-text)]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{cap}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Inline Account Activity History directly on the Prompting Page */}
            <section className="xl:col-span-12 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/55 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-orbi-text)]">
                    Account Activity History ({overviewActivities.length})
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    ['ALL', 'All'],
                    ['deposit', 'Deposits'],
                    ['withdrawal', 'Withdrawals'],
                    ['transfer', 'Transfers'],
                    ['staking', 'Staking'],
                    ['vault_shift', 'Vaults'],
                    ['fx', 'FX'],
                    ['on_hold', 'Holds / Rev'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOverviewActivityFilter(key)}
                      className={clsx(
                        'px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap',
                        overviewActivityFilter === key
                          ? 'bg-[var(--color-orbi-accent)] text-white'
                          : 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleExportUserStatement}
                    disabled={userTransactions.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 ml-1"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('activity')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] text-[11px] font-semibold hover:opacity-90 whitespace-nowrap"
                  >
                    Full Calendar Filter →
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-bg)]/50">
                      <th className="py-2.5 px-4">Reference</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Activity &amp; Rail</th>
                      <th className="py-2.5 px-3">DR → CR Source</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Trace</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                    {overviewActivities.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[var(--color-orbi-text-muted)]">
                          No account activity matches this filter.
                        </td>
                      </tr>
                    ) : (
                      overviewActivities.slice(0, 8).map((tx) => {
                        const visual = resolveActivityVisual(tx.type);
                        const cls = tx.movementCode ? { movementCode: tx.movementCode } : classifyTransactionMovement(tx);
                        return (
                          <tr
                            key={tx.id}
                            onClick={() => handleJumpTx(tx.id)}
                            className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                          >
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="font-mono font-medium text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">
                                {tx.id}
                              </span>
                              <div className="text-[10px] text-[var(--color-orbi-text-muted)] truncate max-w-[160px]">{tx.reference}</div>
                            </td>
                            <td className="py-2.5 px-3 text-[var(--color-orbi-text-muted)] whitespace-nowrap font-numeric">
                              {formatRelativeTime(tx.timestamp)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', visual.badgeClass)}>
                                  {visual.label}
                                </span>
                                {tx.isStacked && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] text-[9px] font-semibold">
                                    <Layers className="w-2.5 h-2.5" />
                                    {tx.ledgerLegs?.length ? `${tx.ledgerLegs.length}L` : 'Stack'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{tx.rail}</div>
                            </td>
                            <td className="py-2.5 px-3 max-w-[230px]">
                              <div className="font-mono text-[10px] text-[var(--color-orbi-text)] truncate">
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">DR</span> {tx.sourceWalletId} →{' '}
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">CR</span> {tx.targetWalletId}
                              </div>
                              <div className="text-[10px] text-[var(--color-orbi-text-muted)] truncate font-mono mt-0.5">
                                {cls.movementCode}
                                {tx.intermediateVaultId ? ` · via ${tx.intermediateVaultId}` : ''}
                              </div>
                            </td>
                            <td className={clsx('py-2.5 px-3 text-right font-numeric font-semibold whitespace-nowrap', visual.amountClass)}>
                              {formatMoney(tx.amount, tx.currency)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap"><StatusText status={tx.status} /></td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-orbi-accent)]">
                                Inspect <ArrowUpRight className="w-3 h-3" />
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {overviewActivities.length > 8 && (
                <div className="px-4 py-2.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveTab('activity')}
                    className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    View all {overviewActivities.length} transactions with calendar date filtering →
                  </button>
                </div>
              )}
            </section>
          </motion.div>
        )}

        {activeTab === 'activity' && (
          <motion.section
            key="activity"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                <div>
                  <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Account Transactions</h2>
                  <p className="text-[11px] text-[var(--color-orbi-text-muted)]">
                    Filter by calendar date, rail, status, risk, or amount · click any row to inspect &amp; run RBAC controls
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hasTxFilters && (
                  <button
                    type="button"
                    onClick={clearTxFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <X className="w-3.5 h-3.5" />
                    Clear filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportUserStatement}
                  disabled={filteredTransactions.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 text-xs font-medium text-[var(--color-orbi-text)] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="px-5 py-3.5 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/40 space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <DateRangeFilter value={txDateRange} onChange={setTxDateRange} compact />
                <TableSearchInput
                  value={txSearch}
                  onChange={setTxSearch}
                  placeholder="Search TXN ID, ref, wallet, hold reason…"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={txTypeFilter}
                  onChange={(e) => setTxTypeFilter(e.target.value)}
                  aria-label="Filter by transaction type"
                  className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-1.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
                >
                  <option value="ALL">All Types</option>
                  {txTypes.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}
                    </option>
                  ))}
                </select>

                <select
                  value={txRailFilter}
                  onChange={(e) => setTxRailFilter(e.target.value)}
                  aria-label="Filter by payment rail"
                  className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-1.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
                >
                  <option value="ALL">All Rails</option>
                  {txRails.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <select
                  value={txStatusFilter}
                  onChange={(e) => setTxStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-1.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="settled">Settled</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="on_hold">On Hold</option>
                  <option value="reversed">Reversed</option>
                  <option value="refunded">Refunded</option>
                  <option value="failed">Failed</option>
                </select>

                <select
                  value={txRiskFilter}
                  onChange={(e) => setTxRiskFilter(e.target.value)}
                  aria-label="Filter by risk level"
                  className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-1.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
                >
                  <option value="ALL">All Risk Levels</option>
                  <option value="LOW">Low Risk</option>
                  <option value="MEDIUM">Medium Risk</option>
                  <option value="HIGH">High Risk</option>
                  <option value="CRITICAL">Critical Risk</option>
                </select>

                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2 py-1">
                  <span className="text-[11px] text-[var(--color-orbi-text-muted)]">Amount</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={txMinAmount}
                    onChange={(e) => setTxMinAmount(e.target.value)}
                    placeholder="Min"
                    aria-label="Minimum amount"
                    className="w-16 bg-transparent text-xs font-numeric text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
                  />
                  <span className="text-[var(--color-orbi-text-muted)]">–</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={txMaxAmount}
                    onChange={(e) => setTxMaxAmount(e.target.value)}
                    placeholder="Max"
                    aria-label="Maximum amount"
                    className="w-16 bg-transparent text-xs font-numeric text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Filtered Summary Strip */}
            <div className="px-5 py-2.5 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs">
              <div className="text-[var(--color-orbi-text-muted)]">
                Showing <span className="font-numeric font-semibold text-[var(--color-orbi-text)]">{filteredTransactions.length}</span> of{' '}
                <span className="font-numeric">{userTransactions.length}</span> transactions
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-numeric">
                <span className="text-[var(--color-orbi-text-muted)]">
                  Gross: <strong className="text-[var(--color-orbi-text)]">{formatMoney(filteredTxStats.grossUsd, 'USD')}</strong>
                </span>
                <span className="text-[var(--color-orbi-text-muted)]">
                  Held:{' '}
                  <strong className={filteredTxStats.heldUsd > 0 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text)]'}>
                    {formatMoney(filteredTxStats.heldUsd, 'USD')}
                  </strong>
                </span>
                <span className="text-[var(--color-orbi-text-muted)]">
                  Fees: <strong className="text-[var(--color-orbi-text)]">{formatMoney(filteredTxStats.feesUsd, 'USD')}</strong>
                </span>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <div className="text-sm text-[var(--color-orbi-text-muted)]">
                  {userTransactions.length === 0
                    ? 'No transactions recorded for this profile yet.'
                    : 'No transactions match your selected calendar dates or filters.'}
                </div>
                {hasTxFilters && (
                  <button
                    type="button"
                    onClick={clearTxFilters}
                    className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    Reset all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                      <th className="py-2.5 px-5">Transaction</th>
                      <th className="py-2.5 px-4">Type &amp; Rail</th>
                      <th className="py-2.5 px-4">Wallets</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Risk</th>
                      <th className="py-2.5 px-5 text-right">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                    {filteredTransactions.map((tx) => {
                      const visual = resolveActivityVisual(tx.type);
                      return (
                      <tr
                        key={tx.id}
                        onClick={() => handleJumpTx(tx.id)}
                        className="hover:bg-[var(--color-orbi-surface-hover)] cursor-pointer transition-colors group"
                      >
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-medium text-[var(--color-orbi-text)] group-hover:text-[var(--color-orbi-accent)]">
                              {tx.id}
                            </span>
                            <ArrowUpRight className="w-3 h-3 text-[var(--color-orbi-accent)] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)]">{tx.reference}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide', visual.badgeClass)}>
                              {visual.label}
                            </span>
                            {tx.isStacked && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] text-[9px] font-semibold">
                                <Layers className="w-2.5 h-2.5" />
                                {tx.ledgerLegs?.length ? `${tx.ledgerLegs.length}L` : 'Stack'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{tx.rail}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-[var(--color-orbi-text-muted)]">
                          <div><span className="text-amber-600 dark:text-amber-400 font-semibold">DR</span> {tx.sourceWalletId}</div>
                          <div className="opacity-85">→ <span className="text-emerald-600 dark:text-emerald-400 font-semibold">CR</span> {tx.targetWalletId}</div>
                          {tx.intermediateVaultId && (
                            <div className="text-[10px] text-indigo-600 dark:text-indigo-400">via {tx.intermediateVaultId}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-numeric whitespace-nowrap">
                          <div className={clsx('text-xs font-semibold', visual.amountClass)}>
                            {formatMoney(tx.amount, tx.currency)}
                          </div>
                          {tx.fee > 0 && (
                            <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                              Fee {formatMoney(tx.fee, tx.currency)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusText status={tx.status} />
                          {tx.holdReason && (
                            <div className="text-[10px] text-[var(--color-orbi-warning)] max-w-[160px] truncate mt-0.5" title={tx.holdReason}>
                              {tx.holdReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusText status={tx.riskLevel} />
                        </td>
                        <td className="py-3.5 px-5 text-right text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap font-numeric">
                          <div>{formatDateTime(tx.timestamp)}</div>
                          <div className="text-[11px] opacity-75">{formatRelativeTime(tx.timestamp)}</div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </motion.section>
        )}

        {activeTab === 'investigation' && (
          <motion.div
            key="investigation"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="space-y-5"
          >
            {/* Case Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'KYC Cases', count: linkedIdentityCases.length, tone: linkedIdentityCases.some((c) => c.status !== 'APPROVED') ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-text)]' },
                { label: 'Risk Alerts', count: linkedRiskAlerts.length, tone: linkedRiskAlerts.some((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING') ? 'text-[var(--color-orbi-danger)]' : 'text-[var(--color-orbi-text)]' },
                { label: 'Support Tickets', count: linkedSupportCases.length, tone: linkedSupportCases.some((s) => s.status !== 'RESOLVED') ? 'text-[var(--color-orbi-accent)]' : 'text-[var(--color-orbi-text)]' },
                { label: 'Approvals', count: linkedApprovals.length, tone: 'text-[var(--color-orbi-text)]' },
                { label: 'Audit Events', count: linkedAuditEvents.length, tone: 'text-[var(--color-orbi-text)]' },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3.5"
                >
                  <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">{kpi.label}</div>
                  <div className={clsx('mt-1 text-xl font-semibold font-numeric', kpi.tone)}>{kpi.count}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Risk Alerts */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    <ShieldAlert className="w-4 h-4 text-[var(--color-orbi-danger)]" />
                    Risk &amp; Fraud Alerts
                  </h2>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'risk' } }))}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    Risk Console <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
                {linkedRiskAlerts.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No active or historical risk alerts linked to this account.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {linkedRiskAlerts.map((alert) => (
                      <div key={alert.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-semibold text-[var(--color-orbi-text)]">{alert.id}</span>
                              <StatusText status={alert.severity} />
                              <StatusText status={alert.status} />
                            </div>
                            <div className="mt-1 text-sm font-medium text-[var(--color-orbi-text)]">{alert.title}</div>
                          </div>
                          <div className="text-xs font-numeric font-semibold text-[var(--color-orbi-danger)] shrink-0">
                            {formatMoney(alert.amountAtRiskUsd, 'USD')}
                          </div>
                        </div>
                        <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">{alert.description}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                            {alert.countryName} · Assigned {alert.assignedTo} · {formatRelativeTime(alert.createdAt)}
                          </span>
                          {canActRisk && alert.status !== 'RESOLVED' && (
                            <div className="flex items-center gap-1.5">
                              {alert.status === 'OPEN' && (
                                <button
                                  type="button"
                                  onClick={() => handleInlineRiskTransition(alert, 'INVESTIGATING')}
                                  className="px-2 py-1 rounded-lg border border-[var(--color-orbi-border)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                                >
                                  Investigate
                                </button>
                              )}
                              {alert.status !== 'CONTAINED' && (
                                <button
                                  type="button"
                                  onClick={() => handleInlineRiskTransition(alert, 'CONTAINED')}
                                  className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-[11px] font-medium text-white"
                                >
                                  Contain
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleInlineRiskTransition(alert, 'RESOLVED')}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-medium text-white"
                              >
                                Resolve
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* KYC / Identity Cases */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    <FileSearch className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                    Identity &amp; KYC Cases
                  </h2>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'identity-cases' } }))}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    KYC Queue <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
                {linkedIdentityCases.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No KYC/KYB case packets linked to this profile.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {linkedIdentityCases.map((item) => (
                      <div key={item.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-[var(--color-orbi-text)]">{item.id}</span>
                            <StatusText status={item.status} />
                            <span className="text-[11px] text-[var(--color-orbi-text-muted)]">{item.documentType.replace(/_/g, ' ')}</span>
                          </div>
                          <span className="text-xs font-numeric text-[var(--color-orbi-text-secondary)]">
                            OCR {item.ocrMatchPct}% · Risk {item.riskScore}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">{item.notes}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                            Liveness: {item.livenessStatus}
                            {item.pepMatch ? ' · PEP Hit' : ''}
                            {item.sanctionHit ? ' · Sanctions Hit' : ''}
                          </span>
                          {canReviewKyc && item.status !== 'APPROVED' && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleInlineIdentityDecision(item, 'APPROVED')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-medium text-white"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInlineIdentityDecision(item, 'RESUBMIT_REQUESTED')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-[11px] font-medium text-white"
                              >
                                <RotateCcw className="w-3 h-3" /> Resubmit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInlineIdentityDecision(item, 'REJECTED')}
                                className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-[11px] font-medium text-white"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Support & Dispute Cases */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    <Headphones className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                    Support &amp; Dispute Cases
                  </h2>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'support', search: user.name } }))}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                  >
                    Support Queue <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
                {linkedSupportCases.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No support or dispute tickets linked to this account.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {linkedSupportCases.map((ticket) => {
                      const latestMsg = ticket.messages[ticket.messages.length - 1];
                      return (
                        <div key={ticket.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-semibold text-[var(--color-orbi-text)]">{ticket.id}</span>
                                <StatusText status={ticket.priority === 'URGENT' ? 'CRITICAL' : ticket.priority} />
                                <StatusText status={ticket.status === 'IN_PROGRESS' ? 'IN_REVIEW' : ticket.status === 'ESCALATED' ? 'HIGH' : ticket.status} />
                              </div>
                              <div className="mt-1 text-sm font-medium text-[var(--color-orbi-text)]">{ticket.subject}</div>
                            </div>
                            {ticket.relatedTransactionRef && (
                              <button
                                type="button"
                                onClick={() => handleJumpTx(ticket.relatedTransactionRef!)}
                                className="font-mono text-[11px] text-[var(--color-orbi-accent)] hover:underline shrink-0"
                              >
                                {ticket.relatedTransactionRef} →
                              </button>
                            )}
                          </div>
                          {latestMsg && (
                            <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed line-clamp-2">
                              <strong className="text-[var(--color-orbi-text-secondary)]">{latestMsg.sender}:</strong> {latestMsg.body}
                            </p>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                            <span>Assigned {ticket.assignedTo} · Updated {formatRelativeTime(ticket.updatedAt)}</span>
                            <button
                              type="button"
                              onClick={() =>
                                window.dispatchEvent(
                                  new CustomEvent('app:navigate', { detail: { view: 'support', search: ticket.id } })
                                )
                              }
                              className="font-medium text-[var(--color-orbi-accent)] hover:underline"
                            >
                              Open Thread →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Approvals & Documents */}
              <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-orbi-text)]">
                    <FolderOpen className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                    Approvals &amp; Documents
                  </h2>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'approvals' } }))}
                      className="text-[var(--color-orbi-accent)] hover:underline"
                    >
                      Approvals
                    </button>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'documents' } }))}
                      className="text-[var(--color-orbi-accent)] hover:underline"
                    >
                      Documents
                    </button>
                  </div>
                </div>

                {linkedApprovals.length === 0 && linkedDocuments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                    No dual-control approvals or review documents linked to this profile.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {linkedApprovals.map((apr) => (
                      <div key={apr.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <ClipboardList className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
                            <span className="font-mono font-medium text-[var(--color-orbi-text)]">{apr.id}</span>
                            <StatusText status={apr.status} />
                          </div>
                          <div className="text-xs text-[var(--color-orbi-text-secondary)] truncate mt-0.5">{apr.title}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('app:navigate', { detail: { view: 'approvals', params: { focus: apr.id } } })
                            )
                          }
                          className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline shrink-0"
                        >
                          Open →
                        </button>
                      </div>
                    ))}
                    {linkedDocuments.map((doc) => (
                      <div key={doc.id} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <FileText className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] shrink-0" />
                            <span className="font-mono font-medium text-[var(--color-orbi-text)]">{doc.id}</span>
                            <StatusText status={doc.status} />
                          </div>
                          <div className="text-xs text-[var(--color-orbi-text-secondary)] truncate mt-0.5">
                            {doc.documentType.replace(/_/g, ' ')} · Ref {doc.referenceCode}
                          </div>
                        </div>
                        <span className="text-[11px] text-[var(--color-orbi-text-muted)] shrink-0">Exp {doc.expiryDate}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Linked Audit Events Timeline */}
            <section className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Linked Audit Trail</h2>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'logs', search: user.id } }))}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
                >
                  View Full Audit Log <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
              {linkedAuditEvents.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                  No audit events recorded for this account yet. Actions taken here or on linked transactions appear immediately.
                </p>
              ) : (
                <div className="divide-y divide-[var(--color-orbi-border)]">
                  {linkedAuditEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-semibold text-[var(--color-orbi-text)]">{ev.action}</span>
                          <StatusText status={ev.riskSensitivity} />
                          <span className="text-[var(--color-orbi-text-muted)]">{ev.actorId} ({ev.actorRole.replace(/_/g, ' ')})</span>
                        </div>
                        {ev.summary && (
                          <div className="text-[var(--color-orbi-text-muted)] mt-0.5 truncate">{ev.summary}</div>
                        )}
                      </div>
                      <div className="text-[11px] font-numeric text-[var(--color-orbi-text-muted)] whitespace-nowrap shrink-0">
                        {formatDateTime(ev.timestamp)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {activeTab === 'devices' && (
          <motion.div
            key="devices"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5"
          >
            <section className="lg:col-span-5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-3">
              <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)]">Identity Verification Summary</h2>
              <div className="divide-y divide-[var(--color-orbi-border)] text-xs">
                <div className="py-2.5 flex justify-between gap-3">
                  <span className="text-[var(--color-orbi-text-muted)]">KYC Status</span>
                  <StatusText status={user.kycStatus} />
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <span className="text-[var(--color-orbi-text-muted)]">Account Tier</span>
                  <span className="font-medium text-[var(--color-orbi-text)]">{user.tier}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <span className="text-[var(--color-orbi-text-muted)]">Jurisdiction</span>
                  <span className="font-medium text-[var(--color-orbi-text)]">{user.country}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <span className="text-[var(--color-orbi-text-muted)]">Risk Classification</span>
                  <StatusText status={user.riskLevel} />
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <span className="text-[var(--color-orbi-text-muted)]">Sanctions Screening</span>
                  <span className="inline-flex items-center gap-1 text-[var(--color-orbi-success)] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Cleared
                  </span>
                </div>
              </div>
            </section>

            <section className="lg:col-span-7 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5">
              <h2 className="text-[15px] font-semibold text-[var(--color-orbi-text)] mb-4">Registered Devices</h2>
              {user.devices.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--color-orbi-text-muted)]">
                  No devices have authenticated for this account yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {user.devices.map((dev) => {
                    const isMobile = /ios|android|iphone|pixel/i.test(`${dev.platform} ${dev.label}`);
                    const Icon = isMobile ? Smartphone : Laptop;
                    return (
                      <div
                        key={dev.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-4"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[var(--color-orbi-text-secondary)] shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[var(--color-orbi-text)] truncate">
                              {dev.label}
                            </div>
                            <div className="text-xs text-[var(--color-orbi-text-muted)]">
                              {dev.platform} · {dev.location} · Seen {formatRelativeTime(dev.lastSeen)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={clsx(
                              'text-xs font-medium',
                              dev.trusted ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-text-muted)]'
                            )}
                          >
                            {dev.trusted ? 'Trusted' : 'Revoked'}
                          </span>
                          {dev.trusted && (
                            <button
                              type="button"
                              disabled={!canManageDevices}
                              onClick={() => handleRevokeDevice(dev.id, dev.label)}
                              title={!canManageDevices ? 'Requires device.trust.manage permission' : undefined}
                              className={clsx(
                                'px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                                canManageDevices
                                  ? 'border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                                  : 'opacity-40 cursor-not-allowed border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)]'
                              )}
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {activeTab === 'notes' && (
          <motion.section
            key="notes"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: ORBI_EASE }}
            className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 space-y-5"
          >
            <form onSubmit={handleAddNote} className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-[var(--color-orbi-text)]">
                <MessageSquarePlus className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                Add Compliance / Operations Note
              </label>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={3}
                placeholder="Record customer verification details, exception context, or escalation findings…"
                className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3.5 py-2.5 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 focus:border-[var(--color-orbi-accent)]"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                  Signed by {actor} ({role.replace(/_/g, ' ')}) and appended to immutable audit log.
                </span>
                <button
                  type="submit"
                  disabled={!noteDraft.trim()}
                  className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-40 text-xs font-medium text-white transition-colors"
                >
                  Save Note
                </button>
              </div>
            </form>

            <div className="pt-4 border-t border-[var(--color-orbi-border)] space-y-3">
              {user.notes.length === 0 ? (
                <div className="py-8 text-center text-sm text-[var(--color-orbi-text-muted)]">
                  No compliance notes recorded yet.
                </div>
              ) : (
                user.notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--color-orbi-text)]">
                        {n.author}{' '}
                        <span className="text-[var(--color-orbi-text-muted)] font-normal">
                          · {n.role.replace(/_/g, ' ')}
                        </span>
                      </span>
                      <span className="text-[var(--color-orbi-text-muted)]">{formatDateTime(n.at)}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">
                      {n.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
        </div>

        {/* Sticky Clean Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[var(--color-orbi-text-muted)]">
            Last active: <span className="text-[var(--color-orbi-text)]">{formatDateTime(user.lastActiveAt)}</span>
            <span className="mx-2 opacity-40">·</span>
            Role scope: <span className="font-medium text-[var(--color-orbi-text-secondary)]">{role.replace(/_/g, ' ')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportUserStatement}
              disabled={filteredTransactions.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Statement CSV
            </button>
            <button
              type="button"
              onClick={() => handleJumpTx(user.name)}
              className="px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors"
            >
              Open in Transactions
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors"
            >
              Close Profile
            </button>
          </div>
        </div>
      </motion.div>

      <UserWalletLedgerModal
        userId={inspectWalletId ? user.id : null}
        walletId={inspectWalletId}
        onClose={() => setInspectWalletId(null)}
        onOpenTransaction={onOpenTransaction}
      />
    </div>
  );
}

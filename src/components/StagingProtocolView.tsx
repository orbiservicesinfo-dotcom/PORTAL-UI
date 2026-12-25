import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitPullRequestArrow,
  HelpCircle,
  Maximize2,
  MessageSquare,
  Minimize2,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  Ticket,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import type {
  BranchRecord,
  StagingAttachment,
  StagingDocCategory,
  StagingPacket,
  StagingPacketType,
  StagingPriority,
  StagingTier,
  SupportCase,
  ViewState,
} from '../types';
import { useAuth } from '../lib/auth';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useBranchStore } from '../lib/branchStore';
import { filterAccessibleBranches, ROLE_META } from '../lib/rbac';
import {
  ESCALATION_BADGE_LABELS,
  findNextTierBranches,
  formatFileSize,
  getEscalationBadgeKey,
  getNextPriority,
  getSlaCountdown,
  isRoutineHandoff,
  isTrueEscalation,
  MAX_INLINE_FILE_BYTES,
  resolveBranchTier,
  slaHoursFor,
  STAGING_DOC_CATEGORY_LABELS,
  STAGING_PRIORITY_LABELS,
  STAGING_STATUS_LABELS,
  STAGING_TIER_LABELS,
  STAGING_TYPE_LABELS,
  stagingActions,
  useStagingStore,
} from '../lib/stagingStore';
import { useActionModal } from './ui/ActionModal';
import {
  ExportButton,
  MetricTile,
  PageHeader,
  SegmentedTabs,
  TableSearchInput,
  downloadCsv,
  formatDateTime,
  formatRelativeTime,
} from './ui/Primitives';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';

type QueueFilter = 'ALL' | 'ESCALATIONS' | 'ROUTINE' | 'OVERDUE';
type StatusBucketFilter = 'ALL' | 'PENDING_HQ' | 'IN_PROGRESS' | 'RESOLVED';
type DetailTab = 'thread' | 'docs' | 'routing';

const STAGE_ORDER: { key: StagingTier | 'RESOLVED'; label: string }[] = [
  { key: 'BRANCH', label: 'Origin Branch' },
  { key: 'REGIONAL_HUB', label: 'Regional Hub' },
  { key: 'HQ', label: 'HQ Review' },
  { key: 'RESOLVED', label: 'Resolved' },
];

function readFileAsAttachment(params: {
  file: File;
  category: StagingDocCategory;
  uploadedBy: string;
  uploadedByBranch: string;
}): Promise<StagingAttachment> {
  const { file, category, uploadedBy, uploadedByBranch } = params;
  const base: StagingAttachment = {
    id: `ATT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    category,
    uploadedBy,
    uploadedByBranch,
    uploadedAt: new Date().toISOString(),
  };

  if (file.size > MAX_INLINE_FILE_BYTES) {
    return Promise.resolve(base);
  }

  const previewable =
    file.type.startsWith('image/') ||
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.name.endsWith('.csv') ||
    file.name.endsWith('.txt');

  if (!previewable) {
    return Promise.resolve(base);
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        ...base,
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      });
    };
    reader.onerror = () => resolve(base);
    reader.readAsDataURL(file);
  });
}

function downloadAttachment(att: StagingAttachment) {
  if (att.dataUrl) {
    const a = document.createElement('a');
    a.href = att.dataUrl;
    a.download = att.name;
    a.click();
    return;
  }
  const blob = new Blob(
    [
      `ORBI Escalation Attachment Record\nFile: ${att.name}\nCategory: ${STAGING_DOC_CATEGORY_LABELS[att.category]}\nSize: ${formatFileSize(att.sizeBytes)}\nUploaded by: ${att.uploadedBy} (${att.uploadedByBranch})\nUploaded at: ${att.uploadedAt}\n`,
    ],
    { type: 'text/plain;charset=utf-8' }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${att.name}.metadata.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function priorityToneClass(priority: StagingPriority): string {
  if (priority === 'URGENT') return 'text-[var(--color-orbi-danger)]';
  if (priority === 'HIGH') return 'text-[var(--color-orbi-warning)]';
  return 'text-[var(--color-orbi-text-muted)]';
}

function priorityLabel(priority: StagingPriority): string {
  return STAGING_PRIORITY_LABELS[priority] || 'Normal';
}

function EscalatedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-orbi-danger)]/25 bg-[var(--color-orbi-danger)]/8 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-orbi-danger)] whitespace-nowrap">
      <Zap className="w-2.5 h-2.5 shrink-0" />
      Escalated
    </span>
  );
}

function EscalationStatusBadge({
  status,
  showSubstatus = false,
}: {
  status: StagingPacket['status'];
  showSubstatus?: boolean;
}) {
  const bucket = getEscalationBadgeKey(status);
  const subLabel =
    bucket === 'IN_PROGRESS' && status !== 'IN_REVIEW'
      ? STAGING_STATUS_LABELS[status]
      : bucket === 'RESOLVED' && status === 'CLOSED'
      ? 'Closed'
      : null;

  const toneClass =
    bucket === 'PENDING_HQ_REVIEW'
      ? 'border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]'
      : bucket === 'RESOLVED'
      ? 'border-[var(--color-orbi-success)]/30 bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]'
      : 'border-[var(--color-orbi-warning)]/30 bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]';

  const dotClass =
    bucket === 'PENDING_HQ_REVIEW'
      ? 'bg-[var(--color-orbi-danger)]'
      : bucket === 'RESOLVED'
      ? 'bg-[var(--color-orbi-success)]'
      : 'bg-[var(--color-orbi-warning)]';

  return (
    <div className="inline-flex flex-col items-start gap-0.5">
      <span
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap leading-tight',
          toneClass
        )}
      >
        {bucket === 'RESOLVED' ? (
          <CheckCircle2 className="w-3 h-3 shrink-0" />
        ) : (
          <span
            className={clsx(
              'w-1.5 h-1.5 rounded-full shrink-0',
              dotClass,
              bucket === 'PENDING_HQ_REVIEW' && 'animate-pulse'
            )}
          />
        )}
        {ESCALATION_BADGE_LABELS[bucket]}
      </span>
      {showSubstatus && subLabel && (
        <span className="text-[10px] text-[var(--color-orbi-text-muted)] pl-1 whitespace-nowrap">
          {subLabel}
        </span>
      )}
    </div>
  );
}

function SlaCountdownTimer({
  packet,
  nowMs,
  showBar = false,
}: {
  packet: Pick<StagingPacket, 'status' | 'slaDueAt' | 'createdAt' | 'resolvedAt' | 'updatedAt'>;
  nowMs: number;
  showBar?: boolean;
}) {
  const sla = getSlaCountdown(packet, nowMs);

  const textClass =
    sla.state === 'BREACHED'
      ? 'text-[var(--color-orbi-danger)]'
      : sla.state === 'WARNING'
      ? 'text-[var(--color-orbi-warning)]'
      : sla.state === 'MET'
      ? 'text-[var(--color-orbi-success)]'
      : sla.state === 'COMPLETED_LATE'
      ? 'text-[var(--color-orbi-text-muted)]'
      : 'text-[var(--color-orbi-text-secondary)]';

  const barClass =
    sla.state === 'BREACHED'
      ? 'bg-[var(--color-orbi-danger)]'
      : sla.state === 'WARNING'
      ? 'bg-[var(--color-orbi-warning)]'
      : sla.state === 'MET'
      ? 'bg-[var(--color-orbi-success)]'
      : sla.state === 'COMPLETED_LATE'
      ? 'bg-[var(--color-orbi-text-muted)]/60'
      : 'bg-[var(--color-orbi-accent)]';

  return (
    <div className={clsx('inline-flex flex-col gap-1', showBar ? 'min-w-[128px]' : '')}>
      <span className={clsx('inline-flex items-center gap-1 text-[11px] font-medium tabular-nums whitespace-nowrap', textClass)}>
        {sla.state === 'BREACHED' ? (
          <AlertTriangle className="w-3 h-3 shrink-0" />
        ) : sla.state === 'MET' ? (
          <CheckCircle2 className="w-3 h-3 shrink-0" />
        ) : (
          <Clock className="w-3 h-3 shrink-0" />
        )}
        {sla.label}
      </span>
      {showBar && (
        <div className="h-1 w-full rounded-full bg-[var(--color-orbi-border)]/70 overflow-hidden">
          <div
            className={clsx('h-full rounded-full transition-all duration-500', barClass)}
            style={{ width: `${sla.elapsedPct}%` }}
          />
        </div>
      )}
    </div>
  );
}

function getStageIndex(packet: StagingPacket): number {
  if (packet.status === 'RESOLVED' || packet.status === 'CLOSED') return 3;
  if (packet.currentStage === 'HQ') return 2;
  if (packet.currentStage === 'REGIONAL_HUB') return 1;
  return 0;
}

export function StagingProtocolView({
  onNavigate,
  initialPacketId,
}: {
  onNavigate?: (view: ViewState, params?: Record<string, any>) => void;
  initialPacketId?: string;
}) {
  const staging = useStagingStore();
  const branchStore = useBranchStore();
  const banking = useBankingStore();
  const { session, accessScope, canAccessBranch } = useAuth();
  const { openForm, confirm, toast } = useActionModal();

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusBucketFilter>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | StagingPacketType>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | StagingPriority>('ALL');
  const [search, setSearch] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('thread');
  const [selectedId, setSelectedId] = useState<string | null>(initialPacketId || null);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Composer & Reply state
  const [composerOpen, setComposerOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<StagingAttachment[]>([]);
  const [replyDocCategory, setReplyDocCategory] = useState<StagingDocCategory>('OTHER');
  const [previewDoc, setPreviewDoc] = useState<StagingAttachment | null>(null);
  const [customerUpdateOpen, setCustomerUpdateOpen] = useState(false);
  const replyFileInputRef = useRef<HTMLInputElement>(null);
  const docVaultFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedId && !previewDoc && !customerUpdateOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewDoc) {
        setPreviewDoc(null);
      } else if (customerUpdateOpen) {
        setCustomerUpdateOpen(false);
      } else if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else if (selectedId) {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, previewDoc, customerUpdateOpen, expandedWorkspace]);

  const closeHandoffModal = () => {
    setCustomerUpdateOpen(false);
    setExpandedWorkspace(false);
    setSelectedId(null);
  };

  const actorId = session?.user?.id || 'STF-00';
  const actorName = session?.user?.name || session?.user?.email || 'Operator';
  const actorRole = session?.role || 'CUSTOMER_CARE';

  const accessibleBranches = useMemo(
    () => filterAccessibleBranches(branchStore.branches, accessScope),
    [branchStore.branches, accessScope]
  );

  const operatorBranch: BranchRecord | undefined = useMemo(() => {
    if (branchStore.activeBranchId !== 'ALL' && canAccessBranch(branchStore.activeBranchId)) {
      const found = branchStore.branches.find((b) => b.id === branchStore.activeBranchId);
      if (found) return found;
    }
    if (accessScope.homeBranchId) {
      const found = branchStore.branches.find((b) => b.id === accessScope.homeBranchId);
      if (found) return found;
    }
    return accessibleBranches[0] || branchStore.branches[0];
  }, [branchStore.activeBranchId, branchStore.branches, accessScope.homeBranchId, accessibleBranches, canAccessBranch]);

  // Scope visible packets by operator access level
  const scopedPackets = useMemo(() => {
    if (accessScope.isHqFullAccess) return staging.packets;
    return staging.packets.filter(
      (p) =>
        canAccessBranch(p.originBranchId) ||
        canAccessBranch(p.currentOwnerBranchId) ||
        p.createdById === actorId
    );
  }, [staging.packets, accessScope.isHqFullAccess, canAccessBranch, actorId]);

  const filteredPackets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedPackets.filter((p) => {
      const badge = getEscalationBadgeKey(p.status);
      if (queueFilter === 'ESCALATIONS' && !isTrueEscalation(p, nowMs)) return false;
      if (queueFilter === 'ROUTINE' && !isRoutineHandoff(p, nowMs)) return false;
      if (queueFilter === 'OVERDUE' && getSlaCountdown(p, nowMs).state !== 'BREACHED') return false;
      if (statusFilter === 'PENDING_HQ' && badge !== 'PENDING_HQ_REVIEW') return false;
      if (statusFilter === 'IN_PROGRESS' && badge !== 'IN_PROGRESS') return false;
      if (statusFilter === 'RESOLVED' && badge !== 'RESOLVED') return false;
      if (typeFilter !== 'ALL' && p.type !== typeFilter) return false;
      if (priorityFilter !== 'ALL' && p.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        p.refCode.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.originBranchName.toLowerCase().includes(q) ||
        p.currentOwnerBranchName.toLowerCase().includes(q) ||
        (p.customerName || '').toLowerCase().includes(q) ||
        (p.linkedTicketId || '').toLowerCase().includes(q)
      );
    });
  }, [scopedPackets, queueFilter, statusFilter, typeFilter, priorityFilter, search, nowMs]);

  const activePacket = useMemo(() => {
    if (!selectedId) return null;
    return scopedPackets.find((p) => p.id === selectedId) || null;
  }, [selectedId, scopedPackets]);

  // Metrics (tabular-nums)
  const escalationsCount = scopedPackets.filter((p) => isTrueEscalation(p, nowMs)).length;
  const routineCount = scopedPackets.filter((p) => isRoutineHandoff(p, nowMs)).length;
  const pendingHqCount = scopedPackets.filter((p) => getEscalationBadgeKey(p.status) === 'PENDING_HQ_REVIEW').length;
  const inProgressCount = scopedPackets.filter((p) => getEscalationBadgeKey(p.status) === 'IN_PROGRESS').length;
  const breachedCount = scopedPackets.filter((p) => getSlaCountdown(p, nowMs).state === 'BREACHED').length;
  const totalDocsCount = scopedPackets.reduce((sum, p) => sum + p.attachments.length, 0);

  const canActOnPacket = (packet: StagingPacket) =>
    accessScope.isHqFullAccess ||
    canAccessBranch(packet.currentOwnerBranchId) ||
    canAccessBranch(packet.originBranchId) ||
    packet.createdById === actorId;

  const canResolvePacket = (packet: StagingPacket) => {
    if (packet.status === 'RESOLVED' || packet.status === 'CLOSED' || packet.status === 'DRAFT') return false;
    if (packet.currentStage === 'HQ') return accessScope.isHqFullAccess;
    return accessScope.isHqFullAccess || canAccessBranch(packet.currentOwnerBranchId);
  };

  const canRequestInfo = (packet: StagingPacket) => {
    if (packet.status === 'RESOLVED' || packet.status === 'CLOSED' || packet.status === 'DRAFT') return false;
    return accessScope.isHqFullAccess || canAccessBranch(packet.currentOwnerBranchId);
  };

  const getEscalationTargets = (packet: StagingPacket): BranchRecord[] => {
    const ownerBranch = branchStore.branches.find((b) => b.id === packet.currentOwnerBranchId);
    const { regionalOptions, hqOptions } = findNextTierBranches(ownerBranch, branchStore.branches);
    return [...regionalOptions, ...hqOptions].filter((b) => b.id !== packet.currentOwnerBranchId);
  };

  const handleReplyFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const processed = await Promise.all(
      Array.from(files).map((file) =>
        readFileAsAttachment({
          file,
          category: replyDocCategory,
          uploadedBy: actorName,
          uploadedByBranch: operatorBranch?.name || 'ORBI Branch',
        })
      )
    );
    setReplyFiles((prev) => [...prev, ...processed]);
    if (replyFileInputRef.current) replyFileInputRef.current.value = '';
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePacket) return;
    if (!replyText.trim() && replyFiles.length === 0) return;
    stagingActions.addReply({
      packetId: activePacket.id,
      body: replyText.trim() || `Attached ${replyFiles.length} supporting file${replyFiles.length === 1 ? '' : 's'}.`,
      attachments: replyFiles.length > 0 ? replyFiles : undefined,
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || activePacket.originBranchId,
      actorBranchName: operatorBranch?.name || activePacket.originBranchName,
    });
    setReplyText('');
    setReplyFiles([]);
    toast('Update sent in handoff cycle.', 'success');
  };

  const handleUploadVaultDocs = async (files: FileList | null) => {
    if (!activePacket || !files || files.length === 0) return;
    const processed = await Promise.all(
      Array.from(files).map((file) =>
        readFileAsAttachment({
          file,
          category: replyDocCategory,
          uploadedBy: actorName,
          uploadedByBranch: operatorBranch?.name || 'ORBI Branch',
        })
      )
    );
    stagingActions.addDocuments({
      packetId: activePacket.id,
      attachments: processed,
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || activePacket.originBranchId,
      actorBranchName: operatorBranch?.name || activePacket.originBranchName,
    });
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'STAGING_DOCUMENT_UPLOADED',
      actorId,
      actorRole,
      targetId: activePacket.refCode,
      status: 'SUCCESS',
      riskSensitivity: 'LOW',
      summary: `Uploaded ${processed.length} document(s) to ${activePacket.refCode}.`,
    });
    if (docVaultFileInputRef.current) docVaultFileInputRef.current.value = '';
    toast(`Uploaded ${processed.length} file${processed.length === 1 ? '' : 's'}.`, 'success');
  };

  const handleEscalatePacket = async (packet: StagingPacket) => {
    const targets = getEscalationTargets(packet);
    if (targets.length === 0) {
      toast('This packet is already at the highest HQ stage.', 'info');
      return;
    }
    const values = await openForm({
      title: `Escalate ${packet.refCode}`,
      description: 'Route this case upward to a Regional Hub or HQ Command with a handoff note.',
      confirmLabel: 'Escalate Packet',
      fields: [
        {
          name: 'destinationBranchId',
          label: 'Destination Higher Branch / HQ',
          type: 'select',
          required: true,
          defaultValue: targets[0].id,
          options: targets.map((b) => ({
            value: b.id,
            label: `${STAGING_TIER_LABELS[resolveBranchTier(b)]} — ${b.country} · ${b.name}`,
          })),
        },
        {
          name: 'note',
          label: 'Handoff Note / Reason for Escalation',
          type: 'textarea',
          required: true,
          placeholder: 'Summarize findings, actions already taken, and what decision or help is needed...',
        },
      ],
    });
    if (!values) return;
    const dest = branchStore.branches.find((b) => b.id === values.destinationBranchId);
    if (!dest) return;
    stagingActions.escalatePacket({
      packetId: packet.id,
      destinationBranch: dest,
      note: String(values.note),
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.currentOwnerBranchId,
      actorBranchName: operatorBranch?.name || packet.currentOwnerBranchName,
    });
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'STAGING_PACKET_ESCALATED',
      actorId,
      actorRole,
      targetId: packet.refCode,
      status: 'SUCCESS',
      riskSensitivity: 'MEDIUM',
      summary: `Routed ${packet.refCode} to ${dest.name}.`,
    });
    toast(`Escalated ${packet.refCode} to ${dest.name}.`, 'success');
  };

  const handleAcceleratePacket = async (packet: StagingPacket) => {
    const nextPriority = getNextPriority(packet.priority);
    const targetPriority: StagingPriority = nextPriority || 'URGENT';
    const currentHours = slaHoursFor(packet.priority);
    const nextHours = slaHoursFor(targetPriority);
    const description = nextPriority
      ? `Raises priority from ${priorityLabel(packet.priority)} (${currentHours}h SLA) to ${priorityLabel(targetPriority)} (${nextHours}h SLA), flags the handoff as Escalated, and records your action in the audit trail.`
      : `Flags this handoff as Escalated under ${priorityLabel(targetPriority)} priority (${nextHours}h SLA) and records your action in the audit trail.`;

    const values = await openForm({
      title: `Accelerate ${packet.refCode}`,
      description,
      confirmLabel: nextPriority ? `Bump to ${priorityLabel(targetPriority)}` : 'Mark Escalated',
      fields: [
        {
          name: 'note',
          label: 'Acceleration Reason (optional)',
          type: 'textarea',
          required: false,
          placeholder: 'e.g., Customer waiting at counter, settlement cut-off approaching, or exceeds branch threshold...',
        },
      ],
    });
    if (!values) return;
    const outcome = stagingActions.acceleratePacket({
      packetId: packet.id,
      note: String(values.note || ''),
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.currentOwnerBranchId,
      actorBranchName: operatorBranch?.name || packet.currentOwnerBranchName,
    });
    if (!outcome) return;
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'HANDOFF_PRIORITY_ACCELERATED',
      actorId,
      actorRole,
      targetId: packet.refCode,
      status: 'SUCCESS',
      riskSensitivity: outcome.nextPriority === 'URGENT' ? 'HIGH' : 'MEDIUM',
      summary: `Accelerated ${packet.refCode} (${priorityLabel(outcome.previousPriority)} → ${priorityLabel(outcome.nextPriority)}, ${nextHours}h SLA).`,
    });
    toast(
      nextPriority
        ? `${packet.refCode} raised to ${priorityLabel(outcome.nextPriority)} (${nextHours}h SLA).`
        : `${packet.refCode} marked as Escalated.`,
      'success'
    );
  };

  const handleDispatchDraft = async (packet: StagingPacket) => {
    const origin = branchStore.branches.find((b) => b.id === packet.originBranchId);
    const { regionalOptions, hqOptions } = findNextTierBranches(origin, branchStore.branches);
    const targets = [...regionalOptions, ...hqOptions];
    if (targets.length === 0) return;
    const values = await openForm({
      title: `Send Draft ${packet.refCode}`,
      description: 'Choose the receiving Regional Hub or HQ desk to start the communication cycle.',
      confirmLabel: 'Send Packet',
      fields: [
        {
          name: 'destinationBranchId',
          label: 'Target Branch / HQ',
          type: 'select',
          required: true,
          defaultValue: targets[0].id,
          options: targets.map((b) => ({
            value: b.id,
            label: `${STAGING_TIER_LABELS[resolveBranchTier(b)]} — ${b.name}`,
          })),
        },
        { name: 'note', label: 'Dispatch Note', type: 'textarea', placeholder: 'Optional context for reviewer...' },
      ],
    });
    if (!values) return;
    const dest = branchStore.branches.find((b) => b.id === values.destinationBranchId);
    if (!dest) return;
    stagingActions.dispatchDraft({
      packetId: packet.id,
      destinationBranch: dest,
      note: String(values.note || ''),
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.originBranchId,
      actorBranchName: operatorBranch?.name || packet.originBranchName,
    });
    toast(`Dispatched ${packet.refCode} to ${dest.name}.`, 'success');
  };

  const handleRequestMoreInfo = async (packet: StagingPacket) => {
    const values = await openForm({
      title: `Request Info — ${packet.refCode}`,
      description: `Ask ${packet.originBranchName} for missing documents, receipts, or clarification.`,
      confirmLabel: 'Send Request',
      fields: [
        {
          name: 'prompt',
          label: 'Information / Documents Needed',
          type: 'textarea',
          required: true,
          placeholder: 'Specify exact document or detail the originating branch should upload...',
        },
      ],
    });
    if (!values) return;
    stagingActions.requestMoreInfo({
      packetId: packet.id,
      prompt: String(values.prompt),
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.currentOwnerBranchId,
      actorBranchName: operatorBranch?.name || packet.currentOwnerBranchName,
    });
    toast('Requested additional details from originating branch.', 'success');
  };

  const handleOpenLinkedTicket = async (packet: StagingPacket) => {
    if (packet.linkedTicketId) {
      onNavigate?.('support', { caseId: packet.linkedTicketId });
      return;
    }
    const values = await openForm({
      title: `Open Support Ticket for ${packet.refCode}`,
      description: 'Creates a live ticket in Support Cases linked to this escalation.',
      confirmLabel: 'Create Linked Ticket',
      fields: [
        { name: 'subject', label: 'Ticket Subject', type: 'text', required: true, defaultValue: packet.title },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          defaultValue: 'PAYMENT',
          options: [
            { value: 'PAYMENT', label: 'Payment' },
            { value: 'KYC', label: 'KYC & Identity' },
            { value: 'MERCHANT_SETTLEMENT', label: 'Merchant Settlement' },
            { value: 'FRAUD_REPORT', label: 'Fraud Report' },
            { value: 'FX_RATE', label: 'FX Rate' },
            { value: 'ACCOUNT_ACCESS', label: 'Account Access' },
          ],
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          defaultValue: packet.priority === 'URGENT' ? 'URGENT' : packet.priority === 'HIGH' ? 'HIGH' : 'MEDIUM',
          options: [
            { value: 'URGENT', label: 'Urgent (2h SLA)' },
            { value: 'HIGH', label: 'High (8h SLA)' },
            { value: 'MEDIUM', label: 'Medium (24h SLA)' },
            { value: 'LOW', label: 'Low (48h SLA)' },
          ],
        },
      ],
    });
    if (!values) return;
    const createdTicket = bankingActions.createSupportCase(
      {
        customerId: packet.customerRef || 'BRANCH-INTERNAL',
        customerName: packet.customerName || packet.originBranchName,
        customerEmail: session?.user?.email || 'branch-ops@orbifinancial.com',
        subject: String(values.subject),
        category: values.category as SupportCase['category'],
        priority: values.priority as SupportCase['priority'],
        channel: 'IN_APP',
        relatedTransactionRef: packet.refCode,
        initialMessage: `[Escalation ${packet.refCode} · Origin: ${packet.originBranchName}]\n\n${packet.summary}`,
      },
      actorName,
      actorRole
    );
    stagingActions.linkSupportTicket({
      packetId: packet.id,
      ticketId: createdTicket.id,
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.originBranchId,
      actorBranchName: operatorBranch?.name || packet.originBranchName,
    });
    toast(`Opened ticket ${createdTicket.id} and linked to ${packet.refCode}.`, 'success');
  };

  const handleResolvePacket = async (packet: StagingPacket) => {
    const values = await openForm({
      title: `Resolve ${packet.refCode}`,
      description: 'Record the final decision or guidance returned to the originating branch.',
      confirmLabel: 'Mark Resolved',
      fields: [
        {
          name: 'resolutionNote',
          label: 'Resolution Summary',
          type: 'textarea',
          required: true,
          placeholder: 'Describe final action, approval reference, or guidance for the branch...',
        },
      ],
    });
    if (!values) return;
    stagingActions.resolvePacket({
      packetId: packet.id,
      resolutionNote: String(values.resolutionNote),
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.currentOwnerBranchId,
      actorBranchName: operatorBranch?.name || packet.currentOwnerBranchName,
    });
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'STAGING_PACKET_RESOLVED',
      actorId,
      actorRole,
      targetId: packet.refCode,
      status: 'SUCCESS',
      riskSensitivity: 'LOW',
      summary: `Resolved ${packet.refCode}.`,
    });
    toast(`${packet.refCode} marked resolved.`, 'success');
  };

  const handleReopenPacket = async (packet: StagingPacket) => {
    const { confirmed, reason } = await confirm({
      title: `Reopen ${packet.refCode}?`,
      description: 'Returns this communication packet to active review.',
      confirmLabel: 'Reopen Packet',
      requireReason: true,
    });
    if (!confirmed) return;
    stagingActions.reopenPacket({
      packetId: packet.id,
      reason,
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.originBranchId,
      actorBranchName: operatorBranch?.name || packet.originBranchName,
    });
    toast(`${packet.refCode} reopened.`, 'success');
  };

  const handleClosePacket = async (packet: StagingPacket) => {
    const { confirmed } = await confirm({
      title: `Close ${packet.refCode}?`,
      description: 'Confirms the branch acknowledged resolution and archives the communication cycle.',
      confirmLabel: 'Close Cycle',
    });
    if (!confirmed) return;
    stagingActions.closePacket({
      packetId: packet.id,
      actorId,
      actorName,
      actorRole,
      actorBranchId: operatorBranch?.id || packet.originBranchId,
      actorBranchName: operatorBranch?.name || packet.originBranchName,
    });
    toast(`${packet.refCode} closed.`, 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branch Handoffs"
        titleTooltip="Route escalations, info briefs, and file uploads from branches to regional hubs and HQ."
        subtitle="Route escalations, info briefs, and file uploads from branches to regional hubs and HQ."
        actions={
          <>
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'orbi-escalations.csv',
                  ['Ref', 'Title', 'Type', 'Priority', 'Escalated', 'Status Badge', 'Stage Status', 'SLA Countdown', 'SLA State', 'Origin Branch', 'Current Owner', 'Department', 'Ticket', 'Files', 'Updated'],
                  filteredPackets.map((p) => {
                    const sla = getSlaCountdown(p, nowMs);
                    return [
                      p.refCode,
                      p.title,
                      STAGING_TYPE_LABELS[p.type],
                      priorityLabel(p.priority),
                      isTrueEscalation(p, nowMs) ? 'Yes' : 'No',
                      ESCALATION_BADGE_LABELS[getEscalationBadgeKey(p.status)],
                      STAGING_STATUS_LABELS[p.status],
                      sla.label,
                      sla.state,
                      p.originBranchName,
                      p.currentOwnerBranchName,
                      p.departmentName,
                      p.linkedTicketId || '',
                      p.attachments.length,
                      p.updatedAt,
                    ];
                  })
                )
              }
            />
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Handoff
            </button>
          </>
        }
      />

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Pending HQ Review"
          value={pendingHqCount}
          meta="Awaiting HQ decision"
          tone={pendingHqCount > 0 ? 'danger' : 'default'}
          onClick={() => {
            setQueueFilter('ESCALATIONS');
            setStatusFilter('PENDING_HQ');
          }}
        />
        <MetricTile
          label="In Progress"
          value={inProgressCount}
          meta={`${routineCount} routine · ${escalationsCount} escalated`}
          tone="accent"
          onClick={() => {
            setQueueFilter('ALL');
            setStatusFilter('IN_PROGRESS');
          }}
        />
        <MetricTile
          label="SLA Overdue"
          value={breachedCount}
          meta={breachedCount > 0 ? 'Immediate escalation needed' : 'All active within SLA'}
          tone={breachedCount > 0 ? 'warning' : 'success'}
          onClick={() => {
            setQueueFilter('OVERDUE');
            setStatusFilter('ALL');
          }}
        />
        <MetricTile
          label="Attached Documents"
          value={totalDocsCount}
          meta="Across branch handoffs"
        />
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedTabs<QueueFilter>
          value={queueFilter}
          onChange={(next) => {
            setQueueFilter(next);
            if (next === 'OVERDUE') setStatusFilter('ALL');
          }}
          tabs={[
            { value: 'ALL', label: 'All', count: scopedPackets.length },
            { value: 'ESCALATIONS', label: 'Escalations Only', count: escalationsCount },
            { value: 'ROUTINE', label: 'Routine Handoffs', count: routineCount },
            { value: 'OVERDUE', label: 'SLA Overdue', count: breachedCount },
          ]}
        />
        <div className="flex items-center gap-2 flex-wrap">
          <TableSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search ref, branch, customer, ticket…"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusBucketFilter)}
            aria-label="Filter by status"
            className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_HQ">Pending HQ Review</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | StagingPacketType)}
            aria-label="Filter by handoff type"
            className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
          >
            <option value="ALL">All Types</option>
            {(Object.keys(STAGING_TYPE_LABELS) as StagingPacketType[]).map((k) => (
              <option key={k} value={k}>
                {STAGING_TYPE_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | StagingPriority)}
            aria-label="Filter by priority"
            className="h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs text-[var(--color-orbi-text)]"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="NORMAL">Normal</option>
          </select>
        </div>
      </div>

      {/* Full-Width Branch Handoffs Table */}
      <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          {filteredPackets.length === 0 ? (
            <div className="p-10 text-center space-y-3 max-w-md mx-auto">
              <div className="text-sm font-medium text-[var(--color-orbi-text)]">
                {queueFilter === 'ESCALATIONS'
                  ? 'No urgent escalations right now'
                  : queueFilter === 'ROUTINE'
                  ? 'No routine handoffs match this filter'
                  : queueFilter === 'OVERDUE'
                  ? 'No SLA-overdue handoffs'
                  : 'No branch handoffs match this filter'}
              </div>
              <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">
                {queueFilter === 'ESCALATIONS'
                  ? 'High and Urgent items, explicit escalations, HQ-routed requests, and SLA-breached handoffs appear here so reviewers can act fast.'
                  : queueFilter === 'ROUTINE'
                  ? 'Information briefs, standard document submissions, and Normal-priority non-escalated handoffs belong here.'
                  : queueFilter === 'OVERDUE'
                  ? 'All active branch handoffs are currently within their SLA countdown target.'
                  : 'Start a new branch handoff to route an escalation, share an info brief, or upload supporting files to a regional hub or HQ.'}
              </p>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Handoff
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--color-orbi-surface-elevated)] shadow-[0_1px_0_0_var(--color-orbi-border)]">
                  <tr className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                    <th className="py-2.5 px-4 whitespace-nowrap">Ref</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Handoff &amp; Route</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Priority</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">SLA Countdown</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Files</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-xs">
                  {filteredPackets.map((p) => {
                    const selected = activePacket?.id === p.id;
                    const escalated = isTrueEscalation(p, nowMs);
                    return (
                      <tr
                        key={p.id}
                        onClick={() => {
                          setSelectedId(p.id);
                          setDetailTab('thread');
                        }}
                        className={clsx(
                          'cursor-pointer transition-colors align-middle',
                          selected
                            ? 'bg-[var(--color-orbi-accent)]/[0.08]'
                            : 'hover:bg-[var(--color-orbi-surface-hover)]/50'
                        )}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[var(--color-orbi-accent)] tabular-nums">
                            {p.refCode}
                          </div>
                          {p.linkedTicketId && (
                            <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] text-[var(--color-orbi-text-muted)]">
                              <Ticket className="w-2.5 h-2.5" />
                              {p.linkedTicketId}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[360px]">
                          <div className="font-semibold text-[var(--color-orbi-text)] line-clamp-1 leading-snug">
                            {p.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] min-w-0 flex-wrap">
                            <span className="truncate">{p.originBranchName.split('—')[0].trim()}</span>
                            <ArrowRight className="w-3 h-3 shrink-0" />
                            <span className="truncate text-[var(--color-orbi-text-secondary)] font-medium">
                              {p.currentOwnerBranchName.split('—')[0].trim()}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{STAGING_TYPE_LABELS[p.type]}</span>
                            {escalated && <EscalatedBadge />}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={clsx('text-[11px] font-semibold', priorityToneClass(p.priority))}>
                            {priorityLabel(p.priority)}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <EscalationStatusBadge status={p.status} showSubstatus />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <SlaCountdownTimer packet={p} nowMs={nowMs} showBar />
                          <div className="mt-0.5 text-[10px] text-[var(--color-orbi-text-muted)] tabular-nums">
                            Due {formatDateTime(p.slaDueAt)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap tabular-nums text-[var(--color-orbi-text-muted)]">
                          {p.attachments.length > 0 ? (
                            <span className="inline-flex items-center justify-center gap-1 text-[11px]">
                              <Paperclip className="w-3 h-3" />
                              {p.attachments.length}
                            </span>
                          ) : (
                            <span className="text-[11px] opacity-50">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums text-[11px] text-[var(--color-orbi-text-muted)]">
                          {formatRelativeTime(p.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {/* Centered Branch Handoff Workspace Modal (matches User/Org Profile dialogs) */}
      <AnimatePresence>
        {activePacket && (() => {
          const badgeKey = getEscalationBadgeKey(activePacket.status);
          const sla = getSlaCountdown(activePacket, nowMs);
          const bannerGradient =
            badgeKey === 'PENDING_HQ_REVIEW'
              ? 'from-rose-700 via-red-700 to-amber-700'
              : badgeKey === 'RESOLVED'
              ? 'from-emerald-700 via-teal-700 to-cyan-700'
              : isTrueEscalation(activePacket, nowMs)
              ? 'from-amber-600 via-orange-600 to-rose-700'
              : 'from-slate-800 via-indigo-800 to-blue-700';

          return (
            <div
              className={clsx(
                'fixed inset-0 z-[85] flex items-center justify-center',
                expandedWorkspace ? 'p-0' : 'p-3 sm:p-5'
              )}
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={closeHandoffModal}
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-[4px]"
              />

              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={`Branch Handoff ${activePacket.refCode}`}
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
                {/* Signature Gradient Header Banner */}
                <div className={clsx('bg-gradient-to-r px-6 py-5 text-white shrink-0', bannerGradient)}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-inner mt-0.5">
                        <GitPullRequestArrow className="w-6 h-6 text-white" />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-mono font-semibold whitespace-nowrap tabular-nums">
                            {activePacket.refCode}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                            {ESCALATION_BADGE_LABELS[badgeKey]}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-medium whitespace-nowrap">
                            {priorityLabel(activePacket.priority)}
                          </span>
                          {isTrueEscalation(activePacket, nowMs) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/20 border border-white/30 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap">
                              <Zap className="w-3 h-3" />
                              Escalated
                            </span>
                          )}
                          <span className="text-[11px] text-white/80 whitespace-nowrap">
                            {STAGING_TYPE_LABELS[activePacket.type]}
                          </span>
                        </div>
                        <h2 className="text-lg sm:text-xl font-bold tracking-tight leading-snug">
                          {activePacket.title}
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/85">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-medium text-white">{activePacket.originBranchName}</span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
                            <span className="font-medium text-white">{activePacket.currentOwnerBranchName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Dept: {activePacket.departmentName}</span>
                          {activePacket.customerName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                Client: {activePacket.customerName}
                                {activePacket.customerRef ? ` (${activePacket.customerRef})` : ''}
                              </span>
                            </>
                          )}
                          {activePacket.linkedTicketId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => onNavigate?.('support', { caseId: activePacket.linkedTicketId })}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-white underline decoration-white/50 hover:decoration-white"
                              >
                                <Ticket className="w-3 h-3" />
                                {activePacket.linkedTicketId}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-4 shrink-0">
                      <div className="hidden md:block text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75">
                          SLA Countdown
                        </div>
                        <div className="text-lg font-bold font-numeric tracking-tight whitespace-nowrap flex items-center justify-end gap-1.5">
                          {sla.state === 'BREACHED' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0" />
                          ) : sla.state === 'MET' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-white/85 shrink-0" />
                          )}
                          {sla.label}
                        </div>
                        <div className="text-[11px] text-white/80 font-numeric whitespace-nowrap">
                          Due {formatDateTime(activePacket.slaDueAt)}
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
                          onClick={closeHandoffModal}
                          aria-label="Close branch handoff"
                          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dedicated Quick-Action Bar & Summary */}
                <div className="px-6 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/65 space-y-3 shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {activePacket.status === 'DRAFT' && canActOnPacket(activePacket) && (
                      <button
                        type="button"
                        onClick={() => handleDispatchDraft(activePacket)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send Packet
                      </button>
                    )}
                    {activePacket.status !== 'RESOLVED' &&
                      activePacket.status !== 'CLOSED' &&
                      canActOnPacket(activePacket) &&
                      (activePacket.priority !== 'URGENT' || !activePacket.isEscalated) && (
                        <button
                          type="button"
                          onClick={() => handleAcceleratePacket(activePacket)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-xs font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap transition-colors"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Raise Priority / Accelerate SLA
                        </button>
                      )}
                    {activePacket.status !== 'DRAFT' &&
                      activePacket.status !== 'RESOLVED' &&
                      activePacket.status !== 'CLOSED' &&
                      getEscalationTargets(activePacket).length > 0 &&
                      canActOnPacket(activePacket) && (
                        <button
                          type="button"
                          onClick={() => handleEscalatePacket(activePacket)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                          Escalate Up
                        </button>
                      )}
                    {canRequestInfo(activePacket) && (
                      <button
                        type="button"
                        onClick={() => handleRequestMoreInfo(activePacket)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-amber-500/40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-[var(--color-orbi-warning)]" />
                        Request Info
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenLinkedTicket(activePacket)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:border-[var(--color-orbi-accent)]/40 text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                    >
                      <Ticket className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                      {activePacket.linkedTicketId ? `Open ${activePacket.linkedTicketId}` : 'Open Ticket'}
                    </button>
                    {activePacket.linkedTicketId && (
                      <button
                        type="button"
                        onClick={() => setCustomerUpdateOpen(true)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/15 text-xs font-semibold text-sky-800 dark:text-sky-300 whitespace-nowrap transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Send Customer Update
                      </button>
                    )}
                    {canResolvePacket(activePacket) && (
                      <button
                        type="button"
                        onClick={() => handleResolvePacket(activePacket)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Resolved
                      </button>
                    )}
                    {activePacket.status === 'RESOLVED' && canActOnPacket(activePacket) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleClosePacket(activePacket)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap"
                        >
                          Close Cycle
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReopenPacket(activePacket)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen
                        </button>
                      </>
                    )}
                  </div>

                  {/* Clean horizontal 4-stage communication cycle bar */}
                  <div className="grid grid-cols-4 gap-2">
                    {STAGE_ORDER.map((stage, idx) => {
                      const currentIdx = getStageIndex(activePacket);
                      const done = idx < currentIdx || activePacket.status === 'RESOLVED' || activePacket.status === 'CLOSED';
                      const active = idx === currentIdx && activePacket.status !== 'RESOLVED' && activePacket.status !== 'CLOSED';
                      return (
                        <div key={stage.key} className="space-y-1">
                          <div
                            className={clsx(
                              'h-1.5 rounded-full transition-colors',
                              done
                                ? 'bg-[var(--color-orbi-success)]'
                                : active
                                ? 'bg-[var(--color-orbi-accent)]'
                                : 'bg-[var(--color-orbi-border)]'
                            )}
                          />
                          <div
                            className={clsx(
                              'text-[11px] truncate',
                              active
                                ? 'font-semibold text-[var(--color-orbi-text)]'
                                : done
                                ? 'font-medium text-[var(--color-orbi-success)]'
                                : 'text-[var(--color-orbi-text-muted)]'
                            )}
                          >
                            {idx + 1}. {stage.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Detail Tabs */}
                <div className="px-6 pt-3 pb-2.5 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
                  <SegmentedTabs<DetailTab>
                    value={detailTab}
                    onChange={setDetailTab}
                    tabs={[
                      { value: 'thread', label: 'Conversation', count: activePacket.timeline.length },
                      { value: 'docs', label: 'Documents', count: activePacket.attachments.length },
                      { value: 'routing', label: 'Routing & SLA' },
                    ]}
                  />
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] md:hidden">
                    <SlaCountdownTimer packet={activePacket} nowMs={nowMs} />
                  </div>
                </div>

                {/* Scrollable Tab Body */}
                <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--color-orbi-bg)]/35">
                  <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]/70">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-orbi-text-muted)] mb-1">
                      Summary
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--color-orbi-text-secondary)] leading-relaxed">
                      {activePacket.summary}
                    </p>
                  </div>

                  {detailTab === 'thread' && (
                    <div className="flex flex-col bg-[var(--color-orbi-surface)]">
                      <div className="p-6 space-y-4">
                    {activePacket.timeline.map((ev) => {
                      const isRouting = ev.kind === 'ROUTED_UPWARD' || ev.kind === 'SUBMITTED';
                      const isInfoReq = ev.kind === 'INFO_REQUESTED';
                      const isResolved = ev.kind === 'RESOLVED';
                      return (
                        <div key={ev.id} className="space-y-1.5 pb-4 border-b border-[var(--color-orbi-border)] last:border-b-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span className="font-semibold text-[var(--color-orbi-text)]">{ev.actorName}</span>
                              <span>({ROLE_META[ev.actorRole as keyof typeof ROLE_META]?.shortLabel || ev.actorRole})</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{ev.actorBranchName.split('—')[0].trim()}</span>
                              {isRouting && ev.toBranchName && (
                                <>
                                  <ArrowRight className="w-3 h-3 text-[var(--color-orbi-accent)] shrink-0" />
                                  <span className="text-[var(--color-orbi-accent)] font-medium truncate">
                                    {ev.toBranchName.split('—')[0].trim()}
                                  </span>
                                </>
                              )}
                              {isInfoReq && (
                                <span className="font-medium text-[var(--color-orbi-warning)]">· Info Requested</span>
                              )}
                              {isResolved && (
                                <span className="font-medium text-[var(--color-orbi-success)]">· Resolved</span>
                              )}
                              {ev.kind === 'PRIORITY_ACCELERATED' && (
                                <span className="inline-flex items-center gap-1 font-medium text-[var(--color-orbi-warning)]">
                                  · <Zap className="w-3 h-3" /> SLA Accelerated
                                </span>
                              )}
                              {ev.kind === 'TICKET_LINKED' && (
                                <span className="font-medium text-[var(--color-orbi-accent)]">· Ticket Linked</span>
                              )}
                              {ev.kind === 'CUSTOMER_UPDATE_SENT' && (
                                <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-300">
                                  · <MessageSquare className="w-3 h-3" /> Customer Update
                                </span>
                              )}
                            </div>
                            <span className="tabular-nums whitespace-nowrap shrink-0">
                              {formatDateTime(ev.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--color-orbi-text-secondary)] leading-relaxed whitespace-pre-wrap">
                            {ev.body}
                          </p>
                          {ev.attachments && ev.attachments.length > 0 && (
                            <div className="pt-1 flex flex-wrap gap-2">
                              {ev.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => (att.dataUrl ? setPreviewDoc(att) : downloadAttachment(att))}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-[11px] text-[var(--color-orbi-text)] transition-colors"
                                >
                                  <FileText className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
                                  <span className="truncate max-w-[180px]">{att.name}</span>
                                  <span className="text-[var(--color-orbi-text-muted)] tabular-nums">
                                    {formatFileSize(att.sizeBytes)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Reply Composer with Real File Upload */}
                  {activePacket.status !== 'CLOSED' && (
                    <form
                      onSubmit={handleSendReply}
                      className="p-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 space-y-2.5"
                    >
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        rows={2}
                        placeholder={
                          activePacket.status === 'NEEDS_MORE_INFO'
                            ? 'Respond with requested information or attach the missing document…'
                            : 'Write an update, question, or handoff note for the branch / HQ team…'
                        }
                        className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 py-2 text-xs text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 resize-none"
                      />
                      {replyFiles.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {replyFiles.map((f) => (
                            <span
                              key={f.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-[11px] text-[var(--color-orbi-text)]"
                            >
                              <Paperclip className="w-3 h-3 text-[var(--color-orbi-accent)]" />
                              <span className="truncate max-w-[160px]">{f.name}</span>
                              <button
                                type="button"
                                onClick={() => setReplyFiles((prev) => prev.filter((x) => x.id !== f.id))}
                                aria-label={`Remove ${f.name}`}
                                className="text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <input
                            ref={replyFileInputRef}
                            type="file"
                            multiple
                            className="hidden"
                            onChange={(e) => handleReplyFilesSelected(e.target.files)}
                          />
                          <button
                            type="button"
                            onClick={() => replyFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            Attach Files
                          </button>
                          <select
                            value={replyDocCategory}
                            onChange={(e) => setReplyDocCategory(e.target.value as StagingDocCategory)}
                            aria-label="Attachment category"
                            className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 text-[11px] text-[var(--color-orbi-text)]"
                          >
                            {(Object.keys(STAGING_DOC_CATEGORY_LABELS) as StagingDocCategory[]).map((cat) => (
                              <option key={cat} value={cat}>
                                {STAGING_DOC_CATEGORY_LABELS[cat]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="submit"
                          disabled={!replyText.trim() && replyFiles.length === 0}
                          className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-45 text-xs font-semibold text-white whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Update
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {detailTab === 'docs' && (
                <div className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs text-[var(--color-orbi-text-muted)]">
                      All supporting files, receipts, and ID scans submitted across this handoff cycle.
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={replyDocCategory}
                        onChange={(e) => setReplyDocCategory(e.target.value as StagingDocCategory)}
                        aria-label="Document category"
                        className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-[11px] text-[var(--color-orbi-text)]"
                      >
                        {(Object.keys(STAGING_DOC_CATEGORY_LABELS) as StagingDocCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {STAGING_DOC_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={docVaultFileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => handleUploadVaultDocs(e.target.files)}
                      />
                      <button
                        type="button"
                        onClick={() => docVaultFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Document
                      </button>
                    </div>
                  </div>

                  {activePacket.attachments.length === 0 ? (
                    <div className="py-10 text-center border border-dashed border-[var(--color-orbi-border)] rounded-xl space-y-2">
                      <FileText className="w-5 h-5 mx-auto text-[var(--color-orbi-text-muted)]" />
                      <div className="text-xs font-medium text-[var(--color-orbi-text)]">No documents uploaded yet</div>
                      <p className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        Attach bank slips, customer IDs, audit count sheets, or screenshots for reviewers.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                      {activePacket.attachments.map((att) => (
                        <div key={att.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--color-orbi-text)] truncate">{att.name}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                                {STAGING_DOC_CATEGORY_LABELS[att.category]} · {formatFileSize(att.sizeBytes)} · {att.uploadedBy} ({att.uploadedByBranch.split('—')[0].trim()}) · {formatRelativeTime(att.uploadedAt)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {att.dataUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(att)}
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-[11px] text-[var(--color-orbi-text)]"
                              >
                                <Eye className="w-3 h-3" />
                                Preview
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => downloadAttachment(att)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-[11px] text-[var(--color-orbi-text)]"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'routing' && (
                <div className="p-5 space-y-5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Originating Branch</div>
                      <div className="font-semibold text-[var(--color-orbi-text)]">{activePacket.originBranchName}</div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        {activePacket.originCountry} · {activePacket.originRegion}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Current Owner Stage</div>
                      <div className="font-semibold text-[var(--color-orbi-text)]">
                        {activePacket.currentOwnerBranchName}
                      </div>
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                        Tier: {STAGING_TIER_LABELS[activePacket.currentStage]}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">SLA Target &amp; Countdown</div>
                      <div className="space-y-1">
                        <SlaCountdownTimer packet={activePacket} nowMs={nowMs} showBar />
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums">
                          Due {formatDateTime(activePacket.slaDueAt)}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-[var(--color-orbi-text-muted)]">Linked Support Ticket</div>
                      {activePacket.linkedTicketId ? (
                        <button
                          type="button"
                          onClick={() => onNavigate?.('support', { caseId: activePacket.linkedTicketId })}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--color-orbi-accent)] hover:underline"
                        >
                          {activePacket.linkedTicketId}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <div className="text-[var(--color-orbi-text-muted)]">Not linked yet</div>
                      )}
                    </div>
                  </div>
                  {activePacket.resolutionNote && (
                    <div className="pt-4 border-t border-[var(--color-orbi-border)] space-y-1">
                      <div className="text-[11px] font-medium text-[var(--color-orbi-success)]">Resolution Decision</div>
                      <p className="text-[var(--color-orbi-text-secondary)] leading-relaxed">{activePacket.resolutionNote}</p>
                    </div>
                  )}
                  <div className="pt-4 border-t border-[var(--color-orbi-border)] text-[11px] text-[var(--color-orbi-text-muted)] space-y-1">
                    <div>
                      Created by {activePacket.createdByName} on {formatDateTime(activePacket.createdAt)}
                    </div>
                    <div>Last activity: {formatDateTime(activePacket.updatedAt)} · Status: {STAGING_STATUS_LABELS[activePacket.status]}</div>
                    <div>Total cycle updates: {activePacket.timeline.length} · Documents stored: {activePacket.attachments.length}</div>
                  </div>
                </div>
              )}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* New Staging Packet Modal */}
      <NewStagingPacketModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        originBranches={accessibleBranches.length > 0 ? accessibleBranches : branchStore.branches}
        allBranches={branchStore.branches}
        defaultOriginBranch={operatorBranch}
        departments={branchStore.departments}
        actorId={actorId}
        actorName={actorName}
        actorRole={actorRole}
        userEmail={session?.user?.email || 'branch-ops@orbifinancial.com'}
        defaultOpenTicket={banking.supportCases.length >= 0}
        onCreated={(pkt) => {
          setComposerOpen(false);
          setSelectedId(pkt.id);
          setDetailTab('thread');
          toast(
            pkt.status === 'DRAFT'
              ? `Saved draft ${pkt.refCode}.`
              : `Sent ${pkt.refCode} to ${pkt.currentOwnerBranchName}.`,
            'success'
          );
        }}
      />

      {/* Safe Inline File Preview Modal */}
      <AnimatePresence>
        {previewDoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewDoc(null)}
            className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-[4px] flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: ORBI_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">{previewDoc.name}</div>
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)]">
                    {STAGING_DOC_CATEGORY_LABELS[previewDoc.category]} · {formatFileSize(previewDoc.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadAttachment(previewDoc)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    aria-label="Close preview"
                    className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-5 max-h-[68vh] overflow-auto bg-[var(--color-orbi-bg)]">
                {previewDoc.dataUrl && previewDoc.mimeType.startsWith('image/') ? (
                  <img
                    src={previewDoc.dataUrl}
                    alt={previewDoc.name}
                    referrerPolicy="no-referrer"
                    className="max-w-full mx-auto rounded-lg"
                  />
                ) : (
                  <div className="text-center py-8 space-y-2 text-xs text-[var(--color-orbi-text-muted)]">
                    <FileText className="w-6 h-6 mx-auto text-[var(--color-orbi-accent)]" />
                    <div>Inline preview is available for image files. Use Download to open this file locally.</div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Send Customer Update Modal */}
      {activePacket && activePacket.linkedTicketId && (
        <SendCustomerUpdateModal
          open={customerUpdateOpen}
          onClose={() => setCustomerUpdateOpen(false)}
          packet={activePacket}
          linkedTicket={banking.supportCases.find((c) => c.id === activePacket.linkedTicketId)}
          actorId={actorId}
          actorName={actorName}
          actorRole={actorRole}
          actorBranchId={operatorBranch?.id || activePacket.currentOwnerBranchId}
          actorBranchName={operatorBranch?.name || activePacket.currentOwnerBranchName}
          onSent={(ticketId, statusUpdated) => {
            setCustomerUpdateOpen(false);
            setDetailTab('thread');
            toast(
              statusUpdated
                ? `Customer update sent on ${ticketId} and status updated to ${statusUpdated.replace(/_/g, ' ')}.`
                : `Customer update sent on ${ticketId}.`,
              'success'
            );
          }}
        />
      )}
    </div>
  );
}

// ── New Staging Packet Composer Modal ───────────────────────────────────────

function NewStagingPacketModal({
  open,
  onClose,
  originBranches,
  allBranches,
  defaultOriginBranch,
  departments,
  actorId,
  actorName,
  actorRole,
  userEmail,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  originBranches: BranchRecord[];
  allBranches: BranchRecord[];
  defaultOriginBranch?: BranchRecord;
  departments: { id: string; code: string; name: string }[];
  actorId: string;
  actorName: string;
  actorRole: ReturnType<typeof useAuth>['session'] extends { role: infer R } | null ? R : any;
  userEmail: string;
  defaultOpenTicket: boolean;
  onCreated: (packet: StagingPacket) => void;
}) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [type, setType] = useState<StagingPacketType>('CASE_REPORT');
  const [priority, setPriority] = useState<StagingPriority>('NORMAL');
  const [originBranchId, setOriginBranchId] = useState(defaultOriginBranch?.id || originBranches[0]?.id || '');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || 'DEP-OPS');
  const [customerName, setCustomerName] = useState('');
  const [customerRef, setCustomerRef] = useState('');
  const [openSupportTicket, setOpenSupportTicket] = useState(false);
  const [docCategory, setDocCategory] = useState<StagingDocCategory>('RECEIPT');
  const [attachments, setAttachments] = useState<StagingAttachment[]>([]);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedOrigin = useMemo(
    () => allBranches.find((b) => b.id === originBranchId) || defaultOriginBranch || originBranches[0],
    [allBranches, originBranchId, defaultOriginBranch, originBranches]
  );

  const destinationOptions = useMemo(() => {
    const { regionalOptions, hqOptions } = findNextTierBranches(selectedOrigin, allBranches);
    const higher = [...regionalOptions, ...hqOptions];
    return higher.length > 0 ? higher : allBranches.filter((b) => b.id !== selectedOrigin?.id);
  }, [selectedOrigin, allBranches]);

  const effectiveDestId =
    destinationBranchId && destinationOptions.some((b) => b.id === destinationBranchId)
      ? destinationBranchId
      : destinationOptions[0]?.id || allBranches[0]?.id || '';

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const processed = await Promise.all(
      Array.from(files).map((file) =>
        readFileAsAttachment({
          file,
          category: docCategory,
          uploadedBy: actorName,
          uploadedByBranch: selectedOrigin?.name || 'ORBI Branch',
        })
      )
    );
    setAttachments((prev) => [...prev, ...processed]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const reset = () => {
    setTitle('');
    setSummary('');
    setCustomerName('');
    setCustomerRef('');
    setOpenSupportTicket(false);
    setAttachments([]);
    setError('');
  };

  const submit = (saveAsDraft: boolean) => {
    if (!title.trim() || !summary.trim()) {
      setError('Enter both a packet title and a clear case summary.');
      return;
    }
    const origin = selectedOrigin;
    const dest = allBranches.find((b) => b.id === effectiveDestId) || origin;
    if (!origin || !dest) {
      setError('Select valid origin and destination branches.');
      return;
    }
    const dept = departments.find((d) => d.id === departmentId) || departments[0];

    let linkedTicketId: string | undefined;
    if (!saveAsDraft && (openSupportTicket || type === 'SUPPORT_TICKET')) {
      const createdCase = bankingActions.createSupportCase(
        {
          customerId: customerRef.trim() || 'BRANCH-INTERNAL',
          customerName: customerName.trim() || origin.name,
          customerEmail: userEmail,
          subject: title.trim(),
          category: 'PAYMENT',
          priority: priority === 'URGENT' ? 'URGENT' : priority === 'HIGH' ? 'HIGH' : 'MEDIUM',
          channel: 'IN_APP',
          initialMessage: `[Escalation · ${origin.name} → ${dest.name}]\n\n${summary.trim()}`,
        },
        actorName,
        actorRole
      );
      linkedTicketId = createdCase.id;
    }

    const created = stagingActions.createPacket({
      title: title.trim(),
      summary: summary.trim(),
      type,
      priority,
      originBranch: origin,
      destinationBranch: dest,
      departmentId: dept?.id || 'DEP-OPS',
      departmentName: dept?.name || 'Operations',
      actorId,
      actorName,
      actorRole,
      customerName,
      customerRef,
      linkedTicketId,
      attachments,
      saveAsDraft,
    });

    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: saveAsDraft ? 'STAGING_PACKET_DRAFTED' : 'STAGING_PACKET_SUBMITTED',
      actorId,
      actorRole,
      targetId: created.refCode,
      status: 'SUCCESS',
      riskSensitivity: priority === 'URGENT' ? 'HIGH' : priority === 'HIGH' ? 'MEDIUM' : 'LOW',
      summary: `${origin.name} → ${dest.name}: ${created.title}`,
    });

    reset();
    onCreated(created);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18, ease: ORBI_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">New Branch Handoff</h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                  Send a case report, documents, brief, or support ticket upward to a Regional Hub or HQ.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {error && (
                <div className="rounded-lg border border-[var(--color-orbi-danger)]/35 bg-[var(--color-orbi-danger)]/10 px-3 py-2 text-[var(--color-orbi-danger)]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">From Branch</span>
                  <select
                    value={originBranchId}
                    onChange={(e) => setOriginBranchId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                  >
                    {originBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.country} · {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">Send Up To (Regional / HQ)</span>
                  <select
                    value={effectiveDestId}
                    onChange={(e) => setDestinationBranchId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                  >
                    {destinationOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {STAGING_TIER_LABELS[resolveBranchTier(b)]} — {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">Packet Type</span>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as StagingPacketType)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                  >
                    {(Object.keys(STAGING_TYPE_LABELS) as StagingPacketType[]).map((k) => (
                      <option key={k} value={k}>
                        {STAGING_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">Department</span>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="font-medium text-[var(--color-orbi-text)]">Escalation Priority</span>
                <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Escalation priority">
                  {([
                    {
                      value: 'URGENT' as StagingPriority,
                      label: 'Urgent',
                      meta: '2h SLA · Immediate action',
                      activeClass: 'border-[var(--color-orbi-danger)] bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]',
                    },
                    {
                      value: 'HIGH' as StagingPriority,
                      label: 'High',
                      meta: '8h SLA · Same-day review',
                      activeClass: 'border-[var(--color-orbi-warning)] bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]',
                    },
                    {
                      value: 'NORMAL' as StagingPriority,
                      label: 'Normal',
                      meta: '24h SLA · Standard queue',
                      activeClass: 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/10 text-[var(--color-orbi-accent)]',
                    },
                  ]).map((opt) => {
                    const selected = priority === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setPriority(opt.value)}
                        className={clsx(
                          'rounded-lg border px-3 py-2 text-left transition-colors',
                          selected
                            ? opt.activeClass
                            : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]'
                        )}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5">{opt.meta}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--color-orbi-text)]">Case / Report Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Walk-in wire slip verification exceeding branch threshold"
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--color-orbi-text)]">Details & Help Requested</span>
                <textarea
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={4}
                  placeholder="Explain the case clearly, steps already taken at the branch, and what Regional Hub or HQ needs to verify or approve..."
                  className="w-full rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">Customer / Agent (optional)</span>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g., Meru Coffee Roasters"
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--color-orbi-text)]">Reference ID (optional)</span>
                  <input
                    type="text"
                    value={customerRef}
                    onChange={(e) => setCustomerRef(e.target.value)}
                    placeholder="e.g., USR-90841 / TXN-4812"
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 text-xs font-mono text-[var(--color-orbi-text)]"
                  />
                </label>
              </div>

              {/* File Upload */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--color-orbi-text)]">Supporting Files & Documents</span>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value as StagingDocCategory)}
                    aria-label="Document category"
                    className="h-7 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2 text-[11px] text-[var(--color-orbi-text)]"
                  >
                    {(Object.keys(STAGING_DOC_CATEGORY_LABELS) as StagingDocCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {STAGING_DOC_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFiles(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-4 px-4 rounded-xl border border-dashed border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)]/60 hover:bg-[var(--color-orbi-surface-hover)] flex items-center justify-center gap-2 text-xs text-[var(--color-orbi-text-secondary)] transition-colors"
                >
                  <Upload className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                  <span>Select PDF, image, CSV, or receipt files to attach</span>
                </button>
                {attachments.length > 0 && (
                  <div className="rounded-lg border border-[var(--color-orbi-border)] divide-y divide-[var(--color-orbi-border)] overflow-hidden">
                    {attachments.map((att) => (
                      <div key={att.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
                          <span className="truncate text-[var(--color-orbi-text)]">{att.name}</span>
                          <span className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums shrink-0">
                            {formatFileSize(att.sizeBytes)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          aria-label={`Remove ${att.name}`}
                          className="text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-danger)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openSupportTicket || type === 'SUPPORT_TICKET'}
                  disabled={type === 'SUPPORT_TICKET'}
                  onChange={(e) => setOpenSupportTicket(e.target.checked)}
                  className="w-4 h-4 accent-[var(--color-orbi-accent)]"
                />
                <span className="text-xs text-[var(--color-orbi-text-secondary)]">
                  Also open a linked ticket in Support Cases (`SUP-...`) automatically
                </span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => submit(true)}
                className="h-9 px-4 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)]"
              >
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => submit(false)}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-semibold text-white"
              >
                <Send className="w-3.5 h-3.5" />
                Send Packet
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Send Customer Update Modal ──────────────────────────────────────────────

const CUSTOMER_UPDATE_TEMPLATES: { label: string; build: (ticketId: string, refCode: string, customerName: string) => string }[] = [
  {
    label: 'Under Review',
    build: (ticketId, refCode, customerName) =>
      `Hello ${customerName},\n\nOur team is actively reviewing your case (${ticketId}, ref ${refCode}). We will share the next update as soon as our verification is complete.`,
  },
  {
    label: 'Need More Info',
    build: (ticketId, refCode, customerName) =>
      `Hello ${customerName},\n\nTo continue processing your request (${ticketId}, ref ${refCode}), please share any supporting receipt or transaction confirmation when convenient.`,
  },
  {
    label: 'Escalated to HQ',
    build: (ticketId, refCode, customerName) =>
      `Hello ${customerName},\n\nYour case (${ticketId}, ref ${refCode}) has been escalated to our specialist HQ team for priority handling. We will notify you as soon as an action is completed.`,
  },
  {
    label: 'Resolved Update',
    build: (ticketId, refCode, customerName) =>
      `Hello ${customerName},\n\nWe have completed our review for your case (${ticketId}, ref ${refCode}). Please reply on this ticket if you have any further questions.`,
  },
];

function SendCustomerUpdateModal({
  open,
  onClose,
  packet,
  linkedTicket,
  actorId,
  actorName,
  actorRole,
  actorBranchId,
  actorBranchName,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  packet: StagingPacket;
  linkedTicket?: SupportCase;
  actorId: string;
  actorName: string;
  actorRole: string;
  actorBranchId: string;
  actorBranchName: string;
  onSent: (ticketId: string, statusUpdated?: SupportCase['status']) => void;
}) {
  const ticketId = packet.linkedTicketId || '';
  const customerLabel = linkedTicket?.customerName || packet.customerName || 'Customer';
  const [message, setMessage] = useState('');
  const [includeRef, setIncludeRef] = useState(true);
  const [nextStatus, setNextStatus] = useState<'' | SupportCase['status']>('');

  useEffect(() => {
    if (!open) return;
    setMessage('');
    setIncludeRef(true);
    setNextStatus('');
  }, [open, ticketId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !ticketId) return;

    const alreadyMentionsTicket = trimmed.toUpperCase().includes(ticketId.toUpperCase());
    const finalBody =
      includeRef && !alreadyMentionsTicket ? `[Ref: ${ticketId} · ${packet.refCode}]\n${trimmed}` : trimmed;

    const statusToApply = nextStatus && linkedTicket && nextStatus !== linkedTicket.status ? nextStatus : undefined;

    if (linkedTicket) {
      bankingActions.replySupportCase(linkedTicket.id, finalBody, false, actorName, actorRole);
      if (statusToApply) {
        bankingActions.updateSupportCaseStatus(
          linkedTicket.id,
          statusToApply,
          `Updated while sending customer reply from Branch Handoff ${packet.refCode}`,
          actorName,
          actorRole
        );
      }
    } else {
      bankingActions.recordSecurityAudit({
        eventType: 'governance',
        action: 'SUPPORT_REPLY_SENT',
        actorId: actorName,
        actorRole,
        targetId: ticketId,
        status: 'SUCCESS',
        riskSensitivity: 'LOW',
        summary: `Customer update logged from ${packet.refCode} for ticket ${ticketId}`,
      });
    }

    stagingActions.recordCustomerUpdate({
      packetId: packet.id,
      ticketId,
      body: finalBody,
      nextTicketStatus: statusToApply,
      actorId,
      actorName,
      actorRole,
      actorBranchId,
      actorBranchName,
    });

    onSent(ticketId, statusToApply);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-[4px] flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Send customer update"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={ORBI_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-3 bg-[var(--color-orbi-surface-elevated)]/60">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">
                    Send Customer Update
                  </h3>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)]">
                    {ticketId}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1 truncate">
                  To: {customerLabel}
                  {linkedTicket?.customerEmail ? ` · ${linkedTicket.customerEmail}` : ''}
                  {linkedTicket ? ` · Current status: ${linkedTicket.status.replace(/_/g, ' ')}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close customer update composer"
                className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {!linkedTicket && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  Ticket <span className="font-mono font-semibold">{ticketId}</span> is not in the local Support Cases queue. This update will still be recorded on the handoff timeline and audit log.
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  Quick templates
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CUSTOMER_UPDATE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setMessage(tpl.build(ticketId, packet.refCode, customerLabel))}
                      className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] hover:border-[var(--color-orbi-accent)]/40 hover:bg-[var(--color-orbi-surface-hover)] text-[11px] font-medium text-[var(--color-orbi-text-secondary)] transition-colors"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--color-orbi-text-secondary)] block">
                  Customer-facing message
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  required
                  placeholder={`Write the follow-up update for ${customerLabel}…`}
                  className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 resize-y"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--color-orbi-text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRef}
                    onChange={(e) => setIncludeRef(e.target.checked)}
                    className="rounded border-[var(--color-orbi-border)] accent-[var(--color-orbi-accent)]"
                  />
                  Include ticket ref ({ticketId})
                </label>

                {linkedTicket && (
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--color-orbi-text-secondary)]">
                    <span className="whitespace-nowrap">Ticket status</span>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as '' | SupportCase['status'])}
                      className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25"
                    >
                      <option value="">Keep current ({linkedTicket.status.replace(/_/g, ' ')})</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="WAITING_CUSTOMER">Waiting Customer</option>
                      <option value="ESCALATED">Escalated</option>
                      <option value="RESOLVED">Resolved</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--color-orbi-border)]">
                <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                  Appends to customer thread and logs on handoff timeline.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 px-3.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!message.trim()}
                    className={clsx(
                      'inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold text-white transition-colors',
                      !message.trim()
                        ? 'bg-[var(--color-orbi-accent)]/50 cursor-not-allowed'
                        : 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)]'
                    )}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Update
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

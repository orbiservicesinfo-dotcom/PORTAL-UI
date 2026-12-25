import { useSyncExternalStore } from 'react';
import type {
  BranchRecord,
  Role,
  StagingAttachment,
  StagingDocCategory,
  StagingMessageEvent,
  StagingPacket,
  StagingPacketType,
  StagingPriority,
  StagingStatus,
  StagingTier,
} from '../types';

const STORAGE_KEY = 'orbi_staging_protocol_v1';

export const STAGING_TYPE_LABELS: Record<StagingPacketType, string> = {
  CASE_REPORT: 'Case Report',
  DOCUMENT_SUBMISSION: 'Document Submission',
  SUPPORT_TICKET: 'Support Ticket',
  INFO_BRIEF: 'Information Brief',
  ESCALATION_REQUEST: 'Escalation Request',
};

export const STAGING_DOC_CATEGORY_LABELS: Record<StagingDocCategory, string> = {
  ID_DOC: 'Identity Document',
  RECEIPT: 'Receipt / Slip',
  AUDIT_LOG: 'Audit / Count Sheet',
  DISPUTE_EVIDENCE: 'Dispute Evidence',
  POLICY_FORM: 'Approval Form',
  OTHER: 'Supporting File',
};

export const STAGING_TIER_LABELS: Record<StagingTier, string> = {
  BRANCH: 'Local Branch',
  REGIONAL_HUB: 'Regional Hub',
  HQ: 'HQ Command',
};

export const STAGING_STATUS_LABELS: Record<StagingStatus, string> = {
  DRAFT: 'Draft',
  SENT_TO_REGIONAL: 'Sent to Regional',
  IN_REVIEW: 'In Review',
  NEEDS_MORE_INFO: 'Needs Info',
  ESCALATED_TO_HQ: 'Pending HQ Review',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export type EscalationBadgeKey = 'PENDING_HQ_REVIEW' | 'IN_PROGRESS' | 'RESOLVED';

export const ESCALATION_BADGE_LABELS: Record<EscalationBadgeKey, string> = {
  PENDING_HQ_REVIEW: 'Pending HQ Review',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
};

export function getEscalationBadgeKey(status: StagingStatus): EscalationBadgeKey {
  if (status === 'ESCALATED_TO_HQ') return 'PENDING_HQ_REVIEW';
  if (status === 'RESOLVED' || status === 'CLOSED') return 'RESOLVED';
  return 'IN_PROGRESS';
}

export type SlaCountdownState = 'ON_TRACK' | 'WARNING' | 'BREACHED' | 'MET' | 'COMPLETED_LATE';

export interface SlaCountdownInfo {
  state: SlaCountdownState;
  label: string;
  remainingMs: number;
  elapsedPct: number;
}

function formatDurationCompact(absMs: number): string {
  const totalSec = Math.max(0, Math.floor(absMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) return `${days}d ${String(hours).padStart(2, '0')}h`;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export function getSlaCountdown(
  packet: Pick<StagingPacket, 'status' | 'slaDueAt' | 'createdAt' | 'resolvedAt' | 'updatedAt'>,
  nowMs: number
): SlaCountdownInfo {
  const dueMs = new Date(packet.slaDueAt).getTime();
  const createdMs = new Date(packet.createdAt).getTime();
  const totalMs = Math.max(dueMs - createdMs, 60_000);

  if (packet.status === 'RESOLVED' || packet.status === 'CLOSED') {
    const finishedMs = new Date(packet.resolvedAt || packet.updatedAt).getTime();
    const diffMs = dueMs - finishedMs;
    if (Number.isFinite(diffMs) && diffMs >= 0) {
      return {
        state: 'MET',
        label: 'Met SLA',
        remainingMs: 0,
        elapsedPct: 100,
      };
    }
    return {
      state: 'COMPLETED_LATE',
      label: Number.isFinite(diffMs) ? `Late by ${formatDurationCompact(Math.abs(diffMs))}` : 'Closed late',
      remainingMs: 0,
      elapsedPct: 100,
    };
  }

  if (!Number.isFinite(dueMs)) {
    return { state: 'ON_TRACK', label: 'No SLA', remainingMs: 0, elapsedPct: 0 };
  }

  const remainingMs = dueMs - nowMs;
  const elapsedPct = Math.min(100, Math.max(0, Math.round(((nowMs - createdMs) / totalMs) * 100)));

  if (remainingMs <= 0) {
    return {
      state: 'BREACHED',
      label: `Overdue ${formatDurationCompact(Math.abs(remainingMs))}`,
      remainingMs,
      elapsedPct: 100,
    };
  }

  const warningThresholdMs = Math.min(2 * 3600_000, Math.max(30 * 60_000, totalMs * 0.25));
  const isWarning = remainingMs <= warningThresholdMs || remainingMs < 60 * 60_000;

  return {
    state: isWarning ? 'WARNING' : 'ON_TRACK',
    label: `${formatDurationCompact(remainingMs)} left`,
    remainingMs,
    elapsedPct,
  };
}

export const STAGING_PRIORITY_LABELS: Record<StagingPriority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  NORMAL: 'Normal',
};

export function normalizeStagingPriority(value: unknown): StagingPriority {
  const upper = String(value || '').toUpperCase();
  if (upper === 'URGENT' || upper === 'CRITICAL') return 'URGENT';
  if (upper === 'HIGH') return 'HIGH';
  return 'NORMAL';
}

export function slaHoursFor(priority: StagingPriority): number {
  return priority === 'URGENT' ? 2 : priority === 'HIGH' ? 8 : 24;
}

export function getNextPriority(priority: StagingPriority): StagingPriority | null {
  if (priority === 'NORMAL') return 'HIGH';
  if (priority === 'HIGH') return 'URGENT';
  return null;
}

export function isTrueEscalation(
  packet: Pick<StagingPacket, 'priority' | 'isEscalated' | 'type' | 'status' | 'slaDueAt' | 'createdAt' | 'resolvedAt' | 'updatedAt'>,
  nowMs: number = Date.now()
): boolean {
  if (packet.isEscalated) return true;
  if (packet.priority === 'HIGH' || packet.priority === 'URGENT') return true;
  if (packet.type === 'ESCALATION_REQUEST') return true;
  if (packet.status === 'ESCALATED_TO_HQ') return true;
  if (getSlaCountdown(packet, nowMs).state === 'BREACHED') return true;
  return false;
}

export function isRoutineHandoff(
  packet: Pick<StagingPacket, 'priority' | 'isEscalated' | 'type' | 'status' | 'slaDueAt' | 'createdAt' | 'resolvedAt' | 'updatedAt'>,
  nowMs: number = Date.now()
): boolean {
  return !isTrueEscalation(packet, nowMs);
}

export const MAX_INLINE_FILE_BYTES = 1_500_000; // 1.5 MB safe inline preview limit

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function resolveBranchTier(branch: Pick<BranchRecord, 'type' | 'isHq'> | undefined | null): StagingTier {
  if (!branch) return 'BRANCH';
  if (branch.isHq || branch.type === 'HQ') return 'HQ';
  if (branch.type === 'REGIONAL_HUB') return 'REGIONAL_HUB';
  return 'BRANCH';
}

export function findNextTierBranches(
  originBranch: BranchRecord | undefined | null,
  allBranches: BranchRecord[]
): { nextTier: StagingTier | null; regionalOptions: BranchRecord[]; hqOptions: BranchRecord[] } {
  const regionalOptions = allBranches.filter((b) => !b.isHq && b.type === 'REGIONAL_HUB' && b.id !== originBranch?.id);
  const hqOptions = allBranches.filter((b) => (b.isHq || b.type === 'HQ') && b.id !== originBranch?.id);
  const currentTier = resolveBranchTier(originBranch);
  if (currentTier === 'HQ') return { nextTier: null, regionalOptions: [], hqOptions };
  if (currentTier === 'REGIONAL_HUB') return { nextTier: 'HQ', regionalOptions: [], hqOptions };
  return {
    nextTier: regionalOptions.length > 0 ? 'REGIONAL_HUB' : 'HQ',
    regionalOptions,
    hqOptions,
  };
}

interface StagingState {
  packets: StagingPacket[];
}

function hrsAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function hrsFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function buildRefCode(seq: number): string {
  return `CSP-2026-${String(seq).padStart(4, '0')}`;
}

function buildSeedState(): StagingState {
  const packets: StagingPacket[] = [
    {
      id: 'PKT-0142',
      refCode: 'CSP-2026-0142',
      title: 'High-value walk-in wire verification — $38,400 USD equivalent',
      summary:
        'Corporate client deposited TZS bank slip at Mwanza counter exceeding the $10,000 branch threshold. Source-of-funds invoice and signed NIDA copy are attached for HQ clearance before credit release.',
      type: 'ESCALATION_REQUEST',
      priority: 'URGENT',
      status: 'ESCALATED_TO_HQ',
      currentStage: 'HQ',
      targetStage: 'HQ',
      originBranchId: 'BR-MWZ-01',
      originBranchName: 'Mwanza — Rock City Branch',
      originCountry: 'Tanzania',
      originRegion: 'Mwanza Region',
      currentOwnerBranchId: 'BR-DSM-HQ',
      currentOwnerBranchName: 'Dar es Salaam HQ — Posta Flagship',
      departmentId: 'DEP-RISK',
      departmentName: 'Risk & Compliance',
      createdById: 'STF-04',
      createdByName: 'David Park',
      createdByRole: 'ADMIN',
      assignedToName: 'Sophia Thorne',
      linkedTicketId: 'SUP-4012',
      customerName: 'Lakeview Logistics Ltd',
      customerRef: 'USR-90841',
      attachments: [
        {
          id: 'ATT-101',
          name: 'bank-deposit-slip-lakeview.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 384200,
          category: 'RECEIPT',
          uploadedBy: 'David Park',
          uploadedByBranch: 'Mwanza — Rock City Branch',
          uploadedAt: hrsAgo(5),
        },
        {
          id: 'ATT-102',
          name: 'director-nida-verification.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 612480,
          category: 'ID_DOC',
          uploadedBy: 'David Park',
          uploadedByBranch: 'Mwanza — Rock City Branch',
          uploadedAt: hrsAgo(5),
        },
      ],
      timeline: [
        {
          id: 'EV-101',
          packetId: 'PKT-0142',
          kind: 'SUBMITTED',
          actorId: 'STF-04',
          actorName: 'David Park',
          actorRole: 'ADMIN',
          actorBranchId: 'BR-MWZ-01',
          actorBranchName: 'Mwanza — Rock City Branch',
          body: 'Submitted walk-in deposit packet with signed bank slip and director ID scan. Requesting regional triage first.',
          fromStage: 'BRANCH',
          toStage: 'REGIONAL_HUB',
          fromBranchName: 'Mwanza — Rock City Branch',
          toBranchName: 'Nairobi — Westlands Regional Hub',
          createdAt: hrsAgo(5),
        },
        {
          id: 'EV-102',
          packetId: 'PKT-0142',
          kind: 'ROUTED_UPWARD',
          actorId: 'STF-07',
          actorName: 'Victor Okafor',
          actorRole: 'FRAUD',
          actorBranchId: 'BR-NBO-01',
          actorBranchName: 'Nairobi — Westlands Regional Hub',
          body: 'AML screening matches cleanly; amount exceeds regional override cap ($25k). Escalating directly to Dar es Salaam HQ Compliance.',
          fromStage: 'REGIONAL_HUB',
          toStage: 'HQ',
          fromBranchName: 'Nairobi — Westlands Regional Hub',
          toBranchName: 'Dar es Salaam HQ — Posta Flagship',
          createdAt: hrsAgo(2.5),
        },
      ],
      slaDueAt: hrsFromNow(0.45),
      createdAt: hrsAgo(5),
      updatedAt: hrsAgo(2.5),
    },
    {
      id: 'PKT-0141',
      refCode: 'CSP-2026-0141',
      title: 'Merchant settlement reversal dispute — duplicate POS batch',
      summary:
        'Arusha merchant reports duplicate debit on Saturday evening batch settlement. Preliminary receipt attached; HQ Finance asked for the signed terminal Z-report before issuing reversal.',
      type: 'CASE_REPORT',
      priority: 'URGENT',
      status: 'NEEDS_MORE_INFO',
      currentStage: 'HQ',
      targetStage: 'HQ',
      originBranchId: 'BR-ARS-01',
      originBranchName: 'Arusha — Clock Tower Branch',
      originCountry: 'Tanzania',
      originRegion: 'Arusha Region',
      currentOwnerBranchId: 'BR-DSM-HQ',
      currentOwnerBranchName: 'Dar es Salaam HQ — Posta Flagship',
      departmentId: 'DEP-FIN',
      departmentName: 'Finance & Treasury',
      createdById: 'STF-05',
      createdByName: 'Amira Hassan',
      createdByRole: 'CUSTOMER_CARE',
      assignedToName: 'Marcus Chen',
      customerName: 'Meru Coffee Roasters',
      customerRef: 'MER-2204',
      attachments: [
        {
          id: 'ATT-201',
          name: 'pos-batch-summary-sat.csv',
          mimeType: 'text/csv',
          sizeBytes: 41200,
          category: 'DISPUTE_EVIDENCE',
          uploadedBy: 'Amira Hassan',
          uploadedByBranch: 'Arusha — Clock Tower Branch',
          uploadedAt: hrsAgo(11),
        },
      ],
      timeline: [
        {
          id: 'EV-201',
          packetId: 'PKT-0141',
          kind: 'SUBMITTED',
          actorId: 'STF-05',
          actorName: 'Amira Hassan',
          actorRole: 'CUSTOMER_CARE',
          actorBranchId: 'BR-ARS-01',
          actorBranchName: 'Arusha — Clock Tower Branch',
          body: 'Merchant flagged two identical payouts on settlement #SET-88219. Escalated directly to HQ Finance.',
          fromStage: 'BRANCH',
          toStage: 'HQ',
          fromBranchName: 'Arusha — Clock Tower Branch',
          toBranchName: 'Dar es Salaam HQ — Posta Flagship',
          createdAt: hrsAgo(11),
        },
        {
          id: 'EV-202',
          packetId: 'PKT-0141',
          kind: 'INFO_REQUESTED',
          actorId: 'STF-02',
          actorName: 'Marcus Chen',
          actorRole: 'ACCOUNTANT',
          actorBranchId: 'BR-DSM-HQ',
          actorBranchName: 'Dar es Salaam HQ — Posta Flagship',
          body: 'Please attach the signed terminal Z-report and confirm whether the second payout reached the merchant bank account.',
          createdAt: hrsAgo(4),
        },
      ],
      slaDueAt: hrsAgo(0.6),
      createdAt: hrsAgo(11),
      updatedAt: hrsAgo(4),
    },
    {
      id: 'PKT-0140',
      refCode: 'CSP-2026-0140',
      title: 'Kampala frozen vault reconciliation pack — dual count sheet',
      summary:
        'Submitting signed end-of-day physical cash count sheet and CCTV timestamp log for Nairobi Regional Hub verification prior to requesting HQ unfreeze.',
      type: 'DOCUMENT_SUBMISSION',
      priority: 'URGENT',
      status: 'IN_REVIEW',
      currentStage: 'REGIONAL_HUB',
      targetStage: 'HQ',
      originBranchId: 'BR-KLA-01',
      originBranchName: 'Kampala — Nakasero Branch',
      originCountry: 'Uganda',
      originRegion: 'Central Region',
      currentOwnerBranchId: 'BR-NBO-01',
      currentOwnerBranchName: 'Nairobi — Westlands Regional Hub',
      departmentId: 'DEP-OPS',
      departmentName: 'Branch & Retail Operations',
      createdById: 'STF-02',
      createdByName: 'Marcus Chen',
      createdByRole: 'ACCOUNTANT',
      assignedToName: 'Victor Okafor',
      attachments: [
        {
          id: 'ATT-301',
          name: 'kla-vault-dual-count-signed.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 518900,
          category: 'AUDIT_LOG',
          uploadedBy: 'Marcus Chen',
          uploadedByBranch: 'Kampala — Nakasero Branch',
          uploadedAt: hrsAgo(9),
        },
        {
          id: 'ATT-302',
          name: 'cctv-handover-timestamps.txt',
          mimeType: 'text/plain',
          sizeBytes: 8420,
          category: 'AUDIT_LOG',
          uploadedBy: 'Marcus Chen',
          uploadedByBranch: 'Kampala — Nakasero Branch',
          uploadedAt: hrsAgo(9),
        },
      ],
      timeline: [
        {
          id: 'EV-301',
          packetId: 'PKT-0140',
          kind: 'SUBMITTED',
          actorId: 'STF-02',
          actorName: 'Marcus Chen',
          actorRole: 'ACCOUNTANT',
          actorBranchId: 'BR-KLA-01',
          actorBranchName: 'Kampala — Nakasero Branch',
          body: 'Dual vault count matches ledger balance ($190,000 USD equivalent). Submitting to Nairobi Regional Hub for initial sign-off.',
          fromStage: 'BRANCH',
          toStage: 'REGIONAL_HUB',
          fromBranchName: 'Kampala — Nakasero Branch',
          toBranchName: 'Nairobi — Westlands Regional Hub',
          createdAt: hrsAgo(9),
        },
        {
          id: 'EV-302',
          packetId: 'PKT-0140',
          kind: 'REPLY',
          actorId: 'STF-07',
          actorName: 'Victor Okafor',
          actorRole: 'FRAUD',
          actorBranchId: 'BR-NBO-01',
          actorBranchName: 'Nairobi — Westlands Regional Hub',
          body: 'Received and currently cross-checking seal serial numbers against last Thursday’s audit log.',
          createdAt: hrsAgo(3),
        },
      ],
      slaDueAt: hrsFromNow(6.5),
      createdAt: hrsAgo(9),
      updatedAt: hrsAgo(3),
    },
    {
      id: 'PKT-0139',
      refCode: 'CSP-2026-0139',
      title: 'Agent float replenishment ticket — Nyegezi corridor peak',
      summary:
        'Field agent cluster near Nyegezi terminal reached 88% float utilization. Opening staging ticket to request interim liquidity reallocation from regional pool.',
      type: 'SUPPORT_TICKET',
      priority: 'NORMAL',
      status: 'SENT_TO_REGIONAL',
      currentStage: 'REGIONAL_HUB',
      targetStage: 'REGIONAL_HUB',
      originBranchId: 'BR-MWZ-01',
      originBranchName: 'Mwanza — Rock City Branch',
      originCountry: 'Tanzania',
      originRegion: 'Mwanza Region',
      currentOwnerBranchId: 'BR-KGL-01',
      currentOwnerBranchName: 'Kigali — Nyarugenge Regional Hub',
      departmentId: 'DEP-OPS',
      departmentName: 'Branch & Retail Operations',
      createdById: 'STF-04',
      createdByName: 'David Park',
      createdByRole: 'ADMIN',
      customerName: 'Nyegezi Mobile Float Group',
      customerRef: 'AGT-1182',
      attachments: [],
      timeline: [
        {
          id: 'EV-401',
          packetId: 'PKT-0139',
          kind: 'SUBMITTED',
          actorId: 'STF-04',
          actorName: 'David Park',
          actorRole: 'ADMIN',
          actorBranchId: 'BR-MWZ-01',
          actorBranchName: 'Mwanza — Rock City Branch',
          body: 'Requesting $15,000 temporary float boost for weekend market rush.',
          fromStage: 'BRANCH',
          toStage: 'REGIONAL_HUB',
          fromBranchName: 'Mwanza — Rock City Branch',
          toBranchName: 'Kigali — Nyarugenge Regional Hub',
          createdAt: hrsAgo(6),
        },
      ],
      slaDueAt: hrsFromNow(18),
      createdAt: hrsAgo(6),
      updatedAt: hrsAgo(6),
    },
    {
      id: 'PKT-0138',
      refCode: 'CSP-2026-0138',
      title: 'Cross-border RWF to GBP liquidity hedge advisory',
      summary:
        'Kigali hub reporting elevated corporate GBP transfer demand for end-of-month tuition settlements. Escalated to London HQ Treasury Desk for spread confirmation.',
      type: 'INFO_BRIEF',
      priority: 'NORMAL',
      status: 'ESCALATED_TO_HQ',
      currentStage: 'HQ',
      targetStage: 'HQ',
      originBranchId: 'BR-KGL-01',
      originBranchName: 'Kigali — Nyarugenge Regional Hub',
      originCountry: 'Rwanda',
      originRegion: 'Kigali City',
      currentOwnerBranchId: 'BR-LDN-01',
      currentOwnerBranchName: 'London — Canary Wharf Treasury Desk',
      departmentId: 'DEP-FIN',
      departmentName: 'Finance & Treasury',
      createdById: 'STF-03',
      createdByName: 'Sophia Thorne',
      createdByRole: 'RISK_OFFICER',
      assignedToName: 'Elena Vance',
      attachments: [
        {
          id: 'ATT-501',
          name: 'kgl-gbp-demand-forecast.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          sizeBytes: 129400,
          category: 'POLICY_FORM',
          uploadedBy: 'Sophia Thorne',
          uploadedByBranch: 'Kigali — Nyarugenge Regional Hub',
          uploadedAt: hrsAgo(16),
        },
      ],
      timeline: [
        {
          id: 'EV-501',
          packetId: 'PKT-0138',
          kind: 'SUBMITTED',
          actorId: 'STF-03',
          actorName: 'Sophia Thorne',
          actorRole: 'RISK_OFFICER',
          actorBranchId: 'BR-KGL-01',
          actorBranchName: 'Kigali — Nyarugenge Regional Hub',
          body: 'Forecasting £240k net outbound over next 5 business days. Sharing workbook with London HQ Treasury.',
          fromStage: 'REGIONAL_HUB',
          toStage: 'HQ',
          fromBranchName: 'Kigali — Nyarugenge Regional Hub',
          toBranchName: 'London — Canary Wharf Treasury Desk',
          createdAt: hrsAgo(16),
        },
      ],
      slaDueAt: hrsFromNow(1.4),
      createdAt: hrsAgo(16),
      updatedAt: hrsAgo(16),
    },
    {
      id: 'PKT-0137',
      refCode: 'CSP-2026-0137',
      title: 'Weekly Arusha walk-in KYC exceptions digest',
      summary:
        'Routine summary of 6 walk-in onboarding cases requiring secondary ID verification. All documents cleared by Dar es Salaam HQ Compliance.',
      type: 'INFO_BRIEF',
      priority: 'NORMAL',
      status: 'RESOLVED',
      currentStage: 'HQ',
      targetStage: 'HQ',
      originBranchId: 'BR-ARS-01',
      originBranchName: 'Arusha — Clock Tower Branch',
      originCountry: 'Tanzania',
      originRegion: 'Arusha Region',
      currentOwnerBranchId: 'BR-DSM-HQ',
      currentOwnerBranchName: 'Dar es Salaam HQ — Posta Flagship',
      departmentId: 'DEP-CARE',
      departmentName: 'Customer Care & Onboarding',
      createdById: 'STF-05',
      createdByName: 'Amira Hassan',
      createdByRole: 'CUSTOMER_CARE',
      assignedToName: 'Elena Vance',
      attachments: [],
      timeline: [
        {
          id: 'EV-601',
          packetId: 'PKT-0137',
          kind: 'SUBMITTED',
          actorId: 'STF-05',
          actorName: 'Amira Hassan',
          actorRole: 'CUSTOMER_CARE',
          actorBranchId: 'BR-ARS-01',
          actorBranchName: 'Arusha — Clock Tower Branch',
          body: 'Routine weekly compliance digest submitted to HQ.',
          fromStage: 'BRANCH',
          toStage: 'HQ',
          fromBranchName: 'Arusha — Clock Tower Branch',
          toBranchName: 'Dar es Salaam HQ — Posta Flagship',
          createdAt: hrsAgo(48),
        },
        {
          id: 'EV-602',
          packetId: 'PKT-0137',
          kind: 'RESOLVED',
          actorId: 'STF-01',
          actorName: 'Elena Vance',
          actorRole: 'SUPER_ADMIN',
          actorBranchId: 'BR-DSM-HQ',
          actorBranchName: 'Dar es Salaam HQ — Posta Flagship',
          body: 'All 6 cases verified and logged in compliance registry. Cleared.',
          createdAt: hrsAgo(26),
        },
      ],
      slaDueAt: hrsAgo(24),
      createdAt: hrsAgo(48),
      updatedAt: hrsAgo(26),
      resolvedAt: hrsAgo(26),
      resolutionNote: 'All 6 walk-in onboarding cases verified and closed.',
    },
  ];

  return { packets };
}

function loadInitialState(): StagingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildSeedState();
    const parsed = JSON.parse(raw) as Partial<StagingState>;
    if (!parsed || !Array.isArray(parsed.packets)) return buildSeedState();
    return {
      packets: parsed.packets.map((p) => ({
        ...p,
        priority: normalizeStagingPriority(p.priority),
      })),
    };
  } catch {
    return buildSeedState();
  }
}

let state: StagingState = typeof window !== 'undefined' ? loadInitialState() : buildSeedState();
const listeners = new Set<() => void>();

function emit() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota overflow if very large attachments were added
  }
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): StagingState {
  return state;
}

export function useStagingStore(): StagingState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function getSlaHoursInternal(priority: StagingPriority): number {
  return slaHoursFor(priority);
}

export interface CreateStagingPacketInput {
  title: string;
  summary: string;
  type: StagingPacketType;
  priority: StagingPriority;
  originBranch: BranchRecord;
  destinationBranch: BranchRecord;
  departmentId: string;
  departmentName: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  customerName?: string;
  customerRef?: string;
  linkedTicketId?: string;
  attachments?: StagingAttachment[];
  saveAsDraft?: boolean;
}

export const stagingActions = {
  createPacket(input: CreateStagingPacketInput): StagingPacket {
    const now = new Date().toISOString();
    const nextSeq = state.packets.reduce((max, p) => {
      const m = p.refCode.match(/(\d+)$/);
      return Math.max(max, m ? Number(m[1]) : 0);
    }, 142) + 1;

    const fromStage = resolveBranchTier(input.originBranch);
    const toStage = resolveBranchTier(input.destinationBranch);
    const isDraft = Boolean(input.saveAsDraft);
    const status: StagingStatus = isDraft
      ? 'DRAFT'
      : toStage === 'HQ'
      ? 'ESCALATED_TO_HQ'
      : 'SENT_TO_REGIONAL';

    const packetId = uid('PKT');
    const event: StagingMessageEvent = {
      id: uid('EV'),
      packetId,
      kind: isDraft ? 'CREATED' : 'SUBMITTED',
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      actorBranchId: input.originBranch.id,
      actorBranchName: input.originBranch.name,
      body: isDraft
        ? `Draft packet saved at ${input.originBranch.name}.`
        : input.summary.trim(),
      attachments: input.attachments && input.attachments.length > 0 ? input.attachments : undefined,
      fromStage,
      toStage,
      fromBranchName: input.originBranch.name,
      toBranchName: input.destinationBranch.name,
      createdAt: now,
    };

    const packet: StagingPacket = {
      id: packetId,
      refCode: buildRefCode(nextSeq),
      title: input.title.trim(),
      summary: input.summary.trim(),
      type: input.type,
      priority: input.priority,
      status,
      currentStage: isDraft ? fromStage : toStage,
      targetStage: toStage,
      originBranchId: input.originBranch.id,
      originBranchName: input.originBranch.name,
      originCountry: input.originBranch.country,
      originRegion: input.originBranch.region,
      currentOwnerBranchId: isDraft ? input.originBranch.id : input.destinationBranch.id,
      currentOwnerBranchName: isDraft ? input.originBranch.name : input.destinationBranch.name,
      departmentId: input.departmentId,
      departmentName: input.departmentName,
      createdById: input.actorId,
      createdByName: input.actorName,
      createdByRole: input.actorRole,
      linkedTicketId: input.linkedTicketId,
      customerName: input.customerName?.trim() || undefined,
      customerRef: input.customerRef?.trim() || undefined,
      attachments: input.attachments || [],
      timeline: [event],
      isEscalated: input.priority !== 'NORMAL' || input.type === 'ESCALATION_REQUEST' || toStage === 'HQ',
      slaDueAt: hrsFromNow(getSlaHoursInternal(input.priority)),
      createdAt: now,
      updatedAt: now,
    };

    state = { packets: [packet, ...state.packets] };
    emit();
    return packet;
  },

  dispatchDraft(params: {
    packetId: string;
    destinationBranch: BranchRecord;
    note?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    const toStage = resolveBranchTier(params.destinationBranch);
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'SUBMITTED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.note?.trim() || `Dispatched packet to ${params.destinationBranch.name}.`,
          fromStage: p.currentStage,
          toStage,
          fromBranchName: p.originBranchName,
          toBranchName: params.destinationBranch.name,
          createdAt: now,
        };
        return {
          ...p,
          status: toStage === 'HQ' ? 'ESCALATED_TO_HQ' : 'SENT_TO_REGIONAL',
          currentStage: toStage,
          targetStage: toStage,
          currentOwnerBranchId: params.destinationBranch.id,
          currentOwnerBranchName: params.destinationBranch.name,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  addReply(params: {
    packetId: string;
    body: string;
    attachments?: StagingAttachment[];
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const isOriginReplyingToInfoReq =
          p.status === 'NEEDS_MORE_INFO' && params.actorBranchId === p.originBranchId;
        const nextStatus: StagingStatus = isOriginReplyingToInfoReq
          ? 'IN_REVIEW'
          : p.status === 'SENT_TO_REGIONAL'
          ? 'IN_REVIEW'
          : p.status;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'REPLY',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.body.trim(),
          attachments: params.attachments && params.attachments.length > 0 ? params.attachments : undefined,
          createdAt: now,
        };
        return {
          ...p,
          status: nextStatus,
          attachments: params.attachments ? [...p.attachments, ...params.attachments] : p.attachments,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  addDocuments(params: {
    packetId: string;
    attachments: StagingAttachment[];
    note?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    if (params.attachments.length === 0) return;
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'DOCUMENT_ADDED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body:
            params.note?.trim() ||
            `Uploaded ${params.attachments.length} file${params.attachments.length === 1 ? '' : 's'}: ${params.attachments.map((a) => a.name).join(', ')}.`,
          attachments: params.attachments,
          createdAt: now,
        };
        return {
          ...p,
          status: p.status === 'NEEDS_MORE_INFO' ? 'IN_REVIEW' : p.status,
          attachments: [...p.attachments, ...params.attachments],
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  requestMoreInfo(params: {
    packetId: string;
    prompt: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'INFO_REQUESTED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.prompt.trim(),
          createdAt: now,
        };
        return {
          ...p,
          status: 'NEEDS_MORE_INFO',
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  escalatePacket(params: {
    packetId: string;
    destinationBranch: BranchRecord;
    note: string;
    attachments?: StagingAttachment[];
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    const toStage = resolveBranchTier(params.destinationBranch);
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'ROUTED_UPWARD',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.note.trim(),
          attachments: params.attachments && params.attachments.length > 0 ? params.attachments : undefined,
          fromStage: p.currentStage,
          toStage,
          fromBranchName: p.currentOwnerBranchName,
          toBranchName: params.destinationBranch.name,
          createdAt: now,
        };
        return {
          ...p,
          status: toStage === 'HQ' ? 'ESCALATED_TO_HQ' : 'SENT_TO_REGIONAL',
          currentStage: toStage,
          targetStage: toStage === 'HQ' ? 'HQ' : p.targetStage,
          currentOwnerBranchId: params.destinationBranch.id,
          currentOwnerBranchName: params.destinationBranch.name,
          isEscalated: true,
          attachments: params.attachments ? [...p.attachments, ...params.attachments] : p.attachments,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  linkSupportTicket(params: {
    packetId: string;
    ticketId: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'TICKET_LINKED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: `Opened & linked support ticket ${params.ticketId} for end-to-end tracking.`,
          createdAt: now,
        };
        return {
          ...p,
          linkedTicketId: params.ticketId,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  resolvePacket(params: {
    packetId: string;
    resolutionNote: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'RESOLVED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.resolutionNote.trim(),
          createdAt: now,
        };
        return {
          ...p,
          status: 'RESOLVED',
          resolvedAt: now,
          resolutionNote: params.resolutionNote.trim(),
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  reopenPacket(params: {
    packetId: string;
    reason: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'REOPENED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.reason.trim(),
          createdAt: now,
        };
        return {
          ...p,
          status: p.currentStage === 'HQ' ? 'ESCALATED_TO_HQ' : 'IN_REVIEW',
          resolvedAt: undefined,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  closePacket(params: {
    packetId: string;
    note?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'CLOSED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: params.note?.trim() || 'Communication cycle acknowledged and closed.',
          createdAt: now,
        };
        return {
          ...p,
          status: 'CLOSED',
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    emit();
  },

  acceleratePacket(params: {
    packetId: string;
    note?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }): { previousPriority: StagingPriority; nextPriority: StagingPriority; previousSlaDueAt: string; nextSlaDueAt: string } | null {
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    let result: {
      previousPriority: StagingPriority;
      nextPriority: StagingPriority;
      previousSlaDueAt: string;
      nextSlaDueAt: string;
    } | null = null;

    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        const previousPriority = p.priority;
        const bumped = getNextPriority(previousPriority);
        const nextPriority: StagingPriority = bumped || 'URGENT';
        const targetHours = slaHoursFor(nextPriority);
        const existingDueMs = new Date(p.slaDueAt).getTime();
        const tightenedDueMs = nowMs + targetHours * 3600_000;
        const nextSlaDueAt =
          Number.isFinite(existingDueMs) && existingDueMs <= nowMs
            ? p.slaDueAt
            : Number.isFinite(existingDueMs)
            ? new Date(Math.min(existingDueMs, tightenedDueMs)).toISOString()
            : new Date(tightenedDueMs).toISOString();

        result = {
          previousPriority,
          nextPriority,
          previousSlaDueAt: p.slaDueAt,
          nextSlaDueAt,
        };

        const noteText = params.note?.trim();
        const summaryLine =
          bumped
            ? `Raised priority from ${STAGING_PRIORITY_LABELS[previousPriority]} to ${STAGING_PRIORITY_LABELS[nextPriority]} and tightened SLA target to ${targetHours}h.`
            : `Marked handoff as escalated under ${STAGING_PRIORITY_LABELS[nextPriority]} priority (${targetHours}h SLA).`;

        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'PRIORITY_ACCELERATED',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: noteText ? `${summaryLine}\nReason: ${noteText}` : summaryLine,
          createdAt: now,
        };

        return {
          ...p,
          priority: nextPriority,
          isEscalated: true,
          slaDueAt: nextSlaDueAt,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };

    if (result) {
      emit();
    }
    return result;
  },

  recordCustomerUpdate(params: {
    packetId: string;
    ticketId: string;
    body: string;
    nextTicketStatus?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    actorBranchId: string;
    actorBranchName: string;
  }) {
    const now = new Date().toISOString();
    let updated = false;
    state = {
      packets: state.packets.map((p) => {
        if (p.id !== params.packetId) return p;
        updated = true;
        const header = params.nextTicketStatus
          ? `[Customer update on ${params.ticketId} · Status → ${params.nextTicketStatus.replace(/_/g, ' ')}]`
          : `[Customer update on ${params.ticketId}]`;
        const ev: StagingMessageEvent = {
          id: uid('EV'),
          packetId: p.id,
          kind: 'CUSTOMER_UPDATE_SENT',
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actorBranchId: params.actorBranchId,
          actorBranchName: params.actorBranchName,
          body: `${header}\n${params.body.trim()}`,
          createdAt: now,
        };
        return {
          ...p,
          timeline: [...p.timeline, ev],
          updatedAt: now,
        };
      }),
    };
    if (updated) emit();
  },
};

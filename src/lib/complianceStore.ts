import { useEffect, useState } from 'react';
import { bankingActions } from './bankingStore';
import { isLocalSeedDisabled, registerLocalSeedStore } from './localSeedManager';
import { wrapStoreActionsWithSdk } from './actionSdkBridge';

export type SarStatus = 'DRAFT' | 'UNDER_REVIEW' | 'FILED' | 'DISMISSED';
export type SarType = 'SAR' | 'STR';

export interface SarStrCase {
  id: string;
  caseType: SarType;
  subjectId: string;
  subjectName: string;
  linkedAlertId?: string;
  jurisdiction: string;
  typology: string;
  amountUsd: number;
  status: SarStatus;
  narrative: string;
  createdBy: string;
  createdById?: string;
  createdRole: string;
  createdAt: string;
  reviewedBy?: string;
  reviewedById?: string;
  filedAt?: string;
  filingRef?: string;
  deadlineAt: string;
  legalHold: boolean;
}

export type SanctionsListCode = 'OFAC_SDN' | 'EU_CONSOLIDATED' | 'UN_SC' | 'UK_HMT' | 'PEP_GLOBAL';
export type ScreeningDisposition = 'PENDING_REVIEW' | 'FALSE_POSITIVE_CLEARED' | 'TRUE_MATCH_ESCALATED';

export interface SanctionsSnapshot {
  id: string;
  subjectId: string;
  subjectName: string;
  listCode: SanctionsListCode;
  matchScore: number;
  matchedAlias: string;
  jurisdiction: string;
  screenedAt: string;
  snapshotHash: string;
  disposition: ScreeningDisposition;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  linkedSarId?: string;
}

export type GdprRequestType = 'ERASURE' | 'ACCESS_EXPORT' | 'RECTIFICATION' | 'LEGAL_HOLD';
export type GdprStatus = 'PENDING' | 'IN_REVIEW' | 'LEGAL_HOLD_BLOCKED' | 'EXECUTED' | 'REJECTED';

export interface GdprRetentionRequest {
  id: string;
  subjectId: string;
  subjectName: string;
  requestType: GdprRequestType;
  regulation: 'GDPR_ART17' | 'GDPR_ART15' | 'GDPR_ART16' | 'AML_RETENTION';
  status: GdprStatus;
  reason: string;
  requestedBy: string;
  createdAt: string;
  slaDueAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  retentionYears: number;
}

interface ComplianceState {
  sarCases: SarStrCase[];
  sanctionsSnapshots: SanctionsSnapshot[];
  gdprRequests: GdprRetentionRequest[];
}

const STORAGE_KEY = 'orbi_portal_compliance_workflows_v1';

const agoDays = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const aheadDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

function buildHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `scr_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function makeComplianceRef(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

function buildSeedState(): ComplianceState {
  return {
    sarCases: [
      {
        id: 'SAR-2026-041',
        caseType: 'SAR',
        subjectId: 'USR-1002',
        subjectName: 'Kwame Mensah',
        linkedAlertId: 'GEO-904',
        jurisdiction: 'UK / FCA (NCA)',
        typology: 'Layering / Rapid Pass-Through',
        amountUsd: 48200,
        status: 'UNDER_REVIEW',
        narrative: 'Multiple high-velocity PaySafe escrow hops followed by rapid cross-border FX withdrawals inconsistent with declared retail profile.',
        createdBy: 'Victor Okafor',
        createdRole: 'FRAUD',
        createdAt: agoDays(3),
        deadlineAt: aheadDays(12),
        legalHold: true,
      },
      {
        id: 'STR-2026-019',
        caseType: 'STR',
        subjectId: 'MER-204',
        subjectName: 'EastGrid Exports Ltd',
        jurisdiction: 'EU / FIU-NL',
        typology: 'Structuring Below Threshold',
        amountUsd: 19450,
        status: 'DRAFT',
        narrative: 'Six split settlements timed within 90 minutes across newly added payout beneficiaries.',
        createdBy: 'Sophia Thorne',
        createdRole: 'RISK_OFFICER',
        createdAt: agoDays(1),
        deadlineAt: aheadDays(20),
        legalHold: true,
      },
      {
        id: 'SAR-2026-033',
        caseType: 'SAR',
        subjectId: 'USR-1007',
        subjectName: 'Nadia Al-Mansoor',
        jurisdiction: 'US / FinCEN',
        typology: 'Sanctions Corridor Exposure',
        amountUsd: 12800,
        status: 'FILED',
        narrative: 'Attempted wire to flagged intermediary bank; funds frozen and reported.',
        createdBy: 'Sophia Thorne',
        createdRole: 'RISK_OFFICER',
        createdAt: agoDays(18),
        reviewedBy: 'Claire Moreau',
        filedAt: agoDays(14),
        filingRef: 'BSA-2026-994182',
        deadlineAt: agoDays(10),
        legalHold: true,
      },
    ],
    sanctionsSnapshots: [
      {
        id: 'SAN-8801',
        subjectId: 'USR-1002',
        subjectName: 'Kwame Mensah',
        listCode: 'PEP_GLOBAL',
        matchScore: 84,
        matchedAlias: 'K. Mensah-Boateng (Tier 2 PEP)',
        jurisdiction: 'GH / UK',
        screenedAt: agoDays(2),
        snapshotHash: buildHash('SAN-8801:USR-1002:84'),
        disposition: 'PENDING_REVIEW',
      },
      {
        id: 'SAN-8794',
        subjectId: 'USR-1007',
        subjectName: 'Nadia Al-Mansoor',
        listCode: 'OFAC_SDN',
        matchScore: 91,
        matchedAlias: 'Al-Mansoor Trading Group',
        jurisdiction: 'US / AE',
        screenedAt: agoDays(19),
        snapshotHash: buildHash('SAN-8794:USR-1007:91'),
        disposition: 'TRUE_MATCH_ESCALATED',
        reviewedBy: 'Sophia Thorne',
        reviewedAt: agoDays(18),
        reviewNote: 'Confirmed alias overlap; escalated to SAR-2026-033.',
        linkedSarId: 'SAR-2026-033',
      },
      {
        id: 'SAN-8782',
        subjectId: 'USR-1001',
        subjectName: 'Elena Rostova',
        listCode: 'EU_CONSOLIDATED',
        matchScore: 42,
        matchedAlias: 'E. Rostova (Different DOB/Nationality)',
        jurisdiction: 'DE / EU',
        screenedAt: agoDays(5),
        snapshotHash: buildHash('SAN-8782:USR-1001:42'),
        disposition: 'FALSE_POSITIVE_CLEARED',
        reviewedBy: 'Claire Moreau',
        reviewedAt: agoDays(4),
        reviewNote: 'DOB mismatch verified against passport KYC artifact.',
      },
    ],
    gdprRequests: [
      {
        id: 'DPR-504',
        subjectId: 'USR-1002',
        subjectName: 'Kwame Mensah',
        requestType: 'ERASURE',
        regulation: 'GDPR_ART17',
        status: 'LEGAL_HOLD_BLOCKED',
        reason: 'Customer requested account deletion and personal data erasure.',
        requestedBy: 'Customer Portal',
        createdAt: agoDays(2),
        slaDueAt: aheadDays(28),
        retentionYears: 7,
        resolutionNote: 'Erasure deferred: statutory retention hold active.',
      },
      {
        id: 'DPR-501',
        subjectId: 'USR-1003',
        subjectName: 'Daniel Osei',
        requestType: 'ACCESS_EXPORT',
        regulation: 'GDPR_ART15',
        status: 'PENDING',
        reason: 'Right-of-access copy of personal records and transaction history.',
        requestedBy: 'Customer Care',
        createdAt: agoDays(4),
        slaDueAt: aheadDays(26),
        retentionYears: 7,
      },
      {
        id: 'DPR-498',
        subjectId: 'USR-1005',
        subjectName: 'Lukas Weber',
        requestType: 'RECTIFICATION',
        regulation: 'GDPR_ART16',
        status: 'EXECUTED',
        reason: 'Corrected legal surname spelling following marriage certificate review.',
        requestedBy: 'Amira Hassan',
        createdAt: agoDays(12),
        slaDueAt: aheadDays(18),
        resolvedBy: 'David Park',
        resolvedAt: agoDays(10),
        resolutionNote: 'Identity record updated; prior value archived in WORM retention trail.',
        retentionYears: 7,
      },
    ],
  };
}

let cache: ComplianceState | null = null;
const listeners = new Set<() => void>();

function buildEmptyState(): ComplianceState {
  return {
    sarCases: [],
    sanctionsSnapshots: [],
    gdprRequests: [],
  };
}

function loadState(): ComplianceState {
  if (cache) return cache;
  if (isLocalSeedDisabled()) {
    cache = buildEmptyState();
    return cache;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ComplianceState>;
      if (parsed && Array.isArray(parsed.sarCases) && Array.isArray(parsed.sanctionsSnapshots) && Array.isArray(parsed.gdprRequests)) {
        cache = parsed as ComplianceState;
        return cache;
      }
    }
  } catch {
    // ignore storage errors
  }
  cache = buildSeedState();
  return cache;
}

function commit(updater: (prev: ComplianceState) => ComplianceState) {
  cache = updater(loadState());
  if (!isLocalSeedDisabled()) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // ignore quota errors
    }
  }
  listeners.forEach((fn) => fn());
}

registerLocalSeedStore({
  id: 'compliance',
  storageKey: STORAGE_KEY,
  label: 'Compliance (SAR/STR, Sanctions & GDPR)',
  countRecords: () => {
    const s = loadState();
    return s.sarCases.length + s.sanctionsSnapshots.length + s.gdprRequests.length;
  },
  clearInMemory: () => {
    cache = buildEmptyState();
    listeners.forEach((fn) => fn());
  },
  restoreSeed: () => {
    cache = buildSeedState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // ignore quota errors
    }
    listeners.forEach((fn) => fn());
  },
});

const rawComplianceActions = {
  createSarCase(input: {
    caseType: SarType;
    subjectId: string;
    subjectName: string;
    jurisdiction: string;
    typology: string;
    amountUsd: number;
    narrative: string;
    linkedAlertId?: string;
    actor: string;
    actorId?: string;
    role: string;
  }): SarStrCase {
    const id = makeComplianceRef(`${input.caseType}-2026`);
    const next: SarStrCase = {
      id,
      caseType: input.caseType,
      subjectId: input.subjectId,
      subjectName: input.subjectName,
      linkedAlertId: input.linkedAlertId,
      jurisdiction: input.jurisdiction,
      typology: input.typology,
      amountUsd: input.amountUsd,
      status: 'DRAFT',
      narrative: input.narrative,
      createdBy: input.actor,
      createdById: input.actorId,
      createdRole: input.role,
      createdAt: new Date().toISOString(),
      deadlineAt: aheadDays(15),
      legalHold: true,
    };
    commit((prev) => ({ ...prev, sarCases: [next, ...prev.sarCases] }));
    // Anti-tipping-off: do NOT write subject name, typology, amount, or narrative to general audit logs
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'REGULATORY_CASE_CREATED',
      actorId: input.actor,
      actorRole: input.role,
      targetId: id,
      status: 'SUCCESS',
      riskSensitivity: 'CRITICAL',
      summary: 'Confidential regulatory filing event recorded (details restricted to MLRO queue).',
    });
    return next;
  },

  transitionSarCase(input: {
    id: string;
    nextStatus: SarStatus;
    note: string;
    filingRef?: string;
    actor: string;
    actorId?: string;
    role: string;
  }): { ok: boolean; error?: string } {
    const state = loadState();
    const existing = state.sarCases.find((c) => c.id === input.id);
    if (!existing) return { ok: false, error: 'Case not found.' };

    // Maker-checker SoD: filing creator cannot self-file OR self-dismiss (releasing a legal hold!)
    const isSameMaker =
      (existing.createdById && input.actorId && existing.createdById.toLowerCase() === input.actorId.toLowerCase()) ||
      existing.createdBy.trim().toLowerCase() === input.actor.trim().toLowerCase();

    if ((input.nextStatus === 'FILED' || input.nextStatus === 'DISMISSED') && isSameMaker) {
      bankingActions.recordSecurityAudit({
        eventType: 'security',
        action: 'REGULATORY_SOD_BLOCKED',
        actorId: input.actor,
        actorRole: input.role,
        targetId: input.id,
        status: 'BLOCKED',
        riskSensitivity: 'CRITICAL',
        summary: `Blocked self-${input.nextStatus.toLowerCase()} attempt on restricted compliance case.`,
      });
      return {
        ok: false,
        error: `Creator cannot self-${input.nextStatus.toLowerCase()} this case. A second independent compliance checker is required.`,
      };
    }

    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      sarCases: prev.sarCases.map((c) =>
        c.id === input.id
          ? {
              ...c,
              status: input.nextStatus,
              reviewedBy: input.actor,
              reviewedById: input.actorId,
              filedAt: input.nextStatus === 'FILED' ? now : c.filedAt,
              filingRef: input.filingRef || c.filingRef,
              legalHold: input.nextStatus === 'DISMISSED' ? false : true,
            }
          : c
      ),
    }));
    // Anti-tipping-off: keep general audit log free of subject identity, narrative, and typology
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: `REGULATORY_CASE_${input.nextStatus}`,
      actorId: input.actor,
      actorRole: input.role,
      targetId: input.id,
      status: 'SUCCESS',
      riskSensitivity: 'CRITICAL',
      summary: `Confidential regulatory filing status transitioned to ${input.nextStatus}.`,
    });
    return { ok: true };
  },

  runSanctionsScreening(input: {
    subjectId: string;
    subjectName: string;
    listCode: SanctionsListCode;
    jurisdiction: string;
    actor: string;
    role: string;
  }): SanctionsSnapshot {
    const id = makeComplianceRef('SAN');
    const now = new Date().toISOString();
    // Deterministic pseudo-score so repeated demos are realistic without claiming external watchlist API calls
    let seed = 0;
    const key = `${input.subjectId}:${input.listCode}`;
    for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) % 97;
    const matchScore = Math.max(12, Math.min(92, seed));
    const snapshot: SanctionsSnapshot = {
      id,
      subjectId: input.subjectId,
      subjectName: input.subjectName,
      listCode: input.listCode,
      matchScore,
      matchedAlias: matchScore >= 65 ? `${input.subjectName} (Phonetic Variant)` : 'No material alias match',
      jurisdiction: input.jurisdiction,
      screenedAt: now,
      snapshotHash: buildHash(`${id}:${input.subjectId}:${now}:${matchScore}`),
      disposition: matchScore >= 65 ? 'PENDING_REVIEW' : 'FALSE_POSITIVE_CLEARED',
      reviewedBy: matchScore >= 65 ? undefined : 'Automated Policy Engine',
      reviewedAt: matchScore >= 65 ? undefined : now,
      reviewNote: matchScore >= 65 ? undefined : 'Below 65% review threshold — snapshot archived.',
    };
    commit((prev) => ({ ...prev, sanctionsSnapshots: [snapshot, ...prev.sanctionsSnapshots] }));
    bankingActions.recordSecurityAudit({
      eventType: 'security',
      action: 'SANCTIONS_SCREENING_SNAPSHOT',
      actorId: input.actor,
      actorRole: input.role,
      targetId: id,
      status: 'SUCCESS',
      riskSensitivity: matchScore >= 65 ? 'HIGH' : 'LOW',
      summary: `Screened ${input.subjectName} against ${input.listCode} (score ${matchScore}%, hash ${snapshot.snapshotHash}).`,
    });
    return snapshot;
  },

  disposeSanctionsMatch(input: {
    id: string;
    disposition: ScreeningDisposition;
    note: string;
    actor: string;
    actorId?: string;
    role: string;
    escalateToSar?: boolean;
  }): { linkedSarId?: string } {
    const state = loadState();
    const target = state.sanctionsSnapshots.find((s) => s.id === input.id);
    if (!target) return {};
    let linkedSarId = target.linkedSarId;
    if (input.escalateToSar && !linkedSarId) {
      const sar = complianceActions.createSarCase({
        caseType: 'SAR',
        subjectId: target.subjectId,
        subjectName: target.subjectName,
        jurisdiction: target.jurisdiction,
        typology: `Sanctions / PEP Match (${target.listCode})`,
        amountUsd: 0,
        narrative: `Escalated from screening snapshot ${target.id} (${target.matchScore}% match against ${target.matchedAlias}). ${input.note}`,
        actor: input.actor,
        actorId: input.actorId,
        role: input.role,
      });
      linkedSarId = sar.id;
    }
    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      sanctionsSnapshots: prev.sanctionsSnapshots.map((s) =>
        s.id === input.id
          ? {
              ...s,
              disposition: input.disposition,
              reviewedBy: input.actor,
              reviewedAt: now,
              reviewNote: input.note,
              linkedSarId,
            }
          : s
      ),
    }));
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: 'SANCTIONS_DISPOSITION_RECORDED',
      actorId: input.actor,
      actorRole: input.role,
      targetId: input.id,
      status: 'SUCCESS',
      riskSensitivity: input.disposition === 'TRUE_MATCH_ESCALATED' ? 'CRITICAL' : 'MEDIUM',
      summary: `${input.id} disposition recorded as ${input.disposition}.`,
    });
    return { linkedSarId };
  },

  createGdprRequest(input: {
    subjectId: string;
    subjectName: string;
    requestType: GdprRequestType;
    reason: string;
    actor: string;
    role: string;
  }): GdprRetentionRequest {
    const id = makeComplianceRef('DPR');
    const hasHold = loadState().sarCases.some(
      (c) => c.subjectId === input.subjectId && c.legalHold && c.status !== 'DISMISSED'
    );
    const regulation =
      input.requestType === 'ERASURE'
        ? 'GDPR_ART17'
        : input.requestType === 'ACCESS_EXPORT'
          ? 'GDPR_ART15'
          : input.requestType === 'RECTIFICATION'
            ? 'GDPR_ART16'
            : 'AML_RETENTION';
    const status: GdprStatus =
      input.requestType === 'ERASURE' && hasHold ? 'LEGAL_HOLD_BLOCKED' : 'PENDING';
    const req: GdprRetentionRequest = {
      id,
      subjectId: input.subjectId,
      subjectName: input.subjectName,
      requestType: input.requestType,
      regulation,
      status,
      reason: input.reason,
      requestedBy: input.actor,
      createdAt: new Date().toISOString(),
      slaDueAt: aheadDays(30),
      retentionYears: 7,
      resolutionNote:
        status === 'LEGAL_HOLD_BLOCKED'
          ? 'Erasure deferred: statutory retention hold active.'
          : undefined,
    };
    commit((prev) => ({ ...prev, gdprRequests: [req, ...prev.gdprRequests] }));
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: status === 'LEGAL_HOLD_BLOCKED' ? 'GDPR_ERASURE_DEFERRED_HOLD' : 'GDPR_REQUEST_CREATED',
      actorId: input.actor,
      actorRole: input.role,
      targetId: id,
      status: status === 'LEGAL_HOLD_BLOCKED' ? 'BLOCKED' : 'SUCCESS',
      riskSensitivity: status === 'LEGAL_HOLD_BLOCKED' ? 'HIGH' : 'MEDIUM',
      summary: `${input.requestType} (${regulation}) logged for ${input.subjectId}${status === 'LEGAL_HOLD_BLOCKED' ? ' — deferred under statutory retention hold.' : '.'}`,
    });
    return req;
  },

  resolveGdprRequest(input: {
    id: string;
    nextStatus: 'IN_REVIEW' | 'EXECUTED' | 'REJECTED';
    note: string;
    actor: string;
    role: string;
  }): { ok: boolean; error?: string } {
    const state = loadState();
    const existing = state.gdprRequests.find((r) => r.id === input.id);
    if (!existing) return { ok: false, error: 'Request not found.' };
    if (existing.requestType === 'ERASURE' && input.nextStatus === 'EXECUTED') {
      const holdCase = state.sarCases.find(
        (c) => c.subjectId === existing.subjectId && c.legalHold && c.status !== 'DISMISSED'
      );
      if (holdCase) {
        bankingActions.recordSecurityAudit({
          eventType: 'security',
          action: 'GDPR_ERASURE_DEFERRED_HOLD',
          actorId: input.actor,
          actorRole: input.role,
          targetId: input.id,
          status: 'BLOCKED',
          riskSensitivity: 'HIGH',
          summary: `Deferred Art. 17 erasure ${input.id} under statutory retention hold.`,
        });
        return {
          ok: false,
          error: 'Erasure deferred: statutory retention hold active. Escalate to Compliance Officer to review hold status.',
        };
      }
    }
    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      gdprRequests: prev.gdprRequests.map((r) =>
        r.id === input.id
          ? {
              ...r,
              status: input.nextStatus,
              resolvedBy: input.actor,
              resolvedAt: input.nextStatus === 'IN_REVIEW' ? r.resolvedAt : now,
              resolutionNote: input.note,
            }
          : r
      ),
    }));
    bankingActions.recordSecurityAudit({
      eventType: 'governance',
      action: `GDPR_REQUEST_${input.nextStatus}`,
      actorId: input.actor,
      actorRole: input.role,
      targetId: input.id,
      status: 'SUCCESS',
      riskSensitivity: input.nextStatus === 'EXECUTED' ? 'HIGH' : 'MEDIUM',
      summary: `${input.id} (${existing.requestType}) → ${input.nextStatus} — ${input.note}`,
    });
    return { ok: true };
  },
};

export const complianceActions = wrapStoreActionsWithSdk(rawComplianceActions);

export function useComplianceStore(): ComplianceState {
  const [state, setState] = useState<ComplianceState>(() => loadState());
  useEffect(() => {
    const fn = () => setState(loadState());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return state;
}

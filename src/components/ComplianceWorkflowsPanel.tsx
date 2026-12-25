import React, { useMemo, useState } from 'react';
import {
  FileWarning,
  Lock,
  Plus,
  Scale,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useBankingStore } from '../lib/bankingStore';
import {
  complianceActions,
  useComplianceStore,
  type GdprRequestType,
  type SanctionsListCode,
  type SarType,
} from '../lib/complianceStore';
import { canExportData, canFileOrDismissSar, canViewSarCases } from '../lib/rbac';
import { requestStepUpAuth } from '../lib/securityControls';
import { useActionModal } from './ui/ActionModal';
import {
  CopyId,
  ExportButton,
  StatusText,
  TableSearchInput,
  downloadCsv,
  formatDateTime,
  formatMoney,
  formatRelativeTime,
} from './ui/Primitives';

interface ComplianceWorkflowsPanelProps {
  mode: 'SAR_STR' | 'SANCTIONS' | 'GDPR';
  canAct: boolean;
}

export function ComplianceWorkflowsPanel({ mode, canAct }: ComplianceWorkflowsPanelProps) {
  const compliance = useComplianceStore();
  const banking = useBankingStore();
  const { session } = useAuth();
  const { confirm, openForm, toast } = useActionModal();
  const [search, setSearch] = useState('');

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const actorId = session?.user?.id || '';
  const role = session?.role || 'RISK_OFFICER';
  const canExport = canExportData(session?.role);
  const canSeeSar = canViewSarCases(session?.role);
  const canMutateSar = canFileOrDismissSar(session?.role);

  const q = search.trim().toLowerCase();

  const filteredSar = useMemo(
    () =>
      compliance.sarCases.filter(
        (c) =>
          !q ||
          c.id.toLowerCase().includes(q) ||
          c.subjectName.toLowerCase().includes(q) ||
          c.typology.toLowerCase().includes(q) ||
          c.jurisdiction.toLowerCase().includes(q)
      ),
    [compliance.sarCases, q]
  );

  const filteredSanctions = useMemo(
    () =>
      compliance.sanctionsSnapshots.filter(
        (s) =>
          !q ||
          s.id.toLowerCase().includes(q) ||
          s.subjectName.toLowerCase().includes(q) ||
          s.listCode.toLowerCase().includes(q) ||
          s.matchedAlias.toLowerCase().includes(q)
      ),
    [compliance.sanctionsSnapshots, q]
  );

  const filteredGdpr = useMemo(
    () =>
      compliance.gdprRequests.filter(
        (r) =>
          !q ||
          r.id.toLowerCase().includes(q) ||
          r.subjectName.toLowerCase().includes(q) ||
          r.requestType.toLowerCase().includes(q) ||
          r.regulation.toLowerCase().includes(q)
      ),
    [compliance.gdprRequests, q]
  );

  const handleNewSar = async () => {
    const userOptions = banking.managedUsers.map((u) => ({ label: `${u.name} (${u.id})`, value: u.id }));
    const res = await openForm({
      title: 'Escalate New SAR / STR Case',
      description: 'Places an automatic AML legal hold on the subject to block data erasure until regulatory disposition.',
      confirmLabel: 'Create Case',
      tone: 'warning',
      fields: [
        {
          name: 'caseType',
          label: 'Filing Type',
          type: 'select',
          defaultValue: 'SAR',
          options: [
            { label: 'SAR (Suspicious Activity Report)', value: 'SAR' },
            { label: 'STR (Suspicious Transaction Report)', value: 'STR' },
          ],
        },
        {
          name: 'subjectId',
          label: 'Subject Account',
          type: 'select',
          options: userOptions.length > 0 ? userOptions : [{ label: 'External / Manual Subject', value: 'EXT-001' }],
        },
        { name: 'jurisdiction', label: 'Regulator / FIU Jurisdiction', defaultValue: 'UK / FCA (NCA)', required: true },
        { name: 'typology', label: 'Risk Typology', placeholder: 'Layering, Structuring, Mule Ring…', required: true },
        { name: 'amountUsd', label: 'Amount at Risk (USD)', type: 'number', defaultValue: '10000', required: true },
        { name: 'narrative', label: 'Suspicious Activity Narrative', type: 'textarea', placeholder: 'Document facts, transactions, and indicators…', required: true },
      ],
    });
    if (!res) return;
    const matched = banking.managedUsers.find((u) => u.id === res.subjectId);
    const created = complianceActions.createSarCase({
      caseType: res.caseType as SarType,
      subjectId: res.subjectId,
      subjectName: matched?.name || res.subjectId,
      jurisdiction: res.jurisdiction,
      typology: res.typology,
      amountUsd: Number(res.amountUsd) || 0,
      narrative: res.narrative,
      actor,
      actorId,
      role,
    });
    toast(`${created.caseType} case opened`, 'success', `${created.id} created with active AML legal hold.`);
  };

  const handleSarTransition = async (id: string, nextStatus: 'UNDER_REVIEW' | 'FILED' | 'DISMISSED') => {
    const res =
      nextStatus === 'FILED'
        ? await openForm({
            title: `File ${id} with Regulator`,
            description: 'Requires a second compliance checker (no self-filing) and step-up MFA verification.',
            confirmLabel: 'Submit Filing',
            tone: 'danger',
            fields: [
              { name: 'filingRef', label: 'FIU / BSA Filing Reference', placeholder: 'BSA-2026-XXXXXX', required: true },
              { name: 'note', label: 'Checker Sign-Off Note', type: 'textarea', required: true },
            ],
          })
        : null;

    if (nextStatus === 'FILED' && !res) return;

    let note = res?.note || '';
    if (nextStatus !== 'FILED') {
      const c = await confirm({
        title: `Mark ${id} as ${nextStatus.replace(/_/g, ' ')}`,
        description:
          nextStatus === 'DISMISSED'
            ? 'Dismissing releases the AML legal hold on this subject.'
            : 'Moves filing into independent compliance checker review.',
        confirmLabel: 'Confirm',
        tone: nextStatus === 'DISMISSED' ? 'warning' : 'primary',
        requireReason: true,
      });
      if (!c.confirmed) return;
      note = c.reason;
    }

    if (nextStatus === 'FILED' || nextStatus === 'DISMISSED') {
      const verified = await requestStepUpAuth(openForm, {
        actor,
        role,
        actionLabel: `${nextStatus} ${id}`,
        targetId: id,
      });
      if (!verified) {
        toast('MFA verification cancelled or invalid', 'warning', 'Filing unchanged.');
        return;
      }
    }

    const result = complianceActions.transitionSarCase({
      id,
      nextStatus,
      note,
      filingRef: res?.filingRef,
      actor,
      actorId,
      role,
    });
    if (!result.ok) {
      toast('Action blocked (SoD)', 'error', result.error);
      return;
    }
    toast('Case updated', 'success', `${id} → ${nextStatus.replace(/_/g, ' ')}`);
  };

  const handleRunScreening = async () => {
    const userOptions = banking.managedUsers.map((u) => ({ label: `${u.name} (${u.id})`, value: u.id }));
    const res = await openForm({
      title: 'Run Sanctions / PEP Screening Snapshot',
      description: 'Captures an immutable hash-stamped screening snapshot for audit review.',
      confirmLabel: 'Run Screening',
      fields: [
        { name: 'subjectId', label: 'Customer', type: 'select', options: userOptions },
        {
          name: 'listCode',
          label: 'Watchlist Source',
          type: 'select',
          defaultValue: 'OFAC_SDN',
          options: [
            { label: 'OFAC SDN (US)', value: 'OFAC_SDN' },
            { label: 'EU Consolidated Sanctions', value: 'EU_CONSOLIDATED' },
            { label: 'UN Security Council', value: 'UN_SC' },
            { label: 'UK HMT Sanctions', value: 'UK_HMT' },
            { label: 'Global PEP Registry', value: 'PEP_GLOBAL' },
          ],
        },
      ],
    });
    if (!res) return;
    const user = banking.managedUsers.find((u) => u.id === res.subjectId);
    if (!user) return;
    const snap = complianceActions.runSanctionsScreening({
      subjectId: user.id,
      subjectName: user.name,
      listCode: res.listCode as SanctionsListCode,
      jurisdiction: user.country,
      actor,
      role,
    });
    toast(
      snap.disposition === 'PENDING_REVIEW' ? 'Potential match flagged' : 'Snapshot cleared',
      snap.disposition === 'PENDING_REVIEW' ? 'warning' : 'success',
      `${snap.id} (${snap.matchScore}% score · ${snap.snapshotHash})`
    );
  };

  const handleDisposeMatch = async (id: string, escalate: boolean) => {
    const c = await confirm({
      title: escalate ? `Escalate ${id} to SAR Case` : `Clear ${id} as False Positive`,
      description: escalate
        ? 'Marks this snapshot as a confirmed/potential match and automatically opens a linked SAR filing with legal hold.'
        : 'Archives this snapshot as a verified false positive with your reviewer sign-off.',
      confirmLabel: escalate ? 'Escalate & Open SAR' : 'Mark False Positive',
      tone: escalate ? 'danger' : 'primary',
      requireReason: true,
    });
    if (!c.confirmed) return;
    const { linkedSarId } = complianceActions.disposeSanctionsMatch({
      id,
      disposition: escalate ? 'TRUE_MATCH_ESCALATED' : 'FALSE_POSITIVE_CLEARED',
      note: c.reason,
      actor,
      actorId,
      role,
      escalateToSar: escalate,
    });
    toast(
      escalate ? 'Escalated to SAR' : 'Cleared false positive',
      escalate ? 'warning' : 'success',
      linkedSarId && canSeeSar ? `Linked to ${linkedSarId} with active legal hold.` : id
    );
  };

  const handleNewGdpr = async () => {
    const userOptions = banking.managedUsers.map((u) => ({ label: `${u.name} (${u.id})`, value: u.id }));
    const res = await openForm({
      title: 'Log Privacy / Data-Retention Request',
      description: 'Erasure requests are automatically blocked if the subject has an active AML/SAR legal hold.',
      confirmLabel: 'Create Request',
      fields: [
        { name: 'subjectId', label: 'Data Subject', type: 'select', options: userOptions },
        {
          name: 'requestType',
          label: 'Request Type',
          type: 'select',
          defaultValue: 'ERASURE',
          options: [
            { label: 'GDPR Art. 17 — Erasure / Deletion', value: 'ERASURE' },
            { label: 'GDPR Art. 15 — Access / Export', value: 'ACCESS_EXPORT' },
            { label: 'GDPR Art. 16 — Rectification', value: 'RECTIFICATION' },
            { label: 'AML Statutory Legal Hold', value: 'LEGAL_HOLD' },
          ],
        },
        { name: 'reason', label: 'Basis / Customer Note', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    const user = banking.managedUsers.find((u) => u.id === res.subjectId);
    if (!user) return;
    const req = complianceActions.createGdprRequest({
      subjectId: user.id,
      subjectName: user.name,
      requestType: res.requestType as GdprRequestType,
      reason: res.reason,
      actor,
      role,
    });
    toast(
      req.status === 'LEGAL_HOLD_BLOCKED' ? 'Auto-blocked by Legal Hold' : 'Privacy request logged',
      req.status === 'LEGAL_HOLD_BLOCKED' ? 'warning' : 'success',
      `${req.id} (${req.regulation})`
    );
  };

  const handleResolveGdpr = async (id: string, nextStatus: 'IN_REVIEW' | 'EXECUTED' | 'REJECTED') => {
    const c = await confirm({
      title: `${nextStatus === 'EXECUTED' ? 'Execute' : nextStatus === 'REJECTED' ? 'Reject' : 'Review'} Privacy Request ${id}`,
      description:
        nextStatus === 'EXECUTED'
          ? 'Applies the retention/erasure decision subject to active AML legal-hold checks.'
          : 'Updates the GDPR/retention workflow log.',
      confirmLabel: 'Confirm',
      tone: nextStatus === 'EXECUTED' ? 'warning' : 'primary',
      requireReason: true,
    });
    if (!c.confirmed) return;

    if (nextStatus === 'EXECUTED') {
      const verified = await requestStepUpAuth(openForm, {
        actor,
        role,
        actionLabel: `Execute privacy request ${id}`,
        targetId: id,
      });
      if (!verified) {
        toast('MFA verification cancelled or invalid', 'warning', 'Request unchanged.');
        return;
      }
    }

    const res = complianceActions.resolveGdprRequest({
      id,
      nextStatus,
      note: c.reason,
      actor,
      role,
    });
    if (!res.ok) {
      toast('Blocked by AML Legal Hold', 'error', res.error);
      return;
    }
    toast('Privacy request updated', 'success', `${id} → ${nextStatus}`);
  };

  if (mode === 'SAR_STR') {
    if (!canSeeSar) {
      return (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-8 text-center">
          <Lock className="w-6 h-6 text-[var(--color-orbi-text-muted)] mx-auto mb-2" />
          <div className="text-sm font-semibold text-[var(--color-orbi-text)]">Restricted MLRO Queue</div>
          <div className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
            SAR/STR filings are restricted to authorized compliance, fraud, and audit roles to prevent tipping-off.
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search SAR/STR, subject, typology…" />
          <div className="flex items-center gap-2">
            <ExportButton
              disabled={!canExport}
              title={!canExport ? 'Export restricted for your role' : 'Downloads watermarked CSV & logs audit event'}
              onClick={() =>
                downloadCsv(
                  'orbi-sar-str-register.csv',
                  ['ID', 'Type', 'Subject', 'Jurisdiction', 'Typology', 'AmountUSD', 'Status', 'LegalHold', 'CreatedBy', 'FilingRef', 'Deadline'],
                  filteredSar.map((c) => [c.id, c.caseType, c.subjectName, c.jurisdiction, c.typology, c.amountUsd, c.status, c.legalHold ? 'YES' : 'NO', c.createdBy, c.filingRef || '', c.deadlineAt]),
                  { actor, role, allowed: canExport }
                )
              }
            />
            {canMutateSar && (
              <button
                type="button"
                onClick={handleNewSar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
              >
                <Plus className="w-3.5 h-3.5" /> New SAR / STR
              </button>
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Case / Subject</th>
                  <th className="py-3 px-4">Typology &amp; FIU</th>
                  <th className="py-3 px-4 text-right">Exposure</th>
                  <th className="py-3 px-4">Status &amp; Hold</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4 text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {filteredSar.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4 max-w-sm">
                      <div className="flex items-center gap-2">
                        <FileWarning className="w-3.5 h-3.5 text-[var(--color-orbi-danger)] shrink-0" />
                        <span className="font-mono text-xs font-semibold text-[var(--color-orbi-text)]">{c.id}</span>
                        <span className="text-xs font-medium text-[var(--color-orbi-text)]">{c.subjectName}</span>
                      </div>
                      <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 line-clamp-2">{c.narrative}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[var(--color-orbi-text)]">{c.typology}</div>
                      <div className="text-[var(--color-orbi-text-muted)] mt-0.5">{c.jurisdiction} · Maker: {c.createdBy}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs font-semibold text-[var(--color-orbi-text)]">
                      {formatMoney(c.amountUsd, 'USD')}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={c.status} />
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--color-orbi-text-muted)]">
                        {c.legalHold ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                            <Lock className="w-2.5 h-2.5" /> Legal Hold
                          </span>
                        ) : (
                          <span>Hold Released</span>
                        )}
                        {c.filingRef && <span className="font-mono">· {c.filingRef}</span>}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                      {formatDateTime(c.deadlineAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canMutateSar && (c.status === 'DRAFT' || c.status === 'UNDER_REVIEW') && (
                        <div className="inline-flex items-center gap-1.5">
                          {c.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleSarTransition(c.id, 'UNDER_REVIEW')}
                              className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                            >
                              Send to Review
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSarTransition(c.id, 'FILED')}
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-medium text-white"
                          >
                            File Report
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSarTransition(c.id, 'DISMISSED')}
                            className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'SANCTIONS') {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TableSearchInput value={search} onChange={setSearch} placeholder="Search snapshot, entity, watchlist…" />
          <div className="flex items-center gap-2">
            <ExportButton
              disabled={!canExport}
              title={!canExport ? 'Export restricted for your role' : 'Downloads watermarked CSV & logs audit event'}
              onClick={() =>
                downloadCsv(
                  'orbi-sanctions-snapshots.csv',
                  ['ID', 'Subject', 'List', 'Score', 'MatchedAlias', 'Hash', 'Disposition', 'ScreenedAt', 'LinkedSAR'],
                  filteredSanctions.map((s) => [s.id, s.subjectName, s.listCode, s.matchScore, s.matchedAlias, s.snapshotHash, s.disposition, s.screenedAt, canSeeSar ? s.linkedSarId || '' : '']),
                  { actor, role, allowed: canExport }
                )
              }
            />
            {canAct && (
              <button
                type="button"
                onClick={handleRunScreening}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
              >
                <UserCheck className="w-3.5 h-3.5" /> Run Screening Snapshot
              </button>
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                  <th className="py-3 px-4">Snapshot / Subject</th>
                  <th className="py-3 px-4">Watchlist &amp; Alias</th>
                  <th className="py-3 px-4 text-right">Match</th>
                  <th className="py-3 px-4">Disposition</th>
                  <th className="py-3 px-4">Audit Hash</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                {filteredSanctions.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-xs text-[var(--color-orbi-text)]">{s.subjectName}</div>
                      <div className="text-[11px] font-mono text-[var(--color-orbi-text-muted)]">
                        {s.id} · {s.jurisdiction} · {formatRelativeTime(s.screenedAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono font-medium text-[var(--color-orbi-text)]">{s.listCode}</div>
                      <div className="text-[var(--color-orbi-text-muted)] mt-0.5">{s.matchedAlias}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-numeric text-xs font-semibold">
                      <span className={s.matchScore >= 75 ? 'text-[var(--color-orbi-danger)]' : s.matchScore >= 50 ? 'text-[var(--color-orbi-warning)]' : 'text-[var(--color-orbi-success)]'}>
                        {s.matchScore}%
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={s.disposition} />
                      {canSeeSar && s.linkedSarId && (
                        <div className="text-[10px] font-mono text-[var(--color-orbi-danger)] mt-0.5">{s.linkedSarId}</div>
                      )}
                      {s.reviewNote && (
                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5 max-w-[200px] truncate" title={s.reviewNote}>
                          {s.reviewNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <CopyId value={s.snapshotHash} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canAct && s.disposition === 'PENDING_REVIEW' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDisposeMatch(s.id, true)}
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-medium text-white"
                          >
                            Escalate SAR
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDisposeMatch(s.id, false)}
                            className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                          >
                            False Positive
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TableSearchInput value={search} onChange={setSearch} placeholder="Search privacy request, subject, article…" />
        <div className="flex items-center gap-2">
          <ExportButton
            disabled={!canExport}
            title={!canExport ? 'Export restricted for your role' : 'Downloads watermarked CSV & logs audit event'}
            onClick={() =>
              downloadCsv(
                'orbi-gdpr-retention-requests.csv',
                ['ID', 'Subject', 'Type', 'Regulation', 'Status', 'RetentionYears', 'SLADue', 'ResolutionNote'],
                filteredGdpr.map((r) => [r.id, r.subjectName, r.requestType, r.regulation, r.status, r.retentionYears, r.slaDueAt, r.resolutionNote || '']),
                { actor, role, allowed: canExport }
              )
            }
          />
          {canAct && (
            <button
              type="button"
              onClick={handleNewGdpr}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
            >
              <Scale className="w-3.5 h-3.5" /> Log Privacy Request
            </button>
          )}
        </div>
      </div>
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)]">
                <th className="py-3 px-4">Request / Subject</th>
                <th className="py-3 px-4">Type &amp; Basis</th>
                <th className="py-3 px-4">Retention</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">SLA Due</th>
                <th className="py-3 px-4 text-right">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {filteredGdpr.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                  <td className="py-3 px-4 max-w-sm">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
                      <span className="font-mono text-xs font-semibold text-[var(--color-orbi-text)]">{r.id}</span>
                      <span className="text-xs font-medium text-[var(--color-orbi-text)]">{r.subjectName}</span>
                    </div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{r.reason}</div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-medium text-[var(--color-orbi-text)]">{r.requestType.replace(/_/g, ' ')}</div>
                    <div className="font-mono text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5">{r.regulation}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                    {r.retentionYears} yrs AML
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={r.status} />
                    {r.resolutionNote && (
                      <div className="text-[10px] text-[var(--color-orbi-text-muted)] mt-0.5 max-w-[220px] truncate" title={r.resolutionNote}>
                        {r.resolutionNote}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                    {formatDateTime(r.slaDueAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {canAct && (r.status === 'PENDING' || r.status === 'IN_REVIEW' || r.status === 'LEGAL_HOLD_BLOCKED') && (
                      <div className="inline-flex items-center gap-1.5">
                        {r.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleResolveGdpr(r.id, 'IN_REVIEW')}
                            className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                          >
                            Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleResolveGdpr(r.id, 'EXECUTED')}
                          className="px-2.5 py-1 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
                        >
                          Execute
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveGdpr(r.id, 'REJECTED')}
                          className="px-2.5 py-1 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

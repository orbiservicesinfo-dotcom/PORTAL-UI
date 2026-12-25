import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Headphones,
  Info,
  Link2,
  Lock,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  UserRoundSearch,
  X,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import type { SupportCase, ViewState } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { useActionModal } from './ui/ActionModal';
import { getInitials } from './ui/profileThemes';
import {
  formatShortTime,
  formatSlaBadge,
  groupMessagesByDay,
} from '../lib/commsHelpers';
import {
  MetricTile,
  PageHeader,
  SegmentedTabs,
  StatusText,
  formatRelativeTime,
} from './ui/Primitives';
import { ORBI_EASE, StaggerGroup, StaggerItem } from './ui/Motion';

interface SupportCasesViewProps {
  initialRelatedTransaction?: string;
  initialCaseId?: string;
  onNavigate?: (view: ViewState, params?: Record<string, string>) => void;
}

const CANNED_REPLIES = [
  'We are reviewing this transaction now and will update you shortly.',
  'Could you share a screenshot or bank receipt to speed up verification?',
  'Your refund has been initiated and should settle within 1–3 business days.',
  'This issue is resolved on our side — please reply if you need anything else.',
];

const INTERNAL_MACROS = [
  'Checked ledger entries — awaiting bank settlement confirmation.',
  'Escalating to Risk for quick velocity review before release.',
  'Matched customer receipt against payment gateway log.',
];

const STATUS_OPTIONS: { value: SupportCase['status']; label: string }[] = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'WAITING_CUSTOMER', label: 'Waiting Customer' },
  { value: 'ESCALATED', label: 'Escalated' },
  { value: 'RESOLVED', label: 'Resolved' },
];

const PRIORITY_OPTIONS: { value: SupportCase['priority']; label: string }[] = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];

export function SupportCasesView({
  initialRelatedTransaction,
  initialCaseId,
  onNavigate,
}: SupportCasesViewProps) {
  const store = useBankingStore();
  const { session } = useAuth();
  const { confirm, openForm, toast } = useActionModal();

  const [statusFilter, setStatusFilter] = useState<'ALL' | SupportCase['status']>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | SupportCase['priority']>('ALL');
  const [search, setSearch] = useState(initialRelatedTransaction || '');
  const [selectedId, setSelectedId] = useState<string>(initialCaseId || store.supportCases[0]?.id || '');
  const [mobileShowDetail, setMobileShowDetail] = useState(Boolean(initialCaseId));
  const [showInspector, setShowInspector] = useState(true);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);

  const [replyMode, setReplyMode] = useState<'CUSTOMER' | 'INTERNAL'>('CUSTOMER');
  const [draftReply, setDraftReply] = useState('');
  const [promptPickerOpen, setPromptPickerOpen] = useState(false);
  const [pickerIndex, setPickerIndex] = useState(0);
  const streamRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'CUSTOMER_CARE';

  useEffect(() => {
    if (initialCaseId && store.supportCases.some((s) => s.id === initialCaseId)) {
      setSelectedId(initialCaseId);
      setMobileShowDetail(true);
      setStatusFilter('ALL');
    }
  }, [initialCaseId, store.supportCases.length]);

  useEffect(() => {
    if (!initialRelatedTransaction) return;
    setSearch(initialRelatedTransaction);
    const exact = store.supportCases.find(
      (s) =>
        s.id.toLowerCase() === initialRelatedTransaction.trim().toLowerCase() ||
        (s.relatedTransactionRef || '').toLowerCase() === initialRelatedTransaction.trim().toLowerCase()
    );
    if (exact) {
      setSelectedId(exact.id);
      setMobileShowDetail(true);
    }
  }, [initialRelatedTransaction, store.supportCases.length]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...store.supportCases]
      .sort((a, b) => {
        // Keep resolved at the bottom when viewing All
        const aRes = a.status === 'RESOLVED' ? 1 : 0;
        const bRes = b.status === 'RESOLVED' ? 1 : 0;
        if (aRes !== bRes) return aRes - bRes;
        const pScore = (p: string) => (p === 'URGENT' ? 0 : p === 'HIGH' ? 1 : p === 'MEDIUM' ? 2 : 3);
        return pScore(a.priority) - pScore(b.priority) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      })
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (priorityFilter !== 'ALL' && s.priority !== priorityFilter) return false;
        if (!q) return true;
        return (
          s.subject.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.customerEmail.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.assignedTo.toLowerCase().includes(q) ||
          (s.relatedTransactionRef || '').toLowerCase().includes(q)
        );
      });
  }, [store.supportCases, statusFilter, priorityFilter, search]);

  const selected = useMemo(
    () => store.supportCases.find((s) => s.id === selectedId) || filtered[0] || null,
    [store.supportCases, selectedId, filtered]
  );

  const groupedMessages = useMemo(
    () => (selected ? groupMessagesByDay(selected.messages) : []),
    [selected]
  );

  const linkedThread = useMemo(
    () =>
      selected
        ? store.operatorThreads.find(
            (t) => t.relatedRef?.toUpperCase() === selected.id.toUpperCase()
          ) || null
        : null,
    [store.operatorThreads, selected]
  );

  // Scroll only the ticket message stream (never hijack outer page scroll)
  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [selected?.id, selected?.messages.length]);

  // Auto-grow the prompt textarea cleanly up to 168px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(168, Math.max(44, el.scrollHeight))}px`;
  }, [draftReply, selected?.id, replyMode, expandedWorkspace]);

  // Escape exits full-screen focus mode cleanly when snippet popover is closed
  useEffect(() => {
    if (!expandedWorkspace) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !promptPickerOpen) {
        setExpandedWorkspace(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedWorkspace, promptPickerOpen]);

  const promptItems = useMemo(() => {
    const query = draftReply.startsWith('/') ? draftReply.slice(1).trim().toLowerCase() : '';
    if (replyMode === 'INTERNAL') {
      const macros = INTERNAL_MACROS.map((body, idx) => ({
        id: `internal-${idx}`,
        label: body,
        group: 'Internal Macro',
        body,
      }));
      if (!query) return macros;
      return macros.filter(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          item.body.toLowerCase().includes(query) ||
          item.group.toLowerCase().includes(query)
      );
    }
    const replies = CANNED_REPLIES.map((body, idx) => ({
      id: `reply-${idx}`,
      label: body,
      group: 'Quick Reply',
      body,
    }));
    const templates = (store.notificationTemplates || [])
      .filter((t) => t.status === 'ACTIVE')
      .slice(0, 6)
      .map((t) => ({
        id: `tpl-${t.id}`,
        label: t.name,
        group: 'Template',
        body: t.bodyPreview,
      }));
    const all = [...replies, ...templates];
    if (!query) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query) ||
        item.group.toLowerCase().includes(query)
    );
  }, [draftReply, replyMode, store.notificationTemplates]);

  const showSlashPopover = promptPickerOpen || draftReply.startsWith('/');

  useEffect(() => {
    setPickerIndex(0);
  }, [draftReply, promptPickerOpen, replyMode]);

  const insertPromptSnippet = (body: string) => {
    setDraftReply((prev) => {
      if (!prev || prev.startsWith('/')) return body;
      return `${prev.trimEnd()} ${body}`;
    });
    setPromptPickerOpen(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const openCount = store.supportCases.filter((s) => s.status !== 'RESOLVED').length;
  const urgentCount = store.supportCases.filter((s) => s.priority === 'URGENT' && s.status !== 'RESOLVED').length;
  const waitingCount = store.supportCases.filter((s) => s.status === 'WAITING_CUSTOMER').length;
  const escalatedCount = store.supportCases.filter((s) => s.status === 'ESCALATED').length;
  const resolvedCount = store.supportCases.filter((s) => s.status === 'RESOLVED').length;

  const navigateTo = (view: ViewState, params: Record<string, string>) => {
    if (onNavigate) {
      onNavigate(view, params);
    } else {
      window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view, params } }));
    }
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selected || !draftReply.trim()) return;
    const isInternal = replyMode === 'INTERNAL';
    bankingActions.replySupportCase(selected.id, draftReply.trim(), isInternal, actor, role);
    setDraftReply('');
    setPromptPickerOpen(false);
    toast(isInternal ? 'Internal note added' : 'Reply sent to customer', 'success', selected.id);
  };

  const handleStatusChange = async (item: SupportCase, nextStatus: SupportCase['status']) => {
    if (item.status === nextStatus) return;
    if (nextStatus === 'ESCALATED' || nextStatus === 'RESOLVED') {
      const { confirmed, reason } = await confirm({
        title: `${nextStatus === 'RESOLVED' ? 'Resolve' : 'Escalate'} ${item.id}`,
        description: item.subject,
        confirmLabel: nextStatus === 'RESOLVED' ? 'Resolve ticket' : 'Escalate ticket',
        tone: nextStatus === 'ESCALATED' ? 'danger' : 'primary',
        requireReason: true,
      });
      if (!confirmed) return;
      bankingActions.updateSupportCaseStatus(item.id, nextStatus, reason, actor, role);
      toast('Ticket updated', 'success', `${item.id} → ${nextStatus.replace('_', ' ')}`);
      return;
    }
    bankingActions.updateSupportCaseStatus(item.id, nextStatus, `Status updated to ${nextStatus}`, actor, role);
    toast('Ticket updated', 'success', `${item.id} → ${nextStatus.replace('_', ' ')}`);
  };

  const handleNewTicket = async () => {
    const res = await openForm({
      title: 'Create support ticket',
      confirmLabel: 'Create ticket',
      fields: [
        {
          name: 'customerId',
          label: 'Customer',
          type: 'select',
          options: store.managedUsers.slice(0, 25).map((u) => ({
            label: `${u.name} (${u.email})`,
            value: u.id,
          })),
        },
        { name: 'subject', label: 'Subject', type: 'text', placeholder: 'Delayed settlement inquiry', required: true },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          options: [
            { label: 'Payment', value: 'PAYMENT' },
            { label: 'Account Access', value: 'ACCOUNT_ACCESS' },
            { label: 'KYC / Verification', value: 'KYC' },
            { label: 'Merchant Settlement', value: 'MERCHANT_SETTLEMENT' },
            { label: 'Fraud Report', value: 'FRAUD_REPORT' },
            { label: 'FX Rate', value: 'FX_RATE' },
          ],
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          defaultValue: 'MEDIUM',
          options: PRIORITY_OPTIONS.map((p) => ({ label: p.label, value: p.value })),
        },
        {
          name: 'channel',
          label: 'Channel',
          type: 'select',
          defaultValue: 'IN_APP',
          options: [
            { label: 'In-App', value: 'IN_APP' },
            { label: 'Email', value: 'EMAIL' },
            { label: 'Phone', value: 'PHONE' },
            { label: 'Dispute Portal', value: 'DISPUTE_PORTAL' },
          ],
        },
        { name: 'relatedTransactionRef', label: 'Transaction ref (optional)', type: 'text', placeholder: 'TXN-90241' },
        { name: 'initialMessage', label: 'Opening message', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    const customer = store.managedUsers.find((u) => u.id === res.customerId) || store.managedUsers[0];
    if (!customer) return;
    const created = bankingActions.createSupportCase(
      {
        customerId: customer.id,
        customerName: customer.name,
        customerEmail: customer.email,
        subject: res.subject,
        category: (res.category || 'PAYMENT') as SupportCase['category'],
        priority: (res.priority || 'MEDIUM') as SupportCase['priority'],
        channel: (res.channel || 'IN_APP') as SupportCase['channel'],
        relatedTransactionRef: res.relatedTransactionRef || undefined,
        initialMessage: res.initialMessage,
      },
      actor,
      role
    );
    setStatusFilter('ALL');
    setSelectedId(created.id);
    setMobileShowDetail(true);
    toast('Ticket created', 'success', `${created.id} assigned to you`);
  };

  const handleOpenInternalThread = (item: SupportCase) => {
    if (linkedThread) {
      navigateTo('messaging', { threadId: linkedThread.id });
      return;
    }
    const created = bankingActions.createOperatorThread(
      {
        title: `${item.id} · ${item.subject}`,
        channelType: item.status === 'ESCALATED' || item.category === 'FRAUD_REPORT' ? 'COMPLIANCE' : 'CUSTOMER_BRIDGE',
        priority: item.priority === 'URGENT' || item.status === 'ESCALATED' ? 'URGENT' : 'NORMAL',
        relatedRef: item.id,
        participants: [actor, item.assignedTo],
        firstMessage: `Opened internal collaboration thread for ${item.id} (${item.customerName}). Latest update: ${item.messages[item.messages.length - 1]?.body || item.subject}`,
      },
      actor,
      role
    );
    toast('Internal thread started', 'success', created.title);
    navigateTo('messaging', { threadId: created.id });
  };

  const staffNames = useMemo(
    () => Array.from(new Set([actor, ...store.staffMembers.map((m) => m.name)])),
    [actor, store.staffMembers]
  );

  const slaInfo = selected ? formatSlaBadge(selected.slaDueAt, selected.status) : null;

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Support Tickets"
        subtitle="Triage customer inquiries, track SLAs, collaborate internally, and resolve disputes from one workspace."
        actions={
          <button
            type="button"
            onClick={handleNewTicket}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New ticket
          </button>
        }
      />

      <StaggerGroup className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StaggerItem>
          <MetricTile label="Open" value={openCount} meta={`${store.supportCases.length} total`} tone={openCount > 0 ? 'accent' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Urgent" value={urgentCount} meta="SLA under 2h" tone={urgentCount > 0 ? 'danger' : 'success'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Waiting Customer" value={waitingCount} meta="Awaiting reply" tone={waitingCount > 0 ? 'warning' : 'default'} />
        </StaggerItem>
        <StaggerItem>
          <MetricTile label="Escalated" value={escalatedCount} meta={`${resolvedCount} resolved`} tone={escalatedCount > 0 ? 'danger' : 'success'} />
        </StaggerItem>
      </StaggerGroup>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedTabs
          value={statusFilter}
          onChange={setStatusFilter}
          tabs={[
            { value: 'ALL', label: 'All', count: store.supportCases.length },
            { value: 'OPEN', label: 'Open', count: store.supportCases.filter((s) => s.status === 'OPEN').length },
            { value: 'IN_PROGRESS', label: 'In Progress', count: store.supportCases.filter((s) => s.status === 'IN_PROGRESS').length },
            { value: 'WAITING_CUSTOMER', label: 'Waiting', count: waitingCount },
            { value: 'ESCALATED', label: 'Escalated', count: escalatedCount },
            { value: 'RESOLVED', label: 'Resolved', count: resolvedCount },
          ]}
        />
        <div className="flex items-center gap-2">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as any)}
            aria-label="Filter by priority"
            className="h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-3 text-xs font-medium text-[var(--color-orbi-text-secondary)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
          >
            <option value="ALL">All priorities</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ======================== SPLIT-PANE TRIAGE WORKSPACE ======================== */}
      <div
        className={clsx(
          'rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-all',
          expandedWorkspace
            ? 'fixed inset-3 sm:inset-5 z-40 h-auto shadow-2xl'
            : 'min-h-[640px] lg:h-[calc(100dvh-195px)] lg:min-h-[620px]'
        )}
      >
        {/* Left Queue Rail */}
        <div
          className={clsx(
            'lg:col-span-4 border-r border-[var(--color-orbi-border)] flex flex-col min-h-0',
            mobileShowDetail ? 'hidden lg:flex' : 'flex'
          )}
        >
          <div className="p-3 border-b border-[var(--color-orbi-border)] shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket, customer, TXN ref…"
                className="w-full h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] pl-9 pr-3 text-xs text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
            </div>
          </div>

          <div className="divide-y divide-[var(--color-orbi-border)] overflow-y-auto overscroll-contain flex-1 min-h-0">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--color-orbi-text-muted)]">
                No tickets match your filters.
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = selected?.id === item.id;
                const sla = formatSlaBadge(item.slaDueAt, item.status);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileShowDetail(true);
                    }}
                    className={clsx(
                      'w-full text-left px-4 py-3.5 transition-colors flex flex-col gap-1.5',
                      isSelected
                        ? 'bg-[var(--color-orbi-accent-glow)]'
                        : 'hover:bg-[var(--color-orbi-surface-hover)]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[var(--color-orbi-text)] line-clamp-1">
                        {item.subject}
                      </span>
                      <span
                        className={clsx(
                          'text-[11px] font-medium tabular-nums shrink-0',
                          sla.overdue
                            ? 'text-[var(--color-orbi-danger)]'
                            : sla.urgent
                            ? 'text-[var(--color-orbi-warning)]'
                            : 'text-[var(--color-orbi-text-muted)]'
                        )}
                      >
                        {sla.label}
                      </span>
                    </div>

                    <div className="text-xs text-[var(--color-orbi-text-muted)] truncate">
                      {item.customerName} · {item.id}
                      {item.relatedTransactionRef ? ` · ${item.relatedTransactionRef}` : ''}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                      <div className="flex items-center gap-2">
                        <StatusText status={item.priority === 'URGENT' ? 'CRITICAL' : item.priority} />
                        <span className="text-[var(--color-orbi-text-muted)]">·</span>
                        <span className="text-[var(--color-orbi-text-secondary)]">
                          {item.status.replace('_', ' ')}
                        </span>
                      </div>
                      <span className="text-[var(--color-orbi-text-muted)] truncate max-w-[100px]">
                        {item.assignedTo.split(' ')[0]}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center Conversation Stream */}
        <div
          className={clsx(
            showInspector ? 'lg:col-span-5' : 'lg:col-span-8',
            'flex flex-col min-h-0 bg-[var(--color-orbi-surface)]',
            !mobileShowDetail ? 'hidden lg:flex' : 'flex'
          )}
        >
          {selected ? (
            <>
              {/* Conversation Header */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    className="lg:hidden p-1.5 -ml-1 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                    aria-label="Back to ticket list"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-semibold text-[var(--color-orbi-text)] truncate">
                        {selected.subject}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 truncate">
                      <span className="font-mono">{selected.id}</span>
                      <span>·</span>
                      <span>{selected.customerName}</span>
                      {slaInfo && (
                        <>
                          <span>·</span>
                          <span
                            className={clsx(
                              'font-medium tabular-nums',
                              slaInfo.overdue
                                ? 'text-[var(--color-orbi-danger)]'
                                : slaInfo.urgent
                                ? 'text-[var(--color-orbi-warning)]'
                                : ''
                            )}
                          >
                            {slaInfo.label}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {selected.status !== 'RESOLVED' ? (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selected, 'RESOLVED')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Resolve
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selected, 'OPEN')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reopen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpandedWorkspace((v) => !v)}
                    title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                    aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                    className={clsx(
                      'hidden sm:inline-flex p-2 rounded-lg transition-colors',
                      expandedWorkspace
                        ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                        : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                    )}
                  >
                    {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInspector((v) => !v)}
                    title="Ticket details"
                    className={clsx(
                      'p-2 rounded-lg transition-colors',
                      showInspector
                        ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                        : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                    )}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Day-Grouped Messages */}
              <div
                ref={streamRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5 bg-[var(--color-orbi-bg)]/45"
              >
                {groupedMessages.map((group) => (
                  <div key={group.day} className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="h-px flex-1 bg-[var(--color-orbi-border)]" />
                      <span className="text-[11px] font-medium text-[var(--color-orbi-text-muted)] whitespace-nowrap">
                        {group.day}
                      </span>
                      <div className="h-px flex-1 bg-[var(--color-orbi-border)]" />
                    </div>

                    {group.items.map((msg) => {
                      const isCustomer = msg.senderRole === 'CUSTOMER';
                      const isInternal = msg.senderRole === 'INTERNAL_NOTE';
                      return (
                        <div
                          key={msg.id}
                          className={clsx('flex items-end gap-2.5', isCustomer ? 'justify-start' : 'justify-end')}
                        >
                          {isCustomer && (
                            <div className="w-7 h-7 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[10px] font-semibold text-[var(--color-orbi-text-secondary)] shrink-0">
                              {getInitials(msg.sender)}
                            </div>
                          )}
                          <div
                            className={clsx(
                              'max-w-[85%] rounded-2xl px-4 py-2.5 border',
                              isCustomer
                                ? 'bg-[var(--color-orbi-surface)] border-[var(--color-orbi-border)] rounded-bl-md'
                                : isInternal
                                ? 'bg-amber-500/10 border-amber-500/35 rounded-br-md'
                                : 'bg-[var(--color-orbi-accent)] text-white border-transparent rounded-br-md'
                            )}
                          >
                            <div
                              className={clsx(
                                'flex items-center gap-1.5 text-[11px] mb-0.5',
                                isCustomer
                                  ? 'text-[var(--color-orbi-text-muted)]'
                                  : isInternal
                                  ? 'text-amber-700 dark:text-amber-300 font-medium'
                                  : 'text-white/85'
                              )}
                            >
                              {isInternal && <Lock className="w-3 h-3 shrink-0" />}
                              <span className="font-semibold">
                                {isInternal ? `${msg.sender} · Internal note` : msg.sender}
                              </span>
                            </div>
                            <p
                              className={clsx(
                                'text-sm leading-relaxed whitespace-pre-wrap break-words',
                                isCustomer
                                  ? 'text-[var(--color-orbi-text-secondary)]'
                                  : isInternal
                                  ? 'text-[var(--color-orbi-text)]'
                                  : 'text-white'
                              )}
                            >
                              {msg.body}
                            </p>
                            <div
                              className={clsx(
                                'mt-1 text-[10px] tabular-nums text-right',
                                isCustomer || isInternal ? 'text-[var(--color-orbi-text-muted)]' : 'text-white/75'
                              )}
                            >
                              {formatShortTime(msg.sentAt)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Unified Prompt-Style Ticket Composer with / Quick-Reply, Macros & Templates */}
              <form
                onSubmit={handleSend}
                className={clsx(
                  'relative px-3 sm:px-5 pt-2.5 pb-3.5 border-t border-[var(--color-orbi-border)] shrink-0 transition-colors',
                  replyMode === 'INTERNAL' ? 'bg-amber-500/[0.05]' : 'bg-[var(--color-orbi-surface)]'
                )}
              >
                <AnimatePresence>
                  {showSlashPopover && promptItems.length > 0 && (
                    <motion.div
                      key="support-prompt-popover"
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.985 }}
                      transition={{ duration: 0.14, ease: ORBI_EASE }}
                      className="absolute left-3 right-3 sm:left-5 sm:right-5 bottom-[calc(100%-2px)] mb-2 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden z-20"
                    >
                      <div className="px-3.5 py-2 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-orbi-text)]">
                          <Zap className={clsx('w-3 h-3', replyMode === 'INTERNAL' ? 'text-amber-500' : 'text-[var(--color-orbi-accent)]')} />
                          {replyMode === 'INTERNAL' ? 'Internal note macros' : 'Quick replies & templates'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPromptPickerOpen(false)}
                          className="hover:text-[var(--color-orbi-text)]"
                        >
                          Esc to close
                        </button>
                      </div>
                      <div className="max-h-56 overflow-y-auto overscroll-contain divide-y divide-[var(--color-orbi-border)]">
                        {promptItems.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setPickerIndex(idx)}
                            onClick={() => insertPromptSnippet(item.body)}
                            className={clsx(
                              'w-full text-left px-3.5 py-2.5 transition-colors flex items-start justify-between gap-3',
                              idx === pickerIndex
                                ? replyMode === 'INTERNAL'
                                  ? 'bg-amber-500/12'
                                  : 'bg-[var(--color-orbi-accent-glow)]'
                                : 'hover:bg-[var(--color-orbi-surface-hover)]'
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-[var(--color-orbi-text)] truncate">
                                {item.label}
                              </div>
                              {item.body !== item.label && (
                                <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                                  {item.body}
                                </div>
                              )}
                            </div>
                            <span className="text-[10px] font-medium text-[var(--color-orbi-text-muted)] shrink-0">
                              {item.group}
                            </span>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  className={clsx(
                    'rounded-2xl border bg-[var(--color-orbi-bg)]/80 focus-within:bg-[var(--color-orbi-surface)] focus-within:ring-2 transition-all overflow-hidden',
                    replyMode === 'INTERNAL'
                      ? 'border-amber-500/40 focus-within:border-amber-500 focus-within:ring-amber-500/15'
                      : 'border-[var(--color-orbi-border-strong)] focus-within:border-[var(--color-orbi-accent)] focus-within:ring-[var(--color-orbi-accent)]/15'
                  )}
                >
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={draftReply}
                    onChange={(e) => setDraftReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (showSlashPopover && promptItems.length > 0) {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setPickerIndex((i) => (i + 1) % promptItems.length);
                          return;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setPickerIndex((i) => (i - 1 + promptItems.length) % promptItems.length);
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setPromptPickerOpen(false);
                          if (draftReply.startsWith('/')) setDraftReply('');
                          return;
                        }
                        if (e.key === 'Enter' && !e.shiftKey && (draftReply.startsWith('/') || promptPickerOpen)) {
                          e.preventDefault();
                          insertPromptSnippet(promptItems[pickerIndex]?.body || promptItems[0].body);
                          return;
                        }
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      replyMode === 'INTERNAL'
                        ? 'Write a private note or type / for macros…'
                        : `Reply to ${selected.customerName} or type / for quick replies…`
                    }
                    className="w-full min-h-[44px] max-h-[168px] resize-none bg-transparent px-4 pt-3 pb-1.5 text-sm leading-relaxed text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
                  />

                  <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1 flex-wrap">
                      <div className="inline-flex rounded-lg border border-[var(--color-orbi-border)] p-0.5 bg-[var(--color-orbi-surface-elevated)] mr-1">
                        <button
                          type="button"
                          onClick={() => setReplyMode('CUSTOMER')}
                          className={clsx(
                            'px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap',
                            replyMode === 'CUSTOMER'
                              ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] shadow-xs'
                              : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                          )}
                        >
                          Customer
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyMode('INTERNAL')}
                          className={clsx(
                            'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap',
                            replyMode === 'INTERNAL'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                              : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
                          )}
                        >
                          <Lock className="w-3 h-3" />
                          Note
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPromptPickerOpen((v) => !v)}
                        className={clsx(
                          'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap',
                          showSlashPopover
                            ? replyMode === 'INTERNAL'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                            : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                        )}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        Snippets
                      </button>

                      {selected.relatedTransactionRef && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftReply((prev) =>
                              prev.trim()
                                ? `${prev.trim()} (${selected.relatedTransactionRef})`
                                : `Regarding ${selected.relatedTransactionRef}: `
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span className="font-mono">{selected.relatedTransactionRef}</span>
                        </button>
                      )}

                      <span className="hidden xl:inline text-[11px] text-[var(--color-orbi-text-muted)] ml-1.5">
                        Enter to send · Shift+Enter newline
                      </span>
                    </div>

                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.96 }}
                      disabled={!draftReply.trim()}
                      className={clsx(
                        'h-8 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-medium shrink-0 transition-colors',
                        !draftReply.trim()
                          ? 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                          : replyMode === 'INTERNAL'
                          ? 'bg-amber-600 hover:bg-amber-700 text-white'
                          : 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                      )}
                    >
                      <Send className="w-3.5 h-3.5" />
                      {replyMode === 'INTERNAL' ? 'Save note' : 'Send'}
                    </motion.button>
                  </div>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-sm text-[var(--color-orbi-text-muted)] p-8">
              <Headphones className="w-6 h-6 mb-2 opacity-50" />
              Select a ticket from the queue to reply.
            </div>
          )}
        </div>

        {/* Right Details Inspector */}
        {showInspector && selected && (
          <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4 min-h-0 overflow-y-auto overscroll-contain space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">Ticket details</h3>
              <button
                type="button"
                onClick={() => setShowInspector(false)}
                className="p-1 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3 pb-4 border-b border-[var(--color-orbi-border)]">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Status</label>
                <select
                  value={selected.status}
                  onChange={(e) => handleStatusChange(selected, e.target.value as SupportCase['status'])}
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 text-xs font-medium text-[var(--color-orbi-text)]"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Priority</label>
                <select
                  value={selected.priority}
                  onChange={(e) => {
                    bankingActions.updateSupportCasePriority(
                      selected.id,
                      e.target.value as SupportCase['priority'],
                      actor,
                      role
                    );
                    toast('Priority updated', 'success', `${selected.id} → ${e.target.value}`);
                  }}
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 text-xs font-medium text-[var(--color-orbi-text)]"
                >
                  {PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Assignee</label>
                <select
                  value={selected.assignedTo}
                  onChange={(e) => {
                    bankingActions.assignSupportCase(selected.id, e.target.value, actor, role);
                    toast('Assignee updated', 'success', `${selected.id} → ${e.target.value}`);
                  }}
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 text-xs font-medium text-[var(--color-orbi-text)]"
                >
                  {!staffNames.includes(selected.assignedTo) && (
                    <option value={selected.assignedTo}>{selected.assignedTo}</option>
                  )}
                  {staffNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Channel</div>
                  <div className="font-medium text-[var(--color-orbi-text)] mt-0.5">
                    {selected.channel.replace('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--color-orbi-text-muted)]">Updated</div>
                  <div className="font-medium text-[var(--color-orbi-text)] mt-0.5 tabular-nums">
                    {formatRelativeTime(selected.updatedAt)}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 pb-4 border-b border-[var(--color-orbi-border)]">
              <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Customer</div>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {getInitials(selected.customerName)}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-orbi-text)] truncate">{selected.customerName}</div>
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">{selected.customerEmail}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('users', { userId: selected.customerId })}
                className="w-full inline-flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <UserRoundSearch className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                  Customer profile
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
              </button>
              {selected.relatedTransactionRef && (
                <button
                  type="button"
                  onClick={() => navigateTo('transactions', { search: selected.relatedTransactionRef! })}
                  className="w-full inline-flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium transition-colors"
                >
                  <span className="font-mono text-[var(--color-orbi-accent)]">{selected.relatedTransactionRef}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]" />
                </button>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleOpenInternalThread(selected)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                {linkedThread ? 'Open linked thread' : 'Discuss in Messaging'}
              </button>
              {selected.status !== 'ESCALATED' && selected.status !== 'RESOLVED' && (
                <button
                  type="button"
                  onClick={() => handleStatusChange(selected, 'ESCALATED')}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-danger)]/35 hover:bg-[var(--color-orbi-danger)]/10 text-xs font-medium text-[var(--color-orbi-danger)] transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Escalate ticket
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

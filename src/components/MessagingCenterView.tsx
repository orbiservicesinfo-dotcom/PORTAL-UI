import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCheck,
  Edit3,
  Flag,
  Headphones,
  Info,
  Link2,
  Mail,
  MailOpen,
  Maximize2,
  MessageSquare,
  Minimize2,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import type { NotificationTemplate, OperatorThread, ViewState } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { ORBI_EASE } from './ui/Motion';
import { useActionModal } from './ui/ActionModal';
import { getInitials } from './ui/profileThemes';
import {
  CHANNEL_LABEL,
  formatShortTime,
  formatSlaBadge,
  groupMessagesByDay,
  resolveReferenceRoute,
} from '../lib/commsHelpers';
import {
  PageHeader,
  SegmentedTabs,
  StatusText,
  formatRelativeTime,
} from './ui/Primitives';
import { LoginAnnouncementsTab } from './LoginAnnouncementsTab';
import { useLoginAnnouncements } from '../lib/loginAnnouncements';

interface MessagingCenterViewProps {
  initialThreadId?: string;
  initialTab?: string;
  onNavigate?: (view: ViewState, params?: Record<string, string>) => void;
}

type InboxFilter = 'ALL' | 'UNREAD' | 'URGENT' | OperatorThread['channelType'];

const QUICK_REPLIES = [
  'Acknowledged — reviewing now.',
  'Second review completed, cleared to proceed.',
  'Escalated to Compliance for confirmation.',
  'Waiting for supporting receipt before release.',
];

export function MessagingCenterView({
  initialThreadId,
  initialTab,
  onNavigate,
}: MessagingCenterViewProps) {
  const store = useBankingStore();
  const { session, hasPermission } = useAuth();
  const { openForm, confirm, toast } = useActionModal();
  const loginAnnouncements = useLoginAnnouncements();

  const canWriteAnnouncements = hasPermission('portal.announcements.write');
  const canReadAnnouncements = hasPermission('portal.announcements.read') || canWriteAnnouncements;

  const [tab, setTab] = useState<'INBOX' | 'TICKETS' | 'TEMPLATES' | 'ANNOUNCEMENTS'>(() =>
    initialTab === 'ANNOUNCEMENTS' && canReadAnnouncements
      ? 'ANNOUNCEMENTS'
      : initialTab === 'TEMPLATES'
      ? 'TEMPLATES'
      : initialTab === 'TICKETS'
      ? 'TICKETS'
      : 'INBOX'
  );
  const [announcementCreateSignal, setAnnouncementCreateSignal] = useState(0);
  const [activeId, setActiveId] = useState<string>(initialThreadId || store.operatorThreads[0]?.id || '');
  const [mobileShowChat, setMobileShowChat] = useState(Boolean(initialThreadId));
  const [showContext, setShowContext] = useState(false);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [promptPickerOpen, setPromptPickerOpen] = useState(false);
  const [pickerIndex, setPickerIndex] = useState(0);

  const [search, setSearch] = useState('');
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('ALL');
  const [composer, setComposer] = useState('');
  const [newParticipant, setNewParticipant] = useState('');

  // Template filters
  const [tplSearch, setTplSearch] = useState('');
  const [tplChannel, setTplChannel] = useState<'ALL' | NotificationTemplate['channel']>('ALL');

  const streamRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';

  useEffect(() => {
    if (initialTab === 'ANNOUNCEMENTS' && canReadAnnouncements) {
      setTab('ANNOUNCEMENTS');
    } else if (initialTab === 'TEMPLATES' || initialTab === 'TICKETS' || initialTab === 'INBOX') {
      setTab(initialTab);
    }
  }, [initialTab, canReadAnnouncements]);

  useEffect(() => {
    if (tab === 'ANNOUNCEMENTS' && !canReadAnnouncements) {
      setTab('INBOX');
    }
  }, [tab, canReadAnnouncements]);

  useEffect(() => {
    if (initialThreadId && store.operatorThreads.some((t) => t.id === initialThreadId)) {
      setActiveId(initialThreadId);
      setMobileShowChat(true);
      setTab('INBOX');
      bankingActions.markThreadRead(initialThreadId);
    }
  }, [initialThreadId, store.operatorThreads.length]);

  const sortedThreads = useMemo(
    () =>
      [...store.operatorThreads].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      ),
    [store.operatorThreads]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedThreads.filter((t) => {
      if (inboxFilter === 'UNREAD' && t.unreadCount === 0) return false;
      if (inboxFilter === 'URGENT' && t.priority !== 'URGENT') return false;
      if (
        inboxFilter !== 'ALL' &&
        inboxFilter !== 'UNREAD' &&
        inboxFilter !== 'URGENT' &&
        t.channelType !== inboxFilter
      ) {
        return false;
      }
      if (!q) return true;
      const lastBody = t.messages[t.messages.length - 1]?.body || '';
      return (
        t.title.toLowerCase().includes(q) ||
        (t.relatedRef || '').toLowerCase().includes(q) ||
        t.participants.some((p) => p.toLowerCase().includes(q)) ||
        lastBody.toLowerCase().includes(q)
      );
    });
  }, [sortedThreads, inboxFilter, search]);

  const activeThread = useMemo(
    () => store.operatorThreads.find((t) => t.id === activeId) || filteredThreads[0] || null,
    [store.operatorThreads, activeId, filteredThreads]
  );

  // Scroll only the message stream container (never hijack outer page scroll)
  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [activeThread?.id, activeThread?.messages.length]);

  // Auto-grow the prompt textarea cleanly up to 168px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(168, Math.max(44, el.scrollHeight))}px`;
  }, [composer, activeThread?.id, expandedWorkspace]);

  // Escape exits full-screen focus mode cleanly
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

  const unreadTotal = store.operatorThreads.reduce((s, t) => s + t.unreadCount, 0);
  const openTickets = useMemo(
    () =>
      [...store.supportCases]
        .filter((s) => s.status !== 'RESOLVED')
        .sort((a, b) => {
          const score = (p: string) => (p === 'URGENT' ? 0 : p === 'HIGH' ? 1 : p === 'MEDIUM' ? 2 : 3);
          return score(a.priority) - score(b.priority) || new Date(a.slaDueAt).getTime() - new Date(b.slaDueAt).getTime();
        }),
    [store.supportCases]
  );

  const groupedMessages = useMemo(
    () => (activeThread ? groupMessagesByDay(activeThread.messages) : []),
    [activeThread]
  );

  const linkedRoute = useMemo(
    () => resolveReferenceRoute(activeThread?.relatedRef),
    [activeThread?.relatedRef]
  );

  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return store.notificationTemplates.filter((t) => {
      if (tplChannel !== 'ALL' && t.channel !== tplChannel) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.triggerEvent.toLowerCase().includes(q) ||
        t.bodyPreview.toLowerCase().includes(q)
      );
    });
  }, [store.notificationTemplates, tplChannel, tplSearch]);

  const promptItems = useMemo(() => {
    const query = composer.startsWith('/') ? composer.slice(1).trim().toLowerCase() : '';
    const snippets = QUICK_REPLIES.map((body, idx) => ({
      id: `quick-${idx}`,
      label: body,
      group: 'Quick Reply',
      body,
    }));
    const templates = store.notificationTemplates
      .filter((t) => t.status === 'ACTIVE')
      .slice(0, 6)
      .map((t) => ({
        id: `tpl-${t.id}`,
        label: t.name,
        group: 'Template',
        body: t.bodyPreview,
      }));
    const all = [...snippets, ...templates];
    if (!query) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query) ||
        item.group.toLowerCase().includes(query)
    );
  }, [composer, store.notificationTemplates]);

  const showSlashPopover = promptPickerOpen || composer.startsWith('/');

  useEffect(() => {
    setPickerIndex(0);
  }, [composer, promptPickerOpen]);

  const insertPromptSnippet = (body: string) => {
    setComposer((prev) => {
      if (prev.startsWith('/')) return body;
      return prev.trim() ? `${prev.trim()} ${body}` : body;
    });
    setPromptPickerOpen(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleSelect = (id: string) => {
    setActiveId(id);
    setMobileShowChat(true);
    setPromptPickerOpen(false);
    bankingActions.markThreadRead(id);
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeThread || !composer.trim()) return;
    bankingActions.sendThreadMessage(activeThread.id, composer.trim(), actor, role);
    setComposer('');
    setPromptPickerOpen(false);
  };

  const handleJumpRef = (rawRef?: string) => {
    const resolved = resolveReferenceRoute(rawRef);
    if (!resolved) return;
    if (onNavigate) {
      onNavigate(resolved.view, resolved.params);
    } else {
      window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: resolved.view, params: resolved.params } }));
    }
  };

  const handleNewThread = async () => {
    const res = await openForm({
      title: 'Start new thread',
      confirmLabel: 'Create thread',
      fields: [
        { name: 'title', label: 'Subject', type: 'text', placeholder: 'FX Liquidity Review · EUR/USD', required: true },
        {
          name: 'channelType',
          label: 'Channel',
          type: 'select',
          options: [
            { label: 'Operations', value: 'INTERNAL_OPS' },
            { label: 'Compliance', value: 'COMPLIANCE' },
            { label: 'Support Bridge', value: 'CUSTOMER_BRIDGE' },
            { label: 'Announcement', value: 'ANNOUNCEMENT' },
          ],
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: [
            { label: 'Normal', value: 'NORMAL' },
            { label: 'Urgent', value: 'URGENT' },
          ],
        },
        { name: 'relatedRef', label: 'Related reference (optional)', type: 'text', placeholder: 'TXN-90241, SUP-881, APR-9041' },
        { name: 'body', label: 'Message', type: 'textarea', required: true },
      ],
    });
    if (!res) return;
    const created = bankingActions.createOperatorThread(
      {
        title: res.title.trim(),
        channelType: (res.channelType || 'INTERNAL_OPS') as OperatorThread['channelType'],
        priority: (res.priority || 'NORMAL') as OperatorThread['priority'],
        relatedRef: res.relatedRef?.trim() || undefined,
        firstMessage: res.body.trim(),
      },
      actor,
      role
    );
    setTab('INBOX');
    setActiveId(created.id);
    setMobileShowChat(true);
    toast('Thread created', 'success', created.title);
  };

  const handleDeleteThread = async (thread: OperatorThread) => {
    const { confirmed } = await confirm({
      title: 'Remove conversation?',
      description: `"${thread.title}" will be removed from your active inbox.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!confirmed) return;
    bankingActions.deleteOperatorThread(thread.id);
    setMobileShowChat(false);
    setShowContext(false);
    toast('Thread removed', 'info', thread.id);
  };

  const handleAddParticipant = () => {
    if (!activeThread || !newParticipant) return;
    bankingActions.addThreadParticipant(activeThread.id, newParticipant);
    toast('Participant added', 'success', newParticipant);
    setNewParticipant('');
  };

  const handleCreateTemplate = async () => {
    const res = await openForm({
      title: 'New notification template',
      confirmLabel: 'Save draft',
      fields: [
        { name: 'name', label: 'Template name', type: 'text', placeholder: 'Dispute Resolution Notice', required: true },
        {
          name: 'channel',
          label: 'Channel',
          type: 'select',
          options: [
            { label: 'Email', value: 'EMAIL' },
            { label: 'In-App', value: 'IN_APP' },
            { label: 'SMS', value: 'SMS' },
            { label: 'Push', value: 'PUSH' },
          ],
        },
        { name: 'triggerEvent', label: 'Trigger event', type: 'text', placeholder: 'support.case.resolved', required: true },
        { name: 'subject', label: 'Subject / title', type: 'text', placeholder: 'Your ticket {{case_id}} is resolved', required: true },
        { name: 'bodyPreview', label: 'Message body', type: 'textarea', placeholder: 'Use {{variables}} for dynamic fields.', required: true },
      ],
    });
    if (!res) return;
    bankingActions.createNotificationTemplate(
      {
        name: res.name,
        channel: (res.channel || 'EMAIL') as NotificationTemplate['channel'],
        triggerEvent: res.triggerEvent,
        subject: res.subject,
        bodyPreview: res.bodyPreview,
      },
      actor,
      role
    );
    toast('Template saved as draft', 'success', res.name);
  };

  const handleEditTemplate = async (tpl: NotificationTemplate) => {
    const res = await openForm({
      title: `Edit ${tpl.name}`,
      confirmLabel: 'Save changes',
      fields: [
        { name: 'name', label: 'Template name', type: 'text', defaultValue: tpl.name, required: true },
        {
          name: 'channel',
          label: 'Channel',
          type: 'select',
          defaultValue: tpl.channel,
          options: [
            { label: 'Email', value: 'EMAIL' },
            { label: 'In-App', value: 'IN_APP' },
            { label: 'SMS', value: 'SMS' },
            { label: 'Push', value: 'PUSH' },
          ],
        },
        { name: 'triggerEvent', label: 'Trigger event', type: 'text', defaultValue: tpl.triggerEvent, required: true },
        { name: 'subject', label: 'Subject / title', type: 'text', defaultValue: tpl.subject, required: true },
        { name: 'bodyPreview', label: 'Message body', type: 'textarea', defaultValue: tpl.bodyPreview, required: true },
      ],
    });
    if (!res) return;
    bankingActions.updateNotificationTemplate(
      tpl.id,
      {
        name: res.name,
        channel: (res.channel || tpl.channel) as NotificationTemplate['channel'],
        triggerEvent: res.triggerEvent,
        subject: res.subject,
        bodyPreview: res.bodyPreview,
      },
      actor,
      role
    );
    toast('Template updated', 'success', res.name);
  };

  const handleCreateTicketFromThread = async (thread: OperatorThread) => {
    const firstCustomer = store.managedUsers[0];
    const res = await openForm({
      title: 'Open ticket from thread',
      confirmLabel: 'Create ticket',
      fields: [
        { name: 'subject', label: 'Ticket subject', type: 'text', defaultValue: thread.title, required: true },
        {
          name: 'customerId',
          label: 'Customer',
          type: 'select',
          options: store.managedUsers.slice(0, 20).map((u) => ({
            label: `${u.name} (${u.email})`,
            value: u.id,
          })),
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          defaultValue: thread.priority === 'URGENT' ? 'URGENT' : 'HIGH',
          options: [
            { label: 'Low', value: 'LOW' },
            { label: 'Medium', value: 'MEDIUM' },
            { label: 'High', value: 'HIGH' },
            { label: 'Urgent', value: 'URGENT' },
          ],
        },
        { name: 'relatedTransactionRef', label: 'Transaction ref (optional)', type: 'text', defaultValue: thread.relatedRef || '' },
        {
          name: 'initialMessage',
          label: 'Opening message',
          type: 'textarea',
          defaultValue: thread.messages[thread.messages.length - 1]?.body || '',
          required: true,
        },
      ],
    });
    if (!res) return;
    const customer = store.managedUsers.find((u) => u.id === res.customerId) || firstCustomer;
    if (!customer) return;
    const created = bankingActions.createSupportCase(
      {
        customerId: customer.id,
        customerName: customer.name,
        customerEmail: customer.email,
        subject: res.subject,
        category: 'PAYMENT',
        priority: (res.priority || 'HIGH') as any,
        channel: 'IN_APP',
        relatedTransactionRef: res.relatedTransactionRef || undefined,
        initialMessage: res.initialMessage,
      },
      actor,
      role
    );
    toast('Ticket created', 'success', `${created.id} opened`);
    onNavigate?.('support', { caseId: created.id });
  };

  const availableStaff = useMemo(() => {
    const existing = new Set(activeThread?.participants || []);
    return store.staffMembers.filter((m) => !existing.has(m.name));
  }, [store.staffMembers, activeThread?.participants]);

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Messaging"
        subtitle="Team conversations, live support queue handoffs, and outbound notification templates."
        actions={
          <div className="flex items-center gap-2">
            {tab === 'INBOX' && unreadTotal > 0 && (
              <button
                type="button"
                onClick={() => {
                  bankingActions.markAllThreadsRead();
                  toast('All caught up', 'success', 'Marked all threads as read');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text-secondary)] whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
            {tab === 'ANNOUNCEMENTS' ? (
              canWriteAnnouncements ? (
                <button
                  type="button"
                  onClick={() => setAnnouncementCreateSignal((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New announcement
                </button>
              ) : null
            ) : tab === 'TEMPLATES' ? (
              <button
                type="button"
                onClick={handleCreateTemplate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New template
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNewThread}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New thread
              </button>
            )}
          </div>
        }
      />

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'INBOX', label: 'Inbox', count: unreadTotal || store.operatorThreads.length },
          { value: 'TICKETS', label: 'Open Tickets', count: openTickets.length },
          { value: 'TEMPLATES', label: 'Templates', count: store.notificationTemplates.length },
          ...(canReadAnnouncements
            ? [
                {
                  value: 'ANNOUNCEMENTS' as const,
                  label: 'Login Announcements',
                  count: loginAnnouncements.filter((a) => a.status === 'ACTIVE').length,
                },
              ]
            : []),
        ]}
      />

      {/* ======================== INBOX TAB ======================== */}
      {tab === 'INBOX' && (
        <div
          className={clsx(
            'rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-all',
            expandedWorkspace
              ? 'fixed inset-3 sm:inset-5 z-40 h-auto shadow-2xl'
              : 'min-h-[640px] lg:h-[calc(100dvh-195px)] lg:min-h-[620px]'
          )}
        >
          {/* Thread List Rail */}
          <div
            className={clsx(
              'lg:col-span-4 border-r border-[var(--color-orbi-border)] flex flex-col min-h-0',
              mobileShowChat ? 'hidden lg:flex' : 'flex'
            )}
          >
            <div className="p-3 border-b border-[var(--color-orbi-border)] space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search messages, people, or refs…"
                  className="w-full h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] pl-9 pr-3 text-xs text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'UNREAD', label: `Unread${unreadTotal ? ` (${unreadTotal})` : ''}` },
                    { id: 'URGENT', label: 'Urgent' },
                    { id: 'INTERNAL_OPS', label: 'Ops' },
                    { id: 'COMPLIANCE', label: 'Compliance' },
                    { id: 'CUSTOMER_BRIDGE', label: 'Bridge' },
                  ] as { id: InboxFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setInboxFilter(f.id)}
                    className={clsx(
                      'px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors',
                      inboxFilter === f.id
                        ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                        : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[var(--color-orbi-border)] overflow-y-auto overscroll-contain flex-1 min-h-0">
              {filteredThreads.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--color-orbi-text-muted)]">
                  No matching conversations.
                </div>
              ) : (
                filteredThreads.map((thread) => {
                  const isSelected = activeThread?.id === thread.id;
                  const lastMsg = thread.messages[thread.messages.length - 1];
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => handleSelect(thread.id)}
                      className={clsx(
                        'w-full text-left px-4 py-3.5 transition-colors relative flex items-start gap-3',
                        isSelected
                          ? 'bg-[var(--color-orbi-accent-glow)]'
                          : 'hover:bg-[var(--color-orbi-surface-hover)]'
                      )}
                    >
                      <div
                        className={clsx(
                          'w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 mt-0.5',
                          thread.priority === 'URGENT'
                            ? 'bg-[var(--color-orbi-danger)]/12 text-[var(--color-orbi-danger)]'
                            : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-secondary)] border border-[var(--color-orbi-border)]'
                        )}
                      >
                        {getInitials(lastMsg?.sender || thread.title)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={clsx(
                              'text-[13px] truncate',
                              thread.unreadCount > 0 || isSelected
                                ? 'font-semibold text-[var(--color-orbi-text)]'
                                : 'font-medium text-[var(--color-orbi-text)]'
                            )}
                          >
                            {thread.title}
                          </span>
                          <span className="text-[11px] text-[var(--color-orbi-text-muted)] tabular-nums shrink-0">
                            {formatRelativeTime(thread.updatedAt)}
                          </span>
                        </div>

                        <div className="mt-0.5 text-xs text-[var(--color-orbi-text-muted)] truncate">
                          {lastMsg ? (
                            <>
                              <span className="text-[var(--color-orbi-text-secondary)]">{lastMsg.isSelf ? 'You' : lastMsg.sender.split(' ')[0]}: </span>
                              {lastMsg.body}
                            </>
                          ) : (
                            'No messages yet'
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
                          <span className="truncate">
                            {CHANNEL_LABEL[thread.channelType] || thread.channelType}
                            {thread.priority === 'URGENT' ? ' · Urgent' : ''}
                            {thread.relatedRef ? ` · ${thread.relatedRef}` : ''}
                          </span>
                          {thread.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--color-orbi-accent)] text-white text-[10px] tabular-nums font-semibold flex items-center justify-center shrink-0">
                              {thread.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Conversation Pane */}
          <div
            className={clsx(
              showContext ? 'lg:col-span-5' : 'lg:col-span-8',
              'flex flex-col min-h-0 bg-[var(--color-orbi-surface)]',
              !mobileShowChat ? 'hidden lg:flex' : 'flex'
            )}
          >
            {activeThread ? (
              <>
                {/* Thread Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setMobileShowChat(false)}
                      className="lg:hidden p-1.5 -ml-1 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                      aria-label="Back to threads"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-semibold text-[var(--color-orbi-text)] truncate">
                        {activeThread.title}
                      </h2>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                        <span>{CHANNEL_LABEL[activeThread.channelType] || activeThread.channelType}</span>
                        <span>·</span>
                        <span>{activeThread.participants.length} people</span>
                        {activeThread.priority === 'URGENT' && (
                          <>
                            <span>·</span>
                            <span className="font-medium text-[var(--color-orbi-danger)]">Urgent</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {linkedRoute && (
                      <button
                        type="button"
                        onClick={() => handleJumpRef(activeThread.relatedRef)}
                        className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/70 hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-accent)] whitespace-nowrap"
                        title={linkedRoute.label}
                      >
                        <span className="font-mono text-[11px]">{activeThread.relatedRef}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const next = activeThread.priority === 'URGENT' ? 'NORMAL' : 'URGENT';
                        bankingActions.updateThreadPriority(activeThread.id, next);
                        toast(next === 'URGENT' ? 'Marked urgent' : 'Set to normal', 'info', activeThread.title);
                      }}
                      title={activeThread.priority === 'URGENT' ? 'Clear urgent flag' : 'Mark urgent'}
                      className={clsx(
                        'p-2 rounded-lg transition-colors',
                        activeThread.priority === 'URGENT'
                          ? 'text-[var(--color-orbi-danger)] bg-[var(--color-orbi-danger)]/10'
                          : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                      )}
                    >
                      <Flag className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        bankingActions.markThreadUnread(activeThread.id);
                        toast('Marked unread', 'info', activeThread.title);
                      }}
                      title="Mark as unread"
                      className="p-2 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors"
                    >
                      {activeThread.unreadCount > 0 ? <MailOpen className="w-4 h-4" /> : <Mail className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedWorkspace((v) => !v)}
                      title={expandedWorkspace ? 'Exit full workspace (Esc)' : 'Expand workspace'}
                      aria-label={expandedWorkspace ? 'Exit full workspace' : 'Expand workspace'}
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
                      onClick={() => setShowContext((v) => !v)}
                      title="Conversation details"
                      className={clsx(
                        'p-2 rounded-lg transition-colors',
                        showContext
                          ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                          : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                      )}
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Day-Grouped Messages Stream */}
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

                      {group.items.map((msg) => (
                        <div
                          key={msg.id}
                          className={clsx(
                            'flex items-end gap-2.5',
                            msg.isSelf ? 'justify-end' : 'justify-start'
                          )}
                        >
                          {!msg.isSelf && (
                            <div className="w-7 h-7 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[10px] font-semibold text-[var(--color-orbi-text-secondary)] shrink-0">
                              {getInitials(msg.sender)}
                            </div>
                          )}
                          <div
                            className={clsx(
                              'max-w-[80%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 border',
                              msg.isSelf
                                ? 'bg-[var(--color-orbi-accent)] text-white border-transparent rounded-br-md'
                                : 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] border-[var(--color-orbi-border)] rounded-bl-md'
                            )}
                          >
                            {!msg.isSelf && (
                              <div className="text-[11px] font-semibold text-[var(--color-orbi-text)] mb-0.5">
                                {msg.sender}{' '}
                                <span className="font-normal text-[var(--color-orbi-text-muted)]">· {msg.senderRole}</span>
                              </div>
                            )}
                            <p
                              className={clsx(
                                'text-sm leading-relaxed whitespace-pre-wrap break-words',
                                msg.isSelf ? 'text-white' : 'text-[var(--color-orbi-text-secondary)]'
                              )}
                            >
                              {msg.body}
                            </p>
                            <div
                              className={clsx(
                                'mt-1 text-[10px] tabular-nums text-right',
                                msg.isSelf ? 'text-white/75' : 'text-[var(--color-orbi-text-muted)]'
                              )}
                            >
                              {formatShortTime(msg.sentAt)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                {/* Unified Prompt-Style Message Composer with / Quick-Reply & Template Picker */}
                <form
                  onSubmit={handleSend}
                  className="relative px-3 sm:px-5 pt-2.5 pb-3.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shrink-0"
                >
                  <AnimatePresence>
                    {showSlashPopover && promptItems.length > 0 && (
                      <motion.div
                        key="prompt-popover"
                        initial={{ opacity: 0, y: 6, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.985 }}
                        transition={{ duration: 0.14, ease: ORBI_EASE }}
                        className="absolute left-3 right-3 sm:left-5 sm:right-5 bottom-[calc(100%-2px)] mb-2 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden z-20"
                      >
                        <div className="px-3.5 py-2 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)]">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-orbi-text)]">
                            <Zap className="w-3 h-3 text-[var(--color-orbi-accent)]" />
                            Quick replies &amp; templates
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
                                  ? 'bg-[var(--color-orbi-accent-glow)]'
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

                  <div className="rounded-2xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)]/80 focus-within:bg-[var(--color-orbi-surface)] focus-within:border-[var(--color-orbi-accent)] focus-within:ring-2 focus-within:ring-[var(--color-orbi-accent)]/15 transition-all overflow-hidden">
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={composer}
                      onChange={(e) => setComposer(e.target.value)}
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
                            if (composer.startsWith('/')) setComposer('');
                            return;
                          }
                          if (e.key === 'Enter' && !e.shiftKey && (composer.startsWith('/') || promptPickerOpen)) {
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
                      placeholder="Write a message or type / for quick replies…"
                      className="w-full min-h-[44px] max-h-[168px] resize-none bg-transparent px-4 pt-3 pb-1.5 text-sm leading-relaxed text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none"
                    />
                    <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setPromptPickerOpen((v) => !v)}
                          className={clsx(
                            'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap',
                            showSlashPopover
                              ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                              : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]'
                          )}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Snippets
                        </button>
                        {activeThread.relatedRef && (
                          <button
                            type="button"
                            onClick={() =>
                              setComposer((prev) =>
                                prev.trim()
                                  ? `${prev.trim()} (${activeThread.relatedRef})`
                                  : `Regarding ${activeThread.relatedRef}: `
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span className="font-mono">{activeThread.relatedRef}</span>
                          </button>
                        )}
                        <span className="hidden xl:inline text-[11px] text-[var(--color-orbi-text-muted)] ml-1.5">
                          Enter to send · Shift+Enter newline
                        </span>
                      </div>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.96 }}
                        disabled={!composer.trim()}
                        className={clsx(
                          'h-8 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-medium shrink-0 transition-colors',
                          composer.trim()
                            ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                            : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                        )}
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </motion.button>
                    </div>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-sm text-[var(--color-orbi-text-muted)] p-8">
                <MessageSquare className="w-6 h-6 mb-2 opacity-50" />
                Select a conversation or start a new thread.
              </div>
            )}
          </div>

          {/* Right Context Drawer */}
          {showContext && activeThread && (
            <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4 overflow-y-auto space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--color-orbi-text)]">Details</h3>
                <button
                  type="button"
                  onClick={() => setShowContext(false)}
                  className="p-1 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {linkedRoute && (
                <div className="pb-4 border-b border-[var(--color-orbi-border)] space-y-2">
                  <div className="text-[11px] font-medium text-[var(--color-orbi-text-muted)]">Linked record</div>
                  <button
                    type="button"
                    onClick={() => handleJumpRef(activeThread.relatedRef)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors"
                  >
                    <span className="font-mono text-[var(--color-orbi-accent)]">{activeThread.relatedRef}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-orbi-text-muted)]">
                      {linkedRoute.label}
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </button>
                </div>
              )}

              <div className="pb-4 border-b border-[var(--color-orbi-border)] space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--color-orbi-text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Participants ({activeThread.participants.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {activeThread.participants.map((person) => (
                    <div key={person} className="flex items-center gap-2.5 text-xs">
                      <div className="w-7 h-7 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[10px] font-semibold text-[var(--color-orbi-text-secondary)] shrink-0">
                        {getInitials(person)}
                      </div>
                      <span className="text-[var(--color-orbi-text)] truncate">{person}</span>
                    </div>
                  ))}
                </div>

                {availableStaff.length > 0 && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      value={newParticipant}
                      onChange={(e) => setNewParticipant(e.target.value)}
                      className="flex-1 h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2 text-xs text-[var(--color-orbi-text)]"
                    >
                      <option value="">Add teammate…</option>
                      {availableStaff.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!newParticipant}
                      onClick={handleAddParticipant}
                      className="h-8 px-2 rounded-lg bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text)] disabled:opacity-40"
                      aria-label="Add participant"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleCreateTicketFromThread(activeThread)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Create support ticket
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteThread(activeThread)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-danger)]/30 hover:bg-[var(--color-orbi-danger)]/10 text-xs font-medium text-[var(--color-orbi-danger)] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove thread
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* ======================== OPEN TICKETS BRIDGE ======================== */}
      {tab === 'TICKETS' && (
        <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-3">
            <div className="text-xs font-medium text-[var(--color-orbi-text-muted)]">
              {openTickets.length} active customer ticket{openTickets.length === 1 ? '' : 's'} sorted by priority & SLA
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('support')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-orbi-accent)] hover:underline whitespace-nowrap"
            >
              Open full Support Queue
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[var(--color-orbi-border)]">
            {openTickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--color-orbi-text-muted)]">
                No open tickets right now.
              </div>
            ) : (
              openTickets.map((ticket) => {
                const sla = formatSlaBadge(ticket.slaDueAt, ticket.status);
                const lastMsg = ticket.messages[ticket.messages.length - 1];
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => onNavigate?.('support', { caseId: ticket.id })}
                    className="w-full text-left px-5 py-4 hover:bg-[var(--color-orbi-surface-hover)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-full bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-[11px] font-semibold shrink-0 mt-0.5">
                        {getInitials(ticket.customerName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">
                            {ticket.subject}
                          </span>
                          <span className="text-xs font-mono text-[var(--color-orbi-text-muted)]">{ticket.id}</span>
                        </div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                          {ticket.customerName} · {lastMsg?.body || 'No messages yet'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs shrink-0 pl-12 sm:pl-0">
                      <StatusText status={ticket.priority === 'URGENT' ? 'CRITICAL' : ticket.priority} />
                      <StatusText status={ticket.status === 'IN_PROGRESS' ? 'IN_REVIEW' : ticket.status === 'ESCALATED' ? 'HIGH' : ticket.status} />
                      <span
                        className={clsx(
                          'tabular-nums font-medium whitespace-nowrap',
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
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ======================== TEMPLATES TAB ======================== */}
      {tab === 'TEMPLATES' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(['ALL', 'EMAIL', 'IN_APP', 'SMS', 'PUSH'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setTplChannel(ch)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors',
                    tplChannel === ch
                      ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                      : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {ch === 'ALL' ? 'All channels' : ch.replace('_', '-')}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder="Search templates…"
                className="w-full h-9 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] pl-9 pr-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTemplates.length === 0 ? (
              <div className="md:col-span-2 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-10 text-center text-sm text-[var(--color-orbi-text-muted)]">
                No templates match your filter.
              </div>
            ) : (
              filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">{tpl.name}</h3>
                        <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-0.5 font-mono truncate">
                          {tpl.triggerEvent} · {tpl.channel.replace('_', '-')}
                        </p>
                      </div>
                      <StatusText status={tpl.status} />
                    </div>
                    <div className="mt-3 text-xs font-medium text-[var(--color-orbi-text)]">{tpl.subject}</div>
                    <p className="mt-1 text-xs text-[var(--color-orbi-text-muted)] leading-relaxed">{tpl.bodyPreview}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--color-orbi-border)] text-xs">
                    <span className="text-[var(--color-orbi-text-muted)] tabular-nums">
                      {tpl.sentCount30d.toLocaleString()} sent / 30d
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleEditTemplate(tpl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          bankingActions.toggleTemplateStatus(tpl.id, actor, role);
                          toast('Template status updated', 'success', tpl.name);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                      >
                        {tpl.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ======================== LOGIN ANNOUNCEMENTS TAB (RBAC) ======================== */}
      {tab === 'ANNOUNCEMENTS' && canReadAnnouncements && (
        <LoginAnnouncementsTab
          actor={actor}
          canWrite={canWriteAnnouncements}
          createSignal={announcementCreateSignal}
        />
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, ExternalLink, Headphones, Maximize2, MessageSquare, Minimize2, Search, Send, X, Zap } from 'lucide-react';
import clsx from 'clsx';
import type { ViewState } from '../types';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { useAuth } from '../lib/auth';
import { canAccessView } from '../lib/rbac';
import { getInitials } from './ui/profileThemes';
import { CHANNEL_LABEL, formatShortTime, resolveReferenceRoute } from '../lib/commsHelpers';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import { formatRelativeTime } from './ui/Primitives';

const QUICK_REPLIES = [
  'Acknowledged — reviewing now.',
  'Second review completed, cleared to proceed.',
  'Escalated to Compliance for confirmation.',
  'Waiting for supporting receipt before release.',
];

export function FloatingMessenger({ onNavigate }: { onNavigate: (view: ViewState, params?: any) => void }) {
  const store = useBankingStore();
  const { session, effectiveGrants } = useAuth();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [snippetsOpen, setSnippetsOpen] = useState(false);
  const [pickerIndex, setPickerIndex] = useState(0);
  const streamRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const role = session?.role || 'ADMIN';

  const threads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...store.operatorThreads]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .filter((t) => {
        if (!q) return true;
        const lastBody = t.messages[t.messages.length - 1]?.body || '';
        return (
          t.title.toLowerCase().includes(q) ||
          (t.relatedRef || '').toLowerCase().includes(q) ||
          lastBody.toLowerCase().includes(q)
        );
      });
  }, [store.operatorThreads, search]);

  const active = useMemo(
    () => (selectedId ? store.operatorThreads.find((t) => t.id === selectedId) || null : null),
    [store.operatorThreads, selectedId]
  );

  const promptItems = useMemo(() => {
    const quick = QUICK_REPLIES.map((text, idx) => ({
      id: `qr-${idx}`,
      label: text,
      body: text,
      tag: 'Quick reply',
    }));
    const templates = (store.notificationTemplates || [])
      .filter((t) => t.status === 'ACTIVE')
      .slice(0, 6)
      .map((t) => ({
        id: `tpl-${t.id}`,
        label: t.name,
        body: t.bodyPreview,
        tag: t.channel,
      }));
    const all = [...quick, ...templates];
    if (draft.startsWith('/')) {
      const q = draft.slice(1).trim().toLowerCase();
      if (!q) return all;
      return all.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.body.toLowerCase().includes(q) ||
          item.tag.toLowerCase().includes(q)
      );
    }
    return all;
  }, [store.notificationTemplates, draft]);

  const showSlashPopover = snippetsOpen || draft.startsWith('/');

  useEffect(() => {
    setPickerIndex(0);
  }, [draft, snippetsOpen]);

  useEffect(() => {
    if (open && active && streamRef.current) {
      streamRef.current.scrollTo({
        top: streamRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [open, active?.id, active?.messages.length]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 40), 136)}px`;
  }, [draft, active?.id, expanded]);

  useEffect(() => {
    setSnippetsOpen(false);
  }, [selectedId, open]);

  if (!canAccessView(session?.role, 'messaging', effectiveGrants)) return null;

  const unreadCount = store.operatorThreads.reduce((s, t) => s + t.unreadCount, 0);
  const openTicketsCount = store.supportCases.filter((s) => s.status !== 'RESOLVED').length;
  const linkedRoute = resolveReferenceRoute(active?.relatedRef);

  const handleOpenThread = (id: string) => {
    setSelectedId(id);
    bankingActions.markThreadRead(id);
  };

  const insertSnippet = (body: string) => {
    setDraft((prev) => {
      if (!prev || prev.startsWith('/')) return body;
      return `${prev.trimEnd()} ${body}`;
    });
    setSnippetsOpen(false);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!active || !draft.trim()) return;
    bankingActions.sendThreadMessage(active.id, draft.trim(), actor, role);
    setDraft('');
    setSnippetsOpen(false);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      <AnimatePresence>
        {open && (
          <motion.div
            key="messenger-panel"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={ORBI_SPRING}
            className={clsx(
              'mb-3 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5rem)] rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden flex flex-col transition-[width,height] duration-200',
              expanded
                ? 'w-[560px] h-[min(740px,calc(100dvh-5.5rem))]'
                : 'w-[380px] h-[560px]'
            )}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {active && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Back to conversations"
                    className="rounded-lg p-1 -ml-1 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--color-orbi-text)] truncate">
                    {active ? active.title : 'Messages'}
                  </div>
                  <div className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                    {active
                      ? `${CHANNEL_LABEL[active.channelType] || active.channelType} · ${active.participants.length} people`
                      : `${unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'} · ${openTicketsCount} open tickets`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? 'Compact view' : 'Expand view'}
                  aria-label={expanded ? 'Compact messenger' : 'Expand messenger'}
                  className={clsx(
                    'hidden sm:inline-flex rounded-lg p-1.5 transition-colors',
                    expanded
                      ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                      : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                  )}
                >
                  {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('support');
                  }}
                  title="Open Support Tickets"
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
                >
                  <Headphones className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('messaging', active ? { threadId: active.id } : undefined);
                  }}
                  title="Open full Messaging view"
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close messenger"
                  className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {!active ? (
              /* List View */
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-2.5 border-b border-[var(--color-orbi-border)] shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter threads…"
                      className="w-full h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] pl-8 pr-2.5 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                    />
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-[var(--color-orbi-border)]">
                  {threads.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--color-orbi-text-muted)]">
                      No conversations found.
                    </div>
                  ) : (
                    threads.map((t) => {
                      const lastMsg = t.messages[t.messages.length - 1];
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleOpenThread(t.id)}
                          className="w-full text-left px-3.5 py-3 hover:bg-[var(--color-orbi-surface-hover)] transition-colors flex items-start gap-2.5"
                        >
                          <div
                            className={clsx(
                              'w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 mt-0.5',
                              t.priority === 'URGENT'
                                ? 'bg-[var(--color-orbi-danger)]/12 text-[var(--color-orbi-danger)]'
                                : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-secondary)] border border-[var(--color-orbi-border)]'
                            )}
                          >
                            {getInitials(lastMsg?.sender || t.title)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={clsx(
                                  'text-xs truncate',
                                  t.unreadCount > 0 ? 'font-semibold text-[var(--color-orbi-text)]' : 'font-medium text-[var(--color-orbi-text)]'
                                )}
                              >
                                {t.title}
                              </span>
                              <span className="text-[10px] text-[var(--color-orbi-text-muted)] tabular-nums shrink-0">
                                {formatRelativeTime(t.updatedAt)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-[var(--color-orbi-text-muted)] truncate">
                                {lastMsg?.body || 'No messages yet'}
                              </span>
                              {t.unreadCount > 0 && (
                                <span className="min-w-[16px] h-4 px-1 rounded-full bg-[var(--color-orbi-accent)] text-white text-[10px] tabular-nums font-semibold flex items-center justify-center shrink-0">
                                  {t.unreadCount}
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
            ) : (
              /* Active Conversation View */
              <>
                {linkedRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigate(linkedRoute.view, linkedRoute.params);
                    }}
                    className="px-3.5 py-2 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/60 hover:bg-[var(--color-orbi-surface-hover)] flex items-center justify-between text-[11px] transition-colors shrink-0"
                  >
                    <span className="font-mono font-medium text-[var(--color-orbi-accent)]">{active.relatedRef}</span>
                    <span className="inline-flex items-center gap-1 text-[var(--color-orbi-text-muted)]">
                      {linkedRoute.label}
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </button>
                )}

                <div
                  ref={streamRef}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-2.5 bg-[var(--color-orbi-bg)]/40"
                >
                  {active.messages.map((m) => (
                    <div
                      key={m.id}
                      className={clsx('flex items-end gap-2', m.isSelf ? 'justify-end' : 'justify-start')}
                    >
                      {!m.isSelf && (
                        <div className="w-6 h-6 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[9px] font-semibold text-[var(--color-orbi-text-secondary)] shrink-0">
                          {getInitials(m.sender)}
                        </div>
                      )}
                      <div
                        className={clsx(
                          'rounded-2xl px-3 py-2 text-xs max-w-[82%] border',
                          m.isSelf
                            ? 'bg-[var(--color-orbi-accent)] text-white border-transparent rounded-br-sm'
                            : 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] border-[var(--color-orbi-border)] rounded-bl-sm'
                        )}
                      >
                        {!m.isSelf && (
                          <div className="text-[10px] font-semibold text-[var(--color-orbi-text)] mb-0.5">{m.sender}</div>
                        )}
                        <p className={clsx('leading-relaxed whitespace-pre-wrap break-words', m.isSelf ? 'text-white' : 'text-[var(--color-orbi-text-secondary)]')}>
                          {m.body}
                        </p>
                        <div className={clsx('text-[9px] tabular-nums text-right mt-0.5', m.isSelf ? 'text-white/75' : 'text-[var(--color-orbi-text-muted)]')}>
                          {formatShortTime(m.sentAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleSend}
                  className="relative px-2.5 pt-2 pb-2.5 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shrink-0"
                >
                  <AnimatePresence>
                    {showSlashPopover && promptItems.length > 0 && (
                      <motion.div
                        key="floating-prompt-popover"
                        initial={{ opacity: 0, y: 6, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.985 }}
                        transition={{ duration: 0.14, ease: ORBI_EASE }}
                        className="absolute left-2.5 right-2.5 bottom-[calc(100%-2px)] mb-1.5 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-xl overflow-hidden z-20"
                      >
                        <div className="px-3 py-1.5 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/70 flex items-center justify-between text-[10px] text-[var(--color-orbi-text-muted)]">
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--color-orbi-text)]">
                            <Zap className="w-3 h-3 text-[var(--color-orbi-accent)]" />
                            Quick replies &amp; templates
                          </span>
                          <button
                            type="button"
                            onClick={() => setSnippetsOpen(false)}
                            className="hover:text-[var(--color-orbi-text)]"
                          >
                            Esc
                          </button>
                        </div>
                        <div className="max-h-48 overflow-y-auto overscroll-contain divide-y divide-[var(--color-orbi-border)]">
                          {promptItems.map((item, idx) => (
                            <button
                              key={item.id}
                              type="button"
                              onMouseEnter={() => setPickerIndex(idx)}
                              onClick={() => insertSnippet(item.body)}
                              className={clsx(
                                'w-full text-left px-3 py-2 transition-colors flex items-start justify-between gap-2.5',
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
                                  <div className="text-[10px] text-[var(--color-orbi-text-muted)] truncate mt-0.5">
                                    {item.body}
                                  </div>
                                )}
                              </div>
                              <span className="text-[9px] font-medium text-[var(--color-orbi-text-muted)] shrink-0">
                                {item.tag}
                              </span>
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] focus-within:border-[var(--color-orbi-accent)] focus-within:ring-2 focus-within:ring-[var(--color-orbi-accent-glow)] transition-all">
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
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
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            const picked = promptItems[pickerIndex];
                            if (picked) insertSnippet(picked.body);
                            return;
                          }
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setSnippetsOpen(false);
                            if (draft === '/') setDraft('');
                            return;
                          }
                        }
                        if (e.key === 'Escape' && expanded) {
                          e.preventDefault();
                          setExpanded(false);
                          return;
                        }
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder="Write a message or type / for replies…"
                      className="w-full min-h-[40px] max-h-[136px] resize-none bg-transparent px-3 pt-2.5 pb-1 text-xs text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none leading-relaxed"
                    />
                    <div className="px-2 pb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => setSnippetsOpen((v) => !v)}
                          title="Quick replies & templates (/)"
                          className={clsx(
                            'h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors',
                            showSlashPopover
                              ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                              : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                          )}
                        >
                          <Zap className="w-3 h-3" />
                          <span>/</span>
                        </button>
                        <span className="text-[10px] text-[var(--color-orbi-text-muted)] truncate hidden sm:inline">
                          Enter to send
                        </span>
                      </div>
                      <button
                        type="submit"
                        disabled={!draft.trim()}
                        aria-label="Send reply"
                        className={clsx(
                          'h-7 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium shrink-0 transition-colors',
                          draft.trim()
                            ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                            : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                        )}
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        transition={{ duration: 0.16, ease: ORBI_EASE }}
        onClick={() => setOpen((v) => !v)}
        aria-label="Toggle messages"
        className="ml-auto relative w-12 h-12 rounded-2xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white shadow-lg flex items-center justify-center"
      >
        {open ? <X className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
        {!open && unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[10px] tabular-nums font-semibold flex items-center justify-center border-2 border-[var(--color-orbi-bg)]">
            {unreadCount}
          </span>
        )}
      </motion.button>
    </div>
  );
}

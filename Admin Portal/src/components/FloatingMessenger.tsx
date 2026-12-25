import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Grip, Maximize2, MessageCircle, Send, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toArray } from '../lib/normalizers';
import { OrbiRealtimeEvent, useOrbiRealtime } from '../lib/realtime';
import { ViewState } from '../types';

const storageKey = 'orbi_floating_messenger_position';

const readPosition = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) return parsed as { x: number; y: number };
  } catch {
    // Ignore corrupt local UI state.
  }
  return { x: 0, y: 0 };
};

const valueOf = (item: any, keys: string[], fallback = 'n/a') => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return fallback;
};

export function FloatingMessenger({ onNavigate }: { onNavigate: (view: ViewState, params?: any) => void }) {
  const { session, hasPermission, hasRole } = useAuth();
  const canUseMessaging = hasPermission('user.read') || hasPermission('admin.audit.read') || hasRole(['IT', 'CUSTOMER_CARE', 'HUMAN_RESOURCE', 'MARKETING']);
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const [position, setPosition] = useState(readPosition);
  const [pulse, setPulse] = useState(false);

  const handleRealtime = React.useCallback((event: OrbiRealtimeEvent) => {
    if (!['STAFF_MESSAGE_CREATED', 'SUPPORT_TICKET_CREATED', 'SUPPORT_TICKET_UPDATED', 'NOTIFICATION'].includes(event.type)) return;
    const incoming = event.payload?.message || event.payload?.ticket || event.payload;
    if (incoming && event.type === 'STAFF_MESSAGE_CREATED') {
      setMessages((current) => [incoming, ...current.filter((message) => valueOf(message, ['id', 'messageId', 'message_id']) !== valueOf(incoming, ['id', 'messageId', 'message_id']))]);
    }
    setPulse(true);
    window.setTimeout(() => setPulse(false), 1200);
    refresh();
  }, []);

  const realtimeStatus = useOrbiRealtime(handleRealtime, canUseMessaging);

  const unread = useMemo(() => {
    return messages.filter((message) => /unread|new|pending/i.test(valueOf(message, ['status', 'readStatus'], 'read'))).length;
  }, [messages]);

  const refresh = async () => {
    if (!canUseMessaging) return;
    try {
      const response = await api.admin.support.staffMessages();
      const next = toArray(response);
      setMessages(next);
      if (next.some((message) => /unread|new|pending/i.test(valueOf(message, ['status', 'readStatus'], 'read')))) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 1200);
      }
    } catch {
      setMessages((current) => current);
    }
  };

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, realtimeStatus === 'connected' ? 120000 : 30000);
    return () => window.clearInterval(interval);
  }, [canUseMessaging, realtimeStatus]);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(position));
  }, [position]);

  const sendQuick = async () => {
    if (!draft.trim()) return;
    const body = draft.trim();
    setDraft('');
    const optimistic = {
      id: `quick-${Date.now()}`,
      content: body,
      sender: session?.user.name || 'ORBI Staff',
      createdAt: new Date().toISOString(),
      status: 'sent',
    };
    setMessages((current) => [optimistic, ...current]);
    try {
      await api.admin.support.sendStaffMessage({
        targetRole: body.match(/@[A-Z_]+/i)?.[0]?.slice(1).toUpperCase() || 'CUSTOMER_CARE',
        content: body,
        metadata: {
          source: 'floating_messenger',
          senderRole: session?.role,
        },
      });
      await refresh();
    } catch {
      // Keep optimistic local note visible; backend error can be reviewed in full Messaging Center.
    }
  };

  if (!canUseMessaging) return null;

  return (
    <motion.div
      drag
      dragMomentum={false}
      onDragEnd={(_, info) => setPosition((current) => ({ x: current.x + info.offset.x, y: current.y + info.offset.y }))}
      initial={false}
      animate={{ x: position.x, y: position.y }}
      className="fixed right-6 bottom-6 z-50"
    >
      <AnimatePresence>
        {isOpen ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            className={clsx(
              'mb-4 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[1.75rem] border border-[var(--color-orbi-border)] bg-white/95 shadow-2xl backdrop-blur',
              isExpanded ? 'w-[760px]' : 'w-[380px]'
            )}
          >
            <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[radial-gradient(circle_at_top_right,rgba(176,139,34,0.16),transparent_40%)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.22em] text-[var(--color-orbi-accent)] font-bold">Live Staff Messaging · {realtimeStatus}</div>
                  <div className="text-lg font-display font-semibold text-[var(--color-orbi-text)] mt-1">ORBI Command Thread</div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setIsExpanded((current) => !current)} className="p-2 rounded-xl hover:bg-black/5" title={isExpanded ? 'Compact staff messenger' : 'Expand staff messenger'}>
                    <Maximize2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => setIsOpen(false)} className="p-2 rounded-xl hover:bg-black/5" title="Close">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className={clsx('overflow-y-auto divide-y divide-[var(--color-orbi-border)]', isExpanded ? 'max-h-[520px]' : 'max-h-80')}>
              {messages.length ? messages.slice(0, isExpanded ? 14 : 5).map((message) => (
                <button key={valueOf(message, ['id', 'messageId', 'message_id'])} onClick={() => onNavigate('support', { search: valueOf(message, ['ticketId', 'ticket_id', 'id'], '') })} className="w-full text-left p-4 hover:bg-[var(--color-orbi-surface-hover)] transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center shrink-0">
                      <MessageCircle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-[var(--color-orbi-accent)] truncate">{valueOf(message, ['sender', 'senderName', 'sender_name'], 'ORBI Staff')}</div>
                      <div className={clsx('text-sm text-[var(--color-orbi-text)] mt-1', isExpanded ? 'line-clamp-none whitespace-pre-wrap leading-6' : 'line-clamp-2')}>{valueOf(message, ['content', 'body', 'message'])}</div>
                      <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mt-2">{new Date(valueOf(message, ['createdAt', 'created_at', 'timestamp'], new Date().toISOString())).toLocaleTimeString()}</div>
                    </div>
                  </div>
                </button>
              )) : (
                <div className="p-5 text-center">
                  <div className="mx-auto w-10 h-10 rounded-2xl bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div className="mt-3 text-sm font-semibold text-[var(--color-orbi-text)]">No staff messages yet</div>
                  <p className="mt-1 text-xs leading-5 text-[var(--color-orbi-text-muted)]">Realtime alerts and staff threads will appear here when the backend sends them.</p>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-[var(--color-orbi-border)]">
              <div className="flex items-center gap-2">
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') sendQuick();
                  }}
                  placeholder="@CUSTOMER_CARE #CASE write quick note..."
                  className="flex-1 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs outline-none focus:border-[var(--color-orbi-accent)]/50"
                />
                <button onClick={sendQuick} className="p-2.5 rounded-xl bg-[var(--color-orbi-accent)] text-black disabled:opacity-50" disabled={!draft.trim()}>
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        animate={pulse || unread > 0 ? { scale: [1, 1.08, 1], rotate: [0, -3, 3, 0] } : { scale: 1, rotate: 0 }}
        transition={{ duration: 0.8, repeat: pulse ? 1 : 0 }}
        className={clsx(
          'relative h-12 w-12 rounded-2xl bg-[var(--color-orbi-text)] text-white shadow-xl border border-white/20 flex items-center justify-center',
          unread > 0 && 'orbi-message-glow'
        )}
        title="Drag me or click for messages"
      >
        <MessageCircle className="w-5 h-5" />
        <Grip className="absolute -left-1 -top-1 w-4 h-4 rounded-full bg-white text-[var(--color-orbi-text-muted)] p-1 shadow" />
        {unread > 0 ? (
          <span className="absolute -right-2 -top-2 min-w-6 h-6 px-1.5 rounded-full bg-[var(--color-orbi-danger)] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : (
          <BellRing className="absolute -right-1 -top-1 w-4 h-4 text-[var(--color-orbi-accent)]" />
        )}
      </motion.button>
    </motion.div>
  );
}

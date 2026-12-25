import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { PortalAnnouncement } from '../types';
import {
  AVATAR_GRADIENT_OPTIONS,
  loginAnnouncementActions,
  useLoginAnnouncements,
  type LoginAnnouncementDraft,
} from '../lib/loginAnnouncements';
import { useBankingStore } from '../lib/bankingStore';
import { useActionModal } from './ui/ActionModal';
import { StatusText, formatRelativeTime } from './ui/Primitives';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import { getInitials } from './ui/profileThemes';

interface LoginAnnouncementsTabProps {
  actor: string;
  canWrite: boolean;
  createSignal: number;
}

const EMPTY_DRAFT: LoginAnnouncementDraft = {
  label: 'Announcement',
  headline: '',
  body: '',
  meta: 'Updated Dec 2026 · All Staff',
  status: 'ACTIVE',
  authorName: '',
  authorRole: '',
  authorDepartment: 'ORBI Operations',
  avatarUrl: '',
  avatarClass: AVATAR_GRADIENT_OPTIONS[0].value,
};

function AnnouncementModal({
  open,
  editing,
  actor,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: PortalAnnouncement | null;
  actor: string;
  onClose: () => void;
  onSave: (draft: LoginAnnouncementDraft) => void;
}) {
  const store = useBankingStore();
  const [draft, setDraft] = useState<LoginAnnouncementDraft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setDraft({
        label: editing.label,
        headline: editing.headline,
        body: editing.body,
        meta: editing.meta,
        status: editing.status,
        authorName: editing.author.name,
        authorRole: editing.author.role,
        authorDepartment: editing.author.department,
        avatarUrl: editing.author.avatarUrl || '',
        avatarClass: editing.author.avatarClass || AVATAR_GRADIENT_OPTIONS[0].value,
      });
    } else {
      setDraft({
        ...EMPTY_DRAFT,
        authorName: actor,
        authorRole: 'Communications',
      });
    }
    setError(null);
    setPreviewImgFailed(false);
  }, [open, editing, actor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handlePickStaff = (staffId: string) => {
    const member = store.staffMembers.find((s) => s.id === staffId);
    if (!member) return;
    setDraft((prev) => ({
      ...prev,
      authorName: member.name,
      authorRole: member.role.replace(/_/g, ' '),
      authorDepartment: member.department || prev.authorDepartment || 'ORBI Operations',
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.headline.trim()) {
      setError('Enter a headline for the login poster.');
      return;
    }
    if (!draft.body.trim()) {
      setError('Enter the announcement message body.');
      return;
    }
    if (!draft.authorName.trim()) {
      setError('Specify the author or team name shown beside the avatar.');
      return;
    }
    setError(null);
    onSave(draft);
  };

  if (!open) return null;

  const previewInitials = getInitials(draft.authorName || actor);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: ORBI_EASE }}
        className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[4px]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit login announcement' : 'New login announcement'}
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 8 }}
          transition={ORBI_SPRING}
          className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--color-orbi-text)]">
                {editing ? 'Edit login announcement' : 'New login announcement'}
              </h2>
              <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                Published slides rotate on the left side of the sign-in screen (6–8s based on length).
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

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {/* Live Login Poster Preview */}
            <div className="rounded-xl bg-gradient-to-br from-[#041436] via-[#072663] to-[#0B3887] p-5 text-white border border-slate-900/20">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-orange-200/95">
                <span className="w-4 h-[2px] rounded-full bg-[#F97316]" />
                <span>{draft.label.trim() || 'Announcement'}</span>
              </div>
              <div className="mt-2.5 text-xl font-semibold tracking-tight leading-tight">
                {draft.headline.trim() || 'Your announcement headline'}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200/90 max-w-[46ch]">
                {draft.body.trim() || 'Supporting message text appears beneath the headline with the typing animation.'}
              </p>
              <div className="mt-4 flex items-center gap-3">
                {draft.avatarUrl?.trim() && !previewImgFailed ? (
                  <img
                    src={draft.avatarUrl.trim()}
                    alt={draft.authorName || 'Author'}
                    referrerPolicy="no-referrer"
                    onError={() => setPreviewImgFailed(true)}
                    className="w-9 h-9 rounded-full object-cover ring-2 ring-white/25 shrink-0"
                  />
                ) : (
                  <div
                    className={clsx(
                      'w-9 h-9 rounded-full bg-gradient-to-br ring-2 ring-white/20 flex items-center justify-center text-[11px] font-bold text-white shrink-0',
                      draft.avatarClass
                    )}
                  >
                    {previewInitials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{draft.authorName.trim() || 'Operator Name'}</div>
                  <div className="text-[11px] text-slate-300/85 truncate">
                    {draft.authorRole.trim() || 'Role'} · {draft.authorDepartment.trim() || 'Department'}
                  </div>
                  <div className="text-[10.5px] text-sky-200/80 truncate">{draft.meta.trim() || 'Portal update'}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                  Category label
                </label>
                <input
                  type="text"
                  value={draft.label}
                  onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}
                  placeholder="Announcement, Security Notice, Spotlight"
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                  Status
                </label>
                <select
                  value={draft.status}
                  onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value as 'ACTIVE' | 'PAUSED' }))}
                  className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                >
                  <option value="ACTIVE">Published (Live on Login)</option>
                  <option value="PAUSED">Paused (Draft)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                Headline
              </label>
              <input
                type="text"
                value={draft.headline}
                onChange={(e) => setDraft((p) => ({ ...p, headline: e.target.value }))}
                placeholder="e.g., Q4 settlement schedule updated"
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                Message body
              </label>
              <textarea
                rows={3}
                value={draft.body}
                onChange={(e) => setDraft((p) => ({ ...p, body: e.target.value }))}
                placeholder="Short, clear announcement shown on the sign-in poster…"
                className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)] resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                Meta note
              </label>
              <input
                type="text"
                value={draft.meta}
                onChange={(e) => setDraft((p) => ({ ...p, meta: e.target.value }))}
                placeholder="e.g., Policy notice · All Staff"
                className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
              />
            </div>

            <div className="pt-2 border-t border-[var(--color-orbi-border)] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--color-orbi-text)]">Author &amp; Avatar</span>
                {store.staffMembers.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      handlePickStaff(e.target.value);
                      e.target.value = '';
                    }}
                    className="h-8 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] px-2.5 text-[11px] text-[var(--color-orbi-text)]"
                  >
                    <option value="">Fill from staff roster…</option>
                    {store.staffMembers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.role.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={draft.authorName}
                    onChange={(e) => setDraft((p) => ({ ...p, authorName: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                    Role
                  </label>
                  <input
                    type="text"
                    value={draft.authorRole}
                    onChange={(e) => setDraft((p) => ({ ...p, authorRole: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={draft.authorDepartment}
                    onChange={(e) => setDraft((p) => ({ ...p, authorDepartment: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                    Avatar image URL (optional)
                  </label>
                  <input
                    type="url"
                    value={draft.avatarUrl || ''}
                    onChange={(e) => {
                      setDraft((p) => ({ ...p, avatarUrl: e.target.value }));
                      setPreviewImgFailed(false);
                    }}
                    placeholder="https://…"
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-orbi-text-secondary)] mb-1">
                    Initials fallback color
                  </label>
                  <select
                    value={draft.avatarClass}
                    onChange={(e) => setDraft((p) => ({ ...p, avatarClass: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 text-xs text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]"
                  >
                    {AVATAR_GRADIENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {error && <p className="text-xs font-medium text-[var(--color-orbi-danger)]">{error}</p>}

            <div className="pt-3 border-t border-[var(--color-orbi-border)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white"
              >
                {editing ? 'Save changes' : 'Publish slide'}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export function LoginAnnouncementsTab({ actor, canWrite, createSignal }: LoginAnnouncementsTabProps) {
  const announcements = useLoginAnnouncements();
  const { confirm, toast } = useActionModal();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PortalAnnouncement | null>(null);

  useEffect(() => {
    if (createSignal > 0 && canWrite) {
      setEditing(null);
      setModalOpen(true);
    }
  }, [createSignal, canWrite]);

  const activeCount = announcements.filter((a) => a.status === 'ACTIVE').length;
  const pausedCount = announcements.length - activeCount;

  const handleSave = (draft: LoginAnnouncementDraft) => {
    if (editing) {
      loginAnnouncementActions.update(editing.id, draft, actor);
      toast('Announcement updated', 'success', draft.headline);
    } else {
      loginAnnouncementActions.create(draft, actor);
      toast('Announcement added', 'success', draft.headline);
    }
    setModalOpen(false);
    setEditing(null);
  };

  const handleDelete = async (item: PortalAnnouncement) => {
    const { confirmed } = await confirm({
      title: 'Delete login announcement?',
      description: `"${item.headline}" will be removed from the sign-in poster queue.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!confirmed) return;
    loginAnnouncementActions.remove(item.id);
    toast('Announcement deleted', 'info', item.headline);
  };

  const handleReset = async () => {
    const { confirmed } = await confirm({
      title: 'Restore default announcements?',
      description: 'This replaces the current list with the four default ORBI sign-in slides.',
      confirmLabel: 'Restore defaults',
      tone: 'primary',
    });
    if (!confirmed) return;
    loginAnnouncementActions.resetDefaults();
    toast('Defaults restored', 'success', 'Loaded 4 default login announcements');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[var(--color-orbi-text-muted)]">
          <span className="font-semibold text-[var(--color-orbi-text)] tabular-nums">{activeCount}</span> published
          <span className="mx-2">·</span>
          <span className="font-semibold text-[var(--color-orbi-text)] tabular-nums">{pausedCount}</span> paused
          <span className="mx-2">·</span>
          <span>Live slides appear on the sign-in screen in the order below</span>
          {!canWrite && (
            <>
              <span className="mx-2">·</span>
              <span className="text-[var(--color-orbi-text-secondary)] font-medium">Read-only access</span>
            </>
          )}
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore defaults
          </button>
        )}
      </div>

      <div className="space-y-3">
        {announcements.length === 0 ? (
          <div className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-10 text-center text-sm text-[var(--color-orbi-text-muted)]">
            No custom announcements yet. Default slides remain visible on the sign-in screen.
          </div>
        ) : (
          announcements.map((item, idx) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                {item.author.avatarUrl ? (
                  <img
                    src={item.author.avatarUrl}
                    alt={item.author.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-[var(--color-orbi-border)] shrink-0 mt-0.5"
                  />
                ) : (
                  <div
                    className={clsx(
                      'w-11 h-11 rounded-full bg-gradient-to-br flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5',
                      item.author.avatarClass
                    )}
                  >
                    {item.author.initials}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-[var(--color-orbi-text-muted)]">
                    <span className="font-mono tabular-nums">#{String(idx + 1).padStart(2, '0')}</span>
                    <span>·</span>
                    <span className="font-medium text-[var(--color-orbi-text-secondary)]">{item.label}</span>
                    <span>·</span>
                    <span>{item.meta}</span>
                    <span>·</span>
                    <StatusText status={item.status} />
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">{item.headline}</h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed max-w-[70ch]">
                    {item.body}
                  </p>
                  <div className="pt-1 text-[11px] text-[var(--color-orbi-text-muted)]">
                    By <span className="text-[var(--color-orbi-text-secondary)] font-medium">{item.author.name}</span> ({item.author.role} · {item.author.department})
                    <span className="mx-1.5">·</span>
                    <span className="tabular-nums">Updated {formatRelativeTime(item.updatedAt)}</span>
                  </div>
                </div>
              </div>

              {canWrite && (
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap pl-15 lg:pl-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => loginAnnouncementActions.move(item.id, 'UP')}
                    aria-label="Move slide up"
                    title="Move up"
                    className="p-2 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === announcements.length - 1}
                    onClick={() => loginAnnouncementActions.move(item.id, 'DOWN')}
                    aria-label="Move slide down"
                    title="Move down"
                    className="p-2 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(item);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    <Edit3 className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      loginAnnouncementActions.toggleStatus(item.id, actor);
                      toast(
                        item.status === 'ACTIVE' ? 'Announcement paused' : 'Announcement published',
                        'success',
                        item.headline
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)]"
                  >
                    {item.status === 'ACTIVE' ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {item.status === 'ACTIVE' ? 'Pause' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    aria-label="Delete announcement"
                    title="Delete"
                    className="p-2 rounded-lg border border-[var(--color-orbi-danger)]/25 text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      <AnnouncementModal
        open={modalOpen}
        editing={editing}
        actor={actor}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSave={handleSave}
      />
    </div>
  );
}

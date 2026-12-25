import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { ROLE_META } from '../lib/rbac';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';
import type { Role, StaffMember } from '../types';

export type OnboardingMode = 'DIRECT' | 'INVITE';

/** Roles currently accepted by Orbi Core POST /v1/admin/staff (StaffCreateSchema). */
export const CORE_SUPPORTED_STAFF_ROLES = new Set<Role>([
  'SUPER_ADMIN',
  'ADMIN',
  'IT',
  'AUDIT',
  'ACCOUNTANT',
  'CUSTOMER_CARE',
  'HUMAN_RESOURCE',
]);

export function buildInviteUrl(member: Pick<StaffMember, 'id' | 'inviteToken'>): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://portal.orbifinancial.com';
  const token = member.inviteToken || `inv_${member.id.toLowerCase()}`;
  return `${origin}/#/staff?invite=${encodeURIComponent(token)}&seat=${encodeURIComponent(member.id)}`;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function generateTempPassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => chars[v % chars.length]).join('');
}

interface StaffOnboardingModalProps {
  open: boolean;
  initialMode: OnboardingMode;
  actorRole: Role;
  existingMembers: StaffMember[];
  onClose: () => void;
  onDirectCreated: (
    payload: {
      id?: string;
      name: string;
      email: string;
      role: Role;
      department: string;
      location: string;
      approvalLimitUsd: number;
      phone?: string;
      mustChangePassword: boolean;
      provisionedViaCore: boolean;
    }
  ) => StaffMember;
  onInvited: (payload: {
    name: string;
    email: string;
    role: Role;
    department: string;
    location: string;
    approvalLimitUsd: number;
    phone?: string;
  }) => StaffMember;
}

const inputClass =
  'w-full rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 focus:border-[var(--color-orbi-accent)] disabled:opacity-50';

export function StaffOnboardingModal({
  open,
  initialMode,
  actorRole,
  existingMembers,
  onClose,
  onDirectCreated,
  onInvited,
}: StaffOnboardingModalProps) {
  const isActorSuperAdmin = actorRole === 'SUPER_ADMIN';
  const canDirectCreate = actorRole === 'SUPER_ADMIN' || actorRole === 'ADMIN';

  const [mode, setMode] = useState<OnboardingMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('CUSTOMER_CARE');
  const [department, setDepartment] = useState('Operations');
  const [location, setLocation] = useState('London, GB');
  const [limit, setLimit] = useState('50000');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<StaffMember | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);

  const assignableRoles = useMemo(
    () => Object.values(ROLE_META).filter((r) => isActorSuperAdmin || r.role !== 'SUPER_ADMIN'),
    [isActorSuperAdmin]
  );

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setName('');
    setEmail('');
    setPhone('');
    setRole('CUSTOMER_CARE');
    setDepartment('Operations');
    setLocation('London, GB');
    setLimit('50000');
    setPassword('');
    setShowPassword(false);
    setMustChangePassword(true);
    setSubmitting(false);
    setError(null);
    setCreatedInvite(null);
    setCopiedLink(false);
    setCopiedPassword(false);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  const roleIsCoreSupported = CORE_SUPPORTED_STAFF_ROLES.has(role);

  const handleGeneratePassword = () => {
    const next = generateTempPassword(16);
    setPassword(next);
    setShowPassword(true);
    setCopiedPassword(false);
    if (error) setError(null);
  };

  const handleCopyPassword = async () => {
    if (!password) return;
    const ok = await copyTextSafely(password);
    if (ok) {
      setCopiedPassword(true);
      window.setTimeout(() => setCopiedPassword(false), 1800);
    }
  };

  const handleCopyCreatedInvite = async () => {
    if (!createdInvite) return;
    const ok = await copyTextSafely(buildInviteUrl(createdInvite));
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim() || undefined;
    const cleanDept = department.trim();
    const cleanLocation = location.trim();
    const cleanLimit = Math.max(0, Number(limit) || 0);

    if (!cleanName) {
      setError('Full name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid work email address.');
      return;
    }
    if (existingMembers.some((m) => m.email.toLowerCase() === cleanEmail)) {
      setError('An operator or pending invite with this email already exists.');
      return;
    }
    if (!isActorSuperAdmin && role === 'SUPER_ADMIN') {
      setError('Only a Super Admin can assign the Super Admin role.');
      return;
    }
    if (!cleanDept || !cleanLocation) {
      setError('Department and location are required.');
      return;
    }

    if (mode === 'INVITE') {
      const invited = onInvited({
        name: cleanName,
        email: cleanEmail,
        role,
        department: cleanDept,
        location: cleanLocation,
        approvalLimitUsd: cleanLimit,
        phone: cleanPhone,
      });
      setCreatedInvite(invited);
      return;
    }

    // DIRECT ("Add Operator") mode
    if (!canDirectCreate) {
      setError('Orbi Core restricts direct operator creation to Super Admin and Admin roles. Use Invite Operator instead.');
      return;
    }
    if (password.length < 8) {
      setError('Temporary password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      let createdId: string | undefined;
      let provisionedViaCore = false;

      if (roleIsCoreSupported) {
        try {
          const response = await api.admin.staff.create({
            full_name: cleanName,
            email: cleanEmail,
            password,
            role,
            phone: cleanPhone,
            address: cleanLocation,
          });
          const raw = response as { success?: boolean; error?: string; data?: { id?: string } };
          if (raw && raw.success === false) {
            setError(raw.error || 'Orbi Core rejected the operator creation request.');
            setSubmitting(false);
            return;
          }
          createdId = raw?.data?.id ? String(raw.data.id) : undefined;
          provisionedViaCore = true;
        } catch (err: any) {
          const status = Number(err?.status ?? err?.statusCode ?? 0);
          const message = String(err?.message || '');
          const isBackendOffline =
            status === 0 ||
            status === 404 ||
            status === 405 ||
            status === 502 ||
            status === 503 ||
            status === 504 ||
            /failed to fetch|networkerror|unexpected token|not json|html|timeout/i.test(message);

          if (!isBackendOffline) {
            setError(message || 'Unable to provision operator in Orbi Core.');
            setSubmitting(false);
            return;
          }
          // Preview / offline fallback: clearly marked as local-only in audit & toast.
          provisionedViaCore = false;
        }
      }

      onDirectCreated({
        id: createdId,
        name: cleanName,
        email: cleanEmail,
        role,
        department: cleanDept,
        location: cleanLocation,
        approvalLimitUsd: cleanLimit,
        phone: cleanPhone,
        mustChangePassword,
        provisionedViaCore,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: ORBI_EASE }}
          className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-[4px]"
          role="dialog"
          aria-modal="true"
          aria-label="Add or Invite Staff Operator"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !submitting) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={ORBI_SPRING}
            className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-start justify-between gap-4 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[var(--color-orbi-text)] flex items-center gap-2">
                  {mode === 'DIRECT' ? (
                    <UserPlus className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                  ) : (
                    <Mail className="w-4 h-4 text-[var(--color-orbi-accent)]" />
                  )}
                  {createdInvite
                    ? 'Invite Created'
                    : mode === 'DIRECT'
                    ? 'Add Operator'
                    : 'Invite Operator'}
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
                  {createdInvite
                    ? 'Share this single-use setup link with the operator. The seat stays in INVITED status until completed or revoked.'
                    : mode === 'DIRECT'
                    ? 'Creates an ACTIVE operator immediately with a temporary password (matches Orbi Core POST /v1/admin/staff).'
                    : 'Creates a pending INVITED seat with a 7-day expiring setup link (no password required up front).'}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close onboarding modal"
                className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdInvite ? (
              <>
                <div className="p-6 space-y-4 overflow-y-auto">
                  <div className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-4">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-1 min-w-0">
                      <div className="font-semibold text-[var(--color-orbi-text)]">
                        {createdInvite.name} ({createdInvite.email}) added as pending invite
                      </div>
                      <div className="text-[var(--color-orbi-text-secondary)]">
                        Role: <span className="font-medium">{ROLE_META[createdInvite.role]?.label || createdInvite.role}</span> ·
                        Expires:{' '}
                        <span className="font-numeric font-medium">
                          {createdInvite.inviteExpiresAt?.slice(0, 10) || '7 days'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                      Single-use onboarding link
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={buildInviteUrl(createdInvite)}
                        className="flex-1 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-xs font-mono text-[var(--color-orbi-text)]"
                      />
                      <button
                        type="button"
                        onClick={handleCopyCreatedInvite}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedLink ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] p-3 text-xs text-[var(--color-orbi-text-muted)]">
                    <Info className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
                    <span>
                      Automated email delivery requires ORBI Talk Gateway invite endpoints on the backend. Until then, use <strong>Copy Link</strong>, <strong>Resend</strong>, <strong>Activate Now</strong>, or <strong>Revoke Invite</strong> directly from this operator’s row or profile.
                    </span>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex justify-end shrink-0">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white text-xs font-medium"
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
                {/* Mode Switcher */}
                <div className="px-6 pt-4 pb-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]/55 shrink-0">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('DIRECT');
                        setError(null);
                      }}
                      className={clsx(
                        'text-left rounded-xl border p-3 transition-colors',
                        mode === 'DIRECT'
                          ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-surface)] shadow-xs'
                          : 'border-[var(--color-orbi-border)] bg-transparent hover:bg-[var(--color-orbi-surface)]/60'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-orbi-text)]">
                          <UserPlus className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                          Add Operator
                        </span>
                        <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          Instant Active
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
                        Direct creation with temporary password. Synced to Orbi Core API.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMode('INVITE');
                        setError(null);
                      }}
                      className={clsx(
                        'text-left rounded-xl border p-3 transition-colors',
                        mode === 'INVITE'
                          ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-surface)] shadow-xs'
                          : 'border-[var(--color-orbi-border)] bg-transparent hover:bg-[var(--color-orbi-surface)]/60'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-orbi-text)]">
                          <Mail className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                          Invite Operator
                        </span>
                        <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                          7-Day Link
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
                        No password now. Manage resend, copy link, activate, or revoke.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                  {mode === 'DIRECT' && !canDirectCreate && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Orbi Core restricts direct staff creation (<span className="font-mono">POST /v1/admin/staff</span>) to{' '}
                        <strong>Super Admin</strong> and <strong>Admin</strong>. Switch to <strong>Invite Operator</strong> to prepare a pending onboarding seat.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Full name <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Jordan Ellis"
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Work email <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="jordan.ellis@orbifinancial.com"
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Assigned RBAC role <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as Role)}
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                      >
                        {assignableRoles.map((r) => (
                          <option key={r.role} value={r.role}>
                            {r.label}
                            {!CORE_SUPPORTED_STAFF_ROLES.has(r.role) ? ' (portal-only role)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Phone <span className="text-[var(--color-orbi-text-muted)] font-normal">(optional)</span>
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+44 20 7946 0958"
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {mode === 'DIRECT' && !roleIsCoreSupported && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong>{ROLE_META[role]?.label}</strong> is not yet in Orbi Core’s <span className="font-mono">StaffCreateSchema</span> enum (which accepts Super Admin, Admin, IT, Audit, Accountant, Customer Care, and HR). Selecting it saves locally until the backend enum is expanded.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Department <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Location <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                        Approval cap (USD) <span className="text-[var(--color-orbi-danger)]">*</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={limit}
                        onChange={(e) => setLimit(e.target.value)}
                        disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                        className={clsx(inputClass, 'tabular-nums')}
                        required
                      />
                    </div>
                  </div>

                  {mode === 'DIRECT' && (
                    <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/55 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[var(--color-orbi-text)] inline-flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[var(--color-orbi-accent)]" />
                          Temporary password <span className="text-[var(--color-orbi-danger)]">*</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canDirectCreate || submitting}
                            onClick={handleGeneratePassword}
                            className="text-[11px] font-medium text-[var(--color-orbi-accent)] hover:underline disabled:opacity-40"
                          >
                            Generate strong password
                          </button>
                          {password && (
                            <button
                              type="button"
                              onClick={handleCopyPassword}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-text)]"
                            >
                              {copiedPassword ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              {copiedPassword ? 'Copied' : 'Copy'}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          minLength={8}
                          disabled={submitting || !canDirectCreate}
                          className={clsx(inputClass, 'pr-10 font-mono text-xs')}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-[var(--color-orbi-text-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={mustChangePassword}
                          onChange={(e) => setMustChangePassword(e.target.checked)}
                          disabled={submitting || !canDirectCreate}
                          className="rounded border-[var(--color-orbi-border-strong)] accent-[var(--color-orbi-accent)]"
                        />
                        Require password change and MFA enrollment on first sign-in
                      </label>
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--color-orbi-danger)]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-start gap-2 rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] px-3 py-2.5 text-[11px] text-[var(--color-orbi-text-muted)]">
                    <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
                    <span>
                      {mode === 'DIRECT'
                        ? 'Action is signed with your staff identity and logged in the immutable audit trail. Never reuse consumer/mobile emails for staff accounts.'
                        : 'Pending invites stay locked with 0 active sessions and expire after 7 days. You can copy, resend, activate, or revoke an invite at any time.'}
                    </span>
                  </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || (mode === 'DIRECT' && !canDirectCreate)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] disabled:opacity-45 text-xs font-medium text-white whitespace-nowrap"
                  >
                    {submitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : mode === 'DIRECT' ? (
                      <UserPlus className="w-3.5 h-3.5" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" />
                    )}
                    {mode === 'DIRECT' ? 'Create Operator' : 'Create Invite'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

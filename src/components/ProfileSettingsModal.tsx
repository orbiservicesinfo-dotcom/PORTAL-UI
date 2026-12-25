import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { bankingActions, useBankingStore } from '../lib/bankingStore';
import { ROLE_META } from '../lib/rbac';
import { ORBI_EASE, ORBI_SPRING } from './ui/Motion';

interface ProfileSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

type SettingsTab = 'profile' | 'password' | 'security';

function evaluatePasswordStrength(pw: string): { score: number; label: string; colorClass: string } {
  if (!pw) return { score: 0, label: '', colorClass: '' };
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 14) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', colorClass: 'bg-[var(--color-orbi-danger)]' };
  if (score === 2) return { score: 2, label: 'Fair', colorClass: 'bg-[var(--color-orbi-warning)]' };
  if (score === 3) return { score: 3, label: 'Good', colorClass: 'bg-[var(--color-orbi-accent)]' };
  return { score: 4, label: 'Strong', colorClass: 'bg-[var(--color-orbi-success)]' };
}

const INPUT_CLASS =
  'w-full h-10 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] px-3.5 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)]/70 transition-colors focus:outline-none focus:border-[var(--color-orbi-accent)] focus:ring-2 focus:ring-[var(--color-orbi-accent)]/15';

export function ProfileSettingsModal({ open, onClose }: ProfileSettingsModalProps) {
  const { session, updateProfile } = useAuth();
  const store = useBankingStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [location, setLocation] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Baseline snapshot for dirty-state detection
  const [initialSnapshot, setInitialSnapshot] = useState({
    name: '',
    jobTitle: '',
    phone: '',
    department: '',
    location: '',
    avatarUrl: undefined as string | undefined,
  });

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [resetLinkSent, setResetLinkSent] = useState(false);

  // Security state
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);

  const staffMatch = session
    ? store.staffMembers.find(
        (m) =>
          m.id === session.user.id ||
          (session.user.email && m.email.toLowerCase() === session.user.email.toLowerCase())
      )
    : undefined;

  useEffect(() => {
    if (!open || !session) return;
    const base = {
      name: session.user.name || staffMatch?.name || '',
      jobTitle: session.user.jobTitle || staffMatch?.jobTitle || '',
      phone: session.user.phone || staffMatch?.phone || '',
      department: session.user.department || staffMatch?.department || '',
      location: session.user.location || staffMatch?.location || '',
      avatarUrl: session.user.avatarUrl || staffMatch?.avatarUrl,
    };
    setInitialSnapshot(base);
    setName(base.name);
    setJobTitle(base.jobTitle);
    setPhone(base.phone);
    setDepartment(base.department);
    setLocation(base.location);
    setAvatarUrl(base.avatarUrl);
    setAvatarError(null);
    setIsDraggingAvatar(false);
    setProfileSaved(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPw(false);
    setShowNewPw(false);
    setShowConfirmPw(false);
    setPasswordError(null);
    setPasswordNotice(null);
    setResetLinkSent(false);
    setSecurityNotice(null);
    setTab('profile');
  }, [open, session?.user.id, session?.user.email]);

  useEffect(() => {
    if (!open) {
      setExpandedWorkspace(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expandedWorkspace) {
        setExpandedWorkspace(false);
      } else {
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, expandedWorkspace, onClose]);

  const isDirty = useMemo(
    () =>
      name !== initialSnapshot.name ||
      jobTitle !== initialSnapshot.jobTitle ||
      phone !== initialSnapshot.phone ||
      department !== initialSnapshot.department ||
      location !== initialSnapshot.location ||
      avatarUrl !== initialSnapshot.avatarUrl,
    [name, jobTitle, phone, department, location, avatarUrl, initialSnapshot]
  );

  const pwStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const passwordsMatch = newPassword.length > 0 && confirmPassword.length > 0 && newPassword === confirmPassword;

  if (!session || typeof document === 'undefined') return null;

  const initials = (name || session.user.name || 'OR')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const roleLabel = ROLE_META[session.role]?.label || session.role.replace(/_/g, ' ');
  const mfaEnabled = session.user.mfaEnabled ?? staffMatch?.mfaEnabled ?? true;
  const activeSessions = staffMatch?.activeSessions ?? 1;

  const processAvatarFile = (file?: File) => {
    setAvatarError(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setAvatarError('Choose a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError('Image must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
        setProfileSaved(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    processAvatarFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleAvatarDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingAvatar(false);
    processAvatarFile(e.dataTransfer.files?.[0]);
  };

  const handleResetProfile = () => {
    setName(initialSnapshot.name);
    setJobTitle(initialSnapshot.jobTitle);
    setPhone(initialSnapshot.phone);
    setDepartment(initialSnapshot.department);
    setLocation(initialSnapshot.location);
    setAvatarUrl(initialSnapshot.avatarUrl);
    setAvatarError(null);
    setProfileSaved(false);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    const patch = {
      name: cleanName,
      avatarUrl,
      jobTitle: jobTitle.trim() || undefined,
      phone: phone.trim() || undefined,
      department: department.trim() || undefined,
      location: location.trim() || undefined,
    };

    updateProfile(patch);
    bankingActions.updateStaffProfile(
      { id: session.user.id, email: session.user.email },
      patch,
      cleanName,
      session.role,
      'PROFILE_UPDATED'
    );
    setInitialSnapshot({
      name: cleanName,
      jobTitle: jobTitle.trim(),
      phone: phone.trim(),
      department: department.trim(),
      location: location.trim(),
      avatarUrl,
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2600);
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);

    if (!currentPassword.trim()) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 10) {
      setPasswordError('New password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    bankingActions.updateStaffProfile(
      { id: session.user.id, email: session.user.email },
      {},
      session.user.name,
      session.role,
      'PASSWORD_CHANGED'
    );
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordNotice('Password updated.');
  };

  const handleSendResetLink = () => {
    setPasswordError(null);
    bankingActions.updateStaffProfile(
      { id: session.user.id, email: session.user.email },
      {},
      session.user.name,
      session.role,
      'PASSWORD_RESET_LINK_SENT'
    );
    setResetLinkSent(true);
    setPasswordNotice(`Reset link sent to ${session.user.email}.`);
  };

  const handleToggleMfa = () => {
    const next = !mfaEnabled;
    updateProfile({ mfaEnabled: next });
    bankingActions.updateStaffProfile(
      { id: session.user.id, email: session.user.email },
      { mfaEnabled: next },
      session.user.name,
      session.role,
      next ? 'MFA_ENABLED' : 'MFA_DISABLED'
    );
    setSecurityNotice(next ? 'Two-factor authentication is now on.' : 'Two-factor authentication is now off.');
  };

  const handleSignOutOtherSessions = () => {
    bankingActions.updateStaffProfile(
      { id: session.user.id, email: session.user.email },
      { activeSessions: 1 },
      session.user.name,
      session.role,
      'OTHER_SESSIONS_SIGNED_OUT'
    );
    setSecurityNotice('Signed out all other devices.');
  };

  const navItems: { id: SettingsTab; label: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'profile', label: 'Profile', description: 'Photo and details', icon: User },
    { id: 'password', label: 'Password', description: 'Update or reset', icon: KeyRound },
    { id: 'security', label: 'Security', description: '2FA and devices', icon: ShieldCheck },
  ];

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="profile-settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: ORBI_EASE }}
          className={clsx(
            'fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 backdrop-blur-[4px] overflow-y-auto',
            expandedWorkspace ? 'p-0' : 'p-4 sm:p-6'
          )}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="profile-settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Account settings"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={ORBI_SPRING}
            className={clsx(
              'w-full my-auto bg-[var(--color-orbi-surface)] shadow-2xl flex flex-col overflow-hidden transition-[max-width,max-height,border-radius] duration-200',
              expandedWorkspace
                ? 'max-w-none h-screen max-h-screen rounded-none border-0'
                : 'max-w-[820px] max-h-[88vh] rounded-2xl border border-[var(--color-orbi-border)]'
            )}
          >
          {/* Top Modal Header */}
          <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] flex items-center justify-between gap-4 shrink-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--color-orbi-text)]">
              Account settings
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setExpandedWorkspace((v) => !v)}
                title={expandedWorkspace ? 'Exit full screen (Esc)' : 'Expand workspace'}
                aria-label={expandedWorkspace ? 'Exit full screen' : 'Expand workspace'}
                className={clsx(
                  'hidden sm:inline-flex p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]',
                  expandedWorkspace
                    ? 'bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)]'
                    : 'text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]'
                )}
              >
                {expandedWorkspace ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]"
                aria-label="Close account settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col sm:flex-row min-h-0">
            {/* Left Navigation Rail (Desktop) / Top Tabs (Mobile) */}
            <aside className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50 flex flex-col">
              {/* Compact Identity Block */}
              <div className="hidden sm:flex flex-col items-center text-center px-5 pt-6 pb-5 border-b border-[var(--color-orbi-border)]">
                <div className="w-16 h-16 rounded-full overflow-hidden bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-lg font-semibold ring-2 ring-[var(--color-orbi-border)]">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={name || session.user.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="mt-3 text-sm font-semibold text-[var(--color-orbi-text)] truncate w-full">
                  {name.trim() || session.user.name}
                </div>
                <div className="text-xs text-[var(--color-orbi-text-muted)] truncate w-full mt-0.5">
                  {roleLabel}
                </div>
                <div className="text-[11px] text-[var(--color-orbi-text-muted)]/80 truncate w-full mt-0.5">
                  {session.user.email}
                </div>
              </div>

              <nav className="flex sm:flex-col gap-1 p-2.5 sm:p-3 overflow-x-auto sm:overflow-visible" aria-label="Account sections">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={clsx(
                        'relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]',
                        active
                          ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-accent)] shadow-xs border border-[var(--color-orbi-border)]'
                          : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] border border-transparent'
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight">{item.label}</div>
                        <div className="hidden sm:block text-[11px] text-[var(--color-orbi-text-muted)] font-normal leading-tight mt-0.5">
                          {item.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </nav>
            </aside>

            {/* Right Content Pane */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                {tab === 'profile' && (
                  <motion.form
                    key="tab-profile"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    onSubmit={handleSaveProfile}
                    className="space-y-6"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Profile</h3>
                      <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                        Update your photo and contact details shown across the console.
                      </p>
                    </div>

                    {/* Interactive Avatar Dropzone */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingAvatar(true);
                      }}
                      onDragLeave={() => setIsDraggingAvatar(false)}
                      onDrop={handleAvatarDrop}
                      className={clsx(
                        'flex flex-col sm:flex-row sm:items-center gap-4 pb-6 border-b border-[var(--color-orbi-border)] rounded-xl transition-colors',
                        isDraggingAvatar && 'bg-[var(--color-orbi-accent-glow)] ring-2 ring-dashed ring-[var(--color-orbi-accent)] p-3 -m-3 mb-3'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="group relative w-[72px] h-[72px] rounded-full overflow-hidden bg-[var(--color-orbi-accent-glow)] text-[var(--color-orbi-accent)] flex items-center justify-center text-xl font-semibold ring-2 ring-[var(--color-orbi-border)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]"
                        aria-label="Change profile photo"
                      >
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={name || session.user.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                        <span className="absolute inset-0 bg-slate-950/55 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                          <Camera className="w-4 h-4" />
                          <span className="text-[10px] font-medium mt-0.5">Edit</span>
                        </span>
                      </button>

                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Upload photo
                          </button>
                          {avatarUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvatarUrl(undefined);
                                setProfileSaved(false);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          )}
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleAvatarUpload}
                            className="hidden"
                          />
                        </div>
                        <p className="text-xs text-[var(--color-orbi-text-muted)]">
                          PNG, JPG, or WebP · Max 2 MB · Drag an image here to replace
                        </p>
                        {avatarError && (
                          <p className="text-xs text-[var(--color-orbi-danger)]" role="alert">
                            {avatarError}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Details Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor="profile-name" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Display name
                        </label>
                        <input
                          id="profile-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            setProfileSaved(false);
                          }}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="profile-email" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          User name
                        </label>
                        <div className="relative">
                          <input
                            id="profile-email"
                            type="text"
                            disabled
                            value={session.user.email}
                            className="w-full h-10 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] pl-3.5 pr-9 text-sm text-[var(--color-orbi-text-muted)] cursor-not-allowed"
                          />
                          <Lock className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)]/70 absolute right-3 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="profile-title" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Job title
                        </label>
                        <input
                          id="profile-title"
                          type="text"
                          value={jobTitle}
                          onChange={(e) => {
                            setJobTitle(e.target.value);
                            setProfileSaved(false);
                          }}
                          placeholder="Head of Operations"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="profile-phone" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Phone number
                        </label>
                        <input
                          id="profile-phone"
                          type="tel"
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            setProfileSaved(false);
                          }}
                          placeholder="+255 700 000 000"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="profile-dept" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Department
                        </label>
                        <input
                          id="profile-dept"
                          type="text"
                          value={department}
                          onChange={(e) => {
                            setDepartment(e.target.value);
                            setProfileSaved(false);
                          }}
                          placeholder="Operations"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="profile-location" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Location
                        </label>
                        <input
                          id="profile-location"
                          type="text"
                          value={location}
                          onChange={(e) => {
                            setLocation(e.target.value);
                            setProfileSaved(false);
                          }}
                          placeholder="Dar es Salaam, TZ"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    {/* Action Footer */}
                    <div className="pt-5 border-t border-[var(--color-orbi-border)] flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs min-h-[20px] flex items-center gap-1.5">
                        {profileSaved ? (
                          <span className="inline-flex items-center gap-1.5 text-[var(--color-orbi-success)] font-medium">
                            <Check className="w-3.5 h-3.5" />
                            Changes saved
                          </span>
                        ) : isDirty ? (
                          <span className="text-[var(--color-orbi-warning)] font-medium">Unsaved changes</span>
                        ) : (
                          <span className="text-[var(--color-orbi-text-muted)]">All changes saved</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {isDirty && (
                          <button
                            type="button"
                            onClick={handleResetProfile}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border)] text-xs font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reset
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={!isDirty || !name.trim()}
                          className={clsx(
                            'px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]',
                            isDirty && name.trim()
                              ? 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-white'
                              : 'bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                          )}
                        >
                          Save changes
                        </button>
                      </div>
                    </div>
                  </motion.form>
                )}

                {tab === 'password' && (
                  <motion.div
                    key="tab-password"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="space-y-6"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Password</h3>
                      <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                        Use at least 10 characters with letters, numbers, and a symbol.
                      </p>
                    </div>

                    <form onSubmit={handleChangePassword} className="space-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor="pw-current" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                          Current password
                        </label>
                        <div className="relative">
                          <input
                            id="pw-current"
                            type={showCurrentPw ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className={clsx(INPUT_CLASS, 'pr-10')}
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPw((v) => !v)}
                            aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
                          >
                            {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="pw-new" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                            New password
                          </label>
                          <div className="relative">
                            <input
                              id="pw-new"
                              type={showNewPw ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className={clsx(INPUT_CLASS, 'pr-10')}
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPw((v) => !v)}
                              aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
                            >
                              {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="pw-confirm" className="text-xs font-medium text-[var(--color-orbi-text-secondary)]">
                            Confirm new password
                          </label>
                          <div className="relative">
                            <input
                              id="pw-confirm"
                              type={showConfirmPw ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className={clsx(INPUT_CLASS, 'pr-10')}
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPw((v) => !v)}
                              aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
                            >
                              {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Password Strength Meter */}
                      {newPassword.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((step) => (
                              <div
                                key={step}
                                className={clsx(
                                  'h-1.5 rounded-full transition-colors duration-200',
                                  step <= pwStrength.score
                                    ? pwStrength.colorClass
                                    : 'bg-[var(--color-orbi-border)]'
                                )}
                              />
                            ))}
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--color-orbi-text-muted)]">
                              Strength: <span className="font-medium text-[var(--color-orbi-text)]">{pwStrength.label}</span>
                            </span>
                            {confirmPassword.length > 0 && (
                              <span
                                className={clsx(
                                  'font-medium',
                                  passwordsMatch
                                    ? 'text-[var(--color-orbi-success)]'
                                    : 'text-[var(--color-orbi-danger)]'
                                )}
                              >
                                {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {passwordError && (
                        <p className="text-xs text-[var(--color-orbi-danger)] font-medium" role="alert">
                          {passwordError}
                        </p>
                      )}
                      {passwordNotice && (
                        <p className="text-xs text-[var(--color-orbi-success)] font-medium inline-flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          {passwordNotice}
                        </p>
                      )}

                      <div className="flex items-center justify-end pt-1">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]"
                        >
                          Update password
                        </button>
                      </div>
                    </form>

                    <div className="pt-6 border-t border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--color-orbi-text)]">Forgot your password?</div>
                        <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                          Send a password reset link to {session.user.email}.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleSendResetLink}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] hover:bg-[var(--color-orbi-surface-hover)] text-xs font-medium text-[var(--color-orbi-text)] transition-colors whitespace-nowrap shrink-0"
                      >
                        {resetLinkSent ? <Check className="w-3.5 h-3.5 text-[var(--color-orbi-success)]" /> : <Mail className="w-3.5 h-3.5" />}
                        {resetLinkSent ? 'Resend link' : 'Send reset link'}
                      </button>
                    </div>
                  </motion.div>
                )}

                {tab === 'security' && (
                  <motion.div
                    key="tab-security"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: ORBI_EASE }}
                    className="space-y-6"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--color-orbi-text)]">Security</h3>
                      <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                        Manage sign-in verification and active devices.
                      </p>
                    </div>

                    {securityNotice && (
                      <div className="rounded-xl border border-[var(--color-orbi-success)]/30 bg-[var(--color-orbi-success)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--color-orbi-success)] flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        {securityNotice}
                      </div>
                    )}

                    {/* Two-Factor Row */}
                    <div className="py-4 border-y border-[var(--color-orbi-border)] flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[var(--color-orbi-text-secondary)] shrink-0">
                          <Smartphone className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--color-orbi-text)]">
                            Two-factor authentication
                          </div>
                          <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">
                            {mfaEnabled ? 'On · Verification code required at sign-in.' : 'Off · Recommended for account protection.'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={mfaEnabled}
                        aria-label="Toggle two-factor authentication"
                        onClick={handleToggleMfa}
                        className={clsx(
                          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-orbi-accent)]',
                          mfaEnabled ? 'bg-[var(--color-orbi-accent)]' : 'bg-[var(--color-orbi-border-strong)]'
                        )}
                      >
                        <span
                          className={clsx(
                            'inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-200',
                            mfaEnabled ? 'translate-x-6' : 'translate-x-1'
                          )}
                        />
                      </button>
                    </div>

                    {/* Active Sessions Row */}
                    <div className="pb-4 border-b border-[var(--color-orbi-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] flex items-center justify-center text-[var(--color-orbi-text-secondary)] shrink-0">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--color-orbi-text)]">
                            Active sessions
                          </div>
                          <div className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5 tabular-nums">
                            {activeSessions === 1
                              ? '1 device signed in (this session).'
                              : `${activeSessions} devices signed in.`}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleSignOutOtherSessions}
                        disabled={activeSessions <= 1}
                        className={clsx(
                          'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                          activeSessions > 1
                            ? 'border-[var(--color-orbi-danger)]/40 text-[var(--color-orbi-danger)] hover:bg-[var(--color-orbi-danger)]/10'
                            : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] cursor-not-allowed'
                        )}
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign out other devices
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

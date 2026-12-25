import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Mail,
} from 'lucide-react';
import loginArchitectureImg from '../assets/images/orbi_login_architecture_1797836135691.jpg';
import { useAuth } from '../lib/auth';
import { useBankingStore } from '../lib/bankingStore';
import { useBranchStore } from '../lib/branchStore';
import { useTheme } from '../lib/theme';
import { getPermissionsForRole, ROLE_META } from '../lib/rbac';
import { ORBI_EASE, OrbiLogoMark } from './ui/Motion';
import { useActiveLoginAnnouncements } from '../lib/loginAnnouncements';
import type { PortalAnnouncement } from '../types';

type AuthView = 'signin' | 'forgot' | 'reset-sent';

function deriveDisplayName(username: string): string {
  const local = username.split('@')[0] || username;
  const cleaned = local
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
  return cleaned || ROLE_META.SUPER_ADMIN.ownerName;
}

interface TypewriterTextProps {
  text: string;
  speedMs?: number;
  delayMs?: number;
  showCursor?: boolean;
  cursorClassName?: string;
}

function TypewriterText({
  text,
  speedMs = 36,
  delayMs = 200,
  showCursor = true,
  cursorClassName = 'bg-current',
}: TypewriterTextProps) {
  const prefersReducedMotion = useReducedMotion();
  const [count, setCount] = useState(() => (prefersReducedMotion ? text.length : 0));
  const [done, setDone] = useState(() => Boolean(prefersReducedMotion));

  useEffect(() => {
    if (prefersReducedMotion) {
      setCount(text.length);
      setDone(true);
      return;
    }

    setCount(0);
    setDone(false);
    let charIndex = 0;
    let intervalId: number | undefined;

    const timeoutId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        charIndex += 1;
        setCount(charIndex);
        if (charIndex >= text.length) {
          if (intervalId) window.clearInterval(intervalId);
          setDone(true);
        }
      }, speedMs);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [text, speedMs, delayMs, prefersReducedMotion]);

  return (
    <span aria-label={text} className="inline">
      <span aria-hidden="true">{text.slice(0, count)}</span>
      {showCursor && !prefersReducedMotion && (
        <motion.span
          aria-hidden="true"
          initial={{ opacity: 0.9 }}
          animate={{ opacity: done ? 0 : [1, 0, 1] }}
          transition={
            done
              ? { duration: 0.45, delay: 0.5, ease: ORBI_EASE }
              : { duration: 0.72, repeat: Infinity, ease: 'linear' }
          }
          className={`inline-block w-[2px] h-[0.88em] align-[-0.1em] ml-1 rounded-full ${cursorClassName}`}
        />
      )}
    </span>
  );
}

type PortalPosterSlide = Pick<PortalAnnouncement, 'id' | 'label' | 'headline' | 'body' | 'meta' | 'author'>;

interface PosterShowcaseProps {
  slides: PortalPosterSlide[];
}

function getSlideHoldMs(slide: PortalPosterSlide, slides: PortalPosterSlide[]): number {
  const MIN_HOLD_MS = 6000;
  const MAX_HOLD_MS = 8000;
  const getLen = (s: PortalPosterSlide) => s.headline.trim().length + s.body.trim().length;
  const lengths = slides.map(getLen);
  const minLen = Math.min(...lengths);
  const maxLen = Math.max(...lengths);
  if (maxLen === minLen) return 7000;
  const ratio = (getLen(slide) - minLen) / (maxLen - minLen);
  return Math.round(MIN_HOLD_MS + ratio * (MAX_HOLD_MS - MIN_HOLD_MS));
}

function PosterShowcase({ slides }: PosterShowcaseProps) {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<'typing-title' | 'typing-body' | 'holding'>(() =>
    prefersReducedMotion ? 'holding' : 'typing-title'
  );
  const [titleCount, setTitleCount] = useState(() => (prefersReducedMotion ? slides[0].headline.length : 0));
  const [bodyCount, setBodyCount] = useState(() => (prefersReducedMotion ? slides[0].body.length : 0));

  const activeSlide = slides[index] || slides[0];
  const activeHoldMs = getSlideHoldMs(activeSlide, slides);

  const goToSlide = (nextIdx: number) => {
    const normalized = (nextIdx + slides.length) % slides.length;
    setIndex(normalized);
    if (prefersReducedMotion) {
      setTitleCount(slides[normalized].headline.length);
      setBodyCount(slides[normalized].body.length);
      setPhase('holding');
    } else {
      setTitleCount(0);
      setBodyCount(0);
      setPhase('typing-title');
    }
  };

  useEffect(() => {
    if (prefersReducedMotion) {
      setTitleCount(activeSlide.headline.length);
      setBodyCount(activeSlide.body.length);
      setPhase('holding');
      return;
    }

    let timer: number | undefined;

    if (phase === 'typing-title') {
      if (titleCount < activeSlide.headline.length) {
        timer = window.setTimeout(() => setTitleCount((c) => c + 1), 40);
      } else {
        timer = window.setTimeout(() => setPhase('typing-body'), 180);
      }
    } else if (phase === 'typing-body') {
      if (bodyCount < activeSlide.body.length) {
        timer = window.setTimeout(() => setBodyCount((c) => Math.min(activeSlide.body.length, c + 2)), 18);
      } else {
        setPhase('holding');
      }
    } else if (phase === 'holding' && !paused) {
      timer = window.setTimeout(() => {
        goToSlide(index + 1);
      }, activeHoldMs);
    }

    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [phase, titleCount, bodyCount, activeSlide, activeHoldMs, paused, index, prefersReducedMotion]);

  const titleTyping = !prefersReducedMotion && phase === 'typing-title';
  const bodyTyping = !prefersReducedMotion && phase === 'typing-body';

  return (
    <div
      className="relative z-10 w-full max-w-[500px] my-auto pt-10"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activeSlide.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.42, ease: ORBI_EASE }}
          className="space-y-5"
        >
          {/* Quiet category eyebrow */}
          <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-orange-200/95">
            <span className="w-5 h-[2px] rounded-full bg-[#F97316]" />
            <span>{activeSlide.label}</span>
          </div>

          {/* Headline with writing animation */}
          <h1 className="text-[clamp(2.1rem,3.1vw,2.85rem)] font-semibold leading-[1.09] tracking-[-0.03em] text-white min-h-[2.2em] flex items-end">
            <span aria-label={activeSlide.headline} className="inline">
              <span aria-hidden="true">{activeSlide.headline.slice(0, titleCount)}</span>
              {titleTyping && (
                <motion.span
                  aria-hidden="true"
                  animate={{ opacity: [1, 0, 1] }}
                  transition={{ duration: 0.68, repeat: Infinity, ease: 'linear' }}
                  className="inline-block w-[2px] h-[0.86em] align-[-0.08em] ml-1 rounded-full bg-sky-300"
                />
              )}
            </span>
          </h1>

          {/* Announcement body with writing animation */}
          <p className="text-[15.5px] leading-[1.65] text-slate-200/90 max-w-[44ch] min-h-[4.95em]">
            <span aria-label={activeSlide.body} className="inline">
              <span aria-hidden="true">{activeSlide.body.slice(0, bodyCount)}</span>
              {bodyTyping && (
                <motion.span
                  aria-hidden="true"
                  animate={{ opacity: [1, 0, 1] }}
                  transition={{ duration: 0.68, repeat: Infinity, ease: 'linear' }}
                  className="inline-block w-[2px] h-[0.9em] align-[-0.12em] ml-1 rounded-full bg-slate-200/80"
                />
              )}
            </span>
          </p>

          {/* Staff / Poster Author Avatar Attribution */}
          <div className="pt-3 flex items-center gap-3.5">
            {activeSlide.author.avatarUrl ? (
              <img
                src={activeSlide.author.avatarUrl}
                alt={activeSlide.author.name}
                className="w-11 h-11 rounded-full object-cover ring-2 ring-white/25 shrink-0"
              />
            ) : (
              <div
                className={`w-11 h-11 rounded-full bg-gradient-to-br ${activeSlide.author.avatarClass} ring-2 ring-white/20 flex items-center justify-center text-xs font-bold tracking-wide text-white shadow-md shrink-0`}
              >
                {activeSlide.author.initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-white truncate">
                {activeSlide.author.name}
              </div>
              <div className="text-[12px] text-slate-300/82 truncate">
                {activeSlide.author.role} · {activeSlide.author.department}
              </div>
              <div className="text-[11px] text-sky-200/75 mt-0.5 truncate">
                {activeSlide.meta}
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Subtle Poster Controls */}
      <div className="mt-9 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-1 max-w-[200px]">
          {slides.map((s, i) => {
            const isActive = i === index;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToSlide(i)}
                aria-label={`View slide ${i + 1}: ${s.headline}`}
                className="group py-2 flex-1"
              >
                <span className="block h-[2px] w-full rounded-full bg-white/22 overflow-hidden">
                  <motion.span
                    key={`${s.id}-${isActive ? 'active' : 'idle'}-${paused ? 'paused' : 'run'}`}
                    initial={isActive && phase === 'holding' && !paused ? { scaleX: 0 } : { scaleX: isActive ? 1 : 0 }}
                    animate={
                      isActive
                        ? phase === 'holding' && !paused
                          ? { scaleX: 1 }
                          : { scaleX: phase === 'holding' ? 1 : 0.35 }
                        : { scaleX: 0 }
                    }
                    transition={
                      isActive && phase === 'holding' && !paused
                        ? { duration: activeHoldMs / 1000, ease: 'linear' }
                        : { duration: 0.25, ease: ORBI_EASE }
                    }
                    style={{ transformOrigin: 'left center' }}
                    className="block h-full w-full bg-white"
                  />
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-300/80 tabular-nums mr-1">
            0{index + 1} / 0{slides.length}
          </span>
          <button
            type="button"
            onClick={() => goToSlide(index - 1)}
            aria-label="Previous announcement"
            className="p-1.5 rounded-lg border border-white/18 text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => goToSlide(index + 1)}
            aria-label="Next announcement"
            className="p-1.5 rounded-lg border border-white/18 text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthPortal() {
  const { isBootstrapping, login, setSession } = useAuth();
  const bankingStore = useBankingStore();
  const branchStore = useBranchStore();
  const { theme, toggleTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const posterSlides = useActiveLoginAnnouncements();

  const [view, setView] = useState<AuthView>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetUsername, setResetUsername] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const authError = new URLSearchParams(window.location.search).get('auth_error');

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUsername = username.trim();
    if (!cleanedUsername) {
      setFormError('Please enter your corporate email.');
      return;
    }
    if (cleanedUsername.length < 2) {
      setFormError('Please enter a valid corporate email.');
      return;
    }
    if (!password.trim()) {
      setFormError('Please enter your password.');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    window.setTimeout(() => {
      const normalizedEmail = cleanedUsername.toLowerCase();
      const matchedStaff = bankingStore.staffMembers.find(
        (m) => m.email.toLowerCase() === normalizedEmail
      );
      if (matchedStaff && matchedStaff.status === 'SUSPENDED') {
        setIsSubmitting(false);
        setFormError('This operator account is suspended. Contact a Super Admin.');
        return;
      }
      const matchedAssignment = matchedStaff
        ? branchStore.workerAssignments.find(
            (w) => w.staffId === matchedStaff.id || w.staffEmail.toLowerCase() === normalizedEmail
          )
        : undefined;
      const assignedRole = matchedStaff?.role || ('SUPER_ADMIN' as const);
      setSession({
        token: 'orbi-session-token',
        role: assignedRole,
        permissions: matchedStaff?.accessGrants?.permissions || getPermissionsForRole(assignedRole),
        accessGrants: matchedStaff?.accessGrants,
        user: {
          id: matchedStaff?.id || `usr_${Math.random().toString(36).slice(2, 10)}`,
          email: matchedStaff?.email || cleanedUsername,
          name: matchedStaff?.name || deriveDisplayName(cleanedUsername),
          status: 'ACTIVE',
          department: matchedStaff?.department,
          departmentId: matchedAssignment?.departmentId,
          branchId: matchedAssignment?.branchId,
          location: matchedStaff?.location,
          jobTitle: matchedAssignment?.positionTitle,
          mfaEnabled: matchedStaff?.mfaEnabled,
        },
      });
    }, 420);
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = resetUsername.trim();
    if (!cleaned || cleaned.length < 2) {
      setFormError('Please enter a valid corporate email.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    window.setTimeout(() => {
      setIsSubmitting(false);
      setView('reset-sent');
    }, 360);
  };

  if (isBootstrapping) {
    return (
      <div className="min-h-screen bg-[var(--color-orbi-bg)] flex flex-col items-center justify-center gap-3 text-[var(--color-orbi-text-muted)]">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--color-orbi-accent)]" />
        <span className="text-sm font-medium tracking-tight">Securing your session…</span>
      </div>
    );
  }

  return (
    <main className="relative min-h-screen bg-[#06152B] overflow-hidden flex flex-col">
      {/* Full-Bleed Architectural Atrium Backdrop */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
        {!imageFailed ? (
          <motion.img
            src={loginArchitectureImg}
            alt="Frosted glass and slate stone banking atrium"
            onError={() => setImageFailed(true)}
            initial={{ scale: 1.05, x: -12, opacity: 0.9 }}
            animate={
              prefersReducedMotion
                ? { scale: 1.02, x: 0, opacity: 1 }
                : {
                    scale: [1.03, 1.08, 1.03],
                    x: [0, -16, 0],
                    opacity: 1,
                  }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.8, ease: ORBI_EASE }
                : {
                    opacity: { duration: 0.9, ease: ORBI_EASE },
                    scale: { duration: 24, repeat: Infinity, ease: 'easeInOut' },
                    x: { duration: 24, repeat: Infinity, ease: 'easeInOut' },
                  }
            }
            className="absolute inset-0 w-full h-full object-cover object-left lg:object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#041436] via-[#0B337A] to-[#051224]" />
        )}

        {/* Deep royal-navy architectural scrim */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#031336]/92 via-[#072663]/68 to-[#0B3887]/42" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#03102B]/88 via-transparent to-[#04173E]/48" />
      </div>

      {/* Sweeping Curved Wave Divider + ORBI Orange Ribbon (Desktop) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none select-none z-[1]"
      >
        <defs>
          <linearGradient id="orbi-orange-ribbon" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF7A00" />
            <stop offset="52%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
          <linearGradient id="orbi-wave-surface-light" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F8FBFF" stopOpacity="0.96" />
            <stop offset="55%" stopColor="#EEF5FF" stopOpacity="0.93" />
            <stop offset="100%" stopColor="#E1EEFF" stopOpacity="0.94" />
          </linearGradient>
          <linearGradient id="orbi-wave-surface-dark" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#08152B" stopOpacity="0.94" />
            <stop offset="55%" stopColor="#0A1B36" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#071327" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="orbi-wave-mist-light" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#60A5FA" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id="orbi-wave-mist-dark" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#0EA5E9" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#0F172A" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {/* Orange sweeping accent ribbon hugging the curved seam */}
        <path
          d="M 738 0 C 804 115, 868 245, 818 425 C 770 598, 692 745, 495 900 L 585 900 C 756 760, 822 608, 866 435 C 912 252, 866 118, 812 0 Z"
          fill="url(#orbi-orange-ribbon)"
        />

        {/* Soft translucent right wave surface */}
        <path
          d="M 800 0 C 858 118, 900 252, 856 435 C 812 608, 748 760, 560 900 L 1440 900 L 1440 0 Z"
          fill={theme === 'dark' ? 'url(#orbi-wave-surface-dark)' : 'url(#orbi-wave-surface-light)'}
        />

        {/* Layered ambient glass mist sweeping beneath the floating card */}
        <path
          d="M 1440 245 C 1220 315, 955 515, 742 745 C 675 818, 608 866, 540 900 L 1440 900 Z"
          fill={theme === 'dark' ? 'url(#orbi-wave-mist-dark)' : 'url(#orbi-wave-mist-light)'}
        />
        <path
          d="M 1440 0 L 1280 0 C 1235 90, 1185 170, 1440 295 Z"
          fill={theme === 'dark' ? 'rgba(59,130,246,0.08)' : 'rgba(147,197,253,0.22)'}
        />
      </svg>

      {/* Top Header Strip */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 lg:px-14 xl:px-16 pt-7 sm:pt-8">
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.55, delay: 0.1, ease: ORBI_EASE }}
          className="inline-flex items-end gap-3"
        >
          <OrbiLogoMark variant="white" className="h-8 sm:h-9 xl:h-10 drop-shadow-[0_2px_12px_rgba(0,0,0,0.3)]" />
          <span className="inline-flex items-center gap-3 mb-[3px] sm:mb-[4px] xl:mb-[5px]">
            <span aria-hidden="true" className="h-[16px] sm:h-[18px] xl:h-[20px] w-px bg-white/35 shrink-0" />
            <span className="text-[11px] sm:text-[12px] xl:text-[12.5px] font-semibold uppercase tracking-[0.16em] text-white/90 leading-none whitespace-nowrap drop-shadow-[0_1px_6px_rgba(0,0,0,0.35)]">
              Financial OS
            </span>
          </span>
        </motion.div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="p-2.5 rounded-xl bg-white/15 lg:bg-white/75 dark:lg:bg-white/10 hover:bg-white/25 lg:hover:bg-white dark:lg:hover:bg-white/18 border border-white/25 lg:border-slate-200/90 dark:lg:border-white/18 text-white lg:text-slate-700 dark:lg:text-white backdrop-blur-md shadow-sm transition-colors"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ rotate: -25, opacity: 0, scale: 0.8 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 25, opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.16, ease: ORBI_EASE }}
              className="block"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </header>

      {/* Main Split Content over Curved Canvas */}
      <div className="relative z-10 flex-1 grid lg:grid-cols-[1.06fr_0.94fr] items-center gap-8 xl:gap-12 px-6 sm:px-10 lg:px-14 xl:px-16 py-6 sm:py-8">
        {/* Left Rotating Poster / Staff Announcement Space */}
        <motion.aside
          initial={{ opacity: 0, x: -28 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.68, ease: ORBI_EASE }}
          className="hidden lg:flex flex-col justify-center min-w-0 max-w-[490px] xl:max-w-[520px] pr-2 text-white"
        >
        <PosterShowcase slides={posterSlides} />
        </motion.aside>

        {/* Right Floating Translucent Rounded Sign-In Card */}
        <section className="flex items-center justify-center lg:justify-end w-full">
          <motion.div
            initial={{ opacity: 0, x: 26, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            transition={{ duration: 0.62, delay: 0.12, ease: ORBI_EASE }}
            className="relative w-full max-w-[456px] overflow-hidden rounded-[28px] bg-white/30 dark:bg-[#0B1C36]/30 backdrop-blur-2xl backdrop-saturate-150 border border-white/55 dark:border-white/20 shadow-[0_26px_70px_-18px_rgba(11,55,130,0.22),0_4px_16px_rgba(15,23,42,0.05)] dark:shadow-[0_28px_80px_-18px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)] p-7 sm:p-9 xl:p-10 text-slate-900 dark:text-white"
          >
            {/* Subtle top glass specular highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/30 to-transparent"
            />
            <AnimatePresence mode="wait" initial={false}>
              {view === 'signin' && (
                <motion.div
                  key="signin-view"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: ORBI_EASE }}
                >
                  {/* Centered Shield Emblem & Heading */}
                  <div className="mb-7 text-center">
                    <motion.div
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.45, delay: 0.18, ease: ORBI_EASE }}
                      className="mx-auto mb-4 w-14 h-14 rounded-full bg-gradient-to-b from-blue-50 to-blue-100/90 dark:from-blue-500/20 dark:to-blue-600/10 ring-1 ring-blue-500/20 dark:ring-blue-400/25 shadow-[0_10px_24px_-8px_rgba(11,87,208,0.3)] flex items-center justify-center"
                    >
                      <div className="w-9 h-9 rounded-full bg-[#0B57D0] dark:bg-[#2563EB] flex items-center justify-center text-white shadow-sm">
                        <Lock className="w-4 h-4" />
                      </div>
                    </motion.div>
                    <h2 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] text-slate-900 dark:text-white leading-tight min-h-[1.2em]">
                      <TypewriterText
                        text="Sign in to your account"
                        speedMs={30}
                        delayMs={240}
                        cursorClassName="bg-[#0B57D0] dark:bg-[#60A5FA]"
                      />
                    </h2>
                    <motion.p
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: 0.65, ease: ORBI_EASE }}
                      className="mt-1.5 text-[13.5px] text-slate-600 dark:text-slate-300/85 leading-relaxed"
                    >
                      Secure access to your organization&rsquo;s financial workspace.
                    </motion.p>
                  </div>

                  {authError && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-5 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </motion.div>
                  )}

                  <form onSubmit={handleSignIn} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="orbi-username"
                        className="block text-[13px] font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        Corporate email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 dark:text-slate-300/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="orbi-username"
                          type="email"
                          autoComplete="username"
                          placeholder="name@company.com"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          className="w-full h-11 rounded-xl border border-slate-300/80 dark:border-white/20 bg-white/50 dark:bg-white/[0.08] backdrop-blur-sm pl-10 pr-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-500/80 dark:placeholder:text-slate-300/55 focus:outline-none focus:ring-2 focus:ring-[#0B57D0]/22 dark:focus:ring-[#60A5FA]/30 focus:border-[#0B57D0] dark:focus:border-[#60A5FA] transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="orbi-password"
                          className="block text-[13px] font-medium text-slate-800 dark:text-slate-200"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setResetUsername(username);
                            setView('forgot');
                          }}
                          className="text-xs font-medium text-[#0B57D0] dark:text-[#60A5FA] hover:text-[#083B82] dark:hover:text-[#93C5FD] transition-colors"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-500 dark:text-slate-300/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="orbi-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          className="w-full h-11 rounded-xl border border-slate-300/80 dark:border-white/20 bg-white/50 dark:bg-white/[0.08] backdrop-blur-sm pl-10 pr-11 text-sm text-slate-900 dark:text-white placeholder:text-slate-500/80 dark:placeholder:text-slate-300/55 focus:outline-none focus:ring-2 focus:ring-[#0B57D0]/22 dark:focus:ring-[#60A5FA]/30 focus:border-[#0B57D0] dark:focus:border-[#60A5FA] transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300/80 hover:text-slate-900 dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2 transition-colors"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {formError && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-xs font-medium text-red-700 dark:text-red-300 flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{formError}</span>
                      </motion.p>
                    )}

                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.99 }}
                      disabled={isSubmitting}
                      className="w-full h-11 mt-1 rounded-xl bg-gradient-to-r from-[#0B57D0] to-[#083B82] hover:from-[#0A4CB8] hover:to-[#062F6A] dark:from-[#2563EB] dark:to-[#1D4ED8] dark:hover:from-[#1D4ED8] dark:hover:to-[#1E40AF] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_12px_24px_-8px_rgba(11,74,162,0.52)] transition-all disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Signing in…</span>
                        </>
                      ) : (
                        <>
                          <span>Sign in</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </motion.button>
                  </form>

                  <div className="relative my-5 flex items-center">
                    <div className="w-full border-t border-slate-200/90 dark:border-white/14" />
                    <span className="shrink-0 px-3 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-300/75">
                      or
                    </span>
                    <div className="w-full border-t border-slate-200/90 dark:border-white/14" />
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.99 }}
                    onClick={login}
                    className="w-full h-11 rounded-xl border border-slate-300/85 dark:border-white/20 bg-white/40 dark:bg-white/[0.06] hover:bg-white/65 dark:hover:bg-white/[0.12] backdrop-blur-sm text-slate-800 dark:text-white text-sm font-medium flex items-center justify-center gap-2.5 transition-colors"
                  >
                    <KeyRound className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                    <span>Continue with Single Sign-On</span>
                  </motion.button>

                  <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-300/82 flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Protected by enterprise-grade access controls.</span>
                  </p>
                </motion.div>
              )}

              {view === 'forgot' && (
                <motion.div
                  key="forgot-view"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: ORBI_EASE }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setView('signin');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300/85 hover:text-slate-900 dark:hover:text-white mb-6 transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to sign in
                  </button>

                  <div className="mb-7">
                    <h2 className="text-[26px] font-semibold tracking-[-0.025em] text-slate-900 dark:text-white leading-tight">
                      Reset password
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/85 leading-relaxed">
                      Enter your corporate email and we will send recovery instructions.
                    </p>
                  </div>

                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-5">
                    <div>
                      <label
                        htmlFor="orbi-reset-username"
                        className="block text-[13px] font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        Corporate email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 dark:text-slate-300/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="orbi-reset-username"
                          type="email"
                          autoComplete="username"
                          placeholder="name@company.com"
                          value={resetUsername}
                          onChange={(e) => {
                            setResetUsername(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          className="w-full h-11 rounded-xl border border-slate-300/80 dark:border-white/20 bg-white/50 dark:bg-white/[0.08] backdrop-blur-sm pl-10 pr-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-500/80 dark:placeholder:text-slate-300/55 focus:outline-none focus:ring-2 focus:ring-[#0B57D0]/22 dark:focus:ring-[#60A5FA]/30 focus:border-[#0B57D0] dark:focus:border-[#60A5FA] transition-all"
                        />
                      </div>
                    </div>

                    {formError && (
                      <p className="text-xs font-medium text-red-700 dark:text-red-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{formError}</span>
                      </p>
                    )}

                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.99 }}
                      disabled={isSubmitting}
                      className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B57D0] to-[#083B82] hover:from-[#0A4CB8] hover:to-[#062F6A] dark:from-[#2563EB] dark:to-[#1D4ED8] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_12px_24px_-8px_rgba(11,74,162,0.52)] transition-all disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending…</span>
                        </>
                      ) : (
                        <>
                          <span>Send recovery link</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </motion.button>
                  </form>
                </motion.div>
              )}

              {view === 'reset-sent' && (
                <motion.div
                  key="reset-sent-view"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: ORBI_EASE }}
                  className="text-center space-y-5"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/14 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">
                      Check your inbox
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/85 leading-relaxed">
                      If an account matches <span className="font-medium text-slate-900 dark:text-white">{resetUsername}</span>, a password recovery link has been sent.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView('signin')}
                    className="w-full h-11 rounded-xl border border-slate-300/85 dark:border-white/20 bg-white/40 dark:bg-white/[0.06] hover:bg-white/65 dark:hover:bg-white/[0.12] text-sm font-medium text-slate-900 dark:text-white transition-colors"
                  >
                    Return to sign in
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </section>
      </div>

      {/* Unified Minimal Enterprise Footer */}
      <footer className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-6 sm:px-10 lg:px-14 xl:px-16 py-5 text-[12px] tracking-[0.02em]">
        <div className="text-slate-200/85">
          ORBI Financial OS <span className="mx-2 text-white/35">|</span> Enterprise Edition
        </div>
        <div className="flex items-center gap-4 text-slate-200/85 lg:text-slate-600 dark:lg:text-slate-300/85">
          <span>© 2026 ORBI Financial OS</span>
          <span className="text-white/30 lg:text-slate-300 dark:lg:text-white/25">|</span>
          <button
            type="button"
            onClick={() => setShowPrivacy(true)}
            className="text-[12px] text-slate-200/85 lg:text-slate-700 dark:lg:text-slate-200/85 hover:text-white lg:hover:text-[#0B57D0] dark:lg:hover:text-white transition-colors"
          >
            Privacy
          </button>
        </div>
      </footer>

      {/* Lightweight Privacy Notice Dialog */}
      <AnimatePresence>
        {showPrivacy && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowPrivacy(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Privacy Notice"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 6 }}
              transition={{ duration: 0.18, ease: ORBI_EASE }}
              className="w-full max-w-md rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-6 shadow-2xl space-y-3"
            >
              <h3 className="text-base font-semibold text-[var(--color-orbi-text)]">Privacy &amp; Access Notice</h3>
              <p className="text-xs leading-relaxed text-[var(--color-orbi-text-muted)]">
                Access to ORBI Financial OS is restricted to authorized personnel. Authentication attempts, session metadata, and operational actions are logged for security, compliance, and audit accountability.
              </p>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPrivacy(false)}
                  className="px-4 py-2 rounded-lg bg-[#0B4AA2] hover:bg-[#083B82] text-xs font-medium text-white transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

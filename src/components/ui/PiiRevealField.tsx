import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../lib/auth';
import { canViewRawPiiByDefault } from '../../lib/rbac';
import { logPiiReveal } from '../../lib/securityControls';

interface PiiRevealFieldProps {
  value: string;
  maskedValue: string;
  fieldLabel: string;
  targetId: string;
  className?: string;
  icon?: React.ReactNode;
}

/**
 * Masked-by-default PII display with audited click-to-reveal.
 * Non-privileged roles see the masked value until explicitly revealed; every reveal
 * logs a tamper-evident PII_REVEALED event and auto-remasks after 30 seconds.
 */
export function PiiRevealField({
  value,
  maskedValue,
  fieldLabel,
  targetId,
  className,
  icon,
}: PiiRevealFieldProps) {
  const { session } = useAuth();
  const role = session?.role;
  const actor = session?.user?.name || session?.user?.email || 'Operator';
  const defaultVisible = canViewRawPiiByDefault(role);

  const [revealed, setRevealed] = useState(defaultVisible);

  useEffect(() => {
    setRevealed(defaultVisible);
  }, [defaultVisible, targetId]);

  useEffect(() => {
    if (!revealed || defaultVisible) return;
    const timer = window.setTimeout(() => setRevealed(false), 30_000);
    return () => window.clearTimeout(timer);
  }, [revealed, defaultVisible]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!revealed) {
      logPiiReveal({
        actor,
        role: role || 'UNKNOWN',
        field: fieldLabel,
        targetId,
      });
      setRevealed(true);
    } else {
      setRevealed(false);
    }
  };

  return (
    <span className={clsx('inline-flex items-center gap-1.5 min-w-0', className)}>
      {icon}
      <span className={clsx('truncate', !revealed && 'font-mono text-[11px] text-[var(--color-orbi-text-muted)]')}>
        {revealed ? value : maskedValue}
      </span>
      <button
        type="button"
        onClick={handleToggle}
        title={
          revealed
            ? `Mask ${fieldLabel}`
            : `Reveal ${fieldLabel} (logged to audit trail; auto-remasks in 30s)`
        }
        className="inline-flex items-center justify-center p-0.5 rounded text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-accent)] transition-colors shrink-0"
      >
        {revealed ? (
          <EyeOff className="w-3 h-3" />
        ) : defaultVisible ? (
          <Eye className="w-3 h-3" />
        ) : (
          <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
        )}
      </button>
    </span>
  );
}

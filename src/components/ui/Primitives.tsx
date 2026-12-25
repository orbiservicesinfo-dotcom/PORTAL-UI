import React, { useId, useState } from 'react';
import { Check, Copy, Download, Lock, Search, ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import clsx from 'clsx';
import { ORBI_EASE, ORBI_SPRING } from './Motion';
import { getGlobalCsvContext, logExportEvent } from '../../lib/securityControls';

export function formatMoney(amount: number, currency = 'USD', compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase().slice(0, 3),
      notation: compact ? 'compact' : 'standard',
      minimumFractionDigits: compact ? 1 : 2,
      maximumFractionDigits: compact ? 2 : 2,
    }).format(safe);
  } catch {
    return `${currency.toUpperCase()} ${safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const absMin = Math.floor(Math.abs(diffMs) / 60000);
  if (absMin < 1) return 'Just now';
  if (absMin < 60) return diffMs >= 0 ? `${absMin}m ago` : `in ${absMin}m`;
  const absHr = Math.floor(absMin / 60);
  if (absHr < 24) return diffMs >= 0 ? `${absHr}h ago` : `in ${absHr}h`;
  const absDay = Math.floor(absHr / 24);
  return diffMs >= 0 ? `${absDay}d ago` : `in ${absDay}d`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface CsvAuditContext {
  actor?: string;
  role?: string;
  allowed?: boolean;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | undefined)[][],
  audit?: CsvAuditContext
) {
  const globalCtx = getGlobalCsvContext();
  const actor = audit?.actor || globalCtx?.actor || 'Portal Operator';
  const role = audit?.role || globalCtx?.role || 'STAFF';
  const allowed = audit?.allowed !== undefined ? audit.allowed : globalCtx ? globalCtx.allowed : true;

  if (!allowed) {
    logExportEvent({ actor, role, filename, rowCount: 0, blocked: true });
    return;
  }

  const escape = (val: string | number | undefined) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const ts = new Date().toISOString();
  const watermarkRow = `# EXPORT_WATERMARK | file=${filename} | actor=${actor} | role=${role} | rows=${rows.length} | exported_at=${ts}`;
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
    '',
    escape(watermarkRow),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);

  logExportEvent({ actor, role, filename, rowCount: rows.length });
}

export function StatusText({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const normalized = status.toUpperCase();
  const tone =
    ['ACTIVE', 'POSTED', 'SETTLED', 'VERIFIED', 'APPROVED', 'HEALTHY', 'READY', 'RELEASED', 'CONFIRMED', 'EXECUTED', 'CONTAINED', 'RESOLVED', 'LOW', 'STANDARD'].includes(normalized)
      ? 'text-[var(--color-orbi-success)]'
      : ['PENDING', 'PENDING_APPROVAL', 'AWAITING_CONFIRMATION', 'IN_REVIEW', 'SENT_TO_REGIONAL', 'NEEDS_MORE_INFO', 'RECONCILING', 'BUILDING', 'FUNDED', 'ACCEPTED', 'DRAFT', 'MEDIUM', 'ELEVATED', 'HEDGE_ALERT', 'DEGRADED', 'RECOVERY_REVIEW', 'REACTIVATION_PENDING', 'RESUBMIT_REQUESTED'].includes(normalized)
      ? 'text-[var(--color-orbi-warning)]'
      : ['FAILED', 'REJECTED', 'CRITICAL', 'HIGH', 'DISPUTED', 'OPEN', 'BLOCKED', 'OFFLINE', 'RESTRICTED', 'DENIED', 'EXPIRED', 'SUSPENDED', 'FROZEN', 'CANCELLED', 'PAUSED', 'ESCALATED_TO_HQ'].includes(normalized)
      ? 'text-[var(--color-orbi-danger)]'
      : 'text-[var(--color-orbi-text-muted)]';

  const label = normalized.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

  return (
    <span className={clsx('text-xs font-medium whitespace-nowrap', tone, className)}>
      {label}
    </span>
  );
}

export function CopyId({ value, short = false }: { value: string; short?: boolean }) {
  const [copied, setCopied] = useState(false);
  const display = short && value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${value}`}
      className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--color-orbi-text-secondary)] hover:text-[var(--color-orbi-accent)] transition-colors group"
    >
      <span className="truncate max-w-[160px]">{display}</span>
      <AnimatePresence mode="wait" initial={false}>
        {copied ? (
          <motion.span
            key="copied"
            initial={{ opacity: 0, scale: 0.65 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.65 }}
            transition={{ duration: 0.14, ease: ORBI_EASE }}
            className="inline-flex shrink-0"
          >
            <Check className="w-3 h-3 text-[var(--color-orbi-success)]" />
          </motion.span>
        ) : (
          <motion.span
            key="copy"
            initial={{ opacity: 0, scale: 0.75 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.75 }}
            transition={{ duration: 0.12, ease: ORBI_EASE }}
            className="inline-flex shrink-0"
          >
            <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  titleTooltip,
  actions,
}: {
  title: string;
  subtitle?: string;
  titleTooltip?: string;
  actions?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: ORBI_EASE }}
      className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--color-orbi-border)]"
    >
      <div className="min-w-0">
        <h1
          title={titleTooltip}
          className="text-2xl font-semibold text-[var(--color-orbi-text)] tracking-tight"
        >
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-[var(--color-orbi-text-muted)] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>}
    </motion.div>
  );
}

export function MetricTile({
  label,
  value,
  meta,
  delta,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  meta?: string;
  delta?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
  onClick?: () => void;
}) {
  const valueTone =
    tone === 'success'
      ? 'text-[var(--color-orbi-success)]'
      : tone === 'warning'
      ? 'text-[var(--color-orbi-warning)]'
      : tone === 'danger'
      ? 'text-[var(--color-orbi-danger)]'
      : tone === 'accent'
      ? 'text-[var(--color-orbi-accent)]'
      : 'text-[var(--color-orbi-text)]';

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--color-orbi-text-muted)] truncate">{label}</span>
        {onClick ? (
          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] opacity-0 -translate-x-0.5 translate-y-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 transition-all shrink-0" />
        ) : delta ? (
          <span className="text-[11px] font-numeric font-medium text-[var(--color-orbi-success)] shrink-0">{delta}</span>
        ) : null}
      </div>
      <div className={clsx('mt-2.5 text-2xl font-semibold font-numeric tracking-tight truncate', valueTone)}>
        {value}
      </div>
      {(meta || (onClick && delta)) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[var(--color-orbi-text-muted)]">
          <span className="truncate">{meta}</span>
          {onClick && delta && (
            <span className="font-numeric font-medium text-[var(--color-orbi-success)] shrink-0">{delta}</span>
          )}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.16, ease: ORBI_EASE }}
        className="group text-left rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 transition-colors hover:border-[var(--color-orbi-accent)]/45 hover:bg-[var(--color-orbi-surface-elevated)]/60 cursor-pointer w-full"
      >
        {content}
      </motion.button>
    );
  }

  return (
    <div className="text-left rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 w-full">
      {content}
    </div>
  );
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
}: {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
  layoutId?: string;
}) {
  const autoId = useId();
  const activeLayoutId = layoutId || `seg-tabs-${autoId}`;

  return (
    <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] overflow-x-auto max-w-full">
      {tabs.map((tab) => {
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            type="button"
            onClick={() => onChange(tab.value)}
            className={clsx(
              'relative z-10 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5',
              active
                ? 'text-[var(--color-orbi-text)]'
                : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
            )}
          >
            {active && (
              <motion.span
                layoutId={activeLayoutId}
                transition={ORBI_SPRING}
                className="absolute inset-0 rounded-lg bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] shadow-xs -z-10"
              />
            )}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="font-numeric text-[11px] opacity-70">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TableSearchInput({
  value,
  onChange,
  placeholder = 'Filter records…',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="w-3.5 h-3.5 text-[var(--color-orbi-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] pl-9 pr-3 py-2 text-xs text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/25 focus:border-[var(--color-orbi-accent)] transition-all"
      />
    </div>
  );
}

export function ExportButton({
  onClick,
  label = 'Export CSV',
  disabled,
  title,
}: {
  onClick: () => void;
  label?: string;
  disabled?: boolean;
  title?: string;
}) {
  const globalCtx = getGlobalCsvContext();
  const isDisabled = disabled !== undefined ? disabled : globalCtx ? !globalCtx.allowed : false;
  return (
    <motion.button
      type="button"
      disabled={isDisabled}
      title={isDisabled ? title || 'Export restricted for your role' : title}
      whileTap={isDisabled ? undefined : { scale: 0.97 }}
      onClick={isDisabled ? undefined : onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
        isDisabled
          ? 'text-[var(--color-orbi-text-muted)] opacity-55 cursor-not-allowed'
          : 'text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] hover:border-[var(--color-orbi-border-strong)]'
      )}
    >
      {isDisabled ? <Lock className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
      {label}
    </motion.button>
  );
}

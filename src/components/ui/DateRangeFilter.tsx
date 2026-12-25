import React from 'react';
import { Calendar, X } from 'lucide-react';
import clsx from 'clsx';

export type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

export interface DateRangeValue {
  preset: DatePreset;
  from: string; // YYYY-MM-DD or ''
  to: string;   // YYYY-MM-DD or ''
}

export const EMPTY_DATE_RANGE: DateRangeValue = { preset: 'all', from: '', to: '' };

function toDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function rangeFromPreset(preset: DatePreset): DateRangeValue {
  const now = new Date();
  const today = toDateKey(now);
  if (preset === 'all') return { preset: 'all', from: '', to: '' };
  if (preset === 'today') return { preset: 'today', from: today, to: today };
  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { preset: '7d', from: toDateKey(start), to: today };
  }
  if (preset === '30d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 29);
    return { preset: '30d', from: toDateKey(start), to: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { preset: 'month', from: toDateKey(start), to: today };
  }
  return { preset: 'custom', from: today, to: today };
}

export function matchesDateRange(isoTimestamp: string, range: DateRangeValue): boolean {
  if (!range.from && !range.to) return true;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return true;
  const key = toDateKey(parsed);
  if (range.from && key < range.from) return false;
  if (range.to && key > range.to) return false;
  return true;
}

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'month', label: 'This Month' },
];

export function DateRangeFilter({
  value,
  onChange,
  compact = false,
}: {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  compact?: boolean;
}) {
  const hasFilter = Boolean(value.from || value.to);

  return (
    <div className={clsx('flex flex-wrap items-center gap-2', compact ? 'text-[11px]' : 'text-xs')}>
      <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)]">
        {PRESETS.map((p) => {
          const active = value.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange(rangeFromPreset(p.id))}
              className={clsx(
                'px-2.5 py-1 rounded-lg font-medium transition-colors whitespace-nowrap',
                active
                  ? 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text)] border border-[var(--color-orbi-border)] shadow-xs'
                  : 'text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]'
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-2.5 py-1.5">
        <Calendar className="w-3.5 h-3.5 text-[var(--color-orbi-accent)] shrink-0" />
        <label className="sr-only" htmlFor="date-from">From date</label>
        <input
          id="date-from"
          type="date"
          value={value.from}
          max={value.to || undefined}
          onChange={(e) =>
            onChange({
              preset: 'custom',
              from: e.target.value,
              to: value.to,
            })
          }
          className="bg-transparent text-xs font-numeric text-[var(--color-orbi-text)] focus:outline-none cursor-pointer"
        />
        <span className="text-[var(--color-orbi-text-muted)]">→</span>
        <label className="sr-only" htmlFor="date-to">To date</label>
        <input
          id="date-to"
          type="date"
          value={value.to}
          min={value.from || undefined}
          onChange={(e) =>
            onChange({
              preset: 'custom',
              from: value.from,
              to: e.target.value,
            })
          }
          className="bg-transparent text-xs font-numeric text-[var(--color-orbi-text)] focus:outline-none cursor-pointer"
        />
        {hasFilter && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_DATE_RANGE)}
            title="Clear calendar filter"
            aria-label="Clear calendar filter"
            className="ml-0.5 p-0.5 rounded-md text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

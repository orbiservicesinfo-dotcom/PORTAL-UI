import React from 'react';
import clsx from 'clsx';
import type { DoubleEntryRoute, DoubleEntryRouteEndpoint } from '../../lib/doubleEntry';

interface RouteFlowCellProps {
  route: DoubleEntryRoute;
  /** Render compactly on a single line for dense activity list cards */
  inline?: boolean;
  /** Show monospace account ID and GL code beneath each label */
  showCodes?: boolean;
  /** Mask INTERNAL_TRANSFER (PaySafe) pass-through vault IDs and labels for staff without ledger.read */
  maskInternalVault?: boolean;
  className?: string;
}

function isInternalVaultEndpoint(endpoint: DoubleEntryRouteEndpoint): boolean {
  const id = (endpoint.accountId || '').toUpperCase();
  const label = (endpoint.label || '').toLowerCase();
  return id.includes('-PSF') || id.includes('PSF-') || label.includes('paysafe');
}

function maskEndpoint(endpoint: DoubleEntryRouteEndpoint, mask: boolean): DoubleEntryRouteEndpoint {
  if (!mask || !isInternalVaultEndpoint(endpoint)) return endpoint;
  return {
    ...endpoint,
    label: 'PaySafe Escrow (Masked)',
    accountId: 'PSF-••••',
    glCode: '••••',
  };
}

function EndpointLabel({
  tag,
  endpoint,
  tone,
  showCodes,
}: {
  tag: 'DR' | 'CR' | 'VIA';
  endpoint: DoubleEntryRouteEndpoint;
  tone: 'debit' | 'credit' | 'via';
  showCodes: boolean;
}) {
  const tagClass =
    tone === 'debit'
      ? 'text-amber-600 dark:text-amber-400'
      : tone === 'credit'
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-indigo-600 dark:text-indigo-400';

  return (
    <div className="flex items-start gap-1.5 min-w-0">
      <span className={clsx('text-[9px] font-bold uppercase tracking-wider shrink-0 mt-[2px]', tagClass)}>
        {tag}
      </span>
      <div className="min-w-0 leading-tight">
        <div
          className="text-[11px] font-medium text-[var(--color-orbi-text)] truncate"
          title={`${endpoint.label} (${endpoint.accountId} · GL ${endpoint.glCode})`}
        >
          {endpoint.label}
        </div>
        {showCodes && (
          <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] truncate">
            {endpoint.accountId} · GL {endpoint.glCode}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Shared DR (Source of Debit) → CR (Destination of Credit) display cell used across
 * all transaction, activity, settlement, commission, and treasury movement histories.
 */
export function RouteFlowCell({
  route,
  inline = false,
  showCodes = true,
  maskInternalVault = false,
  className,
}: RouteFlowCellProps) {
  const debit = maskEndpoint(route.debit, maskInternalVault);
  const credit = maskEndpoint(route.credit, maskInternalVault);
  const via = route.via ? maskEndpoint(route.via, maskInternalVault) : undefined;

  if (inline) {
    return (
      <div className={clsx('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] min-w-0', className)}>
        <span className="inline-flex items-center gap-1 min-w-0">
          <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 shrink-0">
            DR
          </span>
          <span
            className="font-medium text-[var(--color-orbi-text-secondary)] truncate max-w-[200px]"
            title={`${debit.label} (${debit.accountId} · GL ${debit.glCode})`}
          >
            {debit.label}
          </span>
          {showCodes && (
            <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)] hidden sm:inline">
              ({debit.accountId})
            </span>
          )}
        </span>
        <span className="text-[var(--color-orbi-text-muted)] shrink-0">→</span>
        {via && (
          <>
            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="text-[9px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 shrink-0">
                VIA
              </span>
              <span
                className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 truncate max-w-[140px]"
                title={`${via.label} (${via.accountId} · GL ${via.glCode})`}
              >
                {via.accountId}
              </span>
            </span>
            <span className="text-[var(--color-orbi-text-muted)] shrink-0">→</span>
          </>
        )}
        <span className="inline-flex items-center gap-1 min-w-0">
          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 shrink-0">
            CR
          </span>
          <span
            className="font-medium text-[var(--color-orbi-text)] truncate max-w-[200px]"
            title={`${credit.label} (${credit.accountId} · GL ${credit.glCode})`}
          >
            {credit.label}
          </span>
          {showCodes && (
            <span className="font-mono text-[10px] text-[var(--color-orbi-text-muted)] hidden sm:inline">
              ({credit.accountId})
            </span>
          )}
        </span>
      </div>
    );
  }

  return (
    <div className={clsx('space-y-1 min-w-[185px] max-w-[280px]', className)}>
      <EndpointLabel tag="DR" endpoint={debit} tone="debit" showCodes={showCodes} />
      {via && (
        <EndpointLabel tag="VIA" endpoint={via} tone="via" showCodes={false} />
      )}
      <EndpointLabel tag="CR" endpoint={credit} tone="credit" showCodes={showCodes} />
    </div>
  );
}

import React from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import type { AccessGrants, Role, ViewState } from '../../types';
import {
  getDefaultLandingView,
  MONEY_DOMAIN_META,
  ROLE_META,
  VIEW_ACCESS_POLICY,
} from '../../lib/rbac';

export function AccessBoundary({
  role,
  grants,
  view,
  onNavigate,
}: {
  role: Role;
  grants?: AccessGrants | null;
  view: ViewState;
  onNavigate: (view: ViewState) => void;
}) {
  const policy = VIEW_ACCESS_POLICY[view];
  const domainMeta = MONEY_DOMAIN_META[policy.domain];
  const roleMeta = ROLE_META[role];
  const fallback = getDefaultLandingView(role, grants);

  return (
    <div className="min-h-[55vh] flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-8 space-y-5">
        <div className="w-11 h-11 rounded-xl bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] flex items-center justify-center">
          <ShieldAlert className="w-5 h-5" />
        </div>

        <div>
          <h1 className="text-lg font-semibold text-[var(--color-orbi-text)]">
            {policy.label} is not enabled for your account
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-orbi-text-muted)]">
            Ask an administrator to grant access if you need this page.
          </p>
        </div>

        <div className="pt-4 border-t border-[var(--color-orbi-border)] flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate(fallback)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)] text-xs font-medium text-white whitespace-nowrap transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Workspace
          </button>
        </div>
      </div>
    </div>
  );
}

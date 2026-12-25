import React, { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { AccessGrants, BranchAccessLevel, Permission, Role, Session, ViewState } from '../types';
import { setRuntimeScope, setRuntimeSession } from './sessionRuntime';
import { bankingActions, useBankingStore } from './bankingStore';
import { branchActions, useBranchStore } from './branchStore';
import {
  canAccessBranch as canAccessBranchHelper,
  canAccessDepartment as canAccessDepartmentHelper,
  canExportData,
  canWriteView as canWriteViewHelper,
  normalizePortalRole,
  resolveOperatorAccessScope,
  resolveStaffAccess,
  setActiveAccessGrants,
  setActiveAccessScope,
  type OperatorAccessScope,
} from './rbac';
import { clearStepUpCache, setGlobalCsvContext } from './securityControls';

const LOCAL_SESSION_KEY = 'orbi_portal_staff_session';

interface AuthContextType {
  session: Session | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  bootstrapRequired: boolean;
  hasPermission: (permission: Permission) => boolean;
  hasRole: (roles: Role[]) => boolean;
  effectiveGrants: AccessGrants | null;
  accessScope: OperatorAccessScope;
  canAccessBranch: (branchId: string | undefined | null) => boolean;
  canAccessDepartment: (departmentId: string | undefined | null) => boolean;
  canWriteView: (view: ViewState) => boolean;
  isHqFullAccess: boolean;
  bypassApprovals: boolean;
  setSession: (session: Session | null) => void;
  updateProfile: (patch: Partial<Session['user']>) => void;
  login: () => void;
  bootstrapAdmin: () => Promise<void>;
  logout: () => Promise<void>;
  refreshBootstrapState: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const record = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? (value as Record<string, any>) : {};

const parseSession = (payload: unknown): Session | null => {
  const data = record(record(payload).data);
  const user = record(data.user);
  const role = normalizePortalRole(data.role || user.role);
  const branchScopeRaw = String(data.branchScope || user.branchScope || '').toUpperCase();
  const branchScope: BranchAccessLevel | undefined =
    branchScopeRaw === 'HQ_GLOBAL' || branchScopeRaw === 'MULTI_BRANCH' || branchScopeRaw === 'BRANCH_LOCAL'
      ? branchScopeRaw
      : undefined;
  return user.id && role
    ? {
        token: '',
        role,
        permissions: Array.isArray(data.permissions) ? (data.permissions as Permission[]) : [],
        accessGrants: data.accessGrants && typeof data.accessGrants === 'object' ? (data.accessGrants as AccessGrants) : undefined,
        user: {
          id: String(user.id),
          email: String(user.email || ''),
          name: String(user.name || 'ORBI Staff'),
          status: 'ACTIVE',
          avatarUrl: typeof user.avatarUrl === 'string' ? user.avatarUrl : undefined,
          phone: typeof user.phone === 'string' ? user.phone : undefined,
          jobTitle: typeof user.jobTitle === 'string' ? user.jobTitle : undefined,
          department: typeof user.department === 'string' ? user.department : undefined,
          departmentId: typeof (data.departmentId ?? user.departmentId) === 'string' ? String(data.departmentId ?? user.departmentId) : undefined,
          branchId: typeof (data.branchId ?? user.branchId) === 'string' ? String(data.branchId ?? user.branchId) : undefined,
          branchScope,
          allowedBranchIds: Array.isArray(data.allowedBranchIds ?? user.allowedBranchIds)
            ? (data.allowedBranchIds ?? user.allowedBranchIds).map(String)
            : undefined,
          allowedDepartmentIds: Array.isArray(data.allowedDepartmentIds ?? user.allowedDepartmentIds)
            ? (data.allowedDepartmentIds ?? user.allowedDepartmentIds).map(String)
            : undefined,
          location: typeof user.location === 'string' ? user.location : undefined,
          mfaEnabled: typeof user.mfaEnabled === 'boolean' ? user.mfaEnabled : undefined,
        },
      }
    : null;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSessionState] = useState<Session | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  const setSession = (value: Session | null) => {
    setRuntimeSession(
      value
        ? {
            token: '',
            role: value.role,
            branchId: value.user.branchId || null,
            departmentId: value.user.departmentId || null,
          }
        : null
    );
    setSessionState(value);
    try {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } catch {
      // ignore
    }
    if (value) {
      try {
        sessionStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(value));
      } catch {
        // ignore
      }
    } else {
      try {
        sessionStorage.removeItem(LOCAL_SESSION_KEY);
      } catch {
        // ignore
      }
    }
  };

  const refreshBootstrapState = async () => {
    setIsBootstrapping(true);
    try {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } catch {
      // ignore
    }

    try {
      const response = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' });
      if (response.ok) {
        const parsed = parseSession(await response.json());
        if (parsed) {
          setSession(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }

    // Active tab-only session restoration (cleared automatically when tab/browser closes)
    try {
      const saved = sessionStorage.getItem(LOCAL_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const normalizedRole = normalizePortalRole(parsed?.role);
        if (parsed && parsed.user && normalizedRole) {
          setSession({ ...parsed, role: normalizedRole });
          return;
        }
      }
    } catch {
      // ignore
    }

    setSession(null);
    setIsBootstrapping(false);
  };

  useEffect(() => {
    void refreshBootstrapState().finally(() => setIsBootstrapping(false));
  }, []);

  useEffect(() => {
    const invalid = () => setSession(null);
    window.addEventListener('orbi-auth-invalid', invalid);
    return () => window.removeEventListener('orbi-auth-invalid', invalid);
  }, []);

  const login = () =>
    window.location.assign(`/auth/login?returnTo=${encodeURIComponent(window.location.pathname || '/')}`);

  const logout = async () => {
    try {
      await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // ignore
    } finally {
      clearStepUpCache();
      setGlobalCsvContext(null);
      setSession(null);
    }
  };

  const store = useBankingStore();
  const branchStore = useBranchStore();

  // Resolve the operator's live admin-assigned grants (from staff directory or session payload).
  const matchedStaff = useMemo(() => {
    if (!session) return null;
    return (
      store.staffMembers.find(
        (m) =>
          m.id === session.user.id ||
          (session.user.email && m.email.toLowerCase() === session.user.email.toLowerCase())
      ) || null
    );
  }, [session, store.staffMembers]);

  const effectiveGrants = useMemo<AccessGrants | null>(() => {
    if (!session) return null;
    return matchedStaff?.accessGrants ?? session.accessGrants ?? null;
  }, [session, matchedStaff]);

  const matchedAssignment = useMemo(() => {
    if (!session) return null;
    const targetId = matchedStaff?.id || session.user.id;
    const targetEmail = (session.user.email || matchedStaff?.email || '').toLowerCase();
    return (
      branchStore.workerAssignments.find(
        (w) => w.staffId === targetId || (targetEmail && w.staffEmail.toLowerCase() === targetEmail)
      ) || null
    );
  }, [session, matchedStaff, branchStore.workerAssignments]);

  const accessScope = useMemo<OperatorAccessScope>(
    () =>
      resolveOperatorAccessScope({
        role: session?.role,
        grants: effectiveGrants,
        assignment: matchedAssignment,
        sessionBranchId: session?.user.branchId,
        sessionDepartmentId: session?.user.departmentId,
        sessionBranchScope: session?.user.branchScope,
        sessionAllowedBranchIds: session?.user.allowedBranchIds,
        sessionAllowedDepartmentIds: session?.user.allowedDepartmentIds,
        branches: branchStore.branches,
        departments: branchStore.departments,
      }),
    [
      session,
      effectiveGrants,
      matchedAssignment,
      branchStore.branches,
      branchStore.departments,
    ]
  );

  // Sync RBAC runtime pointers, CSV export guard, and SDK scope headers cleanly in an effect.
  useEffect(() => {
    setActiveAccessGrants(effectiveGrants);
    setActiveAccessScope(session ? accessScope : null);
    setGlobalCsvContext(
      session
        ? {
            actor: session.user.name || session.user.email || session.user.id,
            role: session.role,
            allowed: canExportData(session.role, effectiveGrants),
          }
        : null
    );
    if (session) {
      const effectiveBranchId =
        branchStore.activeBranchId !== 'ALL' && canAccessBranchHelper(accessScope, branchStore.activeBranchId)
          ? branchStore.activeBranchId
          : accessScope.canSwitchAllBranches
          ? null
          : accessScope.homeBranchId || accessScope.allowedBranchIds[0] || null;
      setRuntimeScope({
        branchId: effectiveBranchId,
        departmentId: accessScope.homeDepartmentId || null,
      });
    }
  }, [session, effectiveGrants, accessScope, branchStore.activeBranchId]);

  // Clamp global activeBranchId when a scoped operator signs in or loses HQ global access.
  useEffect(() => {
    if (!session || accessScope.canSwitchAllBranches) return;
    if (accessScope.allowedBranchIds.length === 0) return;
    if (
      branchStore.activeBranchId === 'ALL' ||
      !accessScope.allowedBranchIds.includes(branchStore.activeBranchId)
    ) {
      const fallback =
        accessScope.homeBranchId && accessScope.allowedBranchIds.includes(accessScope.homeBranchId)
          ? accessScope.homeBranchId
          : accessScope.allowedBranchIds[0];
      if (fallback && fallback !== branchStore.activeBranchId) {
        branchActions.setActiveBranchScope(fallback);
      }
    }
  }, [session, accessScope, branchStore.activeBranchId]);

  // Enterprise 15-minute idle-session auto-logout with tamper-evident audit logging
  useEffect(() => {
    if (!session) return;
    const IDLE_LIMIT_MS = 15 * 60 * 1000;
    let timer = window.setTimeout(() => {
      bankingActions.recordSecurityAudit({
        eventType: 'security',
        action: 'SESSION_IDLE_TIMEOUT',
        actorId: session.user.name || session.user.id,
        actorRole: session.role,
        targetId: session.user.id,
        status: 'SUCCESS',
        riskSensitivity: 'MEDIUM',
        summary: 'Session automatically terminated after 15 minutes of inactivity.',
      });
      clearStepUpCache();
      setGlobalCsvContext(null);
      setSession(null);
    }, IDLE_LIMIT_MS);

    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        bankingActions.recordSecurityAudit({
          eventType: 'security',
          action: 'SESSION_IDLE_TIMEOUT',
          actorId: session.user.name || session.user.id,
          actorRole: session.role,
          targetId: session.user.id,
          status: 'SUCCESS',
          riskSensitivity: 'MEDIUM',
          summary: 'Session automatically terminated after 15 minutes of inactivity.',
        });
        clearStepUpCache();
        setGlobalCsvContext(null);
        setSession(null);
      }, IDLE_LIMIT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [session]);

  const effectiveAccess = useMemo(
    () => (session ? resolveStaffAccess(session.role, effectiveGrants) : null),
    [session, effectiveGrants]
  );

  const hasPermission = (permission: Permission) => {
    if (!session || !effectiveAccess) return false;
    if (effectiveAccess.isCustom) {
      return effectiveAccess.permissions.includes(permission);
    }
    return (
      session.role === 'SUPER_ADMIN' ||
      session.permissions.includes(permission) ||
      effectiveAccess.permissions.includes(permission)
    );
  };

  const hasRole = (roles: Role[]) => !!session && roles.includes(session.role);
  const canAccessBranch = (branchId: string | undefined | null) =>
    canAccessBranchHelper(accessScope, branchId);
  const canAccessDepartment = (departmentId: string | undefined | null) =>
    canAccessDepartmentHelper(accessScope, departmentId);
  const canWriteView = (view: ViewState) =>
    canWriteViewHelper(session?.role, view, effectiveGrants, accessScope);

  const updateProfile = (patch: Partial<Session['user']>) => {
    if (!session) return;
    const next: Session = {
      ...session,
      user: {
        ...session.user,
        ...patch,
      },
    };
    setSession(next);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        isAuthenticated: !!session,
        isBootstrapping,
        bootstrapRequired: false,
        hasPermission,
        hasRole,
        effectiveGrants,
        accessScope,
        canAccessBranch,
        canAccessDepartment,
        canWriteView,
        isHqFullAccess: accessScope.isHqFullAccess,
        bypassApprovals: Boolean(effectiveAccess?.bypassApprovals),
        setSession,
        updateProfile,
        login,
        bootstrapAdmin: async () => {
          throw new Error('First staff provisioning is an audited identity operation.');
        },
        logout,
        refreshBootstrapState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within an AuthProvider');
  return value;
};

export const RequirePermission = ({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) => (useAuth().hasPermission(permission) ? <>{children}</> : <>{fallback}</>);

export const RequireRole = ({ roles, children }: { roles: Role[]; children: ReactNode }) =>
  useAuth().hasRole(roles) ? <>{children}</> : null;

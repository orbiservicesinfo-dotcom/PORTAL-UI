/**
 * Ephemeral browser session state.
 *
 * Access tokens deliberately never touch local/session storage, URLs, or Vite
 * environment variables. A page reload therefore requires the approved
 * institutional OIDC bootstrap flow (to be supplied by the portal BFF), which
 * is safer than resurrecting a bearer token from browser storage.
 */
type RuntimeSession = {
  token: string;
  role: string;
  branchId?: string | null;
  departmentId?: string | null;
} | null;

let runtimeSession: RuntimeSession = null;

export const setRuntimeSession = (session: RuntimeSession) => {
  runtimeSession = session;
};

export const setRuntimeScope = (scope: { branchId?: string | null; departmentId?: string | null }) => {
  if (!runtimeSession) return;
  runtimeSession = {
    ...runtimeSession,
    branchId: scope.branchId ?? null,
    departmentId: scope.departmentId ?? null,
  };
};

export const getRuntimeToken = () => runtimeSession?.token || null;
export const getRuntimeRole = () => runtimeSession?.role || null;
export const getRuntimeBranchId = () => runtimeSession?.branchId || null;
export const getRuntimeDepartmentId = () => runtimeSession?.departmentId || null;

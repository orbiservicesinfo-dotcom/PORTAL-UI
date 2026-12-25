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
} | null;

let runtimeSession: RuntimeSession = null;

export const setRuntimeSession = (session: RuntimeSession) => {
  runtimeSession = session;
};

export const getRuntimeToken = () => runtimeSession?.token || null;
export const getRuntimeRole = () => runtimeSession?.role || null;

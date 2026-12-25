import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Permission, Role, Session } from '../types';
import { setRuntimeSession } from './sessionRuntime';

interface AuthContextType { session: Session | null; isAuthenticated: boolean; isBootstrapping: boolean; bootstrapRequired: boolean; hasPermission: (permission: Permission) => boolean; hasRole: (roles: Role[]) => boolean; setSession: (session: Session | null) => void; login: () => void; bootstrapAdmin: () => Promise<void>; logout: () => Promise<void>; refreshBootstrapState: () => Promise<void>; }
const AuthContext = createContext<AuthContextType | undefined>(undefined);
const record = (value: unknown): Record<string, any> => value && typeof value === 'object' ? value as Record<string, any> : {};
const parseSession = (payload: unknown): Session | null => { const data = record(record(payload).data); const user = record(data.user); const role = String(data.role || user.role || '').toUpperCase() as Role; return user.id && role ? { token: '', role, permissions: Array.isArray(data.permissions) ? data.permissions as Permission[] : [], user: { id: String(user.id), email: String(user.email || ''), name: String(user.name || 'ORBI Staff'), status: 'ACTIVE' } } : null; };
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSessionState] = useState<Session | null>(null); const [isBootstrapping, setIsBootstrapping] = useState(true);
  const setSession = (value: Session | null) => { setRuntimeSession(value ? { token: '', role: value.role } : null); setSessionState(value); };
  const refreshBootstrapState = async () => { setIsBootstrapping(true); try { const response = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' }); setSession(response.ok ? parseSession(await response.json()) : null); } catch { setSession(null); } finally { setIsBootstrapping(false); } };
  useEffect(() => { void refreshBootstrapState(); }, []);
  useEffect(() => { const invalid = () => setSession(null); window.addEventListener('orbi-auth-invalid', invalid); return () => window.removeEventListener('orbi-auth-invalid', invalid); }, []);
  const login = () => window.location.assign(`/auth/login?returnTo=${encodeURIComponent(window.location.pathname || '/')}`);
  const logout = async () => { try { await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }); } finally { setSession(null); } };
  const hasPermission = (permission: Permission) => !!session && (session.role === 'SUPER_ADMIN' || session.permissions.includes(permission));
  const hasRole = (roles: Role[]) => !!session && roles.includes(session.role);
  return <AuthContext.Provider value={{ session, isAuthenticated: !!session, isBootstrapping, bootstrapRequired: false, hasPermission, hasRole, setSession, login, bootstrapAdmin: async () => { throw new Error('First staff provisioning is an audited identity operation.'); }, logout, refreshBootstrapState }}>{children}</AuthContext.Provider>;
};
export const useAuth = () => { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used within an AuthProvider'); return value; };
export const RequirePermission = ({ permission, children, fallback = null }: { permission: Permission; children: ReactNode; fallback?: ReactNode }) => useAuth().hasPermission(permission) ? <>{children}</> : <>{fallback}</>;
export const RequireRole = ({ roles, children }: { roles: Role[]; children: ReactNode }) => useAuth().hasRole(roles) ? <>{children}</> : null;

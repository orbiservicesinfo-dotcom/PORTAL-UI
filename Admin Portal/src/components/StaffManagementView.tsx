import React, { useEffect, useState } from 'react';
import { AlertTriangle, BriefcaseBusiness, Loader2, Plus, RefreshCw, ShieldCheck, UserCog } from 'lucide-react';
import clsx from 'clsx';
import { Role } from '../types';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { toArray } from '../lib/normalizers';

const STAFF_ROLES: Role[] = [
  'ADMIN',
  'IT',
  'AUDIT',
  'ACCOUNTANT',
  'CUSTOMER_CARE',
  'HUMAN_RESOURCE',
  'FRAUD',
  'RISK_OFFICER',
  'MARKETING',
];

const inputClass =
  'w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:border-[var(--color-orbi-accent)]';

const normalizeStaff = (row: any) => ({
  id: String(row.id ?? row.staff_id ?? row.user_id ?? 'staff-unknown'),
  name: String(row.name ?? row.full_name ?? row.fullName ?? row.email ?? 'Staff User'),
  email: String(row.email ?? 'unknown@orbifinancial.com'),
  role: String(row.role ?? 'ADMIN').toUpperCase(),
  status: String(row.status ?? 'ACTIVE').toUpperCase(),
  createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
});

export function StaffManagementView() {
  const { hasPermission, hasRole } = useAuth();
  const canManage = hasPermission('staff.write') || hasRole(['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE']);
  const canRead = hasPermission('staff.read') || canManage;
  const [staff, setStaff] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'CUSTOMER_CARE' as Role,
    password: '',
    status: 'ACTIVE',
  });

  const loadStaff = (silent = false) => {
    if (!canRead) return;
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    api.admin.staff.list()
      .then((response) => {
        setStaff(toArray(response).map(normalizeStaff));
        setError(null);
      })
      .catch((err: any) => {
        setError(err?.message || 'Unable to load staff records');
        if (!silent) setStaff([]);
      })
      .finally(() => {
        if (silent) setIsRefreshing(false);
        else setIsLoading(false);
      });
  };

  useEffect(() => {
    loadStaff();
  }, [canRead]);

  const createStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) return;
    setIsCreating(true);
    setError(null);
    try {
      await api.admin.staff.create({
        name: form.name,
        fullName: form.name,
        email: form.email,
        role: form.role,
        password: form.password,
        status: form.status,
      });
      setForm({ name: '', email: '', role: 'CUSTOMER_CARE', password: '', status: 'ACTIVE' });
      loadStaff(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to create staff account');
    } finally {
      setIsCreating(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">HR Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">Only SUPER_ADMIN, ADMIN, and HUMAN_RESOURCE staff can manage employees.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div>
        <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
          <div className="p-2 bg-[var(--color-orbi-accent)]/10 rounded-xl border border-[var(--color-orbi-accent)]/20">
            <BriefcaseBusiness className="w-6 h-6 text-[var(--color-orbi-accent)]" />
          </div>
          <span>Staff & Human Resources</span>
        </h1>
        <p className="text-sm text-[var(--color-orbi-text-muted)] mt-3">
          Create employees, assign operational roles, and keep staff access controlled by backend permissions.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-6">
        <form onSubmit={createStaff} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-5">
            <Plus className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Create Staff User
          </h2>
          <div className="space-y-4">
            <label>
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-2 block">Full Name</span>
              <input className={inputClass} value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} required disabled={!canManage} />
            </label>
            <label>
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-2 block">Email</span>
              <input className={inputClass} type="email" value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} required disabled={!canManage} />
            </label>
            <label>
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-2 block">Role</span>
              <select className={inputClass} value={form.role} onChange={(event) => setForm((prev) => ({ ...prev, role: event.target.value as Role }))} disabled={!canManage}>
                {STAFF_ROLES.map((role) => <option key={role}>{role}</option>)}
              </select>
            </label>
            <label>
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-2 block">Temporary Password</span>
              <input className={inputClass} type="password" value={form.password} onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))} required minLength={8} disabled={!canManage} />
            </label>
          </div>

          {error ? (
            <div className="mt-5 bg-red-500/10 border border-red-500/20 text-[var(--color-orbi-danger)] rounded-xl p-3 text-sm">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={!canManage || isCreating}
            className="mt-6 w-full bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-light)] text-black rounded-xl py-3 font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCog className="w-4 h-4" />}
            Create Staff
          </button>
        </form>

        <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
          <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/5 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)]">Employee Registry</h2>
            <div className="flex items-center gap-3">
              {isRefreshing && <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--color-orbi-accent)]" />}
              <span className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)]">{staff.length} staff</span>
            </div>
          </div>
          <table className="w-full text-left">
            <thead className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] border-b border-[var(--color-orbi-border)]">
              <tr>
                <th className="px-6 py-4">Staff</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
              {isLoading ? (
                <tr><td colSpan={4} className="px-6 py-16 text-center text-[var(--color-orbi-text-muted)]"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />Loading staff...</td></tr>
              ) : staff.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-16 text-center text-[var(--color-orbi-text-muted)]">No staff records returned.</td></tr>
              ) : staff.map((member) => (
                <tr key={member.id} className="hover:bg-[var(--color-orbi-surface-hover)]">
                  <td className="px-6 py-5">
                    <div className="font-semibold text-[var(--color-orbi-text)]">{member.name}</div>
                    <div className="text-xs text-[var(--color-orbi-text-muted)] font-mono mt-1">{member.email}</div>
                  </td>
                  <td className="px-6 py-5">
                    <span className="px-2.5 py-1 rounded border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] text-[10px] font-bold uppercase tracking-widest">{member.role}</span>
                  </td>
                  <td className="px-6 py-5">
                    <span className={clsx('flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest', member.status === 'ACTIVE' ? 'text-[var(--color-orbi-success)]' : 'text-[var(--color-orbi-warning)]')}>
                      <ShieldCheck className="w-3.5 h-3.5" /> {member.status}
                    </span>
                  </td>
                  <td className="px-6 py-5 text-xs text-[var(--color-orbi-text-muted)] font-mono">{new Date(member.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

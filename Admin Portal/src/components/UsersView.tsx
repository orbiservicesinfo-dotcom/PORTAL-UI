import React, { useState, useEffect } from 'react';
import { Users, Search, Filter, ShieldCheck, Mail, AlertTriangle, UserCheck, UserX, Download, Loader2, UserPlus, RefreshCw, Clock, PhoneCall } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { UserDetailPanel } from './UserDetailPanel';
import { motion, AnimatePresence } from 'motion/react';
import { User } from '../types';
import { api } from '../lib/api';
import { normalizeUser, toArray } from '../lib/normalizers';

type IncompleteRegistration = {
  id: string;
  sourceTable?: string;
  registryType?: string;
  role?: string;
  status?: string;
  fullName?: string;
  customerId?: string;
  email?: string;
  phone?: string;
  activationMethod?: string;
  createdAt?: string;
  activationExpiresAt?: string;
  hoursRemaining?: number | null;
  expired?: boolean;
};

export function UsersView() {
  const { hasPermission, hasRole } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [incompleteRegistrations, setIncompleteRegistrations] = useState<IncompleteRegistration[]>([]);
  const [isLoadingIncomplete, setIsLoadingIncomplete] = useState(false);
  const [incompleteError, setIncompleteError] = useState<string | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    phone: '',
    registryType: 'CONSUMER',
    reason: '',
  });

  const canCreateManagedUser = hasPermission('admin.user.manage') || hasRole(['SUPER_ADMIN', 'ADMIN', 'HUMAN_RESOURCE']);
  const canViewIncompleteRegistrations = hasPermission('user.read') || hasRole(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER_CARE', 'HUMAN_RESOURCE', 'AUDIT']);

  const loadUsers = (silent = false) => {
    if (!hasPermission('user.read')) return;
    
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    api.admin.users.search()
      .then(res => {
        setUsers(toArray(res).map(normalizeUser));
        setError(null);
      })
      .catch((err: any) => {
        setError('Integrations mode: Backend unavailable');
        if (!silent) setUsers([]);
      })
      .finally(() => {
        if (silent) setIsRefreshing(false);
        else setIsLoading(false);
      });
  };

  const loadIncompleteRegistrations = () => {
    if (!canViewIncompleteRegistrations) return;
    setIsLoadingIncomplete(true);
    api.admin.users.incompleteRegistrations({ limit: 50 })
      .then(res => {
        setIncompleteRegistrations(toArray<IncompleteRegistration>(res));
        setIncompleteError(null);
      })
      .catch((err: any) => {
        setIncompleteError(err?.message || 'Unable to load incomplete registrations');
        setIncompleteRegistrations([]);
      })
      .finally(() => setIsLoadingIncomplete(false));
  };

  useEffect(() => {
    loadUsers();
    loadIncompleteRegistrations();
  }, [hasPermission, canViewIncompleteRegistrations]);

  const createManagedUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canCreateManagedUser) return;
    if (!newUser.email.trim() && !newUser.phone.trim()) {
      setCreateError('Provide at least one contact channel: email or phone.');
      setCreateSuccess(null);
      return;
    }

    setIsCreatingUser(true);
    setCreateError(null);
    setCreateSuccess(null);

    try {
      await api.admin.users.registerManaged({
        fullName: newUser.fullName.trim(),
        name: newUser.fullName.trim(),
        email: newUser.email.trim() || undefined,
        phone: newUser.phone.trim() || undefined,
        registryType: newUser.registryType,
        registry_type: newUser.registryType,
        reason: newUser.reason.trim() || 'Created from ORBI Node Control portal',
      });
      setCreateSuccess(`${newUser.registryType} user registration submitted through managed user protocol.`);
      setNewUser({ fullName: '', email: '', phone: '', registryType: 'CONSUMER', reason: '' });
      loadUsers(true);
    } catch (err: any) {
      setCreateError(err?.message || 'Unable to register managed customer user');
    } finally {
      setIsCreatingUser(false);
    }
  };

  if (!hasPermission('user.read')) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="w-16 h-16 text-[var(--color-orbi-danger)] opacity-50 mb-4" />
        <h2 className="text-xl text-[var(--color-orbi-text)] font-medium">Clearance Required</h2>
        <p className="text-[var(--color-orbi-text-muted)] mt-2">You do not have the required permissions to view user entities.</p>
      </div>
    );
  }

  const filteredUsers = users.filter(u => {
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    if (search && !u.name.toLowerCase().includes(search.toLowerCase()) && 
        !u.id.toLowerCase().includes(search.toLowerCase()) &&
        !u.email.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="w-full">
      <AnimatePresence mode="wait">
        {selectedUser ? (
          <motion.div 
            key="detail"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
            className="w-full"
          >
            <UserDetailPanel user={selectedUser} onClose={() => setSelectedUser(null)} />
          </motion.div>
        ) : (
          <motion.div 
            key="list"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
            className="space-y-6 max-w-6xl mx-auto w-full pb-10"
          >
            <div className="flex items-center justify-between mb-8">
              <div>
                <h1 className="text-3xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight flex items-center gap-3">
                  <Users className="w-8 h-8 text-[var(--color-orbi-accent)]" />
                  <span>Users & Identities</span>
                </h1>
                <p className="text-sm text-[var(--color-orbi-text-muted)] mt-1">Manage platform consumers, service agents, and KYB profiles.</p>
              </div>
              <div className="flex space-x-3">
                <button onClick={() => loadUsers(true)} className="px-4 py-2 hover:bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] text-sm font-medium rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors flex items-center space-x-2">
                  <RefreshCw className={clsx('w-4 h-4', isRefreshing && 'animate-spin')} />
                  <span>Refresh</span>
                </button>
                <button className="px-4 py-2 hover:bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] text-sm font-medium rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors flex items-center space-x-2">
                  <Download className="w-4 h-4" />
                  <span>Export Registry</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-6">
              <form onSubmit={createManagedUser} className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl">
                <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2 mb-3">
                  <UserPlus className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Managed Customer Registration
                </h2>
                <p className="text-xs text-[var(--color-orbi-text-muted)] leading-relaxed mb-5">
                  This creates a customer/service identity only. Staff and HR employees must be created from Staff & HR, never from this user registry.
                </p>
                <div className="space-y-4">
                  <label>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block">Full Name</span>
                    <input className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]" value={newUser.fullName} onChange={(event) => setNewUser((prev) => ({ ...prev, fullName: event.target.value }))} required disabled={!canCreateManagedUser} />
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label>
                      <span className="text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block">Email</span>
                      <input className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]" type="email" value={newUser.email} onChange={(event) => setNewUser((prev) => ({ ...prev, email: event.target.value }))} disabled={!canCreateManagedUser} />
                    </label>
                    <label>
                      <span className="text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block">Phone</span>
                      <input className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]" value={newUser.phone} onChange={(event) => setNewUser((prev) => ({ ...prev, phone: event.target.value }))} disabled={!canCreateManagedUser} />
                    </label>
                  </div>
                  <label>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block">Registry Type</span>
                    <select className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]" value={newUser.registryType} onChange={(event) => setNewUser((prev) => ({ ...prev, registryType: event.target.value }))} disabled={!canCreateManagedUser}>
                      <option value="CONSUMER">CONSUMER</option>
                      <option value="MERCHANT">MERCHANT CANDIDATE</option>
                      <option value="AGENT">AGENT CANDIDATE</option>
                    </select>
                  </label>
                  <label>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-[var(--color-orbi-text-muted)] mb-2 block">Creation Reason</span>
                    <textarea className="w-full min-h-20 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--color-orbi-text)] outline-none focus:border-[var(--color-orbi-accent)]" value={newUser.reason} onChange={(event) => setNewUser((prev) => ({ ...prev, reason: event.target.value }))} placeholder="Support case, compliance onboarding, assisted registration..." disabled={!canCreateManagedUser} />
                  </label>
                </div>
                {createError ? <div className="mt-4 bg-red-500/10 border border-red-500/20 text-[var(--color-orbi-danger)] rounded-xl p-3 text-sm">{createError}</div> : null}
                {createSuccess ? <div className="mt-4 bg-emerald-500/10 border border-emerald-500/20 text-[var(--color-orbi-success)] rounded-xl p-3 text-sm">{createSuccess}</div> : null}
                <button type="submit" disabled={!canCreateManagedUser || isCreatingUser} className="mt-5 w-full bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-light)] text-black rounded-xl py-3 font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2 disabled:opacity-50">
                  {isCreatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  Register Managed User
                </button>
              </form>

              <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl">
                <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] mb-3">Account Protocol Guardrails</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {[
                    ['Staff', 'Use Staff & HR only. Creates public.staff identity with role and permissions.'],
                    ['Customer', 'Use managed customer registration. Never receives staff permissions.'],
                    ['Merchant / Agent', 'Create as candidate/customer first, then approve service access in Merchants & Agents.'],
                  ].map(([label, copy]) => (
                    <div key={label} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-4">
                      <div className="text-[var(--color-orbi-accent)] font-bold uppercase tracking-widest mb-2">{label}</div>
                      <p className="text-[var(--color-orbi-text-muted)] leading-relaxed">{copy}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {canViewIncompleteRegistrations ? (
              <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[var(--color-orbi-warning)]" />
                      Incomplete Registrations
                    </h2>
                    <p className="text-xs text-[var(--color-orbi-text-muted)] mt-2 max-w-3xl leading-relaxed">
                      Pending signups remain available for 24 hours so customer care can help users finish OTP activation before automatic cleanup.
                    </p>
                  </div>
                  <button onClick={loadIncompleteRegistrations} disabled={isLoadingIncomplete} className="px-4 py-2 hover:bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] text-sm font-medium rounded-md text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors flex items-center space-x-2">
                    <RefreshCw className={clsx('w-4 h-4', isLoadingIncomplete && 'animate-spin')} />
                    <span>Refresh Queue</span>
                  </button>
                </div>

                {incompleteError ? (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/10 text-[var(--color-orbi-danger)] p-4 text-sm">
                    {incompleteError}
                  </div>
                ) : isLoadingIncomplete ? (
                  <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-6 text-center text-[var(--color-orbi-text-muted)]">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--color-orbi-accent)]" />
                    Loading incomplete registration queue...
                  </div>
                ) : incompleteRegistrations.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-[var(--color-orbi-success)]">
                    No incomplete registrations need support right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {incompleteRegistrations.map((item) => {
                      const name = item.fullName || item.email || item.phone || 'Pending ORBI user';
                      const expires = item.activationExpiresAt ? new Date(item.activationExpiresAt).toLocaleString() : 'No expiry recorded';
                      const hoursRemaining = item.hoursRemaining ?? null;
                      return (
                        <div key={`${item.sourceTable}-${item.id}`} className="rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)] p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-[var(--color-orbi-text)] font-bold">{name}</div>
                              <div className="text-[11px] text-[var(--color-orbi-text-muted)] font-mono mt-1">{item.customerId || item.id}</div>
                            </div>
                            <span className={clsx(
                              'px-2.5 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border',
                              item.expired
                                ? 'bg-red-500/10 text-[var(--color-orbi-danger)] border-red-500/20'
                                : 'bg-amber-500/10 text-[var(--color-orbi-warning)] border-amber-500/20',
                            )}>
                              {item.status || 'pending'}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2 mt-4">
                            <span className="px-2.5 py-1 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest">
                              {item.registryType || 'CONSUMER'}
                            </span>
                            <span className="px-2.5 py-1 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest">
                              {item.sourceTable || 'users'}
                            </span>
                            <span className="px-2.5 py-1 rounded-full bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest">
                              {hoursRemaining === null ? '24h window' : `${hoursRemaining}h left`}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 text-xs">
                            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3">
                              <div className="text-[var(--color-orbi-text-muted)] uppercase tracking-widest text-[10px] mb-1">Email</div>
                              <div className="text-[var(--color-orbi-text)] truncate">{item.email || 'Not provided'}</div>
                            </div>
                            <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-3">
                              <div className="text-[var(--color-orbi-text-muted)] uppercase tracking-widest text-[10px] mb-1">Phone</div>
                              <div className="text-[var(--color-orbi-text)] truncate">{item.phone || 'Not provided'}</div>
                            </div>
                          </div>

                          <div className="text-[11px] text-[var(--color-orbi-text-muted)] mt-4">
                            Activation expires: <span className="text-[var(--color-orbi-text)]">{expires}</span>
                          </div>

                          <div className="flex flex-wrap gap-2 mt-4">
                            {item.email ? (
                              <a href={`mailto:${item.email}?subject=Complete your ORBI account activation`} className="px-3 py-2 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] text-xs flex items-center gap-2">
                                <Mail className="w-3.5 h-3.5" /> Email
                              </a>
                            ) : null}
                            {item.phone ? (
                              <a href={`tel:${item.phone}`} className="px-3 py-2 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:bg-[var(--color-orbi-surface-hover)] text-xs flex items-center gap-2">
                                <PhoneCall className="w-3.5 h-3.5" /> Call
                              </a>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl">
              <div className="p-4 border-b border-[var(--color-orbi-border)] bg-[#1D1D20] flex items-center justify-between">
                <div className="flex items-center gap-4 w-96 relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-orbi-text-muted)]" />
                  <input 
                    type="text" 
                    placeholder="Search Name, Email or ID..." 
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-md pl-9 pr-4 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] transition-colors text-[var(--color-orbi-text)] placeholder:text-zinc-600 font-mono"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <Filter className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
                  <select 
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-xs rounded-md px-3 py-1.5 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors uppercase tracking-widest font-semibold"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="pending">Pending KYC</option>
                  </select>
                </div>
              </div>

              <table className="w-full text-left bg-[var(--color-orbi-surface)]">
                <thead className="bg-[#141416] text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] border-b border-[var(--color-orbi-border)]">
                  <tr>
                    <th className="px-6 py-4 font-normal">Identity</th>
                    <th className="px-6 py-4 font-normal">Internal ID & Joined</th>
                    <th className="px-6 py-4 font-normal">Status & KYC</th>
                    <th className="px-6 py-4 font-normal text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-orbi-border)] text-sm">
                  {isLoading ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-[var(--color-orbi-text-muted)]">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[var(--color-orbi-accent)]" />
                        <span className="text-xs uppercase tracking-widest">Loading Registry...</span>
                      </td>
                    </tr>
                  ) : error && users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center">
                        <AlertTriangle className="w-6 h-6 mx-auto mb-2 text-[var(--color-orbi-danger)]" />
                        <span className="text-sm text-[var(--color-orbi-danger)] font-mono">{error}</span>
                      </td>
                    </tr>
                  ) : filteredUsers.map((user) => (
                    <tr key={user.id} onClick={() => setSelectedUser(user)} className="hover:bg-white/[0.02] transition-colors cursor-pointer group">
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] flex items-center justify-center font-display text-[var(--color-orbi-text)] group-hover:bg-[var(--color-orbi-accent)] group-hover:text-black group-hover:border-[var(--color-orbi-accent)] transition-all">
                            {user.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="text-[var(--color-orbi-text)] font-medium">{user.name}</div>
                            <div className="text-xs text-[var(--color-orbi-text-muted)] flex items-center gap-1.5 mt-0.5">
                              <Mail className="w-3 h-3" />
                              <span>{user.email}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="font-mono text-[var(--color-orbi-accent)] text-xs mb-1 hover:underline">{user.id}</div>
                        <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-wide">
                          Joined: {new Date(user.joinedAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <span className={clsx(
                          "text-[10px] px-2.5 py-1 rounded border uppercase tracking-widest font-bold flex items-center gap-1.5 w-max",
                          user.status === 'active' ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border-[var(--color-orbi-success)]/20" :
                          user.status === 'suspended' ? "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)] border-[var(--color-orbi-danger)]/20" :
                          "bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] border-[var(--color-orbi-warning)]/20"
                        )}>
                          {user.status === 'active' && <UserCheck className="w-3 h-3" />}
                          {user.status === 'suspended' && <UserX className="w-3 h-3" />}
                          {user.status === 'pending' && <ShieldCheck className="w-3 h-3" />}
                          {user.status}
                        </span>
                      </td>
                      <td className="px-6 py-5 text-right">
                        {hasPermission('user.update') ? (
                          <button className="text-[10px] font-bold tracking-widest uppercase border border-[var(--color-orbi-accent)]/50 px-3 py-1.5 rounded text-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors" onClick={(e) => { e.stopPropagation(); setSelectedUser(user); }}>
                            View Support Profile
                          </button>
                        ) : (
                          <span className="text-[10px] uppercase text-[var(--color-orbi-text-muted)]">Read Only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {error && users.length > 0 && (
                <div className="border-t border-amber-500/20 bg-amber-500/10 px-6 py-3 text-xs font-mono text-amber-300">
                  Background user refresh is degraded. Showing the last stable registry snapshot.
                </div>
              )}

              {filteredUsers.length === 0 && (
                <div className="py-20 text-center text-[var(--color-orbi-text-muted)] font-mono text-sm">
                  No users match the current criteria.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

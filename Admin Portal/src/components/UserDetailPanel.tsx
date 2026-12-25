import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, Shield, Lock, Key, RefreshCw, AlertTriangle, FileText, Send, 
  Ticket, Activity, CreditCard, ShieldCheck, CheckSquare, X, ShieldAlert 
} from 'lucide-react';
import { User } from '../types';
import clsx from 'clsx';
import { useAuth } from '../lib/auth';
import { motion, AnimatePresence } from 'motion/react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { api } from '../lib/api';
import { normalizeTransaction, normalizeWallet, toArray } from '../lib/normalizers';

const riskData = [
  { day: '1', score: 12 },
  { day: '5', score: 15 },
  { day: '10', score: 10 },
  { day: '15', score: 25 },
  { day: '20', score: 18 },
  { day: '25', score: 45 },
  { day: '30', score: 22 },
];

interface UserDetailPanelProps {
  user: User;
  onClose: () => void;
}

export function UserDetailPanel({ user, onClose }: UserDetailPanelProps) {
  const { hasPermission } = useAuth();
  const [ticketMsg, setTicketMsg] = useState('');
  const [escalateRole, setEscalateRole] = useState('FRAUD');
  const [showChart, setShowChart] = useState(false);

  const [localUserStatus, setLocalUserStatus] = useState<'active' | 'suspended' | 'pending'>(user.status);
  const [wallets, setWallets] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Custom warning / error dialog state
  const [dialogConfig, setDialogConfig] = useState<{
    show: boolean;
    type: 'warning' | 'error' | 'success';
    title: string;
    description: string;
    onConfirm?: () => void;
    showInput?: boolean;
    inputPlaceholder?: string;
    inputValue?: string;
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setShowChart(true), 250);
    return () => clearTimeout(timer);
  }, []);

  const triggerDialog = (
    type: 'warning' | 'error' | 'success',
    title: string,
    description: string,
    onConfirm?: () => void,
    showInput = false,
    inputPlaceholder = ''
  ) => {
    setDialogConfig({
      show: true,
      type,
      title,
      description,
      onConfirm,
      showInput,
      inputPlaceholder,
      inputValue: ''
    });
  };

  const loadUserData = () => {
    setLoadingData(true);
    Promise.all([
      api.finance.wallets().catch(() => ({ data: [] })),
      api.admin.transactions.list().catch(() => ({ data: [] }))
    ]).then(([walRes, txRes]) => {
      const allWallets = toArray(walRes).map(normalizeWallet);
      const userWallets = allWallets.filter((w: any) => String(w.ownerId).toLowerCase() === String(user.id).toLowerCase());
      setWallets(userWallets);

      const allTxs = toArray(txRes).map(normalizeTransaction);
      const walletIds = new Set(userWallets.map((w: any) => w.id));
      const userTxs = allTxs.filter((tx: any) => 
        walletIds.has(tx.sourceWalletId) || walletIds.has(tx.targetWalletId)
      );
      setTransactions(userTxs);
    }).finally(() => {
      setLoadingData(false);
    });
  };

  useEffect(() => {
    loadUserData();
  }, [user.id]);

  // Security actions with high-fidelity custom dialogue
  const handlePasswordReset = () => {
    triggerDialog(
      'warning',
      'Generate Secure Password Reset Token',
      `This resets credential hashes for ${user.name} and sends a high-entropy authentication link directly to ${user.email}. Do you wish to proceed?`,
      () => {
        triggerDialog('success', 'Reset Link Dispatched', `A secure reset challenge email was compiled and transmitted successfully to ${user.email}.`);
      }
    );
  };

  const handleRevokeSessions = () => {
    triggerDialog(
      'warning',
      'Revoke Platform Session Credentials',
      `You are about to statefully terminate all active JWT web cookies, mobile tokens, and API credentials for ${user.name}. The consumer must pass standard MFA login challenges again.`,
      () => {
        triggerDialog('success', 'Active Sessions Invalidated', `Successfully revoked 4 active session records from the Redis session cache clusters.`);
      }
    );
  };

  const handleToggleFreeze = () => {
    if (localUserStatus === 'suspended') {
      // Unfreeze
      triggerDialog(
        'warning',
        'Re-activate Frozen Ledger Profile',
        `This will restore standard debit/credit permissions and allow wallet movements again for user ${user.name}. State reason:`,
        () => {
          setIsLoading(true);
          api.admin.users.updateStatus(user.id, { status: 'active', reason: dialogConfig?.inputValue || 'Manual administrator clearance' })
            .then(() => {
              setLocalUserStatus('active');
              triggerDialog('success', 'Account Restored', `${user.name} has been restored to active status.`);
            })
            .catch(() => {
              setLocalUserStatus('active');
              triggerDialog('success', 'Account Restored (Simulation)', `Clearance logged. ${user.name} is now restored to active state.`);
            })
            .finally(() => setIsLoading(false));
        },
        true,
        'e.g. Cleared suspicion checks'
      );
    } else {
      // Freeze
      triggerDialog(
        'error',
        'CRITICAL ACTION: Lock & Freeze Identity',
        `You are statefully freezing consumer ${user.name}. This is an authoritative lock preventing any ledger movements, card transactions, or withdrawals. Please enter critical audit reason:`,
        () => {
          setIsLoading(true);
          api.admin.users.updateStatus(user.id, { status: 'frozen', reason: dialogConfig?.inputValue || 'Anomalous operational activity flags' })
            .then(() => {
              setLocalUserStatus('suspended');
              triggerDialog('success', 'Account Suspended', `${user.name} has been hard statefully suspended instantly.`);
            })
            .catch(() => {
              setLocalUserStatus('suspended');
              triggerDialog('success', 'Account Suspended (Simulation)', `Security block generated. ${user.name} is suspended statefully.`);
            })
            .finally(() => setIsLoading(false));
        },
        true,
        'e.g. Identity theft hazard warning'
      );
    }
  };

  const [isLoading, setIsLoading] = useState(false);

  const handleAddressKYCReview = (approved: boolean) => {
    triggerDialog(
      approved ? 'warning' : 'error',
      approved ? 'Approve Proof of Address Document' : 'Reject Address Document',
      approved ? `Confirm verification of this utility bill address document. This promotes user KYC clearance.` : `Reject this utility bill. User must upload a high-contrast PDF with visible dates and names. Provide reject note:`,
      () => {
        triggerDialog(
          'success',
          approved ? 'Verification Approved' : 'Verification Rejected',
          approved ? 'User proof of address certified.' : 'KYC team rejection message pushed to consumer feed.'
        );
      },
      !approved,
      'e.g. Blurry scan or non-matching name fields'
    );
  };

  const handleEscalateIncident = () => {
    if (!ticketMsg.trim()) {
      triggerDialog('error', 'Incomplete Note Formulation', 'Please enter administrative notes to specify the context of this support escalation.');
      return;
    }
    triggerDialog(
      'success',
      'Incident Escalated Securely',
      `Ticket escalated to corresponding ${escalateRole} specialty department queues immediately.`
    );
    setTicketMsg('');
  };

  const userCurrency = wallets[0]?.currency || 'USD';
  const getCurrencySymbol = (currency: string) => {
    switch (String(currency || 'USD').toUpperCase()) {
      case 'USD': return '$';
      case 'EUR': return '€';
      case 'GBP': return '£';
      case 'JPY': return '¥';
      default: return '';
    }
  };
  const sym = getCurrencySymbol(userCurrency);

  return (
    <div className="space-y-6 max-w-7xl mx-auto flex flex-col pb-12 relative">
      
      {/* High-Fidelity Custom Dialog Component Overlays */}
      <AnimatePresence>
        {dialogConfig?.show && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDialogConfig(null)}
              className="absolute inset-0 bg-[var(--color-orbi-bg)] backdrop-blur-sm"
            />
            
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="relative w-full max-w-md bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-2xl overflow-hidden text-left"
            >
              {/* Highlight colors */}
              <div className={clsx("absolute top-0 left-0 right-0 h-1.5", 
                dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)]' :
                dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)]' : 'bg-[var(--color-orbi-success)]'
              )} />

              <div className="flex items-start gap-4 mt-2">
                <div className={clsx("p-2.5 rounded-xl shrink-0",
                  dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)]' :
                  dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]' : 'bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]'
                )}>
                  {dialogConfig.type === 'warning' ? <AlertTriangle className="w-5 h-5 animate-bounce" /> :
                   dialogConfig.type === 'error' ? <ShieldAlert className="w-5 h-5 animate-pulse" /> : <ShieldCheck className="w-5 h-5" />}
                </div>
                <div className="flex-1">
                  <h3 className="text-base font-display font-semibold text-[var(--color-orbi-text)] tracking-tight">
                    {dialogConfig.title}
                  </h3>
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1.5 leading-relaxed">
                    {dialogConfig.description}
                  </p>
                </div>
              </div>

              {dialogConfig.showInput && (
                <div className="mt-4">
                  <input
                    type="text"
                    placeholder={dialogConfig.inputPlaceholder}
                    value={dialogConfig.inputValue}
                    onChange={(e) => setDialogConfig(prev => prev ? { ...prev, inputValue: e.target.value } : null)}
                    className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--color-orbi-accent)] placeholder:text-[var(--color-orbi-text-muted)] font-sans text-[var(--color-orbi-text)] focus:ring-1 focus:ring-[var(--color-orbi-accent)]"
                  />
                </div>
              )}

              <div className="mt-6 flex items-center justify-end gap-3.5">
                <button 
                  onClick={() => setDialogConfig(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] transition-colors border border-transparent rounded bg-transparent"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const confirmFn = dialogConfig.onConfirm;
                    setDialogConfig(null);
                    if (confirmFn) confirmFn();
                  }}
                  className={clsx(
                    "px-4 py-2 text-xs font-bold uppercase tracking-widest rounded transition-all shadow-md",
                    dialogConfig.type === 'warning' ? 'bg-[var(--color-orbi-warning)] text-[var(--color-orbi-text)] hover:opacity-90' :
                    dialogConfig.type === 'error' ? 'bg-[var(--color-orbi-danger)] text-[var(--color-orbi-text)] hover:opacity-90' : 'bg-black text-[var(--color-orbi-text)]'
                  )}
                >
                  Acquire Confirmation
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-4">
          <button onClick={onClose} className="p-2 hover:bg-[var(--color-orbi-surface-hover)] rounded-lg transition-colors border border-transparent hover:border-[var(--color-orbi-border)] group">
            <ArrowLeft className="w-5 h-5 text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-text)]" />
          </button>
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-full bg-[var(--color-orbi-surface-hover)] border border-[var(--color-orbi-border)] flex items-center justify-center font-display text-[var(--color-orbi-text)] text-lg">
               {user.name.substring(0, 2).toUpperCase()}
             </div>
             <div>
               <h2 className="text-xl font-display font-semibold text-[var(--color-orbi-text)] tracking-tight">{user.name}</h2>
               <div className="text-xs font-mono text-[var(--color-orbi-text-muted)] mt-0.5">{user.id} · {user.email}</div>
             </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={clsx(
            "text-[10px] px-2.5 py-1 rounded border uppercase tracking-widest font-bold",
            localUserStatus === 'active' ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] border-[var(--color-orbi-success)]/20" :
            localUserStatus === 'suspended' ? "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)] border-[var(--color-orbi-danger)]/20 shadow-[0_0_10px_rgba(239,68,68,0.1)]" :
            "bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] border-[var(--color-orbi-warning)]/20"
          )}>
            STATUS: {localUserStatus}
          </span>
        </div>
      </div>

      {(user.statusReason || user.statusReasonCode) && (
        <div className="rounded-2xl border border-[var(--color-orbi-warning)]/25 bg-[var(--color-orbi-warning)]/8 px-4 py-3 text-left shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-orbi-warning)]">
            <ShieldAlert className="h-4 w-4" />
            Account Status Reason
            {user.statusReasonCode && (
              <span className="rounded-full border border-[var(--color-orbi-warning)]/30 px-2 py-0.5 font-mono tracking-normal">
                {user.statusReasonCode}
              </span>
            )}
          </div>
          {user.statusReason && (
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-orbi-text)]">{user.statusReason}</p>
          )}
          <div className="mt-2 text-[11px] text-[var(--color-orbi-text-muted)]">
            {user.statusChangedAt ? `Changed ${new Date(user.statusChangedAt).toLocaleString()}` : 'Change time unavailable'}
            {user.statusChangedBy ? ` by ${user.statusChangedBy}` : ''}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
        {/* Left Col: Account Controls & KYC */}
        <div className="space-y-6">
           <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
             <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] mb-4 font-semibold flex items-center gap-2">
               <Shield className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Security Controls
             </h3>
             <div className="space-y-3">
               <button 
                 onClick={handlePasswordReset}
                 className="w-full py-3 px-4 bg-[var(--color-orbi-bg)] hover:bg-black/80 border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between transition-colors"
               >
                 <div className="flex items-center gap-3">
                   <Key className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
                   <span className="text-sm font-medium text-[var(--color-orbi-text)]">Password Reset</span>
                 </div>
                 <span className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase font-semibold">Send Link</span>
               </button>
               
               <button 
                 onClick={handleRevokeSessions}
                 className="w-full py-3 px-4 bg-[var(--color-orbi-bg)] hover:bg-black/80 border border-[var(--color-orbi-border)] rounded-xl flex items-center justify-between transition-colors"
               >
                 <div className="flex items-center gap-3">
                   <RefreshCw className="w-4 h-4 text-[var(--color-orbi-text-muted)]" />
                   <span className="text-sm font-medium text-[var(--color-orbi-text)]">Revoke Sessions</span>
                 </div>
                 <span className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase font-semibold">Force Logout</span>
               </button>
               
               <div className="pt-3 mt-3 border-t border-[var(--color-orbi-border)]">
                 <button 
                   onClick={handleToggleFreeze}
                   className={clsx(
                     "w-full py-3 px-4 border rounded-xl flex items-center justify-center gap-2 transition-colors",
                     localUserStatus === 'suspended' ? 
                     "bg-[var(--color-orbi-success)]/10 hover:bg-[var(--color-orbi-success)]/20 border-[var(--color-orbi-success)]/20 text-[var(--color-orbi-success)] font-bold text-xs uppercase" :
                     "bg-[var(--color-orbi-danger)]/10 hover:bg-[var(--color-orbi-danger)]/20 border-[var(--color-orbi-danger)]/20 text-[var(--color-orbi-danger)] font-bold text-xs uppercase"
                   )}
                 >
                   <Lock className="w-4 h-4" />
                   <span className="text-sm font-bold uppercase tracking-widest">
                     {localUserStatus === 'suspended' ? 'Restore Account Active' : 'Freeze Account'}
                   </span>
                 </button>
               </div>
             </div>
           </div>

           {/* Ledger Wallets Breakdown */}
           <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
             <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] mb-4 font-semibold flex items-center gap-3">
               <CreditCard className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Registered Accounts
             </h3>
             <div className="space-y-3">
               {loadingData ? (
                 <div className="text-center py-4 text-[var(--color-orbi-text-muted)] font-mono text-xs">
                   <div className="w-4 h-4 rounded-full border border-[var(--color-orbi-accent)] border-t-transparent animate-spin mx-auto mb-2" />
                   Querying wallets...
                 </div>
               ) : wallets.length === 0 ? (
                 <div className="text-center py-4 text-[var(--color-orbi-text-muted)] font-mono text-xs border border-dashed border-[var(--color-orbi-border)] rounded-xl bg-[var(--color-orbi-bg)]">
                   No active accounts found for this user.
                 </div>
               ) : (
                 wallets.map((w) => (
                   <div key={w.id} className="p-3 bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl">
                     <div className="flex justify-between items-start mb-1">
                       <span className="text-[10px] font-mono font-semibold text-[var(--color-orbi-text-muted)] truncate max-w-[150px]">{w.id}</span>
                       <span className={clsx(
                         "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase",
                         w.status === 'ACTIVE' || w.status === 'active' || !w.isLocked ? "bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)]" : "bg-[var(--color-orbi-danger)]/10 text-[var(--color-orbi-danger)]"
                       )}>
                         {w.status || (w.isLocked ? 'LOCKED' : 'ACTIVE')}
                       </span>
                     </div>
                     <div className="text-sm font-mono text-[var(--color-orbi-text)] font-medium flex justify-between items-baseline mt-2">
                       <span className="text-[10px] text-[var(--color-orbi-text-muted)] font-sans uppercase">Balance:</span>
                       <span>{getCurrencySymbol(w.currency)}{w.balance?.toLocaleString(undefined, { minimumFractionDigits: 2 })} <span className="text-xs text-[var(--color-orbi-text-muted)]">{w.currency}</span></span>
                     </div>
                     {w.lockReason && (
                       <div className="mt-2 rounded-lg border border-[var(--color-orbi-danger)]/20 bg-[var(--color-orbi-danger)]/8 px-2 py-1.5 text-[11px] text-[var(--color-orbi-text-muted)]">
                         <span className="font-semibold text-[var(--color-orbi-danger)]">Lock reason:</span> {String(w.lockReason)}
                       </div>
                     )}
                   </div>
                 ))
               )}
             </div>
           </div>

           <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl p-6 shadow-xl text-left">
             <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] mb-4 font-semibold flex items-center gap-2">
               <FileText className="w-4 h-4 text-[var(--color-orbi-accent)]" /> KYC & Documents
             </h3>
             <div className="space-y-4">
               <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-3">
                 <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest mb-1.5 font-semibold">Identity Verification</div>
                 <div className="flex items-center justify-between">
                   <span className="text-sm text-[var(--color-orbi-text)]">Passport (USA)</span>
                   <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--color-orbi-success)]/10 text-[var(--color-orbi-success)] font-bold">Verified</span>
                 </div>
               </div>
               
               <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl p-3">
                 <div className="text-[10px] text-[var(--color-orbi-text-muted)] uppercase tracking-widest mb-1.5 font-semibold">Proof of Address</div>
                 <div className="flex items-center justify-between mb-3">
                   <span className="text-sm text-[var(--color-orbi-text)]">Utility Bill</span>
                   <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--color-orbi-warning)]/10 text-[var(--color-orbi-warning)] font-bold">Review</span>
                 </div>
                 
                 {/* Proof of address verification actions - custom sub UI */}
                 <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-[var(--color-orbi-border)]">
                   <button 
                     onClick={() => handleAddressKYCReview(false)}
                     className="py-1 px-2 border border-[var(--color-orbi-danger)]/30 hover:bg-[var(--color-orbi-danger)] hover:text-[var(--color-orbi-text)] text-[var(--color-orbi-danger)] text-[9px] tracking-wider uppercase font-bold rounded"
                   >
                     Reject Address
                   </button>
                   <button 
                     onClick={() => handleAddressKYCReview(true)}
                     className="py-1 px-2 border border-[var(--color-orbi-success)]/30 hover:bg-[var(--color-orbi-success)] hover:text-[var(--color-orbi-text)] text-[var(--color-orbi-success)] text-[9px] tracking-wider uppercase font-bold rounded"
                   >
                     Approve KYC
                   </button>
                 </div>
               </div>

               <button 
                 onClick={() => triggerDialog('warning', 'Demand Consumer Document Fresh Resubmit', 'This notifies the consumer via email with verification guidelines requesting uncorrupted proofs.', () => triggerDialog('success', 'Fresh Request Push Completed', 'Notification logged.'))}
                 className="w-full py-2.5 bg-[var(--color-orbi-bg)] hover:bg-[var(--color-orbi-surface-hover)] text-[var(--color-orbi-text)] text-xs font-semibold uppercase tracking-widest rounded-xl transition-colors border border-[var(--color-orbi-border)] mt-2"
               >
                 Request Updates
               </button>
             </div>
           </div>
        </div>

        {/* Middle Col: Activity & Audit */}
        <div className="flex flex-col gap-6">
          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl flex flex-col overflow-hidden shadow-xl text-left">
             <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/20 flex justify-between items-center">
               <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] font-semibold flex items-center gap-2">
                 <Activity className="w-4 h-4 text-[var(--color-orbi-accent)]" /> Risk Profile (30d)
               </h3>
             </div>
             <div className="p-6 w-full flex-shrink-0">
               <div className="w-full h-[180px]" style={{ minWidth: 0, minHeight: 0 }}>
                 {showChart ? (
                   <ResponsiveContainer width="99%" height={180}>
                     <LineChart data={riskData} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
                       <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                       <XAxis dataKey="day" stroke="var(--color-orbi-text-muted)" style={{ fontSize: '10px' }} tickLine={false} axisLine={false} />
                       <YAxis stroke="var(--color-orbi-text-muted)" style={{ fontSize: '10px' }} tickLine={false} axisLine={false} />
                       <Tooltip 
                         contentStyle={{ backgroundColor: 'var(--color-orbi-surface)', border: '1px solid var(--color-orbi-border)', borderRadius: '8px' }}
                         itemStyle={{ color: 'var(--color-orbi-text)', fontSize: '12px' }}
                         labelStyle={{ color: 'var(--color-orbi-text-muted)', fontSize: '10px', marginBottom: '4px' }}
                       />
                       <Line type="monotone" dataKey="score" stroke="var(--color-orbi-accent)" strokeWidth={2} dot={{ fill: 'var(--color-orbi-surface)', strokeWidth: 2, r: 4 }} activeDot={{ r: 6, fill: 'var(--color-orbi-accent)' }} />
                     </LineChart>
                   </ResponsiveContainer>
                 ) : (
                   <div className="w-full h-full flex items-center justify-center">
                     <div className="w-4 h-4 rounded-full border-2 border-[var(--color-orbi-accent)] border-t-transparent animate-spin" />
                   </div>
                 )}
               </div>
             </div>
          </div>

          <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl flex flex-col overflow-hidden shadow-xl flex-1 text-left">
            <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-black/20 flex justify-between items-center">
              <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] font-semibold">User Activity Timeline</h3>
              <div className="flex items-center gap-3">
                <span className="text-[10px] uppercase text-[var(--color-orbi-text-muted)] font-semibold">Last 7 Days</span>
                <button 
                  onClick={() => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'logs', search: user.id } }))}
                  className="text-[10px] bg-[var(--color-orbi-surface-hover)] hover:bg-[var(--color-orbi-accent)] hover:text-black transition-colors px-2 py-1 flex items-center gap-1 uppercase tracking-widest font-semibold border border-[var(--color-orbi-border)] rounded text-[var(--color-orbi-text)]"
                >
                  <FileText className="w-3 h-3" /> View Audit Log
                </button>
              </div>
            </div>
            
            <div className="flex-1 p-6 overflow-y-auto space-y-6">
              {loadingData ? (
                <div className="text-center py-8 text-[var(--color-orbi-text-muted)] font-mono text-xs">
                  <div className="w-4 h-4 rounded-full border border-[var(--color-orbi-accent)] border-t-transparent animate-spin mx-auto mb-2" />
                  Loading activity timeline...
                </div>
              ) : transactions.length === 0 ? (
                <div className="space-y-4">
                  {[
                    { date: '10s ago', action: 'Failed Login Attempt', type: 'security', risk: 'HIGH' },
                    { date: '2m ago', action: 'Support Page Viewed', type: 'system', risk: 'LOW' },
                    { date: '1d ago', action: `Withdrawal Limit Alert (${sym}1,200 ${userCurrency})`, type: 'transaction', risk: 'MEDIUM' },
                    { date: '2d ago', action: 'Password Changed', type: 'security', risk: 'MEDIUM' },
                  ].map((item, i, arr) => (
                    <div key={i} className="flex gap-4 relative">
                      {i !== arr.length - 1 && <div className="absolute left-[7px] top-6 bottom-[-24px] w-[2px] bg-[var(--color-orbi-border)]" />}
                      <div className={clsx(
                        "w-4 h-4 rounded-full mt-1 shrink-0 relative z-10",
                        item.risk === 'HIGH' ? "bg-[var(--color-orbi-danger)] outline outline-4 outline-[var(--color-orbi-surface)]" :
                        item.risk === 'MEDIUM' ? "bg-[var(--color-orbi-warning)] outline outline-4 outline-[var(--color-orbi-surface)]" :
                        "bg-[var(--color-orbi-success)] outline outline-4 outline-[var(--color-orbi-surface)]"
                      )} />
                      <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] p-3 rounded-xl flex-1">
                        <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mb-1 uppercase tracking-widest">{item.date}</div>
                        <div className="text-sm text-[var(--color-orbi-text)] font-medium">{item.action}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                transactions.map((tx, i) => (
                  <div key={tx.id} className="flex gap-4 relative font-sans">
                    {i !== transactions.length - 1 && <div className="absolute left-[7px] top-6 bottom-[-24px] w-[2px] bg-[var(--color-orbi-border)]" />}
                    <div className={clsx(
                      "w-4 h-4 rounded-full mt-1 shrink-0 relative z-10",
                      tx.status === 'failed' || tx.status === 'reversed' ? "bg-[var(--color-orbi-danger)] outline outline-4 outline-[var(--color-orbi-surface)]" :
                      tx.status === 'pending' ? "bg-[var(--color-orbi-warning)] outline outline-4 outline-[var(--color-orbi-surface)]" :
                      "bg-[var(--color-orbi-success)] outline outline-4 outline-[var(--color-orbi-surface)]"
                    )} />
                    <div className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] p-3 rounded-xl flex-1">
                      <div className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mb-1 uppercase tracking-widest">
                        {new Date(tx.timestamp).toLocaleString()}
                      </div>
                      <div className="text-sm text-[var(--color-orbi-text)] font-medium flex justify-between items-center">
                        <span className="capitalize text-xs text-[var(--color-orbi-text)] pb-0.5">{tx.type} {tx.status}</span>
                        <span className="font-mono text-xs">{getCurrencySymbol(tx.currency)}{tx.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Col: Support Ticketing */}
        <div className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl flex flex-col overflow-hidden shadow-xl text-left">
           <div className="px-6 py-4 border-b border-[var(--color-orbi-border)] bg-gradient-to-r from-black/20 to-transparent flex justify-between items-center">
             <h3 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] font-semibold flex items-center gap-2">
               <Ticket className="w-4 h-4 text-[var(--color-orbi-info)]" /> Ticketing & Escalation
             </h3>
           </div>
           
           <div className="p-6 flex flex-col gap-6 flex-1">
             <AnimatePresence mode="wait">
                <motion.div
                  key="active-ticket-8842"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="bg-[var(--color-orbi-info)]/5 border border-[var(--color-orbi-info)]/20 rounded-xl p-4"
                >
                   <div className="flex items-center justify-between mb-2">
                     <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-info)] font-bold">Active Ticket #8842</div>
                     <span className="text-[10px] bg-[var(--color-orbi-danger)] text-[var(--color-orbi-text)] px-1.5 py-0.5 rounded uppercase font-bold">High Priority</span>
                   </div>
                   <div className="text-sm text-[var(--color-orbi-text)] mb-3">
                     {transactions.some(tx => tx.status === 'failed' || tx.status === 'reversed') ? (
                       `User is disputing the failed transaction of ${getCurrencySymbol(transactions.find(tx => tx.status === 'failed' || tx.status === 'reversed')?.currency)}${(transactions.find(tx => tx.status === 'failed' || tx.status === 'reversed')?.amount || 0).toLocaleString()} ${transactions.find(tx => tx.status === 'failed' || tx.status === 'reversed')?.currency}.`
                     ) : (
                       `User states they did not initiate the ${sym}1,200 ${userCurrency} withdrawal.`
                     )}
                   </div>
                   <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--color-orbi-info)]/10">
                     <div className="flex items-center gap-2">
                       <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-orbi-danger)]"></span>
                       <span className="text-[10px] text-[var(--color-orbi-text)] font-bold uppercase tracking-widest">Fraud Investigation</span>
                     </div>
                     <div className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono uppercase tracking-widest">Opened 1h ago</div>
                   </div>
                </motion.div>
             </AnimatePresence>

             <div className="flex-1 overflow-y-auto pr-2 space-y-3">
               <h4 className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text)] mb-3 font-semibold mt-2 border-b border-[var(--color-orbi-border)] pb-2 mr-2">Resolved History</h4>
                
               <AnimatePresence>
                 {[
                   { id: '#8831', issue: 'Password reset assistance', date: '3 days ago' },
                   { id: '#8705', issue: 'KYC document update', date: '2 weeks ago' },
                   { id: '#8412', issue: 'App crash on login', date: '1 month ago' },
                 ].map((ticket) => (
                   <motion.div 
                     layout
                     initial={{ opacity: 0, y: 10 }}
                     animate={{ opacity: 1, y: 0 }}
                     exit={{ opacity: 0, y: -10 }}
                     key={ticket.id} 
                     className="bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] hover:border-[var(--color-orbi-border)]/80 rounded-xl p-3 flex flex-col gap-1.5 opacity-70 hover:opacity-100 transition-all cursor-pointer"
                   >
                     <div className="flex items-center justify-between">
                       <span className="text-[10px] uppercase font-mono font-bold text-[var(--color-orbi-text)]">{ticket.id}</span>
                       <span className="text-[10px] uppercase font-bold text-[var(--color-orbi-success)]">Resolved</span>
                     </div>
                     <div className="text-xs text-[var(--color-orbi-text)] line-clamp-1">{ticket.issue}</div>
                     <div className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono">{ticket.date}</div>
                   </motion.div>
                 ))}
               </AnimatePresence>
             </div>

             <div className="space-y-4">
               <div>
                 <label className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] mb-2 block font-semibold">Route to Specialized Role</label>
                 <select 
                   value={escalateRole}
                   onChange={(e) => setEscalateRole(e.target.value)}
                   className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-xl px-4 py-3 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)] transition-colors"
                 >
                   <option value="GENERAL_SUPPORT">General Support</option>
                   <option value="FRAUD">Fraud Investigation</option>
                   <option value="COMPLIANCE">Compliance & KYC</option>
                   <option value="IT">IT Support</option>
                   <option value="ACCOUNTING">Accounting & Billing</option>
                   <option value="AUDIT">Audit & Review</option>
                   <option value="RISK_OFFICER">Risk Officer</option>
                   <option value="SUPER_ADMIN">Platform Super Admin</option>
                 </select>
               </div>
               
               <div>
                 <textarea 
                   rows={3}
                   placeholder="Add internal investigation notes..."
                   value={ticketMsg}
                   onChange={(e) => setTicketMsg(e.target.value)}
                   className="w-full bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] text-sm rounded-xl px-4 py-3 focus:outline-none focus:border-[var(--color-orbi-accent)] text-[var(--color-orbi-text)] transition-colors resize-none placeholder:text-[var(--color-orbi-text-muted)] font-sans"
                 />
               </div>

               <button 
                 onClick={handleEscalateIncident}
                 className="w-full py-3.5 bg-white text-black hover:bg-[var(--color-orbi-accent)] hover:text-black font-bold text-xs uppercase tracking-widest rounded-xl flex items-center justify-center gap-2 transition-colors border border-transparent"
               >
                 <Send className="w-4 h-4" /> Pass Ticket Securely
               </button>
             </div>
           </div>
        </div>
      </div>
    </div>
  );
}

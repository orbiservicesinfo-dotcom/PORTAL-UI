import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertTriangle, Info, X, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';
import { ORBI_EASE } from './Motion';

export interface ModalField {
  name: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'password';
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
  options?: { label: string; value: string }[];
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  defaultReason?: string;
  auditNotice?: string;
}

export interface FormOptions {
  title: string;
  description?: string;
  fields: ModalField[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
  auditNotice?: string;
}

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'error' | 'warning' | 'info';
}

interface ActionModalContextValue {
  confirm: (opts: ConfirmOptions) => Promise<{ confirmed: boolean; reason: string }>;
  openForm: (opts: FormOptions) => Promise<Record<string, string> | null>;
  toast: (title: string, tone?: ToastItem['tone'], description?: string) => void;
}

const ActionModalContext = createContext<ActionModalContextValue | undefined>(undefined);

type ActiveDialog =
  | {
      kind: 'confirm';
      options: ConfirmOptions;
      resolve: (value: { confirmed: boolean; reason: string }) => void;
    }
  | {
      kind: 'form';
      options: FormOptions;
      resolve: (value: Record<string, string> | null) => void;
    };

export function ActionModalProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const [reason, setReason] = useState('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((title: string, tone: ToastItem['tone'] = 'info', description?: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, title, tone, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  useEffect(() => {
    const onCoreError = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; message?: string }>).detail;
      toast(
        'ORBI Core sync error',
        'error',
        detail?.message || `Unable to sync ${detail?.action || 'action'} with ORBI Core.`
      );
    };
    window.addEventListener('orbi:core-mutation-error', onCoreError);
    return () => window.removeEventListener('orbi:core-mutation-error', onCoreError);
  }, [toast]);

  const confirm = useCallback((options: ConfirmOptions) => {
    setReason(options.defaultReason || '');
    setValidationError(null);
    return new Promise<{ confirmed: boolean; reason: string }>((resolve) => {
      setDialog({ kind: 'confirm', options, resolve });
    });
  }, []);

  const openForm = useCallback((options: FormOptions) => {
    const initial: Record<string, string> = {};
    for (const f of options.fields) {
      initial[f.name] = f.defaultValue ?? (f.options?.[0]?.value ?? '');
    }
    setFormValues(initial);
    setValidationError(null);
    return new Promise<Record<string, string> | null>((resolve) => {
      setDialog({ kind: 'form', options, resolve });
    });
  }, []);

  const closeDialog = () => {
    if (!dialog) return;
    if (dialog.kind === 'confirm') {
      dialog.resolve({ confirmed: false, reason: '' });
    } else {
      dialog.resolve(null);
    }
    setDialog(null);
    setValidationError(null);
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialog) return;

    if (dialog.kind === 'confirm') {
      if (dialog.options.requireReason && !reason.trim()) {
        setValidationError('An audit reason is required before submitting this action.');
        return;
      }
      dialog.resolve({ confirmed: true, reason: reason.trim() });
      setDialog(null);
      setValidationError(null);
      return;
    }

    for (const field of dialog.options.fields) {
      if (field.required && !String(formValues[field.name] || '').trim()) {
        setValidationError(`${field.label} is required.`);
        return;
      }
    }
    dialog.resolve(formValues);
    setDialog(null);
    setValidationError(null);
  };

  return (
    <ActionModalContext.Provider value={{ confirm, openForm, toast }}>
      {children}

      {/* Modal Dialog */}
      <AnimatePresence>
        {dialog && (
          <motion.div
            key="action-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: ORBI_EASE }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 backdrop-blur-[3px] p-4"
            role="dialog"
            aria-modal="true"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeDialog();
            }}
          >
            <motion.form
              key="action-modal-panel"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.18, ease: ORBI_EASE }}
              onSubmit={handleConfirmSubmit}
              className="w-full max-w-lg rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] shadow-2xl overflow-hidden"
            >
            <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[var(--color-orbi-border)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--color-orbi-text)] leading-snug">
                  {dialog.options.title}
                </h2>
                {dialog.options.description && (
                  <p className="mt-1.5 text-sm text-[var(--color-orbi-text-muted)] leading-relaxed">
                    {dialog.options.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-lg p-1.5 text-[var(--color-orbi-text-muted)] hover:bg-[var(--color-orbi-surface-hover)] hover:text-[var(--color-orbi-text)] transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
              {dialog.kind === 'confirm' && dialog.options.requireReason && (
                <div>
                  <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                    {dialog.options.reasonLabel || 'Audit reason'}
                    <span className="text-[var(--color-orbi-danger)] ml-1">*</span>
                  </label>
                  <textarea
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder={dialog.options.reasonPlaceholder || 'Document why this operational change is being executed…'}
                    rows={3}
                    autoFocus
                    className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2.5 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30 focus:border-[var(--color-orbi-accent)]"
                  />
                </div>
              )}

              {dialog.kind === 'form' &&
                dialog.options.fields.map((field) => (
                  <div key={field.name}>
                    <label className="block text-xs font-medium text-[var(--color-orbi-text-secondary)] mb-1.5">
                      {field.label}
                      {field.required && <span className="text-[var(--color-orbi-danger)] ml-1">*</span>}
                    </label>
                    {field.type === 'textarea' ? (
                      <textarea
                        value={formValues[field.name] ?? ''}
                        onChange={(e) => {
                          setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }));
                          if (validationError) setValidationError(null);
                        }}
                        placeholder={field.placeholder}
                        rows={3}
                        className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30 focus:border-[var(--color-orbi-accent)]"
                      />
                    ) : field.type === 'select' ? (
                      <select
                        value={formValues[field.name] ?? ''}
                        onChange={(e) => setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                        className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30 focus:border-[var(--color-orbi-accent)]"
                      >
                        {field.options?.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type || 'text'}
                        value={formValues[field.name] ?? ''}
                        onChange={(e) => {
                          setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }));
                          if (validationError) setValidationError(null);
                        }}
                        placeholder={field.placeholder}
                        className="w-full rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-bg)] px-3 py-2 text-sm text-[var(--color-orbi-text)] placeholder:text-[var(--color-orbi-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-orbi-accent)]/30 focus:border-[var(--color-orbi-accent)] tabular-nums"
                      />
                    )}
                  </div>
                ))}

              {validationError && (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--color-orbi-danger)]/30 bg-[var(--color-orbi-danger)]/10 px-3 py-2 text-xs text-[var(--color-orbi-danger)]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {dialog.options.auditNotice !== '' && (
                <div className="flex items-start gap-2 rounded-lg bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] px-3 py-2.5 text-xs text-[var(--color-orbi-text-muted)]">
                  <ShieldCheck className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0 mt-0.5" />
                  <span>
                    {dialog.options.auditNotice ||
                      'This action is signed with your staff identity and recorded in the immutable audit trail.'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)]">
              <button
                type="button"
                onClick={closeDialog}
                className="px-4 py-2 rounded-lg border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] text-sm font-medium text-[var(--color-orbi-text-secondary)] hover:bg-[var(--color-orbi-surface-hover)] transition-colors whitespace-nowrap shrink-0"
              >
                {dialog.options.cancelLabel || 'Cancel'}
              </button>
              <button
                type="submit"
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0',
                  dialog.options.tone === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : dialog.options.tone === 'warning'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[var(--color-orbi-accent)] hover:bg-[var(--color-orbi-accent-strong)]'
                )}
              >
                {dialog.options.confirmLabel || 'Confirm Action'}
              </button>
            </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Stack */}
      <div className="fixed bottom-5 right-5 z-[110] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2, ease: ORBI_EASE }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] px-4 py-3 shadow-lg"
            >
              {item.tone === 'success' && <CheckCircle2 className="w-4 h-4 text-[var(--color-orbi-success)] shrink-0 mt-0.5" />}
              {item.tone === 'error' && <AlertTriangle className="w-4 h-4 text-[var(--color-orbi-danger)] shrink-0 mt-0.5" />}
              {item.tone === 'warning' && <AlertTriangle className="w-4 h-4 text-[var(--color-orbi-warning)] shrink-0 mt-0.5" />}
              {item.tone === 'info' && <Info className="w-4 h-4 text-[var(--color-orbi-info)] shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--color-orbi-text)]">{item.title}</p>
                {item.description && (
                  <p className="text-xs text-[var(--color-orbi-text-muted)] mt-0.5">{item.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== item.id))}
                className="text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ActionModalContext.Provider>
  );
}

export function useActionModal() {
  const ctx = useContext(ActionModalContext);
  if (!ctx) throw new Error('useActionModal must be used within ActionModalProvider');
  return ctx;
}

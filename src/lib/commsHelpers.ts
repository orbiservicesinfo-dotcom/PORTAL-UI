import type { ViewState } from '../types';

export interface ResolvedReference {
  ref: string;
  label: string;
  view: ViewState;
  params: Record<string, string>;
}

/** Resolve operational IDs (SUP-*, TXN-*, APR-*, RSK-*, KYC-*) into navigable workspace routes. */
export function resolveReferenceRoute(rawRef?: string): ResolvedReference | null {
  if (!rawRef) return null;
  const ref = rawRef.trim();
  if (!ref) return null;
  const upper = ref.toUpperCase();

  if (upper.startsWith('SUP-')) {
    return { ref, label: 'Open ticket', view: 'support', params: { caseId: ref } };
  }
  if (upper.startsWith('TXN-')) {
    return { ref, label: 'View transaction', view: 'transactions', params: { search: ref } };
  }
  if (upper.startsWith('APR-')) {
    return { ref, label: 'Open approval', view: 'approvals', params: { search: ref } };
  }
  if (upper.startsWith('RSK-')) {
    return { ref, label: 'Open risk alert', view: 'risk', params: { search: ref } };
  }
  if (upper.startsWith('KYC-')) {
    return { ref, label: 'Open identity case', view: 'identity-cases', params: { search: ref } };
  }
  if (upper.startsWith('USR-')) {
    return { ref, label: 'Open user', view: 'users', params: { userId: ref } };
  }
  return { ref, label: 'Search record', view: 'transactions', params: { search: ref } };
}

/** Human-friendly calendar day header for grouped conversation streams. */
export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatSlaBadge(slaDueAt: string, status: string): { label: string; urgent: boolean; overdue: boolean } {
  if (status === 'RESOLVED') {
    return { label: 'Resolved', urgent: false, overdue: false };
  }
  const ms = new Date(slaDueAt).getTime() - Date.now();
  if (Number.isNaN(ms)) return { label: '—', urgent: false, overdue: false };
  if (ms <= 0) {
    const mins = Math.max(1, Math.round(Math.abs(ms) / 60_000));
    const txt = mins >= 60 ? `${Math.round(mins / 60)}h overdue` : `${mins}m overdue`;
    return { label: txt, urgent: true, overdue: true };
  }
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) {
    return { label: `${mins}m left`, urgent: true, overdue: false };
  }
  const hrs = Math.round(mins / 60);
  if (hrs < 48) {
    return { label: `${hrs}h left`, urgent: hrs <= 3, overdue: false };
  }
  return { label: `${Math.round(hrs / 24)}d left`, urgent: false, overdue: false };
}

export function groupMessagesByDay<T extends { sentAt: string }>(messages: T[]): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const msg of messages) {
    const day = formatDayLabel(msg.sentAt) || 'Messages';
    const last = groups[groups.length - 1];
    if (last && last.day === day) {
      last.items.push(msg);
    } else {
      groups.push({ day, items: [msg] });
    }
  }
  return groups;
}

export const CHANNEL_LABEL: Record<string, string> = {
  INTERNAL_OPS: 'Operations',
  COMPLIANCE: 'Compliance',
  CUSTOMER_BRIDGE: 'Support Bridge',
  ANNOUNCEMENT: 'Announcement',
};

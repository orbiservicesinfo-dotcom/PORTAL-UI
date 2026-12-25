import { useSyncExternalStore } from 'react';
import type { PortalAnnouncement } from '../types';
import { isLocalSeedDisabled, registerLocalSeedStore } from './localSeedManager';
import { wrapStoreActionsWithSdk } from './actionSdkBridge';

const STORAGE_KEY = 'orbi_login_announcements_v1';

export const AVATAR_GRADIENT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Sky Blue', value: 'from-sky-400 to-blue-700' },
  { label: 'Emerald', value: 'from-emerald-400 to-teal-700' },
  { label: 'Indigo', value: 'from-indigo-400 to-slate-700' },
  { label: 'Amber', value: 'from-amber-400 to-orange-700' },
  { label: 'Rose', value: 'from-rose-400 to-red-700' },
  { label: 'Slate', value: 'from-slate-500 to-slate-800' },
];

export const DEFAULT_LOGIN_ANNOUNCEMENTS: PortalAnnouncement[] = [
  {
    id: 'welcome',
    label: 'Welcome',
    headline: 'Welcome to ORBI',
    body: 'Secure access to your organization’s financial workspace. Every session is protected, verified, and connected to your assigned role.',
    meta: 'Enterprise Workspace · Active',
    status: 'ACTIVE',
    order: 0,
    author: {
      name: 'Elena Vance',
      role: 'Super Admin',
      department: 'Executive Office',
      initials: 'EV',
      avatarClass: 'from-sky-400 to-blue-700',
    },
    updatedAt: '2026-12-20T09:00:00.000Z',
    updatedBy: 'Elena Vance',
  },
  {
    id: 'treasury',
    label: 'Announcement',
    headline: 'Q4 settlement schedule updated',
    body: 'Automated treasury clearing and dual-control payouts remain open around the clock. Please review pending batches before the 18:00 UTC cutoff.',
    meta: 'Updated Dec 2026 · Finance & Ops',
    status: 'ACTIVE',
    order: 1,
    author: {
      name: 'Marcus Chen',
      role: 'Treasury & Accounting',
      department: 'Corporate Finance',
      initials: 'MC',
      avatarClass: 'from-emerald-400 to-teal-700',
    },
    updatedAt: '2026-12-20T10:30:00.000Z',
    updatedBy: 'Marcus Chen',
  },
  {
    id: 'security',
    label: 'Security Notice',
    headline: 'MFA enforcement reminder',
    body: 'All operators are required to keep hardware keys or authenticator apps active. Report unrecognized sign-in prompts to Risk immediately.',
    meta: 'Policy notice · All Staff',
    status: 'ACTIVE',
    order: 2,
    author: {
      name: 'Sophia Thorne',
      role: 'Risk & Compliance',
      department: 'Governance',
      initials: 'ST',
      avatarClass: 'from-indigo-400 to-slate-700',
    },
    updatedAt: '2026-12-21T08:15:00.000Z',
    updatedBy: 'Sophia Thorne',
  },
  {
    id: 'operations',
    label: 'Staff Spotlight',
    headline: 'One queue for merchant care',
    body: 'New onboarding reviews, agent float requests, and escalated support cases now flow through the unified Staff & Roles workspace.',
    meta: 'Internal update · Service Desk',
    status: 'ACTIVE',
    order: 3,
    author: {
      name: 'Amira Hassan',
      role: 'Customer Care Lead',
      department: 'Customer Ops',
      initials: 'AH',
      avatarClass: 'from-amber-400 to-orange-700',
    },
    updatedAt: '2026-12-21T12:00:00.000Z',
    updatedBy: 'Amira Hassan',
  },
];

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function normalizeList(items: PortalAnnouncement[]): PortalAnnouncement[] {
  return [...items]
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));
}

function readFromStorage(): PortalAnnouncement[] {
  if (typeof window === 'undefined') return DEFAULT_LOGIN_ANNOUNCEMENTS;
  if (isLocalSeedDisabled()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LOGIN_ANNOUNCEMENTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_LOGIN_ANNOUNCEMENTS;
    }
    return normalizeList(parsed as PortalAnnouncement[]);
  } catch {
    return DEFAULT_LOGIN_ANNOUNCEMENTS;
  }
}

let cachedList: PortalAnnouncement[] = readFromStorage();
const listeners = new Set<() => void>();

function emit(next: PortalAnnouncement[]) {
  cachedList = normalizeList(next);
  if (!isLocalSeedDisabled()) {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedList));
      }
    } catch {
      // ignore storage quota failures
    }
  }
  listeners.forEach((fn) => fn());
}

registerLocalSeedStore({
  id: 'login-announcements',
  storageKey: STORAGE_KEY,
  label: 'Login Portal Announcements',
  countRecords: () => cachedList.length,
  clearInMemory: () => {
    cachedList = [];
    listeners.forEach((fn) => fn());
  },
  restoreSeed: () => {
    cachedList = normalizeList(DEFAULT_LOGIN_ANNOUNCEMENTS);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedList));
      }
    } catch {
      // ignore quota failures
    }
    listeners.forEach((fn) => fn());
  },
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cachedList = readFromStorage();
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function getSnapshot(): PortalAnnouncement[] {
  return cachedList;
}

export function useLoginAnnouncements(): PortalAnnouncement[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_LOGIN_ANNOUNCEMENTS);
}

export function useActiveLoginAnnouncements(): PortalAnnouncement[] {
  const all = useLoginAnnouncements();
  const active = all.filter((item) => item.status === 'ACTIVE');
  if (active.length > 0) return active;
  return isLocalSeedDisabled() ? [] : DEFAULT_LOGIN_ANNOUNCEMENTS;
}

export interface LoginAnnouncementDraft {
  label: string;
  headline: string;
  body: string;
  meta: string;
  status: 'ACTIVE' | 'PAUSED';
  authorName: string;
  authorRole: string;
  authorDepartment: string;
  avatarUrl?: string;
  avatarClass: string;
}

const rawLoginAnnouncementActions = {
  create(draft: LoginAnnouncementDraft, actor: string): PortalAnnouncement {
    const id = `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const item: PortalAnnouncement = {
      id,
      label: draft.label.trim() || 'Announcement',
      headline: draft.headline.trim(),
      body: draft.body.trim(),
      meta: draft.meta.trim() || 'Portal update',
      status: draft.status,
      order: cachedList.length,
      author: {
        name: draft.authorName.trim() || actor,
        role: draft.authorRole.trim() || 'Operator',
        department: draft.authorDepartment.trim() || 'ORBI Operations',
        initials: computeInitials(draft.authorName.trim() || actor),
        avatarUrl: draft.avatarUrl?.trim() || undefined,
        avatarClass: draft.avatarClass || AVATAR_GRADIENT_OPTIONS[0].value,
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    emit([...cachedList, item]);
    return item;
  },

  update(id: string, draft: LoginAnnouncementDraft, actor: string): void {
    const next = cachedList.map((item) =>
      item.id === id
        ? {
            ...item,
            label: draft.label.trim() || 'Announcement',
            headline: draft.headline.trim(),
            body: draft.body.trim(),
            meta: draft.meta.trim() || 'Portal update',
            status: draft.status,
            author: {
              name: draft.authorName.trim() || actor,
              role: draft.authorRole.trim() || 'Operator',
              department: draft.authorDepartment.trim() || 'ORBI Operations',
              initials: computeInitials(draft.authorName.trim() || actor),
              avatarUrl: draft.avatarUrl?.trim() || undefined,
              avatarClass: draft.avatarClass || item.author.avatarClass,
            },
            updatedAt: new Date().toISOString(),
            updatedBy: actor,
          }
        : item
    );
    emit(next);
  },

  toggleStatus(id: string, actor: string): void {
    const next = cachedList.map((item) =>
      item.id === id
        ? {
            ...item,
            status: (item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE') as 'ACTIVE' | 'PAUSED',
            updatedAt: new Date().toISOString(),
            updatedBy: actor,
          }
        : item
    );
    emit(next);
  },

  move(id: string, direction: 'UP' | 'DOWN'): void {
    const idx = cachedList.findIndex((item) => item.id === id);
    if (idx === -1) return;
    const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= cachedList.length) return;
    const next = [...cachedList];
    const [moved] = next.splice(idx, 1);
    next.splice(swapIdx, 0, moved);
    emit(next.map((item, i) => ({ ...item, order: i })));
  },

  remove(id: string): void {
    emit(cachedList.filter((item) => item.id !== id));
  },

  resetDefaults(): void {
    emit(DEFAULT_LOGIN_ANNOUNCEMENTS);
  },
};

export const loginAnnouncementActions = wrapStoreActionsWithSdk(rawLoginAnnouncementActions, {
  prefix: 'announcement',
});

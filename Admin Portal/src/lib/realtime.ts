import { useEffect, useState } from 'react';

export type OrbiRealtimeStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export type OrbiRealtimeEvent = {
  type: string;
  payload?: any;
  raw: any;
};

type RealtimeListener = (event: OrbiRealtimeEvent) => void;
type StatusListener = (status: OrbiRealtimeStatus) => void;

const deriveRealtimeUrl = () => {
  const explicit = import.meta.env.VITE_ORBI_REALTIME_URL;
  if (explicit) return explicit;
  const base = import.meta.env.VITE_ORBI_API_BASE_URL || 'https://api.orbifinancial.com';
  const url = new URL(base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/nexus-stream';
  url.search = '';
  return url.toString();
};

class OrbiRealtimeClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<RealtimeListener>();
  private statusListeners = new Set<StatusListener>();
  private status: OrbiRealtimeStatus = 'idle';
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private maxReconnectAttempts = Number(import.meta.env.VITE_ORBI_REALTIME_MAX_RECONNECTS || 3);
  private manualClose = false;

  subscribe(listener: RealtimeListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeStatus(listener: StatusListener) {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  connect() {
    const realtimeEnabled =
      import.meta.env.VITE_ORBI_REALTIME_ENABLED === 'true' ||
      Boolean(import.meta.env.VITE_ORBI_REALTIME_URL);
    if (!realtimeEnabled) {
      this.setStatus('idle');
      return;
    }
    if (this.socket && (this.socket.readyState === WebSocket.CONNECTING || this.socket.readyState === WebSocket.OPEN)) return;
    this.manualClose = false;
    this.setStatus('connecting');

    const socket = new WebSocket(deriveRealtimeUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
      this.setStatus('connected');
      const token = sessionStorage.getItem('orbi_admin_token') || import.meta.env.VITE_ORBI_ADMIN_TOKEN || '';
      const userId = sessionStorage.getItem('orbi_admin_user_id') || undefined;
      const role = sessionStorage.getItem('orbi_admin_role') || import.meta.env.VITE_ORBI_ADMIN_ROLE || undefined;
      socket.send(JSON.stringify({
        event: 'AUTH',
        token,
        userId,
        role,
        appId: import.meta.env.VITE_ORBI_APP_ID || 'ORBI_NODE_PORTAL_V2026',
        appOrigin: import.meta.env.VITE_ORBI_APP_ORIGIN || 'ORBI-NODE-PORTAL-V2026',
        trace: this.traceId(),
        connectionSerial: Date.now(),
      }));
    };

    socket.onmessage = (message) => {
      const raw = this.safeParse(message.data);
      const type = String(raw?.type || raw?.event || 'REALTIME_MESSAGE').toUpperCase();
      const event = { type, payload: raw?.payload ?? raw, raw };
      window.dispatchEvent(new CustomEvent('orbi:realtime', { detail: event }));
      this.listeners.forEach((listener) => listener(event));
    };

    socket.onerror = () => {
      this.setStatus('error');
    };

    socket.onclose = () => {
      this.socket = null;
      this.setStatus('disconnected');
      if (!this.manualClose) this.scheduleReconnect();
    };
  }

  close() {
    this.manualClose = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.socket?.close();
    this.socket = null;
    this.setStatus('idle');
  }

  private scheduleReconnect() {
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.setStatus('error');
      return;
    }
    if (this.reconnectTimer) return;
    const delay = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempt++));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private setStatus(status: OrbiRealtimeStatus) {
    this.status = status;
    this.statusListeners.forEach((listener) => listener(status));
  }

  private safeParse(value: unknown) {
    try {
      return JSON.parse(String(value));
    } catch {
      return { type: 'REALTIME_TEXT', payload: value };
    }
  }

  private traceId() {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `rt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }
}

export const orbiRealtime = new OrbiRealtimeClient();

export const useOrbiRealtime = (handler?: RealtimeListener, enabled = true) => {
  const [status, setStatus] = useState<OrbiRealtimeStatus>('idle');

  useEffect(() => {
    if (!enabled) return;
    const unsubscribeStatus = orbiRealtime.subscribeStatus(setStatus);
    const unsubscribe = handler ? orbiRealtime.subscribe(handler) : undefined;
    orbiRealtime.connect();
    return () => {
      unsubscribe?.();
      unsubscribeStatus();
    };
  }, [enabled, handler]);

  return status;
};

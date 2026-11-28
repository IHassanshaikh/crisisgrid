'use client';

/**
 * Real-time connection to the API (Server-Sent Events read through fetch, so the
 * session token travels in the Authorization header, never in the URL).
 *
 * Pages subscribe to event types ("task", "message", "todo", ...) and refetch or
 * update in place. The provider also keeps the unread counts for the nav badges
 * and the set of users who are online right now.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE, api, getApiToken } from './api';
import { useAuth } from './auth';

type Listener = (data: unknown) => void;

interface RealtimeState {
  connected: boolean;
  online: Set<string>;
  unreadMessages: number;
  unreadNotifications: number;
  setUnreadMessages: (n: number) => void;
  setUnreadNotifications: (n: number) => void;
  subscribe: (type: string, fn: Listener) => () => void;
}

const noop = () => () => undefined;
const Ctx = createContext<RealtimeState>({
  connected: false,
  online: new Set(),
  unreadMessages: 0,
  unreadNotifications: 0,
  setUnreadMessages: () => undefined,
  setUnreadNotifications: () => undefined,
  subscribe: noop,
});

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, signOut, refresh } = useAuth();
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const listeners = useRef(new Map<string, Set<Listener>>());
  const userId = user?.id ?? null;

  const subscribe = useCallback((type: string, fn: Listener) => {
    const map = listeners.current;
    if (!map.has(type)) map.set(type, new Set());
    map.get(type)!.add(fn);
    return () => {
      map.get(type)?.delete(fn);
    };
  }, []);

  const emit = useCallback((type: string, data: unknown) => {
    listeners.current.get(type)?.forEach((fn) => {
      try {
        fn(data);
      } catch {
        /* a page handler failed; keep the stream alive */
      }
    });
  }, []);

  // Keep the latest callbacks without reconnecting when they change.
  const handlers = useRef({ signOut, refresh });
  handlers.current = { signOut, refresh };

  useEffect(() => {
    if (!userId) {
      setConnected(false);
      setOnline(new Set());
      return;
    }
    let stopped = false;
    let ctrl: AbortController | null = null;
    let retry = 1000;

    const loadCounts = () => {
      api.unreadMessages().then((r) => setUnreadMessages(r.unread)).catch(() => undefined);
      api.notifications().then((r) => setUnreadNotifications(r.unread)).catch(() => undefined);
    };

    function handle(type: string, raw: string) {
      let data: unknown = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        return;
      }
      const d = data as Record<string, unknown>;
      if (type === 'ready') setOnline(new Set((d.online as string[]) ?? []));
      if (type === 'presence') {
        setOnline((prev) => {
          const next = new Set(prev);
          if (d.online) next.add(String(d.user_id));
          else next.delete(String(d.user_id));
          return next;
        });
      }
      if (type === 'message' && typeof d.unread_total === 'number') setUnreadMessages(d.unread_total);
      if (type === 'messages_read' && typeof d.unread_total === 'number') setUnreadMessages(d.unread_total);
      if (type === 'notification') setUnreadNotifications((n) => n + 1);
      if (type === 'notifications_read' && typeof d.unread === 'number') setUnreadNotifications(d.unread);
      if (type === 'role_changed') handlers.current.refresh();
      if (type === 'signed_out') handlers.current.signOut();
      emit(type, data);
    }

    async function connect() {
      while (!stopped) {
        const token = getApiToken();
        if (!token) return;
        ctrl = new AbortController();
        try {
          const res = await fetch(`${API_BASE}/api/events`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
            signal: ctrl.signal,
            cache: 'no-store',
          });
          if (res.status === 401) {
            handlers.current.signOut();
            return;
          }
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          setConnected(true);
          retry = 1000;
          loadCounts();
          emit('reconnected', {});
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let cut: number;
            while ((cut = buf.indexOf('\n\n')) >= 0) {
              const frame = buf.slice(0, cut);
              buf = buf.slice(cut + 2);
              let type = 'message';
              const data: string[] = [];
              for (const line of frame.split('\n')) {
                if (line.startsWith('event:')) type = line.slice(6).trim();
                else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
              }
              if (data.length) handle(type, data.join('\n'));
            }
          }
        } catch {
          /* network drop or abort */
        }
        setConnected(false);
        if (stopped) return;
        await new Promise((r) => setTimeout(r, retry));
        retry = Math.min(retry * 2, 15000);
      }
    }

    loadCounts();
    if (process.env.NEXT_PUBLIC_REALTIME_MODE === 'poll') {
      // Polling mode (Vercel): every few seconds refresh counts and presence, and tell pages to reload.
      const tick = async () => {
        if (document.visibilityState !== 'visible') return;
        try {
          const r = await api.heartbeat();
          setOnline(new Set(r.online));
          setUnreadMessages(r.unread_messages);
          setUnreadNotifications(r.unread_notifications);
          setConnected(true);
          emit('reconnected', {});
        } catch (e) {
          setConnected(false);
          if ((e as { status?: number }).status === 401) handlers.current.signOut();
        }
      };
      tick();
      const timer = setInterval(tick, 5000);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    }
    connect();
    return () => {
      stopped = true;
      ctrl?.abort();
    };
  }, [userId, emit]);

  const value = useMemo(
    () => ({ connected, online, unreadMessages, unreadNotifications, setUnreadMessages, setUnreadNotifications, subscribe }),
    [connected, online, unreadMessages, unreadNotifications, subscribe],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRealtime(): RealtimeState {
  return useContext(Ctx);
}

/** Run fn whenever one of the event types arrives (and after a reconnect, to catch up). */
export function useLiveEvent(types: string[], fn: (data: unknown, type: string) => void) {
  const { subscribe } = useRealtime();
  const ref = useRef(fn);
  ref.current = fn;
  const key = types.join(',');
  useEffect(() => {
    const offs = [...key.split(','), 'reconnected'].map((t) => subscribe(t, (d) => ref.current(d, t)));
    return () => offs.forEach((o) => o());
  }, [key, subscribe]);
}

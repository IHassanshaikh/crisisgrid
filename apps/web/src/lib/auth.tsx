'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, setApiToken, setUnauthorizedHandler } from './api';
import type { Role, Session, User } from './types';

const STORAGE_KEY = 'cg_session_v2';

interface AuthState {
  user: User | null;
  ready: boolean;
  signIn: (username: string, password: string) => Promise<User>;
  signUp: (body: { display_name: string; username: string; email: string; password: string; team?: string }) => Promise<User>;
  signOut: () => Promise<void>;
  /** Re-read the signed-in user from the server (e.g. after the founder changes their role). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Every role starts on its dashboard; role-specific work areas are one click away. */
export function homeFor(_role: Role): string {
  return '/dashboard';
}

function readSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s.token || Date.parse(s.expires_at) < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

function writeSession(s: Session | null) {
  try {
    if (s) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const clear = useCallback(() => {
    writeSession(null);
    setApiToken(null);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    const s = readSession();
    if (!s) return;
    try {
      const { user: fresh } = await api.me();
      writeSession({ ...s, user: fresh });
      setUser(fresh);
    } catch {
      /* offline, or signed out (the 401 handler clears the session) */
    }
  }, []);

  useEffect(() => {
    const s = readSession();
    if (s) {
      setApiToken(s.token);
      setUser(s.user);
    }
    setUnauthorizedHandler(clear);
    setReady(true);
    // Pick up role or profile changes made while this tab was closed.
    if (s && process.env.NODE_ENV !== 'test') refresh();
    return () => setUnauthorizedHandler(null);
  }, [clear, refresh]);

  const start = useCallback((s: Session) => {
    writeSession(s);
    setApiToken(s.token);
    setUser(s.user);
    return s.user;
  }, []);

  const signIn = useCallback(async (username: string, password: string) => start(await api.login(username, password)), [start]);
  const signUp = useCallback<AuthState['signUp']>(async (body) => start(await api.register(body)), [start]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* already signed out on server */
    }
    clear();
  }, [clear]);

  const value = useMemo(() => ({ user, ready, signIn, signUp, signOut, refresh }), [user, ready, signIn, signUp, signOut, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Redirects to sign-in, or to the user's dashboard if their role is not allowed here. Empty list = any signed-in user. */
export function useRequireRole(roles: Role[] = []): User | null {
  const { user, ready } = useAuth();
  const router = useRouter();
  const allowed = user ? roles.length === 0 || roles.includes(user.role) : false;
  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login');
    else if (!allowed) router.replace(homeFor(user.role));
  }, [ready, user, allowed, router]);
  return allowed ? user : null;
}

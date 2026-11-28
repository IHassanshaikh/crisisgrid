'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { ROLE_HINT, ROLE_LABEL } from '@/lib/format';
import type { Role } from '@/lib/types';
import { AuthLayout, PasswordInput } from '@/components/AuthLayout';
import { Button, Field, Notice, inputClass } from '@/components/ui';

export default function LoginPage() {
  const { user, ready, signIn } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [demo, setDemo] = useState<{ accounts: Array<{ username: string; display_name: string; role: string }>; default_password: string | null } | null>(null);
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    if (ready && user && !busy) router.replace(homeFor(user.role));
  }, [ready, user, busy, router]);

  useEffect(() => {
    api
      .demoAccounts()
      .then((d) => {
        setDemo(d);
        setApiDown(false);
      })
      .catch((e) => {
        setDemo(null);
        setApiDown(e instanceof ApiError && e.status === 0);
      });
  }, []);

  const userErr = touched && !username.trim() ? 'Enter your username or email.' : null;
  const passErr = touched && !password ? 'Enter your password.' : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!username.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const u = await signIn(username.trim(), password);
      setSuccess(true);
      router.replace(homeFor(u.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
      setBusy(false);
    }
  }

  function pickAccount(name: string) {
    setUsername(name);
    if (demo?.default_password) setPassword(demo.default_password);
    setError(null);
  }

  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
      <p className="mt-1 text-ink-2">Sign in to your CrisisGrid account.</p>

      {apiDown && (
        <div className="mt-4">
          <Notice tone="danger" title="The CrisisGrid server is not running">
            Start it with start-all.bat (or pnpm dev:api), then reload this page.
          </Notice>
        </div>
      )}

      <form onSubmit={submit} className="cg-card mt-6 space-y-4 rounded-xl border border-line bg-surface p-5" noValidate>
        {error && <Notice tone="danger">{error}</Notice>}
        {success && <Notice tone="ok" live>Signed in. Opening your dashboard…</Notice>}
        <Field label="Username or email" error={userErr}>
          {(p) => (
            <input {...p} className={inputClass} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          )}
        </Field>
        <Field label="Password" error={passErr}>
          {(p) => (
            <PasswordInput {...p} className={inputClass} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>
          {!busy && <LogIn className="h-4 w-4" aria-hidden />}
          Sign in
        </Button>
        <p className="text-center text-sm text-ink-2">
          New to CrisisGrid?{' '}
          <Link href="/signup" className="font-semibold text-accent hover:underline">
            Create an account
          </Link>
        </p>
      </form>

      {demo && demo.accounts.length > 0 && (
        <section aria-labelledby="demo-heading" className="mt-6">
          <h2 id="demo-heading" className="text-sm font-semibold text-ink">
            Demo accounts
          </h2>
          <p className="mt-0.5 text-sm text-ink-3">
            {demo.default_password ? (
              <>
                For judges and visitors. Password for all: <code className="rounded bg-neutral-soft px-1">{demo.default_password}</code>
              </>
            ) : (
              'Ask the organiser for the demo password.'
            )}
          </p>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {demo.accounts.map((a) => (
              <li key={a.username} className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-canvas">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {ROLE_LABEL[a.role as Role] ?? a.role} <span className="font-normal text-ink-3">· {a.username}</span>
                  </p>
                  <p className="text-xs text-ink-3">{ROLE_HINT[a.role as Role]}</p>
                </div>
                <Button size="sm" onClick={() => pickAccount(a.username)} aria-label={`Use ${ROLE_LABEL[a.role as Role]} account`}>
                  Use
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AuthLayout>
  );
}

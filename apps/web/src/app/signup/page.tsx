'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import { ApiError, fieldErrors } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { AuthLayout, PasswordInput } from '@/components/AuthLayout';
import { Button, Field, Notice, cx, inputClass } from '@/components/ui';
import { passwordStrength as strength, validateSignup, type SignupForm as Form } from '@/lib/validation';

export default function SignupPage() {
  const { user, ready, signUp } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState<Form>({ display_name: '', username: '', email: '', team: '', password: '', confirm: '' });
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (ready && user && !busy && !done) router.replace(homeFor(user.role));
  }, [ready, user, busy, done, router]);

  const clientErrors = touched ? validateSignup(form) : {};
  const err = (k: keyof Form) => clientErrors[k] ?? serverErrors[k] ?? null;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setServerErrors((s) => ({ ...s, [k]: '' }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(validateSignup(form)).length) return;
    setBusy(true);
    setError(null);
    try {
      const u = await signUp({
        display_name: form.display_name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        team: form.team.trim() || undefined,
      });
      setDone(true);
      setTimeout(() => router.replace(homeFor(u.role)), 900);
    } catch (e2) {
      setServerErrors(fieldErrors(e2));
      setError(e2 instanceof ApiError ? e2.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  }

  const pw = strength(form.password);

  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Create your account</h1>
      <p className="mt-1 text-ink-2">Join your team on CrisisGrid. It takes under a minute.</p>

      <form onSubmit={submit} className="cg-card mt-6 space-y-4 rounded-xl border border-line bg-surface p-5" noValidate>
        {error && !done && <Notice tone="danger">{error}</Notice>}
        {done && (
          <Notice tone="ok" title="Account created" live>
            Welcome aboard. Opening your dashboard…
          </Notice>
        )}
        <Field label="Full name" error={err('display_name')}>
          {(p) => <input {...p} className={inputClass} autoComplete="name" value={form.display_name} onChange={set('display_name')} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" hint="Letters, numbers, . _ -" error={err('username')}>
            {(p) => <input {...p} className={inputClass} autoComplete="username" value={form.username} onChange={set('username')} />}
          </Field>
          <Field label="Team (optional)" hint="e.g. Karachi volunteers">
            {(p) => <input {...p} className={inputClass} autoComplete="organization" value={form.team} onChange={set('team')} />}
          </Field>
        </div>
        <Field label="Email" error={err('email')}>
          {(p) => <input {...p} type="email" className={inputClass} autoComplete="email" value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Password" hint="At least 8 characters, with a letter and a number." error={err('password')}>
          {(p) => <PasswordInput {...p} className={inputClass} autoComplete="new-password" value={form.password} onChange={set('password')} />}
        </Field>
        {form.password && (
          <div className="-mt-2 flex items-center gap-2" aria-live="polite">
            <div className="flex flex-1 gap-1" aria-hidden>
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={cx(
                    'h-1.5 flex-1 rounded-full transition-colors',
                    i <= pw.score ? (pw.score <= 1 ? 'bg-danger' : pw.score === 2 ? 'bg-[#d97706]' : 'bg-ok') : 'bg-line',
                  )}
                />
              ))}
            </div>
            <span className="text-xs text-ink-3">Strength: {pw.label}</span>
          </div>
        )}
        <Field label="Confirm password" error={err('confirm')}>
          {(p) => <PasswordInput {...p} className={inputClass} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />}
        </Field>
        <p className="text-xs text-ink-3">
          New accounts start as <strong>Team member</strong>: tasks, to-dos, chat, people and the AI email agent. The founder can grant a
          response role. By creating an account you agree to the{' '}
          <Link href="/terms" className="text-accent underline">
            Terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="text-accent underline">
            Privacy Policy
          </Link>
          .
        </p>
        <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy} disabled={done}>
          {!busy && <UserPlus className="h-4 w-4" aria-hidden />}
          Create account
        </Button>
        <p className="text-center text-sm text-ink-2">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

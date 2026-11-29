'use client';

import React, { useEffect, useState } from 'react';
import { KeyRound, UserRound } from 'lucide-react';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { useAuth, useRequireRole } from '@/lib/auth';
import { ROLE_HINT, ROLE_LABEL, clockTime } from '@/lib/format';
import type { DirectoryUser } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { PasswordInput } from '@/components/AuthLayout';
import { Avatar, Button, Card, Field, Notice, PageHeader, Spinner, inputClass } from '@/components/ui';

export default function ProfilePage() {
  const user = useRequireRole();
  const { refresh } = useAuth();
  const [profile, setProfile] = useState<DirectoryUser | null>(null);
  const [form, setForm] = useState({ display_name: '', team: '', email: '', bio: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwMsg, setPwMsg] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    api
      .me()
      .then((r) => {
        setProfile(r.profile);
        setForm({ display_name: r.profile.display_name, team: r.profile.team ?? '', email: r.profile.email ?? '', bio: r.profile.bio ?? '' });
      })
      .catch(() => setMsg({ tone: 'danger', text: 'Could not load your profile.' }));
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (form.display_name.trim().length < 2) local.display_name = 'Enter your full name.';
    if (!form.email.trim() && profile?.email) local.email = 'Enter a valid email address.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) local.email = 'Enter a valid email address.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setMsg(null);
    try {
      const p = await api.updateProfile({
        display_name: form.display_name.trim(),
        team: form.team.trim(),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        bio: form.bio.trim(),
      });
      setProfile(p);
      await refresh();
      setMsg({ tone: 'ok', text: 'Profile saved. Your teammates see the change right away.' });
    } catch (err) {
      setErrors(fieldErrors(err));
      setMsg({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!pw.current) local.current_password = 'Enter your current password.';
    if (pw.next.length < 8) local.new_password = 'Use at least 8 characters.';
    else if (!/[A-Za-z]/.test(pw.next) || !/[0-9]/.test(pw.next)) local.new_password = 'Use at least one letter and one number.';
    if (pw.confirm !== pw.next) local.confirm = 'The passwords do not match.';
    setPwErrors(local);
    if (Object.keys(local).length) return;
    setPwBusy(true);
    setPwMsg(null);
    try {
      await api.changePassword(pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      setPwMsg({ tone: 'ok', text: 'Password changed.' });
    } catch (err) {
      setPwErrors(fieldErrors(err));
      setPwMsg({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not change the password.' });
    } finally {
      setPwBusy(false);
    }
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
        <PageHeader icon={UserRound} title="My profile" description="How you appear to your team in People and Chat." />

        {!profile ? (
          <Spinner />
        ) : (
          <>
            <Card className="flex items-center gap-4 p-5">
              <Avatar name={profile.display_name} id={profile.id} size={64} />
              <div>
                <p className="text-lg font-semibold text-ink">{profile.display_name}</p>
                <p className="text-sm text-ink-2">
                  @{profile.username} · <span className="font-medium">{ROLE_LABEL[profile.role]}</span>
                </p>
                <p className="text-xs text-ink-3">
                  {ROLE_HINT[profile.role]}. Member since {clockTime(profile.created_at)}. Only the founder can change roles.
                </p>
              </div>
            </Card>

            <Card className="p-5" aria-labelledby="details-h">
              <h2 id="details-h" className="text-base font-semibold text-ink">
                Details
              </h2>
              <form onSubmit={saveProfile} className="mt-4 space-y-4" noValidate>
                {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" error={errors.display_name}>
                    {(p) => <input {...p} className={inputClass} value={form.display_name} maxLength={80} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />}
                  </Field>
                  <Field label="Team">
                    {(p) => <input {...p} className={inputClass} value={form.team} maxLength={80} onChange={(e) => setForm({ ...form, team: e.target.value })} />}
                  </Field>
                </div>
                <Field label="Email" hint="Shown to your team in People." error={errors.email}>
                  {(p) => <input {...p} type="email" className={inputClass} value={form.email} maxLength={120} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
                </Field>
                <Field label="About you" hint="A line about your work, languages or availability.">
                  {(p) => <textarea {...p} rows={3} className={inputClass} value={form.bio} maxLength={400} onChange={(e) => setForm({ ...form, bio: e.target.value })} />}
                </Field>
                <Button type="submit" variant="primary" busy={busy}>
                  Save profile
                </Button>
              </form>
            </Card>

            <Card className="p-5" aria-labelledby="pw-h">
              <h2 id="pw-h" className="flex items-center gap-2 text-base font-semibold text-ink">
                <KeyRound className="h-4 w-4 text-ink-3" aria-hidden /> Change password
              </h2>
              <form onSubmit={changePassword} className="mt-4 space-y-4" noValidate>
                {pwMsg && <Notice tone={pwMsg.tone}>{pwMsg.text}</Notice>}
                <Field label="Current password" error={pwErrors.current_password}>
                  {(p) => <PasswordInput {...p} className={inputClass} autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="New password" hint="8+ characters, a letter and a number." error={pwErrors.new_password}>
                    {(p) => <PasswordInput {...p} className={inputClass} autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />}
                  </Field>
                  <Field label="Confirm new password" error={pwErrors.confirm}>
                    {(p) => <PasswordInput {...p} className={inputClass} autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />}
                  </Field>
                </div>
                <Button type="submit" busy={pwBusy}>
                  Change password
                </Button>
              </form>
            </Card>
          </>
        )}
      </main>
    </>
  );
}

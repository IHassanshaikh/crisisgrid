'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Mail, MessageSquare, Search, ShieldCheck, Users } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { ROLE_HINT, ROLE_LABEL, timeAgo } from '@/lib/format';
import { useLiveEvent, useRealtime } from '@/lib/realtime';
import type { DirectoryUser, Role } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { InfoTip } from '@/components/Tooltip';
import { Avatar, Button, Empty, Notice, PageHeader, Spinner, cx, inputClass, selectClass } from '@/components/ui';

const ROLES: Role[] = ['founder', 'coordinator', 'field_responder', 'auditor', 'member'];
const ROLE_CHIP: Record<Role, string> = {
  founder: 'bg-[#fff1e0] text-[#8a4100]',
  coordinator: 'bg-accent-soft text-accent',
  field_responder: 'bg-ok-soft text-ok',
  auditor: 'bg-[#f4eaf8] text-[#6b2186]',
  member: 'bg-neutral-soft text-ink-2',
};

export default function PeoplePage() {
  const user = useRequireRole();
  const { online } = useRealtime();
  const isFounder = user?.role === 'founder';
  const canAssign = user?.role === 'founder' || user?.role === 'coordinator';
  const [people, setPeople] = useState<DirectoryUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'' | Role>('');
  const [showInactive, setShowInactive] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setPeople(await api.users(isFounder && showInactive));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the directory.');
    }
  }, [isFounder, showInactive]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);
  useLiveEvent(['user'], load);

  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    return (people ?? [])
      .filter((p) => !role || p.role === role)
      .filter((p) => !f || [p.display_name, p.username, p.team ?? '', p.email ?? ''].some((s) => s.toLowerCase().includes(f)))
      .sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || a.display_name.localeCompare(b.display_name));
  }, [people, q, role, online]);

  async function change(p: DirectoryUser, fn: () => Promise<DirectoryUser>, text: string) {
    setBusy(p.id);
    setMessage(null);
    try {
      const updated = await fn();
      setPeople((list) => list?.map((x) => (x.id === updated.id ? updated : x)) ?? null);
      setMessage({ tone: 'ok', text });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    } finally {
      setBusy(null);
    }
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const onlineCount = (people ?? []).filter((p) => online.has(p.id)).length;

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
        <PageHeader
          icon={Users}
          title="People"
          description={`${people?.length ?? '…'} people on CrisisGrid · ${onlineCount} online now`}
          help={
            <InfoTip>
              Everyone with an account. Message anyone; coordinators and the founder can assign them a task.
              {isFounder ? ' As founder you can change roles and deactivate accounts.' : ''}
            </InfoTip>
          }
        />

        <div className="cg-card flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search people</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input className={cx(inputClass, 'pl-9')} placeholder="Search name, team or email…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label>
            <span className="sr-only">Role</span>
            <select className={cx(selectClass, 'w-48')} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
              <option value="">All roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          {isFounder && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Show deactivated accounts
            </label>
          )}
        </div>

        <div role="status" aria-live="polite">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
        </div>
        {error && (
          <Notice tone="danger" action={<Button size="sm" onClick={load}>Retry</Button>}>
            {error}
          </Notice>
        )}
        {!people && !error && <Spinner label="Loading people" />}
        {people && shown.length === 0 && <Empty>No one matches your search.</Empty>}

        <ul className="cg-stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const isMe = p.id === user.id;
            const isOnline = online.has(p.id);
            return (
              <li key={p.id} className={cx('cg-card cg-lift flex flex-col rounded-xl border border-line bg-surface p-4', !p.is_active && 'opacity-60')}>
                <div className="flex items-start gap-3">
                  <Avatar name={p.display_name} id={p.id} size={48} online={p.is_active ? isOnline : undefined} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">
                      {p.display_name}
                      {isMe && <span className="ml-1 text-xs font-normal text-ink-3">(you)</span>}
                    </p>
                    <p className="truncate text-xs text-ink-3">@{p.username}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', ROLE_CHIP[p.role])} title={ROLE_HINT[p.role]}>
                        {ROLE_LABEL[p.role]}
                      </span>
                      {!p.is_active && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Deactivated</span>}
                    </div>
                  </div>
                </div>
                <dl className="mt-3 space-y-1 text-sm text-ink-2">
                  {p.team && (
                    <div>
                      <dt className="sr-only">Team</dt>
                      <dd>{p.team}</dd>
                    </div>
                  )}
                  {p.email && (
                    <div>
                      <dt className="sr-only">Email</dt>
                      <dd>
                        <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1.5 break-all text-accent hover:underline">
                          <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden /> {p.email}
                        </a>
                      </dd>
                    </div>
                  )}
                  {p.bio && <dd className="text-ink-2">{p.bio}</dd>}
                  <div>
                    <dt className="sr-only">Status</dt>
                    <dd className="text-xs">
                      {isOnline ? <span className="font-medium text-ok">Online now</span> : p.last_seen_at ? `Last seen ${timeAgo(p.last_seen_at)}` : 'Not seen recently'}
                    </dd>
                  </div>
                </dl>
                {!isMe && p.is_active && (
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link
                      href={`/chat?with=${p.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong px-3 text-sm font-medium text-ink transition hover:bg-neutral-soft"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden /> Message
                    </Link>
                    {canAssign && (
                      <Link
                        href={`/tasks?new=1&assignee=${p.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong px-3 text-sm font-medium text-ink transition hover:bg-neutral-soft"
                      >
                        <ClipboardList className="h-4 w-4" aria-hidden /> Assign task
                      </Link>
                    )}
                  </div>
                )}
                {isFounder && !isMe && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <ShieldCheck className="h-4 w-4 text-ink-3" aria-hidden />
                    <label className="sr-only" htmlFor={`role-${p.id}`}>
                      Role for {p.display_name}
                    </label>
                    <select
                      id={`role-${p.id}`}
                      className={cx(selectClass, 'h-8 w-auto py-0 text-xs')}
                      value={p.role}
                      disabled={busy === p.id || !p.is_active}
                      onChange={(e) =>
                        change(p, () => api.setRole(p.id, e.target.value as Role), `${p.display_name} is now ${ROLE_LABEL[e.target.value as Role]}. They have been notified.`)
                      }
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant={p.is_active ? 'danger' : 'secondary'}
                      className="ml-auto h-8"
                      busy={busy === p.id}
                      onClick={() =>
                        change(
                          p,
                          () => api.setActive(p.id, !p.is_active),
                          p.is_active ? `${p.display_name} was deactivated and signed out.` : `${p.display_name} can sign in again.`,
                        )
                      }
                    >
                      {p.is_active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  Lightbulb,
  ListChecks,
  MapPin,
  MessagesSquare,
  Plus,
  Siren,
  Sparkles,
  Users,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { ROLE_HINT, ROLE_LABEL, TASK_STATUS_LABEL, timeAgo } from '@/lib/format';
import { useLiveEvent } from '@/lib/realtime';
import type { Role, WorkspaceSummary } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { AqiHighlight } from '@/components/AqiHighlight';
import { DueLabel, PriorityBadge, ProgressBar, TaskStatusBadge } from '@/components/TaskBits';
import { InfoTip } from '@/components/Tooltip';
import { Button, Card, Empty, Notice, Spinner, cx, inputClass } from '@/components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const WORK_AREA: Partial<Record<Role, { href: string; label: string; text: string; icon: React.ComponentType<{ className?: string }> }>> = {
  coordinator: { href: '/', label: 'Open the response screen', text: 'Assess districts, approve plans and review field check-ins.', icon: Siren },
  auditor: { href: '/', label: 'Open the response screen', text: 'Read-only: reports, plans and the activity log.', icon: Siren },
  field_responder: { href: '/field', label: 'Open my missions', text: 'Accept missions and check in on site.', icon: MapPin },
  founder: { href: '/founder', label: 'Open Founder Studio', text: 'Plan a heat-resilience pilot with partners and a budget.', icon: Lightbulb },
};

function StatCard({
  href,
  label,
  value,
  sub,
  icon: Icon,
  tone = 'accent',
}: {
  href: string;
  label: string;
  value: number;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'accent' | 'danger' | 'ok' | 'warn' | 'violet';
}) {
  const tones = {
    accent: 'bg-accent-soft text-accent',
    danger: 'bg-danger-soft text-danger',
    ok: 'bg-ok-soft text-ok',
    warn: 'bg-warn-soft text-warn',
    violet: 'bg-[#f4eaf8] text-[#6b2186]',
  };
  return (
    <Link href={href} className="cg-lift cg-card group flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
      <span className={cx('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-2">{label}</span>
        <span className="tabular block text-2xl font-semibold text-ink">{value}</span>
        {sub && <span className="block truncate text-xs text-ink-3">{sub}</span>}
      </span>
      <ArrowRight className="h-4 w-4 text-ink-3 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
    </Link>
  );
}

function activityText(a: WorkspaceSummary['activity'][number]): string {
  switch (a.kind) {
    case 'created':
      return 'created the task';
    case 'comment':
      return `commented: “${(a.note ?? '').slice(0, 90)}”`;
    case 'reassigned':
      return (a.note ?? 'reassigned the task').replace(/^Reassigned/, 'reassigned it');
    case 'edited':
      return 'edited the details';
    default:
      return a.from_status !== a.to_status && a.to_status
        ? `moved it to ${TASK_STATUS_LABEL[a.to_status]}${a.progress != null && a.to_status !== 'completed' ? ` (${a.progress}%)` : ''}`
        : `updated progress to ${a.progress ?? 0}%`;
  }
}

export default function DashboardPage() {
  const user = useRequireRole();
  const [data, setData] = useState<WorkspaceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [todoTitle, setTodoTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.summary());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your dashboard.');
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  // Another person assigns, updates or messages: refresh (batched so bursts cause one reload).
  useLiveEvent(['task', 'todo', 'message', 'messages_read', 'notification', 'notifications_read'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 300);
  });

  async function addTodo(e: React.FormEvent) {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    setAdding(true);
    try {
      await api.createTodo({ title: todoTitle.trim() });
      setTodoTitle('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add the to-do.');
    } finally {
      setAdding(false);
    }
  }

  async function completeTodo(id: string) {
    setData((d) => (d ? { ...d, my_todos: d.my_todos.filter((t) => t.id !== id) } : d));
    await api.updateTodo(id, { done: true }).catch(() => undefined);
    load();
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const area = WORK_AREA[user.role];
  const t = data?.tasks;

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-[1440px] space-y-6 p-4 md:p-6">
        <section className="cg-rise relative overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#123f86_0%,#1d5bb8_60%,#2b72db_100%)] p-6 text-white">
          <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.1]">
            <defs>
              <pattern id="dash-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.5" fill="#fff" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#dash-grid)" />
          </svg>
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-white/75">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
                {greeting()}, {user.display_name.split(' ')[0]}
              </h1>
              <p className="mt-1 text-white/80">
                {ROLE_LABEL[user.role]} · {ROLE_HINT[user.role]}
              </p>
            </div>
            {area && (
              <Link
                href={area.href}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-accent shadow-sm transition hover:bg-[#eef4ff]"
              >
                <area.icon className="h-4 w-4" aria-hidden /> {area.label}
              </Link>
            )}
          </div>
        </section>

        {error && (
          <Notice tone="danger" title="Something went wrong" action={<Button size="sm" onClick={load}>Retry</Button>}>
            {error}
          </Notice>
        )}
        {user.role === 'member' && (
          <Notice tone="info" title="You are a Team member">
            You can work on assigned tasks, keep a to-do list, chat and use the AI email agent. Incident response screens open once the founder gives you
            a response role (see <Link href="/people" className="font-medium text-accent underline">People</Link>).
          </Notice>
        )}

        {!data && !error && <Spinner label="Loading your dashboard" />}

        {data && t && (
          <>
            <div className="cg-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                href="/tasks"
                label="My open tasks"
                value={t.assigned_open}
                sub={t.overdue ? `${t.overdue} overdue` : t.in_progress ? `${t.in_progress} in progress` : 'Nothing overdue'}
                icon={ClipboardList}
                tone={t.overdue ? 'danger' : 'accent'}
              />
              <StatCard href="/tasks" label="Due in the next 48 h" value={t.due_soon} sub={`${t.completed_week} completed this week`} icon={Clock} tone="warn" />
              <StatCard
                href="/todo"
                label="To-dos left"
                value={data.todos.open}
                sub={data.todos.overdue ? `${data.todos.overdue} past due` : `${data.todos.done} done`}
                icon={ListChecks}
                tone="ok"
              />
              <StatCard href="/chat" label="Unread messages" value={data.unread_messages} sub={`${data.team_size} people on the team`} icon={MessagesSquare} tone="violet" />
            </div>

            {data.can_manage_tasks && (
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard href="/tasks?scope=created&status=under_review" label="Waiting for your review" value={t.awaiting_my_review} icon={Eye} tone="violet" />
                <StatCard href="/tasks?scope=all&status=open" label="Open team tasks" value={t.team_open ?? 0} icon={Users} />
                <StatCard href="/tasks?scope=all&status=open" label="Overdue team tasks" value={t.team_overdue ?? 0} icon={Clock} tone={t.team_overdue ? 'danger' : 'ok'} />
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Card className="cg-rise p-5" aria-labelledby="my-tasks">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="my-tasks" className="flex items-center gap-1 text-base font-semibold text-ink">
                    My tasks
                    <InfoTip>Tasks assigned to you by a coordinator or the founder. Open one to update progress or send it for review.</InfoTip>
                  </h2>
                  <Link href="/tasks" className="text-sm font-medium text-accent hover:underline">
                    All tasks
                  </Link>
                </div>
                {data.my_tasks.length === 0 ? (
                  <div className="mt-3">
                    <Empty>
                      No open tasks assigned to you.
                      {data.can_manage_tasks && (
                        <>
                          {' '}
                          <Link href="/tasks?new=1" className="font-medium text-accent underline">
                            Assign a task to someone
                          </Link>
                        </>
                      )}
                    </Empty>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-line">
                    {data.my_tasks.map((task) => (
                      <li key={task.id}>
                        <Link href={`/tasks?open=${task.id}`} className="-mx-2 grid gap-2 rounded-lg px-2 py-3 transition hover:bg-canvas sm:grid-cols-[minmax(0,1fr)_auto]">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{task.title}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <PriorityBadge priority={task.priority} />
                              <DueLabel iso={task.deadline} />
                              <span className="text-xs text-ink-3">from {task.creator_name}</span>
                            </span>
                          </span>
                          <span className="flex items-center gap-3 sm:w-56">
                            <ProgressBar value={task.progress} className="flex-1" />
                            <TaskStatusBadge status={task.status} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="cg-rise p-5" aria-labelledby="my-todos">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="my-todos" className="flex items-center gap-1 text-base font-semibold text-ink">
                    My to-do list
                    <InfoTip>Private to you. Use it for personal reminders; team work belongs in Tasks.</InfoTip>
                  </h2>
                  <Link href="/todo" className="text-sm font-medium text-accent hover:underline">
                    Open
                  </Link>
                </div>
                <form onSubmit={addTodo} className="mt-3 flex gap-2">
                  <label htmlFor="quick-todo" className="sr-only">
                    New to-do
                  </label>
                  <input
                    id="quick-todo"
                    className={inputClass}
                    placeholder="Add a quick to-do…"
                    value={todoTitle}
                    maxLength={200}
                    onChange={(e) => setTodoTitle(e.target.value)}
                  />
                  <Button type="submit" variant="primary" busy={adding} disabled={!todoTitle.trim()} aria-label="Add to-do">
                    <Plus className="h-4 w-4" aria-hidden />
                  </Button>
                </form>
                {data.my_todos.length === 0 ? (
                  <p className="mt-4 text-sm text-ink-3">Nothing left on your list.</p>
                ) : (
                  <ul className="mt-3 space-y-1">
                    {data.my_todos.map((td) => (
                      <li key={td.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-canvas">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--color-accent)]"
                          aria-label={`Mark “${td.title}” done`}
                          onChange={() => completeTodo(td.id)}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm text-ink">{td.title}</span>
                        {td.due_at && <DueLabel iso={td.due_at} />}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Card className="p-5" aria-labelledby="activity">
                <h2 id="activity" className="flex items-center gap-1 text-base font-semibold text-ink">
                  Recent activity
                  <InfoTip>Real changes to tasks you can see, newest first. Updates arrive live.</InfoTip>
                </h2>
                {data.activity.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-3">No task activity yet. When someone creates or updates a task you are part of, it shows here.</p>
                ) : (
                  <ol className="mt-3 space-y-3">
                    {data.activity.map((a) => (
                      <li key={a.id} className="flex gap-3">
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
                        <p className="min-w-0 text-sm text-ink-2">
                          <span className="font-medium text-ink">{a.user_name}</span> {activityText(a)} on{' '}
                          <Link href={`/tasks?open=${a.task_id}`} className="font-medium text-accent hover:underline">
                            {a.task_title}
                          </Link>
                          <span className="block text-xs text-ink-3">{timeAgo(a.created_at)}</span>
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              <Card className="p-5" aria-labelledby="shortcuts">
                <h2 id="shortcuts" className="text-base font-semibold text-ink">
                  Quick actions
                </h2>
                <div className="mt-3 grid gap-2">
                  {data.can_manage_tasks && (
                    <Link href="/tasks?new=1" className="cg-lift flex items-center gap-3 rounded-lg border border-line p-3">
                      <ClipboardList className="h-5 w-5 text-accent" aria-hidden />
                      <span className="text-sm font-medium text-ink">Assign a task</span>
                    </Link>
                  )}
                  <Link href="/email" className="cg-lift flex items-center gap-3 rounded-lg border border-line p-3">
                    <Sparkles className="h-5 w-5 text-accent" aria-hidden />
                    <span className="text-sm font-medium text-ink">Draft an email with AI</span>
                  </Link>
                  <Link href="/chat" className="cg-lift flex items-center gap-3 rounded-lg border border-line p-3">
                    <MessagesSquare className="h-5 w-5 text-accent" aria-hidden />
                    <span className="text-sm font-medium text-ink">Message a teammate</span>
                  </Link>
                  <Link href="/people" className="cg-lift flex items-center gap-3 rounded-lg border border-line p-3">
                    <Users className="h-5 w-5 text-accent" aria-hidden />
                    <span className="text-sm font-medium text-ink">See who is on the team</span>
                  </Link>
                  {t.completed_week > 0 && (
                    <p className="mt-1 flex items-center gap-2 text-sm text-ok">
                      <CheckCircle2 className="h-4 w-4" aria-hidden /> You completed {t.completed_week} task{t.completed_week === 1 ? '' : 's'} this week.
                    </p>
                  )}
                </div>
              </Card>
            </div>

            <AqiHighlight />
          </>
        )}
      </main>
    </>
  );
}

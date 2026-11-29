'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClipboardList, MessageSquare, Plus, Search } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { PRIORITY_LABEL, TASK_STATUS_LABEL } from '@/lib/format';
import { useLiveEvent } from '@/lib/realtime';
import type { DirectoryUser, Task, TaskPriority, TaskStatus } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { TaskDetailView, TaskForm } from '@/components/TaskDetail';
import { DueLabel, PriorityBadge, ProgressBar, TaskStatusBadge } from '@/components/TaskBits';
import { InfoTip } from '@/components/Tooltip';
import { Avatar, Button, Empty, Modal, Notice, PageHeader, Spinner, cx, inputClass, selectClass } from '@/components/ui';

type Scope = 'involved' | 'assigned' | 'created' | 'all';

export default function TasksPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <TasksView />
    </Suspense>
  );
}

function TasksView() {
  const user = useRequireRole();
  // A notification can link here while the page is already open: follow ?open= changes too.
  const openParam = useSearchParams()?.get('open') ?? null;
  const isManager = user?.role === 'coordinator' || user?.role === 'founder';
  const seesAll = isManager || user?.role === 'auditor';

  const [scope, setScope] = useState<Scope>('involved');
  const [status, setStatus] = useState<'' | 'open' | TaskStatus>('open');
  const [priority, setPriority] = useState<'' | TaskPriority>('');
  const [assignee, setAssignee] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [presetAssignee, setPresetAssignee] = useState('');
  const initialised = useRef(false);

  // Deep links from notifications and the dashboard: ?open=<id>, ?new=1, ?scope=, ?status=
  useEffect(() => {
    if (!user || initialised.current) return;
    initialised.current = true;
    const p = new URLSearchParams(window.location.search);
    const s = p.get('scope') as Scope | null;
    if (s && ['involved', 'assigned', 'created', 'all'].includes(s)) setScope(s);
    else if (seesAll) setScope('all');
    const st = p.get('status');
    if (st === '' || st === 'open' || (st && st in TASK_STATUS_LABEL)) setStatus(st as typeof status);
    if (p.get('open')) setOpenId(p.get('open'));
    if (p.get('new') === '1' && isManager) {
      setPresetAssignee(p.get('assignee') ?? '');
      setCreating(true);
    }
  }, [user, seesAll, isManager]);

  useEffect(() => {
    if (openParam) setOpenId(openParam);
  }, [openParam]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    try {
      setTasks(await api.tasks({ scope, status: status || undefined, priority: priority || undefined, q: search || undefined, assignee: assignee || undefined }));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load tasks.');
    }
  }, [scope, status, priority, search, assignee]);

  useEffect(() => {
    if (user && initialised.current) load();
  }, [user, load]);

  useEffect(() => {
    if (user) api.users().then(setUsers).catch(() => setUsers([]));
  }, [user]);

  useLiveEvent(['task'], (d, type) => {
    load();
    if (type === 'reconnected') return setVersion((v) => v + 1);
    const ev = d as { id?: string; action?: string };
    if (ev.id && ev.id === openId) {
      if (ev.action === 'deleted') setOpenId(null);
      else setVersion((v) => v + 1);
    }
  });

  function closeTask() {
    setOpenId(null);
    // Drop ?open= so the same notification can open this task again later.
    if (window.location.search.includes('open=')) window.history.replaceState(null, '', '/tasks');
  }

  const counts = useMemo(() => {
    const c = { pending: 0, in_progress: 0, under_review: 0, completed: 0 } as Record<TaskStatus, number>;
    for (const t of tasks ?? []) c[t.status]++;
    return c;
  }, [tasks]);

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const scopes: Array<[Scope, string]> = [
    ...(seesAll ? ([['all', 'All team tasks']] as Array<[Scope, string]>) : []),
    ['involved', 'Mine'],
    ['assigned', 'Assigned to me'],
    ...(isManager ? ([['created', 'Set by me']] as Array<[Scope, string]>) : []),
  ];

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
        <PageHeader
          icon={ClipboardList}
          title="Tasks"
          description={
            isManager
              ? 'Assign work to real team members, follow progress live, and review work before it is closed.'
              : 'Work assigned to you. Update progress as you go, then send it for review.'
          }
          help={
            <InfoTip>
              Pending → In progress → Under review → Completed. The assignee moves the task forward; only the person who set it (or a manager) marks it
              Completed. Everyone involved is notified of each change.
            </InfoTip>
          }
          actions={
            isManager && (
              <Button
                variant="primary"
                onClick={() => {
                  setPresetAssignee('');
                  setCreating(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden /> New task
              </Button>
            )
          }
        />

        {flash && <Notice tone="ok" live>{flash}</Notice>}
        {user.role === 'auditor' && <Notice tone="info">You can see every team task. Auditors cannot change tasks.</Notice>}

        <div className="cg-card space-y-3 rounded-xl border border-line bg-surface p-3">
          <div role="tablist" aria-label="Which tasks" className="flex flex-wrap gap-1">
            {scopes.map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={scope === id}
                onClick={() => setScope(id)}
                className={cx(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition',
                  scope === id ? 'bg-accent text-white' : 'text-ink-2 hover:bg-neutral-soft hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
            <label className="relative">
              <span className="sr-only">Search tasks</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <input className={cx(inputClass, 'pl-9')} placeholder="Search title or description…" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label>
              <span className="sr-only">Status</span>
              <select className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="open">Open (not completed)</option>
                <option value="">Any status</option>
                {(Object.keys(TASK_STATUS_LABEL) as TaskStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Priority</span>
              <select className={selectClass} value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
                <option value="">Any priority</option>
                {(Object.keys(PRIORITY_LABEL) as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            {seesAll && scope === 'all' ? (
              <label>
                <span className="sr-only">Assignee</span>
                <select className={selectClass} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                  <option value="">Anyone</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="hidden lg:block" />
            )}
          </div>
          {tasks && (
            <p className="text-xs text-ink-3" aria-live="polite">
              {tasks.length} task{tasks.length === 1 ? '' : 's'} · {counts.pending} pending · {counts.in_progress} in progress · {counts.under_review} under review ·{' '}
              {counts.completed} completed
            </p>
          )}
        </div>

        {error && (
          <Notice tone="danger" action={<Button size="sm" onClick={load}>Retry</Button>}>
            {error}
          </Notice>
        )}
        {!tasks && !error && <Spinner label="Loading tasks" />}
        {tasks && tasks.length === 0 && (
          <Empty>
            {search || priority || status !== 'open' ? 'No tasks match these filters.' : isManager ? 'No open tasks. Use “New task” to assign one.' : 'No open tasks for you right now.'}
          </Empty>
        )}

        {tasks && tasks.length > 0 && (
          <ul className="cg-stagger grid grid-cols-1 gap-3 lg:grid-cols-2">
            {tasks.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(t.id)}
                  className={cx(
                    'cg-lift cg-card flex w-full flex-col gap-3 rounded-xl border bg-surface p-4 text-left',
                    t.priority === 'urgent' && t.status !== 'completed' ? 'border-danger/40' : 'border-line',
                  )}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className={cx('font-semibold text-ink', t.status === 'completed' && 'text-ink-3 line-through')}>{t.title}</span>
                    <TaskStatusBadge status={t.status} />
                  </span>
                  {t.description && <span className="line-clamp-2 text-sm text-ink-2">{t.description}</span>}
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <PriorityBadge priority={t.priority} />
                    <DueLabel iso={t.deadline} done={t.status === 'completed'} />
                    {t.comment_count > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-ink-3">
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden /> {t.comment_count}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="flex min-w-0 items-center gap-2 text-sm text-ink-2">
                      <Avatar name={t.assignee_name} id={t.assigned_to} size={24} />
                      <span className="truncate">
                        {t.assigned_to === user.id ? 'You' : t.assignee_name}
                        <span className="text-ink-3"> · set by {t.created_by === user.id ? 'you' : t.creator_name}</span>
                      </span>
                    </span>
                    <ProgressBar value={t.progress} className="ml-auto w-24 shrink-0 sm:w-32" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      <Modal open={creating} onClose={() => setCreating(false)} title="New task" wide>
        <TaskForm
          key={presetAssignee}
          users={users}
          initial={{ assigned_to: presetAssignee }}
          submitLabel="Create and assign"
          onCancel={() => setCreating(false)}
          onSubmit={async (t) => {
            const created = await api.createTask(t);
            setCreating(false);
            setFlash(`Task assigned to ${created.assignee_name}. They have been notified.`);
            setTimeout(() => setFlash(null), 5000);
            load();
          }}
        />
      </Modal>

      <Modal open={!!openId} onClose={closeTask} title="Task" wide>
        {openId && (
          <TaskDetailView
            taskId={openId}
            users={users}
            version={version}
            onChanged={load}
            onDeleted={() => {
              closeTask();
              setFlash('Task deleted.');
              setTimeout(() => setFlash(null), 4000);
              load();
            }}
          />
        )}
      </Modal>
    </>
  );
}

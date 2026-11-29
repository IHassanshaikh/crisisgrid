'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CalendarClock, MessageSquare, Pencil, Send, Trash2, UserRound } from 'lucide-react';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PRIORITY_LABEL, ROLE_LABEL, TASK_STATUS_LABEL, fromLocalInput, shortDateTime, toLocalInput } from '@/lib/format';
import type { DirectoryUser, NewTask, TaskDetail as TaskDetailT, TaskPriority, TaskStatus } from '@/lib/types';
import { DueLabel, PriorityBadge, ProgressBar, TaskStatusBadge } from './TaskBits';
import { Avatar, Button, Field, Notice, Spinner, cx, inputClass, selectClass } from './ui';

/** Create or edit a task. Only shown to coordinators and the founder (the API enforces the same rule). */
export function TaskForm({
  users,
  initial,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  users: DirectoryUser[];
  initial?: Partial<NewTask>;
  onSubmit: (t: NewTask) => Promise<void>;
  onCancel: () => void;
  submitLabel: string;
}) {
  const [f, setF] = useState({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    priority: (initial?.priority ?? 'medium') as TaskPriority,
    deadline: toLocalInput(initial?.deadline),
    assigned_to: initial?.assigned_to ?? '',
  });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Record<string, string>>({});

  const local: Record<string, string> = {};
  if (touched && f.title.trim().length < 3) local.title = 'Give the task a title (at least 3 characters).';
  if (touched && !f.assigned_to) local.assigned_to = 'Choose who should do this.';
  if (touched && f.deadline && !initial?.deadline && Date.parse(f.deadline) < Date.now()) local.deadline = 'Choose a time in the future.';
  const err = (k: string) => local[k] ?? server[k] ?? null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (f.title.trim().length < 3 || !f.assigned_to) return;
    if (f.deadline && !initial?.deadline && Date.parse(f.deadline) < Date.now()) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        title: f.title.trim(),
        description: f.description.trim(),
        priority: f.priority,
        deadline: fromLocalInput(f.deadline),
        assigned_to: f.assigned_to,
      });
    } catch (e2) {
      setServer(fieldErrors(e2));
      setError(e2 instanceof ApiError ? e2.message : 'Could not save the task.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Notice tone="danger">{error}</Notice>}
      <Field label="Title" error={err('title')}>
        {(p) => <input {...p} className={inputClass} value={f.title} maxLength={160} onChange={(e) => setF({ ...f, title: e.target.value })} />}
      </Field>
      <Field label="Description" hint="What needs doing, and what “done” looks like.">
        {(p) => (
          <textarea {...p} rows={4} className={inputClass} value={f.description} maxLength={4000} onChange={(e) => setF({ ...f, description: e.target.value })} />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Assign to" error={err('assigned_to')}>
          {(p) => (
            <select {...p} className={selectClass} value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}>
              <option value="">Choose a person…</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} — {ROLE_LABEL[u.role]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Priority">
          {(p) => (
            <select {...p} className={selectClass} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as TaskPriority })}>
              {(Object.keys(PRIORITY_LABEL) as TaskPriority[]).map((k) => (
                <option key={k} value={k}>
                  {PRIORITY_LABEL[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Deadline (optional)" error={err('deadline')}>
          {(p) => <input {...p} type="datetime-local" className={inputClass} value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} />}
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

const NEXT_FOR_ASSIGNEE: Partial<Record<TaskStatus, { to: TaskStatus; label: string }>> = {
  pending: { to: 'in_progress', label: 'Start working' },
  in_progress: { to: 'under_review', label: 'Send for review' },
};

function historyText(u: TaskDetailT['updates'][number]): string {
  if (u.kind === 'created') return 'created this task';
  if (u.kind === 'comment') return 'commented';
  if (u.kind === 'edited') return 'edited the details';
  if (u.kind === 'reassigned') return (u.note ?? 'reassigned the task').replace(/^Reassigned/, 'reassigned it');
  if (u.from_status !== u.to_status && u.to_status) {
    return `moved it from ${TASK_STATUS_LABEL[u.from_status ?? 'pending']} to ${TASK_STATUS_LABEL[u.to_status]}${
      u.progress != null && u.to_status !== 'completed' ? ` · ${u.progress}%` : ''
    }`;
  }
  return `updated progress to ${u.progress ?? 0}%`;
}

/** Everything about one task: progress controls (by permission), comments and full history. */
export function TaskDetailView({
  taskId,
  users,
  version,
  onChanged,
  onDeleted,
}: {
  taskId: string;
  users: DirectoryUser[];
  /** Bumped by the page when a live update arrives for this task. */
  version: number;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [task, setTask] = useState<TaskDetailT | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { user: me } = useAuth();
  const seen = useRef<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api
      .task(taskId)
      .then((t) => {
        if (cancel) return;
        setTask(t);
        // Reset the slider only when the task really changed, not on every refresh.
        if (seen.current !== `${t.id}|${t.updated_at}`) {
          setProgress(t.progress);
          setError(null);
        }
        seen.current = `${t.id}|${t.updated_at}`;
      })
      .catch((e) => !cancel && setError(e instanceof ApiError ? e.message : 'Could not load the task.'));
    return () => {
      cancel = true;
    };
  }, [taskId, version]);

  // A failed refresh or action keeps the task on screen; the message is shown inside it.
  if (error && !task) return <Notice tone="danger">{error}</Notice>;
  if (!task) return <Spinner label="Loading task" />;

  async function act(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      await fn();
      const fresh = await api.task(taskId);
      setTask(fresh);
      setProgress(fresh.progress);
      setNote('');
      if (done) setMessage(done);
      onChanged();
    } catch (e) {
      setMessage(null);
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(null);
    }
  }

  const perms = task.permissions;
  const next = NEXT_FOR_ASSIGNEE[task.status];
  const completed = task.status === 'completed';
  // Progress is the assignee's job. A manager who is not the assignee sees it only before review starts.
  const assigneeIsMe = task.assigned_to === me?.id;
  const showUpdate = perms.update_progress && !completed && (assigneeIsMe || task.status !== 'under_review');

  if (editing) {
    return (
      <TaskForm
        users={users}
        initial={task}
        submitLabel="Save changes"
        onCancel={() => setEditing(false)}
        onSubmit={async (t) => {
          await api.editTask(task.id, t);
          setEditing(false);
          setTask(await api.task(task.id));
          onChanged();
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <TaskStatusBadge status={task.status} />
        <PriorityBadge priority={task.priority} />
        <DueLabel iso={task.deadline} done={completed} />
      </div>
      <h3 className="text-lg font-semibold text-ink">{task.title}</h3>
      {task.description ? <p className="whitespace-pre-wrap text-sm text-ink-2">{task.description}</p> : <p className="text-sm text-ink-3">No description.</p>}

      <dl className="grid gap-3 rounded-lg bg-canvas p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="flex items-center gap-1 text-xs text-ink-3">
            <UserRound className="h-3.5 w-3.5" aria-hidden /> Assigned to
          </dt>
          <dd className="mt-1 flex items-center gap-2 font-medium text-ink">
            <Avatar name={task.assignee_name} id={task.assigned_to} size={22} /> {task.assignee_name}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Set by</dt>
          <dd className="mt-1 font-medium text-ink">{task.creator_name}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-xs text-ink-3">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Deadline
          </dt>
          <dd className="mt-1 font-medium text-ink">{task.deadline ? shortDateTime(task.deadline) : 'None'}</dd>
        </div>
      </dl>

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-3">Progress</p>
        <ProgressBar value={task.progress} />
      </div>

      {message && <Notice tone="ok" live>{message}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}

      {showUpdate && (
        <section aria-labelledby="update-h" className="space-y-3 rounded-lg border border-line p-4">
          <h4 id="update-h" className="text-sm font-semibold text-ink">
            Update progress
          </h4>
          <div className="flex items-center gap-3">
            <label htmlFor="progress" className="text-sm text-ink-2">
              Done
            </label>
            <input
              id="progress"
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="flex-1 accent-[var(--color-accent)]"
            />
            <span className="tabular w-10 text-right text-sm font-semibold text-ink">{progress}%</span>
          </div>
          <Field label="Note (optional)" hint="What changed? The other person is notified.">
            {(p) => <input {...p} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              busy={busy === 'progress'}
              disabled={progress === task.progress && !note.trim()}
              onClick={() =>
                act(
                  'progress',
                  () =>
                    api.setTaskStatus(task.id, {
                      status: task.status === 'pending' && progress > 0 ? 'in_progress' : task.status,
                      progress,
                      note: note.trim() || undefined,
                    }),
                  'Progress saved.',
                )
              }
            >
              Save progress
            </Button>
            {next && (
              <Button
                variant="primary"
                busy={busy === 'next'}
                onClick={() =>
                  act(
                    'next',
                    () => api.setTaskStatus(task.id, { status: next.to, progress: next.to === 'under_review' ? Math.max(progress, 90) : progress, note: note.trim() || undefined }),
                    next.to === 'under_review' ? 'Sent for review. You will be told when it is checked.' : 'Marked as in progress.',
                  )
                }
              >
                {next.label}
              </Button>
            )}
            {task.status === 'under_review' && !perms.complete && <p className="self-center text-sm text-ink-3">Waiting for {task.creator_name} to review.</p>}
          </div>
        </section>
      )}

      {perms.complete && (task.status === 'under_review' || completed || task.status === 'in_progress' || task.status === 'pending') && (
        <section aria-labelledby="review-h" className="space-y-3 rounded-lg border border-line p-4">
          <h4 id="review-h" className="text-sm font-semibold text-ink">
            {completed ? 'Reopen' : 'Review'}
          </h4>
          {completed ? (
            <>
              <Field label="Why reopen it?">
                {(p) => <input {...p} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}
              </Field>
              <Button
                busy={busy === 'reopen'}
                disabled={note.trim().length < 3}
                onClick={() => act('reopen', () => api.setTaskStatus(task.id, { status: 'in_progress', note: note.trim() }), 'Reopened. The assignee has been told.')}
              >
                Reopen task
              </Button>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                busy={busy === 'complete'}
                onClick={() => act('complete', () => api.setTaskStatus(task.id, { status: 'completed', note: note.trim() || undefined }), 'Marked completed.')}
              >
                Mark completed
              </Button>
              {task.status === 'under_review' && (
                <Button
                  busy={busy === 'back'}
                  disabled={note.trim().length < 3}
                  title={note.trim().length < 3 ? 'Add a note above saying what needs changing' : undefined}
                  onClick={() => act('back', () => api.setTaskStatus(task.id, { status: 'in_progress', note: note.trim() }), 'Sent back with your note.')}
                >
                  Send back
                </Button>
              )}
            </div>
          )}
          {!completed && !showUpdate && (
            <Field label="Note to the assignee" hint={task.status === 'under_review' ? 'Required to send it back; optional when completing.' : 'Optional.'}>
              {(p) => <input {...p} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}
            </Field>
          )}
        </section>
      )}

      <section aria-labelledby="history-h">
        <h4 id="history-h" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <MessageSquare className="h-4 w-4 text-ink-3" aria-hidden /> Updates and comments
        </h4>
        <ol className="mt-3 space-y-3 border-l-2 border-line pl-4">
          {task.updates.map((u) => (
            <li key={u.id} className="relative">
              <span className={cx('absolute -left-[1.4rem] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-surface', u.kind === 'comment' ? 'bg-accent' : 'bg-line-strong')} aria-hidden />
              <p className="text-sm text-ink-2">
                <span className="font-medium text-ink">{u.user_name}</span> {historyText(u)}
                <span className="ml-2 text-xs text-ink-3">{shortDateTime(u.created_at)}</span>
              </p>
              {u.note && u.kind !== 'reassigned' && <p className="mt-1 whitespace-pre-wrap rounded-md bg-canvas px-3 py-2 text-sm text-ink">{u.note}</p>}
            </li>
          ))}
        </ol>
        {perms.comment && (
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!comment.trim()) return;
              act('comment', () => api.commentTask(task.id, comment.trim())).then(() => setComment(''));
            }}
          >
            <label htmlFor="task-comment" className="sr-only">
              Add a comment
            </label>
            <input id="task-comment" className={inputClass} placeholder="Add a comment…" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
            <Button type="submit" variant="primary" busy={busy === 'comment'} disabled={!comment.trim()} aria-label="Post comment">
              <Send className="h-4 w-4" aria-hidden />
            </Button>
          </form>
        )}
      </section>

      {perms.edit && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <Button variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" aria-hidden /> Edit or reassign
          </Button>
          {confirmDelete ? (
            <span className="flex items-center gap-2 text-sm text-ink-2">
              Delete this task for everyone?
              <Button
                variant="danger"
                size="sm"
                busy={busy === 'delete'}
                onClick={async () => {
                  setBusy('delete');
                  try {
                    await api.deleteTask(task.id);
                    onDeleted();
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : 'Could not delete.');
                    setBusy(null);
                  }
                }}
              >
                Yes, delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, ListChecks, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { fromLocalInput, shortDateTime, toLocalInput } from '@/lib/format';
import { useLiveEvent } from '@/lib/realtime';
import type { Todo } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { DueLabel, PriorityBadge } from '@/components/TaskBits';
import { InfoTip } from '@/components/Tooltip';
import { Button, Card, Empty, Notice, PageHeader, Spinner, cx, inputClass, selectClass } from '@/components/ui';

type Draft = { title: string; notes: string; priority: Todo['priority']; due: string };
const EMPTY: Draft = { title: '', notes: '', priority: 'medium', due: '' };

function TodoEditor({ initial, onSave, onCancel, saveLabel }: { initial: Draft; onSave: (d: Draft) => Promise<void>; onCancel?: () => void; saveLabel: string }) {
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleErr = touched && !d.title.trim() ? 'Write what you need to do.' : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!d.title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(d);
      if (!onCancel) {
        setD(EMPTY);
        setTouched(false);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {error && <Notice tone="danger">{error}</Notice>}
      <div>
        <label className="sr-only" htmlFor={`todo-title-${saveLabel}`}>
          To-do
        </label>
        <input
          id={`todo-title-${saveLabel}`}
          className={inputClass}
          placeholder="What do you need to do?"
          value={d.title}
          maxLength={200}
          aria-invalid={titleErr ? true : undefined}
          onChange={(e) => setD({ ...d, title: e.target.value })}
        />
        {titleErr && <p className="mt-1 text-xs font-medium text-danger">{titleErr}</p>}
      </div>
      <textarea
        aria-label="Notes"
        className={inputClass}
        rows={2}
        placeholder="Notes (optional)"
        value={d.notes}
        maxLength={2000}
        onChange={(e) => setD({ ...d, notes: e.target.value })}
      />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-ink-2">
          Priority
          <select className={cx(selectClass, 'mt-1 w-32')} value={d.priority} onChange={(e) => setD({ ...d, priority: e.target.value as Todo['priority'] })}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="text-xs text-ink-2">
          Deadline
          <input type="datetime-local" className={cx(inputClass, 'mt-1 w-56')} value={d.due} onChange={(e) => setD({ ...d, due: e.target.value })} />
        </label>
        <div className="ml-auto flex gap-2">
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              <X className="h-4 w-4" aria-hidden /> Cancel
            </Button>
          )}
          <Button type="submit" variant="primary" busy={busy}>
            {!busy && (onCancel ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />)}
            {saveLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function TodoPage() {
  const user = useRequireRole();
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(true);

  const load = useCallback(async () => {
    try {
      setTodos(await api.todos());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your to-do list.');
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);
  // Keeps two open tabs (or phone + laptop) in step.
  useLiveEvent(['todo'], load);

  async function toggle(t: Todo) {
    setTodos((list) => list?.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)) ?? null);
    try {
      await api.updateTodo(t.id, { done: !t.done });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update.');
    }
    load();
  }

  async function remove(t: Todo) {
    setTodos((list) => list?.filter((x) => x.id !== t.id) ?? null);
    try {
      await api.deleteTodo(t.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete.');
      load();
    }
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const pending = todos?.filter((t) => !t.done) ?? [];
  const done = todos?.filter((t) => t.done) ?? [];

  const row = (t: Todo) =>
    editing === t.id ? (
      <li key={t.id} className="rounded-lg border border-accent/40 bg-accent-soft/40 p-3">
        <TodoEditor
          saveLabel="Save"
          initial={{ title: t.title, notes: t.notes, priority: t.priority, due: toLocalInput(t.due_at) }}
          onCancel={() => setEditing(null)}
          onSave={async (d) => {
            await api.updateTodo(t.id, { title: d.title.trim(), notes: d.notes.trim(), priority: d.priority, due_at: fromLocalInput(d.due) });
            setEditing(null);
            await load();
          }}
        />
      </li>
    ) : (
      <li key={t.id} className="group flex items-start gap-3 rounded-lg px-2 py-2.5 transition hover:bg-canvas">
        <input
          type="checkbox"
          checked={t.done}
          onChange={() => toggle(t)}
          className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
          aria-label={t.done ? `Mark “${t.title}” not done` : `Mark “${t.title}” done`}
        />
        <div className="min-w-0 flex-1">
          <p className={cx('text-sm font-medium', t.done ? 'text-ink-3 line-through' : 'text-ink')}>{t.title}</p>
          {t.notes && <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink-2">{t.notes}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <PriorityBadge priority={t.priority} />
            {t.done ? <span className="text-xs text-ok">Done {shortDateTime(t.completed_at)}</span> : <DueLabel iso={t.due_at} />}
          </p>
        </div>
        <div className="flex shrink-0 gap-1 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <button type="button" onClick={() => setEditing(t.id)} className="rounded p-1.5 text-ink-3 hover:bg-neutral-soft hover:text-ink" aria-label={`Edit “${t.title}”`}>
            <Pencil className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" onClick={() => remove(t)} className="rounded p-1.5 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label={`Delete “${t.title}”`}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </li>
    );

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
        <PageHeader
          icon={ListChecks}
          title="My to-do list"
          description={
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" aria-hidden /> Private to you. Team work assigned by others lives in Tasks.
            </span>
          }
          help={<InfoTip>Add personal reminders with a priority and deadline. Tick them off when done. Saved to your account, so they follow you to any device.</InfoTip>}
        />

        <Card className="p-4" aria-label="Add a to-do">
          <TodoEditor saveLabel="Add" initial={EMPTY} onSave={async (d) => {
            await api.createTodo({ title: d.title.trim(), notes: d.notes.trim(), priority: d.priority, due_at: fromLocalInput(d.due) });
            await load();
          }} />
        </Card>

        {error && (
          <Notice tone="danger" action={<Button size="sm" onClick={load}>Retry</Button>}>
            {error}
          </Notice>
        )}
        {!todos && !error && <Spinner label="Loading your list" />}

        {todos && (
          <>
            <Card className="p-4" aria-labelledby="pending-h">
              <h2 id="pending-h" className="flex items-center justify-between text-base font-semibold text-ink">
                To do <span className="rounded-full bg-accent-soft px-2 text-sm text-accent">{pending.length}</span>
              </h2>
              {pending.length === 0 ? (
                <div className="mt-3">
                  <Empty>Nothing to do. Add something above.</Empty>
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-line">{pending.map(row)}</ul>
              )}
            </Card>

            <Card className="p-4" aria-labelledby="done-h">
              <div className="flex items-center justify-between">
                <h2 id="done-h" className="flex items-center gap-2 text-base font-semibold text-ink">
                  Completed <span className="rounded-full bg-ok-soft px-2 text-sm text-ok">{done.length}</span>
                </h2>
                {done.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone}>
                    {showDone ? 'Hide' : 'Show'}
                  </Button>
                )}
              </div>
              {done.length === 0 ? (
                <p className="mt-2 text-sm text-ink-3">Completed items appear here.</p>
              ) : (
                showDone && <ul className="mt-2 divide-y divide-line">{done.map(row)}</ul>
              )}
            </Card>
          </>
        )}
      </main>
    </>
  );
}

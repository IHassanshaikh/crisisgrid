/**
 * Team tasks.
 *
 * Who can do what (enforced here, not just hidden in the UI):
 * - Coordinators and the founder create, edit, reassign, delete and close any task.
 * - The assignee moves their task to In progress or Under review and adds updates.
 *   Only the task's creator or a manager can mark it Completed (or reopen it).
 * - The auditor can see every task but change nothing.
 * - Everyone else sees only tasks assigned to them or created by them.
 */
import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, run, tx, type SQLInputValue } from '../db';
import { currentUser, MANAGER_ROLES, OVERSIGHT_ROLES, requireRole, type SessionUser } from '../lib/auth';
import { handler, HttpError, parse } from '../lib/http';
import { notify } from '../lib/notify';
import { publish, userIdsWithRoles } from '../lib/realtime';
import { recordAuditEvent } from '../middleware/audit';

export const tasksRouter = Router();

const STATUSES = ['pending', 'in_progress', 'under_review', 'completed'] as const;
type TaskStatus = (typeof STATUSES)[number];
const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  under_review: 'Under review',
  completed: 'Completed',
};
const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

interface TaskRow {
  id: string;
  title: string;
  description: string;
  priority: string;
  status: TaskStatus;
  progress: number;
  deadline: string | null;
  created_by: string;
  assigned_to: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

const TASK_SELECT = `
  SELECT t.*, a.display_name AS assignee_name, a.role AS assignee_role,
         c.display_name AS creator_name,
         (SELECT COUNT(*) FROM task_updates u WHERE u.task_id = t.id AND u.kind = 'comment') AS comment_count
    FROM tasks t
    JOIN users a ON a.id = t.assigned_to
    JOIN users c ON c.id = t.created_by`;

const isManager = (u: SessionUser) => MANAGER_ROLES.includes(u.role);
const canSeeAll = (u: SessionUser) => OVERSIGHT_ROLES.includes(u.role);

function getTask(id: string): TaskRow & Record<string, unknown> {
  const t = one<TaskRow & Record<string, unknown>>(`${TASK_SELECT} WHERE t.id = ?`, id);
  if (!t) throw new HttpError(404, 'Task not found.');
  return t;
}

function assertCanSee(user: SessionUser, t: TaskRow) {
  if (canSeeAll(user) || t.assigned_to === user.id || t.created_by === user.id) return;
  throw new HttpError(404, 'Task not found.');
}

/** Everyone who should see a change to this task right away. */
function audience(t: Pick<TaskRow, 'assigned_to' | 'created_by'>, extra: string[] = []): string[] {
  return Array.from(new Set([t.assigned_to, t.created_by, ...extra, ...userIdsWithRoles(OVERSIGHT_ROLES)]));
}

function addUpdate(
  taskId: string,
  userId: string,
  kind: 'created' | 'status' | 'comment' | 'edited' | 'reassigned',
  extra: { from_status?: string | null; to_status?: string | null; progress?: number | null; note?: string | null } = {},
) {
  run(
    `INSERT INTO task_updates (id, task_id, user_id, kind, from_status, to_status, progress, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    randomUUID(), taskId, userId, kind, extra.from_status ?? null, extra.to_status ?? null,
    extra.progress ?? null, extra.note ?? null, new Date().toISOString(),
  );
}

function activeUser(id: string) {
  const u = one<{ id: string; display_name: string; is_active: number }>('SELECT id, display_name, is_active FROM users WHERE id = ?', id);
  if (!u || u.is_active !== 1) throw new HttpError(400, 'Choose an active team member.', { fieldErrors: { assigned_to: ['Choose an active team member.'] } });
  return u;
}

const deadlineField = z
  .string()
  .trim()
  .refine((s) => !s || !Number.isNaN(Date.parse(s)), 'Enter a valid date.')
  .transform((s) => (s ? new Date(s).toISOString() : null))
  .nullable()
  .optional();

// GET /api/tasks?scope=assigned|created|all&status=&priority=&q=&assignee=
tasksRouter.get(
  '/',
  requireRole(),
  handler((req, res) => {
    const user = currentUser(req);
    const q = parse(
      z.object({
        scope: z.enum(['assigned', 'created', 'involved', 'all']).default('involved'),
        status: z.enum([...STATUSES, 'open']).optional(),
        priority: z.enum(PRIORITIES).optional(),
        assignee: z.string().max(64).optional(),
        q: z.string().trim().max(100).optional(),
      }),
      req.query,
    );
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    const scope = q.scope === 'all' && !canSeeAll(user) ? 'involved' : q.scope;
    if (scope === 'assigned') {
      where.push('t.assigned_to = ?');
      params.push(user.id);
    } else if (scope === 'created') {
      where.push('t.created_by = ?');
      params.push(user.id);
    } else if (scope === 'involved') {
      where.push('(t.assigned_to = ? OR t.created_by = ?)');
      params.push(user.id, user.id);
    }
    if (q.status === 'open') where.push("t.status <> 'completed'");
    else if (q.status) {
      where.push('t.status = ?');
      params.push(q.status);
    }
    if (q.priority) {
      where.push('t.priority = ?');
      params.push(q.priority);
    }
    if (q.assignee) {
      where.push('t.assigned_to = ?');
      params.push(q.assignee);
    }
    if (q.q) {
      where.push("(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\')");
      const like = `%${q.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      params.push(like, like);
    }
    const rows = all(
      `${TASK_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY CASE t.status WHEN 'completed' THEN 1 ELSE 0 END,
                CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                t.deadline IS NULL, t.deadline, t.created_at DESC
       LIMIT 300`,
      ...params,
    );
    res.json(rows);
  }),
);

const CreateSchema = z.object({
  title: z.string().trim().min(3, 'Give the task a title (at least 3 characters).').max(160),
  description: z.string().trim().max(4000).default(''),
  priority: z.enum(PRIORITIES).default('medium'),
  deadline: deadlineField,
  assigned_to: z.string().min(1, 'Choose who should do this.').max(64),
});

tasksRouter.post(
  '/',
  requireRole(...MANAGER_ROLES),
  handler((req, res) => {
    const user = currentUser(req);
    const body = parse(CreateSchema, req.body);
    const assignee = activeUser(body.assigned_to);
    const id = randomUUID();
    const now = new Date().toISOString();
    tx(() => {
      run(
        `INSERT INTO tasks (id, title, description, priority, status, deadline, created_by, assigned_to, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
        id, body.title, body.description, body.priority, body.deadline ?? null, user.id, assignee.id, now, now,
      );
      addUpdate(id, user.id, 'created', { to_status: 'pending' });
      recordAuditEvent(user, 'task_created', 'tasks', id, { assigned_to: assignee.id, priority: body.priority });
    });
    if (assignee.id !== user.id) {
      notify(assignee.id, {
        kind: 'task_assigned',
        title: `New task: ${body.title}`,
        body: `${user.display_name} assigned you a ${body.priority} priority task.`,
        link: `/tasks?open=${id}`,
      });
    }
    const task = getTask(id);
    publish(audience(task), 'task', { id, action: 'created' });
    res.status(201).json(task);
  }),
);

tasksRouter.get(
  '/:id',
  requireRole(),
  handler((req, res) => {
    const user = currentUser(req);
    const task = getTask(String(req.params.id));
    assertCanSee(user, task);
    const updates = all(
      `SELECT u.*, us.display_name AS user_name FROM task_updates u JOIN users us ON us.id = u.user_id
        WHERE u.task_id = ? ORDER BY u.created_at, u.rowid`,
      task.id,
    );
    const writes = user.role !== 'auditor';
    // Editing and deleting are manager actions (see the PATCH and DELETE routes).
    const owner = isManager(user) || (writes && task.created_by === user.id);
    res.json({
      ...task,
      updates,
      permissions: {
        edit: isManager(user),
        update_progress: writes && (task.assigned_to === user.id || owner),
        complete: owner,
        comment: writes,
      },
    });
  }),
);

const EditSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(4000).optional(),
  priority: z.enum(PRIORITIES).optional(),
  deadline: deadlineField,
  assigned_to: z.string().min(1).max(64).optional(),
});

tasksRouter.patch(
  '/:id',
  requireRole(...MANAGER_ROLES),
  handler((req, res) => {
    const user = currentUser(req);
    const before = getTask(String(req.params.id));
    const body = parse(EditSchema, req.body);
    const newAssignee = body.assigned_to && body.assigned_to !== before.assigned_to ? activeUser(body.assigned_to) : null;
    tx(() => {
      run(
        `UPDATE tasks SET title = ?, description = ?, priority = ?, deadline = ?, assigned_to = ?, updated_at = ? WHERE id = ?`,
        body.title ?? before.title,
        body.description ?? before.description,
        body.priority ?? before.priority,
        body.deadline === undefined ? before.deadline : body.deadline,
        newAssignee?.id ?? before.assigned_to,
        new Date().toISOString(),
        before.id,
      );
      if (newAssignee) addUpdate(before.id, user.id, 'reassigned', { note: `Reassigned to ${newAssignee.display_name}` });
      if (body.title || body.description !== undefined || body.priority || body.deadline !== undefined) {
        addUpdate(before.id, user.id, 'edited');
      }
      recordAuditEvent(user, 'task_edited', 'tasks', before.id, { reassigned_to: newAssignee?.id ?? null });
    });
    const after = getTask(before.id);
    if (newAssignee && newAssignee.id !== user.id) {
      notify(newAssignee.id, {
        kind: 'task_assigned',
        title: `Task assigned to you: ${after.title}`,
        body: `${user.display_name} gave you this task.`,
        link: `/tasks?open=${after.id}`,
      });
    }
    if (newAssignee && before.assigned_to !== user.id) {
      notify(before.assigned_to, { kind: 'task_updated', title: `Task moved to someone else: ${after.title}`, link: '/tasks' });
    }
    publish(audience(after, [before.assigned_to]), 'task', { id: after.id, action: 'updated' });
    res.json(after);
  }),
);

const StatusSchema = z.object({
  status: z.enum(STATUSES),
  progress: z.number().int().min(0).max(100).optional(),
  note: z.string().trim().max(1000).optional(),
});

tasksRouter.post(
  '/:id/status',
  requireRole(),
  handler((req, res) => {
    const user = currentUser(req);
    const task = getTask(String(req.params.id));
    assertCanSee(user, task);
    if (user.role === 'auditor') throw new HttpError(403, 'Auditors have read-only access.');
    const body = parse(StatusSchema, req.body);
    const isOwner = isManager(user) || task.created_by === user.id;
    const isAssignee = task.assigned_to === user.id;
    if (!isOwner && !isAssignee) throw new HttpError(403, 'Only the assignee or the person who set this task can update it.');
    if (!isOwner && body.status === 'completed') {
      throw new HttpError(403, 'Send the task for review. The person who set it marks it completed.');
    }
    if (!isOwner && task.status === 'completed') throw new HttpError(409, 'This task is already completed.');
    if (task.status === 'completed' && body.status !== 'completed' && !body.note) {
      throw new HttpError(400, 'Add a short note saying why the task is reopened.', { fieldErrors: { note: ['Say why.'] } });
    }
    const progress = body.status === 'completed' ? 100 : body.status === 'pending' ? (body.progress ?? 0) : (body.progress ?? task.progress);
    if (body.status === task.status && progress === task.progress && !body.note) return res.json(getTask(task.id));
    const now = new Date().toISOString();
    tx(() => {
      run(
        'UPDATE tasks SET status = ?, progress = ?, updated_at = ?, completed_at = ? WHERE id = ?',
        body.status, progress, now, body.status === 'completed' ? now : null, task.id,
      );
      addUpdate(task.id, user.id, 'status', { from_status: task.status, to_status: body.status, progress, note: body.note ?? null });
      recordAuditEvent(user, 'task_status_changed', 'tasks', task.id, { from: task.status, to: body.status, progress });
    });
    const label = STATUS_LABEL[body.status];
    const changed = body.status !== task.status ? `moved it to ${label}` : `updated progress to ${progress}%`;
    for (const target of new Set([task.created_by, task.assigned_to])) {
      if (target === user.id) continue;
      notify(target, {
        kind: 'task_updated',
        title: `${task.title}: ${label}`,
        body: `${user.display_name} ${changed}.${body.note ? ` “${body.note.slice(0, 140)}”` : ''}`,
        link: `/tasks?open=${task.id}`,
      });
    }
    publish(audience(task), 'task', { id: task.id, action: 'status' });
    res.json(getTask(task.id));
  }),
);

tasksRouter.post(
  '/:id/comments',
  requireRole(),
  handler((req, res) => {
    const user = currentUser(req);
    const task = getTask(String(req.params.id));
    assertCanSee(user, task);
    if (user.role === 'auditor') throw new HttpError(403, 'Auditors have read-only access.');
    const { note } = parse(z.object({ note: z.string().trim().min(1, 'Write a comment first.').max(1000) }), req.body);
    addUpdate(task.id, user.id, 'comment', { note });
    for (const target of new Set([task.created_by, task.assigned_to])) {
      if (target === user.id) continue;
      notify(target, {
        kind: 'task_comment',
        title: `Comment on “${task.title}”`,
        body: `${user.display_name}: ${note.slice(0, 160)}`,
        link: `/tasks?open=${task.id}`,
      });
    }
    publish(audience(task), 'task', { id: task.id, action: 'comment' });
    res.status(201).json({ ok: true });
  }),
);

tasksRouter.delete(
  '/:id',
  requireRole(...MANAGER_ROLES),
  handler((req, res) => {
    const user = currentUser(req);
    const task = getTask(String(req.params.id));
    run('DELETE FROM tasks WHERE id = ?', task.id);
    recordAuditEvent(user, 'task_deleted', 'tasks', task.id, { title: task.title });
    if (task.assigned_to !== user.id) {
      notify(task.assigned_to, { kind: 'task_updated', title: `Task removed: ${task.title}`, body: `${user.display_name} deleted it.`, link: '/tasks' });
    }
    publish(audience(task), 'task', { id: task.id, action: 'deleted' });
    res.json({ ok: true });
  }),
);

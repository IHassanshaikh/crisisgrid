/**
 * GET /api/workspace/summary — the numbers and lists on each user's dashboard,
 * all computed from the database for the signed-in user.
 * GET /api/events — the real-time stream (Server-Sent Events).
 */
import { Router } from 'express';
import { all, one, run } from '../db';
import { currentUser, MANAGER_ROLES, OVERSIGHT_ROLES, requireRole } from '../lib/auth';
import { handler } from '../lib/http';
import { addClient, onlineUserIds } from '../lib/realtime';

export const workspaceRouter = Router();

const count = (sql: string, ...p: string[]) => Number(one<{ n: number }>(sql, ...p)?.n ?? 0);

workspaceRouter.get(
  '/summary',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    const now = new Date().toISOString();
    const soon = new Date(Date.now() + 48 * 3600_000).toISOString();
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
    const seesAll = OVERSIGHT_ROLES.includes(me.role);

    const tasks = {
      assigned_open: count("SELECT COUNT(*) AS n FROM tasks WHERE assigned_to = ? AND status <> 'completed'", me.id),
      in_progress: count("SELECT COUNT(*) AS n FROM tasks WHERE assigned_to = ? AND status = 'in_progress'", me.id),
      overdue: count("SELECT COUNT(*) AS n FROM tasks WHERE assigned_to = ? AND status <> 'completed' AND deadline < ?", me.id, now),
      due_soon: count(
        "SELECT COUNT(*) AS n FROM tasks WHERE assigned_to = ? AND status <> 'completed' AND deadline >= ? AND deadline <= ?",
        me.id, now, soon,
      ),
      completed_week: count("SELECT COUNT(*) AS n FROM tasks WHERE assigned_to = ? AND status = 'completed' AND completed_at >= ?", me.id, weekAgo),
      // Tasks this person set that are waiting for them to check.
      awaiting_my_review: count("SELECT COUNT(*) AS n FROM tasks WHERE created_by = ? AND status = 'under_review'", me.id),
      team_open: seesAll ? count("SELECT COUNT(*) AS n FROM tasks WHERE status <> 'completed'") : null,
      team_overdue: seesAll ? count("SELECT COUNT(*) AS n FROM tasks WHERE status <> 'completed' AND deadline < ?", now) : null,
    };
    const todos = {
      open: count('SELECT COUNT(*) AS n FROM todos WHERE user_id = ? AND done = 0', me.id),
      done: count('SELECT COUNT(*) AS n FROM todos WHERE user_id = ? AND done = 1', me.id),
      overdue: count('SELECT COUNT(*) AS n FROM todos WHERE user_id = ? AND done = 0 AND due_at < ?', me.id, now),
    };
    const my_tasks = all(
      `SELECT t.id, t.title, t.priority, t.status, t.progress, t.deadline, c.display_name AS creator_name
         FROM tasks t JOIN users c ON c.id = t.created_by
        WHERE t.assigned_to = ? AND t.status <> 'completed'
        ORDER BY t.deadline IS NULL, t.deadline,
                 CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END
        LIMIT 6`,
      me.id,
    );
    const my_todos = all(
      `SELECT id, title, priority, due_at, done FROM todos WHERE user_id = ? AND done = 0
        ORDER BY due_at IS NULL, due_at, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END LIMIT 5`,
      me.id,
    ).map((t) => ({ ...t, done: false }));
    // Recent activity on tasks this person can see.
    const activity = all(
      `SELECT u.id, u.kind, u.from_status, u.to_status, u.progress, u.note, u.created_at,
              us.display_name AS user_name, t.id AS task_id, t.title AS task_title
         FROM task_updates u JOIN tasks t ON t.id = u.task_id JOIN users us ON us.id = u.user_id
        ${seesAll ? '' : 'WHERE t.assigned_to = ? OR t.created_by = ?'}
        ORDER BY u.created_at DESC, u.rowid DESC LIMIT 12`,
      ...(seesAll ? [] : [me.id, me.id]),
    );
    res.json({
      tasks,
      todos,
      my_tasks,
      my_todos,
      activity,
      unread_messages: count('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND read_at IS NULL', me.id),
      unread_notifications: count('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', me.id),
      team_size: count('SELECT COUNT(*) AS n FROM users WHERE is_active = 1'),
      can_manage_tasks: MANAGER_ROLES.includes(me.role),
    });
  }),
);

/**
 * POST /api/workspace/heartbeat — used instead of the event stream where it cannot work
 * (serverless hosting). Marks the caller as seen and returns who was seen in the last 40 s,
 * plus the unread counts for the nav badges.
 */
workspaceRouter.post(
  '/heartbeat',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    const now = new Date();
    run('UPDATE users SET last_seen_at = ? WHERE id = ?', now.toISOString(), me.id);
    const since = new Date(now.getTime() - 40_000).toISOString();
    const recent = all<{ id: string }>('SELECT id FROM users WHERE is_active = 1 AND last_seen_at >= ?', since).map((r) => r.id);
    res.json({
      online: Array.from(new Set([...recent, ...onlineUserIds()])),
      unread_messages: count('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND read_at IS NULL', me.id),
      unread_notifications: count('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', me.id),
    });
  }),
);

export const eventsRouter = Router();

eventsRouter.get('/', requireRole(), (req, res) => {
  const me = currentUser(req);
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  const remove = addClient(me.id, res);
  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed */
    }
  }, 25_000);
  req.on('close', () => {
    clearInterval(ping);
    remove();
  });
});

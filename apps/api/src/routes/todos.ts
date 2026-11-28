/** Personal to-do list. Every query is scoped to the signed-in user: nobody else can read or change it. */
import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, run } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { handler, HttpError, parse } from '../lib/http';
import { publish } from '../lib/realtime';

export const todosRouter = Router();
todosRouter.use(requireRole());

const due = z
  .string()
  .trim()
  .refine((s) => !s || !Number.isNaN(Date.parse(s)), 'Enter a valid date.')
  .transform((s) => (s ? new Date(s).toISOString() : null))
  .nullable()
  .optional();

const shape = (r: Record<string, unknown>) => ({ ...r, done: r.done === 1 });

function own(userId: string, id: string) {
  const row = one('SELECT * FROM todos WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new HttpError(404, 'To-do not found.');
  return row;
}

todosRouter.get(
  '/',
  handler((req, res) => {
    const me = currentUser(req);
    const rows = all(
      `SELECT * FROM todos WHERE user_id = ?
        ORDER BY done, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                 due_at IS NULL, due_at, created_at DESC`,
      me.id,
    );
    res.json(rows.map(shape));
  }),
);

const Create = z.object({
  title: z.string().trim().min(1, 'Write what you need to do.').max(200),
  notes: z.string().trim().max(2000).default(''),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  due_at: due,
});

todosRouter.post(
  '/',
  handler((req, res) => {
    const me = currentUser(req);
    const body = parse(Create, req.body);
    const id = randomUUID();
    const now = new Date().toISOString();
    run(
      'INSERT INTO todos (id, user_id, title, notes, priority, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, me.id, body.title, body.notes, body.priority, body.due_at ?? null, now, now,
    );
    publish([me.id], 'todo', { id });
    res.status(201).json(shape(own(me.id, id)));
  }),
);

const Edit = z.object({
  title: z.string().trim().min(1, 'Write what you need to do.').max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  due_at: due,
  done: z.boolean().optional(),
});

todosRouter.patch(
  '/:id',
  handler((req, res) => {
    const me = currentUser(req);
    const before = own(me.id, String(req.params.id)) as Record<string, unknown>;
    const body = parse(Edit, req.body);
    const now = new Date().toISOString();
    const done = body.done === undefined ? before.done === 1 : body.done;
    run(
      `UPDATE todos SET title = ?, notes = ?, priority = ?, due_at = ?, done = ?, completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      body.title ?? String(before.title),
      body.notes ?? String(before.notes),
      body.priority ?? String(before.priority),
      body.due_at === undefined ? (before.due_at as string | null) : body.due_at,
      done ? 1 : 0,
      done ? ((before.completed_at as string | null) ?? now) : null,
      now,
      before.id as string,
      me.id,
    );
    publish([me.id], 'todo', { id: before.id });
    res.json(shape(own(me.id, before.id as string)));
  }),
);

todosRouter.delete(
  '/:id',
  handler((req, res) => {
    const me = currentUser(req);
    const row = own(me.id, String(req.params.id));
    run('DELETE FROM todos WHERE id = ? AND user_id = ?', row.id as string, me.id);
    publish([me.id], 'todo', { id: row.id });
    res.json({ ok: true });
  }),
);

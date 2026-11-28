import { Router } from 'express';
import { all, one, run } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { handler, HttpError } from '../lib/http';
import { publish } from '../lib/realtime';

export const notificationsRouter = Router();
notificationsRouter.use(requireRole());

const unread = (userId: string) =>
  Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)?.n ?? 0);

notificationsRouter.get(
  '/',
  handler((req, res) => {
    const me = currentUser(req);
    const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 40', me.id);
    res.json({ items, unread: unread(me.id) });
  }),
);

notificationsRouter.post(
  '/read-all',
  handler((req, res) => {
    const me = currentUser(req);
    run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', new Date().toISOString(), me.id);
    publish([me.id], 'notifications_read', { unread: 0 });
    res.json({ unread: 0 });
  }),
);

notificationsRouter.post(
  '/:id/read',
  handler((req, res) => {
    const me = currentUser(req);
    const r = run(
      'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?',
      new Date().toISOString(), String(req.params.id), me.id,
    );
    if (Number(r.changes) === 0) throw new HttpError(404, 'Notification not found.');
    const n = unread(me.id);
    publish([me.id], 'notifications_read', { unread: n });
    res.json({ unread: n });
  }),
);

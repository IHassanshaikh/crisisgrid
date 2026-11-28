/**
 * Direct messages between signed-in users.
 *
 * GET  /api/messages/conversations        every other active user, with the last message and unread count
 * GET  /api/messages/unread               total unread for the nav badge
 * GET  /api/messages/with/:userId         the conversation (latest 100, or older with ?before=)
 * POST /api/messages/with/:userId         send
 * POST /api/messages/with/:userId/read    mark their messages to you as read
 */
import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, run } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { handler, HttpError, parse } from '../lib/http';
import { isOnline, publish } from '../lib/realtime';

export const messagesRouter = Router();
messagesRouter.use(requireRole());

function partner(meId: string, id: string, mustBeActive: boolean) {
  if (id === meId) throw new HttpError(400, 'You cannot message yourself.');
  const u = one<{ id: string; display_name: string; is_active: number }>('SELECT id, display_name, is_active FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'User not found.');
  if (mustBeActive && u.is_active !== 1) throw new HttpError(409, 'This account is deactivated.');
  return u;
}

function unreadTotal(userId: string): number {
  return Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND read_at IS NULL', userId)?.n ?? 0);
}

messagesRouter.get(
  '/conversations',
  handler((req, res) => {
    const me = currentUser(req);
    const rows = all<Record<string, unknown> & { id: string; last_at: string | null }>(
      `SELECT u.id, u.username, u.display_name, u.role, u.team, u.last_seen_at,
              (SELECT m.body FROM messages m
                WHERE (m.sender_id = u.id AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = u.id)
                ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_body,
              (SELECT m.sender_id FROM messages m
                WHERE (m.sender_id = u.id AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = u.id)
                ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_sender_id,
              (SELECT MAX(m.created_at) FROM messages m
                WHERE (m.sender_id = u.id AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = u.id)) AS last_at,
              (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.recipient_id = ? AND m.read_at IS NULL) AS unread
         FROM users u
        WHERE u.id <> ? AND u.is_active = 1
        ORDER BY last_at IS NULL, last_at DESC, lower(u.display_name)`,
      me.id, me.id, me.id, me.id, me.id, me.id, me.id, me.id,
    );
    res.json(rows.map((r) => ({ ...r, online: isOnline(r.id) })));
  }),
);

messagesRouter.get(
  '/unread',
  handler((req, res) => {
    res.json({ unread: unreadTotal(currentUser(req).id) });
  }),
);

messagesRouter.get(
  '/with/:userId',
  handler((req, res) => {
    const me = currentUser(req);
    const other = partner(me.id, String(req.params.userId), false);
    const { before } = parse(z.object({ before: z.string().max(40).optional() }), req.query);
    const rows = all(
      `SELECT id, sender_id, recipient_id, body, created_at, read_at FROM (
         SELECT m.*, m.rowid AS seq FROM messages m
          WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
            ${before ? 'AND created_at < ?' : ''}
          ORDER BY created_at DESC, seq DESC LIMIT 100)
       ORDER BY created_at, seq`,
      ...[me.id, other.id, other.id, me.id, ...(before ? [before] : [])],
    );
    res.json({ messages: rows, has_more: rows.length === 100 });
  }),
);

messagesRouter.post(
  '/with/:userId',
  handler((req, res) => {
    const me = currentUser(req);
    const other = partner(me.id, String(req.params.userId), true);
    const { body } = parse(z.object({ body: z.string().trim().min(1, 'Write a message first.').max(4000) }), req.body);
    const msg = { id: randomUUID(), sender_id: me.id, recipient_id: other.id, body, created_at: new Date().toISOString(), read_at: null };
    run(
      'INSERT INTO messages (id, sender_id, recipient_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
      msg.id, msg.sender_id, msg.recipient_id, msg.body, msg.created_at,
    );
    // The recipient's tabs show it at once; the sender's other tabs stay in step.
    publish([other.id], 'message', { message: msg, sender_name: me.display_name, unread_total: unreadTotal(other.id) });
    publish([me.id], 'message', { message: msg });
    res.status(201).json(msg);
  }),
);

messagesRouter.post(
  '/with/:userId/read',
  handler((req, res) => {
    const me = currentUser(req);
    const other = partner(me.id, String(req.params.userId), false);
    const now = new Date().toISOString();
    const r = run('UPDATE messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL', now, other.id, me.id);
    if (Number(r.changes) > 0) {
      publish([other.id], 'messages_read', { by: me.id, at: now });
      publish([me.id], 'messages_read', { with: other.id, unread_total: unreadTotal(me.id) });
    }
    res.json({ marked: Number(r.changes), unread: unreadTotal(me.id) });
  }),
);

/**
 * Real-time updates over Server-Sent Events.
 *
 * Each signed-in browser tab keeps one stream open (GET /api/events). When data
 * changes, routes call publish() with the users who should hear about it; their
 * tabs refetch or update in place. Presence ("online") is derived from open
 * streams, so it is real, not guessed.
 */
import type { Response } from 'express';
import { all, run } from '../db';

interface Client {
  userId: string;
  res: Response;
}

const clients = new Set<Client>();

function write(res: Response, type: string, data: unknown) {
  try {
    res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* the socket is closing; its close handler removes it */
  }
}

export function isOnline(userId: string): boolean {
  for (const c of clients) if (c.userId === userId) return true;
  return false;
}

export function onlineUserIds(): string[] {
  return Array.from(new Set(Array.from(clients, (c) => c.userId)));
}

/** Send an event to the given users (every open tab), or to everyone. */
export function publish(to: string[] | 'all', type: string, data: unknown = {}): void {
  const targets = to === 'all' ? null : new Set(to);
  for (const c of clients) {
    if (!targets || targets.has(c.userId)) write(c.res, type, data);
  }
}

function broadcastPresence(userId: string, online: boolean, lastSeen: string | null) {
  publish('all', 'presence', { user_id: userId, online, last_seen_at: lastSeen });
}

/** Register an open stream. Returns the function to call when it closes. */
export function addClient(userId: string, res: Response): () => void {
  const wasOnline = isOnline(userId);
  const client = { userId, res };
  clients.add(client);
  write(res, 'ready', { online: onlineUserIds() });
  if (!wasOnline) broadcastPresence(userId, true, null);
  return () => {
    clients.delete(client);
    if (!isOnline(userId)) {
      const now = new Date().toISOString();
      try {
        run('UPDATE users SET last_seen_at = ? WHERE id = ?', now, userId);
      } catch {
        /* database closed during shutdown */
      }
      broadcastPresence(userId, false, now);
    }
  };
}

/** Close every stream a user has open (e.g. their account was deactivated). */
export function disconnectUser(userId: string): void {
  for (const c of Array.from(clients)) {
    if (c.userId !== userId) continue;
    write(c.res, 'signed_out', {});
    c.res.end();
  }
}

/** Ids of active users with one of the given roles. */
export function userIdsWithRoles(roles: string[]): string[] {
  if (!roles.length) return [];
  return all<{ id: string }>(
    `SELECT id FROM users WHERE is_active = 1 AND role IN (${roles.map(() => '?').join(',')})`,
    ...roles,
  ).map((r) => r.id);
}

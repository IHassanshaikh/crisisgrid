import { createHash, randomBytes } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { one, run, syncNow } from '../db';
import { HttpError } from './http';

export type Role = 'coordinator' | 'field_responder' | 'founder' | 'auditor' | 'member';
export const ROLES: Role[] = ['coordinator', 'field_responder', 'founder', 'auditor', 'member'];

/** Roles that can create and assign team tasks. */
export const MANAGER_ROLES: Role[] = ['coordinator', 'founder'];
/** Roles that can see every team task (managers plus the read-only auditor). */
export const OVERSIGHT_ROLES: Role[] = ['coordinator', 'founder', 'auditor'];

export interface SessionUser {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  team: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function createSession(userId: string): { token: string; expires_at: string } {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + config.sessionHours * 3600_000).toISOString();
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), userId, expires);
  run("DELETE FROM sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')");
  return { token, expires_at: expires };
}

export function destroySession(token: string): void {
  run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
}

function bearer(req: Request): string | null {
  const header = req.header('authorization') ?? '';
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(header);
  return match ? match[1] : null;
}

/** Attaches req.user when a valid session token is present. Never trusts client-supplied roles. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const token = bearer(req);
  if (token) {
    const find = () =>
      one<SessionUser & { expires_at: string }>(
        `SELECT u.id, u.username, u.display_name, u.role, u.team, s.expires_at
           FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND u.is_active = 1`,
        sha256(token),
      );
    // Unknown token: it may have been created on another server instance since the last sync.
    const user = find() ?? (syncNow() ? find() : undefined);
    if (user && new Date(user.expires_at).getTime() > Date.now()) {
      req.user = { id: user.id, username: user.username, display_name: user.display_name, role: user.role, team: user.team };
    }
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in.'));
    if (roles.length && !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Your role cannot do this.'));
    }
    next();
  };
}

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  return req.user;
}

/** Sign the user out of every session except the one making this request (after a password change). */
export function destroyOtherSessions(userId: string, req: Request): void {
  run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, sha256(bearer(req) ?? ''));
}

/** Sign the user out everywhere (used when an account is deactivated). */
export function destroyUserSessions(userId: string): void {
  run('DELETE FROM sessions WHERE user_id = ?', userId);
}

/** Simple in-memory limiter for login and sign-up attempts. */
const attempts = new Map<string, { count: number; resetAt: number }>();
export function checkLoginRate(key: string, max = 10, message = 'Too many sign-in attempts. Try again in 15 minutes.'): void {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return;
  }
  entry.count += 1;
  if (entry.count > max) throw new HttpError(429, message);
}
export function resetLoginRate(key: string): void {
  attempts.delete(key);
}

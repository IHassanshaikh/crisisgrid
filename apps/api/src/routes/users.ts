/**
 * User directory and account management.
 *
 * GET    /api/users                 everyone signed in: active users (founder: ?include_inactive=1)
 * GET    /api/users/:id             everyone signed in
 * PATCH  /api/users/me              edit your own profile
 * POST   /api/users/me/password     change your own password
 * PATCH  /api/users/:id/role        founder only, never your own role
 * PATCH  /api/users/:id/active      founder only, never your own account
 */
import { Router } from 'express';
import { z } from 'zod';
import { one, run } from '../db';
import { checkLoginRate, currentUser, destroyOtherSessions, destroyUserSessions, requireRole, ROLES } from '../lib/auth';
import { handler, HttpError, parse } from '../lib/http';
import { notify } from '../lib/notify';
import { hashPassword, verifyPassword } from '../lib/passwords';
import { disconnectUser, publish } from '../lib/realtime';
import { getUser, listUsers, passwordProblem } from '../lib/users';
import { recordAuditEvent } from '../middleware/audit';

export const usersRouter = Router();

const ROLE_NAME: Record<string, string> = {
  coordinator: 'Coordinator',
  field_responder: 'Field responder',
  founder: 'Founder',
  auditor: 'Auditor',
  member: 'Team member',
};

usersRouter.get(
  '/',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    const includeInactive = me.role === 'founder' && req.query.include_inactive === '1';
    res.json(listUsers(includeInactive));
  }),
);

const ProfileSchema = z.object({
  display_name: z.string().trim().min(2, 'Enter your full name.').max(80).optional(),
  team: z.string().trim().max(80).optional(),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120).optional(),
  bio: z.string().trim().max(400).optional(),
});

usersRouter.patch(
  '/me',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    const body = parse(ProfileSchema, req.body);
    if (body.email && one('SELECT 1 FROM users WHERE lower(email) = lower(?) AND id <> ?', body.email, me.id)) {
      throw new HttpError(409, 'Another account uses that email.', { fieldErrors: { email: ['Another account uses that email.'] } });
    }
    const current = getUser(me.id)!;
    run(
      `UPDATE users SET display_name = ?, team = ?, email = ?, bio = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`,
      body.display_name ?? current.display_name,
      body.team === undefined ? current.team : body.team || null,
      body.email === undefined ? current.email : body.email || null,
      body.bio === undefined ? current.bio : body.bio || null,
      me.id,
    );
    recordAuditEvent(me, 'profile_updated', 'users', me.id);
    publish('all', 'user', { id: me.id });
    res.json(getUser(me.id));
  }),
);

usersRouter.post(
  '/me/password',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    const body = parse(z.object({ current_password: z.string().min(1).max(200), new_password: z.string().max(200) }), req.body);
    // A stolen session must not be able to guess the current password without limit.
    checkLoginRate(`password|${me.id}`, 10, 'Too many attempts. Try again in 15 minutes.');
    const row = one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', me.id)!;
    if (!verifyPassword(body.current_password, row.password_hash)) {
      throw new HttpError(400, 'Your current password is not right.', { fieldErrors: { current_password: ['Not right.'] } });
    }
    const issue = passwordProblem(body.new_password);
    if (issue) throw new HttpError(400, issue, { fieldErrors: { new_password: [issue] } });
    run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(body.new_password), me.id);
    destroyOtherSessions(me.id, req);
    recordAuditEvent(me, 'password_changed', 'users', me.id);
    res.json({ ok: true });
  }),
);

usersRouter.get(
  '/:id',
  requireRole(),
  handler((req, res) => {
    const u = getUser(String(req.params.id));
    if (!u) throw new HttpError(404, 'User not found.');
    res.json(u);
  }),
);

usersRouter.patch(
  '/:id/role',
  requireRole('founder'),
  handler((req, res) => {
    const me = currentUser(req);
    const id = String(req.params.id);
    const { role } = parse(z.object({ role: z.enum(ROLES as [string, ...string[]]) }), req.body);
    if (id === me.id) throw new HttpError(400, 'You cannot change your own role.');
    const target = getUser(id);
    if (!target) throw new HttpError(404, 'User not found.');
    if (target.role === role) return res.json(target);
    run(`UPDATE users SET role = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`, role, id);
    recordAuditEvent(me, 'role_changed', 'users', id, { from: target.role, to: role });
    notify(id, {
      kind: 'account',
      title: `Your role is now ${ROLE_NAME[role]}`,
      body: `${me.display_name} changed your role. Sign out and in again if a page looks out of date.`,
      link: '/dashboard',
    });
    publish([id], 'role_changed', { role });
    publish('all', 'user', { id });
    res.json(getUser(id));
  }),
);

usersRouter.patch(
  '/:id/active',
  requireRole('founder'),
  handler((req, res) => {
    const me = currentUser(req);
    const id = String(req.params.id);
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    if (id === me.id) throw new HttpError(400, 'You cannot deactivate your own account.');
    if (!getUser(id)) throw new HttpError(404, 'User not found.');
    run(`UPDATE users SET is_active = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`, active ? 1 : 0, id);
    if (!active) {
      destroyUserSessions(id);
      disconnectUser(id);
    }
    recordAuditEvent(me, active ? 'account_reactivated' : 'account_deactivated', 'users', id);
    publish('all', 'user', { id });
    res.json(getUser(id));
  }),
);

import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { config } from '../config';
import { DEMO_USERS, one, run } from '../db';
import { checkLoginRate, createSession, currentUser, destroySession, MANAGER_ROLES, requireRole, resetLoginRate } from '../lib/auth';
import { handler, HttpError, parse } from '../lib/http';
import { notify } from '../lib/notify';
import { hashPassword, verifyPassword } from '../lib/passwords';
import { publish, userIdsWithRoles } from '../lib/realtime';
import { getUser, passwordProblem } from '../lib/users';
import { recordAuditEvent } from '../middleware/audit';

export const authRouter = Router();

const LoginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(200),
});

authRouter.post(
  '/login',
  handler((req, res) => {
    const { username, password } = parse(LoginSchema, req.body);
    const key = `${req.ip}|${username.toLowerCase()}`;
    checkLoginRate(key);
    // Accept a username or an email address.
    const user = one<{ id: string; username: string; display_name: string; role: string; team: string | null; password_hash: string; is_active: number }>(
      'SELECT * FROM users WHERE lower(username) = lower(?) OR (email IS NOT NULL AND lower(email) = lower(?))',
      username,
      username,
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'Wrong username or password.');
    }
    if (user.is_active !== 1) throw new HttpError(403, 'This account has been deactivated. Contact the founder.');
    resetLoginRate(key);
    const session = createSession(user.id);
    recordAuditEvent({ id: user.id, role: user.role }, 'signed_in', 'users', user.id);
    res.json({
      token: session.token,
      expires_at: session.expires_at,
      user: { id: user.id, username: user.username, display_name: user.display_name, role: user.role, team: user.team },
    });
  }),
);

const RegisterSchema = z.object({
  display_name: z.string().trim().min(2, 'Enter your full name.').max(80),
  username: z
    .string()
    .trim()
    .min(3, 'Use at least 3 characters.')
    .max(32)
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  password: z.string().max(200),
  team: z.string().trim().max(80).optional().default(''),
});

/**
 * POST /api/auth/register — anyone can create an account. New accounts get the
 * "member" role: workspace features only, no incident or mission data, until the
 * founder gives them another role.
 */
authRouter.post(
  '/register',
  handler((req, res) => {
    checkLoginRate(`register|${req.ip}`, 10, 'Too many sign-ups from this device. Try again in 15 minutes.');
    const body = parse(RegisterSchema, req.body);
    const pwIssue = passwordProblem(body.password);
    if (pwIssue) throw new HttpError(400, 'Please check the form and try again.', { fieldErrors: { password: [pwIssue] } });
    if (one('SELECT 1 FROM users WHERE lower(username) = lower(?)', body.username)) {
      throw new HttpError(409, 'That username is taken.', { fieldErrors: { username: ['That username is taken.'] } });
    }
    if (one('SELECT 1 FROM users WHERE lower(email) = lower(?)', body.email)) {
      throw new HttpError(409, 'An account with that email already exists.', {
        fieldErrors: { email: ['An account with that email already exists. Sign in instead.'] },
      });
    }
    const id = randomUUID();
    run(
      `INSERT INTO users (id, username, display_name, role, team, email, password_hash)
       VALUES (?, ?, ?, 'member', ?, ?, ?)`,
      id, body.username, body.display_name, body.team || null, body.email, hashPassword(body.password),
    );
    recordAuditEvent({ id, role: 'member' }, 'signed_up', 'users', id);
    for (const managerId of userIdsWithRoles(['founder'])) {
      notify(managerId, {
        kind: 'team',
        title: `${body.display_name} joined CrisisGrid`,
        body: 'New accounts start as Team member. Open People to change their role.',
        link: '/people',
      });
    }
    publish('all', 'user', { id });
    const session = createSession(id);
    res.status(201).json({
      token: session.token,
      expires_at: session.expires_at,
      user: { id, username: body.username, display_name: body.display_name, role: 'member', team: body.team || null },
    });
  }),
);

authRouter.post(
  '/logout',
  requireRole(),
  handler((req, res) => {
    const token = (req.header('authorization') ?? '').replace(/^Bearer\s+/, '');
    destroySession(token);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  requireRole(),
  handler((req, res) => {
    const me = currentUser(req);
    res.json({ user: me, profile: getUser(me.id), can_manage_tasks: MANAGER_ROLES.includes(me.role) });
  }),
);

/** Demo accounts for the sign-in screen. The password is shown only while it is the public default. */
authRouter.get('/demo-accounts', (_req, res) => {
  res.json({
    accounts: DEMO_USERS.map((u) => ({ username: u.username, display_name: u.display_name, role: u.role })),
    default_password: config.demoPasswordIsDefault ? config.demoPassword : null,
  });
});

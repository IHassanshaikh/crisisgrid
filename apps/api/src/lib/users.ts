import { all, one } from '../db';
import { isOnline } from './realtime';

export interface PublicUser {
  id: string;
  username: string;
  display_name: string;
  role: string;
  team: string | null;
  email: string | null;
  bio: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  online: boolean;
}

const COLUMNS = 'id, username, display_name, role, team, email, bio, is_active, last_seen_at, created_at';

type Raw = Omit<PublicUser, 'is_active' | 'online'> & { is_active: number };

/** Directory view of a user: never includes the password hash. */
function shape(r: Raw): PublicUser {
  return { ...r, is_active: r.is_active === 1, online: isOnline(r.id) };
}

export function getUser(id: string): PublicUser | null {
  const r = one<Raw>(`SELECT ${COLUMNS} FROM users WHERE id = ?`, id);
  return r ? shape(r) : null;
}

export function listUsers(includeInactive: boolean): PublicUser[] {
  return all<Raw>(
    `SELECT ${COLUMNS} FROM users ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY lower(display_name)`,
  ).map(shape);
}

/** Basic password rule shared by sign-up and password change. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Use at least one letter and one number.';
  return null;
}

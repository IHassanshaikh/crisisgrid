import { randomUUID } from 'crypto';
import { run } from '../db';
import { publish } from './realtime';

export type NotificationKind = 'task_assigned' | 'task_updated' | 'task_comment' | 'account' | 'team';

/** Store a notification for one user and push it to their open tabs. */
export function notify(
  userId: string,
  n: { kind: NotificationKind; title: string; body?: string; link?: string | null },
): void {
  const row = {
    id: randomUUID(),
    user_id: userId,
    kind: n.kind,
    title: n.title.slice(0, 200),
    body: (n.body ?? '').slice(0, 500),
    link: n.link ?? null,
    created_at: new Date().toISOString(),
    read_at: null,
  };
  run(
    'INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    row.id, row.user_id, row.kind, row.title, row.body, row.link, row.created_at,
  );
  publish([userId], 'notification', row);
}

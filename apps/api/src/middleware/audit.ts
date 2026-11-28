import { run } from '../db';
import type { SessionUser } from '../lib/auth';

/** Append-only audit log (UPDATE/DELETE are blocked by database triggers). */
export function recordAuditEvent(
  actor: Pick<SessionUser, 'id' | 'role'> | { id: string; role: string },
  action: string,
  entityType: string,
  entityId: string,
  payload: Record<string, unknown> = {},
): void {
  run(
    `INSERT INTO audit_events (actor_role, actor_id, action, entity_type, entity_id, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    actor.role,
    actor.id,
    action,
    entityType,
    entityId,
    JSON.stringify(payload),
  );
}

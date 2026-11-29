import { all, one, type Row } from '../db';
import { HttpError } from './http';

/** Mission states that still tie up a resource (while the incident is active). */
export const UNFINISHED = "('pending','accepted','en_route','arrived','flagged')";

/** A closed incident frees its resources, so it may only reopen if none of them has been taken since. */
export function assertCanReopen(incidentId: string): void {
  const taken = all<{ name: string }>(
    `SELECT DISTINCT r.name FROM missions mine
       JOIN missions other ON other.resource_id = mine.resource_id AND other.incident_id <> mine.incident_id
       JOIN incidents oi ON oi.id = other.incident_id AND oi.status = 'active'
       JOIN resources r ON r.id = mine.resource_id
      WHERE mine.incident_id = ? AND mine.status IN ${UNFINISHED} AND other.status IN ${UNFINISHED}`,
    incidentId,
  );
  if (taken.length) {
    throw new HttpError(409, `Cannot reopen: now working on another incident: ${taken.map((t) => t.name).join(', ')}.`);
  }
}

export function getIncidentOr404(id: string): Row {
  const incident = one('SELECT * FROM incidents WHERE id = ?', id);
  if (!incident) throw new HttpError(404, 'Incident not found.');
  return incident;
}

export function requireActive(incident: Row): void {
  if (incident.status !== 'active') throw new HttpError(409, 'This incident is closed. Reopen it first.');
}

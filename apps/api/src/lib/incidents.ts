import { one, type Row } from '../db';
import { HttpError } from './http';

export function getIncidentOr404(id: string): Row {
  const incident = one('SELECT * FROM incidents WHERE id = ?', id);
  if (!incident) throw new HttpError(404, 'Incident not found.');
  return incident;
}

export function requireActive(incident: Row): void {
  if (incident.status !== 'active') throw new HttpError(409, 'This incident is closed. Reopen it first.');
}

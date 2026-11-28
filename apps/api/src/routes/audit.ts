import { Router } from 'express';
import { all, type SQLInputValue } from '../db';
import { requireRole } from '../lib/auth';
import { handler } from '../lib/http';

export const auditRouter = Router();

auditRouter.get(
  '/',
  requireRole('coordinator', 'auditor'),
  handler((req, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 50;
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : '';
    const params: SQLInputValue[] = [];
    let where = '';
    if (incidentId) {
      where = `WHERE a.entity_id = ? OR json_extract(a.payload_json, '$.incident_id') = ?
               OR a.entity_id IN (SELECT id FROM missions WHERE incident_id = ?)`;
      params.push(incidentId, incidentId, incidentId);
    }
    params.push(limit);
    const rows = all(
      `SELECT a.*, u.display_name AS actor_name
         FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
        ${where}
        ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`,
      ...params,
    );
    res.json(rows);
  }),
);

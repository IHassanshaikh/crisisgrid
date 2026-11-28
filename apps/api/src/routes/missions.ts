import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, parseJson, run, tx, type Row, type SQLInputValue } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { FLAG_LABELS, verifyEvidence, type EvidenceFlag } from '../lib/evidence';
import { handler, HttpError, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';

export const missionsRouter = Router();

const NEXT_STATUS: Record<string, string> = { pending: 'accepted', accepted: 'en_route', en_route: 'arrived' };

const MISSION_SELECT = `
  SELECT m.*, i.title AS incident_title, i.hazard_type, i.country_code, i.status AS incident_status,
         d.name AS district_name, r.name AS resource_name, r.category AS resource_category,
         (SELECT conflict_flags FROM evidence_logs e WHERE e.mission_id = m.id ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS last_flags,
         (SELECT notes FROM evidence_logs e WHERE e.mission_id = m.id ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS last_notes,
         (SELECT distance_km FROM evidence_logs e WHERE e.mission_id = m.id ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS last_distance_km
    FROM missions m
    JOIN incidents i ON i.id = m.incident_id
    LEFT JOIN districts d ON d.id = m.district_id
    LEFT JOIN resources r ON r.id = m.resource_id`;

function shape(row: Row, includeCode: boolean) {
  const flags = parseJson<string[]>(row.last_flags, []);
  const { last_flags: _f, qr_token, ...rest } = row;
  return {
    ...rest,
    // The check-in code is held by the site / coordinator, never sent to the field device.
    check_in_code: includeCode ? qr_token : undefined,
    last_issues: flags.map((f) => FLAG_LABELS[f as EvidenceFlag] ?? f),
  };
}

export function missionRowsForIncident(incidentId: string, includeCode: boolean) {
  return all(`${MISSION_SELECT} WHERE m.incident_id = ? ORDER BY m.created_at, m.rowid`, incidentId).map((r) =>
    shape(r, includeCode),
  );
}

// GET /api/missions — field teams see active work without check-in codes.
missionsRouter.get(
  '/',
  requireRole('field_responder', 'coordinator', 'auditor'),
  handler((req, res) => {
    const user = currentUser(req);
    const { incidentId } = req.query as Record<string, string | undefined>;
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (incidentId) {
      where.push('m.incident_id = ?');
      params.push(incidentId);
    }
    if (user.role === 'field_responder') where.push("i.status = 'active'");
    const rows = all(
      `${MISSION_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY CASE m.status WHEN 'arrived' THEN 0 WHEN 'en_route' THEN 1 WHEN 'accepted' THEN 2
                WHEN 'pending' THEN 3 WHEN 'flagged' THEN 4 ELSE 5 END, m.deadline, m.rowid
       LIMIT 100`,
      ...params,
    );
    res.json(rows.map((r) => shape(r, user.role === 'coordinator')));
  }),
);

function getMissionOr404(id: string): Row {
  const m = one(`${MISSION_SELECT} WHERE m.id = ?`, id);
  if (!m) throw new HttpError(404, 'Mission not found.');
  return m;
}

// POST /api/missions/:id/status — field team moves one step at a time. "Completed" is never set here.
missionsRouter.post(
  '/:id/status',
  requireRole('field_responder'),
  handler((req, res) => {
    const user = currentUser(req);
    const { status } = parse(z.object({ status: z.enum(['accepted', 'en_route', 'arrived']) }), req.body);
    const m = getMissionOr404(String(req.params.id));
    if (m.incident_status !== 'active') throw new HttpError(409, 'This incident is closed.');
    if (NEXT_STATUS[String(m.status)] !== status) {
      throw new HttpError(409, `Cannot move from "${m.status}" to "${status}".`);
    }
    run(
      "UPDATE missions SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?",
      status,
      String(m.id),
    );
    recordAuditEvent(user, 'mission_status_changed', 'missions', String(m.id), { from: m.status, to: status });
    res.json(shape(getMissionOr404(String(m.id)), false));
  }),
);

const EvidenceSchema = z.object({
  check_in_code: z.string().trim().max(40).default(''),
  gps_lat: z.number().min(-90).max(90).nullable().default(null),
  gps_lon: z.number().min(-180).max(180).nullable().default(null),
  gps_source: z.enum(['device', 'manual']).default('manual'),
  gps_accuracy_m: z.number().min(0).max(100000).nullable().optional(),
  notes: z.string().trim().max(1000).default(''),
});

// POST /api/missions/:id/evidence — the only way a mission becomes "completed".
missionsRouter.post(
  '/:id/evidence',
  requireRole('field_responder'),
  handler((req, res) => {
    const user = currentUser(req);
    const body = parse(EvidenceSchema, req.body);
    const m = getMissionOr404(String(req.params.id));
    if (m.status !== 'arrived') {
      throw new HttpError(409, 'Mark the mission as "Arrived" before checking in.');
    }
    const result = verifyEvidence({
      expectedCode: (m.qr_token as string | null) ?? null,
      submittedCode: body.check_in_code,
      actionType: m.action_type as 'activate' | 'dispatch',
      targetLat: m.target_lat as number | null,
      targetLon: m.target_lon as number | null,
      gpsLat: body.gps_lat,
      gpsLon: body.gps_lon,
      gpsSource: body.gps_source,
      notes: body.notes,
    });
    const evId = randomUUID();
    tx(() => {
      run(
        `INSERT INTO evidence_logs (id, mission_id, submitted_by, gps_lat, gps_lon, gps_source, gps_accuracy_m, distance_km, qr_verified, notes, conflict_flags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        evId, String(m.id), user.id, body.gps_lat, body.gps_lon, body.gps_source, body.gps_accuracy_m ?? null,
        result.distance_km, result.code_ok ? 1 : 0, body.notes, JSON.stringify(result.flags),
      );
      run(
        `UPDATE missions SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
                completed_at = CASE WHEN ? = 'completed' THEN strftime('%Y-%m-%dT%H:%M:%SZ','now') ELSE NULL END
          WHERE id = ?`,
        result.next_status, result.next_status, String(m.id),
      );
      recordAuditEvent(user, 'evidence_submitted', 'missions', String(m.id), {
        flags: result.flags,
        next_status: result.next_status,
      });
    });
    res.status(201).json({ mission: shape(getMissionOr404(String(m.id)), false), verification: result });
  }),
);

// POST /api/missions/:id/review — coordinator decides on a flagged check-in.
missionsRouter.post(
  '/:id/review',
  requireRole('coordinator'),
  handler((req, res) => {
    const user = currentUser(req);
    const { action, notes } = parse(
      z.object({ action: z.enum(['confirm', 'reopen']), notes: z.string().trim().min(5, 'Add a short reason.').max(500) }),
      req.body,
    );
    const m = getMissionOr404(String(req.params.id));
    if (m.status !== 'flagged') throw new HttpError(409, 'Only flagged missions can be reviewed.');
    const ev = one<{ id: string }>(
      'SELECT id FROM evidence_logs WHERE mission_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
      String(m.id),
    );
    tx(() => {
      if (ev) {
        run(
          `UPDATE evidence_logs SET review_outcome = ?, reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), review_notes = ?
            WHERE id = ?`,
          action === 'confirm' ? 'confirmed' : 'reopened', user.id, notes, ev.id,
        );
      }
      if (action === 'confirm') {
        run(
          `UPDATE missions SET status = 'completed', completed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
                  updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`,
          String(m.id),
        );
      } else {
        run(
          "UPDATE missions SET status = 'arrived', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?",
          String(m.id),
        );
      }
      recordAuditEvent(user, action === 'confirm' ? 'checkin_confirmed' : 'checkin_reopened', 'missions', String(m.id), { notes });
    });
    res.json(shape(getMissionOr404(String(m.id)), true));
  }),
);

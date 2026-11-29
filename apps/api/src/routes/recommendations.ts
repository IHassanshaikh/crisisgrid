import { Router } from 'express';
import { randomBytes, randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, parseJson, run, tx, type Row } from '../db';
import { currentUser, requireRole, type Role } from '../lib/auth';
import { newCheckInCode } from '../lib/evidence';
import { UNFINISHED } from '../lib/incidents';
import { annotateResource } from '../lib/hazards';
import { handler, HttpError, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';

export const recommendationsRouter = Router();

/** Which role may decide each kind of recommendation, and which actions apply. */
const POLICY: Record<string, { role: Role; actions: string[] }> = {
  allocation: { role: 'coordinator', actions: ['approve', 'edit', 'reject'] },
  advisory: { role: 'coordinator', actions: ['approve', 'reject'] },
  founder_outreach: { role: 'founder', actions: ['approve', 'reject'] },
};

const ReviewSchema = z
  .object({
    action: z.enum(['approve', 'edit', 'reject']),
    review_notes: z.string().trim().max(500).optional(),
    missions: z
      .array(
        z.object({
          resource_id: z.string().min(1),
          deadline_hours: z.number().int().min(1).max(72).optional(),
          title: z.string().trim().min(5).max(160).optional(),
        }),
      )
      .min(1)
      .max(20)
      .optional(),
  })
  .refine((d) => d.action !== 'reject' || (d.review_notes?.length ?? 0) >= 3, {
    path: ['review_notes'],
    message: 'Add a short reason for rejecting.',
  })
  .refine((d) => d.action !== 'edit' || d.missions, { path: ['missions'], message: 'Choose the actions to keep.' });

interface ProposedMission {
  resource_id: string;
  resource_name?: string;
  action_type: 'activate' | 'dispatch';
  district_id: string;
  title: string;
  assigned_team?: string;
  target_lat: number;
  target_lon: number;
  distance_km?: number;
  deadline_hours?: number;
}

function createMissions(rec: Row, proposals: ProposedMission[]) {
  const created: Row[] = [];
  const skipped: Array<{ resource: string; reason: string }> = [];
  for (const p of proposals) {
    const resource = one('SELECT * FROM resources WHERE id = ?', p.resource_id);
    if (!resource) {
      skipped.push({ resource: p.resource_name ?? p.resource_id, reason: 'Resource no longer exists' });
      continue;
    }
    const busy = one(
      `SELECT 1 AS x FROM missions m JOIN incidents i ON i.id = m.incident_id
        WHERE m.resource_id = ? AND i.status = 'active' AND m.status IN ${UNFINISHED}`,
      p.resource_id,
    );
    if (busy) {
      skipped.push({ resource: String(resource.name), reason: 'Already on another mission' });
      continue;
    }
    if (!annotateResource(resource).is_usable) {
      skipped.push({ resource: String(resource.name), reason: 'No longer verified or available' });
      continue;
    }
    const id = randomUUID();
    let code = newCheckInCode(randomBytes);
    while (one('SELECT 1 AS x FROM missions WHERE qr_token = ?', code)) code = newCheckInCode(randomBytes);
    run(
      `INSERT INTO missions (id, incident_id, recommendation_id, resource_id, district_id, action_type, title, assigned_team,
                             target_lat, target_lon, distance_km, status, qr_token, deadline)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, strftime('%Y-%m-%dT%H:%M:%SZ','now', ?))`,
      id, String(rec.incident_id), String(rec.id), p.resource_id, p.district_id, p.action_type, p.title,
      p.assigned_team ?? 'District field team', p.target_lat, p.target_lon, p.distance_km ?? null, code,
      `+${p.deadline_hours ?? 8} hours`,
    );
    created.push(one('SELECT id, title FROM missions WHERE id = ?', id)!);
  }
  return { created, skipped };
}

// GET /api/recommendations?incidentId=
recommendationsRouter.get(
  '/',
  requireRole('coordinator', 'auditor'),
  handler((req, res) => {
    const incidentId = String(req.query.incidentId ?? '');
    if (!incidentId) throw new HttpError(400, 'incidentId is required.');
    const rows = all('SELECT * FROM recommendations WHERE incident_id = ? ORDER BY created_at DESC, rowid DESC', incidentId);
    res.json(rows.map((r) => ({ ...r, payload: parseJson(r.payload_json, {}) })));
  }),
);

// POST /api/recommendations/:id/review — the human approval gate.
recommendationsRouter.post(
  '/:id/review',
  requireRole(),
  handler((req, res) => {
    const user = currentUser(req);
    const body = parse(ReviewSchema, req.body);
    const rec = one('SELECT * FROM recommendations WHERE id = ?', String(req.params.id));
    if (!rec) throw new HttpError(404, 'Recommendation not found.');

    const policy = POLICY[String(rec.type)];
    if (!policy) throw new HttpError(400, 'Unknown recommendation type.');
    if (user.role !== policy.role) throw new HttpError(403, `Only a ${policy.role.replace('_', ' ')} can review this.`);
    if (!policy.actions.includes(body.action)) {
      throw new HttpError(400, `"${body.action}" is not allowed for this kind of item.`);
    }
    if (rec.status !== 'pending') throw new HttpError(409, `Already ${rec.status}.`);
    if (rec.incident_id) {
      const inc = one('SELECT status FROM incidents WHERE id = ?', String(rec.incident_id));
      if (inc?.status !== 'active') throw new HttpError(409, 'This incident is closed.');
    }

    const payload = parseJson<Row>(rec.payload_json, {});
    const nextStatus = body.action === 'approve' ? 'approved' : body.action === 'edit' ? 'edited' : 'rejected';

    const result = tx(() => {
      // Checked again under the write lock: another coordinator (or server instance) may have just decided it.
      const current = one('SELECT status FROM recommendations WHERE id = ?', String(rec.id));
      if (current?.status !== 'pending') throw new HttpError(409, `Already ${current?.status}.`);
      let missions = { created: [] as Row[], skipped: [] as Array<{ resource: string; reason: string }> };
      let finalPayload = payload;
      if (rec.type === 'allocation' && body.action !== 'reject') {
        const proposed = (Array.isArray(payload.missions) ? payload.missions : []) as ProposedMission[];
        let chosen = proposed;
        if (body.action === 'edit') {
          const byResource = new Map(proposed.map((p) => [p.resource_id, p]));
          chosen = body.missions!.map((m) => {
            const original = byResource.get(m.resource_id);
            if (!original) throw new HttpError(400, 'You can only keep actions from the proposal.');
            return { ...original, title: m.title ?? original.title, deadline_hours: m.deadline_hours ?? original.deadline_hours };
          });
          finalPayload = { ...payload, missions: chosen, edited_from: proposed.length };
        }
        if (chosen.length === 0) throw new HttpError(400, 'This plan has no actions to approve.');
        missions = createMissions(rec, chosen);
      }
      run(
        `UPDATE recommendations
            SET status = ?, reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), review_notes = ?, payload_json = ?
          WHERE id = ? AND status = 'pending'`,
        nextStatus, user.id, body.review_notes ?? null, JSON.stringify(finalPayload), String(rec.id),
      );
      const action =
        rec.type === 'advisory' && nextStatus === 'approved' ? 'advisory_released' : `${rec.type}_${nextStatus}`;
      recordAuditEvent(user, action, 'recommendations', String(rec.id), {
        incident_id: rec.incident_id,
        missions_created: missions.created.length,
        missions_skipped: missions.skipped.length,
        notes: body.review_notes ?? null,
      });
      return missions;
    });

    const updated = one('SELECT * FROM recommendations WHERE id = ?', String(rec.id))!;
    res.json({
      recommendation: { ...updated, payload: parseJson(updated.payload_json, {}) },
      missions_created: result.created,
      missions_skipped: result.skipped,
    });
  }),
);

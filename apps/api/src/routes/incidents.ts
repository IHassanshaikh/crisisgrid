import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, parseJson, run, type Row, type SQLInputValue } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { persistAgentRuns, postToAgents, type AgentRunInput } from '../lib/agentBridge';
import { COUNTRY_BOUNDS, rules } from '../lib/hazards';
import { handler, HttpError, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';
import { assertCanReopen, getIncidentOr404, requireActive } from '../lib/incidents';
import { handleDraftAdvisory, handleGenerateSitRep } from './reports';
import { missionRowsForIncident } from './missions';

export const incidentsRouter = Router();

// GET /api/incidents
incidentsRouter.get(
  '/',
  requireRole('coordinator', 'auditor'),
  handler((req, res) => {
    const { country, status } = req.query as Record<string, string | undefined>;
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (country === 'PK' || country === 'IN') {
      where.push('i.country_code = ?');
      params.push(country);
    }
    if (status === 'active' || status === 'closed') {
      where.push('i.status = ?');
      params.push(status);
    }
    const rows = all(
      `SELECT i.*,
              (SELECT COUNT(*) FROM missions m WHERE m.incident_id = i.id AND m.status NOT IN ('completed')) AS open_missions,
              (SELECT COUNT(*) FROM missions m WHERE m.incident_id = i.id AND m.status = 'flagged') AS flagged_missions,
              (SELECT COUNT(*) FROM recommendations r WHERE r.incident_id = i.id AND r.status = 'pending') AS pending_reviews
         FROM incidents i ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY i.status = 'active' DESC, i.created_at DESC`,
      ...params,
    );
    res.json(rows);
  }),
);

const CreateIncidentSchema = z
  .object({
    country_code: z.enum(['PK', 'IN']),
    admin_level_1: z.string().trim().min(2).max(60),
    title: z.string().trim().min(3).max(120),
    hazard_type: z.enum(['heatwave', 'flood', 'cyclone', 'drought', 'earthquake']),
    severity: z.enum(['low', 'medium', 'high', 'extreme']),
    lat: z.number().finite(),
    lon: z.number().finite(),
    impact_radius_km: z.number().min(5).max(500).optional(),
    source: z.string().trim().max(200).optional(),
  })
  .superRefine((d, ctx) => {
    const b = COUNTRY_BOUNDS[d.country_code];
    if (d.lat < b.minLat || d.lat > b.maxLat || d.lon < b.minLon || d.lon > b.maxLon) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lat'], message: `Location is outside ${d.country_code}.` });
    }
  });

// POST /api/incidents — always a simulation in this build.
incidentsRouter.post(
  '/',
  requireRole('coordinator'),
  handler((req, res) => {
    const user = currentUser(req);
    const d = parse(CreateIncidentSchema, req.body);
    const id = randomUUID();
    const radius = d.impact_radius_km ?? rules.hazards[d.hazard_type].impact_radius_km;
    run(
      `INSERT INTO incidents (id, country_code, admin_level_1, title, hazard_type, severity, is_simulated, source, lat, lon, impact_radius_km, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      id, d.country_code, d.admin_level_1, d.title, d.hazard_type, d.severity,
      d.source || 'Manual drill trigger', d.lat, d.lon, radius, user.id,
    );
    recordAuditEvent(user, 'incident_created', 'incidents', id, { title: d.title, hazard: d.hazard_type });
    res.status(201).json(one('SELECT * FROM incidents WHERE id = ?', id));
  }),
);

// PATCH /api/incidents/:id — close or reopen
incidentsRouter.patch(
  '/:id',
  requireRole('coordinator'),
  handler((req, res) => {
    const user = currentUser(req);
    const { status } = parse(z.object({ status: z.enum(['active', 'closed']) }), req.body);
    const incident = getIncidentOr404(String(req.params.id));
    if (status === 'active' && incident.status === 'closed') assertCanReopen(String(incident.id));
    run('UPDATE incidents SET status = ? WHERE id = ?', status, incident.id as string);
    recordAuditEvent(user, status === 'closed' ? 'incident_closed' : 'incident_reopened', 'incidents', String(incident.id));
    res.json(one('SELECT * FROM incidents WHERE id = ?', incident.id as string));
  }),
);

function latestGroup(incidentId: string, step: string) {
  const latest = one<{ run_group_id: string; created_at: string }>(
    `SELECT run_group_id, created_at FROM agent_runs WHERE incident_id = ? AND step = ?
      ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    incidentId,
    step,
  );
  if (!latest) return { runs: [] as Row[], group: null };
  return {
    group: latest,
    runs: all('SELECT * FROM agent_runs WHERE run_group_id = ? ORDER BY rowid', latest.run_group_id),
  };
}

function latestRecommendation(incidentId: string, type: string) {
  const rec = one(
    `SELECT * FROM recommendations WHERE incident_id = ? AND type = ? AND status != 'superseded'
      ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    incidentId,
    type,
  );
  return rec ? { ...rec, payload: parseJson(rec.payload_json, {}) } : null;
}

// GET /api/incidents/:id/overview — everything the response screen needs, in one call.
incidentsRouter.get(
  '/:id/overview',
  requireRole('coordinator', 'auditor'),
  handler((req, res) => {
    const user = currentUser(req);
    const incident = getIncidentOr404(String(req.params.id));
    const id = String(incident.id);

    const assessment = latestGroup(id, 'assessment');
    const summaryRun = assessment.runs.find((r) => r.agent_name === 'assessment_summary');
    const allocation = latestGroup(id, 'allocation');
    const sitrep = latestGroup(id, 'sitrep');
    const advisoryRuns = latestGroup(id, 'advisory');

    res.json({
      incident,
      rules: { hazard: rules.hazards[String(incident.hazard_type)], staleness_hours: rules.staleness_hours },
      assessment: summaryRun
        ? { created_at: summaryRun.created_at, ...parseJson<Row>(summaryRun.outputs_json, {}) }
        : null,
      assessment_runs: assessment.runs,
      plan: latestRecommendation(id, 'allocation'),
      plan_runs: allocation.runs,
      missions: missionRowsForIncident(id, user.role === 'coordinator'),
      sitrep: sitrep.runs[0]
        ? { created_at: sitrep.runs[0].created_at, ...parseJson<Row>(sitrep.runs[0].outputs_json, {}) }
        : null,
      sitrep_runs: sitrep.runs,
      advisory: latestRecommendation(id, 'advisory'),
      advisory_runs: advisoryRuns.runs,
    });
  }),
);

// POST /api/incidents/:id/assess — run the four assessment agents.
incidentsRouter.post(
  '/:id/assess',
  requireRole('coordinator'),
  handler(async (req, res) => {
    const user = currentUser(req);
    const incident = getIncidentOr404(String(req.params.id));
    requireActive(incident);
    const data = await postToAgents<{ assessment: Row; agent_runs: AgentRunInput[] }>('/analyze', {
      incident_id: incident.id,
    });
    const group = persistAgentRuns(String(incident.id), 'response', 'assessment', data.agent_runs);
    recordAuditEvent(user, 'assessment_run', 'incidents', String(incident.id), {
      run_group_id: group,
      districts_with_gap: data.assessment.districts_with_gap,
    });
    res.status(201).json({ assessment: data.assessment, run_group_id: group });
  }),
);

// POST /api/incidents/:id/plan — OR-Tools proposal, held for approval.
incidentsRouter.post(
  '/:id/plan',
  requireRole('coordinator'),
  handler(async (req, res) => {
    const user = currentUser(req);
    const incident = getIncidentOr404(String(req.params.id));
    requireActive(incident);
    const data = await postToAgents<{ recommendation: Row; agent_runs: AgentRunInput[] }>('/allocate', {
      incident_id: incident.id,
    });
    const group = persistAgentRuns(String(incident.id), 'response', 'allocation', data.agent_runs);
    // A new proposal replaces any older one still waiting for review.
    run(
      `UPDATE recommendations SET status = 'superseded'
        WHERE incident_id = ? AND type = 'allocation' AND status = 'pending'`,
      String(incident.id),
    );
    const recId = randomUUID();
    run(
      `INSERT INTO recommendations (id, incident_id, run_group_id, type, payload_json, status)
       VALUES (?, ?, ?, 'allocation', ?, 'pending')`,
      recId, String(incident.id), group, JSON.stringify(data.recommendation),
    );
    const missions = Array.isArray(data.recommendation.missions) ? data.recommendation.missions.length : 0;
    recordAuditEvent(user, 'plan_proposed', 'recommendations', recId, { incident_id: incident.id, missions });
    res.status(201).json({ recommendation: { ...one('SELECT * FROM recommendations WHERE id = ?', recId), payload: data.recommendation } });
  }),
);

incidentsRouter.post('/:id/sitrep', requireRole('coordinator', 'auditor'), handler(handleGenerateSitRep));
incidentsRouter.post('/:id/advisory', requireRole('coordinator'), handler(handleDraftAdvisory));

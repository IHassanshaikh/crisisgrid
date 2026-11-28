import { Router } from 'express';
import { z } from 'zod';
import { all, one, run, type SQLInputValue } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { annotateResource, districtCoverage, rules } from '../lib/hazards';
import { handler, HttpError, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';

export const resourcesRouter = Router();

function loadResources(country?: string) {
  const params: SQLInputValue[] = [];
  let where = '';
  if (country === 'PK' || country === 'IN') {
    where = 'WHERE r.country_code = ?';
    params.push(country);
  }
  return all(
    `SELECT r.*, d.name AS district_name, d.admin_level_1
       FROM resources r LEFT JOIN districts d ON d.id = r.district_id ${where}
      ORDER BY r.name`,
    ...params,
  ).map(annotateResource);
}

// GET /api/resources
resourcesRouter.get(
  '/',
  requireRole(),
  handler((req, res) => {
    const { country, category, stale } = req.query as Record<string, string | undefined>;
    let rows = loadResources(country);
    if (category) rows = rows.filter((r) => r.category === category);
    if (stale === 'true') rows = rows.filter((r) => r.is_stale);
    rows.sort((a, b) => Number(b.is_stale) - Number(a.is_stale) || String(a.name).localeCompare(String(b.name)));
    res.json(rows);
  }),
);

// GET /api/resources/districts?country=&hazard= — coverage per district for a hazard
resourcesRouter.get(
  '/districts',
  requireRole(),
  handler((req, res) => {
    const { country, hazard } = req.query as Record<string, string | undefined>;
    const hz = hazard && rules.hazards[hazard] ? hazard : 'heatwave';
    const params: SQLInputValue[] = [];
    let where = '';
    if (country === 'PK' || country === 'IN') {
      where = 'WHERE country_code = ?';
      params.push(country);
    }
    const districts = all(`SELECT * FROM districts ${where} ORDER BY name`, ...params);
    const out = districtCoverage(districts, loadResources(country), hz);
    out.sort((a, b) => Number(b.has_gap) - Number(a.has_gap) || Number(b.vulnerability_index) - Number(a.vulnerability_index));
    res.json({ hazard: hz, coverage_rule: rules.hazards[hz].coverage, districts: out });
  }),
);

const VerifySchema = z.object({
  status: z.enum(['available', 'limited', 'unavailable', 'unknown']),
  capacity_available: z.number().int().min(0).nullable().optional(),
});

// POST /api/resources/:id/verify — record a fresh status check.
resourcesRouter.post(
  '/:id/verify',
  requireRole('coordinator', 'field_responder'),
  handler((req, res) => {
    const user = currentUser(req);
    const body = parse(VerifySchema, req.body);
    const r = one('SELECT * FROM resources WHERE id = ?', String(req.params.id));
    if (!r) throw new HttpError(404, 'Resource not found.');
    const total = r.capacity_total as number | null;
    if (body.capacity_available != null) {
      if (total == null) throw new HttpError(400, 'This resource has no total capacity on record, so available capacity cannot be set.');
      if (body.capacity_available > total) throw new HttpError(400, `Available capacity cannot be more than the total (${total}).`);
    }
    const capacity = body.status === 'unavailable' ? 0 : body.capacity_available ?? (r.capacity_available as number | null);
    run(
      `UPDATE resources SET status = ?, capacity_available = ?, last_verified_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), verified_by = ?
        WHERE id = ?`,
      body.status, capacity, user.id, String(r.id),
    );
    recordAuditEvent(user, 'resource_verified', 'resources', String(r.id), { status: body.status, capacity_available: capacity });
    const updated = one(
      `SELECT r.*, d.name AS district_name, d.admin_level_1 FROM resources r LEFT JOIN districts d ON d.id = r.district_id WHERE r.id = ?`,
      String(r.id),
    )!;
    res.json(annotateResource(updated));
  }),
);

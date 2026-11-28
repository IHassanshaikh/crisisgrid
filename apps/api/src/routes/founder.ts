import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, parseJson, run, type Row } from '../db';
import { currentUser, requireRole } from '../lib/auth';
import { persistAgentRuns, postToAgents, type AgentRunInput } from '../lib/agentBridge';
import { handler, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';

export const founderRouter = Router();

function latest() {
  const rec = one(
    "SELECT * FROM recommendations WHERE type = 'founder_outreach' ORDER BY created_at DESC, rowid DESC LIMIT 1",
  );
  const runs = rec?.run_group_id
    ? all('SELECT * FROM agent_runs WHERE run_group_id = ? ORDER BY rowid', String(rec.run_group_id))
    : [];
  return { recommendation: rec ? { ...rec, payload: parseJson(rec.payload_json, {}) } : null, agent_runs: runs };
}

// GET /api/founder/latest
founderRouter.get('/latest', requireRole('founder', 'coordinator', 'auditor'), handler((_req, res) => res.json(latest())));

// POST /api/founder/run
founderRouter.post(
  '/run',
  requireRole('founder'),
  handler(async (req, res) => {
    const user = currentUser(req);
    const body = parse(
      z.object({ country_code: z.enum(['PK', 'IN']).default('PK'), target_district: z.string().trim().max(80).optional() }),
      req.body ?? {},
    );
    const data = await postToAgents<{ agent_runs: AgentRunInput[]; recommendation: Row }>('/founder/run', body);
    const group = persistAgentRuns(null, 'founder', 'founder', data.agent_runs);
    run(
      "UPDATE recommendations SET status = 'superseded' WHERE type = 'founder_outreach' AND status = 'pending'",
    );
    const recId = randomUUID();
    run(
      `INSERT INTO recommendations (id, incident_id, run_group_id, type, payload_json, status)
       VALUES (?, NULL, ?, 'founder_outreach', ?, 'pending')`,
      recId, group, JSON.stringify(data.recommendation),
    );
    recordAuditEvent(user, 'founder_research_run', 'recommendations', recId, {
      country_code: body.country_code,
      district: data.recommendation.district,
    });
    res.status(201).json(latest());
  }),
);

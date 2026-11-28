import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { one, run, type Row } from '../db';
import { currentUser } from '../lib/auth';
import { persistAgentRuns, postToAgents, type AgentRunInput } from '../lib/agentBridge';
import { recordAuditEvent } from '../middleware/audit';
import { getIncidentOr404, requireActive } from '../lib/incidents';

export async function handleGenerateSitRep(req: Request, res: Response) {
  const user = currentUser(req);
  const incident = getIncidentOr404(String(req.params.id));
  const data = await postToAgents<{ sitrep: Row; agent_run: AgentRunInput }>('/sitrep', { incident_id: incident.id });
  const group = persistAgentRuns(String(incident.id), 'response', 'sitrep', [data.agent_run]);
  recordAuditEvent(user, 'sitrep_generated', 'incidents', String(incident.id), { run_group_id: group });
  res.status(201).json({ sitrep: data.sitrep });
}

export async function handleDraftAdvisory(req: Request, res: Response) {
  const user = currentUser(req);
  const incident = getIncidentOr404(String(req.params.id));
  requireActive(incident);
  const data = await postToAgents<{ advisory: Row; agent_run: AgentRunInput }>('/draft-advisory', {
    incident_id: incident.id,
  });
  const group = persistAgentRuns(String(incident.id), 'response', 'advisory', [data.agent_run]);
  run(
    `UPDATE recommendations SET status = 'superseded'
      WHERE incident_id = ? AND type = 'advisory' AND status = 'pending'`,
    String(incident.id),
  );
  const recId = randomUUID();
  run(
    `INSERT INTO recommendations (id, incident_id, run_group_id, type, payload_json, status)
     VALUES (?, ?, ?, 'advisory', ?, 'pending')`,
    recId, String(incident.id), group, JSON.stringify(data.advisory),
  );
  recordAuditEvent(user, 'advisory_drafted', 'recommendations', recId, { incident_id: incident.id });
  res.status(201).json({ advisory: { ...one('SELECT * FROM recommendations WHERE id = ?', recId), payload: data.advisory } });
}

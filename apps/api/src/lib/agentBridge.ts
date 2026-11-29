import { randomUUID } from 'crypto';
import { config } from '../config';
import { run } from '../db';
import { HttpError } from './http';

export interface AgentRunInput {
  agent_name: string;
  model_name?: string;
  inputs_json?: unknown;
  outputs_json?: unknown;
  assumptions?: string;
  uncertainty?: 'low' | 'medium' | 'high';
  tokens_in?: number;
  tokens_out?: number;
  duration_ms?: number;
}

export type Step = 'assessment' | 'allocation' | 'sitrep' | 'advisory' | 'founder';

export async function postToAgents<T>(path: string, body: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${config.agentsUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.agentsSecret ? { 'x-agents-secret': config.agentsSecret } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.agentsTimeoutMs),
    });
  } catch (err) {
    if ((err as { name?: string }).name === 'TimeoutError') {
      throw new HttpError(504, 'The agent service took too long to answer. Try again in a moment.');
    }
    throw new HttpError(503, 'The agent service is not running. Start it with `pnpm dev:agents`.');
  }
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    console.error(`[agents] ${path} -> ${resp.status}: ${txt.slice(0, 300)}`);
    // The agent service explains some failures in plain words (e.g. "AI is not configured"): pass those on.
    let detail: unknown = null;
    try {
      detail = (JSON.parse(txt) as { detail?: unknown }).detail;
    } catch {
      /* not JSON */
    }
    if (typeof detail === 'string' && (resp.status === 502 || resp.status === 503)) {
      throw new HttpError(resp.status, detail);
    }
    throw new HttpError(502, `The agent service failed (${resp.status}). Check its terminal for details.`);
  }
  try {
    return (await resp.json()) as T;
  } catch {
    throw new HttpError(502, 'The agent service sent an unreadable reply. Try again.');
  }
}

const VALID_UNCERTAINTY = new Set(['low', 'medium', 'high']);

/** Store one workflow invocation's agent runs under a shared run_group_id. */
export function persistAgentRuns(
  incidentId: string | null,
  workflow: 'response' | 'founder',
  step: Step,
  runs: AgentRunInput[],
): string {
  if (!Array.isArray(runs) || runs.some((r) => !r || typeof r.agent_name !== 'string')) {
    throw new HttpError(502, 'The agent service sent an incomplete reply. Nothing was saved.');
  }
  const groupId = randomUUID();
  for (const r of runs) {
    run(
      `INSERT INTO agent_runs
        (id, run_group_id, incident_id, workflow_type, step, agent_name, model_name, inputs_json, outputs_json,
         assumptions, uncertainty, tokens_in, tokens_out, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(),
      groupId,
      incidentId,
      workflow,
      step,
      String(r.agent_name).slice(0, 80),
      r.model_name ? String(r.model_name).slice(0, 120) : null,
      JSON.stringify(r.inputs_json ?? {}),
      JSON.stringify(r.outputs_json ?? {}),
      r.assumptions ? String(r.assumptions).slice(0, 1000) : null,
      VALID_UNCERTAINTY.has(String(r.uncertainty)) ? String(r.uncertainty) : 'medium',
      Math.max(0, Math.trunc(Number(r.tokens_in) || 0)),
      Math.max(0, Math.trunc(Number(r.tokens_out) || 0)),
      Math.max(0, Math.trunc(Number(r.duration_ms) || 0)),
    );
  }
  return groupId;
}

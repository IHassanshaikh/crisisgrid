'use client';

import React from 'react';
import { agentLabel, modelLabel, num } from '@/lib/format';
import type { AgentRun } from '@/lib/types';
import { Details, Status } from './ui';

const UNCERTAINTY_TONE = { low: 'ok', medium: 'warn', high: 'danger' } as const;

function safe(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * "How this was worked out": the agents that ran, which model (or rules) each used,
 * their assumptions, uncertainty and token use. Collapsed by default to keep the screen calm.
 */
export function AgentInspector({ runs, summary = 'How this was worked out' }: { runs: AgentRun[]; summary?: string }) {
  if (!runs.length) return null;
  const tokens = runs.reduce((a, r) => a + (r.tokens_in ?? 0) + (r.tokens_out ?? 0), 0);
  const aiSteps = runs.filter((r) => (r.tokens_in ?? 0) + (r.tokens_out ?? 0) > 0).length;
  return (
    <Details summary={`${summary} (${runs.length} steps${aiSteps ? `, ${aiSteps} used AI` : ', no AI'})`}>
      <ol className="space-y-3">
        {runs.map((r) => (
          <li key={r.id} className="text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{agentLabel(r.agent_name)}</span>
              <span className="text-xs text-ink-3">{modelLabel(r.model_name)} · {r.duration_ms} ms</span>
              {r.uncertainty && <Status tone={UNCERTAINTY_TONE[r.uncertainty]}>{r.uncertainty} uncertainty</Status>}
            </div>
            {r.assumptions && <p className="mt-0.5 text-ink-2">{r.assumptions}</p>}
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-accent">Show raw output</summary>
              <pre className="mt-1 max-h-60 overflow-auto rounded bg-neutral-soft p-2 text-xs text-ink">
                {JSON.stringify(safe(r.outputs_json), null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-line pt-2 text-xs text-ink-3">Tokens used: {num(tokens)}</p>
    </Details>
  );
}

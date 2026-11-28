'use client';

import React, { useState } from 'react';
import { CATEGORY_LABEL, compactPeople, num, plural, timeAgo } from '@/lib/format';
import type { Overview, Resource, ResourceStatus } from '@/lib/types';
import { VerifyForm } from './ResourceRegistry';
import { AgentInspector } from './AgentInspector';
import { Button, Empty, Stat, Status } from './ui';

interface Props {
  overview: Overview;
  resources: Resource[];
  canAct: boolean;
  onVerify?: (id: string, status: ResourceStatus, capacity: number | null) => Promise<void>;
}

/** Step 1 content: who is affected, where cover is missing, what needs re-checking. */
export function AssessmentPanel({ overview, resources, canAct, onVerify }: Props) {
  const a = overview.assessment;
  const [editing, setEditing] = useState<string | null>(null);
  if (!a) {
    return (
      <Empty>
        The assessment finds which districts are inside the {overview.rules.hazard.label.toLowerCase()} area, which have no{' '}
        {overview.rules.hazard.coverage.label}, and which resources can be trusted right now.
      </Empty>
    );
  }
  return (
    <>
      <div>
        <p className="text-ink">{a.summary}</p>
        <p className="mt-1 text-xs text-ink-3">
          {a.summary_written_by === 'ai' ? 'Summary written by AI from the figures below' : 'Summary written by rules (AI not used)'} ·{' '}
          {timeAgo(a.created_at)}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-4 rounded-md bg-canvas p-3 sm:grid-cols-4">
        <Stat label="People in the area" value={compactPeople(a.population_affected)} />
        <Stat label="Districts without cover" value={`${a.districts_with_gap} of ${a.districts_affected}`} tone={a.districts_with_gap ? 'danger' : 'ok'} />
        <Stat label="Usable resources" value={`${a.resources_usable} of ${a.resources_in_reach}`} />
        <Stat label="Need re-checking" value={a.needs_check.length} tone={a.needs_check.length ? 'warn' : 'ok'} />
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Affected districts, highest priority first</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-3">
              <th scope="col" className="py-2 pr-3 font-medium">District</th>
              <th scope="col" className="py-2 pr-3 font-medium">Population</th>
              <th scope="col" className="py-2 pr-3 font-medium">{overview.rules.hazard.coverage.label[0].toUpperCase() + overview.rules.hazard.coverage.label.slice(1)}</th>
              <th scope="col" className="py-2 font-medium">Authority</th>
            </tr>
          </thead>
          <tbody>
            {a.districts.map((d) => (
              <tr key={d.id} className="border-b border-line last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">{d.name}</th>
                <td className="tabular py-2 pr-3 text-ink-2">
                  {num(d.population)} <span className="text-xs text-ink-3">({d.population_source.replace('Census of India', 'Census')})</span>
                </td>
                <td className="py-2 pr-3">
                  {d.has_gap ? <Status tone="danger">None nearby</Status> : <Status tone="ok">{plural(d.covering_count, 'site')}</Status>}
                </td>
                <td className="py-2 text-ink-2">{d.authority_body}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-ink-3">{a.coverage_rule}</p>
      </div>

      {a.needs_check.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink">Re-check before use</h3>
          <ul className="mt-1.5 space-y-1.5">
            {a.needs_check.map((r) => {
              const live = resources.find((x) => x.id === r.id);
              return (
              <li key={r.id} className="rounded-md border border-line px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium text-ink">{r.name}</span>{' '}
                  <span className="text-ink-3">
                    · {CATEGORY_LABEL[r.category]} · {r.age_hours != null ? `last checked ${Math.round(r.age_hours)} h ago` : 'never checked'}
                  </span>
                </span>
                {live?.is_usable ? (
                  <Status tone="ok">Checked since</Status>
                ) : (
                  canAct && onVerify && live && editing !== r.id && (
                    <Button size="sm" onClick={() => setEditing(r.id)} aria-label={`Update status of ${r.name}`}>
                      Update status
                    </Button>
                  )
                )}
                </div>
                {editing === r.id && live && onVerify && (
                  <VerifyForm resource={live} onSave={onVerify} onCancel={() => setEditing(null)} />
                )}
              </li>
              );
            })}
          </ul>
        </div>
      )}

      {a.missing_categories.length > 0 && (
        <p className="text-sm text-warn">
          No usable {a.missing_categories.join(', ').toLowerCase()} in reach — request outside support.
        </p>
      )}

      {a.recommended_actions.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink">Suggested next steps</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
            {a.recommended_actions.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      <AgentInspector runs={overview.assessment_runs} />
    </>
  );
}

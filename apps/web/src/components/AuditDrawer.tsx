'use client';

import React from 'react';
import { clockTime, timeAgo } from '@/lib/format';
import type { AuditEvent } from '@/lib/types';

const ACTION_TEXT: Record<string, (p: Record<string, unknown>) => string> = {
  signed_in: () => 'signed in',
  incident_created: (p) => `created drill “${p.title ?? ''}”`,
  incident_closed: () => 'closed the incident',
  incident_reopened: () => 'reopened the incident',
  assessment_run: (p) => `ran the assessment (${p.districts_with_gap ?? 0} districts without cover)`,
  plan_proposed: (p) => `generated a plan with ${p.missions ?? 0} actions`,
  allocation_approved: (p) => `approved the plan — ${p.missions_created ?? 0} actions sent`,
  allocation_edited: (p) => `approved part of the plan — ${p.missions_created ?? 0} actions sent`,
  allocation_rejected: (p) => `rejected the plan${p.notes ? `: “${p.notes}”` : ''}`,
  mission_status_changed: (p) => `updated a mission to “${String(p.to ?? '').replace('_', ' ')}”`,
  evidence_submitted: (p) => (p.next_status === 'completed' ? 'checked in on site — mission done' : 'checked in on site — flagged for review'),
  checkin_confirmed: (p) => `accepted a flagged check-in: “${p.notes ?? ''}”`,
  checkin_reopened: (p) => `asked a team to check in again: “${p.notes ?? ''}”`,
  sitrep_generated: () => 'generated a situation report',
  advisory_drafted: () => 'drafted a public advisory',
  advisory_released: () => 'approved and released the public advisory',
  advisory_rejected: (p) => `rejected the advisory draft${p.notes ? `: “${p.notes}”` : ''}`,
  resource_verified: (p) => `updated a resource status to ${p.status ?? ''}`,
  founder_research_run: (p) => `ran founder research for ${p.district ?? 'a district'}`,
  founder_outreach_approved: () => 'approved an outreach draft',
  founder_outreach_rejected: () => 'rejected an outreach draft',
  demo_data_loaded: () => 'loaded the demo data',
};

export function describeEvent(e: AuditEvent): string {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(e.payload_json);
  } catch {
    /* ignore */
  }
  const fn = ACTION_TEXT[e.action];
  return fn ? fn(payload) : e.action.replace(/_/g, ' ');
}

/** Activity log in plain language (append-only on the server). */
export function AuditDrawer({ events }: { events: AuditEvent[] }) {
  return (
    <section aria-labelledby="activity-heading" className="rounded-lg border border-line bg-surface">
      <div className="border-b border-line px-4 py-3">
        <h2 id="activity-heading" className="text-base font-semibold text-ink">Activity</h2>
        <p className="text-sm text-ink-2">Every decision is recorded here and cannot be edited or deleted.</p>
      </div>
      <ol className="divide-y divide-line">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 text-sm">
            <span>
              <span className="font-medium text-ink">{e.actor_name ?? (e.actor_role === 'system' ? 'System' : e.actor_role)}</span>{' '}
              <span className="text-ink-2">{describeEvent(e)}</span>
            </span>
            <time dateTime={e.created_at} title={clockTime(e.created_at)} className="text-xs text-ink-3">
              {timeAgo(e.created_at)}
            </time>
          </li>
        ))}
        {!events.length && <li className="px-4 py-6 text-center text-sm text-ink-3">Nothing recorded yet.</li>}
      </ol>
    </section>
  );
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { CATEGORY_LABEL, clockTime } from '@/lib/format';
import type { PlanPayload, Recommendation, AgentRun } from '@/lib/types';
import { AgentInspector } from './AgentInspector';
import { AlertTriangle, Button, Details, Empty, Field, Notice, Status, inputClass } from './ui';

interface Props {
  plan: Recommendation<PlanPayload> | null;
  runs: AgentRun[];
  canAct: boolean;
  onDecide: (
    recId: string,
    decision: { action: 'approve' | 'edit' | 'reject'; review_notes?: string; missions?: Array<{ resource_id: string }> },
  ) => Promise<{ created: number; skipped: Array<{ resource: string; reason: string }> }>;
}

/** Step 2 content: the human approval gate for the OR-Tools plan. */
export function ApprovalGatePanel({ plan, runs, canAct, onDecide }: Props) {
  const missions = useMemo(() => plan?.payload.missions ?? [], [plan]);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; skipped: Array<{ resource: string; reason: string }> } | null>(null);

  useEffect(() => {
    setKeep(new Set(missions.map((m) => m.resource_id)));
    setRejecting(false);
    setReason('');
    setError(null);
    setResult(null);
    // Keyed on the plan id alone: background refreshes deliver the same plan as new objects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id]);

  if (!plan) {
    return <Empty>The plan matches verified resources to the districts that need them most. Nothing is sent until you approve it.</Empty>;
  }

  const p = plan.payload;
  const pending = plan.status === 'pending';
  const selectedCount = keep.size;

  async function approve() {
    setBusy('approve');
    setError(null);
    try {
      const all = selectedCount === missions.length;
      const r = await onDecide(
        plan!.id,
        all ? { action: 'approve' } : { action: 'edit', missions: missions.filter((m) => keep.has(m.resource_id)).map((m) => ({ resource_id: m.resource_id })) },
      );
      setResult(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not approve the plan.');
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    setBusy('reject');
    setError(null);
    try {
      await onDecide(plan!.id, { action: 'reject', review_notes: reason.trim() });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reject the plan.');
    } finally {
      setBusy(null);
    }
  }

  function toggle(id: string) {
    setKeep((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const list = (
    <fieldset>
      <legend className="sr-only">Proposed actions</legend>
        <ul className="divide-y divide-line rounded-md border border-line">
          {missions.map((m) => {
            const id = `keep-${m.resource_id}`;
            return (
              <li key={m.resource_id} className="flex items-start gap-3 px-3 py-2.5">
                {pending && canAct && (
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                    checked={keep.has(m.resource_id)}
                    onChange={() => toggle(m.resource_id)}
                  />
                )}
                <label htmlFor={pending && canAct ? id : undefined} className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium text-ink">{m.title}</span>
                  <span className="mt-0.5 block text-xs text-ink-3">
                    {CATEGORY_LABEL[m.category]} · {m.action_type === 'activate' ? 'opens in place' : `travels ${m.distance_km} km`} · deadline{' '}
                    {m.deadline_hours} h · {m.assigned_team}
                  </span>
                </label>
                {m.priority === 'urgent' && <Status tone="danger" icon={AlertTriangle}>Urgent</Status>}
              </li>
            );
          })}
        </ul>
    </fieldset>
  );

  return (
    <>
      <p className="text-ink">{p.summary}</p>
      {!pending && (
        <Notice tone={plan.status === 'rejected' ? 'warn' : 'ok'}>
          {plan.status === 'rejected' ? 'Rejected' : 'Approved'} {clockTime(plan.reviewed_at)}
          {plan.review_notes ? ` — “${plan.review_notes}”` : ''}
          {plan.status === 'edited' && p.edited_from ? ` · kept ${missions.length} of ${p.edited_from} actions` : ''}
        </Notice>
      )}
      {result && result.skipped.length > 0 && (
        <Notice tone="warn" title="Some actions were not sent">
          {result.skipped.map((s) => `${s.resource}: ${s.reason}`).join('; ')}
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}

      {!pending ? (
        <Details summary={`Show the ${missions.length} actions in this plan`}>{list}</Details>
      ) : (
        list
      )}


      {p.still_uncovered.length > 0 && (
        <p className="text-sm text-warn">No local resource can reach: {p.still_uncovered.join(', ')}. Outside support is needed.</p>
      )}

      {pending && canAct && (
        <div className="space-y-3 rounded-md bg-canvas p-3">
          {!rejecting ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={approve} busy={busy === 'approve'} disabled={selectedCount === 0}>
                Approve {selectedCount === missions.length ? 'all' : selectedCount} action{selectedCount === 1 ? '' : 's'}
              </Button>
              <Button variant="danger" onClick={() => setRejecting(true)}>
                Reject plan
              </Button>
              <span className="text-xs text-ink-3">Untick actions you do not want. Approved actions go to field teams.</span>
            </div>
          ) : (
            <div className="space-y-2">
              <Field label="Why are you rejecting this plan?">
                {(fp) => <input {...fp} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
              </Field>
              <div className="flex gap-2">
                <Button variant="danger" onClick={reject} busy={busy === 'reject'} disabled={reason.trim().length < 3}>
                  Confirm reject
                </Button>
                <Button onClick={() => setRejecting(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {(p.excluded.length > 0 || p.handoffs.length > 0) && (
        <Details summary={`Left out (${p.excluded.length}) and agency handoffs (${p.handoffs.length})`}>
          {p.excluded.length > 0 && (
            <ul className="mb-3 space-y-0.5 text-sm text-ink-2">
              {p.excluded.map((e) => (
                <li key={e.id}>
                  <span className="font-medium text-ink">{e.name}</span> — {e.reason_label}
                </li>
              ))}
            </ul>
          )}
          <ul className="space-y-0.5 text-sm text-ink-2">
            {p.handoffs.map((h, i) => (
              <li key={i}>
                <span className="font-medium text-ink">{h.department}:</span> {h.task}
              </li>
            ))}
          </ul>
        </Details>
      )}

      <AgentInspector runs={runs} />
    </>
  );
}

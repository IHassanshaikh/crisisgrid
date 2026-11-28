'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { MISSION_STATUS_LABEL, clockTime, num, timeAgo } from '@/lib/format';
import type { AdvisoryPayload, AgentRun, Recommendation, SitRep } from '@/lib/types';
import { AgentInspector } from './AgentInspector';
import { Button, Empty, Field, Notice, Stat, Status, cx, inputClass } from './ui';

/** Step 4 content: situation report. All lists come from the database. */
export function SitRepPanel({ sitrep, runs }: { sitrep: SitRep | null; runs: AgentRun[] }) {
  if (!sitrep) {
    return <Empty>The report lists verified completions, check-ins under review and districts still without cover.</Empty>;
  }
  const m = sitrep.metrics;
  return (
    <>
      <div>
        <p className="text-ink">{sitrep.summary}</p>
        <p className="mt-1 text-xs text-ink-3">
          {sitrep.summary_written_by === 'ai' ? 'Summary by AI; lists below come straight from the records' : 'Written by rules (AI not used)'} ·{' '}
          {timeAgo(sitrep.created_at)}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-4 rounded-md bg-canvas p-3 sm:grid-cols-4">
        <Stat label="Done and verified" value={`${m.completed} of ${m.total_missions}`} tone={m.completed ? 'ok' : undefined} />
        <Stat label="Need review" value={m.flagged} tone={m.flagged ? 'warn' : undefined} />
        <Stat label="Districts still uncovered" value={m.unresolved_districts} tone={m.unresolved_districts ? 'danger' : 'ok'} />
        <Stat label="Median time to complete" value={m.median_response_minutes == null ? '—' : `${m.median_response_minutes} min`} />
      </dl>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">Verified completions</h3>
          {sitrep.verified_completions.length ? (
            <ul className="mt-1 space-y-1 text-sm">
              {sitrep.verified_completions.map((c) => (
                <li key={c.id}>
                  <span className="text-ink">{c.title}</span> <span className="text-xs text-ink-3">— {c.verified_by}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-ink-3">None yet.</p>
          )}
        </div>
        <div>
          <h3 className="text-sm font-semibold text-ink">Still open</h3>
          {sitrep.flagged.length + sitrep.in_progress.length + sitrep.unresolved_needs.length ? (
            <ul className="mt-1 space-y-1 text-sm">
              {sitrep.flagged.map((f) => (
                <li key={f.id}>
                  <Status tone="warn">Review</Status> <span className="text-ink">{f.title}</span>{' '}
                  <span className="text-xs text-ink-3">— {f.issues.join(', ')}</span>
                </li>
              ))}
              {sitrep.in_progress.map((f) => (
                <li key={f.id}>
                  <span className="text-ink">{f.title}</span> <span className="text-xs text-ink-3">— {MISSION_STATUS_LABEL[f.status]}</span>
                </li>
              ))}
              {sitrep.unresolved_needs.map((u) => (
                <li key={u.district}>
                  <Status tone="danger">Uncovered</Status> <span className="text-ink">{u.district}</span>{' '}
                  <span className="text-xs text-ink-3">— {num(u.population)} people</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-ink-3">Nothing open.</p>
          )}
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-ink">Data limits</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
          {sitrep.data_quality_caveats.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
      <AgentInspector runs={runs} />
    </>
  );
}

/** Step 5 content: multilingual advisory draft, held until a coordinator releases it. */
export function AdvisoryPanel({
  advisory,
  runs,
  canAct,
  onDecide,
}: {
  advisory: Recommendation<AdvisoryPayload> | null;
  runs: AgentRun[];
  canAct: boolean;
  onDecide: (recId: string, decision: { action: 'approve' | 'reject'; review_notes?: string }) => Promise<unknown>;
}) {
  const drafts = advisory?.payload.drafts ?? [];
  const [active, setActive] = useState(0);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActive(0);
    setRejecting(false);
    setReason('');
  }, [advisory?.id]);

  if (!advisory) {
    return <Empty>Drafts a short public advisory with hazard-specific safety advice in English and local languages. Nothing is published without approval.</Empty>;
  }

  async function decide(action: 'approve' | 'reject') {
    setBusy(action);
    setError(null);
    try {
      await onDecide(advisory!.id, action === 'reject' ? { action, review_notes: reason.trim() } : { action });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the decision.');
    } finally {
      setBusy(null);
    }
  }

  function onTabKey(e: React.KeyboardEvent, i: number) {
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % drafts.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + drafts.length) % drafts.length;
    else return;
    e.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  const d = drafts[active];
  const pending = advisory.status === 'pending';
  return (
    <>
      {advisory.status === 'approved' && <Notice tone="ok">Released {clockTime(advisory.reviewed_at)}. (Drill: nothing was actually broadcast.)</Notice>}
      {advisory.status === 'rejected' && <Notice tone="warn">Rejected — “{advisory.review_notes}”. Draft a new one when ready.</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}

      <div role="tablist" aria-label="Advisory language" className="flex flex-wrap gap-1 border-b border-line">
        {drafts.map((x, i) => (
          <button
            key={x.lang}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            role="tab"
            id={`adv-tab-${x.lang}`}
            aria-selected={i === active}
            aria-controls="adv-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              i === active ? 'border-accent text-accent' : 'border-transparent text-ink-2 hover:text-ink',
            )}
          >
            {x.language}
          </button>
        ))}
      </div>
      {d && (
        <div id="adv-panel" role="tabpanel" aria-labelledby={`adv-tab-${d.lang}`}>
          <p lang={d.lang} dir={d.dir} className={cx('rounded-md border border-line bg-canvas p-4 text-base leading-relaxed text-ink', d.dir === 'rtl' && 'text-right')}>
            {d.text}
          </p>
          <p className="mt-1 text-xs text-ink-3">
            {d.source === 'template' ? 'Fixed safety template' : 'AI translation of the English text'} — {advisory.payload.review_note}
          </p>
        </div>
      )}
      {advisory.payload.notes.length > 0 && <p className="text-sm text-warn">{advisory.payload.notes.join(' ')}</p>}

      {pending && canAct && (
        <div className="space-y-3 rounded-md bg-canvas p-3">
          {!rejecting ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => decide('approve')} busy={busy === 'approve'}>
                Approve and release
              </Button>
              <Button variant="danger" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Field label="Why are you rejecting this draft?">
                {(fp) => <input {...fp} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
              </Field>
              <div className="flex gap-2">
                <Button variant="danger" onClick={() => decide('reject')} busy={busy === 'reject'} disabled={reason.trim().length < 3}>
                  Confirm reject
                </Button>
                <Button onClick={() => setRejecting(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <AgentInspector runs={runs} />
    </>
  );
}

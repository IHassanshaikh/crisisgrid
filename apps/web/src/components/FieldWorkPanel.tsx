'use client';

import React, { useState } from 'react';
import { ApiError } from '@/lib/api';
import { MISSION_STATUS_LABEL, dueIn } from '@/lib/format';
import type { Mission, MissionStatus } from '@/lib/types';
import { Button, Empty, Field, Notice, Status, inputClass, type Tone } from './ui';

export const MISSION_TONE: Record<MissionStatus, Tone> = {
  pending: 'neutral',
  accepted: 'info',
  en_route: 'info',
  arrived: 'info',
  completed: 'ok',
  flagged: 'warn',
};

function FlaggedReview({ mission, onReview }: { mission: Mission; onReview: Props['onReview'] }) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<'confirm' | 'reopen' | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function go(action: 'confirm' | 'reopen') {
    setBusy(action);
    setError(null);
    try {
      await onReview!(mission.id, action, notes.trim());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the decision.');
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="mt-2 space-y-2 rounded-md bg-warn-soft p-3">
      <p className="text-sm text-ink">
        <span className="font-medium">Problems with the check-in:</span> {mission.last_issues.join(', ') || 'unspecified'}
      </p>
      {mission.last_notes && <p className="text-sm text-ink-2">Team note: “{mission.last_notes}”</p>}
      {error && <Notice tone="danger">{error}</Notice>}
      <Field label="Your decision note" hint="Required. For example: “Confirmed by phone with site lead”.">
        {(p) => <input {...p} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => go('confirm')} busy={busy === 'confirm'} disabled={notes.trim().length < 5}>
          Accept as done
        </Button>
        <Button size="sm" onClick={() => go('reopen')} busy={busy === 'reopen'} disabled={notes.trim().length < 5}>
          Ask team to check in again
        </Button>
      </div>
    </div>
  );
}

interface Props {
  missions: Mission[];
  canAct: boolean;
  onReview?: (missionId: string, action: 'confirm' | 'reopen', notes: string) => Promise<void>;
}

/** Step 3 content: what field teams are doing, and check-ins that need a decision. */
export function FieldWorkPanel({ missions, canAct, onReview }: Props) {
  if (!missions.length) {
    return <Empty>Approved actions appear here. Field teams update them from the Field app and close them with an on-site check-in.</Empty>;
  }
  const showCodes = missions.some((m) => m.check_in_code);
  return (
    <>
      {showCodes && (
        <p className="text-sm text-ink-2">
          Give each site its <strong>check-in code</strong> (printed or by phone). Teams enter it on arrival; it is never shown in the field app.
        </p>
      )}
      <ul className="divide-y divide-line rounded-md border border-line">
        {missions.map((m) => {
          const due = dueIn(m.deadline);
          const open = m.status !== 'completed';
          return (
            <li key={m.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{m.title}</p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    {m.assigned_team}
                    {open && (
                      <>
                        {' · '}
                        <span className={due.overdue ? 'font-semibold text-danger' : undefined}>{due.text}</span>
                      </>
                    )}
                    {m.check_in_code && (
                      <>
                        {' · '}Code <code className="rounded bg-neutral-soft px-1 font-mono text-ink">{m.check_in_code}</code>
                      </>
                    )}
                  </p>
                </div>
                <Status tone={MISSION_TONE[m.status]}>{MISSION_STATUS_LABEL[m.status]}</Status>
              </div>
              {m.status === 'flagged' && canAct && onReview && <FlaggedReview mission={m} onReview={onReview} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

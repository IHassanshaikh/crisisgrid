'use client';

import React from 'react';
import { Check } from 'lucide-react';
import type { Overview } from '@/lib/types';
import { cx } from './ui';

export type StepId = 'assess' | 'plan' | 'field' | 'report' | 'advisory';
export type StepState = 'todo' | 'action' | 'waiting' | 'done';

export interface StepInfo {
  id: StepId;
  number: number;
  title: string;
  state: StepState;
  status: string;
}

/** Works out, from the incident overview, where each step stands and what it is waiting for. */
export function computeSteps(o: Overview | null): StepInfo[] {
  const missions = o?.missions ?? [];
  const done = missions.filter((m) => m.status === 'completed').length;
  const flagged = missions.filter((m) => m.status === 'flagged').length;
  const plan = o?.plan;
  const adv = o?.advisory;

  const assess: StepInfo = o?.assessment
    ? { id: 'assess', number: 1, title: 'Assess', state: 'done', status: `${o.assessment.districts_with_gap} of ${o.assessment.districts_affected} districts uncovered` }
    : { id: 'assess', number: 1, title: 'Assess', state: 'action', status: 'Not run yet' };

  let planStep: StepInfo;
  if (!plan) planStep = { id: 'plan', number: 2, title: 'Plan', state: o?.assessment ? 'action' : 'todo', status: 'No plan yet' };
  else if (plan.status === 'pending') planStep = { id: 'plan', number: 2, title: 'Plan', state: 'action', status: 'Waiting for your approval' };
  else if (plan.status === 'rejected') planStep = { id: 'plan', number: 2, title: 'Plan', state: 'action', status: 'Rejected — propose a new plan' };
  else planStep = { id: 'plan', number: 2, title: 'Plan', state: 'done', status: `Approved · ${plan.payload.missions?.length ?? 0} actions` };

  let field: StepInfo;
  if (!missions.length) field = { id: 'field', number: 3, title: 'Field work', state: 'todo', status: 'Nothing sent out yet' };
  else if (flagged) field = { id: 'field', number: 3, title: 'Field work', state: 'action', status: `${flagged} check-in${flagged > 1 ? 's' : ''} to review` };
  else if (done === missions.length) field = { id: 'field', number: 3, title: 'Field work', state: 'done', status: `All ${done} done` };
  else field = { id: 'field', number: 3, title: 'Field work', state: 'waiting', status: `${done} of ${missions.length} done` };

  const report: StepInfo = o?.sitrep
    ? { id: 'report', number: 4, title: 'Report', state: 'done', status: 'Report ready' }
    : { id: 'report', number: 4, title: 'Report', state: missions.length ? 'action' : 'todo', status: 'Not generated' };

  let advisory: StepInfo;
  if (!adv) advisory = { id: 'advisory', number: 5, title: 'Public advisory', state: o?.assessment ? 'action' : 'todo', status: 'Not drafted' };
  else if (adv.status === 'pending') advisory = { id: 'advisory', number: 5, title: 'Public advisory', state: 'action', status: 'Draft waiting for approval' };
  else if (adv.status === 'approved') advisory = { id: 'advisory', number: 5, title: 'Public advisory', state: 'done', status: 'Released' };
  else advisory = { id: 'advisory', number: 5, title: 'Public advisory', state: 'action', status: 'Rejected — draft again' };

  return [assess, planStep, field, report, advisory];
}

const STATE_TEXT: Record<StepState, string> = {
  todo: 'not started',
  action: 'needs action',
  waiting: 'in progress',
  done: 'done',
};

/** Five-step progress strip. Each step links to its section below. */
export function WorkflowBar({ steps }: { steps: StepInfo[] }) {
  return (
    <nav aria-label="Response steps">
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        {steps.map((s) => (
          <li key={s.id}>
            <a
              href={`#step-${s.id}`}
              className={cx(
                'flex h-full items-start gap-2.5 rounded-lg border px-3 py-2.5',
                s.state === 'action' && 'border-accent bg-accent-soft',
                s.state === 'done' && 'border-line bg-surface',
                s.state === 'waiting' && 'border-line bg-surface',
                s.state === 'todo' && 'border-dashed border-line-strong bg-transparent',
              )}
            >
              <span
                aria-hidden
                className={cx(
                  'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  s.state === 'done' ? 'bg-ok text-white' : s.state === 'action' ? 'bg-accent text-white' : 'bg-neutral-soft text-ink-2',
                )}
              >
                {s.state === 'done' ? <Check className="h-3.5 w-3.5" /> : s.number}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{s.title}</span>
                <span className="block text-xs text-ink-2">{s.status}</span>
                <span className="sr-only">Step {s.number}, {STATE_TEXT[s.state]}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Card wrapper for one step on the response screen. */
export function StepSection({
  step,
  action,
  children,
}: {
  step: StepInfo;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const headingId = `step-${step.id}-heading`;
  return (
    <section id={`step-${step.id}`} aria-labelledby={headingId} className="scroll-mt-4 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-base font-semibold text-ink">
            <span className="text-ink-3">{step.number}.</span> {step.title}
          </h2>
          <p className="text-sm text-ink-2">{step.status}</p>
        </div>
        {action}
      </div>
      <div className="space-y-4 px-4 py-4">{children}</div>
    </section>
  );
}

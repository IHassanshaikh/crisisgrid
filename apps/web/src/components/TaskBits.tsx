import React from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, CircleDashed, Eye, Flame, Loader, Minus } from 'lucide-react';
import { PRIORITY_LABEL, TASK_STATUS_LABEL } from '@/lib/format';
import type { TaskPriority, TaskStatus } from '@/lib/types';
import { cx } from './ui';

const STATUS_STYLE: Record<TaskStatus, { cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  pending: { cls: 'bg-neutral-soft text-ink-2', icon: CircleDashed },
  in_progress: { cls: 'bg-accent-soft text-accent', icon: Loader },
  under_review: { cls: 'bg-[#f4eaf8] text-[#6b2186]', icon: Eye },
  completed: { cls: 'bg-ok-soft text-ok', icon: CheckCircle2 },
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', s.cls)}>
      <s.icon className="h-3.5 w-3.5" aria-hidden />
      {TASK_STATUS_LABEL[status]}
    </span>
  );
}

const PRIORITY_STYLE: Record<TaskPriority, { cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  low: { cls: 'text-ink-3', icon: ArrowDown },
  medium: { cls: 'text-ink-2', icon: Minus },
  high: { cls: 'text-warn', icon: ArrowUp },
  urgent: { cls: 'text-danger', icon: Flame },
};

export function PriorityBadge({ priority }: { priority: TaskPriority | 'low' | 'medium' | 'high' }) {
  const p = PRIORITY_STYLE[priority];
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold', p.cls)}>
      <p.icon className="h-3.5 w-3.5" aria-hidden />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx('flex items-center gap-2', className)}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft" aria-hidden>
        <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${value}%` }} />
      </span>
      <span className="tabular w-9 text-right text-xs text-ink-3">{value}%</span>
    </span>
  );
}

/** "Due in 3 h", "2 days overdue", or the date — always with a word, not only colour. */
export function DueLabel({ iso, done }: { iso: string | null; done?: boolean }) {
  if (!iso) return <span className="text-xs text-ink-3">No deadline</span>;
  const mins = Math.round((Date.parse(iso) - Date.now()) / 60000);
  const date = new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  if (done) return <span className="text-xs text-ink-3">Due {date}</span>;
  if (mins < 0) {
    const late = Math.abs(mins);
    const txt = late < 60 ? `${late} min` : late < 2880 ? `${Math.round(late / 60)} h` : `${Math.round(late / 1440)} days`;
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
        {txt} overdue
      </span>
    );
  }
  const txt = mins < 60 ? `${mins} min` : mins < 2880 ? `${Math.round(mins / 60)} h` : `${Math.round(mins / 1440)} days`;
  return <span className={cx('text-xs', mins < 1440 ? 'font-semibold text-warn' : 'text-ink-2')}>Due in {txt} · {date}</span>;
}

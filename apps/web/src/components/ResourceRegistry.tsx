'use client';

import React, { useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { CATEGORY_LABEL, RESOURCE_STATUS_LABEL, num, timeAgo } from '@/lib/format';
import type { Resource, ResourceCategory, ResourceStatus } from '@/lib/types';
import { Button, Field, Notice, Status, inputClass, type Tone } from './ui';

const STATUS_TONE: Record<ResourceStatus, Tone> = { available: 'ok', limited: 'warn', unavailable: 'danger', unknown: 'neutral' };

export function VerifyForm({
  resource,
  onSave,
  onCancel,
}: {
  resource: Resource;
  onSave: (id: string, status: ResourceStatus, capacity: number | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [status, setStatus] = useState<ResourceStatus>(resource.status === 'unknown' ? 'available' : resource.status);
  const [capacity, setCapacity] = useState(resource.capacity_available != null ? String(resource.capacity_available) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasTotal = resource.capacity_total != null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(resource.id, status, hasTotal && capacity !== '' ? Number(capacity) : null);
      onCancel();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-2 space-y-2 rounded-md bg-canvas p-3" aria-label={`Update ${resource.name}`}>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Status now">
          {(p) => (
            <select {...p} className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as ResourceStatus)}>
              {(['available', 'limited', 'unavailable'] as const).map((s) => (
                <option key={s} value={s}>{RESOURCE_STATUS_LABEL[s]}</option>
              ))}
            </select>
          )}
        </Field>
        {hasTotal && status !== 'unavailable' && (
          <Field label={`Available (of ${num(resource.capacity_total)} ${resource.capacity_unit ?? ''})`}>
            {(p) => (
              <input
                {...p}
                className={inputClass}
                type="number"
                min={0}
                max={resource.capacity_total ?? undefined}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            )}
          </Field>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" busy={busy}>Save check</Button>
        <Button size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

export function ResourceRegistry({
  resources,
  canVerify,
  onVerify,
}: {
  resources: Resource[];
  canVerify: boolean;
  onVerify: (id: string, status: ResourceStatus, capacity: number | null) => Promise<void>;
}) {
  const [category, setCategory] = useState<'' | ResourceCategory>('');
  const [onlyStale, setOnlyStale] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const rows = useMemo(
    () => resources.filter((r) => (!category || r.category === category) && (!onlyStale || !r.is_usable)),
    [resources, category, onlyStale],
  );
  const needCheck = resources.filter((r) => !r.is_usable).length;

  return (
    <section aria-labelledby="res-heading" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 id="res-heading" className="text-base font-semibold text-ink">Resources</h2>
          <p className="text-sm text-ink-2">
            {resources.length} total · {needCheck} need a fresh check (older than 24 h or status unknown)
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Type">
            {(p) => (
              <select {...p} className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as ResourceCategory | '')}>
                <option value="">All types</option>
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            )}
          </Field>
          <label className="flex h-10 items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="h-4 w-4" checked={onlyStale} onChange={(e) => setOnlyStale(e.target.checked)} />
            Only needing a check
          </label>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{r.name}</p>
                <p className="text-xs text-ink-3">
                  {CATEGORY_LABEL[r.category]} · {r.district_name ?? 'No district'}
                  {r.capacity_total != null && ` · ${num(r.capacity_available)} of ${num(r.capacity_total)} ${r.capacity_unit ?? ''} free`}
                  {' · '}
                  <span className={r.is_stale ? 'font-semibold text-warn' : undefined}>checked {timeAgo(r.last_verified_at)}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Status tone={r.is_stale ? 'warn' : STATUS_TONE[r.status]}>{r.is_stale ? 'Needs check' : RESOURCE_STATUS_LABEL[r.status]}</Status>
                {canVerify && editing !== r.id && (
                  <Button size="sm" onClick={() => setEditing(r.id)} aria-label={`Update ${r.name}`}>
                    Update
                  </Button>
                )}
              </div>
            </div>
            {editing === r.id && <VerifyForm resource={r} onSave={onVerify} onCancel={() => setEditing(null)} />}
          </li>
        ))}
        {!rows.length && <li className="px-4 py-6 text-center text-sm text-ink-3">No resources match.</li>}
      </ul>
    </section>
  );
}

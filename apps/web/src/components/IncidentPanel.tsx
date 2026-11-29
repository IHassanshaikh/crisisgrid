'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { ApiError, fieldErrors } from '@/lib/api';
import { COUNTRY_LABEL, HAZARD_LABEL, SEVERITY_LABEL } from '@/lib/format';
import type { CountryCode, HazardType, Incident, NewIncident, Severity } from '@/lib/types';
import { Button, Field, Notice, Status, cx, inputClass } from './ui';

interface Props {
  incidents: Incident[];
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (id: string) => void;
  onCreate: (payload: NewIncident) => Promise<void>;
}

const PROVINCES: Record<CountryCode, string[]> = {
  PK: ['Sindh', 'Punjab', 'KP', 'Balochistan', 'ICT', 'GB', 'AJK'],
  IN: ['Rajasthan', 'Odisha', 'Gujarat', 'Maharashtra', 'Delhi', 'Tamil Nadu', 'West Bengal', 'Bihar', 'Assam', 'Uttar Pradesh'],
};

function NewIncidentForm({ onCreate, onCancel }: { onCreate: Props['onCreate']; onCancel: () => void }) {
  const [form, setForm] = useState({
    title: '',
    country_code: 'PK' as CountryCode,
    admin_level_1: 'Sindh',
    hazard_type: 'heatwave' as HazardType,
    severity: 'high' as Severity,
    lat: '',
    lon: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.title.trim().length < 3) errs.title = 'Give the incident a short name.';
    const lat = Number(form.lat);
    const lon = Number(form.lon);
    if (!form.lat || Number.isNaN(lat) || lat < -90 || lat > 90) errs.lat = 'Enter a latitude, e.g. 24.86';
    if (!form.lon || Number.isNaN(lon) || lon < -180 || lon > 180) errs.lon = 'Enter a longitude, e.g. 67.01';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setServerError(null);
    try {
      await onCreate({
        title: form.title.trim(),
        country_code: form.country_code,
        admin_level_1: form.admin_level_1.trim(),
        hazard_type: form.hazard_type,
        severity: form.severity,
        lat,
        lon,
      });
      onCancel();
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      setServerError(fields.lat ?? (err instanceof ApiError ? err.message : 'Could not create the incident.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-line p-3" aria-label="New drill incident" noValidate>
      <p className="text-xs text-ink-3">New incidents are always drills in this version.</p>
      {serverError && <Notice tone="danger">{serverError}</Notice>}
      <Field label="Name" error={errors.title}>
        {(p) => <input {...p} className={inputClass} value={form.title} maxLength={120} onChange={set('title')} placeholder="e.g. Hyderabad heatwave" />}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Hazard">
          {(p) => (
            <select {...p} className={inputClass} value={form.hazard_type} onChange={set('hazard_type')}>
              {Object.entries(HAZARD_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Severity">
          {(p) => (
            <select {...p} className={inputClass} value={form.severity} onChange={set('severity')}>
              {Object.entries(SEVERITY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Country">
          {(p) => (
            <select
              {...p}
              className={inputClass}
              value={form.country_code}
              onChange={(e) => {
                const c = e.target.value as CountryCode;
                setForm((f) => ({ ...f, country_code: c, admin_level_1: PROVINCES[c][0] }));
              }}
            >
              <option value="PK">Pakistan</option>
              <option value="IN">India</option>
            </select>
          )}
        </Field>
        <Field label="Province / state">
          {(p) => (
            <select {...p} className={inputClass} value={form.admin_level_1} onChange={set('admin_level_1')}>
              {PROVINCES[form.country_code].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Latitude" error={errors.lat}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={form.lat} onChange={set('lat')} placeholder="24.86" />}
        </Field>
        <Field label="Longitude" error={errors.lon}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={form.lon} onChange={set('lon')} placeholder="67.01" />}
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" busy={busy}>Create drill</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

export function IncidentPanel({ incidents, selectedId, canCreate, onSelect, onCreate }: Props) {
  const [creating, setCreating] = useState(false);
  return (
    <section aria-labelledby="incidents-heading" className="rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between px-3 py-2.5">
        <h2 id="incidents-heading" className="text-sm font-semibold text-ink">Incidents</h2>
        {canCreate && !creating && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" aria-hidden /> New
          </Button>
        )}
      </div>
      {creating && <NewIncidentForm onCreate={onCreate} onCancel={() => setCreating(false)} />}
      <ul className="border-t border-line">
        {incidents.map((inc) => {
          const selected = inc.id === selectedId;
          const toReview = (inc.pending_reviews ?? 0) + (inc.flagged_missions ?? 0);
          return (
            <li key={inc.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => onSelect(inc.id)}
                aria-current={selected ? 'true' : undefined}
                className={cx(
                  'w-full px-3 py-2.5 text-left',
                  selected ? 'bg-accent-soft' : 'hover:bg-neutral-soft',
                )}
              >
                <span className={cx('block text-sm font-medium', selected ? 'text-accent' : 'text-ink')}>{inc.title}</span>
                <span className="mt-0.5 block text-xs text-ink-3">
                  {HAZARD_LABEL[inc.hazard_type]} · {SEVERITY_LABEL[inc.severity]} · {inc.admin_level_1}, {COUNTRY_LABEL[inc.country_code]}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {inc.status === 'closed' && <Status tone="neutral">Closed</Status>}
                  {toReview > 0 && <Status tone="warn">{toReview} to review</Status>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

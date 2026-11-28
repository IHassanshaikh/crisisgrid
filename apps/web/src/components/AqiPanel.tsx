'use client';

import React from 'react';
import { type AqiDistrict, ageLabel, isHarmful, shortLabel } from '@/lib/aqi';
import { AqiChip } from './AqiHighlight';

/** Live air quality for the districts in the selected incident's area. */
export function AqiPanel({ districts, error }: { districts: AqiDistrict[]; error: string | null }) {
  const rows = [...districts].sort((a, b) => (b.reading.aqi ?? -1) - (a.reading.aqi ?? -1));
  const harmful = rows.filter((d) => isHarmful(d.reading.category));

  return (
    <section aria-labelledby="aqi-area" className="rounded-lg border border-line bg-surface">
      <h2 id="aqi-area" className="border-b border-line px-4 py-2.5 text-sm font-semibold text-ink">
        Air quality in this area
      </h2>
      {error && <p className="px-4 py-3 text-sm text-ink-3">Cannot load readings: {error}</p>}
      {!error && rows.length === 0 && <p className="px-4 py-3 text-sm text-ink-3">Loading…</p>}
      {harmful.length > 0 && (
        <p className="border-b border-line bg-danger-soft px-4 py-2 text-sm text-danger">
          {harmful.length === 1 ? `${harmful[0].name} has` : `${harmful.length} districts have`} unhealthy air. Add this to the
          public advisory.
        </p>
      )}
      <ul className="divide-y divide-line">
        {rows.map((d) => {
          const r = d.reading;
          const far = r.station_distance_km !== null && r.station_distance_km > 25;
          return (
            <li key={d.id} className="flex items-center gap-3 px-4 py-2">
              <AqiChip aqi={r.aqi} category={r.category} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{d.name}</p>
                <p className="truncate text-xs text-ink-2">
                  {shortLabel(r.category)}
                  {r.observed_at && ` · ${ageLabel(r.observed_at)}`}
                </p>
                {far && (
                  <p className="text-xs text-warn">
                    Nearest station is {Math.round(r.station_distance_km!)} km away. The reading may not match this district.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

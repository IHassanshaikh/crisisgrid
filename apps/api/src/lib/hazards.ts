import type { Row } from '../db';
import { HAZARDS_JSON } from '../generated/assets';

export interface CategoryRule {
  label: string;
  mobility: 'fixed' | 'mobile';
  service_radius_km?: number;
  max_dispatch_km?: number;
  unit: string;
}
export interface HazardRule {
  label: string;
  impact_radius_km: number;
  coverage: { categories: string[]; radius_km: number; label: string };
  needs: string[];
}
export interface Rules {
  staleness_hours: number;
  categories: Record<string, CategoryRule>;
  hazards: Record<string, HazardRule>;
  evidence: { max_gps_offset_km: { activate: number; dispatch: number }; min_notes_chars: number };
}

/** Shared with the Python agents: config/hazards.json (embedded at build time, see scripts/embed-assets.mjs). */
export const rules: Rules = JSON.parse(HAZARDS_JSON);

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function ageHours(iso: unknown): number | null {
  if (typeof iso !== 'string' || !iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.max(0, (Date.now() - t) / 3600_000);
}

export interface AnnotatedFields {
  age_hours: number | null;
  is_stale: boolean;
  is_usable: boolean;
  category_label: string;
}

export function annotateResource(r: Row): Row & AnnotatedFields {
  const age = ageHours(r.last_verified_at);
  const isStale = age === null || age > rules.staleness_hours;
  return {
    ...r,
    age_hours: age === null ? null : Math.round(age * 10) / 10,
    is_stale: isStale,
    is_usable: !isStale && (r.status === 'available' || r.status === 'limited'),
    category_label: rules.categories[String(r.category)]?.label ?? String(r.category),
  };
}

export type AnnotatedResource = Row & AnnotatedFields;

/** Same rule as services/agents/app/tools/db_tools.py:district_coverage */
export function districtCoverage(
  districts: Row[],
  resources: AnnotatedResource[],
  hazardType: string,
): Array<Row & { covering_count: number; has_gap: boolean; nearest_cover_km: number | null }> {
  const hz = rules.hazards[hazardType] ?? rules.hazards.heatwave;
  const cats = new Set(hz.coverage.categories);
  const covering = resources.filter((r) => cats.has(String(r.category)) && r.is_usable);
  return districts.map((d) => {
    const dLat = Number(d.centroid_lat);
    const dLon = Number(d.centroid_lon);
    const dists = covering
      .map((r) => ({ r, km: haversineKm(dLat, dLon, Number(r.lat), Number(r.lon)) }))
      .filter(({ r, km }) => r.district_id === d.id || km <= hz.coverage.radius_km)
      .map(({ km }) => km);
    return {
      ...d,
      covering_count: dists.length,
      has_gap: dists.length === 0,
      nearest_cover_km: dists.length ? Math.round(Math.min(...dists) * 10) / 10 : null,
    };
  });
}

export const COUNTRY_BOUNDS = {
  PK: { minLat: 23.5, maxLat: 37.2, minLon: 60.8, maxLon: 77.9 },
  IN: { minLat: 6.5, maxLat: 37.2, minLon: 68.0, maxLon: 97.5 },
} as const;

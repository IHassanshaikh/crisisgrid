'use client';

import dynamic from 'next/dynamic';
import type { DistrictCoverage, Incident, Resource } from '@/lib/types';
import type { AqiDistrict } from '@/lib/aqi';

const CrisisMapInner = dynamic(() => import('./CrisisMapInner'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] items-center justify-center rounded-lg border border-line bg-canvas text-sm text-ink-3">Loading map…</div>
  ),
});

export interface CrisisMapProps {
  incident: Incident | null;
  districts: DistrictCoverage[];
  resources: Resource[];
  coverageLabel: string;
  /** Live air-quality readings; markers are drawn at the monitoring stations. */
  aqi?: AqiDistrict[];
  showAqi?: boolean;
}

export function CrisisMap(props: CrisisMapProps) {
  return <CrisisMapInner {...props} />;
}

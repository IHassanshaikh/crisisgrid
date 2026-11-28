'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export type AqiCategory = 'good' | 'moderate' | 'sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous' | 'unknown';

export interface AqiReading {
  aqi: number | null;
  category: AqiCategory;
  dominant_pollutant: string | null;
  pm25: number | null;
  pm10: number | null;
  temp_c: number | null;
  humidity: number | null;
  station_name: string | null;
  station_lat: number | null;
  station_lon: number | null;
  station_distance_km: number | null;
  observed_at: string | null;
  stale: boolean;
  forecast_pm25: Array<{ day: string; pm25_avg: number; pm25_max: number }>;
  error: string | null;
}

export interface AqiSource {
  name: string;
  url: string;
  scale: string;
}

export interface AqiCity {
  id: string;
  name: string;
  country_code: 'IN' | 'PK';
  region: string;
  reading: AqiReading;
}

export interface AqiDistrict {
  id: string;
  name: string;
  country_code: 'IN' | 'PK';
  admin_level_1: string;
  centroid_lat: number;
  centroid_lon: number;
  reading: AqiReading;
}

export interface AqiCitiesResponse {
  configured: boolean;
  source: AqiSource;
  fetched_at: string;
  cities: AqiCity[];
}

export interface AqiDistrictsResponse {
  configured: boolean;
  source: AqiSource;
  fetched_at: string;
  districts: AqiDistrict[];
}

/**
 * US EPA AQI bands. `fg` is the text colour to use on top of `color`
 * (dark text on the light bands, white on the dark ones) so every chip passes contrast.
 */
export const AQI_META: Record<AqiCategory, { label: string; short?: string; color: string; fg: string; soft: string; advice: string }> = {
  good: { label: 'Good', color: '#00a65a', fg: '#04281a', soft: '#e7f7ef', advice: 'Air is fine for everyone.' },
  moderate: {
    label: 'Moderate',
    color: '#f5c400',
    fg: '#3d3100',
    soft: '#fff9db',
    advice: 'Very sensitive people should cut down long outdoor effort.',
  },
  sensitive: {
    label: 'Unhealthy for sensitive groups',
    short: 'Sensitive groups at risk',
    color: '#ff8a00',
    fg: '#3d2000',
    soft: '#fff1e0',
    advice: 'Children, older people and anyone with asthma or heart disease should limit time outdoors.',
  },
  unhealthy: {
    label: 'Unhealthy',
    color: '#d6202f',
    fg: '#ffffff',
    soft: '#fdeaec',
    advice: 'Everyone should cut outdoor activity. Sensitive groups should stay indoors.',
  },
  very_unhealthy: {
    label: 'Very unhealthy',
    color: '#7b2a9b',
    fg: '#ffffff',
    soft: '#f4eaf8',
    advice: 'Avoid outdoor activity. Wear an N95 mask if you must go out.',
  },
  hazardous: {
    label: 'Hazardous',
    color: '#7e0023',
    fg: '#ffffff',
    soft: '#f9e6ea',
    advice: 'Health emergency. Stay indoors with windows shut; use air purifiers if available.',
  },
  unknown: { label: 'No reading', color: '#8a94a0', fg: '#ffffff', soft: '#eef0f3', advice: 'No current reading from a nearby station.' },
};

export const AQI_BANDS: AqiCategory[] = ['good', 'moderate', 'sensitive', 'unhealthy', 'very_unhealthy', 'hazardous'];

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Label that fits in a small tile. */
export const shortLabel = (c: AqiCategory) => AQI_META[c].short ?? AQI_META[c].label;

/** Categories that should be called out as a public-health problem. */
export const isHarmful = (c: AqiCategory) => c === 'unhealthy' || c === 'very_unhealthy' || c === 'hazardous';

export function ageLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return 'time unknown';
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** Compare tomorrow's forecast PM2.5 daily average to today's. */
export function pm25Trend(r: AqiReading): 'worse' | 'better' | 'same' | null {
  const [today, tomorrow] = r.forecast_pm25;
  if (!today || !tomorrow) return null;
  const diff = tomorrow.pm25_avg - today.pm25_avg;
  if (Math.abs(diff) < 10) return 'same';
  return diff > 0 ? 'worse' : 'better';
}

const REFRESH_MS = 15 * 60 * 1000;

function usePolling<T>(load: () => Promise<T>, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load air quality.');
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [reload, enabled]);

  return { data, error, loading, reload };
}

export function useCityAqi() {
  return usePolling(api.aqiCities);
}

export function useDistrictAqi(country: 'IN' | 'PK' | undefined) {
  const load = useCallback(() => api.aqiDistricts(country), [country]);
  return usePolling(load, Boolean(country));
}

/**
 * Live air quality from the World Air Quality Index project (aqicn.org).
 *
 * - Readings are looked up by coordinates, so each city or district gets its
 *   nearest monitoring station, and we report how far away that station is.
 * - Values use the US EPA AQI scale (what aqicn.org publishes), not India's NAQI.
 * - The token stays on the server. Results are cached for 15 minutes.
 */
import { config } from '../config';

export type AqiCategory = 'good' | 'moderate' | 'sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous' | 'unknown';

export interface AqiForecastDay {
  day: string;
  pm25_avg: number;
  pm25_max: number;
}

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
  /** Distance from the requested point to the station that produced the reading. */
  station_distance_km: number | null;
  observed_at: string | null;
  /** True when the station has not reported for more than 3 hours. */
  stale: boolean;
  forecast_pm25: AqiForecastDay[];
  error: string | null;
}

export const AQI_STALE_HOURS = 3;
const CACHE_MS = 15 * 60 * 1000;

export function aqiCategory(aqi: number | null): AqiCategory {
  if (aqi === null || Number.isNaN(aqi)) return 'unknown';
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'moderate';
  if (aqi <= 150) return 'sensitive';
  if (aqi <= 200) return 'unhealthy';
  if (aqi <= 300) return 'very_unhealthy';
  return 'hazardous';
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function empty(error: string): AqiReading {
  return {
    aqi: null,
    category: 'unknown',
    dominant_pollutant: null,
    pm25: null,
    pm10: null,
    temp_c: null,
    humidity: null,
    station_name: null,
    station_lat: null,
    station_lon: null,
    station_distance_km: null,
    observed_at: null,
    stale: false,
    forecast_pm25: [],
    error,
  };
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

interface WaqiFeed {
  status: string;
  data?: {
    aqi?: number | string;
    dominentpol?: string;
    iaqi?: Record<string, { v?: number }>;
    city?: { name?: string; geo?: [number, number] };
    time?: { iso?: string };
    forecast?: { daily?: { pm25?: Array<{ day: string; avg: number; max: number }> } };
  } | string;
}

/** Turn one aqicn.org feed response into a reading. Exported for tests. */
export function parseFeed(json: WaqiFeed, lat: number, lon: number, now = Date.now()): AqiReading {
  if (json.status !== 'ok' || !json.data || typeof json.data === 'string') {
    return empty(typeof json.data === 'string' ? json.data : 'No reading available.');
  }
  const d = json.data;
  const aqi = num(typeof d.aqi === 'string' ? Number(d.aqi) : d.aqi);
  const geo = Array.isArray(d.city?.geo) ? d.city!.geo : null;
  const stationLat = geo ? num(Number(geo[0])) : null;
  const stationLon = geo ? num(Number(geo[1])) : null;
  const observed = d.time?.iso ?? null;
  const ageH = observed ? (now - new Date(observed).getTime()) / 3_600_000 : null;
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    aqi,
    category: aqiCategory(aqi),
    dominant_pollutant: d.dominentpol ?? null,
    pm25: num(d.iaqi?.pm25?.v),
    pm10: num(d.iaqi?.pm10?.v),
    temp_c: num(d.iaqi?.t?.v),
    humidity: num(d.iaqi?.h?.v),
    station_name: d.city?.name ?? null,
    station_lat: stationLat,
    station_lon: stationLon,
    station_distance_km:
      stationLat !== null && stationLon !== null ? Math.round(haversineKm(lat, lon, stationLat, stationLon) * 10) / 10 : null,
    observed_at: observed,
    stale: ageH !== null && ageH > AQI_STALE_HOURS,
    forecast_pm25: (d.forecast?.daily?.pm25 ?? [])
      .filter((f) => f.day >= today)
      .slice(0, 4)
      .map((f) => ({ day: f.day, pm25_avg: f.avg, pm25_max: f.max })),
    error: aqi === null ? 'This station has no current reading.' : null,
  };
}

const cache = new Map<string, { at: number; value: AqiReading }>();

export function clearAqiCache() {
  cache.clear();
}

export function aqiConfigured(): boolean {
  return Boolean(config.aqiToken);
}

interface WaqiBoundsStation {
  uid: number;
  aqi: string | number;
  lat: number;
  lon: number;
  station?: { name?: string; time?: string };
}

/** Search boxes around the point, in degrees (about 55 km, then about 110 km). */
const SEARCH_BOXES = [0.5, 1.0];

async function waqiJson<T>(path: string): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${config.aqiBaseUrl}${path}${sep}token=${encodeURIComponent(config.aqiToken)}`, {
    signal: AbortSignal.timeout(8000),
  });
  return (await res.json()) as T;
}

/**
 * Pick the station for a point. Exported for tests.
 * Only stations with a numeric reading count. Among those, fresh readings win, then the nearest.
 */
export function pickStation(stations: WaqiBoundsStation[], lat: number, lon: number, now = Date.now()) {
  const scored = stations
    .map((s) => ({ s, aqi: num(Number(s.aqi)), km: haversineKm(lat, lon, s.lat, s.lon) }))
    .filter((x) => x.aqi !== null && String(x.s.aqi).trim() !== '')
    .map((x) => {
      const t = x.s.station?.time ? new Date(x.s.station.time).getTime() : NaN;
      const fresh = Number.isFinite(t) && (now - t) / 3_600_000 <= AQI_STALE_HOURS;
      return { ...x, fresh };
    })
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.km - b.km);
  return scored[0]?.s ?? null;
}

/**
 * Nearest station with a reading. aqicn.org's `feed/geo:` lookup is not used: it
 * has returned a Delhi station for Karachi and Mumbai. Instead we list the stations
 * inside a box around the point and fetch the chosen station's own feed.
 */
async function lookup(lat: number, lon: number): Promise<AqiReading> {
  let sawStations = false;
  for (const d of SEARCH_BOXES) {
    const box = [lat - d, lon - d, lat + d, lon + d].map((v) => v.toFixed(4)).join(',');
    const list = await waqiJson<{ status: string; data?: WaqiBoundsStation[] | string }>(
      `/v2/map/bounds?latlng=${box}&networks=all`,
    );
    if (list.status !== 'ok' || !Array.isArray(list.data)) {
      return empty(typeof list.data === 'string' ? list.data : 'No reading available.');
    }
    sawStations ||= list.data.length > 0;
    const station = pickStation(list.data, lat, lon);
    if (!station) {
      // The list often shows "-" for stations that have stopped updating (Indian CPCB
      // stations do this for hours at a time). Their own feeds still carry the last
      // reading: use the nearest one that has a value. It is marked stale if old.
      const nearest = [...list.data]
        .sort((a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon))
        .slice(0, 3);
      for (const s of nearest) {
        const r = parseFeed(await waqiJson<WaqiFeed>(`/feed/@${s.uid}/`), lat, lon);
        if (r.aqi !== null) return r;
      }
      continue;
    }

    const reading = parseFeed(await waqiJson<WaqiFeed>(`/feed/@${station.uid}/`), lat, lon);
    if (reading.aqi !== null) return reading;
    // The station's own feed had no value: fall back to what the station list reported.
    const aqi = num(Number(station.aqi));
    const observed = station.station?.time ?? null;
    return {
      ...empty(''),
      aqi,
      category: aqiCategory(aqi),
      station_name: station.station?.name ?? null,
      station_lat: station.lat,
      station_lon: station.lon,
      station_distance_km: Math.round(haversineKm(lat, lon, station.lat, station.lon) * 10) / 10,
      observed_at: observed,
      stale: observed ? (Date.now() - new Date(observed).getTime()) / 3_600_000 > AQI_STALE_HOURS : false,
      error: null,
    };
  }
  return empty(sawStations ? 'Nearby stations are not reporting right now.' : 'No monitoring station within about 110 km.');
}

export async function readingAt(lat: number, lon: number): Promise<AqiReading> {
  if (!config.aqiToken) return empty('Live air quality is not set up. Add AQI_TOKEN to .env.');
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  let value: AqiReading;
  try {
    value = await lookup(lat, lon);
  } catch {
    // Do not cache network failures for long: retry on the next request after 1 minute.
    value = empty('Could not reach aqicn.org.');
    cache.set(key, { at: Date.now() - CACHE_MS + 60_000, value });
    return value;
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Run lookups a few at a time so we stay well inside the free quota. */
export async function readingsFor<T extends { lat: number; lon: number }>(points: T[], concurrency = 6) {
  const out: Array<T & { reading: AqiReading }> = new Array(points.length);
  let next = 0;
  async function worker() {
    while (next < points.length) {
      const i = next++;
      out[i] = { ...points[i], reading: await readingAt(points[i].lat, points[i].lon) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, points.length) }, worker));
  return out;
}

/** Major cities shown on the air-quality board. India first: it has the most severe and widespread pollution. */
export const AQI_CITIES: Array<{ id: string; name: string; country_code: 'IN' | 'PK'; region: string; lat: number; lon: number }> = [
  { id: 'delhi', name: 'Delhi', country_code: 'IN', region: 'Delhi NCT', lat: 28.6139, lon: 77.209 },
  { id: 'lucknow', name: 'Lucknow', country_code: 'IN', region: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462 },
  { id: 'patna', name: 'Patna', country_code: 'IN', region: 'Bihar', lat: 25.5941, lon: 85.1376 },
  { id: 'chandigarh', name: 'Chandigarh', country_code: 'IN', region: 'Chandigarh', lat: 30.7333, lon: 76.7794 },
  { id: 'kolkata', name: 'Kolkata', country_code: 'IN', region: 'West Bengal', lat: 22.5726, lon: 88.3639 },
  { id: 'jaipur', name: 'Jaipur', country_code: 'IN', region: 'Rajasthan', lat: 26.9124, lon: 75.7873 },
  { id: 'ahmedabad', name: 'Ahmedabad', country_code: 'IN', region: 'Gujarat', lat: 23.0225, lon: 72.5714 },
  { id: 'mumbai', name: 'Mumbai', country_code: 'IN', region: 'Maharashtra', lat: 19.076, lon: 72.8777 },
  { id: 'bhubaneswar', name: 'Bhubaneswar', country_code: 'IN', region: 'Odisha', lat: 20.2961, lon: 85.8245 },
  { id: 'hyderabad', name: 'Hyderabad', country_code: 'IN', region: 'Telangana', lat: 17.385, lon: 78.4867 },
  { id: 'bengaluru', name: 'Bengaluru', country_code: 'IN', region: 'Karnataka', lat: 12.9716, lon: 77.5946 },
  { id: 'chennai', name: 'Chennai', country_code: 'IN', region: 'Tamil Nadu', lat: 13.0827, lon: 80.2707 },
  { id: 'lahore', name: 'Lahore', country_code: 'PK', region: 'Punjab', lat: 31.5204, lon: 74.3587 },
  { id: 'faisalabad', name: 'Faisalabad', country_code: 'PK', region: 'Punjab', lat: 31.4504, lon: 73.135 },
  { id: 'islamabad', name: 'Islamabad', country_code: 'PK', region: 'Islamabad Capital Territory', lat: 33.6844, lon: 73.0479 },
  { id: 'peshawar', name: 'Peshawar', country_code: 'PK', region: 'Khyber Pakhtunkhwa', lat: 34.0151, lon: 71.5249 },
  { id: 'karachi', name: 'Karachi', country_code: 'PK', region: 'Sindh', lat: 24.8607, lon: 67.0011 },
];

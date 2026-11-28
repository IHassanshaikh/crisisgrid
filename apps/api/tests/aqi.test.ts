import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { cleanupDb, useTempDb } from './helpers';

const dbPath = useTempDb('aqi');
process.env.AQI_TOKEN = 'test-token';

let app: typeof import('../src/index').app;
let db: typeof import('../src/db').db;
let aqi: typeof import('../src/lib/aqi');
let token = '';
const calls: string[] = [];

function feed(aqiValue: number | string, lat: number, lon: number, iso: string) {
  return {
    status: 'ok',
    data: {
      aqi: aqiValue,
      dominentpol: 'pm25',
      iaqi: { pm25: { v: 180 }, pm10: { v: 90 }, t: { v: 14 }, h: { v: 70 } },
      city: { name: `Station ${lat.toFixed(1)},${lon.toFixed(1)}`, geo: [lat + 0.05, lon + 0.05] },
      time: { iso },
      forecast: { daily: { pm25: [{ day: '2000-01-01', avg: 1, max: 1 }] } },
    },
  };
}

beforeAll(async () => {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.waqi.info/')) return realFetch(input, init);
    calls.push(url);
    expect(url).not.toContain('geo:'); // the geo lookup returns far-away stations; never use it
    const now = new Date().toISOString();
    const box = /latlng=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(url);
    if (box) {
      const lat = (Number(box[1]) + Number(box[3])) / 2;
      const lon = (Number(box[2]) + Number(box[4])) / 2;
      // Delhi is hazardous; Chennai's station has no reading; everything else moderate.
      const value = Math.abs(lat - 28.6139) < 0.01 ? 320 : Math.abs(lat - 13.0827) < 0.01 ? '-' : 80;
      const uid = `${lat.toFixed(4)}_${lon.toFixed(4)}_${value}`;
      const station = { uid, aqi: String(value), lat: lat + 0.05, lon: lon + 0.05, station: { name: `Station ${uid}`, time: now } };
      return new Response(JSON.stringify({ status: 'ok', data: [station] }), { status: 200 });
    }
    const [lat, lon, value] = /feed\/@([^/]+)\//.exec(url)![1].split('_');
    return new Response(JSON.stringify(feed(value === '-' ? '-' : Number(value), Number(lat), Number(lon), now)), { status: 200 });
  });
  ({ db } = await import('../src/db'));
  ({ app } = await import('../src/index'));
  aqi = await import('../src/lib/aqi');
  const res = await request(app).post('/api/auth/login').send({ username: 'coordinator', password: 'crisisgrid-demo' });
  token = res.body.token;
});

afterAll(() => {
  vi.restoreAllMocks();
  db?.close();
  cleanupDb(dbPath);
});

describe('AQI categories and parsing', () => {
  it('uses the US EPA bands', () => {
    expect([0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 301].map(aqi.aqiCategory)).toEqual([
      'good', 'good', 'moderate', 'moderate', 'sensitive', 'sensitive', 'unhealthy', 'unhealthy', 'very_unhealthy', 'very_unhealthy', 'hazardous',
    ]);
    expect(aqi.aqiCategory(null)).toBe('unknown');
  });

  it('marks old readings as stale and reports the station distance', () => {
    const old = new Date(Date.now() - 5 * 3_600_000).toISOString();
    const r = aqi.parseFeed(feed(120, 28.6, 77.2, old) as never, 28.6, 77.2);
    expect(r.stale).toBe(true);
    expect(r.category).toBe('sensitive');
    expect(r.station_distance_km).toBeGreaterThan(5);
    expect(r.station_distance_km).toBeLessThan(10);
    expect(r.forecast_pm25).toEqual([]); // past forecast days are dropped
  });

  it('picks a fresh reading first, then the nearest station, and skips stations without one', () => {
    const now = Date.now();
    const fresh = new Date(now - 3_600_000).toISOString();
    const old = new Date(now - 10 * 3_600_000).toISOString();
    const st = (uid: number, aqiValue: string, dLat: number, time: string) => ({
      uid, aqi: aqiValue, lat: 24.86 + dLat, lon: 67.0, station: { name: `S${uid}`, time },
    });
    const stations = [st(1, '-', 0.01, fresh), st(2, '150', 0.02, old), st(3, '136', 0.3, fresh), st(4, '120', 0.1, fresh)];
    expect(aqi.pickStation(stations, 24.86, 67.0, now)?.uid).toBe(4);
    expect(aqi.pickStation([st(2, '150', 0.02, old), st(5, '90', 0.4, old)], 24.86, 67.0, now)?.uid).toBe(2);
    expect(aqi.pickStation([st(1, '-', 0.01, fresh), st(6, '', 0.01, fresh)], 24.86, 67.0, now)).toBeNull();
  });

  it('treats "-" and error responses as no reading', () => {
    expect(aqi.parseFeed(feed('-', 1, 1, new Date().toISOString()) as never, 1, 1).aqi).toBeNull();
    const bad = aqi.parseFeed({ status: 'error', data: 'Invalid key' }, 1, 1);
    expect(bad.category).toBe('unknown');
    expect(bad.error).toBe('Invalid key');
  });
});

describe('AQI routes', () => {
  it('serves city readings without sign-in and never exposes the token', async () => {
    const res = await request(app).get('/api/aqi/cities');
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(res.body.source.scale).toBe('US EPA AQI');
    const delhi = res.body.cities.find((c: { id: string }) => c.id === 'delhi');
    expect(delhi.reading).toMatchObject({ aqi: 320, category: 'hazardous' });
    const chennai = res.body.cities.find((c: { id: string }) => c.id === 'chennai');
    expect(chennai.reading.aqi).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain('test-token');
  });

  it('caches readings for 15 minutes', async () => {
    const before = calls.length;
    await request(app).get('/api/aqi/cities');
    expect(calls.length).toBe(before);
  });

  it('requires sign-in for district readings and returns one per district', async () => {
    expect((await request(app).get('/api/aqi/districts?country=IN')).status).toBe(401);
    const res = await request(app).get('/api/aqi/districts?country=IN').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.districts).toHaveLength(10);
    expect(res.body.districts.every((d: { country_code: string }) => d.country_code === 'IN')).toBe(true);
    expect(res.body.districts[0].reading.station_name).toBeTruthy();
    expect((await request(app).get('/api/aqi/districts?country=XX').set('Authorization', `Bearer ${token}`)).status).toBe(400);
  });
});

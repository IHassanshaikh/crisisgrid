/**
 * Live air quality (aqicn.org, US EPA AQI scale).
 *
 * GET /api/aqi/cities                 public: major Indian and Pakistani cities
 * GET /api/aqi/districts?country=IN   signed in: the nearest station for each district in the database
 */
import { Router } from 'express';
import { z } from 'zod';
import { all } from '../db';
import { requireRole } from '../lib/auth';
import { handler, parse } from '../lib/http';
import { AQI_CITIES, aqiConfigured, readingsFor } from '../lib/aqi';

export const aqiRouter = Router();

const SOURCE = {
  name: 'World Air Quality Index Project',
  url: 'https://aqicn.org',
  scale: 'US EPA AQI',
};

aqiRouter.get(
  '/cities',
  handler(async (_req, res) => {
    const cities = await readingsFor(AQI_CITIES);
    res.json({ configured: aqiConfigured(), source: SOURCE, fetched_at: new Date().toISOString(), cities });
  }),
);

const DistrictQuery = z.object({ country: z.enum(['PK', 'IN']).optional() });

aqiRouter.get(
  '/districts',
  requireRole(),
  handler(async (req, res) => {
    const { country } = parse(DistrictQuery, req.query);
    const rows = all<{ id: string; name: string; country_code: string; admin_level_1: string; centroid_lat: number; centroid_lon: number }>(
      `SELECT id, name, country_code, admin_level_1, centroid_lat, centroid_lon
         FROM districts ${country ? 'WHERE country_code = ?' : ''}
        ORDER BY country_code, admin_level_1, name`,
      ...(country ? [country] : []),
    );
    const readings = await readingsFor(rows.map((r) => ({ ...r, lat: r.centroid_lat, lon: r.centroid_lon })));
    res.json({
      configured: aqiConfigured(),
      source: SOURCE,
      fetched_at: new Date().toISOString(),
      districts: readings.map(({ lat: _lat, lon: _lon, ...rest }) => rest),
    });
  }),
);

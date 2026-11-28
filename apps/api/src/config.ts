import path from 'path';
import dotenv from 'dotenv';

/**
 * Repository root (works from src/ under tsx and from dist/ after build). On a serverless host
 * the code may run as ESM without __dirname; there, settings come from the environment, not .env.
 */
export const ROOT_DIR = typeof __dirname !== 'undefined' ? path.resolve(__dirname, '../../..') : process.cwd();

// Load the single .env at the repo root, whatever the current directory is.
dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true } as dotenv.DotenvConfigOptions);

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(ROOT_DIR, p);
}

export const config = {
  dbPath: resolveFromRoot(process.env.DB_PATH ?? 'db/crisisgrid.db'),
  migrationsDir: path.join(ROOT_DIR, 'db', 'migrations'),
  seedsDir: path.join(ROOT_DIR, 'db', 'seeds'),
  backupsDir: path.join(ROOT_DIR, 'db', 'backups'),
  hazardsFile: path.join(ROOT_DIR, 'config', 'hazards.json'),
  port: Number(process.env.API_PORT ?? 4100),
  host: process.env.API_HOST ?? '127.0.0.1',
  agentsUrl: (process.env.AGENTS_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, ''),
  agentsSecret: (process.env.AGENTS_SHARED_SECRET ?? '').trim(),
  agentsTimeoutMs: Number(process.env.AGENTS_TIMEOUT_MS ?? 90000),
  webOrigins: (process.env.WEB_ORIGIN ?? 'http://localhost:3005,http://127.0.0.1:3005')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  demoPassword: process.env.DEMO_PASSWORD?.trim() || 'crisisgrid-demo',
  demoPasswordIsDefault: !process.env.DEMO_PASSWORD?.trim(),
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  aqiToken: (process.env.AQI_TOKEN ?? '').trim(),
  aqiBaseUrl: (process.env.AQI_BASE_URL ?? 'https://api.waqi.info').replace(/\/$/, ''),
};

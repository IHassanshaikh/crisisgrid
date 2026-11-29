import './lib/modulePaths';
import express from 'express';
import cors from 'cors';
import { config } from './config';
import { db, dbMode, legacyBackupPath, syncIfStale } from './db';
import { authenticate } from './lib/auth';
import { errorMiddleware } from './lib/http';
import { auditRouter } from './routes/audit';
import { authRouter } from './routes/auth';
import { founderRouter } from './routes/founder';
import { incidentsRouter } from './routes/incidents';
import { missionsRouter } from './routes/missions';
import { recommendationsRouter } from './routes/recommendations';
import { resourcesRouter } from './routes/resources';
import { aqiRouter } from './routes/aqi';
import { emailRouter } from './routes/email';
import { messagesRouter } from './routes/messages';
import { notificationsRouter } from './routes/notifications';
import { tasksRouter } from './routes/tasks';
import { todosRouter } from './routes/todos';
import { usersRouter } from './routes/users';
import { eventsRouter, workspaceRouter } from './routes/workspace';

export const app = express();
app.disable('x-powered-by');
// On Vercel every request arrives through its proxy. Without this, req.ip is the same for all
// visitors and the sign-in and sign-up limits are shared by everyone. Vercel overwrites
// X-Forwarded-For with the real client address; elsewhere the header is not trusted.
app.set('trust proxy', process.env.VERCEL === '1');

// Only the web app's own origin may call the API from a browser.
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || config.webOrigins.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    maxAge: 600,
  }),
);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '100kb' }));
// Turso: see other instances' writes before reading (no-op with the local SQLite file).
app.use((_req, _res, next) => {
  syncIfStale();
  next();
});
app.use(authenticate);

// /health for local use; /api/health is the same check reachable through the public /api/* route on Vercel.
app.get(['/health', '/api/health'], async (_req, res) => {
  let dbOk = true;
  let dbError: string | undefined;
  try {
    db.prepare('SELECT 1').get();
  } catch (err) {
    dbOk = false;
    // The reason (e.g. "TURSO_AUTH_TOKEN is invalid") helps whoever deploys; it never contains secrets.
    dbError = (err as Error).message.slice(0, 300);
  }
  let agents: unknown = { status: 'unreachable' };
  try {
    // A serverless Python service can take a few seconds to cold-start.
    const r = await fetch(`${config.agentsUrl}/health`, { signal: AbortSignal.timeout(process.env.VERCEL ? 8000 : 1500) });
    agents = await r.json();
  } catch {
    /* agents offline */
  }
  res
    .status(dbOk ? 200 : 503)
    .json({ status: dbOk ? 'ok' : 'error', db: dbOk ? 'connected' : 'disconnected', db_error: dbError, storage: dbMode, agents });
});

app.use('/api/auth', authRouter);
app.use('/api/incidents', incidentsRouter);
app.use('/api/resources', resourcesRouter);
app.use('/api/recommendations', recommendationsRouter);
app.use('/api/missions', missionsRouter);
app.use('/api/founder', founderRouter);
app.use('/api/aqi', aqiRouter);
app.use('/api/audit', auditRouter);
app.use('/api/users', usersRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/todos', todosRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/email', emailRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/api/events', eventsRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use(errorMiddleware);

// Vercel's Express runtime imports the app; locally `pnpm dev:api` runs this file and listens.
export default app;

// `require`/`module` exist only when run as CommonJS (local dev); a serverless runtime may load this as ESM.
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  app.listen(config.port, config.host, () => {
    console.log(`CrisisGrid API on http://${config.host}:${config.port}`);
    console.log(`Allowed web origins: ${config.webOrigins.join(', ')}`);
    if (config.demoPasswordIsDefault) console.log('Demo accounts use the default password (set DEMO_PASSWORD to change it).');
    const moved = legacyBackupPath();
    if (moved) console.log(`Old demo database moved to ${moved}`);
  });
}

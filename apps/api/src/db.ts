/**
 * Database access.
 *
 * Two backends behind one small synchronous interface:
 * - Local (default): a SQLite file via node:sqlite (db/crisisgrid.db). Used for development and tests.
 * - Turso (libSQL): used on Vercel, or locally with DB_PROVIDER=turso, when TURSO_DATABASE_URL is set.
 *   Serverless functions have no persistent disk, so data lives in Turso. Migrations and seeding run
 *   against Turso directly; queries go through an embedded replica in the temp directory (fast local
 *   reads, writes forwarded to Turso with read-your-writes). syncIfStale() pulls other instances'
 *   writes at the start of each request.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from './config';
import { MIGRATIONS, SEEDS } from './generated/assets';
import { hashPassword } from './lib/passwords';
import { backupDatabase } from './db-backup';

export { backupDatabase };

export type SQLInputValue = null | number | bigint | string | Uint8Array;
export type Row = Record<string, unknown>;

interface Statement {
  get(...params: SQLInputValue[]): unknown;
  all(...params: SQLInputValue[]): unknown[];
  run(...params: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}
export interface Db {
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}

export const usingTurso =
  Boolean(process.env.TURSO_DATABASE_URL) && (process.env.VERCEL === '1' || process.env.DB_PROVIDER === 'turso');

function isLegacySchema(dbPath: string, open: (p: string) => Db): boolean {
  if (!fs.existsSync(dbPath)) return false;
  const probe = open(dbPath);
  try {
    const tables = (probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Row[]).map((r) => String(r.name));
    return tables.includes('districts') && !tables.includes('schema_migrations');
  } finally {
    probe.close();
  }
}

/** Apply pending migrations. Safe when two instances start at once: the check happens inside the lock. */
function migrate(database: Db): void {
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))`,
  );
  for (const m of MIGRATIONS) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const done = database.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(m.name);
      if (!done) {
        database.exec(m.sql);
        database.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(m.name);
      }
      database.exec('COMMIT');
    } catch (err) {
      database.exec('ROLLBACK');
      throw err;
    }
  }
}

function seedIfEmpty(database: Db): void {
  const row = database.prepare('SELECT COUNT(*) AS n FROM districts').get() as Row;
  if (Number(row.n) > 0) return;
  for (const s of SEEDS) database.exec(s.sql);
}

export const DEMO_USERS = [
  { id: 'u-coordinator', username: 'coordinator', display_name: 'Ayesha Khan', role: 'coordinator', team: 'District control room' },
  { id: 'u-field', username: 'field', display_name: 'Bilal Ahmed', role: 'field_responder', team: 'Field team 1' },
  { id: 'u-founder', username: 'founder', display_name: 'Sara Iqbal', role: 'founder', team: null },
  { id: 'u-auditor', username: 'auditor', display_name: 'Ravi Menon', role: 'auditor', team: 'Oversight' },
] as const;

function ensureDemoUsers(database: Db): void {
  const row = database.prepare('SELECT COUNT(*) AS n FROM users').get() as Row;
  if (Number(row.n) > 0) return;
  const insert = database.prepare(
    'INSERT OR IGNORE INTO users (id, username, display_name, role, team, password_hash) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const hash = hashPassword(config.demoPassword);
  for (const u of DEMO_USERS) insert.run(u.id, u.username, u.display_name, u.role, u.team, hash);
}

/** Create the schema, demo data and demo accounts if they are missing. */
export function prepareSchema(database: Db): void {
  migrate(database);
  seedIfEmpty(database);
  ensureDemoUsers(database);
}

let movedLegacyTo: string | null = null;
let lastSync = 0;
const SYNC_INTERVAL_MS = 1500;

/** Where data lives: 'turso', 'local' (SQLite file) or 'temporary' (serverless without Turso: lost on restart). */
export const dbMode: 'turso' | 'local' | 'temporary' = usingTurso ? 'turso' : process.env.VERCEL === '1' ? 'temporary' : 'local';

function openLocal(): Db {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const open = (p: string) => new DatabaseSync(p) as unknown as Db;
  // Serverless hosts only allow writing to the temp folder. Without Turso the app still starts,
  // but data is lost when the instance restarts, so say so loudly.
  const dbPath = dbMode === 'temporary' ? path.join(os.tmpdir(), 'crisisgrid.db') : config.dbPath;
  if (dbMode === 'temporary') {
    console.error('[db] TURSO_DATABASE_URL is not set: using a temporary database. Data will NOT persist. Add the Turso variables in Vercel.');
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  if (dbMode === 'local' && isLegacySchema(dbPath, open)) {
    try {
      movedLegacyTo = backupDatabase(dbPath, 'legacy');
    } catch (err) {
      throw new Error(
        `The old demo database at ${dbPath} needs replacing but is in use. Stop the agent service and any DB viewer, then start the API again. (${(err as Error).message})`,
      );
    }
    console.warn(`[db] Old-format demo database moved to ${movedLegacyTo}; creating a fresh one.`);
  }
  const database = open(dbPath);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  prepareSchema(database);
  return database;
}

function openTurso(): Db {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('libsql') as new (path: string, opts?: Record<string, unknown>) => Db & { sync(): unknown };
  const url = process.env.TURSO_DATABASE_URL!;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  const remote = new Database(url, { authToken });
  remote.exec('PRAGMA foreign_keys = ON');
  prepareSchema(remote);
  remote.close();
  const replica = new Database(path.join(os.tmpdir(), 'crisisgrid-replica.db'), { syncUrl: url, authToken });
  replica.sync();
  lastSync = Date.now();
  replica.exec('PRAGMA foreign_keys = ON');
  (replica as unknown as { __sync: () => unknown }).__sync = () => replica.sync();
  return replica;
}

/**
 * The database opens on first use, not at import. If it cannot open (missing or wrong Turso
 * settings, read-only disk), the server still starts: requests get a clear error and
 * /api/health reports the reason, instead of the whole serverless function crashing.
 */
let opened: Db | null = null;
let openError: Error | null = null;
export function getDb(): Db {
  if (opened) return opened;
  if (openError) throw openError;
  try {
    opened = usingTurso ? openTurso() : openLocal();
    return opened;
  } catch (err) {
    openError = err instanceof Error ? err : new Error(String(err));
    console.error('[db] Could not open the database:', openError.message);
    throw openError;
  }
}

export const db: Db = {
  prepare: (sql) => getDb().prepare(sql),
  exec: (sql) => getDb().exec(sql),
  close: () => {
    if (opened) opened.close();
    opened = null;
  },
};
export const legacyBackupPath = () => movedLegacyTo;

/** Turso only: pull writes made by other server instances, at most every 1.5 s. No-op locally. */
export function syncIfStale(): void {
  if (!usingTurso || Date.now() - lastSync < SYNC_INTERVAL_MS) return;
  lastSync = Date.now();
  if (!opened) return; // not open yet: the first query opens it, already in sync
  try {
    (opened as unknown as { __sync: () => unknown }).__sync();
  } catch (err) {
    console.error('[db] Turso sync failed:', (err as Error).message);
  }
}

/** Turso only: pull now, ignoring the interval. Returns false if there is nothing to pull from. */
export function syncNow(): boolean {
  if (!usingTurso || !opened) return false;
  lastSync = 0;
  syncIfStale();
  return true;
}

/** Run fn inside a transaction. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function one<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function run(sql: string, ...params: SQLInputValue[]) {
  return db.prepare(sql).run(...params);
}

export function parseJson<T = unknown>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

import type { DatabaseSync as DatabaseSyncType, SQLInputValue } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { hashPassword } from './lib/passwords';
import { backupDatabase } from './db-backup';

export { backupDatabase };

export type { SQLInputValue };
export type Row = Record<string, unknown>;

const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

function isLegacySchema(dbPath: string): boolean {
  if (!fs.existsSync(dbPath)) return false;
  const probe = new DatabaseSync(dbPath);
  try {
    const tables = probe
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => String((r as Row).name));
    return tables.includes('districts') && !tables.includes('schema_migrations');
  } finally {
    probe.close();
  }
}

function migrate(database: DatabaseSyncType): void {
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))`,
  );
  const applied = new Set(
    database.prepare('SELECT version FROM schema_migrations').all().map((r) => String((r as Row).version)),
  );
  const files = fs.readdirSync(config.migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(config.migrationsDir, file), 'utf8');
    database.exec('BEGIN');
    try {
      database.exec(sql);
      database.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(file);
      database.exec('COMMIT');
    } catch (err) {
      database.exec('ROLLBACK');
      throw err;
    }
  }
}

function seedIfEmpty(database: DatabaseSyncType): void {
  const row = database.prepare('SELECT COUNT(*) AS n FROM districts').get() as Row;
  if (Number(row.n) > 0) return;
  for (const file of fs.readdirSync(config.seedsDir).filter((f) => f.endsWith('.sql')).sort()) {
    database.exec(fs.readFileSync(path.join(config.seedsDir, file), 'utf8'));
  }
}

export const DEMO_USERS = [
  { id: 'u-coordinator', username: 'coordinator', display_name: 'Ayesha Khan', role: 'coordinator', team: 'District control room' },
  { id: 'u-field', username: 'field', display_name: 'Bilal Ahmed', role: 'field_responder', team: 'Field team 1' },
  { id: 'u-founder', username: 'founder', display_name: 'Sara Iqbal', role: 'founder', team: null },
  { id: 'u-auditor', username: 'auditor', display_name: 'Ravi Menon', role: 'auditor', team: 'Oversight' },
] as const;

function ensureDemoUsers(database: DatabaseSyncType): void {
  const row = database.prepare('SELECT COUNT(*) AS n FROM users').get() as Row;
  if (Number(row.n) > 0) return;
  const insert = database.prepare(
    'INSERT INTO users (id, username, display_name, role, team, password_hash) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const hash = hashPassword(config.demoPassword);
  for (const u of DEMO_USERS) insert.run(u.id, u.username, u.display_name, u.role, u.team, hash);
}

let movedLegacyTo: string | null = null;

function openDatabase(): DatabaseSyncType {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  if (isLegacySchema(config.dbPath)) {
    try {
      movedLegacyTo = backupDatabase(config.dbPath, 'legacy');
    } catch (err) {
      throw new Error(
        `The old demo database at ${config.dbPath} needs replacing but is in use. Stop the agent service and any DB viewer, then start the API again. (${(err as Error).message})`,
      );
    }
    console.warn(`[db] Old-format demo database moved to ${movedLegacyTo}; creating a fresh one.`);
  }
  const database = new DatabaseSync(config.dbPath);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(database);
  seedIfEmpty(database);
  ensureDemoUsers(database);
  return database;
}

export const db = openDatabase();
export const legacyBackupPath = () => movedLegacyTo;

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

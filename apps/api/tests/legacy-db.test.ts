import fs from 'fs';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanupDb, useTempDb } from './helpers';

const dbPath = useTempDb('legacy');
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

// An old-format database (v1 schema, no schema_migrations table).
const old = new DatabaseSync(dbPath);
old.exec("CREATE TABLE districts (id TEXT PRIMARY KEY, name TEXT); INSERT INTO districts VALUES ('x', 'Lyari');");
old.close();

let moved: string | null = null;

afterAll(async () => {
  const { db } = await import('../src/db');
  db.close();
  cleanupDb(dbPath);
  if (moved) cleanupDb(moved);
});

describe('legacy database', () => {
  it('moves an old-format database to db/backups instead of deleting it, then seeds a fresh one', async () => {
    const mod = await import('../src/db');
    mod.getDb(); // the database opens on first use
    moved = mod.legacyBackupPath();
    expect(moved).toBeTruthy();
    expect(fs.existsSync(moved!)).toBe(true);
    expect(path.basename(path.dirname(moved!))).toBe('backups');
    const n = mod.db.prepare('SELECT COUNT(*) AS n FROM districts').get() as { n: number };
    expect(n.n).toBe(22);
  });
});

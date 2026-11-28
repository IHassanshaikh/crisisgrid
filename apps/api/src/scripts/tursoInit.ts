/**
 * pnpm --filter api db:turso — create the schema, demo data and demo accounts in the Turso
 * database named by TURSO_DATABASE_URL / TURSO_AUTH_TOKEN in .env. Safe to run again:
 * it only applies missing migrations and seeds an empty database. It never deletes data.
 */
import '../config';

if (!process.env.TURSO_DATABASE_URL) {
  console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env first.');
  process.exit(1);
}
process.env.DB_PROVIDER = 'turso';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { db, usingTurso } = require('../db') as typeof import('../db');
const count = (t: string) => Number((db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
console.log(`Turso ready (${usingTurso ? 'turso' : 'local'}): ${count('districts')} districts, ${count('resources')} resources, ${count('incidents')} incidents, ${count('users')} users.`);
db.close();

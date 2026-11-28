/**
 * pnpm db:reset — move the current database into db/backups and create a fresh,
 * freshly-verified demo dataset. Stop the API first.
 */
import { config } from '../config';
import { backupDatabase } from '../db-backup';

const moved = backupDatabase(config.dbPath, 'reset');
if (moved) console.log(`Previous database saved to ${moved}`);

// Importing db creates the schema, loads the seed and demo users.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { db } = require('../db') as typeof import('../db');
const n = db.prepare('SELECT COUNT(*) AS n FROM resources').get() as { n: number };
console.log(`Fresh demo database ready at ${config.dbPath} (${n.n} resources).`);
db.close();

/**
 * Vercel puts the compiled API at the function root (/var/task/index.js) but keeps its packages
 * in /var/task/apps/api/node_modules, where Node does not look ("Cannot find module 'express'").
 * Add that folder to the search path. Does nothing elsewhere, because the folder does not exist.
 *
 * Must stay the first import in index.ts.
 */
import fs from 'fs';
import Module from 'module';
import path from 'path';

const nested = path.join(process.cwd(), 'apps', 'api', 'node_modules');
if (fs.existsSync(nested)) {
  process.env.NODE_PATH = [process.env.NODE_PATH, nested].filter(Boolean).join(path.delimiter);
  (Module as unknown as { _initPaths(): void })._initPaths();
}

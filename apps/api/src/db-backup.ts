import fs from 'fs';
import path from 'path';
import { config } from './config';

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function moveFile(src: string, dst: string): void {
  try {
    fs.renameSync(src, dst);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
      fs.copyFileSync(src, dst);
      fs.rmSync(src);
      return;
    }
    throw err;
  }
}

/** Move a database (and its WAL files) into db/backups. Never deletes anything. */
export function backupDatabase(dbPath: string, label: string): string | null {
  if (!fs.existsSync(dbPath)) return null;
  fs.mkdirSync(config.backupsDir, { recursive: true });
  const target = path.join(config.backupsDir, `crisisgrid-${label}-${timestamp()}.db`);
  moveFile(dbPath, target);
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(dbPath + suffix)) moveFile(dbPath + suffix, target + suffix);
  }
  return target;
}

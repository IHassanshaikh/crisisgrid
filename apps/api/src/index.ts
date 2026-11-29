// TEMPORARY diagnostic (preview branch only): list where the deployed function's files are.
import type express from 'express';
import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';

function walk(dir: string, depth: number, out: string[]): void {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (out.length > 300) return;
    const p = path.join(dir, e.name);
    out.push(p + (e.isSymbolicLink() ? ' -> ' + fs.readlinkSync(p) : e.isDirectory() ? '/' : ''));
    const inModules = path.basename(dir) === 'node_modules';
    if (e.isDirectory() && depth > 0 && !inModules) walk(p, depth - 1, out);
  }
}

export default function handler(_req: IncomingMessage, res: ServerResponse): void {
  let found: string;
  try {
    found = require.resolve('express');
  } catch (err) {
    found = (err as Error).message;
  }
  const files: string[] = [];
  walk(process.cwd(), 4, files);
  const report = { cwd: process.cwd(), dirname: __dirname, express: found, files };
  console.log('[diag] ' + JSON.stringify({ cwd: report.cwd, dirname: report.dirname, express: found }));
  for (let i = 0; i < files.length; i += 20) console.log('[diag] ' + files.slice(i, i + 20).join(' | '));
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(report));
}
export type App = typeof express;

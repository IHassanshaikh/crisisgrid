import fs from 'fs';
import os from 'os';
import path from 'path';
import { vi } from 'vitest';

export function useTempDb(name: string): string {
  const p = path.join(os.tmpdir(), `crisisgrid-${name}-${process.pid}-${Date.now()}.db`);
  process.env.DB_PATH = p;
  process.env.DEMO_PASSWORD = '';
  process.env.AGENTS_URL = 'http://agents.test';
  return p;
}

export function cleanupDb(p: string) {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(p + suffix, { force: true });
}

type AgentReply = (body: Record<string, unknown>) => unknown;

/** Replace the agent service with canned replies. */
export function mockAgents(replies: Record<string, AgentReply>) {
  const realFetch = globalThis.fetch;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('http://agents.test')) return realFetch(input, init);
    const route = url.replace('http://agents.test', '');
    const reply = replies[route];
    if (!reply) return new Response('not mocked', { status: 503 });
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    return new Response(JSON.stringify(reply(body)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
}

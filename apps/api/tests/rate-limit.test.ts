import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { cleanupDb, useTempDb } from './helpers';

const dbPath = useTempDb('rate-limit');

let app: typeof import('../src/index').app;
let db: typeof import('../src/db').db;

const signIn = (ip: string, password: string) =>
  request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ username: 'coordinator', password });

beforeAll(async () => {
  ({ db } = await import('../src/db'));
  ({ app } = await import('../src/index'));
});

afterAll(() => {
  db.close();
  cleanupDb(dbPath);
});

describe('sign-in limit', () => {
  it('ignores a forwarded address when there is no trusted proxy', async () => {
    for (let i = 0; i < 10; i++) expect((await signIn(`203.0.113.${i}`, 'wrong-password')).status).toBe(401);
    expect((await signIn('203.0.113.99', 'wrong-password')).status).toBe(429);
  });

  it('behind the Vercel proxy, blocks only the address that kept failing', async () => {
    app.set('trust proxy', true);
    for (let i = 0; i < 10; i++) await signIn('198.51.100.1', 'wrong-password');
    expect((await signIn('198.51.100.1', 'crisisgrid-demo')).status).toBe(429);
    expect((await signIn('198.51.100.2', 'crisisgrid-demo')).status).toBe(200);
  });
});

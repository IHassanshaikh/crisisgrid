import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { cleanupDb, useTempDb } from './helpers';

const dbPath = useTempDb('regressions');

let app: typeof import('../src/index').app;
let db: typeof import('../src/db').db;
const tokens: Record<string, string> = {};

const HEAT = 'inc-karachi-heat';
const FLOOD = 'inc-sindh-flood';
const AMBULANCE = {
  resource_id: 'r-khi-amb-ks1', resource_name: 'Ambulance KS-1', category: 'ambulance', action_type: 'dispatch',
  district_id: 'pk-malir', district_name: 'Malir', title: 'Station Ambulance KS-1 in Malir', assigned_team: 'Team 1',
  target_lat: 24.95, target_lon: 67.21, distance_km: 22, deadline_hours: 3,
};

/** What the fake agent service does next. */
let agent: (route: string) => Promise<Response>;
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const planReply = async () =>
  ok({ recommendation: { type: 'allocation', missions: [AMBULANCE], excluded: [] }, agent_runs: [{ agent_name: 'resource_allocation' }] });

const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
const login = async (username: string, password = 'crisisgrid-demo') =>
  (await request(app).post('/api/auth/login').send({ username, password })).body.token as string;

async function approvePlan(incident: string) {
  agent = planReply;
  const plan = await request(app).post(`/api/incidents/${incident}/plan`).set(as('coordinator'));
  return request(app).post(`/api/recommendations/${plan.body.recommendation.id}/review`).set(as('coordinator')).send({ action: 'approve' });
}

beforeAll(async () => {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    return url.startsWith('http://agents.test') ? agent(url.replace('http://agents.test', '')) : realFetch(input, init);
  });
  ({ db } = await import('../src/db'));
  ({ app } = await import('../src/index'));
  for (const u of ['coordinator', 'field', 'founder', 'auditor']) tokens[u] = await login(u);
});

afterAll(() => {
  db.close();
  cleanupDb(dbPath);
});

describe('resources of a closed incident', () => {
  it('are free for another incident, and a reopen cannot double-book them', async () => {
    expect((await approvePlan(HEAT)).body.missions_created).toHaveLength(1);
    expect((await approvePlan(FLOOD)).body.missions_created).toHaveLength(0);

    await request(app).patch(`/api/incidents/${HEAT}`).set(as('coordinator')).send({ status: 'closed' });
    expect((await approvePlan(FLOOD)).body.missions_created).toHaveLength(1);

    const reopen = await request(app).patch(`/api/incidents/${HEAT}`).set(as('coordinator')).send({ status: 'active' });
    expect(reopen.status).toBe(409);
    expect(reopen.body.error).toContain('Ambulance KS-1');
  });
});

describe('read-only auditor', () => {
  it('cannot change a task even when it is assigned to them', async () => {
    const task = await request(app).post('/api/tasks').set(as('coordinator')).send({ title: 'Check the log', assigned_to: 'u-auditor' });
    const res = await request(app).post(`/api/tasks/${task.body.id}/status`).set(as('auditor')).send({ status: 'in_progress' });
    expect(res.status).toBe(403);
    const view = await request(app).get(`/api/tasks/${task.body.id}`).set(as('auditor'));
    expect(view.body.permissions).toEqual({ edit: false, update_progress: false, complete: false, comment: false });
  });
});

describe('changing a password', () => {
  it('signs out other sessions and keeps the current one', async () => {
    const other = await login('field');
    const res = await request(app).post('/api/users/me/password').set(as('field'))
      .send({ current_password: 'crisisgrid-demo', new_password: 'new-password-1' });
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(as('field'))).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${other}` })).status).toBe(401);
  });
});

describe('agent service failures', () => {
  const assess = () => request(app).post(`/api/incidents/${FLOOD}/assess`).set(as('coordinator'));

  it('reports a reply that is not JSON', async () => {
    agent = async () => new Response('<html>oops</html>', { status: 200 });
    const res = await assess();
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/unreadable/i);
  });

  it('reports a reply with the wrong shape and stores nothing', async () => {
    agent = async () => ok({ assessment: {} });
    const res = await assess();
    expect(res.status).toBe(502);
    expect(db.prepare('SELECT COUNT(*) AS n FROM agent_runs WHERE incident_id = ? AND step = ?').get(FLOOD, 'assessment')).toMatchObject({ n: 0 });
  });

  it('says a slow agent timed out, not that it is switched off', async () => {
    agent = async () => {
      throw new DOMException('timed out', 'TimeoutError');
    };
    const res = await assess();
    expect(res.status).toBe(504);
    expect(res.body.error).toMatch(/too long/i);
  });
});

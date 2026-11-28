import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { cleanupDb, mockAgents, useTempDb } from './helpers';

const dbPath = useTempDb('api');

let app: typeof import('../src/index').app;
let db: typeof import('../src/db').db;
const tokens: Record<string, string> = {};

const INC = 'inc-karachi-heat';

const PLAN = {
  type: 'allocation',
  summary: '2 actions proposed using verified resources only.',
  missions: [
    {
      resource_id: 'r-khi-lyari-cool', resource_name: 'Lyari community cooling centre', category: 'cooling_center',
      action_type: 'activate', district_id: 'pk-karachi-south', district_name: 'Karachi South',
      title: 'Open Lyari community cooling centre for residents of Karachi South', assigned_team: 'PDMA Sindh field team 1',
      target_lat: 24.864, target_lon: 67.005, distance_km: 0.7, deadline_hours: 8,
    },
    {
      resource_id: 'r-khi-amb-ks1', resource_name: 'Ambulance KS-1', category: 'ambulance',
      action_type: 'dispatch', district_id: 'pk-malir', district_name: 'Malir',
      title: 'Station Ambulance KS-1 in Malir', assigned_team: 'PDMA Sindh field team 2',
      target_lat: 24.95, target_lon: 67.21, distance_km: 22, deadline_hours: 3,
    },
  ],
  excluded: [],
};

function as(role: string) {
  return { Authorization: `Bearer ${tokens[role]}` };
}

beforeAll(async () => {
  mockAgents({
    '/analyze': () => ({
      assessment: { summary: 'ok', districts_with_gap: 3 },
      agent_runs: [
        { agent_name: 'gis_risk', model_name: 'haversine-coverage', outputs_json: {}, uncertainty: 'medium' },
        { agent_name: 'assessment_summary', model_name: 'rules', outputs_json: { summary: 'Assessment text', districts_with_gap: 3 } },
      ],
    }),
    '/allocate': () => ({ recommendation: PLAN, agent_runs: [{ agent_name: 'resource_allocation', model_name: 'google-ortools:cbc' }] }),
    '/sitrep': () => ({ sitrep: { title: 'SitRep', summary: 's', metrics: {} }, agent_run: { agent_name: 'impact_auditor' } }),
    '/draft-advisory': () => ({
      advisory: { drafts: [{ lang: 'en', text: '[DRILL] Extreme heat. Call Rescue 1122.' }] },
      agent_run: { agent_name: 'public_communication', uncertainty: 'bogus-value' },
    }),
    '/founder/run': (body) => ({
      recommendation: { type: 'founder_outreach', district: body.target_district ?? 'Malir' },
      agent_runs: [{ agent_name: 'market_intelligence' }],
    }),
  });
  ({ db } = await import('../src/db'));
  ({ app } = await import('../src/index'));
  for (const username of ['coordinator', 'field', 'founder', 'auditor']) {
    const res = await request(app).post('/api/auth/login').send({ username, password: 'crisisgrid-demo' });
    expect(res.status).toBe(200);
    tokens[username] = res.body.token;
  }
});

afterAll(() => {
  db?.close();
  cleanupDb(dbPath);
});

describe('health and seed', () => {
  it('reports db status and seeds real districts', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.db).toBe('connected');
    const d = db.prepare("SELECT population, population_source FROM districts WHERE id = 'pk-karachi-east'").get() as Record<string, unknown>;
    expect(d.population).toBe(3950031);
    expect(d.population_source).toBe('PBS Census 2023');
  });
});

describe('sign-in and roles', () => {
  it('rejects a wrong password and requests without a session', async () => {
    expect((await request(app).post('/api/auth/login').send({ username: 'coordinator', password: 'nope' })).status).toBe(401);
    expect((await request(app).get('/api/incidents')).status).toBe(401);
  });

  it('ignores client-supplied role headers', async () => {
    const res = await request(app)
      .post(`/api/incidents/${INC}/plan`)
      .set({ ...as('field'), 'x-actor-role': 'coordinator' })
      .send({ actor_role: 'coordinator' });
    expect(res.status).toBe(403);
  });

  it('returns the signed-in user', async () => {
    const res = await request(app).get('/api/auth/me').set(as('auditor'));
    expect(res.body.user).toMatchObject({ username: 'auditor', role: 'auditor' });
  });

  it('offers demo accounts with the default password only while it is the default', async () => {
    const res = await request(app).get('/api/auth/demo-accounts');
    expect(res.body.accounts).toHaveLength(4);
    expect(res.body.default_password).toBe('crisisgrid-demo');
  });

  it('logs out by revoking the token', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: 'auditor', password: 'crisisgrid-demo' });
    const t = { Authorization: `Bearer ${login.body.token}` };
    expect((await request(app).post('/api/auth/logout').set(t)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(t)).status).toBe(401);
  });
});

describe('cross-site access', () => {
  it('sends CORS headers only to the web app origin', async () => {
    const good = await request(app).get('/health').set('Origin', 'http://localhost:3005');
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:3005');
    const bad = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('incidents', () => {
  it('always stores new incidents as simulations and checks location', async () => {
    const base = { country_code: 'PK', admin_level_1: 'Sindh', title: '<b>Test</b> flood', hazard_type: 'flood', severity: 'high', lat: 25.4, lon: 68.3 };
    expect((await request(app).post('/api/incidents').set(as('field')).send(base)).status).toBe(403);
    const created = await request(app).post('/api/incidents').set(as('coordinator')).send({ ...base, is_simulated: false });
    expect(created.status).toBe(201);
    expect(created.body.is_simulated).toBe(1);
    expect(created.body.impact_radius_km).toBe(150);
    const outside = await request(app).post('/api/incidents').set(as('coordinator')).send({ ...base, lat: 51.5, lon: -0.1 });
    expect(outside.status).toBe(400);
  });

  it('runs an assessment and returns it in the overview', async () => {
    expect((await request(app).post(`/api/incidents/${INC}/assess`).set(as('coordinator'))).status).toBe(201);
    const ov = await request(app).get(`/api/incidents/${INC}/overview`).set(as('auditor'));
    expect(ov.status).toBe(200);
    expect(ov.body.assessment.summary).toBe('Assessment text');
    expect(ov.body.assessment_runs).toHaveLength(2);
  });
});

describe('approval gate, missions and evidence', () => {
  let planId = '';
  let lyariId = '';
  let ambId = '';

  it('creates no missions until a coordinator approves', async () => {
    const res = await request(app).post(`/api/incidents/${INC}/plan`).set(as('coordinator'));
    expect(res.status).toBe(201);
    planId = res.body.recommendation.id;
    const count = db.prepare('SELECT COUNT(*) AS n FROM missions').get() as { n: number };
    expect(count.n).toBe(0);
    expect((await request(app).post(`/api/recommendations/${planId}/review`).set(as('auditor')).send({ action: 'approve' })).status).toBe(403);
    expect((await request(app).post(`/api/recommendations/${planId}/review`).set(as('founder')).send({ action: 'approve' })).status).toBe(403);
  });

  it('requires a reason to reject and refuses resources not in the proposal', async () => {
    const r1 = await request(app).post(`/api/recommendations/${planId}/review`).set(as('coordinator')).send({ action: 'reject' });
    expect(r1.status).toBe(400);
    const r2 = await request(app)
      .post(`/api/recommendations/${planId}/review`)
      .set(as('coordinator'))
      .send({ action: 'edit', missions: [{ resource_id: 'r-od-bbsr-hosp' }] });
    expect(r2.status).toBe(400);
  });

  it('approves, creates missions with check-in codes, and blocks a second review', async () => {
    const res = await request(app).post(`/api/recommendations/${planId}/review`).set(as('coordinator')).send({ action: 'approve' });
    expect(res.status).toBe(200);
    expect(res.body.missions_created).toHaveLength(2);
    const again = await request(app).post(`/api/recommendations/${planId}/review`).set(as('coordinator')).send({ action: 'approve' });
    expect(again.status).toBe(409);
    const rows = db.prepare('SELECT id, resource_id, qr_token FROM missions').all() as Array<Record<string, string>>;
    lyariId = rows.find((r) => r.resource_id === 'r-khi-lyari-cool')!.id;
    ambId = rows.find((r) => r.resource_id === 'r-khi-amb-ks1')!.id;
    expect(rows.every((r) => /^CG-[A-Z2-9]{6}$/.test(r.qr_token))).toBe(true);
  });

  it('does not reuse a resource that is already on a mission', async () => {
    const plan2 = await request(app).post(`/api/incidents/${INC}/plan`).set(as('coordinator'));
    const res = await request(app).post(`/api/recommendations/${plan2.body.recommendation.id}/review`).set(as('coordinator')).send({ action: 'approve' });
    expect(res.body.missions_created).toHaveLength(0);
    expect(res.body.missions_skipped[0].reason).toBe('Already on another mission');
  });

  it('hides check-in codes from field devices', async () => {
    const field = await request(app).get('/api/missions').set(as('field'));
    expect(field.status).toBe(200);
    expect(field.body.every((m: Record<string, unknown>) => m.check_in_code === undefined && m.qr_token === undefined)).toBe(true);
    const coord = await request(app).get(`/api/incidents/${INC}/overview`).set(as('coordinator'));
    expect(coord.body.missions[0].check_in_code).toMatch(/^CG-/);
    const audit = await request(app).get(`/api/incidents/${INC}/overview`).set(as('auditor'));
    expect(audit.body.missions[0].check_in_code).toBeUndefined();
  });

  it('only allows the next status step and never "completed" directly', async () => {
    const field = as('field');
    expect((await request(app).post(`/api/missions/${lyariId}/status`).set(field).send({ status: 'completed' })).status).toBe(400);
    expect((await request(app).post(`/api/missions/${lyariId}/status`).set(field).send({ status: 'arrived' })).status).toBe(409);
    expect((await request(app).post(`/api/missions/${lyariId}/evidence`).set(field).send({})).status).toBe(409);
    for (const s of ['accepted', 'en_route', 'arrived']) {
      const r = await request(app).post(`/api/missions/${lyariId}/status`).set(field).send({ status: s });
      expect(r.status).toBe(200);
    }
    expect((await request(app).post(`/api/missions/${lyariId}/status`).set(as('coordinator')).send({ status: 'arrived' })).status).toBe(403);
  });

  it('flags evidence with a wrong code, typed-in GPS and thin notes', async () => {
    const res = await request(app)
      .post(`/api/missions/${lyariId}/evidence`)
      .set(as('field'))
      .send({ check_in_code: 'CG-WRONG1', gps_lat: 24.864, gps_lon: 67.005, gps_source: 'manual', notes: 'abc' });
    expect(res.status).toBe(201);
    expect(res.body.mission.status).toBe('flagged');
    expect(res.body.verification.flags).toEqual(['CODE_MISMATCH', 'GPS_MANUAL', 'NOTES_TOO_SHORT']);
  });

  it('lets a coordinator send a flagged check-in back, then completes on a valid one', async () => {
    expect((await request(app).post(`/api/missions/${lyariId}/review`).set(as('coordinator')).send({ action: 'reopen', notes: '' })).status).toBe(400);
    const reopen = await request(app).post(`/api/missions/${lyariId}/review`).set(as('coordinator')).send({ action: 'reopen', notes: 'Wrong code, please redo' });
    expect(reopen.body.status).toBe('arrived');
    const code = (db.prepare('SELECT qr_token FROM missions WHERE id = ?').get(lyariId) as { qr_token: string }).qr_token;
    const ok = await request(app)
      .post(`/api/missions/${lyariId}/evidence`)
      .set(as('field'))
      .send({ check_in_code: code.toLowerCase(), gps_lat: 24.8645, gps_lon: 67.0055, gps_source: 'device', notes: 'Centre open, fans on, 40 people inside' });
    expect(ok.body.mission.status).toBe('completed');
    expect(ok.body.verification.flags).toEqual([]);
  });

  it('flags a check-in made too far from the site', async () => {
    const field = as('field');
    for (const s of ['accepted', 'en_route', 'arrived']) await request(app).post(`/api/missions/${ambId}/status`).set(field).send({ status: s });
    const code = (db.prepare('SELECT qr_token FROM missions WHERE id = ?').get(ambId) as { qr_token: string }).qr_token;
    const res = await request(app)
      .post(`/api/missions/${ambId}/evidence`)
      .set(field)
      .send({ check_in_code: code, gps_lat: 24.86, gps_lon: 67.01, gps_source: 'device', notes: 'Ambulance parked at station' });
    expect(res.body.verification.flags).toEqual(['GPS_TOO_FAR']);
    const confirm = await request(app).post(`/api/missions/${ambId}/review`).set(as('coordinator')).send({ action: 'confirm', notes: 'Called team, confirmed by phone' });
    expect(confirm.body.status).toBe('completed');
  });
});

describe('advisories and founder checkpoint', () => {
  it('releases an advisory only through review, and never after rejection', async () => {
    const draft = await request(app).post(`/api/incidents/${INC}/advisory`).set(as('coordinator'));
    expect(draft.status).toBe(201);
    const id = draft.body.advisory.id;
    expect((await request(app).post(`/api/recommendations/${id}/review`).set(as('coordinator')).send({ action: 'edit', missions: [{ resource_id: 'x' }] })).status).toBe(400);
    expect((await request(app).post(`/api/recommendations/${id}/review`).set(as('coordinator')).send({ action: 'reject', review_notes: 'Wording unclear' })).status).toBe(200);
    expect((await request(app).post(`/api/recommendations/${id}/review`).set(as('coordinator')).send({ action: 'approve' })).status).toBe(409);
    const run = db.prepare("SELECT uncertainty FROM agent_runs WHERE agent_name = 'public_communication'").get() as { uncertainty: string };
    expect(run.uncertainty).toBe('medium');
  });

  it('lets only the founder approve outreach drafts', async () => {
    const res = await request(app).post('/api/founder/run').set(as('founder')).send({ country_code: 'PK', target_district: 'Malir' });
    expect(res.status).toBe(201);
    const id = res.body.recommendation.id;
    expect((await request(app).post(`/api/recommendations/${id}/review`).set(as('coordinator')).send({ action: 'approve' })).status).toBe(403);
    const ok = await request(app).post(`/api/recommendations/${id}/review`).set(as('founder')).send({ action: 'approve' });
    expect(ok.body.recommendation.status).toBe('approved');
  });
});

describe('resources and audit', () => {
  it('validates capacity against the total on record', async () => {
    const coord = as('coordinator');
    expect((await request(app).post('/api/resources/r-khi-orangi-cool/verify').set(coord).send({ status: 'available', capacity_available: 99999 })).status).toBe(400);
    expect((await request(app).post('/api/resources/r-khi-orangi-cool/verify').set(as('founder')).send({ status: 'available' })).status).toBe(403);
    const ok = await request(app).post('/api/resources/r-khi-orangi-cool/verify').set(as('field')).send({ status: 'available', capacity_available: 120 });
    expect(ok.status).toBe(200);
    expect(ok.body.is_stale).toBe(false);
    const res = await request(app).get('/api/resources/districts?country=PK&hazard=heatwave').set(coord);
    const west = res.body.districts.find((d: Record<string, unknown>) => d.name === 'Karachi West');
    expect(west.has_gap).toBe(false);
  });

  it('keeps the audit log append-only', async () => {
    expect(() => db.exec("UPDATE audit_events SET action = 'x'")).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM audit_events')).toThrow(/append-only/);
    const res = await request(app).get(`/api/audit?incidentId=${INC}`).set(as('auditor'));
    const actions = res.body.map((e: Record<string, unknown>) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['plan_proposed', 'allocation_approved', 'evidence_submitted', 'checkin_reopened']));
    expect((await request(app).get('/api/audit').set(as('field'))).status).toBe(403);
  });

  it('explains when the agent service is down', async () => {
    const res = await request(app).post(`/api/incidents/${INC}/sitrep`).set(as('auditor'));
    expect(res.status).toBe(201);
    const closed = await request(app).patch(`/api/incidents/${INC}`).set(as('coordinator')).send({ status: 'closed' });
    expect(closed.body.status).toBe('closed');
    expect((await request(app).post(`/api/incidents/${INC}/plan`).set(as('coordinator'))).status).toBe(409);
  });
});

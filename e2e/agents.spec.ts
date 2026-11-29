import { expect, test } from '@playwright/test';
import { api, apiLogin, type Session } from './helpers';

/**
 * Every agent workflow against the real running services: assess → plan → approve → field check-in →
 * situation report → advisory → release, and Founder Studio. Creates its own drill and closes it.
 */

interface Overview {
  assessment: { summary: string; districts_affected: number } | null;
  assessment_runs: Array<{ agent_name: string }>;
  missions: Array<{ id: string; status: string; check_in_code?: string; target_lat: number; target_lon: number }>;
  sitrep: { metrics: { total_missions: number; completed: number; flagged: number } } | null;
  advisory: { status: string; payload: { drafts: Array<{ lang: string; text: string }> } } | null;
}

const as = <T>(s: Session, method: string, path: string, body?: unknown) => api<T>(s, method, path, body);

test('response agents: from a new drill to a released advisory', async () => {
  const coordinator = await apiLogin('coordinator');
  const field = await apiLogin('field');
  // Facility data goes stale after 24 h, so confirm the Karachi records first.
  const resources = await as<Array<{ id: string; status: string; district_id: string }>>(coordinator, 'GET', '/api/resources?country=PK');
  for (const r of resources.filter((x) => x.status === 'available' || x.status === 'limited')) {
    await as(coordinator, 'POST', `/api/resources/${r.id}/verify`, { status: r.status });
  }
  const incident = await as<{ id: string }>(coordinator, 'POST', '/api/incidents', {
    title: `QA drill ${Date.now().toString(36)}`, country_code: 'PK', admin_level_1: 'Sindh', hazard_type: 'heatwave', severity: 'extreme', lat: 24.86, lon: 67.01,
  });
  const overview = () => as<Overview>(coordinator, 'GET', `/api/incidents/${incident.id}/overview`);
  try {
    await as(coordinator, 'POST', `/api/incidents/${incident.id}/assess`);
    let o = await overview();
    expect(o.assessment!.districts_affected).toBeGreaterThan(0);
    expect(o.assessment_runs.map((r) => r.agent_name)).toEqual(
      ['hazard_intelligence', 'gis_risk', 'resource_intelligence', 'impact_assessment', 'assessment_summary'],
    );

    const plan = await as<{ recommendation: { id: string; payload: { missions: unknown[] } } }>(coordinator, 'POST', `/api/incidents/${incident.id}/plan`);
    expect((await overview()).missions, 'nothing is dispatched before approval').toHaveLength(0);
    const decision = await as<{ missions_created: unknown[] }>(coordinator, 'POST', `/api/recommendations/${plan.recommendation.id}/review`, { action: 'approve' });
    expect(decision.missions_created.length).toBeGreaterThan(0);
    await expect(as(coordinator, 'POST', `/api/recommendations/${plan.recommendation.id}/review`, { action: 'approve' })).rejects.toThrow(/409/);

    o = await overview();
    const [good, bad] = o.missions;
    const checkIn = async (m: Overview['missions'][number], code: string) => {
      for (const status of ['accepted', 'en_route', 'arrived']) await as(field, 'POST', `/api/missions/${m.id}/status`, { status });
      return as<{ verification: { next_status: string } }>(field, 'POST', `/api/missions/${m.id}/evidence`, {
        check_in_code: code, gps_lat: m.target_lat, gps_lon: m.target_lon, gps_source: 'device', notes: 'Browser test: site open and staffed.',
      });
    };
    const fieldView = await as<Array<{ check_in_code?: string }>>(field, 'GET', '/api/missions');
    expect(fieldView.every((m) => !m.check_in_code), 'field teams never receive codes').toBe(true);
    expect((await checkIn(good, good.check_in_code!)).verification.next_status).toBe('completed');
    if (bad) {
      expect((await checkIn(bad, 'CG-WRONG1')).verification.next_status).toBe('flagged');
      await as(coordinator, 'POST', `/api/missions/${bad.id}/review`, { action: 'confirm', notes: 'Confirmed by phone.' });
    }

    await as(coordinator, 'POST', `/api/incidents/${incident.id}/sitrep`);
    o = await overview();
    expect(o.sitrep!.metrics.completed).toBe(bad ? 2 : 1);
    expect(o.sitrep!.metrics.total_missions).toBe(o.missions.length);

    const advisory = await as<{ advisory: { id: string } }>(coordinator, 'POST', `/api/incidents/${incident.id}/advisory`);
    o = await overview();
    expect(o.advisory!.status).toBe('pending');
    for (const d of o.advisory!.payload.drafts) expect(d.text, d.lang).toContain('1122');
    await as(coordinator, 'POST', `/api/recommendations/${advisory.advisory.id}/review`, { action: 'approve' });
    expect((await overview()).advisory!.status).toBe('approved');
  } finally {
    // Closing the drill frees its resources.
    await as(coordinator, 'PATCH', `/api/incidents/${incident.id}`, { status: 'closed' });
  }
});

test('founder agents: research produces a draft that needs approval', async () => {
  const founder = await apiLogin('founder');
  const out = await as<{ recommendation: { id: string; status: string; payload: { district: string; disclosure: { agent_steps: number } } }; agent_runs: unknown[] }>(
    founder, 'POST', '/api/founder/run', { country_code: 'IN' },
  );
  expect(out.agent_runs).toHaveLength(6);
  expect(out.recommendation.status).toBe('pending');
  expect(out.recommendation.payload.disclosure.agent_steps).toBe(6);
  const reviewed = await as<{ recommendation: { status: string } }>(founder, 'POST', `/api/recommendations/${out.recommendation.id}/review`, {
    action: 'reject', review_notes: 'Browser test run.',
  });
  expect(reviewed.recommendation.status).toBe('rejected');
});

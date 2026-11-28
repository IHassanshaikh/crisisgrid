import type { AgentRun, Mission, Overview, PlanPayload, Recommendation } from '@/lib/types';

export const run = (over: Partial<AgentRun> = {}): AgentRun => ({
  id: Math.random().toString(36).slice(2),
  run_group_id: 'g1',
  agent_name: 'gis_risk',
  model_name: 'haversine-coverage',
  inputs_json: '{}',
  outputs_json: '{"ok":true}',
  assumptions: 'Coverage within 6 km.',
  uncertainty: 'medium',
  tokens_in: 0,
  tokens_out: 0,
  duration_ms: 3,
  created_at: '2026-11-27T10:00:00Z',
  ...over,
});

export const plan = (status: Recommendation['status'] = 'pending'): Recommendation<PlanPayload> => ({
  id: 'rec-1',
  incident_id: 'inc-1',
  type: 'allocation',
  status,
  reviewed_by: null,
  reviewed_at: status === 'pending' ? null : '2026-11-27T10:00:00Z',
  review_notes: null,
  created_at: '2026-11-27T09:00:00Z',
  payload: {
    summary: '2 actions proposed using verified resources only.',
    missions: [
      { resource_id: 'r1', resource_name: 'Lyari cooling centre', category: 'cooling_center', action_type: 'activate', district_id: 'd1', district_name: 'Karachi South', title: 'Open Lyari cooling centre for residents of Karachi South', assigned_team: 'Team 1', distance_km: 0.7, deadline_hours: 8, priority: 'normal' },
      { resource_id: 'r2', resource_name: 'Ambulance KS-1', category: 'ambulance', action_type: 'dispatch', district_id: 'd2', district_name: 'Malir', title: 'Station Ambulance KS-1 in Malir', assigned_team: 'Team 2', distance_km: 22, deadline_hours: 3, priority: 'urgent' },
    ],
    excluded: [{ id: 'r9', name: 'Orangi cooling centre', category: 'cooling_center', reason: 'not_verified_24h', reason_label: 'Not verified in the last 24 hours' }],
    still_uncovered: [],
    handoffs: [{ department: 'PDMA Sindh', task: 'Approve this plan.' }],
  },
});

export const mission = (over: Partial<Mission> = {}): Mission => ({
  id: 'm1',
  incident_id: 'inc-1',
  incident_title: 'Karachi heatwave',
  hazard_type: 'heatwave',
  resource_id: 'r1',
  resource_name: 'Lyari cooling centre',
  resource_category: 'cooling_center',
  district_name: 'Karachi South',
  action_type: 'activate',
  title: 'Open Lyari cooling centre',
  assigned_team: 'Team 1',
  target_lat: 24.86,
  target_lon: 67.0,
  distance_km: 0.7,
  status: 'pending',
  deadline: new Date(Date.now() + 3 * 3600_000).toISOString(),
  completed_at: null,
  created_at: '2026-11-27T09:00:00Z',
  last_issues: [],
  last_notes: null,
  ...over,
});

export const overview = (over: Partial<Overview> = {}): Overview => ({
  incident: {
    id: 'inc-1', country_code: 'PK', admin_level_1: 'Sindh', title: 'Karachi heatwave', hazard_type: 'heatwave', severity: 'extreme',
    is_simulated: 1, status: 'active', source: null, lat: 24.89, lon: 67.06, impact_radius_km: 45, created_at: '2026-11-27T09:00:00Z',
  },
  rules: { hazard: { label: 'Heatwave', coverage: { label: 'cooling centre', radius_km: 6 } }, staleness_hours: 24 },
  assessment: null,
  assessment_runs: [],
  plan: null,
  plan_runs: [],
  missions: [],
  sitrep: null,
  sitrep_runs: [],
  advisory: null,
  advisory_runs: [],
  ...over,
});

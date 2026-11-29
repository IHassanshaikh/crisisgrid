"""Planning workflow: Resource allocation (OR-Tools) -> Mission planning -> Inter-agency handoffs.

Fully deterministic. The output is a *proposal*; nothing is dispatched until a
coordinator approves it through the API.
"""
from __future__ import annotations

import time
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from app import hazards
from app.config import Settings, get_settings
from app.tools.allocator import solve_resource_allocation
from app.tools.db_tools import affected_districts, committed_resource_ids, get_incident, resources_in_reach

EXCLUSION_LABELS = {
    'already_assigned': 'Already on another mission',
    'not_verified_24h': 'Not verified in the last 24 hours',
    'status_unknown': 'Status unknown',
    'status_unavailable': 'Marked unavailable',
    'no_capacity': 'No capacity left',
    'out_of_range': 'Too far from any affected district',
}

ACTION_TEXT = {
    'hospital': 'Prepare {res} for {hazard} patients from {district}',
    'cooling_center': 'Open {res} for residents of {district}',
    'shelter': 'Open {res} for families from {district}',
    'water_point': 'Keep {res} running for {district}',
    'ambulance': 'Station {res} in {district}',
    'rescue_team': 'Send {res} to {district}',
    'water_tanker': 'Send {res} to {district}',
    'supply_depot': 'Send supplies from {res} to {district}',
}


class AllocationState(TypedDict, total=False):
    db_path: str
    settings: Settings
    incident: dict[str, Any]
    districts: list[dict[str, Any]]
    allocation_result: dict[str, Any]
    draft_missions: list[dict[str, Any]]
    agent_runs: list[dict[str, Any]]
    recommendation: dict[str, Any]


def resource_allocation_node(state: AllocationState) -> AllocationState:
    t0 = time.perf_counter()
    inc = state['incident']
    districts = affected_districts(state['db_path'], inc)
    resources = resources_in_reach(state['db_path'], inc)
    committed = committed_resource_ids(state['db_path'])
    solved = solve_resource_allocation(inc['hazard_type'], districts, resources, committed)
    for e in solved['excluded']:
        e['reason_label'] = EXCLUSION_LABELS.get(e['reason'], e['reason'])

    runs = list(state.get('agent_runs', []))
    runs.append({
        'agent_name': 'resource_allocation',
        'model_name': 'google-ortools:cbc',
        'inputs_json': {
            'districts': len(districts),
            'resources_considered': len(resources),
            'already_committed': len(committed),
        },
        'outputs_json': solved,
        'assumptions': (
            'Only resources verified in the last 24 h. Fixed facilities serve their own district or within their '
            'service radius; mobile units only within their maximum dispatch distance. '
            'One resource per category per district, max 3 per district.'
        ),
        'uncertainty': 'medium' if solved['excluded'] else 'low',
        'tokens_in': 0,
        'tokens_out': 0,
        'duration_ms': max(1, int((time.perf_counter() - t0) * 1000)),
    })
    return {'districts': districts, 'allocation_result': solved, 'agent_runs': runs}


def mission_planning_node(state: AllocationState) -> AllocationState:
    t0 = time.perf_counter()
    inc = state['incident']
    hazard_label = hazards.hazard(inc['hazard_type'])['label'].lower()
    region = inc['admin_level_1']
    team_prefix = f'PDMA {region}' if inc['country_code'] == 'PK' else f'{region} SDMA'
    missions = []
    for idx, a in enumerate(state['allocation_result']['assignments'], start=1):
        template = ACTION_TEXT.get(a['category'], 'Deploy {res} to {district}')
        urgent = a['has_gap']
        missions.append({
            'resource_id': a['resource_id'],
            'resource_name': a['resource_name'],
            'category': a['category'],
            'action_type': a['action_type'],
            'district_id': a['district_id'],
            'district_name': a['district_name'],
            'title': template.format(res=a['resource_name'], district=a['district_name'], hazard=hazard_label),
            'assigned_team': f'{team_prefix} field team {idx}',
            'target_lat': a['target_lat'],
            'target_lon': a['target_lon'],
            'distance_km': a['distance_km'],
            'deadline_hours': 3 if urgent and inc['severity'] == 'extreme' else 4 if urgent else 8,
            'priority': 'urgent' if urgent else 'normal',
        })
    runs = list(state.get('agent_runs', []))
    runs.append({
        'agent_name': 'mission_planning',
        'model_name': 'rules',
        'inputs_json': {'assignments': len(missions)},
        'outputs_json': {'missions': missions},
        'assumptions': 'Districts without cover get a 4 h deadline (3 h if severity is extreme); others 8 h.',
        'uncertainty': 'low',
        'tokens_in': 0,
        'tokens_out': 0,
        'duration_ms': max(1, int((time.perf_counter() - t0) * 1000)),
    })
    return {'draft_missions': missions, 'agent_runs': runs}


def interagency_coordination_node(state: AllocationState) -> AllocationState:
    inc = state['incident']
    missions = state['draft_missions']
    solved = state['allocation_result']
    covered = {m['district_name'] for m in missions}
    gap_districts = [d['name'] for d in state['districts'] if d['has_gap']]
    still_uncovered = [n for n in gap_districts if n not in covered]

    if inc['country_code'] == 'PK':
        lead = 'PDMA Sindh with district DDMAs' if inc['admin_level_1'] == 'Sindh' else f"PDMA {inc['admin_level_1']}"
        health = f"{inc['admin_level_1']} Health Department and Rescue 1122"
    else:
        lead = f"SDMA {inc['admin_level_1']} with district DDMAs"
        health = f"{inc['admin_level_1']} Health Department and 108 ambulance service"
    handoffs = [
        {'department': lead, 'task': 'Approve this plan and brief district teams.'},
        {'department': health, 'task': 'Prepare beds and ambulance routing for the listed districts.'},
    ]
    if inc['hazard_type'] in ('flood', 'cyclone'):
        handoffs.append({'department': 'Irrigation / Met department', 'task': 'Share river or storm updates every 3 hours.'})
    if still_uncovered:
        handoffs.append({
            'department': 'NDMA' if inc['country_code'] == 'PK' else 'NDMA / NDRF',
            'task': f"Request outside support for {', '.join(still_uncovered)}: no local resource can reach them.",
        })

    n_ex = len(solved['excluded'])
    summary = f"{len(missions)} action{'' if len(missions) == 1 else 's'} proposed using verified resources only."
    if n_ex:
        summary += f" {n_ex} resource{' was' if n_ex == 1 else 's were'} left out (see reasons)." 
    if still_uncovered:
        summary += f" Still uncovered: {', '.join(still_uncovered)}."

    recommendation = {
        'type': 'allocation',
        'incident_id': inc['id'],
        'requires_human_approval': True,
        'summary': summary,
        'missions': missions,
        'excluded': solved['excluded'],
        'still_uncovered': still_uncovered,
        'handoffs': handoffs,
        'solver_status': solved['status'],
    }
    runs = list(state.get('agent_runs', []))
    runs.append({
        'agent_name': 'interagency_coordination',
        'model_name': 'rules',
        'inputs_json': {'country_code': inc['country_code'], 'missions': len(missions)},
        'outputs_json': {'handoffs': handoffs, 'still_uncovered': still_uncovered},
        'assumptions': 'Lead agency by country and province/state. Handoffs are suggestions for the coordinator.',
        'uncertainty': 'low',
        'tokens_in': 0,
        'tokens_out': 0,
        'duration_ms': 1,
    })
    return {'agent_runs': runs, 'recommendation': recommendation}


def _build():
    g = StateGraph(AllocationState)
    g.add_node('resource_allocation', resource_allocation_node)
    g.add_node('mission_planning', mission_planning_node)
    g.add_node('interagency_coordination', interagency_coordination_node)
    g.add_edge(START, 'resource_allocation')
    g.add_edge('resource_allocation', 'mission_planning')
    g.add_edge('mission_planning', 'interagency_coordination')
    g.add_edge('interagency_coordination', END)
    return g.compile()


ALLOCATION_GRAPH = _build()


def run_allocation(incident_id: str, db_path: str | None = None, settings: Settings | None = None) -> dict[str, Any] | None:
    cfg = settings or get_settings()
    resolved = db_path or cfg.db_path
    incident = get_incident(resolved, incident_id)
    if not incident:
        return None
    final = ALLOCATION_GRAPH.invoke({'db_path': resolved, 'settings': cfg, 'incident': incident, 'agent_runs': []})
    return {'agent_runs': final['agent_runs'], 'recommendation': final['recommendation']}

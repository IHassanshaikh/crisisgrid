"""Deterministic resource allocation with Google OR-Tools (CBC).

Rules (all enforced before the solver sees a pair):
- Only usable resources: verified within the staleness window, status available/limited.
- Only categories the hazard needs.
- Resources already committed to an unfinished mission are skipped.
- Fixed facilities (hospital, cooling centre, shelter, water point) are never "moved":
  they can only be *activated* for a district they sit in or within their service radius.
- Mobile assets (ambulance, rescue team, tankers, supplies) can be *dispatched* only
  within their category's maximum dispatch distance.
- Each resource is used once; each district gets at most one resource per category
  and at most ``max_per_district`` in total.
"""
from __future__ import annotations

import math
from typing import Any

from ortools.linear_solver import pywraplp

from app import hazards
from app.tools.db_tools import haversine_km

CATEGORY_WEIGHT = {
    'rescue_team': 1.5,
    'shelter': 1.4,
    'cooling_center': 1.4,
    'hospital': 1.2,
    'ambulance': 1.1,
    'water_tanker': 1.0,
    'water_point': 0.9,
    'supply_depot': 0.8,
}


def _reason_excluded(r: dict[str, Any], needs: set[str], committed: set[str]) -> str | None:
    if r['category'] not in needs:
        return None  # not relevant to this hazard; silently ignored
    if r['id'] in committed:
        return 'already_assigned'
    if r['is_stale']:
        return 'not_verified_24h'
    if r['status'] not in ('available', 'limited'):
        return f"status_{r['status']}"
    if r.get('capacity_available') is not None and r['capacity_available'] <= 0:
        return 'no_capacity'
    return 'ok'


def solve_resource_allocation(
    hazard_type: str,
    districts: list[dict[str, Any]],
    resources: list[dict[str, Any]],
    committed: set[str] | None = None,
    max_per_district: int = 3,
    max_missions: int = 10,
) -> dict[str, Any]:
    committed = committed or set()
    needs = set(hazards.hazard(hazard_type)['needs'])

    eligible: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []
    for r in resources:
        reason = _reason_excluded(r, needs, committed)
        if reason is None:
            continue
        if reason == 'ok':
            eligible.append(r)
        else:
            excluded.append({'id': r['id'], 'name': r['name'], 'category': r['category'], 'reason': reason})

    pairs: dict[tuple[int, int], dict[str, Any]] = {}
    for ri, r in enumerate(eligible):
        cat = hazards.category(r['category'])
        for di, d in enumerate(districts):
            dist = haversine_km(r['lat'], r['lon'], d['centroid_lat'], d['centroid_lon'])
            if cat['mobility'] == 'fixed':
                in_district = r.get('district_id') == d['id']
                if not (in_district or dist <= cat['service_radius_km']):
                    continue
                action = 'activate'
            else:
                if dist > cat['max_dispatch_km']:
                    continue
                action = 'dispatch'
            need = d['vulnerability_index'] * math.log10(max(d['population'], 10)) / 10.0
            gap_bonus = 1.0 if d.get('has_gap') else 0.0
            # Mobile assets matter most where fixed coverage is missing.
            if action == 'dispatch' and d.get('has_gap'):
                gap_bonus += 0.5
            distance_penalty = dist / max(hazards.max_reach_km(r['category']), 1.0)
            score = CATEGORY_WEIGHT.get(r['category'], 1.0) * (need + gap_bonus) - 0.6 * distance_penalty
            pairs[(ri, di)] = {'distance_km': round(dist, 1), 'score': round(score, 3), 'action': action}

    reachable = {ri for ri, _ in pairs}
    affected_ids = {d['id'] for d in districts}
    for ri, r in enumerate(eligible):
        # Only report out-of-range resources that sit inside the affected area.
        if ri not in reachable and r.get('district_id') in affected_ids:
            excluded.append({'id': r['id'], 'name': r['name'], 'category': r['category'], 'reason': 'out_of_range'})

    if not pairs:
        return {'solver': 'ortools-cbc', 'status': 'no_feasible_assignments', 'assignments': [], 'excluded': excluded}

    solver = pywraplp.Solver.CreateSolver('CBC')
    if solver is None:
        raise RuntimeError('OR-Tools CBC solver unavailable')

    x = {key: solver.BoolVar(f'x_{key[0]}_{key[1]}') for key in pairs}

    for ri in range(len(eligible)):
        terms = [x[k] for k in pairs if k[0] == ri]
        if terms:
            solver.Add(sum(terms) <= 1)
    for di, _ in enumerate(districts):
        terms = [x[k] for k in pairs if k[1] == di]
        if terms:
            solver.Add(sum(terms) <= max_per_district)
        by_cat: dict[str, list[Any]] = {}
        for k in pairs:
            if k[1] == di:
                by_cat.setdefault(eligible[k[0]]['category'], []).append(x[k])
        for terms in by_cat.values():
            solver.Add(sum(terms) <= 1)
    solver.Add(sum(x.values()) <= max_missions)

    # Only positive-value assignments are worth proposing.
    solver.Maximize(solver.Sum(pairs[k]['score'] * x[k] for k in pairs if pairs[k]['score'] > 0))
    for k in pairs:
        if pairs[k]['score'] <= 0:
            solver.Add(x[k] == 0)

    status = solver.Solve()
    assignments: list[dict[str, Any]] = []
    if status in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        for (ri, di), meta in pairs.items():
            if x[(ri, di)].solution_value() > 0.5:
                r, d = eligible[ri], districts[di]
                assignments.append({
                    'resource_id': r['id'],
                    'resource_name': r['name'],
                    'category': r['category'],
                    'mobility': r['mobility'],
                    'action_type': meta['action'],
                    'district_id': d['id'],
                    'district_name': d['name'],
                    'admin_level_1': d['admin_level_1'],
                    'authority_body': d['authority_body'],
                    'target_lat': r['lat'] if meta['action'] == 'activate' else d['centroid_lat'],
                    'target_lon': r['lon'] if meta['action'] == 'activate' else d['centroid_lon'],
                    'distance_km': meta['distance_km'],
                    'score': meta['score'],
                    'has_gap': bool(d.get('has_gap')),
                    'capacity_available': r.get('capacity_available'),
                    'capacity_unit': r.get('capacity_unit'),
                })

    assignments.sort(key=lambda a: -a['score'])
    return {
        'solver': 'ortools-cbc',
        'status': 'optimal' if status == pywraplp.Solver.OPTIMAL else 'feasible',
        'assignments': assignments,
        'excluded': excluded,
    }

from __future__ import annotations

import sqlite3

from app import hazards
from app.graphs.allocation_graph import run_allocation
from app.tools.db_tools import affected_districts, get_incident, haversine_km, resources_in_reach
from app.tools.allocator import solve_resource_allocation


def _resources(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rows = {r['id']: dict(r) for r in conn.execute('SELECT * FROM resources')}
    conn.close()
    return rows


def test_karachi_plan_uses_only_fresh_local_resources(db_path, offline_settings):
    result = run_allocation('inc-karachi-heat', db_path=db_path, settings=offline_settings)
    rec = result['recommendation']
    missions = rec['missions']
    assert missions, 'expected at least one proposed action'
    res = _resources(db_path)

    excluded_ids = {e['id'] for e in rec['excluded']}
    for stale in ('r-khi-orangi-cool', 'r-khi-orangi-water', 'r-khi-amb-kr4'):
        assert stale in excluded_ids
        assert stale not in {m['resource_id'] for m in missions}

    for m in missions:
        r = res[m['resource_id']]
        cat = hazards.category(r['category'])
        assert m['distance_km'] <= hazards.max_reach_km(r['category']) or r['district_id'] == m['district_id']
        if cat['mobility'] == 'fixed':
            assert m['action_type'] == 'activate'
        else:
            assert m['action_type'] == 'dispatch'
    # Each resource used once
    assert len({m['resource_id'] for m in missions}) == len(missions)
    assert rec['requires_human_approval'] is True


def test_no_far_dispatch_when_local_resources_are_down(db_path):
    """Regression: previously sent a Lahore hospital 715 km to Quetta."""
    conn = sqlite3.connect(db_path)
    conn.execute("UPDATE resources SET status = 'unavailable' WHERE district_id LIKE 'pk-karachi%' OR district_id IN ('pk-korangi','pk-malir','pk-keamari')")
    conn.commit()
    conn.close()
    inc = get_incident(db_path, 'inc-karachi-heat')
    solved = solve_resource_allocation('heatwave', affected_districts(db_path, inc), resources_in_reach(db_path, inc))
    assert solved['assignments'] == []


def test_committed_resources_are_not_reused(db_path, offline_settings):
    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO missions (id, incident_id, resource_id, action_type, title, status) "
        "VALUES ('m-x', 'inc-karachi-heat', 'r-khi-amb-ks1', 'dispatch', 'busy', 'en_route')"
    )
    conn.commit()
    conn.close()
    rec = run_allocation('inc-karachi-heat', db_path=db_path, settings=offline_settings)['recommendation']
    assert 'r-khi-amb-ks1' not in {m['resource_id'] for m in rec['missions']}
    assert any(e['id'] == 'r-khi-amb-ks1' and e['reason'] == 'already_assigned' for e in rec['excluded'])


def test_flood_plan_uses_flood_resources(db_path, offline_settings):
    rec = run_allocation('inc-sindh-flood', db_path=db_path, settings=offline_settings)['recommendation']
    cats = {m['category'] for m in rec['missions']}
    assert 'cooling_center' not in cats
    assert cats & {'rescue_team', 'shelter'}
    inc = get_incident(db_path, 'inc-sindh-flood')
    for m in rec['missions']:
        assert haversine_km(inc['lat'], inc['lon'], m['target_lat'], m['target_lon']) < inc['impact_radius_km'] + 30

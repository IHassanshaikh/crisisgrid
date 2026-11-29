from __future__ import annotations

import sqlite3

from app.graphs.allocation_graph import run_allocation


def _execute(db_path, sql):
    conn = sqlite3.connect(db_path)
    conn.execute(sql)
    conn.commit()
    conn.close()


def test_resources_of_a_closed_incident_are_free_again(db_path, offline_settings):
    _execute(
        db_path,
        "INSERT INTO missions (id, incident_id, resource_id, action_type, title, status) "
        "VALUES ('m-x', 'inc-sindh-flood', 'r-khi-amb-ks1', 'dispatch', 'busy', 'en_route')",
    )

    def reason():
        rec = run_allocation('inc-karachi-heat', db_path=db_path, settings=offline_settings)['recommendation']
        return {e['id']: e['reason'] for e in rec['excluded']}.get('r-khi-amb-ks1')

    assert reason() == 'already_assigned'
    _execute(db_path, "UPDATE incidents SET status = 'closed' WHERE id = 'inc-sindh-flood'")
    assert reason() is None


def test_field_teams_are_named_for_the_incident_province(db_path, offline_settings):
    _execute(db_path, "UPDATE incidents SET admin_level_1 = 'Punjab' WHERE id = 'inc-karachi-heat'")
    missions = run_allocation('inc-karachi-heat', db_path=db_path, settings=offline_settings)['recommendation']['missions']
    assert missions
    assert all(m['assigned_team'].startswith('PDMA Punjab field team ') for m in missions)

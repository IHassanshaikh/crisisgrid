from __future__ import annotations

from app.graphs.founder_graph import run_founder_workflow


def test_founder_workflow_runs_six_agents_with_honest_disclosure(db_path, offline_settings):
    out = run_founder_workflow('PK', 'Karachi West', db_path=db_path, settings=offline_settings)
    names = [r['agent_name'] for r in out['agent_runs']]
    assert names == ['market_intelligence', 'partner_discovery', 'partner_qualification',
                     'feasibility', 'pilot_planning', 'outreach']
    rec = out['recommendation']
    assert rec['district'] == 'Karachi West'
    assert rec['market']['population'] == 2679380
    assert rec['type'] == 'founder_outreach' and rec['requires_human_approval']
    assert all(p['status'] == 'Needs manual verification' for p in rec['partners'])
    assert rec['outreach_draft']['recipient'] == rec['partners'][0]['name']
    assert rec['time_saved']['note'].startswith('Manual time is a declared estimate')
    assert rec['disclosure']['ai_calls'] == 0  # offline run
    assert 'Curated static list' in out['agent_runs'][1]['outputs_json']['partners'][0]['source']


def test_founder_defaults_to_top_gap_district_in_india(db_path, offline_settings):
    rec = run_founder_workflow('IN', None, db_path=db_path, settings=offline_settings)['recommendation']
    assert rec['market']['has_cooling_gap'] is True
    assert rec['feasibility']['currency'] == 'INR'

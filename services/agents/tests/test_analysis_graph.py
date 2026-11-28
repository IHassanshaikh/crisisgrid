from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.config import Settings
from app.graphs import analysis_graph
from app.graphs.analysis_graph import run_analysis
from app.main import app
from tests.conftest import FakeGemini


def test_karachi_assessment_covers_only_karachi(db_path, offline_settings, monkeypatch):
    monkeypatch.setattr(analysis_graph, '_fetch_weather', lambda lat, lon: {'status': 'unavailable'})
    result = run_analysis('inc-karachi-heat', db_path=db_path, settings=offline_settings)
    a = result['assessment']
    names = {d['name'] for d in a['districts']}
    assert names == {'Karachi Central', 'Karachi East', 'Karachi South', 'Karachi West', 'Keamari', 'Korangi', 'Malir'}
    gaps = {d['name'] for d in a['districts'] if d['has_gap']}
    # Central, East and Malir have no verified cooling centre. Karachi West's own centre is
    # stale, but Baldia (Keamari) is within 6 km, so it still counts as covered.
    assert gaps == {'Karachi Central', 'Karachi East', 'Malir'}
    assert a['population_affected'] == sum(d['population'] for d in a['districts'])
    assert {r['name'] for r in a['needs_check']} >= {'Orangi cooling centre', 'Ambulance KR-4'}
    assert a['summary_written_by'] == 'rules'
    agent_names = [r['agent_name'] for r in result['agent_runs']]
    assert agent_names[:4] == ['hazard_intelligence', 'gis_risk', 'resource_intelligence', 'impact_assessment']


def test_ai_summary_with_invented_numbers_is_rejected(db_path, monkeypatch):
    monkeypatch.setattr(analysis_graph, '_fetch_weather', lambda lat, lon: {'status': 'unavailable'})
    reply = json.dumps({'summary': 'About 45000 people need help in Karachi right now today.', 'recommended_actions': ['Act now.']})
    monkeypatch.setattr('app.llm_client._call_gemini', lambda s, u, cfg, f=None: (json.loads(reply), reply, 10, 10))
    cfg = Settings(db_path=db_path, llm_provider='gemini', gemini_api_key='test')
    a = run_analysis('inc-karachi-heat', db_path=db_path, settings=cfg)['assessment']
    assert a['summary_written_by'] == 'rules'
    assert 'validation' in (a['summary_caveat'] or '')


def test_ai_summary_accepted_when_grounded(db_path, monkeypatch):
    monkeypatch.setattr(analysis_graph, '_fetch_weather', lambda lat, lon: {'status': 'unavailable'})
    reply = json.dumps({'summary': 'Seven districts are affected. Karachi West and Karachi Central lack cover.',
                        'recommended_actions': ['Open cooling centres in Karachi West.']})
    cfg = Settings(db_path=db_path, llm_provider='gemini', gemini_api_key='test')
    monkeypatch.setattr('app.llm_client._call_gemini', lambda s, u, c, f=None: (json.loads(reply), reply, 120, 30))
    result = run_analysis('inc-karachi-heat', db_path=db_path, settings=cfg)
    assert result['assessment']['summary_written_by'] == 'ai'
    impact = next(r for r in result['agent_runs'] if r['agent_name'] == 'impact_assessment')
    assert impact['tokens_in'] == 120 and impact['model_name'] == 'gemini:gemini-2.5-flash'


def test_api_404_and_shared_secret(db_path, monkeypatch):
    monkeypatch.setenv('DB_PATH', db_path)
    monkeypatch.setenv('AGENTS_SHARED_SECRET', 's3cret')
    client = TestClient(app)
    assert client.post('/analyze', json={'incident_id': 'nope'}).status_code == 401
    resp = client.post('/analyze', json={'incident_id': 'nope'}, headers={'x-agents-secret': 's3cret'})
    assert resp.status_code == 404


def test_fake_gemini_client_is_compatible():
    # Guards the FakeGemini helper used elsewhere.
    resp = FakeGemini('{"a": 1}').generate_content('m', 'c', {})
    assert resp.text == '{"a": 1}'

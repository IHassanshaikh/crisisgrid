from __future__ import annotations

import json
import sqlite3

from app.config import Settings
from app.graphs.verification_graph import compile_sitrep, draft_multilingual_advisory


def _add_missions(db_path):
    conn = sqlite3.connect(db_path)
    conn.executescript("""
    INSERT INTO missions (id, incident_id, district_id, resource_id, action_type, title, status, completed_at)
      VALUES ('m-done', 'inc-karachi-heat', 'pk-karachi-south', 'r-khi-lyari-cool', 'activate', 'Open Lyari community cooling centre', 'completed', strftime('%Y-%m-%dT%H:%M:%SZ','now'));
    INSERT INTO missions (id, incident_id, district_id, resource_id, action_type, title, status)
      VALUES ('m-flag', 'inc-karachi-heat', 'pk-karachi-west', 'r-khi-amb-kw3', 'dispatch', 'Station Ambulance KW-3 in Karachi West', 'flagged');
    INSERT INTO missions (id, incident_id, district_id, action_type, title, status)
      VALUES ('m-open', 'inc-karachi-heat', 'pk-malir', 'dispatch', 'Send Malir water tanker fleet to Malir', 'en_route');
    INSERT INTO evidence_logs (mission_id, gps_source, qr_verified, notes, conflict_flags)
      VALUES ('m-done', 'device', 1, 'Centre open, 40 people inside', '[]');
    INSERT INTO evidence_logs (mission_id, gps_source, qr_verified, notes, conflict_flags)
      VALUES ('m-flag', 'manual', 0, 'ok', '["CODE_MISMATCH","GPS_MANUAL"]');
    """)
    conn.commit()
    conn.close()


def test_sitrep_lists_come_from_database(db_path, offline_settings):
    _add_missions(db_path)
    rep = compile_sitrep('inc-karachi-heat', db_path=db_path, settings=offline_settings)['sitrep']
    assert [c['id'] for c in rep['verified_completions']] == ['m-done']
    assert rep['flagged'][0]['issues'] == ['Check-in code did not match', 'Location typed in by hand']
    assert rep['metrics']['completed'] == 1 and rep['metrics']['flagged'] == 1 and rep['metrics']['in_progress'] == 1
    assert any('typed-in location' in c for c in rep['data_quality_caveats'])
    assert {u['district'] for u in rep['unresolved_needs']} == {'Karachi Central', 'Karachi East', 'Malir'}


def test_sitrep_ignores_ai_invented_completions(db_path, monkeypatch):
    """Regression: a fake model reply used to add 'made-up mission' to completions."""
    _add_missions(db_path)
    reply = {'summary': 'One action is complete.', 'verified_completions': ['made-up mission']}
    monkeypatch.setattr('app.llm_client._call_gemini', lambda s, u, c, f=None: (reply, json.dumps(reply), 5, 5))
    cfg = Settings(db_path=db_path, llm_provider='gemini', gemini_api_key='k')
    rep = compile_sitrep('inc-karachi-heat', db_path=db_path, settings=cfg)['sitrep']
    assert [c['title'] for c in rep['verified_completions']] == ['Open Lyari community cooling centre']
    assert rep['summary'] == 'One action is complete.'
    assert rep['summary_written_by'] == 'ai'


def test_flood_advisory_gives_flood_advice(db_path, offline_settings):
    adv = draft_multilingual_advisory('inc-sindh-flood', db_path=db_path, settings=offline_settings)['advisory']
    en = next(d for d in adv['drafts'] if d['lang'] == 'en')['text']
    assert 'flood water' in en and 'cooling' not in en.lower()
    assert '1122' in en and en.startswith('[DRILL')
    langs = [d['lang'] for d in adv['drafts']]
    assert langs == ['en', 'ur']  # Sindhi needs the AI model; offline it is reported missing
    assert any('Sindhi' in n for n in adv['notes'])
    assert next(d for d in adv['drafts'] if d['lang'] == 'ur')['dir'] == 'rtl'


def test_regional_translation_must_keep_helplines(db_path, monkeypatch):
    bad = {'or': 'ଏହା ଏକ ଅନୁବାଦ ଯେଉଁଥିରେ ଫୋନ୍ ନମ୍ବର ନାହିଁ, ଏବଂ ଏହା ଯଥେଷ୍ଟ ଲମ୍ବା ଅଟେ।'}
    monkeypatch.setattr('app.llm_client._call_gemini', lambda s, u, c, f=None: (bad, json.dumps(bad), 5, 5))
    cfg = Settings(db_path=db_path, llm_provider='gemini', gemini_api_key='k')
    adv = draft_multilingual_advisory('inc-odisha-cyclone', db_path=db_path, settings=cfg)['advisory']
    assert [d['lang'] for d in adv['drafts']] == ['en', 'hi']
    good = {'or': '[DRILL] ପୁରୀ ପାଇଁ ବାତ୍ୟା ଚେତାବନୀ। ଜରୁରୀକାଳୀନ: 112, କିମ୍ବା ଆମ୍ବୁଲାନ୍ସ ପାଇଁ 108।'}
    monkeypatch.setattr('app.llm_client._call_gemini', lambda s, u, c, f=None: (good, json.dumps(good), 5, 5))
    adv = draft_multilingual_advisory('inc-odisha-cyclone', db_path=db_path, settings=cfg)['advisory']
    odia = next(d for d in adv['drafts'] if d['lang'] == 'or')
    assert odia['source'] == 'ai_translation'
    en = next(d for d in adv['drafts'] if d['lang'] == 'en')['text']
    assert 'cyclone shelter' in en

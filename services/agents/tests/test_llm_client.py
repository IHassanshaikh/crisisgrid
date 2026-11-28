from __future__ import annotations

from app.config import Settings
from app.llm_client import generate_structured, require_str
from tests.conftest import FakeGemini

FALLBACK = {'summary': 'rule based'}


def test_fallback_when_no_key():
    res = generate_structured('s', 'u', FALLBACK, settings=Settings(db_path=':memory:', llm_provider='gemini'))
    assert res.mode == 'deterministic_fallback'
    assert res.parsed_json == FALLBACK
    assert 'GEMINI_API_KEY' in (res.caveat or '')


def test_gemini_telemetry_and_json_parse():
    cfg = Settings(db_path=':memory:', llm_provider='gemini', gemini_api_key='AQ.test-key')
    res = generate_structured('s', 'u', FALLBACK, settings=cfg,
                              gemini_client_factory=lambda key: FakeGemini('```json\n{"summary": "live text"}\n```'))
    assert res.mode == 'live'
    assert res.parsed_json == {'summary': 'live text'}
    assert (res.tokens_in, res.tokens_out) == (100, 40)
    assert res.provider == 'gemini'


def test_validator_rejection_uses_fallback():
    cfg = Settings(db_path=':memory:', llm_provider='gemini', gemini_api_key='k')

    def validate(d):
        return {'summary': require_str(d, 'summary', 50, 100)}

    res = generate_structured('s', 'u', FALLBACK, settings=cfg, validator=validate,
                              gemini_client_factory=lambda key: FakeGemini('{"summary": "too short"}'))
    assert res.mode == 'deterministic_fallback'
    assert res.parsed_json == FALLBACK
    assert 'validation' in res.caveat


def test_non_json_reply_falls_back():
    cfg = Settings(db_path=':memory:', llm_provider='gemini', gemini_api_key='k')
    res = generate_structured('s', 'u', FALLBACK, settings=cfg,
                              gemini_client_factory=lambda key: FakeGemini('Sorry, I cannot help'))
    assert res.mode == 'deterministic_fallback'


def test_ollama_unreachable_falls_back():
    cfg = Settings(db_path=':memory:', llm_provider='ollama', ollama_base_url='http://127.0.0.1:19999', llm_timeout_s=1)
    res = generate_structured('s', 'u', FALLBACK, settings=cfg)
    assert res.mode == 'deterministic_fallback'
    assert res.provider == 'ollama_fallback'

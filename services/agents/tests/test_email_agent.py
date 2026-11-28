from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.email_agent import EmailDraftRequest, build_prompt, draft_email
from app.llm_client import LLMUnavailable
from tests.conftest import FakeGemini

REQ = EmailDraftRequest(
    recipient='Edhi Foundation',
    purpose='Ask for a call about a cooling-centre pilot in Malir',
    context='Two hubs for six weeks',
    tone='formal',
    sender_name='Sara Iqbal',
    sender_role='Founder',
)
LIVE = Settings(db_path=':memory:', llm_provider='gemini', gemini_api_key='k')
GOOD = json.dumps({'subject': 'Cooling pilot in Malir', 'body': 'Dear Edhi Foundation team,\n\n' + 'We would value a short call. ' * 4 + '\n\nKind regards,\nSara Iqbal'})


def test_returns_live_draft_with_telemetry():
    out = draft_email(REQ, settings=LIVE, gemini_client_factory=lambda k: FakeGemini(GOOD))
    assert out['subject'] == 'Cooling pilot in Malir'
    assert out['body'].startswith('Dear Edhi')
    assert out['model_name'].startswith('gemini:')
    assert (out['tokens_in'], out['tokens_out']) == (100, 40)


def test_never_falls_back_when_not_configured():
    with pytest.raises(LLMUnavailable) as exc:
        draft_email(REQ, settings=Settings(db_path=':memory:', llm_provider='gemini'))
    assert exc.value.not_configured
    assert 'GEMINI_API_KEY' in str(exc.value)


def test_rejects_unusable_model_output():
    with pytest.raises(LLMUnavailable):
        draft_email(REQ, settings=LIVE, gemini_client_factory=lambda k: FakeGemini('{"subject": "Hi", "body": "short"}'))
    with pytest.raises(LLMUnavailable):
        draft_email(REQ, settings=LIVE, gemini_client_factory=lambda k: FakeGemini('not json'))


def test_prompt_carries_fields_and_previous_version():
    p = json.loads(build_prompt(REQ.model_copy(update={'previous_body': 'old text'})))
    assert p['recipient'] == 'Edhi Foundation'
    assert p['sender']['name'] == 'Sara Iqbal'
    assert p['write_a_different_version_from'] == 'old text'


def test_endpoint_reports_missing_configuration(monkeypatch):
    from app import main

    monkeypatch.setenv('LLM_PROVIDER', 'gemini')
    monkeypatch.setenv('GEMINI_API_KEY', '')
    monkeypatch.setenv('AGENTS_SHARED_SECRET', '')
    r = TestClient(main.app).post('/email/draft', json=REQ.model_dump())
    assert r.status_code == 503
    assert 'not configured' in r.json()['detail']

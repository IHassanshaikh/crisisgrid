"""Deployment safety: bundled copies match their sources, and the Turso reader decodes correctly."""
from __future__ import annotations

import json

import httpx

from app import hazards
from app.config import ROOT_DIR, Settings
from app.graphs.founder_graph import run_founder_workflow
from app.tools import db_tools
from app.tools.turso import TursoConnection, _arg, _http_url


def test_bundled_hazard_rules_match_config():
    assert json.loads(hazards.BUNDLED_FILE.read_text('utf8')) == json.loads((ROOT_DIR / 'config' / 'hazards.json').read_text('utf8'))


def test_turso_url_and_argument_encoding():
    assert _http_url('libsql://db-x.turso.io') == 'https://db-x.turso.io/v2/pipeline'
    assert _arg(None) == {'type': 'null'}
    assert _arg(3) == {'type': 'integer', 'value': '3'}
    assert _arg(1.5) == {'type': 'float', 'value': 1.5}
    assert _arg('PK') == {'type': 'text', 'value': 'PK'}


def _fake_turso(db_path: str):
    """An httpx transport that answers Turso pipeline requests from a real SQLite file."""
    import sqlite3

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers['authorization'] == 'Bearer tok'
        stmt = json.loads(request.content)['requests'][0]['stmt']
        conn = sqlite3.connect(db_path)
        cur = conn.execute(stmt['sql'], [None if a['type'] == 'null' else (int(a['value']) if a['type'] == 'integer' else a['value']) for a in stmt['args']])
        cols = [{'name': d[0]} for d in cur.description]

        def enc(v):
            if v is None:
                return {'type': 'null'}
            if isinstance(v, int):
                return {'type': 'integer', 'value': str(v)}
            if isinstance(v, float):
                return {'type': 'float', 'value': v}
            return {'type': 'text', 'value': v}

        rows = [[enc(v) for v in r] for r in cur.fetchall()]
        conn.close()
        return httpx.Response(200, json={'results': [{'type': 'ok', 'response': {'type': 'execute', 'result': {'cols': cols, 'rows': rows}}}, {'type': 'ok'}]})

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_agents_run_unchanged_on_turso_rows(db_path, monkeypatch):
    """The founder workflow gives the same answer reading through the Turso client as from SQLite."""
    local = run_founder_workflow('PK', settings=Settings(db_path=db_path, llm_provider='none'))
    client = _fake_turso(db_path)
    monkeypatch.setenv('TURSO_DATABASE_URL', 'libsql://fake.turso.io')
    monkeypatch.setenv('TURSO_AUTH_TOKEN', 'tok')
    monkeypatch.setattr(db_tools, 'TursoConnection', lambda url, token: TursoConnection(url, token, client=client))
    remote = run_founder_workflow('PK', db_path=db_tools.TURSO_DB_PATH, settings=Settings(db_path=db_tools.TURSO_DB_PATH, llm_provider='none'))
    assert remote['recommendation']['market'] == local['recommendation']['market']

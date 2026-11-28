"""Read-only access to a Turso (libSQL) database over its HTTP API.

Used on Vercel, where the agent service has no access to the API's SQLite file.
It needs no native packages (only httpx), so it works on every platform. The
agents only read; all writes go through the API.

Rows come back as plain dicts, so callers can use row['col'] and dict(row) as they
do with sqlite3.Row.
"""
from __future__ import annotations

import base64
from typing import Any, Iterable

import httpx


class TursoError(RuntimeError):
    pass


def _http_url(url: str) -> str:
    if url.startswith('libsql://'):
        url = 'https://' + url[len('libsql://'):]
    return url.rstrip('/') + '/v2/pipeline'


def _arg(v: Any) -> dict[str, Any]:
    if v is None:
        return {'type': 'null'}
    if isinstance(v, bool):
        return {'type': 'integer', 'value': str(int(v))}
    if isinstance(v, int):
        return {'type': 'integer', 'value': str(v)}
    if isinstance(v, float):
        return {'type': 'float', 'value': v}
    if isinstance(v, (bytes, bytearray)):
        return {'type': 'blob', 'base64': base64.b64encode(bytes(v)).decode()}
    return {'type': 'text', 'value': str(v)}


def _value(v: dict[str, Any]) -> Any:
    t = v.get('type')
    if t == 'null':
        return None
    if t == 'integer':
        return int(v['value'])
    if t == 'float':
        return float(v['value'])
    if t == 'blob':
        return base64.b64decode(v.get('base64', ''))
    return v.get('value')


class _Cursor:
    def __init__(self, rows: list[dict[str, Any]]):
        self._rows = rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[dict[str, Any]]:
        return list(self._rows)


class TursoConnection:
    """The subset of sqlite3.Connection the agents use: execute(sql, params) -> cursor."""

    def __init__(self, url: str, auth_token: str, timeout_s: float = 15.0, client: httpx.Client | None = None):
        self._endpoint = _http_url(url)
        self._headers = {'Authorization': f'Bearer {auth_token}'} if auth_token else {}
        self._client = client or httpx.Client(timeout=timeout_s)
        self._own_client = client is None

    def execute(self, sql: str, params: Iterable[Any] = ()) -> _Cursor:
        body = {
            'requests': [
                {'type': 'execute', 'stmt': {'sql': sql, 'args': [_arg(p) for p in params]}},
                {'type': 'close'},
            ]
        }
        try:
            resp = self._client.post(self._endpoint, json=body, headers=self._headers)
        except httpx.HTTPError as exc:
            raise TursoError(f'Could not reach the database ({type(exc).__name__}).') from exc
        if resp.status_code != 200:
            raise TursoError(f'Database request failed ({resp.status_code}).')
        first = resp.json()['results'][0]
        if first.get('type') != 'ok':
            raise TursoError(f"Database error: {first.get('error', {}).get('message', 'unknown')}")
        result = first['response']['result']
        names = [c['name'] for c in result['cols']]
        return _Cursor([{n: _value(v) for n, v in zip(names, row)} for row in result['rows']])

    def close(self) -> None:
        if self._own_client:
            self._client.close()

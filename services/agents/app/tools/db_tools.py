"""Read-only database helpers used by the agents."""
from __future__ import annotations

import math
import os
from contextlib import contextmanager
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from app import hazards
from app.config import TURSO_DB_PATH
from app.tools.turso import TursoConnection

ACTIVE_MISSION_STATUSES = ('pending', 'accepted', 'en_route', 'arrived', 'flagged')


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def hours_since(iso_ts: str | None) -> float | None:
    if not iso_ts:
        return None
    dt = datetime.fromisoformat(iso_ts.replace('Z', '+00:00'))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return max(0.0, (datetime.now(timezone.utc) - dt).total_seconds() / 3600.0)


@contextmanager
def connect(db_path: str) -> Iterator[sqlite3.Connection]:
    """Read-only connection that is always closed. Writes go through the API.

    db_path is a SQLite file path, or TURSO_DB_PATH when the database is Turso (see config.py).
    """
    if db_path == TURSO_DB_PATH:
        conn = TursoConnection(os.environ['TURSO_DATABASE_URL'], os.environ.get('TURSO_AUTH_TOKEN', ''))
        try:
            yield conn  # type: ignore[misc]
        finally:
            conn.close()
        return
    try:
        conn = sqlite3.connect(Path(db_path).resolve().as_uri() + '?mode=ro', uri=True)
        conn.execute('SELECT 1 FROM sqlite_master LIMIT 1')
    except sqlite3.OperationalError:
        conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def get_incident(db_path: str, incident_id: str) -> dict[str, Any] | None:
    with connect(db_path) as conn:
        row = conn.execute('SELECT * FROM incidents WHERE id = ?', (incident_id,)).fetchone()
        return dict(row) if row else None


def committed_resource_ids(db_path: str) -> set[str]:
    """Resources already tied to an unfinished mission of an active incident."""
    placeholders = ','.join('?' for _ in ACTIVE_MISSION_STATUSES)
    with connect(db_path) as conn:
        rows = conn.execute(
            'SELECT DISTINCT m.resource_id FROM missions m JOIN incidents i ON i.id = m.incident_id '
            f"WHERE m.resource_id IS NOT NULL AND i.status = 'active' AND m.status IN ({placeholders})",
            ACTIVE_MISSION_STATUSES,
        ).fetchall()
    return {r['resource_id'] for r in rows}


def _annotate_resource(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    age_h = hours_since(item.get('last_verified_at'))
    item['age_hours'] = round(age_h, 1) if age_h is not None else None
    item['is_stale'] = age_h is None or age_h > hazards.staleness_hours()
    item['is_usable'] = (not item['is_stale']) and item['status'] in ('available', 'limited')
    return item


def get_resources(db_path: str, country_code: str) -> list[dict[str, Any]]:
    with connect(db_path) as conn:
        rows = conn.execute(
            'SELECT * FROM resources WHERE country_code = ? ORDER BY name', (country_code,)
        ).fetchall()
    return [_annotate_resource(r) for r in rows]


def get_districts(db_path: str, country_code: str) -> list[dict[str, Any]]:
    with connect(db_path) as conn:
        rows = conn.execute(
            'SELECT * FROM districts WHERE country_code = ? ORDER BY name', (country_code,)
        ).fetchall()
    return [dict(r) for r in rows]


def district_coverage(
    districts: list[dict[str, Any]], resources: list[dict[str, Any]], hazard_type: str
) -> list[dict[str, Any]]:
    """For each district, count usable resources that cover it for this hazard."""
    cov = hazards.hazard(hazard_type)['coverage']
    cats = set(cov['categories'])
    radius = float(cov['radius_km'])
    covering = [r for r in resources if r['category'] in cats and r['is_usable']]
    out = []
    for d in districts:
        item = dict(d)
        dists = [
            haversine_km(d['centroid_lat'], d['centroid_lon'], r['lat'], r['lon'])
            for r in covering
            if r.get('district_id') == d['id']
            or haversine_km(d['centroid_lat'], d['centroid_lon'], r['lat'], r['lon']) <= radius
        ]
        item['covering_count'] = len(dists)
        item['has_gap'] = len(dists) == 0
        item['nearest_cover_km'] = round(min(dists), 1) if dists else None
        out.append(item)
    return out


def affected_districts(db_path: str, incident: dict[str, Any]) -> list[dict[str, Any]]:
    """Districts whose headquarters lie within the incident's impact radius, with coverage."""
    districts = get_districts(db_path, incident['country_code'])
    resources = get_resources(db_path, incident['country_code'])
    radius = float(incident['impact_radius_km'])
    inside = []
    for d in districts:
        dist = haversine_km(incident['lat'], incident['lon'], d['centroid_lat'], d['centroid_lon'])
        if dist <= radius:
            d = dict(d)
            d['distance_from_incident_km'] = round(dist, 1)
            inside.append(d)
    covered = district_coverage(inside, resources, incident['hazard_type'])
    for d in covered:
        d['priority_score'] = round(
            d['vulnerability_index'] * math.log10(max(d['population'], 10)) * (1.5 if d['has_gap'] else 1.0), 2
        )
    covered.sort(key=lambda x: -x['priority_score'])
    return covered


def resources_in_reach(db_path: str, incident: dict[str, Any]) -> list[dict[str, Any]]:
    """Resources close enough to the impact area that they could plausibly help."""
    resources = get_resources(db_path, incident['country_code'])
    radius = float(incident['impact_radius_km'])
    out = []
    for r in resources:
        dist = haversine_km(incident['lat'], incident['lon'], r['lat'], r['lon'])
        if dist <= radius + hazards.max_reach_km(r['category']):
            r = dict(r)
            r['distance_from_incident_km'] = round(dist, 1)
            out.append(r)
    return out


def get_missions(db_path: str, incident_id: str) -> list[dict[str, Any]]:
    with connect(db_path) as conn:
        rows = conn.execute(
            '''SELECT m.*, d.name AS district_name, r.name AS resource_name, r.category AS resource_category
               FROM missions m
               LEFT JOIN districts d ON d.id = m.district_id
               LEFT JOIN resources r ON r.id = m.resource_id
               WHERE m.incident_id = ? ORDER BY m.created_at, m.rowid''',
            (incident_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def get_evidence(db_path: str, incident_id: str) -> list[dict[str, Any]]:
    with connect(db_path) as conn:
        rows = conn.execute(
            '''SELECT e.* FROM evidence_logs e JOIN missions m ON m.id = e.mission_id
               WHERE m.incident_id = ? ORDER BY e.created_at, e.rowid''',
            (incident_id,),
        ).fetchall()
    return [dict(r) for r in rows]

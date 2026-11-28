"""Hazard and resource rules, loaded from config/hazards.json (shared with the API)."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from pathlib import Path

from app.config import ROOT_DIR

HAZARDS_FILE = ROOT_DIR / 'config' / 'hazards.json'
# Copy bundled with the service, for hosts that deploy only services/agents (e.g. Vercel).
# tests/test_hazards_copy.py fails if it drifts from config/hazards.json.
BUNDLED_FILE = Path(__file__).resolve().parent / 'data' / 'hazards.json'


@lru_cache(maxsize=1)
def rules() -> dict[str, Any]:
    source = HAZARDS_FILE if HAZARDS_FILE.exists() else BUNDLED_FILE
    return json.loads(source.read_text('utf8'))


def staleness_hours() -> float:
    return float(rules()['staleness_hours'])


def hazard(hazard_type: str) -> dict[str, Any]:
    h = rules()['hazards'].get(hazard_type)
    if h is None:
        raise ValueError(f'Unknown hazard type: {hazard_type}')
    return h


def category(cat: str) -> dict[str, Any]:
    return rules()['categories'][cat]


def category_label(cat: str) -> str:
    return rules()['categories'].get(cat, {}).get('label', cat.replace('_', ' '))


def max_reach_km(cat: str) -> float:
    """How far a resource can serve: dispatch distance for mobile, service radius for fixed."""
    c = category(cat)
    if c['mobility'] == 'mobile':
        return float(c['max_dispatch_km'])
    return float(c['service_radius_km'])

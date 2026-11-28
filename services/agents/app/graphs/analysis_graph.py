"""Assessment workflow: Hazard -> GIS risk -> Resource check -> Impact summary.

Only the Impact Assessment step uses an AI model, and only to write the
plain-language summary. Every number shown to the user is computed here.
"""
from __future__ import annotations

import re
import time
from typing import Any, TypedDict

import httpx
from langgraph.graph import END, START, StateGraph

from app import hazards
from app.config import Settings, get_settings
from app.llm_client import generate_structured, require_str, require_str_list
from app.tools.db_tools import affected_districts, get_incident, resources_in_reach


class AnalysisState(TypedDict, total=False):
    db_path: str
    settings: Settings
    incident: dict[str, Any]
    hazard_output: dict[str, Any]
    gis_output: dict[str, Any]
    resource_output: dict[str, Any]
    impact_output: dict[str, Any]
    agent_runs: list[dict[str, Any]]
    assessment: dict[str, Any]


def _run(name, model, inputs, outputs, assumptions, uncertainty, t0=None, tokens=(0, 0), duration_ms=None):
    return {
        'agent_name': name,
        'model_name': model,
        'inputs_json': inputs,
        'outputs_json': outputs,
        'assumptions': assumptions,
        'uncertainty': uncertainty,
        'tokens_in': tokens[0],
        'tokens_out': tokens[1],
        'duration_ms': duration_ms if duration_ms is not None else max(1, int((time.perf_counter() - (t0 or time.perf_counter())) * 1000)),
    }


def _fetch_weather(lat: float, lon: float) -> dict[str, Any]:
    try:
        resp = httpx.get(
            'https://api.open-meteo.com/v1/forecast',
            params={
                'latitude': lat,
                'longitude': lon,
                'current': 'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,precipitation',
            },
            timeout=2.5,
        )
        resp.raise_for_status()
        cur = resp.json().get('current', {})
        return {
            'status': 'live',
            'source': 'Open-Meteo (real current weather, for reference only)',
            'temperature_c': cur.get('temperature_2m'),
            'feels_like_c': cur.get('apparent_temperature'),
            'humidity_pct': cur.get('relative_humidity_2m'),
            'wind_kmh': cur.get('wind_speed_10m'),
            'precipitation_mm': cur.get('precipitation'),
        }
    except Exception as exc:
        return {'status': 'unavailable', 'reason': type(exc).__name__}


def hazard_intelligence_node(state: AnalysisState) -> AnalysisState:
    t0 = time.perf_counter()
    inc = state['incident']
    profile = hazards.hazard(inc['hazard_type'])
    weather = _fetch_weather(inc['lat'], inc['lon'])
    out = {
        'title': inc['title'],
        'hazard': profile['label'],
        'severity': inc['severity'],
        'is_simulated': True,
        'source': inc.get('source') or 'Manual drill trigger',
        'impact_radius_km': inc['impact_radius_km'],
        'weather_now': weather,
    }
    runs = list(state.get('agent_runs', []))
    runs.append(_run(
        'hazard_intelligence', 'rules+open-meteo',
        {'incident_id': inc['id'], 'lat': inc['lat'], 'lon': inc['lon']}, out,
        'The incident is a drill. Live weather is shown for context and does not drive decisions.',
        'low', t0,
    ))
    return {'hazard_output': out, 'agent_runs': runs}


def gis_risk_node(state: AnalysisState) -> AnalysisState:
    t0 = time.perf_counter()
    inc = state['incident']
    cov = hazards.hazard(inc['hazard_type'])['coverage']
    districts = affected_districts(state['db_path'], inc)
    gaps = [d for d in districts if d['has_gap']]
    out = {
        'districts_affected': len(districts),
        'districts_with_gap': len(gaps),
        'population_affected': sum(int(d['population']) for d in districts),
        'population_in_gaps': sum(int(d['population']) for d in gaps),
        'coverage_rule': f"A district is covered if a verified {cov['label']} is inside it or within {cov['radius_km']} km of its headquarters.",
        'districts': [
            {
                'id': d['id'],
                'name': d['name'],
                'admin_level_1': d['admin_level_1'],
                'authority_body': d['authority_body'],
                'population': d['population'],
                'population_source': d['population_source'],
                'vulnerability_index': d['vulnerability_index'],
                'distance_from_incident_km': d['distance_from_incident_km'],
                'has_gap': d['has_gap'],
                'covering_count': d['covering_count'],
                'priority_score': d['priority_score'],
            }
            for d in districts
        ],
    }
    runs = list(state.get('agent_runs', []))
    runs.append(_run(
        'gis_risk', 'haversine-coverage',
        {'impact_radius_km': inc['impact_radius_km'], 'hazard': inc['hazard_type']}, out,
        out['coverage_rule'] + ' Priority = vulnerability x log10(population), x1.5 if uncovered.',
        'medium', t0,
    ))
    return {'gis_output': out, 'agent_runs': runs}


def resource_intelligence_node(state: AnalysisState) -> AnalysisState:
    t0 = time.perf_counter()
    inc = state['incident']
    needs = hazards.hazard(inc['hazard_type'])['needs']
    resources = [r for r in resources_in_reach(state['db_path'], inc) if r['category'] in needs]
    by_cat = []
    for cat in needs:
        items = [r for r in resources if r['category'] == cat]
        by_cat.append({
            'category': cat,
            'label': hazards.category_label(cat),
            'usable': sum(1 for r in items if r['is_usable']),
            'needs_check': sum(1 for r in items if not r['is_usable']),
        })
    to_check = [
        {
            'id': r['id'], 'name': r['name'], 'category': r['category'], 'status': r['status'],
            'age_hours': r['age_hours'],
            'reason': 'Not verified in 24 h' if r['is_stale'] else f"Status: {r['status']}",
        }
        for r in resources if not r['is_usable']
    ]
    out = {
        'resources_in_reach': len(resources),
        'usable': sum(1 for r in resources if r['is_usable']),
        'by_category': by_cat,
        'missing_categories': [c['label'] for c in by_cat if c['usable'] == 0],
        'needs_check': to_check,
    }
    runs = list(state.get('agent_runs', []))
    runs.append(_run(
        'resource_intelligence', 'freshness-audit',
        {'categories_needed': needs, 'staleness_hours': hazards.staleness_hours()}, out,
        'Resources not verified in the last 24 hours, or with unknown/unavailable status, are not counted as usable.',
        'high' if to_check else 'low', t0,
    ))
    return {'resource_output': out, 'agent_runs': runs}


def plural(n: int, word: str) -> str:
    return f"{n} {word if n == 1 else word + 's'}"


def _fallback_summary(inc, gis, res) -> dict[str, Any]:
    hz = hazards.hazard(inc['hazard_type'])
    gap_names = [d['name'] for d in gis['districts'] if d['has_gap']]
    parts = [
        f"{plural(gis['districts_affected'], 'district')} ({gis['population_affected']:,} people) are inside the {hz['label'].lower()} area.",
    ]
    if gap_names:
        parts.append(f"{len(gap_names)} {'has' if len(gap_names) == 1 else 'have'} no verified {hz['coverage']['label']}: {', '.join(gap_names[:4])}.")
    else:
        parts.append(f"Every affected district has a verified {hz['coverage']['label']}.")
    if res['needs_check']:
        n = len(res['needs_check'])
        parts.append(f"{plural(n, 'resource')} {'needs' if n == 1 else 'need'} re-checking before use.")
    actions = []
    if gap_names:
        actions.append(f"Cover {', '.join(gap_names[:3])} first.")
    if res['needs_check']:
        actions.append('Ask site staff to confirm status of unverified resources.')
    if res['missing_categories']:
        actions.append(f"Request support from outside the area: {', '.join(res['missing_categories'])}.")
    actions.append('Generate a response plan and review it before release.')
    return {'summary': ' '.join(parts), 'recommended_actions': actions}


def impact_assessment_node(state: AnalysisState) -> AnalysisState:
    inc = state['incident']
    gis = state['gis_output']
    res = state['resource_output']
    fallback = _fallback_summary(inc, gis, res)
    allowed_numbers = {
        str(n) for n in [
            gis['districts_affected'], gis['districts_with_gap'], gis['population_affected'],
            gis['population_in_gaps'], len(res['needs_check']), res['usable'], res['resources_in_reach'],
            int(inc['impact_radius_km']), *[d['population'] for d in gis['districts']],
        ]
    }

    def validate(data: dict[str, Any]) -> dict[str, Any]:
        summary = require_str(data, 'summary', 20, 700)
        actions = require_str_list(data, 'recommended_actions', 5, 220)
        if not actions:
            raise ValueError('no actions')
        # Every multi-digit number in the text must come from the facts we supplied.
        for num in re.findall(r'\d[\d,]*', summary + ' '.join(actions)):
            cleaned = num.replace(',', '')
            if len(cleaned) >= 2 and cleaned not in allowed_numbers:
                raise ValueError(f'unsupported number {num}')
        return {'summary': summary, 'recommended_actions': actions}

    facts = {
        'incident': inc['title'],
        'hazard': inc['hazard_type'],
        'severity': inc['severity'],
        'districts_affected': gis['districts_affected'],
        'districts_without_cover': gis['districts_with_gap'],
        'population_affected': gis['population_affected'],
        'districts': [
            {'name': d['name'], 'population': d['population'], 'covered': not d['has_gap']}
            for d in gis['districts']
        ],
        'resources_needing_check': [r['name'] for r in res['needs_check']],
        'missing_resource_types': res['missing_categories'],
    }
    llm = generate_structured(
        system_prompt=(
            'You are the Impact Assessment agent for a disaster drill. Write for a busy district coordinator. '
            'Use ONLY the facts in the JSON. Do not invent places or resources. Copy numbers exactly as given (e.g. 3822325 or 3,822,325) or leave them out; never round. '
            'Return JSON: {"summary": string (2-3 short sentences, max 600 chars), '
            '"recommended_actions": [up to 4 short imperative sentences]}.'
        ),
        user_prompt=str(facts),
        fallback_payload=fallback,
        settings=state.get('settings'),
        validator=validate,
    )
    out = dict(llm.parsed_json)
    out['written_by'] = 'ai' if llm.mode == 'live' else 'rules'
    if llm.caveat:
        out['caveat'] = llm.caveat

    runs = list(state.get('agent_runs', []))
    runs.append(_run(
        'impact_assessment', f'{llm.provider}:{llm.model_name}', facts, out,
        'AI writes the wording only; all figures come from the GIS and resource steps.',
        'medium', tokens=(llm.tokens_in, llm.tokens_out), duration_ms=llm.duration_ms,
    ))
    return {'impact_output': out, 'agent_runs': runs}


def supervisor_node(state: AnalysisState) -> AnalysisState:
    inc = state['incident']
    gis, res, imp, haz = state['gis_output'], state['resource_output'], state['impact_output'], state['hazard_output']
    assessment = {
        'incident_id': inc['id'],
        'hazard': haz['hazard'],
        'summary': imp['summary'],
        'summary_written_by': imp['written_by'],
        'summary_caveat': imp.get('caveat'),
        'recommended_actions': imp['recommended_actions'],
        'districts_affected': gis['districts_affected'],
        'districts_with_gap': gis['districts_with_gap'],
        'population_affected': gis['population_affected'],
        'population_in_gaps': gis['population_in_gaps'],
        'coverage_rule': gis['coverage_rule'],
        'districts': gis['districts'],
        'resources_usable': res['usable'],
        'resources_in_reach': res['resources_in_reach'],
        'by_category': res['by_category'],
        'missing_categories': res['missing_categories'],
        'needs_check': res['needs_check'],
        'weather_now': haz['weather_now'],
    }
    runs = list(state.get('agent_runs', []))
    runs.append(_run('assessment_summary', 'rules', {}, assessment, 'Combines the four agent outputs.', 'low', duration_ms=1))
    return {'assessment': assessment, 'agent_runs': runs}


def _build_graph():
    g = StateGraph(AnalysisState)
    for name, fn in [
        ('hazard_intelligence', hazard_intelligence_node),
        ('gis_risk', gis_risk_node),
        ('resource_intelligence', resource_intelligence_node),
        ('impact_assessment', impact_assessment_node),
        ('supervisor', supervisor_node),
    ]:
        g.add_node(name, fn)
    g.add_edge(START, 'hazard_intelligence')
    g.add_edge('hazard_intelligence', 'gis_risk')
    g.add_edge('gis_risk', 'resource_intelligence')
    g.add_edge('resource_intelligence', 'impact_assessment')
    g.add_edge('impact_assessment', 'supervisor')
    g.add_edge('supervisor', END)
    return g.compile()


ANALYSIS_GRAPH = _build_graph()


def run_analysis(incident_id: str, db_path: str | None = None, settings: Settings | None = None) -> dict[str, Any] | None:
    cfg = settings or get_settings()
    resolved = db_path or cfg.db_path
    incident = get_incident(resolved, incident_id)
    if not incident:
        return None
    final = ANALYSIS_GRAPH.invoke({'db_path': resolved, 'settings': cfg, 'incident': incident, 'agent_runs': []})
    return {'assessment': final['assessment'], 'agent_runs': final['agent_runs']}

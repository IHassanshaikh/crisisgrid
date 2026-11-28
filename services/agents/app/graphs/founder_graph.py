"""Founder Studio workflow (HETIC track).

Market scan -> Partner shortlist -> Partner qualification -> Feasibility ->
Pilot plan -> Outreach draft. Uses the same districts and resources as the
response workflow. Nothing is sent: the outreach email is a draft that the
founder must approve.

Honesty notes shown in the UI:
- The partner list is a small, hand-curated static list of well-known
  organisations, not a live directory search. Capacity and contacts are unknown.
- Costs are planning assumptions, not quotes.
- "Time saved" compares measured runtime with a declared manual estimate.
"""
from __future__ import annotations

import time
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from app.config import Settings, get_settings
from app.llm_client import generate_structured, require_str
from app.tools.db_tools import district_coverage, get_districts, get_resources

PARTNER_CATALOG: dict[str, list[dict[str, str]]] = {
    'PK': [
        {'name': 'Edhi Foundation', 'type': 'Ambulance network & welfare', 'coverage': 'Nationwide'},
        {'name': 'Chhipa Welfare Association', 'type': 'Ambulance & relief', 'coverage': 'Karachi / Sindh'},
        {'name': 'Alkhidmat Foundation Pakistan', 'type': 'Disaster relief NGO', 'coverage': 'Nationwide'},
        {'name': 'Indus Hospital & Health Network', 'type': 'Healthcare network', 'coverage': 'Sindh, Punjab'},
    ],
    'IN': [
        {'name': 'SEEDS India', 'type': 'Disaster resilience NGO', 'coverage': 'Multi-state'},
        {'name': 'Indian Red Cross Society (state branches)', 'type': 'Humanitarian auxiliary', 'coverage': 'All states'},
        {'name': 'Goonj', 'type': 'Relief supplies NGO', 'coverage': 'Multi-state'},
        {'name': 'Mahila Housing Trust', 'type': 'Community heat resilience', 'coverage': 'Gujarat, Rajasthan and others'},
    ],
}

# Declared assumption, shown to judges as an estimate.
MANUAL_BASELINE_MINUTES = {
    'market_scan': 240, 'partner_shortlist': 180, 'qualification': 240,
    'feasibility': 240, 'pilot_plan': 120, 'outreach_draft': 45,
}
REVIEW_MINUTES = 20

COSTS = {
    'PK': {'currency': 'PKR', 'hub_month': 240000, 'coordinator_month': 90000},
    'IN': {'currency': 'INR', 'hub_month': 95000, 'coordinator_month': 40000},
}


class FounderState(TypedDict, total=False):
    country_code: str
    target_district: str
    db_path: str
    settings: Settings
    market: dict[str, Any]
    partners: list[dict[str, Any]]
    qualified: list[dict[str, Any]]
    feasibility: dict[str, Any]
    pilot: dict[str, Any]
    agent_runs: list[dict[str, Any]]
    recommendation: dict[str, Any]


def _append(state, run):
    runs = list(state.get('agent_runs', []))
    runs.append(run)
    return runs


def _run(name, model, inputs, outputs, assumptions, uncertainty, t0, tokens=(0, 0), duration=None):
    return {
        'agent_name': name, 'model_name': model, 'inputs_json': inputs, 'outputs_json': outputs,
        'assumptions': assumptions, 'uncertainty': uncertainty,
        'tokens_in': tokens[0], 'tokens_out': tokens[1],
        'duration_ms': duration if duration is not None else max(1, int((time.perf_counter() - t0) * 1000)),
    }


def market_intelligence_node(state: FounderState) -> FounderState:
    t0 = time.perf_counter()
    cc = state['country_code']
    resources = get_resources(state['db_path'], cc)
    districts = district_coverage(get_districts(state['db_path'], cc), resources, 'heatwave')
    districts.sort(key=lambda d: (not d['has_gap'], -d['vulnerability_index']))
    wanted = (state.get('target_district') or '').strip().lower()
    target = next((d for d in districts if d['name'].lower() == wanted), districts[0] if districts else None)
    if target is None:
        raise ValueError(f'No districts for {cc}')
    out = {
        'district': target['name'],
        'district_id': target['id'],
        'admin_level_1': target['admin_level_1'],
        'population': target['population'],
        'population_source': target['population_source'],
        'vulnerability_index': target['vulnerability_index'],
        'has_cooling_gap': target['has_gap'],
        'other_gap_districts': [d['name'] for d in districts if d['has_gap'] and d['id'] != target['id']][:6],
        'stale_resources_in_country': sum(1 for r in resources if r['is_stale']),
    }
    return {
        'target_district': target['name'], 'market': out,
        'agent_runs': _append(state, _run(
            'market_intelligence', 'sqlite-coverage-scan', {'country_code': cc, 'requested': wanted or None}, out,
            'Ranks districts by missing verified cooling cover, then by the demo vulnerability index.', 'medium', t0)),
    }


def partner_discovery_node(state: FounderState) -> FounderState:
    t0 = time.perf_counter()
    partners = [dict(p, source='Curated static list (not a live search)') for p in PARTNER_CATALOG[state['country_code']]]
    out = {'count': len(partners), 'partners': partners}
    return {
        'partners': partners,
        'agent_runs': _append(state, _run(
            'partner_discovery', 'static-list', {'country_code': state['country_code']}, out,
            'A fixed shortlist of well-known organisations. No web or directory search is performed.', 'high', t0)),
    }


def partner_qualification_node(state: FounderState) -> FounderState:
    t0 = time.perf_counter()
    qualified = [
        {
            'name': p['name'], 'type': p['type'], 'coverage': p['coverage'],
            'status': 'Needs manual verification',
            'unknown': ['Local staff available', 'Cold-chain / water capacity', 'Who can sign an MOU'],
            'possible_role': 'Host a cooling/hydration point or run last-mile delivery',
        }
        for p in state['partners']
    ]
    out = {'partners': qualified}
    return {
        'qualified': qualified,
        'agent_runs': _append(state, _run(
            'partner_qualification', 'rules', {'count': len(qualified)}, out,
            'Unknown capacity is never guessed; each partner is marked for manual verification.', 'high', t0)),
    }


def feasibility_node(state: FounderState) -> FounderState:
    t0 = time.perf_counter()
    cc = state['country_code']
    c = COSTS[cc]
    hubs, coordinators, months = 2, 4, 1.5
    total = int(months * (hubs * c['hub_month'] + coordinators * c['coordinator_month']))
    out = {
        'district': state['market']['district'],
        'currency': c['currency'],
        'hubs': hubs,
        'coordinators': coordinators,
        'duration_weeks': 6,
        'estimated_total': total,
        'breakdown': [
            {'item': f'{hubs} cooling/hydration hubs (shade, fans, water)', 'monthly': hubs * c['hub_month']},
            {'item': f'{coordinators} field coordinators', 'monthly': coordinators * c['coordinator_month']},
        ],
        'assumptions': [
            'Planning estimate for a 6-week peak-heat pilot, not a quote.',
            'Excludes ambulance fuel and staff already funded by government.',
        ],
    }
    return {
        'feasibility': out,
        'agent_runs': _append(state, _run(
            'feasibility', 'rules', {'district': out['district']}, out,
            'Unit costs are declared assumptions for planning.', 'medium', t0)),
    }


def pilot_planning_node(state: FounderState) -> FounderState:
    t0 = time.perf_counter()
    d = state['market']['district']
    out = {
        'name': f'6-week heat resilience pilot — {d}',
        'phases': [
            {'weeks': '1–2', 'goal': 'Verify partners and re-check stale facility data; train 4 field staff.'},
            {'weeks': '3–4', 'goal': 'Open 2 hubs with check-in codes; test the offline field app.'},
            {'weeks': '5–6', 'goal': 'Run a heatwave drill and publish the situation report.'},
        ],
        'success_measures': [
            'Fewer than 10% of facilities unverified for over 24 hours',
            'At least 90% of drill actions closed with an on-site check-in',
            'Situation report ready within 5 minutes of request',
        ],
        'risks': ['Partner capacity is unconfirmed', 'Patchy mobile signal at sites (mitigated by offline queue)'],
    }
    return {
        'pilot': out,
        'agent_runs': _append(state, _run('pilot_planning', 'rules', {'district': d}, out,
                                          'Standard 3-phase pilot template.', 'medium', t0)),
    }


def outreach_node(state: FounderState) -> FounderState:
    mkt = state['market']
    partner = state['qualified'][0]['name']
    fallback = {
        'subject': f"Heat resilience pilot in {mkt['district']} — request for a short call",
        'body': (
            f'Dear {partner} team,\n\n'
            f"Our coverage analysis suggests {mkt['district']} ({mkt['admin_level_1']}), home to "
            f"{mkt['population']:,} people ({mkt['population_source']}), has limited verified cooling cover. "
            'We are planning a 6-week pilot with two cooling and hydration hubs and would value your advice on '
            'local capacity and whether a partnership could work.\n\n'
            'Could we schedule a 20-minute call in the next two weeks?\n\nKind regards'
        ),
    }

    def validate(data: dict[str, Any]) -> dict[str, Any]:
        subject = require_str(data, 'subject', 5, 150)
        body = require_str(data, 'body', 80, 2000)
        lowered = body.lower()
        for banned in ('guarantee', 'endorsed by', 'approved by the government', 'funded by'):
            if banned in lowered:
                raise ValueError(f'unsupported claim: {banned}')
        return {'subject': subject, 'body': body}

    llm = generate_structured(
        system_prompt=(
            'Write a short, respectful first-contact email from a disaster-resilience founder to a possible partner. '
            'Do not claim funding, government endorsement or guaranteed outcomes. Under 180 words. '
            'Return JSON: {"subject": string, "body": string}.'
        ),
        user_prompt=str({'partner': partner, 'district': mkt['district'], 'province_or_state': mkt['admin_level_1'],
                         'population': mkt['population'], 'pilot': state['pilot']['name']}),
        fallback_payload=fallback,
        settings=state.get('settings'),
        validator=validate,
    )
    draft = {**llm.parsed_json, 'recipient': partner, 'written_by': 'ai' if llm.mode == 'live' else 'rules'}
    if llm.caveat:
        draft['caveat'] = llm.caveat
    runs = _append(state, _run(
        'outreach', f'{llm.provider}:{llm.model_name}', {'partner': partner}, draft,
        'Draft only. The founder must approve before anything is sent; this app never sends email.', 'low',
        time.perf_counter(), tokens=(llm.tokens_in, llm.tokens_out), duration=llm.duration_ms))

    runtime_ms = sum(int(r['duration_ms']) for r in runs)
    manual = sum(MANUAL_BASELINE_MINUTES.values())
    tool_minutes = runtime_ms / 60000.0
    recommendation = {
        'type': 'founder_outreach',
        'requires_human_approval': True,
        'country_code': state['country_code'],
        'district': mkt['district'],
        'market': mkt,
        'partners': state['qualified'],
        'feasibility': state['feasibility'],
        'pilot_plan': state['pilot'],
        'outreach_draft': draft,
        'disclosure': {
            'models_used': sorted({r['model_name'] for r in runs}),
            'agent_steps': len(runs),
            'ai_calls': sum(1 for r in runs if r['tokens_in'] or r['tokens_out']),
            'tokens_in': sum(r['tokens_in'] for r in runs),
            'tokens_out': sum(r['tokens_out'] for r in runs),
            'runtime_ms': runtime_ms,
            'cost': 'Free tier (Gemini) or local open-weight model (Ollama); rule-based steps cost nothing.',
        },
        'time_saved': {
            'manual_estimate_minutes': manual,
            'manual_estimate_breakdown': MANUAL_BASELINE_MINUTES,
            'tool_runtime_minutes': round(tool_minutes, 2),
            'human_review_minutes': REVIEW_MINUTES,
            'estimated_minutes_saved': round(manual - tool_minutes - REVIEW_MINUTES),
            'note': 'Manual time is a declared estimate, not a measurement.',
        },
        'responsible_ai': [
            'Nothing is sent without founder approval.',
            'Partner capacity is marked unknown, never guessed.',
            'District populations come from the census; facilities and incidents are simulated.',
            'AI only writes the email wording; it is checked for unsupported claims.',
        ],
    }
    return {'agent_runs': runs, 'recommendation': recommendation}


def _build():
    g = StateGraph(FounderState)
    names = [
        ('market_intelligence', market_intelligence_node), ('partner_discovery', partner_discovery_node),
        ('partner_qualification', partner_qualification_node), ('feasibility', feasibility_node),
        ('pilot_planning', pilot_planning_node), ('outreach', outreach_node),
    ]
    for n, fn in names:
        g.add_node(n, fn)
    g.add_edge(START, names[0][0])
    for (a, _), (b, _) in zip(names, names[1:]):
        g.add_edge(a, b)
    g.add_edge(names[-1][0], END)
    return g.compile()


FOUNDER_GRAPH = _build()


def run_founder_workflow(country_code: str = 'PK', target_district: str | None = None,
                         db_path: str | None = None, settings: Settings | None = None) -> dict[str, Any]:
    cfg = settings or get_settings()
    cc = country_code.upper()
    if cc not in PARTNER_CATALOG:
        raise ValueError('country_code must be PK or IN')
    final = FOUNDER_GRAPH.invoke({
        'country_code': cc, 'target_district': target_district or '',
        'db_path': db_path or cfg.db_path, 'settings': cfg, 'agent_runs': [],
    })
    return {'agent_runs': final['agent_runs'], 'recommendation': final['recommendation']}

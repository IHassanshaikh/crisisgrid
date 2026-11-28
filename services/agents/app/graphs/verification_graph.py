"""Impact Auditor (situation report) and Public Communication (advisory drafts).

Field evidence itself is checked by the API at submission time (deterministic
rules in apps/api/src/lib/evidence.ts); this module reports on the results.

The SitRep's lists and numbers are always taken from the database. The AI model,
when available, only writes the short summary paragraph, and that paragraph is
rejected if it contains numbers we did not give it.
"""
from __future__ import annotations

import json
import re
import statistics
import time
from datetime import datetime, timezone
from typing import Any

from app import advisories, hazards
from app.config import Settings, get_settings
from app.llm_client import generate_structured, require_str
from app.tools.db_tools import affected_districts, get_evidence, get_incident, get_missions, resources_in_reach

FLAG_LABELS = {
    'CODE_MISMATCH': 'Check-in code did not match',
    'GPS_MISSING': 'No location provided',
    'GPS_MANUAL': 'Location typed in by hand',
    'GPS_TOO_FAR': 'Location too far from site',
    'NOTES_TOO_SHORT': 'Field notes too short',
}


def _parse(ts: str | None) -> datetime | None:
    if not ts:
        return None
    return datetime.fromisoformat(ts.replace('Z', '+00:00'))


def _numbers_ok(text: str, allowed: set[str]) -> None:
    for num in re.findall(r'\d[\d,]*', text):
        cleaned = num.replace(',', '')
        if len(cleaned) >= 2 and cleaned not in allowed:
            raise ValueError(f'unsupported number {num}')


def compile_sitrep(incident_id: str, db_path: str | None = None, settings: Settings | None = None) -> dict[str, Any] | None:
    cfg = settings or get_settings()
    resolved = db_path or cfg.db_path
    incident = get_incident(resolved, incident_id)
    if not incident:
        return None
    t0 = time.perf_counter()

    missions = get_missions(resolved, incident_id)
    evidence = get_evidence(resolved, incident_id)
    ev_by_mission: dict[str, list[dict[str, Any]]] = {}
    for e in evidence:
        ev_by_mission.setdefault(e['mission_id'], []).append(e)

    completed, flagged, in_progress, not_started = [], [], [], []
    response_minutes: list[float] = []
    for m in missions:
        evs = ev_by_mission.get(m['id'], [])
        last = evs[-1] if evs else None
        entry = {'id': m['id'], 'title': m['title'], 'district': m.get('district_name'), 'status': m['status']}
        if m['status'] == 'completed':
            confirmed = last is not None and last.get('review_outcome') == 'confirmed'
            entry['verified_by'] = 'Coordinator confirmed after review' if confirmed else 'On-site check-in (code + location)'
            entry['completed_at'] = m.get('completed_at')
            completed.append(entry)
            start, end = _parse(m.get('created_at')), _parse(m.get('completed_at'))
            if start and end:
                response_minutes.append((end - start).total_seconds() / 60.0)
        elif m['status'] == 'flagged':
            flags = json.loads(last['conflict_flags']) if last else []
            entry['issues'] = [FLAG_LABELS.get(f.split(' ')[0], f) for f in flags]
            flagged.append(entry)
        elif m['status'] == 'pending':
            not_started.append(entry)
        else:
            in_progress.append(entry)

    districts = affected_districts(resolved, incident)
    served = {m['district_id'] for m in missions if m['status'] == 'completed'}
    unresolved = [
        {'district': d['name'], 'population': d['population'], 'reason': 'No verified cover and no completed action'}
        for d in districts if d['has_gap'] and d['id'] not in served
    ]
    stale = [r for r in resources_in_reach(resolved, incident) if not r['is_usable']]
    manual_gps = sum(1 for e in evidence if e.get('gps_source') == 'manual')

    caveats = ['All incident data in this report is a simulated drill.']
    if stale:
        caveats.append(f"{len(stale)} resource{'' if len(stale) == 1 else 's'} in the area not verified in the last 24 hours.")
    if manual_gps:
        caveats.append(f"{manual_gps} check-in{'' if manual_gps == 1 else 's'} used a typed-in location instead of device GPS.")
    if not missions:
        caveats.append('No missions have been approved yet.')

    median_response = round(statistics.median(response_minutes)) if response_minutes else None
    metrics = {
        'total_missions': len(missions),
        'completed': len(completed),
        'flagged': len(flagged),
        'in_progress': len(in_progress),
        'not_started': len(not_started),
        'evidence_logs': len(evidence),
        'unresolved_districts': len(unresolved),
        'stale_resources': len(stale),
        'median_response_minutes': median_response,
    }

    hz = hazards.hazard(incident['hazard_type'])['label'].lower()
    fallback_summary = (
        f"{len(completed)} of {len(missions)} actions are complete and verified; "
        f"{len(flagged)} need review and {len(in_progress) + len(not_started)} are still open. "
        + (f"{len(unresolved)} district{'' if len(unresolved) == 1 else 's'} still lack {hz} cover: {', '.join(u['district'] for u in unresolved[:3])}." if unresolved
           else 'No affected district is left without cover.')
    )
    allowed = {str(v) for v in metrics.values() if isinstance(v, int)} | {str(u['population']) for u in unresolved}

    def validate(data: dict[str, Any]) -> dict[str, Any]:
        summary = require_str(data, 'summary', 20, 600)
        _numbers_ok(summary, allowed)
        return {'summary': summary}

    llm = generate_structured(
        system_prompt=(
            'You are the Impact Auditor for a disaster drill. Write a 2-3 sentence situation summary for officials. '
            'Use ONLY the JSON facts; copy numbers exactly; do not add any new numbers, names or claims. '
            'Return JSON: {"summary": string}.'
        ),
        user_prompt=str({
            'incident': incident['title'], 'metrics': metrics,
            'unresolved_districts': [u['district'] for u in unresolved],
            'flagged_missions': [f['title'] for f in flagged],
        }),
        fallback_payload={'summary': fallback_summary},
        settings=cfg,
        validator=validate,
    )

    sitrep = {
        'title': f"Situation report — {incident['title']}",
        'generated_at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'summary': llm.parsed_json['summary'],
        'summary_written_by': 'ai' if llm.mode == 'live' else 'rules',
        'summary_caveat': llm.caveat,
        'verified_completions': completed,
        'flagged': flagged,
        'in_progress': in_progress + not_started,
        'unresolved_needs': unresolved,
        'data_quality_caveats': caveats,
        'metrics': metrics,
    }
    return {
        'sitrep': sitrep,
        'agent_run': {
            'agent_name': 'impact_auditor',
            'model_name': f'{llm.provider}:{llm.model_name}',
            'inputs_json': metrics,
            'outputs_json': sitrep,
            'assumptions': 'Lists and numbers come from the database. Only missions closed by an on-site check-in or a coordinator review count as complete.',
            'uncertainty': 'high' if (flagged or stale) else 'medium',
            'tokens_in': llm.tokens_in,
            'tokens_out': llm.tokens_out,
            'duration_ms': max(llm.duration_ms, int((time.perf_counter() - t0) * 1000)),
        },
    }


def draft_multilingual_advisory(incident_id: str, db_path: str | None = None, settings: Settings | None = None) -> dict[str, Any] | None:
    cfg = settings or get_settings()
    resolved = db_path or cfg.db_path
    incident = get_incident(resolved, incident_id)
    if not incident:
        return None

    cc, hazard_type = incident['country_code'], incident['hazard_type']
    districts = affected_districts(resolved, incident)
    area_names = [d['name'] for d in districts[:3]] or [incident['admin_level_1']]
    area = f"{', '.join(area_names)} ({incident['admin_level_1']})"
    cover_cats = set(hazards.hazard(hazard_type)['coverage']['categories'])
    places = [
        r['name'] for r in sorted(resources_in_reach(resolved, incident), key=lambda r: r['distance_from_incident_km'])
        if r['category'] in cover_cats and r['is_usable']
    ][:2]

    langs = advisories.languages_for(cc, incident['admin_level_1'])
    texts: dict[str, str] = {}
    sources: dict[str, str] = {}
    for lang in langs:
        if lang in advisories.TEMPLATES[hazard_type]:
            texts[lang] = advisories.render(hazard_type, lang, cc, area, places)
            sources[lang] = 'template'

    missing = [l for l in langs if l not in texts]
    notes: list[str] = []
    llm = None
    if missing:
        english = texts['en']
        digits = advisories.HELPLINES[cc]['digits']

        def validate(data: dict[str, Any]) -> dict[str, Any]:
            out = {}
            for lang in missing:
                text = require_str(data, lang, 30, 900)
                if not all(d in text for d in digits):
                    raise ValueError(f'{lang} dropped emergency numbers')
                out[lang] = text
            return out

        llm = generate_structured(
            system_prompt=(
                'Translate an emergency public advisory faithfully. Do not add or remove advice. '
                'Keep phone numbers and place names exactly as written. Keep the leading [DRILL ...] marker translated. '
                f"Return JSON with keys {missing} mapped to the translation in that language "
                f"({', '.join(advisories.LANGUAGES[l]['name'] for l in missing)})."
            ),
            user_prompt=english,
            fallback_payload={},
            settings=cfg,
            validator=validate,
        )
        if llm.mode == 'live':
            for lang in missing:
                texts[lang] = llm.parsed_json[lang]
                sources[lang] = 'ai_translation'
        else:
            for lang in missing:
                reason = (llm.caveat or 'translation unavailable').split(';')[0]
                notes.append(f"{advisories.LANGUAGES[lang]['name']} needs the AI model to translate ({reason}).")

    drafts = [
        {
            'lang': lang,
            'language': advisories.LANGUAGES[lang]['name'],
            'dir': advisories.LANGUAGES[lang]['dir'],
            'text': texts[lang],
            'source': sources[lang],
        }
        for lang in langs if lang in texts
    ]
    return {
        'advisory': {
            'hazard': hazard_type,
            'area': area,
            'places': places,
            'drafts': drafts,
            'notes': notes,
            'review_note': 'Check every translation with a native speaker before release.',
        },
        'requires_human_approval': True,
        'agent_run': {
            'agent_name': 'public_communication',
            'model_name': f'{llm.provider}:{llm.model_name}' if llm else 'templates',
            'inputs_json': {'country_code': cc, 'hazard_type': hazard_type, 'languages': langs},
            'outputs_json': {'drafts': drafts, 'notes': notes},
            'assumptions': 'English/Urdu/Hindi use fixed hazard templates. Regional languages are AI translations that must keep the emergency numbers. Release needs coordinator approval.',
            'uncertainty': 'medium' if any(d['source'] == 'ai_translation' for d in drafts) else 'low',
            'tokens_in': llm.tokens_in if llm else 0,
            'tokens_out': llm.tokens_out if llm else 0,
            'duration_ms': llm.duration_ms if llm else 1,
        },
    }

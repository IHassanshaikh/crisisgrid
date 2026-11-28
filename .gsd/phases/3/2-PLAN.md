---
phase: 3
plan: 2
wave: 2
depends_on: [1]
---

# Plan 3.2: LangGraph Multi-Agent Analysis Pipeline & Express Bridge

## Objective
Implement the 4 analysis agents (Hazard Intelligence, GIS Risk, Resource Intelligence, Impact Assessment) orchestrated by a Master Supervisor in LangGraph over `db/crisisgrid.db`, and connect them to `apps/api` so Command Center requests persist `agent_runs`, pending `recommendations`, and `audit_events`.

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md
- db/migrations/001_init.sql
- apps/api/src/routes/incidents.ts
- apps/api/src/routes/resources.ts

## Tasks

<task type="auto">
  <name>Implement SQLite read tools and LangGraph 4-agent analysis workflow</name>
  <files>services/agents/app/tools/db_tools.py, services/agents/app/graphs/analysis_graph.py, services/agents/app/main.py</files>
  <action>
    Create `app/tools/db_tools.py` with least-privilege read-only SQLite helpers reading `incidents`, `districts`, and `resources` (computing `is_stale` >24h and Haversine 3km cooling-center coverage gaps) for a given `incident_id` across Pakistan (`PK`) and India (`IN`).
    Create `app/graphs/analysis_graph.py` using LangGraph `StateGraph` with explicit nodes:
    1. `hazard_intelligence`: extracts hazard type, severity, source, timestamp, and regional context (optionally enriching with Open-Meteo forecast if reachable, else explicit `weather_unavailable` caveat).
    2. `gis_risk`: identifies priority districts in the incident's country/province using `vulnerability_index` and 3km cooling-center gaps.
    3. `resource_intelligence`: audits resources in range, explicitly listing stale (`>24h`) or `unknown` facilities and missing capacity data.
    4. `impact_assessment`: combines hazard + GIS + resource gaps via `llm_client.generate_structured` to produce an executive impact brief with `assumptions` and `uncertainty` (`low` | `medium` | `high`).
    5. `supervisor`: validates all 4 outputs exist and packages a draft `recommendation` payload (`status: "pending"`, never auto-dispatched).
    Expose `POST /analyze` in `app/main.py` accepting `{ incident_id }` and returning the structured `agent_runs` array + draft recommendation.
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests\test_analysis_graph.py -v</verify>
  <done>LangGraph workflow executes all 4 agents + Supervisor over SQLite data and flags stale resources and gaps.</done>
</task>

<task type="auto">
  <name>Add Express API bridge routes to trigger and retrieve multi-agent analysis</name>
  <files>apps/api/src/routes/incidents.ts, apps/api/tests/api.test.ts</files>
  <action>
    In `apps/api/src/routes/incidents.ts`:
    - Add `POST /api/incidents/:id/analyze`: verify incident exists (404 if not), check RBAC header/role (`coordinator` allowed, others 403), call `AGENTS_URL/analyze` (or fall back cleanly with 503 error message if agent service is down), insert each returned agent step into `agent_runs` (with `workflow_type = 'response'`, `model_name`, `tokens_in`, `tokens_out`, `duration_ms`, `assumptions`, `uncertainty`, `inputs_json`, `outputs_json`), insert a `pending` row in `recommendations`, and log an `audit_events` entry.
    - Add `GET /api/incidents/:id/analysis`: return the incident's `agent_runs` ordered chronologically plus associated `recommendations`.
  </action>
  <verify>pnpm --filter api exec tsc --noEmit</verify>
  <done>`POST /api/incidents/:id/analyze` and `GET /api/incidents/:id/analysis` persist and return full agent provenance.</done>
</task>

<task type="auto">
  <name>Write Python graph tests and Express API analysis integration tests</name>
  <files>services/agents/tests/test_analysis_graph.py, apps/api/tests/api.test.ts</files>
  <action>
    In `services/agents/tests/test_analysis_graph.py`: test `/analyze` against a temp seeded SQLite DB using FastAPI `TestClient`, asserting all 4 agents (`hazard_intelligence`, `gis_risk`, `resource_intelligence`, `impact_assessment`) execute, stale `>24h` resources appear in `resource_intelligence` warnings, and 404 is returned for an unknown `incident_id`.
    In `apps/api/tests/api.test.ts`: test `POST /api/incidents/:id/analyze` (with a local test HTTP stub for `AGENTS_URL` verifying exact `agent_runs`, `recommendations` `status='pending'`, and `audit_events` insertion in SQLite, plus 403 RBAC rejection for `auditor` and 404 for unknown incident) and `GET /api/incidents/:id/analysis`.
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests -v && pnpm test:api</verify>
  <done>All Python `pytest` and Express `vitest` tests pass against real SQLite records with zero skipped assertions.</done>
</task>

## Success Criteria
- [ ] LangGraph executes Hazard, GIS, Resource, and Impact agents over `db/crisisgrid.db`.
- [ ] Express stores `agent_runs`, `pending` `recommendations`, and `audit_events` with RBAC enforcement.

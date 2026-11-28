# CrisisGrid — Architecture (v0.2)

```
Browser (Next.js)                 Express API (apps/api)                 Agent service (services/agents)
 /login  /  /field  /founder ──►  sessions + roles, approval gate,   ──►  FastAPI + LangGraph
 Bearer token                     evidence rules, audit log               OR-Tools, Gemini/Ollama
                                  SQLite (node:sqlite, WAL)  ◄── read-only ──┘
                     config/hazards.json  (shared rules, read by both)
```

- **Web** talks only to the API. The field app queues actions offline in localStorage, and a service worker caches the app shell in production builds.
- **API** owns every write: migrations (`db/migrations`, tracked in `schema_migrations`), seed, demo users, approvals, missions, evidence checks (`src/lib/evidence.ts`) and audit.
- **Agents** read the database through read-only connections and return structured results. The API persists agent runs (grouped by `run_group_id` and `step`).

## Data model (SQLite)
`districts`, `incidents` (impact_radius_km, always simulated), `resources` (category, mobility, capacity_unit, last_verified_at), `users`, `sessions`, `agent_runs` (run_group_id, step), `recommendations` (type: allocation | advisory | founder_outreach; status: pending | approved | edited | rejected | superseded), `missions` (action_type: activate | dispatch; check-in code), `evidence_logs` (gps_source, distance_km, flags, review outcome), `audit_events` (append-only triggers).

## Rules (config/hazards.json)
- Coverage: a district is covered if a usable resource of the hazard's coverage type is inside it or within the coverage radius of its headquarters.
- Fixed facilities are activated within their service radius; mobile units are dispatched within their maximum distance.
- Stale threshold: 24 h. Evidence: GPS within 1.5 km (activate) / 5 km (dispatch); notes ≥ 15 characters.

## Not used
`docker-compose.yml` (PostgreSQL/PostGIS, Redis) is an optional future path. The app does not need it.

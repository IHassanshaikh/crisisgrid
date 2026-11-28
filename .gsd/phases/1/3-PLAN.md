---
phase: 1
plan: 3
wave: 3
depends_on: [1, 2]
---

# Plan 1.3: Core Express API & Spatial Coverage-Gap Endpoints

## Objective
Build the Node.js + Express + TypeScript backend API (`apps/api`) with PostgreSQL+PostGIS connectivity, incident and resource endpoints, spatial coverage-gap queries, and automatic audit event logging.

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md
- db/migrations/001_init.sql

## Tasks

<task type="auto">
  <name>Scaffold Express TypeScript service and PostGIS pool</name>
  <files>apps/api/package.json, apps/api/tsconfig.json, apps/api/src/db.ts, apps/api/src/middleware/audit.ts, apps/api/src/index.ts</files>
  <action>
    Initialize `apps/api` with `express`, `pg`, `cors`, `zod`, `dotenv`, and dev dependencies (`typescript`, `tsx`, `vitest`, `supertest`, `@types/*`).
    Implement `src/db.ts` using `pg.Pool` with `DATABASE_URL` and a `query` helper.
    Implement `src/middleware/audit.ts` exposing `recordAuditEvent(actorRole, actorId, action, entityType, entityId, payload)` that writes to `audit_events`.
    Implement `src/index.ts` exporting `app` (so tests can import without binding a port) and starting the HTTP server on `API_PORT` when run directly, plus `GET /health` checking DB connectivity.
  </action>
  <verify>pnpm --filter api exec tsc --noEmit</verify>
  <done>`apps/api` compiles cleanly with TypeScript and exports `app` with `/health`.</done>
</task>

<task type="auto">
  <name>Implement incidents, resources, and spatial coverage-gap routes</name>
  <files>apps/api/src/routes/incidents.ts, apps/api/src/routes/resources.ts</files>
  <action>
    In `src/routes/incidents.ts`:
    - `GET /api/incidents`: list incidents with GeoJSON geometry via `ST_AsGeoJSON`, supporting optional `?country=PK|IN` and `?admin1=` filters.
    - `POST /api/incidents`: validate body with Zod (`country_code`, `admin_level_1`, `title`, `hazard_type`, `severity`, coordinates), enforce `is_simulated` flag (default `true`), insert into `incidents`, and log an `audit_events` entry.
    In `src/routes/resources.ts`:
    - `GET /api/resources`: list resources with GeoJSON point, computed `is_stale` boolean (`last_verified_at < NOW() - INTERVAL '24 hours'`), and optional `?country=PK|IN`, `?category=`, or `?staleOnly=true` filters.
    - `POST /api/resources/:id/verify`: update `last_verified_at = NOW()`, `status`, and `capacity_available`, and record an audit event.
    - `GET /api/resources/coverage-gaps`: use PostGIS (`ST_DWithin` / `ST_Distance`) with optional `?country=PK|IN` and `?admin1=` filters to return districts ranked by vulnerability and lack of active, non-stale `cooling_center` within 3km.
  </action>
  <verify>pnpm --filter api exec tsc --noEmit</verify>
  <done>All incident, resource, verification, and PostGIS coverage-gap endpoints are implemented and type-checked.</done>
</task>

<task type="auto">
  <name>Write and run real-DB integration tests for API endpoints</name>
  <files>apps/api/tests/api.test.ts</files>
  <action>
    Write integration tests in `apps/api/tests/api.test.ts` using `vitest` and `supertest` against the running PostGIS database (no mocked DB):
    - `GET /health` returns 200 and `{ status: "ok", db: "connected" }`.
    - `GET /api/resources?country=PK` and `GET /api/resources?country=IN` return country-filtered resources and accurately flag `is_stale: true` on records older than 24h.
    - `GET /api/resources/coverage-gaps?country=PK` returns Pakistan districts ordered by gap severity.
    - `POST /api/incidents` with invalid payload (e.g., invalid `country_code`) returns 400; valid payload creates a simulated incident and inserts a corresponding `audit_events` row.
  </action>
  <verify>pnpm --filter api test</verify>
  <done>All 4+ integration tests pass against the live PostGIS database with zero skipped assertions.</done>
</task>

## Success Criteria
- [ ] `apps/api` builds with zero TypeScript errors.
- [ ] Integration tests verify real PostGIS queries, stale-data flagging, validation failures, and audit logging.

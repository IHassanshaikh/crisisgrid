---
phase: 1
plan: 2
wave: 2
depends_on: [1]
---

# Plan 1.2: PostGIS Schema & Pakistan/India Synthetic Seed

## Objective
Create the PostgreSQL + PostGIS operational schema supporting all Pakistan and India jurisdictions (`country_code`, `admin_level_1`, `authority_body`) and seed realistic, clearly labelled synthetic data across major PK & IN regions (with dense Karachi heatwave demo data and intentionally stale records).

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md
- docker-compose.yml

## Tasks

<task type="auto">
  <name>Create PostGIS schema migration</name>
  <files>db/migrations/001_init.sql</files>
  <action>
    Write `db/migrations/001_init.sql` enabling `postgis` and `pgcrypto` extensions, and creating tables:
    - `districts` (id, country_code VARCHAR(2) CHECK (country_code IN ('PK','IN')), admin_level_1, name, authority_body, population, vulnerability_index, boundary GEOMETRY(Polygon, 4326))
    - `incidents` (id, country_code VARCHAR(2) CHECK (country_code IN ('PK','IN')), admin_level_1, title, hazard_type, severity, is_simulated BOOLEAN NOT NULL DEFAULT true, location GEOMETRY(Point, 4326), affected_area GEOMETRY(Polygon, 4326), status, source, created_at)
    - `resources` (id, country_code VARCHAR(2) CHECK (country_code IN ('PK','IN')), name, category, district_id, status, capacity_total, capacity_available, location GEOMETRY(Point, 4326), last_verified_at TIMESTAMPTZ, metadata JSONB)
    - `agent_runs`, `recommendations`, `missions`, `evidence_logs`, `audit_events` matching `.gsd/ARCHITECTURE.md`.
    Add GIST spatial indexes on geometry columns and btree indexes on `country_code`, `admin_level_1`, foreign keys, and `last_verified_at`.
  </action>
  <verify>Get-Content db/migrations/001_init.sql | docker compose exec -T postgres psql -U crisisgrid -d crisisgrid -v ON_ERROR_STOP=1</verify>
  <done>All tables and PostGIS spatial indexes are created cleanly with zero SQL errors.</done>
</task>

<task type="auto">
  <name>Create Pakistan and India synthetic seed dataset</name>
  <files>db/seeds/001_pk_in_seed.sql</files>
  <action>
    Write `db/seeds/001_pk_in_seed.sql` (idempotent via `ON CONFLICT DO NOTHING`) inserting:
    - Pakistan (`PK`) districts across all provinces/territories: Karachi (Lyari, Korangi, Orangi, Saddar - Sindh), Lahore (Punjab), Islamabad (ICT), Peshawar (KP), Quetta (Balochistan), Jacobabad (Sindh), Gilgit (GB), Muzaffarabad (AJK).
    - India (`IN`) districts across major regions: New Delhi (Delhi), Mumbai Suburban (Maharashtra), Ahmedabad (Gujarat), Chennai (Tamil Nadu), Kolkata (West Bengal), Jaipur (Rajasthan), Nagpur (Maharashtra), Patna (Bihar).
    - 2 clearly labelled `SIMULATED` incidents (`is_simulated = true`): primary Karachi Heatwave (`PK`) and a regional Northern/Western India Heatwave (`IN`).
    - 24+ resources across `cooling_center`, `hospital`, `ambulance`, `water_point`, and `supply_depot` spanning both `PK` (dense in Karachi) and `IN`, including at least 4 resources with `last_verified_at` older than 48 hours so stale-data detection is testable.
    - 1 initial `audit_events` record noting synthetic seed initialization.
    Avoid marking any synthetic record as real (`is_simulated` must be `true`, metadata must carry `synthetic: true`).
  </action>
  <verify>Get-Content db/seeds/001_pk_in_seed.sql | docker compose exec -T postgres psql -U crisisgrid -d crisisgrid -v ON_ERROR_STOP=1 && docker compose exec -T postgres psql -U crisisgrid -d crisisgrid -t -A -c "SELECT country_code, count(*) FROM districts GROUP BY country_code ORDER BY country_code;"</verify>
  <done>Database contains seeded districts, simulated incidents, and 24+ resources across both `PK` and `IN`, including stale records.</done>
</task>

## Success Criteria
- [ ] `001_init.sql` applies cleanly to PostGIS.
- [ ] `001_pk_in_seed.sql` seeds Pakistan and India districts, simulated incidents, and resources idempotently.

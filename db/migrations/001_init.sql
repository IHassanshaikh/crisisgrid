-- ============================================================
-- CrisisGrid — SQLite schema v2 (001_init.sql)
-- Applied automatically by the API (apps/api/src/db.ts).
-- ============================================================
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS districts (
  id                  TEXT PRIMARY KEY,
  country_code        TEXT NOT NULL CHECK (country_code IN ('PK','IN')),
  admin_level_1       TEXT NOT NULL,
  name                TEXT NOT NULL,
  authority_body      TEXT NOT NULL,
  population          INTEGER NOT NULL,
  population_source   TEXT NOT NULL,
  vulnerability_index REAL NOT NULL CHECK (vulnerability_index BETWEEN 0 AND 10),
  centroid_lat        REAL NOT NULL,
  centroid_lon        REAL NOT NULL,
  UNIQUE (country_code, admin_level_1, name)
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('coordinator','field_responder','founder','auditor')),
  team          TEXT,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  country_code      TEXT NOT NULL CHECK (country_code IN ('PK','IN')),
  admin_level_1     TEXT NOT NULL,
  title             TEXT NOT NULL,
  hazard_type       TEXT NOT NULL CHECK (hazard_type IN ('heatwave','flood','cyclone','drought','earthquake')),
  severity          TEXT NOT NULL CHECK (severity IN ('low','medium','high','extreme')),
  -- This build has no official warning feed, so every incident is a simulation.
  is_simulated      INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated = 1),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  source            TEXT,
  lat               REAL NOT NULL,
  lon               REAL NOT NULL,
  impact_radius_km  REAL NOT NULL CHECK (impact_radius_km > 0 AND impact_radius_km <= 500),
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS incidents_country_idx ON incidents (country_code);

CREATE TABLE IF NOT EXISTS resources (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  country_code        TEXT NOT NULL CHECK (country_code IN ('PK','IN')),
  district_id         TEXT REFERENCES districts(id) ON DELETE SET NULL,
  name                TEXT NOT NULL,
  category            TEXT NOT NULL CHECK (category IN ('hospital','cooling_center','water_point','shelter','ambulance','rescue_team','water_tanker','supply_depot')),
  mobility            TEXT NOT NULL CHECK (mobility IN ('fixed','mobile')),
  operator            TEXT,
  status              TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','limited','unavailable','unknown')),
  capacity_total      INTEGER CHECK (capacity_total IS NULL OR capacity_total >= 0),
  capacity_available  INTEGER CHECK (capacity_available IS NULL OR capacity_available >= 0),
  capacity_unit       TEXT,
  lat                 REAL NOT NULL,
  lon                 REAL NOT NULL,
  last_verified_at    TEXT,
  verified_by         TEXT,
  metadata            TEXT NOT NULL DEFAULT '{}',
  CHECK (capacity_available IS NULL OR capacity_total IS NULL OR capacity_available <= capacity_total),
  UNIQUE (country_code, name)
);
CREATE INDEX IF NOT EXISTS resources_country_idx  ON resources (country_code);
CREATE INDEX IF NOT EXISTS resources_category_idx ON resources (category);

CREATE TABLE IF NOT EXISTS agent_runs (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  run_group_id    TEXT NOT NULL,
  incident_id     TEXT REFERENCES incidents(id) ON DELETE CASCADE,
  workflow_type   TEXT NOT NULL CHECK (workflow_type IN ('response','founder')),
  step            TEXT NOT NULL CHECK (step IN ('assessment','allocation','sitrep','advisory','founder')),
  agent_name      TEXT NOT NULL,
  model_name      TEXT,
  inputs_json     TEXT NOT NULL DEFAULT '{}',
  outputs_json    TEXT NOT NULL DEFAULT '{}',
  assumptions     TEXT,
  uncertainty     TEXT CHECK (uncertainty IN ('low','medium','high')),
  tokens_in       INTEGER NOT NULL DEFAULT 0,
  tokens_out      INTEGER NOT NULL DEFAULT 0,
  duration_ms     INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS agent_runs_incident_idx ON agent_runs (incident_id, step);
CREATE INDEX IF NOT EXISTS agent_runs_group_idx ON agent_runs (run_group_id);

CREATE TABLE IF NOT EXISTS recommendations (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id     TEXT REFERENCES incidents(id) ON DELETE CASCADE,
  run_group_id    TEXT,
  type            TEXT NOT NULL CHECK (type IN ('allocation','advisory','founder_outreach')),
  payload_json    TEXT NOT NULL DEFAULT '{}',
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','edited','rejected','superseded')),
  reviewed_by     TEXT,
  reviewed_at     TEXT,
  review_notes    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS recommendations_incident_idx ON recommendations (incident_id, type);

CREATE TABLE IF NOT EXISTS missions (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id         TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  recommendation_id   TEXT REFERENCES recommendations(id) ON DELETE SET NULL,
  resource_id         TEXT REFERENCES resources(id) ON DELETE SET NULL,
  district_id         TEXT REFERENCES districts(id) ON DELETE SET NULL,
  action_type         TEXT NOT NULL CHECK (action_type IN ('activate','dispatch')),
  title               TEXT NOT NULL,
  assigned_team       TEXT,
  target_lat          REAL,
  target_lon          REAL,
  distance_km         REAL,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','en_route','arrived','completed','flagged')),
  qr_token            TEXT UNIQUE,
  deadline            TEXT,
  completed_at        TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS missions_incident_idx ON missions (incident_id);

CREATE TABLE IF NOT EXISTS evidence_logs (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  mission_id      TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  submitted_by    TEXT,
  gps_lat         REAL,
  gps_lon         REAL,
  gps_source      TEXT CHECK (gps_source IN ('device','manual')),
  gps_accuracy_m  REAL,
  distance_km     REAL,
  qr_verified     INTEGER NOT NULL DEFAULT 0,
  notes           TEXT,
  conflict_flags  TEXT NOT NULL DEFAULT '[]',
  review_outcome  TEXT CHECK (review_outcome IN ('confirmed','reopened')),
  reviewed_by     TEXT,
  reviewed_at     TEXT,
  review_notes    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  actor_role      TEXT,
  actor_id        TEXT,
  action          TEXT NOT NULL,
  entity_type     TEXT,
  entity_id       TEXT,
  payload_json    TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_events (entity_type, entity_id);

-- The audit log is append-only.
CREATE TRIGGER IF NOT EXISTS audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_events_no_delete BEFORE DELETE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;

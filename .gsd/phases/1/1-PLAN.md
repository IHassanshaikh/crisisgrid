---
phase: 1
plan: 1
wave: 1
---

# Plan 1.1: Monorepo Scaffold & Local Infrastructure

## Objective
Initialize the CrisisGrid monorepo structure (`apps/api`, `apps/web`, `services/agents`) and local Docker infrastructure (PostgreSQL 16 + PostGIS, Redis 7) so all downstream services share a consistent environment.

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md

## Tasks

<task type="auto">
  <name>Create monorepo root configuration and environment template</name>
  <files>package.json, pnpm-workspace.yaml, .env.example, .gitignore</files>
  <action>
    Create `pnpm-workspace.yaml` referencing `apps/*`.
    Create root `package.json` with workspace scripts (`dev:api`, `dev:web`, `db:migrate`, `db:seed`, `test:api`).
    Create `.env.example` containing `DATABASE_URL`, `REDIS_URL`, `API_PORT=4000`, `AGENTS_URL=http://localhost:8000`, `OLLAMA_BASE_URL=http://localhost:11434`, and `OLLAMA_MODEL=qwen2.5:7b`.
    Create `.gitignore` excluding `node_modules`, `.env`, `dist`, `.next`, `__pycache__`, `.venv`.
    Avoid committing real credentials or `.env` files.
  </action>
  <verify>Test-Path package.json; Test-Path pnpm-workspace.yaml; Test-Path .env.example</verify>
  <done>Root workspace files and `.env.example` exist with all required environment keys.</done>
</task>

<task type="auto">
  <name>Configure Docker Compose for PostgreSQL+PostGIS and Redis</name>
  <files>docker-compose.yml</files>
  <action>
    Create `docker-compose.yml` defining:
    - `postgres`: image `postgis/postgis:16-3.4`, port `5432:5432`, user `crisisgrid`, password `crisisgrid`, db `crisisgrid`, healthcheck using `pg_isready -U crisisgrid`.
    - `redis`: image `redis:7-alpine`, port `6379:6379`, healthcheck using `redis-cli ping`.
    Start the containers and verify both reach healthy status.
  </action>
  <verify>docker compose up -d && docker compose ps --format json | ConvertFrom-Json | Where-Object { $_.Health -eq "healthy" -or $_.State -eq "running" } | Measure-Object | Select-Object -ExpandProperty Count</verify>
  <done>Both `postgres` (with PostGIS) and `redis` containers are running and pass health checks.</done>
</task>

## Success Criteria
- [ ] Workspace root files (`package.json`, `pnpm-workspace.yaml`, `.env.example`) are created.
- [ ] `docker compose up -d` starts healthy PostgreSQL+PostGIS and Redis instances.

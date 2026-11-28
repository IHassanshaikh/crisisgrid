# CrisisGrid — Development Roadmap

## Phase 1: Foundation, Database & Resource Registry
**Goal:** Establish the monorepo, local infrastructure (PostgreSQL + PostGIS, Redis), multi-country (Pakistan & India) database schema, synthetic seed data across major PK/IN regions (with dense Karachi heatwave demo data), and core REST API for incidents and resources.
- Monorepo setup (`apps/web`, `apps/api`, `services/agents`, `docker-compose.yml`)
- PostgreSQL + PostGIS schema & migrations with `country_code` (`PK`/`IN`), `admin_level_1` (province/state), and `authority_body` (NDMA/PDMA/SDMA/DDMA)
- Synthetic dataset covering major Pakistan & India regions/cities plus dense Karachi heatwave scenario and stale-data examples
- Express API with country/region-filtered incident & resource CRUD, spatial coverage-gap query, and audit logging

## Phase 2: Command Center Map & Incident Management
**Goal:** Build the Next.js Command Center UI following `.gsd/DESIGN.md` with Leaflet/OSM South Asia (Pakistan & India) map, country/province/state/district drill-down, clearly labelled simulated incident creation, resource readiness/staleness indicators, and demo RBAC switcher.
- Next.js + Tailwind design tokens from `.gsd/DESIGN.md` (EOC Dark, Field Light, Founder Studio themes + persistent `SIMULATED` banner)
- Leaflet/OSM map with Pakistan & India view, region quick-jump, and district risk/facility layers
- Incident creation flow with mandatory `SIMULATED` labeling
- Resource registry & freshness/staleness dashboard
- Demo RBAC role switcher (`coordinator`, `field_responder`, `founder`, `auditor`)

## Phase 3: Multi-Agent Analysis Pipeline
**Goal:** Implement the Python LangGraph + Ollama service with Hazard Intelligence, Impact Assessment, GIS Risk, and Resource Intelligence agents producing structured, source-linked, uncertainty-labeled outputs.
- FastAPI + LangGraph + Ollama integration with token/call telemetry
- Hazard, Impact, GIS Risk, and Resource Intelligence agent nodes
- BullMQ / API bridge to trigger analysis runs and store `agent_runs`
- Command Center "Agent Evidence Inspector" UI

## Phase 4: Deterministic Allocation, Mission Planning & Human Approval
**Goal:** Add OR-Tools resource allocation optimization, Mission Planning agent, and the mandatory Human Approval Gate before tasks are released.
- Google OR-Tools allocation solver + Resource Allocation & Mission Planning nodes
- Human Approval Gate UI (approve, edit, reject recommendations with audit trail)
- Mission creation upon approval

## Phase 5: Field Responder PWA, Verification & Situation Reports
**Goal:** Deliver the mobile-friendly offline-first Field PWA with QR check-in, Field Verification conflict detection, Impact Auditor SitRep generation, and Public Communication multilingual draft advisories.
- Field Responder PWA view (`accepted` → `en_route` → `arrived` → `completed`, QR scan/token check-in, offline queue)
- Field Verification agent (checks timestamps, QR, GPS, flags conflicts)
- Impact Auditor SitRep generator & Public Communication draft advisories

## Phase 6: Founder Studio & Dual-Hackathon Demo Polish
**Goal:** Build the HETIC-compliant Founder Studio workflow over the same PostGIS data, add model/token/time-saved disclosure reports, and verify end-to-end dual-hackathon demos.
- Founder Studio LangGraph workflow (Market Intelligence, Partner Discovery, Partner Qualification, Feasibility, Pilot Planning, Outreach)
- Founder checkpoint UI & HETIC compliance disclosure panel (models, tokens, time-saved, responsible AI)
- End-to-end demo script & smoke test suite

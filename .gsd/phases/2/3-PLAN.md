---
phase: 2
plan: 3
wave: 3
depends_on: [1, 2]
---

# Plan 2.3: Incident Creation, Resource Freshness Dashboard & Command Center Integration

## Objective
Build the simulated incident creation form, resource freshness/staleness verification panel, audit log drawer, and main Command Center page (`apps/web/src/app/page.tsx`), verified with automated Vitest + React Testing Library tests and a full Next.js production build.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- apps/web/src/components/CommandHeader.tsx
- apps/web/src/components/CrisisMap.tsx

## Tasks

<task type="auto">
  <name>Build IncidentPanel with mandatory SIMULATED creation form and RBAC gating</name>
  <files>apps/web/src/components/IncidentPanel.tsx</files>
  <action>
    Create `apps/web/src/components/IncidentPanel.tsx`:
    - Lists filtered incidents with explicit `SIMULATED` badges, country/province tags (`PK · Sindh`), hazard type, severity badge, and click-to-focus on map.
    - Provides a toggleable "New Simulated Incident" form (`country_code`: `PK` | `IN`, `admin_level_1`, `title`, `hazard_type`, `severity`, `lat`, `lon`) with a locked/non-removable synthetic indicator (`is_simulated: true`) and preset coordinate helpers (e.g., Karachi, Lahore, New Delhi, Jaipur).
    - Enforces Demo RBAC: only `coordinator` can submit `POST /api/incidents`; `field_responder`, `founder`, and `auditor` see a clear read-only permission message instead of an active create button.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit</verify>
  <done>`IncidentPanel` validates inputs, enforces `is_simulated: true`, and gates creation by role.</done>
</task>

<task type="auto">
  <name>Build ResourceRegistry, AuditDrawer, and main Command Center page</name>
  <files>apps/web/src/components/ResourceRegistry.tsx, apps/web/src/components/AuditDrawer.tsx, apps/web/src/app/page.tsx</files>
  <action>
    Create `apps/web/src/components/ResourceRegistry.tsx`:
    - Displays summary KPIs (Total Resources, Stale `>24h` Count, Coverage-Gap Districts) and filters by category + `Stale Only` toggle.
    - Each resource row displays category icon + text, tabular capacity (`capacity_available / capacity_total`), explicit freshness badge (`STALE (52h)` in amber vs `VERIFIED` in emerald), and an inline `Verify Now` action (`POST /api/resources/:id/verify`) allowed only for `coordinator` and `field_responder` roles.
    Create `apps/web/src/components/AuditDrawer.tsx` displaying recent `GET /api/audit` entries with actor role, action, entity, and timestamp.
    Assemble `apps/web/src/app/page.tsx` combining `CommandHeader`, KPI strip, left sidebar (`IncidentPanel` + `Coverage Gaps` list), center `CrisisMap`, and right/bottom tabs (`ResourceRegistry` + `AuditDrawer`) with responsive dark EOC layout and live data refresh on mutations.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit</verify>
  <done>Command Center page integrates map, incidents, coverage gaps, resource verification, and audit trail cleanly.</done>
</task>

<task type="auto">
  <name>Add behavioral UI tests and verify Next.js production build</name>
  <files>apps/web/tests/command-center.test.tsx</files>
  <action>
    Write tests in `apps/web/tests/command-center.test.tsx` (Vitest + `@testing-library/react` + `jsdom`):
    - Renders `CommandHeader` and verifies the `SIMULATED — DEMO ONLY` banner is visible across roles (`coordinator`, `auditor`, `founder`).
    - Renders `IncidentPanel` as `auditor` vs `coordinator`: verifies `auditor` sees the read-only gate and cannot submit a new incident, while `coordinator` can fill and submit the simulated incident form calling `onCreateIncident` with `is_simulated: true`.
    - Renders `ResourceRegistry` with one fresh and one stale (`>24h`) resource: verifies stale badge text (`STALE`) is displayed, `Stale Only` toggle filters out fresh resources, and clicking `Verify Now` as `coordinator` triggers `onVerifyResource`, while `founder` has no verify button.
    Run the test suite and `pnpm --filter web build`.
  </action>
  <verify>pnpm --filter web test && pnpm --filter web build</verify>
  <done>All UI behavioral tests pass and `next build` succeeds with zero errors.</done>
</task>

## Success Criteria
- [ ] Simulated incidents, PK/IN districts, coverage gaps, and resource staleness render and update interactively.
- [ ] RBAC rules, `SIMULATED` labeling, UI tests, and Next.js production build all pass cleanly.

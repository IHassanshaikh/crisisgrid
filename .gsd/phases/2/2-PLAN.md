---
phase: 2
plan: 2
wave: 2
depends_on: [1]
---

# Plan 2.2: South Asia Interactive Map & Jurisdiction Drill-Down

## Objective
Create the typed API client, jurisdiction/RBAC header bar with persistent `SIMULATED` data labeling, and the interactive Leaflet/OpenStreetMap visualization covering all of Pakistan and India with district coverage-gap rings, incident epicenters, and facility staleness markers.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- apps/api/src/routes/incidents.ts
- apps/api/src/routes/resources.ts

## Tasks

<task type="auto">
  <name>Create shared types, API client, and CommandHeader with RBAC and jurisdiction filters</name>
  <files>apps/web/src/lib/types.ts, apps/web/src/lib/api.ts, apps/web/src/components/CommandHeader.tsx</files>
  <action>
    Create `apps/web/src/lib/types.ts` defining `CountryFilter` (`ALL` | `PK` | `IN`), `DemoRole` (`coordinator` | `field_responder` | `founder` | `auditor`), `Incident`, `Resource`, `DistrictGap`, and `AuditEvent` matching `apps/api` JSON shapes.
    Create `apps/web/src/lib/api.ts` wrapping `fetch` calls to `/api/incidents`, `/api/resources`, `/api/resources/coverage-gaps`, `/api/resources/:id/verify`, and `/api/audit` with error handling.
    Create `apps/web/src/components/CommandHeader.tsx` implementing:
    - Persistent high-visibility `SIMULATED — DEMO ONLY` pill (`#F59E0B` on `#451A03`, never hidden).
    - Country switcher (`All South Asia`, `Pakistan (PK)`, `India (IN)`), dynamic province/state (`admin_level_1`) dropdown, and quick-jump presets (`South Asia`, `Karachi Heatwave`, `Northern India`).
    - Demo RBAC role selector (`coordinator`, `field_responder`, `founder`, `auditor`) showing the active role's capability badge.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit</verify>
  <done>Typed client and `CommandHeader` compile cleanly and expose country/region filters and RBAC switching.</done>
</task>

<task type="auto">
  <name>Build SSR-safe Leaflet/OSM CrisisMap for Pakistan and India</name>
  <files>apps/web/src/components/CrisisMapInner.tsx, apps/web/src/components/CrisisMap.tsx</files>
  <action>
    Implement `apps/web/src/components/CrisisMapInner.tsx` (`'use client'`) using `leaflet` directly with dark CartoDB DarkMatter / muted OSM tiles:
    - Default bounds centered on South Asia (Pakistan + India, `[25.5, 73.0]` zoom `5`), smoothly calling `map.flyTo` when quick-jump presets or country/province filters change.
    - District Coverage-Gap Layer: circle markers at `centroid_lat`/`centroid_lon` colored `#EF4444` (extreme/high vulnerability gap), `#F59E0B` (gap), or `#10B981` (covered), with popup showing `district`, `admin_level_1`, `authority_body`, `population`, and `vulnerability_index`.
    - Incident Layer: pulsing/distinct hazard markers displaying `[SIMULATED]` label, `hazard_type`, and `severity`.
    - Resource Layer: color-coded facility markers (`cooling_center`, `hospital`, `ambulance`, `water_point`, `supply_depot`) with an amber `#F59E0B` warning ring whenever `is_stale` is true (`>24h`), plus popups showing capacity (`available/total`) and freshness timestamp.
    - Map Legend overlay explaining symbols & colors without relying on color alone.
    Create `apps/web/src/components/CrisisMap.tsx` wrapping `CrisisMapInner` with `next/dynamic(..., { ssr: false })` and a dark skeleton loader so Next.js SSR never imports `window` from Leaflet.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit</verify>
  <done>SSR-safe Leaflet map renders South Asia layers, staleness rings, gap circles, and compiles cleanly.</done>
</task>

## Success Criteria
- [ ] `CommandHeader` enforces persistent `SIMULATED` labeling, PK/IN drill-down, and RBAC switching.
- [ ] `CrisisMap` loads Leaflet client-only with zero SSR crashes and plots districts, incidents, and resources.

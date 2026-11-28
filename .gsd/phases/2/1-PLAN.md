---
phase: 2
plan: 1
wave: 1
---

# Plan 2.1: API Spatial/Audit Extensions & Next.js EOC Theme Scaffold

## Objective
Extend `apps/api` with district centroids, `authority_body`, and an audit-trail endpoint required by the Command Center map, and scaffold `apps/web` (Next.js App Router, TypeScript, Tailwind CSS, Leaflet) implementing the EOC Dark theme tokens from `.gsd/DESIGN.md`.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- .gsd/ARCHITECTURE.md
- apps/api/src/index.ts
- apps/api/src/routes/resources.ts

## Tasks

<task type="auto">
  <name>Expose district centroids, authority_body, and GET /api/audit in API</name>
  <files>apps/api/src/routes/resources.ts, apps/api/src/routes/audit.ts, apps/api/src/index.ts, apps/api/tests/api.test.ts</files>
  <action>
    Update `GET /api/resources/coverage-gaps` in `apps/api/src/routes/resources.ts` to select and return `d.authority_body`, `d.centroid_lat`, and `d.centroid_lon` so the map can plot district gap circles and jurisdiction badges.
    Create `apps/api/src/routes/audit.ts` exposing `GET /api/audit` (optional `?limit=` capped at 100, default 30) returning `audit_events` ordered by `created_at DESC`, and mount it at `/api/audit` in `apps/api/src/index.ts`.
    Update `apps/api/tests/api.test.ts` to assert `authority_body`, numeric `centroid_lat`/`centroid_lon` on `/api/resources/coverage-gaps`, and `GET /api/audit` returning the created audit log after `POST /api/incidents`.
  </action>
  <verify>pnpm --filter api exec tsc --noEmit && pnpm test:api</verify>
  <done>All API integration tests pass, coverage-gaps returns coordinates & authority_body, and GET /api/audit returns audit records.</done>
</task>

<task type="auto">
  <name>Scaffold Next.js web app with EOC Dark design tokens and Leaflet deps</name>
  <files>apps/web/package.json, apps/web/tsconfig.json, apps/web/next.config.ts, apps/web/postcss.config.mjs, apps/web/src/app/globals.css, apps/web/src/app/layout.tsx, apps/web/vitest.config.ts</files>
  <action>
    Initialize `apps/web` with `next`, `react`, `react-dom`, `leaflet`, `lucide-react`, and dev dependencies (`typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/leaflet`, `tailwindcss`, `@tailwindcss/postcss`, `vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`).
    Configure `next.config.ts` with `NEXT_PUBLIC_API_URL` default (`http://localhost:4000`) and clean rewrites/CORS compatibility.
    In `src/app/globals.css`, define `.gsd/DESIGN.md` color tokens (`#0B111E` canvas, `#111827` surface, `#1E293B` elevated, `#334155` borders, semantic `#EF4444`/`#F59E0B`/`#10B981`/`#3B82F6` palette, RTL helper class, and Leaflet dark-tile CSS import/overrides).
    In `src/app/layout.tsx`, configure `Inter` and `JetBrains_Mono` via `next/font/google`, set dark EOC background `#0B111E` and `#F8FAFC` text, and set page metadata for CrisisGrid.
  </action>
  <verify>pnpm install && pnpm --filter web exec tsc --noEmit</verify>
  <done>`apps/web` installs dependencies and passes TypeScript type-checking with zero errors.</done>
</task>

## Success Criteria
- [ ] `apps/api` exposes district centroids, `authority_body`, and `/api/audit` with passing integration tests.
- [ ] `apps/web` builds its TypeScript and Tailwind/DESIGN.md foundation cleanly.

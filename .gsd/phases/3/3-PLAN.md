---
phase: 3
plan: 3
wave: 3
depends_on: [1, 2]
---

# Plan 3.3: Command Center "Agent Evidence Inspector" UI

## Objective
Add the "Agent Evidence Inspector" panel to `apps/web` (built in Phase 2) so coordinators and auditors can run multi-agent analysis on any simulated PK/IN incident and inspect each agent's inputs, outputs, model/token telemetry, assumptions, uncertainty level, and stale-data warnings.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- apps/web/src/lib/types.ts
- apps/web/src/lib/api.ts
- apps/web/src/app/page.tsx

## Tasks

<task type="auto">
  <name>Build AgentInspector component and wire analysis API methods in apps/web</name>
  <files>apps/web/src/lib/types.ts, apps/web/src/lib/api.ts, apps/web/src/components/AgentInspector.tsx, apps/web/src/app/page.tsx</files>
  <action>
    Update `apps/web/src/lib/types.ts` and `apps/web/src/lib/api.ts` with `AgentRun`, `Recommendation`, `triggerIncidentAnalysis(incidentId, role)`, and `fetchIncidentAnalysis(incidentId)`.
    Create `apps/web/src/components/AgentInspector.tsx` following `.gsd/DESIGN.md`'s Agent Evidence Card Standard:
    - Displays `Run Multi-Agent Analysis` button (enabled for `coordinator`; disabled with read-only note for other roles).
    - Renders each agent card (`hazard_intelligence`, `gis_risk`, `resource_intelligence`, `impact_assessment`) with:
      1. Agent name + model/provider badge (e.g. `Gemini · gemini-2.5-flash` or `deterministic_fallback`)
      2. Tabular token counts (`tokens_in` / `tokens_out`) + `duration_ms` + timestamp
      3. Expandable `Inputs` & `Outputs` JSON/summary view
      4. `Assumptions` & color+text `Uncertainty` badge (`LOW` / `MEDIUM` / `HIGH`)
      5. Highlighted `STALE DATA WARNINGS` whenever `resource_intelligence` flags `>24h` resources.
    Mount `AgentInspector` inside a tab/panel in `apps/web/src/app/page.tsx` synced with the currently selected incident.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit</verify>
  <done>Agent Evidence Inspector renders full provenance cards and compiles cleanly.</done>
</task>

<task type="auto">
  <name>Add AgentInspector behavioral tests and verify production build</name>
  <files>apps/web/tests/agent-inspector.test.tsx</files>
  <action>
    Create `apps/web/tests/agent-inspector.test.tsx` (Vitest + React Testing Library) testing:
    - `Run Multi-Agent Analysis` button is enabled for `coordinator` and calls `onRunAnalysis`, while `auditor` sees a disabled/read-only indicator.
    - Agent cards render model badge, token counts, assumptions, uncertainty label (`MEDIUM` / `HIGH`), and stale-data warnings from `outputs_json`.
    - Expanding `Inputs / Outputs` reveals supporting evidence fields.
    Run `pnpm --filter web test` and `pnpm --filter web build`.
  </action>
  <verify>pnpm --filter web test && pnpm --filter web build</verify>
  <done>All web tests pass and `next build` succeeds with zero errors.</done>
</task>

## Success Criteria
- [ ] Coordinators can trigger analysis and inspect every agent's inputs, outputs, model, tokens, uncertainty, and stale-data caveats.
- [ ] `apps/web` tests and production build pass cleanly.

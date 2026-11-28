---
phase: 4
plan: 1
wave: 1
---

# Plan 4.1: OR-Tools Resource Allocation, Mission Planning & Human Approval Gate

## Objective
Implement deterministic resource allocation using Google OR-Tools (`ortools`), Mission Planning + Interagency Coordination nodes, Express `recommendations` & `missions` endpoints enforcing the mandatory human approval gate, and the Command Center Approval Gate UI.

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md
- db/migrations/001_init.sql
- services/agents/app/main.py
- apps/api/src/routes/incidents.ts

## Tasks

<task type="auto">
  <name>Build OR-Tools allocation solver and LangGraph planning endpoint</name>
  <files>services/agents/app/tools/allocator.py, services/agents/app/graphs/allocation_graph.py, services/agents/app/main.py, services/agents/tests/test_allocation.py</files>
  <action>
    Implement deterministic allocation in `allocator.py` using `ortools.linear_solver.pywraplp` matching fresh (`<=24h`) non-unavailable resources to priority gap districts minimizing distance/vulnerability cost, while reporting excluded stale resources.
    Wrap in `allocation_graph.py` (Resource Allocation, Mission Planning with draft team/deadline/QR plan, Interagency Coordination for NDMA/PDMA/SDMA/DDMA) and expose `POST /allocate` in `main.py`.
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests\test_allocation.py -v</verify>
  <done>OR-Tools solver deterministically assigns fresh resources and excludes stale ones in tests.</done>
</task>

<task type="auto">
  <name>Add Express recommendations approval gate and missions endpoints</name>
  <files>apps/api/src/routes/recommendations.ts, apps/api/src/routes/missions.ts, apps/api/src/index.ts, apps/api/tests/api.test.ts</files>
  <action>
    Create `recommendations.ts` (`POST /api/incidents/:id/allocate`, `GET /api/recommendations`, `POST /api/recommendations/:id/review`) and `missions.ts` (`GET /api/missions`).
    Enforce RBAC (`coordinator` only for allocate & review) and create `missions` with unique `qr_token` ONLY on `approve`/`edit` (`reject` creates 0 missions).
  </action>
  <verify>pnpm --filter api exec tsc --noEmit && pnpm test:api</verify>
  <done>Approval gate blocks non-coordinators and only spawns missions after human approval.</done>
</task>

<task type="auto">
  <name>Build ApprovalGatePanel UI and wire into Command Center</name>
  <files>apps/web/src/lib/types.ts, apps/web/src/lib/api.ts, apps/web/src/components/ApprovalGatePanel.tsx, apps/web/src/app/page.tsx, apps/web/tests/approval-gate.test.tsx</files>
  <action>
    Build `ApprovalGatePanel.tsx` letting coordinators generate an OR-Tools plan and Approve, Edit, or Reject pending recommendations before releasing missions, and add Vitest + RTL tests.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit && pnpm --filter web test</verify>
  <done>Approval gate UI compiles and passes behavioral tests.</done>
</task>

## Success Criteria
- [ ] OR-Tools allocation excludes stale facilities and creates pending recommendations.
- [ ] Missions are only dispatched after explicit coordinator approval.

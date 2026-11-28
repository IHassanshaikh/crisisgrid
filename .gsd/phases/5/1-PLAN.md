---
phase: 5
plan: 1
wave: 1
---

# Plan 5.1: Field Responder PWA, Evidence Verification, SitRep & Multilingual Comms

## Objective
Deliver the offline-first Field Responder PWA (`/field`), automated Field Verification conflict detection, Impact Auditor Situation Report generator, and Public Communication multilingual (EN/UR/SD/HI) draft advisories with human approval gate.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- db/migrations/001_init.sql

## Tasks

<task type="auto">
  <name>Add Field Verification, SitRep, and Multilingual Advisory endpoints</name>
  <files>services/agents/app/graphs/verification_graph.py, services/agents/app/main.py, services/agents/tests/test_verification.py, apps/api/src/routes/missions.ts, apps/api/src/routes/reports.ts, apps/api/src/index.ts, apps/api/tests/api.test.ts</files>
  <action>
    Implement Field Verification (QR mismatch + GPS >2km offset conflict detection), Impact Auditor SitRep compiler, and Public Communication multilingual advisory drafter (English, Urdu RTL, Sindhi RTL, Hindi) in Python + Express routes (`PATCH /api/missions/:id/status`, `POST /api/missions/:id/evidence`, `POST /api/incidents/:id/sitrep`, `POST /api/incidents/:id/advisory`).
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests\test_verification.py -v && pnpm test:api</verify>
  <done>Conflict flagging, mission progression, SitRep, and multilingual advisories pass integration tests.</done>
</task>

<task type="auto">
  <name>Build Field Responder PWA (/field) and SitRep/Comms UI</name>
  <files>apps/web/public/manifest.json, apps/web/src/app/field/page.tsx, apps/web/src/components/SitRepPanel.tsx, apps/web/src/app/page.tsx, apps/web/tests/field-sitrep.test.tsx</files>
  <action>
    Create `/field` route using `.gsd/DESIGN.md` Outdoor Light theme, `48px+` touch targets, status progression buttons, QR token + GPS evidence form, and localStorage offline queue.
    Add `SitRepPanel.tsx` to Command Center with RTL Urdu/Sindhi advisory previews and approval release toggle.
  </action>
  <verify>pnpm --filter web exec tsc --noEmit && pnpm --filter web test</verify>
  <done>Field PWA and SitRep/Comms panels pass typecheck and behavioral tests.</done>
</task>

## Success Criteria
- [ ] Field teams can update mission status, queue offline evidence, and trigger conflict checks.
- [ ] SitReps and multilingual advisories surface data caveats and require approval.

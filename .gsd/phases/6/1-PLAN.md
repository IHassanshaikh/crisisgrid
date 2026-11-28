---
phase: 6
plan: 1
wave: 1
---

# Plan 6.1: HETIC Founder Studio & Dual-Hackathon End-to-End Verification

## Objective
Build the 6-agent HETIC-compliant Founder Studio workflow over CrisisGrid's shared PK/IN dataset, surface the Founder Checkpoint, Model/Token Disclosure, and Time-Saved Report at `/founder`, and run full end-to-end verification.

## Context
- .gsd/SPEC.md
- .gsd/DESIGN.md
- .gsd/ROADMAP.md

## Tasks

<task type="auto">
  <name>Build 6-agent Founder Studio LangGraph workflow and Express API</name>
  <files>services/agents/app/graphs/founder_graph.py, services/agents/app/main.py, services/agents/tests/test_founder_graph.py, apps/api/src/routes/founder.ts, apps/api/src/index.ts, apps/api/tests/api.test.ts</files>
  <action>
    Implement Market Intelligence, Partner Discovery, Partner Qualification, Feasibility, Pilot Planning, and Outreach agents in `founder_graph.py` over `db/crisisgrid.db`, returning source-linked outputs, HETIC model/token disclosure, time-saved metrics, and pending outreach drafts.
    Expose `/founder/run` in FastAPI and `/api/founder/run` + `/api/founder/recommendations/:id/review` in Express.
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests\test_founder_graph.py -v && pnpm test:api</verify>
  <done>Founder Studio workflow generates source-backed pilot plans and gated outreach drafts.</done>
</task>

<task type="auto">
  <name>Build Founder Studio UI (/founder), navigation links, and verify full stack</name>
  <files>apps/web/src/app/founder/page.tsx, apps/web/src/components/CommandHeader.tsx, apps/web/tests/founder-studio.test.tsx, package.json</files>
  <action>
    Create `/founder` route using `.gsd/DESIGN.md` HETIC Analytical theme with district selector (`PK`/`IN`), 6-agent research cards, Founder Human Checkpoint for outreach drafts, Model/Token Disclosure table, Time-Saved Report, and Responsible-AI section.
    Link Command Center (`/`), Field PWA (`/field`), and Founder Studio (`/founder`) in `CommandHeader.tsx`, add root scripts in `package.json`, and verify full test suites + `next build`.
  </action>
  <verify>pnpm test:api && pnpm --filter web test && pnpm --filter web build && services\agents\.venv\Scripts\pytest.exe services\agents\tests -v</verify>
  <done>All Python, Express API, and Next.js Web tests plus production builds pass cleanly.</done>
</task>

## Success Criteria
- [ ] Both Code for Change Command Center and HETIC Founder Studio run end-to-end over the same PK/IN dataset.
- [ ] All automated test suites and builds pass with zero errors.

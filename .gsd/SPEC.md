# CrisisGrid — Product Specification

**Status:** v0.2 (implemented, drill-only)

## 1. Vision
CrisisGrid is a human-supervised, multi-agent disaster-response platform for district control rooms in **Pakistan and India** (PDMA/SDMA/DDMA) and their partners. It connects hazard area, district coverage, resource freshness, approved actions, field evidence and public messaging in one traceable workflow.

**Scope in this build**
- Countries: PK and IN, organised by country → province/state → district.
- Hazards: heatwave, flood, cyclone, earthquake, drought. Each has its own coverage rule and resource needs (`config/hazards.json`).
- Seeded drills: Karachi heatwave, Indus right-bank flooding (Dadu), Western Rajasthan heatwave, cyclone near Puri.
- Every incident is a simulation (`is_simulated = 1` is enforced by the database).

**Dual-hackathon positioning**
1. *Code for Change:* the response workflow below.
2. *AI Agents for Founders (HETIC):* Founder Studio plans a heat-resilience pilot from the same data, with a founder approval checkpoint and full model/token disclosure.

## 2. Response workflow
1. **Assess**: Hazard, GIS-coverage, resource-freshness and impact agents.
2. **Plan**: OR-Tools allocation under distance and mobility rules, mission planning and agency handoffs. Held for approval.
3. **Approve**: A coordinator approves all of the plan, approves part of it or rejects it (with a reason).
4. **Field work**: `accepted → en_route → arrived`, then an on-site check-in (code, device GPS, notes). Failing check-ins are flagged for coordinator review.
5. **Report**: Situation report built from database records. The AI writes only the summary sentence.
6. **Advise**: Hazard-specific templates in English, Urdu and Hindi, plus AI translations into regional languages. Held until a coordinator releases them.

## 3. Governance requirements (all enforced in the API)
- Human approval before dispatch, public release or founder outreach; each item is decided once, by the right role.
- Server-side sessions and roles (coordinator, field responder, founder, auditor).
- Stale (>24 h) or unknown-status resources are never allocated.
- Missions are completed only by passing evidence or by a coordinator's documented review.
- Append-only audit log.
- AI output is validated; on failure the rule-based text is used and labelled.
- AI providers: Gemini free tier or local open-weight Ollama, with token and call disclosure.

## 4. Non-goals
- Replacing official warning systems or real dispatch.
- Live SMS or broadcast; released advisories are recorded, not sent.
- Production identity management, multi-tenant hosting.

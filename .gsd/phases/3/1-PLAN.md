---
phase: 3
plan: 1
wave: 1
---

# Plan 3.1: Python Agent Service Scaffold & Multi-Provider LLM Router

## Objective
Create the `services/agents` Python microservice (FastAPI + LangGraph + Pydantic) with a unified LLM client supporting native Gemini API (`AQ.` / `AIza` keys via `google-genai` / `generativelanguage.googleapis.com`), local Ollama, and deterministic fallback—capturing model name, provider, token counts, and latency on every call for HETIC transparency.

## Context
- .gsd/SPEC.md
- .gsd/ARCHITECTURE.md
- .env.example

## Tasks

<task type="auto">
  <name>Create Python virtualenv, requirements, and FastAPI service skeleton</name>
  <files>services/agents/requirements.txt, services/agents/app/__init__.py, services/agents/app/config.py, services/agents/app/main.py</files>
  <action>
    Create `services/agents/requirements.txt` pinning `fastapi`, `uvicorn[standard]`, `langgraph`, `pydantic>=2.9`, `httpx`, `google-genai`, `python-dotenv`, and `pytest`.
    Create `services/agents/.venv` using Python 3.14 and install `requirements.txt`.
    Create `app/config.py` loading `.env` from repo root (`DB_PATH`, `LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `AGENTS_PORT=8000`) without hardcoding secrets.
    Create `app/main.py` exposing `GET /health` returning service status, active `llm_provider`, configured `model_name`, and whether a key/local endpoint is configured (never exposing the raw API key).
  </action>
  <verify>services\agents\.venv\Scripts\python.exe -c "import fastapi, langgraph, google.genai; print('imports ok')"</verify>
  <done>Python `.venv` has all dependencies installed and `GET /health` imports cleanly without exposing secrets.</done>
</task>

<task type="auto">
  <name>Implement multi-provider LLM client with AQ. Gemini support, Ollama, and fallback telemetry</name>
  <files>services/agents/app/llm_client.py, services/agents/tests/test_llm_client.py</files>
  <action>
    Create `app/llm_client.py` implementing `generate_structured(system_prompt, user_prompt, fallback_payload)` returning a typed `LLMResponse` (`content`, `parsed_json`, `provider`, `model_name`, `tokens_in`, `tokens_out`, `duration_ms`, `mode`: `live` | `deterministic_fallback`, `caveat`).
    - When `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` is present: call native Gemini endpoint using `google-genai` (`Client(api_key=...)`) with JSON response MIME type—supporting `AQ.` authorization keys natively without legacy `AIza` prefix validation checks.
    - When `LLM_PROVIDER=ollama`: call `OLLAMA_BASE_URL/api/generate` with `format: "json"`.
    - On missing config, network failure, or `LLM_PROVIDER=fallback`: return `fallback_payload` cleanly with `mode="deterministic_fallback"` and explicit caveat.
    Write `services/agents/tests/test_llm_client.py` testing fallback behavior, telemetry fields (`tokens_in`, `tokens_out`, `duration_ms`), and provider routing (mocking network transport only for unit test isolation; optional live check skipped gracefully if offline).
  </action>
  <verify>services\agents\.venv\Scripts\pytest.exe services\agents\tests\test_llm_client.py -v</verify>
  <done>All `llm_client` tests pass and telemetry/fallback behavior is verified.</done>
</task>

## Success Criteria
- [ ] `services/agents/.venv` runs FastAPI + LangGraph + `google-genai`.
- [ ] LLM router cleanly supports `AQ.` Gemini keys, Ollama, and deterministic fallback with full telemetry.

from __future__ import annotations

import hmac

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.email_agent import EmailDraftRequest, draft_email
from app.llm_client import LLMUnavailable
from app.graphs.allocation_graph import run_allocation
from app.graphs.analysis_graph import run_analysis
from app.graphs.founder_graph import run_founder_workflow
from app.graphs.verification_graph import compile_sitrep, draft_multilingual_advisory

app = FastAPI(title='CrisisGrid agent service', version='0.2.0')


def require_secret(x_agents_secret: str | None = Header(default=None)) -> None:
    """If AGENTS_SHARED_SECRET is set, only the API (which knows it) may call the agents."""
    secret = get_settings().shared_secret
    if secret and not (x_agents_secret and hmac.compare_digest(secret, x_agents_secret)):
        raise HTTPException(status_code=401, detail='Missing or wrong agent secret')


class IncidentTaskRequest(BaseModel):
    incident_id: str = Field(min_length=1, max_length=64)


class FounderRunRequest(BaseModel):
    country_code: str = Field(default='PK', pattern='^(PK|IN)$')
    target_district: str | None = Field(default=None, max_length=80)


@app.get('/health')
def health():
    cfg = get_settings()
    live = bool(cfg.gemini_api_key) if cfg.llm_provider == 'gemini' else cfg.llm_provider == 'ollama'
    return {
        'status': 'ok',
        'llm_provider': cfg.llm_provider,
        'model_name': cfg.gemini_model if cfg.llm_provider == 'gemini' else cfg.ollama_model,
        'live_configured': live,
    }


def _or_404(result):
    if result is None:
        raise HTTPException(status_code=404, detail='Incident not found')
    return result


@app.post('/analyze', dependencies=[Depends(require_secret)])
def analyze(req: IncidentTaskRequest):
    return _or_404(run_analysis(req.incident_id))


@app.post('/allocate', dependencies=[Depends(require_secret)])
def allocate(req: IncidentTaskRequest):
    return _or_404(run_allocation(req.incident_id))


@app.post('/sitrep', dependencies=[Depends(require_secret)])
def sitrep(req: IncidentTaskRequest):
    return _or_404(compile_sitrep(req.incident_id))


@app.post('/draft-advisory', dependencies=[Depends(require_secret)])
def draft_advisory(req: IncidentTaskRequest):
    return _or_404(draft_multilingual_advisory(req.incident_id))


@app.post('/founder/run', dependencies=[Depends(require_secret)])
def founder_run(req: FounderRunRequest):
    return run_founder_workflow(country_code=req.country_code, target_district=req.target_district)


@app.post('/email/draft', dependencies=[Depends(require_secret)])
def email_draft(req: EmailDraftRequest):
    try:
        return draft_email(req)
    except LLMUnavailable as exc:
        # 503 = not configured, 502 = the model failed. The API passes the message to the user.
        raise HTTPException(status_code=503 if exc.not_configured else 502, detail=str(exc)) from exc

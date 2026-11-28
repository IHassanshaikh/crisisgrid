"""Thin LLM client with telemetry, one retry, output validation and a deterministic fallback.

Every caller supplies a ``fallback_payload`` (rule-based output) and may supply a
``validator``. If the model is unavailable, times out, returns non-JSON, or the
validator rejects its output, the fallback is used and the reason is recorded.
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any, Callable

import httpx

from app.config import Settings, get_settings

Validator = Callable[[dict[str, Any]], dict[str, Any]]


@dataclass
class LLMResponse:
    parsed_json: dict[str, Any]
    raw_text: str
    provider: str
    model_name: str
    tokens_in: int
    tokens_out: int
    duration_ms: int
    mode: str  # "live" | "deterministic_fallback"
    caveat: str | None = None


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith('```'):
        cleaned = cleaned.strip('`')
        if cleaned.startswith('json'):
            cleaned = cleaned[4:]
        cleaned = cleaned.strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError('Model output must be a JSON object')
    return parsed


def _is_retryable(exc: Exception) -> bool:
    text = f'{type(exc).__name__} {exc}'.lower()
    return any(s in text for s in ('429', '503', '500', 'resource_exhausted', 'unavailable', 'timeout', 'deadline'))


def _call_gemini(system_prompt, user_prompt, settings: Settings, client_factory=None, temperature: float = 0.2):
    if client_factory is None:
        from google import genai

        def client_factory(key: str):
            return genai.Client(
                api_key=key,
                http_options={'api_version': 'v1beta', 'timeout': int(settings.llm_timeout_s * 1000)},
            )

    client = client_factory(settings.gemini_api_key)
    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=user_prompt,
        config={
            'system_instruction': system_prompt,
            'response_mime_type': 'application/json',
            'temperature': temperature,
        },
    )
    raw = response.text or '{}'
    parsed = _extract_json(raw)
    usage = getattr(response, 'usage_metadata', None)
    tokens_in = int(getattr(usage, 'prompt_token_count', 0) or 0)
    tokens_out = int(getattr(usage, 'candidates_token_count', 0) or 0)
    return parsed, raw, tokens_in, tokens_out


def _call_ollama(system_prompt, user_prompt, settings: Settings, temperature: float = 0.2):
    resp = httpx.post(
        f'{settings.ollama_base_url}/api/generate',
        json={
            'model': settings.ollama_model,
            'system': system_prompt,
            'prompt': user_prompt,
            'format': 'json',
            'stream': False,
            'options': {'temperature': temperature},
        },
        timeout=settings.llm_timeout_s,
    )
    resp.raise_for_status()
    data = resp.json()
    raw = data.get('response', '{}')
    parsed = _extract_json(raw)
    return parsed, raw, int(data.get('prompt_eval_count') or 0), int(data.get('eval_count') or 0)


def _fallback(payload, provider, t0, caveat) -> LLMResponse:
    return LLMResponse(
        parsed_json=payload,
        raw_text=json.dumps(payload, ensure_ascii=False),
        provider=provider,
        model_name='deterministic-template',
        tokens_in=0,
        tokens_out=0,
        duration_ms=max(1, int((time.perf_counter() - t0) * 1000)),
        mode='deterministic_fallback',
        caveat=caveat,
    )


def generate_structured(
    system_prompt: str,
    user_prompt: str,
    fallback_payload: dict[str, Any],
    settings: Settings | None = None,
    gemini_client_factory: Callable[[str], Any] | None = None,
    validator: Validator | None = None,
) -> LLMResponse:
    cfg = settings or get_settings()
    t0 = time.perf_counter()

    if cfg.llm_provider == 'gemini' and cfg.gemini_api_key:
        provider, model = 'gemini', cfg.gemini_model

        def call():
            return _call_gemini(system_prompt, user_prompt, cfg, gemini_client_factory)
    elif cfg.llm_provider == 'ollama':
        provider, model = 'ollama', cfg.ollama_model

        def call():
            return _call_ollama(system_prompt, user_prompt, cfg)
    else:
        reason = 'No AI model configured'
        if cfg.llm_provider == 'gemini':
            reason = 'GEMINI_API_KEY is empty'
        return _fallback(fallback_payload, 'fallback', t0, f'{reason}; used rule-based text.')

    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            parsed, raw, t_in, t_out = call()
            break
        except Exception as exc:  # network, quota, bad JSON
            last_exc = exc
            if attempt == 0 and _is_retryable(exc):
                time.sleep(1.5)
                continue
            return _fallback(
                fallback_payload, f'{provider}_fallback', t0,
                f'{provider} unavailable ({type(exc).__name__}); used rule-based text.',
            )
    else:  # pragma: no cover - loop always breaks or returns
        return _fallback(fallback_payload, f'{provider}_fallback', t0, f'{provider} failed ({last_exc}).')

    if validator is not None:
        try:
            parsed = validator(parsed)
        except Exception as exc:
            return _fallback(
                fallback_payload, f'{provider}_rejected', t0,
                f'{provider} output failed validation ({str(exc)[:120]}); used rule-based text.',
            )

    return LLMResponse(
        parsed_json=parsed,
        raw_text=raw,
        provider=provider,
        model_name=model,
        tokens_in=t_in,
        tokens_out=t_out,
        duration_ms=max(1, int((time.perf_counter() - t0) * 1000)),
        mode='live',
    )


class LLMUnavailable(Exception):
    """Raised by generate_live when no model is configured or the model fails. Never falls back."""

    def __init__(self, message: str, not_configured: bool = False):
        super().__init__(message)
        self.not_configured = not_configured


def generate_live(
    system_prompt: str,
    user_prompt: str,
    settings: Settings | None = None,
    validator: Validator | None = None,
    temperature: float = 0.7,
    gemini_client_factory: Callable[[str], Any] | None = None,
) -> LLMResponse:
    """Call the configured model and return its validated JSON, or raise LLMUnavailable.

    Used where a rule-based substitute would be misleading (e.g. the email agent):
    the caller must show the error instead of pretending the AI answered.
    """
    cfg = settings or get_settings()
    t0 = time.perf_counter()
    if cfg.llm_provider == 'gemini' and cfg.gemini_api_key:
        provider, model = 'gemini', cfg.gemini_model

        def call():
            return _call_gemini(system_prompt, user_prompt, cfg, gemini_client_factory, temperature)
    elif cfg.llm_provider == 'ollama':
        provider, model = 'ollama', cfg.ollama_model

        def call():
            return _call_ollama(system_prompt, user_prompt, cfg, temperature)
    elif cfg.llm_provider == 'gemini':
        raise LLMUnavailable(
            'The AI model is not configured. Add GEMINI_API_KEY to .env (or set LLM_PROVIDER=ollama) '
            'and restart the agent service.',
            not_configured=True,
        )
    else:
        raise LLMUnavailable(
            f'The AI model is not configured (LLM_PROVIDER={cfg.llm_provider or "none"}). '
            'Set LLM_PROVIDER=gemini with GEMINI_API_KEY, or LLM_PROVIDER=ollama, in .env.',
            not_configured=True,
        )

    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            parsed, raw, t_in, t_out = call()
            break
        except Exception as exc:  # network, quota, bad JSON
            last_exc = exc
            if attempt == 0 and _is_retryable(exc):
                time.sleep(1.5)
                continue
            raise LLMUnavailable(f'{provider} did not answer ({type(exc).__name__}). Try again in a moment.') from exc
    else:  # pragma: no cover
        raise LLMUnavailable(f'{provider} failed ({last_exc}).')

    if validator is not None:
        try:
            parsed = validator(parsed)
        except Exception as exc:
            raise LLMUnavailable(f'The AI reply was not usable ({str(exc)[:120]}). Try again.') from exc

    return LLMResponse(
        parsed_json=parsed, raw_text=raw, provider=provider, model_name=model,
        tokens_in=t_in, tokens_out=t_out,
        duration_ms=max(1, int((time.perf_counter() - t0) * 1000)), mode='live',
    )


# ---- Reusable validators --------------------------------------------------

def require_str(data: dict[str, Any], key: str, min_len: int = 1, max_len: int = 2000) -> str:
    value = data.get(key)
    if not isinstance(value, str):
        raise ValueError(f'{key} must be a string')
    value = value.strip()
    if not (min_len <= len(value) <= max_len):
        raise ValueError(f'{key} length {len(value)} outside {min_len}..{max_len}')
    return value


def require_str_list(data: dict[str, Any], key: str, max_items: int, max_len: int = 300) -> list[str]:
    value = data.get(key)
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise ValueError(f'{key} must be a list of strings')
    cleaned = [v.strip() for v in value if v.strip()]
    if len(cleaned) > max_items or any(len(v) > max_len for v in cleaned):
        raise ValueError(f'{key} too long')
    return cleaned

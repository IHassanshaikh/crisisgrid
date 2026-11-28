from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / '.env')


#: Marker db_path meaning "read from Turso over HTTP" (see tools/turso.py).
TURSO_DB_PATH = 'turso://'


def using_turso() -> bool:
    """Same rule as the API: Turso on Vercel, or locally when DB_PROVIDER=turso."""
    return bool(os.getenv('TURSO_DATABASE_URL')) and (os.getenv('VERCEL') == '1' or os.getenv('DB_PROVIDER') == 'turso')


def resolve_db_path(raw: str | None) -> str:
    """Relative DB paths are resolved from the repository root, never the cwd."""
    path = Path(raw) if raw else ROOT_DIR / 'db' / 'crisisgrid.db'
    if not path.is_absolute():
        path = ROOT_DIR / path
    return str(path.resolve())


@dataclass(frozen=True)
class Settings:
    db_path: str
    llm_provider: str = 'gemini'
    gemini_api_key: str = ''
    gemini_model: str = 'gemini-2.5-flash'
    ollama_base_url: str = 'http://localhost:11434'
    ollama_model: str = 'qwen2.5:7b'
    agents_port: int = 8000
    shared_secret: str = ''
    llm_timeout_s: float = 25.0


def get_settings() -> Settings:
    return Settings(
        db_path=TURSO_DB_PATH if using_turso() else resolve_db_path(os.getenv('DB_PATH')),
        llm_provider=os.getenv('LLM_PROVIDER', 'gemini').strip().lower(),
        gemini_api_key=os.getenv('GEMINI_API_KEY', '').strip(),
        gemini_model=os.getenv('GEMINI_MODEL', 'gemini-2.5-flash').strip(),
        ollama_base_url=os.getenv('OLLAMA_BASE_URL', 'http://localhost:11434').rstrip('/'),
        ollama_model=os.getenv('OLLAMA_MODEL', 'qwen2.5:7b').strip(),
        agents_port=int(os.getenv('AGENTS_PORT', '8000')),
        shared_secret=os.getenv('AGENTS_SHARED_SECRET', '').strip(),
        llm_timeout_s=float(os.getenv('LLM_TIMEOUT_S', '25')),
    )

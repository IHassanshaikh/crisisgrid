from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from app.config import Settings

ROOT_DIR = Path(__file__).resolve().parents[3]


def make_db(tmp_path: Path) -> str:
    db_file = tmp_path / 'agents_test.db'
    conn = sqlite3.connect(db_file)
    conn.executescript((ROOT_DIR / 'db' / 'migrations' / '001_init.sql').read_text('utf8'))
    conn.executescript((ROOT_DIR / 'db' / 'seeds' / '001_pk_in_seed.sql').read_text('utf8'))
    conn.commit()
    conn.close()
    return str(db_file)


@pytest.fixture()
def db_path(tmp_path: Path) -> str:
    return make_db(tmp_path)


@pytest.fixture()
def offline_settings(db_path: str) -> Settings:
    """No AI model: every step uses its rule-based fallback."""
    return Settings(db_path=db_path, llm_provider='none')


class FakeGemini:
    """Stands in for google.genai.Client; returns a fixed JSON reply."""

    def __init__(self, reply: str):
        self.reply = reply
        self.models = self

    def generate_content(self, model, contents, config):  # noqa: ARG002
        class Usage:
            prompt_token_count = 100
            candidates_token_count = 40

        class Resp:
            text = self.reply
            usage_metadata = Usage()

        return Resp()

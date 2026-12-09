"""Shared fixtures. No test touches MongoDB, the LLM API or the network.

server.py reads MONGO_URL/DB_NAME at import time; Motor connects lazily, so a
placeholder URL is enough. Each test swaps `server.db` for an in-memory
mongomock-motor database.
"""
import os

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1")
os.environ.setdefault("DB_NAME", "helix_test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

import server  # noqa: E402


@pytest.fixture
def fake_db(monkeypatch):
    db = AsyncMongoMockClient()["helix_test"]
    monkeypatch.setattr(server, "db", db)
    return db


@pytest.fixture
def llm_calls(monkeypatch):
    """Replace the LLM with a stub. Set `llm_calls.reply` to control the answer."""

    class Recorder(list):
        reply = "stub analysis"

    calls = Recorder()

    async def fake_llm_complete(system_prompt, user_text):
        calls.append({"system": system_prompt, "user": user_text})
        return calls.reply

    monkeypatch.setattr(server, "llm_complete", fake_llm_complete)
    return calls


@pytest.fixture
def client(fake_db, llm_calls):
    # The context manager runs the startup hook, which seeds the demo trial and graph.
    with TestClient(server.app) as test_client:
        yield test_client

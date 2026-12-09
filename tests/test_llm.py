"""The Anthropic client is replaced by a stub; no request leaves the process."""
import asyncio
from types import SimpleNamespace

import pytest

import server


class StubMessages:
    def __init__(self, response):
        self.response = response
        self.kwargs = None

    async def create(self, **kwargs):
        self.kwargs = kwargs
        return self.response


def stub_client(monkeypatch, response):
    messages = StubMessages(response)
    monkeypatch.setattr(server, "get_llm_client", lambda: SimpleNamespace(beta=SimpleNamespace(messages=messages)))
    return messages


def test_llm_complete_sends_system_prompt_and_joins_text_blocks(monkeypatch):
    response = SimpleNamespace(
        stop_reason="end_turn",
        content=[
            SimpleNamespace(type="thinking", thinking=""),
            SimpleNamespace(type="text", text="Hello "),
            SimpleNamespace(type="text", text="world"),
        ],
    )
    messages = stub_client(monkeypatch, response)

    text = asyncio.run(server.llm_complete("system prompt", "user text"))

    assert text == "Hello world"
    assert messages.kwargs["model"] == server.ANTHROPIC_MODEL
    assert messages.kwargs["system"] == "system prompt"
    assert messages.kwargs["messages"] == [{"role": "user", "content": "user text"}]
    assert messages.kwargs["max_tokens"] == server.LLM_MAX_TOKENS
    # fallbacks="default" is only accepted together with this beta header.
    assert messages.kwargs["betas"] == ["server-side-fallback-2026-07-01"]
    assert messages.kwargs["fallbacks"] == "default"


def test_llm_complete_raises_on_refusal(monkeypatch):
    stub_client(monkeypatch, SimpleNamespace(stop_reason="refusal", content=[]))
    with pytest.raises(server.LLMRefusalError):
        asyncio.run(server.llm_complete("s", "u"))


@pytest.mark.parametrize(
    "reply",
    [
        '{"nodes": [], "edges": []}',
        '```json\n{"nodes": [], "edges": []}\n```',
        '```\n{"nodes": [], "edges": []}\n```',
        '  {"nodes": [], "edges": []}  \n',
    ],
)
def test_parse_llm_json_accepts_plain_and_fenced_json(reply):
    assert server.parse_llm_json(reply) == {"nodes": [], "edges": []}

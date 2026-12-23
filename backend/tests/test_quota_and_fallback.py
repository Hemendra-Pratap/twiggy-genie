"""Tests for Gemini 429 diagnostics, quota optimization, fallback, and observability."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from google.genai import errors as genai_errors
import pytest

from app.agent.fallback_providers import FallbackLLMProvider, OpenAICompatibleProvider
from app.agent.gemini_provider import GeminiProvider, parse_gemini_quota_error
from app.agent.llm_provider import (
    LLMProviderError,
    LLMQuotaExhaustedError,
    LLMResponse,
)
from app.agent.mcp_bridge import MCPClientBridge
from app.agent.orchestrator import (
    AgentOrchestrator,
    _compact_tool_result_for_llm,
    is_simple_greeting_or_ack,
)
from app.models.conversation import Conversation
from app.models.user import User, UserProfile


def test_parse_gemini_quota_error_extracts_rpd_and_retry_info() -> None:
    payload = {
        "error": {
            "code": 429,
            "message": "Quota exceeded for quota metric 'Generate requests per day'.",
            "status": "RESOURCE_EXHAUSTED",
            "details": [
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [
                        {
                            "quotaMetric": "generativelanguage.googleapis.com/generate_content_free_tier_requests",
                            "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
                        }
                    ],
                },
                {
                    "@type": "type.googleapis.com/google.rpc.RetryInfo",
                    "retryDelay": "42s",
                },
            ],
        }
    }
    exc = genai_errors.APIError(429, payload)
    diag = parse_gemini_quota_error(exc)
    assert diag.quota_category == "RPD"
    assert diag.is_daily is True
    assert diag.quota_id == "GenerateRequestsPerDayPerProjectPerModel-FreeTier"
    assert diag.retry_after_seconds == 42.0


def test_gemini_temporary_429_respects_retry_delay_and_recovers() -> None:
    rpm_payload = {
        "error": {
            "code": 429,
            "message": "Rate limit exceeded per minute.",
            "status": "RESOURCE_EXHAUSTED",
            "details": [
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [{"quotaId": "GenerateRequestsPerMinutePerProject"}],
                },
                {
                    "@type": "type.googleapis.com/google.rpc.RetryInfo",
                    "retryDelay": "0.05s",
                },
            ],
        }
    }
    provider = GeminiProvider(api_key="test-key", model="gemini-3.5-flash-lite", timeout_seconds=10)
    calls = {"n": 0}
    ok_resp = SimpleNamespace(
        text="Here are restaurants.",
        function_calls=None,
        usage_metadata=SimpleNamespace(prompt_token_count=10, candidates_token_count=5, total_token_count=15),
    )

    def _fake_generate(**_kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            raise genai_errors.APIError(429, rpm_payload)
        return ok_resp

    with patch.object(provider.client.models, "generate_content", side_effect=_fake_generate):
        with patch("app.agent.gemini_provider.time.sleep") as mock_sleep:
            res = provider.generate(system_prompt="sys", messages=[{"role": "user", "content": "hi"}], tools=[])

    assert calls["n"] == 2
    assert res.text == "Here are restaurants."
    assert res.rate_limit_429_count == 1
    assert res.quota_category == "RPM"
    assert mock_sleep.call_count == 1
    assert mock_sleep.call_args[0][0] >= 0.05


def test_gemini_daily_quota_429_does_not_retry() -> None:
    rpd_payload = {
        "error": {
            "code": 429,
            "message": "Daily quota exceeded.",
            "status": "RESOURCE_EXHAUSTED",
            "details": [
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}],
                }
            ],
        }
    }
    provider = GeminiProvider(api_key="test-key", model="gemini-3.5-flash-lite", timeout_seconds=10)
    calls = {"n": 0}

    def _always_daily_429(**_kwargs):
        calls["n"] += 1
        raise genai_errors.APIError(429, rpd_payload)

    with patch.object(provider.client.models, "generate_content", side_effect=_always_daily_429):
        with pytest.raises(LLMQuotaExhaustedError) as exc_info:
            provider.generate(system_prompt="sys", messages=[{"role": "user", "content": "hi"}], tools=[])

    assert calls["n"] == 1
    assert exc_info.value.is_daily is True
    assert exc_info.value.quota_category == "RPD"


def test_fallback_provider_activates_on_quota_exhaustion() -> None:
    class _ExhaustedPrimary:
        def generate(self, **_kwargs):
            raise LLMQuotaExhaustedError("Daily quota exhausted", quota_category="RPD", is_daily=True)

    groq = OpenAICompatibleProvider(
        name="groq",
        endpoint="https://api.groq.com/openai/v1/chat/completions",
        api_key="fake-groq-key",
        model="llama-3.3-70b-versatile",
    )
    fake_http_resp = SimpleNamespace(
        status_code=200,
        json=lambda: {
            "choices": [{"message": {"content": "Fallback response", "tool_calls": []}}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 4, "total_tokens": 16},
        },
    )
    wrapper = FallbackLLMProvider(primary=_ExhaustedPrimary(), fallbacks=[groq])
    with patch("app.agent.fallback_providers.httpx.Client.post", return_value=fake_http_resp):
        res = wrapper.generate(system_prompt="sys", messages=[{"role": "user", "content": "hi"}], tools=[])

    assert res.provider == "groq"
    assert res.model == "llama-3.3-70b-versatile"
    assert res.text == "Fallback response"
    assert res.rate_limit_429_count == 1
    assert res.quota_category == "RPD"


def test_greeting_fastpath_and_compact_payloads() -> None:
    import uuid
    from app.database.session import SessionLocal

    assert is_simple_greeting_or_ack("Hi!") is True
    assert is_simple_greeting_or_ack("Namaste") is True
    assert is_simple_greeting_or_ack("Find vegetarian restaurants") is False

    compact = _compact_tool_result_for_llm(
        "search_restaurants",
        {
            "total": 1,
            "page": 1,
            "items": [
                {
                    "id": "R001",
                    "name": "Chaat Hub 1",
                    "description": "Very long untrusted description " * 20,
                    "lat": 12.97,
                    "lng": 77.59,
                    "cuisine": "South Indian",
                    "city": "Bengaluru",
                    "rating": 4.7,
                    "price_band": 2,
                    "is_open": True,
                    "eta": {"total_eta_minutes": 29},
                }
            ],
        },
    )
    assert "description" not in compact["items"][0]
    assert "lat" not in compact["items"][0]
    assert compact["items"][0]["eta_mins"] == 29

    db = SessionLocal()
    try:
        user = User(email=f"fastpath_{uuid.uuid4().hex[:8]}@example.com", password_hash="x", is_active=True)
        user.profile = UserProfile(city="Bengaluru", dietary_preference="veg", allergens=[], default_budget=500)
        db.add(user)
        db.commit()

        conv = Conversation(user_id=user.id, title="Fastpath")
        db.add(conv)
        db.commit()

        class _NeverCalledLLM:
            def generate(self, **_kwargs):
                raise AssertionError("LLM should not be called for pure greeting")

        class _NeverCalledMCP(MCPClientBridge):
            def list_tools(self, token: str):
                raise AssertionError("MCP should not be called for pure greeting")

        orch = AgentOrchestrator(db=db, llm=_NeverCalledLLM(), mcp_bridge=_NeverCalledMCP())
        events = list(orch.stream_turn(user=user, user_token="tok", conversation=conv, user_message="Hi!"))
        complete = next(e for e in events if e["event"] == "message_complete")
        assert complete["data"]["usage"]["llm_requests"] == 0
        assert complete["data"]["usage"]["provider"] == "local_fastpath"
    finally:
        db.close()


def test_tool_round_exhaustion_runs_final_synthesis_instead_of_generic_message() -> None:
    import uuid
    from app.agent.llm_provider import ToolCallRequest
    from app.database.session import SessionLocal

    db = SessionLocal()
    try:
        user = User(email=f"synth_{uuid.uuid4().hex[:8]}@example.com", password_hash="x", is_active=True)
        user.profile = UserProfile(city="Bengaluru", dietary_preference="jain", allergens=[], default_budget=500)
        db.add(user)
        db.commit()

        conv = Conversation(user_id=user.id, title="Synthesis")
        db.add(conv)
        db.commit()

        class _MaxRoundsLLM:
            def __init__(self):
                self.calls = 0

            def generate(self, *, tools, **_kwargs):
                self.calls += 1
                if tools:
                    return LLMResponse(
                        tool_calls=[ToolCallRequest(name="search_restaurants", arguments={"city": "Bengaluru"})],
                        provider="gemini",
                        model="gemini-3.5-flash-lite",
                    )
                return LLMResponse(
                    text="Try Chaat Hub 1 (South Indian, ★4.7) with Jain-friendly Idli Sambar (₹343).",
                    provider="gemini",
                    model="gemini-3.5-flash-lite",
                )

        class _FakeMCP(MCPClientBridge):
            def list_tools(self, token: str):
                return [{"name": "search_restaurants", "description": "search", "parameters": {"type": "object", "properties": {}}}]

            def call_tool(self, token: str, name: str, arguments: dict):
                return {"items": [{"id": "R001", "name": "Chaat Hub 1", "cuisine": "South Indian", "rating": 4.7}], "total": 1}

        orch = AgentOrchestrator(db=db, llm=_MaxRoundsLLM(), mcp_bridge=_FakeMCP())
        events = list(orch.stream_turn(user=user, user_token="tok", conversation=conv, user_message="Find Jain-friendly dinner under ₹500."))
        complete = next(e for e in events if e["event"] == "message_complete")
        assert "Chaat Hub 1" in complete["data"]["text"]
        assert "I completed the requested actions" not in complete["data"]["text"]
    finally:
        db.close()

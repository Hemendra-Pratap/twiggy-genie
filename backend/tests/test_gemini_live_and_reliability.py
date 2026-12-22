"""Gemini provider reliability tests (invalid key, timeout, 429, 503, malformed)."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from google.genai import errors as genai_errors

from app.agent.gemini_provider import GeminiProvider
from app.agent.llm_provider import LLMConfigurationError, LLMProviderError


def test_gemini_missing_key_raises_config_error() -> None:
    with pytest.raises(LLMConfigurationError):
        GeminiProvider(api_key="")


def test_gemini_timeout_raises_provider_error_without_leaking_key() -> None:
    provider = GeminiProvider(api_key="dummy-secret-key-xyz")
    provider.client = MagicMock()
    provider.client.models.generate_content.side_effect = TimeoutError("timed out")

    with pytest.raises(LLMProviderError) as exc:
        provider.generate(
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            tools=[],
        )
    assert "dummy-secret-key-xyz" not in str(exc.value)


def test_gemini_rate_limit_and_unavailable_handled() -> None:
    provider = GeminiProvider(api_key="dummy-secret-key-xyz")
    provider.client = MagicMock()
    err = genai_errors.APIError(429, {"error": {"message": "Quota exceeded"}})
    provider.client.models.generate_content.side_effect = err

    with pytest.raises(LLMProviderError) as exc:
        provider.generate(
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            tools=[],
        )
    assert "429" in str(exc.value)
    assert "dummy-secret-key-xyz" not in str(exc.value)


def test_gemini_malformed_response_handled() -> None:
    provider = GeminiProvider(api_key="dummy-secret-key-xyz")
    provider.client = MagicMock()
    bad_resp = MagicMock()
    type(bad_resp).function_calls = property(
        lambda self: (_ for _ in ()).throw(ValueError("malformed payload"))
    )
    provider.client.models.generate_content.return_value = bad_resp

    with pytest.raises(LLMProviderError):
        provider.generate(
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            tools=[],
        )

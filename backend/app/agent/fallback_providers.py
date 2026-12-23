"""Optional Groq & OpenRouter OpenAI-compatible fallback adapters."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from app.agent.gemini_provider import GeminiProvider
from app.agent.llm_provider import (
    LLMConfigurationError,
    LLMProvider,
    LLMProviderError,
    LLMQuotaExhaustedError,
    LLMResponse,
    ToolCallRequest,
)
from app.core.config import get_settings

logger = logging.getLogger("twiggy.agent")

GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


class OpenAICompatibleProvider:
    """Shared OpenAI-compatible tool-calling adapter for Groq and OpenRouter."""

    def __init__(
        self,
        *,
        name: str,
        endpoint: str,
        api_key: str,
        model: str,
        timeout_seconds: int = 30,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        if not api_key:
            raise LLMConfigurationError(f"{name} API key is not configured.")
        self.name = name
        self.endpoint = endpoint
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.extra_headers = extra_headers or {}

    def _to_openai_tools(self, tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t.get("description", ""),
                    "parameters": t.get("parameters", {"type": "object", "properties": {}}),
                },
            }
            for t in tools
        ]

    def _to_openai_messages(
        self, system_prompt: str, messages: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        for msg in messages:
            role = "user" if msg["role"] in {"user", "tool"} else "assistant"
            out.append({"role": role, "content": str(msg["content"])})
        return out

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": self._to_openai_messages(system_prompt, messages),
            "temperature": 0.2,
        }
        if tools:
            payload["tools"] = self._to_openai_tools(tools)
            payload["tool_choice"] = "auto"

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            **self.extra_headers,
        }
        try:
            with httpx.Client(timeout=float(self.timeout_seconds)) as client:
                resp = client.post(self.endpoint, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise LLMProviderError(f"{self.name} transport error: {type(exc).__name__}") from exc

        if resp.status_code == 429:
            raise LLMQuotaExhaustedError(
                f"{self.name} rate limit exceeded (429).",
                quota_category="RATE_LIMIT",
            )
        if resp.status_code >= 400:
            raise LLMProviderError(f"{self.name} API error ({resp.status_code})")

        data = resp.json()
        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message") or {}

        tool_calls: list[ToolCallRequest] = []
        for tc in message.get("tool_calls") or []:
            fn = tc.get("function") or {}
            raw_args = fn.get("arguments") or "{}"
            try:
                parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
            except json.JSONDecodeError:
                parsed_args = {}
            if fn.get("name"):
                tool_calls.append(ToolCallRequest(name=fn["name"], arguments=parsed_args))

        raw_usage = data.get("usage") or {}
        usage = None
        if raw_usage:
            usage = {
                "prompt_tokens": int(raw_usage.get("prompt_tokens", 0) or 0),
                "completion_tokens": int(raw_usage.get("completion_tokens", 0) or 0),
                "total_tokens": int(raw_usage.get("total_tokens", 0) or 0),
            }

        return LLMResponse(
            text=message.get("content") if not tool_calls else None,
            tool_calls=tool_calls,
            usage=usage,
            provider=self.name,
            model=self.model,
        )


class FallbackLLMProvider:
    """Primary-first provider wrapper that falls back only on eligible errors."""

    def __init__(
        self,
        *,
        primary: LLMProvider,
        fallbacks: list[LLMProvider],
    ) -> None:
        self.primary = primary
        self.fallbacks = fallbacks

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        primary_429_count = 0
        primary_quota_cat: str | None = None
        try:
            return self.primary.generate(
                system_prompt=system_prompt,
                messages=messages,
                tools=tools,
            )
        except LLMConfigurationError:
            raise
        except LLMQuotaExhaustedError as exc:
            primary_429_count = exc.rate_limit_429_count
            primary_quota_cat = exc.quota_category
            primary_exc: LLMProviderError = exc
        except LLMProviderError as exc:
            primary_exc = exc

        if not self.fallbacks:
            raise primary_exc

        for fb in self.fallbacks:
            fb_name = getattr(fb, "name", type(fb).__name__)
            logger.warning(
                "agent stage=provider_fallback fallback_provider=%s reason=%s",
                fb_name,
                type(primary_exc).__name__,
            )
            try:
                resp = fb.generate(
                    system_prompt=system_prompt,
                    messages=messages,
                    tools=tools,
                )
                resp.rate_limit_429_count += primary_429_count
                if primary_quota_cat and not resp.quota_category:
                    resp.quota_category = primary_quota_cat
                return resp
            except LLMProviderError as fb_exc:
                logger.warning(
                    "agent stage=fallback_failed provider=%s error_type=%s",
                    fb_name,
                    type(fb_exc).__name__,
                )
                continue

        raise primary_exc


def build_llm_provider() -> LLMProvider:
    """Build Gemini primary provider wrapped with configured optional fallbacks."""
    settings = get_settings()
    primary = GeminiProvider()
    if not settings.llm_fallback_enabled:
        return primary

    fallbacks: list[LLMProvider] = []
    if settings.groq_api_key:
        fallbacks.append(
            OpenAICompatibleProvider(
                name="groq",
                endpoint=GROQ_ENDPOINT,
                api_key=settings.groq_api_key,
                model=settings.groq_model,
                timeout_seconds=settings.llm_timeout_seconds,
            )
        )
    if settings.openrouter_api_key:
        fallbacks.append(
            OpenAICompatibleProvider(
                name="openrouter",
                endpoint=OPENROUTER_ENDPOINT,
                api_key=settings.openrouter_api_key,
                model=settings.openrouter_model,
                timeout_seconds=settings.llm_timeout_seconds,
                extra_headers={"X-Title": "Twiggy Genie"},
            )
        )

    if not fallbacks:
        return primary
    return FallbackLLMProvider(primary=primary, fallbacks=fallbacks)

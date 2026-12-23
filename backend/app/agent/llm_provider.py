"""Vendor-agnostic LLM provider abstraction."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


class LLMConfigurationError(RuntimeError):
    """Raised when LLM credentials or configuration are missing/invalid."""


class LLMProviderError(RuntimeError):
    """Raised when the LLM provider fails or times out."""


class LLMQuotaExhaustedError(LLMProviderError):
    """Raised when an LLM provider returns HTTP 429 quota/rate exhaustion."""

    def __init__(
        self,
        message: str,
        *,
        quota_category: str = "UNKNOWN",
        quota_metric: str | None = None,
        quota_id: str | None = None,
        retry_after_seconds: float | None = None,
        is_daily: bool = False,
        rate_limit_429_count: int = 1,
    ) -> None:
        super().__init__(message)
        self.quota_category = quota_category
        self.quota_metric = quota_metric
        self.quota_id = quota_id
        self.retry_after_seconds = retry_after_seconds
        self.is_daily = is_daily
        self.rate_limit_429_count = rate_limit_429_count


@dataclass
class ToolCallRequest:
    name: str
    arguments: dict[str, Any] = field(default_factory=dict)


@dataclass
class LLMResponse:
    text: str | None = None
    tool_calls: list[ToolCallRequest] = field(default_factory=list)
    usage: dict[str, int] | None = None
    provider: str = ""
    model: str = ""
    rate_limit_429_count: int = 0
    quota_category: str | None = None


class LLMProvider(Protocol):
    """Abstract interface for tool-calling LLM providers."""

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        """Generate a response or tool-call requests."""
        ...

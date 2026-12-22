"""Vendor-agnostic LLM provider abstraction."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


class LLMConfigurationError(RuntimeError):
    """Raised when LLM credentials or configuration are missing/invalid."""


class LLMProviderError(RuntimeError):
    """Raised when the LLM provider fails or times out."""


@dataclass
class ToolCallRequest:
    name: str
    arguments: dict[str, Any] = field(default_factory=dict)


@dataclass
class LLMResponse:
    text: str | None = None
    tool_calls: list[ToolCallRequest] = field(default_factory=list)
    usage: dict[str, int] | None = None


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


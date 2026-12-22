"""Google Gemini adapter using the official google-genai SDK."""

from __future__ import annotations

import random
import time
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.agent.llm_provider import (
    LLMConfigurationError,
    LLMProviderError,
    LLMResponse,
    ToolCallRequest,
)
from app.core.config import get_settings


class GeminiProvider:
    """Google Gemini tool-calling provider."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        timeout_seconds: int | None = None,
    ) -> None:
        settings = get_settings()
        self.api_key = api_key if api_key is not None else settings.gemini_api_key
        self.model = model or settings.gemini_model
        self.timeout_seconds = timeout_seconds or settings.llm_timeout_seconds

        if not self.api_key:
            raise LLMConfigurationError(
                "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in backend/.env."
            )
        self.client = genai.Client(
            api_key=self.api_key,
            http_options={"timeout": self.timeout_seconds * 1000},
        )

    def _to_gemini_tools(self, tools: list[dict[str, Any]]) -> list[types.Tool]:
        declarations = [
            types.FunctionDeclaration(
                name=t["name"],
                description=t.get("description", ""),
                parameters_json_schema=t.get("parameters", {"type": "object", "properties": {}}),
            )
            for t in tools
        ]
        return [types.Tool(function_declarations=declarations)]

    def _to_gemini_contents(self, messages: list[dict[str, Any]]) -> list[types.Content]:
        contents: list[types.Content] = []
        for msg in messages:
            role = "user" if msg["role"] in {"user", "tool"} else "model"
            contents.append(
                types.Content(
                    role=role,
                    parts=[types.Part.from_text(text=str(msg["content"]))],
                )
            )
        return contents

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            tools=self._to_gemini_tools(tools) if tools else None,
            temperature=0.2,
        )
        contents = self._to_gemini_contents(messages)

        deadline = time.monotonic() + self.timeout_seconds
        last_exc: Exception | None = None
        for attempt in range(3):
            if time.monotonic() >= deadline:
                break
            try:
                resp = self.client.models.generate_content(
                    model=self.model,
                    contents=contents,
                    config=config,
                )
                tool_calls: list[ToolCallRequest] = []
                if resp.function_calls:
                    for fc in resp.function_calls:
                        tool_calls.append(
                            ToolCallRequest(
                                name=fc.name,
                                arguments=dict(fc.args) if fc.args else {},
                            )
                        )
                usage = None
                if getattr(resp, "usage_metadata", None) is not None:
                    um = resp.usage_metadata
                    usage = {
                        "prompt_tokens": int(getattr(um, "prompt_token_count", 0) or 0),
                        "completion_tokens": int(getattr(um, "candidates_token_count", 0) or 0),
                        "total_tokens": int(getattr(um, "total_token_count", 0) or 0),
                    }
                return LLMResponse(
                    text=resp.text if not tool_calls else None,
                    tool_calls=tool_calls,
                    usage=usage,
                )
            except genai_errors.APIError as exc:
                last_exc = exc
                code = getattr(exc, "code", None)
                if code in {429, 500, 502, 503, 504} and attempt < 2:
                    delay = (0.4 * (2**attempt)) + random.uniform(0.0, 0.2)
                    if time.monotonic() + delay < deadline:
                        time.sleep(delay)
                        continue
                raise LLMProviderError(f"Gemini API error ({code or 'unknown'})") from exc
            except (TimeoutError, ConnectionError) as exc:
                last_exc = exc
                if attempt < 2:
                    delay = (0.4 * (2**attempt)) + random.uniform(0.0, 0.2)
                    if time.monotonic() + delay < deadline:
                        time.sleep(delay)
                        continue
            except Exception as exc:
                raise LLMProviderError(f"Gemini request failed: {type(exc).__name__}") from exc

        raise LLMProviderError(
            f"Gemini request exceeded deadline or retries ({type(last_exc).__name__ if last_exc else 'timeout'})"
        )


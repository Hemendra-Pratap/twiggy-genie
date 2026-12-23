"""Google Gemini adapter using the official google-genai SDK."""

from __future__ import annotations

from dataclasses import dataclass
import logging
import random
import re
import time
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.agent.llm_provider import (
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaExhaustedError,
    LLMResponse,
    ToolCallRequest,
)
from app.core.config import get_settings

logger = logging.getLogger("twiggy.agent")


@dataclass
class QuotaDiagnostics:
    quota_category: str
    quota_metric: str | None = None
    quota_id: str | None = None
    retry_after_seconds: float | None = None
    is_daily: bool = False


def _parse_retry_delay_seconds(raw: Any) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return max(0.0, float(raw))
    text = str(raw).strip()
    m = re.match(r"^(\d+(?:\.\d+)?)s?$", text)
    if m:
        return max(0.0, float(m.group(1)))
    return None


def parse_gemini_quota_error(exc: genai_errors.APIError) -> QuotaDiagnostics:
    """Extract sanitized quotaMetric, quotaId, retryDelay, and limit category."""
    details_obj = getattr(exc, "details", None)
    error_block = details_obj.get("error", details_obj) if isinstance(details_obj, dict) else {}
    details_list = error_block.get("details", []) if isinstance(error_block, dict) else []
    message = str(getattr(exc, "message", "") or error_block.get("message", "") or "")

    quota_metric: str | None = None
    quota_id: str | None = None
    retry_after: float | None = None

    if isinstance(details_list, list):
        for item in details_list:
            if not isinstance(item, dict):
                continue
            type_url = str(item.get("@type", ""))
            if type_url.endswith("QuotaFailure"):
                violations = item.get("violations", [])
                if isinstance(violations, list) and violations:
                    first = violations[0] if isinstance(violations[0], dict) else {}
                    quota_metric = first.get("quotaMetric")
                    quota_id = first.get("quotaId")
            elif type_url.endswith("RetryInfo"):
                retry_after = _parse_retry_delay_seconds(item.get("retryDelay"))

    if retry_after is None:
        resp = getattr(exc, "response", None)
        headers = getattr(resp, "headers", None)
        if headers is not None:
            retry_after = _parse_retry_delay_seconds(headers.get("retry-after"))

    id_and_metric = f"{quota_id or ''} {quota_metric or ''}".lower()
    combined = f"{id_and_metric} {message}".lower()
    is_daily = any(tok in id_and_metric for tok in ("perday", "per_day", "daily", "rpd"))
    if is_daily or any(tok in combined for tok in ("per day", "daily limit")):
        category = "RPD"
        is_daily = True
    elif any(tok in id_and_metric for tok in ("perminute", "per_minute", "rpm")):
        category = "RPM"
    elif any(tok in id_and_metric for tok in ("token", "tpm")):
        category = "TPM"
    elif any(tok in combined for tok in ("spending", "payment", "credit", "billing")):
        category = "BILLING"
    elif any(tok in combined for tok in ("per minute", "rate")):
        category = "RPM"
    else:
        category = "RATE_LIMIT"

    return QuotaDiagnostics(
        quota_category=category,
        quota_metric=quota_metric,
        quota_id=quota_id,
        retry_after_seconds=retry_after,
        is_daily=is_daily or category == "BILLING",
    )


class GeminiProvider:
    """Google Gemini tool-calling provider."""

    name = "gemini"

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
        rate_limit_429_count = 0
        last_quota_category: str | None = None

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
                    provider=self.name,
                    model=self.model,
                    rate_limit_429_count=rate_limit_429_count,
                    quota_category=last_quota_category,
                )
            except genai_errors.APIError as exc:
                last_exc = exc
                code = getattr(exc, "code", None)
                if code == 429:
                    rate_limit_429_count += 1
                    diag = parse_gemini_quota_error(exc)
                    last_quota_category = diag.quota_category
                    logger.warning(
                        "agent stage=gemini_429 model=%s category=%s quota_id=%s retry_delay=%s",
                        self.model,
                        diag.quota_category,
                        diag.quota_id,
                        diag.retry_after_seconds,
                    )
                    if diag.is_daily:
                        raise LLMQuotaExhaustedError(
                            f"Gemini daily/billing quota exhausted (429, {diag.quota_category}). Please try again later.",
                            quota_category=diag.quota_category,
                            quota_metric=diag.quota_metric,
                            quota_id=diag.quota_id,
                            retry_after_seconds=diag.retry_after_seconds,
                            is_daily=True,
                            rate_limit_429_count=rate_limit_429_count,
                        ) from exc

                    base_delay = diag.retry_after_seconds if diag.retry_after_seconds is not None else (0.5 * (2**attempt))
                    delay = base_delay + random.uniform(0.0, 0.25)
                    if attempt < 2 and (time.monotonic() + delay) < deadline:
                        time.sleep(delay)
                        continue

                    raise LLMQuotaExhaustedError(
                        f"Gemini rate limit exceeded (429, {diag.quota_category}). Please wait a moment and retry.",
                        quota_category=diag.quota_category,
                        quota_metric=diag.quota_metric,
                        quota_id=diag.quota_id,
                        retry_after_seconds=diag.retry_after_seconds,
                        is_daily=False,
                        rate_limit_429_count=rate_limit_429_count,
                    ) from exc

                if code in {500, 502, 503, 504} and attempt < 2:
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

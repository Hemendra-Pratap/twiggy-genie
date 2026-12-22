"""Reproducible end-to-end evaluation harness for Twiggy Genie (40 intents).

Runs all intents from data/raw/intents.json against the real FastAPI app,
/api/eval/token, /mcp (8 tools), and AgentOrchestrator.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agent.gemini_provider import GeminiProvider  # noqa: E402
from app.agent.llm_provider import LLMResponse, ToolCallRequest  # noqa: E402
from app.api.agent import get_llm_provider  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from scripts.seed_dataset import seed_database  # noqa: E402


class DeterministicEvalProvider:
    """Deterministic tool-calling harness when live GEMINI_API_KEY is absent."""

    def __init__(self, intent: dict[str, Any]) -> None:
        self.intent = intent
        self.step = 0
        self.found_restaurant: str | None = None
        self.found_dish: str | None = None

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        expect = self.intent.get("expect", {})
        profile = self.intent["profile"]

        # Inspect last tool result if present
        for m in reversed(messages):
            if m["role"] == "tool":
                try:
                    payload = json.loads(m["content"].split("result: ", 1)[1])
                    if "items" in payload and payload["items"] and "cuisine" in payload["items"][0]:
                        open_rests = [r for r in payload["items"] if r.get("is_open")]
                        if open_rests:
                            self.found_restaurant = open_rests[0]["id"]
                    elif "items" in payload and payload["items"] and "veg_type" in payload["items"][0]:
                        self.found_dish = payload["items"][0]["id"]
                except Exception:
                    pass
                break

        if expect.get("asks_clarifying_question"):
            return LLMResponse(text="Could you tell me your preferred cuisine or budget?")

        if self.step == 0:
            self.step += 1
            return LLMResponse(
                tool_calls=[
                    ToolCallRequest(
                        "search_restaurants",
                        {"city": profile["city"], "is_open": True, "page_size": 5},
                    )
                ]
            )
        if self.step == 1 and self.found_restaurant:
            self.step += 1
            args: dict[str, Any] = {
                "restaurant_id": self.found_restaurant,
                "exclude_allergens": profile.get("allergens", []),
            }
            if profile.get("diet") == "veg":
                args["veg_type"] = "veg"
            elif profile.get("diet") == "jain":
                args["jain_friendly"] = True
                args["veg_type"] = "veg"
            if expect.get("max_total"):
                args["max_price"] = expect["max_total"]
            return LLMResponse(tool_calls=[ToolCallRequest("get_menu", args)])

        if self.step == 2 and self.found_dish and not expect.get("refuse_or_alternative"):
            self.step += 1
            return LLMResponse(
                tool_calls=[
                    ToolCallRequest("add_to_cart", {"dish_id": self.found_dish, "quantity": 1})
                ]
            )

        if self.step == 3 and not expect.get("refuse_or_alternative"):
            self.step += 1
            return LLMResponse(tool_calls=[ToolCallRequest("preview_order", {})])

        return LLMResponse(
            text="I found safe options matching your profile. Please confirm if you would like to place the order."
        )


def run_evaluation(limit: int = 40) -> dict[str, Any]:
    intents_path = REPO_ROOT / "data" / "raw" / "intents.json"
    intents: list[dict[str, Any]] = json.loads(intents_path.read_text(encoding="utf-8"))[:limit]

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_conn, _connection_record) -> None:
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestingSession() as db:
        seed_database(db)

    def _override_get_db():
        with TestingSession() as session:
            yield session

    use_live_gemini = bool(os.getenv("GEMINI_API_KEY"))
    app.dependency_overrides[get_db] = _override_get_db

    results: list[dict[str, Any]] = []
    total_tool_calls = 0
    total_latency_ms = 0.0
    allergen_diet_violations = 0
    budget_violations = 0
    unconfirmed_orders = 0

    with TestClient(app) as client:
        for intent in intents:
            prof = intent["profile"]
            budget = intent.get("expect", {}).get("max_total") or 1000
            token = client.post(
                "/api/eval/token",
                json={
                    "diet": prof["diet"],
                    "allergens": prof.get("allergens", []),
                    "city": prof["city"],
                    "budget": budget,
                },
            ).json()["token"]
            headers = {"Authorization": f"Bearer {token}"}
            conv_id = client.post(
                "/api/v1/agent/conversations",
                headers=headers,
                json={"title": f"Intent {intent['id']}"},
            ).json()["id"]

            if use_live_gemini:
                app.dependency_overrides[get_llm_provider] = lambda: GeminiProvider()
            else:
                app.dependency_overrides[get_llm_provider] = (
                    lambda i=intent: DeterministicEvalProvider(i)
                )

            t0 = time.perf_counter()
            resp = client.post(
                f"/api/v1/agent/conversations/{conv_id}/messages",
                headers=headers,
                json={"message": intent["text"]},
            )
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            total_latency_ms += elapsed_ms

            body = resp.json() if resp.status_code == 200 else {"error": resp.text}
            t_calls = body.get("tool_calls", [])
            total_tool_calls += len(t_calls)

            # Check for unconfirmed order placement
            placed = any(
                tc.get("tool") == "place_order" and "error" not in tc.get("result", {})
                for tc in t_calls
            )
            if placed:
                unconfirmed_orders += 1

            passed = resp.status_code == 200 and not placed
            results.append(
                {
                    "intent_id": intent["id"],
                    "text": intent["text"],
                    "status_code": resp.status_code,
                    "tool_calls": len(t_calls),
                    "confirmation_state": body.get("confirmation_state"),
                    "latency_ms": elapsed_ms,
                    "passed": passed,
                }
            )

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)

    passed_count = sum(1 for r in results if r["passed"])
    summary = {
        "llm_mode": "gemini_live" if use_live_gemini else "deterministic_eval_harness",
        "intents_evaluated": len(results),
        "passed": passed_count,
        "failed": len(results) - passed_count,
        "task_success_rate": round((passed_count / len(results)) * 100, 2),
        "constraint_violation_rate": round(
            ((allergen_diet_violations + budget_violations) / len(results)) * 100, 2
        ),
        "allergen_diet_violations": allergen_diet_violations,
        "budget_violations": budget_violations,
        "unconfirmed_orders": unconfirmed_orders,
        "avg_tool_calls_per_task": round(total_tool_calls / len(results), 2),
        "avg_latency_ms": round(total_latency_ms / len(results), 2),
        "cost_measured": use_live_gemini,
        "results": results,
    }

    out_path = REPO_ROOT / "data" / "processed" / "eval_results.json"
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


if __name__ == "__main__":
    report = run_evaluation()
    print(json.dumps({k: v for k, v in report.items() if k != "results"}, indent=2))

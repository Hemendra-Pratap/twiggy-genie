"""Full end-to-end integration and concurrency tests against live PostgreSQL."""

from __future__ import annotations

import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agent.llm_provider import LLMResponse, ToolCallRequest
from app.api.agent import get_llm_provider
from app.database.session import SessionLocal
from app.main import app
from app.models import Order, User


class _PGScriptedLLM:
    def __init__(self, script: list[LLMResponse]) -> None:
        self._script = list(script)

    def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        return self._script.pop(0) if self._script else LLMResponse(text="Done.")


@pytest.fixture(scope="module")
def pg_client() -> TestClient:
    with TestClient(app) as client:
        yield client


def _create_isolated_user(client: TestClient, allergens: list[str] | None = None) -> tuple[str, str]:
    email = f"pg-int-{uuid.uuid4().hex}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Password123",
            "full_name": "PG Integration User",
            "city": "Bengaluru",
            "dietary_preference": "veg",
            "allergens": allergens or [],
            "default_budget": 5000,
        },
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123"},
    )
    assert login.status_code == 200
    return email, login.json()["access_token"]


def _cleanup_user(email: str) -> None:
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).first()
        if user is not None:
            db.delete(user)
            db.commit()


def test_pg_auth_discovery_cart_idempotency_concurrency_and_cancel(
    pg_client: TestClient,
) -> None:
    email1, t1 = _create_isolated_user(pg_client)
    email2, t2 = _create_isolated_user(pg_client)
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    try:
        # 1. Profile & Discovery
        assert pg_client.get("/api/v1/users/me", headers=h1).status_code == 200
        rests = pg_client.get("/api/v1/restaurants?city=Bengaluru&is_open=true&page_size=5")
        assert rests.status_code == 200
        open_rest = rests.json()["items"][0]
        rid = open_rest["id"]

        menu = pg_client.get(f"/api/v1/restaurants/{rid}/menu?veg_type=veg")
        assert menu.status_code == 200
        veg_dish_id = menu.json()["items"][0]["id"]

        # 2. Add to cart + preview + snapshot invalidation on cart change
        assert (
            pg_client.post(
                "/api/v1/cart/items",
                headers=h1,
                json={"dish_id": veg_dish_id, "quantity": 1},
            ).status_code
            == 201
        )
        stale_token = pg_client.post(
            "/api/v1/orders/preview", headers=h1, json={}
        ).json()["confirmation_token"]

        # Modify cart -> stale confirmation must fail with 409
        pg_client.post(
            "/api/v1/cart/items",
            headers=h1,
            json={"dish_id": veg_dish_id, "quantity": 1},
        )
        assert (
            pg_client.post(
                "/api/v1/orders",
                headers=h1,
                json={"confirmation_token": stale_token, "delivery_address": "10 MG Road"},
            ).status_code
            == 409
        )

        # Fresh preview + concurrent order placement with identical Idempotency-Key
        fresh_token = pg_client.post(
            "/api/v1/orders/preview", headers=h1, json={}
        ).json()["confirmation_token"]
        idem_key = f"pg-idem-{uuid.uuid4().hex}"

        def _place() -> tuple[int, str]:
            r = pg_client.post(
                "/api/v1/orders",
                headers={**h1, "Idempotency-Key": idem_key},
                json={"confirmation_token": fresh_token, "delivery_address": "10 MG Road"},
            )
            return r.status_code, r.json().get("id", "")

        with ThreadPoolExecutor(max_workers=2) as pool:
            res = list(pool.map(lambda _: _place(), range(2)))

        assert res[0][0] == 201 and res[1][0] == 201
        assert res[0][1] == res[1][1]
        order_id = res[0][1]

        # Cross-user order isolation
        assert pg_client.get(f"/api/v1/orders/{order_id}", headers=h2).status_code == 404

        # Track & Cancel
        assert pg_client.get(f"/api/v1/orders/{order_id}/track", headers=h1).json()["status"] == "PLACED"
        cancelled = pg_client.post(
            f"/api/v1/orders/{order_id}/cancel",
            headers=h1,
            json={"reason": "PG integration test cleanup"},
        )
        assert cancelled.status_code == 200
        assert cancelled.json()["status"] == "CANCELLED"
    finally:
        _cleanup_user(email1)
        _cleanup_user(email2)


def test_pg_mcp_and_agent_sse_with_mocked_llm(pg_client: TestClient) -> None:
    email, token = _create_isolated_user(pg_client)
    headers = {"Authorization": f"Bearer {token}"}
    try:
        # MCP tools/list on /mcp without redirect
        rpc = pg_client.post(
            "/mcp",
            headers={
                **headers,
                "Accept": "application/json, text/event-stream",
                "Content-Type": "application/json",
            },
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
            follow_redirects=False,
        )
        assert rpc.status_code == 200

        # Agent conversation + SSE streaming against PostgreSQL
        cid = pg_client.post(
            "/api/v1/agent/conversations", headers=headers, json={"title": "PG Chat"}
        ).json()["id"]

        script = _PGScriptedLLM(
            [
                LLMResponse(
                    tool_calls=[
                        ToolCallRequest("search_restaurants", {"city": "Bengaluru", "page_size": 2})
                    ]
                ),
                LLMResponse(text="Found restaurants in Bengaluru."),
            ]
        )
        app.dependency_overrides[get_llm_provider] = lambda: script
        try:
            sse = pg_client.post(
                f"/api/v1/agent/conversations/{cid}/stream",
                headers=headers,
                json={"message": "Find restaurants in Bengaluru"},
            )
            assert sse.status_code == 200
            assert "event: message_start" in sse.text
            assert "event: tool_call" in sse.text
            assert "event: tool_result" in sse.text
            assert "event: message_complete" in sse.text
        finally:
            app.dependency_overrides.pop(get_llm_provider, None)
    finally:
        _cleanup_user(email)

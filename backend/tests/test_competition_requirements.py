"""Tests covering M1 eval-token validation, G1 incremental SSE, G2 memory, and G3 live order stream."""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.agent.llm_provider import LLMResponse  # noqa: E402
from app.agent.orchestrator import AgentOrchestrator, build_system_prompt  # noqa: E402
from app.api.agent import get_llm_provider  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.conversation import Conversation  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services.preference_memory import (  # noqa: E402
    format_memory_for_prompt,
    get_user_preference_memory,
)
from scripts.seed_dataset import seed_database  # noqa: E402


@pytest.fixture()
def comp_client():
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

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_eval_token_validation_and_multi_allergens(comp_client) -> None:
    client, _ = comp_client
    bad_diet = client.post(
        "/api/eval/token",
        json={"diet": "keto", "allergens": [], "city": "Bengaluru", "budget": 500},
    )
    assert bad_diet.status_code == 422

    bad_budget = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": -100},
    )
    assert bad_budget.status_code == 422

    ok = client.post(
        "/api/eval/token",
        json={
            "diet": "veg",
            "allergens": ["peanuts", "dairy"],
            "city": "Bengaluru",
            "budget": 600,
        },
    )
    assert ok.status_code == 200
    token = ok.json()["token"]
    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["profile"]["allergens"] == ["peanuts", "dairy"]


def test_g1_incremental_sse_deltas(comp_client) -> None:
    client, _ = comp_client

    class MultiWordLLM:
        name = "mock"
        model = "mock-1"

        def generate(self, **kwargs):
            return LLMResponse(
                text="Here are the best spicy vegetarian restaurants in Bengaluru right now for dinner."
            )

    app.dependency_overrides[get_llm_provider] = lambda: MultiWordLLM()
    token = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    conv_id = client.post(
        "/api/v1/agent/conversations", headers=headers, json={"title": "SSE Test"}
    ).json()["id"]

    resp = client.post(
        f"/api/v1/agent/conversations/{conv_id}/stream",
        headers=headers,
        json={"message": "Recommend spicy veg food"},
    )
    assert resp.status_code == 200
    delta_count = resp.text.count("event: message_delta")
    assert delta_count >= 2
    assert "event: message_complete" in resp.text


def test_g2_preference_memory_isolation_and_prompt(comp_client) -> None:
    client, TestingSession = comp_client
    t1 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 2000},
    ).json()["token"]
    t2 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Mumbai", "budget": 2000},
    ).json()["token"]

    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    # Empty initially
    m1_init = client.get("/api/v1/users/me/memory", headers=h1).json()
    assert m1_init["favourite_restaurants"] == []
    assert m1_init["frequent_dishes"] == []

    # User 1 places an order at R001
    menu = client.get("/api/v1/restaurants/R001/menu?veg_type=veg&page_size=50").json()
    safe_dish = next(d for d in menu["items"] if "peanut" not in d["allergens"])
    assert (
        client.post(
            "/api/v1/cart/items",
            headers=h1,
            json={"dish_id": safe_dish["id"], "quantity": 2},
        ).status_code
        == 201
    )
    prev = client.post("/api/v1/orders/preview", headers=h1, json={}).json()
    placed = client.post(
        "/api/v1/orders",
        headers=h1,
        json={"confirmation_token": prev["confirmation_token"]},
    )
    assert placed.status_code == 201

    m1_after = client.get("/api/v1/users/me/memory", headers=h1).json()
    assert m1_after["total_completed_or_active_orders"] == 1
    assert m1_after["favourite_restaurants"][0]["restaurant_id"] == "R001"
    assert m1_after["frequent_dishes"][0]["dish_id"] == safe_dish["id"]
    assert m1_after["frequent_dishes"][0]["total_quantity"] == 2

    # User 2 remains isolated
    m2 = client.get("/api/v1/users/me/memory", headers=h2).json()
    assert m2["favourite_restaurants"] == []

    with TestingSession() as db:
        u1 = db.get(User, uuid.UUID(m1_after["user_id"]))
        assert u1 is not None
        summary = format_memory_for_prompt(get_user_preference_memory(db, u1))
        prompt = build_system_prompt(u1, Conversation(user_id=u1.id), summary)
        assert "History:" in prompt
        assert safe_dish["name"] in prompt


def test_g3_live_order_tracking_sse_and_isolation(comp_client) -> None:
    client, _ = comp_client
    t1 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 2000},
    ).json()["token"]
    t2 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 2000},
    ).json()["token"]
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    menu = client.get("/api/v1/restaurants/R001/menu?veg_type=veg&page_size=5").json()
    dish_id = menu["items"][0]["id"]
    client.post("/api/v1/cart/items", headers=h1, json={"dish_id": dish_id, "quantity": 1})
    prev = client.post("/api/v1/orders/preview", headers=h1, json={}).json()
    order_id = client.post(
        "/api/v1/orders",
        headers=h1,
        json={"confirmation_token": prev["confirmation_token"]},
    ).json()["id"]

    # Cross-user stream rejected
    forbidden = client.get(f"/api/v1/orders/{order_id}/stream", headers=h2)
    assert forbidden.status_code in (403, 404)

    # Advance through lifecycle and stream terminal state
    adv = client.post(f"/api/v1/orders/{order_id}/advance", headers=h1)
    assert adv.status_code == 200
    assert adv.json()["status"] == "ACCEPTED"

    stream = client.get(
        f"/api/v1/orders/{order_id}/stream?poll_interval=0.05&max_events=1",
        headers=h1,
    )
    assert stream.status_code == 200
    assert "event: order_status" in stream.text
    assert '"status": "ACCEPTED"' in stream.text

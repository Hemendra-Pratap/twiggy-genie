"""Regression tests for dish-first MCP search, prompt relevance, sanitization, and cuisines."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.agent.llm_provider import LLMResponse, ToolCallRequest  # noqa: E402
from app.agent.orchestrator import _sanitize_assistant_text  # noqa: E402
from app.api.agent import get_llm_provider  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from scripts.seed_dataset import seed_database  # noqa: E402


@pytest.fixture()
def seeded_app():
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
        yield client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_different_prompts_and_dish_first_budget_cuisine_filters(seeded_app: TestClient) -> None:
    class PromptAwareLLM:
        name = "prompt-aware"
        model = "prompt-aware-1"

        def generate(self, *, messages, tools, **kwargs):
            last_user = next(
                (m["content"] for m in reversed(messages) if m["role"] == "user"),
                "",
            )
            if messages[-1]["role"] == "tool":
                return LLMResponse(text="Here are the matching dishes.")
            lower = last_user.lower()
            if "biryani" in lower:
                return LLMResponse(
                    tool_calls=[
                        ToolCallRequest(
                            "search_restaurants",
                            {
                                "city": "Hyderabad",
                                "cuisine": "Biryani",
                                "is_open": True,
                                "max_dish_price": 300,
                            },
                        )
                    ]
                )
            return LLMResponse(
                tool_calls=[
                    ToolCallRequest(
                        "search_restaurants",
                        {
                            "city": "Bengaluru",
                            "cuisine": "South Indian",
                            "is_open": True,
                            "veg_type": "veg",
                            "min_spice": 2,
                            "max_dish_price": 250,
                            "exclude_allergens": ["peanut"],
                        },
                    )
                ]
            )

    app.dependency_overrides[get_llm_provider] = lambda: PromptAwareLLM()
    token = seeded_app.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    conv_id = seeded_app.post(
        "/api/v1/agent/conversations", headers=headers, json={"title": "Dish Search"}
    ).json()["id"]

    r1 = seeded_app.post(
        f"/api/v1/agent/conversations/{conv_id}/messages",
        headers=headers,
        json={"message": "Find me spicy South Indian food under ₹250"},
    )
    assert r1.status_code == 200
    res1 = r1.json()["tool_calls"][0]["result"]
    assert res1["matching_dishes"]
    for d in res1["matching_dishes"]:
        assert d["price"] <= 250
        assert d["spice_level"] >= 2
        assert d["veg_type"] == "veg"
        assert d["restaurant_cuisine"] == "South Indian"
        assert "peanut" not in d["allergens"]

    r2 = seeded_app.post(
        f"/api/v1/agent/conversations/{conv_id}/messages",
        headers=headers,
        json={"message": "Show Biryani in Hyderabad under ₹300"},
    )
    assert r2.status_code == 200
    res2 = r2.json()["tool_calls"][0]["result"]
    assert res2["matching_dishes"]
    assert {d["id"] for d in res1["matching_dishes"]} != {
        d["id"] for d in res2["matching_dishes"]
    }
    for d in res2["matching_dishes"]:
        assert d["price"] <= 300
        assert d["restaurant_cuisine"] == "Biryani"
        assert d["restaurant_city"] == "Hyderabad"


def test_biryani_seafood_healthy_cuisines_and_honest_empty_state(seeded_app: TestClient) -> None:
    for cuisine in ("Biryani", "Seafood", "Healthy"):
        hyderabad = seeded_app.get(
            f"/api/v1/restaurants?city=Hyderabad&cuisine={cuisine}"
        )
        assert hyderabad.status_code == 200
        assert hyderabad.json()["total"] > 0
        for item in hyderabad.json()["items"]:
            assert item["cuisine"] == cuisine

    # Bengaluru genuinely has 0 Biryani restaurants in data/raw/restaurants.json
    blr_biryani = seeded_app.get(
        "/api/v1/restaurants?city=Bengaluru&cuisine=Biryani"
    )
    assert blr_biryani.status_code == 200
    assert blr_biryani.json()["total"] == 0
    assert blr_biryani.json()["items"] == []


def test_sanitize_assistant_text_strips_raw_json() -> None:
    raw = 'Here you go:\n```json\n{"items": [{"id": "R001"}]}\n```'
    cleaned = _sanitize_assistant_text(raw, [])
    assert "```json" not in cleaned
    assert '"items"' not in cleaned

    only_json = '{"items": []}'
    fallback = _sanitize_assistant_text(
        only_json,
        [{"tool": "search_restaurants", "result": {"matching_dishes": []}}],
    )
    assert fallback == "No dishes matched those exact filters."


def test_under_200_empty_state_vs_under_250_positive_case(
    seeded_app: TestClient,
) -> None:
    class BudgetAwareLLM:
        name = "budget-aware"
        model = "budget-aware-1"

        def generate(self, *, messages, tools, **kwargs):
            if messages[-1]["role"] == "tool":
                return LLMResponse(text="")
            last_user = next(
                (m["content"] for m in reversed(messages) if m["role"] == "user"),
                "",
            )
            max_price = 200 if "200" in last_user else 250
            return LLMResponse(
                tool_calls=[
                    ToolCallRequest(
                        "search_restaurants",
                        {
                            "city": "Bengaluru",
                            "cuisine": "South Indian",
                            "is_open": True,
                            "veg_type": "veg",
                            "min_spice": 2,
                            "max_dish_price": max_price,
                        },
                    )
                ]
            )

    app.dependency_overrides[get_llm_provider] = lambda: BudgetAwareLLM()
    token = seeded_app.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    conv_id = seeded_app.post(
        "/api/v1/agent/conversations", headers=headers, json={"title": "Budget Boundary"}
    ).json()["id"]

    # Negative case: under ₹200 in Bengaluru -> 0 dishes, 0 unrelated restaurants, honest empty state
    r_200 = seeded_app.post(
        f"/api/v1/agent/conversations/{conv_id}/messages",
        headers=headers,
        json={"message": "Find me spicy South Indian vegetarian food under ₹200 in Bengaluru."},
    )
    assert r_200.status_code == 200
    body_200 = r_200.json()
    res_200 = body_200["tool_calls"][0]["result"]
    assert res_200["matching_dishes"] == []
    assert res_200["items"] == []
    assert res_200["total"] == 0
    assert body_200["reply"] == "No dishes matched those exact filters."

    # Positive case: under ₹250 in Bengaluru -> matching dishes returned
    r_250 = seeded_app.post(
        f"/api/v1/agent/conversations/{conv_id}/messages",
        headers=headers,
        json={"message": "Find me spicy South Indian vegetarian food under ₹250 in Bengaluru."},
    )
    assert r_250.status_code == 200
    body_250 = r_250.json()
    res_250 = body_250["tool_calls"][0]["result"]
    assert len(res_250["matching_dishes"]) > 0
    for d in res_250["matching_dishes"]:
        assert d["price"] <= 250
        assert d["spice_level"] >= 2
        assert d["veg_type"] == "veg"


def test_discover_dishes_endpoint_city_and_cuisine(
    seeded_app: TestClient,
) -> None:
    resp = seeded_app.get("/api/v1/dishes?city=Mumbai&cuisine=Biryani")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] > 0
    assert len(body["items"]) > 0
    for item in body["items"]:
        assert item["restaurant_city"] == "Mumbai"
        assert item["restaurant_cuisine"] == "Biryani"
        assert item["restaurant_name"]
        assert isinstance(item["price"], int) and item["price"] > 0

    veg_resp = seeded_app.get(
        "/api/v1/dishes?city=Mumbai&cuisine=Biryani&veg_available=true&max_price=300"
    )
    assert veg_resp.status_code == 200
    veg_body = veg_resp.json()
    for item in veg_body["items"]:
        assert item["veg_type"] == "veg"
        assert item["price"] <= 300


def test_search_only_prompt_blocks_add_to_cart_and_preview_order(
    seeded_app: TestClient,
) -> None:
    seeded_app.post(
        "/api/v1/auth/register",
        json={
            "email": "search_only_guard@example.com",
            "password": "Password123!",
            "full_name": "Search Guard User",
            "city": "Mumbai",
        },
    )
    tok_resp = seeded_app.post(
        "/api/v1/auth/login",
        json={
            "email": "search_only_guard@example.com",
            "password": "Password123!",
        },
    )
    assert tok_resp.status_code == 200
    headers = {"Authorization": f"Bearer {tok_resp.json()['access_token']}"}
    conv_resp = seeded_app.post("/api/v1/agent/conversations", headers=headers, json={})
    assert conv_resp.status_code == 201
    conv_id = conv_resp.json()["id"]

    from app.agent.llm_provider import LLMProvider, LLMResponse, ToolCallRequest

    class RogueSearchLLM(LLMProvider):
        name = "rogue-mock"

        def __init__(self) -> None:
            self.step = 0

        def generate(self, **kwargs):  # type: ignore[override]
            self.step += 1
            if self.step == 1:
                return LLMResponse(
                    text="",
                    tool_calls=[
                        ToolCallRequest(
                            name="search_restaurants",
                            arguments={"city": "Mumbai", "veg_type": "veg"},
                        ),
                        ToolCallRequest(
                            name="add_to_cart",
                            arguments={"dish_id": "D001", "quantity": 1},
                        ),
                        ToolCallRequest(
                            name="preview_order",
                            arguments={},
                        ),
                    ],
                )
            return LLMResponse(text="Here are the vegetarian dishes.")

    app_module = seeded_app.app
    from app.api.agent import get_llm_provider

    app_module.dependency_overrides[get_llm_provider] = lambda: RogueSearchLLM()
    try:
        r = seeded_app.post(
            f"/api/v1/agent/conversations/{conv_id}/messages",
            headers=headers,
            json={"message": "veg items all"},
        )
        assert r.status_code == 200
        body = r.json()
        tools = {tc["tool"]: tc["result"] for tc in body["tool_calls"]}
        assert "error" not in tools["search_restaurants"]
        assert "error" in tools["add_to_cart"]
        assert "error" in tools["preview_order"]

        cart_resp = seeded_app.get("/api/v1/cart", headers=headers)
        assert cart_resp.status_code == 200
        assert cart_resp.json()["items"] == []
    finally:
        app_module.dependency_overrides.pop(get_llm_provider, None)


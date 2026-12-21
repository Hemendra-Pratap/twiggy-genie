"""Protocol-level and security tests for the remote MCP server (/mcp)."""

from __future__ import annotations

import json
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.database.base import Base
from app.database.session import get_db
from app.main import app
from app.models import Dish, Restaurant, User

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


@pytest.fixture(scope="module")
def mcp_client() -> tuple[TestClient, sessionmaker[Session]]:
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
        r_open = Restaurant(
            id="R001",
            name="Green Bowl",
            city="Bengaluru",
            cuisine="Healthy",
            description="Fresh bowls",
            lat=12.9716,
            lng=77.5946,
            rating=Decimal("4.5"),
            open_hours="09:00-22:00",
            is_open=True,
            price_band=2,
        )
        r_closed = Restaurant(
            id="R002",
            name="Closed Kitchen",
            city="Bengaluru",
            cuisine="North Indian",
            description="Closed",
            lat=12.9716,
            lng=77.5946,
            rating=Decimal("4.0"),
            open_hours="09:00-22:00",
            is_open=False,
            price_band=2,
        )
        d1 = Dish(
            id="D0001",
            restaurant_id="R001",
            name="Paneer Bowl",
            veg_type="veg",
            jain_friendly=True,
            spice_level=1,
            allergens=["dairy"],
            price=250,
            prep_minutes=15,
            rating=Decimal("4.6"),
        )
        d_peanut = Dish(
            id="D0002",
            restaurant_id="R001",
            name="Peanut Satay",
            veg_type="veg",
            jain_friendly=False,
            spice_level=2,
            allergens=["peanut"],
            price=300,
            prep_minutes=15,
            rating=Decimal("4.4"),
        )
        d_closed = Dish(
            id="D0003",
            restaurant_id="R002",
            name="Closed Dish",
            veg_type="veg",
            jain_friendly=True,
            spice_level=1,
            allergens=[],
            price=200,
            prep_minutes=15,
            rating=Decimal("4.0"),
        )
        db.add_all([r_open, r_closed, d1, d_peanut, d_closed])
        db.commit()

    def _override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _mcp_rpc(client: TestClient, token: str, method: str, params: dict | None = None) -> dict:
    resp = client.post(
        "/mcp/",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        },
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params or {},
        },
    )
    assert resp.status_code == 200, resp.text
    ctype = resp.headers.get("content-type", "")
    if "text/event-stream" in ctype:
        for line in resp.text.splitlines():
            if line.startswith("data: "):
                return json.loads(line[6:])
        raise AssertionError(f"No data line in SSE response: {resp.text}")
    return resp.json()


def _call_tool(client: TestClient, token: str, name: str, arguments: dict | None = None) -> dict:
    rpc = _mcp_rpc(
        client,
        token,
        "tools/call",
        {"name": name, "arguments": arguments or {}},
    )
    assert "result" in rpc, rpc
    result = rpc["result"]
    if "structuredContent" in result and result["structuredContent"] is not None:
        return result["structuredContent"]
    text = result["content"][0]["text"]
    return json.loads(text)


def _eval_token(client: TestClient, allergens: list[str] | None = None) -> str:
    return client.post(
        "/api/eval/token",
        json={
            "diet": "veg",
            "allergens": allergens or [],
            "city": "Bengaluru",
            "budget": 5000,
        },
    ).json()["token"]


def test_mcp_auth_boundary(
    mcp_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = mcp_client
    rpc_body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}

    # Missing token
    assert client.post("/mcp/", json=rpc_body).status_code == 401

    # Invalid token
    assert (
        client.post(
            "/mcp/",
            headers={"Authorization": "Bearer invalid-jwt"},
            json=rpc_body,
        ).status_code
        == 401
    )

    # Expired token
    token = _eval_token(client)
    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"}).json()
    expired = create_access_token(subject=me["id"], expires_delta=timedelta(minutes=-5))
    assert (
        client.post(
            "/mcp/",
            headers={"Authorization": f"Bearer {expired}"},
            json=rpc_body,
        ).status_code
        == 401
    )

    # Inactive user
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == me["email"]).one()
        u.is_active = False
        db.commit()
    assert (
        client.post(
            "/mcp/",
            headers={"Authorization": f"Bearer {token}"},
            json=rpc_body,
        ).status_code
        == 403
    )


def test_mcp_tool_discovery_all_eight_tools(
    mcp_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = mcp_client
    token = _eval_token(client)
    rpc = _mcp_rpc(client, token, "tools/list")
    names = {t["name"] for t in rpc["result"]["tools"]}
    assert names == EXPECTED_TOOLS


def test_mcp_end_to_end_commerce_and_isolation(
    mcp_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = mcp_client
    t1 = _eval_token(client, allergens=["peanuts"])
    t2 = _eval_token(client, allergens=[])

    # 1. search_restaurants
    rests = _call_tool(client, t1, "search_restaurants", {"city": "Bengaluru"})
    assert rests["total"] == 2

    # 2. get_menu
    menu = _call_tool(client, t1, "get_menu", {"restaurant_id": "R001"})
    assert len(menu["items"]) == 2

    # Guardrail: allergen & closed restaurant blocked
    bad_allergen = _call_tool(client, t1, "add_to_cart", {"dish_id": "D0002", "quantity": 1})
    assert bad_allergen["status_code"] == 400
    bad_closed = _call_tool(client, t1, "add_to_cart", {"dish_id": "D0003", "quantity": 1})
    assert bad_closed["status_code"] == 400

    # 3. add_to_cart
    cart = _call_tool(client, t1, "add_to_cart", {"dish_id": "D0001", "quantity": 2})
    assert cart["total_items"] == 2

    # 4. view_cart (User 2 has empty cart)
    c2 = _call_tool(client, t2, "view_cart")
    assert c2["total_items"] == 0

    # 5. preview_order
    prev = _call_tool(client, t1, "preview_order")
    conf_token = prev["confirmation_token"]

    # Cross-user confirmation rejected
    wrong_user = _call_tool(client, t2, "place_order", {"confirmation_token": conf_token})
    assert wrong_user["status_code"] == 403

    # 6. place_order
    placed = _call_tool(
        client,
        t1,
        "place_order",
        {"confirmation_token": conf_token, "delivery_address": "10 MG Road"},
    )
    assert placed["status"] == "PLACED"
    order_id = placed["order_id"]

    # 7. track_order (User 2 cannot track User 1's order)
    assert _call_tool(client, t2, "track_order", {"order_id": order_id})["status_code"] == 404
    tracked = _call_tool(client, t1, "track_order", {"order_id": order_id})
    assert tracked["status"] == "PLACED"

    # 8. cancel_order
    cancelled = _call_tool(client, t1, "cancel_order", {"order_id": order_id, "reason": "Changed mind"})
    assert cancelled["status"] == "CANCELLED"

    # Confirmation replay through MCP rejected (409)
    replay = _call_tool(
        client,
        t1,
        "place_order",
        {"confirmation_token": conf_token, "delivery_address": "10 MG Road"},
    )
    assert replay["status_code"] == 409


def test_mcp_exact_path_without_redirect_and_concurrent_users(
    mcp_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    from concurrent.futures import ThreadPoolExecutor

    client, _ = mcp_client
    t1 = _eval_token(client)
    t2 = _eval_token(client)

    # Exact /mcp without trailing slash must return 200 directly (no 307 redirect)
    resp = client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {t1}",
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        },
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
        follow_redirects=False,
    )
    assert resp.status_code == 200

    # Concurrent different-user requests do not leak identity
    _call_tool(client, t1, "add_to_cart", {"dish_id": "D0001", "quantity": 1})

    def _view(tok: str) -> int:
        return _call_tool(client, tok, "view_cart")["total_items"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        r1, r2 = list(pool.map(_view, [t1, t2]))

    assert r1 == 1
    assert r2 == 0

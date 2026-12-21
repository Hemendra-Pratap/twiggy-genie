"""Comprehensive tests for Cart, Guardrails, Order Preview, Confirmation, Placement, and Lifecycle."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.session import get_db
from app.main import app
from app.models import Dish, Order, OrderConfirmation, Restaurant
from app.services.order_lifecycle import advance_order_status


@pytest.fixture()
def commerce_client() -> tuple[TestClient, sessionmaker[Session]]:
    """TestClient with isolated SQLite DB and sample restaurants/dishes."""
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
        d_veg = Dish(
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
        d_nonveg = Dish(
            id="D0003",
            restaurant_id="R001",
            name="Chicken Bowl",
            veg_type="nonveg",
            jain_friendly=False,
            spice_level=3,
            allergens=[],
            price=350,
            prep_minutes=20,
            rating=Decimal("4.5"),
        )
        d_expensive = Dish(
            id="D0004",
            restaurant_id="R001",
            name="Feast Platter",
            veg_type="veg",
            jain_friendly=True,
            spice_level=1,
            allergens=[],
            price=2200,
            prep_minutes=25,
            rating=Decimal("4.8"),
        )
        d_closed = Dish(
            id="D0005",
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
        db.add_all(
            [r_open, r_closed, d_veg, d_peanut, d_nonveg, d_expensive, d_closed]
        )
        db.commit()

    def _override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _get_token(
    client: TestClient,
    diet: str = "veg",
    allergens: list[str] | None = None,
    budget: int = 5000,
) -> str:
    resp = client.post(
        "/api/eval/token",
        json={
            "diet": diet,
            "allergens": allergens or [],
            "city": "Bengaluru",
            "budget": budget,
        },
    )
    assert resp.status_code == 200
    return resp.json()["token"]


def test_cart_crud_and_guardrails(
    commerce_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = commerce_client
    token = _get_token(client, diet="veg", allergens=["peanuts"], budget=1000)
    headers = {"Authorization": f"Bearer {token}"}

    # Add valid veg dish
    r1 = client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1}
    )
    assert r1.status_code == 201
    assert Decimal(r1.json()["total_amount"]) == Decimal("250")

    # Duplicate dish increments quantity
    r2 = client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 2}
    )
    assert r2.status_code == 201
    assert r2.json()["total_items"] == 3
    assert Decimal(r2.json()["total_amount"]) == Decimal("750")
    item_id = r2.json()["items"][0]["id"]

    # Update quantity
    r3 = client.patch(
        f"/api/v1/cart/items/{item_id}", headers=headers, json={"quantity": 2}
    )
    assert r3.status_code == 200
    assert Decimal(r3.json()["total_amount"]) == Decimal("500")

    # Allergen violation (peanuts -> peanut)
    bad_allergen = client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0002", "quantity": 1}
    )
    assert bad_allergen.status_code == 400

    # Dietary violation (veg user adding nonveg)
    bad_diet = client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0003", "quantity": 1}
    )
    assert bad_diet.status_code == 400

    # Closed restaurant rejected
    closed = client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0005", "quantity": 1}
    )
    assert closed.status_code == 400

    # Remove item & clear cart
    rem = client.delete(f"/api/v1/cart/items/{item_id}", headers=headers)
    assert rem.status_code == 200
    assert rem.json()["total_items"] == 0


def test_preview_confirmation_and_order_placement(
    commerce_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = commerce_client
    t1 = _get_token(client, diet="veg", allergens=[], budget=5000)
    t2 = _get_token(client, diet="veg", allergens=[], budget=5000)
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    client.post("/api/v1/cart/items", headers=h1, json={"dish_id": "D0001", "quantity": 2})

    # Preview
    prev = client.post("/api/v1/orders/preview", headers=h1, json={})
    assert prev.status_code == 200
    pdata = prev.json()
    assert Decimal(pdata["total_amount"]) == Decimal("500")
    assert pdata["requires_high_value_ack"] is False
    raw_token = pdata["confirmation_token"]

    # Wrong user cannot consume token
    wrong_user = client.post(
        "/api/v1/orders", headers=h2, json={"confirmation_token": raw_token}
    )
    assert wrong_user.status_code == 403

    # Valid placement
    placed = client.post(
        "/api/v1/orders",
        headers=h1,
        json={"confirmation_token": raw_token, "delivery_address": "10 MG Road"},
    )
    assert placed.status_code == 201
    odata = placed.json()
    assert odata["status"] == "PLACED"
    assert odata["total_amount"] == 500
    order_id = odata["id"]

    # Reuse attempt rejected (409 Conflict)
    reuse = client.post(
        "/api/v1/orders",
        headers=h1,
        json={"confirmation_token": raw_token, "delivery_address": "10 MG Road"},
    )
    assert reuse.status_code == 409

    # Expired token rejected
    client.post("/api/v1/cart/items", headers=h1, json={"dish_id": "D0001", "quantity": 1})
    prev2 = client.post("/api/v1/orders/preview", headers=h1, json={}).json()
    with SessionLocal() as db:
        confs = db.query(OrderConfirmation).all()
        for c in confs:
            if not c.is_consumed:
                c.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    exp = client.post(
        "/api/v1/orders",
        headers=h1,
        json={"confirmation_token": prev2["confirmation_token"]},
    )
    assert exp.status_code == 400

    # User isolation on orders
    assert client.get(f"/api/v1/orders/{order_id}", headers=h2).status_code == 404


def test_high_value_threshold_and_lifecycle_simulator(
    commerce_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = commerce_client
    token = _get_token(client, diet="veg", allergens=[], budget=5000)
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/api/v1/cart/items", headers=headers, json={"dish_id": "D0004", "quantity": 1})
    prev = client.post("/api/v1/orders/preview", headers=headers, json={}).json()
    assert prev["requires_high_value_ack"] is True

    # Without confirm_high_value=true -> 400
    no_ack = client.post(
        "/api/v1/orders",
        headers=headers,
        json={"confirmation_token": prev["confirmation_token"]},
    )
    assert no_ack.status_code == 400

    # Re-preview and confirm with high value ack
    prev2 = client.post("/api/v1/orders/preview", headers=headers, json={}).json()
    placed = client.post(
        "/api/v1/orders",
        headers=headers,
        json={
            "confirmation_token": prev2["confirmation_token"],
            "confirm_high_value": True,
        },
    )
    assert placed.status_code == 201
    order_id = placed.json()["id"]

    # Advance lifecycle deterministically
    with SessionLocal() as db:
        order = db.query(Order).filter(Order.id == uuid.UUID(order_id)).one()
        for expected in ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]:
            order = advance_order_status(db, order)
            assert order.status == expected

    # Tracking reflects DELIVERED
    track = client.get(f"/api/v1/orders/{order_id}/track", headers=headers)
    assert track.status_code == 200
    assert track.json()["status"] == "DELIVERED"

    # Cancellation after DELIVERED rejected
    cancel = client.post(
        f"/api/v1/orders/{order_id}/cancel",
        headers=headers,
        json={"reason": "Too late"},
    )
    assert cancel.status_code == 400

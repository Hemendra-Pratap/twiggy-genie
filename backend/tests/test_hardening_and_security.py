"""Hardening tests: error envelopes, rate limiting, idempotency, SSRF, SQLi, OpenAPI."""

from __future__ import annotations

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.rate_limit import rate_limiter
from app.core.ssrf import SSRFBlockedError, validate_external_url
from app.database.base import Base
from app.database.session import get_db
from app.main import app
from app.models import Dish, Restaurant


@pytest.fixture()
def hardened_client() -> TestClient:
    rate_limiter.reset()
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
        r = Restaurant(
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
        d = Dish(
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
        db.add_all([r, d])
        db.commit()

    def _override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    rate_limiter.reset()
    Base.metadata.drop_all(bind=engine)


def test_liveness_and_request_id_and_error_envelopes(hardened_client: TestClient) -> None:
    live = hardened_client.get("/health/live")
    assert live.status_code == 200
    assert live.json() == {"status": "alive", "backend": "live"}
    assert "X-Request-ID" in live.headers

    # 422 validation envelope
    val_err = hardened_client.post("/api/v1/auth/register", json={"email": "bad"})
    assert val_err.status_code == 422
    body = val_err.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(body["error"]["fields"], list)

    # 401 auth envelope
    auth_err = hardened_client.get("/api/v1/users/me")
    assert auth_err.status_code == 401
    assert auth_err.json()["error"]["code"] == "AUTHENTICATION_ERROR"


def test_order_idempotency_key_prevents_duplicate_orders(
    hardened_client: TestClient,
) -> None:
    token = hardened_client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 1000},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    hardened_client.post(
        "/api/v1/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1}
    )
    conf_token = hardened_client.post(
        "/api/v1/orders/preview", headers=headers, json={}
    ).json()["confirmation_token"]

    idem_headers = {**headers, "Idempotency-Key": "retry-key-123"}
    first = hardened_client.post(
        "/api/v1/orders",
        headers=idem_headers,
        json={"confirmation_token": conf_token, "delivery_address": "10 MG Road"},
    )
    assert first.status_code == 201

    # Retrying with same Idempotency-Key returns same order without error or duplicate
    second = hardened_client.post(
        "/api/v1/orders",
        headers=idem_headers,
        json={"confirmation_token": conf_token, "delivery_address": "10 MG Road"},
    )
    assert second.status_code == 201
    assert second.json()["id"] == first.json()["id"]


def test_rate_limiting_returns_429(hardened_client: TestClient) -> None:
    for i in range(20):
        resp = hardened_client.post(
            "/api/v1/auth/login",
            json={"email": f"u{i}@example.com", "password": "wrong"},
        )
        assert resp.status_code == 401

    limited = hardened_client.post(
        "/api/v1/auth/login",
        json={"email": "u99@example.com", "password": "wrong"},
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers
    assert limited.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://localhost:8000/health",
        "http://127.0.0.1:5432/",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/admin",
        "http://[::1]:8000/",
        "file:///etc/passwd",
        "ftp://example.com/file",
    ],
)
def test_ssrf_blocks_disallowed_urls(bad_url: str) -> None:
    with pytest.raises(SSRFBlockedError):
        validate_external_url(bad_url, resolve_dns=False)


def test_ssrf_allows_public_https_url() -> None:
    assert validate_external_url("https://example.com/menu", resolve_dns=False) == "https://example.com/menu"


def test_sqli_attempt_and_openapi_contract(hardened_client: TestClient) -> None:
    sqli = hardened_client.get("/api/v1/restaurants?q=' OR 1=1 --")
    assert sqli.status_code == 200
    assert sqli.json()["total"] == 0

    schema = hardened_client.get("/openapi.json").json()
    paths = set(schema["paths"].keys())
    for required in {
        "/health/live",
        "/health/ready",
        "/api/eval/token",
        "/api/v1/auth/register",
        "/api/v1/auth/login",
        "/api/v1/restaurants",
        "/api/v1/cart/items",
        "/api/v1/orders/preview",
        "/api/v1/orders",
        "/api/v1/agent/conversations/{conversation_id}/stream",
    }:
        assert required in paths

"""Post-implementation verification regression tests for commit 0eb97be."""

from __future__ import annotations

import socket
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.core.rate_limit import rate_limiter
from app.core.ssrf import SSRFBlockedError, safe_fetch_url, validate_external_url
from app.database.base import Base
from app.database.session import get_db
from app.main import app
from app.models import Dish, Order, Restaurant


@pytest.fixture()
def verify_client(tmp_path) -> tuple[TestClient, sessionmaker[Session]]:
    rate_limiter.reset()
    db_file = tmp_path / "verify.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 15},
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
        yield client, TestingSession
    app.dependency_overrides.clear()
    engine.dispose()
    rate_limiter.reset()


def _eval_headers(client: TestClient) -> dict[str, str]:
    tok = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 1000},
    ).json()["token"]
    return {"Authorization": f"Bearer {tok}"}


def test_request_id_propagation_and_health_liveness_vs_readiness(
    verify_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = verify_client
    r = client.get("/health/live", headers={"X-Request-ID": "custom-req-42"})
    assert r.status_code == 200
    assert r.headers["X-Request-ID"] == "custom-req-42"

    # Readiness fails safely (503) when DB check fails, while liveness stays 200
    with patch(
        "app.api.health.check_database_connection",
        side_effect=OperationalError("stmt", {}, Exception("secret_pw_123")),
    ):
        ready = client.get("/health/ready")
        assert ready.status_code == 503
        assert ready.json() == {
            "status": "degraded",
            "backend": "live",
            "database": "down",
        }
        assert "secret_pw_123" not in ready.text
        assert client.get("/health/live").status_code == 200


def test_concurrent_rate_limiting_enforced(
    verify_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = verify_client

    def _hit(idx: int) -> int:
        return client.post(
            "/api/v1/auth/login",
            json={"email": f"c{idx}@example.com", "password": "bad"},
        ).status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        codes = list(pool.map(_hit, range(25)))

    assert codes.count(401) == 20
    assert codes.count(429) == 5


def test_idempotency_concurrent_mismatch_and_cross_user(
    verify_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = verify_client
    h1 = _eval_headers(client)
    h2 = _eval_headers(client)

    client.post("/api/v1/cart/items", headers=h1, json={"dish_id": "D0001", "quantity": 1})
    c1 = client.post("/api/v1/orders/preview", headers=h1, json={}).json()["confirmation_token"]

    # Concurrent identical Idempotency-Key -> both return 201 with same order ID, only 1 DB row
    def _place1() -> tuple[int, str]:
        resp = client.post(
            "/api/v1/orders",
            headers={**h1, "Idempotency-Key": "shared-key"},
            json={"confirmation_token": c1, "delivery_address": "10 MG Road"},
        )
        return resp.status_code, resp.json().get("id", "")

    with ThreadPoolExecutor(max_workers=2) as pool:
        res = list(pool.map(lambda _: _place1(), range(2)))

    assert res[0][0] == 201 and res[1][0] == 201
    assert res[0][1] == res[1][1]

    # Same key with different delivery_address -> 409 Conflict
    mismatch = client.post(
        "/api/v1/orders",
        headers={**h1, "Idempotency-Key": "shared-key"},
        json={"confirmation_token": c1, "delivery_address": "99 Other Street"},
    )
    assert mismatch.status_code == 409

    # Different user using same Idempotency-Key succeeds independently
    client.post("/api/v1/cart/items", headers=h2, json={"dish_id": "D0001", "quantity": 1})
    c2 = client.post("/api/v1/orders/preview", headers=h2, json={}).json()["confirmation_token"]
    u2_order = client.post(
        "/api/v1/orders",
        headers={**h2, "Idempotency-Key": "shared-key"},
        json={"confirmation_token": c2, "delivery_address": "22 FC Road"},
    )
    assert u2_order.status_code == 201
    assert u2_order.json()["id"] != res[0][1]

    with SessionLocal() as db:
        assert db.query(Order).count() == 2


def test_ssrf_dns_private_and_redirect_blocked() -> None:
    fake_addrinfo = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 80))]
    with patch("app.core.ssrf.socket.getaddrinfo", return_value=fake_addrinfo):
        with pytest.raises(SSRFBlockedError):
            validate_external_url("https://rebind.example.com/hook", resolve_dns=True)

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            302,
            headers={"Location": "http://169.254.169.254/latest/meta-data/"},
        )

    mock_client = httpx.Client(transport=httpx.MockTransport(_mock_handler))
    with patch(
        "app.core.ssrf.socket.getaddrinfo",
        return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))],
    ):
        with pytest.raises(SSRFBlockedError):
            safe_fetch_url("https://example.com/start", client=mock_client)

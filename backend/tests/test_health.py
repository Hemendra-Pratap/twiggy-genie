"""Tests for liveness, readiness, and database connectivity health endpoints."""

import time
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.api import health as health_module
from app.database.session import check_database_connection


def test_health_endpoint_ok(client: TestClient) -> None:
    """GET /health returns 200 and reports connected database."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"
    assert "app_name" in data
    assert "environment" in data


def test_health_v1_endpoint_ok(client: TestClient) -> None:
    """GET /api/v1/health returns 200."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_live_does_not_require_database(client: TestClient) -> None:
    """GET /health/live returns 200 even when database connectivity fails."""
    with patch(
        "app.api.health.check_database_connection",
        side_effect=RuntimeError("postgresql://user:supersecret@db:5432/twiggy"),
    ):
        response = client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "alive", "backend": "live"}
    assert "supersecret" not in response.text


def test_health_ready_healthy(client: TestClient) -> None:
    """GET /health/ready returns 200 with backend=live and database=live."""
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "backend": "live",
        "database": "live",
    }


def test_health_ready_degraded_without_leaking_secrets(client: TestClient) -> None:
    """GET /health/ready returns 503 degraded and never exposes DB credentials."""
    with patch(
        "app.api.health.check_database_connection",
        side_effect=RuntimeError(
            "FATAL: password authentication failed for postgresql://twiggy:topsecret@prod-db:5432/twiggy_genie"
        ),
    ):
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "backend": "live",
        "database": "down",
    }
    assert "topsecret" not in response.text
    assert "postgresql://" not in response.text
    assert "prod-db" not in response.text


def test_health_ready_enforces_timeout(client: TestClient, monkeypatch) -> None:
    """GET /health/ready times out boundedly if the DB check hangs."""
    monkeypatch.setattr(health_module, "READINESS_TIMEOUT_SECONDS", 0.05)

    def _slow_db_check(_timeout: float = 3.0) -> bool:
        time.sleep(0.3)
        return True

    with patch("app.api.health.check_database_connection", side_effect=_slow_db_check):
        t0 = time.perf_counter()
        response = client.get("/health/ready")
        elapsed = time.perf_counter() - t0

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "backend": "live",
        "database": "down",
    }
    assert elapsed < 0.25


def test_database_connection() -> None:
    """Direct database connectivity check succeeds."""
    assert check_database_connection() is True

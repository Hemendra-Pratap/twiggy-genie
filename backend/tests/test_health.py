"""Tests for health-check endpoint and database connectivity."""

from fastapi.testclient import TestClient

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


def test_database_connection() -> None:
    """Direct database connectivity check succeeds."""
    assert check_database_connection() is True

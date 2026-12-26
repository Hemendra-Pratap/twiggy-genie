"""Tests for public visitor-facing endpoints and MCP security preservation."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_public_root_returns_200_with_project_links(client: TestClient) -> None:
    resp = client.get("/")
    assert resp.status_code == 200
    body = resp.text
    assert "Twiggy Genie" in body
    assert "https://twiggy-genie-seven-alpha.vercel.app" in body
    assert "/health/ready" in body
    assert "/mcp-info" in body
    assert "https://github.com/Hemendra-Pratap/twiggy-genie" in body
    assert "ARCHITECTURE.md" in body


def test_public_mcp_info_returns_200_with_endpoint_and_tools(client: TestClient) -> None:
    resp = client.get("/mcp-info")
    assert resp.status_code == 200
    body = resp.text
    assert "https://twiggy-genie-xvap.onrender.com/mcp" in body
    for tool in (
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
    ):
        assert tool in body


def test_health_ready_still_works(client: TestClient) -> None:
    resp = client.get("/health/ready")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["backend"] == "live"
    assert data["database"] == "live"


def test_unauthenticated_mcp_remains_protected(client: TestClient) -> None:
    resp = client.post("/mcp", json={"jsonrpc": "2.0", "method": "initialize", "id": 1})
    assert resp.status_code == 401

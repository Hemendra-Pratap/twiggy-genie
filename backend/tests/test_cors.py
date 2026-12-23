"""CORS preflight and origin restriction tests."""

from fastapi.testclient import TestClient
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://[::1]:3000",
        "http://192.168.137.1:3000",
    ],
)
@pytest.mark.parametrize(
    "path,method",
    [
        ("/api/v1/auth/register", "POST"),
        ("/api/v1/users/me", "GET"),
        ("/api/v1/restaurants", "GET"),
    ],
)
def test_cors_preflight_allows_local_frontend_origins(
    origin: str, path: str, method: str
) -> None:
    resp = client.options(
        path,
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin
    assert resp.headers.get("access-control-allow-credentials") == "true"


def test_cors_preflight_rejects_disallowed_origin() -> None:
    resp = client.options(
        "/api/v1/auth/register",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert resp.status_code == 400
    assert "access-control-allow-origin" not in resp.headers


def test_settings_rejects_wildcard_cors_origin() -> None:
    with pytest.raises(ValidationError):
        Settings(
            database_url="sqlite:///./test.db",
            jwt_secret_key="a-very-long-test-secret-key-1234",
            cors_origins=["*"],
        )

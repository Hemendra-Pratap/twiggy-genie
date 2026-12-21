"""Tests for authentication, evaluation token, and user profile endpoints."""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.database.base import Base
from app.database.session import get_db
from app.main import app
from app.models.user import User


@pytest.fixture()
def auth_client() -> tuple[TestClient, sessionmaker[Session]]:
    """FastAPI TestClient backed by an isolated in-memory SQLite database."""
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

    def _override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_register_and_duplicate_rejection(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_client
    payload = {
        "email": "user1@example.com",
        "password": "Password123",
        "full_name": "Alice",
        "city": "Bengaluru",
        "dietary_preference": "veg",
        "allergens": ["peanut"],
        "default_budget": 500,
    }
    resp = client.post("/api/v1/auth/register", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert data["email"] == "user1@example.com"
    assert "password" not in data
    assert "password_hash" not in data
    assert data["profile"]["city"] == "Bengaluru"

    dup = client.post("/api/v1/auth/register", json=payload)
    assert dup.status_code == 409


def test_login_and_jwt_validation(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, SessionLocal = auth_client
    client.post(
        "/api/v1/auth/register",
        json={"email": "login@example.com", "password": "Password123"},
    )

    # Successful login
    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "Password123"},
    )
    assert ok.status_code == 200
    token = ok.json()["access_token"]

    # Wrong password
    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword1"},
    )
    assert bad_pw.status_code == 401

    # Invalid JWT
    bad_jwt = client.get(
        "/api/v1/users/me", headers={"Authorization": "Bearer not-a-valid-jwt"}
    )
    assert bad_jwt.status_code == 401

    # Expired JWT
    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    user_id = me.json()["id"]
    expired = create_access_token(subject=user_id, expires_delta=timedelta(minutes=-5))
    exp_resp = client.get(
        "/api/v1/users/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert exp_resp.status_code == 401

    # Inactive user
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "login@example.com").one()
        u.is_active = False
        db.commit()
    inactive_login = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "Password123"},
    )
    assert inactive_login.status_code == 403


@pytest.mark.parametrize("diet", ["veg", "jain", "eggetarian", "nonveg"])
def test_eval_token_endpoint_all_diets(
    auth_client: tuple[TestClient, sessionmaker[Session]], diet: str
) -> None:
    client, _ = auth_client
    resp = client.post(
        "/api/eval/token",
        json={
            "diet": diet,
            "allergens": ["peanuts"],
            "city": "Bengaluru",
            "budget": 500,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert list(body.keys()) == ["token"]
    token = body["token"]

    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["profile"]["dietary_preference"] == diet
    assert me.json()["profile"]["city"] == "Bengaluru"
    assert me.json()["profile"]["default_budget"] == 500


def test_profile_update_and_validation(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_client
    t1 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Pune", "budget": 300},
    ).json()["token"]
    t2 = client.post(
        "/api/eval/token",
        json={"diet": "nonveg", "allergens": [], "city": "Delhi", "budget": 600},
    ).json()["token"]

    # Update u1 profile
    upd = client.patch(
        "/api/v1/users/me/profile",
        headers={"Authorization": f"Bearer {t1}"},
        json={"full_name": "Riya", "address": "10 FC Road", "default_budget": 450},
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Riya"
    assert upd.json()["default_budget"] == 450

    # u2 remains isolated
    me2 = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {t2}"})
    assert me2.json()["profile"]["city"] == "Delhi"
    assert me2.json()["profile"]["full_name"] is None

    # Invalid diet rejected
    bad_diet = client.patch(
        "/api/v1/users/me/profile",
        headers={"Authorization": f"Bearer {t1}"},
        json={"dietary_preference": "carnivore"},
    )
    assert bad_diet.status_code == 422

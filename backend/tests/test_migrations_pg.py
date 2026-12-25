"""Regression tests for migration 0003 constraint naming and PostgreSQL schema."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import inspect, text

from app.database.session import engine
from app.main import app


def test_migration_0003_uses_op_f_for_constraint_name() -> None:
    """Prevent regression of double-prefixed ck_orders_ck_orders_order_status_valid."""
    mig_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0003_order_lifecycle_and_confirmation_fields.py"
    )
    content = mig_path.read_text(encoding="utf-8")
    assert 'op.f("ck_orders_order_status_valid")' in content


def test_postgresql_tables_constraints_and_health_endpoints() -> None:
    """Verify live PostgreSQL schema, constraints, and health endpoints."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    expected_tables = {
        "users",
        "user_profiles",
        "restaurants",
        "dishes",
        "carts",
        "cart_items",
        "orders",
        "order_items",
        "order_confirmations",
        "conversations",
        "conversation_messages",
        "alembic_version",
    }
    assert expected_tables.issubset(tables)

    with engine.connect() as conn:
        constraints = {
            row[0]
            for row in conn.execute(
                text(
                    "SELECT conname FROM pg_constraint "
                    "WHERE conrelid = 'orders'::regclass"
                )
            ).fetchall()
        }
        assert "ck_orders_order_status_valid" in constraints
        assert "ck_orders_ck_orders_order_status_valid" not in constraints
        assert "uq_orders_user_idempotency" in constraints

    with TestClient(app) as client:
        assert client.get("/health/live").status_code == 200
        ready = client.get("/health/ready")
        assert ready.status_code == 200
        assert ready.json() == {"status": "ok", "backend": "live", "database": "live"}

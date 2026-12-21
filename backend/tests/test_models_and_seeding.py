"""Tests for SQLAlchemy 2.0 models, constraints, relationships, and dataset seeding."""

from __future__ import annotations

import sys
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.database.base import Base  # noqa: E402
from app.models import (  # noqa: E402
    Cart,
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderItem,
    Restaurant,
    User,
    UserProfile,
)
from scripts.seed_dataset import seed_database  # noqa: E402


@pytest.fixture()
def db_session() -> Session:
    """Create an isolated in-memory SQLite database with FK enforcement."""
    engine = create_engine("sqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_conn, _connection_record) -> None:
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestingSession() as session:
        yield session
    Base.metadata.drop_all(bind=engine)


def test_user_and_profile_relationship(db_session: Session) -> None:
    user = User(email="alice@example.com", password_hash="hashed_secret_123")
    profile = UserProfile(
        user=user,
        address="12 MG Road",
        city="Bengaluru",
        dietary_preference="veg",
        allergens=["peanut"],
        default_budget=400,
    )
    db_session.add_all([user, profile])
    db_session.commit()

    fetched = db_session.get(User, user.id)
    assert fetched is not None
    assert fetched.profile is not None
    assert fetched.profile.city == "Bengaluru"
    assert fetched.profile.allergens == ["peanut"]


def test_unique_email_constraint(db_session: Session) -> None:
    db_session.add(User(email="dup@example.com", password_hash="h1"))
    db_session.commit()

    db_session.add(User(email="dup@example.com", password_hash="h2"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_dish_foreign_key_and_check_constraints(db_session: Session) -> None:
    # Missing restaurant -> FK error
    bad_dish = Dish(
        id="D9999",
        restaurant_id="R999",
        name="Ghost Dish",
        veg_type="veg",
        jain_friendly=False,
        spice_level=1,
        allergens=[],
        price=100,
        prep_minutes=15,
        rating=Decimal("4.2"),
    )
    db_session.add(bad_dish)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Valid restaurant, invalid spice_level=6 -> CheckConstraint error
    rest = Restaurant(
        id="R001",
        name="Test Kitchen",
        city="Bengaluru",
        cuisine="South Indian",
        description="Fresh dosas",
        lat=12.97,
        lng=77.59,
        rating=Decimal("4.5"),
        open_hours="09:00-22:00",
        is_open=True,
        price_band=2,
    )
    db_session.add(rest)
    db_session.commit()

    invalid_spice = Dish(
        id="D0001",
        restaurant_id="R001",
        name="Too Spicy",
        veg_type="veg",
        jain_friendly=False,
        spice_level=6,
        allergens=[],
        price=150,
        prep_minutes=20,
        rating=Decimal("4.0"),
    )
    db_session.add(invalid_spice)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_cart_order_and_user_isolation(db_session: Session) -> None:
    u1 = User(email="u1@example.com", password_hash="h1")
    u2 = User(email="u2@example.com", password_hash="h2")
    rest = Restaurant(
        id="R001",
        name="Test Kitchen",
        city="Pune",
        cuisine="Healthy",
        description="Salads",
        lat=18.52,
        lng=73.85,
        rating=Decimal("4.3"),
        open_hours="10:00-22:00",
        is_open=True,
        price_band=2,
    )
    dish = Dish(
        id="D0001",
        restaurant_id="R001",
        name="Quinoa Bowl",
        veg_type="veg",
        jain_friendly=True,
        spice_level=0,
        allergens=[],
        price=250,
        prep_minutes=15,
        rating=Decimal("4.6"),
    )
    db_session.add_all([u1, u2, rest, dish])
    db_session.commit()

    cart = Cart(user_id=u1.id, restaurant_id="R001", status="active")
    db_session.add(cart)
    db_session.flush()

    item = CartItem(cart_id=cart.id, dish_id="D0001", quantity=2)
    db_session.add(item)

    order = Order(
        user_id=u1.id,
        restaurant_id="R001",
        status="confirmed",
        total_amount=500,
        estimated_delivery_minutes=25,
        delivery_address="42 FC Road, Pune",
    )
    db_session.add(order)
    db_session.flush()

    order_item = OrderItem(
        order_id=order.id,
        dish_id="D0001",
        dish_name_snapshot="Quinoa Bowl",
        unit_price=250,
        quantity=2,
    )
    conf = OrderConfirmation(
        confirmation_token=str(uuid.uuid4()),
        user_id=u1.id,
        cart_id=cart.id,
        order_id=order.id,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        is_consumed=True,
        consumed_at=datetime.now(timezone.utc),
    )
    db_session.add_all([order_item, conf])
    db_session.commit()

    # User isolation: u2 has 0 carts and 0 orders
    assert len(u1.carts) == 1
    assert len(u1.orders) == 1
    assert len(u2.carts) == 0
    assert len(u2.orders) == 0


def test_seed_dataset_and_idempotency(db_session: Session) -> None:
    first = seed_database(db_session)
    assert first["restaurants"].inserted == 120
    assert first["restaurants"].failed == 0
    assert first["dishes"].inserted == 3000
    assert first["dishes"].failed == 0

    second = seed_database(db_session)
    assert second["restaurants"].inserted == 0
    assert second["restaurants"].updated == 0
    assert second["restaurants"].skipped == 120
    assert second["restaurants"].failed == 0
    assert second["dishes"].inserted == 0
    assert second["dishes"].updated == 0
    assert second["dishes"].skipped == 3000
    assert second["dishes"].failed == 0

"""Tests for restaurant discovery, menu filtering, closed rules, and ETA."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.database.base import Base  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services.eta_service import calculate_delivery_eta  # noqa: E402
from scripts.seed_dataset import seed_database  # noqa: E402


@pytest.fixture()
def seeded_client() -> TestClient:
    """TestClient with full official dataset seeded into in-memory SQLite."""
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
        seed_database(db)

    def _override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_restaurant_discovery_filters_and_pagination(seeded_client: TestClient) -> None:
    resp = seeded_client.get("/api/v1/restaurants?city=Bengaluru&page=1&page_size=10")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 20
    assert len(data["items"]) == 10
    assert data["total_pages"] == 2

    # Open vs closed filtering
    closed = seeded_client.get("/api/v1/restaurants?is_open=false")
    assert closed.status_code == 200
    assert closed.json()["total"] == 9
    for item in closed.json()["items"]:
        assert item["is_open"] is False
        assert item["is_orderable"] is False

    # Cuisine + min_rating + price_band
    filtered = seeded_client.get(
        "/api/v1/restaurants?cuisine=South%20Indian&min_rating=3.5&price_band=2"
    )
    assert filtered.status_code == 200
    for item in filtered.json()["items"]:
        assert item["cuisine"] == "South Indian"
        assert float(item["rating"]) >= 3.5
        assert item["price_band"] == 2


def test_menu_filtering_and_spice_zero(seeded_client: TestClient) -> None:
    # R001 exists and has 25 dishes
    resp = seeded_client.get("/api/v1/restaurants/R001/menu?veg_type=veg&max_price=400")
    assert resp.status_code == 200
    data = resp.json()
    assert data["restaurant"]["id"] == "R001"
    for dish in data["items"]:
        assert dish["veg_type"] == "veg"
        assert dish["price"] <= 400
        assert dish["eta"]["total_eta_minutes"] == (
            dish["eta"]["prep_minutes"] + dish["eta"]["travel_minutes"]
        )

    # Spice level 0 support
    spice0 = seeded_client.get(
        "/api/v1/restaurants/R001/menu?min_spice=0&max_spice=0"
    )
    assert spice0.status_code == 200
    for dish in spice0.json()["items"]:
        assert dish["spice_level"] == 0

    # Allergen exclusion
    no_dairy = seeded_client.get(
        "/api/v1/restaurants/R001/menu?exclude_allergens=dairy"
    )
    assert no_dairy.status_code == 200
    for dish in no_dairy.json()["items"]:
        assert "dairy" not in [a.lower() for a in dish["allergens"]]


def test_deterministic_eta_calculation() -> None:
    eta1 = calculate_delivery_eta(
        prep_minutes=18,
        restaurant_lat=12.9716,
        restaurant_lng=77.5946,
        user_lat=12.9352,
        user_lng=77.6245,
    )
    eta2 = calculate_delivery_eta(
        prep_minutes=18,
        restaurant_lat=12.9716,
        restaurant_lng=77.5946,
        user_lat=12.9352,
        user_lng=77.6245,
    )
    assert eta1 == eta2
    assert eta1.prep_minutes == 18
    assert eta1.travel_minutes >= 5
    assert eta1.total_eta_minutes == eta1.prep_minutes + eta1.travel_minutes
    assert eta1.estimation_method == "haversine_coordinates"


def test_multi_allergen_plural_and_missing_metadata_exclusion(
    seeded_client: TestClient,
) -> None:
    # R015 contains shellfish dishes (e.g. D0353 Crab Masala)
    unfiltered = seeded_client.get("/api/v1/restaurants/R015/menu?page_size=50").json()
    assert any("shellfish" in d["allergens"] for d in unfiltered["items"])

    # Exclude shellfish + dairy together and verify neither appears
    filtered = seeded_client.get(
        "/api/v1/restaurants/R015/menu?exclude_allergens=shellfish&exclude_allergens=dairy&page_size=50"
    )
    assert filtered.status_code == 200
    for dish in filtered.json()["items"]:
        lowered = [a.lower() for a in dish["allergens"]]
        assert "shellfish" not in lowered
        assert "dairy" not in lowered

    # Plural 'peanuts' normalizes to 'peanut' on R001
    no_peanuts = seeded_client.get(
        "/api/v1/restaurants/R001/menu?exclude_allergens=peanuts&page_size=50"
    )
    assert no_peanuts.status_code == 200
    for dish in no_peanuts.json()["items"]:
        assert "peanut" not in [a.lower() for a in dish["allergens"]]

    # Missing allergen metadata (None) must NOT be treated as safe when filtering
    from app.models.dish import Dish

    gen = app.dependency_overrides[get_db]()
    db = next(gen)
    try:
        unknown_dish = Dish(
            id="D_UNKNOWN_ALLERGEN",
            restaurant_id="R001",
            name="Mystery Dish",
            price=199,
            veg_type="veg",
            jain_friendly=False,
            spice_level=1,
            allergens=None,
            prep_minutes=15,
            rating=4.0,
        )
        db.add(unknown_dish)
        db.commit()
    finally:
        try:
            next(gen)
        except StopIteration:
            pass

    safe_only = seeded_client.get(
        "/api/v1/restaurants/R001/menu?exclude_allergens=shellfish&page_size=100"
    )
    assert safe_only.status_code == 200
    assert all(d["id"] != "D_UNKNOWN_ALLERGEN" for d in safe_only.json()["items"])

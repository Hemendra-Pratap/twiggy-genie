"""Idempotent dataset seeding script for Twiggy Genie.

Reads data/raw/restaurants.json and data/raw/dishes.json, validates every
record with Pydantic v2, inserts restaurants before dishes, and reports
inserted, updated, skipped, and failed counts without touching user data.
"""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database.session import SessionLocal  # noqa: E402
from app.models.dish import Dish  # noqa: E402
from app.models.restaurant import Restaurant  # noqa: E402

RAW_DIR = REPO_ROOT / "data" / "raw"


class RestaurantSeedSchema(BaseModel):
    id: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=1, max_length=255)
    city: str = Field(min_length=1, max_length=64)
    cuisine: str = Field(min_length=1, max_length=64)
    description: str
    lat: float
    lng: float
    rating: Decimal = Field(ge=0, le=5)
    open_hours: str = Field(min_length=1, max_length=64)
    is_open: bool
    price_band: int = Field(ge=1, le=4)


class DishSeedSchema(BaseModel):
    id: str = Field(min_length=1, max_length=16)
    restaurant_id: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=1, max_length=255)
    veg_type: str
    jain_friendly: bool
    spice_level: int = Field(ge=0, le=5)
    allergens: list[str] = Field(default_factory=list)
    price: int = Field(gt=0)
    prep_minutes: int = Field(gt=0)
    rating: Decimal = Field(ge=0, le=5)

    @field_validator("veg_type")
    @classmethod
    def validate_veg_type(cls, v: str) -> str:
        if v not in {"veg", "egg", "nonveg"}:
            raise ValueError(f"Invalid veg_type: {v}")
        return v


@dataclass
class SeedStats:
    inserted: int = 0
    updated: int = 0
    skipped: int = 0
    failed: int = 0
    errors: list[str] = field(default_factory=list)


def _upsert_restaurant(db: Session, item: RestaurantSeedSchema, stats: SeedStats) -> None:
    existing = db.get(Restaurant, item.id)
    if existing is None:
        db.add(Restaurant(**item.model_dump()))
        stats.inserted += 1
        return

    changed = False
    for field_name, value in item.model_dump().items():
        if field_name == "id":
            continue
        if getattr(existing, field_name) != value:
            setattr(existing, field_name, value)
            changed = True
    if changed:
        stats.updated += 1
    else:
        stats.skipped += 1


def _upsert_dish(db: Session, item: DishSeedSchema, stats: SeedStats) -> None:
    existing = db.get(Dish, item.id)
    if existing is None:
        db.add(Dish(**item.model_dump()))
        stats.inserted += 1
        return

    changed = False
    for field_name, value in item.model_dump().items():
        if field_name == "id":
            continue
        if getattr(existing, field_name) != value:
            setattr(existing, field_name, value)
            changed = True
    if changed:
        stats.updated += 1
    else:
        stats.skipped += 1


def seed_database(db: Session, raw_dir: Path = RAW_DIR) -> dict[str, SeedStats]:
    """Seed restaurants and dishes idempotently within a transaction."""
    r_stats = SeedStats()
    d_stats = SeedStats()

    restaurants_raw: list[dict[str, Any]] = json.loads(
        (raw_dir / "restaurants.json").read_text(encoding="utf-8")
    )
    dishes_raw: list[dict[str, Any]] = json.loads(
        (raw_dir / "dishes.json").read_text(encoding="utf-8")
    )

    for raw in restaurants_raw:
        try:
            validated = RestaurantSeedSchema.model_validate(raw)
            _upsert_restaurant(db, validated, r_stats)
        except Exception as exc:
            r_stats.failed += 1
            r_stats.errors.append(f"Restaurant {raw.get('id')}: {exc}")

    db.flush()

    for raw in dishes_raw:
        try:
            validated = DishSeedSchema.model_validate(raw)
            _upsert_dish(db, validated, d_stats)
        except Exception as exc:
            d_stats.failed += 1
            d_stats.errors.append(f"Dish {raw.get('id')}: {exc}")

    db.commit()
    return {"restaurants": r_stats, "dishes": d_stats}


def main() -> None:
    with SessionLocal() as db:
        results = seed_database(db)
    for entity, st in results.items():
        print(
            f"{entity}: inserted={st.inserted}, updated={st.updated}, "
            f"skipped={st.skipped}, failed={st.failed}"
        )
        for err in st.errors[:10]:
            print(f"  ERROR: {err}", file=sys.stderr)


if __name__ == "__main__":
    main()

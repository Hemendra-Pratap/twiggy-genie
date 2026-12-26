"""Repository for Restaurant and Dish discovery queries."""

from __future__ import annotations

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.models.dish import Dish
from app.models.restaurant import Restaurant
from app.services.guardrails import _normalize_allergen


class RestaurantRepository:
    """Database queries for restaurant discovery and menu filtering."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_restaurants(
        self,
        *,
        city: str | None = None,
        cuisine: str | None = None,
        veg_available: bool | None = None,
        price_band: int | None = None,
        min_rating: float | None = None,
        is_open: bool | None = None,
        q: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Restaurant], int]:
        stmt = select(Restaurant)

        if city:
            stmt = stmt.where(func.lower(Restaurant.city) == city.strip().lower())
        if cuisine:
            stmt = stmt.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
        if price_band is not None:
            stmt = stmt.where(Restaurant.price_band == price_band)
        if min_rating is not None:
            stmt = stmt.where(Restaurant.rating >= min_rating)
        if is_open is not None:
            stmt = stmt.where(Restaurant.is_open == is_open)
        if veg_available is True:
            stmt = stmt.where(
                exists(
                    select(Dish.id).where(
                        Dish.restaurant_id == Restaurant.id,
                        Dish.veg_type == "veg",
                    )
                )
            )
        if q:
            pattern = f"%{q.strip()}%"
            stmt = stmt.where(
                Restaurant.name.ilike(pattern)
                | Restaurant.cuisine.ilike(pattern)
                | Restaurant.city.ilike(pattern)
            )

        count_stmt = select(func.count()).select_from(stmt.subquery())
        total = int(self.db.scalar(count_stmt) or 0)

        offset = (page - 1) * page_size
        items = list(
            self.db.scalars(
                stmt.order_by(Restaurant.id.asc()).offset(offset).limit(page_size)
            ).all()
        )
        return items, total

    def get_by_id(self, restaurant_id: str) -> Restaurant | None:
        return self.db.get(Restaurant, restaurant_id)

    def list_menu(
        self,
        *,
        restaurant_id: str,
        veg_type: str | None = None,
        jain_friendly: bool | None = None,
        exclude_allergens: list[str] | None = None,
        max_price: int | None = None,
        min_spice: int | None = None,
        max_spice: int | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Dish], int]:
        stmt = select(Dish).where(Dish.restaurant_id == restaurant_id)

        if veg_type:
            stmt = stmt.where(Dish.veg_type == veg_type)
        if jain_friendly is not None:
            stmt = stmt.where(Dish.jain_friendly == jain_friendly)
        if max_price is not None:
            stmt = stmt.where(Dish.price <= max_price)
        if min_spice is not None:
            stmt = stmt.where(Dish.spice_level >= min_spice)
        if max_spice is not None:
            stmt = stmt.where(Dish.spice_level <= max_spice)

        all_matching = list(
            self.db.scalars(stmt.order_by(Dish.id.asc())).all()
        )

        if exclude_allergens:
            excluded = {
                _normalize_allergen(a) for a in exclude_allergens if a.strip()
            }
            if excluded:
                all_matching = [
                    d
                    for d in all_matching
                    if d.allergens is not None
                    and not any(
                        _normalize_allergen(a) in excluded for a in d.allergens
                    )
                ]

        total = len(all_matching)
        offset = (page - 1) * page_size
        return all_matching[offset : offset + page_size], total

    def search_dishes(
        self,
        *,
        city: str | None = None,
        cuisine: str | None = None,
        is_open: bool | None = None,
        price_band: int | None = None,
        min_rating: float | None = None,
        dish_query: str | None = None,
        veg_type: str | None = None,
        jain_friendly: bool | None = None,
        exclude_allergens: list[str] | None = None,
        max_price: int | None = None,
        min_spice: int | None = None,
        max_spice: int | None = None,
        limit: int = 20,
    ) -> list[tuple[Dish, Restaurant]]:
        """Search dishes across restaurants with authoritative SQL + allergen filters."""
        stmt = (
            select(Dish, Restaurant)
            .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        )
        if city:
            stmt = stmt.where(func.lower(Restaurant.city) == city.strip().lower())
        if cuisine:
            stmt = stmt.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
        if is_open is not None:
            stmt = stmt.where(Restaurant.is_open == is_open)
        if price_band is not None:
            stmt = stmt.where(Restaurant.price_band == price_band)
        if min_rating is not None:
            stmt = stmt.where(Restaurant.rating >= min_rating)
        if dish_query:
            pattern = f"%{dish_query.strip()}%"
            stmt = stmt.where(Dish.name.ilike(pattern))
        if veg_type:
            stmt = stmt.where(Dish.veg_type == veg_type)
        if jain_friendly is not None:
            stmt = stmt.where(Dish.jain_friendly == jain_friendly)
        if max_price is not None:
            stmt = stmt.where(Dish.price <= max_price)
        if min_spice is not None:
            stmt = stmt.where(Dish.spice_level >= min_spice)
        if max_spice is not None:
            stmt = stmt.where(Dish.spice_level <= max_spice)

        rows = list(
            self.db.execute(
                stmt.order_by(Dish.price.asc(), Dish.rating.desc(), Dish.id.asc())
            ).all()
        )
        if exclude_allergens:
            excluded = {
                _normalize_allergen(a) for a in exclude_allergens if a.strip()
            }
            if excluded:
                rows = [
                    (d, r)
                    for d, r in rows
                    if d.allergens is not None
                    and not any(
                        _normalize_allergen(a) in excluded for a in d.allergens
                    )
                ]
        return [(d, r) for d, r in rows[:limit]]

"""User-isolated persistent preference memory derived from profile & order history."""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.order import Order
from app.models.restaurant import Restaurant
from app.models.user import User


def get_user_preference_memory(db: Session, user: User) -> dict[str, Any]:
    """Build strictly user-scoped preference memory from stored profile and orders."""
    profile = user.profile
    stmt = (
        select(Order)
        .options(joinedload(Order.items))
        .where(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.placed_at.desc())
        .limit(25)
    )
    orders = list(db.scalars(stmt).unique().all())

    rest_counts: Counter[str] = Counter()
    dish_counts: Counter[tuple[str, str]] = Counter()
    for order in orders:
        if order.restaurant_id:
            rest_counts[order.restaurant_id] += 1
        for item in order.items:
            dish_counts[(item.dish_id, item.dish_name_snapshot)] += item.quantity

    rest_names: dict[str, str] = {}
    if rest_counts:
        rest_rows = db.scalars(
            select(Restaurant).where(Restaurant.id.in_(list(rest_counts.keys())))
        ).all()
        rest_names = {r.id: r.name for r in rest_rows}

    favourite_restaurants = [
        {
            "restaurant_id": rid,
            "restaurant_name": rest_names.get(rid, rid),
            "order_count": count,
        }
        for rid, count in rest_counts.most_common(5)
    ]
    frequent_dishes = [
        {
            "dish_id": did,
            "dish_name": dname,
            "total_quantity": qty,
        }
        for (did, dname), qty in dish_counts.most_common(5)
    ]

    return {
        "user_id": str(user.id),
        "dietary_preference": profile.dietary_preference if profile else None,
        "allergens": list(profile.allergens or []) if profile else [],
        "city": profile.city if profile else None,
        "default_budget": profile.default_budget if profile else None,
        "total_completed_or_active_orders": len(orders),
        "favourite_restaurants": favourite_restaurants,
        "frequent_dishes": frequent_dishes,
    }


def format_memory_for_prompt(memory: dict[str, Any]) -> str:
    """Render a compact, non-sensitive preference memory string for the system prompt."""
    favs = memory.get("favourite_restaurants") or []
    dishes = memory.get("frequent_dishes") or []
    if not favs and not dishes:
        return ""
    fav_str = ", ".join(f"{r['restaurant_name']} ({r['order_count']}x)" for r in favs[:3])
    dish_str = ", ".join(f"{d['dish_name']} ({d['total_quantity']}x)" for d in dishes[:3])
    parts: list[str] = []
    if fav_str:
        parts.append(f"favourite_restaurants=[{fav_str}]")
    if dish_str:
        parts.append(f"frequent_dishes=[{dish_str}]")
    return "History: " + "; ".join(parts) + "."

"""Mandatory server-side dietary, allergen, and restaurant availability guardrails."""

from __future__ import annotations

from fastapi import HTTPException, status

from app.models.dish import Dish
from app.models.restaurant import Restaurant
from app.models.user import UserProfile


def _normalize_allergen(name: str) -> str:
    """Normalize singular/plural allergen names for reliable matching."""
    cleaned = name.strip().lower()
    if cleaned.endswith("s") and cleaned not in {"shellfish"}:
        return cleaned[:-1]
    return cleaned


def validate_restaurant_open(restaurant: Restaurant | None) -> Restaurant:
    """Ensure restaurant exists and is currently open for ordering."""
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restaurant not found",
        )
    if not restaurant.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Restaurant '{restaurant.name}' is currently closed and cannot accept orders",
        )
    return restaurant


def validate_dish_against_profile(dish: Dish, profile: UserProfile | None) -> None:
    """Enforce dietary and allergen guardrails server-side."""
    if dish.allergens is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dish '{dish.name}' has missing allergen metadata and cannot be ordered safely",
        )

    if profile is None:
        return

    diet = (profile.dietary_preference or "").strip().lower()
    if diet == "everything":
        # Everything permits veg, Jain, egg, and non-veg dishes; allergen checks still apply below.
        pass
    elif diet == "veg" and dish.veg_type != "veg":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dish '{dish.name}' ({dish.veg_type}) violates your vegetarian dietary preference",
        )
    elif diet == "jain" and (not dish.jain_friendly or dish.veg_type != "veg"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dish '{dish.name}' is not Jain-friendly",
        )
    elif diet == "eggetarian" and dish.veg_type not in {"veg", "egg"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dish '{dish.name}' ({dish.veg_type}) violates your eggetarian dietary preference",
        )

    user_allergens = {_normalize_allergen(a) for a in (profile.allergens or []) if a.strip()}
    dish_allergens = {_normalize_allergen(a) for a in dish.allergens}
    overlap = user_allergens & dish_allergens
    if overlap:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dish '{dish.name}' contains prohibited allergen(s): {sorted(overlap)}",
        )

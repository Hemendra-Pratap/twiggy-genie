"""Restaurant discovery, details, and menu API routes (/api/v1/restaurants)."""

from __future__ import annotations

import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.repositories.restaurant_repository import RestaurantRepository
from app.schemas.restaurant import (
    DishResponse,
    DishWithRestaurantResponse,
    PaginatedDishesResponse,
    PaginatedMenuResponse,
    PaginatedRestaurantsResponse,
    RestaurantResponse,
)
from app.services.eta_service import DEFAULT_PREP_MINUTES, calculate_delivery_eta

router = APIRouter(prefix="/restaurants", tags=["restaurants"])
dishes_router = APIRouter(prefix="/dishes", tags=["dishes"])


@router.get("", response_model=PaginatedRestaurantsResponse)
def list_restaurants(
    city: str | None = Query(default=None, max_length=64),
    cuisine: str | None = Query(default=None, max_length=64),
    veg_available: bool | None = Query(default=None),
    price_band: int | None = Query(default=None, ge=1, le=4),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    is_open: bool | None = Query(default=None),
    q: str | None = Query(default=None, max_length=128),
    user_lat: float | None = Query(default=None, ge=-90, le=90),
    user_lng: float | None = Query(default=None, ge=-180, le=180),
    user_city: str | None = Query(default=None, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedRestaurantsResponse:
    """Discover restaurants with SQL-level filtering, pagination, and optional ETA."""
    repo = RestaurantRepository(db)
    rows, total = repo.list_restaurants(
        city=city,
        cuisine=cuisine,
        veg_available=veg_available,
        price_band=price_band,
        min_rating=min_rating,
        is_open=is_open,
        q=q,
        page=page,
        page_size=page_size,
    )
    items = [
        RestaurantResponse.from_orm_with_eta(
            r,
            eta=calculate_delivery_eta(
                prep_minutes=DEFAULT_PREP_MINUTES,
                restaurant_lat=r.lat,
                restaurant_lng=r.lng,
                user_lat=user_lat,
                user_lng=user_lng,
                user_city=user_city or r.city,
            ),
        )
        for r in rows
    ]
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
    return PaginatedRestaurantsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{restaurant_id}", response_model=RestaurantResponse)
def get_restaurant(
    restaurant_id: str,
    user_lat: float | None = Query(default=None, ge=-90, le=90),
    user_lng: float | None = Query(default=None, ge=-180, le=180),
    user_city: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
) -> RestaurantResponse:
    """Return details for a single restaurant."""
    restaurant = RestaurantRepository(db).get_by_id(restaurant_id)
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Restaurant '{restaurant_id}' not found",
        )
    eta = calculate_delivery_eta(
        prep_minutes=DEFAULT_PREP_MINUTES,
        restaurant_lat=restaurant.lat,
        restaurant_lng=restaurant.lng,
        user_lat=user_lat,
        user_lng=user_lng,
        user_city=user_city or restaurant.city,
    )
    return RestaurantResponse.from_orm_with_eta(restaurant, eta=eta)


@router.get("/{restaurant_id}/menu", response_model=PaginatedMenuResponse)
def get_restaurant_menu(
    restaurant_id: str,
    veg_type: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    jain_friendly: bool | None = Query(default=None),
    exclude_allergens: list[str] | None = Query(default=None),
    max_price: int | None = Query(default=None, gt=0),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    user_lat: float | None = Query(default=None, ge=-90, le=90),
    user_lng: float | None = Query(default=None, ge=-180, le=180),
    user_city: str | None = Query(default=None, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedMenuResponse:
    """Return paginated and filtered menu dishes for a restaurant."""
    repo = RestaurantRepository(db)
    restaurant = repo.get_by_id(restaurant_id)
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Restaurant '{restaurant_id}' not found",
        )

    dishes, total = repo.list_menu(
        restaurant_id=restaurant_id,
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        exclude_allergens=exclude_allergens,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        page=page,
        page_size=page_size,
    )

    dish_items = [
        DishResponse(
            id=d.id,
            restaurant_id=d.restaurant_id,
            name=d.name,
            veg_type=d.veg_type,
            jain_friendly=d.jain_friendly,
            spice_level=d.spice_level,
            allergens=d.allergens or [],
            price=d.price,
            prep_minutes=d.prep_minutes,
            rating=d.rating,
            eta=calculate_delivery_eta(
                prep_minutes=d.prep_minutes,
                restaurant_lat=restaurant.lat,
                restaurant_lng=restaurant.lng,
                user_lat=user_lat,
                user_lng=user_lng,
                user_city=user_city or restaurant.city,
            ),
        )
        for d in dishes
    ]

    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
    return PaginatedMenuResponse(
        restaurant=RestaurantResponse.from_orm_with_eta(restaurant),
        items=dish_items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@dishes_router.get("", response_model=PaginatedDishesResponse)
def list_dishes(
    city: str | None = Query(default=None, max_length=64),
    cuisine: str | None = Query(default=None, max_length=64),
    q: str | None = Query(default=None, max_length=128),
    veg_type: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    veg_available: bool | None = Query(default=None),
    jain_friendly: bool | None = Query(default=None),
    is_open: bool | None = Query(default=None),
    price_band: int | None = Query(default=None, ge=1, le=4),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_price: int | None = Query(default=None, ge=1),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    exclude_allergens: list[str] | None = Query(default=None),
    user_lat: float | None = Query(default=None, ge=-90, le=90),
    user_lng: float | None = Query(default=None, ge=-180, le=180),
    user_city: str | None = Query(default=None, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedDishesResponse:
    """Discover individual dishes joined with their restaurants."""
    repo = RestaurantRepository(db)
    effective_veg_type = veg_type or ("veg" if veg_available else None)
    all_rows = repo.search_dishes(
        city=city,
        cuisine=cuisine,
        is_open=is_open,
        price_band=price_band,
        min_rating=min_rating,
        dish_query=q,
        veg_type=effective_veg_type,
        jain_friendly=jain_friendly,
        exclude_allergens=exclude_allergens,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        limit=1000,
    )
    total = len(all_rows)
    offset = (page - 1) * page_size
    page_rows = all_rows[offset : offset + page_size]

    items = [
        DishWithRestaurantResponse(
            id=d.id,
            restaurant_id=d.restaurant_id,
            name=d.name,
            veg_type=d.veg_type,
            jain_friendly=d.jain_friendly,
            spice_level=d.spice_level,
            allergens=d.allergens or [],
            price=d.price,
            prep_minutes=d.prep_minutes,
            rating=d.rating,
            restaurant_name=r.name,
            restaurant_city=r.city,
            restaurant_cuisine=r.cuisine,
            restaurant_rating=r.rating,
            restaurant_is_open=r.is_open,
            eta=calculate_delivery_eta(
                prep_minutes=d.prep_minutes,
                restaurant_lat=r.lat,
                restaurant_lng=r.lng,
                user_lat=user_lat,
                user_lng=user_lng,
                user_city=user_city or r.city,
            ),
        )
        for d, r in page_rows
    ]
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
    return PaginatedDishesResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )

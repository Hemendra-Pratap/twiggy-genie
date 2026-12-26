"""Pydantic v2 schemas for Restaurant, Menu (Dish), and Delivery ETA."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class DeliveryETAResponse(BaseModel):
    prep_minutes: int
    travel_minutes: int
    total_eta_minutes: int
    distance_km: float | None = None
    estimation_method: str


class RestaurantResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    city: str
    cuisine: str
    description: str
    lat: float
    lng: float
    rating: Decimal
    open_hours: str
    is_open: bool
    is_orderable: bool
    price_band: int
    eta: DeliveryETAResponse | None = None

    @classmethod
    def from_orm_with_eta(
        cls, restaurant: object, eta: DeliveryETAResponse | None = None
    ) -> RestaurantResponse:
        base = cls.model_validate(
            {
                "id": restaurant.id,  # type: ignore[attr-defined]
                "name": restaurant.name,  # type: ignore[attr-defined]
                "city": restaurant.city,  # type: ignore[attr-defined]
                "cuisine": restaurant.cuisine,  # type: ignore[attr-defined]
                "description": restaurant.description,  # type: ignore[attr-defined]
                "lat": restaurant.lat,  # type: ignore[attr-defined]
                "lng": restaurant.lng,  # type: ignore[attr-defined]
                "rating": restaurant.rating,  # type: ignore[attr-defined]
                "open_hours": restaurant.open_hours,  # type: ignore[attr-defined]
                "is_open": restaurant.is_open,  # type: ignore[attr-defined]
                "is_orderable": bool(restaurant.is_open),  # type: ignore[attr-defined]
                "price_band": restaurant.price_band,  # type: ignore[attr-defined]
                "eta": eta,
            }
        )
        return base


class PaginatedRestaurantsResponse(BaseModel):
    items: list[RestaurantResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DishResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str] = Field(default_factory=list)
    price: int
    prep_minutes: int
    rating: Decimal
    eta: DeliveryETAResponse | None = None


class PaginatedMenuResponse(BaseModel):
    restaurant: RestaurantResponse
    items: list[DishResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DishWithRestaurantResponse(DishResponse):
    restaurant_name: str
    restaurant_city: str
    restaurant_cuisine: str
    restaurant_rating: Decimal
    restaurant_is_open: bool


class PaginatedDishesResponse(BaseModel):
    items: list[DishWithRestaurantResponse]
    total: int
    page: int
    page_size: int
    total_pages: int

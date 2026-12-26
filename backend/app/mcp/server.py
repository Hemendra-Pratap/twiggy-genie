"""Remote MCP server exposing Twiggy Genie's eight commerce tools."""

from __future__ import annotations

import math
import uuid
from contextlib import contextmanager
from typing import Any

from fastapi import HTTPException
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import Field
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.mcp.auth import get_mcp_user_id
from app.models.user import User
from app.repositories.restaurant_repository import RestaurantRepository
from app.repositories.user_repository import UserRepository
from app.schemas.cart import AddCartItemRequest
from app.schemas.order import (
    CancelOrderRequest,
    OrderPreviewRequest,
    PlaceOrderRequest,
)
from app.schemas.restaurant import RestaurantResponse
from app.services.cart_service import CartService
from app.services.eta_service import DEFAULT_PREP_MINUTES, calculate_delivery_eta
from app.services.order_service import OrderService

mcp = FastMCP(
    "Twiggy Genie",
    stateless_http=True,
    streamable_http_path="/",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=False
    ),
)

_fastapi_app_ref: Any = None


def set_fastapi_app(app: Any) -> None:
    """Bind the FastAPI app so MCP tools respect dependency_overrides[get_db]."""
    global _fastapi_app_ref
    _fastapi_app_ref = app


@contextmanager
def _get_db_session():
    overrides = getattr(_fastapi_app_ref, "dependency_overrides", {}) if _fastapi_app_ref else {}
    db_provider = overrides.get(get_db, get_db)
    db_gen = db_provider()
    db: Session = next(db_gen)
    try:
        yield db
    finally:
        try:
            next(db_gen)
        except StopIteration:
            pass


def _get_authenticated_user(db: Session) -> User:
    user_id = get_mcp_user_id()
    user = UserRepository(db).get_by_id(user_id)
    if user is None or not user.is_active:
        raise PermissionError("Authenticated user not found or inactive")
    return user


def _http_exc_to_error(exc: HTTPException) -> dict[str, Any]:
    return {"error": exc.detail, "status_code": exc.status_code}


@mcp.tool()
def search_restaurants(
    city: str | None = Field(default=None, description="Filter by city (e.g. Bengaluru)"),
    cuisine: str | None = Field(default=None, description="Filter by cuisine"),
    veg_available: bool | None = Field(default=None, description="Only restaurants with veg dishes"),
    price_band: int | None = Field(default=None, ge=1, le=4, description="Price band 1-4"),
    min_rating: float | None = Field(default=None, ge=0, le=5, description="Minimum rating 0-5"),
    is_open: bool | None = Field(default=None, description="Filter by open status"),
    query: str | None = Field(default=None, description="Search query for restaurant name/cuisine/city"),
    dish_query: str | None = Field(default=None, description="Dish-first search by dish name (e.g. dosa, biryani)"),
    max_dish_price: int | None = Field(default=None, gt=0, description="Maximum dish price in INR"),
    min_spice: int | None = Field(default=None, ge=0, le=5, description="Minimum dish spice level (0-5)"),
    max_spice: int | None = Field(default=None, ge=0, le=5, description="Maximum dish spice level (0-5)"),
    veg_type: str | None = Field(default=None, description="Dish dietary type: veg, egg, or nonveg"),
    jain_friendly: bool | None = Field(default=None, description="Filter Jain-friendly dishes"),
    exclude_allergens: list[str] | None = Field(default=None, description="Allergens to exclude"),
    page: int = Field(default=1, ge=1, description="Page number"),
    page_size: int = Field(default=10, ge=1, le=50, description="Items per page"),
) -> dict[str, Any]:
    """Search Twiggy Genie restaurants and (when dish filters are given) matching dishes."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        repo = RestaurantRepository(db)
        has_dish_filters = any(
            v is not None
            for v in (
                dish_query,
                max_dish_price,
                min_spice,
                max_spice,
                veg_type,
                jain_friendly,
                exclude_allergens,
            )
        )
        if has_dish_filters:
            matched_pairs = repo.search_dishes(
                city=city,
                cuisine=cuisine,
                is_open=is_open,
                price_band=price_band,
                min_rating=min_rating,
                dish_query=dish_query,
                veg_type=veg_type or ("veg" if veg_available else None),
                jain_friendly=jain_friendly,
                exclude_allergens=exclude_allergens,
                max_price=max_dish_price,
                min_spice=min_spice,
                max_spice=max_spice,
                limit=max(page_size, 15),
            )
            matching_dishes = [
                {
                    "id": d.id,
                    "restaurant_id": r.id,
                    "restaurant_name": r.name,
                    "restaurant_cuisine": r.cuisine,
                    "restaurant_city": r.city,
                    "name": d.name,
                    "veg_type": d.veg_type,
                    "jain_friendly": d.jain_friendly,
                    "spice_level": d.spice_level,
                    "allergens": d.allergens or [],
                    "price": d.price,
                    "prep_minutes": d.prep_minutes,
                    "rating": float(d.rating),
                    "is_available": r.is_open,
                }
                for d, r in matched_pairs
            ]
            seen_rests: dict[str, Any] = {}
            for _, r in matched_pairs:
                if r.id not in seen_rests:
                    seen_rests[r.id] = RestaurantResponse.from_orm_with_eta(
                        r,
                        eta=calculate_delivery_eta(
                            prep_minutes=DEFAULT_PREP_MINUTES,
                            restaurant_lat=r.lat,
                            restaurant_lng=r.lng,
                            user_lat=user.profile.lat if user.profile else None,
                            user_lng=user.profile.lng if user.profile else None,
                            user_city=(user.profile.city if user.profile else None) or r.city,
                        ),
                    ).model_dump(mode="json")
            items = list(seen_rests.values())[:page_size]
            return {
                "items": items,
                "matching_dishes": matching_dishes,
                "total": len(seen_rests),
                "total_dishes": len(matching_dishes),
                "page": page,
                "page_size": page_size,
                "total_pages": 1 if items else 0,
            }

        rows, total = repo.list_restaurants(
            city=city,
            cuisine=cuisine,
            veg_available=veg_available,
            price_band=price_band,
            min_rating=min_rating,
            is_open=is_open,
            q=query,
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
                    user_lat=user.profile.lat if user.profile else None,
                    user_lng=user.profile.lng if user.profile else None,
                    user_city=(user.profile.city if user.profile else None) or r.city,
                ),
            ).model_dump(mode="json")
            for r in rows
        ]
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": total_pages,
        }


@mcp.tool()
def get_menu(
    restaurant_id: str = Field(description="Restaurant ID (e.g. R001)"),
    veg_type: str | None = Field(default=None, description="Filter: veg, egg, or nonveg"),
    jain_friendly: bool | None = Field(default=None, description="Filter Jain-friendly dishes"),
    exclude_allergens: list[str] | None = Field(default=None, description="Allergens to exclude"),
    max_price: int | None = Field(default=None, gt=0, description="Maximum dish price in INR"),
    min_spice: int | None = Field(default=None, ge=0, le=5, description="Minimum spice level (0-5)"),
    max_spice: int | None = Field(default=None, ge=0, le=5, description="Maximum spice level (0-5)"),
    page: int = Field(default=1, ge=1, description="Page number"),
    page_size: int = Field(default=25, ge=1, le=50, description="Items per page"),
) -> dict[str, Any]:
    """Retrieve a restaurant's menu with dietary, allergen, price, and spice filters."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        repo = RestaurantRepository(db)
        restaurant = repo.get_by_id(restaurant_id)
        if restaurant is None:
            return {"error": f"Restaurant '{restaurant_id}' not found", "status_code": 404}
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
        items = [
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": d.allergens or [],
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "rating": float(d.rating),
                "is_available": restaurant.is_open,
                "eta": calculate_delivery_eta(
                    prep_minutes=d.prep_minutes,
                    restaurant_lat=restaurant.lat,
                    restaurant_lng=restaurant.lng,
                    user_lat=user.profile.lat if user.profile else None,
                    user_lng=user.profile.lng if user.profile else None,
                    user_city=(user.profile.city if user.profile else None) or restaurant.city,
                ).model_dump(mode="json"),
            }
            for d in dishes
        ]
        return {
            "restaurant": RestaurantResponse.from_orm_with_eta(restaurant).model_dump(mode="json"),
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
        }


@mcp.tool()
def add_to_cart(
    dish_id: str = Field(description="Dish ID to add (e.g. D0001)"),
    quantity: int = Field(default=1, gt=0, le=50, description="Quantity (1-50)"),
) -> dict[str, Any]:
    """Add a dish to the authenticated user's cart with server-side guardrails."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        try:
            cart = CartService(db).add_item(
                user, AddCartItemRequest(dish_id=dish_id, quantity=quantity)
            )
            return cart.model_dump(mode="json")
        except HTTPException as exc:
            return _http_exc_to_error(exc)


@mcp.tool()
def view_cart() -> dict[str, Any]:
    """View the authenticated user's current active cart."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        return CartService(db).get_cart(user).model_dump(mode="json")


@mcp.tool()
def preview_order(
    delivery_address: str | None = Field(default=None, description="Optional delivery address override"),
) -> dict[str, Any]:
    """Preview the active cart, validate constraints, and issue a confirmation token."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        try:
            preview = OrderService(db).preview_order(
                user, OrderPreviewRequest(delivery_address=delivery_address)
            )
            return preview.model_dump(mode="json")
        except HTTPException as exc:
            return _http_exc_to_error(exc)


@mcp.tool()
def place_order(
    confirmation_token: str = Field(description="Confirmation token from preview_order"),
    delivery_address: str | None = Field(default=None, description="Delivery address"),
    confirm_high_value: bool = Field(
        default=False,
        description="Must be true for orders exceeding ₹2,000",
    ),
) -> dict[str, Any]:
    """Place an order using a valid confirmation token from preview_order."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        try:
            order = OrderService(db).place_order(
                user,
                PlaceOrderRequest(
                    confirmation_token=confirmation_token,
                    delivery_address=delivery_address,
                    confirm_high_value=confirm_high_value,
                ),
            )
            return {
                "order_id": str(order.id),
                "status": order.status,
                "restaurant_id": order.restaurant_id,
                "total_amount": order.total_amount,
                "estimated_delivery_minutes": order.estimated_delivery_minutes,
                "delivery_address": order.delivery_address,
                "placed_at": order.placed_at.isoformat(),
            }
        except HTTPException as exc:
            return _http_exc_to_error(exc)


@mcp.tool()
def track_order(
    order_id: str = Field(description="Order UUID to track"),
) -> dict[str, Any]:
    """Track an order belonging to the authenticated user."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        try:
            oid = uuid.UUID(order_id)
        except ValueError:
            return {"error": "Invalid order_id UUID", "status_code": 400}
        try:
            order = OrderService(db).get_order(user, oid)
            return {
                "order_id": str(order.id),
                "status": order.status,
                "restaurant_id": order.restaurant_id,
                "total_amount": order.total_amount,
                "estimated_delivery_minutes": order.estimated_delivery_minutes,
                "placed_at": order.placed_at.isoformat(),
                "accepted_at": order.accepted_at.isoformat() if order.accepted_at else None,
                "preparing_at": order.preparing_at.isoformat() if order.preparing_at else None,
                "out_for_delivery_at": order.out_for_delivery_at.isoformat() if order.out_for_delivery_at else None,
                "delivered_at": order.delivered_at.isoformat() if order.delivered_at else None,
                "cancelled_at": order.cancelled_at.isoformat() if order.cancelled_at else None,
                "items": [
                    {
                        "dish_id": i.dish_id,
                        "dish_name": i.dish_name_snapshot,
                        "unit_price": i.unit_price,
                        "quantity": i.quantity,
                    }
                    for i in order.items
                ],
            }
        except HTTPException as exc:
            return _http_exc_to_error(exc)


@mcp.tool()
def cancel_order(
    order_id: str = Field(description="Order UUID to cancel"),
    reason: str = Field(default="Cancelled by user", description="Cancellation reason"),
) -> dict[str, Any]:
    """Cancel an eligible order (PLACED or ACCEPTED) belonging to the user."""
    with _get_db_session() as db:
        user = _get_authenticated_user(db)
        try:
            oid = uuid.UUID(order_id)
        except ValueError:
            return {"error": "Invalid order_id UUID", "status_code": 400}
        try:
            order = OrderService(db).cancel_order(
                user, oid, CancelOrderRequest(reason=reason)
            )
            return {
                "order_id": str(order.id),
                "status": order.status,
                "cancellation_reason": order.cancellation_reason,
                "cancelled_at": order.cancelled_at.isoformat() if order.cancelled_at else None,
            }
        except HTTPException as exc:
            return _http_exc_to_error(exc)

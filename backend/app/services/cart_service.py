"""Cart management business logic."""

from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.cart import Cart, CartItem
from app.models.dish import Dish
from app.models.user import User
from app.repositories.cart_repository import CartRepository
from app.schemas.cart import (
    AddCartItemRequest,
    CartItemResponse,
    CartResponse,
    UpdateCartItemRequest,
)
from app.services.guardrails import (
    validate_dish_against_profile,
    validate_restaurant_open,
)


def _to_cart_response(cart: Cart) -> CartResponse:
    items: list[CartItemResponse] = []
    total_amount = Decimal("0.00")
    total_items = 0
    for item in cart.items:
        unit_price = Decimal(item.dish.price)
        subtotal = unit_price * item.quantity
        total_amount += subtotal
        total_items += item.quantity
        items.append(
            CartItemResponse(
                id=item.id,
                dish_id=item.dish_id,
                dish_name=item.dish.name,
                unit_price=unit_price,
                quantity=item.quantity,
                subtotal=subtotal,
            )
        )
    return CartResponse(
        id=cart.id,
        restaurant_id=cart.restaurant_id,
        restaurant_name=cart.restaurant.name if cart.restaurant else None,
        status=cart.status,
        items=items,
        total_items=total_items,
        total_amount=total_amount,
    )


class CartService:
    """Service for managing user carts with server-side guardrails."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CartRepository(db)

    def get_cart(self, user: User) -> CartResponse:
        cart = self.repo.get_or_create_active_cart(user.id)
        self.db.commit()
        cart = self.repo.get_active_cart(user.id)
        assert cart is not None
        return _to_cart_response(cart)

    def add_item(self, user: User, payload: AddCartItemRequest) -> CartResponse:
        dish = self.db.get(Dish, payload.dish_id)
        if dish is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Dish '{payload.dish_id}' not found",
            )
        restaurant = validate_restaurant_open(dish.restaurant)
        validate_dish_against_profile(dish, user.profile)

        cart = self.repo.get_or_create_active_cart(user.id)
        if cart.restaurant_id is not None and cart.restaurant_id != restaurant.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cart already contains items from another restaurant. Clear cart first.",
            )
        cart.restaurant_id = restaurant.id

        existing = next(
            (i for i in cart.items if i.dish_id == dish.id),
            None,
        )
        if existing is not None:
            existing.quantity += payload.quantity
        else:
            self.db.add(
                CartItem(cart_id=cart.id, dish_id=dish.id, quantity=payload.quantity)
            )

        self.db.commit()
        self.db.expire_all()
        refreshed = self.repo.get_active_cart(user.id)
        assert refreshed is not None
        return _to_cart_response(refreshed)

    def update_item(
        self, user: User, item_id: uuid.UUID, payload: UpdateCartItemRequest
    ) -> CartResponse:
        item = self.repo.get_cart_item(item_id, user.id)
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Cart item not found",
            )
        item.quantity = payload.quantity
        self.db.commit()
        self.db.expire_all()
        refreshed = self.repo.get_active_cart(user.id)
        assert refreshed is not None
        return _to_cart_response(refreshed)

    def remove_item(self, user: User, item_id: uuid.UUID) -> CartResponse:
        item = self.repo.get_cart_item(item_id, user.id)
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Cart item not found",
            )
        cart = item.cart
        self.db.delete(item)
        self.db.flush()
        if not cart.items:
            cart.restaurant_id = None
        self.db.commit()
        self.db.expire_all()
        refreshed = self.repo.get_active_cart(user.id)
        assert refreshed is not None
        return _to_cart_response(refreshed)

    def clear_cart(self, user: User) -> CartResponse:
        cart = self.repo.get_or_create_active_cart(user.id)
        for item in list(cart.items):
            self.db.delete(item)
        cart.restaurant_id = None
        self.db.commit()
        self.db.expire_all()
        refreshed = self.repo.get_active_cart(user.id)
        assert refreshed is not None
        return _to_cart_response(refreshed)

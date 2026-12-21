"""Repository for Cart and CartItem database operations."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.cart import Cart, CartItem


class CartRepository:
    """Data access layer for user shopping carts."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_active_cart(self, user_id: uuid.UUID) -> Cart | None:
        stmt = (
            select(Cart)
            .options(
                joinedload(Cart.restaurant),
                joinedload(Cart.items).joinedload(CartItem.dish),
            )
            .where(Cart.user_id == user_id, Cart.status == "active")
        )
        return self.db.scalar(stmt)

    def get_or_create_active_cart(self, user_id: uuid.UUID) -> Cart:
        cart = self.get_active_cart(user_id)
        if cart is None:
            cart = Cart(user_id=user_id, status="active")
            self.db.add(cart)
            self.db.flush()
        return cart

    def get_cart_item(self, item_id: uuid.UUID, user_id: uuid.UUID) -> CartItem | None:
        stmt = (
            select(CartItem)
            .join(Cart, CartItem.cart_id == Cart.id)
            .options(joinedload(CartItem.dish), joinedload(CartItem.cart))
            .where(
                CartItem.id == item_id,
                Cart.user_id == user_id,
                Cart.status == "active",
            )
        )
        return self.db.scalar(stmt)

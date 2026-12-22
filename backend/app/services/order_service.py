"""Order preview, atomic confirmation, placement, tracking, and cancellation."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.models.order import Order, OrderConfirmation, OrderItem
from app.models.user import User
from app.repositories.cart_repository import CartRepository
from app.schemas.order import (
    CancelOrderRequest,
    OrderPreviewItem,
    OrderPreviewRequest,
    OrderPreviewResponse,
    PlaceOrderRequest,
)
from app.services.eta_service import calculate_delivery_eta
from app.services.guardrails import (
    validate_dish_against_profile,
    validate_restaurant_open,
)
from app.services.order_lifecycle import cancel_order_entity

CONFIRMATION_TTL_MINUTES = 10
HIGH_VALUE_THRESHOLD = Decimal("2000")


def hash_confirmation_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of a confirmation token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def compute_cart_snapshot_hash(
    restaurant_id: str, items: list[OrderPreviewItem]
) -> str:
    """Compute a deterministic SHA-256 hash of restaurant, dishes, quantities, and prices."""
    parts = [restaurant_id] + [
        f"{i.dish_id}:{i.quantity}:{int(i.unit_price)}"
        for i in sorted(items, key=lambda x: x.dish_id)
    ]
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


class OrderService:
    """Business logic for order preview, confirmation, placement, and tracking."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.cart_repo = CartRepository(db)

    def _validate_cart_for_order(self, user: User) -> tuple:
        cart = self.cart_repo.get_active_cart(user.id)
        if cart is None or not cart.items or cart.restaurant_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Active cart is empty",
            )
        restaurant = validate_restaurant_open(cart.restaurant)

        preview_items: list[OrderPreviewItem] = []
        subtotal = Decimal("0.00")
        max_prep = 0
        for item in cart.items:
            validate_dish_against_profile(item.dish, user.profile)
            unit_price = Decimal(item.dish.price)
            line_total = unit_price * item.quantity
            subtotal += line_total
            max_prep = max(max_prep, item.dish.prep_minutes)
            preview_items.append(
                OrderPreviewItem(
                    dish_id=item.dish_id,
                    dish_name=item.dish.name,
                    unit_price=unit_price,
                    quantity=item.quantity,
                    subtotal=line_total,
                )
            )

        if (
            user.profile is not None
            and user.profile.default_budget is not None
            and subtotal > Decimal(user.profile.default_budget)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Order total ₹{subtotal} exceeds your budget of ₹{user.profile.default_budget}",
            )

        eta = calculate_delivery_eta(
            prep_minutes=max_prep,
            restaurant_lat=restaurant.lat,
            restaurant_lng=restaurant.lng,
            user_lat=user.profile.lat if user.profile else None,
            user_lng=user.profile.lng if user.profile else None,
            user_city=user.profile.city if user.profile else restaurant.city,
        )
        return cart, restaurant, preview_items, subtotal, eta

    def preview_order(
        self, user: User, payload: OrderPreviewRequest
    ) -> OrderPreviewResponse:
        cart, restaurant, items, subtotal, eta = self._validate_cart_for_order(user)

        raw_token = secrets.token_urlsafe(32)
        token_hash = hash_confirmation_token(raw_token)
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=CONFIRMATION_TTL_MINUTES
        )
        requires_high_value = subtotal > HIGH_VALUE_THRESHOLD

        conf = OrderConfirmation(
            confirmation_token=token_hash,
            user_id=user.id,
            cart_id=cart.id,
            expires_at=expires_at,
            is_consumed=False,
            requires_high_value_ack=requires_high_value,
            cart_snapshot_hash=compute_cart_snapshot_hash(restaurant.id, items),
        )
        self.db.add(conf)
        self.db.commit()

        return OrderPreviewResponse(
            cart_id=cart.id,
            restaurant_id=restaurant.id,
            restaurant_name=restaurant.name,
            items=items,
            subtotal=subtotal,
            total_amount=subtotal,
            eta=eta,
            requires_high_value_ack=requires_high_value,
            confirmation_token=raw_token,
            confirmation_expires_at=expires_at,
        )

    def _get_order_by_idempotency(
        self, user_id: uuid.UUID, idempotency_key: str
    ) -> Order | None:
        return self.db.scalar(
            select(Order)
            .options(joinedload(Order.items))
            .where(
                Order.user_id == user_id,
                Order.idempotency_key == idempotency_key,
            )
        )

    def place_order(self, user: User, payload: PlaceOrderRequest) -> Order:
        if payload.idempotency_key:
            existing_order = self._get_order_by_idempotency(
                user.id, payload.idempotency_key
            )
            if existing_order is not None:
                if (
                    payload.delivery_address
                    and existing_order.delivery_address != payload.delivery_address
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Idempotency-Key cannot be reused with a different delivery address",
                    )
                return existing_order

        token_hash = hash_confirmation_token(payload.confirmation_token)
        now = datetime.now(timezone.utc)

        # Atomic single-use confirmation consumption
        upd = (
            update(OrderConfirmation)
            .where(
                OrderConfirmation.confirmation_token == token_hash,
                OrderConfirmation.user_id == user.id,
                OrderConfirmation.is_consumed.is_(False),
                OrderConfirmation.expires_at > now,
            )
            .values(is_consumed=True, consumed_at=now)
        )
        result = self.db.execute(upd)
        if result.rowcount == 0:
            self.db.rollback()
            if payload.idempotency_key:
                concurrent_order = self._get_order_by_idempotency(
                    user.id, payload.idempotency_key
                )
                if concurrent_order is not None:
                    return concurrent_order
            existing = self.db.scalar(
                select(OrderConfirmation).where(
                    OrderConfirmation.confirmation_token == token_hash
                )
            )
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid confirmation token",
                )
            if existing.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Confirmation token does not belong to this user",
                )
            if existing.is_consumed:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Confirmation token has already been consumed",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Confirmation token has expired",
            )

        conf = self.db.scalar(
            select(OrderConfirmation).where(
                OrderConfirmation.confirmation_token == token_hash
            )
        )
        assert conf is not None

        cart, restaurant, items, subtotal, eta = self._validate_cart_for_order(user)

        current_snapshot_hash = compute_cart_snapshot_hash(restaurant.id, items)
        if conf.cart_snapshot_hash and conf.cart_snapshot_hash != current_snapshot_hash:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cart contents or dish prices have changed since preview. Please preview again.",
            )

        current_snapshot_hash = compute_cart_snapshot_hash(restaurant.id, items)
        if conf.cart_snapshot_hash and conf.cart_snapshot_hash != current_snapshot_hash:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cart contents or dish prices have changed since preview. Please preview again.",
            )

        if conf.requires_high_value_ack and not payload.confirm_high_value:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Orders exceeding ₹2,000 require explicit confirm_high_value=true",
            )

        address = (
            payload.delivery_address
            or (user.profile.address if user.profile else None)
            or (f"{user.profile.city} (default)" if user.profile and user.profile.city else None)
        )
        if not address:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Delivery address is required",
            )

        order = Order(
            user_id=user.id,
            restaurant_id=restaurant.id,
            status="PLACED",
            total_amount=int(subtotal),
            estimated_delivery_minutes=eta.total_eta_minutes,
            delivery_address=address,
            idempotency_key=payload.idempotency_key,
            placed_at=now,
        )
        self.db.add(order)
        self.db.flush()

        for item in items:
            self.db.add(
                OrderItem(
                    order_id=order.id,
                    dish_id=item.dish_id,
                    dish_name_snapshot=item.dish_name,
                    unit_price=int(item.unit_price),
                    quantity=item.quantity,
                )
            )

        conf.order_id = order.id
        cart.status = "checked_out"
        self.db.commit()
        return self.get_order(user, order.id)

    def list_orders(self, user: User) -> list[Order]:
        stmt = (
            select(Order)
            .options(joinedload(Order.items))
            .where(Order.user_id == user.id)
            .order_by(Order.placed_at.desc())
        )
        return list(self.db.scalars(stmt).unique().all())

    def get_order(self, user: User, order_id: uuid.UUID) -> Order:
        stmt = (
            select(Order)
            .options(joinedload(Order.items))
            .where(Order.id == order_id, Order.user_id == user.id)
        )
        order = self.db.scalar(stmt)
        if order is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Order not found",
            )
        return order

    def cancel_order(
        self, user: User, order_id: uuid.UUID, payload: CancelOrderRequest
    ) -> Order:
        order = self.get_order(user, order_id)
        return cancel_order_entity(self.db, order, payload.reason)

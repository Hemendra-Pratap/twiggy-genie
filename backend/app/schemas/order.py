"""Pydantic v2 schemas for Order preview, placement, tracking, and cancellation."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.restaurant import DeliveryETAResponse


class OrderPreviewRequest(BaseModel):
    delivery_address: str | None = Field(default=None, max_length=500)


class OrderPreviewItem(BaseModel):
    dish_id: str
    dish_name: str
    unit_price: Decimal
    quantity: int
    subtotal: Decimal


class OrderPreviewResponse(BaseModel):
    cart_id: uuid.UUID
    restaurant_id: str
    restaurant_name: str
    items: list[OrderPreviewItem]
    subtotal: Decimal
    total_amount: Decimal
    eta: DeliveryETAResponse
    requires_high_value_ack: bool
    confirmation_token: str
    confirmation_expires_at: datetime


class PlaceOrderRequest(BaseModel):
    confirmation_token: str = Field(min_length=10, max_length=256)
    delivery_address: str | None = Field(default=None, max_length=500)
    confirm_high_value: bool = False
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=128)


class CancelOrderRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    dish_id: str | None
    dish_name_snapshot: str
    unit_price: int
    quantity: int


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    restaurant_id: str | None
    status: str
    total_amount: int
    estimated_delivery_minutes: int | None
    delivery_address: str
    cancellation_reason: str | None = None
    placed_at: datetime
    accepted_at: datetime | None = None
    preparing_at: datetime | None = None
    out_for_delivery_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None
    items: list[OrderItemResponse] = Field(default_factory=list)


class OrderTrackingResponse(BaseModel):
    order_id: uuid.UUID
    status: str
    estimated_delivery_minutes: int | None
    placed_at: datetime
    accepted_at: datetime | None = None
    preparing_at: datetime | None = None
    out_for_delivery_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None

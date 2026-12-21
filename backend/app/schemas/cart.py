"""Pydantic v2 schemas for Cart and CartItem endpoints."""

from __future__ import annotations

import uuid
from decimal import Decimal

from pydantic import BaseModel, Field


class AddCartItemRequest(BaseModel):
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, gt=0, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(gt=0, le=50)


class CartItemResponse(BaseModel):
    id: uuid.UUID
    dish_id: str
    dish_name: str
    unit_price: Decimal
    quantity: int
    subtotal: Decimal


class CartResponse(BaseModel):
    id: uuid.UUID
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    status: str
    items: list[CartItemResponse] = Field(default_factory=list)
    total_items: int
    total_amount: Decimal

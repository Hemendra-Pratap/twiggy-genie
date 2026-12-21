"""Order preview, placement, tracking, and cancellation API routes (/api/v1/orders)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.order import (
    CancelOrderRequest,
    OrderPreviewRequest,
    OrderPreviewResponse,
    OrderResponse,
    OrderTrackingResponse,
    PlaceOrderRequest,
)
from app.services.order_service import OrderService

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/preview", response_model=OrderPreviewResponse)
def preview_order(
    payload: OrderPreviewRequest = OrderPreviewRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderPreviewResponse:
    """Preview the active cart, validate constraints, and issue a confirmation token."""
    return OrderService(db).preview_order(current_user, payload)


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def place_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    """Place an order after atomically consuming a valid confirmation token."""
    order = OrderService(db).place_order(current_user, payload)
    return OrderResponse.model_validate(order)


@router.get("", response_model=list[OrderResponse])
def list_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[OrderResponse]:
    """List all orders belonging to the authenticated user."""
    orders = OrderService(db).list_orders(current_user)
    return [OrderResponse.model_validate(o) for o in orders]


@router.get("/{order_id}", response_model=OrderResponse)
def get_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    """Get a single order belonging to the authenticated user."""
    order = OrderService(db).get_order(current_user, order_id)
    return OrderResponse.model_validate(order)


@router.get("/{order_id}/track", response_model=OrderTrackingResponse)
def track_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderTrackingResponse:
    """Track lifecycle status and timestamps for an order."""
    order = OrderService(db).get_order(current_user, order_id)
    return OrderTrackingResponse(
        order_id=order.id,
        status=order.status,
        estimated_delivery_minutes=order.estimated_delivery_minutes,
        placed_at=order.placed_at,
        accepted_at=order.accepted_at,
        preparing_at=order.preparing_at,
        out_for_delivery_at=order.out_for_delivery_at,
        delivered_at=order.delivered_at,
        cancelled_at=order.cancelled_at,
    )


@router.post("/{order_id}/cancel", response_model=OrderResponse)
def cancel_order(
    order_id: uuid.UUID,
    payload: CancelOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    """Cancel an eligible order (PLACED or ACCEPTED)."""
    order = OrderService(db).cancel_order(current_user, order_id, payload)
    return OrderResponse.model_validate(order)

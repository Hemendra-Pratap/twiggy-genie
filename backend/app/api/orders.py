"""Order preview, placement, tracking, and cancellation API routes (/api/v1/orders)."""

from __future__ import annotations

import asyncio
import json
import uuid

from fastapi import APIRouter, Depends, Header, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.rate_limit import rate_limit_dependency
from app.database.session import SessionLocal, get_db
from app.models.order import Order
from app.models.user import User
from app.schemas.order import (
    CancelOrderRequest,
    OrderPreviewRequest,
    OrderPreviewResponse,
    OrderResponse,
    OrderTrackingResponse,
    PlaceOrderRequest,
)
from app.services.order_lifecycle import advance_order_status
from app.services.order_service import OrderService

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post(
    "/preview",
    response_model=OrderPreviewResponse,
    dependencies=[Depends(rate_limit_dependency("order_preview", "rate_limit_order_per_minute"))],
)
def preview_order(
    payload: OrderPreviewRequest = OrderPreviewRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderPreviewResponse:
    """Preview the active cart, validate constraints, and issue a confirmation token."""
    return OrderService(db).preview_order(current_user, payload)


@router.post(
    "",
    response_model=OrderResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("order_place", "rate_limit_order_per_minute"))],
)
def place_order(
    payload: PlaceOrderRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    """Place an order after atomically consuming a valid confirmation token."""
    if idempotency_key and not payload.idempotency_key:
        payload = payload.model_copy(update={"idempotency_key": idempotency_key})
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


@router.post("/{order_id}/advance", response_model=OrderResponse)
def advance_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    """Advance an order to its next lifecycle stage for live tracking."""
    order = OrderService(db).get_order(current_user, order_id)
    updated = advance_order_status(db, order)
    return OrderResponse.model_validate(updated)


@router.get("/{order_id}/stream")
async def stream_order_tracking(
    order_id: uuid.UUID,
    request: Request,
    poll_interval: float = Query(default=1.5, ge=0.05, le=10.0),
    max_events: int = Query(default=30, ge=1, le=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Stream live order status updates over SSE for the authenticated owner."""
    initial_order = OrderService(db).get_order(current_user, order_id)

    def _serialize_tracking(o: Order) -> dict:
        return OrderTrackingResponse(
            order_id=o.id,
            status=o.status,
            estimated_delivery_minutes=o.estimated_delivery_minutes,
            placed_at=o.placed_at,
            accepted_at=o.accepted_at,
            preparing_at=o.preparing_at,
            out_for_delivery_at=o.out_for_delivery_at,
            delivered_at=o.delivered_at,
            cancelled_at=o.cancelled_at,
        ).model_dump(mode="json")

    initial_payload = _serialize_tracking(initial_order)
    terminal_statuses = {"DELIVERED", "CANCELLED"}

    async def _event_stream():
        last_status = initial_payload["status"]
        yield f"event: order_status\ndata: {json.dumps(initial_payload)}\n\n"
        if last_status in terminal_statuses:
            return

        for _ in range(max_events - 1):
            await asyncio.sleep(poll_interval)
            if await request.is_disconnected():
                break
            with SessionLocal() as poll_db:
                latest = poll_db.get(Order, order_id)
                if latest is None or latest.user_id != current_user.id:
                    break
                if latest.status != last_status:
                    last_status = latest.status
                    payload = _serialize_tracking(latest)
                    yield f"event: order_status\ndata: {json.dumps(payload)}\n\n"
                    if last_status in terminal_statuses:
                        break

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

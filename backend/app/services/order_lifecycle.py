"""Deterministic order lifecycle simulator and state transition rules."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.order import Order

VALID_TRANSITIONS: dict[str, str] = {
    "PLACED": "ACCEPTED",
    "ACCEPTED": "PREPARING",
    "PREPARING": "OUT_FOR_DELIVERY",
    "OUT_FOR_DELIVERY": "DELIVERED",
}

CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED"}

TIMESTAMP_FIELD_BY_STATUS: dict[str, str] = {
    "ACCEPTED": "accepted_at",
    "PREPARING": "preparing_at",
    "OUT_FOR_DELIVERY": "out_for_delivery_at",
    "DELIVERED": "delivered_at",
}


def advance_order_status(db: Session, order: Order) -> Order:
    """Advance an order deterministically to its next lifecycle state."""
    next_status = VALID_TRANSITIONS.get(order.status)
    if next_status is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Order in status '{order.status}' cannot be advanced further",
        )
    now = datetime.now(timezone.utc)
    order.status = next_status
    ts_field = TIMESTAMP_FIELD_BY_STATUS[next_status]
    setattr(order, ts_field, now)
    db.commit()
    db.refresh(order)
    return order


def cancel_order_entity(db: Session, order: Order, reason: str) -> Order:
    """Cancel an order if it is in an eligible state."""
    if order.status not in CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Order in status '{order.status}' cannot be cancelled",
        )
    order.status = "CANCELLED"
    order.cancellation_reason = reason
    order.cancelled_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)
    return order

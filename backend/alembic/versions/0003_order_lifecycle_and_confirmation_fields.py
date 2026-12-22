"""Add order lifecycle timestamps, cancellation_reason, and high-value confirmation flag.

Revision ID: 0003_order_lifecycle_and_confirmation_fields
Revises: 0002_add_user_profile_full_name
Create Date: 2026-12-21
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003_order_lifecycle_and_confirmation_fields"
down_revision: Union[str, None] = "0002_add_user_profile_full_name"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint(op.f("ck_orders_order_status_valid"), "orders", type_="check")
    op.create_check_constraint(
        op.f("ck_orders_order_status_valid"),
        "orders",
        "status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')",
    )
    op.add_column("orders", sa.Column("cancellation_reason", sa.Text(), nullable=True))
    op.add_column(
        "orders",
        sa.Column(
            "placed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.add_column("orders", sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("preparing_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "orders", sa.Column("out_for_delivery_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("orders", sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "order_confirmations",
        sa.Column(
            "requires_high_value_ack",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("order_confirmations", "requires_high_value_ack")
    op.drop_column("orders", "cancelled_at")
    op.drop_column("orders", "delivered_at")
    op.drop_column("orders", "out_for_delivery_at")
    op.drop_column("orders", "preparing_at")
    op.drop_column("orders", "accepted_at")
    op.drop_column("orders", "placed_at")
    op.drop_column("orders", "cancellation_reason")
    op.drop_constraint(op.f("ck_orders_order_status_valid"), "orders", type_="check")
    op.create_check_constraint(
        op.f("ck_orders_order_status_valid"),
        "orders",
        "status IN ('pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')",
    )

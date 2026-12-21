"""Add cart_snapshot_hash to order_confirmations.

Revision ID: 0004_add_confirmation_snapshot_hash
Revises: 0003_order_lifecycle_and_confirmation_fields
Create Date: 2026-12-21
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004_add_confirmation_snapshot_hash"
down_revision: Union[str, None] = "0003_order_lifecycle_and_confirmation_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "order_confirmations",
        sa.Column("cart_snapshot_hash", sa.String(length=64), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("order_confirmations", "cart_snapshot_hash")

"""Add dietary_preference_valid check constraint including everything.

Revision ID: 0007_add_dietary_preference_constraint
Revises: 0006_add_order_idempotency_key
Create Date: 2026-12-24
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0007_add_dietary_preference_constraint"
down_revision: Union[str, None] = "0006_add_order_idempotency_key"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_check_constraint(
        op.f("ck_user_profiles_dietary_preference_valid"),
        "user_profiles",
        "dietary_preference IS NULL OR dietary_preference IN ('veg', 'jain', 'eggetarian', 'nonveg', 'everything')",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_user_profiles_dietary_preference_valid"),
        "user_profiles",
        type_="check",
    )

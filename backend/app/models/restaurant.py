"""Restaurant SQLAlchemy 2.0 model."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Double,
    Index,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.cart import Cart
    from app.models.dish import Dish
    from app.models.order import Order


class Restaurant(Base):
    """Dataset-derived restaurant entity with application timestamps."""

    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("price_band BETWEEN 1 AND 4", name="price_band_range"),
        CheckConstraint("rating >= 0 AND rating <= 5", name="rating_range"),
        Index("ix_restaurants_city_cuisine", "city", "cuisine"),
        Index("ix_restaurants_city_is_open", "city", "is_open"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    city: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    cuisine: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    lat: Mapped[float] = mapped_column(Double, nullable=False)
    lng: Mapped[float] = mapped_column(Double, nullable=False)
    rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), nullable=False)
    open_hours: Mapped[str] = mapped_column(String(64), nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, index=True)
    price_band: Mapped[int] = mapped_column(SmallInteger, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    dishes: Mapped[list[Dish]] = relationship(
        back_populates="restaurant", cascade="all, delete-orphan"
    )
    carts: Mapped[list[Cart]] = relationship(back_populates="restaurant")
    orders: Mapped[list[Order]] = relationship(back_populates="restaurant")

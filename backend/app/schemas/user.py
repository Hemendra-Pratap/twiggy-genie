"""Pydantic v2 schemas for User and UserProfile endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.auth import ALLOWED_DIETS


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str | None = None
    address: str | None = None
    city: str | None = None
    lat: float | None = None
    lng: float | None = None
    dietary_preference: str | None = None
    allergens: list[str] = Field(default_factory=list)
    default_budget: int | None = None
    updated_at: datetime


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    is_active: bool
    created_at: datetime
    profile: UserProfileResponse | None = None


class UserProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=64)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    dietary_preference: str | None = Field(default=None, max_length=32)
    allergens: list[str] | None = None
    default_budget: int | None = Field(default=None, gt=0)

    @field_validator("dietary_preference")
    @classmethod
    def validate_diet(cls, v: str | None) -> str | None:
        if v is not None and v not in ALLOWED_DIETS:
            raise ValueError(f"dietary_preference must be one of {sorted(ALLOWED_DIETS)}")
        return v

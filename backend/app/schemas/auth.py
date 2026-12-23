"""Pydantic v2 schemas for authentication and evaluation token endpoints."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

ALLOWED_DIETS = {"veg", "jain", "eggetarian", "nonveg", "everything"}


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=64)
    address: str | None = Field(default=None, max_length=500)
    dietary_preference: str | None = Field(default=None, max_length=32)
    allergens: list[str] = Field(default_factory=list)
    default_budget: int | None = Field(default=None, gt=0)

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one letter and one digit")
        return v

    @field_validator("dietary_preference")
    @classmethod
    def validate_diet(cls, v: str | None) -> str | None:
        if v is not None and v not in ALLOWED_DIETS:
            raise ValueError(f"dietary_preference must be one of {sorted(ALLOWED_DIETS)}")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class EvalTokenRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg", "everything"]
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(min_length=1, max_length=64)
    budget: int = Field(gt=0)


class EvalTokenResponse(BaseModel):
    token: str

"""Authentication and evaluation-token business logic."""

from __future__ import annotations

import secrets
import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import EvalTokenRequest, LoginRequest, RegisterRequest


class AuthService:
    """Service handling user registration, login, and eval token creation."""

    def __init__(self, db: Session) -> None:
        self.repo = UserRepository(db)

    def register(self, payload: RegisterRequest) -> User:
        if self.repo.get_by_email(payload.email) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already registered",
            )
        return self.repo.create_user_with_profile(
            email=payload.email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name,
            address=payload.address,
            city=payload.city,
            dietary_preference=payload.dietary_preference,
            allergens=payload.allergens,
            default_budget=payload.default_budget,
        )

    def login(self, payload: LoginRequest) -> str:
        user = self.repo.get_by_email(payload.email)
        if user is None or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Inactive user account",
            )
        return create_access_token(subject=str(user.id))

    def create_eval_token(self, payload: EvalTokenRequest) -> str:
        """Create a fresh isolated user + profile and return a signed JWT."""
        unique_email = f"eval-{uuid.uuid4().hex}@eval.twiggy.example"
        random_pw = secrets.token_urlsafe(24)
        user = self.repo.create_user_with_profile(
            email=unique_email,
            password_hash=hash_password(random_pw),
            city=payload.city,
            dietary_preference=payload.diet,
            allergens=payload.allergens,
            default_budget=payload.budget,
        )
        return create_access_token(subject=str(user.id))

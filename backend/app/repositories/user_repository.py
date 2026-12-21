"""Repository for User and UserProfile database operations."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.user import User, UserProfile


class UserRepository:
    """Data access layer for users and user profiles."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_email(self, email: str) -> User | None:
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(User.email == email.lower())
        )
        return self.db.scalar(stmt)

    def get_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(User.id == user_id)
        )
        return self.db.scalar(stmt)

    def create_user_with_profile(
        self,
        *,
        email: str,
        password_hash: str,
        full_name: str | None = None,
        address: str | None = None,
        city: str | None = None,
        dietary_preference: str | None = None,
        allergens: list[str] | None = None,
        default_budget: int | None = None,
    ) -> User:
        user = User(email=email.lower(), password_hash=password_hash)
        profile = UserProfile(
            user=user,
            full_name=full_name,
            address=address,
            city=city,
            dietary_preference=dietary_preference,
            allergens=allergens or [],
            default_budget=default_budget,
        )
        self.db.add_all([user, profile])
        self.db.commit()
        self.db.refresh(user)
        return user

    def update_profile(self, profile: UserProfile, updates: dict) -> UserProfile:
        for key, value in updates.items():
            setattr(profile, key, value)
        self.db.commit()
        self.db.refresh(profile)
        return profile

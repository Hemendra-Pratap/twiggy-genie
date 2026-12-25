"""User and profile management routes (/api/v1/users)."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.user import (
    UserProfileResponse,
    UserProfileUpdateRequest,
    UserResponse,
)
from app.services.preference_memory import get_user_preference_memory

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user and their profile."""
    return UserResponse.model_validate(current_user)


@router.patch("/me/profile", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    """Update the authenticated user's own profile."""
    if current_user.profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User profile not found",
        )
    updates = payload.model_dump(exclude_unset=True)
    updated = UserRepository(db).update_profile(current_user.profile, updates)
    return UserProfileResponse.model_validate(updated)


@router.get("/me/memory")
def get_my_preference_memory(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return user-scoped preference memory derived from profile and order history."""
    return get_user_preference_memory(db, current_user)

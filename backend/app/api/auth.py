"""Authentication API routes (/api/v1/auth)."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import rate_limit_dependency
from app.database.session import get_db
from app.schemas.auth import (
    EvalTokenRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
)
from app.schemas.user import UserResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_auth_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        max_age=settings.jwt_expire_minutes * 60,
        path="/",
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("auth_register", "rate_limit_auth_per_minute"))],
)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> UserResponse:
    """Register a new user and create their profile."""
    user = AuthService(db).register(payload)
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_dependency("auth_login", "rate_limit_auth_per_minute"))],
)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate a user, set HttpOnly cookie, and return Bearer JWT."""
    token = AuthService(db).login(payload)
    _set_auth_cookie(response, token)
    return TokenResponse(access_token=token)


@router.post("/demo", response_model=dict[str, str])
def demo_session(
    response: Response,
    payload: EvalTokenRequest = EvalTokenRequest(
        diet="veg", allergens=[], city="Bengaluru", budget=500
    ),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Create an isolated demo user session stored in an HttpOnly cookie."""
    token = AuthService(db).create_eval_token(payload)
    _set_auth_cookie(response, token)
    return {"status": "ok"}


@router.post("/logout", response_model=dict[str, str])
def logout(response: Response) -> dict[str, str]:
    """Clear the HttpOnly authentication cookie."""
    settings = get_settings()
    response.delete_cookie(
        key=settings.auth_cookie_name,
        path="/",
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
    )
    return {"status": "logged_out"}

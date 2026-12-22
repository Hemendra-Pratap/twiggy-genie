"""Mandatory competition evaluation token endpoint (/api/eval/token)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit_dependency
from app.database.session import get_db
from app.schemas.auth import EvalTokenRequest, EvalTokenResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/api/eval", tags=["eval"])


@router.post(
    "/token",
    response_model=EvalTokenResponse,
    dependencies=[Depends(rate_limit_dependency("eval_token", "rate_limit_auth_per_minute"))],
)
def issue_eval_token(
    payload: EvalTokenRequest,
    db: Session = Depends(get_db),
) -> EvalTokenResponse:
    """Create a fresh isolated user+profile and return a bearer token."""
    token = AuthService(db).create_eval_token(payload)
    return EvalTokenResponse(token=token)

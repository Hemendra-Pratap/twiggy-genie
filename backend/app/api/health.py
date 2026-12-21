"""Health-check API endpoint."""

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.config import get_settings
from app.database.session import check_database_connection

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database: str


@router.get("/health", response_model=HealthResponse)
def health_check() -> JSONResponse:
    """Check application and database health without exposing secrets."""
    settings = get_settings()
    try:
        check_database_connection()
        db_status = "connected"
        http_status = status.HTTP_200_OK
        overall = "ok"
    except Exception:
        db_status = "unavailable"
        http_status = status.HTTP_503_SERVICE_UNAVAILABLE
        overall = "degraded"

    payload = HealthResponse(
        status=overall,
        app_name=settings.app_name,
        environment=settings.app_env,
        database=db_status,
    )
    return JSONResponse(status_code=http_status, content=payload.model_dump())

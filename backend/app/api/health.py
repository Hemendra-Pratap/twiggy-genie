"""Health-check API endpoints for liveness, readiness, and uptime monitoring."""

import anyio
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.config import get_settings
from app.database.session import check_database_connection

router = APIRouter(tags=["health"])

READINESS_TIMEOUT_SECONDS = 3.0


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database: str


class ReadinessResponse(BaseModel):
    status: str
    backend: str
    database: str


class LivenessResponse(BaseModel):
    status: str
    backend: str


@router.get("/health", response_model=HealthResponse)
def health_check() -> JSONResponse:
    """Legacy summary health endpoint: check application and database connectivity."""
    settings = get_settings()
    try:
        check_database_connection(timeout_seconds=READINESS_TIMEOUT_SECONDS)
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


@router.get("/health/ready", response_model=ReadinessResponse)
async def readiness_check() -> JSONResponse:
    """Readiness probe: verify backend process and PostgreSQL SELECT 1 with timeout."""
    db_ok = False
    try:
        with anyio.move_on_after(READINESS_TIMEOUT_SECONDS) as scope:
            db_ok = await anyio.to_thread.run_sync(
                check_database_connection,
                READINESS_TIMEOUT_SECONDS,
                abandon_on_cancel=True,
            )
        if scope.cancelled_caught:
            db_ok = False
    except Exception:
        db_ok = False

    if db_ok:
        payload = ReadinessResponse(status="ok", backend="live", database="live")
        return JSONResponse(status_code=status.HTTP_200_OK, content=payload.model_dump())

    payload = ReadinessResponse(status="degraded", backend="live", database="down")
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload.model_dump(),
    )


@router.get("/health/live", response_model=LivenessResponse)
def liveness_check() -> LivenessResponse:
    """Liveness probe: confirm the FastAPI process is responsive without DB access."""
    return LivenessResponse(status="alive", backend="live")

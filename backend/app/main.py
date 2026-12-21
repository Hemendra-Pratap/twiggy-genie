"""FastAPI application entry point for Twiggy Genie."""

from fastapi import FastAPI

from app.api.health import router as health_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        debug=settings.debug,
        version="0.1.0",
    )
    app.include_router(health_router)
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()

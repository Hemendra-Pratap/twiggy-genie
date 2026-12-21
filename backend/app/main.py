"""FastAPI application entry point for Twiggy Genie."""

from fastapi import FastAPI

from app.api.auth import router as auth_router
from app.api.cart import router as cart_router
from app.api.eval import router as eval_router
from app.api.health import router as health_router
from app.api.orders import router as orders_router
from app.api.restaurants import router as restaurants_router
from app.api.users import router as users_router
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
    app.include_router(eval_router)
    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(users_router, prefix=settings.api_v1_prefix)
    app.include_router(restaurants_router, prefix=settings.api_v1_prefix)
    app.include_router(cart_router, prefix=settings.api_v1_prefix)
    app.include_router(orders_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()

"""FastAPI application entry point for Twiggy Genie."""

from contextlib import asynccontextmanager
import logging
import time
import uuid

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.agent import router as agent_router
from app.api.auth import router as auth_router
from app.api.cart import router as cart_router
from app.api.eval import router as eval_router
from app.api.health import router as health_router
from app.api.orders import router as orders_router
from app.api.public import router as public_router
from app.api.restaurants import dishes_router, router as restaurants_router
from app.api.users import router as users_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging_config import configure_logging, reset_request_id, set_request_id
from app.mcp.auth import MCPAuthMiddleware
from app.mcp.server import mcp, set_fastapi_app

logger = logging.getLogger("twiggy.http")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Manage MCP Streamable HTTP session manager lifecycle."""
    mcp.session_manager._has_started = False
    async with mcp.session_manager.run():
        yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    configure_logging()
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        debug=settings.debug,
        version="0.1.0",
        lifespan=lifespan,
    )
    register_exception_handlers(app)
    set_fastapi_app(app)
    app.include_router(health_router)
    app.include_router(public_router)
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    app.include_router(eval_router)
    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(users_router, prefix=settings.api_v1_prefix)
    app.include_router(restaurants_router, prefix=settings.api_v1_prefix)
    app.include_router(dishes_router, prefix=settings.api_v1_prefix)
    app.include_router(cart_router, prefix=settings.api_v1_prefix)
    app.include_router(orders_router, prefix=settings.api_v1_prefix)
    app.include_router(agent_router, prefix=settings.api_v1_prefix)

    mcp_asgi = MCPAuthMiddleware(mcp.streamable_http_app(), app)
    app.mount("/mcp", mcp_asgi)

    @app.middleware("http")
    async def request_context_and_mcp_path(request, call_next):
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:16]
        token = set_request_id(req_id)
        t0 = time.perf_counter()
        if request.scope["path"] == "/mcp":
            request.scope["path"] = "/mcp/"
        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = req_id
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)
            logger.info(
                "%s %s -> %s (%.2f ms)",
                request.method,
                request.url.path,
                response.status_code,
                duration_ms,
            )
            return response
        finally:
            reset_request_id(token)

    # Register CORSMiddleware last so it is outermost and handles OPTIONS preflights first.
    dev_origin_regex = (
        r"^https?://(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$"
        if settings.app_env == "development"
        else None
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=dev_origin_regex,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    return app


app = create_app()

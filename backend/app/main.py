"""FastAPI application entry point for Twiggy Genie."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.agent import router as agent_router
from app.api.auth import router as auth_router
from app.api.cart import router as cart_router
from app.api.eval import router as eval_router
from app.api.health import router as health_router
from app.api.orders import router as orders_router
from app.api.restaurants import router as restaurants_router
from app.api.users import router as users_router
from app.core.config import get_settings
from app.mcp.auth import MCPAuthMiddleware
from app.mcp.server import mcp, set_fastapi_app


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Manage MCP Streamable HTTP session manager lifecycle."""
    mcp.session_manager._has_started = False
    async with mcp.session_manager.run():
        yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        debug=settings.debug,
        version="0.1.0",
        lifespan=lifespan,
    )
    set_fastapi_app(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health_router)
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    app.include_router(eval_router)
    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(users_router, prefix=settings.api_v1_prefix)
    app.include_router(restaurants_router, prefix=settings.api_v1_prefix)
    app.include_router(cart_router, prefix=settings.api_v1_prefix)
    app.include_router(orders_router, prefix=settings.api_v1_prefix)
    app.include_router(agent_router, prefix=settings.api_v1_prefix)

    mcp_asgi = MCPAuthMiddleware(mcp.streamable_http_app(), app)
    app.mount("/mcp", mcp_asgi)

    @app.middleware("http")
    async def normalize_mcp_path(request, call_next):
        if request.scope["path"] == "/mcp":
            request.scope["path"] = "/mcp/"
        return await call_next(request)

    return app


app = create_app()

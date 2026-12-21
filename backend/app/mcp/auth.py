"""ASGI authentication middleware and per-request ContextVar for the MCP server."""

from __future__ import annotations

import uuid
from contextvars import ContextVar

import jwt
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.security import decode_access_token
from app.database.session import get_db
from app.repositories.user_repository import UserRepository

_current_user_id: ContextVar[uuid.UUID | None] = ContextVar(
    "mcp_current_user_id", default=None
)


def get_mcp_user_id() -> uuid.UUID:
    """Return the authenticated user's UUID for the current MCP request."""
    uid = _current_user_id.get()
    if uid is None:
        raise PermissionError("Unauthenticated MCP request")
    return uid


class MCPAuthMiddleware:
    """Enforce Bearer JWT authentication at the /mcp HTTP boundary."""

    def __init__(self, app: ASGIApp, fastapi_app: ASGIApp) -> None:
        self.app = app
        self.fastapi_app = fastapi_app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in scope.get("headers", [])
        }
        auth_header = headers.get("authorization", "")
        if not auth_header.lower().startswith("bearer "):
            resp = JSONResponse(
                {"detail": "Missing or invalid authentication credentials"},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await resp(scope, receive, send)
            return

        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = decode_access_token(token)
            sub = payload.get("sub")
            if not sub:
                raise ValueError("Missing subject")
            user_id = uuid.UUID(sub)
        except (jwt.PyJWTError, ValueError):
            resp = JSONResponse(
                {"detail": "Invalid or expired token"},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await resp(scope, receive, send)
            return

        # Respect FastAPI dependency_overrides[get_db] if configured (e.g., in tests)
        overrides = getattr(self.fastapi_app, "dependency_overrides", {})
        db_provider = overrides.get(get_db, get_db)
        db_gen = db_provider()
        db = next(db_gen)
        try:
            user = UserRepository(db).get_by_id(user_id)
            if user is None:
                resp = JSONResponse(
                    {"detail": "User not found"},
                    status_code=401,
                    headers={"WWW-Authenticate": "Bearer"},
                )
                await resp(scope, receive, send)
                return
            if not user.is_active:
                resp = JSONResponse(
                    {"detail": "Inactive user account"},
                    status_code=403,
                )
                await resp(scope, receive, send)
                return
        finally:
            try:
                next(db_gen)
            except StopIteration:
                pass

        token_ctx = _current_user_id.set(user_id)
        try:
            await self.app(scope, receive, send)
        finally:
            _current_user_id.reset(token_ctx)

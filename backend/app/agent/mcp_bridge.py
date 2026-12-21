"""Authenticated MCP client bridge calling the /mcp Streamable HTTP endpoint."""

from __future__ import annotations

import asyncio
import json
from typing import Any

import anyio
import httpx


class MCPBridgeError(RuntimeError):
    """Raised when MCP communication fails."""


class MCPClientBridge:
    """Calls the Twiggy Genie /mcp server with the user's Bearer JWT."""

    def __init__(self, asgi_app: Any = None, base_url: str = "http://testserver") -> None:
        self.asgi_app = asgi_app
        self.base_url = base_url

    def _post_rpc(self, token: str, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params or {},
        }
        try:
            if self.asgi_app is not None:
                async def _do_async() -> httpx.Response:
                    async with httpx.AsyncClient(
                        transport=httpx.ASGITransport(app=self.asgi_app),
                        base_url=self.base_url,
                        timeout=20.0,
                    ) as client:
                        return await client.post("/mcp", headers=headers, json=payload)

                try:
                    resp = anyio.from_thread.run(_do_async)
                except RuntimeError:
                    resp = asyncio.run(_do_async())
            else:
                with httpx.Client(base_url=self.base_url, timeout=20.0) as client:
                    resp = client.post("/mcp", headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise MCPBridgeError(f"MCP transport error: {exc}") from exc

        if resp.status_code != 200:
            raise MCPBridgeError(f"MCP returned HTTP {resp.status_code}")

        ctype = resp.headers.get("content-type", "")
        if "text/event-stream" in ctype:
            for line in resp.text.splitlines():
                if line.startswith("data: "):
                    return json.loads(line[6:])
            raise MCPBridgeError("Empty SSE response from MCP server")
        return resp.json()

    def list_tools(self, token: str) -> list[dict[str, Any]]:
        rpc = self._post_rpc(token, "tools/list")
        tools = rpc.get("result", {}).get("tools", [])
        return [
            {
                "name": t["name"],
                "description": t.get("description", ""),
                "parameters": t.get("inputSchema", {"type": "object", "properties": {}}),
            }
            for t in tools
        ]

    def call_tool(self, token: str, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        rpc = self._post_rpc(
            token,
            "tools/call",
            {"name": name, "arguments": arguments},
        )
        if "error" in rpc:
            return {"error": rpc["error"].get("message", "MCP tool error")}
        result = rpc.get("result", {})
        if "structuredContent" in result and result["structuredContent"] is not None:
            return result["structuredContent"]
        content = result.get("content", [])
        if content and "text" in content[0]:
            try:
                return json.loads(content[0]["text"])
            except json.JSONDecodeError:
                return {"text": content[0]["text"]}
        return result

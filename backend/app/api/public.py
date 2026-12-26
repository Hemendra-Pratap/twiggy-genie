"""Public visitor-facing landing and MCP information endpoints."""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter(tags=["public"])

_BASE_STYLE = """
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 780px; margin: 48px auto; padding: 0 20px; color: #29231F; background: #FFFCF7; line-height: 1.6; }
  h1 { color: #D85D12; margin-bottom: 8px; }
  h2 { margin-top: 28px; font-size: 1.15rem; }
  a { color: #D85D12; text-decoration: none; font-weight: 600; }
  a:hover { text-decoration: underline; }
  code { background: #F3E9DC; padding: 2px 6px; border-radius: 6px; font-size: 0.9em; }
  ul { padding-left: 20px; }
  li { margin: 6px 0; }
  .card { background: #FFFFFF; border: 1px solid #F3E9DC; border-radius: 14px; padding: 20px; margin-top: 18px; }
"""


@router.get("/", response_class=HTMLResponse)
def public_root() -> str:
    """Public landing page for the Twiggy Genie backend."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Twiggy Genie — AI Food Discovery & Ordering API</title>
  <style>{_BASE_STYLE}</style>
</head>
<body>
  <h1>Twiggy Genie</h1>
  <p>AI-powered food discovery and ordering platform built for India AI Open 2026.</p>
  <div class="card">
    <h2>Public Entry Points</h2>
    <ul>
      <li><a href="https://twiggy-genie-seven-alpha.vercel.app">Live Frontend</a> — Next.js web application</li>
      <li><a href="/docs">API Documentation</a> — Interactive OpenAPI / Swagger UI</li>
      <li><a href="/health/ready">Health Endpoint</a> — Machine-readable backend &amp; database readiness</li>
      <li><a href="/mcp-info">Public MCP Information</a> — Model Context Protocol overview &amp; 8 tools</li>
      <li><a href="https://github.com/Hemendra-Pratap/twiggy-genie">GitHub Repository</a> — Source code</li>
      <li><a href="https://github.com/Hemendra-Pratap/twiggy-genie/blob/master/ARCHITECTURE.md">System Architecture</a> — Design &amp; security boundaries</li>
    </ul>
  </div>
</body>
</html>"""


@router.get("/mcp-info", response_class=HTMLResponse)
def public_mcp_info() -> str:
    """Public visitor-friendly information page for the Twiggy Genie MCP server."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Twiggy Genie — MCP Server Information</title>
  <style>{_BASE_STYLE}</style>
</head>
<body>
  <h1>Twiggy Genie MCP Server</h1>
  <p>Twiggy Genie exposes its food discovery, cart, and order-management capabilities to AI assistants through the official Model Context Protocol (MCP) over Streamable HTTP.</p>
  <div class="card">
    <h2>Protocol Endpoint &amp; Authentication</h2>
    <p><strong>Production MCP Endpoint:</strong> <code>https://twiggy-genie-xvap.onrender.com/mcp</code></p>
    <p>Authenticated MCP client access is required (<code>Authorization: Bearer &lt;JWT&gt;</code>). Unauthenticated browser GET requests are rejected with HTTP 401.</p>
    <p>Authorized MCP SDK clients connect via Streamable HTTP, perform an <code>initialize</code> handshake, and call <code>tools/list</code> to discover the 8 commerce tools.</p>
  </div>
  <div class="card">
    <h2>Available MCP Tools (8)</h2>
    <ol>
      <li><code>search_restaurants</code> — Discover restaurants and dishes by city, cuisine, diet, allergens, spice, and budget</li>
      <li><code>get_menu</code> — Retrieve a restaurant's menu with dietary and allergen filters</li>
      <li><code>add_to_cart</code> — Add a dish to the authenticated user's cart</li>
      <li><code>view_cart</code> — View current cart items and totals</li>
      <li><code>preview_order</code> — Generate a cart-snapshot-bound order preview and confirmation token</li>
      <li><code>place_order</code> — Place an order using a valid confirmation token</li>
      <li><code>track_order</code> — Track an authenticated user's order status</li>
      <li><code>cancel_order</code> — Cancel an eligible order</li>
    </ol>
    <p><a href="https://github.com/Hemendra-Pratap/twiggy-genie/blob/master/ARCHITECTURE.md">Read System Architecture (ARCHITECTURE.md)</a></p>
  </div>
</body>
</html>"""

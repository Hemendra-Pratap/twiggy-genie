# Twiggy Genie — Remote MCP Server

## 1. Transport & Endpoint
- **Endpoint:** `http://localhost:8000/mcp/`
- **Transport:** Streamable HTTP (`mcp.server.fastmcp.FastMCP(..., stateless_http=True)`)
- **Authentication:** `Authorization: Bearer <JWT>` (same JWT issued by `/api/v1/auth/login` or `POST /api/eval/token`).

## 2. Eight Mandatory Tools
1. `search_restaurants` — Filter by `city`, `cuisine`, `veg_available`, `price_band`, `min_rating`, `is_open`, `query`, `page`, `page_size`.
2. `get_menu` — Filter by `restaurant_id`, `veg_type`, `jain_friendly`, `exclude_allergens`, `max_price`, `min_spice`, `max_spice`, `page`, `page_size`.
3. `add_to_cart` — Add `dish_id` + `quantity` with dietary, allergen, closed-restaurant, and single-restaurant-per-cart guardrails.
4. `view_cart` — Return the authenticated user's active cart.
5. `preview_order` — Validate cart, compute ETA and totals, and issue a single-use `confirmation_token`.
6. `place_order` — Atomically consume `confirmation_token`, verify cart/price snapshot hash and `confirm_high_value` (`> ₹2,000`), and create the order.
7. `track_order` — Return order status, items, and lifecycle timestamps.
8. `cancel_order` — Cancel an eligible (`PLACED` or `ACCEPTED`) order.

## 3. MCP Inspector Setup
1. Start the backend: `uvicorn app.main:app --reload`
2. Obtain a test token:
   ```bash
   curl -X POST http://localhost:8000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
   ```
3. In **MCP Inspector**:
   - Transport: **Streamable HTTP**
   - URL: `http://localhost:8000/mcp/`
   - Header: `Authorization: Bearer <token>`

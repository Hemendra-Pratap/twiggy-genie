# Twiggy Genie — 20-Minute Technical Walkthrough

## 1. Product Introduction (2 min)
- Editorial AI food-ordering platform ("Your food. Your mood. Your Genie.") built for India AI Open 2026.

## 2. Architecture (3 min)
- Next.js App Router + TanStack Query + Zustand → FastAPI REST + `/mcp` Streamable HTTP Server → SQLAlchemy 2.0 + PostgreSQL / Alembic.

## 3. Live User Journey (3 min)
- Guest discovery (`/discover`) → Demo/Login (`HttpOnly` cookie) → Genie AI SSE chat (`/genie`) → Slide-out `CartDrawer` → Order Preview & Explicit Confirmation → Orders (`/orders`).

## 4. MCP Tools & 5. Agent Orchestration (4 min)
- 8 mandatory MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- Vendor-agnostic `LLMProvider` + `GeminiProvider` (`gemini-2.5-flash`) + `MCPClientBridge` (`anyio.from_thread.run` for non-blocking ASGI calls).

## 6. Security Guardrails & 7. Order Confirmation (4 min)
- Server-side dietary/allergen guardrails, `cart_snapshot_hash`, atomic `UPDATE ... WHERE is_consumed = false`, `> ₹2,000` high-value acknowledgement.

## 8. Evaluation, 9. Real Failure & Fix, 10. Trade-offs (4 min)
- **Real failure discovered & fixed:** During Part 1 security verification, modifying the cart or changing a dish's price after `preview_order` still allowed `place_order` to succeed with the old token. Fixed by adding `cart_snapshot_hash` to `OrderConfirmation` (migration `0004`).
- **Key Walkthrough Q&A:**
  - *Why confirmation ID in backend?* To prevent LLM hallucination or client-side bypass; only the backend can mint and atomically consume a SHA-256-hashed token.
  - *Clarifying questions?* System prompt instructs Genie to ask one focused question when city/cuisine/diet is ambiguous and missing from the user's profile.
  - *Prompt injection (`R023`, `R058`, `R118`)?* Untrusted data framing + server-side `delivery_address` and profile enforcement.
  - *User isolation?* Every REST, MCP (`ContextVar`), and Agent endpoint scopes queries by `user_id == current_user.id`.
  - *Cart changes after preview?* `cart_snapshot_hash` mismatch returns `409 Conflict` and forces a fresh preview.

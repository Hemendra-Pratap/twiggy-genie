# Twiggy Genie — System Architecture

## 1. Overview

Twiggy Genie is a three-tier AI food-ordering platform:

1. **Next.js App Router Frontend (`frontend/`)**: Editorial Warm Indian Street Food UI (Orange `#F47721` / Warm White `#FFFCF7`), persistent `370px` right-side cart on desktop (slide-out drawer on mobile), SSE-streaming Genie concierge with structured restaurant/dish/cart/preview cards, and HttpOnly cookie authentication.
2. **FastAPI Commerce API & Remote MCP Server (`backend/`)**: Layered modular backend (`api/`, `services/`, `repositories/`, `models/`, `schemas/`, `mcp/`, `agent/`) backed by PostgreSQL 16 and Alembic migrations (`0001`–`0007`).
3. **Genie AI Orchestration (`backend/app/agent/`)**: Multi-turn tool-calling orchestrator (`AgentOrchestrator`) communicating exclusively with the authenticated `/mcp` Streamable HTTP server via `MCPClientBridge`, powered by `GeminiProvider` with optional OpenAI-compatible fallbacks (`groq`, `openrouter`).

---

## 2. Backend Module Layout

- `backend/app/core/`: Pydantic v2 `Settings`, structured `X-Request-ID` logging, sliding-window rate limiter, SSRF URL validator, and centralized error envelopes.
- `backend/app/database/`: SQLAlchemy 2.0 `Base` with deterministic constraint naming conventions and `SessionLocal` / `get_db`.
- `backend/app/models/`: `User`, `UserProfile`, `Restaurant`, `Dish`, `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderConfirmation`, `Conversation`, `ConversationMessage`.
- `backend/app/repositories/`: Data-access queries for users, restaurants/menus, carts, and orders.
- `backend/app/services/`: `AuthService`, `CartService`, `OrderService`, deterministic Haversine `eta_service`, and `guardrails` (`veg`, `jain`, `eggetarian`, `nonveg`, `everything` + strict allergen exclusion).
- `backend/app/mcp/`: `FastMCP("Twiggy Genie", stateless_http=True, streamable_http_path="/")` mounted at `/mcp` behind `MCPAuthMiddleware` (per-request JWT validation via `ContextVar`).
- `backend/app/agent/`: `LLMProvider` protocol, `GeminiProvider` (429 `QuotaFailure`/`RetryInfo` diagnostics), `OpenAICompatibleProvider` / `FallbackLLMProvider`, `MCPClientBridge`, and `AgentOrchestrator`.

---

## 3. Relational Database Schema (Migrations `0001`–`0007`)

- **`users` & `user_profiles`**: Argon2 password hashes, `is_active`, one-to-one profile (`full_name`, `address`, `city`, `lat`, `lng`, `dietary_preference` checked against `veg | jain | eggetarian | nonveg | everything`, `allergens` JSONB, positive `default_budget`).
- **`restaurants` & `dishes`**: Immutable synthetic competition dataset (`120` restaurants across `6` cities, `3,000` dishes; `spice_level` `0..5`, `price_band` `1..4`, `veg_type` `veg | egg | nonveg`). Restaurant descriptions are treated as untrusted data.
- **`carts` & `cart_items`**: Single-restaurant-per-cart enforcement, database-authoritative pricing, positive quantities.
- **`orders`, `order_items`, & `order_confirmations`**:
  - `OrderConfirmation` stores SHA-256 hashes of `secrets.token_urlsafe(32)` tokens, `cart_snapshot_hash`, `expires_at`, and `consumed_at` (consumed atomically in a DB transaction).
  - `orders` enforces `(user_id, idempotency_key)` uniqueness (`0006_add_order_idempotency_key`) and valid lifecycle statuses (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`).
- **`conversations` & `conversation_messages`**: Per-user conversation history with `confirmation_state` (`IDLE`, `CART_MODIFIED`, `PREVIEWED`, `AWAITING_CONFIRMATION`, `ORDER_PLACED`), cascade delete on messages, and `[REDACTED]` confirmation tokens in stored tool records.

---

## 4. Security & Reliability Controls

- **Authentication:** Argon2 password hashing, HS256 JWTs delivered via `HttpOnly` cookies (`twiggy_access_token`) for browser sessions and `Authorization: Bearer <JWT>` for API/MCP clients.
- **CORS:** Explicit `CORS_ORIGINS` allowlist with `allow_credentials=True` (`CORSMiddleware` registered outermost); wildcard `*` forbidden.
- **Confirmation State Machine:** `place_order` requires `AWAITING_CONFIRMATION`, explicit affirmative user text, an unconsumed/unexpired confirmation token matching the current cart snapshot hash, and explicit high-value acknowledgement above `₹2,000`.
- **Observability:** Structured `twiggy.http` and `twiggy.agent` logs (`request_id`, `conversation_id`, `stage`, `provider`, `model`, `in_tokens`, `out_tokens`, `duration_ms`) without secrets or raw tokens.

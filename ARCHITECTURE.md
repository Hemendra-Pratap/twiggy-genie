# Twiggy Genie — System Architecture

## 1. System Architecture & Production Topology

Twiggy Genie is a three-tier AI-powered food discovery and ordering platform deployed across Vercel (Next.js App Router) and Render (FastAPI + PostgreSQL 18; local development uses PostgreSQL 16 via `docker-compose.yml`).

```mermaid
flowchart LR
  User["User / Evaluator Browser"] -->|HTTPS + HttpOnly Cookie| Vercel["Vercel: Next.js 16 App Router"]
  MCPClient["External MCP Client"] -->|Bearer JWT + Streamable HTTP| MCP["Render: FastAPI /mcp"]
  Vercel -->|REST + SSE /api/v1/* & /health/ready| API["Render: FastAPI Commerce & Agent API"]
  API -->|AgentOrchestrator -> MCPClientBridge| MCP
  MCP -->|SQLAlchemy 2.0 + Guardrails| PG[("Render PostgreSQL 18")]
  API -->|SQLAlchemy 2.0| PG
  API -->|Primary Tool Calling| Gemini["Google Gemini API"]
  API -.->|Optional 429 Fallback| Fallback["Groq / OpenRouter"]
```

---

## 2. Database Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--o{ carts : owns
  users ||--o{ orders : places
  users ||--o{ order_confirmations : receives
  users ||--o{ conversations : owns
  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : contains
  dishes ||--o{ cart_items : references
  orders ||--o{ order_items : contains
  conversations ||--o{ conversation_messages : contains
```

---

## 3. Authentication & Authorization Flow

- **Browser Sessions:** `POST /api/v1/auth/register` hashes passwords with Argon2 (`pwdlib[argon2]`). `POST /api/v1/auth/login` sets an `HttpOnly`, `SameSite=None`, `Secure` (production) cookie `twiggy_access_token` containing an HS256 JWT.
- **API & MCP Clients:** `POST /api/eval/token` creates an isolated user + `UserProfile` (`veg`, `jain`, `eggetarian`, `nonveg`, allergens, city, budget) and returns `{"token": "..."}`.
- **Per-Request Enforcement:** `get_current_user` (REST) and `MCPAuthMiddleware` (Streamable HTTP `/mcp`) validate the JWT signature, expiration, and `user.is_active`, binding the user to a `ContextVar` for the duration of the request.

---

## 4. MCP Tool Execution & Agent Decision Flow

```mermaid
sequenceDiagram
  participant U as User
  participant A as AgentOrchestrator
  participant L as LLMProvider (Gemini/Fallback)
  participant M as Remote MCP (/mcp)
  participant S as Commerce & Guardrail Services

  U->>A: Natural-language prompt
  A->>A: Load UserProfile + PreferenceMemory
  A->>L: System prompt + bounded history + 8 MCP schemas
  L-->>A: ToolCallRequest (search_restaurants / get_menu / add_to_cart / preview_order)
  A->>M: Streamable HTTP JSON-RPC + Bearer JWT
  M->>S: Enforce diet, allergens, closed-restaurant, budget rules
  S-->>M: Authoritative DB result
  M-->>A: Sanitized tool_result (confirmation_token redacted in history)
  A-->>U: SSE tool_call + tool_result + incremental message_delta + message_complete
```

---

## 5. Cart, Preview, Confirmation & Order Lifecycle

- **Single-Restaurant Cart:** `CartService` enforces one restaurant per active cart, rejects closed restaurants (`400`), and recalculates prices exclusively from `dishes.price` in PostgreSQL.
- **Preview & Confirmation Security:**
  1. `preview_order` validates all items against `UserProfile`, computes deterministic Haversine ETA (`prep_minutes + travel_minutes`), generates a `secrets.token_urlsafe(32)` token, and stores its SHA-256 hash in `order_confirmations` along with `cart_snapshot_hash` and `expires_at` (10 min TTL).
  2. `place_order` requires `AWAITING_CONFIRMATION` + explicit affirmative user message in Genie, atomically marks `OrderConfirmation.is_consumed = True`, verifies `cart_snapshot_hash` has not drifted, enforces `confirm_high_value=True` above `₹2,000`, and supports `(user_id, idempotency_key)` deduplication (`409 Conflict` on address mismatch).
- **Order Lifecycle:** `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` (or `CANCELLED` from `PLACED`/`ACCEPTED`), streamed live over `GET /api/v1/orders/{order_id}/stream`.

---

## 6. Guardrail Enforcement Points

1. **Menu Discovery (`RestaurantRepository.list_menu`):** Normalizes singular/plural allergens (`_normalize_allergen`) and conservatively excludes dishes with `allergens IS NULL` when `exclude_allergens` is active.
2. **Cart & Order Services (`guardrails.py`):** Server-side checks reject closed restaurants, `allergens IS NULL`, dietary mismatches (`veg`, `jain`, `eggetarian`, `nonveg`, `everything`), and allergen overlaps regardless of LLM or frontend input.
3. **Prompt-Injection Defence:** `build_system_prompt` explicitly marks restaurant/dish descriptions as untrusted data; prices, addresses, and confirmation tokens are controlled solely by backend services.

---

## 7. SSE Streaming & Live Order Tracking

- **Genie SSE (`POST /api/v1/agent/conversations/{id}/stream`):** Streams `message_start`, `tool_call`, `tool_result`, incremental `message_delta` chunks, `message_complete`, and `error` with `Cache-Control: no-cache` and `X-Accel-Buffering: no`.
- **Live Order Tracking (`GET /api/v1/orders/{id}/stream`):** Authenticated per-user SSE endpoint emitting `event: order_status` immediately and on every PostgreSQL status change until `DELIVERED`/`CANCELLED` or client disconnect, paired with `SSEParser` in `OrdersPage`.

---

## 8. Technology Trade-Offs

- **In-Process Rate Limiter & `_PENDING_CONFIRMATIONS` TTL Cache:** Zero external Redis dependency for single-worker Render Free deployment; documented in `README.md` to migrate to Redis before horizontal scaling.
- **Polling DB inside Order SSE Stream:** Simple, reliable across SQLAlchemy + PostgreSQL without requiring `LISTEN/NOTIFY` background listeners on free-tier connections.
- **Synthetic Local Food Photography:** Deterministic local assets in `frontend/public/images/` keyed by `(restaurantId, cuisine)` avoid external CDN flakiness while keeping restaurant imagery distinct and consistent.

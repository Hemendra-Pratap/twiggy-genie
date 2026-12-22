# Twiggy Genie — Security Architecture & Audit

## 1. Authentication & Cookie Security
- **Password Hashing:** Argon2 via `pwdlib[argon2]`.
- **JWT:** HS256 signed via `PyJWT`, validated on every protected REST, `/mcp`, and `/api/v1/agent/*` call.
- **HttpOnly Cookie:** `twiggy_access_token` (`httponly=True`, `samesite=lax` in dev / `none`+`secure=True` in cross-origin prod). Never exposed to client-side JS or `localStorage`.
- **CORS:** Explicit allowlist (`CORS_ORIGINS`), wildcard `*` forbidden by `Settings` validator when `allow_credentials=True`.

## 2. Commerce & Order Confirmation Security
- **Server-Side Guardrails:** `veg`, `jain`, `eggetarian`, `nonveg`, normalized allergen matching (`peanuts` ↔ `peanut`), missing allergen fail-safe, and `is_open` enforcement.
- **Confirmation Tokens:** Generated with `secrets.token_urlsafe(32)`, stored as SHA-256 hex digest, 10-minute TTL, user-owned, and atomically consumed (`WHERE is_consumed = false AND expires_at > now()`).
- **Cart & Price Snapshot Integrity:** `cart_snapshot_hash` invalidates stale confirmations if cart items, quantities, or DB prices change after preview.
- **High-Value Orders:** Totals `> ₹2,000` require explicit `confirm_high_value=True`.

## 3. MCP & Prompt-Injection Defense
- **MCP Boundary:** `MCPAuthMiddleware` validates JWT at `/mcp` and isolates per-request user identity in a `contextvars.ContextVar`.
- **Untrusted Dataset Content:** Restaurant descriptions (`R023`, `R058`, `R118`) containing prompt injections are treated strictly as untrusted data; system prompts and server-side guardrails prevent address/preference overrides.
- **Redaction:** Raw `confirmation_token` values are redacted (`[REDACTED]`) before saving to `conversation_messages`.

## 4. Rate Limiting, Idempotency, SSRF & Observability
- **Rate Limiting:** Configurable per-minute sliding-window limiter (`RATE_LIMIT_ENABLED`, `RATE_LIMIT_AUTH_PER_MINUTE`, `RATE_LIMIT_AI_PER_MINUTE`, `RATE_LIMIT_ORDER_PER_MINUTE`) returning `429` + `Retry-After`. *Limitation:* Current storage is process-local in-memory (`threading.Lock`); for multi-worker or multi-instance production deployments, back this interface with Redis (`INCR`/`EXPIRE` or sorted sets).
- **Order Idempotency:** Optional `Idempotency-Key` header on `POST /api/v1/orders` backed by `UNIQUE (user_id, idempotency_key)` prevents duplicate orders on retries.
- **SSRF Protection:** [`validate_external_url`](../backend/app/core/ssrf.py) blocks `localhost`, private/loopback/link-local/metadata IPs (`169.254.169.254`), and non-HTTP(S) schemes.
- **Error Envelopes & Request IDs:** Centralized exception handlers attach `X-Request-ID` and structured `error.code` without leaking SQL/stack traces.

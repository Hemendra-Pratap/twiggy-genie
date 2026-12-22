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

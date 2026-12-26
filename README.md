# Twiggy Genie — AI-Powered Food Discovery & Ordering Platform

**Twiggy Genie** is an AI-powered food discovery and ordering platform built for **India AI Open 2026 (AI Engineer Track — Build Level)**. It combines a full-width editorial restaurant marketplace, an authoritative FastAPI commerce backend, an authenticated Streamable HTTP **MCP Server** exposing 8 commerce tools, and a multi-turn **Genie AI** concierge powered by Google Gemini (with optional Groq/OpenRouter fallback).

- **Live Frontend:** https://twiggy-genie-seven-alpha.vercel.app
- **Production Backend:** https://twiggy-genie-xvap.onrender.com
- **Public MCP Information:** https://twiggy-genie-xvap.onrender.com/mcp-info
- **Health Endpoint:** https://twiggy-genie-xvap.onrender.com/health/ready
- **System Architecture:** [ARCHITECTURE.md](https://github.com/Hemendra-Pratap/twiggy-genie/blob/master/ARCHITECTURE.md)

> **MCP Protocol Endpoint:** The actual Streamable HTTP MCP protocol endpoint is `https://twiggy-genie-xvap.onrender.com/mcp`. It requires authenticated MCP client access (`Authorization: Bearer <JWT>`) and is not intended to be opened directly as a normal webpage.

> **Dataset Notice:** All 120 restaurants and 3,000 dishes across 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) are synthetic competition dataset entries (`data/raw/`). Availability, ratings, and delivery ETAs are simulated.

---

## Architecture Diagram

```mermaid
flowchart LR
  UI["Next.js App Router (Vercel)"] -->|REST + SSE + HttpOnly Cookie| API["FastAPI Commerce & Agent API (Render)"]
  ExtMCP["External MCP Clients"] -->|Streamable HTTP + Bearer JWT| MCP["Remote MCP Server (/mcp)"]
  API -->|AgentOrchestrator -> MCPClientBridge| MCP
  MCP -->|Guardrails & Authoritative Pricing| DB[("PostgreSQL 16 + Alembic 0001-0007")]
  API --> DB
  API -->|Tool Calling| LLM["Google Gemini + Optional Groq/OpenRouter"]
```

---

## Competition Requirements Status (M1–M6 & G1–G3)

| ID | Requirement | Status | Key Implementation |
|---|---|---|---|
| **M1** | Authentication & User Profiles | Implemented & Verified | Argon2 passwords, HS256 JWT, `HttpOnly` cookie, `POST /api/eval/token`, `veg`/`jain`/`eggetarian`/`nonveg`/`everything` + allergens |
| **M2** | Commerce API & Deterministic ETA | Implemented & Verified | Restaurant/menu filters, `ETA = prep + distance travel`, cart CRUD, preview, order placement, lifecycle simulator |
| **M3** | Remote MCP Server (`/mcp`) | Implemented & Verified | Official Python MCP SDK, Streamable HTTP at `/mcp` & `/mcp/`, per-user Bearer auth, all 8 required tools |
| **M4** | Genie AI Agent | Implemented & Verified | Multi-turn `AgentOrchestrator`, exclusively calls `/mcp`, clarifying questions, cart/budget/diet/allergen awareness |
| **M5** | Guardrails & Security | Implemented & Verified | Server-side diet/allergen/closed/budget checks, `> ₹2,000` ack, prompt-injection isolation, atomic SHA-256 confirmation, idempotency |
| **M6** | Evaluation Framework | Implemented & Verified | 40-intent end-to-end harness (`python -m scripts.run_evals`) with constraint, tool-call, latency, and cost reporting |
| **G1** | SSE Streaming & Tool Trace | Implemented & Verified | `POST /api/v1/agent/conversations/{id}/stream` with `tool_call`, `tool_result`, incremental `message_delta`, `message_complete` |
| **G2** | Persistent Preference Memory | Implemented & Verified | `PreferenceMemoryService` + `GET /api/v1/users/me/memory` deriving favourite restaurants & frequent dishes from user orders |
| **G3** | Live Order Tracking (SSE) | Implemented & Verified | `GET /api/v1/orders/{id}/stream` + `POST /api/v1/orders/{id}/advance` + live `OrdersPage` SSE subscription |

---

## Technology Stack

- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0, PostgreSQL 16, Alembic (`0001`–`0007`), `psycopg[binary]`, `pwdlib[argon2]`, PyJWT, Official `mcp` Python SDK, `google-genai`, Pytest, HTTPX.
- **Frontend:** Next.js 16 App Router, TypeScript strict mode, Tailwind CSS v4, TanStack Query, Zustand, React Hook Form + Zod, Framer Motion, Vitest.

---

## Local Setup Instructions

### 1. Prerequisites
- Python 3.11+
- Node.js 22.x (`npm`)
- Docker Desktop (for local PostgreSQL 16)

### 2. PostgreSQL & Environment Variables
```bash
docker compose up -d postgres
```
Copy templates and fill in your local values (never commit `.env` files):
- Backend: `cp backend/.env.example backend/.env`
- Frontend: `cp frontend/.env.example frontend/.env.local`

### 3. Backend Setup, Migrations & Dataset Seeding
```bash
cd backend
python -m venv .venv
.\.venv\Scripts\activate      # Windows PowerShell
pip install -r requirements.txt
alembic upgrade head
cd ..
.\backend\.venv\Scripts\python.exe scripts\seed_dataset.py
cd backend
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

---

## Authentication & Evaluation Token (`POST /api/eval/token`)

Generate an isolated evaluation user + profile and receive a Bearer JWT usable on both `/api/v1/*` and `/mcp`:

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "<jwt_bearer_token>"
}
```

---

## Remote MCP Server (`/mcp`)

- **Endpoint:** `POST /mcp` (Streamable HTTP)
- **Header:** `Authorization: Bearer <token>`
- **8 Mandatory Tools:**
  1. `search_restaurants` — filter by city, cuisine, veg availability, price band, rating, open status, query, pagination.
  2. `get_menu` — filter dishes by `veg_type`, `jain_friendly`, `exclude_allergens` (conservatively excludes `None` allergen metadata), `max_price`, `min_spice`/`max_spice` (supports `0`).
  3. `add_to_cart` — adds dish with server-side dietary, allergen, and open-restaurant validation.
  4. `view_cart` — returns active cart and authoritative DB subtotal.
  5. `preview_order` — validates cart, calculates deterministic Haversine ETA, and issues a single-use confirmation token bound to `cart_snapshot_hash`.
  6. `place_order` — atomically consumes the confirmation token, enforces `confirm_high_value=True` above `₹2,000`, and supports `idempotency_key`.
  7. `track_order` — returns user-scoped order status and lifecycle timestamps.
  8. `cancel_order` — cancels eligible orders (`PLACED` or `ACCEPTED`).

### Example MCP Client Configuration
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "streamable-http",
      "url": "https://twiggy-genie-xvap.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

---

## Guardrails & Confirmation Architecture

- **Dietary & Allergen Enforcement:** Enforced in `backend/app/services/guardrails.py` and `RestaurantRepository.list_menu`. Dishes with missing allergen metadata (`None`) are rejected by `add_to_cart` and excluded when `exclude_allergens` is active.
- **Prompt-Injection Defence:** Restaurant/dish descriptions are isolated as untrusted data; prices, addresses, and confirmation tokens cannot be altered by LLM output.
- **Order Safety:** `place_order` requires `AWAITING_CONFIRMATION`, explicit affirmative user intent, an unexpired/unconsumed SHA-256 confirmation token, unchanged `cart_snapshot_hash`, and explicit `confirm_high_value=True` above `₹2,000`.

---

## Evaluation Methodology & Results (M6)

Run the 40-intent end-to-end evaluation against `data/raw/intents.json` (exercises `/api/eval/token`, `/mcp`, all 8 tools, and `AgentOrchestrator`):

```bash
.\backend\.venv\Scripts\python.exe -m scripts.run_evals
```

Latest saved results (`data/processed/eval_results.json`, `2026-12-25T21:17:39Z`, `DeterministicEvalProvider`):
- **Intents Evaluated:** `40 / 40`
- **Task Success Rate:** `100.0%` (`40 passed, 0 failed`)
- **Constraint Violation Rate:** `0.0%` (`0` allergen/diet violations, `0` budget violations, `0` unconfirmed orders)
- **Average MCP Tool Calls / Task:** `2.5`
- **Average Latency:** `72.01 ms` (**Total Latency:** `2880.31 ms`)
- **Estimated Cost:** `unavailable (no live LLM provider usage in deterministic harness)`

---

## Automated Test Results

- **Frontend (`cd frontend`):**
  - `npx tsc --noEmit` — **0 errors**
  - `npm run lint` — **0 errors, 0 warnings**
  - `npx vitest run` — **7 test files passed, 17 tests passed**
  - `npm run build` — **12/12 routes** built cleanly
- **Backend (`cd backend; pytest -v`):**
  - Latest non-PG run (Docker Desktop stopped): **88 passed** (all SQLite/unit/MCP/agent/security/SSE/memory/order-stream tests); **10** live-PG tests failed due to stopped local Docker (`Connection refused` on `127.0.0.1:5432`).
  - Prior live PostgreSQL run (`0007_add_dietary_preference_constraint (head)`): **97 passed, 0 failed**.

---

## Environment Variables & Deployment (Render + Vercel)

- **Backend (Render Root Directory: `backend`):**
  - Build: `pip install -r requirements.txt`
  - Start: `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - Env vars: `APP_ENV=production`, `DATABASE_URL=postgresql+psycopg://...`, `JWT_SECRET_KEY`, `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAMESITE=none`, `CORS_ORIGINS=["https://twiggy-genie-seven-alpha.vercel.app"]`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `TRUST_PROXY_HEADERS=true`.
- **Frontend (Vercel Root Directory: `frontend`, Node.js `22.x`):**
  - Env var: `NEXT_PUBLIC_API_BASE_URL=https://twiggy-genie-xvap.onrender.com`
- **External Uptime Monitoring:** Poll `GET https://twiggy-genie-xvap.onrender.com/health/ready` every `10–12 minutes`. Note: Render Free Web Services sleep after ~15m idle, and Render Free PostgreSQL expires 30 days after creation.

---

## Known Limitations & AI Usage Disclosure

- Rate limiting and `_PENDING_CONFIRMATIONS` are process-local in memory (safe for single-worker Render Free; migrate to Redis before horizontal scaling).
- Free-tier Gemini keys are subject to upstream `429` quota limits (mitigated with `RetryInfo` backoff and optional Groq/OpenRouter fallbacks).
- **AI Usage Disclosure:** AI coding and image-generation assistants were used for scaffolding, iterative debugging, test authoring, documentation, and generating representative local food imagery in `frontend/public/images/`.


---

## Recent Hardening & Dish-First Updates

- **Dish-First Discover & `/api/v1/dishes`**: Added `GET /api/v1/dishes` reusing `RestaurantRepository.search_dishes` (single SQL join, no N+1 queries) and updated `/discover` to default to individual dish cards with a **Dishes / Restaurants** toggle.
- **Search-Only Guardrails**: `AgentOrchestrator` enforces that search-only prompts cannot call `add_to_cart` or `preview_order`, keeping search requests strictly read-only.
- **Post-Order Confirmation & Variant Deduplication**: `GenieRichCards` renders an authoritative **Order Confirmed** card with **Track Order →** when `place_order` succeeds, marks superseded previews as `"Order already placed"`, and deduplicates identical dish variants.

## AI Usage Disclosure

- **In-Application AI**: Google Gemini (via `google-genai`, with optional Groq/OpenRouter fallback) is used for natural-language intent understanding and MCP tool orchestration. All pricing, dietary/allergen guardrails, cart state, and order confirmations are enforced deterministically by the FastAPI/PostgreSQL backend.
- **Development**: AI coding assistants were used to accelerate boilerplate, refactoring, documentation, and regression test authoring; all changes were verified with automated tests and production builds.

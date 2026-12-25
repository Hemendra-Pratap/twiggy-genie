# Twiggy Genie

**AI-Powered Food Discovery & Ordering Platform** — Built for **India AI Open 2026 (AI Engineer Track — Build Level)**.

Twiggy Genie pairs a Next.js food-commerce web application with a FastAPI Commerce API, a remote **Model Context Protocol (MCP)** server over Streamable HTTP, and a **Gemini-powered multi-turn AI concierge** that discovers restaurants, enforces dietary and allergen guardrails, manages carts, previews orders, and requires explicit user confirmation before placing any order.

> **Synthetic Dataset Notice:** All 120 restaurants and 3,000 dishes are seeded from the official competition synthetic dataset across 6 Indian cities. Availability, ratings, and delivery ETAs are simulated for demonstration—there are no real restaurant partnerships or live kitchen integrations.

---

## Problem Statement & Solution

**Problem:** Natural-language food ordering agents often hallucinate menu items or prices, bypass dietary/allergen restrictions, leak cross-user state, or place orders without explicit user consent.

**Solution:**
- **MCP-Only Tooling:** The AI agent has no direct SQL or internal shortcuts; all commerce actions go through 8 authenticated MCP tools on `/mcp`.
- **Server-Side Authority:** Prices, totals, delivery ETAs, dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`, `everything`), and allergen exclusions are enforced in backend services and PostgreSQL constraints.
- **Explicit Confirmation State Machine:** Orders require a single-use, SHA-256-hashed, snapshot-bound confirmation token from `preview_order` plus explicit affirmative user approval (and high-value acknowledgement above `₹2,000`).

---

## Key Features

- **Genie AI Concierge (`/genie`):** Multi-turn SSE streaming assistant with XSS-safe Markdown rendering, interactive restaurant & grouped dish-variant cards, real `Add to Cart` / quantity controls, Jain suitability disclaimers, collapsible tool activity, and chat history management (rename & delete with confirmation).
- **Restaurant Discovery & Menus (`/discover`, `/discover/[restaurantId]`):** Database-backed filtering by city, cuisine, vegetarian availability, price band, rating, open status, Jain-friendly tag, spice level (`0–5`), max price, and excluded allergens, with deterministic cuisine-appropriate local imagery.
- **Persistent Cart & Checkout (`/checkout`, `/orders`):** Persistent `370px` right-side cart sidebar on desktop (slide-out drawer on mobile), single-restaurant-per-cart enforcement, `Idempotency-Key` order deduplication, and 5-stage order lifecycle tracking & cancellation.
- **Quota Resilience & Observability:** Greeting fast-path (`0` LLM calls), bounded history, compact tool payloads, per-turn read-only tool caching, Gemini `429` `RetryInfo` / `QuotaFailure` diagnostics, optional Groq/OpenRouter fallback adapters, and structured token/latency logging.

---

## Architecture Overview

```mermaid
flowchart LR
    U["Next.js App Router UI<br/>(localhost:3000)"] -->|"HttpOnly Cookie + REST / SSE"| API["FastAPI Commerce API<br/>(127.0.0.1:8000)"]
    API -->|"SQLAlchemy 2.0 + Alembic"| DB[("PostgreSQL 16<br/>120 Restaurants · 3,000 Dishes")]
    API -->|"AgentOrchestrator"| LLM["GeminiProvider<br/>(+ Optional Groq / OpenRouter)"]
    API -->|"MCPClientBridge<br/>Bearer JWT"| MCP["Remote MCP Server (/mcp)<br/>Streamable HTTP · 8 Tools"]
    MCP -->|"Shared Services & Guardrails"| DB
```

---

## Technology Stack

- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0, PostgreSQL 16, Alembic, Official Python MCP SDK (`mcp`), `google-genai`, `httpx`, `argon2-cffi`, `PyJWT`, Pytest.
- **Frontend:** Next.js 16 (App Router), TypeScript (strict), Tailwind CSS, Framer Motion, Lucide React, TanStack Query, Zustand, React Hook Form, Zod, Vitest.

---

## Project Directory Structure

```text
twiggy-genie/
├── backend/
│   ├── alembic/                 # Migrations 0001–0007
│   ├── app/
│   │   ├── agent/               # Orchestrator, GeminiProvider, Groq/OpenRouter fallbacks, MCPBridge
│   │   ├── api/                 # Auth, Eval, Users, Restaurants, Cart, Orders, Agent SSE, Health
│   │   ├── core/                # Config, logging, rate limiting, SSRF guard, error handlers
│   │   ├── database/            # SQLAlchemy Base & session management
│   │   ├── mcp/                 # FastMCP Streamable HTTP server (/mcp) & JWT middleware
│   │   ├── models/              # SQLAlchemy 2.0 ORM models
│   │   ├── repositories/        # PostgreSQL query repositories
│   │   ├── schemas/             # Pydantic v2 request/response contracts
│   │   ├── services/            # Auth, Cart, Order, ETA, and dietary/allergen guardrails
│   │   └── main.py              # FastAPI app factory & outermost CORSMiddleware
│   ├── tests/                   # 92 Pytest unit, security, MCP, and PostgreSQL integration tests
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── public/images/           # Local cuisine-specific restaurant photographs
│   ├── src/
│   │   ├── app/                 # /, /discover, /discover/[restaurantId], /genie, /checkout, /orders, /profile, /login, /register
│   │   ├── components/          # AppShell, CartContent/Drawer, RestaurantImage, GenieRichCards, MarkdownMessage
│   │   ├── hooks/               # TanStack Query hooks
│   │   ├── lib/                 # apiFetch, SSEParser, auth-redirect, restaurant-images
│   │   ├── services/            # Typed API clients
│   │   ├── stores/              # Zustand UI store
│   │   └── __tests__/           # Vitest unit tests
│   ├── .env.example
│   └── package.json
├── data/                        # raw/ (gitignored) & processed/
├── docs/                        # ARCHITECTURE.md & DATASET_AUDIT.md
├── scripts/                     # audit_dataset.py & seed_dataset.py
├── docker-compose.yml           # Local PostgreSQL 16 service
└── README.md
```

---

## Prerequisites

- **Python** 3.11+
- **Node.js** 20+ and **npm**
- **PostgreSQL 16** (via Docker Compose or local PostgreSQL installation)
- **Google Gemini API key**

---

## Local Setup & Startup

### 1. Start PostgreSQL & Apply Migrations

```bash
docker compose up -d postgres
```

Configure `backend/.env` from the template:

```bash
cd backend
cp .env.example .env
# Edit backend/.env to set DATABASE_URL, JWT_SECRET_KEY (>=16 chars), and GEMINI_API_KEY
```

Create a virtual environment, install dependencies, and run Alembic migrations:

```bash
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
```

### 2. Seed the Competition Dataset

Place the competition dataset files under `data/raw/` (`restaurants.json`, `dishes.json`, etc.) and run the idempotent seeding script:

```bash
cd ..
python scripts/seed_dataset.py
```

Running `seed_dataset.py` multiple times safely skips existing restaurants and dishes without duplicating records or overwriting user data.

### 3. Start the Backend Server

```bash
cd backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- Health checks: `http://127.0.0.1:8000/health/live` and `http://127.0.0.1:8000/health/ready`
- Swagger UI: `http://127.0.0.1:8000/docs`

### 4. Configure & Start the Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## MCP Server Architecture & Tools

The remote MCP server uses the official Python MCP SDK (`FastMCP` with `stateless_http=True`) mounted at `/mcp`, authenticated via `Authorization: Bearer <JWT>`:

1. `search_restaurants` — Filter by city, cuisine, vegetarian availability, price band, rating, open status, search query, and pagination.
2. `get_menu` — Filter by restaurant ID, `veg_type`, `jain_friendly`, `exclude_allergens`, `max_price`, `min_spice`, `max_spice`.
3. `add_to_cart` — Add dish by ID and quantity with dietary, allergen, closed-restaurant, and single-restaurant-per-cart guardrails.
4. `view_cart` — View the authenticated user's active cart and totals.
5. `preview_order` — Validate cart, recalculate authoritative totals and ETA, and issue a single-use `confirmation_token`.
6. `place_order` — Atomically consume `confirmation_token`, verify `cart_snapshot_hash` and `high_value_acknowledged` (`> ₹2,000`), and create the order.
7. `track_order` — Inspect order status and lifecycle timestamps for the authenticated user.
8. `cancel_order` — Cancel an eligible order belonging to the authenticated user.

---

## Authentication, Guardrails & Order Flow

- **Auth:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login` (sets `HttpOnly` `twiggy_access_token` cookie and returns JWT), `POST /api/v1/auth/logout`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me/profile`.
- **Dietary Preferences:** `veg` (Vegetarian), `jain` (Jain), `eggetarian` (Eggetarian), `nonveg` (Non-Veg), and `everything` (Everything — no veg/Jain/egg/non-veg restriction; allergen exclusions remain strictly enforced).
- **Order Confirmation:** `preview_order` issues a SHA-256-hashed, short-lived confirmation token bound to `cart_snapshot_hash`. Modifying the cart or dish prices invalidates stale confirmations. Orders above `₹2,000` require explicit high-value acknowledgement.

### Competition Evaluation Endpoint

```bash
curl -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Creates an isolated evaluation user + profile and returns `{"token": "..."}` usable directly as a Bearer token on `/mcp` and `/api/v1/*`.

---

## Testing & Verified Results

### Backend (`cd backend`)

```bash
pytest -v
```

- **Verified:** **97 passed, 0 failed** across unit, security, CORS, MCP Streamable HTTP, agent state machine, quota/fallback, dietary (`everything`), health/readiness, and live PostgreSQL integration tests.

### Frontend (`cd frontend`)

```bash
npx tsc --noEmit
npm run lint
npx vitest run
npm run build
```

- **Verified:** TypeScript (`0` errors), ESLint (`0` errors, `0` warnings), Vitest (**7/7 test files, 14/14 tests passed**), and Next.js production build (**12/12 routes**).

---

## Environment Variable Reference

### Backend (`backend/.env`)

| Variable | Description | Default / Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL SQLAlchemy URL | `postgresql+psycopg://twiggy:twiggy_dev_password@localhost:5432/twiggy_genie` |
| `JWT_SECRET_KEY` | HS256 signing secret (>= 16 chars) | `your_jwt_secret_key_at_least_16_chars` |
| `GEMINI_API_KEY` | Google Gemini API key | `your_gemini_api_key_here` |
| `GEMINI_MODEL` | Primary Gemini model | `gemini-3.5-flash-lite` |
| `LLM_TIMEOUT_SECONDS` | Per-operation LLM deadline (5–120s) | `30` |
| `LLM_FALLBACK_ENABLED` | Enable optional Groq/OpenRouter fallback | `true` |
| `GROQ_API_KEY` / `OPENROUTER_API_KEY` | Optional fallback provider keys | `""` |
| `CORS_ORIGINS` | Allowed frontend origins (no `*`) | `["http://localhost:3000","http://127.0.0.1:3000"]` |

### Frontend (`frontend/.env.local`)

| Variable | Description | Default |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | FastAPI backend base URL | `http://localhost:8000` |

---

## Deployment Notes

- Set `APP_ENV=production`, `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAMESITE=none` (required for cross-origin Vercel frontend ↔ Render backend cookies), strong `JWT_SECRET_KEY`, and explicit HTTPS `CORS_ORIGINS` (never `*`).
- Run `alembic upgrade head` before starting `uvicorn` workers; never rely on `Base.metadata.create_all()` in production.
- Note that the built-in rate limiter is process-local in memory; for multi-worker deployments behind a load balancer, replace it with a Redis-backed limiter and set `TRUST_PROXY_HEADERS=true`.

### External Uptime Monitoring (Render)

1. Deploy the backend to Render and copy your public service URL (e.g., `https://<your-render-service>.onrender.com`).
2. In an external monitor (such as UptimeRobot), create an **HTTP(S)** monitor targeting:
   - **URL:** `https://<your-render-service>.onrender.com/health/ready`
   - **Interval:** `10–12 minutes` (if supported by your plan)
   - **Expected status:** `200 OK` (`{"status":"ok","backend":"live","database":"live"}`)
3. Configure email/alert notifications on `503` or connection timeout.
4. Do **not** embed monitoring API keys in frontend code or add an internal self-ping loop inside FastAPI.

**Render Free-Tier Limitations:**
- Free Web Services spin down after ~15 minutes without inbound traffic; an external ping can reduce idle spin-downs while active, but consumes free instance hours.
- Render's Free PostgreSQL does not require an HTTP keep-alive ping and **expires 30 days after creation**; external uptime monitoring cannot prevent database expiration, maintenance, suspension, or platform restarts.

---

## Known Limitations

- Restaurant/dish data is synthetic and seeded locally from `data/raw/` (gitignored).
- Rate limiting is in-memory per process.
- Free-tier Gemini API keys are subject to upstream `RPM`/`RPD` `429` limits; optional `GROQ_API_KEY` or `OPENROUTER_API_KEY` fallbacks are supported when configured.

---

## AI Usage Disclosure

AI coding and image-generation assistants were used during development for architectural scaffolding, iterative debugging, test authoring, documentation drafting, and generating representative local cuisine photographs in `frontend/public/images/`. All backend business rules, database migrations, security controls, and test suites were executed and verified directly against PostgreSQL, FastAPI, Next.js, and Chrome.

# Twiggy Genie

AI-powered food discovery and ordering assistant (India AI Open, Round 2).

## Repository Structure

- `backend/` — FastAPI + SQLAlchemy 2.0 + Alembic + PostgreSQL backend
- `data/raw/` — Official competition dataset (excluded from Git)
- `data/processed/` — Processed datasets
- `docs/` — Dataset audit and architecture documentation
- `scripts/` — Reproducible utility scripts (`audit_dataset.py`)
- `docker-compose.yml` — Local PostgreSQL 16 service

## Quickstart (Phase 1A)

1. **Start PostgreSQL:**
   ```bash
   docker compose up -d
   ```

2. **Set up Python environment:**
   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\activate   # Windows
   pip install -r requirements.txt
   copy .env.example .env
   ```

3. **Run migrations & seed dataset:**
   ```bash
   alembic upgrade head
   python ..\scripts\seed_dataset.py
   ```

4. **Start the API:**
   ```bash
   uvicorn app.main:app --reload
   ```
   Verify health at `http://localhost:8000/health`.

5. **Run tests:**
   ```bash
   pytest -v
   ```

## Implemented APIs (Part 1, Prompt 1)

- **Health:** `GET /health`, `GET /api/v1/health`
- **Auth:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`
- **Evaluation Token:** `POST /api/eval/token`
- **Profile:** `GET /api/v1/users/me`, `PATCH /api/v1/users/me/profile`
- **Restaurants & Menus:** `GET /api/v1/restaurants`, `GET /api/v1/restaurants/{restaurant_id}`, `GET /api/v1/restaurants/{restaurant_id}/menu`
- **Cart:** `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PATCH /api/v1/cart/items/{item_id}`, `DELETE /api/v1/cart/items/{item_id}`, `DELETE /api/v1/cart`
- **Orders & Lifecycle:** `POST /api/v1/orders/preview`, `POST /api/v1/orders`, `GET /api/v1/orders`, `GET /api/v1/orders/{order_id}`, `GET /api/v1/orders/{order_id}/track`, `POST /api/v1/orders/{order_id}/cancel`
- **Remote MCP Server:** `POST /mcp/` (Streamable HTTP, Bearer JWT, 8 commerce tools — see [`docs/MCP_SERVER.md`](docs/MCP_SERVER.md))
- **Genie AI Agent:** `POST /api/v1/agent/conversations`, `POST /api/v1/agent/conversations/{id}/messages`, `POST /api/v1/agent/conversations/{id}/stream` (SSE — see [`docs/AGENT.md`](docs/AGENT.md))
- **Frontend (Next.js App Router):** Genie-first UI in `frontend/` (see [`docs/FRONTEND.md`](docs/FRONTEND.md))

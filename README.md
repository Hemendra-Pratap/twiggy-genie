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

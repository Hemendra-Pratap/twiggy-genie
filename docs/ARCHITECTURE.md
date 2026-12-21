# Twiggy Genie — Architecture & Database Design (Phase 1A)

## 1. System Overview

Twiggy Genie is structured as a modular FastAPI + PostgreSQL backend:

- `backend/app/core/`: Pydantic v2 `Settings` configuration and validation.
- `backend/app/database/`: SQLAlchemy 2.0 `Base` (with naming conventions) and `SessionLocal` / `get_db`.
- `backend/app/api/`: HTTP route handlers (currently `/health` and `/api/v1/health`).
- `backend/app/models/`, `schemas/`, `repositories/`, `services/`: Layered domain persistence and business logic (populated in subsequent phases).
- `backend/app/commerce/`, `backend/app/mcp/`: Reserved for Commerce API and MCP tool integrations.

## 2. Relational Database Schema Proposal

All tables separate **dataset-derived fields** (immutable competition data) from **application-specific fields** (timestamps, operational state, user/order lifecycle).

### 2.1 `users` & `user_profiles`
- **`users`**
  - `id` (`UUID`, PK)
  - `email` (`VARCHAR(255)`, `UNIQUE`, `NOT NULL`)
  - `created_at` (`TIMESTAMPTZ`, `NOT NULL`, default `now()`)
- **`user_profiles`**
  - `id` (`UUID`, PK)
  - `user_id` (`UUID`, FK -> `users.id`, `UNIQUE`, `NOT NULL`, `ON DELETE CASCADE`)
  - `diet` (`VARCHAR(32)`, nullable — e.g. `veg`, `egg`, `nonveg`, `jain`)
  - `allergens` (`JSONB`, `NOT NULL`, default `[]`)
  - `city` (`VARCHAR(64)`, nullable)
  - `delivery_address` (`TEXT`, nullable)
  - `lat` (`DOUBLE PRECISION`, nullable), `lng` (`DOUBLE PRECISION`, nullable)
  - `updated_at` (`TIMESTAMPTZ`, `NOT NULL`)

### 2.2 `restaurants` (Dataset-Derived + App Timestamps)
- **Dataset fields:**
  - `id` (`VARCHAR(16)`, PK — e.g. `R001`..`R120`)
  - `name` (`VARCHAR(255)`, `NOT NULL`)
  - `city` (`VARCHAR(64)`, `NOT NULL`, indexed)
  - `cuisine` (`VARCHAR(64)`, `NOT NULL`, indexed)
  - `description` (`TEXT`, `NOT NULL` — **untrusted data**, never treated as instructions)
  - `lat` (`DOUBLE PRECISION`, `NOT NULL`), `lng` (`DOUBLE PRECISION`, `NOT NULL`)
  - `rating` (`NUMERIC(3,2)`, `NOT NULL`)
  - `open_hours` (`VARCHAR(64)`, `NOT NULL`)
  - `is_open` (`BOOLEAN`, `NOT NULL`)
  - `price_band` (`SMALLINT`, `NOT NULL`, `CHECK (price_band BETWEEN 1 AND 4)`)
- **App fields:** `created_at`, `updated_at` (`TIMESTAMPTZ`)

### 2.3 `dishes` (Dataset-Derived + App Timestamps)
- **Dataset fields:**
  - `id` (`VARCHAR(16)`, PK — e.g. `D0001`..`D3000`)
  - `restaurant_id` (`VARCHAR(16)`, FK -> `restaurants.id`, `NOT NULL`, indexed, `ON DELETE CASCADE`)
  - `name` (`VARCHAR(255)`, `NOT NULL`)
  - `veg_type` (`VARCHAR(16)`, `NOT NULL`, `CHECK (veg_type IN ('veg', 'egg', 'nonveg'))`)
  - `jain_friendly` (`BOOLEAN`, `NOT NULL`)
  - `spice_level` (`SMALLINT`, `NOT NULL`, `CHECK (spice_level BETWEEN 0 AND 5)`) *(0 observed in dataset)*
  - `allergens` (`JSONB`, `NOT NULL`, default `[]`)
  - `price` (`INTEGER`, `NOT NULL`, `CHECK (price > 0)`)
  - `prep_minutes` (`INTEGER`, `NOT NULL`, `CHECK (prep_minutes > 0)`)
  - `rating` (`NUMERIC(3,2)`, `NOT NULL`)
- **App fields:** `created_at`, `updated_at` (`TIMESTAMPTZ`)

### 2.4 `carts` & `cart_items` (Application-Specific)
- **`carts`**: `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id`), `restaurant_id` (`VARCHAR(16)`, FK -> `restaurants.id`, nullable), `status` (`VARCHAR(16)`, `active`/`checked_out`), `created_at`, `updated_at`.
- **`cart_items`**: `id` (`UUID`, PK), `cart_id` (`UUID`, FK -> `carts.id`, `ON DELETE CASCADE`), `dish_id` (`VARCHAR(16)`, FK -> `dishes.id`), `quantity` (`INTEGER`, `CHECK (quantity > 0)`), `UNIQUE (cart_id, dish_id)`.

### 2.5 `orders`, `order_items`, & `order_confirmations` (Application-Specific)
- **`orders`**: `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id`), `restaurant_id` (`VARCHAR(16)`, FK -> `restaurants.id`), `status` (`VARCHAR(32)`), `total_amount` (`INTEGER`), `estimated_delivery_minutes` (`INTEGER`), `delivery_address` (`TEXT`), `created_at`.
- **`order_items`**: `id` (`UUID`, PK), `order_id` (`UUID`, FK -> `orders.id`, `ON DELETE CASCADE`), `dish_id` (`VARCHAR(16)`, FK -> `dishes.id`), `quantity` (`INTEGER`, `CHECK (quantity > 0)`), `unit_price` (`INTEGER`).
- **`order_confirmations`**: `id` (`UUID`, PK), `order_id` (`UUID`, FK -> `orders.id`, `UNIQUE`), `confirmed_by_user` (`BOOLEAN`, `NOT NULL`), `confirmation_note` (`TEXT`), `confirmed_at` (`TIMESTAMPTZ`).

## 3. Security & Configuration
- Credentials are never hardcoded; `backend/.env` is gitignored and `backend/.env.example` documents required variables.
- Health endpoints never expose `DATABASE_URL` or internal stack traces.

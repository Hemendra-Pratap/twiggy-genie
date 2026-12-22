# Twiggy Genie — Frontend Architecture

## 1. Stack & Design System
- **Framework:** Next.js App Router (TypeScript strict mode, Tailwind CSS)
- **State:** TanStack Query (server state) + Zustand (drawer/city/prompt UI state)
- **Forms & Validation:** React Hook Form + Zod
- **Animation & Icons:** Framer Motion + Lucide
- **Palette:** Warm Cream (`#F8F6F0`), White (`#FFFFFF`), Forest Green (`#246B45`), Deep Green (`#17452F`), Amber (`#D99A38`), Charcoal (`#292D29`)
- **Typography:** `DM Serif Display` (headings) + `Inter` (body, tabular numerals)

## 2. Authentication & Security
- Uses **HttpOnly cookie** (`twiggy_access_token`, `SameSite=lax`) set by `POST /api/v1/auth/login` and `POST /api/v1/auth/demo`, sent automatically via `credentials: "include"`.
- No JWTs or secrets are stored in `localStorage` or `NEXT_PUBLIC_` variables.

## 3. Pages & Features
- `/` — Genie-first homepage with conversational prompt input and suggested prompts.
- `/discover` — Restaurant discovery with city, cuisine, veg availability, price band, rating, open-only, search, and pagination.
- `/discover/[restaurantId]` — Restaurant details and menu filtering (`veg_type`, `jain_friendly`, `exclude_allergens`, `max_price`, `max_spice` `0–5`) + real `add_to_cart`.
- `/genie` — Multi-turn AI chat with conversation sidebar, SSE streaming (`SSEParser`), visible tool trace, and confirmation state badge.
- `/orders` — Order history, 5-stage lifecycle timeline (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and cancellation.
- `/login`, `/register`, `/profile` — Account management.
- Global `CartDrawer` — Slide-out cart synchronized with backend + Order Preview & Explicit Confirmation (with `> ₹2,000` high-value acknowledgement).

## 4. Commands
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
npx tsc --noEmit
npm run lint
npx vitest run
npm run build
```

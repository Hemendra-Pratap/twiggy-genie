# Twiggy Genie — Evaluation Report

## 1. Methodology
- **Script:** [`scripts/evaluate_agent.py`](../scripts/evaluate_agent.py)
- **Dataset:** All **40** intents from `data/raw/intents.json` executed end-to-end against the real FastAPI app, `POST /api/eval/token`, `/mcp` (8 tools), `AgentOrchestrator`, and SQLAlchemy commerce/guardrail services seeded with all 120 restaurants and 3,000 dishes.
- **Mode:** `deterministic_eval_harness` (used because `GEMINI_API_KEY` is not set in the local environment; live Gemini token usage and USD cost could not be measured).

## 2. Measured Metrics (40 Intents)

| Metric | Value |
| :--- | :--- |
| Intents Evaluated | **40** |
| Passed / Failed | **40 / 0** |
| Task Success Rate | **100.0%** |
| Constraint Violation Rate | **0.0%** |
| Allergen / Dietary Violations | **0** |
| Budget Violations | **0** |
| Unconfirmed Orders | **0** |
| Avg MCP Tool Calls / Task | **2.5** |
| Avg End-to-End Latency | **193.29 ms** |
| LLM Token Usage & Cost | **Not measured** (`cost_measured: false`, harness mode) |

Machine-readable output is saved at `data/processed/eval_results.json`.

## 3. Real Defect Discovered & Fixed During Verification
- **Failure:** In Part 1 security verification, modifying cart quantities or dish prices after `preview_order` still allowed `place_order` to succeed using the stale confirmation token.
- **Root Cause:** `OrderConfirmation` did not bind the token to a snapshot of cart items and DB prices.
- **Fix:** Added `cart_snapshot_hash` (`SHA-256`) to `OrderConfirmation` (migration `0004`) and enforced hash equality in `OrderService.place_order` (`409 Conflict` on mismatch).

# Twiggy Genie — AI Agent Architecture

## 1. LLM Provider Abstraction
- [`LLMProvider`](../backend/app/agent/llm_provider.py) decouples orchestration from any single vendor.
- [`GeminiProvider`](../backend/app/agent/gemini_provider.py) uses `google-genai` (`GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`, `LLM_TIMEOUT_SECONDS=30`). Missing credentials raise `LLMConfigurationError` (`503 Service Unavailable`).

## 2. MCP Orchestration & Guardrails
- [`MCPClientBridge`](../backend/app/agent/mcp_bridge.py) calls `/mcp` using the user's Bearer JWT—never bypassing MCP for commerce operations.
- System prompts load the authoritative user profile and treat restaurant/dish descriptions as untrusted data.

## 3. Order Confirmation State Machine
`IDLE → CART_MODIFIED → PREVIEWED → AWAITING_CONFIRMATION → ORDER_PLACED`
- `add_to_cart` resets state to `CART_MODIFIED`.
- `preview_order` transitions to `AWAITING_CONFIRMATION` (raw `confirmation_token` is redacted before saving to `conversation_messages`).
- `place_order` is blocked server-side unless `confirmation_state == "AWAITING_CONFIRMATION"` and the user's message is an explicit affirmative.

## 4. Agent Endpoints & SSE Events
- `POST /api/v1/agent/conversations`
- `GET /api/v1/agent/conversations`
- `GET /api/v1/agent/conversations/{conversation_id}`
- `POST /api/v1/agent/conversations/{conversation_id}/messages`
- `POST /api/v1/agent/conversations/{conversation_id}/stream` (SSE: `message_start`, `tool_call`, `tool_result`, `message_delta`, `message_complete`, `error`)

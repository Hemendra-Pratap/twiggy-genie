import { API_BASE_URL, ApiError, apiFetch } from "@/lib/api-client";
import { SSEParser } from "@/lib/sse-parser";
import type {
  Conversation,
  ConversationDetail,
  SSEEvent,
} from "@/types/api";

export const agentService = {
  createConversation: (title = "New Order Chat") =>
    apiFetch<Conversation>("/api/v1/agent/conversations", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),

  listConversations: () =>
    apiFetch<Conversation[]>("/api/v1/agent/conversations"),

  getConversation: (id: string) =>
    apiFetch<ConversationDetail>(`/api/v1/agent/conversations/${id}`),

  renameConversation: (id: string, title: string) =>
    apiFetch<Conversation>(`/api/v1/agent/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),

  deleteConversation: (id: string) =>
    apiFetch<void>(`/api/v1/agent/conversations/${id}`, {
      method: "DELETE",
    }),

  async streamMessage(
    conversationId: string,
    message: string,
    onEvent: (event: SSEEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const resp = await fetch(
      `${API_BASE_URL}/api/v1/agent/conversations/${conversationId}/stream`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
        signal,
      }
    );

    if (!resp.ok) {
      let detail = `Stream failed (${resp.status})`;
      try {
        const body = (await resp.json()) as { detail?: string };
        if (body.detail) detail = body.detail;
      } catch {
        // ignore
      }
      throw new ApiError(resp.status, detail);
    }

    if (!resp.body) {
      throw new ApiError(500, "No response stream available");
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SSEParser();

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const ev of parser.feed(chunk)) {
          onEvent(ev);
        }
      }
      const trailing = decoder.decode();
      if (trailing) {
        for (const ev of parser.feed(trailing)) {
          onEvent(ev);
        }
      }
      for (const ev of parser.flush()) {
        onEvent(ev);
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore cancel errors on already-closed streams
      }
      reader.releaseLock();
    }
  },
};

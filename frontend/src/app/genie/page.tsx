"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  QUERY_KEYS,
  useConversations,
  useCurrentUser,
} from "@/hooks/use-commerce";
import { agentService } from "@/services/agent";
import { authService } from "@/services/auth";
import { useUIStore } from "@/stores/ui-store";

interface ToolTraceItem {
  tool: string;
  status: "running" | "completed" | "failed";
  label: string;
}

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants...",
  get_menu: "Checking menu options...",
  add_to_cart: "Adding items to your cart...",
  view_cart: "Inspecting your cart...",
  preview_order: "Preparing your order preview...",
  place_order: "Placing your confirmed order...",
  track_order: "Checking your order status...",
  cancel_order: "Cancelling your order...",
};

export default function GeniePage() {
  const qc = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: conversations } = useConversations(Boolean(user));
  const { pendingPrompt, setPendingPrompt, selectedCity, openCart } = useUIStore();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [toolTrace, setToolTrace] = useState<ToolTraceItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const effectiveActiveId = activeId ?? conversations?.[0]?.id ?? null;

  const { data: activeConv } = useQuery({
    queryKey: QUERY_KEYS.conversation(effectiveActiveId || ""),
    queryFn: () => agentService.getConversation(effectiveActiveId!),
    enabled: Boolean(user && effectiveActiveId),
  });

  useEffect(() => {
    if (user && pendingPrompt && !isStreaming) {
      const p = pendingPrompt;
      setPendingPrompt(null);
      void sendMessage(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pendingPrompt]);

  async function handleNewConversation() {
    const conv = await agentService.createConversation("New Order Chat");
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.conversations });
    setActiveId(conv.id);
    setStreamingText("");
    setToolTrace([]);
    setErrorMsg(null);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isStreaming) return;
    setErrorMsg(null);
    setInput("");
    setStreamingText("");
    setToolTrace([]);
    setIsStreaming(true);

    let convId = effectiveActiveId;
    try {
      if (!convId) {
        const created = await agentService.createConversation(
          trimmed.slice(0, 48)
        );
        convId = created.id;
        setActiveId(convId);
        await qc.invalidateQueries({ queryKey: QUERY_KEYS.conversations });
      }

      const controller = new AbortController();
      abortRef.current = controller;

      await agentService.streamMessage(
        convId,
        trimmed,
        (ev) => {
          if (ev.event === "tool_call") {
            const toolName = String(ev.data.tool || "tool");
            setToolTrace((prev) => [
              ...prev,
              {
                tool: toolName,
                status: "running",
                label: TOOL_LABELS[toolName] || `Running ${toolName}...`,
              },
            ]);
          } else if (ev.event === "tool_result") {
            const toolName = String(ev.data.tool || "tool");
            const res = (ev.data.result || {}) as Record<string, unknown>;
            const failed = "error" in res;
            setToolTrace((prev) =>
              prev.map((t, idx) =>
                idx === prev.length - 1 && t.tool === toolName
                  ? { ...t, status: failed ? "failed" : "completed" }
                  : t
              )
            );
            if (!failed && (toolName === "add_to_cart" || toolName === "place_order")) {
              void qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
              void qc.invalidateQueries({ queryKey: QUERY_KEYS.orders });
            }
          } else if (ev.event === "message_delta") {
            setStreamingText((prev) => prev + String(ev.data.text || ""));
          } else if (ev.event === "error") {
            setErrorMsg(String(ev.data.detail || "Agent error"));
          } else if (ev.event === "message_complete") {
            void qc.invalidateQueries({
              queryKey: QUERY_KEYS.conversation(convId!),
            });
          }
        },
        controller.signal
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to communicate with Genie"
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      if (convId) {
        await qc.invalidateQueries({
          queryKey: QUERY_KEYS.conversation(convId),
        });
      }
    }
  }

  if (userLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#292D29]/60">
        Loading Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Sparkles className="mx-auto h-10 w-10 text-[#246B45]" />
        <h1 className="mt-4 font-serif-display text-3xl text-[#17452F]">
          Sign in to chat with Genie
        </h1>
        <p className="mt-2 text-sm text-[#292D29]/75">
          Genie uses your dietary profile, allergens, and cart to safely discover and order meals.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={async () => {
              await authService.startDemoSession(selectedCity);
              await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
            }}
            className="rounded-md border border-[#246B45] px-4 py-2 text-sm font-medium text-[#246B45] hover:bg-[#246B45]/5"
          >
            Start Demo Session
          </button>
          <Link
            href="/login"
            className="rounded-md bg-[#246B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#17452F]"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-7xl">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E5E0D5] bg-white p-4 md:flex">
        <button
          type="button"
          onClick={() => void handleNewConversation()}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#246B45] px-3 py-2 text-xs font-semibold text-white hover:bg-[#17452F]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </button>

        <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
          {(conversations || []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setActiveId(c.id);
                setErrorMsg(null);
                setStreamingText("");
                setToolTrace([]);
              }}
              className={`w-full truncate rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                c.id === effectiveActiveId
                  ? "bg-[#246B45]/10 text-[#17452F]"
                  : "text-[#292D29]/75 hover:bg-[#F8F6F0]"
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      </aside>

      <section className="flex flex-1 flex-col bg-[#F8F6F0]">
        <div className="flex items-center justify-between border-b border-[#E5E0D5] bg-white px-5 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#D99A38]" />
            <h1 className="font-serif-display text-lg text-[#17452F]">
              Genie Concierge
            </h1>
            {activeConv && (
              <span className="rounded-full bg-[#F8F6F0] px-2.5 py-0.5 text-[11px] font-medium text-[#292D29]/75 border border-[#E5E0D5]">
                {activeConv.confirmation_state}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCart}
              className="rounded-md border border-[#E5E0D5] px-3 py-1 text-xs font-medium text-[#17452F] hover:bg-[#F8F6F0]"
            >
              View Cart
            </button>
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="rounded-md border border-[#E5E0D5] px-2.5 py-1 text-xs font-medium md:hidden"
            >
              New
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {(!activeConv || activeConv.messages.length === 0) && !isStreaming && (
              <div className="rounded-xl border border-[#E5E0D5] bg-white p-6 text-center">
                <p className="font-serif-display text-xl text-[#17452F]">
                  How can Genie help with your meal?
                </p>
                <p className="mt-1 text-xs text-[#292D29]/70">
                  Profile: {user.profile?.dietary_preference || "any diet"} ·{" "}
                  {user.profile?.city || selectedCity}
                </p>
              </div>
            )}

            {activeConv?.messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#246B45] text-white"
                      : "border border-[#E5E0D5] bg-white text-[#292D29]"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
              </div>
            ))}

            {toolTrace.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-[#E5E0D5] bg-white/80 p-3 text-xs">
                {toolTrace.map((t, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-[#292D29]/80">
                    {t.status === "running" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#246B45]" />
                    ) : t.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#246B45]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-red-600" />
                    )}
                    <Wrench className="h-3 w-3 text-[#292D29]/45" />
                    <span>{t.label}</span>
                  </div>
                ))}
              </div>
            )}

            {isStreaming && streamingText && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-xl border border-[#E5E0D5] bg-white px-4 py-3 text-sm text-[#292D29]">
                  <p className="whitespace-pre-wrap">{streamingText}</p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="border-t border-[#E5E0D5] bg-white p-4"
        >
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <label htmlFor="genie-chat-input" className="sr-only">
              Message Genie
            </label>
            <input
              id="genie-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Genie for restaurants, dishes, or confirm your order..."
              className="flex-1 rounded-lg border border-[#E5E0D5] bg-[#F8F6F0] px-4 py-2.5 text-sm focus:border-[#246B45] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#246B45] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#17452F] disabled:opacity-50"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Send
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

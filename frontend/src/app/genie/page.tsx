"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  History,
  Loader2,
  MessageSquarePlus,
  MoreVertical,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Wrench,
  X,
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
import { GenieRichCards, type ToolCallEntry } from "@/components/genie/GenieRichCards";
import { MarkdownMessage } from "@/components/genie/MarkdownMessage";
import type { Conversation } from "@/types/api";

interface ToolTraceItem {
  tool: string;
  status: "running" | "completed" | "failed";
  label: string;
}

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants...",
  get_menu: "Retrieving restaurant menu...",
  add_to_cart: "Adding items to cart...",
  view_cart: "Reviewing cart...",
  preview_order: "Preparing order preview...",
  place_order: "Placing confirmed order...",
  track_order: "Checking order status...",
  cancel_order: "Cancelling order...",
};

function summarizeToolResult(
  toolName: string,
  res: Record<string, unknown>
): string {
  if ("error" in res) {
    return `${toolName}: ${String(res.error)}`;
  }
  if (toolName === "search_restaurants" && Array.isArray(res.items)) {
    return `Found ${res.items.length} restaurant(s)`;
  }
  if (toolName === "get_menu" && Array.isArray(res.items)) {
    return `Loaded ${res.items.length} dish(es)`;
  }
  if (toolName === "add_to_cart" || toolName === "view_cart") {
    const count = res.total_items ?? (Array.isArray(res.items) ? res.items.length : 0);
    return `Cart updated (${String(count)} item(s), ₹${String(res.subtotal ?? "0.00")})`;
  }
  if (toolName === "preview_order") {
    return `Order preview ready (₹${String(res.total_amount ?? "0.00")})`;
  }
  if (toolName === "place_order") {
    return `Order placed (${String(res.status ?? "PLACED")})`;
  }
  return TOOL_LABELS[toolName] || `Completed ${toolName}`;
}

const QUICK_PROMPTS = [
  "Find Jain-friendly dinner under ₹500.",
  "Find spicy South Indian food.",
  "Show vegetarian options.",
  "Find a restaurant near my selected city.",
];

export default function GeniePage() {
  const qc = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: conversations } = useConversations(Boolean(user));
  const { pendingPrompt, setPendingPrompt, selectedCity } = useUIStore();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [pendingUserMessage, setPendingUserMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [toolTrace, setToolTrace] = useState<ToolTraceItem[]>([]);
  const [streamingToolResults, setStreamingToolResults] = useState<ToolCallEntry[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const effectiveActiveId = activeId;

  const { data: activeConv } = useQuery({
    queryKey: QUERY_KEYS.conversation(effectiveActiveId || ""),
    queryFn: () => agentService.getConversation(effectiveActiveId!),
    enabled: Boolean(user && effectiveActiveId),
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, pendingUserMessage, streamingText, toolTrace.length, errorMsg]);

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
    setLastFailedPrompt(null);
    setMenuOpenId(null);
    setMobileHistoryOpen(false);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || isDeleting) return;
    const target = deleteTarget;
    setIsDeleting(true);
    setToastMsg(null);
    try {
      await agentService.deleteConversation(target.id);
      qc.setQueryData<Conversation[]>(QUERY_KEYS.conversations, (prev) =>
        (prev || []).filter((c) => c.id !== target.id)
      );
      qc.removeQueries({ queryKey: QUERY_KEYS.conversation(target.id) });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.conversations });
      if (effectiveActiveId === target.id) {
        setActiveId(null);
        setStreamingText("");
        setToolTrace([]);
        setPendingUserMessage(null);
      setStreamingToolResults([]);
      setToolTrace([]);
        setErrorMsg(null);
        setLastFailedPrompt(null);
      }
      setDeleteTarget(null);
      setToastMsg({ type: "success", text: `Deleted "${target.title}".` });
    } catch (err) {
      setToastMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete conversation.",
      });
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleConfirmRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || isRenaming) return;
    const nextTitle = renameInput.trim();
    if (!nextTitle) return;
    setIsRenaming(true);
    setToastMsg(null);
    try {
      const updated = await agentService.renameConversation(renameTarget.id, nextTitle);
      qc.setQueryData<Conversation[]>(QUERY_KEYS.conversations, (prev) =>
        (prev || []).map((c) => (c.id === updated.id ? { ...c, title: updated.title } : c))
      );
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.conversations });
      setRenameTarget(null);
      setToastMsg({ type: "success", text: "Conversation renamed." });
    } catch (err) {
      setToastMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to rename conversation.",
      });
    } finally {
      setIsRenaming(false);
    }
  }

  function renderConversationList() {
    if (!conversations || conversations.length === 0) {
      return (
        <p className="px-2 py-4 text-center text-xs text-[#76675B]">
          No saved chats yet.
        </p>
      );
    }
    return conversations.map((c) => {
      const active = c.id === effectiveActiveId;
      const menuOpen = menuOpenId === c.id;
      return (
        <div key={c.id} className="group relative flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveId(c.id);
              setErrorMsg(null);
              setLastFailedPrompt(null);
              setStreamingText("");
              setToolTrace([]);
              setMenuOpenId(null);
              setMobileHistoryOpen(false);
            }}
            className={`min-w-0 flex-1 truncate rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
              active
                ? "bg-[#F47721]/10 font-semibold text-[#D85D12]"
                : "text-[#76675B] hover:bg-[#F3E9DC]/50"
            }`}
          >
            {c.title}
          </button>

          <button
            type="button"
            aria-label={`Actions for ${c.title}`}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpenId((cur) => (cur === c.id ? null : c.id));
            }}
            className={`shrink-0 rounded-lg p-1.5 text-[#76675B] transition-opacity hover:bg-[#F3E9DC]/70 hover:text-[#29231F] ${
              menuOpen
                ? "opacity-100 bg-[#F3E9DC]/70"
                : "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            }`}
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-1 top-9 z-30 w-32 rounded-xl border border-[#F3E9DC] bg-white p-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpenId(null);
                  setRenameTarget(c);
                  setRenameInput(c.title);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#29231F] hover:bg-[#F3E9DC]/60"
              >
                <Pencil className="h-3.5 w-3.5 text-[#76675B]" />
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpenId(null);
                  setDeleteTarget(c);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#C43D32] hover:bg-[#C43D32]/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          )}
        </div>
      );
    });
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sendingRef.current || isStreaming) return;
    sendingRef.current = true;
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setInput("");
    setPendingUserMessage(trimmed);
    setStreamingText("");
    setToolTrace([]);
    setStreamingToolResults([]);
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
            const summary = summarizeToolResult(toolName, res);
            setStreamingToolResults((prev) => [...prev, { tool: toolName, result: res }]);
            setToolTrace((prev) =>
              prev.map((t, idx) =>
                idx === prev.length - 1 && t.tool === toolName
                  ? {
                      ...t,
                      status: failed ? "failed" : "completed",
                      label: summary,
                    }
                  : t
              )
            );
            if (!failed && (toolName === "add_to_cart" || toolName === "place_order")) {
              void qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
              void qc.invalidateQueries({ queryKey: QUERY_KEYS.orders });
              if (toolName === "add_to_cart") {
                useUIStore.getState().openCart();
              }
            }
          } else if (ev.event === "message_delta") {
            setStreamingText((prev) => prev + String(ev.data.text || ""));
          } else if (ev.event === "error") {
            setStreamingText("");
            setErrorMsg(String(ev.data.detail || "Agent error"));
            setLastFailedPrompt(trimmed);
          } else if (ev.event === "message_complete") {
            void qc.invalidateQueries({
              queryKey: QUERY_KEYS.conversation(convId!),
            });
          }
        },
        controller.signal
      );
    } catch (err) {
      setStreamingText("");
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to communicate with Genie"
      );
      setLastFailedPrompt(trimmed);
    } finally {
      sendingRef.current = false;
      setIsStreaming(false);
      abortRef.current = null;
      if (convId) {
        await qc.invalidateQueries({
          queryKey: QUERY_KEYS.conversation(convId),
        });
      }
      setPendingUserMessage(null);
      setStreamingToolResults([]);
      setToolTrace([]);
    }
  }

  if (userLoading) {
    return (
      <div className="px-6 py-12 text-sm text-[#76675B]">Loading Genie...</div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Sparkles className="mx-auto h-10 w-10 text-[#F47721]" />
        <h1 className="mt-4 font-display text-3xl font-extrabold text-[#29231F]">
          Sign in to chat with Genie
        </h1>
        <p className="mt-2 text-sm text-[#76675B]">
          Genie uses your dietary profile, allergens, and cart to safely discover and order meals.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={async () => {
              await authService.startDemoSession(selectedCity);
              await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
            }}
            className="rounded-xl border border-[#F47721] px-4 py-2 text-sm font-semibold text-[#D85D12] hover:bg-[#F47721]/10"
          >
            Start Demo Session
          </button>
          <Link
            href="/login?returnTo=%2Fgenie"
            className="rounded-xl bg-[#F47721] px-5 py-2 text-sm font-semibold text-white hover:bg-[#D85D12]"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] w-full">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#F3E9DC] bg-white p-4 md:flex">
        <button
          type="button"
          onClick={() => void handleNewConversation()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F47721] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#D85D12]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </button>

        <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
          {renderConversationList()}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-[#FFFCF7]">
        <div className="flex items-center justify-between border-b border-[#F3E9DC] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[#F47721]" />
            <h1 className="font-display text-base font-bold text-[#29231F]">
              Genie Concierge
            </h1>
            {activeConv && (
              <span className="rounded-full border border-[#F3E9DC] bg-[#FFFCF7] px-2.5 py-0.5 text-[11px] font-semibold text-[#76675B]">
                {activeConv.confirmation_state}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#F3E9DC] px-2.5 py-1 text-xs font-semibold text-[#29231F]"
            >
              <History className="h-3.5 w-3.5 text-[#F47721]" />
              Chats
            </button>
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="rounded-xl border border-[#F3E9DC] px-3 py-1 text-xs font-semibold text-[#29231F]"
            >
              New Chat
            </button>
          </div>
        </div>

        {toastMsg && (
          <div
            className={`mx-4 mt-3 flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-medium ${
              toastMsg.type === "success"
                ? "border-[#287A50]/25 bg-[#287A50]/5 text-[#287A50]"
                : "border-[#C43D32]/25 bg-[#C43D32]/5 text-[#C43D32]"
            }`}
          >
            <span>{toastMsg.text}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToastMsg(null)}
              className="ml-2 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {(!activeConv || activeConv.messages.length === 0) && !isStreaming && (
              <div className="rounded-2xl border border-[#F3E9DC] bg-white p-6 text-center space-y-4">
                <div>
                  <p className="font-display text-xl font-bold text-[#29231F]">
                    Namaste! I&apos;m Genie. Tell me what you&apos;re craving today.
                  </p>
                  <p className="mt-1 text-xs text-[#76675B]">
                    Profile:{" "}
                    {user.profile?.dietary_preference === "everything"
                      ? "Everything (no diet restriction)"
                      : user.profile?.dietary_preference || "any diet"}{" "}
                    · {user.profile?.city || selectedCity}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-1.5 text-xs font-medium text-[#29231F] hover:border-[#F47721] hover:text-[#D85D12]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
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
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl bg-[#F47721] px-4 py-3 text-sm leading-relaxed text-white shadow-sm"
                      : "w-full max-w-2xl rounded-2xl border border-[#F3E9DC] bg-white px-4 py-3.5 text-sm leading-relaxed text-[#29231F]"
                  }
                >
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  ) : (
                    <>
                      <MarkdownMessage content={m.content} />
                      <GenieRichCards
                        toolCalls={m.tool_calls}
                        isPreviewSuperseded={activeConv.messages
                          .slice(activeConv.messages.indexOf(m) + 1)
                          .some((later) =>
                            later.tool_calls?.some(
                              (tc) =>
                                tc.tool === "place_order" &&
                                tc.result &&
                                typeof tc.result.order_id === "string"
                            )
                          )}
                      />
                    </>
                  )}
                </div>
              </div>
            ))}

            {pendingUserMessage &&
              !activeConv?.messages.some(
                (m) => m.role === "user" && m.content === pendingUserMessage
              ) && (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl bg-[#F47721] px-4 py-3 text-sm leading-relaxed text-white shadow-sm">
                    <p className="whitespace-pre-wrap">{pendingUserMessage}</p>
                  </div>
                </div>
              )}

            {isStreaming && toolTrace.length > 0 && (
              <div className="space-y-1.5 rounded-2xl border border-[#F3E9DC] bg-white p-3.5 text-xs">
                {toolTrace.map((t, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-[#29231F]">
                    {t.status === "running" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F47721]" />
                    ) : t.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#287A50]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-[#C43D32]" />
                    )}
                    <Wrench className="h-3 w-3 text-[#76675B]" />
                    <span className="font-medium">{t.label}</span>
                  </div>
                ))}
              </div>
            )}

            {isStreaming && !streamingText && !errorMsg && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[#F3E9DC] bg-white px-4 py-3 text-sm text-[#76675B]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#F47721]" />
                  <span>Genie is thinking...</span>
                </div>
              </div>
            )}

            {isStreaming && streamingText && (
              <div className="flex justify-start">
                <div className="w-full max-w-2xl rounded-2xl border border-[#F3E9DC] bg-white px-4 py-3.5 text-sm text-[#29231F]">
                  <MarkdownMessage content={streamingText} />
                  <GenieRichCards toolCalls={streamingToolResults} />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#C43D32]/25 bg-[#C43D32]/5 px-4 py-3 text-xs text-[#C43D32]">
                <span>{errorMsg}</span>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedPrompt)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#C43D32] px-3 py-1.5 font-semibold text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="border-t border-[#F3E9DC] bg-white p-4"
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
              className="flex-1 rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-4 py-2.5 text-sm focus:border-[#F47721] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F47721] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#D85D12] disabled:opacity-50"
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

      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="flex-1 bg-[#29231F]/40"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="flex w-72 flex-col border-l border-[#F3E9DC] bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3E9DC]">
              <span className="font-display text-sm font-bold text-[#29231F]">
                Chat History
              </span>
              <button
                type="button"
                aria-label="Close chat history"
                onClick={() => setMobileHistoryOpen(false)}
                className="rounded-lg p-1 text-[#76675B] hover:text-[#29231F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F47721] px-3 py-2 text-xs font-semibold text-white shadow-sm"
            >
              <MessageSquarePlus className="h-4 w-4" />
              New Chat
            </button>
            <div className="mt-3 flex-1 space-y-1 overflow-y-auto">
              {renderConversationList()}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-conv-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#29231F]/45 px-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#F3E9DC] bg-white p-6 shadow-xl">
            <h2
              id="delete-conv-title"
              className="font-display text-lg font-bold text-[#29231F]"
            >
              Delete conversation?
            </h2>
            <p className="mt-2 text-sm text-[#76675B]">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-[#29231F]">
                &ldquo;{deleteTarget.title}&rdquo;
              </span>
              ? This removes its chat history permanently. Your cart and orders
              will not be affected.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[#F3E9DC] px-4 py-2 text-xs font-semibold text-[#29231F] hover:bg-[#F3E9DC]/50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C43D32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a83127] disabled:opacity-50"
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-conv-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#29231F]/45 px-4"
        >
          <form
            onSubmit={(e) => void handleConfirmRename(e)}
            className="w-full max-w-sm rounded-2xl border border-[#F3E9DC] bg-white p-6 shadow-xl"
          >
            <h2
              id="rename-conv-title"
              className="font-display text-lg font-bold text-[#29231F]"
            >
              Rename conversation
            </h2>
            <input
              type="text"
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              maxLength={255}
              required
              className="mt-3 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm text-[#29231F] focus:border-[#F47721] focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isRenaming}
                onClick={() => setRenameTarget(null)}
                className="rounded-xl border border-[#F3E9DC] px-4 py-2 text-xs font-semibold text-[#29231F] hover:bg-[#F3E9DC]/50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRenaming || !renameInput.trim()}
                className="rounded-xl bg-[#F47721] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D85D12] disabled:opacity-50"
              >
                {isRenaming ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
